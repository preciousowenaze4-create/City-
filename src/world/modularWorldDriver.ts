import * as THREE from 'three';
import type {
  CabinSeatSpec,
  DriverDynamicsState,
  SeatedDriverMount,
} from './driverAvatars';
import {
  loadSavedModularConfig,
  subscribeModularConfig,
} from './modularCatalog';
import { loadModularBaseBundle } from './modularCharacterLoader';
import {
  mountModularCharacter,
  type ModularCharacterHandle,
} from './modularCharacterRig';

/**
 * Mounts the player's real customized 53-bone modular character inside the car cabin.
 * Uses the shared cached modular bundle (no placeholder/dummy geometry).
 */
export function createModularSeatedDriverMount(options: {
  chassisGroup: THREE.Group;
  seatSpec: CabinSeatSpec;
  castShadow?: boolean;
}): SeatedDriverMount {
  const { chassisGroup, seatSpec, castShadow = false } = options;
  const group = new THREE.Group();
  group.name = 'ModularSeatedDriverMount';
  group.rotation.y = Math.PI;
  const cabinScale = Math.min(0.95, Math.max(0.76, seatSpec.avatarScale));
  group.scale.setScalar(cabinScale);
  chassisGroup.add(group);

  const seatOffsetZ = 0.04;
  let handle: ModularCharacterHandle | null = null;
  let disposed = false;
  let wantVisible = true;
  let lastSteppedElapsed = -1;
  let loadFailed = false;
  let loading = false;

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
    if (disposed || !handle) return;
    const hipsH = handle.getHipsHeightM();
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
  };

  const startLoad = () => {
    if (disposed || handle || loading) return;
    loading = true;
    loadFailed = false;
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
            mounted.root.visible = wantVisible;
            group.visible = wantVisible;
            applyPose();
          },
        );
        handle = mounted;
        mounted.root.visible = false;
        group.add(mounted.root);
        applyPose();
      } catch (err) {
        loadFailed = true;
        console.error('[ModularSeatedDriverMount] Failed to load real modular character:', err);
      } finally {
        loading = false;
      }
    })();
  };

  startLoad();

  const unsubscribe = subscribeModularConfig((nextCfg) => {
    if (disposed) return;
    if (handle) {
      handle.updateConfig(nextCfg);
      applyPose();
    } else if (loadFailed) {
      startLoad();
    }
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

      if (!handle) return;
      applyPose();
      if (handle.root.visible) {
        handle.update(lastDyn.elapsed, Math.min(Math.max(rawDt, 0), 0.05));
      }
    },
    setVisible: (visible: boolean) => {
      wantVisible = visible;
      group.visible = visible;
      if (handle) {
        handle.root.visible = visible;
      }
    },
    setAvatarId: () => {
      const nextCfg = loadSavedModularConfig();
      if (handle) {
        handle.updateConfig(nextCfg);
        applyPose();
      } else if (loadFailed) {
        startLoad();
      }
    },
    dispose: () => {
      disposed = true;
      unsubscribe();
      if (handle) {
        group.remove(handle.root);
        handle.dispose();
        handle = null;
      }
      group.removeFromParent();
    },
  };
}
