import * as THREE from 'three';
import {
  createDriverSecondaryMotionState,
  stepDriverSecondaryMotion,
  type CabinSeatSpec,
  type DriverDynamicsState,
  type DriverSecondaryMotionSnapshot,
  type SeatedDriverMount,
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
 * Mounts the user's customized 53-bone MPFB modular character inside the car cabin
 * as the real seated driver. Updates live whenever the user saves edits in the
 * Dressing Room (clothes, hair, face, skin, sex, glasses, hats, bags, watches),
 * and locks both hands tightly onto the rotating steering wheel rim via 2-bone IK.
 */
export function createModularSeatedDriverMount(options: {
  chassisGroup: THREE.Group;
  seatSpec: CabinSeatSpec;
  castShadow?: boolean;
}): SeatedDriverMount {
  const { chassisGroup, seatSpec, castShadow = false } = options;
  const group = new THREE.Group();
  group.name = 'ModularSeatedDriverMount';
  // Avatar faces +Z; car chassis faces -Z, so rotate PI around Y
  group.rotation.y = Math.PI;
  // Use slightly snugger scale so head, shoulders, and knees never clip the cabin roof/doors
  const cabinScale = Math.min(0.95, Math.max(0.76, seatSpec.avatarScale));
  group.scale.setScalar(cabinScale);
  chassisGroup.add(group);

  let handle: ModularCharacterHandle | null = null;
  let disposed = false;
  let wantVisible = true;
  let lastSteppedElapsed = -1;

  const motionState = createDriverSecondaryMotionState();
  const motionSnap: DriverSecondaryMotionSnapshot = {
    bounceY: 0,
    torsoPitch: 0,
    torsoRoll: 0,
    headPitch: 0,
    headRoll: 0,
    revVibe: 0,
  };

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
      -(src.z - seatSpec.hipPos.z) * invS,
    );
  };

  const applyPose = () => {
    if (!handle || disposed) return;
    const hipsH = handle.getHipsHeightM();
    // Place pelvis firmly on seat cushion, tucked slightly back so legs stay inside footwell
    group.position.set(
      seatSpec.hipPos.x,
      seatSpec.hipPos.y - hipsH * cabinScale + motionSnap.bounceY * 0.12 * cabinScale,
      seatSpec.hipPos.z + 0.04,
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
      torsoPitch: motionSnap.torsoPitch * 0.55,
      torsoRoll: motionSnap.torsoRoll * 0.55,
      headPitch: motionSnap.headPitch * 0.55,
      headRoll: motionSnap.headRoll * 0.55,
      isReversing: Boolean(lastDyn.isReversing),
      isRhd: seatSpec.isRhd,
    });
  };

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
          applyPose();
        },
      );
      handle = mounted;
      mounted.root.visible = false;
      group.add(mounted.root);
      // Apply seated pose immediately even before async garments finish so first visible frame is seated cleanly
      applyPose();
    } catch (err) {
      console.warn('[ModularSeatedDriverMount] Failed to mount modular driver:', err);
    }
  })();

  const unsubscribe = subscribeModularConfig((nextCfg) => {
    if (disposed || !handle) return;
    handle.updateConfig(nextCfg);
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
      stepDriverSecondaryMotion(motionState, lastDyn, rawDt, motionSnap);

      if (handle) {
        applyPose();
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
      if (handle) {
        handle.updateConfig(loadSavedModularConfig());
        applyPose();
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
