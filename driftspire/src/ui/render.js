// Views: each function turns the game state into an HTML string.
// Buttons carry data-action attributes; main.js handles the clicks.
import { formatEnergy, formatNumber, formatCompact } from '../engine/units.js';
import {
  MODULES, HAZARDS, HAZARD_KEYS, RESOURCES, DEPOSITS, PLANET_TYPES, RATES, DAY,
  GATE_X, MAP_HALF_HEIGHT, HOME_DISTANCE_LY, HOME_NAME,
} from '../engine/data.js';
import * as d from '../engine/derive.js';
import { eventById } from '../engine/events.js';
import { choiceAvailable } from '../engine/sim.js';
import { icon } from './icons.js';

const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

export const SPEEDS = [[0, 'Pause'], [0.5, '0.5x'], [1, '1x'], [5, '5x'], [20, '20x']];
const SPENT_LABELS = {
  life: 'Life support', void: 'Void shield', drive: 'Drive', hydro: 'Hydroponics',
  ...Object.fromEntries(HAZARD_KEYS.map((h) => [h, HAZARDS[h].shield])),
};

const when = (hour) => `D${d.dayOf(hour)} ${d.clockOf(hour)}`;
const signed = (j) => `${j >= 0 ? '+' : ''}${formatEnergy(j)}`;

function bar(fraction, tone = '') {
  const pct = Math.max(0, Math.min(100, fraction * 100)).toFixed(1);
  return `<div class="bar ${tone}"><div class="fill" style="width:${pct}%"></div></div>`;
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
      ${finite ? bar(s.resources[r.id] / cap, 'res') : ''}
      <span class="v">${glideAmount(s.resources[r.id], r.id)}${finite ? `<small> / ${formatNumber(cap)}${r.unit ? ` ${r.unit}` : ''}</small>${next}` : ''}</span>
      <span class="eta">${o.text}</span>
    </div>`;
}

export function topBar(s, ui) {
  const cap = d.capacity(s);
  const { net } = d.hourTotals(s.lastHour);
  const foodRate = s.lastHour?.delta?.food ?? -d.foodUse(s);
  const foodHours = foodRate < 0 ? s.resources.food / -foodRate : Infinity;
  const warnings = [];
  if (s.lastHour?.unpaid.length) warnings.push('Power failing');
  if (s.lastHour?.unshielded.length) warnings.push('Unshielded');
  if (foodHours < 10 * DAY) warnings.push('Food low');
  const preview = ui.preview === 'storage' && s.modules.storage < MODULES.storage.max;
  const holds = MODULES.storage.value(s.modules.storage);
  const nextHolds = preview ? MODULES.storage.value(s.modules.storage + 1) : null;
  return `<div class="top-row">
    <div class="brand">DRIFTSPIRE</div>
    <div class="stat"><span class="k">Day ${d.dayOf(s.hour)}</span><span class="v"><span data-live="clock">${d.clockOf(s.hour)}</span></span></div>
    <div class="stat wide" title="Stored energy / capacity">
      <span class="k">Energy</span>${bar(s.energy / cap, 'energy')}
      <span class="v">${glide('energy', s.energy, formatEnergy(s.energy))} / ${formatEnergy(cap)}
        ${s.lastHour ? `<small class="${net >= 0 ? 'up' : 'down'}">${signed(net)}/h</small>` : ''}</span>
    </div>
    <div class="stat">
      <span class="k">Hull</span>${bar(s.hull / d.maxHull(s), s.hull < 40 ? 'danger' : 'hull')}
      <span class="v">${glide('ceil', s.hull, Math.ceil(s.hull))} / ${d.maxHull(s)}</span>
    </div>
    <div class="stat" title="Awake crew; the rest sleep in cryo">
      <span class="k">Crew</span><span class="v">${glide('count', s.crew, formatNumber(Math.floor(s.crew)))} <small class="muted">+${formatCompact(s.sleepers)} asleep</small></span>
    </div>
    <div class="warnings">${warnings.map((w) => `<span class="warn-chip">${w}</span>`).join('')}</div>
    <div class="speed" role="group" aria-label="Game speed">
      ${SPEEDS.map(([v, label]) => `<button data-action="speed" data-speed="${v}" class="${ui.speed === v ? 'active' : ''}">${label}</button>`).join('')}
      <button data-action="help" title="How to play">?</button>
    </div>
  </div>
  <div class="res-row ${preview ? 'changing' : ''}">${RESOURCES.map((r) => resourceChip(s, r, holds, nextHolds)).join('')}</div>`;
}

// ---- city: one stats block, then the upgrade grid --------------------------------

function statRow(label, now, next, changing) {
  return `<li class="${changing ? 'changing' : ''}"><span>${label}</span>
      <span>${now}${next ? ` <span class="preview">&rarr; ${next}</span>` : ''}</span></li>`;
}

function crewRows(s, waking) {
  const woken = Math.min(waking, s.sleepers);
  const after = { ...s, crew: s.crew + woken };
  const row = (label, f) => statRow(label, f(s), woken ? f(after) : null, Boolean(woken));
  return [
    row('Crew awake', (x) => formatNumber(Math.floor(x.crew))),
    row('In cryo', (x) => formatNumber(Math.max(0, s.sleepers - (x.crew - s.crew)))),
    row('Life support', (x) => `${formatEnergy(d.lifeSupport(x))}/h`),
    row('Food use', (x) => `${formatNumber(d.foodUse(x), 2)} t/h`),
  ].join('');
}

function statsBlock(s, ui) {
  const preview = ui.preview && MODULES[ui.preview] && s.modules[ui.preview] < MODULES[ui.preview].max ? ui.preview : null;
  const city = Object.entries(MODULES).flatMap(([id, m]) => {
    const now = m.stats(m.value(s.modules[id]));
    const next = preview === id ? m.stats(m.value(s.modules[id] + 1)) : null;
    return now.map(([label, text], i) => {
      const changed = next && next[i][1] !== text ? next[i][1] : null;
      return statRow(label, text, changed, preview === id);
    });
  }).join('');
  const teams = statRow('Teams working', `${d.teamsAssigned(s)} / ${d.maxTeams(s)}`, null, false);
  const waking = preview ? RATES.wakePerUpgrade : ui.preview === 'wake' ? RATES.wakeBatch : 0;
  return `<ul class="stats">${crewRows(s, waking)}${teams}</ul><ul class="stats city-stats">${city}</ul>`;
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
    ${statsBlock(s, ui)}
    <div class="row-buttons">
      <button data-action="shard" ${s.resources.shards >= 1 ? '' : 'disabled'} title="+${formatEnergy(RATES.shardEnergy)}, up to capacity">Discharge shard</button>
      <button data-action="wake" data-preview="wake" ${s.sleepers > 0 && s.status === 'playing' ? '' : 'disabled'} title="More hands for teams, more mouths to feed">Wake ${RATES.wakeBatch}</button>
      <button data-action="repair" ${canRepair ? '' : 'disabled'} title="+${repair.hull} hull">Repair <span class="cost">${costText(s, { ore: repair.ore, energy: repair.energy })}</span></button>
    </div>
    <h3>Upgrades</h3>
    <div class="upgrades">${Object.keys(MODULES).map((id) => upgradeButton(s, id)).join('')}</div>`;
}

