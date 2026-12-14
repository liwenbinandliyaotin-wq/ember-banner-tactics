# ⚑ Ember Banner — Turn-Based Tactics

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/liwenbinandliyaotin-wq/ember-banner-tactics/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/liwenbinandliyaotin-wq/ember-banner-tactics/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)

A complete, original turn-based tactics game in the browser. Command a squad
of four — Bram the Knight, Wren the Archer, Sable the Mage and Odile the
Healer — through three battles against the ash raiders: Ember Ford, the
Ashen Grove, and Bannerfall Keep.

## How it plays

- **Grid tactics**: 10×8 battlefield with forest (cover: −20% hit, −2 damage),
  hills (+10% hit, +2 damage, +1 range for ranged units), a river only the
  bridge crosses, and roads. Movement is Dijkstra over terrain costs.
- **Move → act**: teal tiles show move range (with path preview), red corners
  show attack range. Hover any raider for a full damage preview — damage,
  hit chance, lethality, and the counterattack you would take — before
  committing. Undo a move freely before acting.
- **Abilities on cooldowns**: Shield Slam (stun), Piercing Shot (ignores
  armour and cover), Fireball (splash), Mend (heal 13).
- **Enemy AI** scores every reachable tile × action: expected damage, kills,
  focus fire on the wounded, healer priority, terrain, and danger.
- **Campaign**: win a battle and the squad marches on partly healed; the
  victory screen grades your rank (S/A/B/C) with turns, damage, healing,
  kills and losses.
- **Controls**: mouse, or Tab / arrow keys + Enter, Q ability, W wait,
  U undo, E end turn, H help, M mute. WebAudio bleeps, no assets.
- **Deterministic**: `?seed=N` replays a battle; `?shot=start|play|end`
  renders the briefing, a mid-battle decision, and the victory summary.

## Run it

```sh
node serve.ts          # http://localhost:8080
node tests/simulate.mjs  # headless AI-vs-AI battle simulation + logic checks
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the hand-in
```

Static files only under `game/` — no build step, no network requests.
Source is split by job: `data.js` (classes, maps), `board.js` (rules),
`ai.js` (enemy decisions), `render.js` (canvas drawing), `main.js`
(input/flow), `audio.js`, `rng.js`, `shots.js`.

Built for the make.fun best turn-based tactics game bounty.
Join make.fun: https://make.fun/?ref=shfzq9y6
