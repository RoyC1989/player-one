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
  gather: { ice: 4, ore: 1.6, biomass: 2, crystal: 0.05, salvage: 0.12, gas: 0.07 }, // per team (gas: kg deuterium)
  teamCrew: 300, // crew needed per gathering team
  cityBase: 6 * TJ / DAY, // the city's own systems
  lifePerCrew: 2 * GJ / DAY, // per person, about 23 kW (the ISS runs about 14 kW per astronaut)
  hopPower: 1 * TJ, // drive power while travelling between worlds
  hoursPerAu: 8,
  minHopHours: 2,
  coastSpeed: 0.5, // share of normal speed when the drive has no power
  launchPerG: 20 * TJ, // one-off, lifting off a world's surface, per g
  landPerG: 5 * TJ, // one-off, coming down from orbit, per g
  foodPerCrew: 0.005 / DAY, // t per person (5 kg a day)
  minCrew: 100,
  wakePerUpgrade: 200, // sleepers woken to staff each module upgrade
  crewReplace: 25, // sleepers woken an hour to replace losses, while everyone is fed and powered
  hungerLoss: 0.01 / DAY, // share of crew lost per hour without food or life support
  shardEnergy: 1 * PJ,
  shardChancePerTeam: 0.012 / DAY, // per salvage team, on ruined worlds
  hydroFood: 5 / DAY, // t per level
  hydroIce: 2 / DAY, // t per level
  hydroEnergy: 3 * TJ / DAY, // per level
  deuteriumPerTon: 0.035, // kg of deuterium in a tonne of ice (the real ratio)
  cloudCut: 0.25, // share of sunlight lost per weather level, on the surface
  coronaHull: 1.5, // hull lost per hour to heat soak on a sun dive, whatever the shield does
  repair: { hull: 10, ore: 40, energy: 5 * TJ },
  eventChance: { hop: 0.006, landed: 0.0015, orbit: 0.0015, space: 0.002, fold: 0.001, arrival: 0.3 }, // arrival: once per fold
  eventGraceHours: 2 * DAY,
};

// One shield holds everything pushing on the city. Pressure is in points; the shield's
// load trails the pressure (latency), its power grows faster than the load, and strain
// builds while it works hard (more power, lower rating) and fades when it rests.
export const SHIELD = {
  powerPerLoad: 300 * GJ, // per hour at a load of 1 point
  exponent: 1.5, // twice the load costs about 2.8x the power
  follow: 0.35, // share of the gap to the pressure closed each hour
  comfort: 0.5, // share of the rating below which strain recovers
  wear: 0.015, // strain per hour per share of the rating above comfort
  recover: 0.02, // strain per hour when idle
  ratingLoss: 0.5, // full strain halves the rating
  bleedHull: 0.8, // hull lost per hour per point over the rating
  bleedCrew: 0.1 / 100, // share of crew lost per hour per point over the rating
};

export const PRESSURE = {
  air: [0, 0.5, 1.5, 3], // by severity, on the surface
  radiation: [0, 1, 2, 3.5], // on the surface and in orbit
  weather: [0, 1, 2.5, 4.5], // on the surface
  thermalPerDegree: 1 / 60, // per °C beyond 15 °C either side of a mild 15 °C
  thermalMild: 15,
  void: 0.5, // space itself: in orbit, between worlds, at the edge
  belt: 1.5, // falling rock in an asteroid belt
  corona: 4.5, // a star's heat on a sun dive
  fold: { base: 0.5, peak: 1.5, peakPerLy: 0.3, width: 0.2, wobble: 0.1 }, // bell curve over the trip
};

// Harrow hunters: their guns add pressure every hour until their ammunition runs out or
// the city's Defense destroys them.
export const HARROW = {
  firepower: 1.2, // pressure points per ship
  hullPerShip: 40,
  ammoHours: (sev) => 6 + 4 * sev,
  damagePerDefense: 6, // enemy hull per hour per Defense level
  salvagePerShip: 5,
};

export const RESOURCES = [
  { id: 'ice', label: 'Ice', unit: 't', hint: 'Water: refined into deuterium, grows food.' },
  { id: 'deuterium', label: 'Deuterium', unit: 'kg', decimals: 1, hint: 'Fusion fuel: refined from ice or skimmed from gas giants.' },
  { id: 'ore', label: 'Ore', unit: 't', hint: 'Upgrades and hull repair.' },
  { id: 'food', label: 'Food', unit: 't', hint: 'From biomass or hydroponics.' },
  { id: 'crystal', label: 'Crystal', unit: '', decimals: 1, hint: 'Heartstone, fold drive, drones.' },
  { id: 'salvage', label: 'Salvage', unit: '', hint: 'Parts from ruins and wrecks.' },
  { id: 'shards', label: 'Heartstone shards', unit: '', hint: '1 PJ each, on demand.' },
];