// ---- location panel ----------------------------------------------------------

function statusLine(s) {
  const t = s.travel;
  const system = d.currentSystem(s);
  if (t) {
    const to = system.planets[t.to.planet];
    const coasting = s.lastHour?.unpaid.includes('drive');
    return `<p class="status">En route to <b>${esc(to.name)}</b>, ${Math.ceil(t.hoursLeft)} h left${coasting ? ' <span class="warn">(coasting, no drive power)</span>' : ''}.</p>
      ${bar(1 - t.hoursLeft / t.totalHours, 'travel')}`;
  }
  const planet = d.currentPlanet(s);
  if (!planet) return '<p class="status">At the system edge. Pick a world.</p>';
  return `<p class="status">${planet.skim ? 'In orbit of' : 'Landed on'} <b>${esc(planet.name)}</b>.</p>`;
}

function hazardRow(s, planet, h) {
  const sev = planet.hazards[h];
  const info = HAZARDS[h];
  if (!sev) return '';
  const on = s.shields[h];
  const failing = s.lastHour?.unshielded.includes(h);
  return `<div class="hazard ${failing ? 'failing' : ''}" data-key="${h}" title="Unshielded: ${info.effect}">
      <span>${info.label}</span>
      <span>${info.levels[sev]} ${pips(sev)}</span>
      <button data-action="shield" data-hazard="${h}" class="toggle ${on ? 'on' : ''}" aria-pressed="${on}">
        ${on ? 'On' : 'Off'} <span class="cost">${formatEnergy(d.shieldCost(s, planet, h))}/h</span></button>
    </div>`;
}

