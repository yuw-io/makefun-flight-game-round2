// Skyhook Courier: Canyon Dawn — fly the mail biplane through target rings
// over coast, canyon, pine ridges and moonlit peaks; ride rising thermals
// to climb for free, manage throttle, fuel and wind, then land on the strip.
// Boot, screens (menu / pause / landed / crashed), input and the game loop.
import {
  ROUTES, DIFFICULTIES, newFlight, stepFlight, gradeFor, headingVector,
} from "./flight.js";
import {
  makeCamera, drawSky, drawTerrain, drawRunway, drawThermals, drawRings,
  drawScatter, makeClouds, drawClouds, spawnParticles, drawParticles,
  drawPlane, drawSpeedLines,
} from "./render.js";
import {
  drawTopHud, drawObjectiveCard, drawMinimap, drawDashboard,
  drawApproachCue, drawWarnings, drawFloatingTexts, roundRect,
} from "./hud.js";
import * as sfx from "./audio.js";

const W = 1280, H = 800;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");

const images = {};
for (const name of ["plane", "pilot", "coast", "canyon"]) {
  const img = new Image();
  img.src = `assets/${name}.${name === "plane" || name === "pilot" ? "png" : "jpg"}`;
  images[name] = img;
}

let screen = "menu"; // menu | flying | paused | ended
let selectedRoute = 1; // Canyon Dawn is the new headline route
let selectedDifficulty = 1;
let flight = null;
let clouds = makeClouds(ROUTES[0]);
let particles = [];
let floating = [];
let buttons = [];
let endTimer = 0;
let trailTimer = 0;
let liftTimer = 0;
let lastTime = performance.now();
let shotMode = new URLSearchParams(location.search).get("shot");

const keys = new Set();
const mouse = { x: W / 2, y: H / 2, active: false, lastMove: 0 };

function bestKey(routeId) { return `skyhook-best-${routeId}`; }
function loadBest(routeId) {
  try { return JSON.parse(localStorage.getItem(bestKey(routeId)) || "null"); }
  catch { return null; }
}
function saveBest(s) {
  const prev = loadBest(s.route.id);
  if (!prev || s.score > prev.score) {
    try {
      localStorage.setItem(bestKey(s.route.id),
        JSON.stringify({ score: s.score, grade: gradeFor(s) }));
    } catch { /* private mode */ }
  }
}

function startFlight(routeIndex, difficultyIndex) {
  selectedRoute = routeIndex;
  selectedDifficulty = difficultyIndex;
  flight = newFlight(ROUTES[routeIndex], DIFFICULTIES[difficultyIndex]);
  clouds = makeClouds(flight.route);
  particles = [];
  floating = [];
  endTimer = 0;
  screen = "flying";
  statusEl.textContent = `${flight.route.name}: fly through the gold rings, ride the thermals, then land.`;
}

function currentInput() {
  const input = { roll: 0, pitch: 0, rudder: 0, throttleUp: false, throttleDown: false };
  if (keys.has("arrowleft") || keys.has("a")) input.roll -= 1;
  if (keys.has("arrowright") || keys.has("d")) input.roll += 1;
  if (keys.has("arrowup")) input.pitch += 1;
  if (keys.has("arrowdown")) input.pitch -= 1;
  if (keys.has("q")) input.rudder -= 1;
  if (keys.has("e")) input.rudder += 1;
  if (keys.has("w") || keys.has("shift")) input.throttleUp = true;
  if (keys.has("s") || keys.has("control")) input.throttleDown = true;
  // Mouse steering: pointer offset from centre banks and pitches the plane.
  if (mouse.active && performance.now() - mouse.lastMove < 2600
      && input.roll === 0 && input.pitch === 0) {
    input.roll = Math.max(-1, Math.min(1, (mouse.x - W / 2) / 330));
    input.pitch = Math.max(-1, Math.min(1, (H * 0.46 - mouse.y) / 260));
    if (Math.abs(input.roll) < 0.08) input.roll = 0;
    if (Math.abs(input.pitch) < 0.08) input.pitch = 0;
  }
  return input;
}

