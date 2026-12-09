import * as THREE from 'three';
import type { WorldTextureSet } from './proceduralTextures';

export interface LosSantosAssetKit {
  coastalHouses: THREE.Group[];
  gtaCornerStorefront: THREE.Group;
  californiaPalm: THREE.Group;
  palmFrondMaterial: THREE.MeshStandardMaterial;
  flutedStreetPole: THREE.Group;
  fireHydrant: THREE.Group;
  utilityPole: THREE.Group;
  streetWireNet: THREE.Group;
  tireStackBarrier: THREE.Group;
  yellowCrossSign: THREE.Group;
  highwayGantry: THREE.Group;
  windowGlowMaterial: THREE.MeshStandardMaterial;
  streetBulbGlowMaterial: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function createArchedWallGeometry(
  width: number,
  height: number,
  depth: number,
  archW: number,
  archH: number,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const ha = archW * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(-ha, 0);
  shape.lineTo(-ha, archH - ha);
  shape.absarc(0, archH - ha, ha, Math.PI, 0, true);
  shape.lineTo(ha, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, height);
  shape.lineTo(-hw, height);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 10,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

function createPitchedRoofGeometry(
  width: number,
  depth: number,
  ridgeHeight: number,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(0, ridgeHeight);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

export function buildLosSantosAssetKit(
  textures: WorldTextureSet,
): LosSantosAssetKit {
  const disposables: Array<{ dispose: () => void }> = [];

  // Shared Architectural Materials (roughness varied >= 0.25 across parts!)
  const makeStucco = (hex: number) => {
    const m = new THREE.MeshStandardMaterial({
      map: textures.stuccoWall,
      color: hex,
      roughness: 0.86,
      metalness: 0.03,
      envMapIntensity: 0.18,
    });
    disposables.push(m);
    return m;
  };

  const blueStucco = makeStucco(0x7fb3cf);
  const sageStucco = makeStucco(0x9ca49b);
  const peachStucco = makeStucco(0xd8b1a0);
  const sandStucco = makeStucco(0xdcc9ab);
  const creamWall = makeStucco(0xeae2d2);
  const terracottaWall = makeStucco(0xc96a4b);

  const clayRoofMat = new THREE.MeshStandardMaterial({
    map: textures.clayRoofTiles,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.2,
  });
  const slateRoofMat = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    roughness: 0.82,
    metalness: 0.08,
    envMapIntensity: 0.2,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xf4efe6,
    roughness: 0.72,
    metalness: 0.05,
    envMapIntensity: 0.22,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1f252d,
    roughness: 0.42,
    metalness: 0.72,
    envMapIntensity: 0.42,
  });
  const flutedSteelMat = new THREE.MeshStandardMaterial({
    color: 0x868e96,
    roughness: 0.44,
    metalness: 0.68,
    envMapIntensity: 0.44,
  });
  const woodPoleMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    color: 0x8b6c4c,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.14,
  });
  const hedgeMat = new THREE.MeshStandardMaterial({
    color: 0x4f7529,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.14,
  });
  const windowGlowMaterial = new THREE.MeshStandardMaterial({
    color: 0x1e2c3a,
    emissive: 0xffd89b,
    emissiveIntensity: 0.12,
    roughness: 0.16,
    metalness: 0.55,
    envMapIntensity: 0.75,
  });
  const streetBulbGlowMaterial = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xffcf70,
    emissiveIntensity: 0.15,
    roughness: 0.25,
  });
  const hydrantMat = new THREE.MeshStandardMaterial({
    color: 0x9b9232,
    roughness: 0.48,
    metalness: 0.42,
    envMapIntensity: 0.35,
  });

  disposables.push(
    clayRoofMat,
    slateRoofMat,
    trimMat,
    darkMetalMat,
    flutedSteelMat,
    woodPoleMat,
    hedgeMat,
    windowGlowMaterial,
    streetBulbGlowMaterial,
    hydrantMat,
  );

  const addBox = (
    grp: THREE.Group,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
  ) => {
    const g = new THREE.BoxGeometry(w, h, d);
    disposables.push(g);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    grp.add(m);
    return m;
  };

  // ============================================================================
  // HOUSE ARCHETYPE 1: Vespucci 2-Story Blue Coastal Duplex (IMG_6043 Left House!)
  // ============================================================================
  const buildBlueDuplex = (): THREE.Group => {
    const g = new THREE.Group();
    // Main two-story stepped stucco massing
    addBox(g, 11.4, 7.6, 10.2, 0, 3.8, -0.8, blueStucco);
    addBox(g, 4.8, 7.8, 3.0, -3.3, 3.9, 5.2, blueStucco);
    // Pitched clay-tile roof + eaves
    const roofG = createPitchedRoofGeometry(12.6, 11.4, 2.3);
    disposables.push(roofG);
    const roof = new THREE.Mesh(roofG, clayRoofMat);
    roof.position.set(0, 7.6, -0.8);
    g.add(roof);
    const frontRoofG = createPitchedRoofGeometry(5.6, 3.6, 1.4);
    disposables.push(frontRoofG);
    const frontRoof = new THREE.Mesh(frontRoofG, clayRoofMat);
    frontRoof.position.set(-3.3, 7.8, 5.2);
    g.add(frontRoof);

    // Second floor recessed balcony + railing
    addBox(g, 6.2, 0.32, 2.2, 2.5, 4.1, 4.9, trimMat);
    addBox(g, 6.2, 1.05, 0.16, 2.5, 4.75, 5.95, darkMetalMat);
    addBox(g, 0.24, 4.1, 0.24, 5.3, 2.05, 5.8, trimMat);
    // Ground garage door + upper glass windows
    addBox(g, 4.2, 2.6, 0.18, 2.4, 1.3, 4.32, trimMat);
    addBox(g, 3.4, 2.1, 0.16, -3.3, 5.8, 6.72, windowGlowMaterial);
    addBox(g, 4.6, 2.2, 0.16, 2.4, 5.8, 4.32, windowGlowMaterial);
    addBox(g, 3.0, 1.9, 0.16, -3.3, 2.1, 6.72, windowGlowMaterial);
    // Side AC condenser & front courtyard wall + hedge (IMG_6043!)
    addBox(g, 0.6, 0.9, 1.1, 5.9, 4.9, 0.4, trimMat);
    addBox(g, 11.8, 1.45, 0.38, 0, 0.72, 8.2, creamWall);
    addBox(g, 11.2, 1.15, 0.95, 0, 1.45, 8.2, hedgeMat);
    return g;
  };

  // ============================================================================
  // HOUSE ARCHETYPE 2: Los Santos Arched Peach Coastal Villa (IMG_6043 Center-Right!)
  // ============================================================================
  const buildPeachArchVilla = (): THREE.Group => {
    const g = new THREE.Group();
    addBox(g, 13.0, 7.2, 10.6, 0, 3.6, -1.0, peachStucco);
    // Signature arched front balcony facade
    const archG = createArchedWallGeometry(6.8, 4.2, 0.45, 3.8, 3.4);
    disposables.push(archG);
    const archWall = new THREE.Mesh(archG, peachStucco);
    archWall.position.set(-1.5, 3.6, 4.6);
    g.add(archWall);
    // Terracotta barrel roof cap + stepped parapet
    addBox(g, 13.4, 0.55, 11.2, 0, 7.45, -1.0, terracottaWall);
    const roofG = createPitchedRoofGeometry(13.2, 6.4, 1.7);
    disposables.push(roofG);
    const roof = new THREE.Mesh(roofG, clayRoofMat);
    roof.position.set(0, 7.7, -3.1);
    g.add(roof);

    // Recessed balcony slab + railing + side stair + windows
    addBox(g, 6.8, 0.35, 2.4, -1.5, 3.6, 5.5, creamWall);
    addBox(g, 6.8, 1.0, 0.2, -1.5, 4.25, 6.6, peachStucco);
    addBox(g, 3.4, 2.4, 0.18, 3.8, 5.3, 4.32, windowGlowMaterial);
    addBox(g, 3.2, 2.2, 0.18, -1.5, 5.2, 4.28, windowGlowMaterial);
    addBox(g, 4.0, 2.5, 0.2, 3.6, 1.25, 4.34, darkMetalMat);
    // Exterior AC units & coral-painted front garden wall + green hedge
    addBox(g, 0.75, 0.65, 0.55, 4.0, 2.9, 4.5, trimMat);
    addBox(g, 0.75, 0.65, 0.55, 5.0, 2.9, 4.5, trimMat);
    addBox(g, 12.8, 1.6, 0.4, 0, 0.8, 8.0, terracottaWall);
    addBox(g, 12.2, 1.1, 0.9, 0, 1.65, 8.0, hedgeMat);
    return g;
  };

  // ============================================================================
  // HOUSE ARCHETYPE 3: Sage-Grey Contemporary Beach Townhouse (IMG_6043 Mid!)
  // ============================================================================
  const buildSageTownhouse = (): THREE.Group => {
    const g = new THREE.Group();
    addBox(g, 12.2, 7.8, 10.4, 0, 3.9, -0.6, sageStucco);
    // Cantilevered upper floor overhang & horizontal fascia
    addBox(g, 12.8, 3.4, 11.8, 0, 6.0, 0.1, sageStucco);
    addBox(g, 13.2, 0.42, 12.2, 0, 7.9, 0.1, trimMat);
    // Long second-floor horizontal ribbon windows & balcony railing
    addBox(g, 10.4, 1.75, 0.18, 0, 6.1, 6.02, windowGlowMaterial);
    addBox(g, 12.6, 0.95, 0.14, 0, 4.65, 6.0, darkMetalMat);
    // Ground floor recessed garage + glass entry + stairs
    addBox(g, 4.4, 2.5, 0.18, -3.2, 1.25, 4.64, darkMetalMat);
    addBox(g, 3.6, 2.3, 0.18, 2.8, 1.45, 4.64, windowGlowMaterial);
    // Front low concrete courtyard wall + hedge
    addBox(g, 12.2, 1.35, 0.36, 0, 0.68, 7.9, sandStucco);
    addBox(g, 11.4, 0.95, 0.85, 0, 1.35, 7.9, hedgeMat);
    return g;
  };

  // ============================================================================
  // HOUSE ARCHETYPE 4: Vinewood / California Craftsman Bungalow
  // ============================================================================
  const buildCraftsmanHouse = (): THREE.Group => {
    const g = new THREE.Group();
    // Stone/stucco plinth base + main warm sand body
    addBox(g, 12.4, 1.0, 11.0, 0, 0.5, -0.4, slateRoofMat);
    addBox(g, 12.0, 4.2, 10.4, 0, 3.1, -0.4, sandStucco);
    // Gabled roof + front porch gable
    const mainRoof = createPitchedRoofGeometry(13.2, 11.6, 2.7);
    disposables.push(mainRoof);
    const mr = new THREE.Mesh(mainRoof, slateRoofMat);
    mr.position.set(0, 5.2, -0.4);
    g.add(mr);

    const porchRoof = createPitchedRoofGeometry(7.6, 3.6, 1.6);
    disposables.push(porchRoof);
    const pr = new THREE.Mesh(porchRoof, slateRoofMat);
    pr.position.set(-2.0, 3.9, 6.1);
    g.add(pr);

    // Deep covered front porch + steps + tapered columns
    addBox(g, 7.4, 0.8, 3.2, -2.0, 0.4, 6.1, creamWall);
    addBox(g, 3.6, 0.4, 1.1, -2.0, 0.2, 8.1, creamWall);
    [-5.2, -2.0, 1.2].forEach((px) => {
      addBox(g, 0.38, 3.1, 0.38, px, 2.35, 7.3, trimMat);
    });
    // Windows & garage bay
    addBox(g, 3.8, 2.4, 0.18, 3.6, 1.6, 4.82, trimMat);
    addBox(g, 3.2, 1.8, 0.16, -2.0, 2.6, 4.82, windowGlowMaterial);
    // Front hedge row
    addBox(g, 5.2, 1.1, 0.9, 3.6, 0.55, 8.0, hedgeMat);
    return g;
  };

  // ============================================================================
  // TALL CALIFORNIA FAN PALM (15m tall curved ringed trunk + golden-green fronds!)
  // ============================================================================
  const buildCaliforniaPalm = (): { group: THREE.Group; frondMat: THREE.MeshStandardMaterial } => {
    const g = new THREE.Group();
    const trunkMat = new THREE.MeshStandardMaterial({
      map: textures.palmBark,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.14,
    });
    const frondMat = new THREE.MeshStandardMaterial({
      color: 0x5c762e,
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
      envMapIntensity: 0.16,
    });
    const drySkirtMat = new THREE.MeshStandardMaterial({
      color: 0x8c7046,
      roughness: 0.94,
      metalness: 0.02,
    });
    disposables.push(trunkMat, frondMat, drySkirtMat);

    // Gently curved slender tall trunk via TubeGeometry (~21.5m tall!)
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.24, 6.8, 0.1),
      new THREE.Vector3(0.56, 14.2, -0.14),
      new THREE.Vector3(0.38, 21.5, 0.08),
    ]);
    const trunkGeo = new THREE.TubeGeometry(trunkCurve, 14, 0.38, 8, false);
    // Taper trunk smoothly from bottom to top
    const pos = trunkGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = THREE.MathUtils.clamp(y / 21.5, 0, 1);
      const taper = THREE.MathUtils.lerp(1.38, 0.58, t);
      const cx = THREE.MathUtils.lerp(0, 0.38, t);
      const cz = THREE.MathUtils.lerp(0, 0.08, t);
      pos.setX(i, cx + (pos.getX(i) - cx) * taper);
      pos.setZ(i, cz + (pos.getZ(i) - cz) * taper);
    }
    trunkGeo.computeVertexNormals();
    disposables.push(trunkGeo);
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    g.add(trunk);

    // Dry golden palm frond skirt just beneath green crown
    const skirtGeo = new THREE.ConeGeometry(1.25, 1.75, 8);
    disposables.push(skirtGeo);
    const skirt = new THREE.Mesh(skirtGeo, drySkirtMat);
    skirt.position.set(0.38, 20.4, 0.08);
    g.add(skirt);

    // 14 Arching California Fan Palm Fronds
    const frondShape = new THREE.Shape();
    frondShape.moveTo(0, 0);
    frondShape.quadraticCurveTo(1.15, 1.75, 0.62, 3.65);
    frondShape.lineTo(0, 4.35);
    frondShape.lineTo(-0.62, 3.65);
    frondShape.quadraticCurveTo(-1.15, 1.75, 0, 0);
    const frondGeo = new THREE.ShapeGeometry(frondShape, 5);
    // Bend frond gently downward along length
    const fPos = frondGeo.attributes.position;
    for (let i = 0; i < fPos.count; i++) {
      const fy = fPos.getY(i);
      fPos.setZ(i, -0.14 * fy * fy);
    }
    frondGeo.computeVertexNormals();
    disposables.push(frondGeo);

    for (let i = 0; i < 14; i++) {
      const yaw = (i / 14) * Math.PI * 2 + (i % 2) * 0.15;
      const pitch = i % 2 === 0 ? 1.15 : 0.72;
      const frond = new THREE.Mesh(frondGeo, frondMat);
      frond.position.set(0.38, 21.4, 0.08);
      frond.rotation.order = 'YXZ';
      frond.rotation.y = yaw;
      frond.rotation.x = pitch;
      g.add(frond);
    }
    return { group: g, frondMat };
  };

  // ============================================================================
  // FLUTED GREY STEEL CORNER STREETLIGHT POLE (IMG_6043 Foreground Pole!)
  // ============================================================================
  const buildFlutedStreetPole = (): THREE.Group => {
    const g = new THREE.Group();
    const baseGeo = new THREE.CylinderGeometry(0.26, 0.38, 1.25, 10);
    const shaftGeo = new THREE.CylinderGeometry(0.11, 0.21, 8.6, 10);
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 9.6, 0),
      new THREE.Vector3(0.9, 10.1, 0),
      new THREE.Vector3(2.3, 9.85, 0),
    ]);
    const armGeo = new THREE.TubeGeometry(armCurve, 8, 0.075, 6, false);
    const hoodGeo = new THREE.BoxGeometry(0.95, 0.24, 0.42);
    const bulbGeo = new THREE.BoxGeometry(0.76, 0.1, 0.3);
    disposables.push(baseGeo, shaftGeo, armGeo, hoodGeo, bulbGeo);

    const base = new THREE.Mesh(baseGeo, flutedSteelMat);
    base.position.y = 0.625;
    const shaft = new THREE.Mesh(shaftGeo, flutedSteelMat);
    shaft.position.y = 5.4;
    const arm = new THREE.Mesh(armGeo, flutedSteelMat);
    const hood = new THREE.Mesh(hoodGeo, flutedSteelMat);
    hood.position.set(2.45, 9.85, 0);
    const bulb = new THREE.Mesh(bulbGeo, streetBulbGlowMaterial);
    bulb.position.set(2.45, 9.71, 0);
    g.add(base, shaft, arm, hood, bulb);
    return g;
  };

  // ============================================================================
  // YELLOW/OLIVE CORNER FIRE HYDRANT (IMG_6043 Next to Corner Pole!)
  // ============================================================================
  const buildFireHydrant = (): THREE.Group => {
    const g = new THREE.Group();
    const baseG = new THREE.CylinderGeometry(0.22, 0.25, 0.18, 8);
    const bodyG = new THREE.CylinderGeometry(0.17, 0.18, 0.68, 10);
    const domeG = new THREE.SphereGeometry(0.18, 10, 6);
    const nozG = new THREE.CylinderGeometry(0.07, 0.07, 0.44, 8);
    nozG.rotateZ(Math.PI / 2);
    disposables.push(baseG, bodyG, domeG, nozG);

    const base = new THREE.Mesh(baseG, hydrantMat);
    base.position.y = 0.09;
    const body = new THREE.Mesh(bodyG, hydrantMat);
    body.position.y = 0.52;
    const dome = new THREE.Mesh(domeG, hydrantMat);
    dome.position.y = 0.88;
    const noz = new THREE.Mesh(nozG, hydrantMat);
    noz.position.y = 0.68;
    g.add(base, body, dome, noz);
    return g;
  };

  // ============================================================================
  // TIMBER UTILITY POLE WITH DOUBLE CROSSARMS & TRANSFORMER (IMG_6043!)
  // ============================================================================
  const buildUtilityPole = (): THREE.Group => {
    const g = new THREE.Group();
    const poleG = new THREE.CylinderGeometry(0.16, 0.24, 12.4, 8);
    const armG = new THREE.BoxGeometry(3.4, 0.16, 0.18);
    const insG = new THREE.CylinderGeometry(0.06, 0.07, 0.2, 6);
    const transG = new THREE.CylinderGeometry(0.32, 0.32, 0.95, 10);
    disposables.push(poleG, armG, insG, transG);

    const pole = new THREE.Mesh(poleG, woodPoleMat);
    pole.position.y = 6.2;
    g.add(pole);

    [11.0, 11.95].forEach((ay) => {
      const arm = new THREE.Mesh(armG, woodPoleMat);
      arm.position.set(0, ay, 0);
      g.add(arm);
      [-1.4, 0, 1.4].forEach((ix) => {
        const ins = new THREE.Mesh(insG, darkMetalMat);
        ins.position.set(ix, ay + 0.16, 0);
        g.add(ins);
      });
    });

    const transformer = new THREE.Mesh(transG, flutedSteelMat);
    transformer.position.set(0.38, 9.4, 0);
    g.add(transformer);
    return g;
  };

  // ============================================================================
  // GALVANIZED CHAIN-LINK WIRE STREET NET PANEL (6m wide x 2.15m tall)
  // ============================================================================
  const buildStreetWireNet = (): THREE.Group => {
    const g = new THREE.Group();
    const netCanvas = document.createElement('canvas');
    netCanvas.width = 128;
    netCanvas.height = 128;
    const ctx = netCanvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      ctx.strokeStyle = '#d4dde6';
      ctx.lineWidth = 4;
      for (let offset = -128; offset <= 256; offset += 24) {
        ctx.beginPath();
        ctx.moveTo(offset, 0);
        ctx.lineTo(offset + 128, 128);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(offset + 128, 0);
        ctx.lineTo(offset, 128);
        ctx.stroke();
      }
      ctx.strokeStyle = '#93a0ae';
      ctx.lineWidth = 1.6;
      for (let offset = -128; offset <= 256; offset += 24) {
        ctx.beginPath();
        ctx.moveTo(offset + 2, 0);
        ctx.lineTo(offset + 130, 128);
        ctx.stroke();
      }
    }
    const wireTex = new THREE.CanvasTexture(netCanvas);
    wireTex.colorSpace = THREE.SRGBColorSpace;
    wireTex.wrapS = THREE.RepeatWrapping;
    wireTex.wrapT = THREE.RepeatWrapping;
    wireTex.repeat.set(6, 2);
    wireTex.needsUpdate = true;

    const wireMeshMat = new THREE.MeshStandardMaterial({
      map: wireTex,
      alphaTest: 0.35,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.42,
      metalness: 0.68,
      envMapIntensity: 0.45,
    });
    const postGeo = new THREE.CylinderGeometry(0.065, 0.075, 2.25, 8);
    const railGeo = new THREE.CylinderGeometry(0.045, 0.045, 6.0, 6);
    railGeo.rotateZ(Math.PI / 2);
    const wireGeo = new THREE.PlaneGeometry(5.92, 1.98);
    disposables.push(wireTex, wireMeshMat, postGeo, railGeo, wireGeo);

    [-2.96, 0, 2.96].forEach((px) => {
      const post = new THREE.Mesh(postGeo, flutedSteelMat);
      post.position.set(px, 1.125, 0);
      g.add(post);
    });
    [2.16, 0.2].forEach((ry) => {
      const rail = new THREE.Mesh(railGeo, flutedSteelMat);
      rail.position.set(0, ry, 0);
      g.add(rail);
    });
    const mesh = new THREE.Mesh(wireGeo, wireMeshMat);
    mesh.position.set(0, 1.18, 0);
    g.add(mesh);
    return g;
  };

  // ============================================================================
  // OVERHEAD STEEL TRUSS HIGHWAY GANTRY WITH GREEN DIRECTION SIGNBOARD
  // ============================================================================
  const buildHighwayGantry = (): THREE.Group => {
    const g = new THREE.Group();
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 512;
    signCanvas.height = 128;
    const sctx = signCanvas.getContext('2d');
    if (sctx) {
      sctx.fillStyle = '#0f5c3a';
      sctx.fillRect(0, 0, 512, 128);
      sctx.strokeStyle = '#f8fafc';
      sctx.lineWidth = 6;
      sctx.strokeRect(8, 8, 496, 112);
      sctx.fillStyle = '#ffffff';
      sctx.font = 'bold 34px sans-serif';
      sctx.textAlign = 'center';
      sctx.fillText('LOS SANTOS  METRO  FWY', 256, 56);
      sctx.fillStyle = '#facc15';
      sctx.font = 'bold 24px sans-serif';
      sctx.fillText('DOWNTOWN  •  HARBOR  •  COAST', 256, 98);
    }
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    signTex.needsUpdate = true;

    const signFaceMat = new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.45,
      metalness: 0.1,
      envMapIntensity: 0.25,
    });
    const colGeo = new THREE.BoxGeometry(0.75, 9.4, 0.75);
    const beamGeo = new THREE.BoxGeometry(47.6, 1.05, 0.85);
    const signGeo = new THREE.BoxGeometry(13.5, 3.15, 0.24);
    disposables.push(signTex, signFaceMat, colGeo, beamGeo, signGeo);

    [-23.6, 23.6].forEach((cx) => {
      const col = new THREE.Mesh(colGeo, flutedSteelMat);
      col.position.set(cx, 4.7, 0);
      g.add(col);
    });
    const topBeam = new THREE.Mesh(beamGeo, flutedSteelMat);
    topBeam.position.set(0, 9.0, 0);
    const lowBeam = new THREE.Mesh(beamGeo, darkMetalMat);
    lowBeam.position.set(0, 7.75, 0);
    g.add(topBeam, lowBeam);

    [-8.5, 8.5].forEach((sx) => {
      const sign = new THREE.Mesh(signGeo, signFaceMat);
      sign.position.set(sx, 8.38, 0.48);
      g.add(sign);
    });
    return g;
  };

  // ============================================================================
  // GTA V TEAL CORNER COMMERCIAL STOREFRONT + ROOFTOP BILLBOARD FRAME (IMG_6090!)
  // ============================================================================
  const buildGtaCornerStorefront = (): THREE.Group => {
    const g = new THREE.Group();
    const tealMat = makeStucco(0x4b938c);
    const mintAccentMat = makeStucco(0x7ac3b8);
    const awningMat = new THREE.MeshStandardMaterial({
      color: 0xc8bfae,
      roughness: 0.76,
      metalness: 0.08,
      envMapIntensity: 0.2,
    });
    const signBoardCanvas = document.createElement('canvas');
    signBoardCanvas.width = 512;
    signBoardCanvas.height = 128;
    const sctx = signBoardCanvas.getContext('2d');
    if (sctx) {
      sctx.fillStyle = '#ebe5da';
      sctx.fillRect(0, 0, 512, 128);
      sctx.fillStyle = '#0f766e';
      sctx.fillRect(0, 0, 512, 18);
      sctx.fillRect(0, 110, 512, 18);
      sctx.fillStyle = '#1f2937';
      sctx.font = 'bold 42px sans-serif';
      sctx.textAlign = 'center';
      sctx.fillText('LOS SANTOS LIQUOR & DELI', 256, 78);
    }
    const fasciaTex = new THREE.CanvasTexture(signBoardCanvas);
    fasciaTex.colorSpace = THREE.SRGBColorSpace;
    fasciaTex.needsUpdate = true;
    const fasciaMat = new THREE.MeshStandardMaterial({
      map: fasciaTex,
      roughness: 0.56,
      metalness: 0.05,
    });
    disposables.push(awningMat, fasciaTex, fasciaMat);

    // Main commercial corner shop block
    addBox(g, 19.5, 6.2, 13.5, 0, 3.1, -1.0, tealMat);
    addBox(g, 20.1, 0.75, 14.1, 0, 6.55, -1.0, mintAccentMat);
    // Deep overhanging flat commercial canopy (matching left storefront in IMG_6090!)
    addBox(g, 20.8, 0.52, 4.4, 0, 4.35, 7.2, awningMat);
    addBox(g, 20.8, 0.9, 0.45, 0, 4.9, 9.25, fasciaMat);
    // Steel awning support columns
    [-8.6, -2.8, 2.8, 8.6].forEach((cx) => {
      addBox(g, 0.34, 4.2, 0.34, cx, 2.1, 8.95, tealMat);
    });
    // Shopfront dark display glazing + recessed doors
    addBox(g, 16.4, 2.8, 0.2, 0, 2.0, 5.76, windowGlowMaterial);
    addBox(g, 2.8, 2.9, 0.24, -4.2, 1.45, 5.8, darkMetalMat);
    addBox(g, 2.8, 2.9, 0.24, 4.2, 1.45, 5.8, darkMetalMat);
    // Rooftop steel billboard truss & AC units
    addBox(g, 1.6, 1.1, 1.6, -5.5, 7.3, -1.5, slateRoofMat);
    addBox(g, 0.25, 4.8, 0.25, 2.0, 9.0, -3.5, flutedSteelMat);
    addBox(g, 0.25, 4.8, 0.25, 8.2, 9.0, -3.5, flutedSteelMat);
    addBox(g, 8.6, 3.8, 0.25, 5.1, 10.6, -3.5, fasciaMat);
    return g;
  };

  // ============================================================================
  // FIVE-TIRE ROADSIDE BARRIER STACK (5 heavy black rubber tires stacked & grouped!)
  // ============================================================================
  const buildTireStackBarrier = (): THREE.Group => {
    const g = new THREE.Group();
    const rubberMat = new THREE.MeshStandardMaterial({
      color: 0x1a1c20,
      roughness: 0.92,
      metalness: 0.06,
      envMapIntensity: 0.14,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x5c6470,
      roughness: 0.55,
      metalness: 0.52,
    });
    const tireGeo = new THREE.TorusGeometry(0.42, 0.19, 10, 18);
    tireGeo.rotateX(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.22, 12);
    disposables.push(rubberMat, rimMat, tireGeo, rimGeo);

    // Cluster of 5 heavy street tires arranged like a GTA roadside stack
    const coords: Array<[number, number, number, number]> = [
      [-0.85, 0.2, 0.0, 0],
      [0.08, 0.2, 0.12, 0],
      [1.02, 0.2, -0.08, 0],
      [-0.38, 0.54, 0.05, 0.06],
      [0.54, 0.54, 0.02, -0.05],
    ];
    coords.forEach(([tx, ty, tz, tilt]) => {
      const tire = new THREE.Mesh(tireGeo, rubberMat);
      tire.position.set(tx, ty, tz);
      tire.rotation.z = tilt;
      g.add(tire);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.position.set(tx, ty, tz);
      rim.rotation.z = tilt;
      g.add(rim);
    });
    return g;
  };

  // ============================================================================
  // YELLOW DIAMOND PEDESTRIAN CROSSING SIGN (Matching IMG_6090 Center!)
  // ============================================================================
  const buildYellowCrossSign = (): THREE.Group => {
    const g = new THREE.Group();
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.42,
      metalness: 0.14,
      envMapIntensity: 0.35,
    });
    const postGeo = new THREE.CylinderGeometry(0.055, 0.065, 3.6, 8);
    const diamondGeo = new THREE.BoxGeometry(0.95, 0.95, 0.06);
    const figGeo = new THREE.BoxGeometry(0.18, 0.52, 0.08);
    disposables.push(signMat, postGeo, diamondGeo, figGeo);

    const post = new THREE.Mesh(postGeo, flutedSteelMat);
    post.position.y = 1.8;
    const diamond = new THREE.Mesh(diamondGeo, signMat);
    diamond.position.set(0, 3.5, 0.06);
    diamond.rotation.z = Math.PI / 4;
    const fig = new THREE.Mesh(figGeo, darkMetalMat);
    fig.position.set(0, 3.5, 0.08);
    g.add(post, diamond, fig);
    return g;
  };

  const coastalHouses = [
    buildBlueDuplex(),
    buildPeachArchVilla(),
    buildSageTownhouse(),
    buildCraftsmanHouse(),
  ];
  const palmBuilt = buildCaliforniaPalm();

  return {
    coastalHouses,
    gtaCornerStorefront: buildGtaCornerStorefront(),
    californiaPalm: palmBuilt.group,
    palmFrondMaterial: palmBuilt.frondMat,
    flutedStreetPole: buildFlutedStreetPole(),
    fireHydrant: buildFireHydrant(),
    utilityPole: buildUtilityPole(),
    streetWireNet: buildStreetWireNet(),
    tireStackBarrier: buildTireStackBarrier(),
    yellowCrossSign: buildYellowCrossSign(),
    highwayGantry: buildHighwayGantry(),
    windowGlowMaterial,
    streetBulbGlowMaterial,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
