// The game rules: a new game, one simulated hour (tick), and the player's actions.
// Actions return { ok, message } and only change the state when ok.
import { createRng } from './rng.js';
import {
  RATES, MODULES, DEPOSITS, RESOURCES, LOG_LIMIT, HOME_DISTANCE_LY, HOME_NAME, SHIELD, PRESSURE,
  HARROW, START_TEAMS, START_CREW, START_SLEEPERS, START_RESOURCES, orbitOnly,
} from './data.js';
import { formatEnergy, formatNumber } from './units.js';
import { generateGalaxy, clamp } from './generate.js';
import { EVENTS, eventById } from './events.js';
import * as d from './derive.js';

export const SAVE_VERSION = 5;
export const SAVE_KEY = 'driftspire.save'; // browser storage; the Player One hub shares this web address

const ok = (message = '') => ({ ok: true, message });
const fail = (message) => ({ ok: false, message });

const emptyAssignments = () => Object.fromEntries(Object.keys(DEPOSITS).map((k) => [k, 0]));

export function addLog(s, text, tone = 'info') {
  s.log.unshift({ hour: s.hour, text, tone });
  if (s.log.length > LOG_LIMIT) s.log.length = LOG_LIMIT;
}

// Log a warning once when a condition starts, and a note when it ends.
function alert(s, key, active, startText, endText) {
  if (active && !s.alerts[key]) addLog(s, startText, 'bad');
  if (!active && s.alerts[key] && endText) addLog(s, endText, 'good');
  s.alerts[key] = active;
}

export function newGame(seed) {
  const galaxy = generateGalaxy(seed);
  const s = {
    version: SAVE_VERSION,
    seed,
    rngState: (seed ^ 0x9e3779b9) >>> 0,
    hour: 0,
    energy: 60e12,
    resources: { ...START_RESOURCES },
    hull: 100,
    crew: START_CREW,
    sleepers: START_SLEEPERS,
    modules: Object.fromEntries(Object.entries(MODULES).map(([id, m]) => [id, m.start])),
    galaxy,
    location: { system: galaxy.startId, planet: galaxy.startPlanet },
    orbiting: false,
    travel: null,
    assignments: { ...emptyAssignments(), ...START_TEAMS },
    shield: { load: 0, strain: 0 },
    threat: null,
    pendingEvent: null,
    alerts: {},
    log: [],
    status: 'playing',
    endReason: '',
    arrivedHour: 0, // when the city came into this system: the Harrow trail grows from here
    lastHour: null,
    stats: { lyTraveled: 0, systemsVisited: 1, energyProduced: 0 },
  };
  galaxy.systems[galaxy.startId].visited = true;
  s.shield.load = d.sumPressure(d.pressureSources(s));
  const start = d.currentPlanet(s);
  // The log shows newest first, so the intro is added last line first.
  addLog(s, 'Teams are on the ore and the fields. The sun-catchers are our power; the Converter keeps a little antimatter for emergencies.', 'story');
  addLog(s, `Home: ${HOME_NAME}, ${HOME_DISTANCE_LY.toLocaleString('en-US')} light-years away. Each light-year costs ${formatEnergy(d.drive(s).perLy)}.`, 'story');
  addLog(s, `The Spire wakes on ${start.name}. Its Heartstone is nearly dark.`, 'story');
  return s;
}

// ---- one hour ------------------------------------------------------------

function gather(s, report, rng) {
  if (!d.canGather(s)) return;
  const planet = d.currentPlanet(s);
  const mult = d.gatherMult(s);
  for (const [res, teams] of Object.entries(s.assignments)) {
    if (!teams) continue;
    const into = DEPOSITS[res].into;
    // Take only what fits in the holds; the rest stays in the ground for later.
    const amount = Math.min(teams * RATES.gather[res] * mult, d.freeSpace(s, into), planet.deposits[res] ?? 0);
    planet.deposits[res] -= amount;
    s.resources[into] += amount;
    report.gathered[res] = amount;
    if (d.freeSpace(s, into) <= 0) report.full.push(res);
    if (planet.deposits[res] <= 0) {
      s.assignments[res] = 0;
      addLog(s, `${DEPOSITS[res].label} on ${planet.name} is exhausted.`, 'warn');
    }
  }
  if (planet.type === 'ruins' && s.assignments.salvage > 0
    && rng.chance(RATES.shardChancePerTeam * s.assignments.salvage)) {
    s.resources.shards += 1;
    addLog(s, 'A Heartstone shard, found in the ruins!', 'good');
  }
}

