// Views: each function turns the game state into an HTML string.
// Buttons carry data-action attributes; main.js handles the clicks.
import { formatEnergy, formatNumber, formatCompact } from '../engine/units.js';
import {
  MODULES, HAZARDS, HAZARD_KEYS, RESOURCES, DEPOSITS, PLANET_TYPES, RATES, DAY,
  GATE_X, MAP_HALF_HEIGHT, HOME_DISTANCE_LY, HOME_NAME, HARROW, START_CREW, START_SLEEPERS, orbitOnly,
} from '../engine/data.js';
import * as d from '../engine/derive.js';
import { eventById } from '../engine/events.js';
import { choiceAvailable } from '../engine/sim.js';
import { icon } from './icons.js';

const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

export const SPEEDS = [[0, 'Pause'], [0.5, '0.5x'], [1, '1x'], [5, '5x'], [20, '20x']];
const SPENT_LABELS = { life: 'Life support', shield: 'Shield', drive: 'Drive', hydro: 'Hydroponics' };

const when = (hour) => `D${d.dayOf(hour)} ${d.clockOf(hour)}`;
const signed = (j) => `${j >= 0 ? '+' : ''}${formatEnergy(j)}`;

// `mark` (0 to 1) draws a tick on the bar, like the Converter's reserve on the energy bar.
function bar(fraction, tone = '', mark = null) {
  const pct = Math.max(0, Math.min(100, fraction * 100)).toFixed(1);
  const tick = mark == null ? '' : `<i class="mark" style="left:${(mark * 100).toFixed(1)}%"></i>`;
  return `<div class="bar ${tone}"><div class="fill" style="width:${pct}%"></div>${tick}</div>`;
}

function pips(severity) {
  return `<span class="pips">${[1, 2, 3].map((i) => `<i class="${i <= severity ? 'on' : ''}"></i>`).join('')}</span>`;
}

function amount(value, res) {
  const def = RESOURCES.find((r) => r.id === res);
  return def?.decimals ? formatNumber(value, def.decimals) : formatNumber(Math.floor(value));
}

// Numbers that glide between ticks (see glide.js): the format names used in data-glide.
export const GLIDE_FORMATS = {
  energy: formatEnergy,
  ceil: (v) => String(Math.ceil(v)),
  count: (v) => formatNumber(Math.floor(v)),
  tenths: (v) => formatNumber(v, 1),
};
// Text that follows the continuous game time every frame (data-live), not the last tick.
export const LIVE_FORMATS = {
  // The time of day, with the minutes running in 10-minute steps between ticks.
  clock: (hour) => `${d.clockOf(Math.floor(hour)).slice(0, 3)}${Math.floor((hour % 1) * 6)}0`,
};
const glide = (format, value, text) => `<span data-glide="${format}" data-to="${value}">${text}</span>`;

function glideAmount(value, res) {
  const def = RESOURCES.find((r) => r.id === res);
  return glide(def?.decimals ? 'tenths' : 'count', value, amount(value, res));
}

function costText(s, cost) {
  return Object.entries(cost).map(([res, n]) => {
    const have = res === 'energy' ? s.energy : s.resources[res];
    const label = res === 'energy' ? formatEnergy(n) : `${formatNumber(n)} ${res}`;
    return `<span class="${have >= n ? '' : 'short'}">${label}</span>`;
  }).join(' ');
}

// ---- top bar ---------------------------------------------------------------

function duration(hours) {
  if (hours < 48) return `${Math.max(1, Math.round(hours))} h`;
  const days = hours / DAY;
  return days > 999 ? '999+ d' : `${Math.round(days)} d`;
}

// "full in 5 d" / "empty in 12 h" from the last hour's change.
function outlook(s, res, cap) {
  const rate = s.lastHour?.delta?.[res];
  if (rate === undefined) return { text: '', tone: '' };
  const e = d.estimate(s.resources[res], cap, rate);
  const perHour = Math.abs(rate) >= 0.005 ? `${rate > 0 ? '+' : '-'}${formatNumber(Math.abs(rate), Math.abs(rate) < 10 ? 2 : 0)}/h` : '';
  switch (e.state) {
    case 'fills': return { text: `${perHour} · full in ${duration(e.hours)}`, tone: 'rising' };
    case 'empties': return { text: `${perHour} · empty in ${duration(e.hours)}`, tone: e.hours < 2 * DAY ? 'urgent' : 'falling' };
    case 'full': return { text: 'hold full', tone: 'full' };
    case 'empty': return { text: 'none', tone: '' };
    case 'rising': return { text: perHour, tone: 'rising' };
    default: return { text: 'steady', tone: '' };
  }
}

