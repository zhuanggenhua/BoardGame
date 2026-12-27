import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import {
    buildMongoScript,
    selectFeedbackStatusWriter,
    shouldFallbackToMongoAfterHttpFailure,
    updateFeedbackStatusesViaBestAvailableWriter,
    updateFeedbackStatusViaBestAvailableWriter,
} from './feedback-status-writer.mjs';

const FEEDBACK_ID = '64f0c0ffee00000000000001';
const FEEDBACK_ID_2 = '64f0c0ffee00000000000002';

test('Mongo 回写允许独立处理旧 CPU 告警且不占用新窗口聚合入口', async () => {
    const rows = [
        { _id: FEEDBACK_ID, source: 'infra-cpu-watch', reporterType: 'system', aggregationKey: 'cpu-key', status: 'closed' },
        { _id: FEEDBACK_ID_2, source: 'infra-cpu-watch', reporterType: 'system', aggregationKey: 'cpu-key', aggregationActiveKey: 'cpu-key', status: 'open' },
    ];
    let stdout = '';
    const feedbacks = {
                findOne(filter) {
                    if (filter._id instanceof FakeObjectId) return rows.find(row => row._id === filter._id.value) ?? null;
                    return rows.find(row => row._id !== filter._id.$ne.value
                        && row.aggregationActiveKey === filter.aggregationActiveKey
                        && filter.status.$in.includes(row.status)) ?? null;
                },
                updateOne(filter, update) {
                    const row = rows.find(item => item._id === filter._id.value);
                    Object.assign(row, update.$set);
                    for (const field of Object.keys(update.$unset ?? {})) delete row[field];
                    return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
                },
    };
    class FakeObjectId { constructor(value) { this.value = value; } }
    class FakeMongoClient {
        async connect() {}
        db() { return { collection: name => name === 'feedbacks' ? feedbacks : { distinct: async () => [] } }; }
        async close() {}
    }
    await vm.runInNewContext(buildMongoScript({ id: FEEDBACK_ID, set: { status: 'open', updatedAt: new Date().toISOString() }, unset: {} }), {
        require: () => ({ mongo: { MongoClient: FakeMongoClient, ObjectId: FakeObjectId } }),
        process: { env: { MONGO_URI: 'mongodb://test/boardgame' } },
        console: { log: value => { stdout += `${value}\n`; }, error: value => { throw new Error(value); } },
    });
    assert.equal(JSON.parse(stdout).results[0].feedback.status, 'open');
    assert.equal(rows[0].status, 'open');
    assert.equal(rows[0].aggregationActiveKey, undefined);
    assert.equal(rows[1].status, 'open');
    assert.equal(rows[1].aggregationActiveKey, 'cpu-key');
});

test('线上无 token 时选择公开 HTTP 写入口', () => {
    const selected = selectFeedbackStatusWriter({
        baseUrl: 'https://api.easyboardgame.top',
        token: '',
    });

    assert.equal(selected.writer, 'http');
    assert.equal(selected.reason, 'public-player-feedback');
});

test('有 token 时优先选择 HTTP 管理接口', () => {
    const selected = selectFeedbackStatusWriter({
        baseUrl: 'https://api.easyboardgame.top',
        token: 'token',
    });

    assert.equal(selected.writer, 'http');
    assert.equal(selected.reason, 'token-provided');
});

test('游客通过 HTTP 更新平台反馈时不发送空 Bearer', async () => {
    const calls = [];
    const result = await updateFeedbackStatusViaBestAvailableWriter({ baseUrl: 'http://127.0.0.1:3000', id: FEEDBACK_ID, status: 'open' }, {
        fetch: async (url, options) => {
            calls.push(url);
            assert.equal(options.headers.Authorization, undefined);
            return { ok: true, json: async () => url.endsWith('scope-capabilities') ? { platformOnly: 1, publicPlayerFeedback: 1 } : { status: 'open' } };
        },
    });
    assert.equal(result.writer, 'http');
    assert.equal(calls.length, 2);
});

