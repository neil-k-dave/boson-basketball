import { WIDTH, HEIGHT, Wall, Hoop, Emitter, Particle } from "./physics.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const levelSelect = document.getElementById("levelSelect");
const btnMode = document.getElementById("btnMode");
const btnPlay = document.getElementById("btnPlay");
const btnReset = document.getElementById("btnReset");
const btnClear = document.getElementById("btnClear");
const btnVortex = document.getElementById("btnVortex");
const btnDrag = document.getElementById("btnDrag");
const btnDownload = document.getElementById("btnDownload");
const fileInput = document.getElementById("fileInput");
const statusEl = document.getElementById("status");

let state = "PLAY"; // "PLAY" | "EDITOR"
let simulating = false;
let won = false;
let dragMode = false;
let dragging = null;

let levelWidth = WIDTH;
let levelHeight = HEIGHT;
let zoom = 1.0;

let forceMode = "mixed";
let isVortexMode = true;
let activeSign = 1.0;
let maxAttractors = 3;
let maxRepellers = 2;
let chargeVal = 1500;
let currentLevelName = "custom_level.json";

let hoop = new Hoop(1000, 400, 180);
let particle = new Particle(200, 400, 0, 0);
let emitters = [];
let walls = [];
let trail = [];
let mouseWorld = { x: 600, y: 400 };
let mouseInBounds = false;

function setStatus(msg) { statusEl.textContent = msg; }

function loadLevelData(data, name = "custom.json") {
  levelWidth = data.world_width ?? WIDTH;
  levelHeight = data.world_height ?? HEIGHT;
  zoom = Math.min(1.0, WIDTH / levelWidth, HEIGHT / levelHeight);
  forceMode = data.force_mode ?? "mixed";
  if (forceMode === "vortex") isVortexMode = true;
  if (forceMode === "standard") isVortexMode = false;
  maxAttractors = data.max_attractors ?? 3;
  maxRepellers = data.max_repellers ?? 2;

  const s = data.spawn;
  particle = new Particle(s.x, s.y, s.vx ?? 0, s.vy ?? 0);
  hoop = new Hoop(data.hoop.x, data.hoop.y, data.hoop.angle_deg);
  walls = (data.walls ?? []).map((w) => new Wall(w.x, w.y, w.length, w.thickness ?? 12, w.angle, w.restitution ?? 5.0));
  emitters = (data.emitters ?? []).map((e) => new Emitter(e.x, e.y, e.charge, e.is_vortex ?? true, e.is_designer ?? true));
  currentLevelName = name;
  resetSim();
}

function resetSim() {
  particle.reset();
  trail = [];
  simulating = false;
  won = false;
  btnPlay.textContent = "Play [Space]";
}

function getEffectiveVortex() {
  if (forceMode === "vortex") return true;
  if (forceMode === "standard") return false;
  return isVortexMode;
}

function countPlayerEmitters() {
  return {
    att: emitters.filter((e) => e.charge > 0 && !e.isDesigner).length,
    rep: emitters.filter((e) => e.charge < 0 && !e.isDesigner).length,
  };
}

function screenToWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const sx = ((clientX - rect.left) / rect.width) * WIDTH;
  const sy = ((clientY - rect.top) / rect.height) * HEIGHT;
  const offX = (WIDTH - levelWidth * zoom) / 2;
  const offY = (HEIGHT - levelHeight * zoom) / 2;
  return { x: (sx - offX) / zoom, y: (sy - offY) / zoom };
}

function inBounds(x, y) {
  return x >= 0 && x <= levelWidth && y >= 0 && y <= levelHeight;
}

function findHit(x, y) {
  if (state === "EDITOR" && particle.containsPoint(x, y)) return { kind: "spawn", obj: particle };
  if (state === "EDITOR" && hoop.containsPoint(x, y)) return { kind: "hoop", obj: hoop };
  for (let i = emitters.length - 1; i >= 0; i--) {
    const e = emitters[i];
    if (e.containsPoint(x, y) && (state === "EDITOR" || !e.isDesigner)) return { kind: "emitter", obj: e };
  }
  if (state === "EDITOR") {
    for (let i = walls.length - 1; i >= 0; i--) {
      if (walls[i].containsPoint(x, y)) return { kind: "wall", obj: walls[i] };
    }
  }
  return null;
}

function predictTrajectory(ghost) {
  const sim = new Particle(particle.startPos.x, particle.startPos.y, particle.startVel.x, particle.startVel.y);
  const all = ghost ? [...emitters, ghost] : emitters;
  const pts = [{ ...sim.pos }];
  let success = false;
  for (let i = 0; i < 250; i++) {
    sim.update(all, walls, 1.0, 25.0, 4);
    pts.push({ ...sim.pos });
    if (hoop.checkScore(sim)) { success = true; break; }
    if (!inBounds(sim.pos.x, sim.pos.y)) break;
  }
  return { pts, success };
}

