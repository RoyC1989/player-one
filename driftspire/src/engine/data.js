// All tuning numbers live here, so balancing never means hunting through logic.
// One tick is one hour. Rates are written as "X per day / DAY" where that reads easier.
import { GJ, TJ, PJ, formatEnergy, formatNumber } from './units.js';

export const DAY = 24; // hours
export const HOME_NAME = 'the Cradle';
export const HOME_DISTANCE_LY = 2_600_000;
export const GATE_X = 70; // ly from the start to the Rim Gate (end of chapter 1)
export const MAP_HALF_HEIGHT = 17; // ly
export const EXTRA_SYSTEMS = 22;
export const LOG_LIMIT = 80;

// Every rate below is per hour.
export const RATES = {
  gather: { ice: 4, ore: 1.6, biomass: 2, crystal: 0.05, salvage: 0.12 }, // per team
  skimFactor: 1, // gas giant scooping: endless, but the shields are expensive
  teamCrew: 300, // crew needed per gathering team
  solarPerLevel: 3 * TJ / DAY, // at a yellow star
  cityBase: 6 * TJ / DAY, // the city's own systems
  lifePerCrew: 12 * GJ / DAY, // per person
  shieldBase: 5 * TJ / DAY, // times severity squared
  voidShield: 8 * TJ / DAY, // away from a world
  hopPower: 1 * TJ, // drive power while travelling between worlds
  hoursPerAu: 8,
  minHopHours: 2,
  coastSpeed: 0.5, // share of normal speed when the drive has no power
  launchPerG: 20 * TJ, // one-off, lifting off a world, per g
  foodPerCrew: 0.005 / DAY, // t per person (5 kg a day)
  minCrew: 100,
  wakePerUpgrade: 200, // sleepers woken to staff each module upgrade
  wakeBatch: 100, // sleepers woken by hand at a time
  hungerLoss: 0.01 / DAY, // share of crew lost per hour without food or life support
  unpoweredVoidHull: 2 / DAY, // hull lost per hour when the void shield is dark
  shardEnergy: 1 * PJ,
  shardChancePerTeam: 0.012 / DAY, // per salvage team, on ruined worlds
  hydroFood: 5 / DAY, // t per level
  hydroIce: 2 / DAY, // t per level
  hydroEnergy: 3 * TJ / DAY, // per level
  repair: { hull: 10, ore: 40, energy: 5 * TJ },
  eventChance: { hop: 0.006, landed: 0.0015, space: 0.002, arrival: 0.3 }, // arrival: once per fold
  eventGraceHours: 2 * DAY,
};

export const RESOURCES = [
  { id: 'ice', label: 'Ice', unit: 't', hint: 'Fusion fuel.' },
  { id: 'ore', label: 'Ore', unit: 't', hint: 'Upgrades and hull repair.' },
  { id: 'food', label: 'Food', unit: 't', hint: 'From biomass or hydroponics.' },
  { id: 'crystal', label: 'Crystal', unit: '', decimals: 1, hint: 'Capacitors, fold drive, drones.' },
  { id: 'salvage', label: 'Salvage', unit: '', hint: 'Parts from ruins and wrecks.' },
  { id: 'shards', label: 'Heartstone shards', unit: '', hint: '1 PJ each, on demand.' },
];

// Deposit keys on planets; biomass becomes food when gathered.
export const DEPOSITS = {
  ice: { label: 'Ice', unit: 't', into: 'ice' },
  ore: { label: 'Ore', unit: 't', into: 'ore' },
  biomass: { label: 'Biomass', unit: 't', into: 'food' },
  crystal: { label: 'Crystal', unit: '', into: 'crystal' },
  salvage: { label: 'Salvage', unit: '', into: 'salvage' },
};

export const HAZARD_KEYS = ['air', 'radiation', 'thermal', 'weather'];

// Unshielded effects are per severity point per hour.
export const HAZARDS = {
  air: {
    label: 'Atmosphere', shield: 'Air seal',
    levels: ['Breathable', 'Thin', 'Toxic', 'Vacuum'],
    effect: 'crew lost, teams slowed', crewPct: 0.4 / DAY, gatherPenalty: 0.2,
  },
  radiation: {
    label: 'Radiation', shield: 'Rad screen',
    levels: ['Low', 'Elevated', 'High', 'Lethal'],
    effect: 'crew lost', crewPct: 0.35 / DAY,
  },
  thermal: {
    label: 'Temperature', shield: 'Thermal shield',
    levels: ['Mild', 'Harsh', 'Severe', 'Extreme'],
    effect: 'hull stress, crew lost', hull: 0.6 / DAY, crewPct: 0.15 / DAY,
  },
  weather: {
    label: 'Weather', shield: 'Storm shield',
    levels: ['Calm', 'Storms', 'Violent', 'Superstorms'],
    effect: 'hull damage', hull: 1.2 / DAY,
  },
};

