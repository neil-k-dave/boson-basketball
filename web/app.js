import { WIDTH, HEIGHT, Wall, Hoop, Emitter, Particle } from "./physics.js";
import { SoundFX } from "./audio.js";

const sfx = new SoundFX();

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const toolbar = document.getElementById("toolbar");
const playHud = document.getElementById("playHud");
const editorBar = document.getElementById("editorBar");
const hudTitle = document.getElementById("hudTitle");
const statusEl = document.getElementById("status");

const hudMode = document.getElementById("hudMode");
const hudAtt = document.getElementById("hudAtt");
const hudRep = document.getElementById("hudRep");
const hudVel = document.getElementById("hudVel");
const hudLiveTuning = document.getElementById("hudLiveTuning");
const hudZoom = document.getElementById("hudZoom");

const edMode = document.getElementById("edMode");
const edLiveTuning = document.getElementById("edLiveTuning");
const edAtt = document.getElementById("edAtt");
const edRep = document.getElementById("edRep");
const edBounds = document.getElementById("edBounds");
const edGrid = document.getElementById("edGrid");
const edGridSize = document.getElementById("edGridSize");
const edZoom = document.getElementById("edZoom");

const screenTitle = document.getElementById("screenTitle");
const screenChapters = document.getElementById("screenChapters");
const screenLevels = document.getElementById("screenLevels");
const chapterGrid = document.getElementById("chapterGrid");
const levelGrid = document.getElementById("levelGrid");
const levelHeader = document.getElementById("levelHeader");

const btnBack = document.getElementById("btnBack");
const btnPlay = document.getElementById("btnPlay");
const btnReset = document.getElementById("btnReset");
const btnClear = document.getElementById("btnClear");
const btnVortex = document.getElementById("btnVortex");
const btnDrag = document.getElementById("btnDrag");
const btnMute = document.getElementById("btnMute");
const btnDownload = document.getElementById("btnDownload");
const fileInput = document.getElementById("fileInput");
const titleFileInput = document.getElementById("titleFileInput");

// Navigation State: "TITLE" | "CHAPTERS" | "LEVELS" | "PLAY" | "EDITOR"
let screen = "TITLE";
let returnScreen = "TITLE";
let chaptersMap = new Map();
let currentChapter = null;
let currentLevelIndex = -1;

// Game & Editor State
let simulating = false;
let hasStarted = false;
let won = false;
let dragMode = false;
let dragging = null;
let placingWall = false;
let wallAngle = 0;
let wallLength = 120;
let wallThickness = 12;
let aimMode = false;
let allowMidflightEdit = false; // Live Tuning toggle (default false for backward compatibility)

// Grid & Zoom State
let gridEnabled = false;
const GRID_SIZES = [10, 20, 40, 50, 100];
let gridSizeIndex = 1; // default 20px
let gridSize = GRID_SIZES[gridSizeIndex];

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
let animTick = 0;

function setStatus(msg) { statusEl.textContent = msg; }

function canEditNodes() {
  if (screen === "EDITOR") return true;
  if (!hasStarted) return true;
  return allowMidflightEdit;
}

function snap(val) {
  return gridEnabled ? Math.round(val / gridSize) * gridSize : val;
}

function getTargetPos(rawPos) {
  return { x: snap(rawPos.x), y: snap(rawPos.y) };
}

function updateHud() {
  const { att, rep } = countPlayerEmitters();
  hudMode.textContent = forceMode;
  hudAtt.textContent = `${Math.max(0, maxAttractors - att)}/${maxAttractors}`;
  hudRep.textContent = `${Math.max(0, maxRepellers - rep)}/${maxRepellers}`;
  hudVel.textContent = `(${particle.startVel.x.toFixed(1)}, ${particle.startVel.y.toFixed(1)})`;
  hudLiveTuning.textContent = allowMidflightEdit ? "ON" : "OFF";
  hudZoom.textContent = `${Math.round(zoom * 100)}%`;

  edMode.textContent = forceMode;
  edLiveTuning.textContent = allowMidflightEdit ? "ON" : "OFF";
  edAtt.textContent = maxAttractors;
  edRep.textContent = maxRepellers;
  edBounds.textContent = `${levelWidth}x${levelHeight}`;
  edGrid.textContent = gridEnabled ? "ON" : "OFF";
  edGridSize.textContent = `${gridSize}px`;
  edZoom.textContent = `${Math.round(zoom * 100)}%`;
}

