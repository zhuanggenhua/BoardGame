import { inheritContext } from './action-context.mjs';

/** ExecuteStack 的单步核心；特殊执行、消息和暂停拦截由原接口实现提供。 */
export function createActionStack(action, getEnumerator) {
  return { frames: [{ action, iterator: getEnumerator(action) }] };
}

export function stepActionStack(stack, rules) {
  if (stack.frames.length === 0) return null;
  const frames = stack.frames;
  const frame = frames[frames.length - 1];
  rules.bindExecutingStack(frame.action, stack);
  const next = rules.shouldExecute(frame.action) ? frame.iterator.next() : { done: true };
  if (next.done) {
    const remaining = frames.slice(0, -1);
    if (remaining.length > 0) {
      const completed = rules.getCompletedAction(frame.action);
      if (completed !== null) rules.handleReturningAction(remaining[remaining.length - 1].action, completed);
    }
    return { frames: remaining };
  }
  if (next.value === null) {
    for (let childIndex = frames.length - 1; childIndex > 0; childIndex--) {
      const replacement = rules.interceptHalt(frames[childIndex - 1].action, frames[childIndex].action);
      if (replacement !== null) {
        return { frames: [...frames.slice(0, childIndex - 1), { action: replacement, iterator: rules.getEnumerator(replacement) }] };
      }
    }
    return null;
  }
  let child = next.value;
  rules.capturePendingSelection(child, stack);
  rules.bindExecutingStack(child, stack);
  inheritContext(child, frame.action.context);
  if (rules.isMessageAction(child)) {
    for (let i = frames.length - 1; i >= 0; i--) {
      if (rules.interceptsMessages(frames[i].action)) {
        child = rules.interceptMessage(frames[i].action, child);
        break;
      }
    }
    if (child === null) return { frames: frames.slice() };
  }
  return { frames: [...frames, { action: child, iterator: rules.getEnumerator(child) }] };
}
