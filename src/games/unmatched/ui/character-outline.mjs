// Character_Outline GLES program and MAT_hero_Outline_Allies/Enemies in data.unity3d.
const ally = { size: 0.03999999910593033, color: [0.9372549057, 0.8078431487, 0.7882353067] };
const enemy = { size: 0.05999999865889549, color: [0.2156862766, 0.0235294122, 0.0078431377] };

export function createCharacterOutline(THREE, mesh, isAlly) {
  const source = isAlly ? ally : enemy;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      outlineSize: { value: source.size },
      outlineColor: { value: new THREE.Color(...source.color) },
    },
    side: THREE.BackSide,
    depthTest: true,
    depthWrite: true,
    toneMapped: false,
    vertexShader: `
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      uniform float outlineSize;
      void main() {
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        vec3 worldScale = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
        transformed += normalize(objectNormal) * outlineSize / worldScale;
        #include <project_vertex>
      }
    `,
    fragmentShader: `
      uniform vec3 outlineColor;
      void main() {
        gl_FragColor = vec4(outlineColor, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const outline = mesh.clone(false);
  outline.name = `${mesh.name}-unity-outline`;
  outline.userData.unmatchedOutline = true;
  outline.material = material;
  outline.renderOrder = mesh.renderOrder + 1;
  return outline;
}

export function setCharacterOutlineSide(outline, isAlly) {
  const source = isAlly ? ally : enemy;
  outline.material.uniforms.outlineSize.value = source.size;
  outline.material.uniforms.outlineColor.value.setRGB(...source.color);
}
