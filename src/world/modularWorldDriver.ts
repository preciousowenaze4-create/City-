import * as THREE from 'three';
import type {
  CabinSeatSpec,
  DriverDynamicsState,
  SeatedDriverMount,
} from './driverAvatars';
import {
  loadSavedModularConfig,
  subscribeModularConfig,
  type ModularCharacterConfig,
} from './modularCatalog';
import { loadModularBaseBundle } from './modularCharacterLoader';
import {
  mountModularCharacter,
  type ModularCharacterHandle,
} from './modularCharacterRig';

interface InstantDriverProxy {
  root: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  headGroup: THREE.Group;
  applyColors: (cfg: ModularCharacterConfig) => void;
  updatePose: (
    steerRad: number,
    gripLeftLocal: THREE.Vector3 | null,
    gripRightLocal: THREE.Vector3 | null,
  ) => void;
  dispose: () => void;
}

function resolveOutfitHex(itemId: string | undefined, fallback: string): string {
  const k = (itemId || '').toLowerCase();
  if (!k || k === 'none') return fallback;
  if (/white|cream|ivory/.test(k)) return '#e2e8f0';
  if (/red|crimson|burgundy/.test(k)) return '#b91c1c';
  if (/blue|navy|denim|jean/.test(k)) return '#1e3a8a';
  if (/green|olive|camo|cargo/.test(k)) return '#365314';
  if (/grey|gray|charcoal/.test(k)) return '#475569';
  if (/brown|tan|beige|khaki/.test(k)) return '#78350f';
  if (/yellow|gold/.test(k)) return '#ca8a04';
  return fallback;
}

function buildInstantSeatedDriverProxy(
  hipsH: number,
  cfg: ModularCharacterConfig,
): InstantDriverProxy {
  const root = new THREE.Group();
  root.name = 'InstantSeatedDriverProxy';

  const skinMat = new THREE.MeshStandardMaterial({
    color: cfg.skinHex || '#d6a078',
    roughness: 0.72,
    metalness: 0.02,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: resolveOutfitHex(cfg.outerwearId !== 'none' ? cfg.outerwearId : cfg.topId, '#1e293b'),
    roughness: 0.8,
    metalness: 0.05,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: resolveOutfitHex(cfg.bottomId, '#0f172a'),
    roughness: 0.88,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: cfg.hairColor || '#1c1917',
    roughness: 0.78,
    metalness: 0.04,
  });

  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Pelvis seated cleanly at hipsH
  const pelvis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.16, 0.24)), pantsMat);
  pelvis.position.set(0, hipsH + 0.04, 0);
  root.add(pelvis);

  // Thighs stretching forward toward footwell (+Z in avatar local space)
  const thighGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.062, 0.42, 8));
  thighGeo.rotateX(Math.PI * 0.44);
  for (const sx of [-0.095, 0.095]) {
    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.position.set(sx, hipsH + 0.05, 0.22);
    root.add(thigh);
  }

  // Torso (slightly reclined like real seated posture)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, hipsH + 0.1, -0.02);
  torsoGroup.rotation.x = -0.14;
  root.add(torsoGroup);

  const chest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 0.44, 0.2)), shirtMat);
  chest.position.set(0, 0.22, 0);
  torsoGroup.add(chest);

  const shoulderGeo = trackGeo(new THREE.SphereGeometry(0.088, 8, 6));
  for (const sx of [-0.185, 0.185]) {
    const sh = new THREE.Mesh(shoulderGeo, shirtMat);
    sh.position.set(sx, 0.39, 0.01);
    torsoGroup.add(sh);
  }

  // Neck + head + sculpted hair cap (clearly visible through rear & side glass!)
  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.052, 0.058, 0.09, 8)), skinMat);
  neck.position.set(0, 0.48, 0.01);
  torsoGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.62, 0.02);
  torsoGroup.add(headGroup);

  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.112, 12, 10)), skinMat);
  head.scale.set(0.92, 1.08, 1.0);
  headGroup.add(head);

  const hair = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.118, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)),
    hairMat,
  );
  hair.scale.set(0.94, 1.06, 1.02);
  hair.rotation.x = -0.22;
  hair.position.set(0, 0.018, -0.012);
  headGroup.add(hair);

  // Arms reaching forward onto steering wheel grips
  const makeArm = (sx: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(sx, 0.38, 0.03);
    const sleeve = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.048, 0.04, 0.42, 7)),
      shirtMat,
    );
    sleeve.rotation.x = Math.PI * 0.5;
    sleeve.position.set(0, 0, 0.21);
    pivot.add(sleeve);
    const hand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.036, 7, 6)), skinMat);
    hand.position.set(0, 0, 0.44);
    pivot.add(hand);
    torsoGroup.add(pivot);
    return pivot;
  };

  const leftArmPivot = makeArm(0.19);
  const rightArmPivot = makeArm(-0.19);

  const tmpOrigin = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();
  const aimArm = (pivot: THREE.Group, targetLocal: THREE.Vector3 | null, fallbackYaw: number, fallbackPitch: number) => {
    if (!targetLocal) {
      pivot.rotation.set(fallbackPitch, fallbackYaw, 0);
      return;
    }
    torsoGroup.updateMatrix();
    tmpOrigin.copy(pivot.position).applyMatrix4(torsoGroup.matrix);
    tmpTarget.copy(targetLocal).sub(tmpOrigin);
    const horiz = Math.hypot(tmpTarget.x, tmpTarget.z);
    const yaw = Math.atan2(tmpTarget.x, Math.max(0.05, tmpTarget.z));
    const pitch = -Math.atan2(tmpTarget.y, Math.max(0.05, horiz));
    pivot.rotation.set(
      THREE.MathUtils.clamp(pitch, -0.7, 0.6),
      THREE.MathUtils.clamp(yaw, -0.65, 0.65),
      0,
    );
  };

  return {
    root,
    leftArmPivot,
    rightArmPivot,
    headGroup,
    applyColors: (nextCfg) => {
      skinMat.color.set(nextCfg.skinHex || '#d6a078');
      shirtMat.color.set(resolveOutfitHex(nextCfg.outerwearId !== 'none' ? nextCfg.outerwearId : nextCfg.topId, '#1e293b'));
      pantsMat.color.set(resolveOutfitHex(nextCfg.bottomId, '#0f172a'));
      hairMat.color.set(nextCfg.hairColor || '#1c1917');
    },
    updatePose: (steerRad, gripL, gripR) => {
      const s = THREE.MathUtils.clamp(steerRad, -0.75, 0.75);
      aimArm(leftArmPivot, gripL, -0.22 + s * 0.2, 0.14 - s * 0.18);
      aimArm(rightArmPivot, gripR, 0.22 + s * 0.2, 0.14 + s * 0.18);
      headGroup.rotation.y = THREE.MathUtils.clamp(s * 0.28, -0.3, 0.3);
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
      skinMat.dispose();
      shirtMat.dispose();
      pantsMat.dispose();
      hairMat.dispose();
    },
  };
}

