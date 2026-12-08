// 在 X、Y 不变的前提下翻转 Z。反转三角形绕序，使反射后的面法线和顶点法线同向。
export function reflectZGeometry({ positions, indices, normals }) {
  const reflectVectors = values => {
    const reflected = values.slice();
    for (let i = 2; i < reflected.length; i += 3) reflected[i] = -reflected[i];
    return reflected;
  };
  const winding = indices.slice();
  for (let i = 0; i < winding.length; i += 3) {
    winding[i + 1] = indices[i + 2];
    winding[i + 2] = indices[i + 1];
  }
  return { positions: reflectVectors(positions), indices: winding, normals: normals && reflectVectors(normals) };
}

// 列主序齐次矩阵 M 转换为 F M F，其中 F = diag(1, 1, -1, 1)。
export function reflectZTransform(matrix) {
  return matrix.map((value, index) => (index % 4 === 2) !== (Math.floor(index / 4) === 2) ? -value : value);
}