function resourceChip(s, r, holds, nextHolds) {
  const cap = holds[r.id] ?? Infinity;
  const finite = Number.isFinite(cap);
  const o = outlook(s, r.id, cap);
  const next = nextHolds && finite ? ` <span class="preview">&rarr; ${formatNumber(nextHolds[r.id])}</span>` : '';
  return `<div class="res ${o.tone}" data-key="${r.id}" title="${esc(r.hint)}">
      <span class="k">${r.label}</span>
      <span class="v">${glideAmount(s.resources[r.id], r.id)}${finite ? `<small> / ${formatNumber(cap)}${r.unit ? ` ${r.unit}` : ''}</small>${next}` : ''}</span>
      ${finite ? bar(s.resources[r.id] / cap, 'res') : ''}
      <span class="eta">${o.text}</span>
    </div>`;
}

// "full in 14 h" / "empty in 3 d" for the Heartstone, from the last hour's change.
function energyOutlook(s, cap) {
  const rate = s.lastHour?.energyDelta;
  if (rate === undefined) return '';
  const e = d.estimate(s.energy, cap, rate);
  if (e.state === 'fills') return `<small class="up">full in ${duration(e.hours)}</small>`;
  if (e.state === 'empties') return `<small class="down">empty in ${duration(e.hours)}</small>`;
  if (e.state === 'full') return '<small class="muted">full</small>';
  return '';
}

export function topBar(s, ui) {
  const cap = d.capacity(s);
  const { net } = d.hourTotals(s.lastHour);
  const foodRate = s.lastHour?.delta?.food ?? -d.foodUse(s);
  const foodHours = foodRate < 0 ? s.resources.food / -foodRate : Infinity;
  const warnings = [];
  if (s.lastHour?.unpaid.length) warnings.push('Power failing');
  else if (s.lastHour?.burned > 0) warnings.push('On reserve');
  if (s.lastHour?.over > 0 && !s.lastHour.unpaid.includes('shield')) warnings.push('Shield overloaded');
  if (s.threat) warnings.push('Under attack');
  if (foodHours < 10 * DAY) warnings.push('Food low');
  const preview = ui.preview === 'storage' && s.modules.storage < MODULES.storage.max;
  const holds = MODULES.storage.value(s.modules.storage);
  const nextHolds = preview ? MODULES.storage.value(s.modules.storage + 1) : null;
  return `<div class="top-row">
    <div class="brand">DRIFTSPIRE</div>
    <div class="stat"><span class="k">Day ${d.dayOf(s.hour)}</span><span class="v"><span data-live="clock">${d.clockOf(s.hour)}</span></span></div>
    <div class="stat wide energy-stat" title="Stored energy / capacity. Below the mark (${RATES.reserve * 100}%) the Converter burns antimatter to hold it there.">
      <span class="k">Energy</span>${bar(s.energy / cap, s.energy < d.reserve(s) * 1.01 ? 'danger' : 'energy', RATES.reserve)}
      <span class="v">${glide('energy', s.energy, formatEnergy(s.energy))} / ${formatEnergy(cap)}
        ${s.lastHour ? `<small class="${net >= 0 ? 'up' : 'down'}">${signed(net)}/h</small>` : ''} ${energyOutlook(s, cap)}</span>
    </div>
    <div class="stat">
      <span class="k">Hull</span>${bar(s.hull / d.maxHull(s), s.hull < 40 ? 'danger' : 'hull')}
      <span class="v">${glide('ceil', s.hull, Math.ceil(s.hull))} / ${d.maxHull(s)}</span>
    </div>
    <div class="stat" title="Awake crew: the city needs ${formatNumber(d.crewNeed(s))}. Losses are replaced from cryo while everyone is fed. ${formatNumber(d.soulsAboard(s))} souls aboard.">
      <span class="k">Crew</span><span class="v">${glide('count', s.crew, formatNumber(Math.floor(s.crew)))}${s.lastHour?.woken ? ' <small class="up">waking</small>' : ''} <small class="muted">${formatCompact(s.sleepers)} asleep</small></span>
    </div>
    <div class="warnings">${warnings.map((w) => `<span class="warn-chip">${w}</span>`).join('')}</div>
    <div class="speed" role="group" aria-label="Game speed">
      ${SPEEDS.map(([v, label]) => `<button data-action="speed" data-speed="${v}" class="${ui.speed === v ? 'active' : ''}" aria-label="${label}">${v === 0 ? '<span class="icon-text" aria-hidden="true">&#10074;&#10074;</span><span class="label">Pause</span>' : label}</button>`).join('')}
    </div>
    <button data-action="menu" class="menu-button" title="Menu: new voyage, tour, help" aria-label="Menu">&#9776;<span class="label"> Menu</span></button>
  </div>
  <div class="res-row ${preview ? 'changing' : ''}">${RESOURCES.filter((r) => r.id !== 'shards' || s.resources.shards >= 1).map((r) => resourceChip(s, r, holds, nextHolds)).join('')}</div>`;
}

