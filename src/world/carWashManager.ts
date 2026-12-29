import * as THREE from 'three';
import {
  CAR_WASH_DURATION_SEC,
  CAR_WASH_SITES,
  evaluateCarWashBay,
  findNearestCarWashSite,
  getCarWashBayWorldCenter,
  type CarWashSiteSpec,
} from './carWashSites';

export interface CarWashFrameState {
  nearCarWash: boolean;
  insideCarWash: boolean;
  canWash: boolean;
  isWashing: boolean;
  washProgress01: number;
  washLocked: boolean;
  nearestSiteId: CarWashSiteSpec['id'];
  nearestSiteLabel: string;
  nearestSiteDistM: number;
  washCompletedJustNow: boolean;
}

export interface CarWashManager {
  update: (
    dt: number,
    elapsed: number,
    carX: number,
    carZ: number,
    carSpeedKmh: number,
    dirtLevelPct: number,
    muted?: boolean,
  ) => CarWashFrameState;
  startWash: (carX: number, carZ: number) => boolean;
  warmAt: (x: number, z: number) => void;
  groundAt: (x: number, z: number) => number | null;
  dispose: () => void;
}

interface MountedSiteVisual {
  site: CarWashSiteSpec;
  root: THREE.Group;
  frontDoor: THREE.Mesh;
  rearDoor: THREE.Mesh;
  leftBrush: THREE.Mesh;
  rightBrush: THREE.Mesh;
  topBrush: THREE.Mesh;
  waterCurtain: THREE.Group;
  statusLightMat: THREE.MeshBasicMaterial;
  bayX: number;
  bayZ: number;
  padY: number;
}

function makeWashGantrySignTexture(maxAnisotropy: number, shortLabel: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 1024, 256);

    const grad = ctx.createLinearGradient(0, 0, 1024, 0);
    grad.addColorStop(0, '#0284c7');
    grad.addColorStop(0.5, '#06b6d4');
    grad.addColorStop(1, '#0284c7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 26);
    ctx.fillRect(0, 230, 1024, 26);

    ctx.fillStyle = '#22c55e';
    ctx.fillRect(28, 36, 22, 184);
    ctx.fillRect(974, 36, 22, 184);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 92px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AUTO CAR WASH', 512, 108);

    ctx.fillStyle = '#7dd3fc';
    ctx.font = '700 42px system-ui, -apple-system, sans-serif';
    ctx.fillText(shortLabel.toUpperCase(), 512, 186);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

class WashAudioSynth {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private noiseSrc: AudioBufferSourceNode | null = null;
  private active = false;

  public setActive(on: boolean, muted = false): void {
    if (muted || !on) {
      this.stop();
      return;
    }
    if (this.active) return;
    if (typeof window === 'undefined') return;
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr * 2, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.45;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1650;
      filter.Q.value = 0.85;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, this.ctx.currentTime);
      g.gain.linearRampToValueAtTime(0.11, this.ctx.currentTime + 0.35);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      src.start();
      this.noiseSrc = src;
      this.gain = g;
      this.active = true;
    } catch {
      // Ignore audio errors
    }
  }

  public playFinishChime(muted = false): void {
    if (muted || typeof window === 'undefined') return;
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880, now + 0.14);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.5);
    } catch {
      // Ignore
    }
  }

  public stop(): void {
    if (!this.active) return;
    this.active = false;
    try {
      if (this.gain && this.ctx) {
        this.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      }
      const src = this.noiseSrc;
      window.setTimeout(() => {
        try {
          src?.stop();
        } catch {
          // Already stopped
        }
      }, 220);
    } catch {
      // Ignore
    }
    this.noiseSrc = null;
    this.gain = null;
  }

  public dispose(): void {
    this.stop();
    try {
      void this.ctx?.close();
    } catch {
      // Ignore
    }
    this.ctx = null;
  }
}

