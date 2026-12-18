// Encounters. Each choice may have a cost (paid up front, the choice is disabled
// if we can't pay), a `requires` check, a hint (shown before choosing) and an
// outcome (applies the rest and returns the log text). `e` is the pending event:
// { id, sev }. 'arrival' events fire once, right after a fold.
import { TJ } from './units.js';
import { DAY, HARROW } from './data.js';
import { shieldEfficiency, currentPlanet, moduleValue, hideChance } from './derive.js';

const pct = (p) => `${Math.round(p * 100)}%`;

function hullHit(s, amount) {
  s.hull -= amount;
  return `Hull -${amount}.`;
}

function crewLoss(s, count) {
  const lost = Math.min(Math.round(count), Math.floor(s.crew));
  s.crew -= lost;
  return `${lost} crew lost.`;
}

function delay(s, hours) {
  if (s.travel) s.travel.hoursLeft += hours;
  return `The trip takes ${hours} hours longer.`;
}

const travelling = (s) => Boolean(s.travel);
// A hot trail brings more ships; older saves and tests may not say how many.
const shipsOf = (e) => e.ships ?? e.sev + 1;

// A Harrow attack: their guns add pressure to the shield every hour until their ammunition
// runs out or the city's Defense destroys them.
export function startThreat(s, e) {
  const ships = shipsOf(e);
  const hull = ships * HARROW.hullPerShip;
  s.threat = { ships, startShips: ships, hull, hullMax: hull, ammo: HARROW.ammoHours(e.sev), sev: e.sev };
}

// How the fight would go: hours until we destroy them, and how long they can keep firing.
export function fightOdds(s, e) {
  const ships = shipsOf(e);
  const sev = e.sev;
  return {
    ships,
    pressure: ships * HARROW.firepower,
    killHours: Math.ceil((ships * HARROW.hullPerShip) / (moduleValue(s, 'defense') * HARROW.damagePerDefense)),
    ammoHours: HARROW.ammoHours(sev),
  };
}

function fightHint(s, e) {
  const f = fightOdds(s, e);
  const end = f.killHours <= f.ammoHours
    ? `our drones destroy them in ~${f.killHours} h (salvage)`
    : `they fire for ${f.ammoHours} h before running dry`;
  return `+${f.pressure.toFixed(1)} shield pressure while they fight; ${end}`;
}