// ---- city: the upgrade grid and what the hovered upgrade changes -----------------

function statRow(label, now, next, changing) {
  return `<li class="${changing ? 'changing' : ''}"><span>${label}</span>
      <span>${now}${next ? ` <span class="preview">&rarr; ${next}</span>` : ''}</span></li>`;
}

// What one upgrade changes, shown while it is hovered: each number now and next.
function upgradeDetail(s, ui) {
  const id = [ui.preview, ui.detail].find((x) => MODULES[x]) ?? null;
  if (!id) return '<div class="upg-detail muted small">Hover an upgrade to see what it changes.</div>';
  const m = MODULES[id];
  const level = s.modules[id];
  const maxed = level >= m.max;
  const now = m.stats(m.value(level));
  const next = maxed ? null : m.stats(m.value(level + 1));
  const rows = now.map(([label, text], i) => statRow(label, text, next && next[i][1] !== text ? next[i][1] : null, Boolean(next)));
  const staff = maxed ? '' : statRow('Staff', `+${RATES.wakePerUpgrade} crew from cryo`,
    null, false).replace('</span></li>', ` <span class="muted">(+${formatEnergy(RATES.wakePerUpgrade * RATES.lifePerCrew)}/h life support)</span></span></li>`);
  const refund = Object.entries(d.scrapRefund(id, level)).map(([res, n]) => `${formatNumber(n)} ${res}`).join(', ');
  const scrap = s.status === 'playing' && d.canScrap(s, id)
    ? `<button data-action="scrap" data-id="${id}" class="link small" title="Back to level ${level - 1}; its staff return to cryo">Scrap a level for ${refund}</button>`
    : '';
  return `<div class="upg-detail">
      <h4>${m.name} <span class="muted small">Lv ${level}${maxed ? ' (max)' : ` &rarr; ${level + 1}`}</span></h4>
      <p class="muted small">${esc(m.blurb)}</p>
      <ul class="stats">${rows.join('')}${staff}</ul>
      ${scrap}
    </div>`;
}

function upgradeButton(s, id) {
  const m = MODULES[id];
  const level = s.modules[id];
  const maxed = level >= m.max;
  const cost = d.upgradeCost(id, level);
  const ready = !maxed && s.status === 'playing' && d.canAfford(s, cost);
  return `<button class="upg ${ready ? 'ready' : ''} ${maxed ? 'maxed' : ''}" data-key="${id}"
      data-action="upgrade" data-id="${id}" data-preview="${id}" aria-disabled="${!ready}" title="${esc(m.blurb)}">
      <span class="uicon">${icon(m.icon)}</span>
      <span class="utext"><b>${m.name}</b> <span class="ulvl">Lv ${level}</span>
        <span class="ucost">${maxed ? 'max' : costText(s, cost)}</span></span>
    </button>`;
}

export function cityPanel(s, ui) {
  const { repair } = RATES;
  const canRepair = s.hull < d.maxHull(s) && d.canAfford(s, { ore: repair.ore, energy: repair.energy });
  return `
    <h2>The Spire</h2>
    <div class="row-buttons">
      <button data-action="repair" ${canRepair ? '' : 'disabled'} title="+${repair.hull} hull">Repair <span class="cost">${costText(s, { ore: repair.ore, energy: repair.energy })}</span></button>
      ${s.resources.shards >= 1 ? `<button data-action="shard" title="+${formatEnergy(RATES.shardEnergy)}, up to capacity">Discharge shard</button>` : ''}
    </div>
    <h3>Upgrades</h3>
    <div class="upgrades">${Object.keys(MODULES).map((id) => upgradeButton(s, id)).join('')}</div>
    ${upgradeDetail(s, ui)}`;
}

// ---- location panel ----------------------------------------------------------

function statusLine(s) {
  const t = s.travel;
  const system = d.currentSystem(s);
  if (t?.kind === 'fold') {
    const to = s.galaxy.systems[t.to.system];
    return `<p class="status">In fold space to <b>${esc(to.name)}</b>, ${duration(t.hoursLeft)} left.</p>
      ${bar(1 - t.hoursLeft / t.totalHours, 'travel')}`;
  }
  if (t) {
    const to = system.planets[t.to.planet];
    const coasting = s.lastHour?.unpaid.includes('drive');
    return `<p class="status">En route to <b>${esc(to.name)}</b>, ${Math.ceil(t.hoursLeft)} h left${coasting ? ' <span class="warn">(coasting, no drive power)</span>' : ''}.</p>
      ${bar(1 - t.hoursLeft / t.totalHours, 'travel')}`;
  }
  const planet = d.currentPlanet(s);
  if (!planet) return `<p class="status">At the system edge. Pick a world.</p>${trailLine(s)}`;
  return `<p class="status">${d.context(s) === 'landed' ? 'Landed on' : 'In orbit:'} <b>${esc(planet.name)}</b>.</p>${trailLine(s)}`;
}