export function createCarWashManager(options: {
  parent: THREE.Object3D;
  isMobile: boolean;
  isIOS: boolean;
  isSoftwareGl: boolean;
  isSmartTv?: boolean;
  maxAnisotropy: number;
  sampleGroundY?: (x: number, z: number) => number | null;
}): CarWashManager {
  const { parent, isSmartTv = false, maxAnisotropy } = options;

  const group = new THREE.Group();
  group.name = 'car_wash_manager';
  parent.add(group);

  const washAudio = new WashAudioSynth();
  const mountedVisuals = new Map<CarWashSiteSpec['id'], MountedSiteVisual>();

  // Lightweight procedural materials (eliminates remote multi-MB city-block GLB stalls)
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0x2f3540,
    roughness: 0.9,
    metalness: 0.05,
  });
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const laneMarkMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  const guideRailMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.4,
    metalness: 0.35,
  });
  const bollardMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.45,
    metalness: 0.25,
  });
  const kioskMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.45,
    metalness: 0.55,
  });
  const kioskScreenMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x384152,
    roughness: 0.85,
    metalness: 0.08,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.45,
    metalness: 0.65,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.5,
    metalness: 0.5,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    roughness: 0.35,
    metalness: 0.4,
  });
  const brushMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.78,
    metalness: 0.12,
  });
  const waterMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const foamMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [
    roadMat,
    stripeMat,
    laneMarkMat,
    guideRailMat,
    bollardMat,
    kioskMat,
    kioskScreenMat,
    padMat,
    doorMat,
    frameMat,
    canopyMat,
    brushMat,
    waterMat,
    foamMat,
  ];
  const disposableTex: THREE.Texture[] = [];

  const doorGeo = new THREE.BoxGeometry(8.2, 4.4, 0.28);
  const brushGeoSide = new THREE.CylinderGeometry(0.62, 0.62, 3.8, isSmartTv ? 8 : 12);
  const brushGeoTop = new THREE.CylinderGeometry(0.55, 0.55, 6.2, isSmartTv ? 8 : 12);
  brushGeoTop.rotateZ(Math.PI / 2);
  const waterPlaneGeo = new THREE.PlaneGeometry(7.2, 4.0);
  const foamStripGeo = new THREE.PlaneGeometry(6.8, 0.65);
  const statusGeo = new THREE.BoxGeometry(3.2, 0.34, 0.34);
  const pillarGeo = new THREE.BoxGeometry(0.68, 5.2, 0.68);
  const roofGeo = new THREE.BoxGeometry(10.4, 0.85, 14.2);
  const signTrimGeo = new THREE.BoxGeometry(10.4, 0.2, 0.22);
  const signBoardGeo = new THREE.PlaneGeometry(9.2, 1.55);
  const guideRailGeo = new THREE.BoxGeometry(0.24, 0.28, 13.4);
  const bollardGeo = new THREE.CylinderGeometry(0.18, 0.2, 1.05, 8);
  const laneStripeGeo = new THREE.BoxGeometry(0.22, 0.04, 18.0);
  const stopBarGeo = new THREE.BoxGeometry(6.2, 0.04, 0.42);
  const kioskGeo = new THREE.BoxGeometry(0.9, 2.0, 0.75);
  const kioskScreenGeo = new THREE.PlaneGeometry(0.55, 0.42);
  const sideWallGlassGeo = new THREE.BoxGeometry(0.2, 2.6, 11.4);

  disposableGeos.push(
    doorGeo,
    brushGeoSide,
    brushGeoTop,
    waterPlaneGeo,
    foamStripGeo,
    statusGeo,
    pillarGeo,
    roofGeo,
    signTrimGeo,
    signBoardGeo,
    guideRailGeo,
    bollardGeo,
    laneStripeGeo,
    stopBarGeo,
    kioskGeo,
    kioskScreenGeo,
    sideWallGlassGeo,
  );

  // Build crisp procedural wash bays & flat connector roads immediately for all 6 sites
  for (const site of CAR_WASH_SITES) {
    const bay = getCarWashBayWorldCenter(site);
    const sampled = options.sampleGroundY?.(site.roadStartX, site.roadStartZ);
    const padY = typeof sampled === 'number' && Number.isFinite(sampled) ? sampled : 0.05;

    // 1. Flat Connector Road / Spur tying city road directly to the wash bay
    const rDx = site.roadEndX - site.roadStartX;
    const rDz = site.roadEndZ - site.roadStartZ;
    const rLen = Math.max(12, Math.hypot(rDx, rDz));
    const roadGeo = new THREE.BoxGeometry(site.roadWidth, 0.28, rLen + 4);
    disposableGeos.push(roadGeo);
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.position.set(
      (site.roadStartX + site.roadEndX) * 0.5,
      padY - 0.08,
      (site.roadStartZ + site.roadEndZ) * 0.5,
    );
    roadMesh.rotation.y = Math.atan2(rDx, rDz);
    group.add(roadMesh);

    const stripeGeo = new THREE.BoxGeometry(0.28, 0.3, rLen);
    disposableGeos.push(stripeGeo);
    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    stripe.position.copy(roadMesh.position);
    stripe.position.y += 0.01;
    stripe.rotation.y = roadMesh.rotation.y;
    group.add(stripe);

    // 2. Site Root positioned at site anchor
    const siteRoot = new THREE.Group();
    siteRoot.name = `car_wash_${site.id}`;
    siteRoot.position.set(site.x, padY, site.z);
    siteRoot.rotation.y = site.rotY;
    group.add(siteRoot);

    // Base asphalt pad underneath the wash bay
    const padGeo = new THREE.BoxGeometry(site.padWidth, 0.26, site.padDepth);
    disposableGeos.push(padGeo);
    const padMesh = new THREE.Mesh(padGeo, padMat);
    padMesh.position.set(site.bayLocalX, -0.1, site.bayLocalZ);
    siteRoot.add(padMesh);

    // 3. Interactive Wash Tunnel Hardware
    const tunnel = new THREE.Group();
    tunnel.position.set(site.bayLocalX, site.bayLocalY, site.bayLocalZ);
    siteRoot.add(tunnel);

    const pillarCoords: ReadonlyArray<[number, number]> = [
      [-4.6, -6.4],
      [4.6, -6.4],
      [-4.6, 6.4],
      [4.6, 6.4],
    ];
    for (const [px, pz] of pillarCoords) {
      const p = new THREE.Mesh(pillarGeo, frameMat);
      p.position.set(px, 2.6, pz);
      tunnel.add(p);
    }

    // Half-height sleek canopy trim + translucent side shields
    for (const sx of [-4.6, 4.6]) {
      const rail = new THREE.Mesh(sideWallGlassGeo, frameMat);
      rail.position.set(sx, 1.85, 0);
      tunnel.add(rail);
    }

    const roof = new THREE.Mesh(roofGeo, canopyMat);
    roof.position.set(0, 5.3, 0);
    tunnel.add(roof);

    // Crisp 1024x256 AUTO CAR WASH gantry signage on both entrance and exit facades
    const signTex = makeWashGantrySignTexture(maxAnisotropy, site.shortLabel);
    disposableTex.push(signTex);
    const signMat = new THREE.MeshBasicMaterial({ map: signTex });
    disposableMats.push(signMat);

    const frontSign = new THREE.Mesh(signBoardGeo, signMat);
    frontSign.position.set(0, 5.3, 7.14);
    tunnel.add(frontSign);

    const rearSign = new THREE.Mesh(signBoardGeo, signMat);
    rearSign.position.set(0, 5.3, -7.14);
    rearSign.rotation.y = Math.PI;
    tunnel.add(rearSign);

    // Status lights & glowing trim
    const statusLightMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    disposableMats.push(statusLightMat);
    const statusFront = new THREE.Mesh(statusGeo, statusLightMat);
    statusFront.position.set(0, 4.35, 6.95);
    tunnel.add(statusFront);
    const statusRear = new THREE.Mesh(statusGeo, statusLightMat);
    statusRear.position.set(0, 4.35, -6.95);
    tunnel.add(statusRear);

    const trimFront = new THREE.Mesh(signTrimGeo, statusLightMat);
    trimFront.position.set(0, 5.82, 7.1);
    tunnel.add(trimFront);
    const trimRear = new THREE.Mesh(signTrimGeo, statusLightMat);
    trimRear.position.set(0, 5.82, -7.1);
    tunnel.add(trimRear);

    // Yellow guide rails at +/- 3.85m (plenty of clearance for wide supercars/SUVs)
    for (const rx of [-3.85, 3.85]) {
      const gr = new THREE.Mesh(guideRailGeo, guideRailMat);
      gr.position.set(rx, 0.14, 0);
      tunnel.add(gr);
    }

    // Corner safety bollards flanking the entrance/exit outside the lane
    const bollardCoords: ReadonlyArray<[number, number]> = [
      [-5.1, 7.9],
      [5.1, 7.9],
      [-5.1, -7.9],
      [5.1, -7.9],
    ];
    for (const [bx, bz] of bollardCoords) {
      const b = new THREE.Mesh(bollardGeo, bollardMat);
      b.position.set(bx, 0.52, bz);
      tunnel.add(b);
    }

    // Approach lane stripes & crisp white stop bar
    for (const lx of [-2.35, 2.35]) {
      const ls = new THREE.Mesh(laneStripeGeo, laneMarkMat);
      ls.position.set(lx, 0.05, 0);
      tunnel.add(ls);
    }
    const stopBarFront = new THREE.Mesh(stopBarGeo, laneMarkMat);
    stopBarFront.position.set(0, 0.05, 0);
    tunnel.add(stopBarFront);

    // Side pay kiosk placed clearly outside the driving apron
    const kiosk = new THREE.Mesh(kioskGeo, kioskMat);
    kiosk.position.set(-6.8, 1.0, 7.2);
    tunnel.add(kiosk);
    const screen = new THREE.Mesh(kioskScreenGeo, kioskScreenMat);
    screen.position.set(-6.8, 1.32, 7.6);
    tunnel.add(screen);

    // Front & Rear automatic roll-up shutter doors (Y=6.4 open -> Y=2.2 closed/locked)
    const frontDoor = new THREE.Mesh(doorGeo, doorMat);
    frontDoor.position.set(0, 6.4, 6.25);
    frontDoor.visible = false;
    tunnel.add(frontDoor);

    const rearDoor = new THREE.Mesh(doorGeo, doorMat);
    rearDoor.position.set(0, 6.4, -6.25);
    rearDoor.visible = false;
    tunnel.add(rearDoor);

    // Spinning blue wash brushes (left, right, overhead)
    const leftBrush = new THREE.Mesh(brushGeoSide, brushMat);
    leftBrush.position.set(-2.95, 2.0, 0);
    tunnel.add(leftBrush);

    const rightBrush = new THREE.Mesh(brushGeoSide, brushMat);
    rightBrush.position.set(2.95, 2.0, 0);
    tunnel.add(rightBrush);

    const topBrush = new THREE.Mesh(brushGeoTop, brushMat);
    topBrush.position.set(0, 3.65, 0);
    tunnel.add(topBrush);

    // Pressurized Water Spray & Foam Mist Curtain (animated during active wash)
    const waterCurtain = new THREE.Group();
    waterCurtain.visible = false;
    const sprayOffsets = [-3.2, -1.6, 0, 1.6, 3.2];
    for (let i = 0; i < sprayOffsets.length; i++) {
      const zOff = sprayOffsets[i];
      const sheet = new THREE.Mesh(waterPlaneGeo, i % 2 === 0 ? waterMat : foamMat);
      sheet.position.set(0, 2.05, zOff);
      waterCurtain.add(sheet);
    }
    const foamTop = new THREE.Mesh(foamStripGeo, foamMat);
    foamTop.position.set(0, 3.9, 0);
    foamTop.rotation.x = Math.PI * 0.5;
    waterCurtain.add(foamTop);
    tunnel.add(waterCurtain);

    mountedVisuals.set(site.id, {
      site,
      root: siteRoot,
      frontDoor,
      rearDoor,
      leftBrush,
      rightBrush,
      topBrush,
      waterCurtain,
      statusLightMat,
      bayX: bay.x,
      bayZ: bay.z,
      padY,
    });
  }

  let activeWashSiteId: CarWashSiteSpec['id'] | null = null;
  let washTimer = 0;
  let doorClosedAmt = 0;

  const startWash = (carX: number, carZ: number): boolean => {
    if (activeWashSiteId !== null) return false;
    const nearest = findNearestCarWashSite(carX, carZ);
    const check = evaluateCarWashBay({
      carX,
      carZ,
      carSpeedKmh: 0,
      site: nearest.site,
    });
    if (!check.nearBay) return false;
    activeWashSiteId = nearest.site.id;
    washTimer = 0;
    return true;
  };

  const groundAt = (x: number, z: number): number | null => {
    for (let i = 0; i < CAR_WASH_SITES.length; i++) {
      const site = CAR_WASH_SITES[i];
      const vis = mountedVisuals.get(site.id);
      const padY = vis ? vis.padY : 0.05;

      const dx = x - site.x;
      const dz = z - site.z;
      const c = Math.cos(-site.rotY);
      const s = Math.sin(-site.rotY);
      const lx = dx * c + dz * s - site.bayLocalX;
      const lz = -dx * s + dz * c - site.bayLocalZ;
      if (Math.abs(lx) <= site.padWidth * 0.5 && Math.abs(lz) <= site.padDepth * 0.5) {
        return padY + 0.03;
      }

      const rDx = site.roadEndX - site.roadStartX;
      const rDz = site.roadEndZ - site.roadStartZ;
      const lenSq = rDx * rDx + rDz * rDz;
      if (lenSq > 1) {
        const t = Math.max(0, Math.min(1, ((x - site.roadStartX) * rDx + (z - site.roadStartZ) * rDz) / lenSq));
        const px = site.roadStartX + rDx * t;
        const pz = site.roadStartZ + rDz * t;
        if (Math.hypot(x - px, z - pz) <= site.roadWidth * 0.54) {
          return padY + 0.06;
        }
      }
    }
    return null;
  };

  const warmAt = (_x: number, _z: number): void => {
    // Procedural wash bays are always mounted instantaneously with zero remote GLB stalls.
  };

  const update = (
    dt: number,
    elapsed: number,
    carX: number,
    carZ: number,
    carSpeedKmh: number,
    _dirtLevelPct: number,
    muted = false,
  ): CarWashFrameState => {
    const nearest = findNearestCarWashSite(carX, carZ);
    const check = evaluateCarWashBay({
      carX,
      carZ,
      carSpeedKmh,
      site: nearest.site,
    });

    let washCompletedJustNow = false;
    if (activeWashSiteId !== null) {
      washTimer += dt;
      if (washTimer >= CAR_WASH_DURATION_SEC) {
        activeWashSiteId = null;
        washTimer = 0;
        washCompletedJustNow = true;
        washAudio.setActive(false, muted);
        washAudio.playFinishChime(muted);
      } else {
        washAudio.setActive(true, muted);
      }
    } else {
      washAudio.setActive(false, muted);
    }

    const isWashing = activeWashSiteId !== null;
    const targetClosed = isWashing ? 1 : 0;
    doorClosedAmt += (targetClosed - doorClosedAmt) * Math.min(1, dt * 4.5);
    const washProgress01 = isWashing
      ? Math.max(0, Math.min(1, washTimer / CAR_WASH_DURATION_SEC))
      : 0;

    for (const vis of mountedVisuals.values()) {
      const siteWashing = activeWashSiteId === vis.site.id;
      const amt = siteWashing ? doorClosedAmt : 0;

      const doorY = THREE.MathUtils.lerp(6.4, 2.2, amt);
      vis.frontDoor.visible = amt > 0.04;
      vis.rearDoor.visible = amt > 0.04;
      vis.frontDoor.position.y = doorY;
      vis.rearDoor.position.y = doorY;

      vis.statusLightMat.color.setHex(siteWashing ? 0xef4444 : 0x22c55e);

      if (siteWashing) {
        vis.leftBrush.rotation.y += dt * 7.5;
        vis.rightBrush.rotation.y -= dt * 7.5;
        vis.topBrush.rotation.x += dt * 6.5;
        const sweep = Math.sin(elapsed * 2.4) * 1.45;
        vis.leftBrush.position.x = -2.25 + Math.sin(elapsed * 3.1) * 0.28;
        vis.rightBrush.position.x = 2.25 - Math.sin(elapsed * 3.1) * 0.28;
        vis.leftBrush.position.z = sweep;
        vis.rightBrush.position.z = sweep;
        vis.topBrush.position.z = sweep;
        vis.topBrush.position.y = 3.05 + Math.sin(elapsed * 4.0) * 0.22;

        vis.waterCurtain.visible = true;
        waterMat.opacity = 0.34 + 0.22 * Math.abs(Math.sin(elapsed * 14));
        foamMat.opacity = 0.25 + 0.18 * Math.abs(Math.cos(elapsed * 9));
        vis.waterCurtain.position.z = Math.sin(elapsed * 2.8) * 1.1;
      } else {
        vis.leftBrush.position.set(-2.95, 2.0, 0);
        vis.rightBrush.position.set(2.95, 2.0, 0);
        vis.topBrush.position.set(0, 3.65, 0);
        vis.waterCurtain.visible = false;
      }
    }

    return {
      nearCarWash: check.nearBay,
      insideCarWash: check.insideBay,
      canWash: check.canWash && !isWashing,
      isWashing,
      washProgress01,
      washLocked: isWashing,
      nearestSiteId: nearest.site.id,
      nearestSiteLabel: nearest.site.shortLabel,
      nearestSiteDistM: Math.round(nearest.distanceM),
      washCompletedJustNow,
    };
  };

  const dispose = (): void => {
    washAudio.dispose();
    mountedVisuals.clear();
    parent.remove(group);
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) m.dispose();
    for (const t of disposableTex) t.dispose();
  };

  return {
    update,
    startWash,
    warmAt,
    groundAt,
    dispose,
  };
}
