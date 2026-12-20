// Flight model, routes, terrain height, rings, thermals, fuel, wind, landing.
// World units are metres. Heading 0 is north (-z), 90 degrees is east (+x).
//
// Round-two additions over the first edition: a fourth route (Canyon Dawn,
// red-rock mesa country at sunrise) and rideable thermals — columns of
// rising air parked beside the course that lift the plane, halve fuel burn
// while you soar in them and pay a first-entry bonus.

export const DIFFICULTIES = [
  { id: "calm", name: "Calm", ringScale: 1.18, windScale: 0.35, fuelScale: 0.8, scoreScale: 1 },
  { id: "breezy", name: "Breezy", ringScale: 1, windScale: 1, fuelScale: 1, scoreScale: 1.35 },
  { id: "gale", name: "Gale", ringScale: 0.84, windScale: 1.9, fuelScale: 1.25, scoreScale: 1.8 },
];

// Each leg: [distance m, turn degrees from previous heading, ring altitude m].
// `thermal` is the peak lift (m/s) of that route's rising-air columns.
export const ROUTES = [
  {
    id: "harbor", name: "Harbor Post", place: "Coral Bay archipelago",
    blurb: "Eight rings over bays, fields and the lighthouse point, then land by the harbour strip.",
    terrain: "coast", startHeading: 18, startAlt: 210, par: 205, fuel: 100,
    windDir: 250, windSpeed: 4, ringRadius: 34, thermal: 5.5,
    sky: ["#7ec8e8", "#cdeef2", "#ffe3c2"], horizon: "#f6d9b8", sun: [0.78, 0.2],
    legs: [[900, 0, 205], [850, 24, 240], [900, -38, 190], [800, 30, 265], [950, -18, 215], [850, 42, 180], [900, -34, 230], [850, 12, 165]],
    finalLeg: 1500, runwayAlt: 14,
  },
  {
    id: "canyon", name: "Canyon Dawn", place: "Vermilion mesas, river below",
    blurb: "Nine rings down a red-rock canyon at sunrise. Ride the dawn thermals off the sunlit walls to save fuel.",
    terrain: "canyon", startHeading: 96, startAlt: 380, par: 238, fuel: 98,
    windDir: 215, windSpeed: 6, ringRadius: 32, thermal: 9.5,
    sky: ["#7d7fc4", "#e88ca0", "#ffc98a"], horizon: "#f2b183", sun: [0.72, 0.3],
    legs: [[880, 0, 380], [840, -28, 440], [880, 40, 350], [820, -34, 420], [900, 26, 335], [840, -44, 405], [880, 36, 345], [820, -22, 390], [860, 18, 330]],
    finalLeg: 1550, runwayAlt: 118,
  },
  {
    id: "pine", name: "Pine Lake Dusk", place: "Violet ridges and a mirror lake",
    blurb: "Ten rings threaded through dusk valleys. Ridge wind pushes you sideways; mind the fuel.",
    terrain: "mountain", startHeading: 332, startAlt: 430, par: 255, fuel: 96,
    windDir: 300, windSpeed: 7, ringRadius: 31, thermal: 7,
    sky: ["#4a4a8f", "#b06a9e", "#ffb37c"], horizon: "#e8a37e", sun: [0.16, 0.34],
    legs: [[850, 0, 430], [800, -30, 500], [850, 44, 390], [800, -22, 470], [900, 36, 360], [800, -48, 450], [850, 28, 340], [800, -18, 420], [850, 40, 355], [800, -26, 335]],
    finalLeg: 1600, runwayAlt: 96,
  },
  {
    id: "night", name: "Night Mail", place: "Moonlit peaks, lit runway",
    blurb: "Twelve tight rings in the dark with a crosswind. The strip lights are your way home.",
    terrain: "night", startHeading: 64, startAlt: 520, par: 305, fuel: 94,
    windDir: 130, windSpeed: 9, ringRadius: 28, thermal: 4.5,
    sky: ["#101a3d", "#27356b", "#5a4a7d"], horizon: "#4a4470", sun: [0.84, 0.16],
    legs: [[800, 0, 520], [780, 34, 590], [820, -46, 470], [780, 28, 560], [840, -38, 450], [780, 50, 540], [820, -30, 430], [780, 22, 510], [840, -44, 410], [780, 36, 470], [820, -24, 360], [780, 14, 300]],
    finalLeg: 1700, runwayAlt: 120,
  },
];

