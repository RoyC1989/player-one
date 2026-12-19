// Read-only questions about a game state. Nothing in here changes the state.
// One tick is one hour, so every rate here is per hour.
import {
  MODULES, RATES, HAZARDS, HOME_DISTANCE_LY, DAY, SHIELD, PRESSURE, HARROW, START_CREW, SCAN_BEYOND_LY, orbitOnly,
} from './data.js';

export const moduleValue = (s, id) => MODULES[id].value(s.modules[id]);
export const capacity = (s) => moduleValue(s, 'heartstone');
export const reserve = (s) => capacity(s) * RATES.reserve;
// Energy the Converter gets from a gram of antimatter.
export const perGram = (s) => moduleValue(s, 'converter') * RATES.antimatterEnergy;
export const drive = (s) => moduleValue(s, 'drive');
export const gatherMult = (s) => moduleValue(s, 'bays').rate;
export const shieldStats = (s) => moduleValue(s, 'shields');
export const shieldEfficiency = (s) => shieldStats(s).efficiency;
export const maxHull = (s) => moduleValue(s, 'hull');
export const scanRange = (s) => drive(s).range + SCAN_BEYOND_LY;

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

// 'hop' (between worlds) | 'fold' (in fold space) | 'landed' (on a surface) |
// 'orbit' (around a world, a belt or the star) | 'space' (at the system edge)
export function context(s) {
  if (s.travel) return s.travel.kind === 'fold' ? 'fold' : 'hop';
  const planet = currentPlanet(s);
  if (!planet) return 'space';
  return s.orbiting || orbitOnly(planet) ? 'orbit' : 'landed';
}

export const isBusy = (s) => s.status !== 'playing' || Boolean(s.travel) || Boolean(s.pendingEvent);

// Teams can work on a surface, in a belt, or scooping a gas giant.
export function canGather(s) {
  const planet = currentPlanet(s);
  if (s.travel || !planet) return false;
  return context(s) === 'landed' || planet.skim || planet.belt;
}

export function maxTeams(s) {
  return Math.min(moduleValue(s, 'bays').teams, Math.floor(s.crew / RATES.teamCrew));
}

export const teamsAssigned = (s) => Object.values(s.assignments).reduce((a, b) => a + b, 0);

export function depositAvailable(planet, res) {
  return (planet.deposits[res] ?? 0) > 0;
}

export function lifeSupport(s) {
  return RATES.cityBase + s.crew * RATES.lifePerCrew;
}

export const foodUse = (s) => s.crew * RATES.foodPerCrew;

// The crew the city needs awake: the start crew plus the staff for every upgrade since.
export function crewNeed(s) {
  const levels = Object.entries(MODULES).reduce((n, [id, m]) => n + s.modules[id] - m.start, 0);
  return START_CREW + levels * RATES.wakePerUpgrade;
}

// Everyone aboard, awake or asleep: losses come out of this for good.
export const soulsAboard = (s) => Math.floor(s.crew) + s.sleepers;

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

// ---- pressure and the shield ----------------------------------------------------

export function thermalPressure(tempC) {
  const beyond = Math.max(0, Math.abs(tempC - 15) - PRESSURE.thermalMild);
  return beyond * PRESSURE.thermalPerDegree;
}

// What pushes on the city at a world, as [{ id, label, amount }]. stance: 'surface' | 'orbit'.
export function worldPressure(planet, stance) {
  const h = planet.hazards;
  const list = [];
  const add = (id, label, amount) => { if (amount > 0) list.push({ id, label, amount }); };
  if (stance === 'surface') {
    add('air', HAZARDS.air.label, PRESSURE.air[h.air]);
    add('radiation', HAZARDS.radiation.label, PRESSURE.radiation[h.radiation]);
    add('thermal', planet.tempC < 15 ? 'Cold' : 'Heat', thermalPressure(planet.tempC));
    add('weather', HAZARDS.weather.label, PRESSURE.weather[h.weather]);
  } else {
    add('void', 'Void', PRESSURE.void);
    add('radiation', HAZARDS.radiation.label, PRESSURE.radiation[h.radiation]);
    if (planet.belt) add('rock', 'Falling rock', PRESSURE.belt);
    if (planet.corona) add('thermal', 'Star heat', PRESSURE.corona);
  }
  return list;
}

