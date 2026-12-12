# Idle Die: Game Design Document

**Version:** 1.0 (full draft)
**Date:** 2026-12-08
**Owner:** Forest (design direction), Claude (draft and implementation)
**Status:** Working draft. Every system below is written out in full, but the numbers are starting points to tune in playtesting.

### How to read this document

Every design choice carries one of three tags:

- **[Decided]**: Forest chose this during planning. Change it only on purpose.
- **[Proposed]**: Claude filled in a detail that the decisions imply. Forest should confirm or change it.
- **[Open]**: still undecided. These are collected in section 22.

Numbers (costs, timings, multipliers) are always **[Proposed]** unless marked otherwise. They exist so the game can be built and tuned, not because they are final.

---

## Table of contents

1. Vision and pillars
2. Player fantasy and setting
3. Platform, tech and scope
4. Core loop
5. The dice ladder
6. Rolling and payout math
7. Manual play and helpers
8. The hand die and the pile
9. Merging
10. Themes and synergy
11. Luck shaping
12. Combos
13. Face editing
14. Currencies
15. Upgrades
16. Offline progress
17. Prestige and reset layers
18. Visitors and seasonal events
19. Later layers: achievements, collection, challenges
20. Presentation: art, camera, UI, audio
21. Onboarding and pacing targets
22. Open questions
23. Technical architecture
24. Prototype and milestone roadmap
25. Decision log (all 54 planning answers)

---

## 1. Vision and pillars

**One line:** a cozy, hypnotic idle game where you run a little dice shop, start by flipping a single coin, and grow into a tumbling pile of themed, merged, magical dice.

### Pillars

| Pillar | What it means in practice | Source |
| --- | --- | --- |
| **Cozy and hypnotic** | Warm visuals, soft sound, no punishment, no time pressure. Watching dice tumble is pleasant in itself. | [Decided] Q1 |
| **Nerdy math core** | Real decisions about odds, combos, merges and synergies. Players who want to optimize can, and the numbers are honest and visible. | [Decided] Q1 |
| **Tactile dice** | Dice are physical 3D objects that tumble and land. The roll is the star of the screen. | [Decided] Q2 |
| **Grow from tiny to vast** | You begin with one coin and end with a huge pile and mythical dice. Progress is always visible on the table. | [Decided] Q3, Q5, Q13 |
| **Never lose what you own** | No fail states. Risk exists only in chance-based outcomes the player chooses to take, like a merge losing a theme. | [Decided] Q53 |

### Non-goals

- Not a casino or gambling simulator. No real-money mechanics, no loot boxes. **[Proposed]**, consistent with "cozy" and "could be sold someday".
- No time pressure: no speed controls and no time-skip items. **[Decided]** Q54.
- No deep narrative. Characters have flavor, but there is no plot. **[Decided]** Q23.

---

## 2. Player fantasy and setting

**[Decided]** The game takes place in a **dice shop or tavern** that grows as you hire staff and expand (Q26). The tone is **light flavor and characters**: helpers and dice have personality and short flavor text, with no story arc (Q23).

### The shop over time [Proposed]

| Stage | What the player sees | Trigger |
| --- | --- | --- |
| Street stall | A small wooden table, one lamp, a coin. | Game start |
| Corner shop | A counter, a display shelf for favorite dice, the first helper on a stool. | First helper hired |
| Busy shop | Several tables, staff at stations, visitors walking in. | Merging unlocked |
| Tavern | Warm hearth, a bar, a big central rolling table for the pile. | Themes unlocked |
| Expanded rooms | Workshop (face editing), vault (prestige), trophy wall (achievements). | Later systems and prestige |

Shop expansion is also a permanent prestige reward (section 17), so the space keeps growing across resets rather than shrinking back to the stall each time. **[Proposed]**: on reset, the shop keeps its rooms and decor, while the dice on the table reset to a single coin.

---

## 3. Platform, tech and scope

| Topic | Choice | Tag |
| --- | --- | --- |
| Platform | Browser first; wrap for desktop and possibly mobile later. | [Decided] Q13 |
| Rendering | 3D in WebGL, through Three.js. | [Decided] Q2, [Proposed] library |
| Art style | Soft stylized 3D: chunky, warm, toy-like dice, soft lighting. | [Decided] Q19 |
| Who builds | Claude writes most of the code; Forest steers design and playtests. | [Decided] Q20 |
| Saves | Local browser save with export and import now. Built so cloud sync can be added later. | [Decided] Q32 |
| Audience | Personal project now. Could be sold someday, so avoid choices that block a release. | [Decided] Q22 |
| Name | "Idle Die" is the working title. The final name will be chosen later. | [Decided] Q33 |

"Could be sold someday" means: use only assets and libraries with licenses that allow commercial use, keep the save format versioned, and keep the architecture ready for a desktop wrapper. **[Proposed]**

---

## 4. Core loop

### Moment to moment

1. Dice on the table roll, either by hand or by helpers.
2. Each die lands on a face. Its payout is **face value times multipliers** (section 6).
3. Combos and theme synergies across the whole roll add extra multipliers.
4. Currency flows in. The player spends it on more dice, higher dice, upgrades and helpers.

### Session to session

1. Climb the dice ladder, by buying higher dice or merging lower ones.
2. Build theme synergies and set up combos.
3. Unlock new systems over time: merging, themes, combos, face editing and visitors.
4. After a day or more, reach a growth wall and **prestige** for permanent rewards (section 17).

### Run to run

Each reset layer goes **deeper into dice**: craft, then mastery, then myth (Q49). Higher layers reveal stranger, more magical dice and new systems.

---

## 5. The dice ladder

**[Decided]** The ladder starts with a **coin**, then a **d4**, then a **d6** (Q4 and the messages after it). It continues through the classic polyhedral dice and then adds **oddities** as late discoveries (Q34).

### Main ladder [Proposed numbers]

| Tier | Die | Faces | Average face | Tier multiplier (T) | Expected value per Rough roll (avg × T) | Base roll time |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | Coin | Tails = 0, Heads = 1 | 0.5 | 1 | 0.5 | 1.0 s |
| 1 | d4 | 1–4 | 2.5 | 6 | 15.0 | 1.2 s |
| 2 | d6 | 1–6 | 3.5 | 116 | 406 | 1.5 s |
| 3 | d8 | 1–8 | 4.5 | 2,500 | 11,250 | 1.8 s |
| 4 | d10 | 0–9 (like percentile dice) | 4.5 | 110,000 | 495,000 | 2.0 s |
| 5 | d12 | 1–12 | 6.5 | 3.1 million | 20.15 million | 2.2 s |
| 6 | d16 | 1–16 | 8.5 | 95 million | 807.5 million | 2.5 s |
| 7 | d20 | 1–20 | 10.5 | 3.1 billion | 32.55 billion | 2.8 s |
| 8 | d24 | 1–24 | 12.5 | 140 billion | 1.75 trillion | 2.9 s |
| 9 | d30 | 1–30 | 15.5 | 6.1 trillion | 94.55 trillion | 3.1 s |
| 10 | d60 | 1–60 | 30.5 | 170 trillion | 5.185 quadrillion | 3.3 s |
| 11 | d100 | 1–100 | 50.5 | 7 quadrillion | 353.5 quadrillion | 3.5 s |

**[Decided, 2026-12-09] More dice tiers.** Forest asked for "more tiers of coins, more dice tiers" and chose **new coins and new dice shapes**. Four dice joined the ladder, each with its own shape: the **d16** (two eight-sided pyramids base to base), the **d24** (a cube with a low pyramid on each face), the **d30** (thirty diamond faces) and the **d60** (a twelve-sided die with a low five-sided pyramid on each face). The coin got two denominations above Gold (section 8). Saves from the shorter ladder are moved over when they load.

The expected values are for the **Rough** grade (see "Quality grades" below). Tier multipliers T were recomputed so that a merge up to the next die type always pays about **1.5×** what went into it, now that every type has three grades.

**Coin note [Decided]:** the coin is **0/1**: tails pays 0 and heads pays 1. Half of all flips pay nothing, which makes the first d4 feel like a real step up. The whole ladder was rebalanced around this.

**d10 note [Decided]:** the d10 uses faces 0–9, like real percentile dice. A 0 face pays nothing, which makes face editing (section 13) especially valuable on d10, and its tier multiplier is set so merging into it still beats 1.5×.

**Why tier multipliers exist:** merging up must feel like an upgrade. Without T, a few d6 (about 3.5 each) would become one d8 (4.5) and the player would lose income. The rule is: **a merged die is worth about 1.5 times (never less than 1.5×) the dice that went into it.** T is set to guarantee that (see section 9).

Bigger dice roll more slowly, so speed upgrades matter more on them. Slow, heavy rolls also feel weighty, which suits the cozy feel.

### Quality grades [Decided: grades per die, Proposed numbers]

Coins are the exception: their grades are denominations (Goblin groat 0.1, Pixie penny 0.3, Dwarf nugget 1, Wizard moon 3, Dragon scale 9), described in section 8.

Forest chose **quality grades per die** as the way to add more tiers to the climb. Every die type exists in **three grades**:

| Grade | Name feel | Grade multiplier (G) | How you get it |
| --- | --- | --- | --- |
| 1 | **Rough** | 1 | Bought, or the result of merging up from the previous die type |
| 2 | **Polished** | 3 | Merge **2 Rough** dice of the same type |
| 3 | **Flawless** | 9 | Merge **2 Polished** dice of the same type |

So the climb has **36 steps** (the coin in your hand as Dwarf nugget, Wizard moon and Dragon scale, then 11 die types × 3 grades) instead of 12, and each step is a small, frequent reward. Merging the highest grade into the next die type works like this:

- Merging **Flawless** dice of one type (the number needed is in section 9) produces **one Rough die of the next type**.
- Grades and die types use the same merge interaction, so the player learns one mechanic.
- A grade merge pays 1.5× (2 Rough = 2 value, 1 Polished = 3 value; 2 Polished = 6 value, 1 Flawless = 9 value), matching the 1.5× rule for type merges.
- **Direct purchase** (the other path up, section 9) works at each grade: the shop sells Rough dice cheaply and higher grades at a premium that is still more expensive than merging the cheaper grades.
- Grade is a **die-level property**, separate from themes. A Polished Wooden d6 and a Rough Crystal d6 are different dice.
- Grades stack with the die payout formula: `die payout = face value × T × G × upgrades × theme bonuses`.

Visually each grade looks clearly different (rough-cut and matte, then smoothed and glossy, then flawless with a glow), so progress is readable at a glance on the table.

### Oddities [Decided as a category, Proposed details]

Oddities are found late, through merges, visitors or prestige unlocks. They break the ladder's rules in interesting ways.

| Oddity | Rule | Where it comes from |
| --- | --- | --- |
| d3 | Faces 1–3. Rolls very fast. Counts as a "wild" for straights. | Visitor trade |
| d7 | Faces 1–7. Prime-numbered faces pay double. | Merge discovery |
| d13 | Faces 1–13. Rolling a 13 triggers a short luck burst for the whole table. | Prestige layer 1 |
| Loaded die | One face is weighted. The player chooses which face. | Luck shaping upgrade |
| Mirrored die | Copies the result of the die next to it. Great for combos. | Prestige layer 1 |
| d1000 | Faces 1–1000. Extremely slow, enormous payout. | Prestige layer 2 |

### Higher-layer dice [Proposed]

Layers 2 and 3 add mythical dice, for example dice with more than one result per roll, dice that change their own faces, and dice that roll other dice. These are sketched in section 17.

---

## 6. Rolling and payout math

### Payout formula [Decided: face value times multipliers, Q10]

```
die payout   = face value × tier multiplier (T) × die upgrades × theme bonuses
roll payout  = (sum of all die payouts) × combo multiplier × global multipliers
```

- **Face value**: the number on the landed face, after face editing (section 13).
- **Tier multiplier**: from the ladder table above.
- **Die upgrades**: per-die-type multipliers bought with currency.
- **Theme bonuses**: from the die's own themes and from theme synergy across the pile (section 10).
- **Combo multiplier**: from combos in the whole roll (section 12).
- **Global multipliers**: prestige bonuses, helper bonuses, achievements.

### How the result is decided [Proposed, important for implementation]

The game logic picks the result first, using a random number generator and any luck shaping. The 3D animation then tumbles the die and lands it on that face. This keeps luck shaping exact, keeps the math honest, and allows offline progress to use exactly the same rules as live play.

### Big numbers [Decided, Q31]

The display format is a player setting: short suffixes (1.2K, 3.4M), scientific notation (1.2e9), or full digits. Internally the game uses a big-number library (section 23).

---

## 7. Manual play and helpers

### Manual play [Decided, Q27]

Early on, you flip and roll by hand. Helpers take over later. Manual rolling stays useful as a **small bonus**.

**[Proposed]** details:
- Clicking the table (or pressing space) rolls your **hand die**, the current top die you hold.
- A manual roll has **no base bonus** [Decided by Forest 2026-12-09: "remove the initial bonus to doing it manually"]; it was +25%. The Firm grip upgrade still adds +50% per level to rolls you make yourself.
- Manual rolls have their own short cooldown equal to the die's roll time, so clicking faster than the dice can land does nothing.
- Late game, manual play triggers a small "hand of fortune" effect, such as a free reroll of the lowest die on the table, so it stays fun without being required.

### Hiring helpers [Decided, Q6–Q8 and Q29]

- You can hire someone to flip the coin for you. The same applies to every die you hold.
- Helpers have **distinct roles**, each with a unique effect.

### Helper roles [Proposed list, roles Decided as a concept]

| Role | What they do | Unlocked when | Upgrades improve |
| --- | --- | --- | --- |
| **Flipper / Roller** | Automatically rolls one die type station. You hire one per die type. | First hire (coin) | Roll speed |
| **Banker** | Raises currency gained and the offline cap. | Corner shop stage | Payout %, offline hours |
| **Luck-charmer** | Shifts odds toward high faces and adds protection rolls. | Luck shaping unlocked | Bias strength |
| **Combo-spotter** | Raises combo multipliers and spots rarer combos. | Combos unlocked | Combo bonus |
| **Smith** | Lowers merge costs and raises theme retention on merge. | Merging unlocked | Retention %, merge discount |
| **Carver** | Makes face editing cheaper and unlocks special faces. | Face editing unlocked | Edit cost, special face slots |
| **Greeter** | Brings visitors more often and improves their offers. | Visitors unlocked | Visit rate, offer quality |

**[Decided]** Roles unlock **one at a time, with their systems**: each role appears when the system it serves unlocks, so every new hire feels like a milestone. The Roller comes first, the Banker with the corner shop, and the rest follow the unlock order in the table above.

### Helper personality [Decided: light flavor, Proposed details]

Each hire has a name, a portrait or 3D figure, and a few lines of flavor text. Helpers level up visibly, for example getting a better chair, a hat, or a little desk.

### Helpers as characters [Decided, built in M1]

Forest asked for helpers to be **other characters who help you, drawn as 2D sprites of people**. Each hired helper stands around the back of the table as a flat, cozy cut-out figure, seen from the waist up with their hands at the table edge, that sways a little, and the Helpers panel shows their portrait, name, role, a line of flavor and what each level does. The portraits are drawn in code (no image files), each with a role prop.

| Helper | Role | Arrives at | Hire | Each level |
| --- | --- | --- | --- | --- |
| Pip | Roller | 50 Pips earned | 600 | Rolls the table for you; each level after the first: all payouts +30%. Quirk: +3% chance every coin and the token coin land heads (up to 80%) |
| Marlo | Banker | d6 | 8,000 | Opens the Bank (dollar bills); offline cap +2 hours. Quirk: bills pay +25% interest a level |
| Wren | Luck-charmer | d6 | 40,000 | 4% chance to reroll a face below average |
| Tobble | Combo-spotter | d8 | 400,000 | Tokens +25%. Quirk: when a roll makes a combo, the token coin is +10% likelier to land heads |
| Old Marrow | Smith | d10 | 20M | Unlocks auto-merge; 5% chance a merge refunds a die. Quirk: every merge also pays 2% of a table roll |

Training costs grow 4× to 6× per level. The Carver (face editing) and the Greeter (visitors) come with their systems in stage 2.

### Helpers at work [Decided, built after M1]

Forest asked that every helper **visibly does their job at the table**, the way Old Marrow does his merging. Each job shows a real game effect happening; none of it changes the numbers.

| Helper | What you see | When |
| --- | --- | --- |
| Pip | Leans in, hops and flicks a few glints onto the felt. With table physics on, the dice fly out from Pip's side of the table. | Every roll Pip makes for you |
| Marlo | Gold coins hop from your hand die and the top pile dice into Marlo's bag. Above his head: the Bank's interest for that roll, shown only while you hold a bill (at most every 2.5 seconds, always on your own rolls). | Every roll, once the dice land |
| Wren | Green sparkles drift from Wren to a die that rolled low. Without physics, the die first lands on the low face, then tumbles again onto the new one. A note shows the change, such as "2 → 5" (only when it went up). Up to 4 dice per roll. | Whenever her reroll charm triggers |
| Tobble | A glint flies from Tobble to each matching set; every die in a set gets a glowing ring in that set's color (pairs, triples, straights). Token discs then fly from those dice to Tobble, with "+N Tokens" above him. | Every roll with a combo |
| Old Marrow | The dice being merged slide across the table to his workspot, swirl together and fuse with a flash of forge light, a chime and the new die's name. The new die then flies back to its place in the pile or to your hand. | Every auto-merge |

---

## 8. The hand die and the pile

**[Decided, after playing M0] The side shelf is removed.** Forest asked to drop the side shelf. Retired dice no longer sit aside with their own helper; they **join the pile** instead.

- **Hand die**: the one die you hold, rolled by clicking (with the manual bonus) or by the Roller. It is drawn the same size as every other die, with a warm ring on the felt under it.
- **The pile**: every other die you own. All of them roll with the hand die every time (Q36), and combos are counted across the hand die and the pile.
- **Stepping up**: buying a die of the next type puts it in your hand, and your old hand die joins the pile at its grade (a coin joins at its denomination).
- **[Decided] The hand die has grades and merges with pile dice.** The hand die can be Rough, Polished or Flawless like any die. Merging one pile die of the same type and grade into it raises its grade (the hand counts as one of the pair). When it is Flawless, merging in (merge need − 1) Flawless pile dice of its type turns it into a Rough die of the **next type**, so the hand die can climb the ladder by merging as well as by buying.
- **[Decided]** The pile opens right at the start: you can **buy more coins before the d4**. Extra coins flip together with the one in your hand, and they merge up through the coin denominations.
- **[Decided] Coin denominations.** Bought coins are **small change**: a Goblin groat's heads pays **0.1** (tails 0), before upgrades. The coins are fantasy coins [Decided by Forest, 2026-12-09: "replace with fantasy coins only"]: 2 **Goblin groats** (0.1) make 1 **Pixie penny** (0.3), 2 Pixie pennies make 1 **Dwarf nugget** (1, the coin you start with), 2 Dwarf nuggets make 1 **Wizard moon** (3) and 2 Wizard moons make 1 **Dragon scale** (9). Each has its own colour and emblem (skull, star, hammer, moon, sword) over its value; the Elven leaf and Phoenix ember were drawn up but are not used. Every merge pays out more than went in (about 1.5 times). The coin in your hand climbs Dwarf nugget, Wizard moon, Dragon scale by merging, and 2 Dragon scales make a d4 (32 Goblin groats in all). **[Decided by Forest, 2026-12-09, after trying finer coins]** Finer denominations (0.05, 0.25, 0.5, 0.75) were built and removed within the hour: Forest wanted the numbers to merge cleanly (0.1, 0.3, 1) and the coin stage to feel like accruing coins for a bit. In the coin stage every denomination can be bought straight from the shop (a coin costs a Goblin groat's price times 3 for each step up) and coins leave the shop once a d4 is in your hand: otherwise a d4 holder could buy so many cheap coins per flip that merging raced ahead. The card Forest picked named a Bronze coin; the ladder uses Copper, Silver, Gold, Platinum, Crown.
- **[Decided] One size.** All dice, hand and pile, are drawn the same size (Forest: "make side die same size as others").
- There are no slots and no loadouts. You shape the pile by **buying** and **merging** only (Q36, Q37).

