import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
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

interface SharedTemplate {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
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
  remoteGroup: THREE.Group | null;
  mixer: THREE.AnimationMixer | null;
  bayX: number;
  bayZ: number;
  padY: number;
}

let sharedLoader: GLTFLoader | null = null;
let sharedDraco: DRACOLoader | null = null;
const templatePromises = new Map<string, Promise<SharedTemplate | null>>();

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
    sharedDraco = new DRACOLoader();
    sharedDraco.setDecoderPath('/draco/');
    sharedLoader.setDRACOLoader(sharedDraco);
    sharedLoader.setMeshoptDecoder(MeshoptDecoder);
  }
  return sharedLoader;
}

/** Downscales oversized PNG textures in-memory so mobile/desktop GPUs stay cool and smooth. */
function compressTexturesInPlace(root: THREE.Object3D, maxDim: number, maxAniso: number): void {
  const seen = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      const m = mat as THREE.MeshStandardMaterial;
      const texList: Array<THREE.Texture | null | undefined> = [
        m.map,
        m.normalMap,
        m.roughnessMap,
        m.metalnessMap,
        m.emissiveMap,
      ];
      for (const tex of texList) {
        if (!tex || seen.has(tex)) continue;
        seen.add(tex);
        tex.anisotropy = Math.min(maxAniso, 2);
        const img = tex.image as
          | HTMLImageElement
          | HTMLCanvasElement
          | ImageBitmap
          | undefined;
        if (!img || typeof document === 'undefined') continue;
        const w = (img as { width?: number }).width ?? 0;
        const h = (img as { height?: number }).height ?? 0;
        if (w <= maxDim && h <= maxDim) continue;
        if (w <= 0 || h <= 0) continue;
        try {
          const scale = maxDim / Math.max(w, h);
          const cw = Math.max(64, Math.round(w * scale));
          const ch = Math.max(64, Math.round(h * scale));
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          ctx.drawImage(img as CanvasImageSource, 0, 0, cw, ch);
          tex.image = canvas;
          tex.needsUpdate = true;
        } catch {
          // Ignore tainted/non-drawable images
        }
      }
    }
  });
}