export const STAR_TYPES = {
  redDwarf: { label: 'Red dwarf', lum: 0.3, rad: 1, weight: 5, color: '#ff7a59' },
  orangeDwarf: { label: 'Orange dwarf', lum: 0.7, rad: 0, weight: 3, color: '#ffb35c' },
  yellow: { label: 'Yellow star', lum: 1, rad: 0, weight: 2, color: '#ffe680' },
  blueWhite: { label: 'Blue-white star', lum: 3, rad: 2, weight: 1, color: '#9fd3ff' },
  binary: { label: 'Binary pair', lum: 1.6, rad: 1, weight: 1, color: '#e0c3ff' },
};

// Worlds are rich in one or two things and lack others, so the city has to move
// to find what it is short of. Ranges are [min, max], scaled up with depth.
export const PLANET_TYPES = {
  temperate: {
    label: 'Temperate world', tempC: [0, 30], gravity: [0.7, 1.3], air: [0, 1], weather: [0, 2],
    deposits: { biomass: [3000, 8000], ice: [2000, 6000], ore: [300, 900] },
  },
  ocean: {
    label: 'Ocean world', tempC: [-5, 35], gravity: [0.8, 1.5], air: [0, 2], weather: [1, 3],
    deposits: { ice: [12000, 30000], biomass: [1000, 3000] },
  },
  jungle: {
    label: 'Jungle world', tempC: [25, 55], gravity: [0.8, 1.4], air: [0, 2], weather: [1, 3],
    deposits: { biomass: [6000, 15000], crystal: [5, 20] },
  },
  desert: {
    label: 'Desert world', tempC: [40, 130], gravity: [0.5, 1.2], air: [1, 2], weather: [1, 3],
    deposits: { ore: [2500, 7000], crystal: [25, 70] },
  },
  barren: {
    label: 'Airless rock', tempC: [-170, 200], gravity: [0.2, 0.9], air: [3, 3], weather: [0, 0],
    deposits: { ore: [5000, 12000], crystal: [10, 40], salvage: [0, 30] },
  },
  ice: {
    label: 'Ice world', tempC: [-210, -60], gravity: [0.3, 1.1], air: [1, 3], weather: [0, 2],
    deposits: { ice: [15000, 40000], ore: [300, 1200] },
  },
  ruins: {
    label: 'Ruined world', tempC: [-40, 40], gravity: [0.6, 1.2], air: [0, 2], weather: [0, 2],
    deposits: { salvage: [80, 220], ore: [500, 2000], crystal: [5, 25] },
  },
  gasGiant: {
    label: 'Gas giant (orbit)', skim: true, tempC: [-180, -110], gravity: [0.2, 0.2],
    fixed: { air: 3, thermal: 1, weather: 0 }, radiationBonus: 1,
    deposits: {},
  },
};

// Which planet types appear by distance from the star (orbit / sqrt(luminosity)).
export const ZONES = {
  hot: [['desert', 3], ['barren', 3], ['ruins', 1]],
  habitable: [['temperate', 3], ['ocean', 3], ['jungle', 3], ['ruins', 2], ['desert', 1]],
  cold: [['ice', 4], ['gasGiant', 4], ['barren', 2], ['ruins', 1]],
};

// Index 1 is where the city wakes up: gentle, with ice, food and some ore,
// but no crystal or salvage, so the first trips are to the neighbours.
export const START_LAYOUT = [
  { type: 'desert', orbit: 0.55, override: { deposits: { ore: 4000, crystal: 40 } } },
  {
    type: 'temperate', orbit: 1.0, start: true,
    override: {
      tempC: 14, gravity: 0.9,
      hazards: { air: 0, radiation: 0, thermal: 0, weather: 1 },
      deposits: { ice: 9000, ore: 1500, biomass: 5000 },
    },
  },
  { type: 'ruins', orbit: 1.6, override: { deposits: { salvage: 160, ore: 1000, crystal: 10 } } },
  { type: 'gasGiant', orbit: 5.2 },
];
export const START_TEAMS = { ice: 2, ore: 1 };
// The city carries 40,000 people; most sleep in cryo until there is work (and food) for them.
export const START_CREW = 1200;
export const START_SLEEPERS = 38_800;

const BASE_STORAGE = { ice: 2000, ore: 1000, food: 800, crystal: 40, salvage: 150 };
const n0 = (v) => formatNumber(Math.round(v));