// --- Events ---
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

canvas.addEventListener("mousemove", (e) => {
  mouseWorld = screenToWorld(e.clientX, e.clientY);
  mouseInBounds = inBounds(mouseWorld.x, mouseWorld.y);
  if (dragging) {
    const cx = Math.max(0, Math.min(levelWidth, mouseWorld.x));
    const cy = Math.max(0, Math.min(levelHeight, mouseWorld.y));
    if (dragging.kind === "spawn") dragging.obj.setStartPos(cx, cy);
    else if (dragging.kind === "hoop") { dragging.obj.pos = { x: cx, y: cy }; dragging.obj.updateVectors(); }
    else if (dragging.kind === "emitter") dragging.obj.pos = { x: cx, y: cy };
    else if (dragging.kind === "wall") { dragging.obj.pos = { x: cx, y: cy }; dragging.obj.updateVectors(); }
    resetSim();
  }
});

canvas.addEventListener("mouseup", () => { dragging = null; });

canvas.addEventListener("mousedown", (e) => {
  const p = screenToWorld(e.clientX, e.clientY);
  if (dragMode && e.button === 0) {
    dragging = findHit(p.x, p.y);
    return;
  }
  if (!inBounds(p.x, p.y)) return setStatus("Outside level boundary.");

  const targetSign = e.button === 2 ? -1.0 : 1.0;
  if (activeSign !== targetSign) { activeSign = targetSign; return; }

  const { att, rep } = countPlayerEmitters();
  const vMode = getEffectiveVortex();
  if (state === "PLAY") {
    if (targetSign > 0 && att < maxAttractors) emitters.push(new Emitter(p.x, p.y, chargeVal, vMode, false));
    if (targetSign < 0 && rep < maxRepellers) emitters.push(new Emitter(p.x, p.y, -chargeVal, vMode, false));
  } else {
    emitters.push(new Emitter(p.x, p.y, chargeVal * targetSign, vMode, true));
  }
});

window.addEventListener("keydown", (e) => {
  if (e.code === "Space") { e.preventDefault(); simulating = !simulating; btnPlay.textContent = simulating ? "Pause [Space]" : "Play [Space]"; }
  if (e.key === "r" || e.key === "R") resetSim();
  if (e.key === "c" || e.key === "C") { emitters = state === "PLAY" ? emitters.filter((em) => em.isDesigner) : []; resetSim(); }
  if (e.key === "v" || e.key === "V") { if (forceMode === "mixed") isVortexMode = !isVortexMode; else setStatus(`Locked in ${forceMode} mode`); }
  if (e.key === "z" || e.key === "Z") zoom = Math.max(0.25, zoom - 0.1);
  if (e.key === "x" || e.key === "X") zoom = Math.min(2.0, zoom + 0.1);
  if (e.key === "d" || e.key === "D") {
    const hit = findHit(mouseWorld.x, mouseWorld.y);
    if (hit?.kind === "emitter") emitters = emitters.filter((em) => em !== hit.obj);
    if (hit?.kind === "wall" && state === "EDITOR") walls = walls.filter((w) => w !== hit.obj);
  }
});

// Toolbar buttons
btnMode.onclick = () => { state = state === "PLAY" ? "EDITOR" : "PLAY"; btnMode.textContent = `Mode: ${state}`; };
btnPlay.onclick = () => { simulating = !simulating; btnPlay.textContent = simulating ? "Pause [Space]" : "Play [Space]"; };
btnReset.onclick = resetSim;
btnClear.onclick = () => { emitters = state === "PLAY" ? emitters.filter((e) => e.isDesigner) : []; resetSim(); };
btnVortex.onclick = () => { if (forceMode === "mixed") isVortexMode = !isVortexMode; else setStatus(`Locked in ${forceMode} mode`); };
btnDrag.onclick = () => { dragMode = !dragMode; btnDrag.textContent = `Drag: ${dragMode ? "ON" : "OFF"}`; btnDrag.classList.toggle("active", dragMode); };

