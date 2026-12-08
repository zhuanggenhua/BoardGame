import { addAttributeMod, compareMods } from './attributes.mjs';

/** 原 ArraySortHelper 的 IntroSort；相等项不保证稳定。 */
export function introSort(array, lo, hi, depthLimit, compare) {
  const swap = (a, b) => { const v = array[a]; array[a] = array[b]; array[b] = v; };
  const swapIfGreater = (a, b) => { if (a !== b && compare(array[a], array[b]) > 0) swap(a, b); };
  const insertionSort = (first, last) => {
    for (let i = first; i < last; i++) {
      const value = array[i + 1];
      let j = i;
      while (j >= first && compare(value, array[j]) < 0) { array[j + 1] = array[j]; j--; }
      array[j + 1] = value;
    }
  };
  const downHeap = (i, n, first) => {
    const value = array[first + i - 1];
    while (i <= Math.floor(n / 2)) {
      let child = 2 * i;
      if (child < n && compare(array[first + child - 1], array[first + child]) < 0) child++;
      if (compare(value, array[first + child - 1]) >= 0) break;
      array[first + i - 1] = array[first + child - 1];
      i = child;
    }
    array[first + i - 1] = value;
  };
  const heapSort = (first, last) => {
    const n = last - first + 1;
    for (let i = Math.floor(n / 2); i >= 1; i--) downHeap(i, n, first);
    for (let i = n; i > 1; i--) { swap(first, first + i - 1); downHeap(1, i - 1, first); }
  };
  const partition = (first, last) => {
    const mid = first + Math.floor((last - first) / 2);
    swapIfGreater(first, mid); swapIfGreater(first, last); swapIfGreater(mid, last);
    const pivot = array[mid];
    swap(mid, last - 1);
    let left = first, right = last - 1;
    while (left < right) {
      do { left++; } while (compare(array[left], pivot) < 0);
      do { right--; } while (compare(pivot, array[right]) < 0);
      if (left >= right) break;
      swap(left, right);
    }
    swap(left, last - 1);
    return left;
  };
  while (hi > lo) {
    const size = hi - lo + 1;
    if (size <= 16) {
      if (size === 2) swapIfGreater(lo, hi);
      else if (size === 3) { swapIfGreater(lo, hi - 1); swapIfGreater(lo, hi); swapIfGreater(hi - 1, hi); }
      else if (size > 3) insertionSort(lo, hi);
      return;
    }
    if (depthLimit === 0) { heapSort(lo, hi); return; }
    depthLimit--;
    const p = partition(lo, hi);
    introSort(array, p + 1, hi, depthLimit, compare);
    hi = p - 1;
  }
}

/** MutableAttribute.AddMod 对修正列表调用的默认比较排序。 */
export function sortAttributeMods(mods) {
  if (mods.length < 2) return;
  const depthLimit = 2 * (32 - Math.clz32(mods.length));
  introSort(mods, 0, mods.length - 1, depthLimit, compareMods);
}

/** 将已恢复的原排序接入属性修正添加；相等判定与缓存重算仍由实体系统提供。 */
export function addOrderedAttributeMod(attribute, mod, { equals, invalidateCachedValues }) {
  return addAttributeMod(attribute, mod, { equals, invalidateCachedValues, sortMods: sortAttributeMods });
}
