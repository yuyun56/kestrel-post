// missions.js — sortie definitions, ring progress and scoring.
// Missions are data: a name, a briefing, which ring course to fly, which
// runway is home, which runway the sortie must end on, and a par time.

import { angleDifference } from './random.js';

export const MISSIONS = [
  {
    id: 'ring-run',
    number: 1,
    name: 'Ring Run',
    briefing: 'Take off from Kestrel Field, thread all six rings in order, then come home and land on the same strip.',
    courseKey: 'ringRun',
    startRunwayKey: 'homeRunway',
    targetRunwayKey: 'homeRunway',
    parTimeSeconds: 150,
    cargo: 'Training flight — no cargo, just pride.',
  },
  {
    id: 'harbour-post',
    number: 2,
    name: 'Harbour Post',
    briefing: 'The mail sack is aboard. Fly three rings out across the water and put down on the short Harbour Strip on the far island.',
    courseKey: 'harbour',
    startRunwayKey: 'homeRunway',
    targetRunwayKey: 'farRunway',
    parTimeSeconds: 170,
    cargo: 'One sack of harbour mail, mildly urgent.',
  },
];

export function getMission(index) {
  return MISSIONS[Math.max(0, Math.min(MISSIONS.length - 1, index))];
}

export function createMissionState(world, mission) {
  const rings = world.ringCourses[mission.courseKey];
  return {
    mission,
    rings,
    nextRingIndex: 0,
    ringsPassed: 0,
    elapsed: 0,
    started: false,
    finished: false,
    prevSide: null, // signed distance of the plane from the next ring plane
    score: null,
    objective: 'Start the engine with W and roll down the strip.',
  };
}

function ringSide(ring, plane) {
  const dx = plane.x - ring.x;
  const dz = plane.z - ring.z;
  return dx * ring.axisX + dz * ring.axisZ;
}

function ringRadialDistance(ring, plane) {
  const dx = plane.x - ring.x;
  const dy = plane.y - ring.y;
  const dz = plane.z - ring.z;
  const along = dx * ring.axisX + dz * ring.axisZ;
  const sideX = dx - ring.axisX * along;
  const sideZ = dz - ring.axisZ * along;
  return Math.hypot(sideX, dy, sideZ);
}

// Advance progress. Returns 'ring' when a ring was threaded this step.
export function updateMission(state, plane, dt) {
  if (state.finished) return null;
  if (!state.started && !plane.onGround) state.started = true;
  if (state.started) state.elapsed += dt;

  const target = state.rings[state.nextRingIndex];
  if (!target) {
    state.objective = plane.status === 'landed'
      ? 'Sortie complete.'
      : `All rings threaded — land at ${state.mission.id === 'harbour-post' ? 'Harbour Strip' : 'Kestrel Field'}.`;
    state.prevSide = null;
    return null;
  }

  state.objective = `Ring ${state.nextRingIndex + 1} of ${state.rings.length} — follow the amber glow.`;
  const side = ringSide(target, plane);
  let event = null;
  if (state.prevSide !== null && state.prevSide !== 0 && Math.sign(side) !== Math.sign(state.prevSide)) {
    // Crossed the ring's plane this step: inside the hoop counts.
    if (ringRadialDistance(target, plane) <= target.radius) {
      state.nextRingIndex += 1;
      state.ringsPassed += 1;
      event = 'ring';
      state.prevSide = null;
    } else {
      state.prevSide = side;
    }
  } else {
    state.prevSide = side;
  }
  return event;
}

export function allRingsDone(state) {
  return state.nextRingIndex >= state.rings.length;
}

// Landing counts for the sortie only on the mission's target runway.
export function isTargetRunway(state, world, plane) {
  const target = world[state.mission.targetRunwayKey];
  const dx = plane.x - target.x;
  const dz = plane.z - target.z;
  const along = dx * target.dirX + dz * target.dirZ;
  const across = dx * target.sideX + dz * target.sideZ;
  return Math.abs(along) <= target.length / 2 + 4 && Math.abs(across) <= target.width / 2 + 4;
}

export function computeScore(state, plane) {
  const ringPoints = state.ringsPassed * 150;
  const allRings = allRingsDone(state) ? 250 : 0;
  const timeBonus = Math.max(0, Math.round((state.mission.parTimeSeconds - state.elapsed) * 2));
  const qualityPoints = { Perfect: 400, Good: 280, Firm: 150, '': 0 };
  const landingPoints = qualityPoints[plane.landingQuality] || 0;
  const damagePenalty = Math.round(plane.damage * 3);
  const fuelBonus = Math.round(plane.fuel * 2);
  const total = Math.max(0, ringPoints + allRings + timeBonus + landingPoints + fuelBonus - damagePenalty);
  return {
    ringPoints,
    allRingsBonus: allRings,
    timeBonus,
    landingPoints,
    landingQuality: plane.landingQuality || '—',
    fuelBonus,
    damagePenalty,
    total,
    timeSeconds: Math.round(state.elapsed),
  };
}

// Heading guidance used by the HUD arrow: signed angle to a target point.
export function bearingTo(plane, x, z) {
  const bearing = Math.atan2(x - plane.x, z - plane.z);
  return angleDifference(bearing, plane.heading);
}