// Sunlight first. The Converter only burns antimatter when this hour's bills would take the
// Heartstone below its reserve, and only enough to keep it there.
function produce(s, report, upkeep) {
  const solar = d.solarOutput(s);
  const short = d.reserve(s) - (s.energy + solar - upkeep);
  const grams = Math.max(0, Math.min(s.resources.antimatter, short / d.perGram(s)));
  const converted = grams * d.perGram(s);
  s.resources.antimatter -= grams;
  s.energy += solar + converted;
  report.produced.solar = solar;
  report.produced.converter = converted;
  report.burned = grams;
  s.stats.energyProduced += solar + converted;
}

function pay(s, report, items) {
  for (const item of items) {
    if (s.energy >= item.amount) {
      s.energy -= item.amount;
      report.spent[item.id] = item.amount;
    } else {
      report.unpaid.push(item.id);
    }
  }
}

// Whatever the shield can't hold gets through: all of it if the shield is unpowered.
function applyPressure(s, report) {
  const down = report.unpaid.includes('shield');
  const over = down ? s.shield.load : d.overload(s, s.shield.load, s.shield.strain);
  report.over = over;
  if (over > 0) {
    s.hull -= SHIELD.bleedHull * over;
    s.crew -= s.crew * SHIELD.bleedCrew * over;
  }
  if (!down) s.shield.strain = d.nextStrain(s, s.shield.strain, s.shield.load);
  const planet = d.currentPlanet(s);
  if (!s.travel && planet?.corona) s.hull -= RATES.coronaHull;
  if (report.unpaid.includes('life')) s.crew *= 1 - RATES.hungerLoss;
  alert(s, 'power', report.unpaid.length > 0, 'Power is failing! Systems going dark.', 'Power restored.');
  alert(s, 'overload', !down && over > 0, 'The shield is overloaded: pressure is getting through.', 'The shield holds again.');
}

function feed(s, report) {
  const lvl = s.modules.hydroponics;
  if (lvl > 0 && report.spent.hydro !== undefined) {
    const food = Math.min(d.freeSpace(s, 'food'), RATES.hydroFood * lvl);
    s.resources.food += food;
    report.gathered.hydroponics = food;
  }
  const need = s.crew * RATES.foodPerCrew;
  const starving = s.resources.food < need;
  if (starving) {
    s.resources.food = 0;
    s.crew *= 1 - RATES.hungerLoss;
  } else {
    s.resources.food -= need;
  }
  alert(s, 'food', starving, 'The food is gone. People are starving.', 'Food is back.');
}

// Losses are replaced from cryo a few at a time, up to the staff the city needs, but only
// while everyone awake is fed and powered.
function replaceCrew(s, report) {
  if (s.alerts.food || report.unpaid.includes('life')) return;
  report.woken = wake(s, Math.min(RATES.crewReplace, Math.max(0, Math.floor(d.crewNeed(s) - s.crew))));
}

// The Harrow fire until their ammunition runs out or the city's Defense destroys them.
function fight(s) {
  const t = s.threat;
  if (!t) return;
  t.hull -= d.moduleValue(s, 'defense') * HARROW.damagePerDefense;
  t.ammo -= 1;
  if (t.hull <= 0) {
    const salvage = t.startShips * HARROW.salvagePerShip;
    const antimatter = t.startShips * HARROW.antimatterPerShip;
    s.resources.salvage += salvage;
    s.resources.antimatter += antimatter;
    addLog(s, `The Harrow hunters are destroyed. Salvage +${salvage}, antimatter +${formatNumber(antimatter, 1)} g.`, 'good');
    s.threat = null;
  } else if (t.ammo <= 0) {
    addLog(s, 'Out of ammunition, the Harrow break off.', 'good');
    s.threat = null;
  } else {
    t.ships = Math.ceil(t.hull / HARROW.hullPerShip);
  }
}