// Deposit keys on planets; biomass becomes food and gas becomes deuterium when gathered.
export const DEPOSITS = {
  ice: { label: 'Ice', unit: 't', into: 'ice' },
  gas: { label: 'Deuterium gas', unit: 'kg', into: 'deuterium' },
  ore: { label: 'Ore', unit: 't', into: 'ore' },
  biomass: { label: 'Biomass', unit: 't', into: 'food' },
  crystal: { label: 'Crystal', unit: '', into: 'crystal' },
  salvage: { label: 'Salvage', unit: '', into: 'salvage' },
};

export const HAZARD_KEYS = ['air', 'radiation', 'thermal', 'weather'];

export const HAZARDS = {
  air: { label: 'Atmosphere', levels: ['Breathable', 'Thin', 'Toxic', 'Vacuum'] },
  radiation: { label: 'Radiation', levels: ['Low', 'Elevated', 'High', 'Lethal'] },
  thermal: { label: 'Temperature', levels: ['Mild', 'Harsh', 'Severe', 'Extreme'] },
  weather: { label: 'Weather', levels: ['Calm', 'Storms', 'Violent', 'Superstorms'] },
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
    label: 'Gas giant (orbit)', skim: true, tempC: [-180, -110], gravity: [0, 0],
    fixed: { air: 3, thermal: 1, weather: 0 }, radiationBonus: 1,
    deposits: {},
  },
  belt: {
    label: 'Asteroid belt', belt: true, tempC: [-120, -40], gravity: [0, 0],
    fixed: { air: 3, thermal: 0, weather: 0 },
    deposits: { ore: [3000, 8000], crystal: [15, 45], ice: [1500, 5000] },
  },
  corona: {
    label: 'Sun dive', corona: true, tempC: [1400, 1600], gravity: [0, 0],
    fixed: { air: 3, thermal: 3, weather: 0 },
    deposits: {},
  },
};
// Worlds you can only orbit: no surface to land on.
export const orbitOnly = (planet) => Boolean(planet.skim || planet.belt || planet.corona);
export const BELT_CHANCE = 0.5;
export const BELT_ORBIT = [2.2, 3.5]; // AU, times the square root of the star's luminosity
export const CORONA_ORBIT = 0.2; // AU, times the square root of the luminosity: 25x the sunlight
export const DAY_HOURS = [10, 60]; // how long a world's day lasts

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
    type: 'temperate', orbit: 1.0,
    override: {
      start: true, tempC: 14, gravity: 0.9, dayHours: 24,
      hazards: { air: 0, radiation: 0, thermal: 0, weather: 1 },
      deposits: { ice: 9000, ore: 1500, biomass: 5000 },
    },
  },
  { type: 'ruins', orbit: 1.6, override: { deposits: { salvage: 160, ore: 1000, crystal: 10 } } },
  { type: 'gasGiant', orbit: 5.2 },
];
export const START_TEAMS = { ice: 2, ore: 1 };
export const START_RESOURCES = { ice: 200, deuterium: 6, ore: 150, food: 400, crystal: 2, salvage: 15, shards: 0 };
// The city carries 40,000 people; most sleep in cryo until there is work (and food) for them.
export const START_CREW = 1200;
export const START_SLEEPERS = 38_800;

const BASE_STORAGE = { ice: 2000, deuterium: 40, ore: 1000, food: 800, crystal: 40, salvage: 150 };
const n0 = (v) => formatNumber(Math.round(v));

