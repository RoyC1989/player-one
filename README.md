# Player One

The games I'm making, playable in your browser, in one place. Part of
[Roy's corner of the universe](https://royc1989.github.io/). The look is described in
[docs/DESIGN.md](docs/DESIGN.md).

Static files only: no build step and no dependencies. GitHub Pages serves this repo as it is
(from `main`, with `.nojekyll`) at https://royc1989.github.io/player-one/.

## Run it locally

```sh
npm start   # http://127.0.0.1:8080/
npm test    # card and parallax tests (node:test)
```

## How it works

- `index.html`, `styles.css`, `src/`: the hub itself.
- `games.json`: the games to show, in order, by folder name (`["driftspire"]`).
- `<game>/`: each game, **written by that game's own deploy**. Don't edit these folders by hand:
  the next deploy overwrites them.

The game code lives in its own (private) repo. On every merge to that repo's `main`, its GitHub
Action copies just the playable files into `<game>/` here and pushes. So the game, its card and
its art always match the version you can play.

## Adding a game

1. Add the game's folder name to `games.json`.
2. In the game's repo, add a `card/` folder next to its `index.html`:

   | File | What it is |
   |---|---|
   | `card/card.json` | the card's words (below) |
   | `card/<art>.svg` (or `.png`, `.webp`, `.jpg`) | 16:9 art in the game's own look |
   | `card/save-summary.js` | optional: turns this browser's save into a short line |

3. Give the game the deploy Action and the deploy key secret. Driftspire's Action becomes the
   template once it goes live. Only the owner decides when a game is published.

`card.json`:

```json
{
  "title": "Driftspire",
  "status": "Prototype",
  "pitch": "A flying city drifting home across the stars. …",
  "fact": "Home is 2,600,000 ly away",
  "art": "art.svg",
  "artAlt": "The Spire, a flying city, under its shield at dusk",
  "play": "Play",
  "continue": "Continue voyage",
  "saveSummary": true
}
```

`title`, `pitch` and `art` are required. The deploy adds `"updated": "YYYY-MM-DD"`.

`save-summary.js` exports `summary(storage)`. It gets the browser's `localStorage` and returns a
short line such as `"day 12, 3 systems"`, or `null` when there's no save it can read. Every game
shares this web address, so **each game must keep its saves under its own key** (Driftspire uses
`driftspire.save`).