function loadSharedTemplate(
  url: string,
  maxTexDim: number,
  maxAniso: number,
): Promise<SharedTemplate | null> {
  const existing = templatePromises.get(url);
  if (existing) return existing;
  const p = new Promise<SharedTemplate | null>((resolve) => {
    getLoader().load(
      url,
      (gltf) => {
        compressTexturesInPlace(gltf.scene, maxTexDim, maxAniso);
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = false;
            mesh.receiveShadow = false;
          }
        });
        resolve({ scene: gltf.scene, animations: gltf.animations ?? [] });
      },
      undefined,
      () => {
        resolve(null);
      },
    );
  });
  templatePromises.set(url, p);
  return p;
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
  const { parent, isMobile, isIOS, isSoftwareGl, isSmartTv = false, maxAnisotropy } = options;
  const lowMem = isMobile || isIOS || isSoftwareGl;
  // On Smart TVs we skip downloading the 26MB/16MB remote GLBs and use our crisp light 3D wash bay!
  const mountRadius = isSmartTv ? 0 : lowMem ? 250 : 460;
  const evictRadius = isSmartTv ? 0 : lowMem ? 480 : 860;
  const maxTexDim = lowMem ? 256 : 512;

  const group = new THREE.Group();
  group.name = 'car_wash_manager';
  parent.add(group);

  const washAudio = new WashAudioSynth();
  const mountedVisuals = new Map<CarWashSiteSpec['id'], MountedSiteVisual>();
  const remoteInFlight = new Set<CarWashSiteSpec['id']>();

  // Shared ultra-light materials for procedural doors, brushes, water sprays & bridge roads
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0x2f3540,
    roughness: 0.9,
    metalness: 0.05,
  });
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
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
    color: 0x0284c7,
    roughness: 0.8,
    metalness: 0.1,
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
    padMat,
    doorMat,
    frameMat,
    canopyMat,
    brushMat,
    waterMat,
    foamMat,
  ];

  const doorGeo = new THREE.BoxGeometry(8.2, 4.4, 0.28);
  const brushGeoSide = new THREE.CylinderGeometry(0.62, 0.62, 3.8, isSmartTv ? 8 : 12);
  const brushGeoTop = new THREE.CylinderGeometry(0.55, 0.55, 6.2, isSmartTv ? 8 : 12);
  brushGeoTop.rotateZ(Math.PI / 2);
  const waterPlaneGeo = new THREE.PlaneGeometry(7.2, 4.0);
  const foamStripGeo = new THREE.PlaneGeometry(6.8, 0.65);
  const statusGeo = new THREE.BoxGeometry(3.2, 0.34, 0.34);
  const pillarGeo = new THREE.BoxGeometry(0.65, 5.1, 0.65);
  const roofGeo = new THREE.BoxGeometry(10.0, 0.75, 13.6);
  const signTrimGeo = new THREE.BoxGeometry(10.2, 0.22, 0.22);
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
  );

  // Build lightweight pads, connector roads/bridges, and interactive wash tunnels immediately for all 6 sites
  for (const site of CAR_WASH_SITES) {
    const bay = getCarWashBayWorldCenter(site);
    const sampled = options.sampleGroundY?.(site.roadStartX, site.roadStartZ);
    const padY = typeof sampled === 'number' && Number.isFinite(sampled) ? sampled : 0.05;

    // 1. Flat Connector Road / Bridge Strip tying city road directly to the wash bay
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

    // 2. Site Root positioned at exact GLB world anchor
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

    // 3. Interactive Wash Tunnel Hardware (centered right over the GLB's `brush` bay at x=0, z=-10.5)
    const tunnel = new THREE.Group();
    tunnel.position.set(site.bayLocalX, site.bayLocalY, site.bayLocalZ);
    siteRoot.add(tunnel);

    // Lightweight structural frame & cyan canopy arch (so bay is always crisp even on Smart TV or while GLB loads)
    const pillarCoords: ReadonlyArray<[number, number]> = [
      [-4.6, -6.2],
      [4.6, -6.2],
      [-4.6, 6.2],
      [4.6, 6.2],
    ];
    for (const [px, pz] of pillarCoords) {
      const p = new THREE.Mesh(pillarGeo, frameMat);
      p.position.set(px, 2.55, pz);
      tunnel.add(p);
    }
    const roof = new THREE.Mesh(roofGeo, canopyMat);
    roof.position.set(0, 5.2, 0);
    tunnel.add(roof);

    const statusLightMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    disposableMats.push(statusLightMat);
    const statusFront = new THREE.Mesh(statusGeo, statusLightMat);
    statusFront.position.set(0, 4.95, 6.75);
    tunnel.add(statusFront);
    const statusRear = new THREE.Mesh(statusGeo, statusLightMat);
    statusRear.position.set(0, 4.95, -6.75);
    tunnel.add(statusRear);

    const trimFront = new THREE.Mesh(signTrimGeo, statusLightMat);
    trimFront.position.set(0, 5.65, 6.8);
    tunnel.add(trimFront);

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
      remoteGroup: null,
      mixer: null,
      bayX: bay.x,
      bayZ: bay.z,
      padY,
    });
  }

  let activeWashSiteId: CarWashSiteSpec['id'] | null = null;
  let washTimer = 0;
  let doorClosedAmt = 0; // 0 = open, 1 = locked shut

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

      // Check wash pad footprint
      const dx = x - site.x;
      const dz = z - site.z;
      const c = Math.cos(-site.rotY);
      const s = Math.sin(-site.rotY);
      const lx = dx * c + dz * s - site.bayLocalX;
      const lz = -dx * s + dz * c - site.bayLocalZ;
      if (Math.abs(lx) <= site.padWidth * 0.5 && Math.abs(lz) <= site.padDepth * 0.5) {
        return padY + 0.03;
      }

      // Check connector bridge / approach road strip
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

  const maybeStreamRemoteSite = (vis: MountedSiteVisual, distM: number): void => {
    if (isSmartTv || mountRadius <= 0) return;
    if (distM <= mountRadius && !vis.remoteGroup && !remoteInFlight.has(vis.site.id)) {
      remoteInFlight.add(vis.site.id);
      void loadSharedTemplate(vis.site.remoteUrl, maxTexDim, maxAnisotropy)
        .then((tpl) => {
          remoteInFlight.delete(vis.site.id);
          if (!tpl) return;
          const clone = tpl.scene.clone(true);
          vis.remoteGroup = clone;
          vis.root.add(clone);
          if (tpl.animations.length > 0) {
            const mixer = new THREE.AnimationMixer(clone);
            for (const clip of tpl.animations) {
              mixer.clipAction(clip).play();
            }
            vis.mixer = mixer;
          }
        })
        .catch(() => {
          remoteInFlight.delete(vis.site.id);
        });
    } else if (distM > evictRadius && vis.remoteGroup) {
      vis.mixer?.stopAllAction();
      vis.mixer = null;
      vis.root.remove(vis.remoteGroup);
      vis.remoteGroup = null;
    }
  };

  const warmAt = (x: number, z: number): void => {
    if (isSmartTv || mountRadius <= 0) return;
    let best: MountedSiteVisual | null = null;
    let bestDist = mountRadius;
    for (const vis of mountedVisuals.values()) {
      const d = Math.hypot(x - vis.bayX, z - vis.bayZ);
      if (d <= bestDist) {
        bestDist = d;
        best = vis;
      }
    }
    if (best) {
      maybeStreamRemoteSite(best, bestDist);
    }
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

    // Update all 6 sites (streaming remote GLBs cleanly + animating active tunnel doors/water/brushes)
    for (const vis of mountedVisuals.values()) {
      const d = Math.hypot(carX - vis.bayX, carZ - vis.bayZ);
      maybeStreamRemoteSite(vis, d);
      if (vis.mixer && d < evictRadius) {
        vis.mixer.update(dt);
      }

      const siteWashing = activeWashSiteId === vis.site.id;
      const amt = siteWashing ? doorClosedAmt : 0;

      // Doors roll down smoothly and lock shut during wash
      const doorY = THREE.MathUtils.lerp(6.4, 2.2, amt);
      vis.frontDoor.visible = amt > 0.04;
      vis.rearDoor.visible = amt > 0.04;
      vis.frontDoor.position.y = doorY;
      vis.rearDoor.position.y = doorY;

      vis.statusLightMat.color.setHex(siteWashing ? 0xef4444 : 0x22c55e);

      // Spin brushes & pulse pressurized water curtains while washing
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
    for (const vis of mountedVisuals.values()) {
      vis.mixer?.stopAllAction();
      vis.mixer = null;
      if (vis.remoteGroup) {
        vis.root.remove(vis.remoteGroup);
        vis.remoteGroup = null;
      }
    }
    mountedVisuals.clear();
    parent.remove(group);
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) m.dispose();
  };

  return {
    update,
    startWash,
    warmAt,
    groundAt,
    dispose,
  };
}
