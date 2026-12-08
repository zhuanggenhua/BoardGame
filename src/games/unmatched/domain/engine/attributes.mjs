/** Mod.CompareTo：同一对象相等，非空修正排在 null 之后，否则按 Int32 排序字段比较。 */
export function compareMods(mod, other) {
  if (mod === other) return 0;
  if (other === null) return 1;
  if (![mod.sortOrder, other.sortOrder].every(value => Number.isInteger(value) && value >= -2147483648 && value <= 2147483647)) {
    throw new TypeError('修正排序字段必须是 Int32');
  }
  return mod.sortOrder < other.sortOrder ? -1 : mod.sortOrder > other.sortOrder ? 1 : 0;
}

/** AddMod<Int32>.Apply：空值经过原数值转换后作为零参与加法。 */
export function addInt32Mod(current, amount) {
  if (current !== null && (!Number.isInteger(current) || current < -2147483648 || current > 2147483647)) {
    throw new TypeError('当前值必须是 Int32 或 null');
  }
  if (!Number.isInteger(amount) || amount < -2147483648 || amount > 2147483647) throw new TypeError('修正值必须是 Int32');
  return ((current ?? 0) + amount) | 0;
}

/** MutableAttribute.Set：基值相同且未强制失效时不修改版本。 */
export function setAttributeBase(attribute, value, { forceInvalidate, equals, invalidate }) {
  if (typeof attribute.version !== 'bigint') throw new TypeError('属性版本必须是 Int64');
  if (!forceInvalidate && equals(attribute.baseValue, value)) return;
  attribute.baseValue = value;
  invalidate(attribute);
  attribute.version = BigInt.asIntN(64, attribute.version + 1n);
}

/** ObjectAttributes.SetAttribute：先失效派生缓存，再按定义创建或更新可变属性。 */
export function setEntityAttribute(entity, definition, value, { invalidateDerived, createAttribute, isCompatible, equals, invalidate }) {
  invalidateDerived(entity, definition.key);
  let attribute = entity.attributes.get(definition.key);
  if (attribute === undefined) {
    attribute = createAttribute(definition);
    entity.attributes.set(definition.key, attribute);
  }
  if (!isCompatible(attribute, definition)) throw new TypeError('属性类型不匹配');
  setAttributeBase(attribute, value, { forceInvalidate: false, equals, invalidate });
  return attribute;
}

/** MutableAttribute.AddMod；排序和缓存失效沿用调用方提供的原运行时实现。 */
export function addAttributeMod(attribute, mod, { equals, sortMods, invalidateCachedValues }) {
  if (typeof attribute.version !== 'bigint') throw new TypeError('属性版本必须是 Int64');
  if (attribute.mods === null) attribute.mods = [];
  else if (attribute.mods.some(existing => equals(existing, mod))) throw new Error('属性修正已存在');
  attribute.mods.push(mod);
  sortMods(attribute.mods);
  if (invalidateCachedValues(attribute)) attribute.version = BigInt.asIntN(64, attribute.version + 1n);
}

/** 先重算仅修正值，再重算含基值的实际值；两个缓存均更新后判断是否改变。 */
export function invalidateAttributeCachedValues(attribute, { defaultValue, applyMods, equals }) {
  const oldModValue = attribute.cachedModValue;
  attribute.cachedModValue = applyMods(attribute, defaultValue);
  const modEqual = equals(attribute.cachedModValue, oldModValue);
  const oldValue = attribute.cachedValue;
  attribute.cachedValue = applyMods(attribute, attribute.baseValue);
  return !modEqual || !equals(attribute.cachedValue, oldValue);
}

/** MutableAttribute.ApplyMods 依列表枚举顺序将每个修正应用到前一个结果。 */
export function applyAttributeMods(attribute, initialValue, { enumerateMods, applyMod }) {
  let value = initialValue;
  if (attribute.mods !== null) {
    for (const mod of enumerateMods(attribute.mods)) {
      if (mod === null) throw new Error('属性修正为空');
      value = applyMod(mod, value);
    }
  }
  return value;
}

/** RemoveMod 按修正 ID 找首项并移除；缺失时原函数抛错。 */
export function removeAttributeMod(attribute, id, { idsEqual, invalidateCachedValues }) {
  if (attribute.mods === null) throw new Error('找不到属性修正');
  let index = 0;
  while (index < attribute.mods.length) {
    const candidate = attribute.mods[index];
    if (candidate === null) throw new Error('属性修正为空');
    if (idsEqual(candidate.id, id)) {
      attribute.mods.splice(index, 1);
      if (invalidateCachedValues(attribute)) attribute.version = BigInt.asIntN(64, attribute.version + 1n);
      return candidate;
    }
    index++;
  }
  throw new Error('找不到属性修正');
}

/** ObjectAttributes.AddMod 和 RemoveMod 均先确保属性存在，再委托本地可变属性。 */
export function addEntityMod(entityAttributes, definition, mod, { ensureHasAttribute, getLocalAttribute, addMod }) {
  ensureHasAttribute(entityAttributes, definition);
  const attribute = getLocalAttribute(entityAttributes, definition);
  if (attribute === null) throw new Error('找不到本地可变属性');
  addMod(attribute, mod);
}

/** EnsureHasAttribute 在首次本地化时复制当前可见属性，然后设置本地属性。 */
export function ensureEntityAttribute(entityAttributes, definition, { hasAttribute, getVisibleAttribute, getKey, copyAttribute, setLocalAttribute }) {
  if (hasAttribute(entityAttributes, definition)) return;
  const inherited = getVisibleAttribute(entityAttributes, definition);
  const key = getKey(definition);
  entityAttributes.actualAttributes.add(key);
  const local = copyAttribute(definition, inherited);
  setLocalAttribute(entityAttributes, local);
}

export function removeEntityMod(entityAttributes, definition, id, { ensureHasAttribute, getLocalAttribute, removeMod }) {
  ensureHasAttribute(entityAttributes, definition);
  const attribute = getLocalAttribute(entityAttributes, definition);
  if (attribute === null) throw new Error('找不到本地可变属性');
  return removeMod(attribute, id);
}