export const stanceAt = (s, planet) => (orbitOnly(planet) ? 'orbit' : 'surface');

// The bell curve of fold space: low at both stars, highest mid-crossing (without the wobble).
// `depth` is how far toward the Rim Gate the fold goes (0 to 1).
export function foldPressure(ly, t, depth = 0) {
  const f = PRESSURE.fold;
  const peak = f.peak + f.peakPerLy * ly + f.peakPerDepth * depth;
  return f.base + peak * Math.exp(-(((t - 0.5) / f.width) ** 2));
}

export const threatPressure = (threat) => (threat ? threat.ships * HARROW.firepower : 0);

// Everything pushing on the city right now (fold wobble is added by the tick).
export function pressureSources(s) {
  const ctx = context(s);
  let list;
  if (ctx === 'landed') list = worldPressure(currentPlanet(s), 'surface');
  else if (ctx === 'orbit') list = worldPressure(currentPlanet(s), 'orbit');
  else if (ctx === 'fold') {
    const t = 1 - s.travel.hoursLeft / s.travel.totalHours;
    list = [{ id: 'fold', label: 'Fold space', amount: foldPressure(s.travel.ly, t, s.travel.depth) }];
  } else list = [{ id: 'void', label: 'Void', amount: PRESSURE.void }];
  if (s.threat) list.push({ id: 'harrow', label: 'Harrow guns', amount: threatPressure(s.threat) });
  return list;
}

export const sumPressure = (list) => list.reduce((sum, p) => sum + p.amount, 0);

export function effectiveRating(s, strain = s.shield.strain) {
  return shieldStats(s).rating * (1 - SHIELD.ratingLoss * strain);
}

export function shieldPower(s, load = s.shield.load, strain = s.shield.strain) {
  return SHIELD.powerPerLoad * load ** SHIELD.exponent * (1 + strain) * shieldEfficiency(s);
}

// One hour of the shield's own dynamics, shared by the tick and the forecasts.
export function nextLoad(load, pressure) {
  return load + (pressure - load) * SHIELD.follow;
}

export function nextStrain(s, strain, load) {
  const share = load / effectiveRating(s, strain);
  const change = share > SHIELD.comfort
    ? SHIELD.wear * (share - SHIELD.comfort)
    : -SHIELD.recover * ((SHIELD.comfort - share) / SHIELD.comfort);
  return Math.min(1, Math.max(0, strain + change));
}

export const overload = (s, load, strain) => Math.max(0, load - effectiveRating(s, strain));

// How the shield would fare under a steady pressure, from its current load and strain:
// its share of the rating once it settles, the power then, and the hours until it overloads
// (Infinity if it never does within `horizon`).
export function shieldForecast(s, pressure, horizon = 30 * DAY) {
  let load = s.shield.load;
  let strain = s.shield.strain;
  let safeHours = Infinity;
  for (let h = 0; h < horizon; h++) {
    load = nextLoad(load, pressure);
    if (overload(s, load, strain) > 1e-9) { safeHours = h; break; }
    strain = nextStrain(s, strain, load);
  }
  return {
    pressure,
    share: pressure / effectiveRating(s, s.shield.strain),
    power: shieldPower(s, pressure, s.shield.strain),
    safeHours,
  };
}

// ---- energy in ----------------------------------------------------------------------

// The sun's height at a world's local time: -1 (midnight) to 1 (noon). Each world has its own
// day; ship time is 24 hours.
export const localHour = (planet, hour) => ((hour * DAY) / (planet?.dayHours ?? DAY)) % DAY;
export const sunElevation = (hour) => Math.sin(((((hour % DAY) + DAY) % DAY - 6) / 12) * Math.PI);

// Solar panels at a distance from the star (AU), in full sun.
export function solarFull(s, au) {
  return moduleValue(s, 'solar') * currentSystem(s).star.lum / Math.max(0.05, au) ** 2;
}

// Solar at a world: in orbit full sun; on the ground only by day, and clouds cut it.
export function solarAt(s, planet, stance, hour) {
  const full = solarFull(s, planet.orbit);
  if (stance === 'orbit') return full;
  const sun = Math.max(0, sunElevation(localHour(planet, hour)));
  return full * sun * (1 - RATES.cloudCut * planet.hazards.weather);
}

