# Idle Die

A cozy idle game about rolling dice. You start by flipping a single coin and grow into a pile of merged, themed dice in a little dice shop.

- **Design:** [docs/design/idle-die-design-doc.md](docs/design/idle-die-design-doc.md) is the source of truth for every design decision.
- **Status:** prototype M0. It proves the coin-to-dice feel and includes a stress test for choosing how many 3D dice to draw.

## Run it

```bash
npm install
npm run dev      # play at the address Vite prints
npm test         # game logic tests
npm run build    # type-check and build to dist/
```

## What the prototype includes

- A 3D table with a coin you flip by clicking (or pressing space). The game decides the result first, and the die then lands on that face.
- The first three steps of the ladder: coin, d4 and d6. Buy the next die directly, or merge up to it.
- Quality grades: 2 Rough make 1 Polished, 2 Polished make 1 Flawless, and 2 Flawless make 1 Rough die of the next type.
- The side shelf: your old hand die retires there, and a hired helper keeps rolling it.
- The pile: extra dice that all roll together with your hand die, and a hireable roller for the table.
- Speed and payout upgrades, capped offline earnings, a local save with export and import, and a number format setting.
- A stress test that spawns 25 to 1000 tumbling dice and shows frames per second.

Not in the prototype yet: themes, combos, face editing, prestige, visitors and real audio.

## Code layout

```
src/core/     game logic with no rendering (data.ts holds every balance number)
src/render/   Three.js scene and dice animation
src/ui/       HTML side panels
src/audio.ts  placeholder sounds
tests/        logic tests
```
