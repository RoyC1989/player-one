// Read-only questions about a game state. Nothing in here changes the state.
// One tick is one hour, so every rate here is per hour.
import { MODULES, RATES, HAZARD_KEYS, HAZARDS, HOME_DISTANCE_LY, DAY } from './data.js';

export const moduleValue = (s, id) => MODULES[id].value(s.modules[id]);
export const capacity = (s) => moduleValue(s, 'capacitors');
export const reactor = (s) => moduleValue(s, 'reactor');
export const drive = (s) => moduleValue(s, 'drive');
export const gatherMult = (s) => moduleValue(s, 'drills');
export const shieldFactor = (s) => moduleValue(s, 'shields');
export const maxHull = (s) => moduleValue(s, 'hull');
export const sensorRange = (s) => moduleValue(s, 'sensors');

// How much of a resource the holds can carry (shards are small enough to be unlimited).
export function storageCap(s, res) {
  return moduleValue(s, 'storage')[res] ?? Infinity;
}

export const freeSpace = (s, res) => Math.max(0, storageCap(s, res) - s.resources[res]);

export const dayOf = (hour) => Math.floor(hour / DAY) + 1;
export const clockOf = (hour) => `${String(hour % DAY).padStart(2, '0')}:00`;

export const currentSystem = (s) => s.galaxy.systems[s.location.system];
export const currentPlanet = (s) => {
  const index = s.location.planet;
  return index == null ? null : currentSystem(s).planets[index];
};

// 'hop' (travelling between worlds) | 'landed' (on a world or skimming a giant) | 'space' (system edge)
export function context(s) {
  if (s.travel) return 'hop';
  return currentPlanet(s) ? 'landed' : 'space';
}

export const isBusy = (s) => s.status !== 'playing' || Boolean(s.travel) || Boolean(s.pendingEvent);

export function maxTeams(s) {
  return Math.min(moduleValue(s, 'bays'), Math.floor(s.crew / RATES.teamCrew));
}

export const teamsAssigned = (s) => Object.values(s.assignments).reduce((a, b) => a + b, 0);

export function depositAvailable(planet, res) {
  if (planet.skim) return res === 'ice';
  return (planet.deposits[res] ?? 0) > 0;
}

export function shieldCost(s, planet, hazard) {
  return planet.hazards[hazard] ** 2 * RATES.shieldBase * shieldFactor(s);
}

export function planetShieldCost(s, planet) {
  return HAZARD_KEYS.reduce((sum, h) => sum + shieldCost(s, planet, h), 0);
}

export function lifeSupport(s) {
  return RATES.cityBase + s.crew * RATES.lifePerCrew;
}

export const foodUse = (s) => s.crew * RATES.foodPerCrew;

// When a stock at `rate` per hour fills its hold or runs dry.
// state: 'fills' | 'empties' (with hours) | 'full' | 'empty' | 'steady' | 'rising'
export function estimate(stock, cap, rate) {
  const EPS = 1e-9;
  if (rate > EPS) {
    if (stock >= cap) return { state: 'full' };
    return cap === Infinity ? { state: 'rising' } : { state: 'fills', hours: (cap - stock) / rate };
  }
  if (rate < -EPS) return stock <= 0 ? { state: 'empty' } : { state: 'empties', hours: stock / -rate };
  if (stock >= cap) return { state: 'full' };
  return stock <= 0 ? { state: 'empty' } : { state: 'steady' };
}

const voidShield = (s) => RATES.voidShield * shieldFactor(s);

// Hourly energy bills in the order they get paid when power runs short.
export function upkeepItems(s) {
  const items = [{ id: 'life', label: 'Life support', amount: lifeSupport(s) }];
  const ctx = context(s);
  if (ctx === 'landed') {
    const planet = currentPlanet(s);
    for (const h of HAZARD_KEYS) {
      const amount = shieldCost(s, planet, h);
      if (amount > 0 && s.shields[h]) items.push({ id: h, label: HAZARDS[h].shield, amount });
    }
  } else {
    items.push({ id: 'void', label: 'Void shield', amount: voidShield(s) });
  }
  if (ctx === 'hop') items.push({ id: 'drive', label: 'Drive', amount: RATES.hopPower });
  const hydro = s.modules.hydroponics;
  if (hydro > 0) items.push({ id: 'hydro', label: 'Hydroponics', amount: hydro * RATES.hydroEnergy });
  return items;
}

