import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildLibreCorsaTrackIndex,
  ENTRY_GATE_ANCHOR_SAMPLE,
  resolveLibreCorsaBarriers,
  sampleLibreCorsaGround,
  verifyLibreCorsaFitsInsideContinent,
  type RawLibreCorsaTrackData,
} from './libreCorsaTrackMath';
import { SPAWN_LOCATIONS, WORLD_VANTAGES } from './spawnCatalog';
import { CUSTOM_DISTRICTS } from './worldLayout';

const trackDataPath = path.resolve(process.cwd(), 'public/tracks/rwanda_official/track_data.json');
const rawTrack = JSON.parse(fs.readFileSync(trackDataPath, 'utf8')) as RawLibreCorsaTrackData;
const trackIndex = buildLibreCorsaTrackIndex(rawTrack);

test('LibreCorsa track registers as the 6th playable spawn point without adding an extra custom district tab', () => {
  assert.equal(SPAWN_LOCATIONS.length, 6);
  assert.equal(WORLD_VANTAGES.length, 6);
  assert.equal(SPAWN_LOCATIONS[5].id, 'rise-circuit');
  assert.equal(WORLD_VANTAGES[5].id, 'rise-circuit');
  assert.equal(CUSTOM_DISTRICTS.length, 2);
});

test('LibreCorsa RISE GP circuit fits inside expanded island landmass and avoids Midtown NYC, Garage, and Metropolis', () => {
  assert.equal(verifyLibreCorsaFitsInsideContinent(trackIndex), true);

  // Circuit samples must stay cleanly south of Midtown NYC (z > 750) and west of Metropolis (x < 840)
  for (const s of trackIndex.samples) {
    assert.ok(s.wz > 820, `Track sample ${s.index} overlaps Midtown NYC Z range: ${s.wz}`);
    assert.ok(s.wx < 760, `Track sample ${s.index} overlaps Metropolis X range: ${s.wx}`);
  }
});

test('curved connector roads touch Midtown NYC and Metropolis cleanly and join seamlessly at the Paddock Entry Gate', () => {
  // Start of main connector touches Midtown Park Ave South at (588.9, 750) at y = 0
  const mainStart = trackIndex.mainConnector[0];
  assert.ok(Math.abs(mainStart.x - 588.9) < 0.2);
  assert.ok(mainStart.z <= 752);
  assert.ok(Math.abs(mainStart.y) < 0.05);

  // Start of 5th Ave spur touches 5th Ave South at (245.2, 750)
  const fifthStart = trackIndex.fifthAveSpur[0];
  assert.ok(Math.abs(fifthStart.x - 245.2) < 0.2);
  assert.ok(fifthStart.z <= 752);
  assert.ok(Math.abs(fifthStart.y) < 0.05);

  // Start of Metropolis spur touches Metropolis South Connector at (744, 520)
  const metroStart = trackIndex.metropolisSpur[0];
  assert.ok(Math.abs(metroStart.x - 744) < 0.2);
  assert.ok(Math.abs(metroStart.z - 520) < 0.2);

  // Start of Ocean Drive spur meets Ocean Drive South and merges cleanly onto 5th Ave spur without overlapping track
  const odStart = trackIndex.oceanDriveSpur[0];
  const odEnd = trackIndex.oceanDriveSpur[trackIndex.oceanDriveSpur.length - 1];
  assert.ok(Math.abs(odStart.x - -1698) < 0.5);
  assert.ok(Math.abs(odStart.z - 960) < 0.5);
  assert.ok(Math.abs(odEnd.x - 282) < 0.5);
  assert.ok(Math.abs(odEnd.z - 945) < 0.5);
  for (const p of trackIndex.oceanDriveSpur) {
    assert.ok(p.z < 1030, `Ocean Drive spur dips too close to circuit north edge: z=${p.z}`);
  }

  // Mid-expressway is drivable asphalt at ground height
  const midPt = trackIndex.mainConnector[Math.floor(trackIndex.mainConnector.length * 0.45)];
  const midHit = sampleLibreCorsaGround(trackIndex, midPt.x, midPt.z);
  assert.ok(midHit !== null);
  assert.equal(midHit.surface, 'road');
  assert.ok(Math.abs(midHit.y - midPt.y) < 0.05);

  // End of main connector meets the Paddock Entry Gate track centerline seamlessly with zero elevation step
  const mainEnd = trackIndex.mainConnector[trackIndex.mainConnector.length - 1];
  const gateSample = trackIndex.samples[ENTRY_GATE_ANCHOR_SAMPLE];
  assert.ok(Math.hypot(mainEnd.x - gateSample.wx, mainEnd.z - gateSample.wz) < 0.5);
  assert.ok(Math.abs(mainEnd.y - gateSample.wy) < 0.05);

  // Driving across the outer entry gate apron must NOT trigger a barrier pushback
  const gateApron = trackIndex.entryGateCenter;
  const [rx, rz] = resolveLibreCorsaBarriers(trackIndex, gateApron.x, gateApron.z, 1.2, gateApron.y);
  assert.ok(Math.hypot(rx - gateApron.x, rz - gateApron.z) < 0.01);
});

test('track ground sampler follows banking & yProf and barrier resolver pushes cars back onto the circuit', () => {
  const s0 = trackIndex.samples[0];
  const centerHit = sampleLibreCorsaGround(trackIndex, s0.wx, s0.wz, s0.wy);
  assert.ok(centerHit !== null);
  assert.equal(centerHit.surface, 'road');
  assert.ok(Math.abs(centerHit.y - s0.wy) < 0.05);

  // Off-center right (+5m) should follow track banking yProf[6]
  const bankX = s0.wx + s0.rx * 5;
  const bankZ = s0.wz + s0.rz * 5;
  const bankHit = sampleLibreCorsaGround(trackIndex, bankX, bankZ, s0.wy);
  assert.ok(bankHit !== null);
  assert.equal(bankHit.surface, 'road');
  assert.ok(Math.abs(bankHit.y - s0.yProf[6]) < 0.08);

  // Pushing car up against the left barrier wall along main straight should keep it inside wall
  const s20 = trackIndex.samples[20];
  const pushDist = s20.wL - 0.3;
  const probeX = s20.wx - s20.rx * pushDist;
  const probeZ = s20.wz - s20.rz * pushDist;
  const [pushedX, pushedZ] = resolveLibreCorsaBarriers(trackIndex, probeX, probeZ, 1.2, s20.wy);
  const resolvedLat = Math.abs((pushedX - s20.wx) * s20.rx + (pushedZ - s20.wz) * s20.rz);
  assert.ok(resolvedLat <= s20.wL - 1.15, `Expected pushback inside wL=${s20.wL}, got ${resolvedLat}`);
});
