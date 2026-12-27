import { buildExternalFeedbackScope } from '../../../../../src/lib/feedback/feedbackOrigin.mjs';

/** 在已有 Web 容器内连接 Mongo，避免查询进程与 mongod 共用数据库容器的内存上限。 */
export function buildMongoNodeProgram(body) {
    return `
const { MongoClient, ObjectId } = require('mongoose').mongo;
${buildExternalFeedbackScope.toString()}
async function writeChunk(chunk) {
  if (!process.stdout.write(chunk)) await new Promise(resolve => process.stdout.once('drain', resolve));
}
async function main() {
  if (!process.env.MONGO_URI) throw new Error('missing_mongo_uri');
  const client = new MongoClient(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db();
    ${body}
  } finally {
    await client.close();
  }
}
main().catch(error => {
  const known = ['同一聚合键已存在活跃反馈，不能直接重新打开归档记录', 'missing_mongo_uri'].includes(error?.message)
    ? error.message : error?.name || 'Error';
  const code = Number.isInteger(error?.code) ? error.code : undefined;
  console.error('feedback_mongo_operation_failed:', known, ...(code === undefined ? [] : ['code=' + code]));
  process.exitCode = 1;
});
`;
}
