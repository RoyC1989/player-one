// The city view: a small animated canvas. The Spire is always in the middle; the world
// around it changes with where it is, its shield glows cyan to amber to red with its load,
// and hazards bounce off it (or get through when it is overloaded or dark). Worn outer towers
// are restored, then light up, as the city is upgraded. With the shield dark, only a thin air
// envelope hugs the towers.
// Pure decoration: it only reads the game state, through derive.js.
import * as d from '../engine/derive.js';
import { HAZARD_KEYS, RATES, MODULES } from '../engine/data.js';
import { skyAt, tripProgress } from './timing.js';

const FRAME_MS = 1000 / 30; // 30 fps is plenty and keeps the CPU calm
const MAX_PARTICLES = 160;
const SHIELD_SPEED = 1.2; // share of a full raise per second

const SCENERY = {
  temperate: { top: '#2b5c8f', horizon: '#9cc7e6', far: '#557f45', ground: '#3f6b33' },
  ocean: { top: '#24507c', horizon: '#8fc1d9', far: '#2f6690', ground: '#1d4a70', water: true },
  jungle: { top: '#25584a', horizon: '#9ed6a0', far: '#3a6d33', ground: '#24481f' },
  desert: { top: '#8a5228', horizon: '#f0c27a', far: '#c99a5c', ground: '#b67d43' },
  barren: { top: '#04050a', horizon: '#1a1d26', far: '#38373a', ground: '#4d4b4a' },
  ice: { top: '#1b2c4a', horizon: '#a9c7e8', far: '#b5c9e0', ground: '#d6e3f2' },
  ruins: { top: '#3d3c4c', horizon: '#a8a0a0', far: '#4b4540', ground: '#5f574f', ruins: true },
};
const GIANT_BANDS = [['#c9a27a', '#e0c49a', '#a57a55'], ['#7fa4c9', '#b8d2e8', '#56789e'], ['#b98fb0', '#e0c3d8', '#86607e']];
const HAZARD_COLORS = {
  air: '#9fe6b8', radiation: '#e8e36a', thermal: '#ff9f5a', weather: '#8fb8ff', void: '#5ad1e6', harrow: '#ff7a59',
};
// The shield's colour by load share: calm, working hard, overloaded.
const SHIELD_TONES = ['#5ad1e6', '#f2b54a', '#ff5a4a'];

// [x, width, height] in city units (the platform is 200 wide); drawn outside in.
const TOWERS = [[-82, 10, 18], [82, 10, 20], [-64, 13, 32], [64, 14, 30], [-43, 14, 50], [43, 12, 54],
  [-22, 13, 72], [22, 12, 76], [0, 16, 118]];
const CORE = TOWERS.length - 1; // the central spire, where everyone lives at the start
// Upgrade levels gained before each tower is restored, by tower; inner towers come back first.
const RESTORE_AT = [30, 26, 22, 18, 14, 10, 6, 3, 0];
const POPULATE_LEVELS = 3; // more levels after a restore until the tower is fully lit
const WINDOWS = TOWERS.flatMap(([x, w, h], t) => {
  const list = [];
  for (let y = 8; y < h - 6; y += 7) {
    for (const dx of [-w / 4, w / 4]) list.push({ x: x + dx, y, t, seed: hash(t * 131 + y * 7 + dx) });
  }
  return list;
});

