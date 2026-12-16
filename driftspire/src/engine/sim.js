// The game rules: a new game, one simulated hour (tick), and the player's actions.
// Actions return { ok, message } and only change the state when ok.
import { createRng } from './rng.js';
import {
  RATES, MODULES, HAZARD_KEYS, HAZARDS, DEPOSITS, RESOURCES, LOG_LIMIT, HOME_DISTANCE_LY, HOME_NAME,
  START_TEAMS, START_CREW, START_SLEEPERS,
} from './data.js';
import { formatEnergy } from './units.js';
import { generateGalaxy, clamp } from './generate.js';
import { EVENTS, eventById } from './events.js';
import * as d from './derive.js';

export const SAVE_VERSION = 3;
export const SAVE_KEY = 'driftspire.save'; // browser storage; the Player One hub shares this web address

const ok = (message = '') => ({ ok: true, message });
const fail = (message) => ({ ok: false, message });

const emptyAssignments = () => Object.fromEntries(Object.keys(DEPOSITS).map((k) => [k, 0]));
const allShieldsOn = () => Object.fromEntries(HAZARD_KEYS.map((h) => [h, true]));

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
    resources: { ice: 200, ore: 150, food: 400, crystal: 2, salvage: 15, shards: 0 },
    hull: 100,
    crew: START_CREW,
    sleepers: START_SLEEPERS,
    modules: Object.fromEntries(Object.entries(MODULES).map(([id, m]) => [id, m.start])),
    galaxy,
    location: { system: galaxy.startId, planet: galaxy.startPlanet },
    travel: null,
    assignments: { ...emptyAssignments(), ...START_TEAMS },
    shields: allShieldsOn(),
    pendingEvent: null,
    alerts: {},
    log: [],
    status: 'playing',
    endReason: '',
    lastHour: null,
    stats: { lyTraveled: 0, systemsVisited: 1, energyProduced: 0 },
  };
  galaxy.systems[galaxy.startId].visited = true;
  const start = d.currentPlanet(s);
  // The log shows newest first, so the intro is added last line first.
  addLog(s, 'Teams are on the ice and ore. Grow the capacitors until they hold a fold.', 'story');
  addLog(s, `Home: ${HOME_NAME}, ${HOME_DISTANCE_LY.toLocaleString('en-US')} light-years away. Each light-year costs ${formatEnergy(d.drive(s).perLy)}.`, 'story');
  addLog(s, `The Spire wakes on ${start.name}. Its Heartstone is dark.`, 'story');
  return s;
}

// ---- one hour ------------------------------------------------------------

