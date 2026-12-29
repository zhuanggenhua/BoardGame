import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Scene } from 'three';
import { expect, it } from 'vitest';
import { createBanishment } from '../manor/banishment';

it('退场跟随木乃伊，停留在结算时不重播，回退后重新开始', () => {
    const scene = new Scene();
    const fx = createBanishment(scene);
    const model = new Group();
    model.position.set(72, 0, -85);
    model.add(new Mesh(new BoxGeometry(8, 17, 10), new MeshBasicMaterial()));
    const effect = scene.children[0];
    fx.begin('roll-1');
    expect(fx.draw(model, 100, 16, false)).toBe(0);
    expect(effect.position.equals(model.position)).toBe(true);
    fx.begin('roll-1');
    expect(fx.draw(model, 925, 16, false)).toBeCloseTo(.5);
    expect(effect.visible).toBe(true);
    fx.begin('roll-1');
    expect(fx.draw(model, 2100, 16, false)).toBe(1);
    expect(effect.visible).toBe(false);
    fx.begin(undefined);
    fx.begin('roll-1');
    expect(fx.draw(model, 2500, 16, false)).toBe(0);
    fx.begin('roll-2');
    expect(fx.draw(model, 2550, 16, true)).toBe(1);
    expect(effect.visible).toBe(false);
    fx.dispose();
    expect(scene.children).toHaveLength(0);
});