function handleEvents(s) {
  for (const ev of s.events) {
    if (ev.type === "ring") {
      sfx.ringChime(ev.combo, ev.centred);
      spawnParticles(particles, "gold", ev.x, ev.y, ev.z, ev.centred ? 46 : 30, 1.6);
      floating.push({
        text: ev.centred ? `CENTRED! +${ev.points}` : `+${ev.points}`,
        age: 0, life: 1.5, size: ev.centred ? 40 : 32,
        color: ev.centred ? "#ffcf6e" : "#b8fff2", dx: 0,
      });
      if (ev.combo >= 3) {
        floating.push({
          text: `${ev.combo} ring streak`, age: 0, life: 1.5, size: 24,
          color: "#ffb84d", dx: 0,
        });
      }
    } else if (ev.type === "thermal") {
      sfx.thermalRise(ev.lift);
      spawnParticles(particles, "lift", ev.x, ev.y - 8, ev.z, 30, 2.2);
      floating.push({
        text: ev.bonus ? `THERMAL! +${ev.bonus}` : "THERMAL LIFT",
        age: 0, life: 1.6, size: 34, color: "#ffd97a", dx: 0,
      });
    } else if (ev.type === "miss") {
      sfx.missBuzz();
      floating.push({ text: "MISSED", age: 0, life: 1.2, size: 30, color: "#ff9a86", dx: 0 });
    } else if (ev.type === "clip") {
      sfx.clipThud();
      spawnParticles(particles, "fire", ev.x, ev.y, ev.z, 22, 1.2);
      floating.push({ text: "CLIPPED! Hull −14", age: 0, life: 1.4, size: 30, color: "#ff9a86", dx: 0 });
    } else if (ev.type === "stall") {
      sfx.stallHorn();
    } else if (ev.type === "final") {
      floating.push({ text: "LINE UP FOR THE RUNWAY", age: 0, life: 2, size: 34, color: "#ffcf6e", dx: 0 });
    } else if (ev.type === "landed") {
      sfx.touchdownSqueak(s.landing.smoothness > 0.6);
      spawnParticles(particles, "dust", s.x, s.y, s.z, 34, 1.4);
      saveBest(s);
    } else if (ev.type === "crashed") {
      sfx.crashBoom();
      spawnParticles(particles, "fire", ev.x, ev.y + 4, ev.z, 44, 1.8);
      spawnParticles(particles, "smoke", ev.x, ev.y + 6, ev.z, 36, 1.2);
    }
  }
}

function update(dt, now) {
  if (!shotMode) for (const t of floating) t.age += dt;
  floating = floating.filter((t) => t.age < t.life);
  if (screen !== "flying" || !flight) return;
  const s = flight;
  if (s.phase === "landed") {
    // Landing roll-out down the strip.
    s.speed = Math.max(0, s.speed - dt * 7);
    const f = headingVector(s.heading);
    s.x += f.x * s.speed * dt;
    s.z += f.z * s.speed * dt;
    s.bank *= Math.max(0, 1 - dt * 2);
    s.pitch *= Math.max(0, 1 - dt * 2);
    if (s.speed > 12 && Math.random() < 0.5) {
      spawnParticles(particles, "dust", s.x, s.y - 1, s.z, 2, 0.7);
    }
    endTimer += dt;
    if (endTimer > 1.6) { screen = "ended"; sfx.fanfare(gradeFor(s)); }
  } else if (s.phase === "crashed") {
    if (Math.random() < 0.65) {
      spawnParticles(particles, "smoke", s.x, s.y + 5, s.z, 2, 0.8);
    }
    endTimer += dt;
    if (endTimer > 1.5) screen = "ended";
  } else if (shotMode) {
    // Screenshot scenes hold their composed state; particles and bob animate.
  } else {
    stepFlight(s, currentInput(), dt, now);
    handleEvents(s);
    // Wingtip contrails when pulling through a turn.
    trailTimer -= dt;
    if (Math.abs(s.bank) > 0.34 && trailTimer <= 0) {
      const r = { x: Math.cos(s.heading), z: Math.sin(s.heading) };
      spawnParticles(particles, "trail", s.x - r.x * 13, s.y + 1, s.z - r.z * 13, 1, 0.15);
      spawnParticles(particles, "trail", s.x + r.x * 13, s.y + 1, s.z + r.z * 13, 1, 0.15);
      trailTimer = 0.03;
    }
    // Warm motes stream upward past the wings inside a thermal.
    liftTimer -= dt;
    if (s.inThermal && liftTimer <= 0) {
      spawnParticles(particles, "lift", s.x, s.y - 14, s.z, 3, 2.6);
      liftTimer = 0.09;
    }
  }
  sfx.setEngine(s.throttle, s.speed, s.phase !== "crashed" && s.fuel > 0);
}

