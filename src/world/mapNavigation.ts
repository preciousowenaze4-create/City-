import type { MapPinCategory } from './worldMapRenderer';

export type MapFilterCategory =
  | 'fuel'
  | 'garage'
  | 'city'
  | 'race'
  | 'hotel'
  | 'shop'
  | 'residential'
  | 'civic'
  | 'park'
  | 'buildings';

export interface MapFilterMeta {
  id: MapFilterCategory;
  label: string;
  color: string;
}

export const MAP_FILTER_ITEMS: readonly MapFilterMeta[] = [
  { id: 'fuel', label: 'GAS STATIONS', color: '#0ea5e9' },
  { id: 'garage', label: 'GARAGE', color: '#f97316' },
  { id: 'city', label: 'CITIES', color: '#3b82f6' },
  { id: 'race', label: 'RACE CIRCUIT', color: '#ef4444' },
  { id: 'hotel', label: 'HOTELS', color: '#6366f1' },
  { id: 'shop', label: 'SHOPS & FOOD', color: '#f59e0b' },
  { id: 'residential', label: 'RESIDENCES', color: '#8b5cf6' },
  { id: 'civic', label: 'TOWERS & CIVIC', color: '#10b981' },
  { id: 'park', label: 'PARKS & BEACH', color: '#14b8a6' },
  { id: 'buildings', label: 'BUILDINGS', color: '#475569' },
] as const;

export function createDefaultMapFilters(): Record<MapFilterCategory, boolean> {
  return {
    fuel: true,
    garage: true,
    city: true,
    race: true,
    hotel: true,
    shop: true,
    residential: true,
    civic: true,
    park: true,
    buildings: true,
  };
}

export function landmarkGroupToFilter(group: string): MapFilterCategory {
  switch (group) {
    case 'fuel':
      return 'fuel';
    case 'garage':
      return 'garage';
    case 'race':
      return 'race';
    case 'hotel':
      return 'hotel';
    case 'commercial':
    case 'shop':
      return 'shop';
    case 'residential':
    case 'village':
      return 'residential';
    case 'civic':
    case 'tower':
      return 'civic';
    case 'park':
    case 'island':
      return 'park';
    case 'city':
    case 'district':
    default:
      return 'city';
  }
}

export function classifyBuildingPinCategory(type: string, height = 10): {
  category: MapPinCategory;
  group: string;
  color: string;
} {
  const k = (type || '').toLowerCase();
  if (/hotel|motel|hostel/.test(k)) {
    return { category: 'hotel', group: 'hotel', color: '#6366f1' };
  }
  if (/commercial|retail|shop|supermarket|mall|theatre|cinema|restaurant|cafe|transportation/.test(k)) {
    return { category: 'shop', group: 'commercial', color: '#f59e0b' };
  }
  if (/apartments|residential|house|terrace|dormitory/.test(k)) {
    return { category: 'residential', group: 'residential', color: '#8b5cf6' };
  }
  if (/church|synagogue|school|college|university|hospital|public|civic|fire_station|library|train_station/.test(k)) {
    return { category: 'civic', group: 'civic', color: '#10b981' };
  }
  if (/office|tower/.test(k) || height >= 75) {
    return { category: 'tower', group: 'tower', color: '#0284c7' };
  }
  return { category: 'shop', group: 'commercial', color: '#64748b' };
}

export interface NavNode {
  x: number;
  z: number;
  edges: Array<{ to: number; w: number }>;
}

export interface RoadNavGraph {
  nodes: NavNode[];
  cellSize: number;
  grid: Map<string, number[]>;
}

export interface ActiveMapRoute {
  destX: number;
  destZ: number;
  label: string;
  points: Array<[number, number]>;
  totalDistM: number;
}

const WELD_TOL = 4.5;
const GRID_CELL = 80;

function cellKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function buildRoadNavGraph(
  roads: ReadonlyArray<ReadonlyArray<[number, number]>>,
  roadClasses: ReadonlyArray<string>,
): RoadNavGraph {
  const nodes: NavNode[] = [];
  const weldMap = new Map<string, number>();
  const grid = new Map<string, number[]>();

  const getOrAddNode = (x: number, z: number): number => {
    const wx = Math.round(x / WELD_TOL);
    const wz = Math.round(z / WELD_TOL);
    const wk = `${wx},${wz}`;
    const existing = weldMap.get(wk);
    if (existing !== undefined) return existing;

    const id = nodes.length;
    nodes.push({ x, z, edges: [] });
    weldMap.set(wk, id);

    const gx = Math.floor(x / GRID_CELL);
    const gz = Math.floor(z / GRID_CELL);
    const gk = cellKey(gx, gz);
    let bucket = grid.get(gk);
    if (!bucket) {
      bucket = [];
      grid.set(gk, bucket);
    }
    bucket.push(id);
    return id;
  };

  const addEdge = (a: number, b: number, weightMul = 1) => {
    if (a === b) return;
    const na = nodes[a];
    const nb = nodes[b];
    const dist = Math.hypot(nb.x - na.x, nb.z - na.z);
    if (dist < 0.5) return;
    const w = dist * weightMul;
    if (!na.edges.some((e) => e.to === b)) na.edges.push({ to: b, w });
    if (!nb.edges.some((e) => e.to === a)) nb.edges.push({ to: a, w });
  };

  for (let i = 0; i < roads.length; i++) {
    const pts = roads[i];
    if (!pts || pts.length < 2) continue;
    const cls = roadClasses[i] || '';
    if (/^(footway|path|steps|cycleway)$/.test(cls)) continue;
    // Slight preference for primary highways/bridges so GPS follows clean main roads
    const weightMul = /^(motorway|trunk|primary)/.test(cls)
      ? 0.92
      : /^(secondary)/.test(cls)
        ? 0.98
        : 1.08;

    let prev = getOrAddNode(pts[0][0], pts[0][1]);
    for (let j = 1; j < pts.length; j++) {
      const curr = getOrAddNode(pts[j][0], pts[j][1]);
      addEdge(prev, curr, weightMul);
      prev = curr;
    }
  }

  // Stitch near-miss bridge/highway seams (<= 46m) across city borders & spurs
  const STITCH_DIST = 46;
  const STITCH_DIST_SQ = STITCH_DIST * STITCH_DIST;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.edges.length > 2) continue;
    const gx = Math.floor(n.x / GRID_CELL);
    const gz = Math.floor(n.z / GRID_CELL);
    let bestJ = -1;
    let bestD2 = STITCH_DIST_SQ;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = grid.get(cellKey(gx + dx, gz + dz));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const j = bucket[k];
          if (j === i) continue;
          if (n.edges.some((e) => e.to === j)) continue;
          const o = nodes[j];
          const d2 = (o.x - n.x) ** 2 + (o.z - n.z) ** 2;
          if (d2 < bestD2 && d2 > 1) {
            bestD2 = d2;
            bestJ = j;
          }
        }
      }
    }
    if (bestJ >= 0) {
      addEdge(i, bestJ, 1.05);
    }
  }

  return { nodes, cellSize: GRID_CELL, grid };
}

export function findNearestNavNode(graph: RoadNavGraph, x: number, z: number): number {
  if (graph.nodes.length === 0) return -1;
  const gx = Math.floor(x / graph.cellSize);
  const gz = Math.floor(z / graph.cellSize);

  let bestId = -1;
  let bestD2 = Infinity;

  for (let radius = 1; radius <= 6; radius++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        if (radius > 1 && Math.abs(dx) < radius && Math.abs(dz) < radius) continue;
        const bucket = graph.grid.get(cellKey(gx + dx, gz + dz));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const id = bucket[k];
          const n = graph.nodes[id];
          const d2 = (n.x - x) ** 2 + (n.z - z) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestId = id;
          }
        }
      }
    }
    if (bestId >= 0 && bestD2 <= (radius * graph.cellSize) ** 2) break;
  }

  if (bestId < 0) {
    for (let i = 0; i < graph.nodes.length; i++) {
      const n = graph.nodes[i];
      const d2 = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestId = i;
      }
    }
  }
  return bestId;
}

class MinHeap {
  private ids: number[] = [];
  private scores: number[] = [];

  get size(): number {
    return this.ids.length;
  }

  push(id: number, score: number): void {
    this.ids.push(id);
    this.scores.push(score);
    let i = this.ids.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.scores[p] <= this.scores[i]) break;
      this.swap(i, p);
      i = p;
    }
  }

  pop(): number {
    const top = this.ids[0];
    const lastId = this.ids.pop()!;
    const lastScore = this.scores.pop()!;
    if (this.ids.length > 0) {
      this.ids[0] = lastId;
      this.scores[0] = lastScore;
      let i = 0;
      const len = this.ids.length;
      while (true) {
        let best = i;
        const l = i * 2 + 1;
        const r = i * 2 + 2;
        if (l < len && this.scores[l] < this.scores[best]) best = l;
        if (r < len && this.scores[r] < this.scores[best]) best = r;
        if (best === i) break;
        this.swap(i, best);
        i = best;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    const ti = this.ids[a];
    this.ids[a] = this.ids[b];
    this.ids[b] = ti;
    const ts = this.scores[a];
    this.scores[a] = this.scores[b];
    this.scores[b] = ts;
  }
}

export function polylineLength(pts: ReadonlyArray<[number, number]>): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return total;
}

