// Cockpit instruments and HUD: compass tape, altitude / speed / heading
// readouts, attitude ball, dials, throttle, fuel, thermal-lift gauge,
// wind-vector arrow, ring-approach cue, minimap and warnings.
import { compassDeg, objectivePoint, angleWrap } from "./flight.js";

const INK = "#1d2733";
const CREAM = "#fff6e3";
const GOLD = "#ffb84d";
const TEAL = "#2ec4b6";

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.72) {
  ctx.save();
  ctx.fillStyle = `rgba(18,28,38,${alpha})`;
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,246,227,0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function label(ctx, text, x, y, size = 13, color = "rgba(255,246,227,0.75)", align = "center") {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
  ctx.restore();
}

function bigValue(ctx, text, x, y, size = 30, color = CREAM) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `800 ${size}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
  ctx.restore();
}

// Top strip: ALT / SPD / HDG with a scrolling compass tape between them.
export function drawTopHud(ctx, s, w) {
  const altFt = Math.round(s.y * 3.281);
  const spdKt = Math.round(s.speed * 1.944);
  const hdg = Math.round(compassDeg(s.heading)) % 360;
  panel(ctx, w / 2 - 330, 14, 660, 88);
  label(ctx, "ALTITUDE", w / 2 - 258, 34);
  bigValue(ctx, `${altFt.toLocaleString()} ft`, w / 2 - 258, 64, 27);
  label(ctx, "AIRSPEED", w / 2 + 258, 34);
  bigValue(ctx, `${spdKt} kt`, w / 2 + 258, 64, 27, s.stall ? "#ff7a66" : CREAM);

  // Compass tape.
  const cx = w / 2, cy = 51, tapeW = 300;
  ctx.save();
  roundRect(ctx, cx - tapeW / 2, 24, tapeW, 54, 10);
  ctx.clip();
  ctx.fillStyle = "rgba(255,246,227,0.08)";
  ctx.fillRect(cx - tapeW / 2, 24, tapeW, 54);
  const pxPerDeg = 3.1;
  const exactHdg = compassDeg(s.heading);
  for (let deg = Math.floor((exactHdg - 70) / 5) * 5; deg <= exactHdg + 70; deg += 5) {
    const wrapped = ((deg % 360) + 360) % 360;
    const x = cx + (deg - exactHdg) * pxPerDeg;
    const major = wrapped % 30 === 0;
    ctx.strokeStyle = major ? CREAM : "rgba(255,246,227,0.45)";
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, 62);
    ctx.lineTo(x, major ? 48 : 55);
    ctx.stroke();
    if (major) {
      const name = { 0: "N", 90: "E", 180: "S", 270: "W" }[wrapped] || String(wrapped / 10).padStart(2, "0");
      label(ctx, name, x, 38, 14, wrapped === 0 ? GOLD : CREAM);
    }
  }
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(cx - 7, 20); ctx.lineTo(cx + 7, 20); ctx.lineTo(cx, 31); ctx.closePath();
  ctx.fill();
  label(ctx, `HEADING ${String(hdg).padStart(3, "0")}°`, cx, 90, 14, GOLD);
  void cy;
}

// Left card: objective, score, combo, timer, wind vector, thermal state.
export function drawObjectiveCard(ctx, s, now) {
  panel(ctx, 16, 14, 248, 176);
  const obj = objectivePoint(s);
  const dist = Math.round(Math.hypot(obj.x - s.x, obj.z - s.z));
  label(ctx, s.route.name.toUpperCase(), 34, 36, 13, GOLD, "left");
  label(ctx, obj.label, 34, 60, 21, CREAM, "left");
  label(ctx, `${dist.toLocaleString()} m ahead`, 34, 84, 14, "rgba(255,246,227,0.8)", "left");
  const hit = s.course.rings.filter((r) => r.state === "hit").length;
  label(ctx, `Rings ${hit}/${s.course.rings.length}`, 34, 108, 14, TEAL, "left");
  const mm = String(Math.floor(s.time / 60));
  const ss = String(Math.floor(s.time % 60)).padStart(2, "0");
  label(ctx, `Time ${mm}:${ss}  ·  par ${Math.floor(s.route.par / 60)}:${String(s.route.par % 60).padStart(2, "0")}`,
    34, 130, 13, "rgba(255,246,227,0.75)", "left");

  // Wind vector: arrow shows where the wind pushes you relative to the
  // nose (up = tailwind), length scaled by current gusty strength.
  const wx = 52, wy = 162;
  ctx.save();
  ctx.beginPath(); ctx.arc(wx, wy, 17, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,246,227,0.1)"; ctx.fill();
  ctx.strokeStyle = "rgba(255,246,227,0.4)"; ctx.lineWidth = 1.2; ctx.stroke();
  // Nose marker at the top of the dial.
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(wx - 4, wy - 17); ctx.lineTo(wx + 4, wy - 17); ctx.lineTo(wx, wy - 11);
  ctx.closePath(); ctx.fill();
  const pushDeg = (s.route.windDir + 180) % 360;
  const rel = angleWrap((pushDeg - compassDeg(s.heading)) * Math.PI / 180);
  const len = 5 + Math.min(11, s.windNow * 0.85);
  const ax = wx + Math.sin(rel) * len, ay = wy - Math.cos(rel) * len;
  ctx.strokeStyle = "#9be8dd"; ctx.lineWidth = 2.6; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(ax, ay); ctx.stroke();
  ctx.fillStyle = "#9be8dd";
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(rel);
  ctx.beginPath();
  ctx.moveTo(0, -6); ctx.lineTo(4, 2); ctx.lineTo(-4, 2); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  label(ctx, `Wind ${s.route.windDir}° · ${Math.round(s.windNow * 1.944)} kt`,
    78, 162, 13, "rgba(255,246,227,0.85)", "left");

  panel(ctx, 16, 200, 248, 74);
  label(ctx, "SCORE", 34, 220, 12, "rgba(255,246,227,0.7)", "left");
  bigValue(ctx, s.score.toLocaleString(), 108, 250, 30);
  if (s.combo > 1) {
    const pulse = 1 + Math.sin(now * 0.012) * 0.08;
    ctx.save();
    ctx.translate(218, 244);
    ctx.scale(pulse, pulse);
    bigValue(ctx, `×${s.combo}`, 0, 0, 26, GOLD);
    ctx.restore();
    label(ctx, "COMBO", 218, 220, 11, GOLD);
    ctx.fillStyle = "rgba(255,184,77,0.85)";
    ctx.fillRect(188, 262, 60 * Math.max(0, s.comboTimer / 14), 4);
  }
}

// Right minimap: course line, rings, thermals, runway and the plane.
export function drawMinimap(ctx, s, w) {
  const mw = 196, mh = 196, x0 = w - mw - 16, y0 = 14;
  panel(ctx, x0, y0, mw, mh, 0.66);
  const pts = s.course.points;
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  const pad = 500;
  minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
  const scale = Math.min((mw - 24) / (maxX - minX), (mh - 40) / (maxZ - minZ));
  const ox = x0 + mw / 2 - (minX + maxX) / 2 * scale;
  const oy = y0 + mh / 2 + 8 - (minZ + maxZ) / 2 * scale;
  const px = (x) => ox + x * scale;
  const pz = (z) => oy + z * scale;
  ctx.save();
  ctx.strokeStyle = "rgba(255,246,227,0.4)";
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  pts.forEach((p, i) => i === 0 ? ctx.moveTo(px(p.x), pz(p.z)) : ctx.lineTo(px(p.x), pz(p.z)));
  ctx.stroke();
  ctx.setLineDash([]);
  // Thermals as warm spiral dots.
  for (const t of s.course.thermals) {
    ctx.beginPath();
    ctx.arc(px(t.x), pz(t.z), 6, 0, Math.PI * 2);
    ctx.strokeStyle = t.visited ? "rgba(155,232,221,0.75)" : GOLD;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px(t.x), pz(t.z), 2.2, 0, Math.PI * 2);
    ctx.fillStyle = t.visited ? "rgba(155,232,221,0.75)" : GOLD;
    ctx.fill();
  }
  s.course.rings.forEach((ring, i) => {
    ctx.beginPath();
    ctx.arc(px(ring.x), pz(ring.z), i === s.ringIndex ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = ring.state === "hit" ? TEAL
      : ring.state === "pending" ? (i === s.ringIndex ? GOLD : "rgba(255,246,227,0.85)")
      : "#ff7a66";
    ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
  });
  const rw = s.course.runway;
  ctx.save();
  ctx.translate(px(rw.x), pz(rw.z));
  ctx.rotate(rw.heading);
  ctx.fillStyle = CREAM;
  ctx.fillRect(-3, -13, 6, 26);
  ctx.fillStyle = INK;
  ctx.fillRect(-1, -13, 2, 26);
  ctx.restore();
  ctx.save();
  ctx.translate(px(s.x), pz(s.z));
  ctx.rotate(s.heading);
  ctx.fillStyle = "#ff6b4a";
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = CREAM; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
  ctx.restore();
  label(ctx, "CHART", x0 + mw / 2, y0 + 16, 11, "rgba(255,246,227,0.7)");
  label(ctx, "N", x0 + mw - 20, y0 + 16, 12, GOLD);
}

function dial(ctx, cx, cy, r, title, drawFace) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
  ctx.fillStyle = "#2b2118"; ctx.fill();
  ctx.strokeStyle = "#c99b5f"; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  drawFace();
  ctx.restore();
  label(ctx, title, cx, cy + r + 16, 11, "rgba(255,246,227,0.85)");
}

function needle(ctx, cx, cy, r, angle, color = "#ff6b4a") {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-3, 8); ctx.lineTo(0, -r + 8); ctx.lineTo(3, 8); ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = CREAM; ctx.fill();
}

// Bottom dashboard: attitude ball, altimeter, airspeed, VSI, then throttle /
// fuel / hull / thermal-lift bars.
export function drawDashboard(ctx, s, w, h) {
  const dw = 820, dh = 148, x0 = w / 2 - dw / 2, y0 = h - dh - 12;
  ctx.save();
  const grad = ctx.createLinearGradient(0, y0, 0, y0 + dh);
  grad.addColorStop(0, "rgba(58,42,28,0.94)");
  grad.addColorStop(1, "rgba(34,24,16,0.96)");
  ctx.fillStyle = grad;
  roundRect(ctx, x0, y0, dw, dh, 26);
  ctx.fill();
  ctx.strokeStyle = "#c99b5f"; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = "#e8c88a";
  for (const rx of [x0 + 22, x0 + dw - 22]) for (const ry of [y0 + 20, y0 + dh - 20]) {
    ctx.beginPath(); ctx.arc(rx, ry, 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  const cy = y0 + 62, r = 46;
  // Attitude indicator.
  dial(ctx, x0 + 120, cy, r, "ATTITUDE", () => {
    ctx.save();
    ctx.translate(x0 + 120, cy);
    ctx.rotate(-s.bank);
    const pitchPx = s.pitch * 90;
    ctx.fillStyle = "#5db9e8";
    ctx.fillRect(-r - 20, -r - 30 + pitchPx, (r + 20) * 2, r + 30);
    ctx.fillStyle = "#8a5a33";
    ctx.fillRect(-r - 20, pitchPx, (r + 20) * 2, r + 30);
    ctx.fillStyle = CREAM;
    ctx.fillRect(-r - 20, pitchPx - 1.5, (r + 20) * 2, 3);
    for (const d of [-20, -10, 10, 20]) {
      const yy = pitchPx - d * 1.6;
      ctx.fillRect(-16, yy - 1, 32, 2);
    }
    ctx.restore();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x0 + 120 - 30, cy); ctx.lineTo(x0 + 120 - 10, cy);
    ctx.moveTo(x0 + 120 + 10, cy); ctx.lineTo(x0 + 120 + 30, cy);
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(x0 + 120, cy, 4, 0, Math.PI * 2); ctx.fill();
  });

  // Altimeter (feet, one sweep = 1000 ft).
  const altFt = s.y * 3.281;
  dial(ctx, x0 + 262, cy, r, "ALTIMETER ft", () => {
    ctx.fillStyle = "#17222e"; ctx.fillRect(x0 + 262 - r, cy - r, r * 2, r * 2);
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2 - Math.PI / 2;
      label(ctx, String(i), x0 + 262 + Math.cos(a) * (r - 13), cy + Math.sin(a) * (r - 13), 15, CREAM);
    }
    needle(ctx, x0 + 262, cy, r, (altFt % 1000) / 1000 * Math.PI * 2);
    needle(ctx, x0 + 262, cy, r * 0.62, (altFt % 10000) / 10000 * Math.PI * 2, CREAM);
  });

  // Airspeed with stall arc.
  const kt = s.speed * 1.944;
  dial(ctx, x0 + 404, cy, r, "AIRSPEED kt", () => {
    ctx.fillStyle = "#17222e"; ctx.fillRect(x0 + 404 - r, cy - r, r * 2, r * 2);
    const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5;
    ctx.strokeStyle = "#ff7a66"; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(x0 + 404, cy, r - 7, a0, a0 + sweep * (52 / 160)); ctx.stroke();
    ctx.strokeStyle = TEAL;
    ctx.beginPath(); ctx.arc(x0 + 404, cy, r - 7, a0 + sweep * (52 / 160), a0 + sweep * (120 / 160)); ctx.stroke();
    for (let v = 0; v <= 160; v += 20) {
      const a = a0 + sweep * v / 160;
      label(ctx, String(v), x0 + 404 + Math.cos(a) * (r - 19), cy + Math.sin(a) * (r - 19), 11, CREAM);
    }
    needle(ctx, x0 + 404, cy, r, a0 + sweep * Math.min(160, kt) / 160 + Math.PI / 2);
  });

  // Vertical speed — the needle swings hard positive inside a thermal.
  dial(ctx, x0 + 546, cy, r, "CLIMB m/s", () => {
    ctx.fillStyle = "#17222e"; ctx.fillRect(x0 + 546 - r, cy - r, r * 2, r * 2);
    for (const v of [-10, -5, 0, 5, 10]) {
      const a = Math.PI + v / 12 * Math.PI * 0.85;
      label(ctx, String(Math.abs(v)), x0 + 546 + Math.cos(a) * (r - 17), cy + Math.sin(a) * (r - 17), 11, CREAM);
    }
    label(ctx, "+", x0 + 546 + 27, cy - 24, 13, TEAL);
    label(ctx, "−", x0 + 546 + 27, cy + 24, 13, "#ff7a66");
    const clamped = Math.max(-12, Math.min(12, s.vy));
    needle(ctx, x0 + 546, cy, r, Math.PI / 2 + clamped / 12 * Math.PI * 0.85,
      s.inThermal ? "#ffd97a" : "#ff6b4a");
  });

  // Bars column: throttle, fuel, hull, thermal lift.
  const bx = x0 + 628, bw = 152;
  const bar = (y, title, frac, color, valueText) => {
    label(ctx, title, bx, y, 11, "rgba(255,246,227,0.8)", "left");
    label(ctx, valueText, bx + bw, y, 11, CREAM, "right");
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    roundRect(ctx, bx, y + 8, bw, 11, 6); ctx.fill();
    if (frac > 0.01) {
      ctx.fillStyle = color;
      roundRect(ctx, bx, y + 8, bw * Math.min(1, frac), 11, 6); ctx.fill();
    }
  };
  bar(y0 + 22, "THROTTLE", s.throttle, GOLD, `${Math.round(s.throttle * 100)}%`);
  bar(y0 + 56, "FUEL", Math.max(0, s.fuel / s.route.fuel),
    s.fuel < 16 ? "#ff7a66" : TEAL, `${Math.round(s.fuel)}%`);
  bar(y0 + 90, "HULL", Math.max(0, s.hull / 100),
    s.hull < 40 ? "#ff7a66" : "#9be15d", `${Math.max(0, Math.round(s.hull))}%`);
  bar(y0 + 124, "THERMAL LIFT", s.thermalLift / 10,
    s.inThermal ? "#ffd97a" : "rgba(255,217,122,0.55)",
    s.thermalLift > 0.2 ? `+${s.thermalLift.toFixed(1)} m/s` : "—");
}

// Ring-approach cue under the top HUD: distance, closure rate and a
// centre-alignment pip that turns gold when the line threads the middle.
export function drawApproachCue(ctx, s, w) {
  if (s.phase !== "rings" || !s.ringDist) return;
  const ring = s.course.rings[s.ringIndex];
  if (!ring) return;
  const cx = w / 2, cy = 128;
  panel(ctx, cx - 190, cy - 17, 380, 34, 0.62);
  const aligned = s.ringAlign < ring.radius * 0.55;
  const near = s.ringDist < ring.radius * 3.2;
  label(ctx, `RING ${Math.round(s.ringDist)} m`, cx - 178, cy, 14, CREAM, "left");
  label(ctx, `closing ${Math.max(0, Math.round(s.ringClosure * 1.944))} kt`,
    cx - 52, cy, 13, "rgba(255,246,227,0.8)", "left");
  // Alignment pip on a short track: centre tick = ring middle.
  const tx = cx + 118, tw = 56;
  ctx.save();
  ctx.strokeStyle = "rgba(255,246,227,0.45)"; ctx.lineWidth = 2; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(tx - tw, cy); ctx.lineTo(tx + tw, cy); ctx.stroke();
  ctx.strokeStyle = GOLD;
  ctx.beginPath(); ctx.moveTo(tx, cy - 7); ctx.lineTo(tx, cy + 7); ctx.stroke();
  const off = Math.max(-1, Math.min(1, (s.ringLateral || 0) / (ring.radius * 2.4)));
  ctx.beginPath();
  ctx.arc(tx + off * tw, cy, 6, 0, Math.PI * 2);
  ctx.fillStyle = aligned ? GOLD : near ? "#ff9a86" : TEAL;
  ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
  if (aligned && s.ringDist < 700) {
    label(ctx, "CENTRED LINE", cx + 118, cy - 26, 11, GOLD);
  }
}

// Centre warnings, objective arrow and the in-thermal banner.
export function drawWarnings(ctx, s, w, h, now) {
  if (s.inThermal) {
    ctx.save();
    ctx.font = "800 19px system-ui, sans-serif";
    const msg = `RIDING THE THERMAL  +${s.thermalLift.toFixed(1)} m/s`;
    const tw = ctx.measureText(msg).width + 40;
    ctx.fillStyle = "rgba(120,72,16,0.88)";
    roundRect(ctx, w / 2 - tw / 2, 158, tw, 36, 11);
    ctx.fill();
    ctx.strokeStyle = "#ffd97a"; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    bigValue(ctx, msg, w / 2, 177, 18, "#fff3d6");
  } else if (s.warningTimer > 0 && s.warning) {
    const urgent = /STALL|TERRAIN|ENGINE/.test(s.warning);
    const blink = urgent && Math.floor(now / 280) % 2 === 0;
    ctx.save();
    ctx.font = "800 24px system-ui, sans-serif";
    const tw = ctx.measureText(s.warning).width + 44;
    ctx.fillStyle = urgent ? (blink ? "rgba(190,40,28,0.92)" : "rgba(120,24,18,0.92)")
      : "rgba(18,28,38,0.85)";
    roundRect(ctx, w / 2 - tw / 2, 156, tw, 44, 12);
    ctx.fill();
    ctx.strokeStyle = urgent ? "#ffb0a0" : GOLD;
    ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    bigValue(ctx, s.warning, w / 2, 179, 22, "#fff");
  }
  // Arrow pointing toward the objective relative to the nose.
  const obj = objectivePoint(s);
  const bearing = Math.atan2(obj.x - s.x, -(obj.z - s.z));
  const rel = angleWrap(bearing - s.heading);
  if (Math.abs(rel) > 0.12) {
    ctx.save();
    ctx.translate(w / 2, 226);
    ctx.rotate(rel);
    ctx.fillStyle = GOLD;
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -17); ctx.lineTo(10, 8); ctx.lineTo(0, 2); ctx.lineTo(-10, 8); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  void h;
}

export function drawFloatingTexts(ctx, texts, w, h) {
  for (const t of texts) {
    const a = Math.max(0, 1 - t.age / t.life);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `800 ${t.size}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(20,30,40,0.8)";
    const y = h * 0.38 - t.age * 46;
    ctx.strokeText(t.text, w / 2 + t.dx, y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, w / 2 + t.dx, y);
    ctx.restore();
  }
}