const D2R = Math.PI / 180;
export function headingVector(heading) {
  return { x: Math.sin(heading), z: -Math.cos(heading) };
}
export function rightVector(heading) {
  return { x: Math.cos(heading), z: Math.sin(heading) };
}
export function angleWrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function compassDeg(heading) {
  return ((heading / D2R) % 360 + 360) % 360;
}

// Deterministic value noise so terrain, trees and houses never move.
function hash2(ix, iz) {
  let n = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  n = Math.imul(n, 2246822519);
  n ^= n >>> 13;
  return (n >>> 0) / 4294967295;
}
export function valueNoise(x, z, scale) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
function ridge(x, z, scale) {
  return 1 - Math.abs(valueNoise(x, z, scale) * 2 - 1);
}

// Flatten terrain near the course line and the runway so flying the route
// is fair; wild country rises away from it.
export function terrainHeight(route, x, z, course) {
  let h;
  if (route.terrain === "coast") {
    const land = valueNoise(x + 4000, z - 2000, 2600) * 0.72
      + valueNoise(x, z, 900) * 0.38 + valueNoise(x, z, 320) * 0.14;
    h = land < 0.52 ? -6 + land * 8 : (land - 0.52) * 340;
    h += Math.max(0, ridge(x - 3000, z + 5000, 3400) - 0.72) * 260;
  } else if (route.terrain === "canyon") {
    // Mesa country: broad flat-topped plateaus (quantised ridge noise gives
    // the stepped strata look) cut by a low river channel.
    const mesa = ridge(x, z, 2300) * 0.62 + ridge(x + 7000, z, 1050) * 0.38;
    const stepped = Math.floor(mesa * 6) / 6 + (mesa * 6 % 1) * 0.18;
    h = 86 + stepped * 430 + valueNoise(x, z, 420) * 42;
    const river = valueNoise(x - 5000, z + 4000, 2800);
    if (river > 0.62) h = Math.min(h, 62 + (0.78 - river) * 260); // river floor
  } else {
    const base = route.terrain === "night" ? 150 : 110;
    h = base + ridge(x, z, 2100) * 330 + ridge(x + 9000, z, 950) * 170
      + ridge(x - 4000, z + 7000, 460) * 95 + valueNoise(x, z, 380) * 55;
    const lake = valueNoise(x - 6000, z + 3000, 3000);
    if (lake > 0.68) h = Math.min(h, 78 + (0.78 - lake) * 300); // lake basin
  }
  if (course) {
    const d = distanceToCourse(course, x, z);
    const cap = route.terrain === "coast"
      ? 78 + valueNoise(x + 2000, z, 760) * 58
      : route.terrain === "canyon"
        ? 196 + valueNoise(x, z - 3000, 820) * 96
        : 218 + valueNoise(x, z - 3000, 820) * 88;
    if (d < 1500) {
      const t = Math.max(0, (d - 420) / 1080);
      h = Math.min(h, cap + (h - cap) * t * t);
    }
    const rd = Math.hypot(x - course.runway.x, z - course.runway.z);
    if (rd < 900) {
      const t = Math.max(0, (rd - 330) / 570);
      h = route.runwayAlt + (h - route.runwayAlt) * t * t;
    }
    // Approach corridor: terrain stays below a flyable glide slope.
    const rw = course.runway;
    const f = headingVector(rw.heading);
    const r = rightVector(rw.heading);
    const along = (x - rw.x) * f.x + (z - rw.z) * f.z;
    const lateral = Math.abs((x - rw.x) * r.x + (z - rw.z) * r.z);
    if (along > -2200 && along < 650 && lateral < 860) {
      const capH = rw.alt + Math.max(0, Math.min(80, -along * 0.038));
      const t = Math.max(0, (lateral - 240) / 620);
      h = Math.min(h, capH + (h - capH) * t * t);
    }
  }
  return h;
}

