// Skyhook Courier — canvas HUD: compass ribbon, objective card, route
// minimap, instrument dashboard, approach cue, warnings, floating text.
// Everything is drawn from the flight state object each frame; the only
// styling language is deep translucent panels with gold accents.

const PANEL = "rgba(11, 17, 29, 0.74)";
const PANEL_EDGE = "rgba(255, 207, 110, 0.38)";
const INK = "#f6efdc";
const MUTED = "#aebbd2";
const GOLD = "#ffcf6e";
const TEAL = "#7de8d8";
const GREEN = "#8fe3a8";
const RED = "#ff8a70";
const FONT = "system-ui, 'Segoe UI', sans-serif";

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, r = 14) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function label(ctx, text, x, y, size = 11, color = MUTED, align = "left") {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
}

function value(ctx, text, x, y, size = 22, color = INK, align = "center") {
  ctx.fillStyle = color;
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const headingDeg = (s) => ((s.heading * 180 / Math.PI) % 360 + 360) % 360;
const knots = (ms) => Math.round(ms * 1.944);

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const r = Math.floor(sec % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
}

// ---------------------------------------------------------------- top bar
// Altitude readout left, airspeed right, scrolling compass ribbon between.
export function drawTopHud(ctx, s, W) {
  const w = 560, h = 78, x = W / 2 - w / 2, y = 14;
  panel(ctx, x, y, w, h, 16);

  // Altitude block
  label(ctx, "ALTITUDE", x + 22, y + 20, 10);
  value(ctx, `${Math.max(0, Math.round(s.y))}`, x + 22, y + 47, 27, INK, "left");
  label(ctx, "m", x + 22 + ctx.measureText(`${Math.max(0, Math.round(s.y))}`).width + 34,
        y + 52, 12, MUTED);
  const vsArrow = s.vy > 0.6 ? "▲" : s.vy < -0.6 ? "▼" : "●";
  label(ctx, `${vsArrow} ${Math.abs(s.vy).toFixed(1)} m/s`, x + 22, y + 68, 11,
        s.vy >= 0 ? TEAL : RED);

  // Airspeed block (stall band turns the number red)
  const kt = knots(s.speed);
  label(ctx, "AIRSPEED", x + w - 22, y + 20, 10, MUTED, "right");
  value(ctx, `${kt}`, x + w - 52, y + 47, 27, s.stall ? RED : INK, "right");
  label(ctx, "kt", x + w - 22, y + 52, 12, MUTED, "right");
  label(ctx, s.stall ? "STALL!" : `${Math.round(s.speed * 3.6)} km/h`,
        x + w - 22, y + 68, 11, s.stall ? RED : MUTED, "right");

  // Compass ribbon: ticks every 15°, cardinals named, gold lubber line.
  const cx = W / 2, ribbonW = 300, top = y + 12;
  const hdg = headingDeg(s);
  ctx.save();
  roundRect(ctx, cx - ribbonW / 2, top, ribbonW, 40, 8);
  ctx.clip();
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  ctx.fillRect(cx - ribbonW / 2, top, ribbonW, 40);
  const pxPerDeg = ribbonW / 90;               // 90° visible across ribbon
  const names = { 0: "N", 45: "NE", 90: "E", 135: "SE",
                  180: "S", 225: "SW", 270: "W", 315: "NW" };
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const offset = ((deg - hdg + 540) % 360) - 180;
    const tx = cx + offset * pxPerDeg;
    if (tx < cx - ribbonW / 2 || tx > cx + ribbonW / 2) continue;
    const major = deg % 45 === 0, mid = deg % 15 === 0;
    ctx.strokeStyle = major ? GOLD : "rgba(246,239,220,0.55)";
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, top + 4);
    ctx.lineTo(tx, top + (major ? 16 : mid ? 12 : 8));
    ctx.stroke();
    if (major) label(ctx, names[deg], tx, top + 27, 13, GOLD, "center");
    else if (mid) label(ctx, `${Math.round(deg / 10)}`, tx, top + 27, 10, MUTED, "center");
  }
  ctx.restore();
  ctx.fillStyle = GOLD;                        // lubber triangle
  ctx.beginPath();
  ctx.moveTo(cx - 6, top - 1);
  ctx.lineTo(cx + 6, top - 1);
  ctx.lineTo(cx, top + 8);
  ctx.closePath();
  ctx.fill();
  value(ctx, `${String(Math.round(hdg) % 360).padStart(3, "0")}°`, cx, y + 66, 16, GOLD);
}

