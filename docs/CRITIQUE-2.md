# HexMachine: Worlds — second critique: from "cheap fantasy game" to "the gods' war table"

Written 2026-12-19 after running the app at 1440x860 (2- and 4-player Oblivion campaigns: tile laying, a
march, a battle recorded, a month turned, gazette, menu, setup, victory) and reading `src/components/*`,
`src/index.css`, `src/world/renderer.ts`, `tableMaterial.ts`, `waterMaterial.ts`, `gradePass.ts`.
Presentation only. No rule, number or mechanic is proposed. The engine is moving from marching to
declaring claims; "the order" below means whichever the turn asks for.

## (a) Verdict

It reads cheap because there are two products on screen that never touch. One is a good 3D world. The other
is a web page dressed as wood and brass: a 2D SVG rail, a 1px gold picture frame round the canvas, HTML
tooltips floating over the land, and parchment web forms (setup, battle orders, dispatch, victory) that
cover the world whenever something important happens. The camera is a surveyor's camera, high and nearly
straight down, so the island is a 40%-wide postage stamp in flat teal with no horizon, no room, no table
edge and no light source you can point at. Nothing in the 3D scene ever reacts to the players: recording a
battle changes one line of ticker text and a border colour. Gods do not fill in forms, and a command centre
is a place; at the moment there is no place, only a viewport with skeuomorphic chrome.

## (b) The highest-leverage problems

**1. There is no room. The table is CSS, not an object.** *Saw:* `.rail` and `.table-lip` (`index.css`)
are flat DOM; the oak in `tableMaterial.ts` is never visible because the sea fills the frame; the galvanic
ring shows only as thin blue arcs in the corners on a black hex lattice, which reads sci-fi HUD.
*Why it hurts:* with no physical table, rim, lamps or darkness beyond, the "illusion over a table" is just
a map in a window. *Change — 3D:* build the table rim, brass projector fittings and a dark hall (pillars,
hanging lamps, banners lost in gloom, dust in the light) in the three.js scene. The rail becomes the near
edge of that same table, modelled, lit by the same lights and by the illusion's glow. Dragon Age:
Inquisition's war table works because the table is a place you stand at and the world is "very literally
marked by your actions" (Kotaku, 2018).

**2. The camera never looks across the world.** *Saw:* `renderer.ts` uses a 32-degree lens, MapControls
with `maxPolarAngle = 0.43π`, and every framing (`showWholeMap`, `flyToHex`) comes back to a high plan
view. The single best image in the app is the low oblique snapshot inside the battle sheet: banners,
castle, peaks, depth. It is 600px wide and hidden in a form. *Change — 3D:* make that the house angle. Rest
low and oblique with the far table rim and the dark hall as a horizon; plan view becomes something you pull
up to. Let the tilt-shift in `gradePass.ts` work at the resting view, not only close in.

**3. Every important moment is a parchment web form over the map.** *Saw:* `BattleOrders.tsx` is a
680px sheet with text inputs, a default white OS scrollbar and a dimmed backdrop; `Dispatch.tsx` is a card
with a "To the table" button; `SetupScreen.tsx` is a form with native `<select>`s on a brown gradient;
`VictoryScreen.tsx` is a results table in a corner. *Why:* the moments that should feel like fate are the
moments the world is hidden. *Change — mixed:* the event happens in 3D (see section c); the paper becomes
a physical sheet lying on the table rim, angled, lit, beside the illusion rather than over it. Keep the
text itself as HTML set on that sheet (CSS3D or a projected DOM panel): scenario text, page references and
name fields must stay crisp and typeable. **Flat stays:** menu, sound desk, how-to-play, heraldry editor.

**4. The world does not answer the players.** *Saw:* pressing "Riley carried the field" — the sheet
vanishes, a border recolours, the ticker changes. No camera move, no light, no banner raised. Selecting a
hex does not move the camera either. *Change — 3D:* every state change gets a beat in the scene (section
c). This is the cheapest way to feel watched-over rather than clicked-through.

**5. Labels and plates are stickers.** *Saw:* `.site-label`, `.battle-label`, `.realm-label`
(CSS2DRenderer) are black HTML boxes; in the 4-player campaign thirteen scenario boxes cover the land at
mid zoom and slide under the top `.tree-bar`. *Change — 3D:* realm names as lettering lying on the land
(already half there); scenario sites as objects of light in the illusion (a standing sigil or beam with the
name engraved at its foot), with only the current objectives named until a site is hovered or approached.
The top bar may stay flat (information at the top is allowed) but should be one engraved brass strip, not
five separate web chips.

**6. The rail's instruments are icons of instruments.** *Saw:* `Rail.tsx` SVG dial, bulbs, toggles and
furnace are flat-lit with painted highlights; the readout is 12px grey text in a black box; the furnace is
the only thing with life. *Change — 3D, staged:* model the season dial, round lamps, realm shields and
furnace as real objects on the near rim, catching the illusion's light, with a needle that swings and lamps
that actually light the wood. The ticker stays a paper tape (his ruling) but as a strip feeding out of a
modelled printer. **Flat stays:** the readout's words, hit targets and focus/keyboard behaviour; draw the
DOM button invisibly over the 3D control. Practice note: Fagerholt and Lorentzon's "Beyond the HUD"
(Chalmers/DICE, 2009) and later write-ups find that diegetic UI is nearly always backed by plain UI where
legibility matters; do that, do not go purist.