// The longer we stay in one system, the likelier the Harrow find us; a fold shakes them off.
function trailLine(s) {
  const days = (s.hour - s.arrivedHour) / DAY;
  const odds = d.harrowOdds(s);
  if (s.threat || s.hour < HARROW.graceDays * DAY || days < 3) return '';
  const shy = odds < 1 ? ' They keep away from a place this hostile.' : '';
  const tone = d.trail(s) > 0.6 ? 'down' : d.trail(s) > 0.3 ? 'warn' : 'muted';
  return `<p class="small trail ${tone}" title="Hunters come up to ${HARROW.trailChance}x as often, with up to ${HARROW.trailShips}x the ships, the longer we stay. A fold shakes them off.">
      Harrow trail: ${Math.floor(days)} days in this system, hunters ${formatNumber(odds, 1)}x as likely.${shy}</p>`;
}

// "safe for 3 d" / "holds" / "overloads" for a forecast.
function safeText(f) {
  if (f.safeHours === Infinity) return '<span class="up">holds</span>';
  if (f.safeHours === 0) return '<span class="down">overloads</span>';
  return `<span class="${f.safeHours < 2 * DAY ? 'down' : 'warn'}">safe for ${duration(f.safeHours)}</span>`;
}

// The shield right now: what pushes on it, how hard it works, how worn it is.
function shieldPanel(s) {
  const sources = s.lastHour?.sources ?? d.pressureSources(s);
  const pressure = d.sumPressure(sources);
  const rating = d.effectiveRating(s);
  const share = s.shield.load / rating;
  const over = s.lastHour?.over ?? 0;
  const down = s.lastHour?.unpaid.includes('shield');
  const f = d.shieldForecast(s, pressure);
  const tone = down || over > 0 ? 'danger' : share > 0.8 ? 'warnbar' : 'shield';
  const parts = sources.map((p) => `<span class="chip">${esc(p.label)} ${formatNumber(p.amount, 1)}</span>`).join('');
  const state = down ? '<span class="down">down: no power</span>'
    : over > 0 ? `<span class="down">overloaded by ${formatNumber(over, 1)}</span>` : safeText(f);
  return `<div class="card shield-card">
      <h4>Shield <span class="muted small">load ${Math.round(share * 100)}% of ${formatNumber(rating, 1)}
        ${s.shield.strain >= 0.005 ? `&middot; strain ${Math.round(s.shield.strain * 100)}% ` : ''}&middot; ${formatEnergy(d.shieldPower(s))}/h &middot; ${state}</span></h4>
      ${bar(share, tone)}
      <div class="chips">${parts || '<span class="chip sev0">No pressure</span>'}</div>
    </div>`;
}

function threatPanel(s) {
  const t = s.threat;
  if (!t) return '';
  const hoursToKill = Math.max(1, Math.ceil(t.hull / (d.moduleValue(s, 'defense') * HARROW.damagePerDefense)));
  return `<div class="card threat">
      <h4>Harrow attack <span class="muted small">${t.ships} ships &middot; +${formatNumber(t.ships * HARROW.firepower, 1)} pressure &middot; ammunition ${t.ammo} h</span></h4>
      ${bar(t.hull / t.hullMax, 'danger')}
      <p class="muted small">Our drones need ~${hoursToKill} h more to destroy them${hoursToKill > t.ammo ? '; they will run dry first' : ''}.
        Folding away shakes them off.</p>
    </div>`;
}

function depositRow(s, planet, res) {
  const def = DEPOSITS[res];
  const teams = s.assignments[res];
  const left = `${formatNumber(planet.deposits[res], planet.deposits[res] < 100 ? 1 : 0)} ${def.unit}`;
  const rate = RATES.gather[res] * d.gatherMult(s);
  const full = d.freeSpace(s, def.into) <= 0;
  const noSlots = d.teamsAssigned(s) >= d.maxTeams(s);
  return `<div class="deposit" data-key="${res}">
      <span><b>${def.label}</b> <span class="muted small">${left}</span>${full ? ' <span class="chip sev1">hold full</span>' : ''}</span>
      <span class="muted small">${formatNumber(rate, rate < 1 ? 2 : 1)} ${def.unit}/h per team</span>
      <span class="stepper">
        <button data-action="assign" data-res="${res}" data-delta="-1" ${teams > 0 ? '' : 'disabled'} aria-label="Remove a team">-</button>
        <b>${teams}</b>
        <button data-action="assign" data-res="${res}" data-delta="1" ${noSlots ? 'disabled' : ''} aria-label="Add a team">+</button>
      </span>
    </div>`;
}

