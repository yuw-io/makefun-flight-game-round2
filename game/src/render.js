// Chase-camera 3D rendering on a 2D canvas: projected terrain mesh,
// target rings, rising thermal columns, runway, clouds, scatter (pines,
// junipers, houses, lighthouse, rock spires), the mail biplane sprite with
// bank / shake / contrail feedback.
import {
  terrainHeight, headingVector, rightVector, valueNoise, angleWrap,
} from "./flight.js";

const FOCAL = 760;

export function makeCamera(s, w, h) {
  const f = headingVector(s.heading);
  const r = rightVector(s.heading);
  const camPitch = s.pitch * 0.55;
  return {
    x: s.x - f.x * 46, y: s.y + 9 - s.pitch * 20, z: s.z - f.z * 46,
    fx: f.x, fz: f.z, rx: r.x, rz: r.z,
    pitch: camPitch, cx: w / 2, horizon: h * 0.42,
    bank: s.bank * 0.42,
  };
}

// Project a world point; returns null when behind the camera.
export function project(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const depth = dx * cam.fx + dz * cam.fz;
  if (depth < 6) return null;
  const side = dx * cam.rx + dz * cam.rz;
  const up = dy - depth * Math.tan(cam.pitch);
  let sx = cam.cx + (side / depth) * FOCAL;
  let sy = cam.horizon - (up / depth) * FOCAL;
  // Roll the whole view a little with the bank so turns feel flown.
  const ox = sx - cam.cx, oy = sy - cam.horizon;
  const cos = Math.cos(cam.bank), sin = Math.sin(cam.bank);
  sx = cam.cx + ox * cos - oy * sin;
  sy = cam.horizon + ox * sin + oy * cos;
  return { x: sx, y: sy, depth, scale: FOCAL / depth };
}

