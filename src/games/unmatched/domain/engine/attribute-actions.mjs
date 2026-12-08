/** ChangeAttribute.execute：撤销准备完成后设置属性并发送属性快照。 */
export function* executeChangeAttribute({ context, definition, value, prepareUndo, getTarget, setAttribute, getEntityId, getAttribute, copyAttribute }) {
  yield* prepareUndo({ context, definition, value });
  let target = getTarget(context);
  if (target === null) throw new Error('属性修改目标为空');
  setAttribute(target, definition, value);
  target = getTarget(context);
  if (target === null) throw new Error('属性消息目标为空');
  const entityId = getEntityId(target);
  target = getTarget(context);
  if (target === null) throw new Error('属性快照目标为空');
  const attribute = copyAttribute(definition, getAttribute(target, definition));
  yield { kind: 'sendAttributeModified', entityId, attribute, waitForResponse: true, sanitize: true };
}

/** ModifyAttribute.execute：先登记反向修正，再添加修正并发送属性快照。 */
export function* executeModifyAttribute({ context, definition, mod, isUndo, tryGetTarget, systemicUndoEnabled,
  registerUndo, addMod, getEntityId, getAttribute, copyAttribute }) {
  const target = tryGetTarget(context);
  if (!target.found) return;
  if (!isUndo && systemicUndoEnabled()) {
    if (mod === null) throw new Error('属性修正为空');
    registerUndo({ kind: 'removeAttributeMod', definition, modId: mod.id, isUndo: true, context });
  }
  if (target.value === null) throw new Error('属性修改目标为空');
  addMod(target.value, definition, mod);
  const entityId = getEntityId(target.value);
  const attribute = copyAttribute(definition, getAttribute(target.value, definition));
  yield { kind: 'sendAttributeModified', entityId, attribute, waitForResponse: true, sanitize: true };
}
