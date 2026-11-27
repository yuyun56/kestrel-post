// render.js — pseudo-3D renderer: a hand-rolled perspective projection
// over Canvas 2D. The camera chases the Kestrel from behind and above;
// the world is drawn far-to-near as filled projected polygons.

import { VIEW_WIDTH, VIEW_HEIGHT, PALETTE } from './config.js';
import { clamp, lerp } from './random.js';
import { terrainHeightAt } from './world.js';

export function createCamera() {
  return { x: 0, y: 30, z: -100, heading: 0, pitch: 0, smoothed: false };
}

// Ease the camera behind the plane each frame; returns the camera basis.
// Close chase framing: 11 m back and 3.4 m above the Kestrel, looking
// gently down its nose, so the aircraft fills the lower-centre foreground
// (wingspan roughly 180 px on the 1280x800 canvas) in flight and on the
// runway alike, and the view never tips into a top-down map read.
export function updateCamera(camera, plane, dt) {
  const back = 11;
  const up = 3.4;
  const fx = Math.sin(plane.heading);
  const fz = Math.cos(plane.heading);
  const targetX = plane.x - fx * back;
  const targetZ = plane.z - fz * back;
  const targetY = plane.y + up;
  if (!camera.smoothed) {
    camera.x = targetX; camera.y = targetY; camera.z = targetZ;
    camera.smoothed = true;
  } else {
    const k = Math.min(1, dt * 5.2);
    camera.x = lerp(camera.x, targetX, k);
    camera.y = lerp(camera.y, targetY, k);
    camera.z = lerp(camera.z, targetZ, k);
  }
  camera.heading = plane.heading;
  // Damped, clamped pitch: always a shallow chase angle (about 8 degrees
  // down when level), never steep enough to read as a map, at any altitude.
  camera.pitch = clamp(plane.pitch * 0.35 - 0.14, -0.30, 0.02);
  return camera;
}

// Near plane (metres, in camera space) for ground-polygon clipping.
// Ground polygons are clipped against it instead of being culled whole
// when a corner falls behind the camera. Slightly inside the point
// projector's own 2 m cutoff so clipped edges can still be projected.
const NEAR_PLANE = 1.5;

function makeProjector(camera) {
  const ch = Math.cos(camera.heading);
  const sh = Math.sin(camera.heading);
  const cp = Math.cos(camera.pitch);
  const sp = Math.sin(camera.pitch);
  // Forward in world space for heading/pitch (y up).
  const fwd = { x: sh * cp, y: sp, z: ch * cp };
  const right = { x: ch, y: 0, z: -sh };
  const up = {
    x: fwd.y * right.z - fwd.z * right.y,
    y: fwd.z * right.x - fwd.x * right.z,
    z: fwd.x * right.y - fwd.y * right.x,
  };
  const focal = VIEW_HEIGHT * 0.92;
  function toCameraSpace(x, y, z) {
    const rx = x - camera.x;
    const ry = y - camera.y;
    const rz = z - camera.z;
    return {
      cx: rx * right.x + ry * right.y + rz * right.z,
      cy: rx * up.x + ry * up.y + rz * up.z,
      cz: rx * fwd.x + ry * fwd.y + rz * fwd.z,
    };
  }
  function fromCameraSpace(cs) {
    return {
      x: VIEW_WIDTH / 2 + (cs.cx / cs.cz) * focal,
      y: VIEW_HEIGHT / 2 - (cs.cy / cs.cz) * focal,
      scale: focal / cs.cz,
      depth: cs.cz,
    };
  }
  function project(x, y, z) {
    const cs = toCameraSpace(x, y, z);
    if (cs.cz < 2) return null;
    return fromCameraSpace(cs);
  }
  // Exposed for the ground-polygon clipper below: it needs the raw
  // camera-space coordinates (to clip) and a projection that does not
  // re-apply the point cutoff to the clipped points on the near plane.
  project.toCameraSpace = toCameraSpace;
  project.fromCameraSpace = fromCameraSpace;
  project.nearPlane = NEAR_PLANE;
  return project;
}

function polygon(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
}

