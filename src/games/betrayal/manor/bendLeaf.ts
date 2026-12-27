// Integrate tangent vectors from the bound edge. Every segment keeps the
// same arc length, including on a backwards turn or a cancelled drag.
export function bendLeaf(progress: number, count: number, width: number) {
  const t = Math.max(0, Math.min(1, progress));
  const lift = Math.sin(Math.PI * t);
  const step = width / count;
  let x = 0;
  let z = 0;
  return Array.from({ length: count }, (_, i) => {
    const radius = (i + .5) / count;
    // The fore edge leads as the reader lifts it. The root overtakes it
    // after the sheet crosses the binding, then the tip settles last.
    const angle = Math.PI * t + lift * (.27 + (radius - .5) * 1.4 * Math.cos(t * Math.PI)
      + .52 * Math.sin(Math.PI * (radius - .58)) - .17 * Math.sin(2 * Math.PI * radius));
    const part = { x, z, angle };
    x += step * Math.cos(angle);
    z += step * Math.sin(angle);
    return part;
  });
}
