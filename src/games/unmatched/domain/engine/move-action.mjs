import { moveEntityTo } from './hierarchy.mjs';

/** Canis.actions.Move.execute；移动立即修改实体树，再发送 EntityMoved 行动。 */
export function* executeMove({ context, destination, destinationGen, positionInParent, displayPositionInParent, isUndo, analyticsData,
  getTarget, shouldRecordUndo, recordUndo, sendAnalytics, getEntityId, invalidateDescendants }) {
  const target = getTarget(context);
  if (target === null) throw new Error('移动目标为空');
  const oldParent = target.parent;
  if (shouldRecordUndo() && !isUndo) {
    const oldPosition = oldParent === null ? -1 : oldParent.children.indexOf(target);
    if (oldParent === null) throw new Error('无法记录没有原父实体的移动');
    recordUndo({ target, oldParent, oldPosition });
  }
  let newParent = destinationGen === null ? null : destinationGen(target);
  if (newParent === null) newParent = destination;
  if (analyticsData !== null) sendAnalytics({ data: analyticsData, target, oldParent, destination: newParent });
  moveEntityTo(target, newParent, positionInParent, { invalidateDescendants });
  if (target.parent === null) throw new Error('移动后的父实体为空');
  const index = displayPositionInParent === null ? target.parent.children.indexOf(target) : displayPositionInParent;
  if (oldParent === null || newParent === null) throw new Error('移动消息缺少父实体');
  yield { kind: 'sendEntityMoved', entityId: getEntityId(target), oldParentId: getEntityId(oldParent),
    destinationId: getEntityId(newParent), index, waitForResponse: true, sanitize: false };
}
