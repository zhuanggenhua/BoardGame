// @asset-pipeline-allow 离屏 WebGL2 材质处理器需将已解析贴图 URL 加载为 HTMLImageElement 传入 texImage2D
// 离屏处理静态 UI 贴图，没有世界相机。sRGB 纹理由 GPU 解码，输出时只编码一次。
const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform bool additive;
uniform vec2 size;
in vec2 uv;
out vec4 result;
vec3 encode(vec3 c) {
  return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, lessThanEqual(c, vec3(0.0031308)));
}
// frm_CardGlow 是 256 方图，保持四边 50 像素。
vec2 slice(vec2 p) {
  vec2 center = 50.0 + (p - 50.0) * 156.0 / (size - 100.0);
  return mix(mix(center, p, lessThan(p, vec2(50.0))), 256.0 - size + p, greaterThan(p, size - 50.0)) / 256.0;
}
void main() {
  vec4 texel = texture(picture, additive ? slice(uv * size) : uv);
  if (additive) {
    vec4 tint = vec4(0.1764705926, 0.9725490212, 1., 1.);
    float a = texel.a * roundEven(tint.a * 255.) / 255.;
    // 预乘后的 RGB 存为不透明加数，避免浏览器再次乘 alpha。
    result = vec4(encode(texel.rgb * tint.rgb * a), 1.);
  } else {
    float y = dot(texel.rgb * 0.3000000119, vec3(0.212672904, 0.715152204, 0.0721750036));
    result = vec4(encode(vec3(y)), texel.a);
  }
}`;

function createProcessor() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: false });
  if (!gl) throw new Error('Unmatched UI 材质需要 WebGL2');
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return {
    draw(image, additive) {
      canvas.width = additive ? 324 - 68 : image.naturalWidth;
      canvas.height = additive ? 458 - 106 : image.naturalHeight;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(gl.getUniformLocation(program, 'size'), canvas.width, canvas.height);
      gl.uniform1i(gl.getUniformLocation(program, 'additive'), Number(additive));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return canvas.toDataURL();
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

export function createHudMaterials(root, id, glowUrl) {
  let processor, disposed = false;
  const cache = new Map();
  const deadlines = new Map();
  const filters = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  filters.setAttribute('width', '0');
  filters.setAttribute('height', '0');
  filters.style.position = 'absolute';
  root.append(filters);

  function process(url, additive = false) {
    if (!cache.has(url)) {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = url;
      cache.set(url, image.decode().then(() => {
        if (disposed) return;
        processor ??= createProcessor();
        return processor.draw(image, additive);
      }));
    }
    return cache.get(url);
  }

  function grayscale(container, key, selector, active, delay) {
    if (!active) { deadlines.delete(key); return; }
    if (!deadlines.has(key)) deadlines.set(key, performance.now() + delay);
    const remaining = deadlines.get(key) - performance.now();
    for (const image of container.querySelectorAll(selector)) {
      const url = image.src;
      if (image.dataset.material === 'Grayscale' && image.dataset.materialOutput === url) continue;
      process(url).then(result => {
        const apply = () => {
          if (disposed || !image.isConnected || image.src !== url) return;
          image.src = result;
          image.dataset.material = 'Grayscale';
          image.dataset.materialInput = url;
          image.dataset.materialOutput = result;
        };
        if (remaining <= 0) apply();
        else setTimeout(apply, Math.max(0, deadlines.get(key) - performance.now()));
      }).catch(error => console.error('Grayscale', url, error));
    }
  }

  function update(container, player, hero) {
    grayscale(container, player.id + '-health', '.self-heart img, .opponent-source-heart img, .team-source-heart img', hero?.defeated, 450);
    grayscale(container, player.id + '-player', '.self-splash, .opponent-source-portrait, .self-source-texture, .opponent-source-texture, .self-source-backer, .self-source-backer-phone, .opponent-source-backer, .opponent-source-backer-phone, .team-source-portrait, .team-source-texture, .team-source-backer, .tracker-backer', player.eliminated, 100);
  }

  // Chromium 对 rotateY 后的 backdrop-filter 按屏幕轴裁剪。先把发光图变换到
  // 战斗面板坐标，再在未旋转的图层上与真实背景做 linearRGB One/One 加法。
  function alignGlow(slot, glow, image) {
    const panel = slot.closest('.combat-side-wing').parentElement;
    const area = panel.getBoundingClientRect(), box = slot.getBoundingClientRect();
    const scale = slot.parentElement.getBoundingClientRect().width / slot.parentElement.offsetWidth;
    const m = new DOMMatrixReadOnly(getComputedStyle(slot).transform);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(box.width);
    canvas.height = Math.ceil(box.height);
    const ctx = canvas.getContext('2d');
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(scale, scale);
    ctx.transform(m.a, m.b, m.c, m.d, 0, 0);
    ctx.drawImage(image, -image.width / 2, -image.height / 2 - 5);
    filters.innerHTML = `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="linearRGB">
      <feImage href="${canvas.toDataURL()}" preserveAspectRatio="none" result="glow"/>
      <feComposite in="SourceGraphic" in2="glow" operator="arithmetic" k2="1" k3="1"/>
    </filter>`;
    Object.assign(glow.style, { left: `${box.left - area.left}px`, top: `${box.top - area.top}px`,
      width: `${box.width}px`, height: `${box.height}px`, backdropFilter: `url(#${id})` });
    panel.append(glow);
  }

  let glowImage;
  function bindDefense(card, choose) {
    card.style.touchAction = 'none';
    card.ondragstart = () => false;
    glowImage ??= process(glowUrl, true).then(async url => {
      if (disposed) return;
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    });
    let origin, glow, target, dragged = false;
    card.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary) return;
      origin = event;
      dragged = false;
      card.setPointerCapture(event.pointerId);
    });
    card.addEventListener('pointermove', event => {
      if (!origin || origin.pointerId !== event.pointerId || dragged ||
          Math.hypot(event.clientX - origin.clientX, event.clientY - origin.clientY) <= 12) return;
      const slot = root.querySelector('.combat-defender-slot:has(.combat-empty-shield)');
      if (!slot) return;
      dragged = true;
      target = slot;
      glow = document.createElement('div');
      glow.className = 'defender-drag-target';
      const current = glow;
      glowImage.then(image => {
        if (image && glow === current && slot.isConnected) alignGlow(slot, current, image);
      }).catch(error => console.error('UI/Additive', error));
    });
    function finish(event) {
      if (origin?.pointerId !== event.pointerId) return;
      origin = null;
      const bounds = target?.isConnected && target.getBoundingClientRect();
      target = null;
      glow?.remove();
      glow = null;
      if (event.type === 'pointerup' && bounds && event.clientX >= bounds.left && event.clientX <= bounds.right &&
          event.clientY >= bounds.top && event.clientY <= bounds.bottom) choose();
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) card.addEventListener(type, finish);
    card.addEventListener('click', event => {
      if (!dragged || event.detail === 0) return;
      event.stopImmediatePropagation();
      event.preventDefault();
    }, true);
  }
  return { update, bindDefense, dispose() { disposed = true; processor?.dispose(); cache.clear(); filters.remove(); } };
}
