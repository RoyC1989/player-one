// Loads the cards of the games listed in games.json and starts the background parallax.
import { gamesHtml, isValidCard, isValidId } from './cards.js';
import { startParallax } from './parallax.js';

// A game's own save-summary.js turns its save in this browser into a short line, e.g. "day 12, 3 systems".
async function readSave(id, card) {
  if (!card.saveSummary) return null;
  try {
    const { summary } = await import(new URL(`../${id}/card/save-summary.js`, import.meta.url));
    const text = summary(localStorage);
    return typeof text === 'string' && text ? text : null;
  } catch {
    return null; // no save, private mode, or an old save the game no longer reads
  }
}

async function loadGame(id) {
  if (!isValidId(id)) return null;
  try {
    const response = await fetch(`${id}/card/card.json`);
    if (!response.ok) return null;
    const card = await response.json();
    if (!isValidCard(card)) return null;
    return { id, card, summary: await readSave(id, card) };
  } catch {
    return null; // a game that isn't deployed (yet) is simply left out
  }
}

async function showGames() {
  const list = document.querySelector('#game-list');
  try {
    const ids = await (await fetch('games.json')).json();
    const games = (await Promise.all(ids.map(loadGame))).filter(Boolean);
    list.innerHTML = gamesHtml(games);
  } catch {
    // Keep the page as it is: the next-game slot is already there.
  }
}

startParallax();
showGames();
