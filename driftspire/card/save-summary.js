// For the Player One hub: where the player left off, from this browser's save.
// Imports the game's own SAVE_VERSION, so an old save that the game would discard shows nothing.
import { SAVE_VERSION, SAVE_KEY } from '../src/engine/sim.js';
import { dayOf } from '../src/engine/derive.js';

export function summary(storage) {
  try {
    const save = JSON.parse(storage.getItem(SAVE_KEY) ?? 'null');
    if (save?.version !== SAVE_VERSION || save.status !== 'playing') return null;
    const systems = save.stats.systemsVisited;
    return `day ${dayOf(save.hour)}, ${systems} ${systems === 1 ? 'system' : 'systems'}`;
  } catch {
    return null;
  }
}