// ---------- drawing helpers for screens ----------
function text(str, x, y, size, color = "#fff6e3", align = "left", weight = 700) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
  ctx.restore();
}

function wrapText(str, x, y, maxWidth, lineHeight, size, color) {
  const words = str.split(" ");
  let line = "", yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    if (ctx.measureText(test).width > maxWidth && line) {
      text(line, x, yy, size, color, "left", 600);
      line = word; yy += lineHeight;
    } else line = test;
  }
  if (line) text(line, x, yy, size, color, "left", 600);
  return yy;
}

function button(x, y, w, h, labelText, action, primary = false) {
  buttons.push({ x, y, w, h, action });
  ctx.save();
  ctx.fillStyle = primary ? "#ff6b4a" : "rgba(18,28,38,0.82)";
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = primary ? "#ffd9c9" : "rgba(255,246,227,0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  text(labelText, x + w / 2, y + h / 2 + 1, 19, "#fff", "center", 800);
}

const CARD_ART = {
  harbor: { img: "coast", tint: null },
  canyon: { img: "canyon", tint: null },
  pine: { img: "coast", tint: "rgba(96,64,140,0.45)" },
  night: { img: "canyon", tint: "rgba(16,24,64,0.62)" },
};

function drawMenu(now) {
  buttons = [];
  const bg = images.canyon;
  if (bg.complete && bg.naturalWidth) ctx.drawImage(bg, 0, 0, W, H);
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, "rgba(30,22,44,0.46)");
  shade.addColorStop(0.45, "rgba(30,22,44,0.08)");
  shade.addColorStop(1, "rgba(24,16,34,0.8)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  text("SKYHOOK COURIER", 56, 72, 62, "#fff6e3", "left", 900);
  text("Canyon Dawn — ring runs, rising thermals and mail landings", 58, 118, 24, "#ffe3b3", "left", 700);
  text("Fly every gold ring, ride the dawn thermals to climb for free, then put her down gently.",
    58, 152, 18, "rgba(255,246,227,0.94)", "left", 600);

  // Pilot mascot with a gentle bob (action feedback for the cut-out).
  const pilot = images.pilot;
  if (pilot.complete && pilot.naturalWidth) {
    const ph = 308, pw = ph * pilot.naturalWidth / pilot.naturalHeight;
    ctx.save();
    ctx.shadowColor = "rgba(10,25,35,0.5)";
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 12;
    ctx.drawImage(pilot, W - pw - 40, 108 + Math.sin(now * 0.0016) * 7, pw, ph);
    ctx.restore();
  }
  text("Pip the post-panda is counting on you.", W - 52, 444, 16, "#ffe3b3", "right", 700);

  // Difficulty pills.
  text("WEATHER", 58, 202, 14, "#ffb84d", "left", 800);
  DIFFICULTIES.forEach((d, i) => {
    const x = 58 + i * 168, y = 220;
    buttons.push({ x, y, w: 152, h: 46, action: () => { selectedDifficulty = i; sfx.uiClick(); } });
    ctx.save();
    ctx.fillStyle = i === selectedDifficulty ? "#ffb84d" : "rgba(18,28,38,0.78)";
    roundRect(ctx, x, y, 152, 46, 23);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,246,227,0.6)";
    ctx.stroke();
    ctx.restore();
    text(d.name, x + 76, y + 24, 19, i === selectedDifficulty ? "#332211" : "#fff6e3", "center", 800);
  });
  const d = DIFFICULTIES[selectedDifficulty];
  text(`Rings ×${d.ringScale.toFixed(2)} size · wind ×${d.windScale} · score ×${d.scoreScale}`,
    58, 290, 15, "rgba(255,246,227,0.92)", "left", 600);
  text("Gold spiral columns are thermals: circle in one to climb, save fuel and score.",
    58, 318, 15, "#ffd97a", "left", 600);

  // Route cards — four across.
  ROUTES.forEach((route, i) => {
    const x = 32 + i * 312, y = 514, w = 296, h = 202;
    buttons.push({
      x, y, w, h,
      action: () => { sfx.ensureAudio(); sfx.uiClick(); startFlight(i, selectedDifficulty); },
    });
    ctx.save();
    ctx.fillStyle = "rgba(15,27,39,0.9)";
    roundRect(ctx, x, y, w, h, 18);
    ctx.fill();
    ctx.strokeStyle = i === selectedRoute ? "#ffb84d" : "rgba(255,246,227,0.4)";
    ctx.lineWidth = i === selectedRoute ? 3 : 1.6;
    ctx.stroke();
    ctx.clip();
    const art = CARD_ART[route.id];
    const cardBg = images[art.img];
    if (cardBg.complete && cardBg.naturalWidth) {
      ctx.drawImage(cardBg, x, y, w, 70);
      if (art.tint) { ctx.fillStyle = art.tint; ctx.fillRect(x, y, w, 70); }
    }
    ctx.restore();
    text(`${i + 1}. ${route.name}`, x + 18, y + 34, 23, "#fff", "left", 900);
    text(route.place, x + 18, y + 58, 14, "#ffe3b3", "left", 700);
    wrapText(route.blurb, x + 18, y + 88, w - 36, 19, 14, "rgba(255,246,227,0.92)");
    const best = loadBest(route.id);
    text(`${route.legs.length} rings · par ${Math.floor(route.par / 60)}:${String(route.par % 60).padStart(2, "0")} · lift +${route.thermal} m/s`,
      x + 18, y + 156, 13, "#9be8dd", "left", 700);
    text(best ? `Best ${best.score.toLocaleString()} · grade ${best.grade}` : "No delivery yet — be the first",
      x + 18, y + 180, 13, "#ffb84d", "left", 700);
  });

  text("Click a route or press 1–4 · A/D bank · arrow keys pitch · W/S throttle · Q/E rudder · mouse steers, wheel = throttle · P pause · M mute",
    W / 2, 756, 15, "rgba(255,246,227,0.94)", "center", 600);
}

