import type { AllWorldLandmark } from '../all_world/mountAllWorld';
import {
  buildAtlasVectorIndex,
  type WorldMapVectorIndex,
} from './worldMapRenderer';

export interface WorldMapAtlas {
  v: number;
  oceanDriveX: number;
  land: Array<Array<[number, number]>>;
  water: Array<Array<[number, number]>>;
  parks: Array<Array<[number, number]>>;
  buildings: Array<Array<[number, number]>>;
  majorRoads: Array<Array<[number, number]>>;
  minorRoads: Array<Array<[number, number]>>;
  trackLines: Array<Array<[number, number]>>;
  pitLines: Array<Array<[number, number]>>;
  landmarks?: AllWorldLandmark[];
}

let cachedAtlas: WorldMapAtlas | null = null;
let atlasPromise: Promise<WorldMapAtlas | null> | null = null;
let cachedAtlasBaseIndex: WorldMapVectorIndex | null = null;

export function getCachedWorldMapAtlas(): WorldMapAtlas | null {
  return cachedAtlas;
}

export function loadWorldMapAtlas(): Promise<WorldMapAtlas | null> {
  if (cachedAtlas) return Promise.resolve(cachedAtlas);
  if (atlasPromise) return atlasPromise;
  if (typeof fetch !== 'function') return Promise.resolve(null);

  atlasPromise = fetch('/world-map/atlas.json')
    .then((res) => {
      if (!res.ok) throw new Error(`atlas HTTP ${res.status}`);
      return res.json() as Promise<WorldMapAtlas>;
    })
    .then((data) => {
      if (!data || !Array.isArray(data.majorRoads) || !Array.isArray(data.buildings)) {
        return null;
      }
      cachedAtlas = data;
      cachedAtlasBaseIndex = buildAtlasVectorIndex(data);
      return data;
    })
    .catch(() => {
      atlasPromise = null;
      return null;
    });

  return atlasPromise;
}

export function getAtlasVectorIndex(
  landmarks?: ReadonlyArray<AllWorldLandmark> | null,
): WorldMapVectorIndex | null {
  if (!cachedAtlas) return null;
  if (!cachedAtlasBaseIndex) {
    cachedAtlasBaseIndex = buildAtlasVectorIndex(cachedAtlas);
  }
  if (!landmarks || landmarks.length === 0) {
    return cachedAtlasBaseIndex;
  }
  return buildAtlasVectorIndex(cachedAtlas, landmarks, cachedAtlasBaseIndex);
}
