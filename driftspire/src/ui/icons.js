// Simple line icons (24x24, stroke = currentColor), one per module.
const PATHS = {
  reactor: '<circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="9" ry="3.5"/><ellipse cx="12" cy="12" rx="9" ry="3.5" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.5" transform="rotate(120 12 12)"/>',
  battery: '<rect x="4" y="7" width="15" height="10" rx="2"/><path d="M21 10v4M8 10v4M11.5 10v4M15 10v4"/>',
  fold: '<path d="M12 12c0-2 2-3 3.5-2s1.5 4-1 5.5-6.5 1-7.5-2.5S8 5 12 4.5s8.5 2.5 8.5 7.5"/>',
  drill: '<path d="M4 20l6-6M9 9l6 6M10 8l6-4 4 4-4 6M14 10l-4 4"/>',
  drone: '<rect x="9" y="10" width="6" height="5" rx="1"/><path d="M9 11L5 8M15 11l4-3M9 14l-4 3M15 14l4 3"/><circle cx="5" cy="8" r="1.8"/><circle cx="19" cy="8" r="1.8"/><circle cx="5" cy="17" r="1.8"/><circle cx="19" cy="17" r="1.8"/>',
  crate: '<path d="M3 8l9-4 9 4v9l-9 4-9-4z"/><path d="M3 8l9 4 9-4M12 12v9"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.5 7.5-8 9-4.5-1.5-8-4.5-8-9V6z"/>',
  hull: '<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  leaf: '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19l8-8"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  drop: '<path d="M12 3c3 4.5 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-6.5 6-11z"/><path d="M9.5 15a2.5 2.5 0 0 0 2.5 2.5"/>',
  radar: '<path d="M12 12l6-6"/><circle cx="12" cy="12" r="1.5"/><path d="M5.6 18.4a9 9 0 1 1 12.8 0M8.5 15.5a5 5 0 1 1 7 0"/>',
};

export function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${PATHS[name] ?? ''}</svg>`;
}