function drawFlight(now, dt) {
  const s = flight;
  const cam = makeCamera(s, W, H);
  if (s.shake > 0) {
    cam.cx += (Math.random() - 0.5) * 16 * s.shake;
    cam.horizon += (Math.random() - 0.5) * 13 * s.shake;
  }
  drawSky(ctx, s, W, H, now);
  drawTerrain(ctx, s, cam, W, H);
  drawRunway(ctx, s, cam, now);
  drawScatter(ctx, s, cam);
  drawThermals(ctx, s, cam, now);
  drawRings(ctx, s, cam, now);
  drawClouds(ctx, s, cam, clouds, screen === "flying" ? dt : 0);
  drawParticles(ctx, cam, particles, screen === "flying" ? dt : 0);
  drawSpeedLines(ctx, s, W, H, now);
  drawPlane(ctx, s, cam, images.plane, W, H, now);
  drawTopHud(ctx, s, W);
  drawObjectiveCard(ctx, s, now);
  drawMinimap(ctx, s, W);
  drawDashboard(ctx, s, W, H);
  drawApproachCue(ctx, s, W);
  drawWarnings(ctx, s, W, H, now);
  drawFloatingTexts(ctx, floating, W, H);
}

function drawPause() {
  buttons = [];
  ctx.fillStyle = "rgba(10,18,28,0.62)";
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.fillStyle = "rgba(17,29,42,0.96)";
  roundRect(ctx, W / 2 - 320, 178, 640, 424, 24);
  ctx.fill();
  ctx.strokeStyle = "#ffb84d"; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.restore();
  text("Paused — holding pattern", W / 2, 236, 34, "#fff6e3", "center", 900);
  const lines = [
    "A / D or Left / Right arrows — bank    Up / Down — pitch",
    "W / S — throttle up / down        Q / E — rudder",
    "Mouse steers toward the pointer; wheel works the throttle.",
    "Gold ring next. Centred passes and streaks score more.",
    "Gold spiral columns are thermals — ride one to climb free,",
    "halve fuel burn and bank a bonus. Below 52 kt she stalls.",
    "Land slow, flat and centred; R on final flies a go-around.",
  ];
  lines.forEach((line, i) => text(line, W / 2, 288 + i * 32, 17, "rgba(255,246,227,0.9)", "center", 600));
  button(W / 2 - 260, 520, 240, 56, "Resume (P)", () => { screen = "flying"; }, true);
  button(W / 2 + 20, 520, 240, 56, "Abandon route", () => { screen = "menu"; sfx.setEngine(0, 0, false); });
}

