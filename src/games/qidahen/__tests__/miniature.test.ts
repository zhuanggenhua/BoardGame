import { describe, expect, it } from 'vitest';
import { miniatureKey, sculptArmy, tileFace } from '../ui/armySculpture';

const levels = [1, 2, 3, 4];
const troops = ['infantry', 'cavalry', 'artillery'] as const;
type MeshData = ReturnType<typeof sculptArmy>;

function expectValidMesh(mesh: MeshData) {
    const { position, normal, color } = mesh.attributes;
    expect(position.count).toBeGreaterThan(0);
    for (const attribute of [position, normal, color]) {
        expect(attribute.itemSize).toBe(3);
        expect(attribute.count).toBe(position.count);
        expect(attribute.array.every(Number.isFinite)).toBe(true);
    }
    let maxNormalError = 0;
    for (let i = 0; i < normal.count; i++) {
        const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
        maxNormalError = Math.max(maxNormalError, Math.abs(length - 1));
    }
    expect(maxNormalError).toBeLessThan(0.001);
    expect(mesh.index!.count).toBeGreaterThan(0);
    expect(mesh.index!.count % 3).toBe(0);
    expect(mesh.index!.array.every(index => index < position.count)).toBe(true);
    mesh.computeBoundingBox();
    const { min, max } = mesh.boundingBox!;
    for (const axis of ['x', 'y', 'z'] as const) expect(max[axis]).toBeGreaterThan(min[axis]);
}

// 比较生成结果，不把具体轮廓、顶点数或配色固化成快照。
function sameGeometry(a: MeshData, b: MeshData) {
    const left = a.attributes.position.array;
    const right = b.attributes.position.array;
    return left.length === right.length && left.every((value, i) => value === right[i]);
}

describe('七大恨棋子模型与可见信息', () => {
    it('TTS 正面沿用实际兵牌身份，暗兵不能带正面图', () => {
        const face = 'qidahen/units/ming-chuanbing-unit';
        expect(tileFace('infantry', 'ming', face)).toContain('ming-chuanbing-unit.webp');
        expect(tileFace('standard', 'ming', face)).toBe('');
        expect(tileFace('artillery', 'ming')).toContain('ming-regular-artillery-unit.webp');
    });
    it('士气取原牌朝上的点数，四种等级的兵块都保持方正', () => {
        const edges = [[-1,0], [0,1], [1,0], [0,-1]];
        for(const level of levels){
            const tile = sculptArmy('infantry','ming',level);
            const {position,uv,normal}=tile.attributes;
            const [dx,dy]=edges[level-1];
            let inspected=0;
            for(let i=0;i<position.count;i++){
                if(normal.getZ(i)<.99)continue;
                const height=dx*(uv.getX(i)-.5)*2+dy*(uv.getY(i)-.5)*2;
                expect(position.getY(i)).toBeCloseTo(height,4);
                inspected++;
            }
            expect(inspected).toBeGreaterThan(0);
            tile.computeBoundingBox();
            const box=tile.boundingBox!;
            expect(box.max.x-box.min.x).toBeCloseTo(box.max.y-box.min.y,3);
            expect(box.max.z-box.min.z).toBeCloseTo(.5,3);
            tile.dispose();
        }
    });

    it.each(troops)('%s 的四个公开等级各有不同的实体模型', kind => {
        const models = levels.map(level => sculptArmy(kind, 'ming', level));
        try {
            for (const [i, model] of models.entries()) {
                expectValidMesh(model);
                for (const other of models.slice(0, i)) expect(sameGeometry(model, other)).toBe(false);
            }
        } finally {
            models.forEach(model => model.dispose());
        }
    });

    it('公开兵模按阵营、兵种、等级区分缓存，缺失等级不借用某一级', () => {
        const keys = ['ming', 'jin', 'mongol', 'neutral'] as const;
        const variants = keys.flatMap(faction => troops.flatMap(kind =>
            [undefined, ...levels].map(level => miniatureKey(kind, faction, level))));
        expect(new Set(variants).size).toBe(variants.length);
    });

    it.each(['standard', 'population'] as const)('%s 不从等级派生缓存、几何或涂装', kind => {
        const base = sculptArmy(kind, 'jin');
        try {
            expectValidMesh(base);
            for (const level of levels) {
                expect(miniatureKey(kind, 'jin', level)).toBe(miniatureKey(kind, 'jin'));
                const model = sculptArmy(kind, 'jin', level);
                try {
                    for (const attribute of ['position', 'normal', 'color']) {
                        const expected = base.getAttribute(attribute).array;
                        const actual = model.getAttribute(attribute).array;
                        expect(actual.length).toBe(expected.length);
                        expect(actual.every((value, i) => value === expected[i])).toBe(true);
                    }
                    expect(model.index!.count).toBe(base.index!.count);
                    expect(model.index!.array.every((value, i) => value === base.index!.array[i])).toBe(true);
                } finally {
                    model.dispose();
                }
            }
        } finally {
            base.dispose();
        }
    });

    it('人口有独立模型和缓存，不会复用暗兵或明兵', () => {
        const population = sculptArmy('population', 'neutral');
        const kinds = ['standard', ...troops] as const;
        const armies = kinds.map(kind => sculptArmy(kind, 'neutral'));
        try {
            for (const [i, kind] of kinds.entries()) {
                expect(miniatureKey('population', 'neutral')).not.toBe(miniatureKey(kind, 'neutral'));
                expect(sameGeometry(population, armies[i])).toBe(false);
            }
        } finally {
            population.dispose();
            armies.forEach(model => model.dispose());
        }
    });
});