export function solarOutput(s) {
  return moduleValue(s, 'solar') * currentSystem(s).star.lum;
}

export function upgradeCost(id, level) {
  const m = MODULES[id];
  const scale = m.growth ** Math.max(0, level - 1);
  return Object.fromEntries(Object.entries(m.cost).map(([res, base]) => [res, Math.ceil(base * scale)]));
}

export function canAfford(s, cost) {
  return Object.entries(cost).every(([res, amount]) => (res === 'energy' ? s.energy : s.resources[res]) >= amount);
}

export function launchCost(s) {
  const planet = currentPlanet(s);
  return planet && !s.travel ? RATES.launchPerG * planet.gravity : 0;
}

export const edgeOrbit = (system) => Math.max(...system.planets.map((p) => p.orbit)) * 1.3;

const hopHours = (au) => Math.max(RATES.minHopHours, Math.ceil(au * RATES.hoursPerAu));

// Only the launch must be paid to set off. `energy` is the whole trip: launch plus
// drive, void shield and life support for every hour. Short of that, the city
// coasts part of the way: slower, with the shields dark.
export function hopPlan(s, index) {
  const system = currentSystem(s);
  const target = system.planets[index];
  const from = currentPlanet(s)?.orbit ?? edgeOrbit(system);
  const au = Math.abs(from - target.orbit);
  const hours = hopHours(au);
  const launch = launchCost(s);
  const perHour = RATES.hopPower + voidShield(s) + lifeSupport(s);
  return { au, hours, launch, energy: launch + hours * perHour };
}

export const distanceLy = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Folds are instant: the whole charge goes at once. `reserve` is roughly what it takes
// to then reach the nearest world from the edge of the new system.
export function foldPlan(s, systemId) {
  const target = s.galaxy.systems[systemId];
  const ly = distanceLy(currentSystem(s), target);
  const d = drive(s);
  const edge = edgeOrbit(target);
  const nearestAu = Math.min(...target.planets.map((p) => Math.abs(edge - p.orbit)));
  const hours = hopHours(nearestAu);
  return {
    ly,
    energy: launchCost(s) + ly * d.perLy,
    inRange: ly <= d.range,
    reserve: hours * (RATES.hopPower + voidShield(s) + lifeSupport(s)),
  };
}

export function hopCheck(s, index) {
  if (isBusy(s)) return 'The city is busy.';
  if (index === s.location.planet) return 'We are already here.';
  if (s.energy < hopPlan(s, index).launch) return 'Not enough energy to lift off.';
  return null;
}

export function foldCheck(s, systemId) {
  if (isBusy(s)) return 'The city is busy.';
  if (systemId === s.location.system) return 'We are already in this system.';
  const plan = foldPlan(s, systemId);
  if (!plan.inRange) return 'Beyond the fold drive’s range.';
  if (plan.energy > capacity(s)) return 'Our capacitors cannot hold that charge.';
  if (s.energy < plan.energy) return 'Not enough stored energy.';
  return null;
}

export function isScanned(s, system) {
  return system.visited || distanceLy(currentSystem(s), system) <= sensorRange(s);
}

export function hourTotals(report) {
  if (!report) return { produced: 0, spent: 0, net: 0 };
  const produced = Object.values(report.produced).reduce((a, b) => a + b, 0);
  const spent = Object.values(report.spent).reduce((a, b) => a + b, 0);
  return { produced, spent, net: produced - spent };
}

// What the city could bank per hour if it kept gathering at the last hour's pace
// (the reactor idles once the capacitors are full, so plain net would read zero).
export function sustainableOutput(s) {
  const r = s.lastHour;
  if (!r) return 0;
  return (r.gathered.ice ?? 0) * reactor(s).yieldPerTon + (r.produced.solar ?? 0) - hourTotals(r).spent;
}

// How absurd the trip home is, in today's terms.
export function homeEstimate(s) {
  const energy = HOME_DISTANCE_LY * drive(s).perLy;
  const perHour = sustainableOutput(s);
  const years = perHour > 0 ? energy / perHour / (DAY * 365) : Infinity;
  return { energy, years };
}
