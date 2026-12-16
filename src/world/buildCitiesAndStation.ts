import * as THREE from 'three';
import { buildGtaMetropolis, type BuiltGtaMetropolis } from './gtaCityBuilder';
import type { GtaCityBlueprint } from './gtaCityLayout';
import { createGtaCityMaterials } from './gtaCityTextures';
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
  isSoftwareGl: boolean,
  maxAnisotropy = 4,
): CitiesAndNatureHandle {
  const root = new THREE.Group();
  root.name = 'GtaCitiesAndNatureRoot';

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

  const gtaMats = createGtaCityMaterials(maxAnisotropy, isSoftwareGl);
  const metropolis: BuiltGtaMetropolis = buildGtaMetropolis({
    mats: gtaMats,
    streetLampGlowMaterial,
    windowGlowMaterial,
    stationGlowMaterial,
    isSoftwareGl,
  });
  root.add(metropolis.root);

  return {
    root,
    blueprint: metropolis.blueprint,
    towerMaterial,
    streetLampGlowMaterial,
    stationGlowMaterial,
    windowGlowMaterial,
    groundAt: metropolis.groundAt,
    resolveCircle: metropolis.resolveCircle,
    updateDynamic: (
      _dt: number,
      elapsed: number,
      camX: number,
      camZ: number,
      renderDistance?: number,
      propsDistance?: number,
    ) => {
      metropolis.updateDynamic(elapsed, camX, camZ, renderDistance, propsDistance);
    },
    updateSunLighting: metropolis.updateSunLighting,
    dispose: () => {
      metropolis.dispose();
      gtaMats.dispose();
      towerMaterial.dispose();
      streetLampGlowMaterial.dispose();
      stationGlowMaterial.dispose();
      windowGlowMaterial.dispose();
    },
  };
}
