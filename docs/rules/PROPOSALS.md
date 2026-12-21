# Proposals (Claude's ideas)

Damon asked (2026-12-19) for ideas for the Hexton tiles that Mighty Empires has no rule for: "anything you
think would be awesome for a narrative story campaign that has a pretty easy way in with mechanics that make
sense". Everything below is **Claude's own**. Each is unapproved and kept out of the app until Damon
rules on it; its status is given under its heading.

All of these tiles are already built for the map (assets/tiles/hexton/world): 6 legendary tiles, 30 road
tiles, 4 mine tiles, 8 ocean feature tiles.

## P1. Legendary sites: Oblivion's scenarios on the map

**Approved by Damon, 2026-12-19 ("Approve as written"). Built.** Damon, same day: with two players the battle follows Oblivion's branching scenario tree;
with more, a random Oblivion scenario. Fewer sites than sets is fine when edges leave no room.

Tiles: AL01 Portal, AL02 Great Tree, AL03 Villain's Lair, AL05 Wizard's Tower, AL06 Volcanic Fortress,
AL07 Castle Gravenhof.

- When the map is laid, one legendary tile per Mighty Empires set replaces a random land tile, at least two
  tiles from any capital tile (the spacing of p12 rule 12).
- Any battle fought on a legendary tile is an Oblivion scenario instead of a plain Terrain Table battle (the
  Portal suits the Infernal Portal of the finale, Gateway to Oblivion, p110). This is the "easy way in" for Oblivion.
- Holding a legendary site at the Winter adds 2 crowns of revenue, like a city.

## P2. Roads

Tiles: AR01-AR28, AI11, AQ05 (core and Woodland Roads sets).

- Roads are laid as lowland (or woodland) tiles, so the Terrain Table and the Tile Type chart are unchanged.
- An army that marches along a road from one road tile to a connected road tile may march one extra hex
  that turn.

## P3. Mines

Tiles: AQ01 Tracks, AQ02 Claypit, AQ03 Quarry, AQ04 Headframe.

- Laid as highland-edge or hill tiles; a held, linked mine gives 1 crown at the Winter, like a village. The
  Iron Kingdoms run on ore and coal for their warjacks, so mines are worth fighting over.
- **Damon, 2026-12-20:** a mine pays, but "doesn't pay until the turn after it's built", and a Colossal
  Foundry needs a held mine. Mines are therefore built: see FLEETS-AND-FOUNDRIES.md F5.

## P4. Sea features

Tiles: AO02 Islands 01, AO03 Islands 02, AO04 Shipwrecks, AO05 Monstrous Fish, AO06 Skull Island,
AO07 Whirlpool, AO08 Sunken Temple, AO09 Pirate Temple.

- Scattered in the open sea where the edges match, as scenery only (sea hexes are not campaign hexes).

## P5. A destroyed army returns as an ally

**Approved by Damon, 2026-12-19 ("Approve P5"). Built** (src/campaign/armies.ts, `RAISE_ARMY` in
engine.ts; checked by scripts/dev/open-war-test.ts). Damon ruled (2026-12-19): "a destroyed army can come
back as an ally of the person who destroyed them at half strength." He then asked Claude to answer the open
questions ("Answer the questions"); the answers below are Claude's, approved as written.

Claude's reading while building, not in the text below: raising the army is that turn's march, so it does
not also march the turn it is raised.

1. **Half of what:** half the army's points when it was destroyed, rounded up to the app's 5-point step,
   never below 30. The 30-point floor is already the app's minimum, and the smallest MK4 encounter level.
   An army at 30 to 60 points returns at 30; one at 100 returns at 50.
2. **When:** on the destroyed player's next turn, so in a weekly league nobody sits out a week. The league
   research found drop-outs to be the most-reported problem (LEAGUE-RESEARCH.md section 5). Coming back is
   the destroyed player's choice. If they decline, they can still accept on any later turn.
3. **Where:** as the book deploys new banners (p47 Deployment: "positioned in settlements within the
   player's empire"), in a free settlement of their own, the capital first. With none, in a free settlement
   of their ally's realm. With none of those either, it waits until one is free.
4. **What being an ally means:** the book's temporary alliance (p43, result 5), applied between two
   players:
   - The allies cannot attack each other. Each marches through the other's land without taking it, and an
     ally's army bars the hex it stands on. The app already runs these rules for Oblivion's Agendas
     (`sameSide`).
   - The returning player keeps their own tiles, revenue and turn, and may take tiles from anyone else.
   - Standings are unchanged: each player is ranked on their own tiles, army and battles won.
5. **When it ends:** at the next Winter (Autumn Equinox). p43 rule 7 has temporary alliances last "only for
   the duration of the following campaign season". If the returned army is destroyed again, it returns as
   the ally of whoever destroyed it that time, and the old alliance ends. Each alliance is between two
   players only; two players allied to the same third player are not allied to each other.
6. **No destroyer** (Rebellion, p40): the army returns at half strength in the same way, but allied to
   nobody.

## P6. Fleets and Foundries

Status: **built** (Damon, 2026-12-20: "build the fleets and foundries economy into the app"), as the
campaign choice "Fleets and Foundries" beside the open war. The combined Warmachine and Dystopian Wars economy
is its own document: [FLEETS-AND-FOUNDRIES.md](FLEETS-AND-FOUNDRIES.md) (F1-F12, Damon's rulings, the readings
taken in the build, and the open questions it raised).
