// Halcyon Reach — game loop and interface.
// Owns the screen state (title / playing / paused / complete / failed),
// the camera, the HUD (resources, fuel, hull, discovery log), mouse
// navigation, and the deterministic ?shot= scenes used for screenshots.
// The rules themselves live in simulation.js; the drawing in render.js.

import { RESOURCE_DEFS, SHIP_NAME, STATION, STATION_NAME, SYSTEM_NAME, TUNING } from './data.js';
import { STEP, createWorld, formatClock, stationPosition, stepWorld, targetPosition, totalCargo } from './simulation.js';
import { drawScene } from './render.js';
import { bindInput, consumePress, createInput, readThrust } from './input.js';
import { createAudio, playAlarm, playClick, playDiscovery, playDock } from './audio.js';
import { stageShot } from './shots.js';

const SHOT_SEED = 7;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const hud = document.getElementById('hud');
const cargoEl = document.getElementById('cargo');
const fuelFill = document.getElementById('fuelFill');
const fuelText = document.getElementById('fuelText');
const hullFill = document.getElementById('hullFill');
const hullText = document.getElementById('hullText');
const scoreEl = document.getElementById('score');
const clockEl = document.getElementById('clock');
const progressEl = document.getElementById('progress');
const logList = document.getElementById('logList');
const logCount = document.getElementById('logCount');
const toastEl = document.getElementById('toast');
const selectPanel = document.getElementById('selectPanel');
const selectName = document.getElementById('selectName');
const selectScan = document.getElementById('selectScan');
const selectMeta = document.getElementById('selectMeta');
const surveyBtn = document.getElementById('surveyBtn');
const surveyLabel = document.getElementById('surveyLabel');
const navReadout = document.getElementById('navReadout');
const hintEl = document.getElementById('hint');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlayTitle');
const overlayBody = document.getElementById('overlayBody');
const overlayBtn = document.getElementById('overlayBtn');
const overlayBtn2 = document.getElementById('overlayBtn2');

let world = createWorld(SHOT_SEED);
world.particles = [];
let screen = 'title'; // 'title' | 'play' | 'pause' | 'complete' | 'fail'
let selectedId = null;
let navTarget = null; // { x, y, label } in world coordinates
let surveyMouse = false;
let lastLogLength = world.log.length;
let lastSurveyed = 0;
let lastHull = 100;
let lastDocked = false;
let toastTimer = 0;
let shotMode = null;

const camera = { x: world.ship.x, y: world.ship.y, zoom: 1 };
const input = createInput();
const audio = createAudio();

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  camera.zoom = Math.max(0.62, Math.min(1, window.innerWidth / 1150, window.innerHeight / 780));
  // Resizing a canvas clears it, and a resize can arrive after the one
  // frame a ?shot= scene renders — so redraw right away.
  render();
}
window.addEventListener('resize', resize);
resize();

function showToast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 4200);
}

function setOverlay(title, body, btnLabel, btn2Label) {
  overlayTitle.textContent = title;
  overlayBody.innerHTML = body;
  overlayBtn.textContent = btnLabel;
  overlayBtn.style.display = btnLabel ? '' : 'none';
  overlayBtn2.textContent = btn2Label || '';
  overlayBtn2.style.display = btn2Label ? '' : 'none';
  overlay.classList.add('show');
  hud.classList.toggle('dim', screen === 'title');
}

function hideOverlay() {
  overlay.classList.remove('show');
  hud.classList.remove('dim');
}

function showTitle() {
  screen = 'title';
  setOverlay(
    `HALCYON REACH`,
    `<p class="tag">A survey expedition to the ${SYSTEM_NAME} system</p>
     <p>You fly the survey ship <b>${SHIP_NAME}</b>. Survey all six targets — five worlds and one wreck — then dock at <b>${STATION_NAME}</b> to bring the map home.</p>
     <p>Thrust burns fuel. Fuel is refilled only at the station, and every survey siphons a little extra — so thrust, coast, and plan your route. The asteroid belt between Verdant and Glacies bites.</p>
     <p class="keys">WASD / arrows — thrust &nbsp;·&nbsp; Space — brake &nbsp;·&nbsp; E — survey &nbsp;·&nbsp; Click — fly there / inspect &nbsp;·&nbsp; P — pause</p>`,
    'Launch the Kestrel',
    '',
  );
}

