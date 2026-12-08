import { copyContext } from './context.mjs';

/** Action.InheritContext：已有上下文时不覆盖，否则复制父上下文。 */
export function inheritContext(action, parentContext) {
  if (action.context === null || action.context === undefined) action.context = copyContext(parentContext);
  return action;
}
