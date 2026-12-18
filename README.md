# Idle Dice

A dice game with two modes, picked on the title screen:

- **Run** (new): Rattle Row, a dice roguelike. Pick which dice from your hand go in a row of 5 slots and rest coins on the gaps, then throw and let fate decide. Faces that land 2 or less apart link into chains, and long chains multiply (with combos like Twins, Stair and Rainbow). Two 1s in one throw is a Bust, so throwing more dice is bigger but riskier. Beat 6 Antes of rising targets and bosses, make Calls with your bills, and shop for crew (the old helpers), relics, dice, coins, charms and deeds between tables. Runs earn Embers that unlock more.
- **Idle**: a cozy idle game about rolling dice. You start by flipping a single coin and grow into a pile of merged, themed dice in a little dice shop.

Add `?mode=run` or `?mode=idle` to the address to skip the title screen.

- **Design:** [docs/design/idle-die-design-doc.md](docs/design/idle-die-design-doc.md) is the source of truth for every design decision.
- **Status:** prototype M1. The whole ladder from coin to d100, helpers, combos, goals, a few themed mystery dice and Recast are playable.

## Run it

```bash
npm install
npm run dev      # play at the address Vite prints
npm test         # game logic tests
npm run build    # type-check and build to dist/
npx tsx scripts/sim-run.ts 500   # Run mode: let the bot play 500 runs and show how far it gets
```

## What the prototype includes

- A 3D table with a coin you flip by clicking (or pressing space). The game decides the result first, and the die then lands on that face.
- The ladder from coin to d100. Buy the next die directly, or merge up to it. Coins are fantasy coins (Goblin groat up to Dragon scale) and merge in pairs.
- Quality grades: 2 Rough make 1 Polished, 2 Polished make 1 Flawless, and the top grade merges into the next die type.
- The pile: every die you own rolls together with your hand die. Helpers (Pip, Marlo, Wren, Tobble, Old Marrow) each own one job.
- Combos pay Tokens; Tokens buy a few luck upgrades and mystery bags. Marlo's Bank holds notes that pay interest.
- Toss (a side game, unlocked after a dozen table rolls): swipe up to throw your hand die, call high or low, and a hit grows a pot (×2.2 each hit in a row) that you bank before a miss takes it. Six charges, one refills every 5 seconds. It pays about one table roll per first hit, so it is a small extra. Drag with a mouse, or press Space, if you have no touch screen.
- Goals, speed and payout upgrades, Recast at the d20 for Embers and perks, capped offline earnings, a local save with export and import.
- Add `?debug` to the address for a stress test that spawns 25 to 1000 tumbling dice and shows frames per second.

Not in the prototype yet: themes on pile dice, face editing, visitors and real audio.

## Code layout

```
src/boot.ts   title screen; loads the picked mode
src/run/      Run mode rules with no rendering (data.ts holds every rule number, bot.ts is an autoplayer for tuning)
src/run/ui/   Run mode table, HUD and screens
src/core/     idle game logic with no rendering (data.ts holds every balance number)
src/render/   Three.js scene and dice animation
src/ui/       HTML HUD, icon dock and sheets
src/audio.ts  placeholder sounds
tests/        logic tests
```
