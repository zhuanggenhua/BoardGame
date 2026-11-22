import { Vector3, type Object3D } from 'three';
import type { SourceActor } from './fgoSceneActor';

export type BattleScreenPoint = { x: number; y: number };
export type BattleWeapon = 'spear' | 'sword' | 'daggers';
export type WeaponBlade = { id: string; base: BattleScreenPoint; tip: BattleScreenPoint };
export type WeaponTrace = {
  now: number;
  frames: { time: number; blades: WeaponBlade[] }[];
};

export const FGO_WEAPON_TRACE_TIMING = { lead: 0.32, fadeEnd: 0.34, history: 0.17 };

type BladeBones = { base: Object3D; tip: Object3D };
export type WeaponRig = { weapon: BattleWeapon; blades: BladeBones[] };

// 接触时间取自各动作的武器挥出段。保留击中前的可见运动余量。
export const FGO_WEAPON_CONTACT_SECONDS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'servant-saber': { attack_a: 0.96, attack_a02: 1.10, attack_a03: 0.90, attack_b: 0.91, attack_b02: 1.10 },
  'servant-cu-chulainn': { attack_a: 0.85, attack_q03: 0.51 },
  'servant-medusa': { attack_a02: 1.16, attack_b02: 0.60, attack_q02: 0.90 },
};

/** 素材中的武器尖端与握柄骨骼。美杜莎会切换左右手的姿态节点。 */
export function fgoWeaponRig(servant: string, actor: SourceActor): WeaponRig | undefined {
  if (servant === 'servant-medusa') {
    const blades = actor.bones
      .filter(tip => /\/en_weapon_[LR](?: \d+)?$/.test(tip.name))
      .flatMap(tip => tip.parent ? [{ base: tip.parent, tip }] : []);
    return { weapon: 'daggers', blades };
  }

  const weapon = servant === 'servant-cu-chulainn' ? 'spear' : servant === 'servant-saber' ? 'sword' : undefined;
  if (!weapon) return;
  const base = actor.node(weapon === 'spear' ? 'joint_weapon' : 'joint_sword');
  const tip = actor.node('en_weapon_R');
  if (base && tip) return { weapon, blades: [{ base, tip }] };
}

export function sampleFgoWeapon(
  rig: WeaponRig,
  actorScale: number,
  project: (point: Vector3) => BattleScreenPoint,
): WeaponBlade[] {
  return rig.blades.flatMap(({ base, tip }) => {
    if (tip.matrixWorld.getMaxScaleOnAxis() <= actorScale * 0.001001) return [];
    const first = base.getWorldPosition(new Vector3());
    const last = tip.getWorldPosition(new Vector3());
    // 折叠的手部替身可以留有同位置的挂点，只有可见的刃段才产生拖迹。
    if (first.distanceToSquared(last) < (actorScale * 0.025) ** 2) return [];
    const inner = rig.weapon === 'spear' ? 0.27 : 0.12;
    return [{ id: tip.name, base: project(first.lerp(last, inner)), tip: project(last) }];
  });
}
