/** Entity.MoveTo；实体子节点顺序及祖先缓存失效按原顺序处理。 */
export function moveEntityTo(entity, destination, position, { invalidateDescendants }) {
  if (position !== null && (!Number.isInteger(position) || position < -2147483648 || position > 2147483647)) {
    throw new TypeError('位置必须是 Int32 或 null');
  }
  for (let parent = destination; parent !== null; parent = parent.parent) {
    if (parent === entity) throw new Error('不能将实体移入自身或其子孙');
  }
  const oldParent = entity.parent;
  if (oldParent !== null) {
    const index = oldParent.children.indexOf(entity);
    if (index >= 0) oldParent.children.splice(index, 1);
  }
  entity.parent = destination;
  if (destination !== null) {
    if (position === null || position < 0 || position >= destination.children.length) destination.children.push(entity);
    else destination.children.splice(position, 0, entity);
  }
  const oldAncestors = new Set();
  for (let node = oldParent; node !== null; node = node.parent) oldAncestors.add(node);
  let common = destination;
  while (common !== null && !oldAncestors.has(common)) common = common.parent;
  for (let node = oldParent; node !== null && node !== common; node = node.parent) invalidateDescendants(node, entity, 'remove');
  for (let node = destination; node !== null && node !== common; node = node.parent) invalidateDescendants(node, entity, 'add');
  return entity;
}
