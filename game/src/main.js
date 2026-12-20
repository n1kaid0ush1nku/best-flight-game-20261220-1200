// Aurora Ridge Flight — an original chase-view flight game on a 2D canvas.
// Fly through 12 glowing sky rings strung over a mountain valley, then line
// up and land on the runway. Keyboard: W/S pitch, A/D bank and turn,
// Shift/Ctrl throttle, Space boost, P pause, R restart, Enter start.
// Mouse: hold and move to steer toward the pointer. Touch: drag to steer,
// two-finger tap toggles boost.
//
// The world is a flat ground plane with procedural ridge heights; the view is
// a simple perspective projection from a chase camera behind the aircraft.
// ?shot=start|play|landing|end stages deterministic scenes for screenshots.

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const params = new URLSearchParams(location.search);
const shot = params.get("shot");

let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener("resize", resize); resize();

// ---------- deterministic scenery ----------
function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function ridgeHeight(x, z) {
  // Valley floor near the runway (x≈0), ridges rising to both sides.
  const side = Math.max(0, Math.abs(x) - 460) / 1150;
  const ridge = side * side * 400;
  const bumps = Math.sin(x * 0.004 + z * 0.0016) * 26 + Math.cos(z * 0.003 - x * 0.002) * 20;
  const peaks = Math.max(0, Math.sin(z * 0.0009 + Math.sign(x) * 1.7)) * side * 160;
  return Math.max(0, ridge + peaks + bumps * Math.min(1, side + 0.15));
}

const RING_COUNT = 12;
const rings = [];
for (let i = 0; i < RING_COUNT; i++) {
  const t = i / (RING_COUNT - 1);
  rings.push({
    x: Math.sin(t * Math.PI * 2.2) * 420,
    y: 150 + Math.sin(t * Math.PI * 3) * 70 + t * 40,
    z: 700 + i * 620,
    r: 62, passed: false,
  });
}
const RUNWAY = { x: 0, z0: 8600, z1: 9600, halfWidth: 34 };
const clouds = [];
for (let i = 0; i < 90; i++) {
  clouds.push({ x: (hash(i * 3 + 1) - 0.5) * 4200, y: 330 + hash(i * 3 + 2) * 260, z: hash(i * 3 + 3) * 10500, s: 90 + hash(i * 7) * 190 });
}
const trees = [];
for (let i = 0; i < 420; i++) {
  const x = (hash(i * 5 + 1) - 0.5) * 2600, z = hash(i * 5 + 2) * 10200;
  if (Math.abs(x) < 90 && z > RUNWAY.z0 - 300) continue;
  trees.push({ x, z, s: 9 + hash(i * 5 + 3) * 12 });
}

// ---------- state ----------
const S = {
  mode: "title", // title | play | paused | landed | crashed
  x: 0, y: 120, z: 0, heading: 0, pitch: 0, roll: 0,
  speed: 92, throttle: 0.55, boost: false,
  ringIndex: 0, score: 0, time: 0, message: "", messageT: 0,
  shake: 0, best: Number(localStorage.getItem("aurora-ridge-best") || 0),
};
function reset() {
  S.x = 0; S.y = 120; S.z = 0; S.heading = 0; S.pitch = 0; S.roll = 0;
  S.speed = 92; S.throttle = 0.55; S.boost = false;
  S.ringIndex = 0; S.score = 0; S.time = 0; S.message = ""; S.shake = 0;
  for (const r of rings) r.passed = false;
}
function say(text) { S.message = text; S.messageT = 3.2; statusEl.textContent = text; }

// ---------- audio (procedural, no assets) ----------
let audio = null, engineOsc = null, engineGain = null;
function ensureAudio() {
  if (audio) { if (audio.state === "suspended") audio.resume(); return; }
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = audio.createOscillator(); engineOsc.type = "sawtooth";
    const filter = audio.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 420;
    engineGain = audio.createGain(); engineGain.gain.value = 0.0;
    engineOsc.connect(filter).connect(engineGain).connect(audio.destination);
    engineOsc.start();
  } catch (e) { audio = null; }
}
function chime(freq, dur = 0.35, gain = 0.12) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = "sine"; o.frequency.value = freq;
  g.gain.setValueAtTime(gain, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
  o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
}

