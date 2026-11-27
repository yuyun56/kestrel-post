// shots.js — deterministic screenshot staging.
// With ?shot=<name>&seed=<n> the game builds the seeded world, places the
// Kestrel in a fixed dramatic pose and sets mission progress directly —
// no long simulated flight, so every capture shows the same composition.

import { radians } from './random.js';
import { placePlaneAirborne } from './flight.js';
import { terrainHeightAt } from './world.js';
import { computeScore } from './missions.js';

export function parseShotParams() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return null;
  const seed = Number.parseInt(params.get('seed') || '7', 10) || 7;
  return { name: shot, seed };
}

// Stages the scene. game: { world, plane, missionState, setMode, setScore }
// Returns a short label, or null when the shot name is unknown.
export function applyShot(game, name) {
  const { world, plane, missionState } = game;
  if (name === 'rings') {
    // Airborne on the run to ring 2, first ring threaded, second glowing
    // dead ahead, gentle bank, full tanks and a healthy airframe.
    // Geometry: ring 2 sits at (-430, 96, 300) facing heading 25 deg, so
    // the Kestrel is staged 125 m behind it exactly on its axis
    // (-430 - sin25*125, 300 - cos25*125 = -483, 187), at y 104 — near
    // the ring's own height, so the hoop projects BIG (~145 px across)
    // and centred ahead, just below the horizon, while the close chase
    // camera puts the sea across the whole lower half of the frame.
    placePlaneAirborne(plane, world, {
      x: -483, y: 104, z: 187,
      heading: radians(25), pitch: 0.02, roll: -0.16,
      speed: 52, throttle: 0.78,
    });
    missionState.nextRingIndex = 1;
    missionState.ringsPassed = 1;
    missionState.started = true;
    missionState.elapsed = 38;
    missionState.prevSide = null;
    missionState.objective = 'Ring 2 of 6 — follow the amber glow.';
    plane.fuel = 82;
    plane.damage = 0;
    game.setMode('playing');
    return 'rings';
  }
  if (name === 'takeoff') {
    // Just after liftoff: ~10 m above the strip, nose-up climb attitude
    // at full throttle, ring 1 dead ahead in the distance. Staged
    // airborne rather than on the ground roll — with the close chase
    // camera the roll clipped the near ground at ground level, leaving
    // the Kestrel floating over open sea with only centreline dashes
    // visible. The pose sits just past the threshold (along -118 of
    // ±125) because the runway slab is a single projected quad: it is
    // culled whole whenever the camera overflies the strip, so the
    // camera must hang just off the strip's south end for the grey
    // surface to draw at all. From there the full strip and the
    // island's green fill the lower frame. HUD: SPD 31 m/s = 60 kt,
    // ALT (26-16) m = 33 ft.
    const rw = world.homeRunway;
    const along = -118; // metres from runway centre: just past the threshold
    placePlaneAirborne(plane, world, {
      x: rw.x + rw.dirX * along,
      y: terrainHeightAt(world, rw.x, rw.z) + 10,
      z: rw.z + rw.dirZ * along,
      heading: rw.heading, pitch: 0.12, roll: 0,
      speed: 31, throttle: 1,
    });
    plane.fuel = 96;
    plane.damage = 0;
    missionState.objective = 'Airborne — hold the climb and chase the first ring.';
    game.setMode('playing');
    return 'takeoff';
  }
  if (name === 'approach') {
    // On final for the home strip: aligned, 45 m up, gentle descent.
    // Staged 185 m behind the runway centre (near threshold ~60 m ahead
    // of the nose) so the strip reads LARGE in the centre-lower frame
    // instead of small and far away.
    const rw = world.homeRunway;
    const back = 185;
    placePlaneAirborne(plane, world, {
      x: rw.x - rw.dirX * back,
      y: terrainHeightAt(world, rw.x, rw.z) + 45,
      z: rw.z - rw.dirZ * back,
      heading: rw.heading, pitch: -0.05, roll: 0.02,
      speed: 34, throttle: 0.42,
    });
    missionState.nextRingIndex = missionState.rings.length;
    missionState.ringsPassed = missionState.rings.length;
    missionState.started = true;
    missionState.elapsed = 121;
    missionState.objective = 'All rings threaded — land at Kestrel Field. Keep the descent gentle.';
    plane.fuel = 57;
    plane.damage = 4;
    game.setMode('playing');
    return 'approach';
  }
  if (name === 'complete') {
    // Parked on the home strip after a clean sortie, score card up.
    const rw = world.homeRunway;
    plane.x = rw.x + rw.dirX * 30;
    plane.z = rw.z + rw.dirZ * 30;
    plane.y = terrainHeightAt(world, plane.x, plane.z) + 1.6;
    plane.heading = rw.heading;
    plane.pitch = 0;
    plane.roll = 0;
    plane.speed = 0;
    plane.throttle = 0;
    plane.onGround = true;
    plane.status = 'landed';
    plane.landingQuality = 'Perfect';
    plane.fuel = 49;
    plane.damage = 0;
    missionState.nextRingIndex = missionState.rings.length;
    missionState.ringsPassed = missionState.rings.length;
    missionState.started = true;
    missionState.finished = true;
    missionState.elapsed = 128;
    game.setScore(computeScore(missionState, plane));
    game.setMode('complete');
    return 'complete';
  }
  return null;
}