// value(level) gives the module's effect; stats(value) lists it as [label, text] rows
// for the stats block, so a hovered upgrade can show old and new side by side.
export const MODULES = {
  reactor: {
    name: 'Reactor', icon: 'reactor', blurb: 'Burns ice into energy.',
    start: 1, max: 8, growth: 1.9, cost: { ore: 80, salvage: 2 },
    value: (l) => ({ throughput: 8 * l, yieldPerTon: 1.5 * TJ * (1 + 0.15 * (l - 1)) }),
    stats: (v) => [['Reactor burn', `${n0(v.throughput)} t ice/h`], ['Fusion yield', `${formatEnergy(v.yieldPerTon)}/t`]],
  },
  capacitors: {
    name: 'Capacitors', icon: 'battery', blurb: 'Energy storage. A fold needs its whole charge at once.',
    start: 1, max: 8, growth: 2, cost: { ore: 90, crystal: 1 },
    value: (l) => 0.25 * PJ * 2.5 ** (l - 1),
    stats: (v) => [['Energy capacity', formatEnergy(v)]],
  },
  drive: {
    name: 'Fold drive', icon: 'fold', blurb: 'Jump range and cost per light-year.',
    start: 1, max: 8, growth: 2, cost: { ore: 150, salvage: 6, crystal: 2 },
    value: (l) => ({ range: 6 + 2.5 * (l - 1), perLy: 0.8 * PJ * 0.88 ** (l - 1) }),
    stats: (v) => [['Fold range', `${v.range} ly`], ['Fold cost', `${formatEnergy(v.perLy)}/ly`]],
  },
  drills: {
    name: 'Drills', icon: 'drill', blurb: 'How much each team gathers.',
    start: 1, max: 8, growth: 1.8, cost: { ore: 60, salvage: 1 },
    value: (l) => 1 + 0.4 * (l - 1),
    stats: (v) => [['Gathering', `x${v.toFixed(1)}`]],
  },
  bays: {
    name: 'Drone bays', icon: 'drone', blurb: `Teams that can work at once (${RATES.teamCrew} crew each).`,
    start: 1, max: 6, growth: 1.9, cost: { ore: 80, salvage: 3 },
    value: (l) => 2 + l,
    stats: (v) => [['Team slots', `${v}`]],
  },
  storage: {
    name: 'Cargo holds', icon: 'crate', blurb: 'How much of each resource the city can carry.',
    start: 1, max: 8, growth: 1.7, cost: { ore: 70, salvage: 2 },
    value: (l) => Object.fromEntries(Object.entries(BASE_STORAGE).map(([k, v]) => [k, Math.round(v * 1.6 ** (l - 1))])),
    stats: (v) => [['Holds', `ice ${n0(v.ice)} t, ore ${n0(v.ore)} t`]],
  },
  shields: {
    name: 'Shields', icon: 'shield', blurb: 'Lowers the energy every shield costs.',
    start: 1, max: 8, growth: 1.8, cost: { ore: 70, salvage: 2 },
    value: (l) => 0.85 ** (l - 1),
    stats: (v) => [['Shield upkeep', `x${v.toFixed(2)}`]],
  },
  hull: {
    name: 'Hull', icon: 'hull', blurb: 'Maximum hull integrity.',
    start: 1, max: 8, growth: 1.7, cost: { ore: 120 },
    value: (l) => 100 + 25 * (l - 1),
    stats: (v) => [['Max hull', `${v}`]],
  },
  solar: {
    name: 'Solar', icon: 'sun', blurb: 'Free energy from the star. Stronger near bright stars.',
    start: 1, max: 8, growth: 1.6, cost: { ore: 50, salvage: 1 },
    value: (l) => RATES.solarPerLevel * l,
    stats: (v) => [['Solar (yellow star)', `${formatEnergy(v)}/h`]],
  },
  hydroponics: {
    name: 'Hydroponics', icon: 'leaf', blurb: 'Grows food from ice and energy.',
    start: 0, max: 6, growth: 1.7, cost: { ore: 60, salvage: 2 },
    value: (l) => l,
    stats: (v) => [['Hydroponics', v === 0 ? 'none' : `${formatNumber(RATES.hydroFood * v, 2)} t food/h`]],
  },
  defense: {
    name: 'Defense', icon: 'target', blurb: 'Better odds when something hunts the city.',
    start: 1, max: 8, growth: 1.8, cost: { ore: 100, salvage: 3, crystal: 1 },
    value: (l) => l,
    stats: (v) => [['Defense', `strength ${v}`]],
  },
  sensors: {
    name: 'Sensors', icon: 'radar', blurb: 'Scan systems before you fold; better odds of hiding.',
    start: 1, max: 6, growth: 1.7, cost: { ore: 60, salvage: 2 },
    value: (l) => 10 + 5 * (l - 1),
    stats: (v) => [['Sensor range', `${v} ly`]],
  },
};
