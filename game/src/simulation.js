// The Halcyon Reach simulation: pure game logic with no browser APIs, so
// main.ts can import it in Node and verify the game, and the browser can
// run the exact same code. World generation, ship physics, surveying,
// resources, the discovery log and the win/lose rules all live here.
//
// The mission: pilot the survey ship SSV Kestrel from Gateway Station,
// survey all six targets in the system, and dock home. Thrust burns fuel
// and fuel is only refilled at the station (each completed survey siphons
// a little extra), so a route is a decision: thrust, coast, and never
// strand yourself past the asteroid belt.

import { ASTEROID_BELT, RESOURCE_DEFS, STAR, STATION, TARGET_DEFS, TUNING } from './data.js';
import { int, mulberry32, range } from './random.js';

export const STEP = 1 / 60;
export const SHIP_RADIUS = 14;

export function resourceLabel(id) {
  const def = RESOURCE_DEFS.find((r) => r.id === id);
  return def ? def.label : id;
}

/** A fresh world for `seed`: the star, the station, six targets on their orbits, the asteroid belt and a starfield. */
export function createWorld(seed) {
  const rng = mulberry32(seed);
  const targets = TARGET_DEFS.map((def) => ({
    ...def,
    surveyed: false,
    surveyProgress: 0,
    // Craters / surface marks, fixed per target so the same seed draws the same planet.
    marks: Array.from({ length: def.kind === 'gas-giant' ? 0 : 9 }, () => ({
      angle: rng() * Math.PI * 2,
      dist: range(rng, 0.15, 0.8),
      r: range(rng, 0.05, 0.16),
    })),
    bandSeed: rng(),
  }));
  const asteroids = Array.from({ length: ASTEROID_BELT.count }, () => {
    const orbitRadius = range(rng, ASTEROID_BELT.inner, ASTEROID_BELT.outer);
    return {
      orbitRadius,
      angle: rng() * Math.PI * 2,
      angularSpeed: (Math.PI * 2) / range(rng, 700, 1100),
      r: range(rng, 14, 34),
      spin: range(rng, -0.4, 0.4),
      spinAngle: rng() * Math.PI * 2,
      vertices: Array.from({ length: 9 }, (_, i) => {
        const a = (i / 9) * Math.PI * 2;
        return { a, d: range(rng, 0.7, 1.15) };
      }),
      shade: range(rng, 0.75, 1.15),
    };
  });
  // Three parallax star layers plus a few soft nebulae, all placed by the seed.
  const stars = [0.25, 0.5, 1].map((parallax) =>
    Array.from({ length: parallax === 1 ? 320 : 130 }, () => ({
      x: range(rng, -2600, 2600),
      y: range(rng, -2600, 2600),
      r: range(rng, 0.6, parallax === 1 ? 1.6 : 2.4),
      twinkle: range(rng, 0, Math.PI * 2),
      parallax,
    })),
  ).flat();
  const nebulae = Array.from({ length: 7 }, () => ({
    x: range(rng, -2400, 2400),
    y: range(rng, -2400, 2400),
    r: range(rng, 500, 1100),
    hue: pickHue(rng),
    alpha: range(rng, 0.05, 0.1),
  }));
  const stationAngle = STATION.phase;
  const station = {
    ...STATION,
    x: Math.cos(stationAngle) * STATION.orbitRadius,
    y: Math.sin(stationAngle) * STATION.orbitRadius,
  };
  return {
    seed,
    time: 0,
    score: 0,
    status: 'playing', // 'playing' | 'complete' | 'adrift' | 'destroyed'
    endReason: '',
    finalScore: 0,
    timeBonus: 0,
    ship: {
      x: station.x + 130,
      y: station.y + 60,
      vx: 0,
      vy: 0,
      angle: -0.5,
      fuel: TUNING.fuelMax,
      hull: TUNING.hullMax,
      invuln: 0,
      thrusting: false,
    },
    station,
    targets,
    asteroids,
    stars,
    nebulae,
    cargo: Object.fromEntries(RESOURCE_DEFS.map((r) => [r.id, 0])),
    log: [
      {
        t: 0,
        text: 'Departed Gateway Station. Six targets on the survey list; dock home when every one is surveyed.',
      },
    ],
    surveyedCount: 0,
    docked: false,
    distanceFlown: 0,
    shake: 0,
  };
}