function distanceToCourse(course, x, z) {
  let best = 1e9;
  const pts = course.points;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i].x, az = pts[i].z;
    const bx = pts[i + 1].x, bz = pts[i + 1].z;
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / len2;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) best = d;
  }
  return best;
}

// Build ring positions, thermals and the runway from a route's legs.
// Thermals sit beside alternate legs, offset to one side of the course line
// so riding one is a deliberate detour, never a freebie on the racing line.
export function buildCourse(route, difficulty) {
  let heading = route.startHeading * D2R;
  let x = 0, z = 0;
  const points = [{ x, z }];
  const rings = [];
  const thermals = [];
  route.legs.forEach(([dist, turn, alt], i) => {
    heading += turn * D2R;
    const f = headingVector(heading);
    const r = rightVector(heading);
    if (i % 2 === 0) {
      const side = (i / 2) % 2 === 0 ? 1 : -1;
      thermals.push({
        x: x + f.x * dist * 0.55 + r.x * 210 * side,
        z: z + f.z * dist * 0.55 + r.z * 210 * side,
        radius: 105,
        strength: route.thermal,
        top: alt + 210,
        visited: false,
      });
    }
    x += f.x * dist; z += f.z * dist;
    points.push({ x, z });
    rings.push({
      x, y: alt, z, heading,
      radius: route.ringRadius * difficulty.ringScale,
      state: "pending", // pending | hit | clipped | missed
    });
  });
  const f = headingVector(heading);
  const runway = {
    x: x + f.x * route.finalLeg, z: z + f.z * route.finalLeg,
    heading, alt: route.runwayAlt, length: 460, width: 44,
  };
  points.push({ x: runway.x, z: runway.z });
  return { points, rings, thermals, runway, startHeading: route.startHeading * D2R };
}

export function newFlight(route, difficulty) {
  const course = buildCourse(route, difficulty);
  return {
    route, difficulty, course,
    x: -Math.sin(course.startHeading) * 350,
    z: Math.cos(course.startHeading) * 350,
    y: route.startAlt,
    heading: course.startHeading,
    pitch: 0, bank: 0, speed: 46, throttle: 0.62,
    vy: 0, fuel: route.fuel, hull: 100,
    ringIndex: 0, score: 0, combo: 0, comboTimer: 0,
    time: 0, phase: "rings", // rings | final | landed | crashed
    stall: false, warning: "", warningTimer: 0,
    shake: 0, gust: 0, events: [],
    landing: null, crashReason: "",
    prevRingDist: null, stallHornTimer: 0,
    thermalLift: 0, thermalTime: 0, thermalBonus: 0, inThermal: false,
    windNow: 0, ringDist: 0, ringClosure: 0, ringAlign: 0,
  };
}

const STALL_SPEED = 27; // m/s, about 52 kt

// Lift (m/s) the rising-air columns give at this position, 0 outside them.
export function thermalLiftAt(s) {
  let best = 0, bestThermal = null;
  for (const t of s.course.thermals) {
    const d = Math.hypot(s.x - t.x, s.z - t.z);
    if (d < t.radius && s.y < t.top) {
      const lift = t.strength * (1 - (d / t.radius) * 0.55)
        * Math.min(1, Math.max(0, (t.top - s.y) / 90));
      if (lift > best) { best = lift; bestThermal = t; }
    }
  }
  return { lift: best, thermal: bestThermal };
}