function worldFacts(planet) {
  if (planet.corona) return `${formatNumber(planet.orbit, 2)} AU from the star`;
  if (orbitOnly(planet)) return `orbit &middot; ${planet.tempC} &deg;C`;
  return `${planet.tempC} &deg;C, ${planet.gravity} g, ${planet.dayHours} h day`;
}

function currentPlanetCard(s, planet) {
  const ctx = d.context(s);
  const deposits = Object.keys(DEPOSITS).filter((res) => d.depositAvailable(planet, res));
  let orbitButton = '';
  if (!orbitOnly(planet)) {
    orbitButton = ctx === 'landed'
      ? `<button data-action="orbit" title="Full sun day and night, only void and radiation on the shield; teams come home">Rise to orbit <span class="cost">${formatEnergy(d.launchCost(s))}</span></button>`
      : `<button data-action="orbit" title="Land to send teams out">Land <span class="cost">${formatEnergy(d.landCost(planet))}</span></button>`;
  }
  let teams;
  if (planet.corona) {
    teams = `<p class="small">The heat costs ${RATES.coronaHull} hull an hour: about ${formatEnergy(d.coronaRate(s, planet) * 100)} of sunlight per 100 ore of repairs.</p>`;
  } else if (!d.canGather(s)) {
    teams = '<p class="muted small">Teams can’t reach the surface from orbit. Land to gather.</p>';
  } else {
    teams = `<h4>Teams <span class="muted small">${d.teamsAssigned(s)} / ${d.maxTeams(s)}</span></h4>
      <div class="deposits">${deposits.length ? deposits.map((r) => depositRow(s, planet, r)).join('') : '<p class="muted">Nothing left here.</p>'}</div>`;
  }
  return `<div class="card here">
      <h3>${esc(planet.name)} <small>${PLANET_TYPES[planet.type].label} &middot; ${worldFacts(planet)}</small></h3>
      <p class="small">Solar here: ${ctx === 'landed' ? `~${formatEnergy(d.solarAverage(s, planet, 'surface'))}/h over a day` : `${formatEnergy(d.solarOutput(s))}/h, day and night`}. ${orbitButton}</p>
      ${teams}
    </div>`;
}

function hazardChips(planet) {
  if (orbitOnly(planet)) {
    const rad = planet.hazards.radiation;
    return rad ? `<span class="chip sev${rad}">Radiation ${rad}</span>` : '';
  }
  return HAZARD_KEYS.filter((h) => planet.hazards[h] > 0)
    .map((h) => `<span class="chip sev${planet.hazards[h]}" title="${HAZARDS[h].label}: ${HAZARDS[h].levels[planet.hazards[h]]}">${HAZARDS[h].label} ${planet.hazards[h]}</span>`)
    .join('') || '<span class="chip sev0">No hazards</span>';
}

function depositSummary(planet) {
  if (planet.corona) return 'Nothing to gather: only light';
  const parts = Object.entries(planet.deposits).filter(([, n]) => n >= 1)
    .map(([res, n]) => `${DEPOSITS[res].label} ${formatCompact(n)}`);
  return parts.join(' &middot; ') || 'Exhausted';
}

// What the shield would face there, with our upgrades: pressure, share of the rating,
// power, and how long it holds.
function forecastLine(s, planet) {
  const pressure = d.sumPressure(d.worldPressure(planet, d.stanceAt(s, planet)));
  const f = d.shieldForecast(s, pressure);
  const warn = f.safeHours === 0 ? ' <b class="down">Overload: hull damage there.</b>' : '';
  const sun = planet.corona ? d.solarFull(s, planet.orbit) : d.solarAverage(s, planet, d.stanceAt(s, planet));
  return `<span title="Pressure ${formatNumber(pressure, 1)}; the shield would draw ${formatEnergy(f.power)}/h">Shield ${Math.round(f.share * 100)}% &middot; ${safeText(f)} &middot; <span class="muted">sun ${formatEnergy(sun)}/h</span>${warn}</span>`;
}

// Two lines per world: name and hazards, then what it holds, the shield forecast and the trip.
// The world we are on has its own card above, so it is left out here.
function planetRow(s, planet, i) {
  const plan = d.hopPlan(s, i);
  const problem = d.hopCheck(s, i);
  const short = !problem && s.energy < plan.energy;
  const action = `<button data-action="hop" data-index="${i}" ${problem ? `disabled title="${esc(problem)}"` : ''}
      ${short ? 'title="Not enough for the whole trip: we would coast part of the way."' : ''}>
      Travel <span class="cost ${short ? 'short' : ''}">${plan.hours} h &middot; ${formatEnergy(plan.energy)}</span></button>`;
  return `<div class="prow" data-key="p${i}">
      <div class="prow-line">
        <span><b>${esc(planet.name)}</b> <span class="muted small">${PLANET_TYPES[planet.type].label} &middot; ${planet.orbit} AU</span></span>
        <span class="chips">${hazardChips(planet)}</span>
      </div>
      <div class="prow-line">
        <span class="small">${depositSummary(planet)} &middot; ${forecastLine(s, planet)}</span>
        ${action}
      </div>
    </div>`;
}