// ---------------------------------------------------------- objective card
export function drawObjectiveCard(ctx, s, now) {
  const x = 16, y = 14, w = 252, h = 168;
  panel(ctx, x, y, w, h, 16);
  ctx.fillStyle = GOLD;
  roundRect(ctx, x, y, 5, h, 2);
  ctx.fill();

  label(ctx, s.route.name.toUpperCase(), x + 18, y + 22, 15, INK);
  label(ctx, `${s.difficulty.name} · wind ${Math.round(s.windNow)} m/s`,
        x + 18, y + 42, 11);

  const rings = s.course.rings;
  const hit = rings.filter((r) => r.state === "hit").length;
  let objective;
  if (s.phase === "rings") {
    objective = `Ring ${Math.min(s.ringIndex + 1, rings.length)} of ${rings.length}` +
      (s.ringDist > 0 ? ` · ${Math.round(s.ringDist)} m` : "");
  } else if (s.phase === "final") {
    objective = "Land on the runway";
  } else if (s.phase === "landed") {
    objective = "Delivered — nice flying";
  } else {
    objective = "Route abandoned";
  }
  const pulse = s.phase === "final" ? 0.75 + 0.25 * Math.sin(now * 0.006) : 1;
  ctx.globalAlpha = pulse;
  label(ctx, objective, x + 18, y + 66, 14, TEAL);
  ctx.globalAlpha = 1;

  // Ring pips: filled gold = hit, hollow = pending, crossed = missed/clipped.
  const pipY = y + 92, gap = Math.min(24, (w - 36) / Math.max(1, rings.length));
  rings.forEach((r, i) => {
    const px = x + 26 + i * gap;
    ctx.beginPath();
    ctx.arc(px, pipY, 7, 0, Math.PI * 2);
    if (r.state === "hit") { ctx.fillStyle = GOLD; ctx.fill(); }
    else if (r.state === "pending") {
      ctx.strokeStyle = i === s.ringIndex ? TEAL : MUTED;
      ctx.lineWidth = i === s.ringIndex ? 2.4 : 1.4;
      ctx.stroke();
    } else {
      ctx.strokeStyle = RED; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px - 4, pipY - 4); ctx.lineTo(px + 4, pipY + 4);
      ctx.moveTo(px + 4, pipY - 4); ctx.lineTo(px - 4, pipY + 4);
      ctx.stroke();
    }
  });

  label(ctx, "SCORE", x + 18, y + 122, 10);
  value(ctx, Math.round(s.score).toLocaleString(), x + 18, y + 144, 24, GOLD, "left");
  if (s.combo >= 2) {
    label(ctx, `×${s.combo} streak`, x + w - 16, y + 144, 14, "#ffb84d", "right");
  }
  const overPar = s.time > s.route.par;
  label(ctx, `${fmtTime(s.time)} / par ${fmtTime(s.route.par)}`,
        x + w - 16, y + 122, 11, overPar ? RED : MUTED, "right");
}

