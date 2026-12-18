import * as THREE from 'three';
import type { GtaCityBlueprint } from './gtaCityLayout';
import type { WorldTextureSet } from './proceduralTextures';

export interface CitiesAndNatureHandle {
  root: THREE.Group;
  blueprint: GtaCityBlueprint;
  towerMaterial: THREE.MeshStandardMaterial;
  streetLampGlowMaterial: THREE.MeshStandardMaterial;
  stationGlowMaterial: THREE.MeshStandardMaterial;
  windowGlowMaterial: THREE.MeshStandardMaterial;
  groundAt: (x: number, z: number, hintY?: number) => number | null;
  resolveCircle: (x: number, z: number, r: number) => [number, number];
  updateDynamic: (
    dt: number,
    elapsed: number,
    camX: number,
    camZ: number,
    renderDistance?: number,
    propsDistance?: number,
  ) => void;
  updateSunLighting: (
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    skyHorizon: THREE.Color,
    skyZenith: THREE.Color,
  ) => void;
  dispose: () => void;
}

export function buildCitiesAndStation(
  textures: WorldTextureSet,
  _isSoftwareGl: boolean,
  _maxAnisotropy = 4,
): CitiesAndNatureHandle {
  const root = new THREE.Group();
  root.name = 'CleanGroundRoot';

  const towerMaterial = new THREE.MeshStandardMaterial({
    map: textures.towerFacadeMap,
    emissiveMap: textures.towerWindowEmissive,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.08,
    roughness: 0.36,
    metalness: 0.4,
    envMapIntensity: 0.35,
  });

  const streetLampGlowMaterial = new THREE.MeshStandardMaterial({
    color: 0xfff3d1,
    emissive: 0xffd584,
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });

  const stationGlowMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffedd5,
    emissiveIntensity: 0.4,
    roughness: 0.25,
  });

  const windowGlowMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef3c7,
    emissiveIntensity: 0.25,
    roughness: 0.2,
    metalness: 0.25,
  });

  const emptyBlueprint: GtaCityBlueprint = {
    roads: [],
    intersections: [],
    waterBasins: [],
    bridges: [],
    piers: [],
    viaducts: [],
    ramps: [],
    skyscrapers: [],
    houses: [],
    hotels: [],
    commercials: [],
  };

  return {
    root,
    blueprint: emptyBlueprint,
    towerMaterial,
    streetLampGlowMaterial,
    stationGlowMaterial,
    windowGlowMaterial,
    groundAt: () => null,
    resolveCircle: (x: number, z: number) => [x, z],
    updateDynamic: () => {},
    updateSunLighting: () => {},
    dispose: () => {
      towerMaterial.dispose();
      streetLampGlowMaterial.dispose();
      stationGlowMaterial.dispose();
      windowGlowMaterial.dispose();
    },
  };
}
