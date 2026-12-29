import * as T from 'three';
import { buildings } from './campaignAtlas';
import { campaignTerrain, COLS, ROWS, STEP, PAD, smooth, noise } from './campaignTerrain';
import { buildGreatWall } from './campaignWall';
import { QIDAHEN_MAP_WIDTH as W, QIDAHEN_MAP_HEIGHT as H } from './mapRegions';

// 地表以实际高程塑形。海床以下截为水平水面，水深独立控制岸线、浪花和海色。
export function createCampaignGround(overlay: T.Texture) {
    const { z, wood, water, rampart, road } = campaignTerrain();
    const geometry = new T.PlaneGeometry((COLS - 1) * STEP, (ROWS - 1) * STEP, COLS - 1, ROWS - 1);
    const pos = geometry.getAttribute('position'),
        data = new Float32Array(z.length * 4);
    for (let i = 0; i < z.length; i++) {
        const x = (i % COLS) * STEP - PAD,
            y = Math.floor(i / COLS) * STEP - PAD;
        pos.setXYZ(i, x, -y, Math.max(0, z[i]));
        let shade = 0;
        for (let step = 1; step < 50; step += step < 8 ? 1 : 3) {
            const j = i - step - Math.floor(step * 0.6) * COLS;
            if (j < 0 || i % COLS < step) break;
            shade = Math.max(shade, (z[j] - z[i] - step * STEP * 0.85) / (step * STEP + 3));
        }
        data[i * 4] = water[i];
        data[i * 4 + 1] = wood[i];
        data[i * 4 + 2] = smooth(0, 0.52, shade);
        data[i * 4 + 3] = noise(x / 89, y / 89);
    }
    geometry.setAttribute('rampart', new T.BufferAttribute(rampart, 1));
    geometry.setAttribute('road', new T.BufferAttribute(road, 1));
    geometry.computeVertexNormals();
    geometry.setAttribute('biome', new T.BufferAttribute(data, 4));
    const shade = new Float32Array(z.length);
    function shadow(x: number, y: number, r: number, opacity: number) {
        const cx = Math.round((x + PAD) / STEP),
            cy = Math.round((y + PAD) / STEP);
        for (let dy = -Math.ceil(r / STEP); dy <= r / STEP; dy++)
            for (let dx = -Math.ceil(r / STEP); dx <= r / STEP; dx++) {
                const id = cx + dx + (cy + dy) * COLS;
                shade[id] = Math.max(
                    shade[id],
                    opacity * (1 - smooth(0.25, 1, (Math.hypot(dx, dy * 1.15) * STEP) / r)),
                );
            }
    }
    for (const { x, y, scale: s } of buildings) shadow(x + 4 * s, y + 2 * s, 27 * s, 0.68);
    for (let id = 0; id < z.length; id++) {
        if (rampart[id] < 5) {
            const target = id + 2 * COLS + 2;
            shade[target] = Math.max(shade[target], 0.65 * (1 - smooth(2, 5, rampart[id])));
        }
    }
    eachTree((x, y, _z, s) => shadow(x + 2.2 * s, y + 1.6 * s, 6.3 * s, 0.53));
    geometry.setAttribute('occlusion', new T.BufferAttribute(shade, 1));
    const material = new T.ShaderMaterial({
        uniforms: {
            districts: { value: null },
            paint: { value: null },
            political: { value: 0 },
            overview: { value: 1 },
            hoverRegion: { value: 0 },
            overlay: { value: overlay },
            size: { value: new T.Vector2(W, H) },
        },
        vertexShader: `
attribute float road,rampart;
varying vec2 vTrack;
attribute vec4 biome;
attribute float occlusion;
varying float vShadow;
varying vec4 vBiome;
varying vec3 vNormal,vPos;
void main(){vTrack=vec2(rampart,road);vShadow=occlusion;vBiome=biome;vNormal=normal;vPos=position;
gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`,
        fragmentShader: `
varying float vShadow;
varying vec2 vTrack;
uniform sampler2D overlay, districts, paint;
uniform float political, overview, hoverRegion;
uniform vec2 size;
varying vec4 vBiome;
varying vec3 vNormal,vPos;
float hash(vec2 p){
vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
q+=dot(q,q.yzx+33.33);
return fract((q.x+q.y)*q.z);}
float noise(vec2 p){
vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);}
void main(){
vec2 p=vec2(vPos.x,-vPos.y);
vec3 n=normalize(vNormal);
float grain=noise(p*1.73),detail=noise(p*.47),w=vBiome.x+(detail-.5)*1.2;
float h=vPos.z;
vec3 col;
if(w<0.){
float wave=noise(p*vec2(.08,.8)+noise(p*.19));
float curl=noise(p*.026)+noise(p*.009)*.6;
col=mix(vec3(.275,.534,.537),vec3(.085,.212,.288),smoothstep(0.,74.,-w+curl*8.));
col+=vec3(.05,.081,.087)*(.28*wave+.62*curl+.1*detail);
col+=vec3(.135,.18,.18)*smoothstep(.86,.99,wave)*(.23+.62*curl);
col=mix(col,vec3(.77,.8,.711),.67*(1.-smoothstep(.1,1.95,-w+grain*.4)));
}else{
float wide=noise(p*.010);
float variation=noise(p*.034)*.48+.39*wide+.1*detail+.03*grain;
float dry=1.-smoothstep(100.,899.,p.x+wide*156.-p.y*.13);
float north=1.-smoothstep(430.,598.,p.y+p.x*.15-68.);
float steppe=smoothstep(.2,.84,dry*north+.31*wide);
vec3 grass=mix(vec3(.43,.51,.323),vec3(.673,.65,.394),variation);
col=mix(grass,mix(vec3(.532,.438,.306),vec3(.764,.639,.411),variation),steppe);
vec2 field=mat2(.915,-.402,.402,.915)*p/vec2(7.,12.);
float crop=hash(floor(field));
float farm=(1.-smoothstep(15.,19.,h))*smoothstep(.75,1.,n.z)*smoothstep(.33,.61,noise(p*.025))*(1.-north);
col=mix(col,mix(vec3(.478,.53,.302),vec3(.754,.665,.38),crop),farm*.64);
float grove=smoothstep(.493,.735,vBiome.y+.001*h+.12*(1.-smoothstep(9.,31.,vTrack.x)));
vec3 leaf=mix(vec3(.144,.279,.211),vec3(.243,.312,.178),dry);
col=mix(col,leaf,grove*.86);
col=mix(vec3(.74,.65,.489),col,smoothstep(0.,5.,w));
float crag=smoothstep(.18,.71,1.-n.z+(variation-.52)*.3);
float mountain=max(crag*.74,smoothstep(29.,60.,h+variation*5.));
vec3 stone=mix(vec3(.236,.325,.319),vec3(.522,.535,.48),variation*.65+noise(p*.12)*.29);
float seam=noise(p*vec2(.24,.04)+vec2(h*.072,-h*.031));
stone*=.71+.29*seam+.14*detail;
col=mix(col,stone,mountain);
col=mix(col,vec3(.726,.767,.791),smoothstep(71.,115.,h+15.*(n.z-.6)+12.*(variation-.56)));
col=mix(col,vec3(.257,.32,.202),.60*(1.-smoothstep(2.,22.,vTrack.x)));
float trail=(1.-smoothstep(.65,2.38,vTrack.y))*smoothstep(1.,6.,w);
col=mix(col,vec3(.813,.69,.475),trail*.72);
float sun=max(0.,dot(n,normalize(vec3(-1.,.4,1.1))));
col*=vec3(.611,.697,.791)+vec3(.62,.49,.344)*sun*(1.-vBiome.z);
col*= (.955+.047*detail+.056*grain)*(1.-vShadow*.82);
float cloud=smoothstep(.32,.74,noise(p*vec2(.005,.008)+12.)*.73+noise(p*.018)*.27);
col*=mix(vec3(.77,.84,.94),vec3(1.12,1.08,1.015),cloud);
float lowMist=(1.-smoothstep(0.,33.,h))*smoothstep(.44,.8,vBiome.w)*smoothstep(0.,.68,grove);
col=mix(col,vec3(.57,.66,.729),lowMist*.27);
}
vec2 uv=p/size;
float latitude=-(viewMatrix * vec4(vPos, 1.)).z;
float depth=smoothstep(1740.,2250.,latitude);
float wash=political*(.5+.5*overview);
if(min(uv.x,uv.y)>=0.&&max(uv.x,uv.y)<=1.){
vec4 atlas=texture2D(districts,uv);
vec4 key=texelFetch(districts,clamp(ivec2(p),ivec2(0),textureSize(districts,0)-1),0);
float region=floor(key.r*255.+.5);
vec2 sampleAt=vec2(uv.x,1.-uv.y);
vec4 dye=texture2D(paint,sampleAt);
vec3 parchment=vec3(.863,.778,.599);
float luma=dot(col,vec3(.27,.55,.18));
float relief=clamp(.78+luma*.47+detail*.04+grain*.04,.78,1.25);
float isLand=step(.5,region);
// 旧轮盘、表格和外框处渐隐到同一层纸纹。空白像素不产生行政归属或拾取。
float northwest=smoothstep(0.,66.,max(p.x-380.,p.y-371.));
float rim=smoothstep(10.,47.,min(min(p.x,size.x-p.x),p.y))*smoothstep(8.,69.,size.y-p.y);
float paper=mix(.19,.79,wash)*rim;
float districtFade=mix(isLand,1.,smoothstep(0.,8.,w));
vec3 base=mix(parchment,dye.rgb,smoothstep(.2,.98,dye.a)*.9*political*northwest);
col=mix(col,base*relief,paper*districtFade);
if(region>.5){
 float d=atlas.g*15.9375;
 float weight=.66+.34*overview;
 float fringe=1.-smoothstep(0.,12.,d);
 vec3 bank=mix(vec3(.31,.224,.158),base*.52,political);
 float rule=1.-smoothstep(.0,weight*1.42,d);
 float hair=(1.-smoothstep(.0,1.,abs(d-1.52*weight)));
 col=mix(col,bank,.44*fringe);
 col=mix(col,vec3(.996,.888,.652),hair*.36);
 col=mix(col,vec3(.158,.131,.113),.78*rule);
 if(region==hoverRegion){
    col=mix(col,vec3(1.,.885,.52),.24+.69*(1.-smoothstep(.5,2.8,d)));
 }
}
if(hoverRegion>.5 && floor(key.a*255.+.5)==hoverRegion)col=mix(col,vec3(1.,.81,.24),.55);
col=mix(col,vec3(.241,.157,.071),smoothstep(.06,.46,atlas.b));
col=mix(col,vec3(1.,.892,.512),smoothstep(.46,.84,atlas.b));
vec4 mark=texture2D(overlay,sampleAt);
col=mix(col,mark.rgb*(.70+dot(col,vec3(.22,.32,.09))*.7),min(.94,mark.a));
}
float edge=max(max(-p.x,p.x-size.x),max(-p.y,p.y-size.y));
col = mix(col,vec3(.62,.689,.748),depth*(.51-.3*wash));
col=mix(col,vec3(.163,.236,.248),smoothstep(-15.,111.,edge)*.85);
gl_FragColor=vec4(col,1.);
}`,
    });
    return new T.Mesh(geometry, material);
}

