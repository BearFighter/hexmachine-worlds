# Where the app departs from the rulebooks, and what is still undecided

The rules come from the files in this folder (see README.md). This file lists every place the app had to
make a choice the books do not cover, because Hexton Hills tiles replace the 1990 Mighty Empires tiles,
and every rule question that is still open. Nothing here is a new game mechanic: each item is either a
mapping of Hexton tiles onto the 1990 procedure, or a blank waiting for Damon's ruling.

## Adaptations (made so the map can be built at all)

| # | Rulebook says | Hexton reality | What the app does |
|---|---|---|---|
| A1 | Each 1990 tile has six printed edge terrains (p6). | Hexton tiles have no printed edges. | Edges are **measured from each tile mesh** (`tools/tile_pipeline/edge_profile.py`, `classify_edges.py`): river channels (bed < 0.55 mm at the middle of an edge), sea and coast (water < 1.15 mm along the edge) are read from the sculpt; land edges take the tile family's terrain (mountains = Mountain, hills = Hill, woodland = Forest, else Plain), because every Hexton tile meets its neighbours at ground level. Checked by eye on top-down sheets. |
| A2 | Rivers rise in highland tiles with river sources (p5, p7). | No Hexton mountain tile has a river. | Single-exit river tiles (springs/ponds: AV01, AV09, AV39-AV42) may also be laid against a Mountain or Hill edge as a river's source. They are also the lake tiles (p10 rule 6). |
| A3 | 6 capital tiles are mixed into the packs (p7). | Hexton has no capital tiles. | After the map is laid, 6 land tiles are marked as capital tiles, at least two tiles apart (p12 rule 12). Players then choose in dice order (p13). |
| A4 | One forked tile, one swamp tile, one lake tile (p10-11). | Hexton has 4 three-way river tiles, 16 marsh tiles, 6 single-exit tiles. | The forked tile and the swamp tile are one draw each; when drawn, any variant that fits is used. Single-exit tiles are each a tile. |
| A5 | Sea has no tiles ("Sea - None", p6). | Ocean tiles exist (AO01-AO09). | AO01 "Ocean 01" is drawn beyond sea-facing coast edges for looks only; it is not a campaign hex. AO02-AO09 are feature tiles in the tile guide (islands, shipwrecks, Monstrous Fish, Skull Island, Whirlpool, temples) and are not laid. |
| A6 | Settlements are models placed on the tile (p13). | Hexton models settlements as whole tiles. | Settlement tiles are matched to ME's own definitions (p13): village "villages, farms and small market towns" = guide Settlements (Village, Town) and Agriculture; fortress = Forts; city = Epic Cities districts (full list: docs/tiles/hexton-tiles.md). One is shown instead of a lowland, river valley or coastal terrain tile only when its rivers, coast and sea edges line up exactly; otherwise the terrain tile stays and a flag marks the settlement. Presentation only: the hex keeps its pack for every rule. |
| A7 | Mountain peaks point to a corner, oriented "up" (p7-8). | Hexton tiles are fully 3D, no print orientation. | Not applied. |
| A8 | Roads are not in Mighty Empires. | Hexton road tiles (AR01-AR28), mines (AQ), camps (AI), legendaries (AL) exist. | Not laid. Legendaries could match the White Dwarf wilderness locations (AL05 Wizard's Tower); waiting for a ruling. |
| A9 | A city is one counter on one tile (p13); p46 lets a village be "built up into a city" for 15 crowns in the Winter, within the empire, never on a barren tile; storming and razing a city are p29-32. | Hexton's Epic Cities sets draw a city over several hexes. | **Fleets and Foundries campaigns only** (Damon 2026-12-20: Epic Cities "only makes sense on the combined islands/boats campaign"; every other campaign draws and plays as before). A city is every touching city or capital tile (`src/world/citylayout.ts`). Building a village up beside the capital (p46, `src/campaign/construction.ts`, the RAISE action, in the Winter's Construction panel) grows the capital by a tile. Each tile stays its own Mighty Empires city for every rule; a tile stormed by another realm stays inside the walls and flies its new holder's flag. |
| A10 | No rule. | Wall Set EW01-EW12 (HH Tile Guide EPIC CITIES): each wall runs between two edge midpoints, city on one side. Canals set: water gates EW13-14. | Damon 2026-12-20: walls stand in the land hexes next to the city's tiles, like a coastline, and on the land scenery beyond the campaign hexes. Those hexes keep their owner, pack and every rule; a village or fortress there keeps its flag (p13 rule 13, "a city with outlying villages"). A river gets a water gate where it runs straight through the wall. **A wall is drawn whole or not at all**: every end meets the next piece, the city's docks or open sea. So a capital is founded only where its walls close (the island generator lays a home island again until one of its hexes fits, `capitalFits` in `campaign/map.ts`), and a village is built up into a city only where every city's walls still close. Claude 2026-12-20. |
| A11 | p13 rule 13: the capital is "the very heart of the player's realm". | Hexton Forts (AF01-03) are keeps; Middle Class Districts (EM) are quarters of houses, squares and a great church; Canals (EV, EB) are quarters on a river; Docks (ED) are quays on the shore. | Damon 2026-12-20: a capital is a keep. The capital's own hex shows a Fort tile; every other city hex a district, or a canal tile where a river runs through it, with the river leaving by the same edges. The shore beside a city shows Docks where a docks tile has the same sea, coast and river edges and the shore is a beach (quays meet their edges at 1.9 mm, beaches at 1.6-1.7 mm, cliffs at 2.5-5.2 mm: never docks against a cliff). One city, one stone and one roofing for keep, houses and walls (Damon 2026-12-20). |

## Decided by Damon

- **2026-12-19: a new random map every campaign, never a fixed map of the real kingdoms.** "No fixed maps,
  that would make campaigns always exist the same way."