// ---------------------------------------------------------------- minimap
// North-up route plot fitted to the course bounds.
export function drawMinimap(ctx, s, W) {
  const size = 196, x = W - size - 16, y = 14;
  panel(ctx, x, y, size, size + 30, 16);
  label(ctx, "ROUTE", x + 14, y + 16, 10);
  label(ctx, "N ↑", x + size - 14, y + 16, 11, GOLD, "right");

  const pts = s.course.points;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const grow = (px, pz) => {
    minX = Math.min(minX, px); maxX = Math.max(maxX, px);
    minZ = Math.min(minZ, pz); maxZ = Math.max(maxZ, pz);
  };
  pts.forEach((p) => grow(p.x, p.z));
  s.course.thermals.forEach((t) => grow(t.x, t.z));
  grow(s.x, s.z);
  const pad = 260;
  minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
  const scale = Math.min((size - 24) / (maxX - minX), (size - 24) / (maxZ - minZ));
  const ox = x + size / 2 - ((minX + maxX) / 2) * scale;
  const oy = y + 30 + size / 2 - ((minZ + maxZ) / 2) * scale;
  const mx = (wx) => ox + wx * scale;
  const my = (wz) => oy + wz * scale;   // -z is north, drawn up

  ctx.save();
  roundRect(ctx, x + 6, y + 28, size - 12, size - 6, 10);
  ctx.clip();
  ctx.fillStyle = "rgba(125, 232, 216, 0.05)";
  ctx.fillRect(x + 6, y + 28, size - 12, size - 6);

  // Planned route line.
  ctx.strokeStyle = "rgba(246, 239, 220, 0.4)";
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(mx(p.x), my(p.z)) : ctx.moveTo(mx(p.x), my(p.z)));
  ctx.stroke();
  ctx.setLineDash([]);

  // Thermals: warm spiral dots, dim once visited.
  for (const t of s.course.thermals) {
    ctx.beginPath();
    ctx.arc(mx(t.x), my(t.z), Math.max(4, t.radius * scale), 0, Math.PI * 2);
    ctx.fillStyle = t.visited ? "rgba(255,184,77,0.10)" : "rgba(255,184,77,0.22)";
    ctx.fill();
    ctx.strokeStyle = t.visited ? "rgba(255,184,77,0.35)" : "#ffb84d";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    label(ctx, "≋", mx(t.x), my(t.z), 11, "#ffb84d", "center");
  }

  // Rings coloured by state; the active one gets a halo.
  s.course.rings.forEach((r, i) => {
    const rx = mx(r.x), ry = my(r.z);
    if (i === s.ringIndex && s.phase === "rings") {
      ctx.beginPath();
      ctx.arc(rx, ry, 10, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(125,232,216,0.7)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(rx, ry, 5, 0, Math.PI * 2);
    ctx.fillStyle = r.state === "hit" ? GOLD
      : r.state === "pending" ? TEAL : RED;
    ctx.fill();
    ctx.strokeStyle = "rgba(11,17,29,0.8)";
    ctx.lineWidth = 1;
    ctx.stroke();
  });

  // Runway strip, oriented along its heading.
  const rw = s.course.runway;
  const fx = Math.sin(rw.heading), fz = -Math.cos(rw.heading);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(mx(rw.x - fx * rw.length / 2), my(rw.z - fz * rw.length / 2));
  ctx.lineTo(mx(rw.x + fx * rw.length / 2), my(rw.z + fz * rw.length / 2));
  ctx.stroke();
  ctx.lineCap = "butt";

  // The mail plane: gold dart pointing along its heading.
  const px = mx(s.x), py = my(s.z);
  const ang = Math.atan2(-Math.cos(s.heading), Math.sin(s.heading));
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(ang);
  ctx.fillStyle = GOLD;
  ctx.strokeStyle = "rgba(11,17,29,0.9)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(9, 0); ctx.lineTo(-6, 5.5); ctx.lineTo(-3, 0); ctx.lineTo(-6, -5.5);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
}

// -------------------------------------------------------------- dashboard
function gaugeFace(ctx, cx, cy, r, title) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.045)";
  ctx.fill();
  ctx.strokeStyle = "rgba(246,239,220,0.28)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  label(ctx, title, cx, cy + r + 13, 10, MUTED, "center");
}

