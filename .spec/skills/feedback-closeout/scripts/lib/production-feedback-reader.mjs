import { spawnSync as defaultSpawnSync } from 'node:child_process';
import { DEFAULT_MONGO_COMMAND, DEFAULT_MONGO_SSH_TARGET } from './feedback-status-writer.mjs';
import { normalizeFeedbackOrigin } from '../../../../../src/lib/feedback/feedbackOrigin.mjs';
import { buildMongoNodeProgram } from './mongo-node-client.mjs';

const statusesAllowed = new Set(['open', 'in_progress', 'resolved', 'closed']);

function describeReadFailure(result) {
    if (result.status === 75) return '生产反馈读取失败：另一项反馈 Mongo 操作正在执行；为保护数据库未启动并发查询，请稍后重试';
    const stderr = String(result.stderr || '');
    const stage = stderr.includes('Sending command:') ? '远端命令已发送'
        : stderr.includes('Authenticated to ') ? 'SSH 已认证'
            : stderr.includes('Connection established.') ? 'TCP 已连接'
                : 'SSH 尚未确认连接';
    const reason = result.error?.code === 'ETIMEDOUT' ? '执行超过 60 秒'
        : result.error?.code ? `本地进程错误 ${result.error.code}`
            : `SSH 退出码 ${result.status ?? '未知'}`;
    const knownError = stderr.match(/(Permission denied \(publickey[^\r\n]*|Connection timed out|Connection refused|Connection reset by peer|Host key verification failed|No route to host|Could not resolve hostname|Cannot connect to the Docker daemon|MongoServerSelectionError|MongoNetworkError|MongoServerError|missing_mongo_uri)/i)?.[1];
    return `生产反馈读取失败，未生成清单：${reason}；${stage}${knownError ? `；${knownError}` : ''}`;
}

// 生产无管理员 token 时，读取真实全量状态而非匿名接口的系统摘要。
export function readProductionFeedback(statuses, ids, { spawnSync = defaultSpawnSync } = {}) {
    if (!statuses.length || statuses.some((status) => !statusesAllowed.has(status))) throw new Error('非法反馈状态');
    if (ids.some((id) => !/^[a-f0-9]{24}$/.test(id))) throw new Error('非法反馈 ID');
    const query = buildMongoNodeProgram(`const statuses=${JSON.stringify(statuses)}; const ids=${JSON.stringify(ids)};
const externalNames=await db.collection('externalgamerecords').distinct('name');
const filter={status:{$in:statuses},$nor:[{gameId:/^external-/i},{'clientContext.gameId':/^external-/i},{gameName:/^external-/i},{gameName:{$in:externalNames},gameId:{$in:[null,'']},'clientContext.gameId':{$in:[null,'']}}]}; if(ids.length) filter._id={$in:ids.map(id=>new ObjectId(id))};
const cursor=db.collection('feedbacks').find(filter,{projection:{privateReplay:0,diagnosticCaptureIds:0}}).sort({createdAt:1});
await writeChunk('FEEDBACK_READ:[');
let first=true;
for await (const row of cursor) {
  await writeChunk((first?'':',')+JSON.stringify({...row,_id:String(row._id)}));
  first=false;
}
await writeChunk(']\\n');`);
    const result = spawnSync('ssh', ['-v', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', DEFAULT_MONGO_SSH_TARGET, DEFAULT_MONGO_COMMAND], {
        input: query, encoding: 'utf8', timeout: 60000, maxBuffer: 128 * 1024 * 1024,
    });
    if (result.error || result.status !== 0) throw new Error(describeReadFailure(result));
    const line = String(result.stdout || '').split(/\r?\n/).find((entry) => entry.includes('FEEDBACK_READ:'));
    if (!line) throw new Error('生产反馈读取未返回完整结果');
    const rows = JSON.parse(line.slice(line.indexOf('FEEDBACK_READ:') + 'FEEDBACK_READ:'.length));
    if (!Array.isArray(rows) || rows.some((row) => typeof row._id !== 'string' || typeof row.content !== 'string')) {
        throw new Error('生产反馈读取缺少 ID 或原文，未生成清单');
    }
    return rows.map(normalizeFeedbackOrigin);
}