- **2026-12-19: 2 to 20 players, grand-scale campaigns.** "This is a multi use campaign framework for 2-20
  players for grand scale campaigns."
- **2026-12-19: no fallback modes.** If the 3D map does not work, the app is broken; there is no 2D map.
- **2026-12-19: weather in battle.** Blizzard: "Snow is rolled at the beginning of each round during
  maintenance phase during the resolve triggers step. A D6 is rolled. On a 1-2, ranged attacks fire at -1
  and LOS is 12", on a 3-4 LOS is 24", on a 5-6 light snow, no effect." (Given for snow; then "the snow rule
  is blizzards. Snow is just aesthetic.") Rain: "a D6 roll, 1-3 LOS 24", 4-6 no effect." Thunderstorms: "D6
  roll, 1: LOS 24" and each player selects a warjack of their own to suffer disruption for one round. 2-3:
  LOS 24". 4-6 no effect." Rain and thunderstorms are rolled like the blizzard (each round, Maintenance Phase,
  resolve triggers step). Weather affects battles only, and the weather simulation stays.
- **2026-12-19: revenue every round, not once per Winter (p42).** First chosen as p42, then reversed the same
  day: with winter-only revenue a short campaign gets one payout, late. Army upkeep is "subtracted from
  revenue automatically" each round. The Winter is the turn of the seasons; its phases are not run.
- **2026-12-19: Omen cards are not assumed.** "Let's not assume it's coming and aim for a system that adds
  the random events into the world without them." See question 3.
- **2026-12-19: random events.** Mighty Empires' Winter Events (p40) as archetypes with Iron Kingdoms
  flavour: "system rolls each round, applies when applicable, throws away unusable random events, percentage
  each round for nothing to happen". Results that change "this year's revenue" apply to each round's revenue
  until the next Winter.
