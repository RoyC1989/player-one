// Wires the engine to the page: the game clock, clicks, saving.
import {
  newGame, tick, assign, toggleShield, upgrade, hop, fold, repair, dischargeShard, resolveEvent,
  wakeSleepers, serialize, deserialize, SAVE_KEY,
} from '../engine/sim.js';
import { createCityView } from './cityview.js';
import { createGlider } from './glide.js';
import { hourFraction } from './timing.js';
import { morph } from './morph.js';
import * as view from './render.js';

const SAVE_EVERY_MS = 5000;
const HOURS_PER_SECOND_AT_1X = 0.5; // 1x: one game hour every two seconds
const MAX_HOURS_PER_FRAME = 20;
const MAX_GLIDE_MS = 2000;

const els = {
  top: document.querySelector('#topbar'),
  city: document.querySelector('#city'),
  location: document.querySelector('#location'),
  side: document.querySelector('#side-content'),
  modal: document.querySelector('#modal'),
  toast: document.querySelector('#toast'),
};

// Playtest helpers: ?seed=123 starts that exact galaxy, ?tab=map opens the map, ?help=0 skips the intro.
const params = new URLSearchParams(location.search);
const ui = { tab: params.get('tab') ?? 'planet', selected: null, speed: 1, help: false, mapPx: 0, preview: null };
let state = params.has('seed') ? fresh(Number(params.get('seed'))) : load() ?? fresh();
if (params.get('help') === '0') ui.help = false;
let lastSave = 0;

function fresh(seed = Math.floor(Math.random() * 2 ** 32)) {
  ui.help = true;
  ui.selected = null;
  return newGame(seed >>> 0);
}

function load() {
  try {
    const text = localStorage.getItem(SAVE_KEY);
    return text ? deserialize(text) : null;
  } catch {
    return null;
  }
}

function save() {
  try {
    localStorage.setItem(SAVE_KEY, serialize(state));
  } catch {
    // Private mode or full storage: the game still runs, it just won't persist.
  }
  lastSave = performance.now();
}

function render() {
  morph(els.top, view.topBar(state, ui));
  morph(els.city, view.cityPanel(state, ui));
  morph(els.location, view.locationPanel(state, ui));
  morph(els.side, view.sidePanel(state));
  const modal = view.modal(state, ui);
  els.modal.hidden = !modal;
  morph(els.modal, modal);
  const map = els.location.querySelector('svg.starmap');
  if (map) ui.mapPx = map.getBoundingClientRect().width;
}

let toastTimer;
function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 2500);
}

const ACTIONS = {
  upgrade: (el) => upgrade(state, el.dataset.id),
  assign: (el) => assign(state, el.dataset.res, Number(el.dataset.delta)),
  shield: (el) => toggleShield(state, el.dataset.hazard),
  hop: (el) => hop(state, Number(el.dataset.index)),
  fold: (el) => fold(state, Number(el.dataset.id)),
  choose: (el) => resolveEvent(state, Number(el.dataset.index)),
  repair: () => repair(state),
  shard: () => dischargeShard(state),
  wake: () => wakeSleepers(state),
  'select-system': (el) => { ui.selected = Number(el.dataset.id); },
  tab: (el) => { ui.tab = el.dataset.tab; },
  speed: (el) => { ui.speed = Number(el.dataset.speed); setTickLength(); },
  help: () => { ui.help = !ui.help; },
  'new-game': () => {
    if (state.status === 'playing' && !confirm('Abandon this voyage and start a new one?')) return;
    state = fresh();
  },
};

document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const result = ACTIONS[el.dataset.action]?.(el);
  if (result && !result.ok) toast(result.message);
  save();
  render();
});

// Hovering (or focusing) an upgrade shows its effect in the stats block.
function setPreview(event, entering) {
  const el = event.target.closest('[data-preview]');
  if (!el) return;
  if (!entering && el.contains(event.relatedTarget)) return; // moved within the same button
  const id = entering ? el.dataset.preview : null;
  if (ui.preview === id) return;
  ui.preview = id;
  render();
}
els.city.addEventListener('pointerover', (event) => setPreview(event, true));
els.city.addEventListener('pointerout', (event) => setPreview(event, false));
els.city.addEventListener('focusin', (event) => setPreview(event, true));
els.city.addEventListener('focusout', (event) => setPreview(event, false));

document.addEventListener('keydown', (event) => {
  if (event.code !== 'Space' || event.target.closest('button, input, textarea')) return;
  event.preventDefault();
  ui.speed = ui.speed === 0 ? 1 : 0;
  setTickLength();
  render();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) save();
});

// The clock. `carry` is the part of the next hour already played; it is kept while paused,
// so the sky and the numbers stay where they were.
let carry = 0;
let last = performance.now();
const isRunning = () => ui.speed > 0 && !ui.help && !state.pendingEvent && state.status === 'playing';
const hoursPerSecond = () => ui.speed * HOURS_PER_SECOND_AT_1X;

// The game time with the fraction of the current hour, for smooth motion between ticks.
function gameHour() {
  const since = isRunning() ? (performance.now() - last) / 1000 : 0;
  return state.hour + hourFraction(carry, since, hoursPerSecond());
}

// How long one tick takes at this speed: numbers and bars glide over that long.
const tickMs = () => (ui.speed > 0 ? Math.min(MAX_GLIDE_MS, 1000 / hoursPerSecond()) : MAX_GLIDE_MS);
function setTickLength() {
  document.documentElement.style.setProperty('--tick', `${tickMs()}ms`);
}

setInterval(() => {
  const now = performance.now();
  const elapsed = (now - last) / 1000;
  last = now;
  if (!isRunning()) return;
  carry += elapsed * hoursPerSecond();
  let hours = 0;
  while (carry >= 1 && hours < MAX_HOURS_PER_FRAME) {
    tick(state);
    carry -= 1;
    hours += 1;
    if (state.pendingEvent || state.status !== 'playing') carry = 0;
  }
  if (!hours) return;
  if (now - lastSave > SAVE_EVERY_MS || state.pendingEvent) save();
  render();
}, 100);

setTickLength();
createCityView(document.querySelector('#cityview'), () => state, gameHour);
createGlider(document.body, view.GLIDE_FORMATS, tickMs, view.LIVE_FORMATS, gameHour);
render();