### Rendering many dice [Decided, Q15 and Q47]

- Real 3D tumbling dice are shown up to a cap. Beyond it the presentation becomes abstract: a ghosted pile with counters and floating numbers.
- The cap will be **set from real performance in the prototype**, by stress-testing 25, 100 and 300 dice.

**[Proposed]** abstract mode details: the closest dice remain fully simulated, distant ones become a single animated "pile" mesh with sparkle and number pops, and each die type gets a counter badge ("d8 × 214"). The math is always exact, whatever is drawn.

---

## 9. Merging

**[Decided]** Merging is a core mechanic (Q37–Q42):
- Several dice of one type merge into **the next die type**. Merging is how you climb the ladder.
- There are **two paths up the ladder**: buy a higher die directly (costly) or merge cheaper ones (patience). This applies from the very first coin-to-d4 step.
- The number of dice needed **grows up the ladder** (2 Flawless dice early, 5 at the top), so high dice feel rare.

### Merge recipe [Proposed numbers, recomputed for quality grades]

| Merge | Dice needed | Value in | Value out | Ratio | Direct buy price vs. merge |
| --- | --- | --- | --- | --- | --- |
| Coin → d4 | 2 Dragon scales (= 32 Goblin groats) | 9.0 | 15.0 | 1.67× | far below the merge cost (the d4 is the first purchase) |
| d4 → d6 | 2 Flawless d4 (= 8 Rough) | 270 | 406 | 1.50× | far above the merge cost |
| d6 → d8 | 2 Flawless d6 (= 8 Rough) | 7,308 | 11,250 | 1.54× | far above the merge cost |
| d8 → d10 | 3 Flawless d8 (= 12 Rough) | 303,750 | 495,000 | 1.63× | 2× the cost of climbing by merging |
| d10 → d12 | 3 Flawless d10 (= 12 Rough) | 13.37 million | 20.15 million | 1.51× | 2× |
| d12 → d16 | 3 Flawless d12 (= 12 Rough) | 544 million | 807.5 million | 1.48× | 2× |
| d16 → d20 | 3 Flawless d16 (= 12 Rough) | 21.8 billion | 32.55 billion | 1.49× | 2× |
| d20 → d24 | 4 Flawless d20 (= 16 Rough) | 1.17 trillion | 1.75 trillion | 1.49× | 2× |
| d24 → d30 | 4 Flawless d24 (= 16 Rough) | 63 trillion | 94.55 trillion | 1.50× | 2× |
| d30 → d60 | 4 Flawless d30 (= 16 Rough) | 3.4 quadrillion | 5.185 quadrillion | 1.52× | 2× |
| d60 → d100 | 5 Flawless d60 (= 20 Rough) | 233 quadrillion | 353.5 quadrillion | 1.52× | 2× |

Rough to Polished to Flawless merges (2 for 1 each, 1.5× value) come first within every type, so each type step costs the player `N` Flawless dice, which is `4N` Rough dice, as shown in brackets.

"Value" is the expected value per roll before upgrades. Roll time is ignored here, and slower big dice slightly reduce the advantage. That is intended, because merging also shrinks the pile, which is good for rendering and readability.

**The tradeoff:** buying directly is fast but expensive. Merging is cheap but needs patience and risks themes (section 10). Both always work, so a player never gets stuck.

### Merge interaction [Proposed]

- The player drags dice together on the table or uses a "Merge" button in the side panel.
- **Auto-merge [Decided]** unlocks **mid-game**, from a Smith upgrade after a few hours of play (around the 4–6 hour mark, when face editing also appears), once manual merging is well understood. It is a toggle with simple rules the player sets, for example which die types to merge and a minimum theme retention chance.
- A merge plays a short, satisfying animation: dice spin together, flash and pop out as the new die.

---

## 10. Themes and synergy

**[Decided]** Dice come in **themed sets**, a mix of materials, elements and whimsical themes (Q34, Q43). A theme's effect **amplifies when you have more dice of that theme in your pile** (Forest's idea). Synergy is **layered**: count-based scaling, set thresholds and cross-theme combos, introduced gradually (Q35).

### Themes on a die [Decided: per-theme chance on merge, Proposed details]

Forest's rule: when dice merge, **each theme has a chance to carry into the new die, and some can be lost by chance** (Q41). This implies a die can carry more than one theme.

**[Proposed] theme slots per die:**

| Die | Theme slots |
| --- | --- |
| Coin, d4 | 1 |
| d6, d8 | 2 |
| d10, d12 | 3 |
| d20 | 4 |
| d100 and oddities | 5 |

### Theme retention on merge [Proposed formula]

For each theme present among the merging dice:

```
retention chance = base 40%
                 + 50% × (share of input dice carrying that theme)
                 + Smith and upgrade bonuses
                 (capped at 95%)
```

- Feeding in more dice of the same theme raises the chance (Q42, Decided).
- Helper and upgrade bonuses raise the chance (Q42, Decided).
- If more themes survive than the new die has slots, the ones carried by the most input dice are kept.
- The chance is never 100%, so a merge always has a little tension. That is the only "risk" in the game, and it never takes away anything the player already owned outright: they always receive the new, more valuable die.

**Example:** merging three d6, two of them Crystal and one Wood. Crystal: 40% + 50% × 0.67 = 73%. Wood: 40% + 50% × 0.33 = 57%. The d8 has two slots, so both can survive.

### Starter themes [Proposed]

| Theme | Style | Effect |
| --- | --- | --- |
| Wood | Material | +flat bonus to face value |
| Bone | Material | Chance to "crit" for ×3 |
| Crystal | Material | Rerolls this die's result if it lands on its lowest face |
| Brass | Material | Its station helper rolls faster |
| Fire | Element | Pays more when it lands on a high face |
| Water | Element | Raises the minimum face (smooths luck) |
| Earth | Element | Raises offline earnings |
| Air | Element | Rolls faster |
| Cheese | Whimsical | Visitors arrive more often |
| Ghost | Whimsical | Chance to roll twice |
| Candy | Whimsical | Chance to drop a bonus currency |

### Synergy layers [Decided as layered, Proposed numbers]

1. **Count scaling** (first layer): each die carrying a theme strengthens that theme's effect by +2% for the whole pile, with diminishing returns past 50 dice.
2. **Set thresholds** (second layer): owning 2, 4, 8, 16 and 32 dice of a theme unlocks bonus tiers. For example, Fire 8 means fire crits spread to adjacent dice.
3. **Cross-theme combos** (third layer): specific pairs unlock special effects. For example, Fire + Water gives "Steam" (temporary speed bursts), Bone + Ghost gives "Haunted" (rerolled dice keep the higher result), and Candy + Cheese gives "Picnic" (visitors bring gifts).

### Where new themes come from [Decided, Q44]

All three sources: **sold in the shop**, **found by merging** (a merge can rarely produce a theme none of the inputs had), and **unlocked by milestones and prestige**.

---

## 10b. Mystery dice bags [Built 2026-12-09 from Forest's ask; details Proposed]

Forest asked for "mystery dice bags that have various mystery themed dice with rarities and chasers". This is the first themed-dice system in the game. The full odds sheet is in the project files (`design/mystery-bag-odds.md`), and every number lives in `src/core/bags.ts`.