// Sutherland–Hodgman clip of a camera-space polygon against the near
// plane, keeping the part with cz >= near. Edges crossing the plane are
// cut at the interpolated intersection point (cz = near). A polygon
// fully in front of the plane is returned unchanged, point for point
// and in the original order.
function clipPolygonNearPlane(camPts, near) {
  const out = [];
  for (let i = 0; i < camPts.length; i++) {
    const curr = camPts[i];
    const prev = camPts[(i + camPts.length - 1) % camPts.length];
    const currIn = curr.cz >= near;
    const prevIn = prev.cz >= near;
    if (currIn !== prevIn) {
      const t = (near - prev.cz) / (curr.cz - prev.cz);
      out.push({
        cx: prev.cx + (curr.cx - prev.cx) * t,
        cy: prev.cy + (curr.cy - prev.cy) * t,
        cz: near,
      });
    }
    if (currIn) out.push(curr);
  }
  return out;
}

// Project a flat ground polygon (quad or outline) with near-plane
// clipping instead of whole-polygon culling: corners are transformed to
// camera space, the polygon is clipped against the near plane, and the
// clipped polygon is projected and returned for filling. Returns null
// only when nothing of the polygon lies in front of the near plane.
// For a polygon fully in front of the camera this yields exactly the
// points the old cull-whole-quad path returned, in the same order.
function projectQuad(project, corners) {
  if (typeof project.toCameraSpace !== 'function' ||
      typeof project.fromCameraSpace !== 'function') {
    // Fallback (no camera-space access): previous whole-quad culling.
    const out = [];
    for (const c of corners) {
      const p = project(c[0], c[1], c[2]);
      if (!p) return null;
      out.push(p);
    }
    return out;
  }
  const near = project.nearPlane ?? NEAR_PLANE;
  const camPts = corners.map((c) => project.toCameraSpace(c[0], c[1], c[2]));
  const clipped = camPts.some((cs) => cs.cz < near);
  const kept = clipped ? clipPolygonNearPlane(camPts, near) : camPts;
  if (kept.length < 3) return null;
  const out = kept.map((cs) => project.fromCameraSpace(cs));
  // Extra metadata for callers that sized strokes off the first corner:
  // referenceScale is the scale of the first original corner in front
  // of the near plane, so an unclipped polygon behaves exactly as
  // before (referenceScale === out[0].scale) and a clipped one does not
  // size its stroke off a near-plane intersection point.
  const firstFront = camPts.find((cs) => cs.cz >= near);
  out.clipped = clipped;
  out.referenceScale = firstFront ? outScale(firstFront) : out[0].scale;
  function outScale(cs) { return project.fromCameraSpace(cs).scale; }
  return out;
}

function drawSky(ctx, camera) {
  // One continuous gradient for sky and sea, keyed to the actual horizon
  // line: sky colours above it, then a smooth deepening from horizon haze
  // through intermediate blues to the sea colour at the bottom of the
  // frame — no hard two-tone seam anywhere.
  const horizonY = clamp(VIEW_HEIGHT * 0.56 + camera.pitch * 300, 320, 540);
  const hF = horizonY / VIEW_HEIGHT;
  const seaSpan = Math.max(0.08, 1 - hF);
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
  grad.addColorStop(0, PALETTE.skyTop);
  grad.addColorStop(hF * 0.55, PALETTE.skyMid);
  grad.addColorStop(Math.max(0, hF - 0.015), PALETTE.skyLow);
  grad.addColorStop(hF, '#c3dde9');
  grad.addColorStop(hF + seaSpan * 0.16, '#8ab6c9');
  grad.addColorStop(hF + seaSpan * 0.38, '#4f93ae');
  grad.addColorStop(hF + seaSpan * 0.62, '#2c7a9c');
  grad.addColorStop(hF + seaSpan * 0.85, PALETTE.seaDeep);
  grad.addColorStop(1, PALETTE.sea);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  // Sun, fixed in the south-east of the world sky.
  const sunDir = { x: 0.55, y: 0.42, z: -0.4 };
  const ch = Math.cos(camera.heading);
  const sh = Math.sin(camera.heading);
  const sx = sunDir.x * ch - sunDir.z * sh;
  const sunX = VIEW_WIDTH / 2 + sx * VIEW_WIDTH * 0.7;
  const sunY = horizonY - 210;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 120);
  glow.addColorStop(0, PALETTE.sunGlow);
  glow.addColorStop(1, 'rgba(255,236,170,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 130, sunY - 130, 260, 260);
  ctx.fillStyle = PALETTE.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 21, 0, Math.PI * 2);
  ctx.fill();
  // Soft haze feathered either side of the horizon line (a vertical
  // gradient fading to transparent), never a hard-edged band.
  const hazeGrad = ctx.createLinearGradient(0, horizonY - 30, 0, horizonY + 22);
  hazeGrad.addColorStop(0, 'rgba(226, 240, 248, 0)');
  hazeGrad.addColorStop(0.58, PALETTE.haze);
  hazeGrad.addColorStop(1, 'rgba(226, 240, 248, 0)');
  ctx.fillStyle = hazeGrad;
  ctx.fillRect(0, horizonY - 30, VIEW_WIDTH, 52);
}