function breakdownBar(x, y, w, title, frac, note) {
  text(title, x, y, 15, "rgba(255,246,227,0.8)", "left", 600);
  text(note, x + w, y, 15, "#fff6e3", "right", 800);
  ctx.save();
  ctx.fillStyle = "rgba(255,246,227,0.14)";
  roundRect(ctx, x, y + 12, w, 10, 5); ctx.fill();
  ctx.fillStyle = frac > 0.7 ? "#2ec4b6" : frac > 0.4 ? "#ffb84d" : "#ff7a66";
  if (frac > 0.02) { roundRect(ctx, x, y + 12, w * Math.min(1, frac), 10, 5); ctx.fill(); }
  ctx.restore();
}

function drawEnded() {
  buttons = [];
  const s = flight;
  const landed = s.phase === "landed";
  ctx.fillStyle = "rgba(10,18,28,0.55)";
  ctx.fillRect(0, 0, W, H);
  const px = W / 2 - 350, py = 84, pw = 700, ph = 612;
  ctx.save();
  ctx.fillStyle = "rgba(17,29,42,0.97)";
  roundRect(ctx, px, py, pw, ph, 26);
  ctx.fill();
  ctx.strokeStyle = landed ? "#2ec4b6" : "#ff7a66";
  ctx.lineWidth = 3; ctx.stroke();
  ctx.restore();

  const pilot = images.pilot;
  if (pilot.complete && pilot.naturalWidth) {
    const ih = 236, iw = ih * pilot.naturalWidth / pilot.naturalHeight;
    ctx.save();
    if (!landed) ctx.filter = "saturate(0.55)";
    ctx.drawImage(pilot, px + pw - iw - 26, py + 84, iw, ih);
    ctx.restore();
  }
  text(landed ? "Mail delivered!" : "Down in the rough", px + 44, py + 54, 40, "#fff6e3", "left", 900);
  text(`${s.route.name} · ${s.difficulty.name} weather`, px + 44, py + 94, 18, "#ffe3b3", "left", 700);
  if (!landed) wrapText(s.crashReason, px + 44, py + 134, 430, 24, 17, "rgba(255,246,227,0.92)");

  const hit = s.course.rings.filter((r) => r.state === "hit").length;
  let ry = py + (landed ? 132 : 196);
  const row = (k, v) => {
    text(k, px + 44, ry, 17, "rgba(255,246,227,0.78)", "left", 600);
    text(v, px + 410, ry, 17, "#fff6e3", "right", 800);
    ry += 28;
  };
  row("Rings threaded", `${hit} / ${s.course.rings.length}`);
  row("Flight time", `${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, "0")} (par ${Math.floor(s.route.par / 60)}:${String(s.route.par % 60).padStart(2, "0")})`);
  row("Time soaring in thermals", `${Math.round(s.thermalTime)} s`);
  if (landed && s.landing) {
    ry += 4;
    text("TOUCHDOWN BREAKDOWN", px + 44, ry, 13, "#ffb84d", "left", 800);
    ry += 24;
    breakdownBar(px + 44, ry, 366, "Smoothness", s.landing.smoothness,
      `${Math.round(s.landing.smoothness * 100)}% · ${s.landing.descent.toFixed(1)} m/s`);
    ry += 40;
    breakdownBar(px + 44, ry, 366, "Centreline", s.landing.centre,
      `${Math.round(s.landing.centre * 100)}%`);
    ry += 40;
    breakdownBar(px + 44, ry, 366, "Approach speed", s.landing.speedScore,
      `${Math.round(s.landing.speedScore * 100)}%`);
    ry += 42;
    row("Landing points", `+${s.landing.landingPoints.toLocaleString()}`);
    row("Time bonus", `+${s.landing.timeBonus.toLocaleString()}`);
    row("Fuel + hull bonus", `+${(s.landing.fuelBonus + s.landing.hullBonus).toLocaleString()}`);
    row("Fuel / hull remaining", `${Math.round(s.fuel)}% / ${Math.max(0, Math.round(s.hull))}%`);
  } else {
    row("Fuel remaining", `${Math.round(s.fuel)}%`);
    row("Hull", `${Math.max(0, Math.round(s.hull))}%`);
  }

  text("SCORE", px + 44, py + ph - 118, 15, "#ffb84d", "left", 800);
  text(s.score.toLocaleString(), px + 44, py + ph - 84, 44, "#fff", "left", 900);
  if (landed) {
    const grade = gradeFor(s);
    ctx.save();
    ctx.beginPath();
    ctx.arc(px + pw - 104, py + ph - 188, 50, 0, Math.PI * 2);
    ctx.fillStyle = grade === "S" ? "#ffb84d" : "#2ec4b6";
    ctx.fill();
    ctx.strokeStyle = "#fff6e3"; ctx.lineWidth = 3; ctx.stroke();
    ctx.restore();
    text(grade, px + pw - 104, py + ph - 186, 50, "#17303c", "center", 900);
    text("GRADE", px + pw - 104, py + ph - 122, 13, "#ffe3b3", "center", 800);
  }
  const nextRoute = (selectedRoute + 1) % ROUTES.length;
  button(px + 44, py + ph - 58, 200, 46, "Fly again (R)",
    () => startFlight(selectedRoute, selectedDifficulty), true);
  button(px + 260, py + ph - 58, 216, 46, `Next: ${ROUTES[nextRoute].name}`,
    () => startFlight(nextRoute, selectedDifficulty));
  button(px + 492, py + ph - 58, 164, 46, "Routes (Esc)", () => { screen = "menu"; });
}

