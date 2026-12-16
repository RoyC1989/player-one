// Background parallax: each layer with a data-depth moves by that depth as the page
// scrolls, and a little with the mouse. Far layers have a small depth and move least.

export const POINTER_PX = 120; // a depth of .16 moves about 10 px from the middle to the edge

// scroll: pixels scrolled; mx, my: pointer position from -0.5 to 0.5 (0 is the middle).
export function layerOffset(depth, { scroll = 0, mx = 0, my = 0 } = {}) {
  return {
    x: -mx * depth * POINTER_PX,
    y: -scroll * depth - my * depth * POINTER_PX,
  };
}

export function startParallax(win = window) {
  if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layers = [...win.document.querySelectorAll('[data-depth]')].map((el) => [el, Number(el.dataset.depth)]);
  const input = { scroll: win.scrollY, mx: 0, my: 0 };
  let frame = 0;
  const apply = () => {
    frame = 0;
    for (const [el, depth] of layers) {
      const { x, y } = layerOffset(depth, input);
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
  };
  const request = () => { if (!frame) frame = win.requestAnimationFrame(apply); };
  win.addEventListener('scroll', () => { input.scroll = win.scrollY; request(); }, { passive: true });
  if (win.matchMedia('(pointer: fine)').matches) {
    win.addEventListener('pointermove', (e) => {
      input.mx = e.clientX / win.innerWidth - 0.5;
      input.my = e.clientY / win.innerHeight - 0.5;
      request();
    }, { passive: true });
  }
  apply();
}