export function stepFlight(s, input, dt, now) {
  s.events.length = 0;
  if (s.phase === "landed" || s.phase === "crashed") return;
  s.time += dt;

  // Rising air first: it decides fuel burn and vertical speed below.
  const { lift, thermal } = thermalLiftAt(s);
  const wasInThermal = s.inThermal;
  s.thermalLift = lift;
  s.inThermal = lift > 1.2;
  if (s.inThermal) {
    s.thermalTime += dt;
    const tick = Math.round(7 * dt * 10) / 10;
    s.score += tick * s.difficulty.scoreScale;
    if (!wasInThermal && thermal && !thermal.visited) {
      thermal.visited = true;
      const bonus = Math.round(120 * s.difficulty.scoreScale);
      s.score += bonus;
      s.thermalBonus += bonus;
      s.events.push({ type: "thermal", bonus, lift, x: s.x, y: s.y, z: s.z });
    } else if (!wasInThermal) {
      s.events.push({ type: "thermal", bonus: 0, lift, x: s.x, y: s.y, z: s.z });
    }
  }

  // Throttle and engine. Soaring in a thermal halves the burn.
  if (input.throttleUp) s.throttle = Math.min(1, s.throttle + dt * 0.55);
  if (input.throttleDown) s.throttle = Math.max(0, s.throttle - dt * 0.55);
  const fuelBurn = (0.16 + s.throttle * 0.5) * s.difficulty.fuelScale
    * (s.inThermal ? 0.5 : 1);
  s.fuel = Math.max(0, s.fuel - fuelBurn * dt);
  const power = s.fuel > 0 ? s.throttle : 0;

  // Bank and turn: a banked wing turns the plane, faster at low speed.
  const targetBank = input.roll * 0.95;
  s.bank += (targetBank - s.bank) * Math.min(1, dt * 3.2);
  const turnRate = Math.tan(s.bank) * 9.8 / Math.max(24, s.speed);
  s.heading = angleWrap(s.heading + turnRate * dt + input.rudder * 0.16 * dt);

  // Pitch with gentle self-levelling; a stall drops the nose for you.
  // A strong thermal holds the nose up a little and softens the stall sink.
  s.stall = s.speed < STALL_SPEED && lift < 3;
  if (s.stall) {
    s.pitch += (-0.34 - s.pitch) * Math.min(1, dt * 1.8);
    s.shake = Math.max(s.shake, 0.5);
    s.stallHornTimer -= dt;
    if (s.stallHornTimer <= 0) { s.events.push({ type: "stall" }); s.stallHornTimer = 0.85; }
  } else {
    s.pitch += input.pitch * dt * 0.62;
    s.pitch += (0 - s.pitch) * dt * 0.22;
  }
  s.pitch = Math.max(-0.5, Math.min(0.42, s.pitch));

  // Speed: thrust against drag and gravity along the flight path.
  const accel = power * 10.5 - (s.speed - 34) * 0.11 - Math.sin(s.pitch) * 6.4;
  s.speed = Math.max(15, Math.min(80, s.speed + accel * dt));

  // Wind: steady route wind plus slow gusts, stronger on Gale.
  const windSpeed = s.route.windSpeed * s.difficulty.windScale;
  s.gust = Math.sin(now * 0.00045) * 0.5 + Math.sin(now * 0.0017 + 2) * 0.5;
  const windNow = windSpeed * (1 + s.gust * 0.45);
  s.windNow = windNow;
  const windVec = headingVector((s.route.windDir + 180) * D2R);
  if (s.difficulty.id === "gale") s.shake = Math.max(s.shake, Math.abs(s.gust) * 0.16);
  if (s.inThermal) s.shake = Math.max(s.shake, 0.07); // gentle thermal buffet

  const f = headingVector(s.heading);
  const groundSpeed = Math.cos(s.pitch) * s.speed;
  s.x += (f.x * groundSpeed + windVec.x * windNow) * dt;
  s.z += (f.z * groundSpeed + windVec.z * windNow) * dt;
  const sink = s.stall ? (STALL_SPEED - s.speed) * 0.55 : 0;
  s.vy = Math.sin(s.pitch) * s.speed - sink + lift;
  s.y += s.vy * dt;
  if (s.y > 980) { s.y = 980; s.pitch = Math.min(s.pitch, 0); }

  if (s.comboTimer > 0) {
    s.comboTimer -= dt;
    if (s.comboTimer <= 0) s.combo = 0;
  }
  if (s.warningTimer > 0) s.warningTimer -= dt;
  s.shake = Math.max(0, s.shake - dt * 1.6);

  updateRingApproach(s, dt);
  checkRing(s);
  checkGround(s);
  updateWarning(s);
}

