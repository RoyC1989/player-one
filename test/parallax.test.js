import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layerOffset } from '../src/parallax.js';

test('given the pointer in the middle and no scroll, when a layer is placed, then it does not move', () => {
  assert.deepEqual(layerOffset(0.16), { x: -0, y: -0 });
});

test('given a scrolled page, when two layers are placed, then the far one moves less', () => {
  const far = layerOffset(0.03, { scroll: 500 });
  const near = layerOffset(0.16, { scroll: 500 });
  assert.ok(Math.abs(far.y) < Math.abs(near.y));
});

test('given a scrolled page, when a layer is placed, then it moves up, slower than the page', () => {
  const { y } = layerOffset(0.16, { scroll: 500 });
  assert.ok(y < 0 && y > -500);
});

test('given the pointer moves right, when a layer is placed, then the layer shifts left', () => {
  assert.ok(layerOffset(0.16, { mx: 0.5 }).x < 0);
});