function setScreen(next) {
  screen = next;
  screenTitle.classList.toggle("visible", next === "TITLE");
  screenChapters.classList.toggle("visible", next === "CHAPTERS");
  screenLevels.classList.toggle("visible", next === "LEVELS");
  toolbar.classList.toggle("visible", next === "PLAY" || next === "EDITOR");
  playHud.classList.toggle("visible", next === "PLAY");
  editorBar.classList.toggle("visible", next === "EDITOR");
  if (next === "PLAY" || next === "EDITOR") {
    hudTitle.textContent = `${next} • ${currentLevelName.replace(".json", "")}`;
    updateHud();
  } else {
    sfx.stopContinuous();
	sfx.updateFieldHum(0, false);
  }
}

function goBack() {
  if (placingWall) {
    placingWall = false;
    setStatus("Wall placement cancelled");
    return;
  }
  if (aimMode) {
    aimMode = false;
    setStatus("Velocity aim mode OFF");
    return;
  }
  if (dragMode) {
    dragMode = false;
    dragging = null;
    btnDrag.textContent = "Drag: OFF";
    btnDrag.classList.remove("active");
    setStatus("Drag Mode OFF");
    return;
  }
  if (screen === "PLAY") {
    setScreen(returnScreen === "LEVELS" ? "LEVELS" : "TITLE");
  } else if (screen === "EDITOR") {
    setScreen("TITLE");
  } else if (screen === "LEVELS") {
    setScreen("CHAPTERS");
  } else if (screen === "CHAPTERS") {
    setScreen("TITLE");
  }
}

function resetSim() {
  particle.reset();
  trail = [];
  simulating = false;
  hasStarted = false;
  won = false;
  sfx.stopContinuous();
  btnPlay.textContent = "Play [Space]";
}

function loadLevelData(data, name = "custom.json", targetMode = "PLAY") {
  levelWidth = data.world_width ?? WIDTH;
  levelHeight = data.world_height ?? HEIGHT;
  zoom = Math.min(1.0, WIDTH / levelWidth, HEIGHT / levelHeight);
  forceMode = data.force_mode ?? "mixed";
  if (forceMode === "vortex") isVortexMode = true;
  if (forceMode === "standard") isVortexMode = false;
  maxAttractors = data.max_attractors ?? 3;
  maxRepellers = data.max_repellers ?? 2;
  allowMidflightEdit = Boolean(data.allow_midflight_edit ?? false);

  const s = data.spawn ?? { x: 200, y: 400, vx: 0, vy: 0 };
  particle = new Particle(s.x, s.y, s.vx ?? 0, s.vy ?? 0);
  hoop = new Hoop(data.hoop?.x ?? 1000, data.hoop?.y ?? 400, data.hoop?.angle_deg ?? 180);
  walls = (data.walls ?? []).map((w) => new Wall(w.x, w.y, w.length, w.thickness ?? 12, w.angle, w.restitution ?? 5.0));
  emitters = (data.emitters ?? []).map((e) => new Emitter(e.x, e.y, e.charge, e.is_vortex ?? true, e.is_designer ?? true));
  currentLevelName = name;
  placingWall = false;
  aimMode = false;
  resetSim();
  setStatus("");
  setScreen(targetMode);
}

function loadNextLevel() {
  if (!currentChapter || currentLevelIndex < 0) return false;
  const list = chaptersMap.get(currentChapter) ?? [];
  if (currentLevelIndex + 1 < list.length) {
    currentLevelIndex++;
    const nextLvl = list[currentLevelIndex];
    fetch(`./campaign/${nextLvl.path}`)
      .then((r) => r.json())
      .then((d) => loadLevelData(d, nextLvl.fileName, "PLAY"));
    return true;
  }
  setStatus("Chapter complete! Press Esc to pick another.");
  return false;
}

