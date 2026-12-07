// Canvas rendering for the Halcyon Reach: the starfield, the star Ember,
// the planets (each drawn as a place, with bands, craters, ice caps or
// rings), the wreck, the station, the asteroid belt, and the SSV Kestrel
// herself with a visible thrust flame and drift. Everything is drawn from
// the simulation state — no images, no network.

import { STAR, STATION } from './data.js';
import { stationPosition, targetPosition } from './simulation.js';

/** Draw the whole scene. `view` is { cx, cy, zoom, w, h, shake }. */
export function drawScene(ctx, world, view, opts = {}) {
  const { w, h } = view;
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#04060f');
  bg.addColorStop(0.55, '#070b1d');
  bg.addColorStop(1, '#0a0618');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const shakeX = view.shake > 0 ? (Math.random() - 0.5) * view.shake * 7 : 0;
  const shakeY = view.shake > 0 ? (Math.random() - 0.5) * view.shake * 7 : 0;
  const ox = w / 2 - view.cx * view.zoom + shakeX;
  const oy = h / 2 - view.cy * view.zoom + shakeY;
  const toScreen = (x, y) => [x * view.zoom + ox, y * view.zoom + oy];

  drawNebulae(ctx, world, toScreen, view.zoom);
  drawStars(ctx, world, view, ox, oy);
  drawOrbitRings(ctx, world, toScreen, view.zoom);
  drawStar(ctx, toScreen, view.zoom, world.time);
  drawStation(ctx, world, toScreen, view.zoom);
  for (const target of world.targets) drawTarget(ctx, world, target, toScreen, view.zoom, opts);
  drawAsteroids(ctx, world, toScreen, view.zoom);
  if (opts.navTarget) drawNavLine(ctx, world, opts.navTarget, toScreen, view.zoom);
  drawParticles(ctx, world, toScreen, view.zoom);
  drawShip(ctx, world, toScreen, view.zoom);
  ctx.restore();
}

