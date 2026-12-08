/** EventData.PopulateFromEventContext；调用方提供原实体及目标类型查询。 */
export function populateEventContext({ context, getSource, tryGetTargetEntity, getSourcePlayerParameter, isPlayer, getOwner, getEntityId, setAttribute }) {
  const source = getSource(context);
  if (source === null) return;
  setAttribute('EventSourceID', getEntityId(source));
  const target = tryGetTargetEntity(context);
  if (!target.found) throw new Error('事件上下文目标不是实体');
  if (target.value === null) throw new Error('事件上下文目标为空');
  setAttribute('EventTargetID', getEntityId(target.value));
  const parameter = getSourcePlayerParameter(context);
  const sourcePlayer = parameter !== null && isPlayer(parameter) ? parameter : getOwner(getSource(context));
  if (sourcePlayer !== null) setAttribute('EventSourcePlayerID', getEntityId(sourcePlayer));
}

/** EventReactor.FireEvent 的正常路径；entries 必须按原字典枚举顺序提供。 */
export function collectEventResponses({ event, entries, firedBy, getActionMatch, wrapTriggered, asAction, noopAction, match }) {
  if (event.context === null || event.context === undefined) throw new Error('事件上下文为空');
  const actions = [];
  for (const [registeredEvent, responses] of entries) {
    if (!firedBy(registeredEvent, event)) continue;
    for (const response of responses) actions.push(wrapTriggered(event.context, response, getActionMatch(response)));
  }
  return actions.length === 0 ? noopAction(match) : asAction(actions, match);
}

/** Event.FiredBy：名称相同后按列表顺序对事件上下文执行全部谓词。 */
export function eventFiredBy(registeredEvent, trigger) {
  if (trigger.context === null || trigger.context === undefined) throw new Error('事件上下文为空');
  if (trigger.name !== registeredEvent.name) return false;
  for (const predicate of registeredEvent.predicates) {
    if (trigger.context === null || trigger.context === undefined || !predicate(trigger.context)) return false;
  }
  return true;
}

/** TriggeredAction 构造器先复制上下文，执行时再次复制并交给原响应行动。 */
export function createTriggeredAction({ context, action, match, copyContext }) {
  return { context: copyContext(context), action, match };
}

export function* executeTriggeredAction(triggered, copyContext) {
  const action = triggered.action;
  const context = copyContext(triggered.context);
  if (action === null) throw new Error('触发的行动为空');
  action.context = context;
  yield action;
}
