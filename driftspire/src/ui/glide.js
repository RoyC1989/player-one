// Smooth numbers between ticks. Elements with data-glide="<format>" and data-to="<value>" slide
// from the last value to the new one over one tick, instead of jumping when the tick lands.
// render() writes the final text; the next animation frame (before the paint) replaces it
// with the in-between value, so nothing flickers.
import { glideValue } from './timing.js';

// Elements with data-live="<format>" instead show live[format](now()) every frame: the clock.
export function createGlider(root, formats, glideMs, live = {}, now = () => 0) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const runs = new WeakMap(); // element -> { from, to, start }

  function frame() {
    requestAnimationFrame(frame);
    const time = performance.now(); // the same clock as the game's ticks
    for (const el of root.querySelectorAll('[data-live]')) {
      const text = live[el.dataset.live]?.(now());
      if (text !== undefined && el.textContent !== text) el.textContent = text;
    }
    for (const el of root.querySelectorAll('[data-glide]')) {
      const format = formats[el.dataset.glide];
      const to = Number(el.dataset.to);
      if (!format || !Number.isFinite(to)) continue;
      let run = runs.get(el);
      if (!run || reduced) {
        runs.set(el, { from: to, to, start: time });
        continue;
      }
      const ms = glideMs();
      if (run.to !== to) {
        // Start from where the number is now, so a glide cut short never jumps back.
        const shown = glideValue(run.from, run.to, ms > 0 ? (time - run.start) / ms : 1);
        run = { from: shown, to, start: time };
        runs.set(el, run);
      }
      const text = format(glideValue(run.from, run.to, ms > 0 ? (time - run.start) / ms : 1));
      if (el.textContent !== text) el.textContent = text;
    }
  }
  requestAnimationFrame(frame);
}
