// main.js — boot, state machine and the fixed-step game loop.
// Modes: title | playing | paused | complete | crashed. Screenshot mode
// (?shot=...) skips the title, stages a scene and renders continuously.

import { VIEW_WIDTH, VIEW_HEIGHT, KEY_BINDINGS_TEXT } from './config.js';
import { buildWorld } from './world.js';
import { createPlane, stepPlane } from './flight.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import {
  getMission, createMissionState, updateMission, isTargetRunway, computeScore, MISSIONS,
} from './missions.js';
import { createCamera, updateCamera, drawScene } from './render.js';
import { drawHud, flashMessage, clearFlashes } from './hud.js';
import { parseShotParams, applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_WIDTH;
canvas.height = VIEW_HEIGHT;

const shotParams = parseShotParams();
const seed = shotParams ? shotParams.seed : 7;
const world = buildWorld(seed);
const audio = createAudio(!shotParams);
const input = createInput(canvas);

let mode = 'title';
let missionIndex = 0;
let missionState = null;
let plane = null;
let camera = createCamera();
let score = null;
let time = 0;
let lastRingCount = 0;

function startSortie(index) {
  missionIndex = index;
  const mission = getMission(index);
  plane = createPlane(world, world[mission.startRunwayKey]);
  missionState = createMissionState(world, mission);
  camera = createCamera();
  score = null;
  lastRingCount = 0;
  clearFlashes();
  mode = 'playing';
  flashMessage(mission.name.toUpperCase(), 2.4, time);
}

function finishSortie() {
  missionState.finished = true;
  score = computeScore(missionState, plane);
  mode = 'complete';
  audio.successJingle();
}

function handleEvents(events) {
  for (const ev of events) {
    if (ev === 'ring') { /* handled via mission update below */ }
    if (ev === 'engineOut') flashMessage('ENGINE OUT — GLIDE TO A STRIP', 3, time);
    if (ev === 'hardArrival') audio.thud(6);
    if (ev === 'roughGround') audio.thud(2);
    if (ev === 'landed') {
      if (isTargetRunway(missionState, world, plane)) {
        if (missionState.ringsPassed > 0 || missionState.mission.id === 'ring-run') finishSortie();
        else { mode = 'complete'; score = computeScore(missionState, plane); }
      } else {
        flashMessage('WRONG STRIP — THIS ONE DOES NOT COUNT', 3, time);
        plane.status = 'rolling';
      }
    }
    if (ev === 'crashed') {
      mode = 'crashed';
      audio.thud(10);
    }
  }
}

function step(dt) {
  time += dt;
  if (mode !== 'playing' || !plane) return;
  const controls = input.readControls();
  const events = stepPlane(plane, world, controls, dt);
  const missionEvent = updateMission(missionState, plane, dt);
  if (missionEvent === 'ring') {
    audio.ringChime();
    flashMessage(`RING ${missionState.ringsPassed}/${missionState.rings.length}`, 1.8, time);
  }
  if (missionState.ringsPassed !== lastRingCount) lastRingCount = missionState.ringsPassed;
  handleEvents(events);
  audio.updateEngine(plane);
}

function handleKeys() {
  if (input.consumePressed('KeyM')) audio.toggleMute();
  if (mode === 'title') {
    if (input.consumePressed('Digit1')) missionIndex = 0;
    if (input.consumePressed('Digit2')) missionIndex = 1;
    if (input.consumePressed('Enter')) { audio.ensure(); audio.resume(); startSortie(missionIndex); }
    return;
  }
  if (mode === 'playing') {
    if (input.consumePressed('KeyP') || input.consumePressed('Escape')) mode = 'paused';
    return;
  }
  if (mode === 'paused') {
    if (input.consumePressed('KeyP') || input.consumePressed('Escape') || input.consumePressed('Enter')) mode = 'playing';
    return;
  }
  if (mode === 'complete') {
    if (input.consumePressed('Enter')) {
      const next = (missionIndex + 1) % MISSIONS.length;
      startSortie(next);
    }
    if (input.consumePressed('KeyR')) startSortie(missionIndex);
    return;
  }
  if (mode === 'crashed') {
    if (input.consumePressed('KeyR') || input.consumePressed('Enter')) startSortie(missionIndex);
  }
}

function drawCenterPanel(title, lines, accent) {
  ctx.fillStyle = 'rgba(10, 16, 22, 0.72)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.fillStyle = accent || '#f2f7fa';
  ctx.font = '800 52px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, VIEW_WIDTH / 2, 190);
  ctx.font = '400 20px system-ui, sans-serif';
  ctx.fillStyle = '#d7e6ee';
  lines.forEach((line, i) => {
    ctx.font = line.startsWith('__') ? '700 21px system-ui, sans-serif' : '400 19px system-ui, sans-serif';
    ctx.fillText(line.replace('__', ''), VIEW_WIDTH / 2, 248 + i * 30);
  });
}

function drawTitle() {
  drawCenterPanel('KESTREL POST', [
    '__Island Ring Run — a little mail plane, a big sky',
    '',
    `Sortie 1 — ${MISSIONS[0].name}: ${MISSIONS[0].briefing}`,
    `Sortie 2 — ${MISSIONS[1].name}: ${MISSIONS[1].briefing}`,
    '',
    'Press 1 or 2 to choose a sortie, then ENTER to fly',
    '',
    ...KEY_BINDINGS_TEXT,
  ], '#ffb52e');
}

function drawPaused() {
  drawCenterPanel('PAUSED', ['The Kestrel holds its breath.', '', 'Press P or ENTER to keep flying.']);
}

function drawComplete() {
  const lines = [
    `__${missionState.mission.name} — delivered`,
    '',
    `Rings: ${missionState.ringsPassed}/${missionState.rings.length}  +${score.ringPoints}`,
    `Full course bonus  +${score.allRingsBonus}`,
    `Time bonus  +${score.timeBonus}   (flight time ${score.timeSeconds}s)`,
    `Landing: ${score.landingQuality}  +${score.landingPoints}`,
    `Fuel saved  +${score.fuelBonus}`,
    `Damage penalty  -${score.damagePenalty}`,
    '',
    `__TOTAL  ${score.total} points`,
    '',
    'ENTER — next sortie · R — fly this one again',
  ];
  drawCenterPanel('SORTIE COMPLETE', lines, '#7ee787');
}

function drawCrashed() {
  drawCenterPanel('DOWN', [
    `__${plane.crashReason || 'The flight ended the hard way.'}`,
    '',
    `Rings threaded: ${missionState.ringsPassed}/${missionState.rings.length}`,
    `Flight time: ${Math.round(missionState.elapsed)}s`,
    '',
    'Press R to try the sortie again.',
  ], '#ff6b5e');
}

function render() {
  ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  if (plane && missionState) {
    updateCamera(camera, plane, 1 / 60);
    drawScene(ctx, { world, plane, missionState, camera, time });
    drawHud(ctx, {
      world, plane, missionState, time, mode, audioMuted: audio.isMuted(),
    });
  } else {
    // Title backdrop: a staged airborne scene behind the panel.
    drawScene(ctx, { world, plane: backdropPlane, missionState: backdropMission, camera, time });
  }
  if (mode === 'title') drawTitle();
  else if (mode === 'paused') drawPaused();
  else if (mode === 'complete') drawComplete();
  else if (mode === 'crashed') drawCrashed();
}

// Backdrop plane for the title screen: parked on the home strip.
const backdropMissionDef = getMission(0);
const backdropPlane = createPlane(world, world.homeRunway);
backdropPlane.heading = world.homeRunway.heading + 0.5;
const backdropMission = createMissionState(world, backdropMissionDef);
camera.x = backdropPlane.x - 60;
camera.y = backdropPlane.y + 26;
camera.z = backdropPlane.z - 80;
camera.heading = backdropPlane.heading;
camera.smoothed = true;

// Screenshot mode: stage immediately, no title, no audio.
if (shotParams) {
  missionIndex = 0;
  const mission = getMission(0);
  plane = createPlane(world, world[mission.startRunwayKey]);
  missionState = createMissionState(world, mission);
  camera = createCamera();
  const game = {
    world,
    plane,
    missionState,
    setMode(m) { mode = m; },
    setScore(s) { score = s; },
  };
  const applied = applyShot(game, shotParams.name);
  if (!applied) {
    mode = 'playing';
  }
  document.body.dataset.shot = shotParams.name;
}

// Fixed-step loop: 120 Hz simulation, render every animation frame.
let lastStamp = performance.now();
let accumulator = 0;
const STEP = 1 / 120;
function frame(now) {
  const elapsed = Math.min(0.1, (now - lastStamp) / 1000);
  lastStamp = now;
  accumulator += elapsed;
  handleKeys();
  if (shotParams) {
    // Gentle idle motion only: hold the staged composition.
    time += elapsed;
    if (plane && mode === 'playing') plane.propSpin += elapsed * 18;
  } else {
    while (accumulator >= STEP) {
      step(STEP);
      accumulator -= STEP;
    }
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
