// Game cards: turns a game's card.json (see README, "Adding a game") into HTML.
// Pure functions, so they can be tested without a browser.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ID = /^[a-z0-9][a-z0-9-]*$/;
const ART = /^[\w.-]+\.(svg|png|webp|jpg)$/;

export const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

export const isValidId = (id) => typeof id === 'string' && ID.test(id);

// The fields every card needs; the rest are optional.
export function isValidCard(card) {
  return Boolean(card) && typeof card.title === 'string' && typeof card.pitch === 'string'
    && typeof card.art === 'string' && ART.test(card.art);
}

// '2026-12-16' -> '16 Dec 2026' (the same everywhere, whatever the browser's language).
export function formatDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!match) return null;
  const [, year, month, day] = match;
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
}

const PLAY_ICON = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5v11l9.5-5.5z" fill="currentColor"/></svg>';

// `summary` is what the game's save-summary.js made of the save in this browser, or null.
export function cardHtml({ id, card, summary = null }) {
  const updated = formatDate(card.updated);
  const facts = [card.fact, updated && `Updated ${updated}`].filter(Boolean);
  const label = summary ? card.continue ?? 'Continue' : card.play ?? 'Play';
  return `<article class="game">
      <img class="art" src="${id}/card/${card.art}" alt="${escapeHtml(card.artAlt ?? '')}" width="640" height="360" loading="lazy">
      <div class="body">
        <div class="title"><h3>${escapeHtml(card.title)}</h3>${card.status ? `<span class="chip">${escapeHtml(card.status)}</span>` : ''}</div>
        <p class="pitch">${escapeHtml(card.pitch)}</p>
        ${facts.length ? `<ul class="facts">${facts.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>` : ''}
        <div class="actions">
          <a class="play" href="${id}/">${PLAY_ICON}${escapeHtml(label)}</a>
          ${summary ? `<span class="save">Your save: ${escapeHtml(summary)}</span>` : ''}
        </div>
      </div>
    </article>`;
}

export const NEXT_SLOT = `<div class="next"><strong>The next game</strong><span>Still on the drawing board.</span></div>`;

export function gamesHtml(games) {
  return games.map(cardHtml).join('') + NEXT_SLOT;
}
