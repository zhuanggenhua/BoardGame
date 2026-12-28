import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

export function createProbe(renderer: T.WebGLRenderer) {
    const env = new RoomEnvironment();
    const pmrem = new T.PMREMGenerator(renderer);
    const probe = pmrem.fromScene(env, 0.025);
    env.dispose();
    pmrem.dispose();
    return probe;
}

// The viewport already supplies physical pixels. Apply its DPR once, including after resize.
export function studio(scene: T.Scene, camera: T.OrthographicCamera, renderer: T.WebGLRenderer, suppliedProbe?: { texture: T.Texture; dispose(): void }) {
    const size = new T.Vector2();
    const measure = () => {
        renderer.getDrawingBufferSize(size);
        const scale = Math.min(1, 1920 / Math.max(size.x, size.y, 1));
        size.set(Math.max(1, Math.round(size.x * scale)), Math.max(1, Math.round(size.y * scale)));
    };
    measure();
    let width = size.x,
        height = size.y;
    const probe = suppliedProbe ?? createProbe(renderer);
    const original = scene.environment,
        strength = scene.environmentIntensity,
        exposure = renderer.toneMappingExposure;
    scene.environment = probe.texture;
    scene.environmentIntensity = 0.18;
    renderer.toneMappingExposure = 1.15;
    const shadows: [T.LightShadow, number][] = [];
    scene.traverse((o) => {
        if (o instanceof T.DirectionalLight && o.castShadow) {
            shadows.push([o.shadow, o.shadow.radius]);
            o.shadow.radius = 2.35;
        }
    });
    const composer = new EffectComposer(
        renderer,
        new T.WebGLRenderTarget(size.x, size.y, {
            type: T.HalfFloatType,
            samples: renderer.capabilities.maxSamples >= 2 ? 2 : 0,
        }),
    );
    composer.setPixelRatio(1);
    const beauty = new RenderPass(scene, camera);
    const ao = new GTAOPass(scene, camera, size.x, size.y);
    ao.updateGtaoMaterial({
        radius: 19,
        thickness: 13,
        distanceExponent: 1.7,
        distanceFallOff: 0.83,
        scale: 1.25,
        samples: 12,
        screenSpaceRadius: false,
    });
    ao.updatePdMaterial({ radius: 5, rings: 2, samples: 12 });
    ao.blendIntensity = 0.65;
    // Leave the board background, lamp halos and baked contact decals out of the normal buffer.
    const renderAO = ao.render.bind(ao);
    ao.render = (...args) => {
        const hidden: T.Object3D[] = [];
        scene.traverseVisible((o) => {
            if (o instanceof T.Sprite || (o instanceof T.Mesh && o.material.transparent)) {
                hidden.push(o);
                o.visible = false;
            }
        });
        const bg = scene.background;
        scene.background = null;
        try {
            renderAO(...args);
        } finally {
            scene.background = bg;
            for (const o of hidden) o.visible = true;
        }
    };
    const grade = new ShaderPass({
        uniforms: { tDiffuse: { value: null } },
        vertexShader:
            'varying vec2 uv0;void main(){uv0=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `uniform sampler2D tDiffuse;varying vec2 uv0;
 void main(){
 vec4 base=texture2D(tDiffuse,uv0);
 float luminance=dot(base.rgb,vec3(.2126,.7152,.0722));
 float lit=smoothstep(.03,.55,luminance);
 vec3 tone=mix(vec3(.93,1.045,1.09),vec3(1.03,.994,.927),lit);
 vec3 color=mix(vec3(luminance),base.rgb,.92)*tone;
 gl_FragColor=vec4(color,base.a);
 }`,
    });
    const output = new OutputPass();
    for (const p of [beauty, ao, grade, output]) composer.addPass(p);
    return {
        compile() {
            // RenderPass shades into a linear half-float target. Compiling against
            // the screen generates different color-space and tone-mapping programs.
            const previous = renderer.getRenderTarget();
            try {
                renderer.setRenderTarget(composer.readBuffer);
                return renderer.compileAsync(scene, camera);
            } finally {
                renderer.setRenderTarget(previous);
            }
        },
        render() {
            measure();
            if (width !== size.x || height !== size.y) {
                width = size.x;
                height = size.y;
                composer.setSize(width, height);
            }
            composer.render();
        },
        dispose() {
            for (const [shadow, radius] of shadows) shadow.radius = radius;
            renderer.toneMappingExposure = exposure;
            scene.environment = original;
            scene.environmentIntensity = strength;
            for (const pass of composer.passes) pass.dispose();
            // This Three revision omits these two materials in GTAOPass.dispose().
            ao.gtaoMaterial.dispose();
            ao.blendMaterial.dispose();
            composer.dispose();
            probe.dispose();
        },
    };
}

export function createManorRenderer(scene: T.Scene, camera: T.OrthographicCamera, renderer: T.WebGLRenderer, suppliedProbe?: { texture: T.Texture; dispose(): void }) {
    let pipeline: ReturnType<typeof studio> | undefined;
    const canvas = renderer.domElement;
    function dispose() {
        pipeline?.dispose();
        pipeline = undefined;
        delete canvas.dataset.manorRenderer;
    }
    function fallback(error: unknown) {
        dispose();
        renderer.setRenderTarget(null);
        scene.overrideMaterial = null;
        renderer.autoClear = true;
        console.warn('[Betrayal] Room postprocessing unavailable', error);
    }
    if (renderer.extensions.has('EXT_color_buffer_float')) {
        try {
            pipeline = studio(scene, camera, renderer, suppliedProbe);
        } catch (error) {
            fallback(error);
        }
    }
    return {
        compile: () => pipeline ? pipeline.compile() : renderer.compileAsync(scene, camera),
        render() {
            if (pipeline) {
                try {
                    pipeline.render();
                    canvas.dataset.manorRenderer = 'gtao';
                    return;
                } catch (error) {
                    fallback(error);
                }
            }
            renderer.render(scene, camera);
            canvas.dataset.manorRenderer = 'standard';
        },
        dispose,
    };
}
