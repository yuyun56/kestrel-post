// config.js — shared constants for Kestrel Post: Island Ring Run.
// One place for canvas size, world scale, palette and flight physics tuning.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 800;

export const WORLD = {
  seaLevel: 0,
  extent: 2600,          // playable half-extent in metres (x and z)
  islandPlateauMin: 10,  // lowest inland ground height
  islandPlateauMax: 26,  // highest inland ground height
  cloudBase: 170,
  cloudTop: 260,
};

export const PHYSICS = {
  gravity: 9.81,
  stallSpeed: 28,        // m/s — below this the wing stops holding the nose up
  liftOffSpeed: 26,      // m/s — ground roll can rotate at this speed
  maxSpeed: 92,          // m/s at full throttle, level flight
  idleSpeed: 0,
  acceleration: 11,      // m/s^2 at full throttle before drag
  dragFactor: 0.0016,    // quadratic drag coefficient
  pitchRate: 1.15,       // rad/s of pitch change at full stick
  rollRate: 1.9,         // rad/s of roll change at full stick
  yawRate: 0.35,         // rad/s from rudder at moderate speed
  maxBank: 1.15,         // rad — about 66 degrees
  maxPitch: 0.62,        // rad — about 35 degrees
  turnFactor: 1.55,      // heading change per radian of bank per second
  fuelBurnFull: 0.55,    // percent of tank per second at full throttle
  fuelBurnIdle: 0.06,    // percent of tank per second at idle
  gearHeight: 1.6,       // metres from ground to fuselage reference point
};

export const LANDING = {
  maxSpeed: 40,          // m/s — faster than this is a wreck, not a landing
  minSpeed: 17,          // m/s — slower means you fell out of the sky
  maxSink: 4.6,          // m/s downward still counts as gentle
  firmSink: 3.0,         // m/s downward or less earns the better grades
  maxAlignDegrees: 9,    // heading difference from the runway centreline
  maxBankDegrees: 14,
};

export const PALETTE = {
  skyTop: '#2e6db4',
  skyMid: '#7db3dd',
  skyLow: '#cfe6f2',
  haze: 'rgba(226, 240, 248, 0.55)',
  sun: '#fff3c4',
  sunGlow: 'rgba(255, 236, 170, 0.35)',
  sea: '#1d6f8e',
  seaDeep: '#175d7c',
  seaSparkle: 'rgba(255,255,255,0.20)',
  sand: '#e3cf9e',
  grass: '#5da24e',
  grassDark: '#47853c',
  fieldGreens: ['#69ad54', '#7cb45e', '#54924a', '#8fae4e'],
  fieldTans: ['#c9b06a', '#bfa653', '#d3bd7d'],
  rock: '#8b8d90',
  rockShade: '#6d6f73',
  snow: '#f4f7f7',
  runway: '#5a5e63',
  runwayEdge: '#f2f2ea',
  runwayMark: '#ffffff',
  cloud: 'rgba(255,255,255,0.92)',
  cloudShade: 'rgba(205,220,232,0.85)',
  ringNext: '#ffb52e',
  ringFuture: '#39d0c4',
  ringDone: '#7ee787',
  planeBody: '#f3efe4',
  planeStripe: '#d84f35',
  planeStripeAlt: '#2e6db4',
  planeMetal: '#b9c0c7',
  cockpitGlass: '#20303e',
  panel: 'rgba(16, 22, 28, 0.88)',
  panelEdge: '#3d4a55',
  gaugeFace: '#10181f',
  gaugeTick: '#d7e6ee',
  gaugeNeedle: '#ffb52e',
  textMain: '#f2f7fa',
  textDim: '#a9bfcc',
  good: '#7ee787',
  warn: '#ffb52e',
  bad: '#ff6b5e',
};

export const KEY_BINDINGS_TEXT = [
  'W / S — throttle up / down',
  'Arrow Up / Down — pitch',
  'Arrow Left / Right — roll',
  'A / D — rudder',
  'Mouse drag — steer (alternative)',
  'P or Esc — pause · M — mute · R — retry after a crash',
  'Enter — confirm / start',
];