- **Bags.** Three bags in the shop from the d6 on, bought with **Tokens** only: the Linen pouch (1 die, 600 Tokens, +15% per pouch bought), the Velvet bag (3 dice, one Uncommon or better, 10,000 Tokens, +25%) and the Starlit satchel (5 dice, one Rare or better, 120,000 Tokens, +40%). No real money is involved anywhere, in line with the rule that monetization stays out of the design until near release.
- **Rarities.** Common, Uncommon, Rare, Epic, Legendary. Per die: pouch 70 / 22 / 6.5 / 1.3 / 0.2%, Velvet bag 50 / 30 / 15 / 4.2 / 0.8%, satchel 30 / 35 / 24 / 9 / 2%.
- **Chasers.** Any die can come as a chaser, a shimmering version that pays double and counts double for its theme: 1%, 2% and 4% per die for the three bags.
- **Streaks.** After 12 dice in a row below Rare the next is Rare or better. Every die without a chaser adds 0.1% to the chaser chance until one drops.
- **The dice.** 15 mystery dice: three themes with five dice each, one per rarity; bigger shapes are rarer (d6, d8, d12, d20, d30). The themes are Moss, Cheese and Star. [Audit fix, Forest said do all: there had been twelve themes, but eight of them repeated a number that something else in the game already owned (Wood all payouts, Bone lucky chance, Crystal rerolls, Brass dice cost, Obsidian upgrade cost, Ember combos, Frost offline time, Ghost double rolls) and Candy repeated Tokens, so they were cut. Mystery dice of the cut themes are dropped from old saves.] The best 30 sit mixed in with the main pile on the table, in their theme's look, and roll with everything else, in both table modes (Forest, 2026-12-12: they were in a ring near the rim, and he wanted them part of the main pile); any more still roll and pay unseen, to keep the table readable and the frame rate up. The pile and the mystery dice share at most 60 drawn dice.
- **What they pay.** Each mystery die pays a share of what the hand die pays: 0.5%, 1%, 2.5%, 6% and 15% by rarity. It follows the hand die up the ladder, so it never goes out of date.
- **Duplicates.** A duplicate adds a star (up to 5, +20% each). A chaser of a die you own turns yours into a chaser. At full stars a duplicate is traded back for Tokens: 5%, 10%, 20%, 35% or 50% of the bag's price per die by rarity, 1.5 times for a chaser, so a trade-back is always less than the die cost. (The first version gave up to 4 times the price, which could pay out 25 minutes of Token income at once.)
- **Set synergy.** This is the theme design of section 10 in its first form: a theme gets 1 point per die owned and 1 more per chaser (count scaling), with steps at 2, 4 and all 5 dice (set thresholds). Each point gives the theme's effect once: Moss mystery dice pay +3%; Cheese bags cost 1% less; Star lucky rolls pay 0.05 times more. Cross-theme combos are left for stage 2.
- **Not in combos.** Mystery dice score on their own. In a first version they counted in combos, and thirty extra dice maxed out every combo and tripled Token income, which undid the pacing.
- **Recast.** [Decided by Forest] Mystery dice are part of the run's dice pool, so a Recast clears them, and bag prices and streaks start again.
- **The reveal.** The bag shakes and bursts, then deals its dice one card at a time, with a bigger cheer the rarer the die: a chime for a Common, an arpeggio and confetti for a Rare or Epic, a fanfare and a rainbow headline for a Legendary or a chaser. A click deals the rest at once.
- **Collection and odds.** Two screens from the shop: the collection (every die, found or not, with stars, what it pays and what each set gives) and the odds (the table above with the streaks as they stand right now).

**Decided by Forest (2026-12-09).** Bag dice are collectible dice that sit in the pile: they do not merge with plain dice, so the merge-retention rule of section 10 is not used. They are part of the run's dice pool, so a Recast clears them ("Don't let mystery dice stay with recast. They just become part of your dice pool").

**Measured (60 dice).** A simulated player opens about 105 to 140 dice by the d100 and by then owns 32 to 46 of the 60 dice (nearly every Common and Uncommon, 7 to 12 of the Rares, 1 to 8 Epics, 0 to 4 Legendaries), 2 to 7 chasers and 60 to 90 of 300 stars. With the prices as they were, bags made the climb about a third faster (the d100 in 15 to 43 hours), so the late prices were tuned again with bags in play (section 21).

---

## 11. Luck shaping

**[Decided]** Luck matters, but the player can shape it by biasing odds, rerolling and protecting against bad rolls (Q25).

### Tools [Proposed]

| Tool | Effect | Source |
| --- | --- | --- |
| Bias | Shifts face probabilities toward higher faces, a few percent at a time. | Luck-charmer upgrades |
| Reroll | Automatically rerolls a die that lands on its lowest faces. | Crystal theme, special faces |
| Floor | Sets a minimum face value for a die type. | Water theme, upgrades |
| Loaded die | Lets the player choose a face to weight heavily on one die. | Oddity |
| Pity | Guarantees a high roll after a run of low ones. | Late luck upgrade |

**Built in M1:** low-face rerolls (Wren the Luck-charmer), keep-the-higher rerolls (Loaded table), lucky ×3 rolls (Lucky streak) and Pity. Floor and loaded dice come later.

All odds are visible in the die's info panel, since the nerdy core wants honest numbers. For example: "d8: faces 1–3 at 10%, faces 4–8 at 14%."

---

## 12. Combos

**[Decided]** Combos such as pairs, straights and matching faces are a **core system** (Q14).

Combos are counted across **every die in the roll**. Because the pile can hold hundreds of dice, combos are scored in categories with diminishing returns, so they stay meaningful without exploding.

### Combo list [Proposed]

| Combo | Condition | Bonus |
| --- | --- | --- |
| Pair | Two dice show the same face | +5% each, diminishing |
| Triple / Quad / Five-of-a-kind | 3, 4 or 5+ dice show the same face | +15% / +35% / +75% |
| Straight | Faces form a run of consecutive values (length L ≥ 3) | +10% × L |
| Max roll | A die lands on its highest face | +3% each, diminishing |
| Same-type sweep | Every die of one type shows the same face | ×2 for that die type |
| Theme match | Dice sharing a theme show the same face | Theme effect triggers twice |
| Full house | A triple and a pair in the same roll | +50% |

```
combo multiplier = 1 + (sum of combo bonuses, each category with diminishing returns)
```

### Combos as built [M1]

- Counted across the hand die and the pile, **coins left out** (with only 0 and 1 they would pair on every flip).
- Pair +5%, triple +15%, four of a kind +35%, five or more +75% (each kind scales as count^0.8), full house +50%, straight of length L +10% × L (longest run only), each die on its top face +3% (count^0.8).
- **Soft cap:** the raw total levels off at **+200%** (cap × (1 − e^(−raw/cap))), then the Combo-spotter and Sharp eyes multiply it.
- Combos pay **Tokens**: pair 1, triple 3, four 8, five 20, full house 5, straight L.
- The scene names the combos above the hand die ("Pair · Straight of 4 ×1.45").
- Helper and offline income use a running average of recent combo multipliers.

---

## 13. Face editing

**[Decided]** Face editing unlocks later. **Number swaps come first, special faces later** (Q28).

### Stage 1: number swaps [Proposed]

- Replace a face's number with a higher one, for example turning a d6's 1 into a 4.
- Costs a dedicated currency (section 14), and the cost rises steeply with each edit on the same die type.
- An edit applies to **every die of that type**, so it stays manageable with a large pile.
- Each face can be raised to at most 2× the die's maximum face, so a d6 face can go up to 12.

### Stage 2: special faces [Proposed]

| Special face | Effect |
| --- | --- |
| Double | Doubles the whole die's payout |
| Wild | Counts as any number for combos |
| Reroll | Rerolls and keeps the better result |
| Gold | Drops a rare currency |
| Echo | Repeats the previous roll's result |
| Spark | Gives the next roll of the whole table +10% |

Each die type has a limited number of special face slots, raised by Carver upgrades.

---

## 14. Currencies

**[Decided]** There are **several currencies, unlocked over time**, each tied to a system (Q16).

### Bank [Decided by Forest, 2026-12-09; details Proposed]

Forest asked for a **dollar bill system** and themed coins. The coins went through world currencies, a separate Coin case and kingdom currency, and ended as **the main coin ladder itself being fantasy coins** (section 8). There is no separate Coin case.

- **Bank.** The Bank is **Marlo's job**: it opens when Marlo the Banker is hired (d6), so it no longer overlaps what he does. Dollar bills ($1, $5, $10, $20, $50, $100) are bought with Pips and are **not rolled**. Each dollar held pays **0.05 Pips a second**, scaled by the hand die's size and by payout upgrades, and it keeps paying offline. Price per bill is 100 per dollar, 1.1× per bill of that kind, scaled by the hand die's size so bills stay worth buying all game; bigger bills are up to 20% cheaper per dollar. A Recast spends them. They are not drawn on the table yet.

### Proposed currencies

| Currency | Earned from | Spent on | Unlocks |
| --- | --- | --- | --- |
| **Pips** | Every roll | Dice, helpers, basic upgrades | Start |
| **Tokens** | Combos | Luck and combo upgrades, mystery dice bags | Combos |
| **Shavings** | Merging (a byproduct) | Face editing | Face editing |
| **Gold** | Gold faces, Candy theme, visitors | Rare dice, themes, special faces | Special faces |
| **Embers** | Prestige layer 1 | Permanent bonuses | First prestige |
| **Sigils** | Prestige layer 2 | Layer 2 upgrades | Layer 2 |
| **Legends** | Prestige layer 3 | Layer 3 upgrades | Layer 3 |
| **Event tokens** | Seasonal events | Limited seasonal dice and decor | Seasonal events |

All names are **[Proposed]** and easy to rename.

---

## 15. Upgrades

**[Decided]** Simple upgrades (roll speed and multipliers) come early. Face editing comes later as a depth layer (Q11).

### Upgrade categories [Proposed]

| Category | Examples | Cost curve |
| --- | --- | --- |
| Per die type | Roll speed, payout multiplier, manual bonus | Base × 1.15^level |
| Helpers | Hire, speed, role effects | Base × 1.18^level |
| Shop | Bigger table, offline cap, visitor rate | Hand-tuned steps |
| Luck | Bias, floor, pity | Tokens, base × 1.25^level |
| Merge | Retention bonus, merge discount, auto-merge | Pips and Shavings |

### Purchase prices [Decided direction, numbers from M1 tuning]