btnDownload.onclick = () => {
  const payload = {
    force_mode: forceMode,
    max_attractors: maxAttractors,
    max_repellers: maxRepellers,
    world_width: levelWidth,
    world_height: levelHeight,
    spawn: { x: particle.startPos.x, y: particle.startPos.y, vx: particle.startVel.x, vy: particle.startVel.y },
    hoop: { x: hoop.pos.x, y: hoop.pos.y, angle_deg: hoop.angleDeg },
    walls: walls.map((w) => ({ x: w.pos.x, y: w.pos.y, length: w.length, thickness: w.thickness, angle: w.angleDeg, restitution: w.restitution })),
    emitters: emitters.map((e) => ({ x: e.pos.x, y: e.pos.y, charge: e.charge, is_vortex: e.isVortex, is_designer: true })),
  };
  const blob = new Blob([JSON.stringify(payload, null, 4)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = currentLevelName.endsWith(".json") ? currentLevelName : `${currentLevelName}.json`;
  a.click();
};

fileInput.onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => loadLevelData(JSON.parse(reader.result), file.name);
  reader.readAsText(file);
};

// Load campaign manifest generated by GitHub Actions
fetch("./campaign/manifest.json")
  .then((r) => (r.ok ? r.json() : []))
  .then((files) => {
    levelSelect.innerHTML = "";
    files.forEach((path) => {
      const opt = document.createElement("option");
      opt.value = `./campaign/${path}`;
      opt.textContent = path.replaceAll("_", " ");
      levelSelect.appendChild(opt);
    });
    if (files.length) fetch(levelSelect.value).then((r) => r.json()).then((d) => loadLevelData(d, files[0].split("/").pop()));
  })
  .catch(() => { levelSelect.innerHTML = `<option value="">Default Sandbox</option>`; });

levelSelect.onchange = () => {
  if (!levelSelect.value) return;
  fetch(levelSelect.value).then((r) => r.json()).then((d) => loadLevelData(d, levelSelect.value.split("/").pop()));
};

// --- Render Loop ---
function loop() {
  if (simulating && !won) {
    particle.update(emitters, walls, 1.0, 25.0, 4);
    trail.push({ ...particle.pos });
    if (hoop.checkScore(particle)) { won = true; setStatus("GOAL SCORED!"); }
  }

  ctx.fillStyle = "#050508";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const offX = (WIDTH - levelWidth * zoom) / 2;
  const offY = (HEIGHT - levelHeight * zoom) / 2;

  ctx.save();
  ctx.translate(offX, offY);
  ctx.scale(zoom, zoom);

  ctx.fillStyle = "#0a0a0f";
  ctx.fillRect(0, 0, levelWidth, levelHeight);
  ctx.strokeStyle = "#6e87b9";
  ctx.lineWidth = 2 / zoom;
  ctx.strokeRect(0, 0, levelWidth, levelHeight);

  // Trail
  if (trail.length > 1) {
    ctx.strokeStyle = "#64ffb4";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(trail[0].x, trail[0].y);
    for (const pt of trail) ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  }

  // Hoop
  ctx.strokeStyle = "#64ff64";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(hoop.pos.x, hoop.pos.y);
  ctx.lineTo(hoop.pos.x + hoop.inwardNormal.x * 30, hoop.pos.y + hoop.inwardNormal.y * 30);
  ctx.stroke();

  ctx.strokeStyle = "#ffc832";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(hoop.rimLeft.x, hoop.rimLeft.y);
  ctx.lineTo(hoop.rimRight.x, hoop.rimRight.y);
  ctx.stroke();

  // Walls
  ctx.fillStyle = "#a0aabe";
  for (const w of walls) {
    const ht = w.thickness / 2;
    ctx.beginPath();
    ctx.moveTo(w.p1.x + w.normal.x * ht, w.p1.y + w.normal.y * ht);
    ctx.lineTo(w.p1.x - w.normal.x * ht, w.p1.y - w.normal.y * ht);
    ctx.lineTo(w.p2.x - w.normal.x * ht, w.p2.y - w.normal.y * ht);
    ctx.lineTo(w.p2.x + w.normal.x * ht, w.p2.y + w.normal.y * ht);
    ctx.closePath();
    ctx.fill();
  }

  // Emitters
  for (const e of emitters) {
    const r = e.visualRadius();
    ctx.fillStyle = e.charge > 0 ? "#ff4646" : "#468cff";
    ctx.beginPath();
    ctx.arc(e.pos.x, e.pos.y, r, 0, Math.PI * 2);
    ctx.fill();
    if (e.isDesigner) {
      ctx.strokeStyle = "#ffd700";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(e.pos.x, e.pos.y, r + 3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Ghost + Trajectory Preview
  let ghost = null;
  const { att, rep } = countPlayerEmitters();
  if (!simulating && !dragMode && mouseInBounds) {
    if (state === "EDITOR" || (activeSign > 0 && att < maxAttractors) || (activeSign < 0 && rep < maxRepellers)) {
      ghost = new Emitter(mouseWorld.x, mouseWorld.y, chargeVal * activeSign, getEffectiveVortex(), false);
    }
  }
  const { pts, success } = predictTrajectory(ghost);
  ctx.strokeStyle = success ? "#64ff78" : "#64c8ff";
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();
  ctx.setLineDash([]);

  // Particle
  ctx.fillStyle = "#64ffb4";
  ctx.beginPath();
  ctx.arc(particle.pos.x, particle.pos.y, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  requestAnimationFrame(loop);
}

loop();