/**
 * Mounts the user's seated 3D driver inside the car cabin.
 * Always shows an ultra-fast instant 3D driver (~220 tris, 0 KB download) from Frame 1
 * on mobile, Android, iOS, and desktop — then upgrades seamlessly to the full 53-bone
 * MPFB modular character once loaded on desktop/high-memory devices.
 */
export function createModularSeatedDriverMount(options: {
  chassisGroup: THREE.Group;
  seatSpec: CabinSeatSpec;
  castShadow?: boolean;
  skipRemoteBundle?: boolean;
}): SeatedDriverMount {
  const { chassisGroup, seatSpec, castShadow = false, skipRemoteBundle = false } = options;
  const group = new THREE.Group();
  group.name = 'ModularSeatedDriverMount';
  group.rotation.y = Math.PI;
  const cabinScale = Math.min(0.95, Math.max(0.76, seatSpec.avatarScale));
  group.scale.setScalar(cabinScale);
  chassisGroup.add(group);

  const PROXY_HIPS_H = 0.88;
  const seatOffsetZ = 0.04;
  const initialCfg = loadSavedModularConfig();
  const proxy = buildInstantSeatedDriverProxy(PROXY_HIPS_H, initialCfg);
  group.add(proxy.root);

  let handle: ModularCharacterHandle | null = null;
  let disposed = false;
  let wantVisible = true;
  let lastSteppedElapsed = -1;

  const lastDyn: DriverDynamicsState = {
    steerRad: 0,
    elapsed: 0,
    isReversing: false,
  };
  const lastGripLeftChassis = new THREE.Vector3();
  const lastGripRightChassis = new THREE.Vector3();
  const gripLeftLocal = new THREE.Vector3();
  const gripRightLocal = new THREE.Vector3();
  let hasLiveGrips = false;

  const chassisToAvatar = (src: THREE.Vector3, hipsH: number, out: THREE.Vector3) => {
    const invS = 1 / cabinScale;
    out.set(
      -(src.x - seatSpec.hipPos.x) * invS,
      (src.y - seatSpec.hipPos.y) * invS + hipsH,
      -(src.z - (seatSpec.hipPos.z + seatOffsetZ)) * invS,
    );
  };

  const applyPose = () => {
    if (disposed) return;
    const hipsH = handle ? handle.getHipsHeightM() : PROXY_HIPS_H;
    group.position.set(
      seatSpec.hipPos.x,
      seatSpec.hipPos.y - hipsH * cabinScale,
      seatSpec.hipPos.z + seatOffsetZ,
    );
    let gL: THREE.Vector3 | null = null;
    let gR: THREE.Vector3 | null = null;
    if (hasLiveGrips) {
      chassisToAvatar(lastGripLeftChassis, hipsH, gripLeftLocal);
      chassisToAvatar(lastGripRightChassis, hipsH, gripRightLocal);
      gL = gripLeftLocal;
      gR = gripRightLocal;
    }

    if (handle && handle.root.visible) {
      handle.setSeatedDrivePose({
        steerRad: lastDyn.steerRad,
        elapsed: lastDyn.elapsed,
        gripLeftLocal: gL,
        gripRightLocal: gR,
        throttle: lastDyn.throttle ?? 0,
        isBraking: Boolean(lastDyn.isBraking),
        torsoPitch: 0,
        torsoRoll: 0,
        headPitch: 0,
        headRoll: 0,
        isReversing: Boolean(lastDyn.isReversing),
        isRhd: seatSpec.isRhd,
      });
    } else {
      proxy.updatePose(lastDyn.steerRad, gL, gR);
    }
  };

  // Position instant driver immediately on Frame 1 so seat is NEVER empty!
  applyPose();

  if (!skipRemoteBundle) {
    void (async () => {
      try {
        const bundle = await loadModularBaseBundle();
        if (disposed) return;
        const cfg = loadSavedModularConfig();
        const mounted = mountModularCharacter(
          bundle,
          cfg,
          castShadow,
          undefined,
          () => {
            if (disposed) return;
            proxy.root.visible = false;
            mounted.root.visible = wantVisible;
            applyPose();
          },
        );
        handle = mounted;
        mounted.root.visible = false;
        group.add(mounted.root);
        applyPose();
      } catch (err) {
        // Keep instant proxy visible cleanly when offline or GitHub fetch fails
        console.warn('[ModularSeatedDriverMount] Using fast local driver proxy:', err);
      }
    })();
  }

  const unsubscribe = subscribeModularConfig((nextCfg) => {
    if (disposed) return;
    proxy.applyColors(nextCfg);
    if (handle) {
      handle.updateConfig(nextCfg);
    }
    applyPose();
  });

  return {
    group,
    update: (
      inputOrSteerRad: DriverDynamicsState | number,
      elapsed = 0,
      isReversing = false,
    ) => {
      if (disposed) return;
      if (typeof inputOrSteerRad === 'number') {
        lastDyn.steerRad = inputOrSteerRad;
        lastDyn.elapsed = elapsed;
        lastDyn.isReversing = isReversing;
        lastDyn.dt = undefined;
      } else {
        lastDyn.steerRad = inputOrSteerRad.steerRad;
        lastDyn.elapsed = inputOrSteerRad.elapsed;
        lastDyn.dt = inputOrSteerRad.dt;
        lastDyn.chassisPitch = inputOrSteerRad.chassisPitch;
        lastDyn.chassisRoll = inputOrSteerRad.chassisRoll;
        lastDyn.chassisBounceY = inputOrSteerRad.chassisBounceY;
        lastDyn.shockOffsets = inputOrSteerRad.shockOffsets;
        lastDyn.lonAccel = inputOrSteerRad.lonAccel;
        lastDyn.latAccel = inputOrSteerRad.latAccel;
        lastDyn.speedMs = inputOrSteerRad.speedMs;
        lastDyn.throttle = inputOrSteerRad.throttle;
        lastDyn.isBraking = inputOrSteerRad.isBraking;
        lastDyn.idleVibration = inputOrSteerRad.idleVibration;
        lastDyn.rpm01 = inputOrSteerRad.rpm01;
        lastDyn.airHeightM = inputOrSteerRad.airHeightM;
        lastDyn.isReversing = inputOrSteerRad.isReversing;
        lastDyn.isFlipped = inputOrSteerRad.isFlipped;
        if (inputOrSteerRad.rimGripLeftChassis && inputOrSteerRad.rimGripRightChassis) {
          lastGripLeftChassis.copy(inputOrSteerRad.rimGripLeftChassis);
          lastGripRightChassis.copy(inputOrSteerRad.rimGripRightChassis);
          hasLiveGrips = true;
        } else {
          hasLiveGrips = false;
        }
      }

      const rawDt =
        typeof lastDyn.dt === 'number' && Number.isFinite(lastDyn.dt)
          ? lastDyn.dt
          : lastSteppedElapsed >= 0
            ? Math.max(0, lastDyn.elapsed - lastSteppedElapsed)
            : 0.016;
      lastSteppedElapsed = lastDyn.elapsed;

      applyPose();
      if (handle && handle.root.visible) {
        handle.update(lastDyn.elapsed, Math.min(Math.max(rawDt, 0), 0.05));
      }
    },
    setVisible: (visible: boolean) => {
      wantVisible = visible;
      group.visible = visible;
      if (handle && handle.root.visible) {
        handle.root.visible = visible;
      } else {
        proxy.root.visible = visible;
      }
    },
    setAvatarId: () => {
      const nextCfg = loadSavedModularConfig();
      proxy.applyColors(nextCfg);
      if (handle) {
        handle.updateConfig(nextCfg);
      }
      applyPose();
    },
    dispose: () => {
      disposed = true;
      unsubscribe();
      proxy.dispose();
      if (handle) {
        group.remove(handle.root);
        handle.dispose();
        handle = null;
      }
      group.removeFromParent();
    },
  };
}