function hash(n) {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

function rgb(color) {
  if (color.startsWith('rgb')) return color.match(/\d+/g).map(Number);
  const n = parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) {
  const [x, y] = [rgb(a), rgb(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`;
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const levelsGained = (s) => Object.entries(MODULES).reduce((n, [id, m]) => n + Math.max(0, s.modules[id] - m.start), 0);
const rand = (a, b) => a + Math.random() * (b - a);

// Which picture to draw for where the city is.
function sceneKind(ctx, planet) {
  if (ctx === 'hop') return 'cruise';
  if (ctx === 'fold') return 'fold';
  if (ctx === 'space') return 'drift';
  if (planet.corona) return 'corona';
  if (planet.belt) return 'belt';
  if (ctx === 'orbit') return planet.skim ? 'orbit' : 'worldOrbit';
  return SCENERY[planet.type] ? 'surface' : 'drift';
}

// The hazards that show as particles, by scene.
function sceneHazards(kind, planet) {
  if (kind === 'surface') return Object.fromEntries(HAZARD_KEYS.filter((h) => planet.hazards[h]).map((h) => [h, planet.hazards[h]]));
  if (kind === 'corona') return { radiation: 3, thermal: 3 };
  if (planet && (kind === 'orbit' || kind === 'worldOrbit' || kind === 'belt') && planet.hazards.radiation) {
    return { radiation: planet.hazards.radiation };
  }
  return {};
}

// Everything the drawing needs, read from the game once per frame. `hour` is the game time
// with the fraction of the current hour, so motion is smooth between ticks.
function readScene(s, hour) {
  const ctx = d.context(s);
  const system = d.currentSystem(s);
  const planet = d.currentPlanet(s);
  const last = s.lastHour;
  const unpaid = last?.unpaid ?? [];
  const kind = sceneKind(ctx, planet);
  const rating = d.effectiveRating(s);
  const share = s.shield.load / rating;
  const shieldUp = !unpaid.includes('shield');
  const over = last?.over ?? 0;
  // Overloaded, a share of the hazards gets through; with the shield down, all of it.
  const leak = !shieldUp ? 1 : over > 0 ? Math.min(0.8, 0.3 + over / rating) : 0;
  const target = s.travel?.kind === 'hop' ? system.planets[s.travel.to.planet] : null;
  const levels = levelsGained(s);
  return {
    kind,
    key: `${system.id}:${s.location.planet}:${ctx}`,
    systemId: system.id,
    star: system.star,
    planet,
    target,
    progress: s.travel
      ? tripProgress(s.travel.hoursLeft, s.travel.totalHours, hour - s.hour, unpaid.includes('drive') ? RATES.coastSpeed : 1)
      : 0,
    coasting: unpaid.includes('drive'),
    hazards: sceneHazards(kind, planet),
    guarded: () => Math.random() >= leak,
    shieldUp,
    share,
    overloaded: over > 0,
    ships: s.threat?.ships ?? 0,
    lit: clamp01(s.energy / d.capacity(s)),
    // Per tower: restored or worn, and how much of it is lived in (its share of lit windows).
    restored: RESTORE_AT.map((at) => levels >= at),
    lived: RESTORE_AT.map((at) => clamp01((levels - at + 1) / POPULATE_LEVELS) * clamp01(s.crew / d.crewNeed(s))),
    failing: unpaid.length > 0,
    teams: ctx === 'landed' ? d.teamsAssigned(s) : 0,
    hour,
    skyHour: kind === 'surface' ? d.localHour(planet, hour) : 12,
  };
}

// cyan -> amber from half load, amber -> red at full load.
function shieldTone(share) {
  if (share <= 0.5) return SHIELD_TONES[0];
  if (share <= 0.85) return mix(SHIELD_TONES[0], SHIELD_TONES[1], (share - 0.5) / 0.35);
  return mix(SHIELD_TONES[1], SHIELD_TONES[2], clamp01((share - 0.85) / 0.15));
}

export function createCityView(canvas, getState, getHour = () => getState().hour) {
  const g = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stars = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: rand(0.2, 1) }));
  const clouds = Array.from({ length: 5 }, () => ({ x: Math.random(), y: rand(0.08, 0.4), w: rand(0.12, 0.28) }));
  let particles = [];
  let ripples = [];
  let W = 0;
  let H = 0;
  let time = 0;
  let lastFrame = 0;
  let shield = 0;
  let sky = skyAt(12);
  let fade = 1;
  let flash = 0;
  let hit = 0;
  let sceneKey = '';
  let systemId = null;
  let restored = null; // last frame's restored towers, to make a newly restored one gleam
  const gleam = TOWERS.map(() => 0);

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = rect.width;
    H = rect.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  // ---- layout -------------------------------------------------------------
  const groundY = () => H * 0.8;
  function cityBox(sc) {
    const scale = Math.min(W / 200 * 0.42, H / 175 * 0.72);
    const flying = sc.kind !== 'surface';
    // Landed: a half dome over the city. Flying: a whole bubble around it.
    if (!flying) {
      const baseY = groundY() - 4;
      return { cx: W / 2, baseY, scale, domeY: baseY, rx: 120 * scale, ry: 165 * scale, full: false };
    }
    const baseY = H * 0.68 + Math.sin(time * 1.3) * 3;
    return { cx: W / 2, baseY, scale, domeY: baseY - 62 * scale, rx: 130 * scale, ry: 100 * scale, full: true };
  }

  // ---- backgrounds ----------------------------------------------------------
  function drawStars(alpha, speed = 0, streak = 0) {
    if (alpha <= 0.02) return;
    g.fillStyle = '#ffffff';
    g.strokeStyle = 'rgba(220,235,255,0.8)';
    for (const st of stars) {
      st.x = (st.x - speed * st.z * 0.016 + 1) % 1;
      const x = st.x * W;
      const y = st.y * H;
      g.globalAlpha = alpha * st.z;
      if (streak > 0) {
        g.lineWidth = st.z;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + streak * st.z, y);
        g.stroke();
      } else {
        g.fillRect(x, y, st.z * 1.4, st.z * 1.4);
      }
    }
    g.globalAlpha = 1;
  }

  function glow(x, y, r, color, alpha = 1) {
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, color);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = alpha;
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    g.globalAlpha = 1;
  }

  function drawSurface(sc) {
    const p = sc.planet;
    const look = SCENERY[p.type];
    const air = p.hazards.air;
    const hot = p.tempC > 60 ? clamp01((p.tempC - 60) / 120) : 0;
    const cold = p.tempC < -60 ? clamp01((-60 - p.tempC) / 120) : 0;
    let top = look.top;
    let horizon = look.horizon;
    if (air >= 3) [top, horizon] = ['#020309', '#141722'];
    else if (air === 2) horizon = mix(horizon, '#c9d36a', 0.45);
    if (hot) horizon = mix(horizon, '#ff8a3c', hot * 0.5);
    if (cold) horizon = mix(horizon, '#bcd8ff', cold * 0.4);
    // Dawn and dusk: a warm horizon and a violet sky while the sun is low.
    if (air < 3 && sky.twilight > 0) {
      horizon = mix(horizon, '#ff9a5a', 0.6 * sky.twilight);
      top = mix(top, '#3b2f5c', 0.35 * sky.twilight);
    }
    const gy = groundY();
    const skyFill = g.createLinearGradient(0, 0, 0, gy);
    skyFill.addColorStop(0, top);
    skyFill.addColorStop(1, horizon);
    g.fillStyle = skyFill;
    g.fillRect(0, 0, W, gy);
    // Night falls with the game clock; airless skies always show the stars.
    drawStars(air >= 3 ? 0.9 : 1 - sky.daylight);
    if (air < 3 && sky.twilight > 0) {
      // Sunrise and sunset light up the horizon on the sun's side.
      glow(W * (0.15 + 0.7 * Math.min(1, Math.max(0, sky.arc))), gy, W * 0.45, '#ffa060', 0.55 * sky.twilight);
    }
    if (sky.elevation > -0.2) {
      // The sun crosses the sky on an arc from sunrise (left) to sunset (right).
      const sx = W * (0.15 + 0.7 * sky.arc);
      const sy = gy - sky.elevation * gy * 0.8;
      glow(sx, sy, 40, sc.star.color, 0.9 * Math.max(sky.daylight, sky.twilight * 0.6));
      g.fillStyle = sc.star.color;
      g.beginPath();
      g.arc(sx, sy, 6, 0, Math.PI * 2);
      g.fill();
    }
    if (air < 3) {
      g.fillStyle = 'rgba(255,255,255,0.18)';
      for (const c of clouds) {
        c.x = (c.x + 0.0004 * (1 + p.hazards.weather)) % 1.3;
        const x = c.x * W * 1.3 - W * 0.15;
        g.beginPath();
        g.ellipse(x, c.y * gy, c.w * W, 6, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    // Far hills, with broken pillars on a ruined world.
    g.fillStyle = look.far;
    g.beginPath();
    g.moveTo(0, gy);
    for (let x = 0; x <= W; x += 8) {
      g.lineTo(x, gy - 10 - 8 * Math.sin(x * 0.03 + p.orbit * 5) - 6 * Math.sin(x * 0.011 + 2));
    }
    g.lineTo(W, gy);
    g.fill();
    if (look.ruins) {
      for (let i = 0; i < 6; i++) {
        const x = W * (0.06 + i * 0.17);
        g.fillRect(x, gy - 22 - (i % 3) * 7, 4, 22 + (i % 3) * 7);
      }
    }
    g.fillStyle = look.ground;
    g.fillRect(0, gy, W, H - gy);
    if (look.water) {
      g.strokeStyle = 'rgba(200,230,255,0.25)';
      g.lineWidth = 1;
      for (let row = 0; row < 4; row++) {
        g.beginPath();
        const y = gy + 6 + row * 9;
        for (let x = 0; x <= W; x += 6) g.lineTo(x, y + Math.sin(x * 0.08 + time * 1.5 + row) * 1.5);
        g.stroke();
      }
    }
    // Darkness after sunset.
    g.fillStyle = `rgba(4,6,16,${0.55 * (1 - sky.daylight)})`;
    g.fillRect(0, 0, W, H);
  }

  function drawOrbit(sc) {
    g.fillStyle = '#03050b';
    g.fillRect(0, 0, W, H);
    drawStars(0.9, 0.05);
    glow(W * 0.1, H * 0.15, 60, sc.star.color, 0.5);
    const look = sc.kind === 'worldOrbit' ? SCENERY[sc.planet.type] : null;
    const bands = look ? [look.ground, look.far, look.ground, look.horizon] : GIANT_BANDS[sc.systemId % GIANT_BANDS.length];
    const r = H * 1.3;
    const cy = H * 0.8 + r * 0.82;
    g.save();
    g.beginPath();
    g.arc(W / 2, cy, r, 0, Math.PI * 2);
    g.clip();
    const top = cy - r;
    for (let i = 0; i < 14; i++) {
      g.fillStyle = bands[i % bands.length];
      const y = top + i * 9 + Math.sin(time * 0.3 + i) * 2;
      g.fillRect(0, y, W, 10);
    }
    g.restore();
    glow(W / 2, top, W * 0.7, look && sc.planet.hazards.air < 3 ? 'rgba(150,200,255,0.3)' : 'rgba(255,255,255,0.12)');
  }

  // Fold space: light pours past and the tunnel brightens toward the middle of the trip.
  function drawFold(sc) {
    const peak = Math.sin(Math.PI * clamp01(sc.progress));
    g.fillStyle = mix('#05030f', '#1a0f3a', peak);
    g.fillRect(0, 0, W, H);
    drawStars(0.9, reduced ? 0 : 6, reduced ? 0 : 40);
    glow(W / 2, H * 0.45, W * (0.35 + 0.25 * peak), 'rgba(150,120,255,0.5)', 0.4 + 0.4 * peak + 0.1 * Math.sin(time * 3));
  }

  // A sun dive: the star fills the sky.
  function drawCorona(sc) {
    g.fillStyle = '#140604';
    g.fillRect(0, 0, W, H);
    const r = H * 1.4;
    const cx = -r * 0.45;
    const cy = H * 0.5;
    glow(cx, cy, r * 1.25, sc.star.color, 0.9);
    g.fillStyle = mix(sc.star.color, '#ffffff', 0.35);
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    for (let i = 0; i < 5; i++) {
      // Slow flares licking off the limb.
      const a = -0.6 + i * 0.3 + 0.05 * Math.sin(time * 0.7 + i);
      glow(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 30 + 10 * Math.sin(time + i * 2), '#ffd27a', 0.6);
    }
  }

  // An asteroid belt: slow rocks at several depths.
  function drawBelt(sc) {
    drawDrift(sc);
    for (let i = 0; i < 26; i++) {
      const depth = 0.3 + hash(i * 3.1) * 0.7;
      const x = ((hash(i * 7.7) - time * 0.004 * depth) % 1 + 1) % 1 * (W + 60) - 30;
      const y = H * (0.15 + 0.75 * hash(i * 1.9));
      g.fillStyle = mix('#2a2622', '#7a6e62', depth);
      g.beginPath();
      g.ellipse(x, y, 3 + 9 * depth * hash(i), 2 + 6 * depth * hash(i + 1), hash(i) * 3, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Harrow raiders hang off to the sides.
  function drawRaiders(sc) {
    for (let i = 0; i < Math.min(sc.ships, 6); i++) {
      const left = i % 2 === 0;
      const x = left ? W * (0.08 + 0.03 * i) : W * (0.92 - 0.03 * i);
      const y = H * (0.18 + 0.08 * i) + Math.sin(time * 1.5 + i) * 4;
      g.fillStyle = '#c8503a';
      g.beginPath();
      g.moveTo(x + (left ? 9 : -9), y);
      g.lineTo(x - (left ? 6 : -6), y - 5);
      g.lineTo(x - (left ? 3 : -3), y);
      g.lineTo(x - (left ? 6 : -6), y + 5);
      g.closePath();
      g.fill();
      glow(x, y, 10, 'rgba(255,90,60,0.6)', 0.5);
    }
  }

  function drawCruise(sc) {
    g.fillStyle = '#03050b';
    g.fillRect(0, 0, W, H);
    const speed = sc.coasting ? 0.4 : 2;
    drawStars(0.9, reduced ? 0 : speed, reduced ? 0 : speed * 6);
    if (sc.target?.belt) {
      // Rocks thicken as the city closes in on a belt.
      for (let i = 0; i < Math.round(30 * sc.progress); i++) {
        const depth = 0.3 + hash(i * 3.1) * 0.7;
        const x = W * (1 - 0.6 * sc.progress * hash(i * 5.3)) + ((-time * 30 * depth) % 40);
        const y = H * (0.1 + 0.8 * hash(i * 1.9));
        g.fillStyle = mix('#2a2622', '#7a6e62', depth);
        g.beginPath();
        g.ellipse(x, y, 2 + 7 * depth * hash(i), 1.5 + 5 * depth * hash(i + 1), hash(i) * 3, 0, Math.PI * 2);
        g.fill();
      }
    } else if (sc.target?.corona) {
      // The star grows until it fills the sky.
      const r = 8 + 90 * sc.progress ** 2;
      glow(W * 0.9, H * 0.3, r * 2.2, sc.star.color, 0.4 + 0.5 * sc.progress);
      g.fillStyle = mix(sc.star.color, '#ffffff', 0.35);
      g.beginPath();
      g.arc(W * 0.9, H * 0.3, r, 0, Math.PI * 2);
      g.fill();
    } else if (sc.target) {
      // The destination swells on the right as the city closes in.
      const look = SCENERY[sc.target.type];
      const color = look?.ground ?? GIANT_BANDS[sc.systemId % GIANT_BANDS.length][0];
      const r = 6 + 34 * sc.progress;
      g.fillStyle = color;
      g.beginPath();
      g.arc(W * 0.88, H * 0.25, r, 0, Math.PI * 2);
      g.fill();
      glow(W * 0.88, H * 0.25, r * 1.6, 'rgba(180,210,255,0.25)');
    }
  }

  function drawDrift(sc) {
    g.fillStyle = '#03050b';
    g.fillRect(0, 0, W, H);
    drawStars(0.9, 0.08);
    glow(W * 0.12, H * 0.2, 70, sc.star.color, 0.7);
    g.fillStyle = sc.star.color;
    g.beginPath();
    g.arc(W * 0.12, H * 0.2, 4, 0, Math.PI * 2);
    g.fill();
  }

  // ---- the city -------------------------------------------------------------
  function drawCity(sc, box) {
    const { cx, baseY, scale } = box;
    g.save();
    g.translate(cx, baseY);
    g.scale(scale, scale);
    if (sc.kind === 'cruise' && !sc.coasting) glow(-100, -4, 40, 'rgba(120,200,255,0.9)', 0.8);
    if (sc.kind !== 'surface') glow(0, 10, 80, 'rgba(90,209,230,0.5)', 0.35);
    // Platform.
    g.fillStyle = '#26324d';
    g.beginPath();
    g.ellipse(0, 0, 100, 12, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#3a4a6c';
    g.beginPath();
    g.ellipse(0, -3, 96, 8, 0, 0, Math.PI * 2);
    g.fill();
    // Towers: restored ones gleam; worn ones are dark, their tops broken off.
    TOWERS.forEach(([x, w, h], i) => {
      const fresh = sc.restored[i];
      const grd = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
      grd.addColorStop(0, fresh ? '#8ea2c4' : '#4a4e58');
      grd.addColorStop(1, fresh ? '#3f5072' : '#23262e');
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(x - w / 2, -3);
      if (fresh) {
        g.lineTo(x - w / 2, -h);
        g.lineTo(x, -h - (i === CORE ? 26 : 5));
        g.lineTo(x + w / 2, -h);
      } else {
        g.lineTo(x - w / 2, -h * 0.78);
        g.lineTo(x - w / 6, -h * 0.86);
        g.lineTo(x + w / 8, -h * 0.74);
        g.lineTo(x + w / 2, -h * 0.82);
      }
      g.lineTo(x + w / 2, -3);
      g.fill();
      if (gleam[i] > 0) glow(x, -h / 2, h * 0.8, 'rgba(200,235,255,1)', gleam[i] * 0.7);
    });
    // Windows: the share each tower is lived in, dimmed when the Heartstone runs low.
    const lit = 0.25 + 0.75 * sc.lit;
    for (const win of WINDOWS) {
      const share = sc.lived[win.t] * lit;
      if (win.seed > share) continue;
      const flicker = sc.failing && hash(win.seed * 99 + Math.floor(time * 4)) < 0.35;
      g.fillStyle = flicker ? '#3a3f55' : win.seed > share - 0.08 ? '#c9b77a' : '#ffe9a8';
      g.fillRect(win.x - 1, -3 - win.y - 2, 2, 2.4);
    }
    if (shield < 0.99) drawEnvelope(sc, 1 - shield);
    // Beacon on the spire.
    const pulse = 0.5 + 0.5 * Math.sin(time * 3);
    glow(0, -146, 10 + pulse * 6, sc.failing ? 'rgba(255,90,90,1)' : 'rgba(90,209,230,1)', 0.9);
    g.restore();
    if (hit > 0) glow(cx, baseY - 40 * scale, 80 * scale, 'rgba(255,70,50,0.9)', hit * 0.6);
  }

  // With the shield dark, an emergency field holds only the air: a thin skin around each
  // tower, letting everything else through. Alarm lights pulse along the platform.
  function drawEnvelope(sc, k) {
    const shimmer = 0.5 + 0.5 * Math.sin(time * 5);
    g.strokeStyle = `rgba(170,225,255,${(0.45 + 0.3 * shimmer) * k})`;
    g.fillStyle = `rgba(170,225,255,${0.08 * k})`;
    g.lineWidth = 2;
    TOWERS.forEach(([x, w, h], i) => {
      const top = sc.restored[i] ? -h - (i === CORE ? 26 : 5) - 4 : -h * 0.86 - 4;
      g.beginPath();
      g.moveTo(x - w / 2 - 3, -2);
      g.lineTo(x - w / 2 - 3, sc.restored[i] ? -h - 2 : -h * 0.8);
      g.lineTo(x, top);
      g.lineTo(x + w / 2 + 3, sc.restored[i] ? -h - 2 : -h * 0.8);
      g.lineTo(x + w / 2 + 3, -2);
      g.fill();
      g.stroke();
    });
    g.beginPath();
    g.ellipse(0, -3, 99, 10, 0, Math.PI, Math.PI * 2);
    g.stroke();
    const alarm = Math.sin(time * 6) > 0 ? 1 : 0.2;
    for (const x of [-90, -45, 0, 45, 90]) glow(x, 2, 6, 'rgba(255,60,50,1)', alarm * k);
  }

  function drawDrones(sc, box) {
    if (!sc.teams || sc.kind !== 'surface') return;
    g.fillStyle = '#e8f4ff';
    for (let i = 0; i < sc.teams; i++) {
      const side = i % 2 ? 1 : -1;
      const t = (time * 0.12 + i * 0.37) % 1;
      const p = 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
      const x = box.cx + side * (box.rx * 0.5 + p * (W * 0.42 - box.rx * 0.5) * (0.6 + 0.4 * ((i * 0.618) % 1)));
      const y = box.baseY - 10 - Math.sin(p * Math.PI) * 14 + p * 6;
      g.fillRect(x - 1, y - 1, 2.5, 2.5);
    }
  }

  function drawShield(sc, box) {
    if (shield <= 0.01) return;
    const e = 1 - (1 - shield) ** 3;
    const rx = box.rx * (0.75 + 0.25 * e);
    const ry = box.ry * e;
    const [r, gg, b] = rgb(shieldTone(sc.share));
    // Overloaded, the shield stutters.
    const flicker = sc.overloaded ? 0.55 + 0.45 * Math.abs(Math.sin(time * 23) * Math.sin(time * 7)) : 1;
    g.globalAlpha = flicker;
    g.save();
    g.beginPath();
    if (box.full) g.ellipse(box.cx, box.domeY, rx, ry, 0, 0, Math.PI * 2);
    else g.ellipse(box.cx, box.domeY, rx, ry, 0, Math.PI, Math.PI * 2);
    const grd = g.createRadialGradient(box.cx, box.domeY, 0, box.cx, box.domeY, Math.max(rx, ry));
    grd.addColorStop(0, `rgba(${r},${gg},${b},0.02)`);
    grd.addColorStop(0.85, `rgba(${r},${gg},${b},${0.10 * shield})`);
    grd.addColorStop(1, `rgba(${r},${gg},${b},${0.28 * shield})`);
    g.fillStyle = grd;
    g.fill();
    g.strokeStyle = `rgba(${r},${gg},${b},${(0.45 + 0.15 * Math.sin(time * 2)) * shield})`;
    g.lineWidth = 1.2;
    g.stroke();
    g.restore();
    g.globalAlpha = 1;
  }

  // ---- hazards ----------------------------------------------------------------
  function spawn(sc, box, dt) {
    const add = (rate, make) => {
      let n = rate * dt;
      while (n > 0 && particles.length < MAX_PARTICLES) {
        if (n >= 1 || Math.random() < n) particles.push(make());
        n -= 1;
      }
    };
    const hz = sc.hazards;
    if (hz.weather) {
      add(18 * hz.weather, () => ({ h: 'weather', kind: 'rain', x: rand(-W * 0.2, W), y: -5, vx: 40 + 30 * hz.weather, vy: 260, size: 6 + 2 * hz.weather }));
      if (hz.weather >= 2 && Math.random() < 0.15 * hz.weather * dt) {
        particles.push({ h: 'weather', kind: 'bolt', x: W / 2 + rand(-W * 0.3, W * 0.3), y: -5, vx: 0, vy: 900, size: 3 });
      }
    }
    if (hz.radiation) {
      add(3 * hz.radiation, () => {
        const a = rand(-0.3, 0.3);
        return { h: 'radiation', kind: 'spark', x: rand(0, W * 0.3), y: rand(0, H * 0.2), vx: 120 * Math.cos(a), vy: 70 + 40 * Math.sin(a), size: 2 };
      });
    }
    if (hz.thermal && sc.kind === 'corona') {
      add(6, () => ({ h: 'thermal', kind: 'ember', x: rand(0, W * 0.15), y: rand(H * 0.1, H * 0.9), vx: rand(60, 110), vy: rand(-20, 20), size: 2 }));
    }
    if (hz.thermal && sc.kind === 'surface') {
      const cold = sc.planet.tempC < 0;
      add(5 * hz.thermal, () => (cold
        ? { h: 'thermal', kind: 'snow', x: rand(0, W), y: -4, vx: rand(-10, 10), vy: 30 + 10 * hz.thermal, size: 1.6 }
        : ember(box, hz.thermal)));
    }
    if (hz.air && hz.air < 3) {
      add(1.5 * hz.air, () => ({ h: 'air', kind: 'haze', x: -20, y: rand(H * 0.25, H * 0.75), vx: 25, vy: rand(-4, 4), size: rand(8, 16) }));
    }
    if (sc.ships) {
      add(1.2 * sc.ships, () => {
        const left = Math.random() < 0.5;
        const x = left ? W * 0.12 : W * 0.88;
        const y = H * rand(0.2, 0.5);
        const [tx, ty] = [box.cx + rand(-20, 20), box.domeY + rand(-10, 30)];
        const k = 320 / Math.hypot(tx - x, ty - y);
        return { h: 'harrow', kind: 'shot', x, y, vx: (tx - x) * k, vy: (ty - y) * k, size: 2 };
      });
    }
    if (sc.kind === 'fold') {
      add(4, () => ({ h: 'void', kind: 'rock', x: W + 5, y: rand(H * 0.1, H * 0.9), vx: -rand(300, 500), vy: rand(-10, 10), size: 1.5 }));
    }
    if (sc.kind === 'cruise' || sc.kind === 'drift' || sc.kind === 'belt') {
      add({ cruise: 1.6, drift: 0.6, belt: 3 }[sc.kind], () => ({ h: 'void', kind: 'rock', x: W + 5, y: rand(H * 0.2, H * 0.9), vx: -(140 + Math.random() * 80), vy: rand(-15, 15), size: 1.8 }));
    }
  }

  // Embers rise from the ground beside the dome and drift in toward the city.
  function ember(box, sev) {
    const left = Math.random() < 0.5;
    const x = left ? rand(0, box.cx - box.rx) : rand(box.cx + box.rx, W);
    return { h: 'thermal', kind: 'ember', x, y: groundY(), vx: (left ? 1 : -1) * rand(10, 30), vy: -(25 + 10 * sev), size: 1.6 };
  }

  function inside(box, x, y, k = 1) {
    const ry = box.ry * k;
    const dy = y - box.domeY;
    if (!box.full && dy > 0) return false;
    return ((x - box.cx) / (box.rx * k)) ** 2 + (dy / ry) ** 2 < 1;
  }

  function stepParticles(sc, box, dt) {
    const up = shield > 0.6;
    const next = [];
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < -40 || p.x > W + 40 || p.y < -20 || p.y > H + 10) continue;
      if (p.kind !== 'haze' && p.kind !== 'ember' && sc.kind === 'surface' && p.y > groundY()) continue;
      if (p.deflected) {
        next.push(p);
        continue;
      }
      const blocked = up && sc.guarded(p.h);
      if (blocked && inside(box, p.x, p.y)) {
        if (p.kind !== 'rain' || Math.random() < 0.12) ripples.push({ x: p.x, y: p.y, t: 0, color: HAZARD_COLORS[p.h], big: p.kind === 'bolt' });
        if (p.kind === 'haze') {
          p.deflected = true; // the haze slides up and over the dome
          p.vy = -30;
          p.vx *= 0.6;
          next.push(p);
        }
        continue;
      }
      if (!blocked && p.kind !== 'haze' && inside(box, p.x, p.y, 0.55)) {
        hit = Math.min(1, hit + (p.kind === 'bolt' ? 1 : 0.25));
        ripples.push({ x: p.x, y: p.y, t: 0, color: '#ff6b4a', big: p.kind === 'bolt' });
        continue;
      }
      next.push(p);
    }
    particles = next;
  }

  function drawParticles() {
    for (const p of particles) {
      const color = HAZARD_COLORS[p.h];
      switch (p.kind) {
        case 'rain':
          g.strokeStyle = 'rgba(190,215,255,0.55)';
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(p.x, p.y);
          g.lineTo(p.x - p.vx * 0.025, p.y - p.size);
          g.stroke();
          break;
        case 'bolt': {
          g.strokeStyle = '#f4f8ff';
          g.lineWidth = 2;
          g.beginPath();
          let x = p.x;
          g.moveTo(x, 0);
          for (let y = 0; y < p.y; y += 12) {
            x += rand(-8, 8);
            g.lineTo(x, y);
          }
          g.stroke();
          break;
        }
        case 'haze':
          g.fillStyle = 'rgba(190,220,120,0.10)';
          g.beginPath();
          g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          g.fill();
          break;
        case 'shot':
          g.strokeStyle = color;
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(p.x, p.y);
          g.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
          g.stroke();
          break;
        case 'snow':
          g.fillStyle = 'rgba(240,248,255,0.85)';
          g.fillRect(p.x, p.y, p.size, p.size);
          break;
        default:
          g.fillStyle = color;
          g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    const left = [];
    for (const r of ripples) {
      r.t += 1 / 30;
      const life = r.big ? 0.6 : 0.4;
      if (r.t > life) continue;
      const k = r.t / life;
      g.strokeStyle = r.color;
      g.globalAlpha = 1 - k;
      g.lineWidth = r.big ? 2 : 1.2;
      g.beginPath();
      g.arc(r.x, r.y, (r.big ? 16 : 7) * k + 1, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
      left.push(r);
    }
    ripples = left;
  }

  // ---- frame ------------------------------------------------------------------
  function frame(now) {
    requestAnimationFrame(frame);
    if (now - lastFrame < FRAME_MS || !W || !H) return;
    const dt = Math.min(0.1, (now - lastFrame) / 1000) * (reduced ? 0.3 : 1);
    lastFrame = now;
    time += dt;
    const sc = readScene(getState(), getHour());
    sky = skyAt(sc.skyHour);
    if (sc.key !== sceneKey) {
      // A new place: fade in (not on page load), flash after a fold, and start
      // with the shield already where it belongs.
      if (systemId !== null && sc.systemId !== systemId) flash = 1;
      fade = sceneKey ? 1 : 0;
      sceneKey = sc.key;
      systemId = sc.systemId;
      particles = [];
      shield = sc.shieldUp ? 1 : 0;
    }
    shield += Math.sign((sc.shieldUp ? 1 : 0) - shield) * Math.min(Math.abs((sc.shieldUp ? 1 : 0) - shield), SHIELD_SPEED * dt);
    hit = Math.max(0, hit - dt * 1.5);
    sc.restored.forEach((now, i) => {
      if (restored && now && !restored[i]) gleam[i] = 1;
      gleam[i] = Math.max(0, gleam[i] - dt * 0.5);
    });
    restored = sc.restored;

    const box = cityBox(sc);
    if (sc.kind === 'surface') drawSurface(sc);
    else if (sc.kind === 'orbit' || sc.kind === 'worldOrbit') drawOrbit(sc);
    else if (sc.kind === 'cruise') drawCruise(sc);
    else if (sc.kind === 'fold') drawFold(sc);
    else if (sc.kind === 'corona') drawCorona(sc);
    else if (sc.kind === 'belt') drawBelt(sc);
    else drawDrift(sc);
    if (sc.ships) drawRaiders(sc);
    spawn(sc, box, dt);
    stepParticles(sc, box, dt);
    drawDrones(sc, box);
    drawCity(sc, box);
    drawShield(sc, box);
    drawParticles();

    if (fade > 0) {
      g.fillStyle = `rgba(3,5,11,${fade})`;
      g.fillRect(0, 0, W, H);
      fade = Math.max(0, fade - dt * 1.6);
    }
    if (flash > 0) {
      // A fold: light streaks toward the middle, then a white flash fading out.
      g.strokeStyle = `rgba(200,235,255,${flash})`;
      g.lineWidth = 1.5;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2 + time;
        const r1 = (1 - flash) * W * 0.6;
        g.beginPath();
        g.moveTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1);
        g.lineTo(W / 2 + Math.cos(a) * (r1 + 40), H / 2 + Math.sin(a) * (r1 + 40));
        g.stroke();
      }
      g.fillStyle = `rgba(235,245,255,${flash * 0.7})`;
      g.fillRect(0, 0, W, H);
      flash = Math.max(0, flash - dt * 0.9);
    }
  }
  requestAnimationFrame(frame);
}