function planetView(s) {
  const system = d.currentSystem(s);
  const planet = d.currentPlanet(s);
  if (s.travel?.kind === 'fold') return '<p class="muted">In fold space. Nothing to do but hold together.</p>';
  return `${planet && !s.travel ? currentPlanetCard(s, planet) : ''}
    <h3>Worlds of ${esc(system.name)}</h3>
    <div class="planets">${system.planets.map((p, i) => (!s.travel && s.location.planet === i ? '' : planetRow(s, p, i))).join('')}</div>`;
}

// ---- star map ------------------------------------------------------------------

const VIEW = { x: -4, y: -MAP_HALF_HEIGHT - 2, w: GATE_X + 12, h: MAP_HALF_HEIGHT * 2 + 4 };

function systemDot(s, system, ui) {
  const here = system.id === s.location.system;
  const selected = ui.selected === system.id;
  const inRange = d.distanceLy(d.currentSystem(s), system) <= d.drive(s).range;
  const cls = ['sys', system.visited ? 'visited' : '', here ? 'here' : '', selected ? 'selected' : '',
    inRange ? 'reachable' : '', system.gate ? 'gate' : ''].join(' ');
  const label = here || selected || system.gate || system.visited;
  return `<g class="${cls}" data-action="select-system" data-id="${system.id}" data-key="s${system.id}">
      <circle class="hit" cx="${system.x}" cy="${system.y}" r="1.6"></circle>
      ${system.gate ? `<circle class="gate-ring" cx="${system.x}" cy="${system.y}" r="1.4"></circle>` : ''}
      <circle class="star" cx="${system.x}" cy="${system.y}" r="${here ? 0.85 : 0.6}" fill="${system.star.color}"></circle>
      ${label ? `<text x="${system.x}" y="${system.y - 1.4}">${esc(system.gate ? `${system.name} (Rim Gate)` : system.name)}</text>` : ''}
    </g>`;
}

function selectedInfo(s, ui) {
  const system = s.galaxy.systems[ui.selected];
  if (!system) return '<p class="muted">Tap a star.</p>';
  if (system.id === s.location.system) return `<p><b>${esc(system.name)}</b>: we are here.</p>`;
  const plan = d.foldPlan(s, system.id);
  const problem = d.foldCheck(s, system.id);
  const worlds = d.isScanned(s, system)
    ? system.planets.map((p) => `<li>${PLANET_TYPES[p.type].label}: <span class="small">${depositSummary(p)}</span> ${hazardChips(p)}</li>`).join('')
    : '<li class="muted">Beyond scan range: we would fold blind.</li>';
  // The fold draws the drive and the upkeep hour by hour, with no sunlight: all of it has
  // to be in the Heartstone (the Converter's antimatter is the only top-up).
  const backup = Math.min(d.fuelEnergy(s), d.reserve(s));
  const tight = !problem && s.energy + backup < plan.total;
  const net = s.lastHour?.energyDelta ?? 0;
  const readyIn = s.energy < plan.total && plan.total <= d.capacity(s) && net > 0
    ? ` &middot; charged in ${duration((plan.total - s.energy) / net)}` : '';
  const warnings = [
    plan.total > d.capacity(s) && !problem ? `The Heartstone can't hold the whole crossing (${formatEnergy(plan.total)}).` : '',
    plan.overloadHours ? `The shield would overload for ~${plan.overloadHours} h at the peak.` : '',
    tight ? `Tight: we would run dry before the end, then coast at half speed with the shield dark.` : '',
    s.resources.food < plan.food ? `Not enough food for ${duration(plan.hours)} (${formatNumber(plan.food, 1)} t).` : '',
  ].filter(Boolean).map((w) => `<p class="warn small">${w}</p>`).join('');
  return `<div class="card">
      <h3>${esc(system.name)} <small>${system.star.label}${system.gate ? ' &middot; Rim Gate' : ''}</small></h3>
      <p>${plan.ly.toFixed(1)} ly &middot; the crossing takes <b>${formatEnergy(plan.total)}</b>${readyIn}</p>
      <p class="small" title="The drive draws ${formatEnergy(plan.drive / plan.hours)} an hour; the shield and life support take the rest. No sunlight in the fold.">
        ${duration(plan.hours)} in fold space &middot; drive ${formatEnergy(plan.drive)} + upkeep ${formatEnergy(plan.upkeep)}
        &middot; shield peak ${Math.round(plan.peakShare * 100)}% &middot; food ${formatNumber(plan.food, 1)} t</p>
      <ul class="worlds">${worlds}</ul>
      ${warnings}
      <button data-action="fold" data-id="${system.id}" ${problem ? 'disabled' : ''} class="primary">Open the fold</button>
      ${problem ? `<span class="muted small">${esc(problem)}</span>` : ''}
    </div>`;
}