function drawNebulae(ctx, world, toScreen, zoom) {
  for (const n of world.nebulae) {
    const [x, y] = toScreen(n.x, n.y);
    const r = n.r * zoom;
    if (x < -r || y < -r || x > 4000 || y > 4000) continue;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `hsla(${n.hue}, 70%, 45%, ${n.alpha})`);
    g.addColorStop(1, 'hsla(0, 0%, 0%, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawStars(ctx, world, view, ox, oy) {
  const t = world.time;
  for (const s of world.stars) {
    // Parallax: near stars move with the camera, far ones barely do.
    const px = s.x * s.parallax;
    const py = s.y * s.parallax;
    const span = 5200;
    let sx = ((px - view.cx * s.parallax * view.zoom) % span + span) % span - span / 2 + view.w / 2;
    let sy = ((py - view.cy * s.parallax * view.zoom) % span + span) % span - span / 2 + view.h / 2;
    void ox;
    void oy;
    const tw = 0.65 + 0.35 * Math.sin(t * 1.7 + s.twinkle);
    ctx.globalAlpha = tw * (s.parallax === 1 ? 0.95 : 0.55);
    ctx.fillStyle = s.parallax === 0.25 ? '#9db8e8' : '#ffffff';
    ctx.beginPath();
    ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawOrbitRings(ctx, world, toScreen, zoom) {
  ctx.save();
  ctx.strokeStyle = 'rgba(160, 190, 255, 0.10)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 9]);
  const rings = new Set(world.targets.map((t) => t.orbitRadius));
  rings.add(STATION.orbitRadius);
  for (const r of rings) {
    const [x, y] = toScreen(0, 0);
    ctx.beginPath();
    ctx.arc(x, y, r * zoom, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawStar(ctx, toScreen, zoom, time) {
  const [x, y] = toScreen(0, 0);
  const r = STAR.radius * zoom;
  const pulse = 1 + 0.02 * Math.sin(time * 0.8);
  const glow = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 3.2);
  glow.addColorStop(0, 'rgba(255, 179, 71, 0.55)');
  glow.addColorStop(0.35, 'rgba(255, 140, 66, 0.18)');
  glow.addColorStop(1, 'rgba(255, 140, 66, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 3.2, 0, Math.PI * 2);
  ctx.fill();
  const body = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r * pulse);
  body.addColorStop(0, STAR.core);
  body.addColorStop(0.55, STAR.color);
  body.addColorStop(1, '#e85d04');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, r * pulse, 0, Math.PI * 2);
  ctx.fill();
  // Name the star only when its centre is on screen.
  if (x > -r && x < 1400 && y > -r && y < 900) {
    ctx.fillStyle = 'rgba(255, 243, 196, 0.9)';
    ctx.font = `${Math.max(12, 13 * zoom)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('EMber'.toUpperCase(), x, y + r + 20);
  }
}

function drawStation(ctx, world, toScreen, zoom) {
  const p = stationPosition(world);
  const [x, y] = toScreen(p.x, p.y);
  const r = STATION.radius * zoom;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(world.time * 0.15);
  // Ring hull with spokes and a lit core.
  ctx.strokeStyle = '#c9d6df';
  ctx.lineWidth = Math.max(2, 5 * zoom);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(201, 214, 223, 0.7)';
  ctx.lineWidth = Math.max(1, 2 * zoom);
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.stroke();
  }
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.42);
  core.addColorStop(0, '#fff8d6');
  core.addColorStop(1, '#e8a94e');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Docked glow.
  if (world.docked) {
    ctx.strokeStyle = 'rgba(120, 255, 170, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r + 10, 0, Math.PI * 2);
    ctx.stroke();
  }
  label(ctx, x, y - r - 12, STATION.name, '#c9d6df');
}

function drawTarget(ctx, world, target, toScreen, zoom, opts) {
  const p = targetPosition(world, target);
  const [x, y] = toScreen(p.x, p.y);
  const r = target.radius * zoom;
  ctx.save();
  if (target.ring) {
    ctx.strokeStyle = 'rgba(232, 200, 140, 0.55)';
    ctx.lineWidth = Math.max(2, 7 * zoom);
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.9, r * 0.55, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232, 200, 140, 0.25)';
    ctx.lineWidth = Math.max(1, 3 * zoom);
    ctx.beginPath();
    ctx.ellipse(x, y, r * 2.25, r * 0.7, -0.35, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Sphere: lit from the star (top-left of the frame is not the light;
  // the light comes from the centre, so shade away from it).
  const lx = x === 0 && y === 0 ? -0.5 : -x / Math.hypot(x, y || 1);
  const ly = x === 0 && y === 0 ? -0.5 : -y / Math.hypot(x, y || 1);
  const sphere = ctx.createRadialGradient(
    x + lx * r * 0.4, y + ly * r * 0.4, r * 0.1,
    x, y, r,
  );
  sphere.addColorStop(0, lighten(target.color));
  sphere.addColorStop(0.6, target.color);
  sphere.addColorStop(1, target.color2);
  ctx.fillStyle = sphere;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  // Kind-specific surface.
  if (target.kind === 'gas-giant') drawBands(ctx, x, y, r, target);
  if (target.kind === 'volcanic') drawCraters(ctx, x, y, r, target, '#ff7a3c', 0.8);
  if (target.kind === 'ocean') drawOcean(ctx, x, y, r, target);
  if (target.kind === 'jungle') drawCraters(ctx, x, y, r, target, '#1d6b34', 0.55);
  if (target.kind === 'ice') drawCraters(ctx, x, y, r, target, '#ffffff', 0.7);
  if (target.kind === 'wreck') drawWreck(ctx, x, y, r, world.time);
  // Atmosphere rim.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = Math.max(1, 1.5 * zoom);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  // Night side: shade the half away from the star.
  ctx.fillStyle = 'rgba(2, 4, 12, 0.28)';
  ctx.beginPath();
  ctx.arc(x, y, r, Math.atan2(-ly, -lx) - Math.PI / 2, Math.atan2(-ly, -lx) + Math.PI / 2);
  ctx.fill();
  ctx.restore();

  // Surveyed check, selection ring, and the survey progress ring.
  if (target.surveyed) {
    ctx.fillStyle = '#7dffb0';
    ctx.font = `bold ${Math.max(13, 15 * zoom)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('✓', x + r * 0.75, y - r * 0.75);
  }
  const selected = opts.selectedId === target.id;
  if (selected || target.surveyProgress > 0) {
    ctx.strokeStyle = selected ? 'rgba(125, 255, 176, 0.9)' : 'rgba(255, 209, 102, 0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash(selected ? [] : [5, 5]);
    ctx.beginPath();
    ctx.arc(x, y, r + 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (target.surveyProgress > 0 && target.surveyProgress < 1) {
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, r + 22, -Math.PI / 2, -Math.PI / 2 + target.surveyProgress * Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.font = `bold ${Math.max(12, 13 * zoom)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(`SURVEYING ${Math.round(target.surveyProgress * 100)}%`, x, y + r + 40);
  }
  label(ctx, x, y + r + 14, target.name, target.surveyed ? '#7dffb0' : '#e8ecf5');
}

function drawBands(ctx, x, y, r, target) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  const bands = 5;
  for (let i = 0; i < bands; i += 1) {
    const by = y - r + ((i + 0.5) / bands) * 2 * r;
    const wobble = Math.sin(target.bandSeed * 20 + i * 2.1) * r * 0.12;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 220, 150, 0.28)' : 'rgba(120, 60, 10, 0.30)';
    ctx.fillRect(x - r, by - r * 0.09 + wobble, r * 2, r * 0.18);
  }
  // The great storm spot.
  ctx.fillStyle = 'rgba(190, 80, 30, 0.55)';
  ctx.beginPath();
  ctx.ellipse(x + r * 0.3, y + r * 0.25, r * 0.28, r * 0.16, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawOcean(ctx, x, y, r, target) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.20)';
  for (const m of target.marks.slice(0, 4)) {
    const mx = x + Math.cos(m.angle) * m.dist * r;
    const my = y + Math.sin(m.angle) * m.dist * r;
    ctx.beginPath();
    ctx.ellipse(mx, my, r * m.r * 1.6, r * m.r * 0.8, m.angle, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCraters(ctx, x, y, r, target, color, alpha) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  for (const m of target.marks) {
    const mx = x + Math.cos(m.angle) * m.dist * r;
    const my = y + Math.sin(m.angle) * m.dist * r;
    ctx.fillStyle = hexA(color, alpha * 0.5);
    ctx.beginPath();
    ctx.arc(mx, my, r * m.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hexA('#000000', 0.25);
    ctx.beginPath();
    ctx.arc(mx + r * m.r * 0.25, my + r * m.r * 0.25, r * m.r * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWreck(ctx, x, y, r, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(time * 0.1) * 0.08);
  ctx.strokeStyle = '#cbbea6';
  ctx.lineWidth = Math.max(2, 3);
  ctx.fillStyle = '#6b6154';
  // Broken hull: two hull plates drifting apart, blinking buoy.
  ctx.beginPath();
  ctx.moveTo(-r * 0.9, -r * 0.2);
  ctx.lineTo(-r * 0.1, -r * 0.55);
  ctx.lineTo(r * 0.25, -r * 0.1);
  ctx.lineTo(-r * 0.2, r * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(r * 0.35, r * 0.45);
  ctx.lineTo(r * 0.9, r * 0.1);
  ctx.lineTo(r * 0.75, r * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  const blink = 0.4 + 0.6 * Math.abs(Math.sin(time * 1.4));
  ctx.fillStyle = `rgba(255, 90, 90, ${blink})`;
  ctx.beginPath();
  ctx.arc(-r * 0.55, -r * 0.6, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAsteroids(ctx, world, toScreen, zoom) {
  for (const rock of world.asteroids) {
    const angle = rock.angle + rock.angularSpeed * world.time;
    const px = Math.cos(angle) * rock.orbitRadius;
    const py = Math.sin(angle) * rock.orbitRadius;
    const [x, y] = toScreen(px, py);
    const r = rock.r * zoom;
    if (x < -r - 40 || y < -r - 40 || x > 2000 || y > 2000) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rock.spinAngle + rock.spin * world.time);
    const shade = 110 * rock.shade;
    ctx.fillStyle = `rgb(${shade | 0}, ${(shade * 0.92) | 0}, ${(shade * 0.82) | 0})`;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    rock.vertices.forEach((v, i) => {
      const vx = Math.cos(v.a) * r * v.d;
      const vy = Math.sin(v.a) * r * v.d;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.arc(-r * 0.25, -r * 0.2, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawNavLine(ctx, world, navTarget, toScreen, zoom) {
  const ship = world.ship;
  const [sx, sy] = toScreen(ship.x, ship.y);
  const [tx, ty] = toScreen(navTarget.x, navTarget.y);
  ctx.save();
  ctx.strokeStyle = 'rgba(125, 255, 176, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(125, 255, 176, 0.9)';
  ctx.beginPath();
  ctx.arc(tx, ty, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawParticles(ctx, world, toScreen, zoom) {
  for (const p of world.particles ?? []) {
    const [x, y] = toScreen(p.x, p.y);
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, p.r * zoom), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawShip(ctx, world, toScreen, zoom) {
  const ship = world.ship;
  const [x, y] = toScreen(ship.x, ship.y);
  // A soft "you are here" ring, so the ship reads at a glance even small.
  const pulse = 0.35 + 0.15 * Math.sin(world.time * 2.4);
  ctx.strokeStyle = `rgba(125, 255, 176, ${pulse})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, 30 * zoom, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.translate(x, y);
  // Blink while invulnerable after a hit.
  if (ship.invuln > 0 && Math.floor(world.time * 12) % 2 === 0) ctx.globalAlpha = 0.35;
  ctx.rotate(ship.angle);
  const s = zoom * 1.35;
  // Engine flame.
  if (ship.thrusting) {
    const flick = 1 + 0.25 * Math.sin(world.time * 40);
    const flame = ctx.createLinearGradient(-14 * s, 0, -34 * s * flick, 0);
    flame.addColorStop(0, 'rgba(255, 220, 120, 0.95)');
    flame.addColorStop(0.5, 'rgba(255, 140, 60, 0.8)');
    flame.addColorStop(1, 'rgba(255, 80, 40, 0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-13 * s, -5 * s);
    ctx.lineTo(-34 * s * flick, 0);
    ctx.lineTo(-13 * s, 5 * s);
    ctx.closePath();
    ctx.fill();
  }
  // Hull: a dart with swept wings, a pale belly and a glass cockpit.
  ctx.fillStyle = '#dfe7ef';
  ctx.strokeStyle = '#5a6b7d';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(20 * s, 0);
  ctx.lineTo(-6 * s, -7 * s);
  ctx.lineTo(-14 * s, -13 * s);
  ctx.lineTo(-10 * s, -3 * s);
  ctx.lineTo(-12 * s, 0);
  ctx.lineTo(-10 * s, 3 * s);
  ctx.lineTo(-14 * s, 13 * s);
  ctx.lineTo(-6 * s, 7 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2e86de';
  ctx.beginPath();
  ctx.ellipse(7 * s, 0, 6 * s, 3.4 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(-8 * s, -4 * s, 1.6 * s, 0, Math.PI * 2);
  ctx.arc(-8 * s, 4 * s, 1.6 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Docked / low-fuel halo.
  if (world.docked) {
    ctx.strokeStyle = 'rgba(125, 255, 176, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 26 * zoom, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function label(ctx, x, y, text, color) {
  ctx.fillStyle = color;
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, x, y);
}

function lighten(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) + 70);
  const g = Math.min(255, ((n >> 8) & 255) + 70);
  const b = Math.min(255, (n & 255) + 70);
  return `rgb(${r}, ${g}, ${b})`;
}

function hexA(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