function showEnd(win) {
  const rows = RESOURCE_DEFS.map((r) => `<span class="chip"><i style="background:${r.color}"></i>${r.label} <b>${world.cargo[r.id]}</b></span>`).join('');
  setOverlay(
    win ? 'MISSION COMPLETE' : 'MISSION LOST',
    `<p>${world.endReason}</p>
     <p class="stats">Time <b>${formatClock(world.time)}</b> &nbsp;·&nbsp; Distance flown <b>${Math.round(world.distanceFlown).toLocaleString('en-US')}</b> &nbsp;·&nbsp; Targets surveyed <b>${world.surveyedCount}/6</b></p>
     <p class="stats">Time bonus <b>+${world.timeBonus}</b> &nbsp;·&nbsp; Final score <b>${world.finalScore}</b></p>
     <p>${rows}</p>`,
    win ? 'Fly again' : 'Try again',
    '',
  );
}

function restart() {
  world = createWorld(SHOT_SEED);
  world.particles = [];
  selectedId = null;
  navTarget = null;
  lastLogLength = world.log.length;
  lastSurveyed = 0;
  lastHull = 100;
  lastDocked = false;
  camera.x = world.ship.x;
  camera.y = world.ship.y;
  logList.innerHTML = '';
  screen = 'play';
  hideOverlay();
  statusEl.textContent = 'Mission started. Survey all six targets, then dock at Gateway Station.';
}

overlayBtn.addEventListener('click', () => {
  playClick(audio);
  if (screen === 'title' || screen === 'complete' || screen === 'fail') restart();
  else if (screen === 'pause') {
    screen = 'play';
    hideOverlay();
  }
});
overlayBtn2.addEventListener('click', () => {
  playClick(audio);
  restart();
});

surveyBtn.addEventListener('pointerdown', (event) => {
  event.preventDefault();
  surveyMouse = true;
});
window.addEventListener('pointerup', () => {
  surveyMouse = false;
});

bindInput(input, canvas, {
  onPause: () => {
    if (screen === 'play') {
      screen = 'pause';
      setOverlay('PAUSED', '<p>The Kestrel holds position. The Reach waits.</p>', 'Resume', 'Restart mission');
    } else if (screen === 'pause') {
      screen = 'play';
      hideOverlay();
    }
  },
  onMute: () => {
    audio.muted = !audio.muted;
    hintEl.textContent = audio.muted ? 'Sound off (M to turn back on)' : 'Sound on';
  },
});

/** Steer toward a point like a careful pilot: thrust, then coast. Arrive
 *  steering: the speed that lets the ship stop exactly at the destination. */
function autopilotTo(dest, maxSpeed) {
  const ship = world.ship;
  const dx = dest.x - ship.x;
  const dy = dest.y - ship.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { thrustX: 0, thrustY: 0 };
  const arrive = Math.sqrt(2 * 200 * Math.max(0, dist - 30));
  const desired = Math.min(maxSpeed, arrive);
  const dvx = (dx / dist) * desired - ship.vx;
  const dvy = (dy / dist) * desired - ship.vy;
  const mag = Math.hypot(dvx, dvy);
  if (mag < 25) return { thrustX: 0, thrustY: 0 };
  const k = Math.min(1, mag / 140);
  return { thrustX: (dvx / mag) * k, thrustY: (dvy / mag) * k };
}

function screenToWorld(px, py) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  return {
    x: (px - w / 2) / camera.zoom + camera.x,
    y: (py - h / 2) / camera.zoom + camera.y,
  };
}

function handleClick() {
  if (!input.clicked) return;
  const click = input.clicked;
  input.clicked = null;
  if (screen !== 'play') return;
  const p = screenToWorld(click.x, click.y);
  // Clicked a target? Select it and read its scan.
  for (const target of world.targets) {
    const tp = targetPosition(world, target);
    if (Math.hypot(p.x - tp.x, p.y - tp.y) < target.radius + 34) {
      selectedId = target.id;
      navTarget = { x: tp.x, y: tp.y, label: target.name };
      playClick(audio);
      return;
    }
  }
  const sp = stationPosition(world);
  if (Math.hypot(p.x - sp.x, p.y - sp.y) < STATION.radius + 40) {
    selectedId = '__station';
    navTarget = { x: sp.x, y: sp.y, label: STATION_NAME };
    playClick(audio);
    return;
  }
  // Open space: set a nav target and let the autopilot fly there.
  navTarget = { x: p.x, y: p.y, label: 'Nav point' };
  playClick(audio);
}

function nearestSurveyable() {
  let best = null;
  let bestD = Infinity;
  for (const target of world.targets) {
    if (target.surveyed) continue;
    const p = targetPosition(world, target);
    const d = Math.hypot(world.ship.x - p.x, world.ship.y - p.y) - target.radius;
    if (d < bestD) {
      bestD = d;
      best = { target, pos: p, dist: d };
    }
  }
  return best;
}