export function computeRoadRoute(
  graph: RoadNavGraph | null,
  startX: number,
  startZ: number,
  destX: number,
  destZ: number,
  label = 'Waypoint',
): ActiveMapRoute {
  const directFallback = (): ActiveMapRoute => {
    const pts: Array<[number, number]> = [
      [startX, startZ],
      [destX, destZ],
    ];
    return { destX, destZ, label, points: pts, totalDistM: polylineLength(pts) };
  };

  if (!graph || graph.nodes.length === 0) return directFallback();

  const startId = findNearestNavNode(graph, startX, startZ);
  const goalId = findNearestNavNode(graph, destX, destZ);
  if (startId < 0 || goalId < 0) return directFallback();
  if (startId === goalId) return directFallback();

  const nCount = graph.nodes.length;
  const goalNode = graph.nodes[goalId];
  const gScore = new Float32Array(nCount).fill(Infinity);
  const cameFrom = new Int32Array(nCount).fill(-1);
  const closed = new Uint8Array(nCount);
  const heap = new MinHeap();

  gScore[startId] = 0;
  heap.push(startId, Math.hypot(goalNode.x - graph.nodes[startId].x, goalNode.z - graph.nodes[startId].z) * 0.9);

  let found = false;
  let steps = 0;
  const maxSteps = Math.min(nCount * 2, 16_000);

  while (heap.size > 0 && steps++ < maxSteps) {
    const curr = heap.pop();
    if (curr === goalId) {
      found = true;
      break;
    }
    if (closed[curr]) continue;
    closed[curr] = 1;

    const edges = graph.nodes[curr].edges;
    const baseG = gScore[curr];
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (closed[e.to]) continue;
      const tentative = baseG + e.w;
      if (tentative < gScore[e.to]) {
        gScore[e.to] = tentative;
        cameFrom[e.to] = curr;
        const nextNode = graph.nodes[e.to];
        const h = Math.hypot(goalNode.x - nextNode.x, goalNode.z - nextNode.z) * 0.9;
        heap.push(e.to, tentative + h);
      }
    }
  }

  if (!found) {
    return directFallback();
  }

  const pts: Array<[number, number]> = [];
  let cursor = goalId;
  while (cursor !== -1) {
    const n = graph.nodes[cursor];
    pts.push([n.x, n.z]);
    if (cursor === startId) break;
    cursor = cameFrom[cursor];
  }
  pts.reverse();

  // Prepend player car position and append exact tapped pin coordinate when nearby
  if (Math.hypot(pts[0][0] - startX, pts[0][1] - startZ) > 3) {
    pts.unshift([startX, startZ]);
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last[0] - destX, last[1] - destZ) > 3) {
    pts.push([destX, destZ]);
  }

  return {
    destX,
    destZ,
    label,
    points: pts,
    totalDistM: polylineLength(pts),
  };
}

export function trimRouteToCar(
  route: ActiveMapRoute,
  carX: number,
  carZ: number,
): { points: Array<[number, number]>; remainingM: number; arrived: boolean } {
  const directDist = Math.hypot(route.destX - carX, route.destZ - carZ);
  if (directDist <= 22) {
    return { points: [], remainingM: 0, arrived: true };
  }
  const pts = route.points;
  if (pts.length < 2) {
    return {
      points: [
        [carX, carZ],
        [route.destX, route.destZ],
      ],
      remainingM: directDist,
      arrived: false,
    };
  }

  let bestSeg = 0;
  let bestD2 = Infinity;
  let bestQx = carX;
  let bestQz = carZ;

  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq < 1e-6 ? 0 : Math.max(0, Math.min(1, ((carX - ax) * dx + (carZ - az) * dz) / lenSq));
    const qx = ax + dx * t;
    const qz = az + dz * t;
    const d2 = (carX - qx) ** 2 + (carZ - qz) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestSeg = i;
      bestQx = qx;
      bestQz = qz;
    }
  }

  const trimmed: Array<[number, number]> = [[bestQx, bestQz]];
  for (let i = bestSeg + 1; i < pts.length; i++) {
    trimmed.push(pts[i]);
  }
  if (Math.hypot(carX - bestQx, carZ - bestQz) > 6) {
    trimmed.unshift([carX, carZ]);
  }
  return {
    points: trimmed,
    remainingM: polylineLength(trimmed),
    arrived: false,
  };
}

export function formatNavDistance(meters: number): string {
  const m = Math.max(0, meters);
  if (m >= 1000) {
    return `${(m / 1000).toFixed(1)} KM`;
  }
  return `${Math.round(m / 5) * 5} M`;
}
