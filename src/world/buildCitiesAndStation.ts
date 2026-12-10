import * as THREE from 'three';
import type { WorldTextureSet } from './proceduralTextures';

export interface CitiesAndNatureHandle {
  root: THREE.Group;
  towerMaterial: THREE.MeshStandardMaterial;
  streetLampGlowMaterial: THREE.MeshStandardMaterial;
  stationGlowMaterial: THREE.MeshStandardMaterial;
  windowGlowMaterial: THREE.MeshStandardMaterial;
  updateDynamic: (dt: number, elapsed: number, camX: number, camZ: number) => void;
  dispose: () => void;
}

export function buildCitiesAndStation(
  textures: WorldTextureSet,
  _isSoftwareGl: boolean,
): CitiesAndNatureHandle {
  const root = new THREE.Group();
  root.name = 'AtmosphereMaterialsOnly';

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

  return {
    root,
    towerMaterial,
    streetLampGlowMaterial,
    stationGlowMaterial,
    windowGlowMaterial,
    updateDynamic: () => {},
    dispose: () => {
      towerMaterial.dispose();
      streetLampGlowMaterial.dispose();
      stationGlowMaterial.dispose();
      windowGlowMaterial.dispose();
    },
  };
}
