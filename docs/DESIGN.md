# Player One: design

Agreed with the owner on 2026-12-16, from the mockup they approved.

Player One is the games room of the owner's homepage (https://royc1989.github.io/). It's its own
place, but visibly part of the same site, like RoverBook (the Space room) and Scene Ledger. The
homepage already calls the owner "player one" in its story-games scene (monitor, RGB PC,
controller), and this is the room that name points to.

Only the hub belongs to the family. **The games keep their own look** and get no family link or
avatar (owner, 2026-12-16).

## Shared with the family

These come from the homepage. Change them there first, never only here.

| Piece | Value |
|---|---|
| Night sky | `--bg: #0b0e17` |
| Starfield | small CSS radial-gradient stars, plus the warm glow at the top right (`#f4b86014`) |
| Frosted glass | cards `#141a28cc` with a 1 px `#ffffff14` line; the sticky bar is `#0b0e17a6` with a 10 px blur |
| Text | `--text: #dfe3ec`, `--muted: #8b93a7`, body copy `#c4cad8` |
| Type | system UI sans, 17 px / 1.6; bold headings |
| Section labels | uppercase, `.1em` letter-spacing, muted, with a hairline running to the right |
| Cards | 12 px radius; they lift 3 px on hover and their border takes the accent |
| Way home | the owner's silhouette avatar (`assets/roy.svg`, ringed in gold) with "Roy's corner of the universe"; phones show only the avatar |
| Gold `#f4b860` | means the homepage. Here it's used only for the way home (avatar ring, footer link) |

## Player One's own

- **Accent: RGB magenta `#f07ad8`**, after the RGB PC in the homepage's gaming corner. Gold,
  orange (RoverBook) and teal (Scene Ledger) are taken by the other rooms.
  - **Filled magenta** marks the one action on a card: Play.
  - **Outlined magenta** is a label, such as the status chip.
  - Hover glows, link colour and focus rings use it too. Nothing else is magenta.
- **Drawn backdrop: a controller constellation.** About fifteen stars joined by faint magenta
  lines form a game controller, low in the sky like RoverBook's Mars. A few of its stars twinkle,
  and its four face buttons glow magenta. It sits at 55% opacity, up to 900 px wide, and bleeds
  off the bottom of the screen. It's inline SVG in `index.html`, so it stays sharp at every size.
- **Greeting:** "Press start, player one." The words "player one" are in the accent.
- **Brand mark** (`assets/logo.svg`, also the favicon): a tiny version of the constellation on
  a night-sky disc.

## Parallax

The backdrop is split into three layers. Each moves by its `data-depth` as the page scrolls, and a
little with the mouse on a computer. The farther the layer, the less it moves.

| Layer | Depth | What's on it |
|---|---|---|
| `.stars.far` | `.03` | half the family stars, plus a few fainter ones |
| `.stars.near` | `.08` | the other half, a few of them slightly bigger |
| `.sky-wrap` | `.16` | the controller constellation |

- **Scroll:** a layer moves up by `scroll × depth`. That's always slower than the page, so the
  sky feels far away.
- **Mouse:** a layer shifts away from the pointer by up to `depth × 120 px` (about 10 px for the
  constellation, at the edge of the screen). Touch screens only get the scroll part.
- **Feel:** a `.25s ease-out` transition on the layers smooths the steps into a gentle drift.
- **Cost:** only `transform` changes, at most once per frame (`requestAnimationFrame`), with
  passive listeners. The layers are 80 px larger than the screen on every side, so their edges
  never show.
- **Reduced motion:** the layers don't move at all, and the twinkling stops.
- **Code:** `src/parallax.js`. `layerOffset()` is pure and tested; `startParallax()` wires it to
  the page.
- **Candidate for the whole family:** if it feels right here, the homepage, RoverBook and Scene
  Ledger could take the same three layers (their own backdrop on the top layer: the orbit systems,
  Mars, the dice). Try it here first, then decide with the owner.

## Game cards

One frosted card per game, in the order of `games.json`, followed by a dashed "next game" slot.
Each game writes its own card (see the README, "Adding a game"), so the hub never needs editing
when a game changes.

- **Art:** 16:9, in the game's own look (for Driftspire, the Spire under its shield). It fades into
  the card at the bottom (`mask-image`, like RoverBook's rover tiles) and is slightly toned down
  until hover. Prefer SVG; a raster image should be at most about 200 KB.
- **Title** with a **status chip:** Prototype, Playable or Finished.
- **Pitch:** one or two sentences about what you do in the game. No genre jargon.
- **One fact from the game's world,** with a real number when it has one ("Home is 2,600,000 ly
  away"), and the date of the last update, which the deploy fills in.
- **Play button**, filled magenta. If the game's `save-summary.js` finds a save in this browser,
  the button uses the game's continue label ("Continue voyage") and a muted line says where you
  left off ("Your save: day 12, 3 systems").

## Words

Plain, first person, British spelling, the same voice as the homepage. Be honest about
prototypes: say that saves can reset. Never name another studio's game or IP.

## Layout

- Content is at most 68 rem wide, with a 16 px side gutter that also clears the phone's safe areas.
- Cards sit in a grid of `minmax(22rem, 1fr)` columns and stack to one column on a phone.
- The bar is sticky; the band behind a phone's status bar is painted in the night-sky colour.

## Not decided yet

- A link-preview image (Open Graph) for the hub.
- Whether the hub shows more than the save line (for example a "new since your last visit" dot).
