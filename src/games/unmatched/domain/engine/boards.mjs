/** Edge.Equals 的原有无向比较；其他对象只能为 Edge 或 null。 */
export function edgesEqual(edge, other) {
  if (other === null) return false;
  return (edge.a === other.a && edge.b === other.b) || (edge.a === other.b && edge.b === other.a);
}

function edgeKey(a, b) {
  if (![a, b].every(value => Number.isInteger(value) && value >= -2147483648 && value <= 2147483647)) {
    throw new TypeError('边的端点必须是 Int32');
  }
  return a <= b ? `${a}:${b}` : `${b}:${a}`;
}

/** MakeDoorLookup：按顺序读取门的边，重复边使用 Dictionary.set_Item 覆盖。 */
export function makeDoorLookup(doors) {
  const lookup = new Map();
  for (const door of doors) {
    for (const edge of door.edges ?? door.attributes?.Edges ?? []) lookup.set(edgeKey(edge.a, edge.b), door);
  }
  return lookup;
}

/** GetDoorOnLine：无对应边时返回 null。 */
export function getDoorOnLine(lookup, a, b) {
  return lookup.get(edgeKey(a, b)) ?? null;
}

/** DuelDoorDefinition.Make 写入的初始属性，之后仍可由游戏行动修改。 */
export function makeDoorFromDefinition({ edges, exteriorRooms = null, interiorRooms = null }) {
  return { edges, open: true, exteriorRooms, interiorRooms };
}