function advanceTravel(s, report, rng) {
  const t = s.travel;
  if (!t) return;
  // Without drive power the city coasts on its momentum, at reduced speed.
  t.hoursLeft -= report.unpaid.includes('drive') ? RATES.coastSpeed : 1;
  if (t.hoursLeft > 0) return;
  s.travel = null;
  if (t.kind === 'fold') {
    s.location = { system: t.to.system, planet: null };
    s.arrivedHour = s.hour + 1;
    addLog(s, `Out of the fold at ${d.currentSystem(s).name}.`, 'story');
    arriveBy(s, t.ly, rng);
    return;
  }
  s.location = { ...t.to };
  s.orbiting = false;
  const planet = d.currentPlanet(s);
  addLog(s, orbitOnly(planet) ? `In orbit: ${planet.name}.` : `Landed on ${planet.name}.`);
}

const rollSeverity = (s, rng) => clamp(1 + rng.int(0, 1) + (rng.chance(d.currentSystem(s).depth) ? 1 : 0), 1, 3);

function startEvent(s, event, sev) {
  s.pendingEvent = { id: event.id, sev, ...(event.id === 'harrow' ? { ships: d.harrowShips(s, sev) } : {}) };
  addLog(s, `${event.title}!`, 'event');
}

function rollEvent(s, rng, where) {
  const pool = EVENTS.filter((e) => e.where.includes(where) && (!e.when || e.when(s)));
  if (!pool.length) return;
  const event = rng.weighted(pool.map((e) => [e, e.weight]));
  startEvent(s, event, rollSeverity(s, rng));
}

// The Harrow follow the trail: the longer we stay in one system, the likelier they find us.
const HUNTING_GROUNDS = ['landed', 'orbit', 'space'];
function maybeHarrow(s, rng, where) {
  const harrow = eventById('harrow');
  if (!HUNTING_GROUNDS.includes(where) || !harrow.when(s)) return false;
  if (!rng.chance(HARROW.chance * d.harrowOdds(s))) return false;
  startEvent(s, harrow, rollSeverity(s, rng));
  return true;
}

function maybeEvent(s, rng, where = d.context(s)) {
  if (s.status !== 'playing' || s.hour < RATES.eventGraceHours || s.pendingEvent) return;
  if (maybeHarrow(s, rng, where)) return;
  if (rng.chance(RATES.eventChance[where])) rollEvent(s, rng, where);
}

function settle(s) {
  s.hull = clamp(s.hull, 0, d.maxHull(s));
  s.crew = Math.max(0, s.crew);
  s.energy = clamp(s.energy, 0, d.capacity(s));
  for (const { id } of RESOURCES) s.resources[id] = clamp(s.resources[id], 0, d.storageCap(s, id));
  if (s.status !== 'playing') return;
  if (s.hull <= 0) {
    s.status = 'lost';
    s.endReason = 'The hull gives way. The Spire breaks apart.';
  } else if (s.crew < RATES.minCrew) {
    s.status = 'lost';
    s.endReason = 'Too few people remain to run the city. The Spire drifts on, empty.';
  }
}

export function tick(s, { events = true } = {}) {
  if (s.status !== 'playing' || s.pendingEvent) return;
  const rng = createRng(s.rngState);
  const before = { ...s.resources };
  const report = {
    gathered: {}, produced: {}, spent: {}, unpaid: [], full: [], burned: 0, woken: 0, delta: {},
    pressure: 0, sources: [], over: 0, energyDelta: 0,
  };
  const energyBefore = s.energy;
  gather(s, report, rng);
  // The pressure now; fold space wobbles a little around its bell curve.
  report.sources = d.pressureSources(s);
  if (s.travel?.kind === 'fold') {
    const wobble = 1 + PRESSURE.fold.wobble * rng.range(-1, 1);
    report.sources = report.sources.map((p) => (p.id === 'fold' ? { ...p, amount: p.amount * wobble } : p));
  }
  report.pressure = d.sumPressure(report.sources);
  s.shield.load = d.nextLoad(s.shield.load, report.pressure);
  const items = d.upkeepItems(s);
  produce(s, report, items.reduce((sum, i) => sum + i.amount, 0));
  pay(s, report, items);
  applyPressure(s, report);
  feed(s, report);
  replaceCrew(s, report);
  fight(s);
  advanceTravel(s, report, rng);
  if (events) maybeEvent(s, rng);
  s.rngState = rng.state();
  s.hour += 1;
  settle(s);
  for (const { id } of RESOURCES) report.delta[id] = s.resources[id] - before[id];
  report.energyDelta = s.energy - energyBefore;
  s.lastHour = report;
}