| Die | Hand price (buy it into your hand) | Shelf price while it is your hand die | Shop growth per die's worth bought |
| --- | --- | --- | --- |
| Coin (Goblin groat) | n/a | 2 | 1.32× |
| d4 | 1,500 | 1,000 | 1.27× |
| d6 | 1 million | 70,000 | 1.3× |
| d8 | 150 million | 67 million | 1.34× |
| d10 | 9.5 billion | 110 billion | 1.39× |
| d12 | 21 trillion | 360 trillion | 1.43× |
| d16 | 8.4e16 | 6.5e16 | 1.45× |
| d20 | 1.7e19 | 1.3e19 | 1.38× |
| d24 | 8.5e21 | 2.7e21 | 1.38× |
| d30 | 1.8e24 | 6.3e23 | 1.38× |
| d60 | 4.1e26 | 8.1e25 | 1.31× |
| d100 | 8.8e28 | 5e28 | 1.31× |

The prices were tuned three times on 2026-12-09: for the 12-die ladder, again from the d16 on after mystery bags went in (section 10b), and again from the d6 on after goal rewards were cut (section 18b), each time to hold the pacing curve of section 21. The last pass halved the d6 shelf price and lowered the d8 to d12 prices to make up for the smaller early goal rewards.

**[Built 2026-12-09 for the late-game pacing ask; rule Proposed] One shared shop price.**

- The whole shelf follows **one price level**, set by the type of die in your hand. It starts at that type's shelf price, and every die's worth you buy multiplies it by the growth in the table.
- A **smaller die costs its fair share** of the hand's type: the price of the hand's type divided by how many of the small die merge into one. Eight Rough d4 make a d6, so a d4 costs an eighth of a d6. Buying small and merging up costs the same as buying big; small dice simply let you spend sooner.
- The Smith's refunds are counted in: with refunds every merge needs fewer dice, so each small die is worth, and costs, a little more.
- When a **new type of die reaches your hand** (bought or merged), the shop settles at that type's shelf price.
- The shop stocks the hand's type and the **three types below it**. Older dice leave the shelf (the ones you own stay in the pile).

**Why.** The rule before this one priced every type on its own ("each type costs more the more of it you buy"). Simulated players then differed by up to 10 times depending on which types they bought: the type just below the hand die was a bargain, old types were a trap, and a player who only bought the newest type waited up to 2 hours between purchases. With one shared price the type you buy stops mattering, the longest wait for a player who buys what they can afford is a few minutes, and the price table can be tuned one number at a time. The rule before that (a shared 10% counter that started again at each new hand die) is replaced too.

- Hand prices are high on purpose: the usual way up is **merging into the hand die** (section 8), and buying is the expensive shortcut.
- Haggling (an upgrade) takes 8% off every die price per level.

### Pip upgrades [Built in M1]

| Upgrade | Each level | First cost | Cost growth | Max |
| --- | --- | --- | --- | --- |
| Quicker table | Table rolls 5% faster (shows up at the d8) | 5M | 4× | 12 |
| Better payouts | Every die pays ×1.2 | 20 | 3.5× | 200 |
| Firm grip | Rolls you make yourself pay +50% | 60 | 3× | 20 |
| Lucky streak | +2% chance a die pays ×3 | 1,500 | 4× | 15 |
| Polishing cloth | Polished and Flawless dice pay +25% | 20,000 | 5× | 20 |
| Haggling | Dice cost 8% less | 50,000 | 6× | 10 |

**Roll speed stays slow until much later [Decided after M1].** Forest felt the dice sped up too fast. Speed upgrades now only show up once you have a d8, give 5% per level, and cost a lot. However many speed boosts stack up (Quicker table and Nimble fingers), a roll never takes less than **half of the die's base roll time**. Pip's later levels raise all payouts by 20% instead of rolling faster.

### Token shop [Built in M1]

Tokens come from the token coin, which pays on every flip by the face it lands on (heads 2, tails 1), and from combos (section 12).

| Upgrade | Effect | First cost | Growth | Max |
| --- | --- | --- | --- | --- |
| Sharp eyes | Combo bonuses +10% | 10 | 2.5× | 20 |
| Loaded table | +4% chance a die rolls twice and keeps the higher | 25 | 3× | 12 |
| Pity | After 3 low hand rolls in a row, the next lands on the top face | 150 | one-time | 1 |

---

## 16. Offline progress

**[Decided]** Offline progress is **generous but capped**, and upgrades raise the cap (Q18).

**[Proposed]** details:
- Offline earnings use the full helper income rate, simulated with the same math as live play. Manual bonuses are not included.
- The base cap is 8 hours, and upgrades and the Banker can raise it to 24 hours.
- On return, a cozy "while you were away" card shows the earnings, the best combo and any visitors who left gifts.
- Merging does not happen offline unless auto-merge is unlocked.

---

## 17. Prestige and reset layers

**[Decided]**:
- After a long climb through the dice tiers, prestige is a reset **back to the coin** (Q12).
- Prestige gives **a mix of** a permanent currency, new dice shapes that persist, and permanent shop expansion (Q30).
- The first run before the first prestige takes **a day or more** (Q17).
- There will be **three or more nested reset layers** (Q48), each going **deeper into dice: craft, then mastery, then myth** (Q49).
- Players are encouraged to reset by **all three**: growth slows down, a preview shows what the reset gives, and some content can only be reached through prestige (Q50).

### Layer 1: Craft ("Recast") [Proposed]

- **Resets:** dice, Pips, Tokens, Shavings, per-die upgrades and helper levels.
- **Keeps:** Embers, shop expansions, discovered themes (in the collection), achievements and prestige-unlocked dice shapes.
- **Embers gained:** based on the best die reached and total Pips earned, for example Embers = floor((total Pips / 1e9)^0.4) + 5 × (highest tier reached). The preview shows this number live.
- **Embers buy:** permanent multipliers, starting helpers, higher starting dice, extra theme slots, a starting retention bonus, and the oddities d13 and the mirrored die.

### Recast as built [M1]

- Unlocks once the hand die reaches a **d20** in the current run [Audit fix: it was the d8, about minute 5, which cut the first run short].
- **Embers gained** = floor((Pips earned this run / 1e9)^0.4) + 5 × (tiers from the d20 up that you reached). The button shows the number live.
- Embers have one use: perks. The old passive +2% to all payouts per Ember ever earned was removed, because it paid twice for the same Ember (Kindling already multiplies every die).
- **Resets:** Pips, Tokens, dice, upgrades, helpers and Token upgrades. **Keeps:** Embers, perks, settings, lifetime stats.

| Ember perk | Effect | First cost | Growth | Max |
| --- | --- | --- | --- | --- |
| Kindling | Every die pays ×1.5 | 2 | 2× | 40 |
| Old friends | Start each run with Pip the Roller hired | 5 | one-time | 1 |
| Head start | Start each run with a better die in hand (d4, d6, d8) | 10 | 5× | 3 |
| Warm coals | Offline cap +4 hours | 3 | 2× | 4 |
| Nimble fingers | Table rolls 8% faster (never below half the base roll time) | 4 | 2.5× | 5 |

### Layer 2: Mastery ("Ascend") [Proposed]

- **Resets:** everything in layer 1, including Embers.
- **Keeps:** Sigils and all mastery unlocks.
- **New systems:** dice mastery (each die type gains XP from rolls and unlocks perks), d1000, and dice that produce more than one result per roll.

### Layer 3: Myth [Proposed]

- **Resets:** layers 1 and 2.
- **Keeps:** Legends.
- **New systems:** mythical dice with rule-breaking effects, such as a die that rolls other dice, a die whose faces change each roll, or a die tied to the shop's history. The shop gets a matching visual transformation.

More layers can be added later if play shows they are needed.

### Growth wall [Proposed]

Cost curves steepen past the d20 so that, without prestige, a run's income growth slows to a crawl after roughly 48–72 hours. The reset preview makes the trade clear when resetting becomes worth it.

---

## 18. Visitors and seasonal events

**[Decided]** The game has **both random shop visitors and seasonal events** (Q51). Visitors offer **a mix of trades and deals, quests and requests, and gifts and luck** (Q52).

### Visitor types [Proposed]

| Visitor | Offer | Example |
| --- | --- | --- |
| Traveling merchant | A trade or deal | "A crystal d8 for 40% of your Pips?" |
| Collector | A request (quest) | "Show me a straight of 5 within 10 minutes; I'll reward you." |
| Old gambler | Gifts and luck | Leaves a temporary +50% luck burst. |
| Apprentice | A gift | Leaves a free themed die. |
| Odd stranger | A rare oddity | Offers a d3 or d7 for Gold. |

**[Proposed]** rules: a visitor arrives every 5–15 minutes while playing and waits about 3 minutes. While offline, at most one visitor waits for you, leaving a gift. Visitors never punish you for missing them.

### Seasonal events [Proposed]

Holiday themes and limited dice return yearly, for example a frost theme in winter or a pumpkin die in autumn. They are earned with event tokens and never sold for money. Events are an ongoing-content feature, so they can come after the core game is stable.

---

## 18b. Goals and cheers [Built after M1 from Forest's ask; details Proposed]

Forest asked for **"fixed pacing and dopamine Cheerios"**, read as: fix the pacing, and add small rewarding cheers. The goals and cheers below are Claude's take on that and are open to change.

### Goals

There is always one goal at the top of the table, with a progress bar and a reward. When it is done, the goal glows and a **Claim** button pulses; claiming plays a fanfare, throws confetti and starts the next goal.