// ---------- shot presets (real game states for screenshots) ----------
function placeBeforeRing(s, ringIndex, back, lateral, altOffset, bank) {
  const ring = s.course.rings[ringIndex];
  const f = headingVector(ring.heading);
  const r = { x: Math.cos(ring.heading), z: Math.sin(ring.heading) };
  s.x = ring.x - f.x * back + r.x * lateral;
  s.z = ring.z - f.z * back + r.z * lateral;
  s.y = ring.y + altOffset;
  s.heading = ring.heading + Math.atan2(-lateral, back) * 0.3;
  s.bank = bank;
  s.pitch = 0.05;
  s.ringIndex = ringIndex;
  s.phase = "rings";
  s.ringDist = Math.hypot(ring.x - s.x, ring.y - s.y, ring.z - s.z);
  s.ringClosure = 46;
  s.ringAlign = Math.hypot(lateral, altOffset);
  s.ringLateral = lateral;
}

function applyShot(name) {
  if (name === "menu") { screen = "menu"; return; }
  if (name === "cover") {
    // Canyon Dawn selling moment: banked in a dawn thermal, gold ring
    // ahead over the mesa country, lift gauge pegged, combo running.
    startFlight(1, 1);
    const s = flight;
    s.course.rings[0].state = "hit";
    s.course.rings[1].state = "hit";
    placeBeforeRing(s, 2, 300, -96, -52, 0.5);
    s.pitch = 0.12;
    s.speed = 52; s.throttle = 0.55; s.combo = 3; s.comboTimer = 11;
    s.score = 3120; s.time = 64; s.fuel = 79; s.vy = 8.6;
    s.inThermal = true; s.thermalLift = 8.6; s.windNow = 5.2;
    // Park the nearest thermal column ahead-right of the nose so the
    // spiral and its circling birds are in frame with the ring.
    const f = headingVector(s.heading);
    const r = { x: Math.cos(s.heading), z: Math.sin(s.heading) };
    const t = s.course.thermals[0];
    t.x = s.x + f.x * 330 + r.x * 205;
    t.z = s.z + f.z * 330 + r.z * 205;
    t.top = s.y + 190;
    spawnParticles(particles, "lift", s.x, s.y - 10, s.z, 26, 2.4);
    spawnParticles(particles, "gold", s.x, s.y + 8, s.z, 18, 1.2);
    spawnParticles(particles, "trail", s.x, s.y, s.z, 12, 0.8);
    floating.push({ text: "THERMAL! +162", age: 0.3, life: 30, size: 38, color: "#ffd97a", dx: 0 });
  } else if (name === "landing") {
    startFlight(0, 1);
    const s = flight;
    s.course.rings.forEach((r) => { r.state = "hit"; });
    s.ringIndex = s.course.rings.length;
    s.phase = "final";
    const rw = s.course.runway;
    const f = headingVector(rw.heading);
    const r = { x: Math.cos(rw.heading), z: Math.sin(rw.heading) };
    s.x = rw.x - f.x * 700 + r.x * 175;
    s.z = rw.z - f.z * 700 + r.z * 175;
    s.y = rw.alt + 58;
    s.heading = rw.heading + 0.04;
    s.bank = -0.14;
    s.pitch = -0.07;
    s.speed = 38; s.throttle = 0.34; s.score = 6120; s.time = 138; s.fuel = 44;
    s.vy = -2.4; s.windNow = 4.1;
    s.warning = "All rings done — land on the lit strip";
    s.warningTimer = 3;
  } else if (name === "dusk") {
    startFlight(2, 1);
    const s = flight;
    s.course.rings[0].state = "hit";
    s.course.rings[1].state = "hit";
    s.course.rings[2].state = "hit";
    placeBeforeRing(s, 3, 260, 122, -60, -0.46);
    s.pitch = 0.08;
    s.speed = 50; s.throttle = 0.72; s.combo = 2; s.comboTimer = 9;
    s.score = 3310; s.time = 83; s.fuel = 63; s.hull = 86; s.vy = 3.1;
    s.windNow = 7.4;
  } else if (name === "complete") {
    startFlight(1, 1);
    const s = flight;
    s.course.rings.forEach((r) => { r.state = "hit"; });
    s.phase = "landed";
    s.score = 9640; s.time = 176; s.fuel = 47; s.hull = 100;
    s.thermalTime = 38;
    s.landing = { smoothness: 0.88, centre: 0.92, speedScore: 0.9,
      landingPoints: 1790, timeBonus: 558, fuelBonus: 188, hullBonus: 300, descent: 0.7 };
    screen = "ended";
  }
}

