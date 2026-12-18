// The guided tour: a few steps that point at the real panels, one at a time. The game is
// paused while it runs. Some steps wait for the player to do the thing they describe.
//
// Each step has `since`: the tour version that added it. A new player sees every step;
// someone who finished an older tour sees only the steps added since (what's new).
// Bump TOUR_VERSION and tag the new steps when a release changes how to play.
import { RATES, HARROW } from '../engine/data.js';
import { teamsAssigned, maxTeams } from '../engine/derive.js';

export const TOUR_VERSION = 1;
const SEEN_KEY = 'driftspire.tour';

export const STEPS = [
  {
    since: 1,
    title: 'Welcome aboard the Spire',
    text: 'A flying city with a dark heart, and home is 2.6 million light-years away. This tour takes a minute; the game waits for you.',
  },
  {
    since: 1, target: '.energy-stat',
    title: 'Energy is your wallet',
    text: `Everything spends it: life support, the shield, travel. The sun-catchers fill it. Below the mark (${RATES.reserve * 100}%) the Converter burns rare antimatter to hold the line, and no further.`,
  },
  {
    since: 1, target: '.res-row',
    title: 'What the city carries',
    text: 'Antimatter for emergencies, ore, crystal and salvage for upgrades, food for the crew. Each shows how fast it rises or falls.',
  },
  {
    since: 1, target: '.shield-card',
    title: 'One shield holds everything',
    text: 'Weather, heat, radiation, the void and enemy guns all push on it. The harder it works, the more power it eats; past its rating, the hull takes the damage.',
  },
  {
    since: 1, target: '.card.here .deposits',
    title: 'Teams gather',
    text: 'Each team of 300 works one deposit on the world you are on. Try it: take a team off one deposit (-) and put it on another (+).',
    until: (s, ui) => ui.lastAction === 'assign' && teamsAssigned(s) >= maxTeams(s),
  },
  {
    since: 1, target: '.planets',
    title: 'Every world is a trade-off',
    text: 'Rich worlds are hostile. Each shows what it holds, how the shield would fare there and how much sun it gets. Closer to the star means more power.',
  },
  {
    since: 1, target: '[data-action="orbit"]',
    title: 'Orbit: sun day and night',
    text: 'In orbit the sun-catchers never sleep and the shield has less to hold, but teams can\'t reach the ground. The fastest charge of all is a sun dive, paid for in hull.',
  },
  {
    since: 1, target: '.upgrades',
    title: 'Rebuild the city',
    text: 'Upgrades cost ore, crystal and salvage. Hover one to see what it changes. Each wakes 200 sleepers to staff it.',
  },
  {
    since: 1, target: '.cityview',
    title: 'The Spire itself',
    text: 'Worn towers are restored and light up as you upgrade and the crew grows. Keep an eye on the shield: it changes colour as it works harder.',
  },
  {
    since: 1, target: '[data-tab="map"]',
    title: 'The way home',
    text: 'Open the star map.',
    until: (s, ui) => ui.tab === 'map',
  },
  {
    since: 1, target: 'svg.starmap',
    title: 'Folding between stars',
    text: 'Tap a star in range to see the crossing. The drive draws its charge every hour of the fold, and there is no sunlight in fold space: the whole trip must be in the Heartstone. Your first fold needs a bigger one.',
  },
  {
    since: 1, target: '.status',
    title: 'Keep moving',
    text: `The Harrow follow your trail. The longer you stay in one system, the likelier they find you (up to ${HARROW.trailChance}x) and the more ships they bring. A fold shakes them off.`,
  },
  {
    since: 1, target: '.speed',
    title: 'Time',
    text: 'One game hour passes every two seconds at 1x. Speed up while you wait; Space pauses. The Menu has this tour and the rules. Good luck.',
  },
];

function readSeen() {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, String(TOUR_VERSION));
  } catch {
    // Private mode: the tour may show again next time.
  }
}

// The steps this player hasn't seen yet, or null if there are none.
export function pendingTour() {
  const seen = readSeen();
  if (seen >= TOUR_VERSION) return null;
  const steps = STEPS.filter((step) => step.since > seen);
  return steps.length ? { steps, index: 0, news: seen > 0 } : null;
}

export const fullTour = () => ({ steps: STEPS, index: 0, news: false });

export const currentStep = (tour) => tour?.steps[tour.index] ?? null;

// Next step, skipping any whose target isn't on screen (a world with no orbit button, say).
// Returns null at the end.
export function nextStep(tour) {
  for (let i = tour.index + 1; i < tour.steps.length; i++) {
    const step = tour.steps[i];
    if (!step.target || document.querySelector(step.target)) return { ...tour, index: i };
  }
  return null;
}

export function tourCard(tour, state, ui) {
  const step = currentStep(tour);
  const waiting = step.until && !step.until(state, ui);
  const last = tour.index === tour.steps.length - 1;
  const heading = tour.news ? 'New in this version' : `Step ${tour.index + 1} of ${tour.steps.length}`;
  return `<div class="tour-card" role="dialog" aria-live="polite" aria-labelledby="tour-title">
      <p class="muted small">${heading}</p>
      <h3 id="tour-title">${step.title}</h3>
      <p>${step.text}</p>
      <div class="tour-buttons">
        ${last ? '<span></span>' : '<button data-action="tour-skip" class="link">Skip the tour</button>'}
        ${waiting
    ? '<button data-action="tour-next" class="link">Skip this step</button>'
    : `<button data-action="tour-next" class="primary">${last ? 'Start playing' : 'Next'}</button>`}
      </div>
    </div>`;
}

// Put the spotlight on the step's target and the card next to it. Runs every frame while the
// tour is open, so it follows scrolling, resizing and re-rendering.
export function placeTour(layer, tour) {
  const step = currentStep(tour);
  const hole = layer.querySelector('.tour-hole');
  const card = layer.querySelector('.tour-card');
  if (!step || !hole || !card) return;
  const el = step.target ? document.querySelector(step.target) : null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cw = card.offsetWidth;
  const ch = card.offsetHeight;
  if (!el) {
    hole.style.cssText = `top:${vh / 2}px;left:${vw / 2}px;width:0;height:0`;
    card.style.cssText = `top:${Math.max(16, (vh - ch) / 2)}px;left:${Math.max(16, (vw - cw) / 2)}px`;
    return;
  }
  const r = el.getBoundingClientRect();
  const pad = 6;
  hole.style.cssText = `top:${r.top - pad}px;left:${r.left - pad}px;width:${r.width + 2 * pad}px;height:${r.height + 2 * pad}px`;
  const below = r.bottom + pad + 12;
  const above = r.top - pad - 12 - ch;
  let top;
  if (below + ch <= vh - 8) top = below;
  else if (above >= 8) top = above;
  else top = vh - ch - 16; // no room either side: pin it to the bottom of the screen
  const left = Math.min(Math.max(16, r.left), vw - cw - 16);
  card.style.cssText = `top:${top}px;left:${Math.max(16, left)}px`;
}

export function scrollToStep(tour) {
  const step = currentStep(tour);
  const el = step?.target ? document.querySelector(step.target) : null;
  el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