function gather(s, report, rng) {
  const planet = d.currentPlanet(s);
  if (s.travel || !planet) return;
  const airPenalty = s.shields.air ? 0 : HAZARDS.air.gatherPenalty * planet.hazards.air;
  const mult = d.gatherMult(s) * (1 - airPenalty) * (planet.skim ? RATES.skimFactor : 1);
  for (const [res, teams] of Object.entries(s.assignments)) {
    if (!teams) continue;
    const into = DEPOSITS[res].into;
    const endless = planet.skim && res === 'ice';
    // Take only what fits in the holds; the rest stays in the ground for later.
    const amount = Math.min(teams * RATES.gather[res] * mult, d.freeSpace(s, into), endless ? Infinity : planet.deposits[res] ?? 0);
    if (!endless) planet.deposits[res] -= amount;
    s.resources[into] += amount;
    report.gathered[res] = amount;
    if (d.freeSpace(s, into) <= 0) report.full.push(res);
    if (!endless && planet.deposits[res] <= 0) {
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

function produce(s, report, upkeep) {
  const solar = d.solarOutput(s);
  const r = d.reactor(s);
  const room = d.capacity(s) - s.energy - solar + upkeep;
  const tons = Math.max(0, Math.min(s.resources.ice, r.throughput, room / r.yieldPerTon));
  s.resources.ice -= tons;
  s.energy += solar + tons * r.yieldPerTon;
  report.produced.solar = solar;
  report.produced.reactor = tons * r.yieldPerTon;
  report.burned = tons;
  s.stats.energyProduced += solar + tons * r.yieldPerTon;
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

function applyHazards(s, report) {
  if (report.unpaid.includes('life')) s.crew *= 1 - RATES.hungerLoss;
  if (d.context(s) === 'landed') {
    const planet = d.currentPlanet(s);
    for (const h of HAZARD_KEYS) {
      const sev = planet.hazards[h];
      if (!sev || (s.shields[h] && !report.unpaid.includes(h))) continue;
      s.hull -= (HAZARDS[h].hull ?? 0) * sev;
      s.crew -= s.crew * ((HAZARDS[h].crewPct ?? 0) / 100) * sev;
      report.unshielded.push(h);
    }
  } else if (report.unpaid.includes('void')) {
    s.hull -= RATES.unpoweredVoidHull;
    report.unshielded.push('void');
  }
  alert(s, 'power', report.unpaid.length > 0, 'Power is failing! Systems going dark.', 'Power restored.');
}

function feed(s, report) {
  const lvl = s.modules.hydroponics;
  if (lvl > 0 && report.spent.hydro !== undefined) {
    const ice = Math.min(s.resources.ice, lvl * RATES.hydroIce);
    const food = Math.min(d.freeSpace(s, 'food'), RATES.hydroFood * lvl * (ice / (lvl * RATES.hydroIce)));
    s.resources.ice -= ice;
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

function advanceTravel(s, report) {
  if (!s.travel) return;
  // Without drive power the city coasts on its momentum, at reduced speed.
  s.travel.hoursLeft -= report.unpaid.includes('drive') ? RATES.coastSpeed : 1;
  if (s.travel.hoursLeft > 0) return;
  s.location = { ...s.travel.to };
  s.travel = null;
  s.shields = allShieldsOn();
  const planet = d.currentPlanet(s);
  addLog(s, planet.skim ? `In orbit of ${planet.name}.` : `Landed on ${planet.name}.`);
}

function rollEvent(s, rng, where) {
  const pool = EVENTS.filter((e) => e.where.includes(where) && (!e.when || e.when(s)));
  if (!pool.length) return;
  const event = rng.weighted(pool.map((e) => [e, e.weight]));
  const sev = clamp(1 + rng.int(0, 1) + (rng.chance(d.currentSystem(s).depth) ? 1 : 0), 1, 3);
  s.pendingEvent = { id: event.id, sev };
  addLog(s, `${event.title}!`, 'event');
}

function maybeEvent(s, rng, where = d.context(s)) {
  if (s.status !== 'playing' || s.hour < RATES.eventGraceHours) return;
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
  const report = { gathered: {}, produced: {}, spent: {}, unpaid: [], unshielded: [], full: [], burned: 0, delta: {} };
  gather(s, report, rng);
  const items = d.upkeepItems(s);
  produce(s, report, items.reduce((sum, i) => sum + i.amount, 0));
  pay(s, report, items);
  applyHazards(s, report);
  feed(s, report);
  advanceTravel(s, report);
  if (events) maybeEvent(s, rng);
  s.rngState = rng.state();
  s.hour += 1;
  settle(s);
  for (const { id } of RESOURCES) report.delta[id] = s.resources[id] - before[id];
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
  if (d.isBusy(s) || !planet) return fail('We need to be on a world to send out teams.');
  if (!DEPOSITS[res] || !d.depositAvailable(planet, res)) return fail('There is nothing of that here.');
  if (delta > 0 && d.teamsAssigned(s) >= d.maxTeams(s)) return fail('No free teams.');
  if (delta < 0 && s.assignments[res] <= 0) return fail('No teams on that deposit.');
  s.assignments[res] += Math.sign(delta);
  return ok();
}

export function toggleShield(s, hazard) {
  if (!HAZARD_KEYS.includes(hazard)) return fail('Unknown shield.');
  s.shields[hazard] = !s.shields[hazard];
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

function wake(s, count) {
  const woken = Math.min(count, s.sleepers);
  s.sleepers -= woken;
  s.crew += woken;
  return woken;
}

// Wake more people by hand: more hands for teams, more mouths to feed.
export function wakeSleepers(s) {
  if (s.status !== 'playing') return fail('The game is over.');
  if (s.sleepers <= 0) return fail('Nobody is left in cryo.');
  const woken = wake(s, RATES.wakeBatch);
  addLog(s, `${woken} sleepers woken from cryo.`);
  return ok();
}

export function hop(s, index) {
  const system = d.currentSystem(s);
  if (!system.planets[index]) return fail('No such world.');
  const problem = d.hopCheck(s, index);
  if (problem) return fail(problem);
  const plan = d.hopPlan(s, index);
  s.energy -= plan.launch; // drive power is drawn hour by hour on the way
  s.assignments = emptyAssignments();
  s.travel = { to: { system: system.id, planet: index }, hoursLeft: plan.hours, totalHours: plan.hours };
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

export function fold(s, systemId) {
  const target = s.galaxy.systems[systemId];
  if (!target) return fail('No such system.');
  const problem = d.foldCheck(s, systemId);
  if (problem) return fail(problem);
  const plan = d.foldPlan(s, systemId);
  s.energy -= plan.energy;
  s.assignments = emptyAssignments();
  s.location = { system: systemId, planet: null };
  addLog(s, `Fold: ${formatEnergy(plan.energy)} gone in a heartbeat. ${plan.ly.toFixed(1)} ly to ${target.name}.`, 'story');
  const rng = createRng(s.rngState);
  arriveBy(s, plan.ly, rng);
  s.rngState = rng.state();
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
