// hud.js — flight HUD and the lit cockpit panel along the bottom.
// Top-left: altitude, speed, heading. Top-right: mission and objective.
// Bottom: artificial horizon, altimeter and airspeed gauges, fuel and
// damage bars, throttle readout, and centre message flashes.

import { VIEW_WIDTH, VIEW_HEIGHT, PALETTE } from './config.js';
import { clamp, degrees } from './random.js';
import { compassLabel } from './random.js';
import { bearingTo } from './missions.js';

const messages = [];
let flashText = '';
let flashUntil = 0;

export function flashMessage(text, seconds = 2.2, now = 0) {
  flashText = text;
  flashUntil = now + seconds;
  messages.push({ text, at: now });
  if (messages.length > 4) messages.shift();
}

export function clearFlashes() {
  flashText = '';
  flashUntil = 0;
  messages.length = 0;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
}

function drawReadouts(ctx, plane) {
  panel(ctx, 16, 16, 252, 104);
  ctx.fillStyle = PALETTE.textMain;
  ctx.font = '700 25px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const altFt = Math.max(0, Math.round((plane.y - 16) * 3.281));
  const spdKt = Math.round(plane.speed * 1.944);
  const hdg = ((Math.round(degrees(plane.heading)) % 360) + 360) % 360;
  ctx.fillText(`ALT ${altFt} ft`, 32, 52);
  ctx.fillText(`SPD ${spdKt} kt`, 32, 84);
  ctx.fillText(`HDG ${String(hdg).padStart(3, '0')}° ${compassLabel(plane.heading)}`, 32, 116 - 4);
  if (plane.stalled) {
    ctx.fillStyle = PALETTE.bad;
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText('STALL', 176, 52);
  }
}

function drawMissionBox(ctx, view) {
  const { missionState, plane } = view;
  panel(ctx, VIEW_WIDTH - 386, 16, 370, 104);
  ctx.fillStyle = PALETTE.textMain;
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const m = missionState.mission;
  ctx.fillText(`Sortie ${m.number} — ${m.name}`, VIEW_WIDTH - 368, 46);
  ctx.font = '400 15.5px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.textDim;
  wrapText(ctx, missionState.objective, VIEW_WIDTH - 368, 70, 336, 19);
  const rings = `Rings ${missionState.ringsPassed}/${missionState.rings.length}`;
  const time = `Time ${formatTime(missionState.elapsed)}`;
  ctx.fillStyle = PALETTE.textMain;
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(`${rings}   ${time}`, VIEW_WIDTH - 368, 112);
  // Guidance arrow toward the next ring or the target runway.
  const target = missionState.rings[missionState.nextRingIndex];
  let tx;
  let tz;
  if (target) { tx = target.x; tz = target.z; } else {
    const rw = view.world[missionState.mission.targetRunwayKey];
    tx = rw.x; tz = rw.z;
  }
  const rel = bearingTo(plane, tx, tz);
  drawGuidanceArrow(ctx, VIEW_WIDTH - 52, 96, rel);
}

function drawGuidanceArrow(ctx, x, y, rel) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rel);
  ctx.fillStyle = PALETTE.ringNext;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(7, 8);
  ctx.lineTo(0, 3.5);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function formatTime(seconds) {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, yy);
}

function drawGaugeFrame(ctx, cx, cy, r, label) {
  ctx.fillStyle = PALETTE.gaugeFace;
  ctx.strokeStyle = '#55636e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Label inside the top of the dial: fully on the gauge face, well clear
  // of the dial's bottom rim and the cockpit panel's bottom edge (the old
  // bottom-of-dial placement was half clipped by the panel).
  ctx.fillStyle = PALETTE.textDim;
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy - r + 15);
}

function drawHorizon(ctx, cx, cy, r, plane) {
  drawGaugeFrame(ctx, cx, cy, r, 'HORIZON');
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * r * 0.9;
  ctx.fillStyle = '#3f7fb8';
  ctx.fillRect(-r, -r + pitchPx - r, r * 2, r * 2);
  ctx.fillStyle = '#7a5a36';
  ctx.fillRect(-r, pitchPx, r * 2, r * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 1;
  for (const off of [-18, 18]) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, pitchPx + off * (r / 46));
    ctx.lineTo(r * 0.45, pitchPx + off * (r / 46));
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol.
  ctx.strokeStyle = PALETTE.gaugeNeedle;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.52, cy);
  ctx.lineTo(cx - r * 0.16, cy);
  ctx.lineTo(cx, cy + r * 0.13);
  ctx.lineTo(cx + r * 0.16, cy);
  ctx.lineTo(cx + r * 0.52, cy);
  ctx.stroke();
}