function drawSeaSparkle(ctx, project, camera, time) {
  ctx.fillStyle = PALETTE.seaSparkle;
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996; // golden angle scatter
    const dist = 180 + ((i * 173) % 700);
    const x = camera.x + Math.cos(a + time * 0.02) * dist;
    const z = camera.z + Math.sin(a + time * 0.02) * dist;
    const p = project(x, 0.4, z);
    if (!p || p.depth > 900) continue;
    const w = clamp(p.scale * 6, 1, 9);
    ctx.fillRect(p.x - w / 2, p.y, w, Math.max(1, w * 0.16));
  }
}

function drawIsland(ctx, project, world, island) {
  // Beach rim first (slightly larger, sand), then the green top.
  // These are flat ground polygons, so they go through the same
  // near-plane-clipping path as the other ground quads (projectQuad
  // accepts any polygon): at low altitude the part of the island in
  // front of the camera keeps rendering instead of popping out whole.
  for (const pass of [{ grow: 1.06, y: 1.2, color: PALETTE.sand }, { grow: 0.97, y: null, color: PALETTE.grass }]) {
    const corners = island.outline.map((o) => {
      const x = island.x + Math.cos(o.angle) * o.radius * pass.grow;
      const z = island.z + Math.sin(o.angle) * o.radius * pass.grow;
      const y = pass.y !== null ? pass.y : terrainHeightAt(world, x, z);
      return [x, y, z];
    });
    const pts = projectQuad(project, corners);
    if (pts && pts.length > 2) {
      ctx.fillStyle = pass.color;
      polygon(ctx, pts);
      ctx.fill();
    }
  }
  // Patchwork fields as flat quads lying on the plateau.
  for (const f of island.fields) {
    const c = Math.cos(f.rot);
    const s = Math.sin(f.rot);
    const hw = f.w / 2;
    const hd = f.d / 2;
    const local = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    const corners = local.map(([lx, lz]) => {
      const x = f.x + lx * c - lz * s;
      const z = f.z + lx * s + lz * c;
      return [x, terrainHeightAt(world, x, z) + 0.35, z];
    });
    const quad = projectQuad(project, corners);
    if (quad) {
      ctx.fillStyle = f.color;
      polygon(ctx, quad);
      ctx.fill();
    }
  }
}

