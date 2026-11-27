// world.js — builds the Kestrel Post archipelago from a seed.
// Coordinates: x east, z north, y up, all in metres. Heading 0 faces north
// and grows clockwise, so a heading vector is (sin h, cos h) in (x, z).

import { createRng, rollingNoise, smoothstep, clamp, radians } from './random.js';
import { WORLD, PALETTE } from './config.js';

function makeIsland(rng, x, z, radius, plateau) {
  const outline = [];
  const points = 36;
  const wobbleSeed = rng.range(0, Math.PI * 2);
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const wobble = 1 + 0.16 * Math.sin(a * 3 + wobbleSeed) + 0.09 * Math.sin(a * 5 - wobbleSeed);
    outline.push({ angle: a, radius: radius * wobble });
  }
  const fields = [];
  const fieldCount = Math.floor(radius / 38);
  for (let i = 0; i < fieldCount; i++) {
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(0, radius * 0.55);
    const green = rng.chance(0.68);
    fields.push({
      x: x + Math.cos(a) * d,
      z: z + Math.sin(a) * d,
      w: rng.range(46, 110),
      d: rng.range(36, 84),
      rot: rng.range(0, Math.PI),
      color: green ? rng.pick(PALETTE.fieldGreens) : rng.pick(PALETTE.fieldTans),
    });
  }
  return { x, z, radius, plateau, outline, fields };
}

function makeRunway(x, z, headingDeg, length, width, name) {
  const heading = radians(headingDeg);
  return {
    x, z, heading, length, width, name,
    dirX: Math.sin(heading),
    dirZ: Math.cos(heading),
    sideX: Math.cos(heading),
    sideZ: -Math.sin(heading),
  };
}

// Ring helper: a ring hangs in the air facing along its flight direction.
function makeRing(x, y, z, headingDeg, radius = 13) {
  const heading = radians(headingDeg);
  return {
    x, y, z, heading, radius,
    axisX: Math.sin(heading),
    axisZ: Math.cos(heading),
    sideX: Math.cos(heading),
    sideZ: -Math.sin(heading),
  };
}

export function buildWorld(seed) {
  const rng = createRng(seed * 7919 + 13);

  const islands = [
    makeIsland(rng, -620, -420, 430, 16),   // home island, Kestrel Field
    makeIsland(rng, 980, 1180, 310, 14),    // far island, Harbour Post strip
    makeIsland(rng, 260, 260, 210, 20),
    makeIsland(rng, -1250, 620, 260, 22),
    makeIsland(rng, 1420, -520, 280, 18),
    makeIsland(rng, -180, 1420, 190, 24),
    makeIsland(rng, 620, -1180, 230, 15),
  ];

  const homeRunway = makeRunway(-620, -420, 0, 250, 20, 'Kestrel Field');
  const farRunway = makeRunway(980, 1180, 35, 165, 16, 'Harbour Strip');
  // Runways sit on flattened ground: remember which island each belongs to.
  homeRunway.islandIndex = 0;
  farRunway.islandIndex = 1;

  const mountains = [];
  const mountainSpots = [
    [-1250, 620], [-180, 1420], [260, 260], [1420, -520],
  ];
  for (const [mx, mz] of mountainSpots) {
    const count = rng.int(2, 3);
    for (let i = 0; i < count; i++) {
      mountains.push({
        x: mx + rng.range(-110, 110),
        z: mz + rng.range(-110, 110),
        radius: rng.range(70, 130),
        height: rng.range(90, 165),
      });
    }
  }

  const clouds = [];
  for (let i = 0; i < 42; i++) {
    clouds.push({
      x: rng.range(-WORLD.extent, WORLD.extent),
      z: rng.range(-WORLD.extent, WORLD.extent),
      y: rng.range(WORLD.cloudBase, WORLD.cloudTop),
      scale: rng.range(26, 64),
      puffs: rng.int(4, 7),
      seed: rng.range(0, Math.PI * 2),
    });
  }

  // Ring courses. Mission 1 loops out from home and back over the sea.
  const ringRunCourse = [
    makeRing(-620, 74, -40, 0),
    makeRing(-430, 96, 300, 25),
    makeRing(60, 118, 430, 65),
    makeRing(330, 104, 90, 130),
    makeRing(120, 88, -330, 185),
    makeRing(-350, 76, -300, 235),
  ];
  // Mission 2 threads toward the far island, descending to its strip.
  const harbourCourse = [
    makeRing(-420, 92, 60, 35),
    makeRing(120, 116, 560, 45),
    makeRing(620, 96, 940, 40),
  ];

  const hangar = { x: -668, z: -520, heading: radians(90) };
  const parkedPlanes = [
    { x: -676, z: -492, heading: radians(80), stripe: PALETTE.planeStripeAlt },
    { x: -660, z: -556, heading: radians(105), stripe: '#3f9e58' },
  ];
  const lighthouse = { x: 1180, z: 1010, height: 34 };

  return {
    seed,
    islands,
    runways: [homeRunway, farRunway],
    homeRunway,
    farRunway,
    mountains,
    clouds,
    ringCourses: { ringRun: ringRunCourse, harbour: harbourCourse },
    hangar,
    parkedPlanes,
    lighthouse,
  };
}

// Ground height at a point: 0 over water, rising over a sandy rim to the
// island plateau. Runway rectangles are flattened to plateau height.
export function terrainHeightAt(world, x, z) {
  let height = 0;
  for (const island of world.islands) {
    const dx = x - island.x;
    const dz = z - island.z;
    const dist = Math.hypot(dx, dz);
    if (dist > island.radius * 1.25) continue;
    const rim = smoothstep(island.radius * 1.08, island.radius * 0.62, dist);
    const rolling = rollingNoise(x, z, world.seed) * 3.2;
    const h = rim * (island.plateau + rolling * rim);
    if (h > height) height = h;
  }
  for (const runway of world.runways) {
    if (isOverRunway(world, x, z, runway, 14)) {
      const island = world.islands[runway.islandIndex];
      if (island) height = island.plateau;
    }
  }
  return height;
}

export function isOverWater(world, x, z) {
  return terrainHeightAt(world, x, z) <= 0.4;
}

// Local runway coordinates: along = metres along centreline from centre,
// across = metres sideways from centreline.
export function runwayLocal(runway, x, z) {
  const dx = x - runway.x;
  const dz = z - runway.z;
  return {
    along: dx * runway.dirX + dz * runway.dirZ,
    across: dx * runway.sideX + dz * runway.sideZ,
  };
}

export function isOverRunway(world, x, z, runway, margin = 0) {
  const local = runwayLocal(runway, x, z);
  return (
    Math.abs(local.along) <= runway.length / 2 + margin &&
    Math.abs(local.across) <= runway.width / 2 + margin
  );
}

export function findRunwayUnder(world, x, z, margin = 0) {
  for (const runway of world.runways) {
    if (isOverRunway(world, x, z, runway, margin)) return runway;
  }
  return null;
}

// Start pose helper: south end of a runway, lined up for a northbound roll
// (or along whatever heading the runway has).
export function runwayStartPose(runway) {
  const back = runway.length / 2 - 22;
  return {
    x: runway.x - runway.dirX * back,
    z: runway.z - runway.dirZ * back,
    heading: runway.heading,
  };
}

export function clampToWorld(plane) {
  plane.x = clamp(plane.x, -WORLD.extent, WORLD.extent);
  plane.z = clamp(plane.z, -WORLD.extent, WORLD.extent);
}