function pickHue(rng) {
  const hues = [210, 265, 190, 320, 30];
  return hues[int(rng, 0, hues.length - 1)];
}

/** Where a target is right now: it rides its orbit around the star. */
export function targetPosition(world, target) {
  const angle = target.phase + (Math.PI * 2 * world.time) / target.period;
  return {
    x: Math.cos(angle) * target.orbitRadius,
    y: Math.sin(angle) * target.orbitRadius,
    angle,
  };
}

/** Where the station is right now. */
export function stationPosition(world) {
  const angle = STATION.phase + (Math.PI * 2 * world.time) / STATION.period;
  return {
    x: Math.cos(angle) * STATION.orbitRadius,
    y: Math.sin(angle) * STATION.orbitRadius,
    angle,
  };
}

function asteroidPosition(world, rock) {
  const angle = rock.angle + rock.angularSpeed * world.time;
  return {
    x: Math.cos(angle) * rock.orbitRadius,
    y: Math.sin(angle) * rock.orbitRadius,
    spinAngle: rock.spinAngle + rock.spin * world.time,
  };
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function addLog(world, text) {
  world.log.push({ t: world.time, text });
}

/**
 * One fixed step of the mission.
 * `input` is { thrustX, thrustY, brake, survey } — thrust components in
 * [-1, 1], brake to kill velocity, survey to hold the scanner on a target.
 */
export function stepWorld(world, input, dt = STEP) {
  if (world.status !== 'playing') return;
  const ship = world.ship;
  const t = TUNING;
  world.time += dt;

  // --- thrust and drift -------------------------------------------------
  const mag = Math.hypot(input.thrustX, input.thrustY);
  const wantThrust = mag > 0.05 && ship.fuel > 0 && !world.docked;
  if (wantThrust) {
    const nx = input.thrustX / Math.max(1, mag);
    const ny = input.thrustY / Math.max(1, mag);
    ship.vx += nx * t.thrustAccel * dt;
    ship.vy += ny * t.thrustAccel * dt;
    // Fuel burn is proportional to how hard the engines push: a gentle
    // correction costs far less than a full burn.
    ship.fuel = Math.max(0, ship.fuel - t.fuelBurn * Math.min(1, mag) * dt);
    ship.thrusting = true;
    ship.angle = Math.atan2(ny, nx);
  } else {
    ship.thrusting = false;
  }
  if (input.brake && ship.fuel > 0) {
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > 1) {
      const kill = Math.min(speed, t.thrustAccel * 0.8 * dt);
      ship.vx -= (ship.vx / speed) * kill;
      ship.vy -= (ship.vy / speed) * kill;
      ship.fuel = Math.max(0, ship.fuel - t.fuelBurn * 0.5 * dt);
    }
  }
  // Light drag keeps drift visible but controllable; speed is capped.
  const damp = Math.exp(-t.drag * dt);
  ship.vx *= damp;
  ship.vy *= damp;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > t.maxSpeed) {
    ship.vx = (ship.vx / speed) * t.maxSpeed;
    ship.vy = (ship.vy / speed) * t.maxSpeed;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  world.distanceFlown += Math.hypot(ship.vx, ship.vy) * dt;
  if (ship.invuln > 0) ship.invuln -= dt;
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 2.2);

  // --- the star burns ----------------------------------------------------
  const starDist = distance(ship.x, ship.y, 0, 0);
  if (starDist < STAR.radius + 40 && ship.invuln <= 0) {
    damageShip(world, t.starDamage, 'flew too close to Ember and burned');
    pushFrom(world, 0, 0, STAR.radius + 60);
  }

  // --- asteroids ---------------------------------------------------------
  if (ship.invuln <= 0) {
    for (const rock of world.asteroids) {
      const p = asteroidPosition(world, rock);
      const d = distance(ship.x, ship.y, p.x, p.y);
      if (d < rock.r + SHIP_RADIUS) {
        damageShip(world, t.asteroidDamage, 'struck an asteroid in the belt');
        // Bounce off: reflect the velocity away from the rock.
        const nx = (ship.x - p.x) / Math.max(1, d);
        const ny = (ship.y - p.y) / Math.max(1, d);
        const dot = ship.vx * nx + ship.vy * ny;
        if (dot < 0) {
          ship.vx -= 2 * dot * nx;
          ship.vy -= 2 * dot * ny;
        }
        ship.x = p.x + nx * (rock.r + SHIP_RADIUS + 2);
        ship.y = p.y + ny * (rock.r + SHIP_RADIUS + 2);
        break;
      }
    }
  }

  // --- station: position, docking, refuel --------------------------------
  const station = stationPosition(world);
  world.station.x = station.x;
  world.station.y = station.y;
  const stationDist = distance(ship.x, ship.y, station.x, station.y);
  const shipSpeed = Math.hypot(ship.vx, ship.vy);
  if (!world.docked && stationDist < t.dockRadius && shipSpeed < t.dockSpeed) {
    world.docked = true;
    addLog(world, `Docked at ${STATION.name}: tanks refilled, hull patched.`);
    if (world.surveyedCount === world.targets.length) {
      finishMission(world, 'All six targets surveyed. The Reach is mapped — welcome home, Kestrel.');
      return;
    }
  }
  if (world.docked) {
    if (stationDist > t.dockRadius + 60) {
      world.docked = false;
    } else {
      ship.fuel = Math.min(t.fuelMax, ship.fuel + 40 * dt);
      ship.hull = Math.min(t.hullMax, ship.hull + 6 * dt);
      ship.vx *= Math.exp(-3 * dt);
      ship.vy *= Math.exp(-3 * dt);
    }
  }

  // --- surveying ----------------------------------------------------------
  let nearest = null;
  let nearestDist = Infinity;
  for (const target of world.targets) {
    if (target.surveyed) continue;
    const p = targetPosition(world, target);
    const d = distance(ship.x, ship.y, p.x, p.y) - target.radius;
    if (d < nearestDist) {
      nearestDist = d;
      nearest = { target, pos: p };
    }
  }
  for (const target of world.targets) {
    if (target.surveyed || target === nearest?.target) continue;
    target.surveyProgress = Math.max(0, target.surveyProgress - dt / 1.5);
  }
  if (nearest && nearestDist < t.surveyRange && input.survey) {
    const target = nearest.target;
    target.surveyProgress += dt / t.surveySeconds;
    if (target.surveyProgress >= 1) {
      target.surveyProgress = 0;
      target.surveyed = true;
      world.surveyedCount += 1;
      world.cargo[target.resource] += target.yield;
      world.score += target.yield * 10 + t.discoveryScore;
      ship.fuel = Math.min(t.fuelMax, ship.fuel + t.fuelSurveyBonus);
      addLog(world, target.log);
    }
  }

  // --- out of fuel ---------------------------------------------------------
  if (ship.fuel <= 0) {
    world.status = 'adrift';
    world.endReason = 'Out of fuel, adrift between the stars. The Kestrel sends one last position ping home.';
    world.finalScore = world.score;
  }
}

