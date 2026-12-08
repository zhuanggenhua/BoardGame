/**
 * 可确定性复现的伪随机数源，对齐原引擎对洗牌与随机选择的独立随机流需求。
 */
export function createSeededRng(seed = 1) {
  let state = (Number(seed) >>> 0) || 1;
  return {
    get state() {
      return state;
    },
    set state(next) {
      state = (Number(next) >>> 0) || 1;
    },
    nextFloat() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    nextInt(maxExclusive) {
      if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
        throw new RangeError(`无效随机上限: ${maxExclusive}`);
      }
      return Math.floor(this.nextFloat() * maxExclusive);
    },
  };
}