// Distance / closure rate / alignment error to the next ring, for the HUD
// approach cue. Alignment is the radial offset if you held this line.
function updateRingApproach(s, dt) {
  const ring = s.course.rings[s.ringIndex];
  if (s.phase !== "rings" || !ring) { s.ringDist = 0; s.ringClosure = 0; return; }
  const dist = Math.hypot(ring.x - s.x, ring.y - s.y, ring.z - s.z);
  if (dt > 0 && s.ringDist > 0) {
    const closure = (s.ringDist - dist) / dt;
    s.ringClosure += (closure - s.ringClosure) * Math.min(1, dt * 4);
  }
  s.ringDist = dist;
  const r = rightVector(ring.heading);
  const lateral = (s.x - ring.x) * r.x + (s.z - ring.z) * r.z;
  s.ringLateral = lateral;
  s.ringAlign = Math.hypot(lateral, s.y - ring.y);
}

function warn(s, text) { s.warning = text; s.warningTimer = 2.2; }

function checkRing(s) {
  if (s.phase !== "rings") return;
  const ring = s.course.rings[s.ringIndex];
  if (!ring) { s.phase = "final"; warn(s, "All rings — line up for the runway"); return; }
  const n = headingVector(ring.heading);
  const rel = { x: s.x - ring.x, y: s.y - ring.y, z: s.z - ring.z };
  const along = rel.x * n.x + rel.z * n.z;
  if (s.prevRingDist !== null && s.prevRingDist < 0 && along >= 0) {
    const r = rightVector(ring.heading);
    const lateral = rel.x * r.x + rel.z * r.z;
    const radial = Math.hypot(lateral, rel.y);
    if (radial <= ring.radius) {
      const centred = radial < ring.radius * 0.38;
      s.combo += 1;
      s.comboTimer = 14;
      const points = Math.round((420 + (centred ? 260 : 0)) * (1 + (s.combo - 1) * 0.25)
        * s.difficulty.scoreScale);
      s.score += points;
      ring.state = "hit";
      s.events.push({ type: "ring", combo: s.combo, centred, points, x: ring.x, y: ring.y, z: ring.z });
      advanceRing(s);
    } else if (radial <= ring.radius + 7) {
      s.hull -= 14;
      s.combo = 0;
      s.shake = 1;
      ring.state = "clipped";
      s.events.push({ type: "clip", x: s.x, y: s.y, z: s.z });
      warn(s, "Clipped the ring — hull damaged");
      advanceRing(s);
      if (s.hull <= 0) crash(s, "The wing gave way after one clip too many.");
    } else if (radial <= ring.radius * 3.2) {
      s.combo = 0;
      ring.state = "missed";
      s.events.push({ type: "miss" });
      warn(s, "Ring missed — no points");
      advanceRing(s);
    }
    // Far outside: still pending, the pilot may turn back for it.
  }
  s.prevRingDist = along;
}

function advanceRing(s) {
  s.ringIndex += 1;
  s.prevRingDist = null;
  s.ringDist = 0;
  if (s.ringIndex >= s.course.rings.length) {
    s.phase = "final";
    warn(s, "All rings done — land on the lit strip");
    s.events.push({ type: "final" });
  }
}

export function runwayLocal(s) {
  const rw = s.course.runway;
  const f = headingVector(rw.heading);
  const r = rightVector(rw.heading);
  const dx = s.x - rw.x, dz = s.z - rw.z;
  return {
    along: dx * f.x + dz * f.z,       // 0 at centre, + past the far end
    lateral: dx * r.x + dz * r.z,
    headingDiff: Math.abs(angleWrap(s.heading - rw.heading)),
  };
}