export const EVENTS = [
  {
    id: 'ionStorm', title: 'Ion storm', where: ['arrival', 'hop', 'space'], weight: 3,
    text: (s, e) => `Charged plasma ahead, strength ${e.sev}.`,
    choices: [
      {
        label: 'Raise full shields',
        cost: (s, e) => ({ energy: 30 * TJ * e.sev * shieldEfficiency(s) }),
        outcome: () => 'The storm breaks on the shield.',
      },
      {
        label: 'Ride it out',
        hint: (s, e) => `Hull -${6 * e.sev}`,
        outcome: (s, e) => hullHit(s, 6 * e.sev),
      },
    ],
  },
  {
    id: 'debris', title: 'Debris field', where: ['arrival', 'hop'], weight: 3,
    text: (s, e) => `The remains of a shattered moon, density ${e.sev}.`,
    choices: [
      {
        label: 'Shields forward',
        cost: (s, e) => ({ energy: 20 * TJ * e.sev * shieldEfficiency(s) }),
        outcome: () => 'Rock sparks off the shield, then we are through.',
      },
      {
        label: 'Plough through, scoops open',
        hint: (s, e) => `Hull -${5 * e.sev}, ore +${25 * e.sev} t`,
        outcome: (s, e) => {
          s.resources.ore += 25 * e.sev;
          return `${hullHit(s, 5 * e.sev)} Ore +${25 * e.sev} t.`;
        },
      },
      {
        label: 'Go around',
        requires: travelling,
        hint: () => '+12 hours of travel',
        outcome: (s) => delay(s, 12),
      },
    ],
  },
  {
    // In a system they come on their own, following the trail (see sim.js); here only on arrival.
    id: 'harrow', title: 'Harrow hunters', where: ['arrival'], weight: 2,
    when: (s) => s.hour > HARROW.graceDays * DAY && !s.threat,
    text: (s, e) => `${shipsOf(e)} Harrow hunters have found our energy signature.`,
    choices: [
      {
        label: 'Shields up, drones out',
        hint: fightHint,
        outcome: (s, e) => {
          startThreat(s, e);
          return 'They open fire. The shield takes the strain.';
        },
      },
      {
        label: 'Run, engines past safe limits',
        cost: (s, e) => ({ energy: 100 * TJ * e.sev }),
        outcome: () => 'We outpace them.',
      },
      {
        label: 'Go dark and wait',
        hint: (s) => `${pct(hideChance(s))} they pass; if not, they attack`,
        outcome: (s, e, rng) => {
          if (rng.chance(hideChance(s))) return 'After a long night, they move on.';
          startThreat(s, e);
          return 'They find us and open fire.';
        },
      },
    ],
  },
  {
    id: 'derelict', title: 'Derelict vessel', where: ['arrival', 'hop', 'space'], weight: 2,
    text: () => 'A dead ship drifts nearby. Something inside still has power.',
    choices: [
      {
        label: 'Send a boarding party',
        hint: () => '65% salvage, ore and antimatter (maybe a shard); 35% casualties',
        outcome: (s, e, rng) => {
          if (!rng.chance(0.65)) return `It was not as dead as it looked. ${crewLoss(s, 10 * e.sev)}`;
          s.resources.salvage += 6 * e.sev;
          s.resources.ore += 30 * e.sev;
          s.resources.antimatter += 0.5 * e.sev;
          const shard = rng.chance(0.1);
          if (shard) s.resources.shards += 1;
          return `Salvage +${6 * e.sev}, ore +${30 * e.sev} t, antimatter +${0.5 * e.sev} g${shard ? ', and a Heartstone shard!' : '.'}`;
        },
      },
      { label: 'Leave it', outcome: () => 'We let it drift.' },
    ],
  },
  {
    id: 'distress', title: 'Distress beacon', where: ['arrival', 'space', 'hop'], weight: 2,
    text: (s, e) => `A failing colony ship, about ${40 * e.sev} people aboard.`,
    choices: [
      {
        label: 'Take them in',
        cost: (s, e) => ({ energy: 60 * TJ, food: 10 * e.sev }),
        outcome: (s, e) => {
          s.sleepers += 40 * e.sev;
          return `${40 * e.sev} survivors join the city and go into cryo to recover.`;
        },
      },
      { label: 'Keep going', outcome: () => 'The beacon fades behind us.' },
    ],
  },
  {
    id: 'roughExit', title: 'Rough exit', where: ['arrival'], weight: 2,
    text: () => 'A dark mass bent the fold. We come out tumbling.',
    choices: [
      {
        label: 'Power the stabilisers',
        cost: (s, e) => ({ energy: 100 * TJ * e.sev }),
        outcome: () => 'The city steadies.',
      },
      {
        label: 'Ride out the tumble',
        hint: (s, e) => `Hull -${4 * e.sev}`,
        outcome: (s, e) => hullHit(s, 4 * e.sev),
      },
    ],
  },
  {
    id: 'echo', title: 'Founders’ echo', where: ['arrival'], weight: 1,
    text: () => 'A signal in the Founders’ code, close by. It repeats one word: "home".',
    choices: [
      {
        label: 'Send a shuttle',
        cost: () => ({ energy: 40 * TJ }),
        hint: () => '50% chance of a Heartstone shard',
        outcome: (s, e, rng) => {
          const found = rng.chance(0.5);
          if (found) s.resources.shards += 1;
          return found ? 'A Heartstone shard, still humming.' : 'Only an empty beacon.';
        },
      },
      { label: 'Ignore it', outcome: () => 'We note the coordinates.' },
    ],
  },
  {
    id: 'flare', title: 'Stellar flare', where: ['landed', 'orbit', 'space'], weight: 2,
    text: (s, e) => `The star erupts, strength ${e.sev}. Impact within the hour.`,
    choices: [
      {
        label: 'All shields up',
        cost: (s, e) => ({ energy: 25 * TJ * e.sev * shieldEfficiency(s) }),
        outcome: () => 'The flare washes over the shield.',
      },
      {
        label: 'Shelter in the core',
        hint: (s, e) => `Hull -${3 * e.sev}, some crew lost`,
        outcome: (s, e) => `${hullHit(s, 3 * e.sev)} ${crewLoss(s, s.crew * 0.01 * e.sev)}`,
      },
    ],
  },
  {
    id: 'superstorm', title: 'Superstorm', where: ['landed'], weight: 3,
    when: (s) => (currentPlanet(s)?.hazards.weather ?? 0) >= 2,
    text: () => 'A continent-sized storm is bearing down on us.',
    choices: [
      {
        label: 'Reinforce the dome',
        cost: (s, e) => ({ energy: 35 * TJ * e.sev * shieldEfficiency(s) }),
        outcome: () => 'The dome holds.',
      },
      {
        label: 'Batten down',
        hint: (s, e) => `Hull -${6 * e.sev}`,
        outcome: (s, e) => hullHit(s, 6 * e.sev),
      },
    ],
  },
];

export const eventById = (id) => EVENTS.find((e) => e.id === id);