// ---------- input wiring ----------
function toLogical(ev) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (ev.clientX - rect.left) / rect.width * W,
    y: (ev.clientY - rect.top) / rect.height * H,
  };
}
canvas.addEventListener("mousemove", (ev) => {
  const p = toLogical(ev);
  mouse.x = p.x; mouse.y = p.y;
  mouse.active = true;
  mouse.lastMove = performance.now();
});
canvas.addEventListener("mousedown", (ev) => {
  sfx.ensureAudio();
  const p = toLogical(ev);
  for (const b of buttons) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      b.action();
      return;
    }
  }
});
canvas.addEventListener("wheel", (ev) => {
  if (screen === "flying" && flight) {
    flight.throttle = Math.max(0, Math.min(1, flight.throttle - Math.sign(ev.deltaY) * 0.06));
    ev.preventDefault();
  }
}, { passive: false });
canvas.addEventListener("touchmove", (ev) => {
  const t = ev.touches[0];
  const p = toLogical(t);
  mouse.x = p.x; mouse.y = p.y;
  mouse.active = true;
  mouse.lastMove = performance.now();
  ev.preventDefault();
}, { passive: false });

window.addEventListener("keydown", (ev) => {
  const key = ev.key.toLowerCase();
  keys.add(key);
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) ev.preventDefault();
  sfx.ensureAudio();
  if (key === "m") { sfx.toggleMute(); return; }
  if (screen === "menu") {
    if (key >= "1" && key <= "4") startFlight(Number(key) - 1, selectedDifficulty);
    else if (key === "enter") startFlight(selectedRoute, selectedDifficulty);
    else if (key === "tab") {
      ev.preventDefault();
      selectedDifficulty = (selectedDifficulty + 1) % DIFFICULTIES.length;
    }
  } else if (screen === "flying") {
    if (key === "p" || key === "escape") screen = "paused";
    if (key === "r" && flight && flight.phase === "final") {
      // Go-around: reset to a fresh final approach for a small penalty.
      const s = flight;
      const rw = s.course.runway;
      const f = headingVector(rw.heading);
      s.x = rw.x - f.x * 1500; s.z = rw.z - f.z * 1500;
      s.y = rw.alt + 150; s.heading = rw.heading;
      s.speed = 44; s.throttle = 0.55; s.pitch = 0; s.bank = 0;
      s.score = Math.max(0, s.score - 250);
      s.warning = "Go-around — fresh approach (−250)";
      s.warningTimer = 2.4;
    }
  } else if (screen === "paused") {
    if (key === "p" || key === "escape" || key === "enter") screen = "flying";
  } else if (screen === "ended") {
    if (key === "r" || key === "enter") startFlight(selectedRoute, selectedDifficulty);
    else if (key === "n") startFlight((selectedRoute + 1) % ROUTES.length, selectedDifficulty);
    else if (key === "escape") screen = "menu";
  }
});
window.addEventListener("keyup", (ev) => keys.delete(ev.key.toLowerCase()));

function resize() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.width = W;
  canvas.height = H;
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
  canvas.style.left = `${Math.floor((window.innerWidth - W * scale) / 2)}px`;
  canvas.style.top = `${Math.floor((window.innerHeight - H * scale) / 2)}px`;
  canvas.style.position = "fixed";
}
window.addEventListener("resize", resize);
resize();

if (shotMode) applyShot(shotMode);

// Probe for automated playtests (read-only state + start helper).
window.__skyhook = {
  get screen() { return screen; },
  get flight() { return flight; },
  start: (r, d) => startFlight(r, d),
  press: (key, down) => down ? keys.add(key) : keys.delete(key),
};

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt, now);
  ctx.clearRect(0, 0, W, H);
  if (screen === "menu") drawMenu(now);
  else {
    drawFlight(now, dt);
    if (screen === "paused") drawPause();
    else if (screen === "ended") drawEnded();
    else buttons = [];
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