function depositRow(s, planet, res) {
  const def = DEPOSITS[res];
  const teams = s.assignments[res];
  const left = planet.skim ? 'endless' : `${formatCompact(planet.deposits[res])} ${def.unit}`;
  const rate = RATES.gather[res] * d.gatherMult(s) * (planet.skim ? RATES.skimFactor : 1);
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

function currentPlanetCard(s, planet) {
  const deposits = Object.keys(DEPOSITS).filter((res) => d.depositAvailable(planet, res));
  const hazards = HAZARD_KEYS.map((h) => hazardRow(s, planet, h)).join('');
  return `<div class="card here">
      <h3>${esc(planet.name)} <small>${PLANET_TYPES[planet.type].label} &middot; ${planet.skim ? 'orbit' : `${planet.tempC} &deg;C, ${planet.gravity} g`}</small></h3>
      <h4>Shields</h4>
      <div class="hazards">${hazards || '<p class="muted small">No hazards. No shields needed.</p>'}</div>
      <h4>Teams <span class="muted small">${d.teamsAssigned(s)} / ${d.maxTeams(s)}</span></h4>
      <div class="deposits">${deposits.length ? deposits.map((r) => depositRow(s, planet, r)).join('') : '<p class="muted">Nothing left here.</p>'}</div>
    </div>`;
}

function hazardChips(planet) {
  return HAZARD_KEYS.filter((h) => planet.hazards[h] > 0)
    .map((h) => `<span class="chip sev${planet.hazards[h]}" title="${HAZARDS[h].label}: ${HAZARDS[h].levels[planet.hazards[h]]}">${HAZARDS[h].label} ${planet.hazards[h]}</span>`)
    .join('') || '<span class="chip sev0">No hazards</span>';
}

function depositSummary(planet) {
  if (planet.skim) return 'Ice: endless';
  const parts = Object.entries(planet.deposits).filter(([, n]) => n >= 1)
    .map(([res, n]) => `${DEPOSITS[res].label} ${formatCompact(n)}`);
  return parts.join(' &middot; ') || 'Exhausted';
}

function planetRow(s, planet, i) {
  const here = !s.travel && s.location.planet === i;
  let action = '<span class="tag">Here</span>';
  if (!here) {
    const plan = d.hopPlan(s, i);
    const problem = d.hopCheck(s, i);
    const short = !problem && s.energy < plan.energy;
    action = `<button data-action="hop" data-index="${i}" ${problem ? `disabled title="${esc(problem)}"` : ''}
        ${short ? 'title="Not enough for the whole trip: we would coast part of the way, shields dark."' : ''}>
        Travel <span class="cost ${short ? 'short' : ''}">${plan.hours} h &middot; ${formatEnergy(plan.energy)}</span></button>`;
  }
  return `<div class="prow ${here ? 'here' : ''}" data-key="p${i}">
      <div><b>${esc(planet.name)}</b> <span class="muted small">${PLANET_TYPES[planet.type].label} &middot; ${planet.orbit} AU</span></div>
      <div class="chips">${hazardChips(planet)}</div>
      <div class="small">${depositSummary(planet)} <span class="muted">&middot; shields ${formatEnergy(d.planetShieldCost(s, planet))}/h</span></div>
      ${action}
    </div>`;
}

function planetView(s) {
  const system = d.currentSystem(s);
  const planet = d.currentPlanet(s);
  return `${planet && !s.travel ? currentPlanetCard(s, planet) : ''}
    <h3>Worlds of ${esc(system.name)}</h3>
    <div class="planets">${system.planets.map((p, i) => planetRow(s, p, i)).join('')}</div>`;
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
    : '<li class="muted">Beyond sensor range: we would fold blind.</li>';
  const tight = !problem && s.energy - plan.energy < plan.reserve;
  return `<div class="card">
      <h3>${esc(system.name)} <small>${system.star.label}${system.gate ? ' &middot; Rim Gate' : ''}</small></h3>
      <p>${plan.ly.toFixed(1)} ly &middot; <b>${formatEnergy(plan.energy)}</b> &middot; instant</p>
      <ul class="worlds">${worlds}</ul>
      ${tight ? `<p class="warn small">We would arrive with less than the ~${formatEnergy(plan.reserve)} needed to reach a world under power. Carry ice.</p>` : ''}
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
      <circle class="range sensor" cx="${here.x}" cy="${here.y}" r="${d.sensorRange(s)}"></circle>
      <circle class="range drive" cx="${here.x}" cy="${here.y}" r="${d.drive(s).range}"></circle>
      ${s.galaxy.systems.map((sys) => systemDot(s, sys, ui)).join('')}
      <text class="home-arrow" x="${VIEW.x + VIEW.w - 1}" y="${VIEW.y + 3}">home: ${formatCompact(HOME_DISTANCE_LY)} ly &rarr;</text>
      <g class="scale"><line x1="${VIEW.x + 2}" y1="${VIEW.y + VIEW.h - 2}" x2="${VIEW.x + 12}" y2="${VIEW.y + VIEW.h - 2}"></line>
        <text x="${VIEW.x + 2}" y="${VIEW.y + VIEW.h - 3}">10 ly</text></g>
    </svg>
    <p class="legend small"><span class="lg drive"></span> fold range ${d.drive(s).range} ly <span class="lg sensor"></span> sensors ${d.sensorRange(s)} ly</p>
    ${selectedInfo(s, ui)}
    ${homeBlurb(s, ui)}`;
}

export function locationPanel(s, ui) {
  const system = d.currentSystem(s);
  const tabs = [['planet', 'Worlds'], ['map', 'Star map']]
    .map(([id, label]) => `<button data-action="tab" data-tab="${id}" class="${ui.tab === id ? 'active' : ''}">${label}</button>`).join('');
  return `<h2>${esc(system.name)} <small>${system.star.label}</small></h2>
    ${statusLine(s)}
    <div class="tabs">${tabs}</div>
    ${ui.tab === 'map' ? mapView(s, ui) : planetView(s)}`;
}

// ---- side panel ----------------------------------------------------------------

function budget(s) {
  const r = s.lastHour;
  if (!r) return '<p class="muted small">Waiting for the first hour.</p>';
  const lines = [];
  if (r.produced.reactor) lines.push(['up', `Reactor (${formatNumber(r.burned, 1)} t ice)`, r.produced.reactor]);
  if (r.produced.solar) lines.push(['up', 'Solar', r.produced.solar]);
  for (const [id, n] of Object.entries(r.spent)) lines.push(['down', SPENT_LABELS[id] ?? id, -n]);
  const { net } = d.hourTotals(r);
  const unpaid = r.unpaid.map((id) => SPENT_LABELS[id] ?? id);
  return `<ul class="budget small">
      ${lines.map(([tone, label, n]) => `<li><span>${label}</span><span class="${tone}">${signed(n)}</span></li>`).join('')}
      <li class="net"><span>Net</span><span class="${net >= 0 ? 'up' : 'down'}">${signed(net)}</span></li>
    </ul>
    ${unpaid.length ? `<p class="warn small">Unpowered: ${unpaid.join(', ')}</p>` : ''}`;
}

// One line under the city view: where we are and what the shield is doing.
function viewCaption(s) {
  const unshielded = s.lastHour?.unshielded ?? [];
  const ctx = d.context(s);
  const planet = d.currentPlanet(s);
  const where = ctx === 'hop' ? (s.lastHour?.unpaid.includes('drive') ? 'Coasting' : 'Under way')
    : ctx === 'space' ? 'Drifting at the system edge' : planet.skim ? 'Skimming the giant' : `On ${esc(planet.name)}`;
  let shield;
  if (ctx === 'landed') {
    const active = HAZARD_KEYS.filter((h) => planet.hazards[h]);
    const up = active.filter((h) => s.shields[h] && !unshielded.includes(h)).map((h) => HAZARDS[h].shield);
    const down = active.filter((h) => !up.includes(HAZARDS[h].shield)).map((h) => HAZARDS[h].shield);
    shield = !active.length ? 'no shields needed'
      : `${up.length ? `<span class="up">${up.join(', ')} up</span>` : ''}${up.length && down.length ? ' · ' : ''}${down.length ? `<span class="down">${down.join(', ')} down</span>` : ''}`;
  } else {
    shield = unshielded.includes('void') ? '<span class="down">void shield down</span>' : '<span class="up">void shield up</span>';
  }
  return `<p class="view-caption small">${where} · ${shield}</p>`;
}

export function sidePanel(s) {
  return `${viewCaption(s)}<h3>Power, last hour</h3>${budget(s)}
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
        <li>${formatNumber(Math.floor(s.crew))} awake, ${formatNumber(s.sleepers)} still in cryo</li>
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
        <li><b>Gather</b> with teams. Ice is fuel; ore, crystal and salvage buy upgrades; biomass is food.</li>
        <li><b>Shield</b> against each world's hazards, or switch a shield off and take the damage.</li>
        <li><b>Upgrade</b>: hover a button to see what changes. Each upgrade wakes sleepers from cryo: more crew, more mouths. Capacitors must hold a whole fold.</li>
        <li><b>Travel</b>: hops between worlds take hours; folds to other stars are instant but huge.</li>
      </ol>
      <p class="muted small">Space pauses. Progress saves in this browser.</p>
      <button data-action="help" class="primary">Begin</button>
    </div>`;
}

export function modal(s, ui) {
  if (ui.help) return helpModal();
  if (s.status !== 'playing') return endModal(s);
  if (s.pendingEvent) return eventModal(s);
  return '';
}