function updateHUD() {
  // Cargo chips.
  let cargoHtml = '';
  for (const r of RESOURCE_DEFS) {
    cargoHtml += `<span class="chip" title="${r.label}"><i style="background:${r.color}"></i>${r.label} <b>${world.cargo[r.id]}</b></span>`;
  }
  cargoEl.innerHTML = cargoHtml;
  const fuelPct = Math.max(0, world.ship.fuel);
  fuelFill.style.width = `${fuelPct}%`;
  fuelFill.className = `fill ${fuelPct < 25 ? 'low' : ''}`;
  fuelText.textContent = `Fuel ${Math.round(fuelPct)}%`;
  const hullPct = Math.max(0, world.ship.hull);
  hullFill.style.width = `${hullPct}%`;
  hullFill.className = `fill ${hullPct < 30 ? 'low' : ''}`;
  hullText.textContent = `Hull ${Math.round(hullPct)}%`;
  scoreEl.textContent = `Score ${world.score}`;
  clockEl.textContent = formatClock(world.time);
  progressEl.textContent = `Surveyed ${world.surveyedCount}/6`;
  logCount.textContent = `${world.log.length} entries`;

  // Discovery log: append only new entries.
  while (lastLogLength < world.log.length) {
    const entry = world.log[lastLogLength];
    const div = document.createElement('div');
    div.className = 'log-entry';
    div.innerHTML = `<span class="log-time">${formatClock(entry.t)}</span><span>${escapeHtml(entry.text)}</span>`;
    logList.appendChild(div);
    lastLogLength += 1;
    logList.scrollTop = logList.scrollHeight;
    if (lastLogLength > 1) showToast(entry.text);
  }

  // Selection panel.
  const near = nearestSurveyable();
  if (selectedId === '__station') {
    selectPanel.classList.add('show');
    selectName.textContent = STATION_NAME;
    selectScan.textContent = 'Home base. Dock here to refuel and repair — and to finish the mission once all six targets are surveyed.';
    selectMeta.textContent = world.docked ? 'DOCKED — tanks refilling' : `Distance ${Math.round(Math.hypot(world.ship.x - world.station.x, world.ship.y - world.station.y))} — approach slowly to dock`;
  } else if (selectedId) {
    const target = world.targets.find((t) => t.id === selectedId);
    if (target) {
      const p = targetPosition(world, target);
      const dist = Math.round(Math.hypot(world.ship.x - p.x, world.ship.y - p.y));
      selectPanel.classList.add('show');
      selectName.textContent = target.name;
      selectScan.textContent = target.scan;
      const res = RESOURCE_DEFS.find((r) => r.id === target.resource);
      selectMeta.textContent = target.surveyed
        ? `SURVEYED — ${res.label} +${target.yield}`
        : `${res.label} +${target.yield} when surveyed · Distance ${dist}`;
    } else {
      selectPanel.classList.remove('show');
    }
  } else {
    selectPanel.classList.remove('show');
  }

  // Nav readout: where the autopilot is flying, and how far.
  if (navTarget) {
    const dist = Math.round(Math.hypot(navTarget.x - world.ship.x, navTarget.y - world.ship.y));
    navReadout.textContent = `▸ Flying to ${navTarget.label} — ${dist.toLocaleString('en-US')} units`;
    navReadout.classList.add('show');
  } else {
    navReadout.classList.remove('show');
  }

  // Survey button: live only when a target is in range.
  if (near && near.dist < TUNING.surveyRange) {
    surveyBtn.classList.add('show');
    surveyBtn.classList.toggle('active', near.target.surveyProgress > 0 || surveyMouse || input.surveyHeld);
    surveyLabel.textContent = `Survey ${near.target.name} — ${Math.round(near.target.surveyProgress * 100)}%`;
  } else {
    surveyBtn.classList.remove('show');
  }
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function spawnExhaust(dt) {
  const ship = world.ship;
  if (!ship.thrusting) return;
  for (let i = 0; i < 2; i += 1) {
    const back = ship.angle + Math.PI + (Math.random() - 0.5) * 0.5;
    world.particles.push({
      x: ship.x + Math.cos(ship.angle) * -14 + (Math.random() - 0.5) * 6,
      y: ship.y + Math.sin(ship.angle) * -14 + (Math.random() - 0.5) * 6,
      vx: Math.cos(back) * 90 + (Math.random() - 0.5) * 30,
      vy: Math.sin(back) * 90 + (Math.random() - 0.5) * 30,
      life: 0.5,
      maxLife: 0.5,
      r: 2.5,
      color: '#ffb347',
    });
  }
  if (world.particles.length > 300) world.particles.splice(0, world.particles.length - 300);
}

function updateParticles(dt) {
  for (const p of world.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  world.particles = world.particles.filter((p) => p.life > 0);
}

function stepGame(dt) {
  readThrust(input);
  handleClick();
  let thrust = { x: input.thrustX, y: input.thrustY };
  // Mouse nav: when the pilot is not thrusting by hand, the autopilot
  // flies toward the nav target until it gets there.
  if (navTarget && Math.hypot(input.thrustX, input.thrustY) < 0.05 && !world.docked) {
    const dist = Math.hypot(navTarget.x - world.ship.x, navTarget.y - world.ship.y);
    if (dist < 50) {
      navTarget = null;
    } else {
      thrust = autopilotTo(navTarget, 300);
    }
  }
  const near = nearestSurveyable();
  const survey = input.surveyHeld || surveyMouse;
  stepWorld(world, { thrustX: thrust.x, thrustY: thrust.y, brake: input.brake, survey }, dt);
  spawnExhaust(dt);
  updateParticles(dt);

  // Sounds on state changes.
  if (world.surveyedCount > lastSurveyed) {
    playDiscovery(audio);
    lastSurveyed = world.surveyedCount;
  }
  if (world.ship.hull < lastHull - 1) playAlarm(audio);
  lastHull = world.ship.hull;
  if (world.docked && !lastDocked) playDock(audio);
  lastDocked = world.docked;

  if (world.status === 'complete') {
    screen = 'complete';
    showEnd(true);
  } else if (world.status === 'adrift' || world.status === 'destroyed') {
    screen = 'fail';
    showEnd(false);
  }
  if (consumePress(input, 'Enter') && (screen === 'title' || screen === 'complete' || screen === 'fail')) restart();
}

function render() {
  // Camera follows the ship with a soft lag.
  const k = Math.min(1, 0.06);
  camera.x += (world.ship.x - camera.x) * k;
  camera.y += (world.ship.y - camera.y) * k;
  const w = window.innerWidth;
  const h = window.innerHeight;
  let nav = null;
  if (navTarget) nav = navTarget;
  else if (selectedId && selectedId !== '__station') {
    const t = world.targets.find((t) => t.id === selectedId);
    if (t && !t.surveyed) nav = targetPosition(world, t);
  }
  drawScene(ctx, world, { cx: camera.x, cy: camera.y, zoom: camera.zoom, w, h, shake: world.shake }, {
    selectedId,
    navTarget: nav,
  });
}

let lastT = 0;
let acc = 0;
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (t - lastT) / 1000 || 0);
  lastT = t;
  if (screen === 'play') {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 5) {
      stepGame(STEP);
      acc -= STEP;
      n += 1;
      if (screen !== 'play') break;
    }
    if (n === 5) acc = 0;
  }
  render();
  updateHUD();
}

