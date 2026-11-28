import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildMongoNodeProgram } from './mongo-node-client.mjs';

test('数据库操作完成后关闭连接', async () => {
    let closed = false;
    class Client {
        async connect() {}
        db() { return {}; }
        async close() { closed = true; }
    }
    const messages = [];
    await vm.runInNewContext(buildMongoNodeProgram("console.log('ok');"), {
        require: () => ({ mongo: { MongoClient: Client, ObjectId: class {} } }),
        process: { env: { MONGO_URI: 'mongodb://test/boardgame' } },
        console: { log: value => messages.push(value), error: (...args) => messages.push(args.join(' ')) },
    });
    assert.deepEqual(messages, ['ok']);
    assert.equal(closed, true);
});

test('数据库操作失败时关闭连接、返回失败且不输出连接信息', async () => {
    let closed = false;
    class Client {
        async connect() {}
        db() { return {}; }
        async close() { closed = true; }
    }
    const messages = [];
    const processState = { env: { MONGO_URI: 'mongodb://secret/boardgame' }, exitCode: 0 };
    await vm.runInNewContext(buildMongoNodeProgram("throw new Error('private connection detail');"), {
        require: () => ({ mongo: { MongoClient: Client, ObjectId: class {} } }),
        process: processState,
        console: { log: value => messages.push(value), error: (...args) => messages.push(args.join(' ')) },
    });
    assert.equal(closed, true);
    assert.equal(processState.exitCode, 1);
    assert.doesNotMatch(messages.join(' '), /secret|private connection detail/);
});

test('缺少数据库连接配置时输出可定位的错误', async () => {
    const messages = [];
    const processState = { env: {}, exitCode: 0 };
    await vm.runInNewContext(buildMongoNodeProgram(''), {
        require: () => ({ mongo: { MongoClient: class {}, ObjectId: class {} } }),
        process: processState,
        console: { error: (...args) => messages.push(args.join(' ')) },
    });
    assert.equal(processState.exitCode, 1);
    assert.match(messages.join(' '), /missing_mongo_uri/);
});

test('流式输出遇到背压时等待排空后继续', async () => {
    class Client {
        async connect() {}
        db() { return {}; }
        async close() {}
    }
    const chunks = [];
    let waited = false;
    const stdout = {
        write(chunk) { chunks.push(chunk); return chunks.length !== 1; },
        once(event, callback) { assert.equal(event, 'drain'); waited = true; queueMicrotask(callback); },
    };
    await vm.runInNewContext(buildMongoNodeProgram("await writeChunk('first'); await writeChunk('second');"), {
        require: () => ({ mongo: { MongoClient: Client, ObjectId: class {} } }),
        process: { env: { MONGO_URI: 'mongodb://test/boardgame' }, stdout },
        console: { error: value => { throw new Error(value); } },
    });
    assert.equal(waited, true);
    assert.deepEqual(chunks, ['first', 'second']);
});
