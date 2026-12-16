# Player One: working rules for Claude

The games hub of the owner's homepage family. Read `docs/DESIGN.md` before changing anything you
can see, and `README.md` for how games get here.

## Look
- Follow `docs/DESIGN.md` and keep it in step with `styles.css` (a design change updates both in
  the same PR).
- The family pieces (night sky, starfield, frosted glass, labels, the way home) come from the
  homepage. Don't change them only here.
- Magenta is the only accent; gold means the homepage. The games keep their own look.

## Engineering
- KISS and SOLID. Static files, no build step, no dependencies. Current Node LTS for the tests.
- This runs on a Raspberry Pi 4 (4 GB): keep it light.
- Pure logic goes in small modules with tests (`node:test`, Given/When/Then names, one concept
  per test).
- The `<game>/` folders are written by each game's deploy. Never edit them by hand.

## Publishing
- The repo is **public** (since 2026-12-16) and GitHub Pages serves `main` as it is. Everything
  merged here is live within a minute, so treat a merge as a publish.
- A game goes live only when the owner says so for that game. Its own deploy Action then writes
  its folder here (Driftspire: `.github/workflows/player-one.yml` in its repo, with a deploy key
  that can write only to this repo).

## Git
- Private repo `RoyC1989/player-one`. Work on a feature branch and open a PR. The owner merges,
  or tells Claude to ("push it" = push the branch; "ship it" = merge).
- No global git identity on this Pi: commit with
  `-c user.name=RoyC1989 -c user.email=36842835+RoyC1989@users.noreply.github.com`.