// 低多边形建筑使用统一坐标和顶点色合批。每圈檐口沿四角上挑。
function scenery(wall?: ReturnType<typeof buildGreatWall>) {
    const vertices: number[] = wall?.vertices ?? [],
        colors: number[] = wall?.colors ?? [],
        indices: number[] = wall?.indices ?? [];
    const paint = new T.Color();
    function ring(
        x: number,
        y: number,
        z: number,
        w: number,
        d: number,
        height: number,
        taper: number,
        color: number,
        sides = 4,
        yaw = 0,
        curve = 0,
        slope = 0,
    ) {
        const start = vertices.length / 3;
        paint.set(color);
        const co = Math.cos(yaw),
            si = Math.sin(yaw);
        for (let layer = 0; layer < 2; layer++)
            for (let j = 0; j < sides; j++) {
                const a = ((j + 0.5) * Math.PI * 2) / sides,
                    k = (layer ? taper : 1) * (sides === 4 ? 0.7071 : 0.5);
                const dx = Math.cos(a) * w * k,
                    dy = Math.sin(a) * d * k;
                vertices.push(
                    x + dx * co - dy * si,
                    -y + dx * si + dy * co,
                    z + layer * height + dx * slope + (layer ? 0 : curve * Math.abs(Math.sin(a * 2))),
                );
                colors.push(paint.r, paint.g, paint.b);
                if (!layer) {
                    const p = start + j,
                        q = start + ((j + 1) % sides);
                    indices.push(p, q, q + sides, p, q + sides, p + sides);
                    if (j > 0 && j < sides - 1) indices.push(start + sides, p + sides, q + sides);
                }
            }
    }
    function mesh() {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
        g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
        g.setIndex(indices);
        g.computeVertexNormals();
        const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92 }));
        return m;
    }
    return { ring, mesh, vertices, colors, indices };
}
export function createCampaignLandmarks(ruins: Set<string>) {
    const { altitude } = campaignTerrain(),
        { ring, mesh, vertices, colors, indices } = scenery(buildGreatWall(ruins));
    // 用分段翘檐取代一圈圆锥，屋脊沿东西向。主殿黄瓦，地方城池用青瓦。
    function roof(x: number, y: number, z: number, s: number, tile: number) {
        const ridge = 0xd3a751;
        const eave = (a: number, b: number, h: number, t: number, color: number) => {
            const start = vertices.length / 3;
            const paint = new T.Color(color);
            for (let j = 0; j <= 4; j++) {
                const u = j / 4;
                for (let i = 0; i < 8; i++) {
                    const q = [
                        [-1, -1],
                        [0, -1],
                        [1, -1],
                        [1, 0],
                        [1, 1],
                        [0, 1],
                        [-1, 1],
                        [-1, 0],
                    ][i];
                    const dx = q[0] * (1 - u * 0.54) * a,
                        dy = q[1] * (1 - u * 0.96) * b;
                    vertices.push(
                        x + dx * s,
                        -y + dy * s,
                        z + s * (t + h * u * u + Math.abs(q[0] * q[1]) * (1 - u) * 1.08),
                    );
                    const tone = j === 0 ? 0.77 : 1;
                    colors.push(paint.r * tone, paint.g * tone, paint.b * tone);
                    if (j > 0) {
                        const p = start + (j - 1) * 8 + i,
                            v = start + (j - 1) * 8 + ((i + 1) % 8);
                        indices.push(p, v, v + 8, p, v + 8, p + 8);
                    }
                }
            }
        };
        eave(8.2, 5.6, 2.75, 0, 0x7e4627);
        eave(8.35, 5.75, 3.15, 0.42, tile);
        ring(x, y, z + 3.4 * s, 8.6 * s, 0.69 * s, 0.63 * s, 0.94, ridge);
        for (const side of [-1, 1])
            ring(x + side * 4.05 * s, y, z + 3.48 * s, 0.7 * s, 0.85 * s, 1.24 * s, 0.53, ridge);
    }
    function tower(x: number, y: number, z: number, scale: number, floors: number, tile = 0x2d4849) {
        for (let i = 0; i < floors; i++) {
            const s = scale * (1 - i * 0.17);
            ring(x, y, z, 10 * s, 6 * s, 4.2 * s, 1, 0x772d1d);
            for (const side of [-1, 1]) {
                for (let j = -2; j <= 2; j++) {
                    ring(x + j * 2.34 * s, y + side * 3 * s, z, 0.52 * s, 0.55 * s, 4 * s, 0.98, 0xbd4828);
                    if (j !== 2)
                        ring(
                            x + (j + 0.5) * 2.34 * s,
                            y + side * 3.02 * s,
                            z + s,
                            1.75 * s,
                            0.23 * s,
                            1.9 * s,
                            1,
                            0x312923,
                        );
                }
            }
            ring(x, y, z + 3.24 * s, 11 * s, 6.62 * s, 0.7 * s, 1, 0xc18e4a);
            roof(x, y, z + 3.84 * s, s, tile);
            z += 5.65 * s;
        }
    }
    function house(x: number, y: number, z: number, s: number, tile: number) {
        ring(x, y, z - 1.6 * s, 4.9 * s, 4.36 * s, 4.6 * s, 1, 0xbf9c78);
        ring(x, y + 2.2 * s, z, 1.15 * s, 0.15 * s, 2.1 * s, 1, 0x42302a);
        ring(x, y, z + 2.7 * s, 6.12 * s, 5.26 * s, 2.19 * s, 0.34, tile);
        ring(x, y, z + 4.72 * s, 4.94 * s, 0.61 * s, 0.61 * s, 1, tile);
    }

    for (const building of buildings) {
        const { x, y, scale: s, kind } = building;
        const z = altitude(x, y);
        const capital = kind === 'seat';
        if (
            building.kind === 'fort' &&
            ((building.id === 'jinzhou' && ruins.has('jinzhou')) ||
                (building.id === 'city-region-24' && ruins.has('ningyuan')))
        ) {
            ring(x, y, z - 4, 22 * s, 17 * s, 4 + 1.3 * s, 0.84, 0x8d7858);
            continue;
        }
        const width = capital ? 15 : 12,
            depth = capital ? 11.5 : 9;
        ring(x, y, z - 9, 2 * (width + 1.4) * s, 2 * (depth + 1.4) * s, 9 + s, 0.97, 0x96856d);
        for (const side of [-1, 1]) {
            ring(x + side * width * s, y, z, 2 * s, (depth * 2 + 1) * s, 4.25 * s, 0.87, 0xab9e86);
            ring(x, y + side * depth * s, z, (width * 2 + 1) * s, 2 * s, 4.25 * s, 0.9, 0xab9e86);
            for (let i = -width + 1; i < width; i += 2)
                ring(x + i * s, y + side * depth * s, z + 4.25 * s, 1.22 * s, 1.34 * s, 0.87 * s, 1, 0xc2b499);
            for (let i = -depth + 1; i < depth; i += 2)
                ring(x + side * width * s, y + i * s, z + 4.25 * s, 1.34 * s, 1.22 * s, 0.87 * s, 1, 0xc2b499);
            for (const other of [-1, 1]) {
                ring(
                    x + side * width * s,
                    y + other * depth * s,
                    z - 0.5 * s,
                    4.45 * s,
                    4.45 * s,
                    6 * s,
                    0.9,
                    0x9f927a,
                );
                if (capital) tower(x + side * width * s, y + other * depth * s, z + 5.4 * s, 0.35 * s, 1);
            }
            for (let i = -1; i <= 1; i++) {
                house(x + side * (width - 3.52) * s, y + i * 5.2 * s, z + s, s * 0.92, 0x424747);
                if (capital) house(x + side * 5 * s, y + (i * 5.5 + 1) * s, z + s, s * 0.93, 0x394b47);
            }
        }
        ring(x, y - 2 * s, z + s, 14 * s, 9 * s, 1.55 * s, 0.89, 0xdeccad);
        tower(
            x,
            y - 2 * s,
            z + 2.55 * s,
            s * (capital ? 1.15 : 0.83),
            capital ? 2 : 1,
            building.name === '北京' ? 0xb57222 : capital ? 0x245458 : 0x384548,
        );
        ring(x, y + depth * s, z - 0.5 * s, 8 * s, 4.3 * s, 6 * s, 0.89, 0x918067);
        ring(x, y + (depth + 2.2) * s, z, 3.2 * s, 0.4 * s, 3.85 * s, 1, 0x35261e);
        tower(x, y + depth * s, z + 5.48 * s, 0.61 * s, 1);
    }
    return mesh();
}
function eachTree(draw: (x: number, y: number, z: number, s: number, c: number) => void) {
    const { wood, z, water, rampart } = campaignTerrain();
    let state = 1618;
    const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < z.length; i++) {
        const x = (i % COLS) * STEP - PAD,
            y = Math.floor(i / COLS) * STEP - PAD;
        if (
            x < -125 ||
            x > W + 125 ||
            y < -125 ||
            y > H + 125 ||
            z[i] > 53 ||
            water[i] < 4 ||
            wood[i] < (rampart[i] < 31 ? 0.49 : 0.653) ||
            random() > (x > 986 && y > 350 ? 0.055 : 0.135)
        )
            continue;
        const s = 0.39 + random() * 0.62,
            c = random();
        draw(x, y, z[i], s, c);
    }
}
export function createWoodland() {
    const { ring, mesh } = scenery();
    eachTree((x, y, z, s, c) => {
        const tint = noise(x / 27, y / 22) * 0.74 + c * 0.26;
        const color =
            tint < 0.29
                ? 0x886c34
                : tint < 0.43
                  ? 0x586632
                  : tint < 0.55
                    ? 0x3a5433
                    : tint < 0.68
                      ? 0x294732
                      : 0x263f30;
        if (c > 0.57 || z > 32) {
            ring(x, y, z - 1.5, 6.2 * s, 6.2 * s, 7.6 * s, 0.12, color, 6);
            ring(x, y, z + 2.1 * s, 4.6 * s, 4.6 * s, 6.8 * s, 0.02, color, 5);
        } else {
            ring(x, y, z - 1.9, 2 * s, 2 * s, 5.6 * s, 0.6, 0x423c25, 5);
            ring(x, y, z + 1.45 * s, 3.7 * s, 3.7 * s, 3.08 * s, 1.82, color, 6);
            ring(x, y, z + 4.53 * s, 6.72 * s, 6.72 * s, 3.79 * s, 0.49, color, 6);
        }
    });
    return mesh();
}
