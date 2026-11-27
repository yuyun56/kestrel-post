// flight.js — the Kestrel's flight model and contact judgement.
// Arcade-true rather than simulator-deep: lift grows with speed, the wing
// stalls below stall speed, banks turn the heading, fuel burns with
// throttle, and the ground is only friendly on a runway, gently, aligned.

import { PHYSICS, LANDING } from './config.js';
import { clamp, angleDifference, degrees } from './random.js';
import {
  terrainHeightAt, findRunwayUnder, runwayStartPose, clampToWorld,
} from './world.js';

export function createPlane(world, runway) {
  const pose = runwayStartPose(runway);
  const ground = terrainHeightAt(world, pose.x, pose.z);
  return {
    x: pose.x,
    y: ground + PHYSICS.gearHeight,
    z: pose.z,
    heading: pose.heading,
    pitch: 0,          // rad, positive nose up
    roll: 0,           // rad, positive right wing down
    speed: 0,          // m/s along the flight direction
    verticalSpeed: 0,  // m/s, positive climbing
    throttle: 0,
    fuel: 100,         // percent
    damage: 0,         // percent, 100 = wrecked
    onGround: true,
    stalled: false,
    engineOut: false,
    status: 'rolling', // rolling | flying | landed | crashed
    crashReason: '',
    landingQuality: '',
    propSpin: 0,
    lastSinkAtTouch: 0,
  };
}

export function placePlaneAirborne(plane, world, pose) {
  plane.x = pose.x;
  plane.z = pose.z;
  plane.y = pose.y;
  plane.heading = pose.heading;
  plane.pitch = pose.pitch || 0;
  plane.roll = pose.roll || 0;
  plane.speed = pose.speed;
  plane.throttle = pose.throttle !== undefined ? pose.throttle : 0.72;
  plane.verticalSpeed = 0;
  plane.onGround = false;
  plane.status = 'flying';
  plane.stalled = false;
  return plane;
}

function judgeTouchdown(plane, world, runway, sink) {
  const align = Math.abs(degrees(angleDifference(plane.heading, runway.heading)));
  const alignBack = Math.abs(degrees(angleDifference(plane.heading, runway.heading + Math.PI)));
  const aligned = Math.min(align, alignBack) <= LANDING.maxAlignDegrees;
  const bankOk = Math.abs(degrees(plane.roll)) <= LANDING.maxBankDegrees;
  const speedOk = plane.speed >= LANDING.minSpeed && plane.speed <= LANDING.maxSpeed;
  const sinkOk = sink <= LANDING.maxSink;
  plane.lastSinkAtTouch = sink;
  if (aligned && bankOk && speedOk && sinkOk) {
    plane.status = 'landed';
    plane.onGround = true;
    plane.landingQuality = sink <= 1.6 ? 'Perfect' : sink <= LANDING.firmSink ? 'Good' : 'Firm';
    return;
  }
  // A survivable but ugly arrival: bounce, bend something, keep rolling.
  if (aligned && plane.speed <= LANDING.maxSpeed + 12 && sink <= LANDING.maxSink + 3.5) {
    plane.damage = Math.min(100, plane.damage + 26 + sink * 4);
    plane.onGround = true;
    plane.pitch = 0;
    plane.verticalSpeed = 0;
    if (plane.damage >= 100) wreck(plane, 'The airframe gave up after a brutal arrival.');
    return;
  }
  wreck(plane, !aligned
    ? 'Touched down sideways to the runway and cartwheeled.'
    : plane.speed > LANDING.maxSpeed
      ? 'Came in far too fast and ran out of aeroplane.'
      : 'Hit the ground too hard to walk away from.');
}

function wreck(plane, reason) {
  plane.status = 'crashed';
  plane.crashReason = reason;
  plane.damage = 100;
  plane.speed = 0;
  plane.throttle = 0;
}