// ---- deterministic screenshot scenes -------------------------------------
// ?shot=title|explore|survey|complete&seed=7 stages the real game to that
// moment, renders one frame, and reports readiness for the screenshot tool.
function runShotMode() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return false;
  const seed = Number(params.get('seed') || SHOT_SEED);
  world = createWorld(seed);
  world.particles = [];
  camera.x = world.ship.x;
  camera.y = world.ship.y;
  const staged = stageShot(shot, world);
  selectedId = staged.selectedId;
  navTarget = staged.navTarget;
  lastLogLength = 0;
  lastSurveyed = world.surveyedCount;
  lastHull = world.ship.hull;
  lastDocked = world.docked;
  world.particles = [];
  // Snap the camera to the ship: the staged scene is rendered once, so
  // the soft follow lag of the live loop would leave it behind.
  camera.x = world.ship.x;
  camera.y = world.ship.y;
  if (staged.screen === 'title') {
    screen = 'title';
    showTitle();
  } else if (staged.screen === 'complete') {
    screen = 'complete';
    showEnd(true);
  } else {
    screen = 'play';
    hideOverlay();
  }
  render();
  updateHUD();
  // The toast would cover the scene; keep the log panel as the record.
  toastEl.classList.remove('show');
  document.title = `Halcyon Reach — ${shot} (${staged.note})`;
  window.__shotReady = true;
  window.__shotNote = staged.note;
  return true;
}

shotMode = runShotMode();
if (!shotMode) {
  showTitle();
  requestAnimationFrame(loop);
}

// Test handle: the live world, screen and nav target, for the play-test
// driver (work/shots.mjs). Read-only from the page's point of view.
window.__halcyon = {
  get world() {
    return world;
  },
  get screen() {
    return screen;
  },
  get navTarget() {
    return navTarget;
  },
};