- The goals follow the run: earn some Pips, have more dice in the pile, buy more upgrade levels, roll a good combo, hire each helper as they arrive, and get each die type in your hand at Rough, Polished and Flawless. After a Flawless d100, they keep coming (earn, upgrade, combo, pile).
- Targets set themselves when a goal starts: "earn" is about half a minute of rolling, "pile" is two more dice, "upgrades" is three more levels, "combo" is a little better than your recent average.
- **Reward [Decided by Forest 2026-12-09: rewards must not be too much money for the time they show up]:** a goal pays **a twentieth of the Pips you earned while working on it** (offline earnings left out), at least 2 seconds and at most 20 seconds of what the table makes now. Goals pay nothing in the coin stage [Decided by Forest: less bonuses in coin stage]. Goals for a new die type also give 5 Tokens per die step, and combo goals give 5 Tokens.
- **Why the reward changed.** The first rule paid about 10 table rolls' worth per goal, whatever the goal took. In the first 10 minutes goals come every few seconds, so goal rewards were more than half of all Pips a new player earned. A goal that finished on the roll that brought a new die also paid out at the new die's rate. Under the new rule goal rewards are about a tenth of the Pips earned in the first hour and about 1% after that, and a reward never outruns the time it took. The early dice prices were lowered to keep the early pace (section 15).
- Goals and bag trade-backs are the only rewards that pay out; the banners, fanfares and confetti (below) are cheers only and pay nothing.
- Goals restart with each Recast.

### Cheers