function homeBlurb(s, ui) {
  const { energy, years } = d.homeEstimate(s);
  const pxPerLy = (ui.mapPx || 800) / VIEW.w;
  const km = (HOME_DISTANCE_LY * pxPerLy * 0.000264) / 1000; // 96 dpi pixels
  const yearsText = Number.isFinite(years) ? `~${formatCompact(years)} years` : 'forever';
  return `<p class="home small">Home is ${formatNumber(HOME_DISTANCE_LY)} ly away: <b>${formatNumber(km, 1)} km</b> to the right of this map.
      Folding there takes ${formatEnergy(energy)}, ${yearsText} of gathering at our pace.
      Travelled so far: ${formatNumber(s.stats.lyTraveled, 1)} ly.</p>`;
}

function mapView(s, ui) {
  const here = d.currentSystem(s);
  return `<svg class="starmap" viewBox="${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}" role="img" aria-label="Star map of the cluster">
      <circle class="range sensor" cx="${here.x}" cy="${here.y}" r="${d.scanRange(s)}"></circle>
      <circle class="range drive" cx="${here.x}" cy="${here.y}" r="${d.drive(s).range}"></circle>
      ${s.galaxy.systems.map((sys) => systemDot(s, sys, ui)).join('')}
      <text class="home-arrow" x="${VIEW.x + VIEW.w - 1}" y="${VIEW.y + 3}">home: ${formatCompact(HOME_DISTANCE_LY)} ly &rarr;</text>
      <g class="scale"><line x1="${VIEW.x + 2}" y1="${VIEW.y + VIEW.h - 2}" x2="${VIEW.x + 12}" y2="${VIEW.y + VIEW.h - 2}"></line>
        <text x="${VIEW.x + 2}" y="${VIEW.y + VIEW.h - 3}">10 ly</text></g>
    </svg>
    <p class="legend small"><span class="lg drive"></span> fold range ${d.drive(s).range} ly <span class="lg sensor"></span> scanned ${d.scanRange(s)} ly</p>
    ${selectedInfo(s, ui)}
    ${homeBlurb(s, ui)}`;
}

export function locationPanel(s, ui) {
  const system = d.currentSystem(s);
  const tabs = [['planet', 'Worlds'], ['map', 'Star map']]
    .map(([id, label]) => `<button data-action="tab" data-tab="${id}" class="${ui.tab === id ? 'active' : ''}">${label}</button>`).join('');
  return `<h2>${esc(system.name)} <small>${system.star.label}</small></h2>
    ${statusLine(s)}
    ${shieldPanel(s)}
    ${threatPanel(s)}
    <div class="tabs">${tabs}</div>
    ${ui.tab === 'map' ? mapView(s, ui) : planetView(s)}`;
}

// ---- side panel ----------------------------------------------------------------

function budget(s) {
  const r = s.lastHour;
  if (!r) return '<p class="muted small">Waiting for the first hour.</p>';
  const lines = [];
  if (r.produced.solar) lines.push(['up', 'Sun-catchers', r.produced.solar]);
  if (r.produced.converter) lines.push(['up', `Converter (${formatNumber(r.burned, 2)} g antimatter)`, r.produced.converter]);
  for (const [id, n] of Object.entries(r.spent)) lines.push(['down', SPENT_LABELS[id] ?? id, -n]);
  const { net } = d.hourTotals(r);
  const unpaid = r.unpaid.map((id) => SPENT_LABELS[id] ?? id);
  return `<ul class="budget small">
      ${lines.map(([tone, label, n]) => `<li><span>${label}</span><span class="${tone}">${signed(n)}</span></li>`).join('')}
      <li class="net"><span>Net</span><span class="${net >= 0 ? 'up' : 'down'}">${signed(net)}</span></li>
    </ul>
    ${unpaid.length ? `<p class="warn small">Unpowered: ${unpaid.join(', ')}</p>` : ''}`;
}

export function sidePanel(s) {
  return `<h3>Power, last hour</h3>${budget(s)}
    <h3>Log</h3>
    <ol class="log">${s.log.map((l) => `<li class="${l.tone}"><span class="day">${when(l.hour)}</span> ${esc(l.text)}</li>`).join('')}</ol>`;
}

// ---- modals ----------------------------------------------------------------------