**7. The light is noon everywhere and the sea is most of the picture.** *Saw:* one warm sun, a 0.35
vignette, 60%+ of the frame is evenly lit teal water. *Change — 3D:* light the illusion as a thing in a
dark hall: brightness falls away toward the dome, the far sea goes to mist and darkness, the land holds
the key light, the active realm is a touch brighter than the rest. Darken everything outside the dome to
near black with lamp pools.

**8. First and last impressions are the weakest.** *Saw:* setup is a form; the 4-player map sat on
"Laying the tiles…" in a blank frame for over six seconds, twice (also on the victory screen); the laying
itself was over in about three seconds with no build-up. Victory is a small table top-right. Also seen: the
page ended up shifted about 23px left after the battle sheet opened (rail clipped at the left edge).

## (c) The turn, beat by beat

1. **Setup (now: form).** Stage: the dark hall, the bare table, lamps low. Players' shields are set on
   the rim one by one as names are entered (form fields can stay flat, on a muster sheet lying on the
   table).
2. **The world is conjured (now: loader text, then a 3-second lay).** Stage: no loader text; the sigil
   ring on the oak spins up and brightens while assets load, the sea floods out from the centre, then
   tiles land with weight, low camera circling slowly, a rising drone resolving into the map theme as the
   last tile seats. Then realm names write themselves on. Give it 12–15 seconds; it happens once.
3. **A player's turn begins (now: a lamp over a 30px shield moves).** Stage: light swells over that
   realm, the rest dims a stop, the camera drifts to it, their shield on the rim lifts or glows, one bell.
4. **Choosing a target (now: readout text changes).** Stage: camera eases toward the selected hex, the
   objective's light brightens, a low hum. The order is given on the furnace as now.
5. **Battle joined (now: horn, full-screen form).** Stage: horn, camera drops to the low oblique on the
   contested hex with both banners in frame, storm-light on the hex, music crossfades to the battle theme;
   the orders sheet slides onto the rim at one side. While the real game is played the War Room display
   holds a slow orbit of that hex with the sheet's key facts large enough to read across a room.
6. **Result recorded (now: nothing).** Stage: two-second hold, the loser's banner falls, the victor's
   colour floods the hex border outward, bell, camera pulls back up to the theatre, ticker prints.
7. **Month turns (now: card over the map).** Stage: the season needle swings, light and weather sweep
   across the whole illusion from one edge, then the dispatch is read from the paper on the rim while the
   camera visits each place named.
8. **Winter.** The hall itself cools: lamps dim blue, the illusion frosts from the north, furnace banked.
9. **Victory (now: corner table).** Stage: the chronicle replay that already exists plays the whole war
   across the map at the low angle, ends on the victor's capital, their banner unfurls large over the
   table, the standings arrive last as a sheet on the rim.

## (d) Build order

1. Resting camera low and oblique; hall darkness, table rim and horizon in the scene; lighting falloff
   (problems 1, 2, 7). **Medium.** Biggest change in feel for the least work.
2. Scene beats for turn start, selection, battle joined, result, month turn (problem 4; section c 3–7).
   **Medium.**
3. Battle orders and dispatch moved off the map onto a sheet at the rim; scrollbar and page-shift bugs
   fixed (problem 3). **Medium.**
4. Scenario sites as light objects, label culling, single brass top strip (problem 5). **Small–medium.**
5. Conjuring sequence replacing the loader text; victory staged on the chronicle (problem 8). **Medium.**
6. Rail rebuilt as modelled instruments with DOM hit targets over them (problem 6). **Large.**
7. Setup staged at the table (problem 8). **Medium.** Last: seen once per campaign.

## (e) Already good — do not lose

- The land itself: tiles, biomes, seasons, blended seams, the irregular shore, the ocean with wash.
- The sea being there first and tiles landing into it.
- The furnace as the one live control whose label is whatever the turn waits on.
- The gazette's voice and the ticker; "show on the map"; the chronicle replay.
- Grenze Gotisch realm names lying across territory; thick outer frontiers, thin inner lines.
- The sound design hooks already wired to every action (`CampaignScreen.tsx`).
- The War Room display mode and the battle snapshot — the snapshot proves how good the low angle looks.

## Sources

- Kotaku, "Dragon Age: Inquisition's War Table Brought The Wider World To Life" (2018):
  https://kotaku.com/dragon-age-inquisition-s-war-table-brought-the-wider-w-1823169693
- Fagerholt and Lorentzon, "Beyond the HUD: User Interfaces for Increased Player Immersion in FPS Games"
  (Chalmers / EA DICE, 2009): https://publications.lib.chalmers.se/records/fulltext/111921.pdf
- Giant Bomb, "Markers II: Where Are All the Dead Space UIs?" (diegetic UI is usually backed by plain UI):
  https://www.giantbomb.com/profile/gamer_152/blog/markers-ii-where-are-all-the-dead-space-uis/249557/

My searches found nothing usable on how XCOM 2's hologlobe or Total War's campaign maps are staged, so
those are not cited; the camera and lighting advice above rests on what the app's own battle snapshot shows.