// Step the simulation. controls: { pitch, roll, yaw, throttleDelta } with
// pitch/roll/yaw in -1..1. Returns events that happened this step.
export function stepPlane(plane, world, controls, dt) {
  const events = [];
  if (plane.status === 'crashed' || plane.status === 'landed') return events;

  // Throttle and fuel.
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt, 0, 1);
  plane.engineOut = plane.fuel <= 0;
  const effectiveThrottle = plane.engineOut ? 0 : plane.throttle;
  if (!plane.engineOut) {
    const burn = PHYSICS.fuelBurnIdle + (PHYSICS.fuelBurnFull - PHYSICS.fuelBurnIdle) * plane.throttle;
    plane.fuel = Math.max(0, plane.fuel - burn * dt);
    if (plane.fuel <= 0) events.push('engineOut');
  }
  plane.propSpin += dt * (2 + effectiveThrottle * 42) * (plane.onGround && plane.speed < 1 && plane.throttle === 0 ? 0.15 : 1);

  // Attitude: stick moves pitch and roll toward commanded deflections.
  const pitchTarget = controls.pitch * PHYSICS.maxPitch;
  const rollTarget = controls.roll * PHYSICS.maxBank;
  if (plane.onGround) {
    // On the roll the nose only lifts once there is speed to fly with.
    plane.pitch += clamp(pitchTarget - plane.pitch, -1, 1) * PHYSICS.pitchRate * dt
      * (plane.speed > PHYSICS.liftOffSpeed ? 1 : 0.12);
    plane.roll += (0 - plane.roll) * Math.min(1, dt * 6);
  } else {
    plane.pitch += clamp(pitchTarget - plane.pitch, -1, 1) * PHYSICS.pitchRate * dt;
    plane.roll += clamp(rollTarget - plane.roll, -1, 1) * PHYSICS.rollRate * dt;
  }
  plane.heading += controls.yaw * PHYSICS.yawRate * dt * clamp(plane.speed / 30, 0.25, 1);

  // Speed: thrust against drag, gravity trading height for speed.
  const thrust = effectiveThrottle * PHYSICS.acceleration;
  const drag = PHYSICS.dragFactor * plane.speed * plane.speed;
  const gravityAlong = -PHYSICS.gravity * Math.sin(plane.pitch) * 0.85;
  plane.speed = Math.max(0, plane.speed + (thrust - drag + gravityAlong) * dt);
  if (plane.onGround) {
    plane.speed = Math.max(0, plane.speed + (thrust - drag * 0.4) * dt - plane.speed * 0.12 * dt);
    if (plane.throttle === 0) plane.speed = Math.max(0, plane.speed - 6 * dt);
  }
  plane.speed = Math.min(plane.speed, PHYSICS.maxSpeed + 18);

  // Stall: below stall speed the wing quits; nose drops, sink builds.
  plane.stalled = !plane.onGround && plane.speed < PHYSICS.stallSpeed;
  if (plane.stalled) {
    plane.pitch -= dt * 0.55;
    plane.pitch = Math.max(plane.pitch, -0.5);
  }

  // Bank turns the heading; rudder adds a little at any speed.
  if (!plane.onGround) {
    plane.heading -= Math.sin(plane.roll) * PHYSICS.turnFactor * dt * clamp(plane.speed / 42, 0.3, 1.25);
  } else if (plane.speed > 4) {
    plane.heading += controls.yaw * 0.5 * dt;
  }

  // Vertical motion: pitch aims the flight path, lift holds it up.
  const liftFactor = clamp(plane.speed / PHYSICS.stallSpeed, 0, 1.35);
  let climb = Math.sin(plane.pitch) * plane.speed * liftFactor;
  if (plane.stalled) climb -= (PHYSICS.stallSpeed - plane.speed) * 0.55;
  if (!plane.onGround) climb -= PHYSICS.gravity * dt * 2.2 * (1 - Math.min(1, liftFactor));
  plane.verticalSpeed = climb;

  // Integrate position along heading and flight path.
  const forwardX = Math.sin(plane.heading);
  const forwardZ = Math.cos(plane.heading);
  plane.x += forwardX * Math.cos(plane.pitch) * plane.speed * dt;
  plane.z += forwardZ * Math.cos(plane.pitch) * plane.speed * dt;
  if (!plane.onGround) plane.y += plane.verticalSpeed * dt;
  clampToWorld(plane);

  // Ground contact.
  const ground = terrainHeightAt(world, plane.x, plane.z);
  const floorY = ground + PHYSICS.gearHeight;
  if (plane.onGround) {
    plane.y = floorY;
    plane.verticalSpeed = 0;
    const runway = findRunwayUnder(world, plane.x, plane.z, 2);
    if (plane.speed > PHYSICS.liftOffSpeed && plane.pitch > 0.10) {
      plane.onGround = false;
      plane.status = 'flying';
      events.push('airborne');
    } else if (!runway && plane.speed > 12) {
      // Bounced off the strip onto rough ground or into the sea.
      plane.damage = Math.min(100, plane.damage + dt * 30);
      events.push('roughGround');
      if (ground <= 0.4) wreck(plane, 'Rolled off the strip and into the sea.');
      else if (plane.damage >= 100) wreck(plane, 'The gear collapsed on rough ground.');
    } else if (plane.speed <= 0.05 && plane.throttle === 0) {
      plane.speed = 0;
    }
  } else if (plane.y <= floorY) {
    plane.y = floorY;
    const sink = Math.max(0, -plane.verticalSpeed);
    const runway = findRunwayUnder(world, plane.x, plane.z, 1);
    if (runway) {
      judgeTouchdown(plane, world, runway, sink);
      if (plane.status === 'landed') events.push('landed');
      else if (plane.status === 'crashed') events.push('crashed');
      else events.push('hardArrival');
    } else if (ground <= 0.4) {
      wreck(plane, 'Down in the sea, short of dry land.');
      events.push('crashed');
    } else {
      // Belly contact with solid island ground.
      if (sink > 7 || plane.speed > 46) {
        wreck(plane, 'Struck the island terrain at flying speed.');
        events.push('crashed');
      } else {
        plane.damage = Math.min(100, plane.damage + 34);
        plane.onGround = true;
        plane.pitch = 0;
        events.push('hardArrival');
        if (plane.damage >= 100) { wreck(plane, 'The airframe gave up on rough ground.'); events.push('crashed'); }
      }
    }
  }

  // A parked, stopped aeroplane on a runway after a judged landing keeps
  // its 'landed' status; a rough arrival that stops is just stopped.
  if (plane.onGround && plane.status === 'flying' && plane.speed === 0) {
    plane.status = 'rolling';
  }
  if (plane.damage >= 100 && plane.status !== 'crashed') {
    wreck(plane, 'Accumulated damage finally grounded the Kestrel for good.');
    events.push('crashed');
  }
  return events;
}
