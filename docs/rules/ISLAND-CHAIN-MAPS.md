# Island-chain maps (design, with a working prototype)

For the planned combined campaign: **Dystopian Wars (4th edition)** for naval and air battles,
**Warmachine MK4** for ground battles. Damon, 2026-12-20: the map "needs to figure out how to use the ocean
tiles without having the ocean tiles ruin the actual ocean part of the 3D map".

**This is a map and rendering design. It contains no campaign rules.** What a sea hex does, how fleets
move, which battles are Dystopian Wars and which are Warmachine, and every number that shapes the map are
Damon's to decide. Each one is a setting or a marked blank, and is listed under
[Open questions for Damon](#open-questions-for-damon).

Status: prototype built behind a new setup choice, **Campaign: Island chain · prototype map**. Oblivion and
the open war are unchanged.

---

## 1. How maps are made now

**Generator** (`src/world/mapgen.ts`, called from `src/campaign/map.ts generateMap`):

- Maps are laid from Hexton Hills tiles by the Mighty Empires (1990) laying rules (p7-12): packs, edge
  matching (`edgesFit`), coastlines that continue from tile to tile with matching cliff and beach profiles
  (`coastFits`, profiles measured from the meshes by `tools/tile_pipeline/edge_profile.py`).
- With players given, the **contained map** is used (`layIsland`): a compact convex board of inland tiles
  (`islandShapes`: no cell more than three sides to the sea), closed all round by one ring of coast tiles
  that are **scenery, not campaign hexes** (Damon, 2026-12-19). Headlands are grown and long flat coasts are
  broken up; mountains are set inland first; the whole thing is solved together as a constraint problem.
- The result goes into the campaign as `Campaign.hexes` (the board: the only campaign hexes) and
  `Campaign.sea` (`SeaCell[]`: the coast ring, plus AO01 cells from `fillSea` on the book-laid map).

**Tiles** (`tools/tile_pipeline/`, `docs/tiles/hexton-tiles.md`): print STLs normalised to one cut plane,
built into GLBs with circumradius 1. Water is part of the print: river beds at about 0.4 mm, sculpted sea
surfaces at 0.5-0.9 mm, ground at 1.4-2.0 mm above the cut plane (`classify_edges.py`). The catalogue
(`build_catalog.py`) gives **AO01 Ocean 01** the role "open sea (filler)" and leaves out the ocean feature
tiles **AO02-AO09** (Islands 01/02, Shipwrecks, Monstrous Fish, Skull Island, Whirlpool, Sunken Temple,
Pirate Temple). All nine are built (`public/tiles/lo`, `public/tiles/hi`).

## 2. How the 3D map draws its ocean now

`src/world/renderer.ts buildTerrain`, `src/world/waterMaterial.ts`:

- **One ocean sheet.** Every cell that is not a board hex, out to an ellipse round the map, is one merged
  `hexSheet` at sea level (`SEA_WATER_MM` = 1.15 mm), cut fine enough (detail 4) for a Gerstner swell of
  nine waves to move it. Because it is one mesh and the waves are a function of world position, it has no
  seams.
- **AO01 is never drawn** (commit 97a8550, Damon 2026-12-19: "the ocean tiles are breaking the texture of
  the actual water ... skip placing water tiles"). Only coast tiles are drawn.
- **Shore field.** `bakeShore` renders the drawn tiles from straight above into a height map, cuts it at
  1.15 mm into land and sea, and runs a distance transform. The water shader uses it for shoal colour,
  surf that runs along the real coast, the wash line, and thinning the water onto the beach.
- **Coast tiles' own printed sea is discarded** where the shore field says open sea
  (`terrainMaterial.ts`, `uWaterMm > 0.9 && hmm < uWaterMm - 0.01`), so the moving sheet shows instead.
- Board hexes get their own still water sheet (rivers and lakes; `aSea` = 0, no swell). A "cover" sheet
  lies under the board while tiles are laid; a dark "deep" sheet sits under everything.
- Owner colour, frontier, selection and reach are drawn **by the tile mesh's shader**, from per-instance
  attributes (`aOwner`, `aState`, `aEdges`). Picking ray-casts the tile meshes, then maps the hit point to
  a hex with `fromWorld`.

## 3. The ocean-tile problem, stated exactly

A campaign hex today is a tile mesh: it is selectable, ownable and shows a frontier only because it is an
instance of a drawn tile. Making sea hexes campaign hexes the same way (AO01 tiles in `Campaign.hexes`)
breaks the ocean in five measured ways:

1. **The printed sea pokes through the water.** AO01's sculpted surface runs 0.42-1.27 mm at its edges and
   up to 1.42 mm inside (`data/edge_profiles.json`, `data/tile_edges.json`). The water sheet is at 1.15 mm,
   so wave crests of painted plastic stick up through the moving water as a frozen stipple.
2. **The shore field reads those crests as land.** `bakeShore` calls anything above 1.15 mm land, so every
   crest becomes a pinprick island: surf rings, shoal colour and the wash line appear all over open sea.
3. **The swell stops at every sea hex.** The ocean sheet is built only on cells that are not board hexes,
   so it is cut out under every campaign hex. Board hexes get a still sheet (`aSea` = 0) instead: still
   water inside each sea hex, moving water round it, a visible seam on every hex edge.
4. **The discard that hides a coast tile's printed sea does not apply.** It keys on the shore field, which
   item 2 has broken.
5. **The frozen sculpt does not match the live swell**, and the coast family paint and hex rim shading
   (`terrainMaterial.ts`) draw a hexagon outline into the sea on every tile.

So the ocean must stay one sheet, and a sea hex must be a campaign cell **without** a tile mesh.

## 4. What the sources ask of the map (facts, not rules)

- **Mighty Empires p33** (`mighty-empires-1990-p33-50.md`): the campaign has ships, but no sea tiles. "Ships
  may occupy the water portion of any coastal map tile", move one tile a turn, and "cannot be moved off the
  map into the imagined area of open sea". Sea battles are abstract. Island-chain sea hexes are therefore
  **new**: the book has no rule for them.
- **Dystopian Wars 4th edition** (`docs/rules/Dystopian Wars/DYSTOPIAN-WARS-REFERENCE.md`, uncommitted in
  the main checkout): Play Area at least 36" x 48", by Engagement Scale 48" x 36" / 48" x 48" / 48" x 72"
  (PDF p. 135). Terrain is placed in roughly 24" x 24" Terrain Areas with at most Mass 12 each (p. 135-136).
  Terrain types: Islands (a catch-all for islands, peninsulas, atolls and shorelines, with a 1" band of
  Treacherous Water), Territories (Islands at least 6" across), Impassable Ground, Structures, Icebergs,
  Grounding Hazards, plus Fog and Treacherous Water patches (p. 119-122). The Archipelago Encounter needs a
  Main Island and, in Medium and Large games, four Secondary Islands (p. 150-151). Amphibious models can
  Traverse Islands, and Ground Assault / Landing Party rules interact with Territories (Glossary v4.06).
- What a map could hand a Dystopian Wars game is therefore **which island or islands lie in or beside the
  sea hex fought over, and how big they are**. The generator keeps which island every land and coast cell
  belongs to (`islandOf`) so a later rule can use it. How a hex maps to a Play Area is not decided.

## 5. The generation method

**Each island** is laid by the existing contained-map method (`layIsland`) unchanged: a compact board of
inland tiles in a closed ring of coast tiles, every join by the laying rules, headlands, no long flat coast,
mountains inland, no marsh and no island-river tiles. Every ruling Damon made on the contained map holds on
every island. Only sizes with a compact shape can be laid (`boardShapeExists`): **7, 10, 12, 13, 14, 16, and
every size from 18 up** (8, 9, 11, 15 and 17 have no convex shape with no cell over three sides to the sea).

**Neutral islands** (Damon, 2026-12-20: "more smaller neutral islands"): a second set of islands with
their own count and size, and no capital on them. They are laid the same way, except that their board need
not be compact (`layIsland(..., compact = false)`): a cell may face the sea on more than three sides, so
every size from 1 land hex up can be laid. The coast ring round them still obeys every laying rule. Each
land hex records its island and whether it is neutral (`Hex.island`).

**Placing the islands** (`src/world/islandgen.ts layIslandChain`):

- **The map's size.** Every island is laid first. Each counts with a band of sea half the gap wide round
  its coast, and the map is the round area those would fill `MAP_FILL` times over: how crowded the sea is.
  Above 1 the islands crowd closer than their bands, never closer than the gap. Damon, 2026-12-20, on
  0.5 (4 players 24 hexes apart): "Tighter". Now 1.2: in the browser check, 4 capitals 16 hexes from
  their nearest rival and 807 sea hexes in play (was 1,961).
- **Home islands are spread evenly over the whole map** (Damon, 2026-12-20: "player capitals have to be
  spread out evenly too, with 14 islands, the fact that all 4 players are basically neighbors is kinda
  ridiculous"). Their sites start as far apart as they can (farthest-point sampling) and are then moved,
  over and over, to the middle of the part of the map nearest each (Lloyd's relaxation): the same method
  `mapgen.ts` uses to spread capitals over the contained map. Each home island goes as near its site as
  the gap allows. (Superseded: at first the home islands grew as a bending chain and the neutral islands
  were scattered round it, which put every player next door to every other.)
- **Neutral islands** go to random places in the map, each as near as the gap allows, so they fall among
  and between the home islands.
- Why spacing by a minimum clear distance: this is the acceptance test of **Poisson-disc sampling**
  (Bridson, "Fast Poisson Disk Sampling in Arbitrary Dimensions", SIGGRAPH 2007), applied to whole island
  footprints instead of points. It guarantees open water between islands at any size.
- Why not a noise map with a water level (the usual method: Red Blob Games, "Making maps with noise" and
  "Island shaping functions"; Civilization's fractal Archipelago scripts): those carve land out of a height
  field, but here the land is **laid from physical tiles by edge rules**, and an island must close in a
  ring of coast tiles whose profiles match. Laying each island as a whole contained board, then placing
  the boards, keeps every tile rule; carving coastlines from noise would not.

**The sea in play** (`waters`): all the sea of the map's round area, every cell within `seaReach` of a coast
beyond it, and any lagoon or strait shut in by islands. So the sea between islands spread far apart is one
body of water a fleet can cross, never pockets round each coast (the test checks it is one piece). With
`coastIsSea`, the coast ring cells are sea hexes too.

**Capitals**: one per player over the home islands' land, by the contained map's even spread
(`evenCapitalSites`). Never on a neutral island. With one home island a player, every capital is on its own
island and the test measures the spread: each capital's distance to its nearest rival, least over
greatest, is 0.88-1.00 at 4, 6 and 10 players (browser check, 4 players: all four exactly 16 hexes from
their nearest rival). Whether several capitals may share a home island is an
open question.

**Tile supply**: each island may use `sets + 1` copies of each board tile, as the contained map does, so a
tile can repeat between islands.

## 6. Sea hexes as campaign tiles, with the ocean kept seamless

The method is Catlike Coding's **cell data texture** (Hex Map tutorial, part 20, "Cell Shader Data"): one
texel per cell holds what the shader needs to know about that cell, written by the CPU when the campaign
changes and read in the shader; the water mesh is built once. Used here:

- **Data.** `Campaign.waters: SeaHex[]` (`id`, `q`, `r`, `tile` = AO01, `rot`, `owner`). Sea hexes are
  **not** in `Campaign.hexes`, so nothing in the engine that means land (revenue, Tile Type chart,
  marching, Oblivion) sees them, and the ocean sheet is not cut out under them.
- **Never drawn as tiles.** The ocean sheet already covers every cell that is not a land hex, so sea hexes
  sit in the one moving sheet: no AO01 mesh, no printed crests, no seams, no change to the shore field.
- **Cell texture** (`renderer.ts updateSeaCells`, `waterMaterial.ts CELLS`): a float RGBA texture, one texel
  per axial cell over the map's bounds plus a one-cell margin: rgb the holder's colour (linear), alpha =
  flags + 16 x (holder index + 1). Flags: sea hex, selected, reachable or highlighted. Land hexes are
  written too, holder only, so a realm's frontier is not drawn between its own sea and its own land.
- **Finding the cell in the shader.** Catlike Coding passes cell indices on the vertices; that does not
  work here because the sheet's triangles do not follow the cells. Instead the fragment's rest position
  (before the swell displaces it) is turned into an axial cell with the same formula as `hexgrid.ts
  fromWorld` and cube rounding. Because the rest position is used, borders lie still while the waves move
  beneath them.
- **What is drawn**, matching a land tile's bands (`terrainMaterial.ts`): a held sea hex gets its realm's
  wash and a thick frontier line on edges whose neighbour has another holder, a hairline on its own inner
  edges; selection is the same white band; reach and highlight the same gold ring; every sea hex in play
  has a faint hairline so the sea reads as a board of hexes. Foam is drawn over the tint, and the tint
  fades into the dark edge of the illusion like the rest of the sea.
- **Picking** (`renderer.ts pick`): if the ray meets no land hex, it is intersected with the sea surface
  plane and the cell there is the sea hex.
- **Bounds and framing** include the sea hexes, so the ocean sheet, the table and the camera reach every
  sea hex in play.

**Ocean feature tiles (AO02-AO09), for when Damon rules on them** (PROPOSALS P4 is unapproved, so the
prototype places none): they would be drawn as tiles on a sea hex with their printed sea removed, by the
discard the coast tiles already use, and with the shore bake's land cut raised above AO01's highest printed
point (1.42 mm), so only the island, wreck or temple stands out of the one sheet. Not built.

**The table** (every mode; Damon, 2026-12-20: "make it so the edge of the table matches the furthest rune
ring on the table, not a huge amount passed it"): the table's rim now stands 0.35 world units past the
outer band of script (`tableMaterial.ts tableRim`), where it stood at 1.42 radii of the working before. The
hall's pillars, lamps and banners stay where they were (`HALL_RIM`), so they do not close in on the
camera. The spokes end with the outer script.

## 7. Fit with the reducer and the save

- `SetupConfig.mode` gains `'islands'`, with `SetupConfig.islandChain: IslandChainSettings`.
  `createCampaign` lays the chain (retrying seeds until every player has a capital tile), puts the land in
  `hexes`, the coast rings in `sea` (scenery, as now), the sea hexes in `waters`, and then runs the **open
  war unchanged on the land**. That is a prototype harness only, so the map can be played and looked at.
  It is not a ruling on the mode.
- Legendary sites (P1, approved) are placed on the islands' land as on every open-war map.
- **Save format**: `Campaign.version` stays 4 and `waters` is optional. Saves from before load unchanged;
  campaigns other than island chains never have the field. `clone` shares `waters` (no action writes it
  yet); the first sea rule that changes a sea hex must copy it there as `hexes` is copied.
- **No reducer action touches the sea.** Sea hexes cannot be marched to, claimed or fought over until
  Damon rules on them.

## 8. The prototype: how to try it, and what was checked

- Setup: **Campaign: Island chain · prototype map**. The map settings are filled in from the player count
  (`islandChainDefaults`; Damon, 2026-12-20: "add some fucking defaults ... how the fuck is anyone
  supposed to just know what numbers are good from the start?") and follow it until a field is changed.
  The defaults are Claude's, from the maps tested: one home island of 7 a player, five neutral islands of 2
  for every two players, sea gap 2, reach 2, coast tiles as sea hexes (ME p33). They lay at every count
  from 2 to 20, each capital on its own island, 12-16 hexes from its nearest rival. An island size with no
  shape is refused with the list of sizes that work.
- `npx tsx scripts/dev/island-chain-test.ts [seeds]`: lays chains at four test sizes (2 to 10 players; test
  values only) and checks islands apart by the gap, every tile join by the laying rules, open sea on every
  outward coast edge, sea hexes never on land, the sea in play reaching out from every coast and in one
  piece, capitals on land; then campaigns through the real reducer (sea hexes apart from land hexes,
  surviving a save, untouched by play) and that Oblivion and the open war have no sea hexes.
- Browser check with neutral islands (4 players, 4 home islands of 7, 10 neutral islands of 2, gap 2,
  reach 2): fourteen islands in one sea, the small ones with closed coasts, scattered among the home islands.
- Browser check (4 players, 5 islands of 7, gap 2, reach 2, coast not sea): five islands in one moving
  sea with surf along each coast and no seam at any sea hex; held sea hexes drawn in their realm's colour
  with frontiers, a clicked sea hex ringed white, seen from the resting overview and close to the water.

## 9. Sites: settlements with something built in

Damon, 2026-12-20: "we need settlements that have things like a colossus foundry built into them already
that make them worth traveling to and fighting over". He then directed: seed the list with what exists, a
site does "what the fucking thing does", pick a balanced amount from the data, and sites are "map
information. it's just known". So every choice below is **Claude's, made at his direction**, and he may
strike any of it. Code: `src/campaign/sites.ts`.

| Site | Where it comes from | What it does |
|---|---|---|
| Colossus Foundry (a city) | Damon, 2026-12-20: "Colossus foundries enable the most powerful units in Warmachine, there can't be like 7 of them in a 4 player game" | Only a realm holding one may field colossals and gargantuans (on this map; Recon and Skirmish allow none anyway). The battle sheet says who may |
| Iron Mine | WD Mines Chart 2-4: base metals, "two gold crowns revenue each year" | +2 crowns at the Winter |
| Gold Mine | WD Mines Chart 5: precious metals, "three gold crowns each year" | +3 crowns at the Winter |

- **Known from the start:** a shaft of galvanic light over each site, its name lettered on the map, and its
  effect in the hex panel and hover plate.
- **How many:** one site a player, while the neutral islands last. Of those, one Colossus Foundry for every
  four players, at least one (`foundriesFor`: 2-7 players 1, 8-11 players 2, 20 players 5); the rest are
  mines, iron and gold in turn.
- **Where:** on neutral islands only, one an island, so taking one means putting to sea. Each goes where its
  two nearest capitals are as nearly the same distance away as possible; the foundries take the fairest
  spots first.
- **Terrain to fit (Damon: "add terrain to fit the new things"):** a mine stands on mountainous ground (WD
  Mines rule 1). Where its hex is not, it is laid as a Hexton hills tile (AH01-06), only on a hex with plain
  land on every edge, so the hills join their neighbours as the old tile did. Each neutral island is laid
  again (up to 24 times) until it has such a hex. A foundry is shown with a city tile.
- Over 20 test maps: 25 foundries, 50 iron mines, 35 gold mines; every site placed.
- Sites are taken like any hex (the holder is whoever holds the tile); a razed site does nothing.
- Checked: `scripts/dev/island-chain-test.ts` (count, foundries per player count, one an island, neutral
  land, mines on mountainous ground, the foundry a city, colossals only for the foundry's holder, the Winter
  payout through the reducer) and in the browser (4 players: one foundry, two iron mines and a gold mine on
  hills tiles that join their coasts cleanly; shaft, hover plate; no console errors).

## Open questions for Damon

Every item is undecided; the prototype leaves each as a setting or a blank.

**The map**
1. How many home islands and how many neutral islands, for a given number of players?
2. How big is each (land tiles), and is every island of a kind one size? (Home island sizes that can be
   laid: 7, 10, 12, 13, 14, 16, 18+. Neutral islands: any size.)
3. How much open sea lies between islands, at least?
4. How far apart should players be? (Today it follows from how crowded the sea is, `MAP_FILL` = 1.2 after
   "Tighter", and the minimum gap; at 4 players with 4 home islands of 7 and 10 neutral islands of 2,
   capitals are 16 hexes apart.) And how far past the outermost coasts is the sea in play?
5. Are the coast tiles (land and water on one tile) also sea hexes? Mighty Empires p33 puts ships "in the
   water portion of any coastal map tile".
6. Where do capitals go: one island each, several realms to an island, or spread over all the land as now?
7. May a tile repeat between islands, or is the whole map drawn from one set of packs?
8. Should ocean feature tiles (AO02-AO09) appear on sea hexes (PROPOSALS P4, unapproved), and if so is an
   Islands tile (AO02, AO03) a sea hex with an island in it, or land?

**The sea in the campaign**
9. What does holding a sea hex mean, and how is one taken?
10. How do fleets exist and move (per hex, along coasts, any sea hex), and how do armies cross between
    islands?
11. Which battles are Dystopian Wars and which Warmachine: at sea, on a coast, an amphibious landing, an
    air battle over land?
12. How does a sea hex become a Dystopian Wars game: Play Area size and Engagement Scale, which Encounter,
    and how the hex's islands become Terrain Features (Islands, Territories, their Mass)?
13. Does anything from Mighty Empires' Ships and War at Sea (p33-34: harbours, abstract sea battles, winter
    harbouring, building ships from forests) carry over?

## Sources

- Mighty Empires (1990) p6-12 and p33-34: `mighty-empires-1990-p04-12-setup.md`, `mighty-empires-1990-p33-50.md`.
- Dystopian Wars 4th edition rulebook v4.01 PDF p. 17, 19, 119-122, 135-136, 150-151 and Glossary v4.06:
  `docs/rules/Dystopian Wars/DYSTOPIAN-WARS-REFERENCE.md`.
- Catlike Coding, Hex Map part 20 "Cell Shader Data" (cell data texture read by terrain and water shaders)
  and part 8 "Water": <https://catlikecoding.com/unity/tutorials/hex-map/part-20/>,
  <https://catlikecoding.com/unity/tutorials/hex-map/part-8/>.
- Red Blob Games, "Making maps with noise" and "Island shaping functions" (the noise-and-water-level method,
  considered and not used): <https://www.redblobgames.com/maps/terrain-from-noise/>,
  <https://www.redblobgames.com/maps/terrain-from-noise/islands.html>.
- R. Bridson, "Fast Poisson Disk Sampling in Arbitrary Dimensions", SIGGRAPH 2007 sketches (minimum-distance
  acceptance test).
- Red Blob Games, "Hexagonal Grids" (axial coordinates, cube rounding, as in `hexgrid.ts`):
  <https://www.redblobgames.com/grids/hexagons/>.
- Already in the code: Gerstner swell (Fournier and Reeves 1986; GPU Gems ch. 1) and the Crest ocean
  system's top-down depth cache for the shore field (`waterMaterial.ts`, `renderer.ts bakeShore`).
