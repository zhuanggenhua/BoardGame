import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { computeCombatCameraPose } from '../ui/playmat-scene-3d.mjs';

describe('Unmatched source combat camera', () => {
  it('matches the APK-derived Sarpedon target-group solve', () => {
    const a = new THREE.Vector3(-6.607000112533569, 0.1100000012665987 + 1.6, -0.22899999096989632);
    const b = new THREE.Vector3(-3.2149999141693115, 0.1100000012665987 + 0.495, -0.48499998450279236);
    const pose = computeCombatCameraPose(a, b, 0.55);

    expect(pose.position.x).toBeCloseTo(-4.966, 2);
    expect(pose.position.y).toBeCloseTo(21.033, 2);
    expect(pose.position.z).toBeCloseTo(22.654, 2);
    expect(pose.fov).toBeCloseTo(24.941, 2);
  });
});