// ---------- input ----------
const keys = new Set();
let pointer = null;
window.addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  keys.add(e.code); ensureAudio();
  if (e.code === "Enter" && (S.mode === "title" || S.mode === "landed" || S.mode === "crashed")) startFlight();
  if (e.code === "KeyR") { reset(); S.mode = "play"; say("New flight — ring 1 ahead"); }
  if (e.code === "KeyP" && (S.mode === "play" || S.mode === "paused")) S.mode = S.mode === "play" ? "paused" : "play";
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
canvas.addEventListener("pointerdown", (e) => { pointer = { x: e.clientX, y: e.clientY }; ensureAudio(); if (S.mode === "title") startFlight(); });
canvas.addEventListener("pointermove", (e) => { if (pointer) { pointer.x = e.clientX; pointer.y = e.clientY; } });
window.addEventListener("pointerup", () => { pointer = null; });
function startFlight() { reset(); S.mode = "play"; say("Thread the glowing rings, then land on the runway"); }

// ---------- simulation ----------
function step(dt) {
  if (S.mode !== "play") return;
  S.time += dt;
  if (S.messageT > 0) S.messageT -= dt;

  let pitchIn = 0, rollIn = 0;
  if (keys.has("KeyW") || keys.has("ArrowUp")) pitchIn += 1;
  if (keys.has("KeyS") || keys.has("ArrowDown")) pitchIn -= 1;
  if (keys.has("KeyA") || keys.has("ArrowLeft")) rollIn -= 1;
  if (keys.has("KeyD") || keys.has("ArrowRight")) rollIn += 1;
  if (pointer) {
    rollIn += Math.max(-1, Math.min(1, (pointer.x - W / 2) / (W * 0.28)));
    pitchIn += Math.max(-1, Math.min(1, (H / 2 - pointer.y) / (H * 0.28)));
  }
  if (keys.has("ShiftLeft") || keys.has("ShiftRight")) S.throttle = Math.min(1, S.throttle + dt * 0.7);
  if (keys.has("ControlLeft") || keys.has("ControlRight")) S.throttle = Math.max(0, S.throttle - dt * 0.7);
  S.boost = keys.has("Space");

  const targetRoll = rollIn * 0.95;
  S.roll += (targetRoll - S.roll) * Math.min(1, dt * 5);
  S.heading += Math.sin(S.roll) * dt * 0.85;
  const targetPitch = pitchIn * 0.42;
  S.pitch += (targetPitch - S.pitch) * Math.min(1, dt * 3.2);

  const targetSpeed = 46 + S.throttle * 128 + (S.boost ? 62 : 0) - Math.sin(S.pitch) * 38;
  S.speed += (targetSpeed - S.speed) * Math.min(1, dt * 0.9);
  S.speed = Math.max(28, S.speed);

  const vx = Math.sin(S.heading) * Math.cos(S.pitch) * S.speed;
  const vz = Math.cos(S.heading) * Math.cos(S.pitch) * S.speed;
  const vy = Math.sin(S.pitch) * S.speed - Math.max(0, 52 - S.speed) * 0.55; // stall sink
  S.x += vx * dt; S.z += vz * dt; S.y += vy * dt;
  S.x = Math.max(-2400, Math.min(2400, S.x));
  S.y = Math.min(900, S.y);

  // ring check: crossing the ring plane within its radius
  const ring = rings[S.ringIndex];
  if (ring && Math.abs(S.z - ring.z) < S.speed * dt + 6 && Math.abs(S.heading) < 1.2) {
    const dx = S.x - ring.x, dy = S.y - ring.y;
    if (dx * dx + dy * dy < ring.r * ring.r) {
      ring.passed = true; S.ringIndex++;
      const gained = 400 + Math.round(S.speed);
      S.score += gained;
      chime(660 + S.ringIndex * 40); setTimeout(() => chime(990 + S.ringIndex * 40), 90);
      say(S.ringIndex >= RING_COUNT ? "All rings clear — line up for the runway!" : `Ring ${S.ringIndex} of ${RING_COUNT}  +${gained}`);
    }
  }

  // ground / landing
  const ground = ridgeHeight(S.x, S.z);
  const onRunway = Math.abs(S.x - RUNWAY.x) < RUNWAY.halfWidth && S.z > RUNWAY.z0 && S.z < RUNWAY.z1;
  if (S.y <= ground + 4) {
    if (onRunway && ground < 6 && Math.abs(S.pitch) < 0.16 && Math.abs(S.roll) < 0.35 && S.speed < 150) {
      S.y = 4; S.mode = "landed";
      const bonus = S.ringIndex * 250 + Math.max(0, 3000 - Math.round(S.time) * 8) + (S.ringIndex >= RING_COUNT ? 2000 : 0);
      S.score += bonus;
      if (S.score > S.best) { S.best = S.score; localStorage.setItem("aurora-ridge-best", String(S.best)); }
      chime(523); setTimeout(() => chime(659), 140); setTimeout(() => chime(784), 280);
      say("Touchdown on Aurora Ridge strip");
    } else {
      S.mode = "crashed"; S.shake = 1;
      chime(90, 0.7, 0.25);
      say(onRunway ? "Hard arrival — flare gently and slow down" : "You clipped the terrain");
    }
  }
  if (S.z > 11200) { S.heading += Math.PI; S.z = 11200; say("Turned back toward the valley"); }

  if (engineOsc && audio) {
    engineOsc.frequency.value = 55 + S.throttle * 85 + (S.boost ? 30 : 0);
    engineGain.gain.value = S.mode === "play" ? 0.028 + S.throttle * 0.03 : 0.0;
  }
}