function eventModal(s) {
  const pending = s.pendingEvent;
  const event = eventById(pending.id);
  const choices = event.choices
    .filter((c) => !c.requires || c.requires(s))
    .map((c) => {
      const index = event.choices.indexOf(c);
      const cost = c.cost?.(s, pending);
      return `<button data-action="choose" data-index="${index}" ${choiceAvailable(s, c) ? '' : 'disabled'} class="choice">
          <b>${esc(c.label)}</b>
          ${cost ? `<span class="cost">${costText(s, cost)}</span>` : ''}
          ${c.hint ? `<span class="muted small">${esc(c.hint(s, pending))}</span>` : ''}
        </button>`;
    }).join('');
  return `<div class="dialog" role="dialog" aria-labelledby="ev-title">
      <h2 id="ev-title">${esc(event.title)}</h2>
      <p>${esc(event.text(s, pending))}</p>
      <div class="choices">${choices}</div>
    </div>`;
}

function endModal(s) {
  const won = s.status === 'won';
  return `<div class="dialog" role="dialog">
      <h2>${won ? 'Chapter one complete' : 'The voyage ends'}</h2>
      <p>${esc(s.endReason)}</p>
      <ul class="small">
        <li>${d.dayOf(s.hour)} days</li>
        <li>${formatNumber(s.stats.lyTraveled, 1)} ly folded, ${s.stats.systemsVisited} systems</li>
        <li>${formatEnergy(s.stats.energyProduced)} generated</li>
        <li>${formatNumber(d.soulsAboard(s))} souls aboard (${formatNumber(START_CREW + START_SLEEPERS)} set out)</li>
        ${won ? `<li>${(100 * s.stats.lyTraveled / HOME_DISTANCE_LY).toFixed(4)}% of the way home.</li>` : ''}
      </ul>
      <button data-action="new-game" class="primary">New voyage</button>
    </div>`;
}

function helpModal() {
  return `<div class="dialog help" role="dialog">
      <h2>How to play</h2>
      <p>The Spire is a flying city with a dark heart. Home is ${formatCompact(HOME_DISTANCE_LY)} light-years away.</p>
      <ol>
        <li><b>Power</b> is a wallet. The Heartstone stores it; the sun-catchers fill it, more the closer you are to the star (in orbit, day and night). A sun dive charges fast and costs hull. Below ${RATES.reserve * 100}% the Converter burns antimatter to hold the line, and no further: antimatter is rare (gas giant radiation belts, wrecks, beaten hunters).</li>
        <li><b>Shield</b>: every hazard, the void and enemy guns push on it. The harder it works, the more power it eats and the more it wears; past its rating the hull takes the damage. Each world shows a forecast. With no power at all, only a thin air envelope holds.</li>
        <li><b>Gather</b> with teams on a landed world: ore, food, crystal, salvage, and antimatter at gas giants.</li>
        <li><b>Upgrade</b>: hover a button to see what changes. Each upgrade wakes 200 sleepers from cryo to staff it, and you'll see the city come back to life. Stuck in a system without what you need? Scrap a level of something for half its materials.</li>
        <li><b>Fold</b> to the next star: the drive draws its charge every hour of the crossing, with no sunlight, so the whole trip must be in the Heartstone. Fold space pushes hardest halfway, and harder toward the Rim Gate.</li>
        <li><b>Keep moving</b>: the longer you stay in one system, the likelier the Harrow find you, and the more of them come. They grow bolder toward the Rim Gate.</li>
      </ol>
      <p class="muted small">Space pauses. Progress saves in this browser.</p>
      <button data-action="help" class="primary">Close</button>
    </div>`;
}

// The menu: shown on opening the game with a voyage saved, and from the Menu button.
function menuModal(s) {
  const going = s.status === 'playing';
  return `<div class="dialog menu" role="dialog" aria-labelledby="menu-title">
      <h2 id="menu-title">DRIFTSPIRE</h2>
      <p class="muted small">${going ? `Voyage under way: day ${d.dayOf(s.hour)}, ${formatNumber(s.stats.lyTraveled, 1)} ly folded.` : 'This voyage is over.'}</p>
      <div class="choices">
        ${going ? '<button data-action="menu" class="primary">Continue</button>' : ''}
        <button data-action="new-game" ${going ? '' : 'class="primary"'}>New voyage <span class="muted small">${going ? 'deletes this one' : ''}</span></button>
        <button data-action="tour">Show me how to play <span class="muted small">guided tour</span></button>
        <button data-action="help">Rules at a glance</button>
      </div>
    </div>`;
}

export function modal(s, ui) {
  if (ui.help) return helpModal();
  if (ui.menu) return menuModal(s);
  if (s.status !== 'playing') return endModal(s);
  if (s.pendingEvent) return eventModal(s);
  return '';
}