test('线上 HTTP 认证失败才允许切到生产 Mongo', () => {
    assert.equal(shouldFallbackToMongoAfterHttpFailure({
        baseUrl: 'https://api.easyboardgame.top',
        status: 401,
    }), true);
    assert.equal(shouldFallbackToMongoAfterHttpFailure({
        baseUrl: 'https://api.easyboardgame.top',
        status: 500,
    }), false);
    assert.equal(shouldFallbackToMongoAfterHttpFailure({
        baseUrl: 'http://127.0.0.1:3000',
        status: 401,
    }), false);
});

test('显式指定 Mongo 时通过 SSH/Mongo 回写状态', async () => {
    const spawnCalls = [];
    const result = await updateFeedbackStatusViaBestAvailableWriter({
        baseUrl: 'https://api.easyboardgame.top',
        token: '', mongo: true,
        id: FEEDBACK_ID,
        status: 'resolved',
        resolvedMethod: '已修复真实阻塞链路，后续版本会继续推进。',
    }, {
        spawnSync(command, args, options) {
            spawnCalls.push({ command, args, input: options.input });
            return {
                status: 0,
                stdout: `${JSON.stringify({
                    acknowledged: true,
                    matchedCount: 1,
                    modifiedCount: 1,
                    feedback: {
                        _id: FEEDBACK_ID,
                        status: 'resolved',
                        resolvedMethod: '已修复真实阻塞链路，后续版本会继续推进。',
                        closedReason: null,
                    },
                })}\n`,
                stderr: '',
            };
        },
    });

    assert.equal(result.writer, 'mongo-ssh');
    assert.equal(result.status, 'resolved');
    assert.equal(spawnCalls.length, 1);
    assert.equal(spawnCalls[0].command, 'ssh');
    assert.match(spawnCalls[0].args.at(-1), /^flock -n -E 75 \/tmp\/boardgame-feedback-mongo\.lock docker exec/);
    assert.match(spawnCalls[0].args.at(-1), /boardgame-web node$/);
    assert.match(spawnCalls[0].input, /feedbacks\.updateOne/);
    assert.match(spawnCalls[0].input, /await client\.close\(\)/);
});

test('反馈 Mongo 操作占用时回写清楚报忙，不启动并发连接', async () => {
    await assert.rejects(updateFeedbackStatusViaBestAvailableWriter({
        baseUrl: 'https://api.easyboardgame.top', token: '', mongo: true, id: FEEDBACK_ID, status: 'in_progress',
    }, { spawnSync: () => ({ status: 75 }) }), /未启动并发查询/);
});

test('显式指定 Mongo 时批量状态回写只启动一次 SSH/Mongo', async () => {
    const spawnCalls = [];
    const result = await updateFeedbackStatusesViaBestAvailableWriter([
        {
            baseUrl: 'https://api.easyboardgame.top',
            token: '', mongo: true,
            id: FEEDBACK_ID,
            status: 'in_progress',
        },
        {
            baseUrl: 'https://api.easyboardgame.top',
            token: '', mongo: true,
            id: FEEDBACK_ID_2,
            status: 'in_progress',
        },
    ], {
        spawnSync(command, args, options) {
            spawnCalls.push({ command, args, input: options.input });
            return {
                status: 0,
                stdout: `${JSON.stringify({
                    acknowledged: true,
                    matchedCount: 2,
                    modifiedCount: 2,
                    results: [
                        {
                            id: FEEDBACK_ID,
                            acknowledged: true,
                            matchedCount: 1,
                            modifiedCount: 1,
                            feedback: {
                                _id: FEEDBACK_ID,
                                status: 'in_progress',
                                resolvedMethod: null,
                                closedReason: null,
                            },
                        },
                        {
                            id: FEEDBACK_ID_2,
                            acknowledged: true,
                            matchedCount: 1,
                            modifiedCount: 1,
                            feedback: {
                                _id: FEEDBACK_ID_2,
                                status: 'in_progress',
                                resolvedMethod: null,
                                closedReason: null,
                            },
                        },
                    ],
                })}\n`,
                stderr: '',
            };
        },
    });

    assert.equal(result.writer, 'mongo-ssh');
    assert.equal(result.results.length, 2);
    assert.equal(result.results[0].status, 'in_progress');
    assert.equal(result.results[1].status, 'in_progress');
    assert.equal(spawnCalls.length, 1);
    assert.match(spawnCalls[0].input, /const inputs = /);
    assert.match(spawnCalls[0].input, new RegExp(FEEDBACK_ID_2));
    assert.match(spawnCalls[0].input, /await client\.close\(\)/);
});