// ---- player actions ------------------------------------------------------

function spend(s, cost) {
  for (const [res, amount] of Object.entries(cost)) {
    if (res === 'energy') s.energy -= amount;
    else s.resources[res] -= amount;
  }
}

export function assign(s, res, delta) {
  const planet = d.currentPlanet(s);
  if (d.isBusy(s) || !planet) return fail('We need to be at a world to send out teams.');
  if (!d.canGather(s)) return fail('Teams can’t reach the surface from orbit. Land first.');
  if (!DEPOSITS[res] || !d.depositAvailable(planet, res)) return fail('There is nothing of that here.');
  if (delta > 0 && d.teamsAssigned(s) >= d.maxTeams(s)) return fail('No free teams.');
  if (delta < 0 && s.assignments[res] <= 0) return fail('No teams on that deposit.');
  s.assignments[res] += Math.sign(delta);
  return ok();
}

export function upgrade(s, id) {
  const m = MODULES[id];
  if (!m || s.status !== 'playing') return fail('Unknown module.');
  const level = s.modules[id];
  if (level >= m.max) return fail(`${m.name} is fully upgraded.`);
  const cost = d.upgradeCost(id, level);
  if (!d.canAfford(s, cost)) return fail('Not enough materials.');
  spend(s, cost);
  s.modules[id] = level + 1;
  if (id === 'hull') s.hull += d.maxHull(s) - m.value(level);
  const woken = wake(s, RATES.wakePerUpgrade);
  addLog(s, `${m.name} level ${level + 1}.${woken ? ` ${woken} sleepers woken to staff it.` : ''}`, 'good');
  return ok();
}

// Take a module down a level for part of its materials: the way out when a system has
// nothing we need. Its staff go back to cryo.
export function scrap(s, id) {
  const m = MODULES[id];
  if (!m || s.status !== 'playing') return fail('Unknown module.');
  if (!d.canScrap(s, id)) return fail(`${m.name} is at its first level.`);
  const refund = d.scrapRefund(id, s.modules[id]);
  s.modules[id] -= 1;
  for (const [res, amount] of Object.entries(refund)) s.resources[res] += Math.min(amount, d.freeSpace(s, res));
  const back = Math.min(RATES.wakePerUpgrade, Math.max(0, Math.floor(s.crew - d.crewNeed(s))));
  s.crew -= back;
  s.sleepers += back;
  settle(s);
  const got = Object.entries(refund).map(([res, amount]) => `${res} +${amount}`).join(', ');
  addLog(s, `${m.name} scrapped to level ${s.modules[id]}: ${got}.`, 'warn');
  return ok();
}

function wake(s, count) {
  const woken = Math.min(count, s.sleepers);
  s.sleepers -= woken;
  s.crew += woken;
  return woken;
}

// Rise from a surface into orbit (teams come home), or land from orbit.
export function toggleOrbit(s) {
  const planet = d.currentPlanet(s);
  if (d.isBusy(s) || !planet) return fail('The city is busy.');
  if (orbitOnly(planet)) return fail('There is no surface here to land on.');
  if (!s.orbiting) {
    const cost = d.launchCost(s);
    if (s.energy < cost) return fail('Not enough energy to lift off.');
    s.energy -= cost;
    s.orbiting = true;
    s.assignments = emptyAssignments();
    addLog(s, `Lifted into orbit of ${planet.name}.`);
    return ok();
  }
  const cost = d.landCost(planet);
  if (s.energy < cost) return fail('Not enough energy to land.');
  s.energy -= cost;
  s.orbiting = false;
  addLog(s, `Landed on ${planet.name}.`);
  return ok();
}

