// Deterministic screenshot scenes for the Halcyon Reach. Each scene plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by a simple autopilot (thrust toward the next target, coast when
// the velocity is right, hold the scanner in range), so every frame is what
// a short game really looks like and the same seed always gives the same
// frame. The browser drives these with ?shot=title|explore|survey|complete.

import { STEP, createWorld, formatClock, stationPosition, stepWorld, targetPosition } from './simulation.js';
import { TUNING } from './data.js';

const MAX_STEPS = 60 * 900; // 15 simulated minutes, far more than any scene needs

export function autopilotFly(world, dest, maxSpeed) {
  const ship = world.ship;
  const dx = dest.x - ship.x;
  const dy = dest.y - ship.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { thrustX: 0, thrustY: 0, brake: false, survey: false };
  // Arrive steering: the speed that lets the ship stop exactly at the
  // destination, so it coasts in instead of burning fuel on braking.
  const arrive = Math.sqrt(2 * 200 * Math.max(0, dist - 30));
  const desired = Math.min(maxSpeed, arrive);
  const dvx = (dx / dist) * desired - ship.vx;
  const dvy = (dy / dist) * desired - ship.vy;
  const mag = Math.hypot(dvx, dvy);
  // Deadband: coast when the velocity is already right, so the autopilot
  // flies like a careful player and does not burn its fuel on corrections.
  if (mag < 35) return { thrustX: 0, thrustY: 0, brake: false, survey: false };
  const k = Math.min(1, mag / 140);
  return { thrustX: (dvx / mag) * k, thrustY: (dvy / mag) * k, brake: false, survey: false };
}

export function autopilotHold(world, target) {
  // Hold the scanner on a target: match the target's orbital velocity so
  // the ship rides along with it, plus a gentle pull back to the park
  // point (a little outside the target's surface) if it drifts.
  const p = targetPosition(world, target);
  const ship = world.ship;
  const omega = (Math.PI * 2) / target.period;
  const pvx = -Math.sin(p.angle) * target.orbitRadius * omega;
  const pvy = Math.cos(p.angle) * target.orbitRadius * omega;
  const dx = ship.x - p.x;
  const dy = ship.y - p.y;
  const dist = Math.hypot(dx, dy) || 1;
  const corr = Math.max(-30, Math.min(30, (dist - (target.radius + 40)) * 0.5));
  const dvx = pvx - (dx / dist) * corr - ship.vx;
  const dvy = pvy - (dy / dist) * corr - ship.vy;
  const mag = Math.hypot(dvx, dvy);
  if (mag < 10) return { thrustX: 0, thrustY: 0, brake: false, survey: true };
  const k = Math.min(1, mag / 100);
  return { thrustX: (dvx / mag) * k, thrustY: (dvy / mag) * k, brake: false, survey: true };
}

/** Fly to `target` and survey it; returns true when surveyed, false on timeout. */
function surveyTarget(world, target, budgetSeconds) {
  const budget = Math.floor(budgetSeconds / STEP);
  for (let i = 0; i < budget; i += 1) {
    if (world.status !== 'playing') return false;
    if (target.surveyed) return true;
    const p = targetPosition(world, target);
    const dist = Math.hypot(p.x - world.ship.x, p.y - world.ship.y);
    const input = dist < target.radius + TUNING.surveyRange - 12
      ? autopilotHold(world, target)
      : autopilotFly(world, p, 260);
    stepWorld(world, input, STEP);
  }
  return target.surveyed;
}

/** Fly to a point (or a function returning a live point) and stop when `stopDist` away; returns true on arrival. */
function flyTo(world, destFn, stopDist, maxSpeed, budgetSeconds) {
  const budget = Math.floor(budgetSeconds / STEP);
  for (let i = 0; i < budget; i += 1) {
    if (world.status !== 'playing') return false;
    const live = typeof destFn === 'function' ? destFn() : destFn;
    const dist = Math.hypot(live.x - world.ship.x, live.y - world.ship.y);
    if (dist < stopDist) return true;
    stepWorld(world, autopilotFly(world, live, maxSpeed), STEP);
  }
  return false;
}

function idle(world, seconds) {
  const n = Math.floor(seconds / STEP);
  for (let i = 0; i < n; i += 1) {
    if (world.status !== 'playing') break;
    stepWorld(world, { thrustX: 0, thrustY: 0, brake: false, survey: false }, STEP);
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it
 * plus the UI state (selected target, nav target) the screenshot shows.
 */
export function stageShot(name, world) {
  if (name === 'explore') {
    const aurelia = world.targets[0];
    const cinder = world.targets[1];
    surveyTarget(world, aurelia, 180);
    // Stop close enough that Cinder fills the frame beside the ship.
    flyTo(world, () => targetPosition(world, cinder), 380, 300, 120);
    return {
      screen: 'play',
      selectedId: 'cinder',
      navTarget: { ...targetPosition(world, cinder), label: 'Cinder' },
      note: `exploring after surveying Aurelia (${formatClock(world.time)})`,
    };
  }
  if (name === 'survey') {
    surveyTarget(world, world.targets[0], 180);
    surveyTarget(world, world.targets[2], 240);
    const cinder = world.targets[1];
    // Fly in range, then hold the scanner until the ring is half full.
    flyTo(world, () => targetPosition(world, cinder), cinder.radius + TUNING.surveyRange - 20, 300, 180);
    const budget = Math.floor(30 / STEP);
    for (let i = 0; i < budget; i += 1) {
      if (world.status !== 'playing') break;
      if (cinder.surveyProgress >= 0.55) break;
      stepWorld(world, autopilotHold(world, cinder), STEP);
    }
    // Settle: ride along with Cinder until the ship is slow and parked just
    // off its surface, without advancing the survey past 55%.
    const settle = Math.floor(8 / STEP);
    for (let i = 0; i < settle; i += 1) {
      if (world.status !== 'playing') break;
      const p = targetPosition(world, cinder);
      const dist = Math.hypot(world.ship.x - p.x, world.ship.y - p.y);
      const speed = Math.hypot(world.ship.vx, world.ship.vy);
      if (speed < 30 && dist > cinder.radius + 25 && dist < cinder.radius + 140) break;
      const hold = autopilotHold(world, cinder);
      stepWorld(world, { ...hold, survey: false }, STEP);
    }
    return {
      screen: 'play',
      selectedId: 'cinder',
      navTarget: null,
      note: `surveying Cinder at ${Math.round(cinder.surveyProgress * 100)}% (${formatClock(world.time)})`,
    };
  }
  if (name === 'complete') {
    for (const target of world.targets) {
      if (!surveyTarget(world, target, 240)) break;
    }
    // Fly home slowly and dock.
    const budget = Math.floor(300 / STEP);
    for (let i = 0; i < budget; i += 1) {
      if (world.status !== 'playing') break;
      const s = stationPosition(world);
      const dist = Math.hypot(s.x - world.ship.x, s.y - world.ship.y);
      if (dist < 200) {
        stepWorld(world, autopilotFly(world, s, 45), STEP);
      } else {
        stepWorld(world, autopilotFly(world, s, 280), STEP);
      }
    }
    return {
      screen: world.status === 'complete' ? 'complete' : 'play',
      selectedId: null,
      navTarget: null,
      note: `mission ${world.status} (${formatClock(world.time)}, score ${world.finalScore || world.score})`,
    };
  }
  // 'title' and anything else: a fresh world, drifting a few seconds so
  // the belt and the planets have moved off their starting marks.
  idle(world, 5);
  return {
    screen: 'title',
    selectedId: 'aurelia',
    navTarget: null,
    note: 'title screen',
  };
}

export { createWorld };