// Dial sweep: value in [lo,hi] maps to -225°..45° (270° of travel).
function dialAngle(v, lo, hi) {
  return (-225 + 270 * clamp((v - lo) / (hi - lo), 0, 1)) * Math.PI / 180;
}

function needle(ctx, cx, cy, r, angle, color = GOLD) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * r * 0.18, cy - Math.sin(angle) * r * 0.18);
  ctx.lineTo(cx + Math.cos(angle) * r * 0.82, cy + Math.sin(angle) * r * 0.82);
  ctx.stroke();
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
}

function dialTicks(ctx, cx, cy, r, lo, hi, step, fmt, dangerFrom = null) {
  for (let v = lo; v <= hi + 0.001; v += step) {
    const a = dialAngle(v, lo, hi);
    const danger = dangerFrom !== null && v >= dangerFrom;
    ctx.strokeStyle = danger ? RED : "rgba(246,239,220,0.6)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86);
    ctx.lineTo(cx + Math.cos(a) * r * 0.97, cy + Math.sin(a) * r * 0.97);
    ctx.stroke();
    label(ctx, fmt(v), cx + Math.cos(a) * r * 0.66, cy + Math.sin(a) * r * 0.66,
          10, danger ? RED : MUTED, "center");
  }
}

function attitudeBall(ctx, s, cx, cy, r) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-s.bank);
  const pitchPx = clamp(s.pitch, -0.7, 0.7) * r * 1.15;
  ctx.fillStyle = "#3d7ea6";                       // sky half
  ctx.fillRect(-r * 1.5, -r * 1.5 + pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = "#8a5a33";                       // ground half
  ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.5);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 1.5, pitchPx); ctx.lineTo(r * 1.5, pitchPx);
  ctx.stroke();
  ctx.strokeStyle = "rgba(246,239,220,0.65)";
  ctx.lineWidth = 1.2;
  for (const deg of [-20, -10, 10, 20]) {          // pitch ladder
    const yy = pitchPx - deg * r / 45;
    const half = deg % 20 === 0 ? r * 0.34 : r * 0.2;
    ctx.beginPath();
    ctx.moveTo(-half, yy); ctx.lineTo(half, yy);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol + bank pointer stay upright.
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy); ctx.lineTo(cx - r * 0.16, cy);
  ctx.moveTo(cx + r * 0.16, cy); ctx.lineTo(cx + r * 0.55, cy);
  ctx.stroke();
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
  ctx.fillStyle = GOLD;
  ctx.fill();
  gaugeFace(ctx, cx, cy, r, "ATTITUDE");
}

function bar(ctx, x, y, w, frac, color, title, text) {
  label(ctx, title, x, y - 9, 10);
  label(ctx, text, x + w, y - 9, 11, INK, "right");
  roundRect(ctx, x, y, w, 9, 4.5);
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  ctx.fill();
  const f = clamp(frac, 0, 1);
  if (f > 0.015) {
    roundRect(ctx, x, y, w * f, 9, 4.5);
    ctx.fillStyle = color;
    ctx.fill();
  }
}