function checkGround(s) {
  const ground = terrainHeight(s.route, s.x, s.z, s.course);
  const rw = s.course.runway;
  const local = runwayLocal(s);
  const overStrip = Math.abs(local.along) <= rw.length / 2
    && Math.abs(local.lateral) <= rw.width / 2 + 4;
  if (overStrip && s.y <= rw.alt + 2.2) {
    const descent = -s.vy;
    if (descent > 7) return crash(s, "You arrived like a dropped piano — too steep.");
    if (s.speed > 54) return crash(s, "Too fast: the strip ran out under you.");
    if (local.headingDiff > 0.62) return crash(s, "Sideways onto the strip is not a landing.");
    if (Math.abs(s.bank) > 0.55) return crash(s, "A wingtip caught the ground first.");
    const smoothness = Math.max(0, 1 - descent / 6);
    const centre = Math.max(0, 1 - Math.abs(local.lateral) / (rw.width / 2));
    const speedScore = Math.max(0, 1 - Math.abs(s.speed - 34) / 26);
    const landingPoints = Math.round((500 + smoothness * 700 + centre * 400 + speedScore * 300)
      * s.difficulty.scoreScale);
    const timeBonus = Math.max(0, Math.round((s.route.par - s.time) * 9));
    const fuelBonus = Math.round(s.fuel * 4);
    const hullBonus = Math.round(s.hull * 3);
    s.score += landingPoints + timeBonus + fuelBonus + hullBonus;
    s.y = rw.alt + 2.2;
    s.phase = "landed";
    s.landing = { smoothness, centre, speedScore, landingPoints, timeBonus, fuelBonus, hullBonus, descent };
    s.events.push({ type: "landed" });
    return;
  }
  if (s.y <= ground + 2) {
    if (ground <= 1) crash(s, "The sea is not a runway. The mail is damp now.");
    else if (s.stall) crash(s, "Stalled into the hillside — keep the nose down and speed up.");
    else if (s.route.terrain === "canyon") crash(s, "Mesa wall, meet biplane. The canyon keeps the mail.");
    else crash(s, "Terrain wins. The mail plane is part of the landscape now.");
  }
}

function crash(s, reason) {
  if (s.phase === "crashed" || s.phase === "landed") return;
  s.phase = "crashed";
  s.crashReason = reason;
  s.shake = 1.4;
  s.events.push({ type: "crashed", x: s.x, y: s.y, z: s.z });
}

function updateWarning(s) {
  if (s.phase === "landed" || s.phase === "crashed") return;
  if (s.stall) { s.warning = "STALL — nose down, add power"; s.warningTimer = 0.4; return; }
  const ground = terrainHeight(s.route, s.x, s.z, s.course);
  if (s.y - ground < 42 && s.vy < -3 && s.phase === "rings") {
    s.warning = "TERRAIN — pull up"; s.warningTimer = 0.4; return;
  }
  if (s.fuel <= 0) { s.warning = "ENGINE OUT — glide to the strip"; s.warningTimer = 0.4; return; }
  if (s.fuel < 16 && s.warningTimer <= 0) warn(s, "Low fuel — ride a thermal, throttle discipline");
}

export function gradeFor(s) {
  const maxRings = s.course.rings.length;
  const hit = s.course.rings.filter((r) => r.state === "hit").length;
  const ratio = s.score / (maxRings * 780 * s.difficulty.scoreScale + 1900 * s.difficulty.scoreScale);
  if (hit === maxRings && ratio > 0.72) return "S";
  if (ratio > 0.58) return "A";
  if (ratio > 0.42) return "B";
  if (ratio > 0.26) return "C";
  return "D";
}

export function objectivePoint(s) {
  if (s.phase === "rings") {
    const ring = s.course.rings[s.ringIndex];
    if (ring) return { x: ring.x, y: ring.y, z: ring.z, label: `Ring ${s.ringIndex + 1}/${s.course.rings.length}` };
  }
  const rw = s.course.runway;
  return { x: rw.x, y: rw.alt + 30, z: rw.z, label: "Runway" };
}
