// The Halcyon Reach: the star system the game explores.
// Pure data: names, resources, survey targets and their discovery text.
// Nothing here is copied from any existing game; all names are original.

export const SYSTEM_NAME = 'Halcyon Reach';
export const SHIP_NAME = 'SSV Kestrel';
export const STATION_NAME = 'Gateway Station';
export const STAR_NAME = 'Ember';

export const STAR = {
  name: STAR_NAME,
  radius: 170,
  color: '#ffb347',
  core: '#fff3c4',
};

export const RESOURCE_DEFS = [
  { id: 'helium3', label: 'Helium-3', unit: 't', color: '#ffd166' },
  { id: 'titanium', label: 'Titanium', unit: 't', color: '#d7dee8' },
  { id: 'xenocrystal', label: 'Xenocrystal', unit: 'kg', color: '#b388ff' },
  { id: 'water', label: 'Water', unit: 't', color: '#4fc3f7' },
  { id: 'salvage', label: 'Salvage', unit: 't', color: '#ff8a65' },
];

// Six survey targets. `orbitRadius` is the distance from the star, `period`
// the seconds for one full orbit, `phase` the starting angle. `yield` is the
// cargo gained by a completed survey. `scan` is what the ship's scanner
// reports when the target is selected; `log` is the discovery-log entry
// written when the survey completes.
export const TARGET_DEFS = [
  {
    id: 'aurelia',
    name: 'Aurelia',
    kind: 'gas-giant',
    resource: 'helium3',
    yield: 60,
    radius: 150,
    orbitRadius: 950,
    period: 420,
    phase: 0.6,
    color: '#e8a94e',
    color2: '#8a5a1d',
    ring: true,
    scan: 'Ringed gas giant. Upper atmosphere rich in helium-3; scoop runs are safe above the cloud deck.',
    log: 'Aurelia surveyed: helium-3 scooped from the cloud tops. The rings are water ice, older than the station.',
  },
  {
    id: 'cinder',
    name: 'Cinder',
    kind: 'volcanic',
    resource: 'titanium',
    yield: 50,
    radius: 86,
    orbitRadius: 1450,
    period: 540,
    phase: 2.4,
    color: '#e4572e',
    color2: '#5e1f0e',
    ring: false,
    scan: 'Volcanic world. Fresh lava flows expose titanium veins; land the survey on the night side.',
    log: 'Cinder surveyed: titanium veins mapped along a cooling lava flow. The ground is still warm under the skids.',
  },
  {
    id: 'thalassa',
    name: 'Thalassa',
    kind: 'ocean',
    resource: 'water',
    yield: 55,
    radius: 104,
    orbitRadius: 1950,
    period: 660,
    phase: 4.1,
    color: '#2e86de',
    color2: '#0c3b66',
    ring: false,
    scan: 'Ocean world, no land at all. Sub-surface currents carry fresh water; the seas are calm today.',
    log: 'Thalassa surveyed: water tanks filled from a calm equatorial sea. Something large moved below the hull.',
  },
  {
    id: 'verdant',
    name: 'Verdant',
    kind: 'jungle',
    resource: 'xenocrystal',
    yield: 45,
    radius: 96,
    orbitRadius: 2450,
    period: 780,
    phase: 1.2,
    color: '#43aa5b',
    color2: '#123f22',
    ring: false,
    scan: 'Jungle world. Xenocrystals grow in the canopy clearings and sing faintly on the survey band.',
    log: 'Verdant surveyed: xenocrystals cut from a canopy clearing. They hum when the cabin lights go out.',
  },
  {
    id: 'glacies',
    name: 'Glacies',
    kind: 'ice',
    resource: 'water',
    yield: 40,
    radius: 78,
    orbitRadius: 2950,
    period: 900,
    phase: 5.3,
    color: '#bfe8f5',
    color2: '#4a7d99',
    ring: false,
    scan: 'Frozen world. Ancient glaciers hide clean water ice; watch for white-out gusts near the poles.',
    log: 'Glacies surveyed: water ice cut from a blue glacier a thousand winters old. The wind sounds like a choir.',
  },
  {
    id: 'meridian',
    name: 'Meridian Wreck',
    kind: 'wreck',
    resource: 'salvage',
    yield: 30,
    radius: 60,
    orbitRadius: 3250,
    period: 1020,
    phase: 3.3,
    color: '#9a8f7a',
    color2: '#4a4238',
    ring: false,
    scan: 'Derelict survey ship, silent for forty years. Her hold is intact and her log buoy still blinks.',
    log: 'Meridian Wreck surveyed: salvage recovered, and her log buoy too. Her last entry reads: "The Reach is kind."',
  },
];

// The home station orbits closer in than every target.
export const STATION = {
  name: STATION_NAME,
  orbitRadius: 700,
  period: 300,
  phase: 0.15,
  radius: 46,
};

export const ASTEROID_BELT = {
  inner: 2620,
  outer: 3120,
  count: 26,
};

// Mission tuning: what the simulation and the HUD both read.
export const TUNING = {
  thrustAccel: 260, // world units per second squared
  maxSpeed: 340,
  drag: 0.1, // velocity damping per second
  fuelMax: 100,
  fuelBurn: 3.6, // per second of full thrust
  fuelSurveyBonus: 8, // fuel siphoned after each completed survey
  hullMax: 100,
  asteroidDamage: 10,
  starDamage: 12,
  surveySeconds: 2.5, // hold-to-survey time
  surveyRange: 110, // extra reach beyond a target's radius
  dockRadius: 90,
  dockSpeed: 60,
  timeBonusWindow: 1200, // seconds; faster finishes earn more
  timeBonusRate: 2,
  discoveryScore: 100,
};