test('生产 Mongo 输出带 mongosh 提示符时仍能解析最终回写 JSON', async () => {
    const result = await updateFeedbackStatusViaBestAvailableWriter({
        baseUrl: 'https://api.easyboardgame.top',
        token: '', mongo: true,
        id: FEEDBACK_ID,
        status: 'resolved',
        resolvedMethod: '奖励骰确认链路已修复。',
    }, {
        spawnSync() {
            return {
                status: 0,
                stdout: [
                    'boardgame> ',
                    "boardgame> | | { closedReason: '' }",
                    `boardgame> | | | ${JSON.stringify({
                        acknowledged: true,
                        matchedCount: 1,
                        modifiedCount: 0,
                        feedback: {
                            _id: FEEDBACK_ID,
                            status: 'resolved',
                            resolvedMethod: '奖励骰确认链路已修复。',
                            closedReason: null,
                        },
                    })}`,
                    'boardgame>',
                ].join('\n'),
                stderr: '',
            };
        },
    });

    assert.equal(result.writer, 'mongo-ssh');
    assert.equal(result.status, 'resolved');
    assert.equal(result.matchedCount, 1);
});

test('线上 HTTP 返回 401 时切到 SSH/Mongo 回写', async () => {
    const result = await updateFeedbackStatusViaBestAvailableWriter({
        baseUrl: 'https://api.easyboardgame.top',
        token: 'expired-token',
        id: FEEDBACK_ID,
        status: 'in_progress',
    }, {
        async fetch(url) {
            if (url.endsWith('/scope-capabilities')) return { ok: true, json: async () => ({ platformOnly: 1 }) };
            return {
                ok: false,
                status: 401,
                statusText: 'Unauthorized',
                async text() {
                    return 'Missing token';
                },
            };
        },
        spawnSync() {
            return {
                status: 0,
                stdout: `${JSON.stringify({
                    acknowledged: true,
                    matchedCount: 1,
                    modifiedCount: 1,
                    feedback: {
                        _id: FEEDBACK_ID,
                        status: 'in_progress',
                        resolvedMethod: null,
                        closedReason: null,
                    },
                })}\n`,
                stderr: '',
            };
        },
    });

    assert.equal(result.writer, 'mongo-ssh');
    assert.equal(result.reason, 'http-auth-failed-401-production-mongo');
    assert.equal(result.status, 'in_progress');
});

test('有 token 时 HTTP 写入口使用当前 admin-api 路由', async () => {
    const fetchCalls = [];
    const result = await updateFeedbackStatusViaBestAvailableWriter({
        baseUrl: 'https://api.easyboardgame.top',
        token: 'token',
        id: FEEDBACK_ID,
        status: 'resolved',
        resolvedMethod: '已修复真实阻塞链路，后续版本会继续推进。',
    }, {
        async fetch(url, options) {
            fetchCalls.push({ url, options });
            if (url.endsWith('/scope-capabilities')) return { ok: true, json: async () => ({ platformOnly: 1 }) };
            return {
                ok: true,
                async json() {
                    return {
                        _id: FEEDBACK_ID,
                        status: 'resolved',
                    };
                },
            };
        },
    });

    assert.equal(result.writer, 'http');
    assert.equal(result.status, 'resolved');
    assert.equal(fetchCalls.length, 2);
    assert.equal(
        fetchCalls[1].url,
        `https://api.easyboardgame.top/admin-api/feedback/${FEEDBACK_ID}/status?externalPublic=false`,
    );
});
