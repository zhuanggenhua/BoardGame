import * as T from 'three';
import { type Engagement, type FieldUnit, fieldLevel, strikeKind, flightSeconds, lossFrame } from './campaignBattle';
import { campaignTerrain, type CampaignLens, type GroundPoint, pickGround, projectGround } from './campaignTerrain';
import { createBattleFX } from './campaignBattleFX';

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => {
    const t = clamp(x);
    return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const mean = (points: GroundPoint[], fallback: GroundPoint) =>
    points.length
        ? {
              x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
              y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
          }
        : fallback;

export function mountCampaignBattle(
    field: Engagement,
    initial: CampaignLens,
    scene: T.Scene,
    anchors: ReadonlyMap<string, GroundPoint>,
    shape: (unit: FieldUnit, level?: number) => T.BufferGeometry,
    paint: (unit: FieldUnit) => T.Material,
    shadowGeometry: T.BufferGeometry,
    shadowMaterial: T.Material,
    canvas: HTMLCanvasElement,
) {
    const root = new T.Group();
    scene.add(root);
    const fx = createBattleFX(root);
    const startAt = performance.now();
    const startPoint = (u: FieldUnit) => anchors.get(u.id) ?? u;
    const side = (s: FieldUnit['side']) => field.units.filter((u) => u.side === s);
    const a = mean(side('attacker').map(startPoint), initial),
        b = mean(side('defender').map(startPoint), initial);
    const center = mean([a, b], initial);
    const dx = b.x - a.x,
        dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    const bearing = length > 10 ? Math.atan2(-dy, dx) : initial.yaw;
    // 就近转向，保留部队原来在画面左右的关系。
    let turn = angle(bearing - initial.yaw);
    const reverse = Math.abs(turn) > Math.PI / 2;
    if (reverse) turn = angle(turn + Math.PI);
    const yaw = initial.yaw + turn;
    const ux = Math.cos(yaw),
        uy = -Math.sin(yaw);
    const span = Math.max(292, Math.min(595, length * 2.27));
    const isGun = (u: FieldUnit) => u.kind === 'artillery';
    // 为前排与炮位分别排队。按镜头射线落在地表，避免山脊把相邻两排投影到一起。
    const files = (u: FieldUnit) => side(u.side).filter((other) => isGun(u) === isGun(other));
    const rows = Math.min(5, Math.max(1, ...field.units.map((u) => files(u).length)));
    const unitSize = span * Math.min(0.044, 0.116 / rows);
    const focusLens = {
        x: center.x + ux * span * 0.113 + uy * span * 0.076,
        y: center.y + uy * span * 0.113 - ux * span * 0.076,
        width: span,
        height: (span * initial.height) / initial.width,
        tilt: 0.916,
        yaw,
    };
    const ground = (along: number, lateral: number) =>
        pickGround(focusLens, {
            x: focusLens.x + along - span * 0.113,
            y: focusLens.y + lateral + span * 0.061,
        });
    const altitude = campaignTerrain().altitude;
    const actors = field.units.map((unit) => {
        const sign = (unit.side === 'attacker' ? 1 : -1) * (reverse ? -1 : 1);
        const rank = files(unit);
        const column = rank.indexOf(unit);
        const lanes = Math.min(5, rank.length);
        const lane = (column % lanes) - (Math.min(lanes, rank.length - Math.floor(column / lanes) * lanes) - 1) / 2;
        const lateral = lane * unitSize * 3.38;
        const back = Math.floor(column / lanes) * 2.32;
        const along = -sign * (span * (isGun(unit) ? 0.269 : 0.148) + unitSize * (back + lane * 0.58));
        const from = startPoint(unit);
        const home = ground(along, lateral);
        const contacts: GroundPoint[] = [];
        const model = new T.Mesh(shape(unit, unit.level), paint(unit));
        const shadow = new T.Mesh(shadowGeometry, shadowMaterial);
        root.add(model, shadow);
        return {
            unit,
            sign,
            model,
            shadow,
            from,
            home,
            contacts,
            turns: [] as number[],
            lateral,
            column,
            aim: new T.Vector3(),
            tip: new T.Vector3(),
        };
    });
    // 出手的部队和实际承伤的守军先占同一条接战线。未轮到的预备队留在后面。
    const fronts = field.stages.map((stage, index) => {
        const line = (faction: FieldUnit['side']) =>
            actors.filter(
                ({ unit }) => unit.side === faction && !isGun(unit) && fieldLevel(field, unit, index - 1) !== 0,
            );
        const attacking = line('attacker'),
            defending = line('defender');
        const depth = Math.max(
            ...[attacking, defending].map((line) => line.filter((a) => strikeKind(stage, a.unit)).length),
        );
        const active = new Set<FieldUnit>();
        // 兵力不等时，人数较少的一侧仍与另一侧对齐。额外的纵深部队向最近交锋处侧身。
        const width = Math.min(5, depth);
        const slots = (n: number) => {
            if (n <= 1) return [Math.floor((width - 1) / 2)];
            return Array.from({ length: n }, (_, i) => Math.round((i * (width - 1)) / (n - 1)));
        };
        for (const group of [attacking, defending]) {
            const priority = (u: FieldUnit) => (strikeKind(stage, u) ? 2 : stage.losses?.[u.id] != null ? 1 : 0);
            group.sort((a, b) => priority(b.unit) - priority(a.unit));
            const fighters = group.slice(0, depth).sort((a, b) => a.lateral - b.lateral);
            const opposite = group === attacking ? defending : attacking;
            const otherSlots = slots(Math.min(depth, opposite.length, 5));
            fighters.forEach((actor, i) => {
                active.add(actor.unit);
                const row = i % 5;
                const across = Math.min(5, fighters.length - 5 * Math.floor(i / 5));
                const pos = slots(across)[row];
                const nearest = otherSlots.reduce((a, b) => (Math.abs(a - pos) <= Math.abs(b - pos) ? a : b));
                const lane = (pos - (width - 1) / 2) * unitSize * 3.24;
                actor.turns[index] = Math.sign(pos - nearest) * 0.76;
                const reach = (actor.unit.kind === 'cavalry' ? 1.23 : 0.99) + Math.floor(i / 5) * 2.43;
                actor.contacts[index] = ground(-actor.sign * unitSize * reach, lane);
            });
        }
        return active;
    });
    const light = new T.PointLight(0xffaa4a, 0, unitSize * 7, 1.6);
    root.add(light);
    canvas.dataset.combatants = JSON.stringify(actors.map(({ unit }) => unit.id));
    function sample(now: number) {
        const stage = field.stages[field.index];
        if (!stage) return initial;
        const still = field.reduced;
        const moving = field.movingAt ? (now - field.movingAt) / 1000 : 0;
        const impact = field.impactAt ? (now - field.impactAt) / 1000 : -1;
        const exit = !field.holdForInput && field.index === field.stages.length - 1 ? ease((impact - 1.19) / 0.335) : 0;
        const focus = still ? 1 : ease((now - startAt) / 655) * (1 - exit);
        const hit = impact >= 0;
        const fire = stage.phase === 'artillery';
        const push = still ? 0 : Math.sin(clamp(impact / 0.34) * Math.PI) * 0.007;
        const w = mix(initial.width, span * (1 - push), focus);
        const lens = {
            x: mix(initial.x, focusLens.x, focus),
            y: mix(initial.y, focusLens.y, focus),
            width: w,
            height: (w * initial.height) / initial.width,
            tilt: mix(initial.tilt, focusLens.tilt, focus),
            yaw: initial.yaw + turn * focus,
        };
        fx.begin();
        light.intensity = 0;
        let contactMade = false;
        const front = fronts[field.index];
        for (const actor of actors) {
            const { model, unit, home, shadow, sign, from, column } = actor;
            const contact = actor.contacts[field.index] ?? home;
            const last = fieldLevel(field, unit, field.index - 1);
            const next = fieldLevel(field, unit, field.index);
            const hitTime = still && hit ? Infinity : impact - flightSeconds(stage);
            const kind = strikeKind(stage, unit);
            const hurt = hitTime >= 0 && next != null && last != null && next < last;
            const gun = kind === 'artillery';
            const horse = kind === 'cavalry';
            const time = moving - column * 0.038;
            const live = last !== 0;
            const recoil = hurt && !still ? Math.sin(clamp(hitTime / 0.45) * Math.PI) : 0;
            const attack = kind && !still && live;
            const lunge = attack && !gun ? ease(time / (horse ? 0.8 : 0.96)) * (1 - ease((impact - 0.18) / 0.68)) : 0;
            const approaching = attack && !gun ? Math.sin(clamp(time / 0.9) * Math.PI) : 0;
            const brace =
                !attack && front.has(unit) && !still
                    ? ease((time - 0.16) / 0.65) * (1 - ease((impact - 0.23) / 0.58))
                    : 0;
            if (lunge > 0.9) contactMade = true;
            const thrust = attack && !gun ? Math.sin(clamp(impact / 0.285) * Math.PI) : 0;
            const kick = attack && gun ? Math.sin(clamp(impact / 0.36) * Math.PI) : 0;
            const advance = sign * unitSize * (thrust * 0.31 - recoil * 0.85 - kick * 0.36);
            const step = Math.max(lunge, brace);
            const x = mix(from.x, mix(home.x, contact.x, step) + ux * advance, focus);
            const y = mix(from.y, mix(home.y, contact.y, step) + uy * advance, focus);
            const z = altitude(x, y) + 0.42;
            const frame = hurt ? lossFrame(last, next, hitTime, !!field.guided) : undefined;
            const fall = frame?.fall ?? 0;
            const s = mix(11.5, unitSize, focus) * (1 - 0.36 * fall);
            const hop = approaching * Math.abs(Math.sin(time * (horse ? 23 : 15))) * (horse ? 0.24 : 0.08);
            model.visible = shadow.visible = live;
            model.scale.setScalar(s);
            model.position.set(x, -y, z + (hop + recoil * 0.13 + 0.55) * s);
            // 兵牌保持正面朝向玩家，前冲和受击时整块倾转。
            model.rotation.set(
                lens.tilt - 0.41 + kick * 0.18 - fall * 1.18,
                sign * (thrust * 0.28 - recoil * 0.43 + hop * 0.28),
                lens.yaw + sign * (step * (actor.turns[field.index] ?? 0) * 0.22 + fall * 0.32),
                'ZXY',
            );
            if (frame?.turn) model.rotateZ(frame.turn);
            shadow.position.set(x + s * 0.12, -y - s * 0.14, z - 0.15);
            shadow.scale.set(s * 3.22, s * 2.62, 1);
            if (!live) {
                if (unit.tag) unit.tag.style.visibility = 'hidden';
                continue;
            }
            // 炮弹飞行途中仍显示原士气，落地才让战损浮现。
            if (unit.tag) {
                unit.tag.toggleAttribute('data-in-flight', hitTime < 0 && !still && next !== last);
                const rank = unit.tag.querySelector('b');
                if (rank && frame && last != null) {
                    const text = Array.from({length:last - frame.rank + 1}, (_,i)=>last-i).join(' → ');
                    if (rank.textContent !== text) rank.textContent = text;
                }
            }
            model.geometry = shape(unit, frame ? Math.max(1, frame.rank) : last);
            model.localToWorld(actor.aim.set(0, 0, 0.39));
            if (approaching > 0.1)
                for (let i = 0; i < 6; i++) {
                    const t = (moving * 3 + i / 6) % 1;
                    fx.dot(
                        x - ux * sign * t * s * 2,
                        -y + uy * sign * t * s * 2,
                        z + t * s * 0.62,
                        s * (0.45 + t),
                        0xdfc58d,
                        0.55 * (1 - t) * approaching,
                    );
                }
            if (unit.tag) {
                const p = projectGround(lens, { x, y });
                unit.tag.style.left = 50 + (100 * (p.x - lens.x - sign * s * 1.03)) / lens.width + '%';
                unit.tag.style.top = 50 + (100 * (p.y - lens.y + s * 0.47)) / lens.height + '%';
                unit.tag.style.visibility = live && focus > 0.6 ? 'visible' : 'hidden';
                unit.tag.dataset.rendered = 'true';
            }
        }
        if (hit && !still) {
            for (const actor of actors) {
                const { unit, tip, model, aim } = actor;
                if (!model.visible) continue;
                const kind = strikeKind(stage, unit);
                const last = fieldLevel(field, unit, field.index - 1),
                    next = fieldLevel(field, unit, field.index);
                if (kind === 'artillery') {
                    model.localToWorld(tip.set(actor.sign, 0, 0.29));
                    const enemies = actors.filter((o) => o.model.visible && o.unit.side !== unit.side);
                    const targets = enemies.filter(
                        (o) => fieldLevel(field, o.unit, field.index) !== fieldLevel(field, o.unit, field.index - 1),
                    );
                    const target = targets.length ? targets[actor.column % targets.length] : undefined;
                    const line = enemies.filter(o => !isGun(o.unit));
                    const near = target ?? line[actor.column % line.length];
                    fx.burst(tip, impact / 1.04, unitSize, true, actor.sign * ux, -actor.sign * uy);
                    light.position.copy(tip);
                    light.intensity = unitSize * unitSize * 5 * (1 - clamp(impact / 0.23));
                    if (near) {
                        const flight = flightSeconds(stage);
                        const end = near.aim;
                        fx.shot(tip, end, impact / flight, unitSize);
                        if (impact >= flight)
                            fx.burst(end, (impact - flight) / 0.58, unitSize * (target ? 1 : 0.78), true);
                    }
                }
                if (last != null && next != null && next < last && !fire) {
                    tip.copy(aim);
                    tip.z += unitSize * 0.48;
                    tip.x += ux * actor.sign * unitSize * 0.56;
                    tip.y -= uy * actor.sign * unitSize * 0.56;
                    fx.burst(tip, impact / 0.45, unitSize * 0.57, false);
                }
            }
        }
        canvas.dataset.contact = String(contactMade);
        canvas.dataset.clash = stage.phase;
        canvas.dataset.clashState = hit ? 'impact' : moving > 0 ? 'advance' : 'forming';
        fx.flush(canvas.width / lens.width);
        return lens;
    }
    return {
        sample,
        dispose() {
            scene.remove(root);
            fx.dispose();
            delete canvas.dataset.combatants;
            delete canvas.dataset.clash;
            delete canvas.dataset.clashState;
            delete canvas.dataset.contact;
        },
    };
}
