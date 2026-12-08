import { contextWithTarget } from './context.mjs';
import { inheritContext } from './action-context.mjs';

/** TargetPicker<T>.execute：先构造请求，再验证执行栈并创建挂起行动。 */
export function* executeTargetPicker(picker, { pickTargets, isExecutionStack, pendSelectionForContinuation }) {
  const selectionRequest = pickTargets(picker);
  const stack = picker.executingStack;
  if (stack === null || !isExecutionStack(stack)) throw new TypeError('目标选择器缺少可用的行动执行栈');
  yield pendSelectionForContinuation(picker, stack, selectionRequest);
}

/** StaticTargetPicker.PickTargets 把原目标列表交给 AutoSelection 构造器。 */
export function pickStaticTargets(picker, makeAutoSelection) {
  return makeAutoSelection(picker.targets);
}

/** 根据选择请求类型建立续行；行动上下文优先取被选择行动自身的上下文。 */
export function pendSelectionForContinuation(picker, stack, request, { getAction, isAutoSelection, isRequestSelection, buildAuto, buildRequest }) {
  const action = getAction(picker);
  if (action === null) throw new Error('目标选择器没有行动');
  const actionContext = action.context ?? picker.context;
  if (request === null) throw new Error('选择请求为空');
  if (isAutoSelection(request)) return buildAuto({ picker, actionContext, hasExecutionStack: stack, request });
  if (isRequestSelection(request)) return buildRequest({ picker, actionContext, hasExecutionStack: stack, request });
  throw new TypeError('未知选择请求类型');
}

/** 自动选择：零目标时按 ISkippableAction 构造跳过行动，否则构造逐目标行动。 */
export function buildAutoSelection({ picker, actionContext, hasExecutionStack, autoTargets,
  getAction, isSkippable, onSkip, convertTargets, getRunActionWithTargetsVersion }) {
  let across;
  if (autoTargets.length === 0) {
    const action = getAction(picker);
    across = isSkippable(action)
      ? { kind: 'skip', action: onSkip(action, picker.match), context: actionContext }
      : { kind: 'noop' };
  } else {
    const action = getAction(picker);
    across = { kind: 'targeted', action, context: actionContext, targets: convertTargets(autoTargets) };
  }
  picker.completedAction = across.kind === 'noop' ? null : across.action;
  const stack = hasExecutionStack.stack;
  if (stack === null) throw new Error('选择器缺少活动执行栈');
  const version = getRunActionWithTargetsVersion(picker.match, stack);
  if (version === 2) return { kind: 'runActionWithTargetsV2', match: picker.match, across, currentAction: null, currentTargetIndex: 0 };
  return { kind: 'runActionWithTargets', stack, across, match: picker.match };
}

/** V2 逐目标执行同一个行动，并在第二个目标起按原接口重置。 */
export function* runActionOnEachTargetV2(runner, across, { resetsBetweenTargets, reset }) {
  while (runner.currentTargetIndex < across.targets.length) {
    const action = across.action;
    if (runner.currentAction === null) runner.currentAction = action;
    if (runner.currentTargetIndex > 0 && resetsBetweenTargets(action)) reset(action);
    const target = across.targets[runner.currentTargetIndex];
    runner.currentTargetIndex = (runner.currentTargetIndex + 1) | 0;
    if (target === null) continue;
    if (action === null) throw new Error('逐目标行动为空');
    const base = action.context ?? across.context ?? runner.context;
    if (base === null || base === undefined) throw new Error('逐目标行动上下文为空');
    action.context = contextWithTarget(base, target);
    yield action;
  }
}

/** V2 跳过行动继承跳过上下文，若缺失则继承执行器上下文。 */
export function* runSkipActionV2(runner, across) {
  const context = across.context ?? runner.context;
  runner.currentAction = across.action;
  if (across.action === null) throw new Error('跳过行动为空');
  yield inheritContext(across.action, context);
}

/** V2 分派三种目标集合。 */
export function* executeRunActionWithTargetsV2(runner, queries) {
  const across = runner.across;
  if (across.kind === 'noop') return;
  if (across.kind === 'skip') return yield* runSkipActionV2(runner, across);
  if (across.kind === 'targeted') return yield* runActionOnEachTargetV2(runner, across, queries);
  throw new TypeError('未知目标集合类型');
}