// value(level) gives the module's effect; stats(value) lists it as [label, text] rows
// for the stats block, so a hovered upgrade can show old and new side by side.
export const MODULES = {
  reactor: {
    name: 'Reactor', icon: 'reactor', blurb: 'Fuses deuterium into energy: size and efficiency.',
    start: 1, max: 8, growth: 1.9, cost: { ore: 80, salvage: 2 },
    value: (l) => ({ burn: 0.12 * 1.3 ** (l - 1), yieldPerKg: 100 * TJ * (1 + 0.12 * (l - 1)) }),
    stats: (v) => [['Output', `${formatEnergy(v.burn * v.yieldPerKg)}/h`], ['Fuel', `${formatNumber(v.burn, 2)} kg D/h`]],
  },
  refinery: {
    name: 'Refinery', icon: 'drop', blurb: 'Pulls deuterium out of ice (35 g a tonne): speed and recovery.',
    start: 1, max: 8, growth: 1.7, cost: { ore: 60, salvage: 1 },
    value: (l) => ({ ice: 8 * 1.35 ** (l - 1), recovery: 0.5 + 0.05 * (l - 1) }),
    stats: (v) => [['Deuterium', `${n0(v.ice * RATES.deuteriumPerTon * v.recovery * 1000)} g/h`], ['From ice', `${n0(v.ice)} t/h`]],
  },
  heartstone: {
    name: 'Heartstone', icon: 'battery', blurb: 'The city\'s battery. A fold needs its whole charge at once.',
    start: 1, max: 8, growth: 2, cost: { ore: 90, crystal: 1 },
    value: (l) => 0.25 * PJ * 2.5 ** (l - 1),
    stats: (v) => [['Holds', formatEnergy(v)]],
  },
  drive: {
    name: 'Fold drive', icon: 'fold', blurb: 'Jump range, cost per light-year and days in fold space.',
    start: 1, max: 8, growth: 2, cost: { ore: 150, salvage: 6, crystal: 2 },
    value: (l) => ({ range: 6 + 2.5 * (l - 1), perLy: 0.8 * PJ * 0.88 ** (l - 1), daysPerLy: 0.4 * 0.9 ** (l - 1) }),
    stats: (v) => [['Range', `${v.range} ly`], ['Charge', `${formatEnergy(v.perLy)}/ly`], ['Fold space', `${formatNumber(v.daysPerLy, 2)} d/ly`]],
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
    stats: (v) => [['Teams', `${v}`]],
  },
  storage: {
    name: 'Cargo holds', icon: 'crate', blurb: 'How much of each resource the city can carry.',
    start: 1, max: 8, growth: 1.7, cost: { ore: 70, salvage: 2 },
    value: (l) => Object.fromEntries(Object.entries(BASE_STORAGE).map(([k, v]) => [k, Math.round(v * 1.6 ** (l - 1))])),
    stats: (v) => [['Holds', `ice ${n0(v.ice)} t, ore ${n0(v.ore)} t, D ${n0(v.deuterium)} kg`]],
  },
  shields: {
    name: 'Shields', icon: 'shield', blurb: 'How much pressure the shield holds, and how cheaply.',
    start: 1, max: 8, growth: 1.8, cost: { ore: 70, salvage: 2 },
    value: (l) => ({ rating: 8 + 2 * (l - 1), efficiency: 0.9 ** (l - 1) }),
    stats: (v) => [['Rating', `${formatNumber(v.rating, 1)} pressure`], ['Power at 5 pressure', `${formatEnergy(SHIELD.powerPerLoad * 5 ** SHIELD.exponent * v.efficiency)}/h`]],
  },
  hull: {
    name: 'Hull', icon: 'hull', blurb: 'Maximum hull integrity.',
    start: 1, max: 8, growth: 1.7, cost: { ore: 120 },
    value: (l) => 100 + 25 * (l - 1),
    stats: (v) => [['Max hull', `${v}`]],
  },
  solar: {
    name: 'Solar', icon: 'sun', blurb: 'Energy from the star: falls with the square of the distance; only by day on the ground.',
    start: 1, max: 8, growth: 1.6, cost: { ore: 50, salvage: 1 },
    value: (l) => 1.2 * TJ * l,
    stats: (v) => [['At 1 AU, full sun', `${formatEnergy(v)}/h`]],
  },
  hydroponics: {
    name: 'Hydroponics', icon: 'leaf', blurb: 'Grows food from ice and energy.',
    start: 0, max: 6, growth: 1.7, cost: { ore: 60, salvage: 2 },
    value: (l) => l,
    stats: (v) => [['Food', v === 0 ? 'none' : `${formatNumber(RATES.hydroFood * v, 2)} t/h`]],
  },
  defense: {
    name: 'Defense', icon: 'target', blurb: 'Better odds when something hunts the city.',
    start: 1, max: 8, growth: 1.8, cost: { ore: 100, salvage: 3, crystal: 1 },
    value: (l) => l,
    stats: (v) => [['Damage to raiders', `${v * HARROW.damagePerDefense} hull/h`]],
  },
  sensors: {
    name: 'Sensors', icon: 'radar', blurb: 'Scan systems before you fold; better odds of hiding.',
    start: 1, max: 6, growth: 1.7, cost: { ore: 60, salvage: 2 },
    value: (l) => 10 + 5 * (l - 1),
    stats: (v) => [['Range', `${v} ly`]],
  },
};
