# HexMachine: Worlds — design critique and build instructions

Written 2026-12-19 from: every file in `src/world`, `src/campaign`, `src/components`, `src/index.css`,
`docs/rules/ADAPTATIONS.md`, `docs/rules/PROPOSALS.md`, and all eight screenshots in `docs/screenshots/`.
I did not run the app; everything about motion, feel and performance is read from code, not seen.

Ground rules this document obeys:

- **No game mechanics are proposed in sections 1-3.** Everything there is presentation, layout, copy,
  camera, sound or record-keeping of things the engine already does. Anything that would need a rule is in
  section 4, labelled as my unapproved idea.
- **No fallback modes.** Every map recommendation is for the one 3D map.
- Where a proven game solves the problem, it is named and what to borrow is stated.

---

## 1. Verdict

**What works.** The hard part is done and it is good. The map is a real 3D model of real tabletop tiles,
laid by a real rulebook, with a painting shader that gives biomes, four distinct seasons, weather fronts,
cloth heraldry and realm-coloured roofs. The close-up realm shots (the snow-capped peak beside the castle,
autumn woods under rain, the winter realm) already look like a painted wargame table. The seasons read at a
glance from across a room. The rules sourcing (page references, Damon's rulings, interim rules marked) is
unusually honest. Nobody else has this: a campaign tracker whose map is the table.

**What is holding it back.** Four things, in order of damage:

1. **The map is a picture in a document, not the product.** In `1-spring-map.jpg` the 3D canvas is about
   55% of the screen, boxed in a cream panel, at a fixed 4:3, and inside it the continent takes perhaps
   half the canvas with flat dark-grey nothing around it. The best thing in the app is the smallest thing
   on the screen. Every strategy game that people call epic (Total War, Crusader Kings 3, Civilization 6)
   runs the map edge to edge and floats the interface on top.
2. **The identity is a lifestyle magazine.** Cream parchment, EB Garamond, hairline rules, square black
   buttons with tracked-out caps, `◆ ◆ ◆` ornaments. That is a tasteful wine list. The Iron Kingdoms is
   coal smoke, riveted plate, brass gauges, furnace glow, oil and blood. Not one pixel of the interface
   or the world says steam, iron or war. The world is a sunny pastoral under what the code itself calls
   "studio lights" (`renderer.ts`: RoomEnvironment, "like a painted model under studio lights"). That
   comment is the IKEA catalogue, stated outright.
3. **The app reports accounts, not a war.** The chronicle in every screenshot is led by lines like
   `R2 Asphyxious: +11 income − 1 upkeep = +10 WC (now 10)`. The one piece of story on screen (the Wasting
   Sickness, the Tithe Riots) is the same size and weight as the bookkeeping, sits below it, and refers to
   "the garrison at 2,-3". Nothing that happens leaves a mark on the map except a border colour. A player
   who misses a session cannot look at the map and see what happened.
4. **The map does not answer a player's questions.** Whose turn, where is my army, where can I go, what
   happens if I go there, who is winning: each needs reading a side panel. At whole-map zoom the realms are
   thin coloured outlines that vanish (find Cryx in `2-summer-map.jpg`); armies are a flag and a black disc
   a few pixels wide; there are no names, no hover, no camera help.

**Smaller but visible faults** (all in the screenshots):

- The turn guide has no CSS. `.turn-guide`, `.guide-step`, `.guide-sep`, `.guide-hint` are not in
  `src/index.css`, so it renders as one run-on line: "1 · March→2 · Battle→3 · Reinforce & End TurnSelect
  an adjacent hex…".
- Fortress tiles are flat grey (being fixed elsewhere; not covered further).
- Storm fronts draw as flat slate-grey lozenges and cotton-wool blobs floating over a grey void.
- Realm borders are a full-strength flat band of pure primary colour round every single hex, so a realm is
  a honeycomb of poster-paint blue, not a territory.
- Developer notes are in the player's face: the Winter panel says "The app does not run them: revenue is
  paid every round instead (your ruling)"; event names carry the source row in brackets ("Wasting sickness
  (Plague)"); the hex panel lists the Hexton tile code; the battle dialog always shows the same trollkin
  painting whoever is fighting.
- Army markers and settlement glyphs are Georgia text on black discs.
- No sound at all.

It is close. The engine, the tiles and the shader are the expensive 80%. What is left is direction:
decide the app is **a war table in a smoke-stained command room**, and make every surface agree.

---

## 2. Critique by area

### 2.1 UI layout and flow

| Problem | Evidence | Why it matters |
|---|---|---|
| Map boxed and small | `.hex-world { aspect-ratio: 4 / 3 }` inside `.map-wrap.panel` beside a fixed sidebar | The map is the product and gets half the pixels |
| Sidebar is a stack of equal-weight panels | `CampaignScreen.tsx`: PlayerCard, WinterPanel, RealmsTable, HexInfo, LogPanel in one column | The thing you just clicked (HexInfo) appears *below* the realms table, often below the fold; in the autumn shot the sidebar already scrolls |
| Marching is select on map, then find a button in the sidebar | `HexInfo` holds "March Here" | Eye and pointer travel across the screen for the most common action |
| End Turn is a small button in the header between two ghost buttons | `header-actions` | The most-pressed control is the least prominent; "New Campaign" (destructive) sits next to it at equal weight |
| Phase guidance is a broken text line | missing CSS | Players do not know what the app wants |
| 2-20 players is not designed for | Realms table is a plain table; 20 rows will push everything else off screen | Stated scope is grand campaigns |
| Modal battle dialog on parchment with fixed art | `BattleDialog.tsx`, `/art/trollkin-cannon.png` | The climax of every turn looks like a form |
| No between-session re-entry | App opens straight on the map | Campaigns are played weeks apart; nobody remembers the state |

How the proven games lay this out, and what to take:

- **Civilization 6 / Total War: Warhammer 3:** full-bleed map; a thin top bar for date and resources; one
  large End Turn control bottom-right that *changes its label to the thing still blocking you* ("Unit
  needs orders"). Borrow exactly that: the button should read `MARCH OR HOLD`, `FIGHT THE BATTLE`,
  `END TURN`.
- **Crusader Kings 3:** click a holding and its card opens at the bottom-left next to the map, with the
  actions on the card. Borrow: the hex card carries March / Found Capital, anchored near the map, never in
  a far column.
- **Battle Brothers:** events are illustrated cards that stop play, with the story on top and the
  mechanical effect in plain words underneath. Borrow for round events and battle results.
- **Twilight Imperium / Old World player aids:** one strip showing every player, in turn order, with the
  two or three numbers that matter. Borrow for the realm strip.

### 2.2 Information delivery

What a player needs at each moment, and what the app gives now:

| Moment | Needs to know | Now | Gap |
|---|---|---|---|
| Round begins | What changed: season, weather, events, income | Lines appended to the log | No moment; events scroll past unseen |
| My turn begins | Where my army is; where it can go; what each move does (battle, capture, regroup); weather there | Orange pulse on six neighbours; details only after clicking each and reading the sidebar | No hover, no intent icons, no camera move to my army |
| Choosing a hex | Terrain, settlement, revenue, owner, army there, weather, history | HexInfo rows incl. tile code | No history; rule page refs mixed with facts; far from the hex |
| Battle called | Points level, list limits, Terrain Table column, weather roll, scenario, who attacks | All present in the dialog, as five text sections | Not scannable at the table; nothing to send to the opponent; no help rolling the weather each round |
| Battle recorded | What changed | A log line | No on-map consequence beyond a border recolour |
| Any time | Who is winning, how long is left | "Round 5 of 14" plus a table of hexes, revenue and army | No ordering, no trend, no sense of the arc of the war |
| Coming back next week | The story so far | Scroll the log | No recap |

Also: revenue modifiers appear as a bullet under the player card, but the Revenue figure gives no
breakdown; a player cannot see *why* they earn 5. A hover breakdown (settlements + events − upkeep) is
standard (Civ's yield tooltips, CK3's income tooltip).

Rule citations ("p46", "(Peasant Revolt)") are valuable and should stay reachable, but as a "source"
affordance (small superscript mark that opens the citation), not inline in the story text.

### 2.3 Presentation of the world map

**Lighting and atmosphere.** One warm directional light, a neutral studio environment map at 0.45, pale
blue-grey fog (`0xb9c3c6`), ACES at 0.95, no post-processing. Result: even, clean, midday, shadowless in
feel. Nothing is ever dark, so nothing can glow. There is no vignette, no grade, no depth cue. The sky
shader is blue, though the camera rarely sees it.

**Palette.** Grass runs yellow-olive and saturated (`lush 0.39,0.44,0.20`, `steppe 0.64,0.53,0.29`); walls
are lime-wash cream; roofs terracotta, thatch, slate. It is a pleasant Tuscan countryside. Nothing is
sooty, bricked, rusted or industrial. Realm roofs at full primary colour (pure blue in the realm shots)
read as toy plastic because they have no weathering.

**The table.** A flat `0x2c2a26` disc. Holes in the continent and the ragged edge of the sea show it as
void. The sea is laid only where edges match, so the coast alternates between sea tiles and nothing. This
is the single ugliest thing in the whole-map shots and also the biggest free opportunity (see 3, Phase 3).

**Borders.** `terrainMaterial.ts` mixes the owner colour at 0.85 into a band on *every* owned hex's rim.
Interior edges are drawn the same as frontiers, so the eye gets a honeycomb. At whole-map distance the
band is under two pixels and realms disappear. Civ 6, Humankind and Total War all draw **only the outer
edge** of a territory as a crisp line with a soft gradient falling inward, and fade in a colour wash when
zoomed out (Paradox games switch from terrain to political colouring with distance).

**Markers.** Cloth flags are good and should be the template for everything. The black disc sprites
(`labelTexture`) with a Georgia numeral or a chess-rook glyph are placeholder UI floating in a painted
world. The army, the most important piece on the board, is a flag and a "35". Legendary sites are a `✦`
on a disc; ruins are a `✕`.

**Labels and scale.** No names anywhere on the map. No way to tell at a glance whose capital is whose
without knowing the colours. With 470 hexes and 20 players this will be unreadable.

**Camera.** MapControls with a single fit-to-map framing straight down-ish. No fly to the active army, no
focus on events, no tilt as you zoom in (Total War and Civ 6 both pitch toward the horizon near the
ground, which is where the tiles look best: compare the realm shots to the map shots). Good bones (damping,
polar limits) but the camera never directs attention.

**Weather.** The simulation is a real asset: it changes the battle. But the cloud layer is a flat sheet at
one height with a white-to-slate mix, so fronts are blobs; storm cores are dark ovals; there are no cloud
shadows on the land. Rain streaks in the realm shots are white and uniform, reading as scratches.

**Water.** Dark teal sheet, low env reflection. Rivers read well close up. The sea is flat and lifeless at
map scale.

**Seasons.** Genuinely good. Winter only whitening the cold north is right and striking. The change is a
snap, though (uniform set in `updateSky`), and the lighting hardly shifts with it.

### 2.4 Aesthetic identity: how far from the Iron Kingdoms, and why

Current visual vocabulary: parchment, hairline ink rules, old-style serif, diamonds, compass rose. That is
"generic historical/fantasy document", the look of an 18th-century atlas or a boutique whisky label.

Iron Kingdoms vocabulary, none of which is present:

- **Materials:** blackened iron plate, rivets, brass and bronze fittings, oiled leather, soot-stained
  brick, glass gauge faces, canvas, coal.
- **Light:** furnace orange, lamp amber, the blue-white of arcane mechanika (galvanic coils, rune glow),
  the sick green of Cryxian necrotech. Always against dark.
- **Lettering:** heavy blackletter-influenced display faces, stencilled foundry marks, condensed
  industrial grotesques, typewritten and telegraphed dispatches.
- **Shapes:** chamfered plate corners, bolted brackets, gear teeth, pressure-gauge dials, faction seals.
- **World:** smokestacks, smog over cities, rail, lit windows, scorched battlefields, wrecked 'jacks.

The fix is not "add gears everywhere" (that is costume steampunk). It is a diegetic frame: **the screen
is a general's war table.** The 3D tiles are the model on the table (they literally are tabletop terrain).
The table is iron and oak under lamplight. The interface is the kit around it: brass instrument plates
for numbers, a telegraph tape and gazette for the chronicle, stamped orders for battles, wax and ribbon
for heraldry. Parchment survives only as *paper objects* on a dark table, which is where parchment belongs.

### 2.5 The map as a storytelling device

Right now the map shows the present state only, and the past exists as text lines. Specifically:

- A battle leaves nothing on the hex where it was fought.
- A conquest is an instant recolour.
- A razed settlement gets dark roofs and a `✕` disc, which is the right instinct and the only example.
- Events name hexes by coordinates and do not show where they happened.
- The log mixes five voices: engine notes ("this app does not run the twelve winter phases yet"),
  accounts, dice results, movement and story.
- Log entries are plain strings (`LogEntry { kind, text }`), so nothing can be pinned to the map, filtered
  by realm, or replayed.
- There is no beginning (the map appears finished), no chapter breaks (seasons snap), and the end
  (`VictoryScreen`) is a table.

What the great ones do: Civ's end-of-game **replay map**; CK3's realm **timeline**; Total War's **event
messages you click to fly to the place**; Battle Brothers' **event cards**; Mordheim/Necromunda campaign
players' habit of **naming battles and writing them up**. Tabletop campaign groups live on the write-up:
the map photo and the "what happened this week" post are what keep a 14-round campaign alive.

---

## 3. The instructions

Art direction for all phases: **"The War Table."** Dark, warm, lamplit, iron and brass; the map is the
bright thing in a dark room; paper appears only as objects.

### Design tokens (use everywhere; put in `:root` in `src/index.css`)

```css
/* iron and soot (surfaces) */
--soot:        #0e0c0a;   /* page background, deepest shadow */
--iron-900:    #171513;   /* panel base */
--iron-800:    #211e1b;   /* raised plate */
--iron-700:    #2e2a26;   /* hover, inset wells */
--iron-600:    #433d37;   /* plate edges, dividers */
--rivet:       #6a6157;   /* rivet heads, disabled text */
/* brass (structure, labels, numerals) */
--brass-700:   #6e5628;
--brass-500:   #b08d4a;
--brass-300:   #d9b765;   /* highlights, active numerals */
/* fire (the one action colour) */
--coal:        #b5381b;
--furnace:     #e8742a;   /* primary buttons, current phase, alerts */
--ember:       #ffab4d;   /* glow, hover */
/* cold accents (use sparingly) */
--galvanic:    #7cc8ea;   /* arcane/mechanika: selection, reachable hexes */
--verdigris:   #4f8a7b;   /* gains, "good" deltas */
--oxblood:     #8a2219;   /* losses, razed, defeat */
/* paper (documents only: chronicle, orders, event cards) */
--paper:       #d9cba6;
--paper-shade: #b8a57b;
--ink:         #1b1612;
/* text on iron */
--text:        #e8decb;
--text-dim:    #a3977f;
```

Rules: one action colour (furnace orange) and it means "press this / this is live". Brass is structure,
never an action. Galvanic blue is the map's selection language (replacing today's orange pulse, which
collides with independent settlements' orange flags). Realm colours appear only on heraldry, borders and
flags, never as UI chrome.

### Type (all SIL Open Font License 1.1 unless noted; install as `@fontsource/*` like the two already used; check each package's LICENSE on install)

| Role | Family | Why |
|---|---|---|
| Display: screen titles, season cards, realm names on the map, battle names | **Grenze Gotisch** (700-900) | A blackletter/roman hybrid: reads as forged and martial, still legible in caps and lowercase |
| Labels, buttons, table heads, HUD | **Oswald** (already installed) or **Big Shoulders Display** | Condensed industrial grotesque; looks stencilled on plate at small sizes |
| Numerals on gauges and plates | **Oswald** 600 with `font-variant-numeric: tabular-nums` | Already present; stable widths for changing numbers |
| Body in documents: chronicle, event text, rules | **IM Fell English** for headlines and pull text; **EB Garamond** (installed) for running text on paper | Fell types are worn 17th-century letterpress; Garamond stays for readability. Garamond is used only on paper surfaces, never on iron |
| Dispatches, telegraph tape, stamps, page citations | **Special Elite** (Apache 2.0) | Typewriter face; gives the "field report" voice and separates machine text from story |

Minimum sizes: 13px on iron, 15px on paper; body text on iron uses `--text`, never pure white.

### Phase 0: stop the bleeding (hours, do first)

| # | What | Where | How |
|---|---|---|---|
| 0.1 | Style the turn guide | `src/index.css` | It has no rules at all. It is replaced in Phase 2 by the End Turn control, so the minimum is flex, gap, and `.current` in the action colour |
| 0.2 | Take engine notes out of the player's view | `CampaignScreen.tsx` `WinterPanel`; `engine.ts` log strings ("this app does not run the twelve winter phases yet"); `BattleDialog.tsx` Resolution section | Move "what the app does not do yet" to How to Play. Player-facing text states what is true now, in voice |
| 0.3 | Never show hex coordinates | `events.ts` (`at ${f.id}`, `at ${h.id}`) | Use `hexLabel(hex)` plus a direction from the realm's capital ("the fortress east of the capital") until names exist (naming is in section 4) |
| 0.4 | Split source citations from story | `events.ts` return strings | Return `{ title, story, effect, source }` instead of one string (see Phase 4.1). Until then drop the bracketed table name from the sentence and append it as a trailing "ME p40: Plague" |
| 0.5 | Hide the Hexton tile code row by default | `HexInfo` | Keep under a "tile" disclosure; it is for the person setting up the physical table, not for play |
| 0.6 | Kill the storm lozenge | `weatherLayer.ts` `cloudFragment` | The dark term uses the raw ellipse `f`; multiply `dark` by the same noise threshold as `a` so darkness follows cloud shape, and cap the mix at ~0.6 |

Acceptance: no screenshot contains a page-layout bug, a coordinate, or a sentence about what the software
does not do.

### Phase 1: identity re-skin (one to two days, CSS and markup only)

**1.1 Swap the tokens and background.** `src/index.css`: replace the `:root` block with the tokens above.
`body` background becomes `--soot` with a subtle plate texture built in CSS (no parchment image):
`radial-gradient` lamp pool top-centre in `rgba(232,116,42,0.06)`, plus a 2-3% noise via an inline SVG
`feTurbulence` data URI. Remove `/art/parchment.png` from `body`; keep it for paper objects only.

**1.2 Panels become plates.** `.panel`: background `linear-gradient(180deg, var(--iron-800), var(--iron-900))`,
`1px solid var(--iron-600)`, inner top highlight `inset 0 1px 0 rgba(255,255,255,0.05)`, outer
`0 8px 24px rgba(0,0,0,0.5)`. Chamfer two opposite corners with
`clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)`.
Four rivets per plate as a single `background-image` of four `radial-gradient` dots (no extra markup).
`.panel-title`: Oswald, `--brass-300`, with the trailing rule in `--brass-700`.

**1.3 Buttons.** `.btn`: iron-700 face, brass-500 1px border, Oswald caps, 2px radius, pressed state
translates 1px and darkens. `.btn-primary`: furnace gradient (`#e8742a → #b5381b`), text `--soot`,
`box-shadow: 0 0 18px rgba(232,116,42,0.35)`; this is the only glowing control on screen at any time.
`.btn-danger` (New Campaign): oxblood outline, moved into a menu (Phase 2).

**1.4 Numbers become instruments.** Player stats (`.player-stats`) are label/value rows today. Rebuild as
four brass "plates": ARMY (points and encounter level), WAR CHEST, REVENUE (with signed per-round delta),
HEXES. Big Oswald numerals in `--brass-300`, tiny caps label in `--text-dim`. When a value changes, flash
ember for 600ms and roll the digits (CSS `@property` counter or a 10-line React hook). Civ and Total War
both animate resource deltas; it is how players notice income without reading a log.

**1.5 Paper objects.** `.modal`, `.log-panel` content, event cards: these keep parchment, but as an object:
`--paper` with `/art/parchment.png` multiplied, 1px `--paper-shade` edge, drop shadow onto the iron,
`transform: rotate(-0.3deg)` on cards for a laid-down feel. Text in `--ink`.

**1.6 Heraldry as seals.** `Heraldry.tsx` `Banner`: add a variant that renders the icon on the primary
colour inside a wax-seal or shield outline with a 1px brass ring, for use in the realm strip and the turn
indicator. Same data, better frame.

**1.7 Faction default colours (presentation only).** `data.ts` `defaultHeraldry(i)` hands out Kelly
contrast colours by index, so Cygnar may come up mustard. Add a `FACTION_HERALDRY` table used as the
*default when a faction is picked in Setup* (players can still change it; duplicates fall back to the
existing list). Starting values, approximating the studio schemes, for Damon to correct:

| Faction | Primary | Secondary | Faction | Primary | Secondary |
|---|---|---|---|---|---|
| Cygnar | `#1f4e9c` | `#e0b93a` | Trollbloods | `#3f6f8f` | `#c9b48a` |
| Khador | `#a3161a` | `#d8c06a` | Convergence of Cyriss | `#8a6a2f` | `#d9dde2` |
| Protectorate of Menoth | `#e6dcc0` | `#7d1a2a` | Crucible Guard | `#c79a1e` | `#2a2a2e` |
| Cryx | `#1c241a` | `#8fd13a` | Grymkin | `#5a2f6b` | `#e58a2b` |
| Retribution of Scyrah | `#dfe5e3` | `#2f8f86` | Infernals | `#1a1418` | `#b0527f` |
| Circle Orboros | `#3d5a2a` | `#b98a4a` | Dusk House Kallyss | `#3a2f5c` | `#c9ccd6` |
| Legion of Everblight | `#aac3d6` | `#4a2f5a` | Orgoth Sea Raiders | `#5c1616` | `#b07a3a` |
| Skorne | `#8a1f1a` | `#c9a23a` | Mercenaries / Minions | `#5c4a36` / `#4f5a3a` | `#c9c2b0` |

**1.8 Setup and Victory screens** take the same tokens: setup is a requisition ledger on the table;
victory is in Phase 5.

Acceptance: a stranger shown the campaign screen with the map blurred says "steampunk war game", not
"recipe site". No cream surface larger than a card. Exactly one glowing orange control per state.

### Phase 2: the war-table layout and map interaction (three to five days)

**2.1 Full-bleed map.** `CampaignScreen.tsx`, `index.css`: `.hex-world` becomes `position: fixed; inset: 0`
with no aspect ratio; everything else is an overlay with `pointer-events` only on its own plates.
`renderer.ts` `fitCamera` must frame within the *unobscured* rectangle: pass the HUD insets (top bar
height, right drawer width when open) and shift `controls.target` so the continent is centred in what is
visible. `HexWorld.tsx` already has a `ResizeObserver`.

Layout (desktop and tablet landscape):

```
┌───────────────────────────────────────────────────────────────────────────────────────┐
│ [season dial]  YEAR 1 · MONTH 5 · SUMMER   ●●●●●○|❄|○○○○  round 5/14      [☰ menu]   │  top bar, 48px, iron, translucent
├───────────────────────────────────────────────────────────────────────────────────────┤
│ ┌realm strip (turn order, scrolls)──┐                                  ┌─ GAZETTE ──┐ │
│ │▶[seal] KREOSS   4⬢  5⚙  35pts    │                                  │ drawer,     │ │
│ │ [seal] ASPHYXIOUS 7⬢ 10⚙ 30pts   │            T H E   M A P         │ collapsible │ │
│ │ [seal] DAMON    8⬢  3⚙  35pts    │                                  │ (chronicle) │ │
│ │ [seal] VLAD     7⬢  6⚙  30pts    │                                  │             │ │
│ └───────────────────────────────────┘                                  └─────────────┘ │
│                                                                                        │
│ ┌ hex card (only when a hex is selected) ┐      ┌ active realm plates ┐ ┌───────────┐ │
│ │ VILLAGE · River Valley · 1 crown       │      │ARMY 35│CHEST 10│REV 5│ │ MARCH OR  │ │
│ │ Held by Vlad · Rain · [history ▸]      │      │ [REINFORCE +5 (5)]  │ │   HOLD    │ │
│ │ [ MARCH HERE → battle with Vlad ]      │      └─────────────────────┘ └───────────┘ │
│ └────────────────────────────────────────┘                               big, furnace  │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

Tablet portrait / phone: top bar; realm strip collapses to seals only; hex card and gazette become bottom
sheets; the End Turn control stays bottom-right as a round furnace button. Same map, same features.

**2.2 The End Turn control tells you what is blocking.** Replace header button and turn guide with one
component `TurnControl`. Label from the existing `phase` value in `CampaignScreen.tsx`:
`capital → CHOOSE A CAPITAL`, `march → MARCH OR HOLD` (pressing it when no hex is selected ends the turn
after a confirm line "End turn without marching?"), `battle → FIGHT THE BATTLE` (reopens the battle
sheet), `end → END TURN`. Under it, one line of hint text. (Civ 6's Next Turn button.)

**2.3 Season dial and round track.** Top-left: a circular brass dial, four quadrants (spring, summer,
autumn, winter) with a needle at the current month from `calendarOf(campaign)`; beside it the round track
as pips, six per campaign season with a snowflake gap for Winter, filled up to the current round. This
makes "Round 5 of 14" and "what season" one glance, and shows how many months until Winter (when event
revenue modifiers end and razed settlements roll to recover, which players need to plan around).

**2.4 Realm strip.** Replaces `RealmsTable`. One row per player in turn order: seal, name, faction in
small caps, hexes, revenue, army points, and a small glyph if their army is in a pending battle. Active
row has the furnace marker and is scrolled into view. Clicking a row flies the camera to that realm's
capital (Phase 3.9). Clicking the seal opens the heraldry editor as now. For 9+ players the strip shows
seals with one number (hexes) and expands on hover/tap; the full table lives in a "Realms" sheet from the
menu, sortable by any column. Sorting is by the columns the engine already has; do not introduce a score.

**2.5 Hex card at the map.** Move `HexInfo` to the bottom-left anchored card. Order: title (settlement or
terrain), one line of state (owner seal, revenue, weather icon), razed/no-revenue warnings in oxblood,
then the action button whose label states the outcome using logic already in `engine.ts` `MOVE`:
`MARCH HERE → BATTLE WITH VLAD (RAIN)`, `MARCH HERE → TAKE THE VILLAGE`, `MARCH HERE → REGROUP`.
Battlefield/Terrain Table text and tile code go under a "table setup" disclosure.

**2.6 Hover and intent on the map.** `HexWorld.tsx`: add `pointermove` → `world.pick` (throttle to one per
frame) → a small tooltip plate following the cursor (CSS2DRenderer object or a plain absolutely positioned
div fed by `camera.project`): terrain, settlement, owner, army points, weather. On reachable hexes, draw
an intent badge above the hex (billboard or CSS2D): crossed blades where an enemy army stands, a small
flag where the hex would change hands, `+1`/`+2`/`+4` crowns where it has revenue. All of this is read
from existing state; nothing is predicted that the engine does not already decide.

**2.7 Faster marching.** Double-click (double-tap) a reachable hex = select and march. Single click still
selects. Total War and Civ both give a one-gesture move; keep the explicit button for touch precision.

**2.8 Menu.** `☰` holds How to Play, Realms sheet, Sound, Display mode (Phase 5), Export chronicle
(Phase 5), New Campaign (oxblood, with a typed-name confirm instead of `window.confirm`).

**2.9 Battle sheet, not a form.** Rebuild `BattleDialog.tsx` as "Battle Orders", a paper object over a
dimmed map:

```
            BATTLE ORDERS · Year 1, Month 5 · Summer
        ┌──────── live picture of the contested hex ────────┐
        │ (render of the actual tile, both banners, weather) │
        └────────────────────────────────────────────────────┘
   [seal] KREOSS  attacks            ✕           VLAD  defends [seal]
   Protectorate · 35 pts                          Khador · 40 pts
   ────────────────────────────────────────────────────────────────
   ENCOUNTER   RECON · 30 points      no battle engines, colossals or gargantuans
   FIELD       Terrain Table, River column (Mighty Empires p52)
   WEATHER     THUNDERSTORM   each round, Maintenance, resolve triggers: roll D6   [ROLL]
               1: LOS 24", each player picks one of their warjacks: Disruption for a round
               2-3: LOS 24"      4-6: no effect
   ────────────────────────────────────────────────────────────────
        [ KREOSS CARRIED THE FIELD ]      [ VLAD HELD THE FIELD ]
```

- The header picture is a render of the real hex: add `WorldRenderer.snapshotHex(hexId, w, h): string`
  (second `PerspectiveCamera` placed low and close on the hex, render to a `WebGLRenderTarget`, read back
  to a canvas, `toDataURL`). This replaces the fixed trollkin painting, costs no art, and makes every
  battle look like where it is.
- Weather is laid out as a roll table (it is one: Damon's ruling in `WEATHER_BATTLE_EFFECTS`). The `[ROLL]`
  button is a dice aid for the per-round D6 that the ruling already requires; it shows the result and the
  matching row, and keeps a per-round tally on the sheet. It decides nothing the rule does not.
- "Minimise to the table": the sheet collapses to a pinned strip (`BATTLE IN PROGRESS · Thunderstorm ·
  round roll [ROLL]`) so the map stays visible while people play, and `FIGHT THE BATTLE` on the turn
  control reopens it.
- Optional fields on recording the result, stored with the battle and shown in the chronicle: battle name
  (pre-filled, editable), each side's warcaster/warlock (free text), one line of notes. Pure record
  keeping; no effect on anything.

Acceptance: the map fills the window at every size; a full turn (select, march, end) can be played without
the pointer leaving the lower third of the screen; a player can answer "where can I go and what happens
there" by hovering only; a 20-player campaign fits without the page scrolling.

### Phase 3: the world on the table (one to two weeks; biggest visual payoff)

Order matters: table first (removes the void), then light and grade (sets mood), then borders and labels
(readability), then life.

**3.1 The table and the chart (replaces the grey void).** `renderer.ts` `setupAtmosphere`: the table disc
gets a procedural `ShaderMaterial`:

- Base: an old campaign chart pinned to the table: desaturated vellum-brown `#3b3226` to `#4a3f30` with fbm
  staining, darker toward the edges.
- Ink: a faint hex grid at the tile pitch in `#241c14` at 25% (the chart the tiles are laid on), rhumb
  lines radiating from two or three compass points, and engraved wave hatching (short sine strokes) so
  empty cells beyond a coast read as *charted sea* and holes inland read as *unsurveyed ground*.
- Beyond ~1.3x the map radius the chart ends and the table shows: oiled dark oak or iron plate `#15120f`
  with a brass edge rule.
- A lamp pool: multiply by a soft radial falloff centred on the map so the corners sink to near black.

This turns the three worst things in the wide shots (void, ragged sea edge, holes) into the frame of the
whole concept. It also honours p13 rule 5 (unexplored land beyond the tiles) better than grey does.
No assets needed; it is a 60-line fragment shader reusing `hx_fbm`.

**3.2 Light for mood, per season.** `renderer.ts` `setupAtmosphere` / `updateSky`:

- Drop `RoomEnvironment`. Build the environment from a small gradient scene (warm key side, cool fill
  side, dark floor) through the same `PMREMGenerator`, intensity ~0.3. Shadows must be allowed to go dark.
- Fog: `FogExp2(0x2a231c, 0.010)`: warm smoke brown, so distance falls into haze, not into pale blue.
- Scene background: near-black warm (`#0e0c0a`); remove the blue `Sky` (the camera looks down; the room is
  dark).
- Season keys, cross-faded over 2.5s when the season changes (lerp sun colour, intensity, elevation and the
  `season` uniform in `loop`; today they snap):

| Season | Sun colour | Elevation | Intensity | Fill | Note |
|---|---|---|---|---|---|
| Spring | `#ffe9c4` | 40° | 2.3 | cool `#9fb4c4` 0.30 | clear morning, long soft shadows |
| Summer | `#fff1d0` | 58° | 2.6 | `#c9b58f` 0.30 | high brass noon, short shadows, heat haze |
| Autumn | `#ffb466` | 24° | 2.1 | `#6f7fa0` 0.28 | low amber, long raking shadows |
| Winter | `#cfe0f5` | 18° | 1.5 | `#5f7396` 0.38 | blue hour; windows and furnaces lit (3.7) |

**3.3 Post-processing.** `renderer.ts`: add `EffectComposer` (three/examples/jsm/postprocessing) with a
multisampled `WebGLRenderTarget` (`samples: 4`) so edges stay clean: `RenderPass` → `GTAOPass` (small
radius, gives the tiles contact shadow and weight) → `UnrealBloomPass` (threshold ~0.9, strength 0.35,
radius 0.6: only fires, lit windows, lightning and the selection glow bloom) → one custom `ShaderPass`
doing, in order: tilt-shift blur (blur amount rising with distance from a horizontal focus band through
the screen centre; strongest when zoomed in, zero at full zoom-out), colour grade (lift shadows toward
`#1a130c`, pull green saturation down ~15%, warm the highlights), vignette (0.35), fine grain (2%) →
`OutputPass` (moves ACES and sRGB out of the material path; set `renderer.toneMapping` accordingly).
Why tilt-shift: these *are* miniatures; a shallow focal band is what makes a photo of a wargame table
look like a wargame table, and it is the look of the Anno and Cities: Skylines photo modes people share.
Budget: render at `min(devicePixelRatio, 1.5)` on touch devices and halve bloom resolution; same passes
everywhere (a resolution scale, not an alternative mode).

**3.4 Repaint the ground a shade grimmer.** `terrainMaterial.ts` biome constants: multiply ground
saturation ~0.85 and value ~0.9; shift `lush` toward `0.33,0.38,0.19` and `steppe` toward `0.56,0.47,0.28`.
Walls: replace the single lime-wash `wall` with a per-town pick (same `townHash` already used for roofs)
between soot-stained brick `0.42,0.24,0.18`, dark timber-and-plaster `0.55,0.50,0.42`, and grey stone.
Add a soot term: darken everything within the built area by `1 - 0.25 * built` and stain roofs toward
`0.10,0.09,0.08` by noise. Realm-coloured roofs stay (Damon's heraldry ruling) but go through the same
grime: `roof = mix(vRoof, vRoof * 0.55, 0.35 + 0.3 * n2)` so they read as painted slate, not plastic.

**3.5 Borders like a strategy game.** `terrainMaterial.ts` border block and `renderer.ts` `updateStates`:

- New per-instance attribute `aEdges` (float, 6-bit mask): bit *i* set when the neighbour across edge *i*
  has a different owner. Compute in `updateStates` from `campaign.hexes` (the neighbour helper is in
  `hexgrid.ts`), rotated by the instance rotation.
- In the fragment shader compute the distance to each of the six edges from `vLocal.xz`; draw the band only
  for masked edges: a crisp 0.03-radius line at 0.9 mix, then a gradient falling inward over ~0.25 radius
  at 0.35 → 0. Interior edges get nothing.
- Where the neighbour is *another realm* (not unclaimed), a second mask `aFront` adds a slow ember pulse on
  that edge: the front line. Presentation of existing adjacency only.
- Distance wash: uniform `uPolitical` = smoothstep of camera distance; mix the owner colour into the top
  surface at up to 0.30 when zoomed far out so realms read as coloured territories from across the room,
  fading to zero up close where the painting should show. (Paradox's terrain-to-political fade; it is the
  same 3D map.)
- Selection and reachable: change from orange to `--galvanic` (`0.49,0.78,0.92`) with bloom; orange now
  means independent settlements only.

**3.6 Labels.** Add `CSS2DRenderer` (three/examples/jsm/renderers) as an overlay layer owned by
`WorldRenderer`:

- Far zoom: one label per realm at the centroid of its hexes: the player's name in Grenze Gotisch, letter-
  spaced, sized by `sqrt(hexCount)`, in the realm's colour lightened, with a dark text shadow. (The
  lettered-across-the-realm look of CK3 and EU4, simplified to a centred label.)
- Mid zoom: capitals get a small brass plate with the seal and the player's name; legendary sites get
  their tile name (`TILES[tile].name`, already shown in HexInfo).
- Near zoom: settlement type plates. Settlement *names* wait on section 4.
- Cull by zoom band and by screen overlap (greedy: larger label wins).

**3.7 Life: smoke, lamps, embers.** The steampunk has to be on the map, not only around it.

- **Chimney smoke** over held cities, capitals and fortresses: one shared `Points` system in a new
  `src/world/lifeLayer.ts` (same pattern as `weatherLayer.ts` precipitation): 20-40 soft sprites per
  settlement rising 0.6 units, drifting on the same westerly as the rain, grey-brown, fading. Capitals
  get a taller, darker column (the foundries). Source positions from the existing `highestNear`.
- **Lit windows**: in `terrainMaterial.ts`, on wall faces of families 5 and 6, a cell hash picks ~20% of
  cells as windows and adds emissive `1.0,0.62,0.25` scaled by a `uDusk` uniform (0 in spring/summer day,
  0.6 autumn, 1.0 winter and under storm cloud via `vWeather`). With bloom this makes winter and storms the
  most beautiful states of the map instead of the dullest.
- **Razed settlements** (already burned roofs): add a thin black smoke column and a few ember points for
  the rest of the campaign season in which they were razed; cold and snow-dusted after the Winter.
- **Cloud shadows**: pass the front uniforms (already built for `cloudMat`) to the terrain material and
  darken ground under fronts by up to 25%; moving shade on the land sells scale better than the clouds do.

**3.8 Markers become pieces.** `renderer.ts` `buildMarkers`:

- **Army**: a playing piece, not a flag with a disc. A low round base (cylinder, radius 0.22, height
  0.035, bevelled) with a rim in the realm primary and a brass top; on it the existing cloth banner at
  0.95; on the base front a small brass plaque (CanvasTexture: Oswald numerals, the points). It reads as
  a miniature on its base, which is what every player at the table will recognise. The active player's
  piece gets a soft ember ring on the ground. When the army moves, tween the piece along the straight
  path over 0.9s with a small hop arc; do not teleport.
- **Settlement glyph discs**: remove; the flag height (already different per settlement type) plus the
  Phase 3.6 plates do the job. Capitals get a taller pole with a gilt finial and a second pennant.
- **Independent settlements**: keep the orange pennant (p13), give it the same cloth shader as realm flags.
- **Legendary sites**: replace the `✦` disc with a slow vertical galvanic light shaft (additive cone, 5%
  opacity, bloom) and the name plate; they should be visible from full zoom-out as places of power.
- **Ruins**: replace the `✕` disc with the smoke of 3.7 and a tattered grey pennant at half height.
- **Battle in progress**: crossed-blades standard on the hex with an ember pulse while `pendingBattle` is
  set.

**3.9 Camera direction.** `renderer.ts`: add `flyTo(target: Vector3, distance?: number, ms = 900)` (lerp
`controls.target` and camera offset with ease-in-out in `loop`; cancel on user input via the existing
`controls 'start'` listener). Use it:

- Turn start: fly to the active player's army (not on the first frame of a load).
- Event in the gazette clicked, or event card shown: fly to its hex.
- Realm strip clicked: fly to that capital.
- Battle called: push in on the hex before the Battle Orders sheet rises.
- Keys: `Home` = my army, `Space` = whole map, WASD pan, Q/E rotate.
- Zoom-coupled pitch: in the `controls 'change'` handler set the polar angle from distance (about 0.20π
  from vertical at max distance to 0.40π near the ground), unless the user is rotating. Far = readable
  political map; near = the diorama view of the realm screenshots. (Civ 6 and Total War both do this.)
- Raise `minDistance` behaviour so the near view lands on roughly a 3-hex-wide frame, where the tiles look
  best.

**3.10 Clouds and rain.** `weatherLayer.ts`: two cloud sheets at different heights with different drift
for parallax; light the top (warm sun colour) and darken the base by density; fade both out below a
camera distance so close-ups show rain, not the underside of a sheet. Rain: tint to the fog colour and
halve opacity; add a faint ground mist plane under heavy rain. Lightning already drives `flash`; let it
also drive a 120ms bloom spike and (Phase 5) thunder.

**3.11 Sea.** `waterMaterial.ts`: for sea-level sheets add two scrolling normal-noise octaves, a fresnel
highlight in the sun colour, darker depth away from coast (use hex distance to nearest land, per
instance), and a thin animated foam line where the sheet meets terrain (depth compare is unavailable on a
sheet; use the tile's baked height via `vLocal.y` threshold in the terrain shader near `uWaterMm` to paint
foam on the shore instead).

Acceptance: the eight screenshots retaken show no flat grey anywhere; each realm is identifiable at full
zoom-out without reading the sidebar; winter is the most atmospheric screenshot of the four; a close-up
could be mistaken for a photograph of a painted table under a lamp; 60 fps on a desktop GPU and 30 fps on
a recent tablet with a two-set map.

### Phase 4: the map remembers (one week; this is the "narrative device")

**4.1 Structured history (record-keeping, no rules).** `types.ts`: extend `LogEntry` with optional
`hexId`, `players: string[]`, and `data` (typed per kind: battle `{ attacker, defender, winner, weather,
points, scenario, name, casters, notes }`, conquest `{ from, to }`, event `{ title, story, effect,
source }`, income `{ gross, upkeep, mods, net }`). `engine.ts` `addLog` takes these. `events.ts` returns
the structured object instead of a string. Add `Campaign.timeline: { round, owners: (number|null)[] }[]`:
at each round start push the owner index of every hex (a 470-entry small-int array per round is trivial).
Bump `Campaign.version` to 4 and migrate in `storage.ts` (old logs keep `text` only).

Everything below reads from this.

**4.2 Ledger and Gazette are different things.** Split `LogPanel`:

- **Ledger** (accounts): income, upkeep, reinforcement. Not in the story feed. Shown as the hover
  breakdown on the REVENUE and WAR CHEST plates and as a per-round table in the Realms sheet.
- **Gazette** (story): seasons, marches that took something, battles, events, razing and recovery. A paper
  object in the right drawer, grouped under dated headers ("MONTH 5 · SUMMER · YEAR 1"), each entry with
  the realm's seal, a headline in IM Fell English, a sentence of story in Garamond, and the mechanical
  effect in Special Elite underneath. Clicking an entry flies to its hex. Filter chips by realm.

Voice. The gazette is written as a war correspondent's broadsheet; the effect line is always plain. The
map is random (Damon's ruling), so copy uses Iron Kingdoms *things* (warjacks, warcasters, 'jack marshals,
mechaniks, coal, cortexes, trenchers, reeves, the crown, the temple) and the players' own names, not real
place names. Examples for the existing engine strings (Damon to edit; these are copy, not rules):

| Engine event | Headline | Story | Effect line |
|---|---|---|---|
| Round start, spring | THE THAW | "The roads are mud to the axle, but the boilers are lit. The campaign season opens." | `Year 1 · Month 1 · Spring` |
| Conquest of a village | KREOSS TAKES THE VILLAGE | "The column came down the valley road at dawn behind two warjacks. By noon the temple's flag was over the mill." | `Village taken from Vlad. +1 crown a round.` |
| Regroup | (no gazette entry; ledger only) | | |
| Battle called | BATTLE JOINED AT THE RIVER FORT | "Vlad's pickets sighted smoke on the east bank. Both commanders are ordered to the field." | `Recon, 30 points. Thunderstorm.` |
| Battle won | THE FIELD IS KREOSS'S | "The storm broke over both lines. When it passed, the Khadoran 'jacks were cooling wrecks in the shallows." | `Kreoss +5 pts (40). Vlad −10 pts (30).` |
| Peasant Revolt (3) | TITHE RIOTS | "Farmers and dockhands turned the reeves back at the gates with pitchforks and a stolen labourjack." | `Revenue −3 each round until the Winter. ME p40` |
| Plague (5) | FEVER IN THE GARRISON | "A wasting sickness out of the marsh went through the barracks in a week. The chirurgeons burned the bedding and half the stores." | `Army reduced to 30 points. The town pays nothing until the Winter. ME p40` |
| Increased Revenue (7) | THE WHARVES ARE FULL | "Coal barges three abreast on the river and not a berth free in the city." | `Revenue +2 each round until the Winter. ME p40` |
| Special Tribute (9) | A WAR LEVY | "By order of the crown: one part in ten of all iron, coal and coin, for the foundries." | `Revenue +4 each round until the Winter. ME p40` |
| Razed settlement recovers | SMOKE FROM NEW CHIMNEYS | "The survivors came back with the thaw and raised the first roof beams." | `The village recovers and returns to Damon. ME p46` |
| Autumn equinox | THE CAMPAIGN SEASON ENDS | "The passes are closing. Armies go into winter quarters and the foundries work double shifts." | `Winter. No campaign turns.` |

Battle story lines should be picked from small pools keyed by what is *already recorded* (weather kind,
terrain pack, who attacked, who won) so they are true to what happened; never invent casualties or
events the engine does not hold.

**4.3 The round dispatch.** When a round begins (`endTurn` rolling into a new round, where `rollEvents`
runs), show one interstitial before the first player acts: season title card (Grenze Gotisch, "MONTH 5 ·
HIGH SUMMER"), a short weather line derived from the fronts ("Storms over the northern highlands"), then
each event as a card, one at a time, while the camera flies to its hex: realm seal, headline, story,
effect, source. Dismiss with one press or auto-advance for the display mode. (Battle Brothers event cards;
Total War turn-start messages.) Season changes get the longer card and the 2.5s light cross-fade of 3.2.

**4.4 Scars on the map.** `renderer.ts` `buildMarkers`, reading the structured log:

- **Battlefields**: every hex that has hosted a battle gets a small permanent marker: crossed blades on a
  cairn (two thin boxes and a cone, dark iron), one per battle up to three, then a numbered plate. Hover
  shows the battle name, date, sides, victor, weather. Recent battles (this campaign season) also get a
  scorched ground decal: in `terrainMaterial.ts` a per-instance `aScar` float darkens and desaturates the
  top surface in a noise blotch.
- **Conquests**: when a hex changes owner, animate it: the old flag lowers (scale Y to 0 over 0.5s), the
  border colour wipes across the hex from the direction the army came, the new flag rises. A hex taken
  this round keeps a small "newly taken" pennant until the round ends.
- **Hex history**: the hex card gets a "history" disclosure listing every structured entry with that
  `hexId`: "Month 2: taken by Vlad. Month 5: Battle of the River Fort, Kreoss over Vlad, thunderstorm.
  Month 5: taken by Kreoss."

**4.5 Naming battles.** Pre-fill a battle name from recorded facts only: "The Battle of the {hexLabel}"
plus, when it is not the first there, "Second/Third". Editable on the Battle Orders sheet. (Once
settlements have names, section 4, this becomes "The Battle of {name}".) Named battles are the strongest
storytelling habit in tabletop campaigns; the app should make it effortless.

**4.6 "The story so far."** On loading a saved campaign that was last touched more than a few hours ago
(`storage.ts` already persists; add `lastPlayedAt`), show a recap sheet over the map: current date, the
realm strip, and the gazette headlines since the last Winter, with a "show me" control that plays the
camera through those hexes in order. Then the active player's turn.

**4.7 Timeline scrubber.** A slim brass slider along the bottom of the gazette drawer: drag back through
rounds; the map recolours from `Campaign.timeline[round].owners` (feed `updateStates` an override), season
and weather follow (they are deterministic from seed and turn already), battle markers appear in order.
Read-only; release snaps back to now. This is Civ's replay map, available all campaign instead of only at
the end.

Acceptance: a player who missed two sessions can say what happened using only the recap and by hovering
the map; every gazette entry is clickable to a place; no accounts appear in the story feed; every battle
ever fought has a visible mark and a name.

### Phase 5: ceremony, sound and the room (one week)

**5.1 Laying the tiles.** Replace the "Laying the tiles…" overlay. On a *new* campaign only, animate the
map being laid in `mapgen.ts`'s placement order (expose the order index per hex): each tile drops 0.5
units onto the chart with a short ease and a wooden clack, 30-60ms apart, camera slowly descending;
skippable with any key. Mighty Empires' own ritual is laying the map; the app should show it. Then the
capital roll-off, then each player's founding: camera pushes to the chosen capital tile, flag rises,
realm label appears.

**5.2 Sound.** New `src/audio/` using the Web Audio API directly (no dependency needed; a 100-line
`AudioBus` with master/ambience/effects gain, started on first user gesture, mute and volume persisted in
`storage.ts`).

- Ambience (looped, cross-faded by season and by weather under the camera target): wind and birds
  (spring/summer), dry wind and crows (autumn), hollow wind (winter), rain, heavy rain; a low distant
  foundry rumble layer whose gain rises as the camera nears a city or capital.
- Events: thunder on the existing lightning `flash` (delay by distance), tile clack (5.1), army march
  (boots and a steam chuff), flag raise (canvas snap), battle called (steam whistle and a drum),
  result recorded (bell for the victor), round dispatch (telegraph key ticks while the card text appears),
  End Turn (a heavy lever clunk), plate hover (faint tick).
- Sources: CC0 only, to keep the PWA clean: freesound.org filtered to CC0, Kenney audio packs (CC0),
  Sonniss GDC bundles (royalty-free licence; keep the licence file). Record each file's source and licence
  in `public/audio/LICENSE.txt` as is done for game-icons.

**5.3 War Room display.** A display mode (menu, or `?display=1`) for a TV or spare tablet at the gaming
table: same 3D map, HUD reduced to the season dial, realm strip and a large gazette ticker; camera on a
slow idle orbit that cuts to each new event and battle. Driven by the same saved campaign (same device
for now). This is not a fallback: it is the same map with a second layout, the way a stream overlay is.

**5.4 Chronicle export.** Menu → "Print the Gazette": a paginated paper layout of the gazette by season
with a rendered map picture per season (use `renderer.domElement.toDataURL` after a framed render; set
`preserveDrawingBuffer` only for that frame by rendering then reading in the same tick) and battle
entries with their names, sides, casters and notes. Output as a print stylesheet (browser print to PDF)
and "copy as text" for a group chat. Campaign groups run on the weekly write-up; give it to them for free.

**5.5 Victory.** `VictoryScreen.tsx`: play the timeline replay (4.7) from round 1 to the end with the
gazette headlines appearing as they happen, then the standings as the engine computes them, each realm
with its seal, final territory picture, and its record drawn from the structured log (battles fought and
won, hexes taken and lost, settlements razed). Only tallies of recorded facts; no new scoring.

**5.6 Setup as mustering.** `SetupScreen.tsx`: picking a faction sets the default heraldry (1.7) and shows
the banner flying (reuse `makeClothFlag` in a small canvas); the screen sits over a slow orbit of a
previously generated or sample map, dimmed, so the first thing a new player sees is the world.

Acceptance: a new campaign opens with the map being laid; the app is worth leaving on a TV during a games
night; with sound on, a thunderstorm over a winter capital with lit windows is something players call
others over to look at; the finished campaign can be exported as a document people keep.

### Order of work, in one list

1. Phase 0 (bugs and stray developer text).
2. Phase 1.1-1.5 (tokens, plates, buttons, instruments, paper objects).
3. Phase 2.1, 2.2, 2.5 (full-bleed map, turn control, hex card).
4. Phase 3.1, 3.2, 3.3 (table/chart, light, post).
5. Phase 3.5, 3.6, 3.8, 3.9 (borders, labels, pieces, camera).
6. Phase 2.3, 2.4, 2.6-2.9 (dial, realm strip, hover/intent, battle orders).
7. Phase 4.1, 4.2, 4.3 (structured history, gazette, dispatch).
8. Phase 3.4, 3.7, 3.10, 3.11 (repaint, life, clouds, sea).
9. Phase 4.4-4.7 (scars, names, recap, timeline).
10. Phase 5.

Retake the eight screenshots after steps 4, 5 and 8 and compare against `docs/screenshots/` side by side;
looks are judged by eye, from far, near and at each season, not by a checklist.

---

## 4. Ideas that need Damon's ruling

**Everything in this section is my own, unapproved, and must stay out of the app until Damon rules on
each.** Some are rules; some are presentation that touches a question ADAPTATIONS.md already lists as open.

1. **Names for settlements, regions and realms** (open question 2 in ADAPTATIONS.md). The single biggest
   narrative gain available: "the Battle of Ironhead Ford" beats "the battle at the river valley". Options
   for Damon to choose between or reject: (a) generated Iron-Kingdoms-style names per culture of the owning
   or founding faction; (b) names from a fixed list he writes; (c) players name their own settlements when
   they take them; (d) no names. Also whether a realm has a name separate from the player's name ("the
   Northern Kommand" vs "Vlad"). No rules effect in any option, but it is his setting call.
2. **Faction-voiced copy.** Event and battle text varied by the realm's faction (a Khadoran tithe riot
   reads differently from a Menite one). Presentation only, but it puts words in the factions' mouths, so
   his call, and his edit.
3. **Roads, rails and mines on the map** (PROPOSALS.md P2, P3 are already mine and unapproved). Visually,
   rail lines and mine headframes are the cheapest way to make the land itself industrial. Even as scenery
   with no rule they change what the map says about the world. Needs a ruling either way, because laying
   those tiles changes the map generator.
4. **Sea features as scenery** (PROPOSALS.md P4, mine, unapproved): shipwrecks, the whirlpool, Skull Island
   in the charted sea would make the chart of Phase 3.1 richer.
5. **Warjack wrecks as battle scars.** Phase 4.4 uses abstract cairns. A wrecked-'jack model on the hex
   would be far more Iron Kingdoms, but needs a model (asset source and licence to be decided) and implies
   fiction (a 'jack was lost) the engine does not record.
6. **Night and day.** A day/night cycle within a round (dawn at turn start, dusk at end) would show off lit
   windows and furnaces every turn, not only in winter. Presentation, but it could be read as implying time
   of day matters to battles; if he wants it, he should say whether battles are ever "at night".
7. **Fog of the unexplored.** Hexes no realm holds drawn as inked chart (not painted) until first entered,
   Civ-style. Purely a drawing choice as I mean it, but it looks like a scouting rule (Mighty Empires has
   scouting, not yet run), so it must not go in without his say.
8. **Campaign honours.** End-of-campaign titles ("Most battles won", "Longest-held capital"). Tallies only,
   but titles feel like scoring; his call whether they exist and what they are called.
9. **A victory track.** The realm strip shows hexes, revenue and army because the engine has no single
   score to rank by. If Damon defines what "winning" means mid-campaign, the strip and the dial should show
   it. I have deliberately not invented one.
10. **Per-battle weather roll log feeding the gazette.** If the weather dice aid (Phase 2.9) records each
    round's roll, the write-up can say "the blizzard closed in on round three". Harmless, but it means the
    app tracks battle rounds, which is new scope.
11. **Multi-device play.** The War Room display (5.3) is far better if a phone can drive a TV. That needs a
    sync service, which is an architecture and hosting decision, not a design one.