function mixColor(a, b, t) {
  const pa = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
  const pb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function terrainColor(route, h, x, z, slope) {
  if (route.terrain === "coast") {
    if (h <= 1) return valueNoise(x, z, 500) > 0.62 ? "#2aa7b8" : "#1d8fa8";
    if (h < 7) return "#eed9a4";
    if (h < 46) {
      const field = Math.floor(x / 175) * 3 + Math.floor(z / 175) * 7;
      const palette = ["#7fb069", "#a7c957", "#e9c46a", "#588157", "#90be6d", "#d9ae5f"];
      return palette[Math.abs(field) % palette.length];
    }
    if (h < 130) return slope > 0.5 ? "#7d8597" : "#3d6b4f";
    return "#8d99ae";
  }
  if (route.terrain === "canyon") {
    // Strata bands by altitude, turquoise river on the floor, juniper
    // green only on the gentler benches.
    if (h < 78) return valueNoise(x, z, 420) > 0.55 ? "#2bb3a3" : "#1f9d96";
    if (h < 100) return "#e8c39a"; // sandy banks
    const band = Math.floor((h + valueNoise(x + 900, z, 300) * 20) / 34) % 6;
    const strata = ["#b8452c", "#e07a45", "#eec39a", "#9c3d28", "#d96f3e", "#f2d7ae"];
    if (slope < 0.2 && valueNoise(x, z, 360) > 0.62) return "#5d7d43";
    if (slope > 0.42) return "#8f3524"; // shadowed cliff faces
    return strata[Math.abs(band)];
  }
  const night = route.terrain === "night";
  h += (valueNoise(x + 800, z - 800, 300) - 0.5) * 130;
  if (h < 86) return night ? "#1d4e6b" : "#2a9d8f";
  if (h < 150) return night ? "#1e3a34" : "#2d6a4f";
  if (h < 215) return slope > 0.5 ? (night ? "#333c5e" : "#5f6c5d") : (night ? "#234236" : "#3a7d5c");
  if (h < 285) return slope > 0.45 ? (night ? "#3d4466" : "#776f7d") : (night ? "#274156" : "#4c8a68");
  if (h < 380) return slope > 0.4 ? (night ? "#4a5178" : "#8d8597") : (night ? "#35406b" : "#6a9a7a");
  if (h < 480) return night ? "#6a74a8" : "#b8a6b8";
  return night ? "#cfd8f2" : "#f4f1de";
}

export function drawSky(ctx, s, w, h, now) {
  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  grad.addColorStop(0, s.route.sky[0]);
  grad.addColorStop(0.55, s.route.sky[1]);
  grad.addColorStop(1, s.route.sky[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const [sunX, sunY] = s.route.sun;
  const sx = w * sunX - Math.sin(s.heading) * 60;
  const sy = h * sunY + s.pitch * 90;
  const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 190);
  const night = s.route.terrain === "night";
  glow.addColorStop(0, night ? "rgba(240,244,255,0.95)" : "rgba(255,240,200,0.95)");
  glow.addColorStop(0.18, night ? "rgba(200,212,255,0.35)" : "rgba(255,205,130,0.5)");
  glow.addColorStop(1, "rgba(255,205,130,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 200, sy - 200, 400, 400);
  ctx.beginPath();
  ctx.arc(sx, sy, night ? 26 : 34, 0, Math.PI * 2);
  ctx.fillStyle = night ? "#eef2ff" : "#fff3cf";
  ctx.fill();
  if (night) {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (let i = 0; i < 90; i++) {
      const x = (valueNoise(i * 37, 11, 1) * w + s.heading * -40) % w;
      const y = valueNoise(i * 91, 7, 1) * h * 0.42;
      ctx.globalAlpha = 0.35 + 0.6 * Math.abs(Math.sin(now * 0.001 + i));
      ctx.fillRect((x + w) % w, y, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
  // Distant ridge silhouettes with heading parallax. Canyon country gets
  // flat-topped buttes: quantise the silhouette height into steps.
  for (let layer = 0; layer < 2; layer++) {
    ctx.beginPath();
    const baseY = h * (0.44 + layer * 0.035) + s.pitch * 120;
    ctx.moveTo(-20, h);
    for (let x = -20; x <= w + 20; x += 36) {
      let n = valueNoise(x * 0.6 + layer * 5000 - s.heading * 900, layer * 77, 300)
        * 0.75 + valueNoise(x * 1.7 - s.heading * 1400, layer * 31, 150) * 0.45;
      if (s.route.terrain === "canyon") n = Math.floor(n * 4) / 4 + 0.06;
      const peak = (s.route.terrain === "coast" ? 62 : 138) * (1 - layer * 0.35);
      ctx.lineTo(x, baseY - n * peak);
    }
    ctx.lineTo(w + 20, h);
    ctx.closePath();
    ctx.fillStyle = s.route.terrain === "coast"
      ? (layer ? "rgba(88,129,87,0.55)" : "rgba(96,140,170,0.5)")
      : s.route.terrain === "canyon"
        ? (layer ? "rgba(156,61,40,0.72)" : "rgba(196,110,80,0.55)")
        : s.route.terrain === "night"
          ? (layer ? "rgba(38,44,82,0.8)" : "rgba(58,64,112,0.65)")
          : (layer ? "rgba(90,70,110,0.75)" : "rgba(122,92,140,0.6)");
    ctx.fill();
  }
}

// Projected heightfield mesh around the plane, far quads first.
export function drawTerrain(ctx, s, cam, w, h) {
  const step = 82, half = 34;
  const originX = Math.round(s.x / step) * step;
  const originZ = Math.round(s.z / step) * step;
  const verts = [];
  for (let j = -half; j <= half; j++) {
    const row = [];
    for (let i = -half; i <= half; i++) {
      const x = originX + i * step, z = originZ + j * step;
      const height = terrainHeight(s.route, x, z, s.course);
      row.push({ x, z, height, p: project(cam, x, Math.max(height, 0), z) });
    }
    verts.push(row);
  }
  const quads = [];
  for (let j = 0; j < half * 2; j++) {
    for (let i = 0; i < half * 2; i++) {
      const a = verts[j][i], b = verts[j][i + 1], c = verts[j + 1][i + 1], d = verts[j + 1][i];
      if (!a.p || !b.p || !c.p || !d.p) continue;
      const depth = (a.p.depth + b.p.depth + c.p.depth + d.p.depth) / 4;
      if (depth > 5600) continue;
      const midH = (a.height + b.height + c.height + d.height) / 4;
      const slope = Math.max(Math.abs(a.height - c.height), Math.abs(b.height - d.height)) / step;
      quads.push({ a, b, c, d, depth, midH, slope });
    }
  }
  quads.sort((p, q) => q.depth - p.depth);
  const fog = s.route.horizon;
  for (const q of quads) {
    let base = terrainColor(s.route, q.midH, q.a.x, q.a.z, q.slope);
    const shade = valueNoise(q.a.x * 1.3, q.a.z * 1.3, 240);
    if (shade > 0.68) base = mixColor(base, "#ffffff", (shade - 0.68) * 0.5);
    else if (shade < 0.32) base = mixColor(base, "#10222e", (0.32 - shade) * 0.55);
    const fogT = Math.min(0.9, Math.max(0, (q.depth - 850) / 2400));
    ctx.fillStyle = fogT > 0.02 ? mixColor(base, fog, fogT) : base;
    ctx.beginPath();
    ctx.moveTo(q.a.p.x, q.a.p.y);
    ctx.lineTo(q.b.p.x, q.b.p.y);
    ctx.lineTo(q.c.p.x, q.c.p.y);
    ctx.lineTo(q.d.p.x, q.d.p.y);
    ctx.closePath();
    ctx.fill();
  }
}

function drawPolygon(ctx, cam, points, fill) {
  const projected = points.map((p) => project(cam, p.x, p.y, p.z));
  if (projected.some((p) => !p)) return false;
  ctx.beginPath();
  projected.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  return true;
}

export function drawRunway(ctx, s, cam, now) {
  const rw = s.course.runway;
  const f = headingVector(rw.heading);
  const r = rightVector(rw.heading);
  const corner = (along, lateral, lift = 0) => ({
    x: rw.x + f.x * along + r.x * lateral,
    y: rw.alt + lift,
    z: rw.z + f.z * along + r.z * lateral,
  });
  const L = rw.length / 2, W = rw.width / 2;
  drawPolygon(ctx, cam, [corner(-L - 26, -W - 16), corner(-L - 26, W + 16),
    corner(L + 26, W + 16), corner(L + 26, -W - 16)], "#5b6770");
  drawPolygon(ctx, cam, [corner(-L, -W), corner(-L, W), corner(L, W), corner(L, -W)], "#333d47");
  // Threshold bars and centreline dashes.
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    drawPolygon(ctx, cam, [corner(-L + 4, i * 4.6 - 1.4, 0.4), corner(-L + 4, i * 4.6 + 1.4, 0.4),
      corner(-L + 34, i * 4.6 + 1.4, 0.4), corner(-L + 34, i * 4.6 - 1.4, 0.4)], "#f8f4e3");
  }
  for (let a = -L + 60; a < L - 30; a += 64) {
    drawPolygon(ctx, cam, [corner(a, -1.2, 0.4), corner(a, 1.2, 0.4),
      corner(a + 34, 1.2, 0.4), corner(a + 34, -1.2, 0.4)], "#f8f4e3");
  }
  // Edge lights, pulsing on the final approach.
  const pulse = s.phase === "final" ? 0.65 + 0.35 * Math.sin(now * 0.008) : 0.8;
  for (let a = -L; a <= L; a += 46) {
    for (const side of [-W - 3, W + 3]) {
      const p3 = corner(a, side, 2.5);
      const p = project(cam, p3.x, p3.y, p3.z);
      if (!p) continue;
      const rad = Math.max(1.6, Math.min(7, p.scale * 2.2));
      ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,214,120,${pulse})`;
      ctx.fill();
    }
  }
  // PAPI-style glide lights beside the threshold.
  const local = { along: (s.x - rw.x) * f.x + (s.z - rw.z) * f.z };
  const idealAlt = rw.alt + Math.max(0, (-local.along - L)) * 0.052;
  const high = s.y > idealAlt + 26, low = s.y < idealAlt - 26;
  for (let i = 0; i < 4; i++) {
    const p3 = corner(-L + 70, -W - 14 - i * 7, 3);
    const p = project(cam, p3.x, p3.y, p3.z);
    if (!p) continue;
    const reds = high ? 1 : low ? 3 : 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(2, Math.min(8, p.scale * 2.6)), 0, Math.PI * 2);
    ctx.fillStyle = i < reds ? "#ff5040" : "#ffffff";
    ctx.fill();
  }
  // Windsock.
  const sockBase = corner(-L + 40, W + 34, 0);
  const sockTop = corner(-L + 40, W + 34, 17);
  const pb = project(cam, sockBase.x, sockBase.y, sockBase.z);
  const pt = project(cam, sockTop.x, sockTop.y, sockTop.z);
  if (pb && pt) {
    ctx.strokeStyle = "#e8e2d0"; ctx.lineWidth = Math.max(1.5, pt.scale * 1.2);
    ctx.beginPath(); ctx.moveTo(pb.x, pb.y); ctx.lineTo(pt.x, pt.y); ctx.stroke();
    const windVec = headingVector((s.route.windDir + 180) * Math.PI / 180);
    const tip = project(cam, sockTop.x + windVec.x * 13, sockTop.y - 1.5, sockTop.z + windVec.z * 13);
    if (tip) {
      ctx.strokeStyle = "#ff7a45"; ctx.lineWidth = Math.max(3, pt.scale * 3.4); ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(pt.x, pt.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    }
  }
}

export function drawRings(ctx, s, cam, now) {
  const rings = s.course.rings
    .map((ring, i) => ({ ring, i, depth: Math.hypot(ring.x - cam.x, ring.z - cam.z) }))
    .sort((a, b) => b.depth - a.depth);
  for (const { ring, i } of rings) {
    if (ring.state === "hit") continue;
    const isNext = i === s.ringIndex && s.phase === "rings";
    const r = rightVector(ring.heading);
    const points = [];
    let visible = true;
    for (let k = 0; k <= 36; k++) {
      const a = k / 36 * Math.PI * 2;
      const px = ring.x + r.x * Math.cos(a) * ring.radius;
      const pz = ring.z + r.z * Math.cos(a) * ring.radius;
      const py = ring.y + Math.sin(a) * ring.radius;
      const p = project(cam, px, py, pz);
      if (!p) { visible = false; break; }
      points.push(p);
    }
    if (!visible) continue;
    const centre = project(cam, ring.x, ring.y, ring.z);
    if (!centre) continue;
    const width = Math.max(2, Math.min(17, centre.scale * 4.6));
    ctx.save();
    ctx.lineJoin = "round";
    if (isNext) {
      ctx.shadowColor = "rgba(255,184,77,0.9)";
      ctx.shadowBlur = 22 + Math.sin(now * 0.006) * 8;
    }
    // Two-tone ring: gold for the target, teal for later, red-grey for missed.
    for (let k = 0; k < 36; k++) {
      ctx.beginPath();
      ctx.moveTo(points[k].x, points[k].y);
      ctx.lineTo(points[k + 1].x, points[k + 1].y);
      ctx.strokeStyle = ring.state === "missed" || ring.state === "clipped"
        ? "rgba(190,90,80,0.75)"
        : isNext
          ? (k % 2 ? "#ffb84d" : "#fff3d6")
          : (k % 2 ? "rgba(46,196,182,0.85)" : "rgba(230,255,250,0.8)");
      ctx.lineWidth = width;
      ctx.stroke();
    }
    ctx.restore();
    if (isNext && centre.depth > 240) {
      // Guide chevrons inside the target ring.
      ctx.save();
      ctx.translate(centre.x, centre.y);
      ctx.fillStyle = "rgba(255,246,227,0.9)";
      const cs = Math.min(20, centre.scale * 7);
      ctx.beginPath();
      ctx.moveTo(-cs, -cs * 0.5); ctx.lineTo(0, cs * 0.4); ctx.lineTo(cs, -cs * 0.5);
      ctx.lineTo(cs, cs * 0.1); ctx.lineTo(0, cs); ctx.lineTo(-cs, cs * 0.1);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // Pennant flags on the next ring.
    if (isNext) {
      for (const a of [Math.PI / 4, 3 * Math.PI / 4, 5 * Math.PI / 4, 7 * Math.PI / 4]) {
        const fx = ring.x + r.x * Math.cos(a) * ring.radius;
        const fz = ring.z + r.z * Math.cos(a) * ring.radius;
        const fy = ring.y + Math.sin(a) * ring.radius;
        const p = project(cam, fx, fy, fz);
        if (!p) continue;
        const fs = Math.max(5, Math.min(26, p.scale * 8));
        ctx.fillStyle = "#ff6b4a";
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + fs, p.y + fs * 0.32 + Math.sin(now * 0.01 + a * 3) * 2);
        ctx.lineTo(p.x, p.y + fs * 0.64);
        ctx.closePath(); ctx.fill();
      }
    }
  }
}

// Thermal columns: stacked translucent ellipses spiralling upward, a
// shimmer ring on the ground and two birds circling the lift — the classic
// soaring pilot's tell. Visited columns cool to a paler tint.
export function drawThermals(ctx, s, cam, now) {
  const sorted = [...s.course.thermals]
    .sort((a, b) => Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z));
  for (const t of sorted) {
    const dist = Math.hypot(t.x - cam.x, t.z - cam.z);
    if (dist > 3400) continue;
    const ground = Math.max(0, terrainHeight(s.route, t.x, t.z, s.course));
    const base = project(cam, t.x, ground, t.z);
    if (!base) continue;
    const top = project(cam, t.x, t.top, t.z);
    const warm = !t.visited;
    // Ground shimmer ring.
    ctx.save();
    ctx.strokeStyle = warm ? "rgba(255,205,120,0.55)" : "rgba(190,230,225,0.4)";
    ctx.lineWidth = Math.max(1.5, base.scale * 2.4);
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, t.radius * 0.82 * base.scale,
      t.radius * 0.82 * base.scale * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    // Rising spiral of ellipses.
    const levels = 7;
    for (let i = 0; i < levels; i++) {
      const phase = (i / levels + (now * 0.000055) % (1 / levels) * levels) % 1;
      const y = ground + 26 + phase * (t.top - ground - 40);
      const sway = Math.sin(now * 0.0011 + i * 1.7 + t.x * 0.01) * 14;
      const p = project(cam, t.x + sway, y, t.z);
      if (!p) continue;
      const rad = t.radius * (0.55 + phase * 0.4) * p.scale;
      if (rad < 4) continue;
      const alpha = (warm ? 0.34 : 0.2) * Math.sin(phase * Math.PI);
      ctx.save();
      ctx.strokeStyle = warm
        ? `rgba(255,214,140,${alpha})` : `rgba(170,225,220,${alpha})`;
      ctx.lineWidth = Math.max(1.6, p.scale * 3.2);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rad, rad * 0.3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // Circling birds near the top of the lift.
    if (top && dist < 1900) {
      ctx.save();
      ctx.strokeStyle = "rgba(40,34,44,0.85)";
      ctx.lineWidth = Math.max(1.4, top.scale * 1.6);
      ctx.lineCap = "round";
      for (let b = 0; b < 2; b++) {
        const a = now * 0.0009 + b * 2.6 + t.x * 0.02;
        const bx = t.x + Math.cos(a) * t.radius * 0.52;
        const bz = t.z + Math.sin(a) * t.radius * 0.52;
        const by = t.top - 34 - b * 26 + Math.sin(now * 0.004 + b) * 3;
        const p = project(cam, bx, by, bz);
        if (!p) continue;
        const wing = Math.max(4, Math.min(15, p.scale * 7));
        const flap = Math.sin(now * 0.012 + b * 2) * wing * 0.35;
        ctx.beginPath();
        ctx.moveTo(p.x - wing, p.y - flap);
        ctx.quadraticCurveTo(p.x - wing * 0.4, p.y + wing * 0.18, p.x, p.y);
        ctx.quadraticCurveTo(p.x + wing * 0.4, p.y + wing * 0.18, p.x + wing, p.y - flap);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

// Deterministic scatter: pine trees, junipers, red-roof or adobe houses,
// a lighthouse on the coast, rock spires in the canyon.
export function drawScatter(ctx, s, cam) {
  const cell = 260;
  const cx = Math.round(s.x / cell), cz = Math.round(s.z / cell);
  const items = [];
  for (let j = -7; j <= 7; j++) {
    for (let i = -7; i <= 7; i++) {
      const gx = cx + i, gz = cz + j;
      const roll = valueNoise(gx * 13.7, gz * 7.1, 1);
      if (roll < 0.24) continue;
      const x = gx * cell + valueNoise(gx, gz, 1) * 180;
      const z = gz * cell + valueNoise(gz, gx + 99, 1) * 180;
      const ground = terrainHeight(s.route, x, z, s.course);
      if (ground < 4) continue;
      const depth = Math.hypot(x - cam.x, z - cam.z);
      if (depth > 2400 || depth < 130) continue;
      const kind = roll > 0.93 && s.route.terrain === "coast" ? "lighthouse"
        : roll > 0.9 && s.route.terrain === "canyon" ? "spire"
        : roll > 0.8 ? "house" : "tree";
      items.push({ x, z, ground, depth, kind, seed: roll });
    }
  }
  items.sort((a, b) => b.depth - a.depth);
  for (const item of items) {
    const base = project(cam, item.x, item.ground, item.z);
    if (!base) continue;
    const sc = base.scale;
    if (item.kind === "tree" && s.route.terrain === "canyon") {
      // Juniper: gnarled trunk, round canopy blobs.
      const th = (19 + item.seed * 13) * sc;
      if (th < 3) continue;
      ctx.strokeStyle = "#6b4630";
      ctx.lineWidth = Math.max(1.2, th * 0.09);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.quadraticCurveTo(base.x + th * 0.14, base.y - th * 0.4, base.x, base.y - th * 0.62);
      ctx.stroke();
      ctx.fillStyle = "#46683c";
      for (const [ox, oy, rr] of [[-0.3, 0.68, 0.34], [0.28, 0.74, 0.3], [0, 0.92, 0.38]]) {
        ctx.beginPath();
        ctx.arc(base.x + ox * th, base.y - oy * th, rr * th, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(255,220,170,0.25)";
      ctx.beginPath();
      ctx.arc(base.x + th * 0.12, base.y - th * 0.98, th * 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === "tree") {
      const th = (23 + item.seed * 17) * sc;
      if (th < 3) continue;
      ctx.fillStyle = s.route.terrain === "night" ? "#17352c" : "#24513c";
      ctx.beginPath();
      ctx.moveTo(base.x, base.y - th);
      ctx.lineTo(base.x - th * 0.34, base.y);
      ctx.lineTo(base.x + th * 0.34, base.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      ctx.beginPath();
      ctx.moveTo(base.x, base.y - th);
      ctx.lineTo(base.x + th * 0.18, base.y - th * 0.45);
      ctx.lineTo(base.x, base.y - th * 0.45);
      ctx.closePath(); ctx.fill();
    } else if (item.kind === "spire") {
      // Hoodoo rock spire with strata bands and a cap stone.
      const th = (44 + item.seed * 30) * sc;
      if (th < 5) continue;
      const bands = ["#c8552f", "#eec39a", "#b8452c", "#e07a45"];
      for (let band = 0; band < 4; band++) {
        ctx.fillStyle = bands[band];
        const y1 = base.y - th * band / 4, y2 = base.y - th * (band + 1) / 4;
        const w1 = th * 0.17 * (1 - band * 0.16), w2 = th * 0.17 * (1 - (band + 1) * 0.16);
        ctx.beginPath();
        ctx.moveTo(base.x - w1, y1); ctx.lineTo(base.x + w1, y1);
        ctx.lineTo(base.x + w2, y2); ctx.lineTo(base.x - w2, y2);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = "#8f3a26";
      ctx.beginPath();
      ctx.ellipse(base.x, base.y - th, th * 0.13, th * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === "house") {
      const bw = 24 * sc, bh = 15 * sc;
      if (bw < 3) continue;
      const adobe = s.route.terrain === "canyon";
      ctx.fillStyle = adobe ? "#e3b98a" : "#f3e5c8";
      ctx.fillRect(base.x - bw / 2, base.y - bh, bw, bh);
      if (adobe) {
        // Flat adobe roof with viga beam ends.
        ctx.fillStyle = "#b87a4e";
        ctx.fillRect(base.x - bw * 0.56, base.y - bh - bw * 0.1, bw * 1.12, bw * 0.12);
        ctx.fillStyle = "#7a4a2c";
        for (let v = -2; v <= 2; v++) {
          ctx.fillRect(base.x + v * bw * 0.2 - bw * 0.03, base.y - bh + bw * 0.04, bw * 0.06, bw * 0.08);
        }
      } else {
        ctx.fillStyle = "#c75146";
        ctx.beginPath();
        ctx.moveTo(base.x - bw * 0.62, base.y - bh);
        ctx.lineTo(base.x, base.y - bh - bw * 0.42);
        ctx.lineTo(base.x + bw * 0.62, base.y - bh);
        ctx.closePath(); ctx.fill();
      }
      if (s.route.terrain === "night") {
        ctx.fillStyle = "#ffd97a";
        ctx.fillRect(base.x - bw * 0.28, base.y - bh * 0.62, bw * 0.18, bh * 0.3);
        ctx.fillRect(base.x + bw * 0.12, base.y - bh * 0.62, bw * 0.18, bh * 0.3);
      }
    } else {
      const th = 52 * sc;
      if (th < 6) continue;
      for (let band = 0; band < 4; band++) {
        ctx.fillStyle = band % 2 ? "#f8f4e3" : "#d64541";
        const y1 = base.y - th * band / 4, y2 = base.y - th * (band + 1) / 4;
        const w1 = th * 0.16 * (1 - band * 0.13), w2 = th * 0.16 * (1 - (band + 1) * 0.13);
        ctx.beginPath();
        ctx.moveTo(base.x - w1, y1); ctx.lineTo(base.x + w1, y1);
        ctx.lineTo(base.x + w2, y2); ctx.lineTo(base.x - w2, y2);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = "#ffd97a";
      ctx.beginPath(); ctx.arc(base.x, base.y - th - 3 * sc, Math.max(2, 4 * sc), 0, Math.PI * 2); ctx.fill();
    }
  }
}

export function makeClouds(route) {
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (valueNoise(i * 31, 3, 1) - 0.5) * 11000,
      z: (valueNoise(i * 57, 9, 1) - 0.5) * 11000,
      y: 250 + valueNoise(i * 13, 5, 1) * 320,
      size: 130 + valueNoise(i * 71, 2, 1) * 230,
      drift: 1.5 + valueNoise(i * 17, 8, 1) * 2.5,
    });
  }
  return clouds;
}

export function drawClouds(ctx, s, cam, clouds, dt) {
  const sorted = clouds
    .map((c) => ({ c, depth: Math.hypot(c.x - cam.x, c.z - cam.z) }))
    .sort((a, b) => b.depth - a.depth);
  for (const { c } of sorted) {
    c.x += c.drift * dt;
    if (c.x - s.x > 6000) c.x -= 12000;
    if (c.x - s.x < -6000) c.x += 12000;
    if (c.z - s.z > 6000) c.z -= 12000;
    if (c.z - s.z < -6000) c.z += 12000;
    const p = project(cam, c.x, c.y, c.z);
    if (!p || p.depth > 6500 || p.depth < 300) continue;
    if (p.y > cam.horizon * 1.85 && p.depth < 900) continue;
    const wdt = Math.min(340, c.size * p.scale);
    if (wdt < 8) continue;
    const alpha = Math.min(0.62, Math.max(0.1, 1.15 - p.depth / 5200))
      * Math.min(1, p.depth / 950);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = s.route.terrain === "night" ? "#aab6e8"
      : s.route.terrain === "mountain" ? "#ffc4a3"
      : s.route.terrain === "canyon" ? "#ffd9c4" : "#ffffff";
    for (const [ox, oy, rr] of [[-0.42, 0.08, 0.34], [-0.14, -0.1, 0.44], [0.18, -0.06, 0.4], [0.46, 0.1, 0.3]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * wdt, p.y + oy * wdt * 0.4, rr * wdt, rr * wdt * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// Particles: contrails, ring bursts, thermal lift motes, landing dust,
// crash smoke.
export function spawnParticles(list, kind, x, y, z, count, spread = 1) {
  for (let i = 0; i < count; i++) {
    list.push({
      kind, x, y, z,
      vx: (Math.random() - 0.5) * 16 * spread,
      vy: kind === "lift"
        ? 9 + Math.random() * 9
        : (Math.random() - 0.5) * 12 * spread + (kind === "smoke" ? 7 : 0),
      vz: (Math.random() - 0.5) * 16 * spread,
      age: 0,
      life: kind === "trail" ? 1.5 : kind === "smoke" ? 2.6 : kind === "lift" ? 1.6 : 1.1,
      size: kind === "trail" ? 2.6 : 3.4 + Math.random() * 3,
    });
  }
}

export function drawParticles(ctx, cam, list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.age += dt;
    if (p.age > p.life) { list.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    const proj = project(cam, p.x, p.y, p.z);
    if (!proj) continue;
    const t = p.age / p.life;
    const rad = Math.min(17, Math.max(1.2, p.size * proj.scale * (p.kind === "smoke" || p.kind === "trail" ? 1 + t * 3.2 : 1)));
    ctx.save();
    ctx.globalAlpha = (1 - t) * (p.kind === "trail" ? 0.4 : 0.9);
    ctx.fillStyle = p.kind === "gold" ? "#ffcf6e"
      : p.kind === "lift" ? "#ffe9b8"
      : p.kind === "smoke" ? "#4a4a52"
      : p.kind === "dust" ? "#d9c39a"
      : p.kind === "fire" ? "#ff7a45" : "#ffffff";
    ctx.beginPath(); ctx.arc(proj.x, proj.y, rad, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

// The biplane sprite: banks, pitches, bobs and shakes; shadow on the ground.
// In a thermal it gets a warm rim glow so the lift reads at a glance.
export function drawPlane(ctx, s, cam, img, w, h, now) {
  const ground = terrainHeight(s.route, s.x, s.z, s.course);
  const shadow = project(cam, s.x, Math.max(ground, 0) + 1, s.z);
  if (shadow && s.y - ground < 420) {
    const a = Math.max(0, 0.42 - (s.y - ground) / 1100);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = "#10222e";
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, Math.max(8, shadow.scale * 15),
      Math.max(3, shadow.scale * 4.4), -s.bank * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const bob = Math.sin(now * 0.0021) * 4 - (s.inThermal ? Math.sin(now * 0.006) * 3 : 0);
  const shakeX = s.shake > 0 ? (Math.random() - 0.5) * 13 * s.shake : 0;
  const shakeY = s.shake > 0 ? (Math.random() - 0.5) * 11 * s.shake : 0;
  const px = w / 2 + shakeX;
  const py = h * 0.565 + bob - s.pitch * 120 + shakeY;
  const pw = 418;
  const ph = pw * (img.naturalHeight / img.naturalWidth || 0.54);
  if (s.inThermal) {
    const glow = ctx.createRadialGradient(px, py, 30, px, py, pw * 0.62);
    glow.addColorStop(0, "rgba(255,205,120,0.34)");
    glow.addColorStop(1, "rgba(255,205,120,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(px - pw * 0.62, py - pw * 0.62, pw * 1.24, pw * 1.24);
  }
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(s.bank * 0.92);
  ctx.shadowColor = "rgba(10,25,35,0.45)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 14;
  if (img.complete && img.naturalWidth) ctx.drawImage(img, -pw / 2, -ph / 2, pw, ph);
  ctx.restore();
  return { x: px, y: py, w: pw, h: ph };
}

export function drawSpeedLines(ctx, s, w, h, now) {
  if (s.speed < 58) return;
  const strength = Math.min(1, (s.speed - 58) / 20);
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${0.24 * strength})`;
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  for (let i = 0; i < 14; i++) {
    const seed = valueNoise(i * 43, Math.floor(now / 90), 1);
    const angle = seed * Math.PI * 2;
    const rad = 300 + seed * 260;
    const x = w / 2 + Math.cos(angle) * rad;
    const y = h * 0.46 + Math.sin(angle) * rad * 0.62;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * 54 * strength, y + Math.sin(angle) * 34 * strength);
    ctx.stroke();
  }
  ctx.restore();
}

export function bearingTo(s, point) {
  return angleWrap(Math.atan2(point.x - s.x, -(point.z - s.z)) - s.heading);
}