| Moment | What happens |
| --- | --- |
| New die type in your hand | Big gold banner ("A d8!"), fanfare, lots of confetti, a burst of glints and rings on the table, a small camera bump, every helper hops |
| Hand die gets a better grade | Banner ("Polished d8"), rising notes, confetti, glints |
| Huge combo (×1.8 or more, at most every 10 s) | Blue banner with the combo names, notes, glints, camera bump |
| New best roll (20% over the run's best, at most every 20 s) | Small banner with the amount |
| Buying, hiring or merging | Gold glints around the button and a "ka-ching" |
| Goal claimed | Fanfare and confetti from the Claim button |
| Payouts | Bigger than usual payouts show bigger numbers; the Pips counter counts up and jumps on big gains |
| Something becomes affordable | Its button catches the light every few seconds |



**[Decided]** All three are planned for later, after the core loop and prestige work (Q24).

- **Achievements:** milestones with small permanent bonuses, shown on a trophy wall in the shop.
- **Dice collection book:** an illustrated book of every die type, theme, oddity and helper, with discovery progress and flavor text.
- **Challenge runs:** special-rule runs with permanent rewards, for example "one die only", "no helpers" or "themes always lost on merge".

---

## 20. Presentation: art, camera, UI, audio

### Art [Decided: soft stylized 3D, Q19]

**[Proposed]** guidelines:
- Rounded, slightly chunky dice with soft bevels and warm materials.
- Clean, readable faces with pips on d6 and numerals on others.
- Each theme gets a clear material and color identity, with colorblind-safe palettes and patterns as a backup cue.
- Warm lamp lighting, soft shadows and a gentle depth of field.

### The look as built [Built after M1 from Forest's ask; details Proposed]

Forest asked for a cozy dice shop, a better table, better helpers, nicer dice and better rendering. All of it is drawn in code, so the game still ships as one file with no images.

- **The shop.** The table stands in a small wood-panelled shop: a plank floor with a red rug, shelves along the back wall with jars of dice, books, display dice and coin stacks, a window onto a night sky, a shop sign, two candles, the flicker of a hearth off to the left and dust drifting in the lamp light.
- **The table.** A wooden rim with a polished bumper, a brass inlay, and green felt with a stitched border and a pip emblem. It stands at waist height on a pedestal.
- **Helpers.** Drawn from the waist up with arms reaching to the table edge, their prop held in both hands, soft shading and eye glints. They stand just behind the rim, so the table hides their legs and they read as people gathered around it.
- **Dice.** Every die from the d8 up is a faceted solid with its number on each face, drawn in one go from one sheet of numbers per type; the d16, d24, d30 and d60 have their own shapes and colours (section 5). In table physics the d30 and d60 roll as balls and rock onto a face at the end, like the d100. The d6 is a rounded cube with carved pips. The d4 is read at the top corner, like a real one: each face shows every corner's value next to that corner. Grades differ in finish: Rough is matte, Polished has a lacquer coat, Flawless gleams and glows a little. Coins are metal and look like real coins, with 96 milled ridges cut into the rim: the five fantasy coins: a green Goblin groat (skull), a pink Pixie penny (star), a bronze Dwarf nugget (hammer), a blue Wizard moon (moon) and a red Dragon scale (sword), each with a raised rim, a ring of beads, an embossed emblem with its value under it on heads (tails shows 0) and a milled edge. The token coin is a brass arcade token with its payout, 2 or 1, printed on each face.
- **Rendering.** Glossy things reflect a soft room, bright things (sparkles, flames, gold) bloom, and the corners of the picture darken a little. Settings has a **Glow effects** switch. If the table runs under 24 frames a second for 8 seconds, the game switches the glow off once by itself and says so; it never overrides a choice the player made with the switch.

**Cost.** [Measured in a software renderer, which has no graphics card, so only the ratios mean anything.] With 15 dice the new look takes about 3 times the old frame time with the glow on and about 2 times with it off; table physics adds nothing to drawing. The scene is small in absolute terms: about 20,000 triangles and 140 draw calls with 15 dice, 250 with 41. Every d4 and d6 is drawn in one go (one sheet of faces each), and the shelf props are baked into three meshes. Frame rate on a real device is still to be measured by Forest.

### Camera [Proposed]

A slightly elevated three-quarter view of the table. The camera pulls back slowly as the pile grows and as the shop expands. The player can orbit a little, but not freely.

### Layout [Decided: scene plus side panels, Q45]

```
+-----------------+----------------------------+-----------------+
| LEFT PANEL      |                            | RIGHT PANEL     |
| Shop / Upgrades |        3D SCENE            | Helpers         |
| Dice to buy     |   (table, dice, helpers)   | Merging         |
|                 |                            | Themes / Combos |
+-----------------+----------------------------+-----------------+
| Currencies bar        |   Combo feed   |   Settings, save     |
+------------------------------------------------------------------+
```

Panels can collapse so that the scene can fill the screen for pure watching.

### Audio [Decided: central to the feel, Q21]

**[Proposed]**:
- Dice clatter with several variations per material: wood knocks, crystal chimes, brass clinks.
- Soft chimes for payouts, rising in pitch for bigger combos.
- Ambient music: a warm, low-key loop for each shop stage and each reset layer.
- Shop ambience such as the hearth, murmurs and doors, which grows as the shop grows.
- Separate volume sliders for music, effects and ambience.

### Accessibility [Proposed]

Reduced-motion mode (fewer tumbles and more abstract results), colorblind-safe theme cues, a text size setting, and full keyboard control.

---

## 21. Onboarding and pacing targets

### Onboarding [Decided: learn by doing, Q46]

No text tutorial. The coin flip leads directly into the first hire, and gentle hints appear as each new system unlocks.

**[Proposed]** first minutes:
1. The screen shows only a coin on a table and a soft hint: "Click to flip."
2. After a few flips, the "Buy a d4" button appears.
3. The coin moves aside, and the "Hire someone to flip it" button appears.
4. Each new system's panel slides in only when it unlocks, with a one-line hint.

### Measured pacing in M1 [simulated active player, no Recast]

**Before the pacing fix:** d8 14 minutes, d10 48 minutes, d12 2.5 hours, d20 5.5 hours, but with 30 to 60 minute stretches after the d8 where nothing new could be bought.

**After the pacing fix and goals (8-die ladder, replaced below):** d8 5 to 6 minutes, d10 about 23 minutes, d12 35 to 55 minutes, d20 about 1 to 2 hours, d100 about 2.5 to 4.5 hours. A later test showed the d100 could fall in about 1 hour for a merge-focused player and 12 hours or more for a cheapest-first player.

### Measured pacing on the 12-die ladder [2026-12-09, simulated, no Recast, mystery bags in play, smaller goal rewards]

Forest said yes to slowing the late game so that every play style takes a day or more to reach the d100, keeping the early pace. Ten simulated players, two seeds each, time from a fresh start to each new die in hand. Every player also buys mystery bags with spare Tokens (section 10b), and goals pay the smaller rewards of section 18b:

| Play style | d8 | d10 | d12 | d16 | d20 | d24 | d30 | d60 | d100 | Longest wait |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Checks the shop every minute | 4m to 5m | 21m | 41m | 1.1h to 1.2h | 1.9h to 2.8h | 5.1h to 5.2h | 7.7h to 13.7h | 14.0h to 18.8h | 22.9h to 26.1h | 3m / 4m |
| Checks the shop every 10 minutes | 6m | 50m | 2.0h | 3.5h to 3.8h | 5.5h to 6.7h | 6.8h to 9.0h | 10.0h to 14.5h | 19.3h to 22.8h | 26.5h to 28.8h | 20m / 10m |
| Checks in less and less often, down to hourly | 6m | 25m to 26m | 46m to 47m | 1.4h to 1.5h | 2.4h to 3.5h | 4.9h to 8.3h | 11.3h to 14.2h | 24.0h to 26.0h | 31.0h to 34.0h | 1.0h / 1.0h |
| Always buying, never saves up | 4m | 27m to 29m | 53m to 57m | 2.4h to 3.0h | 3.9h | 7.2h to 13.2h | 11.5h to 21.7h | 28.8h to 43.3h | 46.0h to 55.7h | 3m / 4m |
| Always buying, saves 2 minutes for the next die | 4m | 22m to 31m | 28m to 38m | 1.4h to 3.1h | 2.2h to 5.6h | 3.6h to 7.5h | 6.5h to 13.4h | 11.0h to 20.0h | 28.4h to 35.3h | 2m / 2m |
| Always buying, saves 10 minutes for the next die | 6m | 35m to 39m | 53m to 1.0h | 1.6h to 1.7h | 2.1h to 2.3h | 6.1h to 6.8h | 11.6h to 11.8h | 21.7h | 34.5h to 43.2h | 9m / 11m |
| Always buying, upgrades before dice | 5m to 6m | 14m to 15m | 32m to 36m | 1.6h to 3.3h | 4.1h to 4.2h | 5.3h to 6.4h | 9.5h to 10.3h | 16.8h to 20.5h | 27.7h to 36.1h | 2m / 1m |
| Only buys the newest die type, saves 2 minutes | 6m | 31m to 32m | 58m | 7.0h to 7.4h | 10.3h to 11.6h | 17.7h to 18.6h | 26.5h to 39.7h | 46.6h to 52.1h | 65.6h to 73.9h | 8.0h / 7.5h |
| Only buys the newest die type, saves 10 minutes | 7m | 36m to 37m | 1.6h | 3.5h to 3.8h | 7.0h to 9.8h | 12.0h to 22.3h | 21.5h to 38.5h | 34.9h to 62.0h | 45.2h to 93.5h | 4.7h / 13.4h |
| Only buys the newest die type, never saves (worst case) | 6m | 29m | 1.9h | 7.3h to 12.2h | 16.1h to 24.0h | 37.2h to 42.0h | 57.8h to 66.3h | 91.8h to 118.7h | over 130h | 24.4h / 12.8h |
| **All styles but the worst case** | 4m to 7m | 14m to 50m | 28m to 2.0h | 1.1h to 7.4h | 1.9h to 11.6h | 3.6h to 22.3h | 6.5h to 39.7h | 11.0h to 62.0h | 22.9h to 93.5h | |
| **Middle (geometric mean)** | 5m | 28m | 55m | 2.5h | 4.3h | 8.1h | 14.3h | 25.2h | 38.7h | |

- **Most styles reach the d100 in 1 to 2.5 days** (23 to 56 hours of play, middle about 39 hours). Only the player who checks the shop every minute around the clock gets under a day, at 23 hours in one of two runs.
- **The early pace is kept:** the d8 in 4 to 7 minutes and the d10 in about 15 to 40 minutes for anyone at the table (a player who only looks every 10 minutes gets it at about 50 minutes).
- **Players who only ever buy the newest die type** are the slow edge: 45 to 94 hours to the d100, with big swings between runs. They keep a thin pile, so they get stuck waiting on one expensive die at a time. Smaller goal rewards hit them hardest. Real players buy whatever die they can afford, so this is listed as an edge, not a target.
- "Longest wait" is the longest time between two purchases. Players who buy the best die they can afford never wait more than a few minutes, because a smaller die is always within reach.
- The worst case (only ever buys the newest type and never saves up) keeps no pile, so it rolls almost no combos and earns few Tokens. It is listed to show what the pile is worth, not as a way anyone is expected to play.
- **History.** The curve was first tuned without bags (23 to 60 hours, middle 38.5 hours). Bags made the climb about a third faster, so the late prices were raised. Then goal rewards were cut (they had been more than half of all Pips in the first 10 minutes), which slowed the d10 from about 27 to 39 minutes, so the early prices were lowered and the rest re-tuned. Earlier tables are in the project files (`pacing/final-curve.md`).
- The simulator and the price tuner are in the project files under `pacing/` (`pacing-sim-v2.ts`, `pacing-tune-v2.ts`).

### Pacing targets [Decided: slower overall; numbers Proposed, tune in playtesting]

Forest chose **slower overall** pacing, with the first prestige after about **2–3 days** of play. The very first steps stay quick so the opening hooks, and everything after stretches.

| Milestone | Target time from a fresh start |
| --- | --- |
| Extra coins and grade merging | within the first minute |
| First d4 (bought or merged) | 2–3 minutes |
| First helper | 5–10 minutes |
| First d6 | about 20 minutes |
| Combos matter (several dice) | 1–1.5 hours |
| First d8 | about 2 hours |
| Themes unlock | about 4 hours |
| Visitors unlock | about 6 hours |
| Face editing and auto-merge unlock | 8–12 hours |
| First d12 | about 20 hours |
| First d20 | about 36 hours |
| First prestige feels worth it | 48–72 hours |

Offline progress (section 16) is what makes this pace comfortable: a player who checks in morning and evening still advances steadily.

---

## 22. Open questions

1. ~~Reconciling "the coin sits aside with a helper" and "all dice roll in a pile"~~: resolved. First a separate side shelf, then (after playing M0) the shelf was removed and old dice join the pile (section 8).
2. ~~Whether helper roles unlock one at a time or several early~~: resolved. One at a time with systems (section 7).
3. The exact 3D dice cap, to be measured in the prototype (section 8).
4. ~~Whether the d10 uses faces 0–9 or 1–10~~: resolved. 0–9, like percentile dice (section 5).
5. Final currency names (section 14).
6. Final theme list and effects (section 10).
7. Combo bonus numbers and the diminishing-returns curve (section 12).
8. Layer 2 and layer 3 details (section 17).
9. ~~Whether auto-merge exists, and how early~~: resolved. Mid-game, from a Smith upgrade (section 9).
10. Desktop wrapper choice (Tauri or Electron) when the time comes.
11. The final game name.
12. Monetization if sold someday: **[Decided] undecided for now.** Keep the design free of any monetization mechanics, so a choice can be made near release without rework.

---

## 23. Technical architecture [Proposed]

### Stack

| Part | Choice | Why |
| --- | --- | --- |
| Language | TypeScript | Safety for complex game math |
| Build | Vite | Fast dev server, simple static builds |
| Rendering | Three.js with instanced meshes | Mature WebGL library; instancing allows many dice |
| Physics | **[Decided] Both, as a setting.** Scripted tumbles by default; a "Table physics" toggle (cannon-es) makes the visible dice really roll, bounce and knock into each other | Forest asked for real rolling as a toggleable mode; the scripted mode stays as the light option |
| Big numbers | break_eternity.js (or break_infinity.js) | Idle numbers go far past 1e308 |
| Audio | Web Audio through a small wrapper (for example Howler.js) | Many layered sounds, low latency |
| UI | Plain HTML and CSS panels over the canvas (or a small framework such as Preact) | Panels are easier as HTML than in 3D |
| Tests | Vitest for the game logic | The math must be testable without rendering |

### Physics table mode [Decided: toggle; how it works]

- The game logic still decides every result first, so offline progress, helpers and balance are the same in both modes.
- When the table is thrown, the whole throw is simulated ahead of time (a few milliseconds to tens of milliseconds), then played back. Each die is drawn through one of its shape's own rotational symmetries, chosen so the decided face lands on top. The shape never visibly jumps, and the labels switch a few frames into the throw while the die spins fastest.
- Dice stay where they land and are thrown from there next time, so the table looks lived in. An invisible rail keeps them on the felt.
- A die or coin that settles on its edge gets a small nudge to tip over, so every result reads clearly.
- Knocks play the clatter sound, loudest first, at most a few per frame.
- The stress test readout shows how long the last physics throw took to simulate.

### Structure

```
src/
  core/         pure game logic: state, ticks, rolls, payout, merging, themes, combos, prestige
  data/         die, theme, helper, upgrade and combo definitions as data tables
  render/       Three.js scene, dice meshes, animations, abstract-pile mode
  ui/           side panels, currency bar, settings, popups
  audio/        sound manager and sound sets
  save/         save, load, export, import, version migrations
  main.ts
```

### Key rules

- **Logic and rendering are separate.** The core runs at a fixed tick (for example 10 per second) and knows nothing about 3D. The renderer only shows what the core decided.
- **Results first, animation second.** The core picks each face, and the animation lands on it (section 6).
- **Offline equals online.** Offline progress runs the same core math in large steps.
- **Data-driven content.** Dice, themes, helpers and combos live in data tables so balancing doesn't need code changes.
- **Saves:** JSON in localStorage, autosaved every 30 seconds and on tab close, with a schema version and migrations. Export and import use a compressed text string. Cloud sync can later reuse the same format.

---

## 24. Prototype and milestone roadmap [Proposed]

### M0: Prototype (prove the feel)

- A cozy table scene with one tumbling coin, soft lighting and placeholder sounds.
- Manual flip, face value times multiplier, and a speed upgrade.
- Buying a d4 and a d6, both by direct purchase and by merging.
- One hireable roller and capped offline earnings.
- A debug stress test spawning 25, 100 and 300 dice, to measure and set the 3D cap.

**Not in M0:** themes, combos, face editing, prestige, visitors and audio polish.

### M1: built 2026-12-08 (stage 1 of "the rest of the game")

The whole ladder from coin to d100 with real shapes (d8, d10 kites, d12, d20, d100 ball), the table physics toggle, no side shelf, hand die grades and merging, helper characters with portraits (Roller, Banker, Luck-charmer, Combo-spotter, Smith), six Pip upgrades, combos with Tokens and a Token shop, auto-merge, and Recast with Embers and five perks.

**Next:** stage 2 adds themes and synergy (with the Smith's retention bonus), face editing with Shavings and the Carver, visitors with the Greeter, and Gold. Stage 3 adds achievements, the collection book, challenge runs, seasonal events, and layers 2 and 3.

### Later milestones

| Milestone | Content |
| --- | --- |
| M1: Core ladder | Coin to d12, all helper stations, upgrades, offline progress, save and export, number format setting |
| M2: Pile systems | Merging fully, themes with retention and synergy, combos, abstract pile mode, the Tokens and Shavings currencies |
| M3: Depth | Face editing (both stages), luck shaping tools, remaining helper roles, d20 and d100 |
| M4: Prestige 1 | Recast, Embers, shop expansion, oddities, the growth wall and reset preview |
| M5: Life | Visitors, achievements, collection book, real audio and music |
| M6: Deep meta | Layers 2 and 3, challenge runs, seasonal events |
| M7: Release prep | Balance pass, accessibility, polish, optional desktop wrapper |

---

## 25. Decision log

Every answer from the planning session on 2026-12-08, in order.

| # | Question | Forest's answer |
| --- | --- | --- |
| 1 | What should playing feel like? | Cozy and hypnotic, plus a nerdy math toy |
| 2 | Physical dice or abstract UI? | Physical 3D dice |
| 3 | How many dice at the start? | Just one |
| 4 | How should a roll feel? | Answered with a new idea instead: you start with a coin you flip, then get a d4, then a d6 |
| 5 | How does the coin become dice? | It evolves up the ladder (coin, d4, d6) |
| 6 | What happens to the coin when you upgrade? | It is replaced by the die, but you can hire someone to flip it automatically |
| 7 | Who is the helper? | Answered: the same applies to every previous die |
| 8 | What happens to the helper when you upgrade? | Answered: the coin sits aside and the helper flips it |
| 9 | Does the old die keep paying out? | Yes, the helper flips it for income |
| 10 | What do dice pay? | Face value times multipliers |
| 11 | What can you spend on? | Both: speed and multipliers early, face editing later |
| 12 | What happens at the top die? | Both: new dice tiers, then optional prestige |
| 13 | Platform? | Browser first, others later. Also: you unlock extra dice over time, rolled together, eventually a whole bunch |
| 14 | Should combos be part of the game? | Yes, a core system |
| 15 | How should many dice look? | 3D up to a cap, then abstract |
| 16 | How many currencies? | Several over time |
| 17 | First run length before prestige? | A day or more |
| 18 | Offline progress? | Generous but capped |
| 19 | Art style? | Soft stylized 3D |
| 20 | Who writes the code? | Claude builds, Forest steers |
| 21 | Sound and music? | Central to the feel |
| 22 | Audience? | Personal now, could be sold someday |
| 23 | Story? | Light flavor and characters |
| 24 | Extras? | Achievements, collection and challenges, all eventually |
| 25 | Luck vs predictable math? | Luck you can shape |
| 26 | Setting? | A dice shop or tavern |
| 27 | How active is the game? | Manual early, auto later |
| 28 | How does face editing work? | Both, in stages |
| 29 | Helper kinds? | Distinct roles |
| 30 | What does prestige give? | A mix of currency, dice shapes and shop expansion |
| 31 | Big number display? | Player's choice |
| 32 | Saving? | Local now, cloud later |
| 33 | Game name? | Decide later |
| 34 | Which dice types exist? | Classic plus oddities, plus themed dice whose effect amplifies with more of the same theme |
| 35 | How does theme synergy work? | All of these, layered |
| 36 | How is a big pile managed? | Automatic pile: all owned dice roll |
| 37 | How do you shape the pile? | Buy and merge dice |
| 38 | What does merging do? | Merge into the next die type |
| 39 | Merging vs the early coin, d4, d6 steps? | Both paths: buy directly or merge |
| 40 | How many dice per merge? | Grows up the ladder |
| 41 | Do merged dice keep their theme? | Each theme has a chance to be kept and can be lost |
| 42 | How to influence retention? | Both: more same-theme dice and helper bonuses |
| 43 | First themes? | All styles, mixed |
| 44 | How do themes become available? | All of these: shop, merges and unlocks |
| 45 | Screen layout? | Scene plus side panels |
| 46 | Onboarding? | Learn by doing |
| 47 | 3D dice cap? | Decide by prototype |
| 48 | How many reset layers? | Three or more (the helper starting roles question was shelved) |
| 49 | What is each layer about? | Going deeper into dice |
| 50 | What motivates a reset? | All of these: slowdown, preview and gated content |
| 51 | Events? | Both random visitors and seasonal events |
| 52 | What do visitors offer? | A mix of trades, quests and gifts |
| 53 | Fail states? | Never lose anything |
| 54 | Speed controls or time-skips? | Neither |
| 79 | Token coin | Forest: Tokens come from a separate coin flip with a coin that looks like an arcade token. Built: a brass arcade token flips beside the dice every roll once a d4 is in hand. Forest then asked that it pay on every flip, by the face it lands on: the number printed on the face (heads 2, tails 1), with combos paying their Tokens on top. After the audit the face number is multiplied by the roll's combo bonus, so combos still drive Token income. This raises Token income by 1.5 a roll or more; the two numbers are `BAL.tokenFaceHeads` and `BAL.tokenFaceTails` |
| 83 | Audit fixes | Forest said do all of a code audit's fixes: three mystery themes instead of twelve (the other nine repeated numbers owned elsewhere); the token coin kept but its face pay is multiplied by the combo bonus; Recast moved from the d8 to the d20 and the passive Ember bonus removed (one multiplier channel); the Bank opens with Marlo; one owner per stat (Marlo no longer pays all payouts, Pip +30% a level instead of +20%, Wren no lucky chance, Tobble no combo bonus); one `dieLabel` for die names |
| 82 | Helper quirks | Forest asked to rethink locked-in features and chose helper quirks first. Pip leans every coin and the token coin towards heads (+3% a level), Marlo's bills pay +25% interest a level, Tobble makes the token coin +10% likelier to land heads on a combo, Old Marrow's merges pay 2% of a table roll a level. Wren has no quirk yet. Numbers: `BAL.pipHeads`, `bankerInterest`, `spotterHeads`, `smithMergeBonus` |
| 81 | Fantasy main coins | Forest: "replace with fantasy coins only". The five main coins are now the Goblin groat, Pixie penny, Dwarf nugget, Wizard moon and Dragon scale (same values, merges and prices as before); the separate Coin case was removed. Saves from the Coin case build lose any case coins |
| 80 | Opening pace | Forest got the d6 in under 10 minutes and said so; d4 and d6 prices raised: d4 about 4 to 9 minutes (the coin stage), d6 about 8 to 12, d8 11 to 15, d10 23 to 36. Forest later asked to shorten only the opening: the first coins bought are cheaper (first Goblin groat 10 instead of 15) and the discount fades out over the first 6 coins, so the whole coin stage stays as long |
| 78 | Coin denominations | Forest tried 0.05 to 1 in six steps, then went back to 0.1, 0.3, 1 so numbers merge cleanly (the 3 and 9 coins stay; they became the Wizard moon and Dragon scale when the coins turned fantasy); coins can be bought in every size in the coin stage and leave the shop at the d4; goals pay nothing in the coin stage |
| 55 | Coin values (after playing M0) | Coin is 0/1; bought coins are small change (Goblin groat 0.1, Pixie penny 0.3, Dwarf nugget 1) |
| 56 | Pacing (after playing M0) | Too fast at first, then a much slower curve was "impossible"; went back and re-tuned in between |
| 57 | Table physics | Dice should really roll and knock into each other, as a toggle |
| 58 | The rest of the ladder | Add every die up to the d100 |
| 59 | The main die | Gets grades and merges with pile dice |
| 60 | Dice sizes | All the same size |
| 61 | Side shelf | Removed; old dice join the pile |
| 62 | Helpers | Other characters who help you, drawn as 2D people |
| 63 | Scope | Build the rest of the game in the doc, in stages |
| 64 | Auto-merge | Old Marrow pulls the merging dice over, fuses them, and passes the result back |
| 65 | Roll speed | Speed stays slow until much later: upgrades from the d8, 5% each, floor at half the base roll time |
| 66 | Helpers | Every helper visibly does their job at the table, like Old Marrow's merging |
| 67 | Pacing | Forest asked to fix the pacing; built: the pile price counter resets at each new hand die, so new dice come at a steady, roughly doubling rhythm |
| 68 | Feel | Forest asked for "dopamine" moments; built: goals with rewards, banners, confetti, sparkles and sounds |
| 69 | Look | Forest asked for a cozy dice shop, a better table, better helpers, nicer dice and better rendering; built as described in section 20, with a Glow effects switch |
| 70 | More tiers | Forest asked for more coin and dice tiers and chose new coins and new dice shapes; built: Platinum and Crown coins, and the d16, d24, d30 and d60 |
| 71 | Late-game pacing | Forest said yes to slowing the late game so every play style takes a day or more to the d100; measured: 1 to 2.5 days |
| 72 | Shop prices | To close the gap between play styles the shop now follows one shared price, a small die costs its fair share of a big one, and the shop stocks the four newest types [rule Proposed, Forest has not played it yet] |
| 73 | Mystery dice bags | Forest asked for mystery bags with themed dice, rarities and chasers; built: three bags for Tokens, five rarities, themed dice in sets, chasers, streak promises, stars, set synergy, a reveal with cheers, collection and odds screens; Forest chose collectible dice beside the pile |
| 74 | Mystery dice and Recast | Forest: mystery dice are part of your dice pool, so a Recast clears them (bag prices and streaks start again too) |
| 75 | Reward size | Forest: rewards must not be too much money for the time they show up. A goal pays a twentieth of what was earned while on it (2 to 20 seconds of income, a small boost; Forest later asked for less of a step); bag trade-backs return less than the die cost; early prices lowered to keep the pace |
| 77 | Manual roll | Forest: remove the initial bonus to rolling by hand (was +25%); Firm grip still adds to it |
| 76 | More mystery dice | Forest asked for more mystery dice types: six more themes (Obsidian, Ember, Frost, Moss, Cheese, Star), 60 dice in twelve sets |