function openBlankEditor() {
  currentChapter = null;
  currentLevelIndex = -1;
  loadLevelData({
    force_mode: "mixed",
    allow_midflight_edit: false,
    max_attractors: 3,
    max_repellers: 2,
    world_width: 1200,
    world_height: 800,
    spawn: { x: 200, y: 400, vx: 0, vy: 0 },
    hoop: { x: 1000, y: 400, angle_deg: 180 },
    walls: [],
    emitters: [],
  }, "new_level.json", "EDITOR");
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
  if (screen === "EDITOR" && particle.containsPoint(x, y)) return { kind: "spawn", obj: particle };
  if (screen === "EDITOR" && hoop.containsPoint(x, y)) return { kind: "hoop", obj: hoop };
  for (let i = emitters.length - 1; i >= 0; i--) {
    const e = emitters[i];
    if (e.containsPoint(x, y) && (screen === "EDITOR" || !e.isDesigner)) return { kind: "emitter", obj: e };
  }
  if (screen === "EDITOR") {
    for (let i = walls.length - 1; i >= 0; i--) {
      if (walls[i].containsPoint(x, y)) return { kind: "wall", obj: walls[i] };
    }
  }
  return null;
}

function predictTrajectory(ghost) {
  const startPos = (allowMidflightEdit && hasStarted && screen === "PLAY") ? particle.pos : particle.startPos;
  const startVel = (allowMidflightEdit && hasStarted && screen === "PLAY") ? particle.vel : particle.startVel;
  const sim = new Particle(startPos.x, startPos.y, startVel.x, startVel.y);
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

function drawGrid() {
  if (!gridEnabled) return;
  ctx.save();
  ctx.strokeStyle = "rgba(110, 135, 185, 0.18)";
  ctx.lineWidth = 1 / zoom;
  ctx.beginPath();
  for (let x = 0; x <= levelWidth; x += gridSize) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, levelHeight);
  }
  for (let y = 0; y <= levelHeight; y += gridSize) {
    ctx.moveTo(0, y);
    ctx.lineTo(levelWidth, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawEmitterNode(e, isGhost = false) {
  const r = e.visualRadius();
  const isPos = e.charge > 0;
  ctx.save();
  ctx.globalAlpha = isGhost ? 0.55 : 1.0;

  const glow = ctx.createRadialGradient(e.pos.x, e.pos.y, r * 0.4, e.pos.x, e.pos.y, r * 2.3);
  glow.addColorStop(0, isPos ? "rgba(255, 70, 70, 0.42)" : "rgba(70, 140, 255, 0.42)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(e.pos.x, e.pos.y, r * 2.3, 0, Math.PI * 2);
  ctx.fill();

  const accent = isPos ? "#ff8282" : "#82b4ff";
  ctx.strokeStyle = accent;
  ctx.fillStyle = accent;

  if (e.isVortex) {
    ctx.lineWidth = 1.5;
    const baseAngle = animTick * (isPos ? 0.04 : -0.04);
    const orbitR = r + 9;
    const numArrows = 3;
    for (let i = 0; i < numArrows; i++) {
      const a0 = baseAngle + (i * Math.PI * 2) / numArrows;
      ctx.beginPath();
      ctx.arc(e.pos.x, e.pos.y, orbitR, a0, a0 + Math.PI * 0.35);
      ctx.stroke();

      const tipAngle = isPos ? a0 + Math.PI * 0.35 : a0;
      const tx = e.pos.x + Math.cos(tipAngle) * orbitR;
      const ty = e.pos.y + Math.sin(tipAngle) * orbitR;
      const tangent = isPos ? tipAngle + Math.PI / 2 : tipAngle - Math.PI / 2;

      ctx.beginPath();
      ctx.moveTo(tx + Math.cos(tangent) * 5, ty + Math.sin(tangent) * 5);
      ctx.lineTo(tx + Math.cos(tangent + 2.35) * 4.5, ty + Math.sin(tangent + 2.35) * 4.5);
      ctx.lineTo(tx + Math.cos(tangent - 2.35) * 4.5, ty + Math.sin(tangent - 2.35) * 4.5);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Spinning radial field lines
    ctx.lineWidth = 1.5;
    const numLines = 8;
    const innerR = r + 4;
    const outerR = r + 13;
    const spinOffset = animTick * (isPos ? 0.025 : -0.025);
    for (let i = 0; i < numLines; i++) {
      const a = spinOffset + (i * Math.PI * 2) / numLines;
      ctx.beginPath();
      ctx.moveTo(e.pos.x + Math.cos(a) * innerR, e.pos.y + Math.sin(a) * innerR);
      ctx.lineTo(e.pos.x + Math.cos(a) * outerR, e.pos.y + Math.sin(a) * outerR);
      ctx.stroke();
    }
  }

  ctx.fillStyle = isPos ? "#ff4646" : "#468cff";
  ctx.beginPath();
  ctx.arc(e.pos.x, e.pos.y, r, 0, Math.PI * 2);
  ctx.fill();

  if (e.isDesigner && !isGhost) {
    ctx.strokeStyle = "#ffd700";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(e.pos.x, e.pos.y, r + 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 12px Consolas, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(isPos ? "+" : "−", e.pos.x, e.pos.y + 0.5);

  ctx.restore();
}

// --- Load Campaign Manifest into Nested Chapter Map ---
function renderChapters() {
  chapterGrid.innerHTML = "";
  for (const [chapterName, levels] of chaptersMap.entries()) {
    const btn = document.createElement("div");
    btn.className = "card";
    btn.textContent = `${chapterName.replaceAll("_", " ")} (${levels.length})`;
    btn.onclick = () => {
      currentChapter = chapterName;
      renderLevels(chapterName);
      setScreen("LEVELS");
    };
    chapterGrid.appendChild(btn);
  }
}

function renderLevels(chapterName) {
  levelHeader.textContent = chapterName.replaceAll("_", " ");
  levelGrid.innerHTML = "";
  const list = chaptersMap.get(chapterName) ?? [];
  list.forEach((lvl, idx) => {
    const btn = document.createElement("div");
    btn.className = "card";
    btn.textContent = lvl.label;
    btn.onclick = () => {
      returnScreen = "LEVELS";
      currentChapter = chapterName;
      currentLevelIndex = idx;
      fetch(`./campaign/${lvl.path}`)
        .then((r) => r.json())
        .then((d) => loadLevelData(d, lvl.fileName, "PLAY"));
    };
    levelGrid.appendChild(btn);
  });
}

fetch("./campaign/manifest.json")
  .then((r) => (r.ok ? r.json() : []))
  .then((files) => {
    chaptersMap.clear();
    for (const path of files) {
      const parts = path.split("/");
      const chapter = parts.length > 1 ? parts[0] : "Campaign";
      const fileName = parts[parts.length - 1];
      const label = fileName.replace(/\.json$/i, "").replaceAll("_", " ");
      if (!chaptersMap.has(chapter)) chaptersMap.set(chapter, []);
      chaptersMap.get(chapter).push({ label, path, fileName });
    }
    renderChapters();
  });

// --- Title & Menu Buttons ---
document.getElementById("goCampaign").onclick = () => setScreen("CHAPTERS");
document.getElementById("goEditor").onclick = () => { returnScreen = "TITLE"; openBlankEditor(); };
btnBack.onclick = goBack;

function handleJsonFile(file, targetMode) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    returnScreen = "TITLE";
    currentChapter = null;
    currentLevelIndex = -1;
    loadLevelData(JSON.parse(reader.result), file.name, targetMode);
  };
  reader.readAsText(file);
}
titleFileInput.onchange = (e) => handleJsonFile(e.target.files[0], "PLAY");
fileInput.onchange = (e) => handleJsonFile(e.target.files[0], screen === "EDITOR" ? "EDITOR" : "PLAY");

// --- Canvas Events ---
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

canvas.addEventListener("dblclick", (e) => {
  if (screen !== "PLAY" && screen !== "EDITOR") return;
  if (e.button === 0 && !placingWall) {
    if (!canEditNodes()) {
      setStatus("Live Tuning is OFF — press R to reset before moving nodes.");
      return;
    }
    dragMode = !dragMode;
    dragging = null;
    btnDrag.textContent = `Drag: ${dragMode ? "ON" : "OFF"}`;
    btnDrag.classList.toggle("active", dragMode);
    setStatus(dragMode ? "Drag Mode ON (click & drag nodes)" : "Drag Mode OFF");
  }
});

canvas.addEventListener("mousemove", (e) => {
  mouseWorld = screenToWorld(e.clientX, e.clientY);
  mouseInBounds = inBounds(mouseWorld.x, mouseWorld.y);
  if (dragging) {
    if (!canEditNodes()) {
      dragging = null;
      return;
    }
    const t = getTargetPos(mouseWorld);
    const cx = Math.max(0, Math.min(levelWidth, t.x));
    const cy = Math.max(0, Math.min(levelHeight, t.y));
    if (dragging.kind === "spawn") dragging.obj.setStartPos(cx, cy);
    else if (dragging.kind === "hoop") { dragging.obj.pos = { x: cx, y: cy }; dragging.obj.updateVectors(); }
    else if (dragging.kind === "emitter") dragging.obj.pos = { x: cx, y: cy };
    else if (dragging.kind === "wall") { dragging.obj.pos = { x: cx, y: cy }; dragging.obj.updateVectors(); }
    if (!allowMidflightEdit || screen === "EDITOR") resetSim();
  }
});

canvas.addEventListener("mouseup", () => { dragging = null; });

canvas.addEventListener("mousedown", (e) => {
  sfx.unlock();
  if (screen !== "PLAY" && screen !== "EDITOR") return;
  const p = screenToWorld(e.clientX, e.clientY);
  if (!canEditNodes()) {
    setStatus("Live Tuning is OFF — press R to reset before editing nodes.");
    return;
  }
  if (dragMode && e.button === 0) {
    dragging = findHit(p.x, p.y);
    return;
  }
  if (!inBounds(p.x, p.y)) return setStatus("Outside level boundary.");

  const t = getTargetPos(p);
  if (screen === "EDITOR" && placingWall && e.button === 0) {
    walls.push(new Wall(t.x, t.y, wallLength, wallThickness, wallAngle, 5.0));
    placingWall = false;
    setStatus("Wall placed");
    sfx.playPlace(true);
    resetSim();
    return;
  }

  const targetSign = e.button === 2 ? -1.0 : 1.0;
  if (activeSign !== targetSign) { activeSign = targetSign; return; }

  const { att, rep } = countPlayerEmitters();
  const vMode = getEffectiveVortex();
  if (screen === "PLAY") {
    if (targetSign > 0 && att < maxAttractors) {
      emitters.push(new Emitter(t.x, t.y, chargeVal, vMode, false));
      sfx.playPlace(true);
    }
    if (targetSign < 0 && rep < maxRepellers) {
      emitters.push(new Emitter(t.x, t.y, -chargeVal, vMode, false));
      sfx.playPlace(false);
    }
  } else {
    emitters.push(new Emitter(t.x, t.y, chargeVal * targetSign, vMode, true));
    sfx.playPlace(targetSign > 0);
  }
  updateHud();
});

canvas.addEventListener("wheel", (e) => {
  if (screen !== "PLAY" && screen !== "EDITOR") return;
  e.preventDefault();
  const dir = e.deltaY < 0 ? 1 : -1;

  if (e.ctrlKey) {
    zoom = Math.max(0.25, Math.min(2.0, zoom + dir * 0.1));
    updateHud();
    return;
  }

  if (screen !== "EDITOR") return;

  if (placingWall) {
    if (e.shiftKey) wallThickness = Math.max(4, Math.min(60, wallThickness + dir * 2));
    else wallLength = Math.max(20, Math.min(1200, wallLength + dir * 20));
    setStatus(`Wall: len=${wallLength}px thick=${wallThickness}px`);
    return;
  }

  const hit = findHit(mouseWorld.x, mouseWorld.y);
  if (hit?.kind === "emitter") {
    const sign = hit.obj.charge >= 0 ? 1 : -1;
    const mag = Math.max(100, Math.min(10000, Math.abs(hit.obj.charge) + dir * 100));
    hit.obj.charge = sign * mag;
    setStatus(`Emitter charge: ${hit.obj.charge}`);
  } else if (hit?.kind === "wall") {
    if (e.shiftKey) {
      hit.obj.thickness = Math.max(4, Math.min(60, hit.obj.thickness + dir * 2));
    } else {
      hit.obj.length = Math.max(20, Math.min(1200, hit.obj.length + dir * 20));
    }
    hit.obj.updateVectors();
    setStatus(`Wall: len=${hit.obj.length}px thick=${hit.obj.thickness}px`);
  } else {
    chargeVal = Math.max(100, Math.min(10000, chargeVal + dir * 100));
    setStatus(`Default charge: ${chargeVal}`);
  }
}, { passive: false });

window.addEventListener("keydown", (e) => {
  sfx.unlock();
  if (e.key === "Escape") { e.preventDefault(); goBack(); return; }
  if (screen !== "PLAY" && screen !== "EDITOR") return;

  const k = e.key.toLowerCase();

  if (e.code === "Space") {
    e.preventDefault();
    if (won && screen === "PLAY" && returnScreen === "LEVELS") {
      loadNextLevel();
      return;
    }
    simulating = !simulating;
    if (simulating) {
      hasStarted = true;
      sfx.playLaunch();
    } else {
      sfx.stopContinuous();
    }
    btnPlay.textContent = simulating ? "Pause [Space]" : "Play [Space]";
    return;
  }

  if (screen === "EDITOR" && aimMode) {
    if (e.key === "ArrowRight") { particle.setStartVel(particle.startVel.x + 0.5, particle.startVel.y); updateHud(); return; }
    if (e.key === "ArrowLeft")  { particle.setStartVel(particle.startVel.x - 0.5, particle.startVel.y); updateHud(); return; }
    if (e.key === "ArrowDown")  { particle.setStartVel(particle.startVel.x, particle.startVel.y + 0.5); updateHud(); return; }
    if (e.key === "ArrowUp")    { particle.setStartVel(particle.startVel.x, particle.startVel.y - 0.5); updateHud(); return; }
    if (k === "0") { particle.setStartVel(0, 0); updateHud(); return; }
  }

  if (k === "g") {
    gridEnabled = !gridEnabled;
    setStatus(`Snap grid: ${gridEnabled ? `ON (${gridSize}px)` : "OFF"}`);
    updateHud();
    return;
  }
  if (e.key === "[") {
    gridSizeIndex = Math.max(0, gridSizeIndex - 1);
    gridSize = GRID_SIZES[gridSizeIndex];
    setStatus(`Grid size: ${gridSize}px`);
    updateHud();
    return;
  }
  if (e.key === "]") {
    gridSizeIndex = Math.min(GRID_SIZES.length - 1, gridSizeIndex + 1);
    gridSize = GRID_SIZES[gridSizeIndex];
    setStatus(`Grid size: ${gridSize}px`);
    updateHud();
    return;
  }

  if (k === "r") {
    if (screen === "EDITOR" && placingWall) {
      wallAngle = (wallAngle + 90) % 360;
      setStatus(`Wall angle: ${wallAngle}°`);
    } else if (screen === "EDITOR" && mouseInBounds) {
      const hit = findHit(mouseWorld.x, mouseWorld.y);
      if (hit?.kind === "wall") {
        hit.obj.rotate(90);
        resetSim();
        setStatus(`Rotated wall to ${hit.obj.angleDeg}°`);
      } else {
        resetSim();
      }
    } else {
      resetSim();
    }
  }

  if (k === "c") {
    if (!canEditNodes()) { setStatus("Live Tuning is OFF — press R to reset first."); return; }
    emitters = screen === "PLAY" ? emitters.filter((em) => em.isDesigner) : [];
    sfx.playDelete();
    if (!allowMidflightEdit || screen === "EDITOR") resetSim();
    updateHud();
  }
  if (k === "v") { if (forceMode === "mixed") { isVortexMode = !isVortexMode; setStatus(`Emitter: ${isVortexMode ? "Vortex" : "Radial"}`); } else setStatus(`Locked in ${forceMode} mode`); }
  if (k === "z") { zoom = Math.max(0.25, zoom - 0.1); updateHud(); }
  if (k === "x") { zoom = Math.min(2.0, zoom + 0.1); updateHud(); }
  if (k === "d") {
    if (!canEditNodes()) { setStatus("Live Tuning is OFF — press R to reset first."); return; }
    const hit = findHit(mouseWorld.x, mouseWorld.y);
    if (hit?.kind === "emitter") {
      emitters = emitters.filter((em) => em !== hit.obj);
      sfx.playDelete();
    }
    if (hit?.kind === "wall" && screen === "EDITOR") {
      walls = walls.filter((w) => w !== hit.obj);
      sfx.playDelete();
    }
    updateHud();
  }

  if (screen === "EDITOR") {
    if (k === "t") {
      allowMidflightEdit = !allowMidflightEdit;
      setStatus(`Live Tuning (mid-flight editing): ${allowMidflightEdit ? "ON" : "OFF"}`);
      updateHud();
    }
    if (k === "w") {
      placingWall = !placingWall;
      setStatus(placingWall ? `Placing wall (len=${wallLength}, angle=${wallAngle}°) — Click to place, R to rotate` : "Wall placement cancelled");
    }
    if (k === "h" && mouseInBounds) {
      const t = getTargetPos(mouseWorld);
      hoop.pos = { x: t.x, y: t.y };
      hoop.updateVectors();
    }
    if (k === "e") { hoop.rotate(90); }
    if (k === "p" && mouseInBounds) {
      const t = getTargetPos(mouseWorld);
      particle.setStartPos(t.x, t.y);
      resetSim();
    }
    if (k === "u") { aimMode = !aimMode; setStatus(aimMode ? "Velocity Aim ON (Arrow keys, 0 zeroes)" : "Velocity Aim OFF"); }
    if (k === "m") {
      const modes = ["mixed", "vortex", "standard"];
      forceMode = modes[(modes.indexOf(forceMode) + 1) % modes.length];
      if (forceMode === "vortex") isVortexMode = true;
      if (forceMode === "standard") isVortexMode = false;
      setStatus(`Level force mode: ${forceMode}`);
      updateHud();
    }
    if (k === "1") { maxAttractors = Math.max(0, maxAttractors - 1); updateHud(); }
    if (k === "2") { maxAttractors++; updateHud(); }
    if (k === "3") { maxRepellers = Math.max(0, maxRepellers - 1); updateHud(); }
    if (k === "4") { maxRepellers++; updateHud(); }
    if (k === "k") { levelWidth = Math.min(4000, levelWidth + 200); zoom = Math.min(zoom, WIDTH / levelWidth, HEIGHT / levelHeight); updateHud(); }
    if (k === "l") { levelWidth = Math.max(400, levelWidth - 200); updateHud(); }
    if (k === "i") { levelHeight = Math.min(3000, levelHeight + 100); zoom = Math.min(zoom, WIDTH / levelWidth, HEIGHT / levelHeight); updateHud(); }
    if (k === "o") { levelHeight = Math.max(300, levelHeight - 100); updateHud(); }
  }
});

btnPlay.onclick = () => {
  sfx.unlock();
  if (won && screen === "PLAY" && returnScreen === "LEVELS") { loadNextLevel(); return; }
  simulating = !simulating;
  if (simulating) {
    hasStarted = true;
    sfx.playLaunch();
  } else {
    sfx.stopContinuous();
  }
  btnPlay.textContent = simulating ? "Pause [Space]" : "Play [Space]";
};
btnReset.onclick = resetSim;
btnClear.onclick = () => {
  if (!canEditNodes()) { setStatus("Live Tuning is OFF — press R to reset first."); return; }
  emitters = screen === "PLAY" ? emitters.filter((e) => e.isDesigner) : [];
  sfx.playDelete();
  if (!allowMidflightEdit || screen === "EDITOR") resetSim();
  updateHud();
};
btnVortex.onclick = () => { if (forceMode === "mixed") { isVortexMode = !isVortexMode; setStatus(`Emitter: ${isVortexMode ? "Vortex" : "Radial"}`); } else setStatus(`Locked in ${forceMode} mode`); };
btnDrag.onclick = () => {
  if (!canEditNodes()) { setStatus("Live Tuning is OFF — press R to reset first."); return; }
  dragMode = !dragMode;
  dragging = null;
  btnDrag.textContent = `Drag: ${dragMode ? "ON" : "OFF"}`;
  btnDrag.classList.toggle("active", dragMode);
};
btnMute.onclick = () => {
  sfx.unlock();
  const muted = sfx.toggleMute();
  btnMute.textContent = `Sound: ${muted ? "OFF" : "ON"}`;
  btnMute.classList.toggle("active", !muted);
};

btnDownload.onclick = () => {
  const payload = {
    force_mode: forceMode,
    allow_midflight_edit: allowMidflightEdit,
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

// --- Render Loop ---
function loop() {
  animTick++;
  const inGame = screen === "PLAY" || screen === "EDITOR";
  sfx.updateFieldHum(emitters.length, inGame);

  if ((screen === "PLAY" || screen === "EDITOR") && simulating && !won) {
    const bounced = particle.update(emitters, walls, 1.0, 25.0, 4);
    const speed = Math.hypot(particle.vel.x, particle.vel.y);
    if (bounced) sfx.playBounce(speed);
    sfx.updateMotion(particle.vel.x, particle.vel.y, true);
    trail.push({ ...particle.pos });
    if (hoop.checkScore(particle)) {
      won = true;
      sfx.playScore();
      btnPlay.textContent = (screen === "PLAY" && returnScreen === "LEVELS") ? "Next Level [Space]" : "Play [Space]";
      setStatus(returnScreen === "LEVELS" ? "GOAL SCORED! Press Space for next level" : "GOAL SCORED!");
    }
  } else {
    sfx.updateMotion(0, 0, false);
  }


  ctx.fillStyle = "#050508";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  if (screen === "PLAY" || screen === "EDITOR") {
    const offX = (WIDTH - levelWidth * zoom) / 2;
    const offY = (HEIGHT - levelHeight * zoom) / 2;

    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(zoom, zoom);

    ctx.fillStyle = "#0a0a0f";
    ctx.fillRect(0, 0, levelWidth, levelHeight);

    drawGrid();

    ctx.strokeStyle = "#6e87b9";
    ctx.lineWidth = 2 / zoom;
    ctx.strokeRect(0, 0, levelWidth, levelHeight);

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

    // Placed Walls
    for (const w of walls) {
      const hovered = screen === "EDITOR" && !placingWall && !dragMode && mouseInBounds && w.containsPoint(mouseWorld.x, mouseWorld.y);
      const ht = w.thickness / 2;
      ctx.fillStyle = hovered ? "#d2dcf0" : "#a0aabe";
      ctx.beginPath();
      ctx.moveTo(w.p1.x + w.normal.x * ht, w.p1.y + w.normal.y * ht);
      ctx.lineTo(w.p1.x - w.normal.x * ht, w.p1.y - w.normal.y * ht);
      ctx.lineTo(w.p2.x - w.normal.x * ht, w.p2.y - w.normal.y * ht);
      ctx.lineTo(w.p2.x + w.normal.x * ht, w.p2.y + w.normal.y * ht);
      ctx.closePath();
      ctx.fill();
    }

    // Ghost Wall Preview when placingWall is active
    const targetMouse = getTargetPos(mouseWorld);
    if (screen === "EDITOR" && placingWall && mouseInBounds) {
      const gw = new Wall(targetMouse.x, targetMouse.y, wallLength, wallThickness, wallAngle, 5.0);
      const ht = gw.thickness / 2;
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = "#ffc832";
      ctx.beginPath();
      ctx.moveTo(gw.p1.x + gw.normal.x * ht, gw.p1.y + gw.normal.y * ht);
      ctx.lineTo(gw.p1.x - gw.normal.x * ht, gw.p1.y - gw.normal.y * ht);
      ctx.lineTo(gw.p2.x - gw.normal.x * ht, gw.p2.y - gw.normal.y * ht);
      ctx.lineTo(gw.p2.x + gw.normal.x * ht, gw.p2.y + gw.normal.y * ht);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (const e of emitters) drawEmitterNode(e, false);

    if (Math.hypot(particle.startVel.x, particle.startVel.y) > 0.05) {
      ctx.strokeStyle = aimMode ? "#ffea00" : "rgba(255, 234, 0, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(particle.startPos.x, particle.startPos.y);
      ctx.lineTo(particle.startPos.x + particle.startVel.x * 12, particle.startPos.y + particle.startVel.y * 12);
      ctx.stroke();
    }

    if (dragMode && mouseInBounds && canEditNodes()) {
      const hit = findHit(mouseWorld.x, mouseWorld.y);
      if (hit) {
        ctx.strokeStyle = "#64ffb4";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hit.obj.pos ? hit.obj.pos.x : hit.obj.startPos.x, hit.obj.pos ? hit.obj.pos.y : hit.obj.startPos.y, 22, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Ghost Preview + Trajectory
    let ghost = null;
    const { att, rep } = countPlayerEmitters();
    if (!simulating && !dragMode && !placingWall && mouseInBounds && canEditNodes()) {
      if (screen === "EDITOR" || (activeSign > 0 && att < maxAttractors) || (activeSign < 0 && rep < maxRepellers)) {
        ghost = new Emitter(targetMouse.x, targetMouse.y, chargeVal * activeSign, getEffectiveVortex(), false);
        drawEmitterNode(ghost, true);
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

    ctx.fillStyle = "#64ffb4";
    ctx.beginPath();
    ctx.arc(particle.pos.x, particle.pos.y, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
  requestAnimationFrame(loop);
}

loop();