// ---------- projection ----------
function project(x, y, z) {
  // Camera sits behind and above the aircraft, looking along heading.
  const camBack = 46, camUp = 15;
  const cx = S.x - Math.sin(S.heading) * camBack;
  const cy = S.y + camUp, cz = S.z - Math.cos(S.heading) * camBack;
  const dx = x - cx, dy = y - cy, dz = z - cz;
  const sinH = Math.sin(-S.heading), cosH = Math.cos(-S.heading);
  const rx = dx * cosH - dz * sinH;
  const rz = dx * sinH + dz * cosH;
  if (rz < 4) return null;
  const f = H * 1.05;
  return { x: W / 2 + (rx / rz) * f, y: H * 0.46 - (dy / rz) * f, s: f / rz, depth: rz };
}
function poly(points, fill) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}

// ---------- rendering ----------
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#2e6fb7"); g.addColorStop(0.45, "#7db8dd");
  g.addColorStop(0.72, "#cfe7f2"); g.addColorStop(1, "#f6e3c2");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sun with halo
  const sunX = W * 0.78, sunY = H * 0.16;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 150);
  halo.addColorStop(0, "rgba(255,246,200,0.95)"); halo.addColorStop(0.25, "rgba(255,230,160,0.45)"); halo.addColorStop(1, "rgba(255,230,160,0)");
  ctx.fillStyle = halo; ctx.fillRect(sunX - 160, sunY - 160, 320, 320);
  ctx.fillStyle = "#fff7d6"; ctx.beginPath(); ctx.arc(sunX, sunY, 26, 0, Math.PI * 2); ctx.fill();
}
function drawTerrain() {
  ctx.fillStyle = "#6da85e"; ctx.fillRect(0, H * 0.52, W, H * 0.48);
  const stepZ = 260, half = 3000, rows = 26;
  const zStart = Math.floor((S.z - 200) / stepZ) * stepZ;
  for (let r = rows - 1; r >= 0; r--) {
    const z0 = zStart + r * stepZ, z1 = z0 + stepZ;
    const cols = 22;
    for (let c = 0; c < cols; c++) {
      const x0 = -half + (c / cols) * half * 2, x1 = -half + ((c + 1) / cols) * half * 2;
      const p = [project(x0, ridgeHeight(x0, z0), z0), project(x1, ridgeHeight(x1, z0), z0),
                 project(x1, ridgeHeight(x1, z1), z1), project(x0, ridgeHeight(x0, z1), z1)];
      if (p.some((q) => !q)) continue;
      const hAvg = (ridgeHeight(x0, z0) + ridgeHeight(x1, z1)) / 2;
      const shade = Math.max(0, 1 - r / rows * 0.55);
      let col;
      if (hAvg > 430) col = `rgb(${235 * shade + 40},${240 * shade + 30},${248 * shade + 20})`;       // snow
      else if (hAvg > 240) col = `rgb(${118 * shade + 30},${112 * shade + 34},${104 * shade + 36})`; // rock
      else if (hAvg > 70) col = `rgb(${74 * shade + 22},${122 * shade + 30},${66 * shade + 22})`;    // pine slopes
      else col = ((c + r) % 2 === 0)
        ? `rgb(${96 * shade + 26},${158 * shade + 34},${82 * shade + 24})`
        : `rgb(${84 * shade + 24},${144 * shade + 32},${74 * shade + 22})`;                            // meadow checks
      poly(p, col);
    }
  }
  // river ribbon down the valley
  ctx.strokeStyle = "rgba(70,150,210,0.85)"; ctx.lineCap = "round";
  for (let z = zStart; z < zStart + rows * stepZ; z += 130) {
    const a = project(Math.sin(z * 0.0011) * 180 - 240, 1.5, z);
    const b = project(Math.sin((z + 130) * 0.0011) * 180 - 240, 1.5, z + 130);
    if (!a || !b) continue;
    ctx.lineWidth = Math.max(1, 26 * a.s * 0.12);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
}
function drawRunway() {
  const corners = [project(-RUNWAY.halfWidth, 1, RUNWAY.z0), project(RUNWAY.halfWidth, 1, RUNWAY.z0),
                   project(RUNWAY.halfWidth, 1, RUNWAY.z1), project(-RUNWAY.halfWidth, 1, RUNWAY.z1)];
  if (corners.some((p) => !p)) return;
  poly(corners, "#3c4148");
  // threshold stripes + centreline
  ctx.fillStyle = "#f4f6f8";
  for (let i = -2; i <= 2; i++) {
    const a = project(i * 12 - 3, 1.4, RUNWAY.z0 + 14), b = project(i * 12 + 3, 1.4, RUNWAY.z0 + 14);
    const c = project(i * 12 + 3, 1.4, RUNWAY.z0 + 74), d = project(i * 12 - 3, 1.4, RUNWAY.z0 + 74);
    if (a && b && c && d) poly([a, b, c, d], "#f4f6f8");
  }
  for (let z = RUNWAY.z0 + 120; z < RUNWAY.z1 - 60; z += 120) {
    const a = project(-2.2, 1.4, z), b = project(2.2, 1.4, z), c = project(2.2, 1.4, z + 56), d = project(-2.2, 1.4, z + 56);
    if (a && b && c && d) poly([a, b, c, d], "#e8ecf0");
  }
  // edge lights
  for (let z = RUNWAY.z0; z <= RUNWAY.z1; z += 125) {
    for (const side of [-1, 1]) {
      const p = project(side * (RUNWAY.halfWidth + 7), 3, z);
      if (!p) continue;
      ctx.fillStyle = "#ffd76a";
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, 3.2 * p.s * 0.14), 0, Math.PI * 2); ctx.fill();
    }
  }
  // approach beacon
  const beacon = project(0, 26, RUNWAY.z0 - 60);
  if (beacon && S.ringIndex >= RING_COUNT) {
    const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 180);
    ctx.fillStyle = `rgba(80,255,170,${pulse})`;
    ctx.beginPath(); ctx.arc(beacon.x, beacon.y, Math.max(3, 9 * beacon.s * 0.14), 0, Math.PI * 2); ctx.fill();
  }
}
function drawTreesAndClouds() {
  const sortedTrees = trees.filter((t) => t.z > S.z - 60 && t.z < S.z + 5200).sort((a, b) => b.z - a.z);
  for (const t of sortedTrees) {
    const base = project(t.x, ridgeHeight(t.x, t.z), t.z);
    if (!base) continue;
    const h = t.s * base.s * 0.16, w = h * 0.42;
    if (h < 1.2) continue;
    ctx.fillStyle = "#5a4230"; ctx.fillRect(base.x - w * 0.07, base.y - h * 0.22, w * 0.14, h * 0.22);
    ctx.fillStyle = "#24563a";
    ctx.beginPath(); ctx.moveTo(base.x, base.y - h); ctx.lineTo(base.x - w / 2, base.y - h * 0.18); ctx.lineTo(base.x + w / 2, base.y - h * 0.18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#2e6b47";
    ctx.beginPath(); ctx.moveTo(base.x, base.y - h * 0.82); ctx.lineTo(base.x - w * 0.38, base.y - h * 0.34); ctx.lineTo(base.x + w * 0.38, base.y - h * 0.34); ctx.closePath(); ctx.fill();
  }
  const sortedClouds = clouds.filter((c) => c.z > S.z - 200 && c.z < S.z + 9000).sort((a, b) => b.z - a.z);
  for (const c of sortedClouds) {
    const p = project(c.x, c.y, c.z);
    if (!p) continue;
    const w = c.s * p.s * 0.55;
    if (w < 6) continue;
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    for (const [ox, oy, r] of [[-0.32, 0.05, 0.3], [0, -0.08, 0.42], [0.34, 0.04, 0.32], [0.05, 0.12, 0.36]]) {
      ctx.beginPath(); ctx.ellipse(p.x + ox * w, p.y + oy * w, r * w, r * w * 0.52, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}
function drawRings() {
  const now = performance.now() / 1000;
  for (let i = rings.length - 1; i >= 0; i--) {
    const ring = rings[i];
    if (ring.passed || ring.z < S.z - 120) continue;
    const p = project(ring.x, ring.y, ring.z);
    if (!p) continue;
    const radius = ring.r * p.s * 0.92;
    if (radius < 2) continue;
    const isNext = i === S.ringIndex;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(Math.max(0.18, Math.abs(Math.cos(S.heading))), 1);
    ctx.lineWidth = Math.max(2, radius * 0.09);
    if (ring.passed) ctx.strokeStyle = "rgba(120,230,160,0.35)";
    else if (isNext) {
      const pulse = 0.75 + 0.25 * Math.sin(now * 5);
      ctx.strokeStyle = `rgba(255,190,60,${pulse})`;
      ctx.shadowColor = "rgba(255,170,40,0.9)"; ctx.shadowBlur = 24;
    } else ctx.strokeStyle = "rgba(90,200,255,0.75)";
    ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0;
    // chevrons on the next ring
    if (isNext) {
      ctx.fillStyle = "rgba(255,190,60,0.95)";
      for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        const cxp = Math.cos(a) * radius, cyp = Math.sin(a) * radius;
        ctx.beginPath(); ctx.arc(cxp, cyp, Math.max(2.5, radius * 0.07), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
    if (isNext && radius > 14) {
      ctx.fillStyle = "rgba(20,40,60,0.75)";
      ctx.font = `700 ${Math.max(12, Math.min(22, radius * 0.34))}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(String(i + 1), p.x, p.y + 6);
    }
  }
}
function drawAircraft() {
  const cx = W / 2, cy = H * 0.60 + Math.sin(performance.now() / 420) * 3;
  const scale = Math.min(W, H) / 620;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-S.roll * 0.82);
  ctx.scale(scale, scale);
  // contrails when boosting
  if (S.boost && S.mode === "play") {
    ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = 5; ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 118, 26); ctx.quadraticCurveTo(side * 132, 74, side * 120, 132); ctx.stroke();
    }
  }
  // wings
  const wingGrad = ctx.createLinearGradient(-150, 0, 150, 0);
  wingGrad.addColorStop(0, "#c33d4e"); wingGrad.addColorStop(0.5, "#e8556a"); wingGrad.addColorStop(1, "#c33d4e");
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-152, 34); ctx.lineTo(-30, 2); ctx.lineTo(30, 2); ctx.lineTo(152, 34);
  ctx.lineTo(146, 50); ctx.lineTo(28, 26); ctx.lineTo(-28, 26); ctx.lineTo(-146, 50);
  ctx.closePath(); ctx.fill();
  // wing tips + nav lights
  ctx.fillStyle = "#ffd76a";
  ctx.fillRect(-156, 30, 10, 18); ctx.fillRect(146, 30, 10, 18);
  ctx.fillStyle = "#ff4444"; ctx.beginPath(); ctx.arc(-152, 40, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#44ff88"; ctx.beginPath(); ctx.arc(152, 40, 5, 0, Math.PI * 2); ctx.fill();
  // tail
  ctx.fillStyle = "#b23246";
  ctx.beginPath(); ctx.moveTo(-52, 62); ctx.lineTo(52, 62); ctx.lineTo(38, 78); ctx.lineTo(-38, 78); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(7, 74); ctx.lineTo(-7, 74); ctx.closePath(); ctx.fill();
  // fuselage
  const bodyGrad = ctx.createLinearGradient(0, -64, 0, 84);
  bodyGrad.addColorStop(0, "#fdfdfd"); bodyGrad.addColorStop(0.55, "#dfe6ec"); bodyGrad.addColorStop(1, "#aebbc6");
  ctx.fillStyle = bodyGrad;
  ctx.beginPath(); ctx.ellipse(0, 8, 27, 78, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(70,90,110,0.35)"; ctx.lineWidth = 2; ctx.stroke();
  // cheatline
  ctx.fillStyle = "#e8556a";
  ctx.beginPath(); ctx.ellipse(0, 34, 25, 34, 0, 0, Math.PI); ctx.fill();
  // canopy
  const canopy = ctx.createLinearGradient(0, -52, 0, 6);
  canopy.addColorStop(0, "#bfe6ff"); canopy.addColorStop(1, "#2e6fb7");
  ctx.fillStyle = canopy;
  ctx.beginPath(); ctx.ellipse(0, -24, 17, 32, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath(); ctx.ellipse(-6, -36, 6, 15, -0.35, 0, Math.PI * 2); ctx.fill();
  // propeller blur
  ctx.strokeStyle = "rgba(40,50,60,0.28)"; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.ellipse(0, -70, 44, 9, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#39434e"; ctx.beginPath(); ctx.arc(0, -70, 8, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function gauge(x, y, r, label, value, min, max, unit) {
  ctx.save();
  ctx.fillStyle = "rgba(12,24,38,0.78)";
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(160,210,255,0.8)"; ctx.lineWidth = 2; ctx.stroke();
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  ctx.strokeStyle = "#ffd76a"; ctx.lineWidth = 3;
  const ang = a0 + (a1 - a0) * t;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ang) * r * 0.78, y + Math.sin(ang) * r * 0.78); ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = "#cfe7f8"; ctx.font = `600 ${Math.max(10, r * 0.3)}px system-ui, sans-serif`;
  ctx.fillText(label, x, y + r * 0.52);
  ctx.fillStyle = "#ffffff"; ctx.font = `700 ${Math.max(12, r * 0.38)}px system-ui, sans-serif`;
  ctx.fillText(`${Math.round(value)}${unit}`, x, y - r * 0.28);
  ctx.restore();
}
function drawHUD() {
  const headingDeg = ((S.heading * 180 / Math.PI) % 360 + 360) % 360;
  // top strip: compass tape
  ctx.fillStyle = "rgba(12,24,38,0.62)";
  ctx.fillRect(W / 2 - 190, 14, 380, 40);
  ctx.strokeStyle = "rgba(160,210,255,0.55)"; ctx.strokeRect(W / 2 - 190, 14, 380, 40);
  ctx.textAlign = "center"; ctx.font = "700 15px system-ui, sans-serif";
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round(headingDeg / 15) * 15 + d) % 360 + 360) % 360;
    const x = W / 2 + d * 3.1;
    ctx.fillStyle = deg % 45 === 0 ? "#ffd76a" : "#cfe7f8";
    ctx.fillText(deg % 45 === 0 ? dirs[deg / 45] : String(deg), x, 40);
  }
  ctx.fillStyle = "#ff5964";
  ctx.beginPath(); ctx.moveTo(W / 2 - 7, 14); ctx.lineTo(W / 2 + 7, 14); ctx.lineTo(W / 2, 26); ctx.closePath(); ctx.fill();

  // gauges: airspeed, altitude, throttle
  const r = Math.max(44, Math.min(62, H * 0.085));
  gauge(r + 22, H - r - 20, r, "KNOTS", S.speed * 1.94, 0, 460, "");
  gauge(r * 3 + 44, H - r - 20, r, "ALT FT", S.y * 3.28, 0, 3000, "");
  gauge(W - r - 22, H - r - 20, r, "THR %", S.throttle * 100, 0, 100, "");

  // attitude indicator
  const ax = W - r * 3 - 44, ay = H - r - 20;
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, ay, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(ax, ay); ctx.rotate(-S.roll);
  const pitchPx = S.pitch * r * 1.5;
  ctx.fillStyle = "#3d8fd1"; ctx.fillRect(-r * 1.4, -r * 1.4 + pitchPx, r * 2.8, r * 1.4);
  ctx.fillStyle = "#8a6844"; ctx.fillRect(-r * 1.4, pitchPx, r * 2.8, r * 1.4);
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r, pitchPx); ctx.lineTo(r, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = "rgba(160,210,255,0.8)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(ax, ay, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = "#ffd76a"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(ax - r * 0.55, ay); ctx.lineTo(ax - r * 0.18, ay); ctx.moveTo(ax + r * 0.18, ay); ctx.lineTo(ax + r * 0.55, ay); ctx.stroke();

  // mission panel
  ctx.fillStyle = "rgba(12,24,38,0.68)";
  ctx.fillRect(16, 14, 238, 104);
  ctx.strokeStyle = "rgba(160,210,255,0.5)"; ctx.strokeRect(16, 14, 238, 104);
  ctx.textAlign = "left"; ctx.fillStyle = "#ffd76a";
  ctx.font = "800 17px system-ui, sans-serif";
  ctx.fillText("AURORA RIDGE FLIGHT", 28, 40);
  ctx.fillStyle = "#eaf4fc"; ctx.font = "600 15px system-ui, sans-serif";
  ctx.fillText(`Rings  ${S.ringIndex} / ${RING_COUNT}`, 28, 66);
  ctx.fillText(`Score  ${S.score}`, 28, 88);
  const mm = String(Math.floor(S.time / 60)).padStart(2, "0"), ss = String(Math.floor(S.time % 60)).padStart(2, "0");
  ctx.fillText(`Time  ${mm}:${ss}   Best  ${S.best}`, 28, 110);

  // next-objective arrow + distance
  const target = S.ringIndex < RING_COUNT ? rings[S.ringIndex] : { x: 0, y: 30, z: RUNWAY.z0 + 300 };
  const dx = target.x - S.x, dz = target.z - S.z;
  const dist = Math.round(Math.hypot(dx, dz));
  const bearing = Math.atan2(dx, dz);
  let rel = bearing - S.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  ctx.save();
  ctx.translate(W - 70, 76); ctx.rotate(rel);
  ctx.fillStyle = "#ffd76a";
  ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(13, 14); ctx.lineTo(0, 6); ctx.lineTo(-13, 14); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.textAlign = "center"; ctx.fillStyle = "#eaf4fc"; ctx.font = "700 14px system-ui, sans-serif";
  ctx.fillText(S.ringIndex < RING_COUNT ? `ring ${dist} m` : `runway ${dist} m`, W - 70, 128);

  if (S.messageT > 0 && S.message) {
    ctx.font = "800 24px system-ui, sans-serif";
    const w = ctx.measureText(S.message).width + 44;
    ctx.fillStyle = "rgba(12,24,38,0.72)";
    ctx.fillRect(W / 2 - w / 2, H * 0.16, w, 44);
    ctx.fillStyle = "#ffe9a8"; ctx.textAlign = "center";
    ctx.fillText(S.message, W / 2, H * 0.16 + 30);
  }
  // stall warning
  if (S.mode === "play" && S.speed < 56) {
    ctx.fillStyle = Math.floor(performance.now() / 300) % 2 ? "#ff5964" : "#ffd76a";
    ctx.font = "900 26px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillText("STALL — NOSE DOWN / THROTTLE UP", W / 2, H * 0.30);
  }
}
function panel(title, lines) {
  ctx.fillStyle = "rgba(10,22,36,0.66)"; ctx.fillRect(0, 0, W, H);
  const w = Math.min(640, W - 48), h = 118 + lines.length * 30;
  const x = W / 2 - w / 2, y = H / 2 - h / 2;
  ctx.fillStyle = "rgba(14,30,48,0.94)"; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#ffd76a"; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd76a"; ctx.font = "900 40px system-ui, sans-serif";
  ctx.fillText(title, W / 2, y + 58);
  ctx.fillStyle = "#eaf4fc"; ctx.font = "600 18px system-ui, sans-serif";
  lines.forEach((line, i) => ctx.fillText(line, W / 2, y + 102 + i * 30));
}
function draw() {
  ctx.save();
  if (S.shake > 0) { ctx.translate((Math.random() - 0.5) * 14 * S.shake, (Math.random() - 0.5) * 14 * S.shake); S.shake *= 0.9; }
  drawSky(); drawTerrain(); drawRunway(); drawTreesAndClouds(); drawRings(); drawAircraft();
  ctx.restore();
  drawHUD();
  if (S.mode === "title") panel("AURORA RIDGE FLIGHT", [
    "Thread 12 sky rings over the mountain valley,",
    "then flare and land on the lit runway.",
    "W/S pitch · A/D bank · Shift/Ctrl throttle · Space boost",
    "Mouse or touch drag also steers. P pauses, R restarts.",
    S.best ? `Best score ${S.best}` : "Press Enter or click to take off",
  ]);
  else if (S.mode === "paused") panel("PAUSED", ["Press P to keep flying", `Rings ${S.ringIndex}/${RING_COUNT} · Score ${S.score}`]);
  else if (S.mode === "landed") panel("TOUCHDOWN!", [
    `Rings ${S.ringIndex}/${RING_COUNT} · Time ${Math.round(S.time)} s`,
    `Final score ${S.score}${S.score >= S.best ? " — new best!" : ` · Best ${S.best}`}`,
    "Press Enter to fly again",
  ]);
  else if (S.mode === "crashed") panel("FLIGHT ENDED", [
    S.message || "You clipped the terrain",
    `Rings ${S.ringIndex}/${RING_COUNT} · Score ${S.score}`,
    "Press Enter to try again",
  ]);
}

// staged scenes for screenshots
if (shot === "start") { reset(); S.mode = "title"; }
else if (shot === "play") {
  reset(); S.mode = "play"; S.x = rings[2].x - 40; S.y = rings[2].y + 6; S.z = rings[2].z - 760;
  S.ringIndex = 2; rings[0].passed = rings[1].passed = true; S.score = 1150; S.time = 64; S.roll = 0.18;
  say("Ring 3 ahead — hold her steady");
} else if (shot === "landing") {
  reset(); S.mode = "play"; S.x = 6; S.y = 40; S.z = RUNWAY.z0 - 270;
  S.ringIndex = RING_COUNT; rings.forEach((r) => (r.passed = true));
  S.score = 6840; S.time = 212; S.throttle = 0.32; S.speed = 74; S.pitch = -0.05;
  say("All rings clear — line up for the runway!");
} else if (shot === "end") {
  reset(); S.mode = "landed"; S.x = 0; S.y = 4; S.z = RUNWAY.z0 + 420;
  S.ringIndex = RING_COUNT; rings.forEach((r) => (r.passed = true));
  S.score = 9240; S.best = 9240; S.time = 238; S.speed = 38; S.throttle = 0.08;
}

let last = performance.now(), acc = 0;
function frame(now) {
  acc += Math.min(0.1, (now - last) / 1000); last = now;
  const dt = 1 / 60;
  while (acc >= dt) { if (!shot) step(dt); acc -= dt; }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
