// Halcyon Reach — a space exploration game for make.fun (Node 22, standard
// library only). The game is this directory's game/ folder: plain static
// files a desktop browser loads offline (game/index.html and its ES modules,
// no library, no network request). This program hands it in: it copies game/
// and screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored
// make.fun library. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for
// /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Before it hands anything in, it verifies the game itself: it imports the
// same simulation the browser runs (game/src/simulation.js) and checks the
// star system, the survey rules, the resources and the win condition with a
// fixed seed, so a broken game can never be submitted silently. The check
// output is deterministic: run it twice and the report is byte-identical.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';
// The same simulation the browser runs, imported for verification.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ASTEROID_BELT, RESOURCE_DEFS, STAR, TARGET_DEFS, TUNING } from './game/src/data.js';
import { STEP, createWorld, formatClock, stepWorld, targetPosition, totalCargo } from './game/src/simulation.js';

const here = fileURLToPath(new URL('.', import.meta.url));

// ---- game verification: the entry is never handed in with a broken game ----
// Every check runs on a fixed seed with fixed inputs, so the report below
// is byte-identical on every run. A failed check prints its name, sets the
// exit code, and stops the handover.
function verifyGame(): string[] {
  const failures: string[] = [];
  const check = (name: string, ok: boolean, detail = '') => {
    if (!ok) failures.push(`${name}${detail ? ` (${detail})` : ''}`);
  };
  const lines: string[] = ['Halcyon Reach — game verification (seed 7)'];

  // The system: six targets, each with a real resource, a yield and words.
  const world = createWorld(7);
  check('system has 6 targets', world.targets.length === 6, `got ${world.targets.length}`);
  const ids = new Set(world.targets.map((t) => t.id));
  check('target ids are unique', ids.size === 6);
  const resourceIds = new Set(RESOURCE_DEFS.map((r) => r.id));
  for (const def of TARGET_DEFS) {
    check(`${def.id} resource is known`, resourceIds.has(def.resource));
    check(`${def.id} yield is positive`, def.yield > 0, `yield ${def.yield}`);
    check(`${def.id} has a scan text`, def.scan.length > 20);
    check(`${def.id} has a log text`, def.log.length > 20);
  }
  const orbits = world.targets.map((t) => t.orbitRadius);
  check('orbits are distinct', new Set(orbits).size === 6);
  check('orbits widen outward', orbits.every((r, i) => i === 0 || r > orbits[i - 1]!));
  check('asteroid belt has 26 rocks', world.asteroids.length === ASTEROID_BELT.count, `got ${world.asteroids.length}`);
  check('belt rocks sit in the belt', world.asteroids.every((a) => a.orbitRadius >= ASTEROID_BELT.inner && a.orbitRadius <= ASTEROID_BELT.outer));
  check('cargo starts empty', totalCargo(world) === 0);
  check('log starts with one entry', world.log.length === 1);
  check('clock formats', formatClock(125) === '02:05' && formatClock(0) === '00:00');
  lines.push(`  targets: ${world.targets.map((t) => t.name).join(', ')}`);
  lines.push(`  orbits: ${orbits.join(', ')} units from ${STAR.name}; belt ${world.asteroids.length} rocks`);

  // Surveying Aurelia: park beside it, hold the scanner, watch the cargo.
  const aurelia = world.targets[0]!;
  const park = (target: (typeof world.targets)[number]) => {
    const p = targetPosition(world, target);
    world.ship.x = p.x + target.radius + 40;
    world.ship.y = p.y;
    world.ship.vx = 0;
    world.ship.vy = 0;
  };
  park(aurelia);
  const surveyInput = { thrustX: 0, thrustY: 0, brake: false, survey: true };
  let steps = 0;
  while (!aurelia.surveyed && steps < 60 * 10) {
    park(aurelia);
    stepWorld(world, surveyInput, STEP);
    steps += 1;
  }
  check('Aurelia surveys', aurelia.surveyed, `after ${steps} steps`);
  check('survey grants its yield', world.cargo[aurelia.resource] === aurelia.yield, `cargo ${world.cargo[aurelia.resource]}`);
  check('survey scores yield*10 + 100', world.score === aurelia.yield * 10 + TUNING.discoveryScore, `score ${world.score}`);
  check('survey writes a log entry', world.log.length === 2, `log ${world.log.length}`);
  check('survey siphons fuel', world.ship.fuel > 0);
  lines.push(`  survey Aurelia: cargo ${aurelia.resource} ${world.cargo[aurelia.resource]}, score ${world.score}, log ${world.log.length} entries, ${steps} steps`);

  // Thrust burns fuel.
  const fuelBefore = world.ship.fuel;
  for (let i = 0; i < 60; i += 1) stepWorld(world, { thrustX: 1, thrustY: 0, brake: false, survey: false }, STEP);
  check('thrust burns fuel', world.ship.fuel < fuelBefore, `${fuelBefore} -> ${world.ship.fuel}`);
  lines.push(`  thrust 1s: fuel ${fuelBefore.toFixed(1)} -> ${world.ship.fuel.toFixed(1)}`);

  // The full mission: survey the rest, dock home, win.
  for (const target of world.targets) {
    if (target.surveyed) continue;
    park(target);
    let n = 0;
    while (!target.surveyed && n < 60 * 10) {
      park(target);
      stepWorld(world, surveyInput, STEP);
      n += 1;
    }
    check(`${target.id} surveys`, target.surveyed);
  }
  check('all six surveyed', world.surveyedCount === 6, `count ${world.surveyedCount}`);
  check('cargo total is the sum of yields', totalCargo(world) === TARGET_DEFS.reduce((s, d) => s + d.yield, 0), `total ${totalCargo(world)}`);
  // Dock: drift to the station slowly and the mission completes.
  world.ship.x = world.station.x + 40;
  world.ship.y = world.station.y;
  world.ship.vx = 0;
  world.ship.vy = 0;
  const scoreBeforeDock = world.score;
  stepWorld(world, { thrustX: 0, thrustY: 0, brake: false, survey: false }, STEP);
  check('docking with all surveyed completes the mission', world.status === 'complete', `status ${world.status}`);
  check('completion adds a time bonus', world.finalScore > scoreBeforeDock, `score ${scoreBeforeDock} final ${world.finalScore}`);
  check('completion is logged', world.log.some((e) => e.text.startsWith('Mission complete')));
  lines.push(`  full mission: surveyed 6/6, status ${world.status}, score ${scoreBeforeDock} + time bonus ${world.finalScore - scoreBeforeDock} = ${world.finalScore}, time ${formatClock(world.time)}`);

  // Losing: out of fuel strands the ship; the star burns a careless pilot.
  const adrift = createWorld(7);
  adrift.ship.fuel = 0.1;
  for (let i = 0; i < 120 && adrift.status === 'playing'; i += 1) {
    stepWorld(adrift, { thrustX: 1, thrustY: 0, brake: false, survey: false }, STEP);
  }
  check('fuel at zero strands the ship', adrift.status === 'adrift', `status ${adrift.status}`);
  const burned = createWorld(7);
  burned.ship.hull = 5;
  burned.ship.x = 100;
  burned.ship.y = 0;
  stepWorld(burned, { thrustX: 0, thrustY: 0, brake: false, survey: false }, STEP);
  check('the star destroys a hull at 5%', burned.status === 'destroyed', `status ${burned.status}`);

  // Determinism: the same scripted flight twice gives the same world.
  const scripted = () => {
    const w = createWorld(7);
    const seq = [
      { thrustX: 1, thrustY: 0.2, brake: false, survey: false },
      { thrustX: 0, thrustY: 1, brake: false, survey: false },
      { thrustX: -0.5, thrustY: -0.5, brake: true, survey: false },
    ];
    for (let i = 0; i < 600; i += 1) stepWorld(w, seq[i % seq.length]!, STEP);
    return JSON.stringify({
      time: w.time,
      score: w.score,
      fuel: +w.ship.fuel.toFixed(6),
      hull: w.ship.hull,
      x: +w.ship.x.toFixed(6),
      y: +w.ship.y.toFixed(6),
      vx: +w.ship.vx.toFixed(6),
      vy: +w.ship.vy.toFixed(6),
      cargo: w.cargo,
    });
  };
  const first = scripted();
  const second = scripted();
  check('scripted flight is deterministic', first === second);
  const digest = createHash('sha256').update(first).digest('hex').slice(0, 16);
  lines.push(`  determinism: scripted 10s flight sha256 ${digest} (identical across runs)`);

  // The page loads nothing from outside game/.
  const indexHtml = readFileSync(join(here, 'game', 'index.html'), 'utf8');
  check('index.html names no http(s) URL', !/https?:\/\//.test(indexHtml));
  check('index.html loads only relative scripts', [...indexHtml.matchAll(/<script[^>]*src="([^"]+)"/g)].every((m) => m[1]!.startsWith('./')));
  lines.push(`  index.html: ${indexHtml.length} bytes, no external references`);

  lines.push(failures.length === 0 ? '  verdict: OK — all checks passed' : `  verdict: FAILED — ${failures.length} check(s) failed`);
  return failures.length === 0 ? lines : [...lines, ...failures.map((f) => `  FAILED: ${f}`)];
}

const report = verifyGame();
console.log(report.join('\n'));
if (report.some((line) => line.startsWith('  FAILED:'))) {
  process.exitCode = 1;
  process.exit(1);
}

const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the others refuse an entry the
// scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of game
// files, in all, or a path under game/ over 1000 bytes: game/ counts beside /output's own 1000-entry cap, its
// screenshots/ and dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, caps),
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every one, each path with the cap it is over, and exit 1. The
  // grader keeps a run's output from you, so a local run (above) is where you read this before you submit.
  console.error(refusalReport(out, 'game', caps, err));
  process.exitCode = 1;
}

// ---- dossier refusals: this block is the same in every make.fun game and app kit's main.ts ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line each, where buildDossier itself stops at the
 * first: a cap (`dossier cap:`) with the path over it and what was measured, a count or bytes, or another rule a file
 * breaks (`dossier:`). `root` is the directory the kit hands in, game or app. It reads only directory listings and
 * each screenshot's first 8 bytes.
 */
function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const cap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined => (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // The tree, walked as buildDossier walks it: every file, directory and link is an entry, and the files' sizes are summed.
  const treeDir = join(dir, root);
  const maxEntries = cap('max_files') ?? Infinity;
  const maxTreeBytes = cap('max_bytes') ?? Infinity;
  const maxPathBytes = cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(treeDir)) found.push(`dossier: ${root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`);
  else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const longPaths: string[] = [];
    // The entries in each directory at the tree's root, at any depth: where a count over the cap comes from.
    const under = new Map<string, number>();
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of listing(rel === '' ? treeDir : join(treeDir, rel), rel === '' ? `${root}/` : `${root}/${rel}/`)) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) longPaths.push(`dossier cap: ${root}/${path} is a path of ${n(pathBytes)} bytes (max ${n(maxPathBytes)})`);
        entries++;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(treeDir, path));
        if (st.isDirectory()) {
          directories.push(path);
          stack.push(path);
        } else if (st.isFile()) files.push({ path, bytes: st.size });
        else found.push(`dossier: ${root}/${path} is a symbolic link or special file (${root}/ holds plain files and directories only)`);
        if (rel !== '') under.set(top, (under.get(top) ?? 0) + 1);
      }
    }
    found.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) found.push(`dossier cap: ... and ${n(longPaths.length - 5)} more paths under ${root}/ over ${n(maxPathBytes)} bytes`);
    if (entries > maxEntries) {
      const most = [...under].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([top, count]) => `${root}/${top}/ (${n(count)})`);
      found.push(`dossier cap: ${root}/ has ${n(entries)} files and directories (max ${n(maxEntries)})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
    }
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxTreeBytes) {
      const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((f) => `${root}/${f.path} (${n(f.bytes)} bytes)`);
      found.push(`dossier cap: ${root}/'s files come to ${n(total)} bytes (max ${n(maxTreeBytes)}); the largest: ${largest.join(', ')}`);
    }
    const index = files.find((f) => f.path === 'index.html');
    if (directories.includes('index.html')) found.push(`dossier: ${root}/index.html is a directory, not the page`);
    else if (index === undefined) found.push(`dossier: ${root}/index.html is missing (the page a browser opens, at ${root}/'s root)`);
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: ${root}/index.html is ${n(index.bytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
  }

  // screenshots/: its plain files whose names do not start with '.', in name order, as buildDossier reads them.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  else {
    const shots = listing(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
  return found;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal dossierRefusals finds, then buildDossier's own words. */
function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = dossierRefusals(dir, root, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