// Average solar over a day at a world (for forecasts).
export function solarAverage(s, planet, stance) {
  if (stance === 'orbit') return solarFull(s, planet.orbit);
  let sum = 0;
  for (let h = 0; h < DAY; h++) sum += solarAt(s, { ...planet, dayHours: DAY }, stance, h + 0.5);
  return sum / DAY;
}

export function solarOutput(s, hour = s.hour + 0.5) {
  const ctx = context(s);
  const system = currentSystem(s);
  if (ctx === 'fold') return 0;
  if (ctx === 'space') return solarFull(s, edgeOrbit(system));
  if (ctx === 'hop') {
    const to = system.planets[s.travel.to.planet].orbit;
    const t = 1 - s.travel.hoursLeft / s.travel.totalHours;
    return solarFull(s, s.travel.fromOrbit + (to - s.travel.fromOrbit) * t);
  }
  const planet = currentPlanet(s);
  return solarAt(s, planet, ctx === 'landed' ? 'surface' : 'orbit', hour);
}

// A sun dive turns hull (so ore for repairs) into power: energy per tonne of ore.
export function coronaRate(s, planet) {
  const orePerHull = RATES.repair.ore / RATES.repair.hull;
  return solarFull(s, planet.orbit) / (RATES.coronaHull * orePerHull);
}

// ---- energy out -------------------------------------------------------------------

// Hourly energy bills in the order they get paid when power runs short.
export function upkeepItems(s, load = s.shield.load) {
  const items = [{ id: 'life', label: 'Life support', amount: lifeSupport(s) }];
  if (load > 0) items.push({ id: 'shield', label: 'Shield', amount: shieldPower(s, load) });
  if (context(s) === 'hop') items.push({ id: 'drive', label: 'Drive', amount: RATES.hopPower });
  if (context(s) === 'fold') items.push({ id: 'drive', label: 'Fold drive', amount: s.travel.drivePerHour });
  const hydro = s.modules.hydroponics;
  if (hydro > 0) items.push({ id: 'hydro', label: 'Hydroponics', amount: hydro * RATES.hydroEnergy });
  return items;
}

// What the antimatter aboard is worth in the Converter.
export const fuelEnergy = (s) => s.resources.antimatter * perGram(s);

export function upgradeCost(id, level) {
  const m = MODULES[id];
  const scale = m.growth ** Math.max(0, level - 1);
  return Object.fromEntries(Object.entries(m.cost).map(([res, base]) => [res, Math.ceil(base * scale)]));
}

// What scrapping a module's top level gives back: part of what that level cost.
export function scrapRefund(id, level) {
  return Object.fromEntries(Object.entries(upgradeCost(id, level - 1))
    .map(([res, amount]) => [res, Math.floor(amount * RATES.scrapRefund)]));
}

export const canScrap = (s, id) => s.modules[id] > MODULES[id].start;

export function canAfford(s, cost) {
  return Object.entries(cost).every(([res, amount]) => (res === 'energy' ? s.energy : s.resources[res]) >= amount);
}

// ---- moving -----------------------------------------------------------------------

// Lifting off costs energy only from a surface; leaving an orbit is free.
export function launchCost(s) {
  const planet = currentPlanet(s);
  return planet && !s.travel && context(s) === 'landed' ? RATES.launchPerG * planet.gravity : 0;
}

export const landCost = (planet) => RATES.landPerG * planet.gravity;

export const edgeOrbit = (system) => Math.max(...system.planets.map((p) => p.orbit)) * 1.3;

const hopHours = (au) => Math.max(RATES.minHopHours, Math.ceil(au * RATES.hoursPerAu));

// Only the launch must be paid to set off. `energy` is the whole trip: launch plus drive,
// shield and life support for every hour. Short of that, the city coasts part of the way.
export function hopPlan(s, index) {
  const system = currentSystem(s);
  const target = system.planets[index];
  const from = currentPlanet(s)?.orbit ?? edgeOrbit(system);
  const au = Math.abs(from - target.orbit);
  const hours = hopHours(au);
  const launch = launchCost(s);
  const perHour = RATES.hopPower + shieldPower(s, PRESSURE.void) + lifeSupport(s);
  return { au, hours, launch, energy: launch + hours * perHour };
}

