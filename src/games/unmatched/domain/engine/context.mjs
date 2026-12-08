/** Context(Context)：目标和来源保持引用，参数字典逐项复制。 */
export function copyContext(context) {
  if (context === null || context === undefined) throw new TypeError('上下文为空');
  if (context.target === null || context.target === undefined) throw new Error('上下文目标为空');
  if (!(context.parameters instanceof Map)) throw new TypeError('上下文参数必须是字典');
  return { source: context.source, target: context.target, parameters: new Map(context.parameters) };
}

/** Context.WithTarget 以原来源、新目标和原参数的副本构造上下文。 */
export function contextWithTarget(context, target) {
  if (context === null || context === undefined) throw new TypeError('上下文为空');
  if (target === null || target === undefined) throw new Error('上下文目标为空');
  if (!(context.parameters instanceof Map)) throw new TypeError('上下文参数必须是字典');
  return { source: context.source, target, parameters: new Map(context.parameters) };
}