export function drawDashboard(ctx, s, W, H) {
  const w = 780, h = 148, x = W / 2 - w / 2, y = H - h - 14;
  panel(ctx, x, y, w, h, 18);
  const cy = y + 64, r = 46;

  // Airspeed dial with red stall arc at the low end.
  const asx = x + 78;
  gaugeFace(ctx, asx, cy, r, "AIRSPEED kt");
  ctx.strokeStyle = RED;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(asx, cy, r * 0.92, dialAngle(0, 0, 160), dialAngle(52, 0, 160));
  ctx.stroke();
  dialTicks(ctx, asx, cy, r, 0, 160, 40, (v) => `${v}`);
  needle(ctx, asx, cy, r, dialAngle(knots(s.speed), 0, 160), s.stall ? RED : GOLD);

  attitudeBall(ctx, s, x + 196, cy, r);

  // Altimeter: one sweep per 1000 m, digital window underneath.
  const alx = x + 314;
  gaugeFace(ctx, alx, cy, r, "ALTIMETER m");
  dialTicks(ctx, alx, cy, r, 0, 1000, 200, (v) => `${v / 100}`);
  needle(ctx, alx, cy, r, dialAngle(((s.y % 1000) + 1000) % 1000, 0, 1000));
  value(ctx, `${Math.max(0, Math.round(s.y))}`, alx, cy + 24, 14, TEAL);

  // Vertical speed: needle centred at zero, ±15 m/s full scale.
  const vsx = x + 432;
  gaugeFace(ctx, vsx, cy, r, "CLIMB m/s");
  for (const v of [-15, -10, -5, 0, 5, 10, 15]) {
    const a = (-90 + v * 8) * Math.PI / 180;
    ctx.strokeStyle = v === 0 ? GOLD : "rgba(246,239,220,0.6)";
    ctx.lineWidth = v === 0 ? 2.2 : 1.4;
    ctx.beginPath();
    ctx.moveTo(vsx + Math.cos(a) * r * 0.85, cy + Math.sin(a) * r * 0.85);
    ctx.lineTo(vsx + Math.cos(a) * r * 0.97, cy + Math.sin(a) * r * 0.97);
    ctx.stroke();
    if (v % 10 === 0 || v === 0) {
      label(ctx, v > 0 ? `+${v}` : `${v}`,
            vsx + Math.cos(a) * r * 0.64, cy + Math.sin(a) * r * 0.64,
            10, MUTED, "center");
    }
  }
  needle(ctx, vsx, cy, r,
         (-90 + clamp(s.vy, -15, 15) * 8) * Math.PI / 180,
         s.inThermal ? "#ffb84d" : TEAL);

  // Right stack: throttle, fuel, hull, thermal lift.
  const bx = x + 512, bw = w - 512 - 26;
  bar(ctx, bx, y + 26, bw, s.throttle, GOLD, "THROTTLE",
      `${Math.round(s.throttle * 100)}%`);
  const fuelFrac = s.fuel / Math.max(1, s.route.fuel);
  bar(ctx, bx, y + 58, bw, fuelFrac,
      fuelFrac < 0.22 ? RED : TEAL, "FUEL", `${Math.max(0, Math.round(s.fuel))}`);
  bar(ctx, bx, y + 90, bw, s.hull / 100,
      s.hull < 35 ? RED : GREEN, "HULL", `${Math.max(0, Math.round(s.hull))}%`);
  const lift = clamp(s.thermalLift || 0, 0, 12);
  bar(ctx, bx, y + 122, bw, lift / 12,
      s.inThermal ? "#ffb84d" : "rgba(255,184,77,0.45)", "THERMAL LIFT",
      s.inThermal ? `+${lift.toFixed(1)} m/s` : "—");
}