export const distanceLy = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// A fold: days in fold space, the drive drawing its charge every hour and the shield under a
// bell curve of pressure. There is no sunlight in the fold, so the whole crossing has to be in
// the Heartstone. The plan walks the expected curve hour by hour.
export function foldPlan(s, systemId) {
  const target = s.galaxy.systems[systemId];
  const ly = distanceLy(currentSystem(s), target);
  const dv = drive(s);
  const hours = Math.max(1, Math.ceil(ly * dv.daysPerLy * DAY));
  const depth = target.depth;
  let load = s.shield.load;
  let strain = s.shield.strain;
  let shieldEnergy = 0;
  let peakShare = 0;
  let overloadHours = 0;
  for (let h = 0; h < hours; h++) {
    load = nextLoad(load, foldPressure(ly, (h + 0.5) / hours, depth));
    shieldEnergy += shieldPower(s, load, strain);
    peakShare = Math.max(peakShare, load / effectiveRating(s, strain));
    if (overload(s, load, strain) > 0) overloadHours += 1;
    strain = nextStrain(s, strain, load);
  }
  const hydro = s.modules.hydroponics * RATES.hydroEnergy;
  const upkeep = shieldEnergy + hours * (lifeSupport(s) + hydro);
  const edge = edgeOrbit(target);
  const nearestAu = Math.min(...target.planets.map((p) => Math.abs(edge - p.orbit)));
  const drivePower = ly * dv.perLy;
  return {
    ly,
    hours,
    depth,
    launch: launchCost(s),
    drive: drivePower,
    energy: launchCost(s) + drivePower, // what must be stored to set off
    total: launchCost(s) + drivePower + upkeep, // the whole crossing, upkeep included
    inRange: ly <= dv.range,
    upkeep,
    food: hours * foodUse(s),
    peakShare,
    overloadHours,
    // What it then takes to reach the nearest world from the edge of the new system.
    reserve: hopHours(nearestAu) * (RATES.hopPower + shieldPower(s, PRESSURE.void) + lifeSupport(s)),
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
  if (plan.energy > capacity(s)) return 'The Heartstone cannot hold enough for this crossing.';
  if (s.energy < plan.energy) return 'Not enough stored energy for the drive.';
  return null;
}

export function isScanned(s, system) {
  return system.visited || distanceLy(currentSystem(s), system) <= scanRange(s);
}

export function hourTotals(report) {
  if (!report) return { produced: 0, spent: 0, net: 0 };
  const produced = Object.values(report.produced).reduce((a, b) => a + b, 0);
  const spent = Object.values(report.spent).reduce((a, b) => a + b, 0);
  return { produced, spent, net: produced - spent };
}

// What the city could bank per hour if it kept going at the last hour's pace: sunlight and
// antimatter gathered, less the bills.
export function sustainableOutput(s) {
  const r = s.lastHour;
  if (!r) return 0;
  return (r.gathered.antimatter ?? 0) * perGram(s) + (r.produced.solar ?? 0) - hourTotals(r).spent;
}

// ---- the Harrow trail -------------------------------------------------------------

// How hot the trail is: 0 on arrival in a system, 1 after HARROW.trailDays there.
export function trail(s) {
  if (s.travel?.kind === 'fold') return 0;
  return Math.min(1, Math.max(0, (s.hour - s.arrivedHour) / (HARROW.trailDays * DAY)));
}

// How likely hunters are to find us this hour, compared with a fresh trail.
export function harrowOdds(s) {
  const shy = sumPressure(pressureSources(s).filter((p) => p.id !== 'harrow')) >= HARROW.shyPressure;
  const depth = 1 + HARROW.depthChance * currentSystem(s).depth;
  return (1 + (HARROW.trailChance - 1) * trail(s)) * depth * (shy ? HARROW.shyFactor : 1);
}

export const harrowShips = (s, sev) => Math.ceil((sev + 1) * (1 + (HARROW.trailShips - 1) * trail(s))
  * (1 + HARROW.depthShips * currentSystem(s).depth));
export const hideChance = (s) => HARROW.hide[0] + (HARROW.hide[1] - HARROW.hide[0]) * trail(s);

// How absurd the trip home is, in today's terms.
export function homeEstimate(s) {
  const energy = HOME_DISTANCE_LY * drive(s).perLy;
  const perHour = sustainableOutput(s);
  const years = perHour > 0 ? energy / perHour / (DAY * 365) : Infinity;
  return { energy, years };
}
