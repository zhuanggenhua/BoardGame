import { describe, expect, it } from "vitest";
import { bendLeaf } from "../manor/bendLeaf";

describe("剧本书装订与翻动", () => {
  it("固定书脊、不拉伸纸张，两端都落回纸面", () => {
    const count = 26;
    for (let i = 0; i <= 100; i++) {
      const parts = bendLeaf(i / 100, count, 520);
      expect(parts[0].x).toBe(0);
      expect(parts[0].z).toBe(0);
      for (let j = 1; j < parts.length; j++) {
        const dx = parts[j].x - parts[j - 1].x;
        const dz = parts[j].z - parts[j - 1].z;
        expect(Math.hypot(dx, dz)).toBeCloseTo(20);
        expect(parts[j].z).toBeGreaterThanOrEqual(-.00001);
      }
      if (i === 0 || i === 100) {
        const edge = parts[count - 1];
        expect(edge.x).toBeCloseTo(i ? -500 : 500);
        expect(edge.z).toBeCloseTo(0);
      }
    }
  });
  it("跨过书脊时不同部位的法线有差异", () => {
    const middle = bendLeaf(.5, 26, 520);
    expect(middle.some(p => Math.cos(p.angle) > .1)).toBe(true);
    expect(middle.some(p => Math.cos(p.angle) < -.1)).toBe(true);
    expect(middle[25].z).toBeGreaterThan(400);
  });
});
