// Character_Sidekick_fresnel 的自发光项；光照仍由现有材质负责。
export function applySidekickFresnel(THREE, material, mask, source) {
  if (!material.map) throw new Error('随从材质缺少原始漫反射贴图');
  mask.flipY = false;
  mask.wrapS = material.map.wrapS;
  mask.wrapT = material.map.wrapT;
  mask.colorSpace = THREE.NoColorSpace;
  mask.needsUpdate = true;
  material.onBeforeCompile = shader => {
    shader.uniforms.unmatchedFresnelMask = { value: mask };
    shader.uniforms.unmatchedFresnelColor = { value: new THREE.Vector3(...source.color) };
    shader.uniforms.unmatchedFresnelPower = { value: source.power };
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nuniform sampler2D unmatchedFresnelMask;\nuniform vec3 unmatchedFresnelColor;\nuniform float unmatchedFresnelPower;',
    ).replace(
      '#include <lights_fragment_begin>',
      `#include <lights_fragment_begin>
      float sourceFresnel = pow(1.0 - clamp(dot(normalize(normal), geometryViewDir), 0.0, 1.0), unmatchedFresnelPower);
      totalEmissiveRadiance += texture2D(unmatchedFresnelMask, vMapUv).r * unmatchedFresnelColor * sourceFresnel;`,
    );
  };
  material.customProgramCacheKey = () => 'unmatched-sidekick-fresnel-v1';
  material.needsUpdate = true;
}