export function hop(s, index) {
  const system = d.currentSystem(s);
  if (!system.planets[index]) return fail('No such world.');
  const problem = d.hopCheck(s, index);
  if (problem) return fail(problem);
  const plan = d.hopPlan(s, index);
  const fromOrbit = d.currentPlanet(s)?.orbit ?? d.edgeOrbit(system);
  s.energy -= plan.launch; // drive power is drawn hour by hour on the way
  s.assignments = emptyAssignments();
  s.orbiting = false;
  s.travel = { kind: 'hop', to: { system: system.id, planet: index }, hoursLeft: plan.hours, totalHours: plan.hours, fromOrbit };
  addLog(s, `Departing for ${system.planets[index].name}: ${plan.au.toFixed(2)} AU, ${plan.hours} h.`);
  return ok();
}

function arriveBy(s, ly, rng) {
  const system = d.currentSystem(s);
  s.stats.lyTraveled += ly;
  if (!system.visited) {
    system.visited = true;
    s.stats.systemsVisited += 1;
  }
  if (system.gate) {
    s.status = 'won';
    s.endReason = `The Rim Gate, the last Founders' structure before the void. ${HOME_NAME} lies ${HOME_DISTANCE_LY.toLocaleString('en-US')} light-years beyond it.`;
    addLog(s, 'We have reached the Rim Gate.', 'story');
    return;
  }
  maybeEvent(s, rng, 'arrival');
}

// Days in fold space, the drive drawing its charge hour by hour. Folding shakes off any hunters.
export function fold(s, systemId) {
  const target = s.galaxy.systems[systemId];
  if (!target) return fail('No such system.');
  const problem = d.foldCheck(s, systemId);
  if (problem) return fail(problem);
  const plan = d.foldPlan(s, systemId);
  s.energy -= plan.launch;
  s.assignments = emptyAssignments();
  s.orbiting = false;
  s.location = { system: s.location.system, planet: null };
  if (s.threat) addLog(s, 'The Harrow lose us in the fold.', 'good');
  s.threat = null;
  s.travel = {
    kind: 'fold', to: { system: systemId, planet: null }, hoursLeft: plan.hours, totalHours: plan.hours,
    ly: plan.ly, depth: plan.depth, drivePerHour: plan.drive / plan.hours,
  };
  addLog(s, `The fold opens: ${plan.ly.toFixed(1)} ly to ${target.name}, ${formatNumber(plan.hours / 24, 1)} days in fold space. The drive draws ${formatEnergy(plan.drive / plan.hours)} an hour.`, 'story');
  return ok();
}

export function repair(s) {
  const { hull, ore, energy } = RATES.repair;
  if (s.status !== 'playing') return fail('The game is over.');
  if (s.hull >= d.maxHull(s)) return fail('The hull is already whole.');
  if (!d.canAfford(s, { ore, energy })) return fail('Not enough ore or energy.');
  spend(s, { ore, energy });
  s.hull = Math.min(d.maxHull(s), s.hull + hull);
  return ok();
}

export function dischargeShard(s) {
  if (s.status !== 'playing') return fail('The game is over.');
  if (s.resources.shards < 1) return fail('No Heartstone shards.');
  s.resources.shards -= 1;
  const gained = Math.min(RATES.shardEnergy, d.capacity(s) - s.energy);
  s.energy += gained;
  addLog(s, `Heartstone shard discharged: ${formatEnergy(gained)}.`, 'good');
  return ok();
}

export function choiceAvailable(s, choice) {
  if (choice.requires && !choice.requires(s)) return false;
  return d.canAfford(s, choice.cost?.(s, s.pendingEvent) ?? {});
}

export function resolveEvent(s, index) {
  const pending = s.pendingEvent;
  if (!pending) return fail('Nothing to decide.');
  const event = eventById(pending.id);
  const choice = event?.choices[index];
  if (!choice) return fail('No such option.');
  if (!choiceAvailable(s, choice)) return fail('We cannot do that.');
  spend(s, choice.cost?.(s, pending) ?? {});
  const rng = createRng(s.rngState);
  const text = choice.outcome(s, pending, rng);
  s.rngState = rng.state();
  s.pendingEvent = null;
  addLog(s, `${event.title}: ${text}`, 'event');
  settle(s);
  return ok(text);
}

// ---- saving ----------------------------------------------------------------

export function serialize(s) {
  return JSON.stringify(s);
}

export function deserialize(text) {
  const s = JSON.parse(text);
  if (s?.version !== SAVE_VERSION) return null;
  return s;
}
