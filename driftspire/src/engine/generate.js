// Builds the star cluster from a seed: a guaranteed "spine" of stepping stones
// from the start to the Rim Gate, plus scattered side systems.
import { createRng } from './rng.js';
import {
  PLANET_TYPES, STAR_TYPES, ZONES, START_LAYOUT, GATE_X, MAP_HALF_HEIGHT, EXTRA_SYSTEMS,
  BELT_CHANCE, BELT_ORBIT, CORONA_ORBIT, DAY_HOURS, orbitOnly,
} from './data.js';

const NAME_START = ['Ka', 'Ve', 'Lor', 'Tha', 'Mi', 'Sa', 'Ory', 'Del', 'Quen', 'Ash', 'Bel', 'Cor', 'Ith', 'Nem', 'Pra', 'Zer', 'Ul', 'Va', 'Hes', 'Tor'];
const NAME_END = ['ran', 'tis', 'eon', 'ara', 'ix', 'oth', 'una', 'esh', 'ivar', 'olan', 'ys', 'enne', 'ari', 'um', 'ade', 'orin'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const MIN_SPACING_LY = 2.8;

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round = (v, places) => Math.round(v * 10 ** places) / 10 ** places;

export function thermalSeverity(tempC) {
  const offset = Math.abs(tempC - 15);
  if (offset < 30) return 0;
  if (offset < 90) return 1;
  if (offset < 170) return 2;
  return 3;
}

// Deuterium comes from gas giants (skimmed) or from ice (refined).
export function isFuelSource(planet) {
  return planet.skim || (planet.deposits.ice ?? 0) >= 1000;
}

function uniqueName(rng, used) {
  for (let i = 0; i < 50; i++) {
    const name = rng.pick(NAME_START) + rng.pick(NAME_END);
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  const fallback = `Unnamed-${used.size}`;
  used.add(fallback);
  return fallback;
}

function rollSeverity(rng, [min, max], depth) {
  return clamp(rng.int(min, max) + (rng.chance(depth * 0.5) ? 1 : 0), 0, 3);
}

function makePlanet(rng, system, name, orbit, typeId) {
  const type = PLANET_TYPES[typeId];
  const fixed = type.fixed ?? {};
  const tempC = Math.round(rng.range(...type.tempC)) || 0; // never -0 (a save would turn it into 0)
  const radiation = system.star.rad + (type.radiationBonus ?? 0) + rng.int(-1, 1)
    + (rng.chance(system.depth * 0.4) ? 1 : 0);
  const hazards = {
    air: fixed.air ?? rollSeverity(rng, type.air, system.depth),
    radiation: clamp(radiation, 0, 3),
    thermal: fixed.thermal ?? thermalSeverity(tempC),
    weather: fixed.weather ?? rollSeverity(rng, type.weather, system.depth),
  };
  const deposits = {};
  for (const [res, [min, max]] of Object.entries(type.deposits)) {
    const amount = Math.round(rng.range(min, max) * (1 + 1.5 * system.depth));
    if (amount > 0) deposits[res] = amount;
  }
  const planet = {
    name,
    type: typeId,
    orbit: round(orbit, 2),
    gravity: round(rng.range(...type.gravity), 2),
    tempC,
    hazards,
    deposits,
    skim: Boolean(type.skim),
    belt: Boolean(type.belt),
    corona: Boolean(type.corona),
  };
  // Worlds turn at their own pace (ship time stays 24 hours); orbits get no night.
  if (!orbitOnly(planet)) planet.dayHours = rng.int(...DAY_HOURS);
  return planet;
}

// Every system has a sun dive (close to the star) and maybe an asteroid belt. Listed by orbit.
function addSpecialSites(rng, system, planets) {
  const root = Math.sqrt(system.star.lum);
  const sites = [makePlanet(rng, system, `${system.name} sun dive`, CORONA_ORBIT * root, 'corona')];
  if (rng.chance(BELT_CHANCE)) sites.push(makePlanet(rng, system, `${system.name} belt`, rng.range(...BELT_ORBIT) * root, 'belt'));
  return [...planets, ...sites].sort((a, b) => a.orbit - b.orbit);
}

function randomPlanets(rng, system) {
  const count = rng.int(3, 5);
  const root = Math.sqrt(system.star.lum);
  const planets = [];
  for (let i = 0; i < count; i++) {
    const orbit = 0.4 * root * 1.75 ** i * rng.range(0.85, 1.15);
    const zone = orbit / root;
    const table = zone < 0.6 ? ZONES.hot : zone < 1.7 ? ZONES.habitable : ZONES.cold;
    planets.push(makePlanet(rng, system, `${system.name} ${ROMAN[i]}`, orbit, rng.weighted(table)));
  }
  // Every system gets at least one way to refuel, so a careful player can't soft-lock.
  if (!planets.some(isFuelSource)) {
    const last = planets[count - 1];
    planets[count - 1] = makePlanet(rng, system, last.name, last.orbit, 'gasGiant');
  }
  return addSpecialSites(rng, system, planets);
}

function layoutPlanets(rng, system, layout) {
  const planets = layout.map((slot, i) => {
    const planet = makePlanet(rng, system, `${system.name} ${ROMAN[i]}`, slot.orbit, slot.type);
    const o = slot.override ?? {};
    return {
      ...planet,
      ...o,
      hazards: { ...planet.hazards, ...o.hazards },
      deposits: { ...planet.deposits, ...o.deposits },
    };
  });
  return addSpecialSites(rng, system, planets);
}

export function generateGalaxy(seed) {
  const rng = createRng(seed);
  const systems = [];
  const names = new Set();

  const addSystem = (x, y, { star, layout, gate = false } = {}) => {
    const starId = star ?? rng.weighted(Object.entries(STAR_TYPES).map(([id, t]) => [id, t.weight]));
    const system = {
      id: systems.length,
      name: uniqueName(rng, names),
      x: round(x, 1),
      y: round(y, 1),
      depth: clamp(x / GATE_X, 0, 1),
      star: { id: starId, ...STAR_TYPES[starId] },
      planets: [],
      visited: false,
      gate,
    };
    system.planets = layout ? layoutPlanets(rng, system, layout) : randomPlanets(rng, system);
    systems.push(system);
    return system;
  };

  addSystem(0, 0, { star: 'yellow', layout: START_LAYOUT });

  // The spine: steps start short (the first fold must fit early capacitors) and grow longer.
  let x = 0;
  let y = 0;
  while (x < GATE_X) {
    const step = rng.range(3.2, 4.4 + 3 * (x / GATE_X));
    const angle = rng.range(-0.6, 0.6) - y * 0.03;
    x += Math.cos(angle) * step;
    y = clamp(y + Math.sin(angle) * step, -MAP_HALF_HEIGHT, MAP_HALF_HEIGHT);
    addSystem(x, y, { gate: x >= GATE_X });
  }
  const gateId = systems.length - 1;

  for (let tries = 0; tries < 600 && systems.length < gateId + 1 + EXTRA_SYSTEMS; tries++) {
    const ex = rng.range(1, GATE_X + 4);
    const ey = rng.range(-MAP_HALF_HEIGHT, MAP_HALF_HEIGHT);
    if (systems.every((s) => Math.hypot(s.x - ex, s.y - ey) > MIN_SPACING_LY)) addSystem(ex, ey);
  }

  const startPlanet = systems[0].planets.findIndex((p) => p.start);
  return { systems, startId: 0, startPlanet, gateId, spineLength: gateId + 1 };
}