function drawRunway(ctx, project, world, runway) {
  const hl = runway.length / 2;
  const hw = runway.width / 2;
  const groundY = terrainHeightAt(world, runway.x, runway.z) + 0.5;
  function corner(along, across) {
    return [
      runway.x + runway.dirX * along + runway.sideX * across,
      groundY,
      runway.z + runway.dirZ * along + runway.sideZ * across,
    ];
  }
  const slab = projectQuad(project, [corner(-hl, -hw), corner(hl, -hw), corner(hl, hw), corner(-hl, hw)]);
  if (slab) {
    ctx.fillStyle = PALETTE.runway;
    polygon(ctx, slab);
    ctx.fill();
    ctx.strokeStyle = PALETTE.runwayEdge;
    // Unclipped: referenceScale === slab[0].scale, as before. Clipped:
    // it is the first in-front corner's scale, not a near-plane point's.
    ctx.lineWidth = Math.max(1, (slab.referenceScale ?? slab[0].scale) * 0.5);
    ctx.stroke();
  }
  // Centreline dashes and thresholds.
  ctx.fillStyle = PALETTE.runwayMark;
  for (let a = -hl + 14; a < hl - 10; a += 26) {
    const dash = projectQuad(project, [corner(a, -0.7), corner(a + 11, -0.7), corner(a + 11, 0.7), corner(a, 0.7)]);
    if (dash) { polygon(ctx, dash); ctx.fill(); }
  }
  for (const endSign of [-1, 1]) {
    for (let stripe = -3; stripe <= 3; stripe++) {
      if (stripe === 0) continue;
      const a0 = endSign * (hl - 9);
      const a1 = endSign * (hl - 2);
      const bar = projectQuad(project, [
        corner(a0, stripe * 2.2 - 0.8), corner(a1, stripe * 2.2 - 0.8),
        corner(a1, stripe * 2.2 + 0.8), corner(a0, stripe * 2.2 + 0.8),
      ]);
      if (bar) { polygon(ctx, bar); ctx.fill(); }
    }
  }
  // Edge lights.
  ctx.fillStyle = '#ffd970';
  for (let a = -hl; a <= hl; a += 22) {
    for (const sideSign of [-1, 1]) {
      const c = corner(a, sideSign * (hw + 1.6));
      const p = project(c[0], c[1] + 0.6, c[2]);
      if (!p) continue;
      const r = clamp(p.scale * 0.55, 0.8, 3.4);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawMountain(ctx, project, world, m) {
  const baseY = terrainHeightAt(world, m.x, m.z);
  const apex = project(m.x, baseY + m.height, m.z);
  if (!apex) return;
  const basePts = [];
  const sides = 7;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const x = m.x + Math.cos(a) * m.radius;
    const z = m.z + Math.sin(a) * m.radius;
    const p = project(x, baseY, z);
    if (!p) return;
    basePts.push(p);
  }
  for (let i = 0; i < sides; i++) {
    const b = basePts[i];
    const c = basePts[(i + 1) % sides];
    ctx.fillStyle = i % 2 === 0 ? PALETTE.rock : PALETTE.rockShade;
    ctx.beginPath();
    ctx.moveTo(apex.x, apex.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.closePath();
    ctx.fill();
  }
  // Snow cap: a small triangular cap that shares the cone's apex point,
  // with a slightly jagged lower edge, so it sits on the peak instead of
  // floating beside it like a ball.
  const capW = clamp(apex.scale * m.radius * 0.17, 3, 20);
  const capH = capW * 0.95;
  ctx.fillStyle = PALETTE.snow;
  ctx.beginPath();
  ctx.moveTo(apex.x, apex.y);
  ctx.lineTo(apex.x - capW, apex.y + capH);
  ctx.lineTo(apex.x - capW * 0.38, apex.y + capH * 0.72);
  ctx.lineTo(apex.x, apex.y + capH * 1.04);
  ctx.lineTo(apex.x + capW * 0.38, apex.y + capH * 0.72);
  ctx.lineTo(apex.x + capW, apex.y + capH);
  ctx.closePath();
  ctx.fill();
}

function drawCloud(ctx, project, cloud, time) {
  const drift = Math.sin(time * 0.05 + cloud.seed) * 6;
  const centre = project(cloud.x + drift, cloud.y, cloud.z);
  if (!centre || centre.depth > 2400) return;
  const unit = centre.scale;
  for (let i = 0; i < cloud.puffs; i++) {
    const a = cloud.seed + i * 1.7;
    const ox = Math.cos(a) * cloud.scale * 0.55 * unit * 0.14;
    const oy = Math.sin(a * 2.3) * cloud.scale * 0.16 * unit * 0.14;
    const r = cloud.scale * (0.32 + 0.1 * Math.sin(a * 3)) * unit * 0.14;
    if (r < 1.5) continue;
    ctx.fillStyle = i % 3 === 2 ? PALETTE.cloudShade : PALETTE.cloud;
    ctx.beginPath();
    ctx.ellipse(centre.x + ox, centre.y + oy, r * 1.5, r * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRing(ctx, project, ring, style, time) {
  const pts = [];
  const segments = 30;
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const up = Math.sin(a) * ring.radius;
    const side = Math.cos(a) * ring.radius;
    const p = project(
      ring.x + ring.sideX * side,
      ring.y + up,
      ring.z + ring.sideZ * side,
    );
    if (!p) return;
    pts.push(p);
  }
  const pulse = style === 'next' ? 0.72 + 0.28 * Math.sin(time * 5) : 1;
  ctx.save();
  ctx.strokeStyle = style === 'next' ? PALETTE.ringNext : style === 'done' ? PALETTE.ringDone : PALETTE.ringFuture;
  ctx.globalAlpha = style === 'done' ? 0.4 : 0.95 * pulse;
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = style === 'next' ? 18 : 8;
  ctx.lineWidth = clamp(pts[0].scale * 1.15, 1.5, 7);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
  ctx.restore();
}

function drawLighthouse(ctx, project, world, light, time) {
  const base = terrainHeightAt(world, light.x, light.z);
  const bottom = project(light.x, base, light.z);
  const top = project(light.x, base + light.height, light.z);
  if (!bottom || !top) return;
  const w = clamp(bottom.scale * 3.4, 1.5, 9);
  ctx.fillStyle = '#e8e4da';
  ctx.fillRect(top.x - w / 2, top.y, w, bottom.y - top.y);
  ctx.fillStyle = PALETTE.planeStripe;
  ctx.fillRect(top.x - w / 2, top.y + (bottom.y - top.y) * 0.38, w, Math.max(2, (bottom.y - top.y) * 0.16));
  const blink = 0.5 + 0.5 * Math.sin(time * 2.4);
  ctx.fillStyle = `rgba(255, 224, 130, ${0.35 + blink * 0.6})`;
  ctx.beginPath();
  ctx.arc(top.x, top.y - 2, w * 0.55, 0, Math.PI * 2);
  ctx.fill();
}

// The Kestrel drawn in screen space at its projected position: built from
// fuselage, wing, tail, spinning prop disc and livery stripes, banked by roll.
export function drawPlaneSprite(ctx, project, plane, time) {
  const p = project(plane.x, plane.y + 0.4, plane.z);
  if (!p) return;
  // Generous screen-space scale in chase view: with the camera ~11 m back
  // the projected unit is ~64 px/m, and s ~96-104 px puts the 42-unit
  // wingspan at roughly 180-200 px on screen, detail and all. The large
  // minimum only applies at chase distance (depth < 40 m); distant views
  // (e.g. the title-screen backdrop plane) keep the old proportional size.
  const s = p.depth < 40
    ? clamp(p.scale * 1.55, 92, 112)
    : clamp(p.scale * 0.62, 10, 46); // sprite unit in px
  ctx.save();
  // Anchored at the projected position, nudged by bank and pitch so the
  // airframe sits in the lower-centre foreground (~62-70% of frame height).
  ctx.translate(p.x - plane.roll * 16, p.y + s * 0.22 + plane.pitch * 20);
  ctx.rotate(-plane.roll * 0.9);
  ctx.scale(s / 22, s / 22);

  // Tailplane and fin.
  ctx.fillStyle = PALETTE.planeBody;
  ctx.beginPath();
  ctx.moveTo(-3.4, -6.5); ctx.lineTo(0, -11.5); ctx.lineTo(3.4, -6.5); ctx.lineTo(0, -5.4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.planeStripe;
  ctx.fillRect(-8.6, -6.4, 17.2, 2.2);
  // Main wing (seen from behind: a shallow gull shape).
  ctx.fillStyle = PALETTE.planeBody;
  ctx.beginPath();
  ctx.moveTo(-21, 1.5); ctx.lineTo(-6, -1.2); ctx.lineTo(6, -1.2); ctx.lineTo(21, 1.5);
  ctx.lineTo(21, 4.4); ctx.lineTo(6, 2.6); ctx.lineTo(-6, 2.6); ctx.lineTo(-21, 4.4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.planeStripe;
  ctx.fillRect(-21, 2.6, 42, 1.15);
  // Fuselage.
  ctx.fillStyle = PALETTE.planeBody;
  ctx.beginPath();
  ctx.ellipse(0, 0.6, 4.6, 7.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.planeStripeAlt;
  ctx.fillRect(-4.6, 1.8, 9.2, 1.7);
  // Canopy glass.
  ctx.fillStyle = PALETTE.cockpitGlass;
  ctx.beginPath();
  ctx.ellipse(0, -2.2, 2.9, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(160, 210, 235, 0.65)';
  ctx.beginPath();
  ctx.ellipse(-0.9, -3.2, 1.1, 1.7, -0.4, 0, Math.PI * 2);
  ctx.fill();
  // Prop disc blur + hub, spinning with RPM.
  const discAlpha = plane.engineOut ? 0.10 : 0.20 + plane.throttle * 0.16;
  ctx.fillStyle = `rgba(210, 218, 224, ${discAlpha})`;
  ctx.beginPath();
  ctx.ellipse(0, 8.6, 7.8, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();
  const blade = plane.propSpin % Math.PI;
  ctx.strokeStyle = 'rgba(40,44,48,0.75)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(Math.cos(blade) * -7.4, 8.6 + Math.sin(blade) * 1.7);
  ctx.lineTo(Math.cos(blade) * 7.4, 8.6 - Math.sin(blade) * 1.7);
  ctx.stroke();
  ctx.fillStyle = PALETTE.planeMetal;
  ctx.beginPath();
  ctx.arc(0, 8.6, 1.5, 0, Math.PI * 2);
  ctx.fill();
  // Gear legs when low and slow.
  if (plane.onGround || plane.speed < 46) {
    ctx.strokeStyle = '#33383d';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-3.2, 5.4); ctx.lineTo(-4.6, 9.6);
    ctx.moveTo(3.2, 5.4); ctx.lineTo(4.6, 9.6);
    ctx.stroke();
    ctx.fillStyle = '#22262a';
    ctx.beginPath(); ctx.arc(-4.8, 10.2, 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4.8, 10.2, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  // Navigation lights: red left, green right, white tail flash.
  ctx.fillStyle = '#ff4b3e';
  ctx.beginPath(); ctx.arc(-21, 3, 1.15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#43e07a';
  ctx.beginPath(); ctx.arc(21, 3, 1.15, 0, Math.PI * 2); ctx.fill();
  if (Math.sin(time * 6) > 0.72) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, -11.4, 1.3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawParkedPlane(ctx, project, spot) {
  const p = project(spot.x, terrainHeightAtCache(spot) + 2, spot.z);
  if (!p || p.depth > 900) return;
  const s = clamp(p.scale * 0.5, 3, 20);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(s / 22, s / 22);
  ctx.fillStyle = PALETTE.planeBody;
  ctx.fillRect(-18, 0, 36, 3.4);
  ctx.beginPath();
  ctx.ellipse(0, 1, 4, 6.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = spot.stripe;
  ctx.fillRect(-18, 2.1, 36, 1.1);
  ctx.restore();
}

// Parked planes sit on the home island; height lookup is done via a tiny
// indirection so this helper stays pure drawing code.
let heightLookup = null;
export function setHeightLookup(fn) { heightLookup = fn; }
function terrainHeightAtCache(spot) { return heightLookup ? heightLookup(spot.x, spot.z) : 14; }

// Main scene entry. view: { world, plane, missionState, camera, time }
export function drawScene(ctx, view) {
  const { world, plane, missionState, camera, time } = view;
  setHeightLookup((x, z) => terrainHeightAt(world, x, z));
  const project = makeProjector(camera);
  drawSky(ctx, camera);
  drawSeaSparkle(ctx, project, camera, time);

  // Far-to-near by island distance from the camera.
  const islands = [...world.islands].sort((a, b) =>
    (Math.hypot(b.x - camera.x, b.z - camera.z) - Math.hypot(a.x - camera.x, a.z - camera.z)));
  for (const island of islands) drawIsland(ctx, project, world, island);
  for (const m of world.mountains) drawMountain(ctx, project, world, m);
  drawRunway(ctx, project, world, world.homeRunway);
  drawRunway(ctx, project, world, world.farRunway);
  drawLighthouse(ctx, project, world, world.lighthouse, time);
  for (const spot of world.parkedPlanes) drawParkedPlane(ctx, project, spot);

  // Rings: future teal, the next one amber and pulsing, passed ones green.
  if (missionState) {
    missionState.rings.forEach((ring, i) => {
      const style = i < missionState.nextRingIndex ? 'done' : i === missionState.nextRingIndex ? 'next' : 'future';
      drawRing(ctx, project, ring, style, time);
    });
  }
  for (const cloud of world.clouds) drawCloud(ctx, project, cloud, time);
  drawPlaneSprite(ctx, project, plane, time);
}