- **Random events as built (src/campaign/events.ts).** Damon left the details to Claude ("whatever seems
  fun", "figure it out"), so these are **Claude's choices**: every realm rolls a D6 each round and on 1-2 rolls
  2D6 on the table (about three times the book's once a year); events that cannot apply are thrown away;
  "troops wiped out" or "banner destroyed" puts the interim army on its 30-point floor and "loses troops"
  costs 10 points (the interim loss for a lost battle); dragons that would fly off the map turn back. A
  rebellious fortress's troops are removed, as p40 prints it (ruling below; it was first built as a fall
  back to the capital, which could put two armies on one hex). Razing (p32) and Recovery (p46, D6 each
  Winter, allegiance by p46 rules 3-5) are built as printed; rebuilding with crowns (p46) is not.
- **2026-12-19: retreats follow the book.** Asked how a beaten or displaced army retreats, Damon: "Use the
  book's rule." As built (`findRetreatHex`, `destroyArmy` in src/campaign/engine.ts), open war only:
  - p27 Defeated rule 2: a beaten attacker goes back to the tile it came from. The battle is called before
    the attacker marches in, so it stays where it stood.
  - p27 rules 3-4: a beaten defender retreats into an adjacent tile of its own empire, or is destroyed if
    there is none. A tile with another army on it does not count. The book lets the player choose among
    several tiles; the app takes the first. Route rolls (rule 5) are not run.
  - p40 Rebellion: troops in the rebel fortress are removed.
  - A player without an army pays no upkeep, cannot reinforce, and ends each turn. The app used to retreat
    into neutral or enemy tiles and never remove an army; a 12-player test campaign then put two armies on
    one hex. `scripts/dev/open-war-test.ts` now checks every retreat against p27.
  - Open: see question 5.
- **2026-12-19: 2 to 4 players is an Oblivion campaign (later the same day: two players only, see "Oblivion on the map").** "Let's make it so 2-4 player is explicitly hardcore
  focused on making oblivion campaigns as good as possible", with "1 tile per mission potential": every
  scenario of the tree has its own tile. By card the same day: the tree sets each player's objective and
  the armies still march to it across the map, and can be met on the way ("Both"); Mighty Empires'
  revenue, war chests, events and seasons keep running, and the scenarios set the army sizes as printed
  ("Keep it alongside"). How it is built is under "Oblivion on the map" below. This replaces the ruling
  below for 2 to 4 players.
- **2026-12-19: legendary site battles.** "Branching narrative path for 2 players, more and it's random":
  with two players the Oblivion scenario tree; with more, a random Oblivion scenario. Fewer legendary sites
  than sets is fine when there is no room with matching edges.
- **2026-12-19: Hexton extras.** Damon asked for Claude's ideas: "anything you think would be awesome for a
  narrative story campaign that has a pretty easy way in with mechanics that make sense". They are in
  PROPOSALS.md, unapproved until he rules on each.

## Presentation only (no rules effect)

- **Biomes** (Damon, 2026-12-19: "paint it your way, get creative, make biomes"). The map is painted from one
  climate field per campaign: colder toward the north edge and with height, moisture from broad noise. It
  gives boreal snow and pines in the north, meadows and autumn woods in the middle, golden steppe and olive
  scrub in the south, plus heather, wildflowers, shingle or sand shores, regional roofing (slate north,
  terracotta south, thatch) and farmland crops. **None of this changes any rule**: a hex's pack, Terrain Table
  column and every number stay exactly as Mighty Empires sets them.
- **A contained map on an equal footing** (Damon, 2026-12-19: "a tactical wargame fighting over territory
  starting on equal footing ... relatively contained and focused on running campaigns of 10-12 session
  maximum ... up to 20 players"; not "randomly generated island shapes"). His rulings:
  - *Shape:* random tiles, compact shape. The Mighty Empires tile-matching rules are unchanged, but tiles
    are only laid inside a round area centred on the first tile, and laying stops when the area is full
    (`area` in `src/world/mapgen.ts`). One spare copy of the packs is on hand so the area can be filled.
  - *Capitals:* evenly spaced, assigned, spread "evenly through the map". This replaces p13 rule 4 (dice
    for first choice). One site per player, each in the middle of an equal share of the land
    (`evenCapitalSites`); who gets which is drawn at random. Capitals can be two tiles apart, so p12
    rule 12 (capital tiles at least two tiles apart) is not kept. With no unused capital tiles, a new map
    has no independent cities at the start.
  - *Starting realm:* the capital only. This replaces p13 rules 7-9 (the one-tile band round the capital).
    **INTERIM, Claude's reading, not ruled:** what lies in any other tile is settled the first time it is
    taken, by 2D6 on the Tile Type chart (p13). Mighty Empires does this by scouting (p18-19, Scouting
    Charts with events and settlements that resist), which the app does not run.
  - *Size:* **4 land hexes per player** (`LAND_HEXES_PER_PLAYER` in `src/campaign/map.ts`). Damon gave
    "3-4" and the test "in a 10 player campaign you need to have each player fight each other once", and
    told Claude to settle it by research and simulation.
    Research: the published sources give no figure. Warhammer 6th edition's campaign appendix says only
    "it helps to keep map-based campaigns quite small"; Mighty Empires itself is for two or three players
    with seven-tile realms.
    Simulation (`scripts/dev/map-size-sim.ts`, 10 whole campaigns a row through the real rules, share of
    all pairs of players that fought at least once in 10 rounds):

    | Players | 3 a player | 4 | 5 | 10 | 20 (the old size) |
    |---|---|---|---|---|---|
    | 6, every army hunting a new opponent | 100% | 100% | 99% | 95% | 89% |
    | 10, hunting | 95% | 90% | 86% | 68% | 45% |
    | 20, hunting | 60% | 50% | 46% | 30% | 20% |
    | 10, taking free land first | 54% | 40% | 32% | 11% | 2% |
    | 20, taking free land first | 28% | 21% | 16% | 5% | 1% |

    With 12 rounds and every army hunting: 10 players 98% at 3 a player, 20 players 68%. So ten players
    can all but meet each other once; twenty cannot in 10 to 12 rounds at any map size, because each
    player has one army that marches one hex a turn. That limit is the rules', not the map's.
    Why 4 and not 3: capitals no closer than two tiles need a third of the land each at the very least,
    so at 3 a player it cannot be done on a real coastline. Measured over 40 maps, at 3 a player 25% of
    capitals in a 10-player map and 33% in a 20-player map start directly beside another capital; at 4 a
    player it is under 3% before the placement retries, and the retries remove most of those.
  - *Small campaigns, 2 to 8 players* (Damon, 2026-12-19: the sizes he will play; 10 to 20 is for other
    groups). Three things were wrong on small maps and are changed, all inside the laying rules:
    - *Country.* A small map was 52-75% highland with almost no coast, because laying starts in the
      highlands and stopped there. p8 rule 4 leaves the choice of pack to the players, so the pack furthest
      behind its share of the whole set is chosen. A small map now has the set's own mix of inland tiles
      (measured: about 22% highland, 38% lowland, 40% river valley; the coast is all scenery, below).
    - *Equal footing.* Of up to 80 capital layouts the one kept has no two capitals touching, then every
      player the same distance from the nearest rival, then the most equal land beside each capital. Rival
      distance is now equal on all maps for 2, 4 and 8 players and on about 82% for 5 and 6. Land beside
      a capital still runs from about 3 hexes at the coast to 6 inland on an 8-player map.
    - *Scenery.* The closing coast is a ring one tile deep, not arms of extra land.
- **A continent in its sea** (Damon, 2026-12-19: no void spaces, no fog of war, and open water must not
  butt against raw hex edges: "we specifically made a rule for coastline tiles"). The map is
  closed round with coast and river-mouth tiles by the laying rules themselves (land to land, coast to
  coast with matching cliff and beach profiles, rivers out through a mouth), then AO01 Ocean 01 where every
  edge is sea, then plain water out to the edge of the table. The closing tiles are not campaign hexes.
  **The contained map** (Damon, 2026-12-19: "there are still edges of coastline that aren't matching up
  properly and visible hard hex edges", then "coast tiles should be built around the playable map area,
  not as a part of it"): the board is inland tiles only, no sea and no coastline, in a compact convex
  shape; round it goes one closed ring of coast tiles as scenery. Board and ring are found together by a
  search (`layIsland` in `src/world/mapgen.ts`), because closing an already laid shape from outside cannot
  always be done with the tiles there are. Every join obeys the laying rules; the order of laying is not
  the book's (which lays outward from the centre). The ring takes as many of each coast tile as it needs,
  being scenery; the board takes the set's copies. Plain coast is tried before river mouths, so the
  board's rivers come from its own share of river tiles. Measured with `scripts/dev/coast-audit.ts` on
  finished maps (settlement tiles included) for 2, 3, 4 and 8 players: 0 mismatched coast joins and 0 raw
  edges facing open water, where the earlier laying left 9 to 14 raw edges on every map.
  The ring is painted exactly as the board is: a paler scenery tone followed the hex edges and showed the
  board as a hexagon cut out of its own shore. Realm lines and washes are drawn on dry ground only, since
  on a river or sea bed they showed through the water as hard hexagons.
  **An irregular shore** (Damon, 2026-12-19: "make the coast a bit more irregular, it looks a lot like a
  chicken nugget now but the playable space is great"): the board is unchanged; headlands are grown out
  from the ring, about 40% as many cells as the ring has, never more than two tiles from the board so the
  shore is not taken for more of it. A shore cell's sea sides must be next to each other and four at most
  (the coast tiles there are), and no pond is shut inside the land. The camera frames board and shore.
  **A wargame map** (Damon, 2026-12-19: "the biomes don't blend visibly causing ugly barriers, an island
  keeps being used inland, and you shouldn't be using marsh or wetland tiles because those are impossible
  to represent for a wargame. Don't forget this is a wargame map"):
  - *Marsh is never laid*, on any map: Marshes Set 01 (AG01-AG16). p11 rule 7 (the swamp tile) is unused.
  - *Island tiles are never laid*: river tiles whose water cuts land off from the rest of the tile,
    measured from the meshes at the river water level: AV09 19% of the tile, AV12 19%, AV01 11%, AV10 6%.
    The other river tiles measured (AV02-08, AV11, AV13, AV14, AV39-42) have none. The river crossings
    AB01-AB09 were not measured. `unfitForBattle` in `src/world/mapgen.ts`.
  - *Country changes by degrees.* p6 Tile Edges: a Mountain edge matches the highland pack only, a Hill
    edge highland or lowland. The book asks that of one edge of a new tile; on the contained map it is
    kept on every join, so mountains never stand straight against plain, river or shore. Forest may stand
    against mountains as well as hills (Damon, 2026-12-19: "Forest is fine"), because the six hill tiles
    of a set allow one mountain on a small board and no range. A range of mountains is set
    down first, inland, at the highland pack's share of the board.
  - *Rivers.* With no marsh to end in, a river runs from a lake tile to the sea. River mouths on the
    shore are tried last, and those whose river stays in the shore before those that send it into the
    board. Measured mix of the board now: about 22% highland, 60% lowland, 18% river valley.
  The open laying (no `area`) is unchanged apart from the tiles left out, and still has the gaps described below.
  **Tiles left out** (Damon, 2026-12-19): AC03, AC04, AC06, AC07, AC15, AC16 and AV33 are never laid,
  because one of their coast ends matches no other tile within the 1 mm profile rule
  (`unmatchedCoastTiles` in `src/world/mapgen.ts` works the list out from the profiles).
  **Still not complete:** about 66 edges a map meet open water raw (154 before any of this), mostly where
  sea would have to sit directly beside land with no coast edge between, which few tiles have.
  `scripts/dev/shore-closure-test.ts` measures it.
- **No fog of war** (Damon, 2026-12-19). Nothing on the map is hidden; weather clouds are thin enough to
  see the land through.
- **Heraldry** (Damon, 2026-12-19). Each player picks a primary colour, a secondary colour and an icon from
  game-icons.net (CC BY 3.0; public/game-icons/LICENSE.txt). Held settlements fly a cloth flag in the
  primary colour with the icon in the secondary (p4 and p59: coloured flags show who holds a settlement),
  and the gabled roofs of towns and farms in every hex a realm holds are painted its primary colour. Fortress
  tiles keep their stone. Independent settlements keep the orange flag (p13).
- **Seasons on the map.** Spring green and blossom, summer-dried grass and ripe crops, autumn woods and
  stubble, winter snow and bare trees, following the calendar below.

## Oblivion on the map (two players)

**This section's first part replaces what follows it wherever they differ** (Damon, 2026-12-19, later the
same day). The older text below is kept for the record of how it was first built: scenario tiles, armies
that march, three and four players.

- **Open war at two players too** (Damon, 2026-12-19: "open war mode should be an option at 2 players as
  well ... let's make sure it's properly supported all the way up"). Two players choose Oblivion or the open
  war on the setup screen (`SetupConfig.mode`). `scripts/dev/open-war-test.ts` plays whole open-war campaigns
  at every count from 2 to 20 and checks them as they run.
- **Two players only.** "Cancel support for oblivion campaigns above 2 players then, it doesn't work the
  way we're building it." Three players and more play the open war. The code for pairs and a second centre
  tile is still in `src/campaign/oblivion.ts` and is not reached.
- **Realms of four tiles round a neutral centre tile.** "The player own only 5 tiles max, with them spreading
  out from a neutral center tile. All other tiles that aren't a part of the original 4 they own should be
  neutral as well, but the first battle is fought over the central neutral tile. The idea is to keep them
  connected but to keep unconquered tiles as places for narrative matches." The fifth tile: "in case you
  need an extra tile to stretch to a neutral central tile while safely placing all players in range of
  others". In 150 two-player maps no realm has needed it.
- **Realms do not touch.** "The players territories shouldn't be touching at the start."
- **Opposite sides of the island.** "Effectively opposite sides of the island, with a single zone reaching
  out towards the middle neutral hex, and the remaining central tiles should separate the two kingdoms."
  One tile of each realm is on the centre tile; the layout kept is the one with the realms furthest apart
  and balanced across the centre. With both on the centre tile their nearest tiles are two apart.
- **Nobody marches.** "NO MARCHES. The whole point of them meeting at a central neutral tile is the battles
  start immediately and you just declare you're going to try and claim an empty tile, and someone who is
  also touching it can try to stop you." No army pieces stand on the map. On their turn a player declares
  a claim on a tile beside their land; the other player, if their land touches it, contests it or lets it
  go. Contested, it is a battle and the victor holds the tile (the app's existing rule for battles).
- **Map**: 18 tiles, two realms of four and ten neutral (`NEUTRAL_TILES`), the size Damon approved.

Claude's readings, each needed to make the above run and each waiting for Damon:

- Which scenario a contested claim is: the next one of the tree that either player has to play, the
  claimant's first. Only two scenarios are tied to a tile: Doomed Patrol to the centre tile, Gateway to
  Oblivion to the Portal. (Before, every scenario had its own tile and was marched to.)
- Until Doomed Patrol is played, the centre tile is the only tile that can be claimed.
- A tile the other realm holds can be claimed, and its holder always defends it (land is taken by battle
  in Mighty Empires; "the push and pull aspect of territory claiming").
- The Portal can be claimed only in tier 5, from anywhere.
- **Capitals cannot be claimed** (`CAPITALS_FALL = false`). With capitals open a player can lose every
  tile and then nobody can play their scenario: 5 of 150 simulated three-player campaigns stalled.
- A claim nobody contests, or nobody can, takes the tile without a battle.

Measured (30 simulated campaigns, every claim contested where it makes a scenario): a two-player campaign
is 10 scenarios in 5 rounds, two a round, and about 7 tiles are still neutral at the end.

### As first built (superseded above)


Built 2026-12-19 from Damon's rulings above and the book (docs/rules/oblivion-campaign.md). The code is
src/campaign/oblivion.ts; the test is scripts/dev/oblivion-test.ts and whole campaigns are played by
scripts/dev/oblivion-sim.ts.

**From the book, as printed**
- Agendas and their split: 2 players one of each, 3 at least one of each, 4 two of each; kept for the
  campaign; any Faction (p87-88). Chosen on the setup screen.
- Players of the same Agenda never face each other (p88): an ally's army bars the hex it stands on.
- Tier 1: Doomed Patrol, Rising Tensions, Border War, in order, against the same opponent; with three
  players the one alone on their Agenda plays the three twice, once against each opponent (p88).
- Tiers 2 to 4: each player's Active Scenario, by Agenda in tier 2 and by Victory or Defeat as Protagonist
  after that, played once a tier; the tier moves on when every player has played (p88, tree p91).
- Antagonist Bonus [n]: Omen draws for winning as Antagonist (p90). The app counts the draws; the cards
  are not in it (Damon: "Omen cards are not assumed").
- Tier 5: Gateway to Oblivion with every player in it; the Agenda that wins it wins the campaign (p89).
  The battle orders list who has a Journey benefit (p110).
- Army sizes and the composition rules of each scenario (p94-111), and Creeping Madness (p93).

**From Damon**
- One tile for every scenario.
- *The opening* (2026-12-19): "instead of starting with both players far apart, it should operate similar
  to how planetside 2 starts matches. all factions have territory leading up to neutral territory that
  separates them. for a 4 player campaign you would need 2 neutral zones to accommodate 2 starting fights
  and the beginning of the push and pull aspect of territory claiming. This also reduces the amount of
  marching and allows the campaign to start on turn 1." As built:
  - Each side holds the tiles of its own scenarios from the start: the six Guardian scenarios are
    Guardian land and the six Corruptor scenarios Corruptor land, shared equally between the players of a
    side, round their capitals.
  - Between each pair of prologue opponents lies a neutral zone of three tiles: their own Doomed Patrol,
    Rising Tensions and Border War. One zone with two players, two with three or four. The Portal is
    neutral.
  - The map is 18 tiles for two players, 22 for three, 23 for four.
- The scenario a player has to play next is their objective. Its tile stands under a shaft of light with
  their name on it, and the bar along the top of the table shows the tier and everyone's objective.
- Revenue, events, seasons, weather and the armies' points run as before. A scenario is fought at its
  printed size, not at the armies' points.

**Claude's readings, for Damon to confirm or change** (each is the nearest thing the rules already said,
not a new rule; none has a number of Claude's in it)
- *When a scenario is fought.* When the player who has to play it and an army of the other Agenda are in
  battle on its tile, whoever marched in. This is the existing rule that a battle is joined when an army
  enters an enemy army's hex, and P1's rule that a battle on a site is fought as its scenario.
- *Met on the way.* A battle between Agendas anywhere else, or on a tile whose scenario neither has to
  play, is an ordinary battle: Terrain Table, the armies' own points.
- *After a scenario* the map changes as after any battle: the winner holds the tile, the loser falls back,
  the interim +5/-10 points.
- *Choosing an opponent for tier 1* ("each player chooses an opponent", p88): the opponent is the player
  across your neutral zone, set when the map is laid out.
- *Where the armies start:* on their own land beside their Doomed Patrol tile, not in the capital, so the
  first scenario can be joined in round 1 ("allows the campaign to start on turn 1").
- *What stands on the starting land:* each tile is rolled on the Tile Type chart, as a founding realm
  rolls for its tiles (p13 rules 7-9). Luck of the roll can give one realm more revenue than another.
- *An ally's land* is marched through and not taken, and a battle won on it leaves it the ally's (p88:
  players of an Agenda "are on the same team").
- *Capitals can be taken* like any other tile. (Planetside's warpgates cannot; nothing was said, so
  nothing was changed.)
- *Choosing an Antagonist* in tiers 2 to 4: the book does not say how (noted in oblivion-campaign.md 1.5.10).
  Here it is whichever opponent meets the Protagonist on the tile.
- *The finale* is joined when two armies of different Agendas meet at the Portal; the book has all
  players fight it at once, and the orders say so.
- *Length.* An Oblivion campaign has no count of rounds: it ends with the finale.
- *Which scenario is on which tile.* For equal footing: a zone's tiles and the Portal as near the same
  march from the capitals they lie between as the land allows; within a side's land, each Guardian
  scenario and the Corruptor scenario at the same place on the tree (A War for Peace and Fueling the
  Fire, and so on) the same march from their own side's capitals and from the other side's. Every realm
  is in one piece with its capital. The most equal of six maps is kept. The Portal
  tile (AL01) is the finale, as P1 already had it; Burial at Sea, a raid on a fishing village, goes on a
  tile at the rim of the board, beside the shore, where that costs no fairness. No other scenario is matched to its tile's terrain.
- *No other legendary sites* are placed on an Oblivion map; the Portal is the only one.

**What the simulation shows** (on the inland board with its coast ring; 10 campaigns each; everyone a scenario needs marches straight to its tile)

| Players | Tiles | Scenarios played | Rounds to finish | Rounds in tier 1 | Battles on the way |
|---|---|---|---|---|---|
| 2 | 18 | 10 | 28 | 5 | 0 |
| 3 | 22 | 16 | 49 | 14 | 0.3 |
| 4 | 23 | 19 | 50 | 12 | 1.9 |

Every campaign finished, and Doomed Patrol is joined in round 1. The opening is quicker than it was (the
prologue took 7 rounds with two players when both started in their capitals), but the whole campaign is
no shorter: after tier 1 each scenario is still a march of about three rounds, because an army moves one
tile a round and both armies have to reach the tile. The 3- and 4-player figures are for one scenario at
a time; a table that plays its pairings side by side needs fewer rounds.

## The calendar (from the rulebook, Damon asked 2026-12-19)

Damon asked whether Mighty Empires plays one season per turn. It does not: p16 makes each campaign turn one
**month**, six of them from the spring to the autumn equinox, and p35 then has the **Winter**, when play
ceases (twelve winter phases, from the Autumn Equinox to the Spring Equinox). The app follows that: a
round is a month (months 1-3 spring, 4-6 summer), after month 6 the campaign stops for the Winter, shown
as the Autumn Equinox and then the winter, and the Spring Equinox opens the next year. The app does not
run the twelve winter phases yet (see question 2). The campaign length setting still counts rounds, so
"10 rounds" is one season of six months, a winter, and four months of the next.

## Weather (Claude's simulation, kept by Damon)

Damon asked (2026-12-19) for simulated weather systems, and for battles fought where it is snowing to get a
battle effect. The simulation is mine; Damon chose to keep it (2026-12-19): each campaign turn, weather fronts
are drawn from the campaign seed and the turn (more in autumn, winter and spring, fewer in summer), drifting
on a westerly wind; a hex under a front gets rain, or snow where its coarse temperature (latitude, highland,
season) is below the snow line; the heaviest falls are thunderstorms and blizzards. The same turn always
gives the same weather. Every battle records the weather on its hex and the battle dialog shows it.
What weather does to an MK4 battle is Damon's rule above (`WEATHER_BATTLE_EFFECTS` in src/campaign/data.ts).

## Map size follows the player count (from the rulebook)

Mighty Empires p13 rule 1: a game is for two or three players, and "with the addition of further sets more
players can be accommodated"; p18 also lets players combine several sets. The app lays one set (a full copy
of the four packs and 6 capital tiles) per three players, rounded up:

| Players | Sets | Capital tiles | Land tiles (typical) |
|---|---|---|---|
| 2-3 | 1 | 6 | 50-70 |
| 4-6 | 2 | 12 | 125-155 |
| 10-12 | 4 | 24 | 255-300 |
| 19-20 | 7 | 42 | about 470 |

## Open questions for Damon

1. **How the three systems fit together.** Mighty Empires is a season/winter campaign with banners, baggage,
   scouting, sieges and revenue in crowns; Oblivion is a scenario tree with Agendas and Omen cards; MK4
   fights the battles at 30-100 point encounter levels. The app still runs opencode's interim loop (one army
   per player, march one hex, +5/-10 points, reinforce 5 pts for 5, upkeep 1 per 25 points), which is **not
   from any of the books**. Which Mighty Empires phases should the app run, and how do Oblivion tiers and
   scenarios attach to Mighty Empires battles?
2. **Iron Kingdoms lore on the map.** Decided: no fixed map (below). Still open: should realms,
   settlements or regions carry Iron Kingdoms names, and does a faction's homeland terrain matter?
3. **Oblivion player count.** Decided for 2-4 players: an Oblivion campaign on the map ("Oblivion on the
   map" above). Still open: how, or whether, Oblivion runs with 5-20 players, where a legendary site still
   gives a random Oblivion scenario.
4. **Hexton extras.** Claude's proposals are in PROPOSALS.md.
5. **Raising a destroyed army again.** The book raises troops over the Winter (p44 Recruitment, 100 points
   a crown) and places banners in the empire's settlements (p47 Deployment); the app runs neither phase,
   and its armies are 30-100 MK4 points. Damon, 2026-12-19: "a destroyed army can come back as an ally of
   the person who destroyed them at half strength." The open details (half of which figure, when and
   where it comes back, what being an ally means) Damon asked Claude to answer; the answers
   are PROPOSALS.md P5, approved and built 2026-12-19. **Settled.**
6. **Events that wipe out troops.** Plague ("all troops in that settlement are wiped out") and Dragon Rage
   ("any banners in the tile are completely destroyed") still put the army on its 30-point floor (Claude's
   choice, made when no army could be removed). Should they now destroy it as printed?

## The war table (presentation; decided by Damon, 2026-12-19)

These are rulings on how the campaign is shown, not on its rules.

- **The look is steampunk fantasy.** Real materials (wood, brass, iron, paper), not flat panels.
- **The map is the star.** The whole world at war, changing hands, fills the screen. Controls sit in one
  wooden rail on the bottom edge: gauges, plates, switches and one furnace button for whatever the turn is
  waiting on. Information at the top of the screen is also allowed.
- **The world is a warcaster's illusion over the table**: a full 3D hologram floating above the wood, not a
  literal paper map.
- **Borders**: a realm's outer frontier is a thick line of its colour; edges inside the realm are much
  thinner, so its tiles blend together.
- **A hall, a table with an edge, a low view** (docs/CRITIQUE-2.md, build order 1; Damon, 2026-12-19:
  "the command center and place where the gods themselves look down", "the entire ui and table can be 3D").
  The resting view is low and oblique, looking across the world to the far rim; the plan view is pulled
  up to. The table ends in a raised oak rim bound in brass, and round it stand stone pillars with hanging
  lamps and banners in the dark (`src/world/hall.ts`), lit only by their own lamps. The sea darkens and
  loses its glints toward the edge of the illusion, the vignette is deeper, and the band of focus is kept
  at the resting view.
- **The scene answers the players** (docs/CRITIQUE-2.md, build order 2; `beats` in
  `src/world/renderer.ts`). Looks only, no rule. A turn begins: the light swells over that player's realm,
  the rest dims, the camera drifts to it, one soft bell. A tile is chosen: the camera eases to it (after
  the moment a second press would make it an order). Battle joined: the camera drops low on the tile under
  cold, restless light. Result recorded: a ring of the holder's colour spreads from the tile, then the
  camera pulls back to the whole table. The month turns: a band of light crosses the illusion. Any touch
  of the map cancels a camera move. Not built: a falling banner (an Oblivion campaign has no pieces on
  the map), a hum on selection.
- **Sheets lie on the rim** (docs/CRITIQUE-2.md, build order 3). Battle orders and the round dispatch
  are no longer laid over the map behind a dark backdrop: they lie at the right of the table, slightly
  turned and lit from the illusion's side, and the picture slides left (`setDock` in
  `src/world/renderer.ts`) so the place in question stays in the middle of the table still in view. The
  text is ordinary HTML, so names stay typeable. The orders scroll inside the sheet on a thin ink bar,
  and the table can no longer be shifted by focus (`overflow: clip`). A battle already waiting when the
  table is opened gets the battle view too. Under 900px wide the sheet takes the width, as before.
- **Sites of light, fewer names, one brass strip** (docs/CRITIQUE-2.md, build order 4). A scenario's
  tile and a legendary site carry a sigil of light turning at the foot of their shaft (gold where a
  scenario is due, blue otherwise), and their names are lettered in light with no box. Only the scenarios
  due now are always named; every other site or battlefield is named on the tile under the pointer or
  close to where the camera looks, and nothing is lettered under the top strip. The Oblivion tree along
  the top is one engraved brass strip with a cut line between sections and an enamel line for the Agenda.
- **The conjuring and the ending** (docs/CRITIQUE-2.md, build order 5). No loader text: while the tiles
  are fetched the table and hall stand and the working on the oak turns fast and pulses. A new campaign's
  map is then laid over about twelve seconds into the sea that is already there (Damon's start-up, kept):
  each tile falls faster as it comes and settles with one small rebound, while the camera starts close
  and low to one side and comes round to the resting view as the last tile seats; then the realm names
  write themselves on. The ending: the war is replayed across the map once (with a plate to skip to the
  ending), the camera goes to the victor's capital and their banner unfurls over the table, and the
  standings arrive last as a sheet on the rim. Not built: the rising drone (no such sound in the set);
  the sea is not flooded out from the centre, since Damon asked for the map to come down into an
  existing ocean.
- **The rail is modelled** (docs/CRITIQUE-2.md, build order 6; `src/world/railScene.ts`). The near rim
  is a second small scene drawn behind the rail's DOM: an oak board with a brass edge, the season dial
  (toothed bezel, enamel face, a needle that swings on a spring, glass), the round lamps, the realms'
  shields in a brass-framed well with a lamp over the one to move, the toggle switches with real levers,
  the gazette printer with its wheel, and the furnace (turning toothed ring, bolted iron door, fire behind
  glass that gives under the hand). They are lit by the illusion's light for the season and its lightning
  (`illusionLight` in renderer.ts), by the furnace, and by the round and turn lamps, and they throw
  shadows on the wood. Every word, hit target, tooltip and focus ring is still the DOM's, laid invisibly
  over the model; the scene reads each instrument's place and state from the DOM. Flat by choice: the
  readout's words, the date plate, the Menu plate and the paper tape.
- **The muster is taken at the table** (docs/CRITIQUE-2.md, build order 7; `SetupScreen.tsx`,
  `bareTable` in renderer.ts). Setup opens in the dark hall at the bare table, its working barely lit, with
  the muster roll lying on it. Each player on the roll has a shield set down on the rail, one after the
  other (press one for its colours and icon), and the furnace begins the campaign, which goes straight
  into the conjuring. The form's fields and rules text are unchanged.
- **Dark bronze and gilt, no box round the picture** (Damon, 2026-12-19: "it still looks like a flash game.
  I want epic, cinematic, steampunk fantasy"). Plates are blackened bronze with gilt lettering and a
  hairline of gold, not bright yellow with dark letters. The brown frame round the map is gone: the hall's
  shadow closes the picture. The rail is dark walnut lit in pools by the furnace and its lamps; its cast
  pieces are tarnished bronze; the season dial is dark enamel lettered in gilt; the furnace's words burn
  in the fire. Paper is browned vellum. The top strip moves aside when a sheet lies on the rim.
- **The table says how the campaign stands, once** (Damon, 2026-12-19: the top "showed the same
  information for both players", the bottom repeated it, two things said it was spring, and "rounded
  boxes for everything" read as a cheap digital game). In an Oblivion campaign the top is the standing,
  lettered on the dark with no box: each realm's shield, name and Agenda, battles won and Omen draws held;
  the tree's five tiers with the present one lit; the scenario to be played, named once when both share it
  and on each side when their branches differ (tiers 2 to 4); and a line of land, each realm's tiles
  against the unclaimed. The rail keeps one date, one prompt (whose move and what to do), the tape, two
  switches and the furnace, lettered on the wood. The season dial, tier lamps, realm shields, printer box
  and "press to read" caption are gone from it. Open war (three or more) keeps its round lamps and realms.
- **The open war says how it stands, once** (Damon, 2026-12-19, "Do open war"). With three or more realms
  the top of the table carries the month against the campaign's length, then the realms in the order the
  engine already ranks them (`getStandings`: tiles held, then army points, then battles won), each with its
  tiles and battles won, "capital lost" where its capital is in other hands, and one line of the land in
  the realms' colours against the unclaimed ground (`OpenWarBar.tsx`). The rail loses its round lamps and
  realm shields; its date gives only the season and year, and whose move it is is said in the readout
  alone. Presentation only: nothing is scored or ranked that the engine did not rank before.
- **The war room is built from real models, outside the camera's turn** (Damon, 2026-12-20: the turn "goes
  behind the pillars and gets cut off"; "sconces that have an actually nice fire texture"; dress the room from
  the Quaternius assets). The pillars are gone. A ring of the Medieval Village MegaKit's stone walls stands
  beyond the farthest the camera can draw back (its zoom-out is capped inside the room), with the Fantasy Props
  MegaKit's iron torches, bookcases, weapon racks, chests, desks, shields and banners against them. Each torch
  burns Unity's SmallFlame01 flipbook. The room is lit only by its torches and the illusion's glow. The table's
  rim and the rail are Poly Haven's Dark Wood. All CC0 (public/hall/LICENSE.txt). Looks only.
  A way in and a view out (Damon, 2026-12-20: "no one can get in or out"): an arched oak door in a stone frame
  on the far wall the resting camera faces, and tall windows on both storeys. Out of them, the season in the
  campaign (Damon: winter cold blue with snow drifting past, spring blue under cloud with light rain, summer
  bright blue with now and then a lazy cloud, autumn golden under cloud; "treat it like the upper floor of a
  keep", "actual skyboxes"): Poly Haven sky-only HDRIs, one a season, blended as the season turns, and the
  day coming in at the windows takes the season's colour.
- **No flat coast** (Damon, 2026-12-19: "3 coast lines in this map are long flat edges ... make this
  impossible and add extra tiles if needed to make it not look like a geometric shape"): a hard rule of the
  layer. A flat run is a row of shore tiles with open sea all along one side. Wherever one is longer than
  two tiles, scenery tiles are added out to sea from the middle of it (two wide, since a cape one tile wide
  can only be flanked by river mouths), again and again, and a shape that still has a flat run is thrown
  away. About 34 to 41 scenery coast tiles a map for 2 to 8 players, up from about 26 to 32.
- **The ocean** (Damon, 2026-12-19: "the ocean tiles are breaking the texture of the actual water ... have
  it plonk down into an existing ocean and skip placing water tiles, and let's get an actual ocean
  simulation with waves"): AO01 ocean tiles stay in the campaign's data but are never drawn or laid. The
  sea is one sheet of water that is there before the first tile comes down; it draws back from under each
  board tile as it lands. The swell is a sum of nine Gerstner waves (Fournier and Reeves 1986; GPU Gems
  ch. 1): the three longest move the surface, all nine light it, speeds follow the deep-water rule, and
  the short waves are read a little out of place so crests bend and do not cross in a lattice. Whitecaps
  form where crests are pinched hardest. The swell rises away from land and the water is paler over the
  shelf; bays, rivers and lakes are still. A line of wash runs on sea shores.
- **The sea meets the coast** (Damon, 2026-12-19: "the sea doesn't interact with the coast and seemingly
  disappears right off it"; "the coast tiles still have ocean modelling and the waves all stop dead at the
  edge of the hex and not at the coast"). Once the tiles stand they are drawn once from straight above
  into a height map, cut at the water level into land and sea, and a distance transform gives every point
  of the sea its distance from dry land (the depth cache of the Crest ocean system; the per-island
  distance field of Atlas). From that field: the swell dies as it comes in instead of at the hex edge;
  near land the waves' phase is the distance to shore, so rollers run along the real coast, whiten in a
  breaking range and end in a wash at the waterline (the shape of Unity HDRP's shore wave; some waves are
  let pass and their length drifts, so they do not come in like a drill); the water pales over the shelf
  and thins to nothing on the beach. The sea that coast tiles model as low ground is not drawn, except its
  foot right by dry land. On land the field is the distance to the sea, so sand is painted only on real
  shores and not along a low seam between two tiles. Not from a source: the moving wash on the beach
  (the research found no published method for it).
- **Tile edges** (Damon, 2026-12-19: "better visually blend the edges of the hexes"): the baked shade and
  relief of each tile fade out toward its rim, so two tiles no longer meet in a dark crease; the earth-
  coloured cut side of a tile is drawn only below the ground, so a hill that runs to its tile's edge keeps
  its own rock and grass; the hairline between tiles inside a realm is half as strong. The ground colour
  already ran across tiles.
  Second pass (Damon, 2026-12-19: "blend the seams between the inland tiles"): over the last of a tile
  its ground runs into the open ground of the place, which is the same on both sides of a join, so a
  marsh's peat, a mountain's foot or a town's yard no longer stops at the hex; the ground there is lit as
  level ground, so two rims that tilt differently do not meet in a line of light and shade; and where one
  rim sits lower than the next the cut is turf, not a dark wall. Trees, buildings, snow and water keep
  their own colour to the edge: standing water in a marsh tile still ends at the hex, because the water
  is the tile's own model.
- **The Campaign Gazette is a ticker printer**: it shows the latest headline, and is pressed to pull out
  the full page.
- **No player-facing information on the table**: army lists, war chests and purchases belong to a separate
  web app (to be built; it will import lists exported from the Warmachine app). The table runs the turns:
  marching, recording who won a battle, ending the turn. The engine's Reinforce action is kept but has no
  control on the table until that app exists.
- **Title type**: Grenze Gotisch.
- **Sound**: ambience, effects and music, each with its own volume and mute. Medieval music on the map;
  epic and symphonic metal in battle.