// ------------------------------------------------------------ approach cue
// A small reticle under the compass: the dot is where the next ring sits
// relative to the nose (sideways + height), gold when centred in the gate.
export function drawApproachCue(ctx, s, W) {
  if (s.phase !== "rings" && s.phase !== "final") return;
  const ring = s.course.rings[s.ringIndex];
  const cx = W / 2, cy = 138;

  let dx = 0, dy = 0, dist = 0, title = "";
  if (s.phase === "rings" && ring) {
    dx = s.ringLateral || 0;
    dy = s.y - ring.y;
    dist = s.ringDist || 0;
    title = `NEXT RING ${Math.round(dist)} m`;
  } else {
    const rw = s.course.runway;
    dist = Math.hypot(s.x - rw.x, s.z - rw.z);
    dy = s.y - rw.alt;
    title = `RUNWAY ${Math.round(dist)} m · ${Math.round(dy)} m above`;
  }

  const w = 240, h = 64, x = cx - w / 2, y = cy - h / 2;
  panel(ctx, x, y, w, h, 14);
  label(ctx, title, cx, y + 14, 11, MUTED, "center");

  // Alignment track: dot clamped to ±90 m of offset.
  const trackY = y + 38, half = 92;
  ctx.strokeStyle = "rgba(246,239,220,0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - half, trackY); ctx.lineTo(cx + half, trackY);
  ctx.stroke();
  const gateHalf = ring ? clamp(ring.radius, 18, 60) / 90 * half : 14;
  roundRect(ctx, cx - gateHalf, trackY - 9, gateHalf * 2, 18, 6);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  const dotX = cx + clamp(dx, -90, 90) / 90 * half;
  const dotY = trackY + clamp(dy, -60, 60) / 60 * 10;
  const centred = Math.abs(dx) < (ring ? ring.radius * 0.45 : 20) &&
                  Math.abs(dy) < (ring ? ring.radius * 0.45 : 25);
  ctx.beginPath();
  ctx.arc(dotX, dotY, 6, 0, Math.PI * 2);
  ctx.fillStyle = centred ? GREEN : TEAL;
  ctx.fill();
  ctx.strokeStyle = "rgba(11,17,29,0.85)";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  if (s.phase === "rings" && s.ringClosure > 1) {
    label(ctx, `closing ${Math.round(s.ringClosure)} m/s`, cx, y + h - 8,
          10, MUTED, "center");
  } else if (s.phase === "rings") {
    label(ctx, dy > 12 ? "descend to the ring" : dy < -12 ? "climb to the ring"
          : "level with the ring", cx, y + h - 8, 10, MUTED, "center");
  }
}

// ---------------------------------------------------------------- warnings
export function drawWarnings(ctx, s, W, H, now) {
  const warnings = [];
  if (s.warning && s.warningTimer > 0) warnings.push(s.warning);
  if (s.fuel > 0 && s.fuel / Math.max(1, s.route.fuel) < 0.18 &&
      s.phase !== "landed") warnings.push("LOW FUEL — thermals are free lift");
  if (s.hull > 0 && s.hull < 32 && s.phase !== "landed") {
    warnings.push("HULL CRITICAL — one more clip ends the route");
  }
  if (!warnings.length) return;

  const blink = Math.floor(now / 380) % 2 === 0;
  warnings.slice(0, 2).forEach((text, i) => {
    ctx.font = `800 19px ${FONT}`;
    const tw = ctx.measureText(text).width;
    const w = tw + 64, h = 42, x = W / 2 - w / 2, y = 196 + i * 50;
    roundRect(ctx, x, y, w, h, 12);
    ctx.fillStyle = blink ? "rgba(120, 26, 16, 0.82)" : "rgba(80, 18, 12, 0.82)";
    ctx.fill();
    ctx.strokeStyle = blink ? RED : "rgba(255,138,112,0.5)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    label(ctx, "⚠", x + 26, y + h / 2 + 1, 19, GOLD, "center");
    value(ctx, text, W / 2 + 12, y + h / 2 + 1, 19, "#ffe9e2");
  });
}

// ------------------------------------------------------------ floating text
export function drawFloatingTexts(ctx, floating, W, H) {
  floating.forEach((t, i) => {
    const k = clamp(t.age / Math.max(0.01, t.life), 0, 1);
    const rise = k * 64;
    const alpha = k < 0.12 ? k / 0.12 : 1 - Math.max(0, (k - 0.55) / 0.45);
    const pop = 1 + 0.18 * Math.max(0, 1 - t.age * 5);
    const x = W / 2 + (t.dx || 0);
    const y = H * 0.36 - rise + i * 6;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.font = `900 ${Math.round(t.size * pop)}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(11,17,29,0.78)";
    ctx.strokeText(t.text, x, y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, x, y);
    ctx.restore();
  });
}