function drawDial(ctx, cx, cy, r, label, fraction, valueText, redFrom) {
  drawGaugeFrame(ctx, cx, cy, r, label);
  ctx.strokeStyle = PALETTE.gaugeTick;
  ctx.lineWidth = 1.4;
  for (let i = 0; i <= 10; i++) {
    const a = -Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const inner = r - 9;
    const outer = r - 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.stroke();
  }
  if (redFrom !== undefined) {
    ctx.strokeStyle = PALETTE.bad;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 6, -Math.PI * 0.75 + redFrom * Math.PI * 1.5, Math.PI * 0.75);
    ctx.stroke();
  }
  const a = -Math.PI * 0.75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = PALETTE.gaugeNeedle;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * (r - 11), cy + Math.sin(a) * (r - 11));
  ctx.stroke();
  ctx.fillStyle = PALETTE.textMain;
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(valueText, cx, cy + 17);
}

function drawBar(ctx, x, y, w, label, fraction, color) {
  ctx.fillStyle = PALETTE.textDim;
  ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 5);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(x, y, w, 11);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * clamp(fraction, 0, 1), 11);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, 11);
}

export function drawHud(ctx, view) {
  const { plane, time } = view;
  drawReadouts(ctx, plane);
  drawMissionBox(ctx, view);

  // Cockpit panel strip. Dials are slightly smaller (r 42) and centred in
  // the panel, leaving clear padding above and below every gauge.
  const panelY = VIEW_HEIGHT - 128;
  panel(ctx, 150, panelY, VIEW_WIDTH - 300, 116);
  const cy = panelY + 58;
  drawHorizon(ctx, 268, cy, 42, plane);
  drawDial(ctx, 402, cy, 42, 'ALTIMETER', (plane.y - 16) / 320, `${Math.max(0, Math.round((plane.y - 16) * 3.281))}`);
  drawDial(ctx, 536, cy, 42, 'AIRSPEED', plane.speed / 100, `${Math.round(plane.speed * 1.944)} kt`, 0.82);

  const barX = 640;
  drawBar(ctx, barX, panelY + 34, 220, `FUEL ${Math.round(plane.fuel)}%`, plane.fuel / 100,
    plane.fuel < 22 ? PALETTE.bad : '#69c24e');
  drawBar(ctx, barX, panelY + 72, 220, `AIRFRAME ${Math.round(100 - plane.damage)}%`, (100 - plane.damage) / 100,
    plane.damage > 55 ? PALETTE.bad : PALETTE.warn);
  ctx.fillStyle = PALETTE.textMain;
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText(`THROTTLE ${Math.round(plane.throttle * 100)}%`, 896, panelY + 44);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(896, panelY + 54, 120, 11);
  ctx.fillStyle = PALETTE.ringNext;
  ctx.fillRect(896, panelY + 54, 120 * plane.throttle, 11);
  if (plane.engineOut) {
    ctx.fillStyle = PALETTE.bad;
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText('ENGINE OUT — GLIDE', 896, panelY + 92);
  } else if (view.audioMuted) {
    ctx.fillStyle = PALETTE.textDim;
    ctx.font = '400 13px system-ui, sans-serif';
    ctx.fillText('Sound muted (M)', 896, panelY + 92);
  }

  // Centre flash message.
  if (flashText && time < flashUntil) {
    ctx.save();
    ctx.globalAlpha = clamp((flashUntil - time) / 0.5, 0, 1);
    ctx.fillStyle = PALETTE.textMain;
    ctx.font = '800 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 12;
    ctx.fillText(flashText, VIEW_WIDTH / 2, 190);
    ctx.restore();
  }
  if (plane.stalled && view.mode === 'playing') {
    ctx.fillStyle = PALETTE.bad;
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STALL — NOSE DOWN, ADD POWER', VIEW_WIDTH / 2, 232);
  }
}