function damageShip(world, amount, what) {
  const ship = world.ship;
  ship.hull -= amount;
  ship.invuln = 1.2;
  world.shake = 1;
  addLog(world, `Hull ${Math.max(0, Math.round(ship.hull))}% — ${what}.`);
  if (ship.hull <= 0) {
    ship.hull = 0;
    world.status = 'destroyed';
    world.endReason = 'Hull breached. The Kestrel is lost — but the survey data made it home first.';
    world.finalScore = world.score;
  }
}

function pushFrom(world, cx, cy, minDist) {
  const ship = world.ship;
  const d = distance(ship.x, ship.y, cx, cy);
  if (d >= minDist || d === 0) return;
  const nx = (ship.x - cx) / d;
  const ny = (ship.y - cy) / d;
  ship.x = cx + nx * minDist;
  ship.y = cy + ny * minDist;
}

function finishMission(world, reason) {
  const timeBonus = Math.max(0, Math.round(TUNING.timeBonusWindow - world.time)) * TUNING.timeBonusRate;
  world.timeBonus = timeBonus;
  world.score += timeBonus;
  world.status = 'complete';
  world.endReason = reason;
  world.finalScore = world.score;
  addLog(world, `Mission complete in ${formatClock(world.time)} — time bonus +${timeBonus}.`);
}

/** Mission clock as MM:SS. */
export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Total cargo units across all resources. */
export function totalCargo(world) {
  return Object.values(world.cargo).reduce((sum, v) => sum + v, 0);
}
