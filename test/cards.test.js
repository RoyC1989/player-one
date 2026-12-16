import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardHtml, formatDate, isValidCard, isValidId, gamesHtml, NEXT_SLOT } from '../src/cards.js';

const card = { title: 'Driftspire', pitch: 'A city drifting home.', art: 'art.svg', play: 'Play', continue: 'Continue voyage' };

test('given an ISO date, when formatted, then it reads day, short month, year', () => {
  assert.equal(formatDate('2026-12-16'), '16 Dec 2026');
});

test('given no date, when formatted, then there is none to show', () => {
  assert.equal(formatDate(undefined), null);
});

test('given a card without art, when checked, then it is rejected', () => {
  assert.equal(isValidCard({ title: 'X', pitch: 'Y' }), false);
});

test('given art with a path in its name, when checked, then it is rejected', () => {
  assert.equal(isValidCard({ ...card, art: '../evil.svg' }), false);
});

test('given a folder name with a slash, when checked, then it is not a game id', () => {
  assert.equal(isValidId('../x'), false);
});

test('given no save, when a card is drawn, then its button says Play', () => {
  assert.match(cardHtml({ id: 'driftspire', card }), />Play</);
});

test('given a save, when a card is drawn, then its button continues and shows the save', () => {
  const html = cardHtml({ id: 'driftspire', card, summary: 'day 12, 3 systems' });
  assert.ok(html.includes('Continue voyage') && html.includes('Your save: day 12, 3 systems'));
});

test('given markup in a card text, when drawn, then it is shown as text', () => {
  const html = cardHtml({ id: 'x', card: { ...card, pitch: '<img src=x onerror=alert(1)>' } });
  assert.ok(!html.includes('<img src=x'));
});

test('given a card, when drawn, then Play opens the game folder', () => {
  assert.match(cardHtml({ id: 'driftspire', card }), /href="driftspire\/"/);
});

test('given no games, when the list is drawn, then only the next game slot shows', () => {
  assert.equal(gamesHtml([]), NEXT_SLOT);
});
