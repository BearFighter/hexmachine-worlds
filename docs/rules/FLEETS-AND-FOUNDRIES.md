# Fleets and Foundries: one economy for Warmachine and Dystopian Wars

**Status: built into the app (2026-12-20), as the campaign choice "Fleets and Foundries".** Damon asked for
the system to be worked out, ruled on its open questions (rulings 1-14 below), then said "build the fleets and
foundries economy into the app", as a new mode beside the open war. Where the build had to read a detail the
text leaves open, the reading is listed under "As built", and new questions are under "Open questions".

The first draft priced everything at 1 crown a Warmachine point without testing it against income. Damon:
"why the fuck would you make ships so stupidly expensive? I told you to figure out the economy and make it
work well". This draft's prices come from measured income: `scripts/dev/econ-sim.ts` plays whole campaigns
through the app's own reducer and records what each realm earns (see "How the numbers were set").

The research is in [economy-research/](economy-research/). The Iron Kingdoms RPG notes there are kept out
of git (copyrighted book content).

## What Damon set (his words, 2026-12-20)

- "up to 4 fleets per player with their own warcaster or warlock each"
- "you start with a starter fleet and a single warcaster with a 30 point retinue then expand from there to
  100 point maximum and whatever the maximum for dystopian wars is on 4'x4'"
- "This has to work with the mighty empire economy systems and tie into the value of each tile."
- "Maybe you can only buy certain unit types from certain locations like a colossus from a city with a big
  enough foundry, but that's a suggestion and not necessarily a good idea."
- The goal: "complex but straightforward with why you want certain places or what units you CAN buy".
- "the iron kingdoms setting is king": every name here is taken from the Iron Kingdoms first.

## Damon's rulings (2026-12-20)

1. **Faction pairing:** free choice. "Core factions that are linked by default", where ideology and look
   match (his example: the Imperium with the Protectorate of Menoth), and a player may swap in another fleet.
2. **Starter battlefleet:** 600 Dystopian Wars points, beside the 30-point battlegroup ("30-600 sounds good").
3. **The warcaster counts toward the 30 points:** "basic list building".
4. **One "ship" for Mighty Empires' harbour bonus (p42) is one fleet marker.**
5. **Sea tiles are never held.** They "can be fought over for clear trade or shipping channels".
6. **Unequal battles are inevitable and realistic.** Use catch-up mechanics that are solidly proven;
   "fleeing and stealth should be optional choices for weaker opponents".
7. **Make the economy work well.** The first draft's prices were far too high.
8. **Airborne units are built at inland capitals.**
9. **Default pairings:** "whatever makes most sense to you". Claude chose them (F12).
10. **Skyports:** "allow them to build a skyport inland if they have a tile available, or build one in an
    empty land tile that is connected to a land tile they own later."
11. **Pace:** "8 weeks to a full battle sounds good". A full league is "a long haul anyways".
12. **A Colossal Foundry needs a held mine:** "that sounds awesome".
13. **A lost naval stage costs only the battlefleet.** "Fleeing off board edges should always be an option
    though in warmachine or dystopian wars."
14. **Mines pay, from the turn after they are built:** "mine doesn't pay until the turn after it's built".

## The whole system on one card

1. **One coin: the gold crown.** A crown buys 4 Warmachine points or 80 Dystopian Wars points.
2. **A fleet is a warcaster's battlegroup plus a battlefleet:** 30 and 600 points to start, 100 and 2000
   at full strength. A player holds one fleet per city, up to 4. Each fleet past the first costs 1 crown a
   round.
3. **Where a fleet stands decides what it can buy.** Villages raise troops, cities build warjacks,
   harbours build ships, and inland capitals and skyports build skyships. Only a Colossal Foundry, fed by a held mine,
   builds colossals, and only a Naval Yard builds flagships.
4. **The sea binds the empire.** A port or island pays only while no enemy fleet sits in the shipping
   channel between it and the capital. Clear the channel by beating that fleet.
5. **Every battle pays both sides 2 crowns.** A weaker fleet may flee or slip away, and one that stands
   is fought on terms that give it a chance. Any side may always flee off the table.

## What the sources say

**Mighty Empires (1990)**, rules files in this folder:
- Revenue: capital 4, other city 2, village 1, fortress 1 crown (p42). Isolated settlements, not linked to
  the capital through friendly tiles, pay nothing, and a realm whose capital has fallen collects nothing
  (p42).
- 1 crown buys 100 points of Warhammer troops (p44). With Warhammer armies of 2000-3000 points, one crown
  buys about a twenty-fifth of a full army. Mercenaries and allies are hired for one season only (p45).
- Construction (p46): a village becomes a fortress for 5 crowns (a barren tile 10), and a city for 15. Each
  harbour city may build 1 ship for 2 crowns. Ships and fortresses built in a Winter are capped by the
  number of forest tiles in the empire.
- Harbours: every coastal city, or a city on a river valley that reaches the coast, has one (p34). A
  harbour wintering a fleet adds +1 revenue per ship model (p42).
- Avoiding battle: at sea, both sides roll a D6, and the higher "out-sails" the other and decides whether a
  battle is fought (p33). On land, a defender can avoid battle only by retreating into a city or fortress,
  which starts a siege (p27). A beaten defender retreats to an adjacent tile of its own (p27, built in the
  app).
- A campaign year is six months of campaigning, then the Winter. The app plays one month a round.

**Warmachine MK4** (economy-research/wm-*.md; mostly secondary sources, see each file's V/U marks):
- Games run at 30 points (Command), about 50 (Skirmish), 75 and 100. Command sets hold exactly 30 points: a
  warcaster or warlock with one warjack or warbeast. Core army starters field 47 to 66 points.
- MK4 armies are single lists ("Armies"), and Cadres hold the battle engines, colossals and gargantuans.
  Mercenaries are solos tied to particular armies.

**Dystopian Wars 4th edition** (the local Dystopian Wars reference; economy-research/dw-*.md):
- Engagement Scales: Small 500/750/1000 on 36"x48"; Standard 1250/1500/2000 on **48"x48"**; Large
  2250/2500/3000 on 72"x48" (Model Count Review update). **A 4'x4' table is Standard, so its maximum is 2000.**
- A force is built from Battlefleets, each with at most one Flagship-trait unit. Some units have a Model
  Count of 0 at Small scale and cannot be taken there.
- Battlefleet Sets: Magenta 600 points, Oriflamme 585 points (Alliance quick-start list).
- Blockade Run is an encounter where an Attacker's chosen runners score by breaking out past the
  Defender's edge, and the Defender scores for each runner stopped.

**The scales line up.** 30 to 600, 75 to 1500 and 100 to 2000 are each 1 to 20.

**Iron Kingdoms** (Iron Kingdoms RPG core rulebook; notes in economy-research/ik-rpg-*.md):
- The coin is the **Cygnaran gold crown (gc)**: 10 farthings make a shield, 10 shields a crown; a swan is 2
  crowns. Mighty Empires' crown is already this coin.
- **Colossals:** Caspia built the first colossal foundries, and Khador its own at Korsk. After the Colossal
  War, Khador agreed to dismantle its foundries (257 AR), and in 286 AR the great foundries were converted
  to warjack production. Colossal foundries are few.
- **Cortexes:** the Fraternal Order of Wizardry made the first cortex and has branches in most significant
  cities. The Protectorate's foundries could build warjack chassis but not cortexes.
- **Ord:** no significant industry; shipbuilding and dock work are its trades. Its navy at Berck is
  "capable of holding its own against any fleet on Meredius". Mercenary companies hold **charters**, and
  many incorporate in Ord.
- **Trade and blockade:** the Orgoth cut river and road access to Caspia. Llael's income came from tariffs
  on its trade routes until Khador took the Black River. The Mercarian League holds a near monopoly on
  Cygnar's ocean trade routes.

**Catch-up, fleeing and unequal battles** (economy-research/catchup-campaign.md, asymmetric-battles.md,
flee-stealth.md, economy-balancing.md):
- Warhammer 40,000 Crusade pays 1 Requisition point after every battle "regardless of result" (V).
- Necromunda's underdog rules compensate by tiers of rating difference. Its Mercy Rule spares an underdog
  that survives to the end of round three from losing Reputation for bottling out (V).
- Warhammer Fantasy (5th edition) scenarios build the handicap into the points. In Ambush the ambushing
  side has "half as many points again" as the ambushed. In Last Stand the attacker has double, and the
  defender gets first turn, +1 Leadership and 5 automatic victory points while it holds a unit (V).
- Total War: upkeep is "the biggest drain on your treasury", the brake on overexpansion (V).
- A Warmachine league that went 0 to 75 points in 4-6 weeks lost players and was rerun over 10 weeks; one
  that went 30 to 100 over 8 weeks worked (LEAGUE-RESEARCH.md).

**How other games tie units to places** (economy-research/board-economy-unit-sourcing.md and others):
- Axis & Allies: units are placed only at an industrial complex, and naval units only next to one.
- Total War: buildings unlock units, and only coastal ports build ships.
- Oathmark: the territory a kingdom holds decides which unit types it can raise.
- Battlefleet Gothic campaigns: the orbit has to be won before a ground battle on a planet.

## How the numbers were set

`npx tsx scripts/dev/econ-sim.ts [campaigns a count] [player counts] [rounds]` plays open-war campaigns
through the app's reducer, with random marches and random winners. It records each realm's revenue every
round, then runs the spending rules below over it: fill the newest fleet, then commission the next. The
settings are environment variables `WM_PER_CROWN`, `UPKEEP` (crowns per fleet past the first) and
`STIPEND` (crowns per battle fought).

**Measured income:** a realm earns **4-5 crowns a round** at the start, holding about 4 land tiles. The top
tenth reach 9-13 crowns. In 12-20 player games, the median realm's income falls to 0 by round 8, because
random play loses capitals often and a fallen capital ends all revenue (p42). Real players will lose
capitals less often, but the floor still matters.

**Tested at 18 rounds (three campaign years), 2-20 players:**

| Price, upkeep, battle pay | First fleet full (median) | Fleets at round 12 | Weakest tenth |
|---|---|---|---|
| 1 WM point a crown (first draft) | never | 1 | never fills one fleet |
| 4 a crown, no upkeep, no pay | round 8-9 | 1-2 | never fills one fleet |
| 5 a crown, no upkeep | round 6-7 | 2 | too fast: 4 fleets by round 12 at the top |
| **4 a crown, 1 upkeep per extra fleet, 2 crowns a battle** | **round 7-8** | **1-2** | **120-200 value by round 18** |

The chosen setting fills a first fleet in about 8 rounds. At one round a week that matches the 8-week
Warmachine league that worked. A second fleet comes around round 12, and four fleets is a long-campaign
achievement for the strongest realms. Losers keep building, at a slower pace.

## The proposals

### F1. One coin: the gold crown

- All prices are in gold crowns (gc). **1 gc buys 4 Warmachine points or 80 Dystopian Wars points.**
- This is Mighty Empires' own share: one crown buys about a twenty-fifth of a full army (p44), and a full
  battlegroup is 100 points. The 1 to 20 rate between the two games keeps them in step.
- A fleet's **value** is its Warmachine points plus its Dystopian Wars points divided by 20, from 60 at the
  start to 200 at full strength.
- Points are bought in the steps the games use: a model or unit at its list cost, rounded up to whole
  crowns per purchase.

### F2. The fleet

- A **fleet** is one warcaster or warlock's **battlegroup** (a Warmachine roster, the warcaster counting
  toward its points) together with a **battlefleet** (a Dystopian Wars roster). It is one fleet marker on
  the map.
- A fleet starts at **30** Warmachine and **600** Dystopian Wars points, and grows to at most **100** and
  **2000**.
- A battlefleet under 1250 points fights at Small scale on 36"x48". Flagships with a Model Count of 0 at
  Small cannot sail with it until it reaches Standard, a growth step the published rules already contain.
- The roster is what the fleet owns. Each battle is fought at the size F9 sets, chosen from the roster.

### F3. Up to four fleets

- A player starts with one fleet and may **commission** another at the capital, up to 4. A new fleet costs
  **15 gc**, its starting value of 60 at the F1 price.
- **A player may hold one fleet for each city in the empire, the capital included, up to 4.** Lose cities,
  and the fleets beyond the limit cannot buy until the cities are retaken.
- **Upkeep: 1 gc each round for each fleet past the first.** This replaces the app's current upkeep of 1
  crown per 25 points, which would take a whole realm's income for a single full army. It is the brake on
  running many fleets that the simulation needed (Total War's upkeep is the same kind of brake).

### F4. The muster table: what can be bought where

A fleet buys only while it stands in one of its own settlements, and only what that place allows. A
settlement offers its own row and every row above it.

| Where the fleet stands | Warmachine | Dystopian Wars |
|---|---|---|
| **Village** | Warrior units and solos | Escort tokens and upgrades for units the fleet already has |
| **Fortress** | Command and weapon attachments | |
| **City** (a Fraternal Order chapter makes cortexes) | Light and heavy warjacks and warbeasts | |
| **Harbour city** | | Surface and Underwater units without the Flagship trait |
| **Inland capital, or a Skyport** (rulings 8 and 10) | as a city | Airborne units |
| **Colossal Foundry** (built, F5) | Colossals, gargantuans and battle engines | |
| **Naval Yard** (built, F5) | | Units with the Flagship trait |
| **Capital** | Everything a city offers, and a harbour city's if it is on the coast | as left |

- Buying ends the fleet's move for that turn: it is mustering.
- The setting backs each row. Cortexes come from the Fraternal Order's city chapters. Colossals come only
  from colossal foundries, and the disarmament after the Colossal War made those few. Ord, with no industry
  but its docks, is all harbours and no foundries.

### F5. Building a Colossal Foundry, a Naval Yard or a Skyport

- All three are built in Mighty Empires' construction phase (p46).
  - **Colossal Foundry:** 15 gc, the price of raising a village to a city, in a city of the player's own
    empire. One per city. **It works only while the player holds a mine linked to it** (ruling 12). The
    setting's foundries ran on coal and ore, so mines (P3's tiles) become places worth taking.
  - **Mine:** 5 gc, the price of raising a village to a fortress (p46), on a P3 mine tile the player holds.
    A held, linked mine pays **1 gc a round, starting the round after it is built** (ruling 14), like a
    village (revenue is paid every round, Damon 2026-12-19). It also feeds a linked Colossal Foundry.
    At 1 gc a round, a mine pays for itself in five rounds.
  - **Naval Yard:** 10 gc, in a harbour city of the player's own empire. One per city.
  - **Skyport:** 10 gc (ruling 10). Built on an inland land tile the player holds, or on an empty land tile
    that touches land the player holds. Building on an empty tile claims it. A player whose capital is
    inland already has one there.
- At the measured income, any of them is 2-4 rounds of a realm's revenue: a real decision.
- Each counts against Mighty Empires' construction limit (one build per forest tile in the empire, p46),
  the same timber rule that caps ships and fortresses.
- A foundry, yard or skyport is lost with its tile, and is razed and recovers with it (p46).

**On Damon's colossal suggestion.** It works, as long as foundries are built and not just found. The setting
supports it, and the games that gate units by buildings show it reads at a glance. Their risk is
snowballing, where whoever holds the one factory fields colossals and nobody else can. Making foundries
buildable in any city keeps it a choice and a target.

### F6. The sea binds the empire

- Sea tiles are never held (ruling 5). Mighty Empires' isolation rule (p42) asks for a line of friendly
  tiles to the capital, which on an island map would cut off every island. **A sea tile carries the link
  unless an enemy fleet stands in it.** That fleet has closed the shipping channel, and beating it clears
  the channel.
- **Blockade:** an enemy fleet in a sea tile next to a harbour city closes that harbour. It pays no revenue,
  and nothing can be bought there, until the blockading fleet is beaten or leaves. Breaking a blockade is
  fought as Dystopian Wars' **Blockade Run** encounter. The setting's precedent is the Orgoth blockade of
  Caspia.
- Mighty Empires' harbour bonus: +1 revenue at the Winter for each fleet marker in a friendly harbour
  (p42, ruling 4).

### F7. Which game is fought where

- A battle in a sea tile is a Dystopian Wars battle between the two battlefleets.
- A battle in a land tile is a Warmachine battle between the two battlegroups.
- **An attack from the sea on a coastal tile** is fought in order: first a Dystopian Wars battle for the
  water, then, if the attacker wins it, a Warmachine battle ashore (Battlefleet Gothic's orbit-first rule;
  Mighty Empires' defended harbours, p34). If the attacker loses the naval stage, only its battlefleet
  takes the defeat (ruling 13); the battlegroup never landed.
- Results: the app's +5/-10 Warmachine points applies to the battlegroup, and +100/-200 Dystopian Wars
  points to the battlefleet in a naval battle.

### F8. Every battle pays

- **After every battle, each side gains 2 gc, win or lose.** This is Crusade's "1RP per battle regardless
  of result", the one published income floor found. In the simulation it is what keeps a realm that has
  lost its capital in the league (the weakest tenth reach 120-200 value by round 18 instead of standing
  still). It also rewards playing games, which a shop league wants.

### F9. Unequal battles: stand, flee or slip away

When one fleet's value is **half as much again** as the other's or more (the Warhammer Fantasy Ambush ratio),
the weaker side chooses before the battle:

- **Stand.** The battle is fought, and the stronger side fields **at most half as much again** as the
  weaker side's points; the rest of its roster is elsewhere. If the weaker side survives to the end of round
  three and loses, it loses no points (Necromunda's Mercy Rule). The battle still pays both sides (F8).
- **Flee.** On land, the weaker fleet retreats to an adjacent tile of its own (p27, as the app does), or
  shuts itself in a city or fortress and is besieged (p27). Fleeing loses half the defeat penalty
  (-5 Warmachine / -100 Dystopian Wars points) and gives up the tile.
- **Slip away (stealth).** At sea, both sides roll a D6. The higher has out-sailed the other and decides
  whether there is a battle (p33, as printed). A fleet that slips away keeps its move.

**Fleeing off the table is always allowed** (ruling 13), in both games, whatever the size of the fleets.
- **Dystopian Wars** already has the rule: a model that leaves the Play Area is removed and counts as
  **Abandoned**, and the opposing Admiral scores its Victory Points as though it had been Crippled. The
  campaign keeps the ship: an Abandoned model returns to the fleet's roster after the battle.
- **Warmachine:** no published MK4 rule for leaving the table was found. The same treatment applies: a
  model moved off its own table edge is removed and scored by the opponent as destroyed, and returns to the
  roster afterward.
- A side that withdraws everything has lost the battle, at the Flee cost above (half the defeat penalty).

### F10. Mercenary charters

- A fleet in a harbour city may hire mercenaries for the rest of the year. Warmachine mercenary solos cost
  their points at the F1 price, and leave the fleet at the Winter (p45).

### F11. Joining a league late

- A player who joins a running league starts with fleets equal in value to the lowest-valued player's (the
  Blood and Pigment escalation league's rule).

### F12. Default faction pairings (rulings 1 and 9)

Every Iron Kingdoms faction has a default Dystopian Wars navy, and any player may swap it. Damon left the
choice to Claude. Each Dystopian Wars faction's real-world model is read from its ship names, and matched to
the Iron Kingdoms factions closest in ideology and look. Several factions may share a navy.

| Dystopian Wars navy (its model) | Iron Kingdoms factions | Why |
|---|---|---|
| **Imperium** (Prussian, Norse, Teutonic Order: Hochmeister, Valkyries, Ragnarok Heavy Reaver) | Protectorate of Menoth; Orgoth Sea Raiders | Menoth is Damon's example: a crusading theocracy beside a crusading order. The Orgoth are sea raiders, and the Imperium has the Norse reavers |
| **Crown** (British, Arthurian: Camelot, Lancelot, Avalon) | Cygnar; Trollbloods | Cygnar: monarchy, the most advanced kingdom, a peerless navy. The kriels' Celtic look fits the British Isles navy |
| **Commonwealth** (Russian: Moskva, Borodino) | Khador | Both are the Russian-modelled power |
| **Enlightened** (scientists: Archimedes, Kepler; Myriapoda colossi) | Convergence of Cyriss; Cryx; Grymkin | The Convergence is a clockwork science cult. Cryx's necrotech and the Grymkin's nightmares suit the Enlightened's uncanny machines and creature colossi |
| **Sultanate** (Ottoman and Egyptian, portal technology: Osiris, Pharos) | Skorne; Khymaera | Skorne is the eastern desert empire. The Khymaera come from beyond, through rifts, and the Sultanate masters portals |
| **Empire** (Japanese and Chinese, draconic colossi; Naraka and Diyu are hells) | Legion of Everblight; Infernals | The Legion is a dragon's brood, and the Empire fields draconic colossi. The Infernals come from a hell, and the Empire names its ships after hells (Naraka, Diyu Immolation Cruiser) |
| **Alliance** (French: Oriflamme, Charlemagne, La Republique) | Crucible Guard; Retribution of Scyrah | The Crucible Guard grew from Llael's Golden Crucible, and Llael is the French-styled kingdom. The Retribution's aristocratic elves suit the Alliance's grandeur |
| **Union** (American: Constitution, Independence) | Mercenaries; Circle Orboros | The Mercenaries are chartered companies and privateers, a frontier republic's kind of navy. The Circle's wilds are the other frontier |

## As built (2026-12-20)

Code: `src/campaign/fleets.ts` (the rules and numbers), `src/campaign/engine.ts` (the actions MOVE with a
fleet, UNDERDOG, MUSTER, BUILD and COMMISSION), `src/components/FleetsPanel.tsx` (fleets, muster and
construction), `src/components/BattleOrders.tsx` (battles at sea, the landing in two stages, the weaker side's
choice). Test: `npx tsx scripts/dev/fleets-test.ts`. The open war and Oblivion are unchanged.

The map is the island chain (ISLAND-CHAIN-MAPS.md), its numbers entered at setup as before. Mine sites (the
Hexton Mining Set, AQ01-AQ04) were added to the tile catalogue for this.

Claude's readings, where the text above leaves a detail open. Each is a reading, not a ruling: change any.

1. **Coast cells are sea hexes.** On the island map, land touches the sea only through the coast ring. Mighty
   Empires p33 puts ships "in the water portion of any coastal map tile", so the coast cells are sea hexes in
   this mode (the island setting "coast tiles are sea hexes" is fixed to yes).
2. **One fleet to a hex,** as one army to a tile in the open war. So a new fleet is commissioned only while the
   capital is empty.
3. **Mine sites:** one per Mighty Empires set, placed as the legendary sites are (P1).
4. **Muster rows:** "every row above it" is read down the settlement rows (village, fortress, city, harbour
   city). A Skyport or an inland capital adds the city's Warmachine rows ("as a city") and Airborne; a working
   Colossal Foundry and a Naval Yard add their own row. A capital counts as a city. Mercenaries are hired in a
   harbour city.
5. **Buying:** a fleet that has marched this turn cannot buy; once it buys it may buy again where it stands.
6. **Commissioning** is done on the player's own turn; the new fleet moves from the next turn.
7. **Building** is done by any player in the Winter (the construction phase is a Winter phase, p46), one work
   per forest tile held each Winter. Forest tiles are the woodland tiles. Building a Skyport on an empty tile
   claims it. A mine built in the Winter pays from the first round after it.
8. **F9 when the attacker is the weaker side:** it has chosen to fight by attacking, so the battle is fought as
   Stand (the stronger side capped), with no choice offered.
9. **Slipping away:** the D6 is rolled again on a tie. If the weaker fleet wins it slips away and there is no
   battle (the attacker's move is spent); if the attacker wins, it chooses battle.
10. **Fleeing on land** costs 5 Warmachine points (half the defeat penalty) and gives up the tile; it pays no
    battle money, as no battle is fought. Mighty Empires' siege (p27) is not in the app, so shutting in a city
    is not offered.
11. **Floors:** a battlefleet does not fall below 600 points, as a battlegroup does not fall below 30.
12. **Beaten fleets:** a beaten attacker stays where it came from (p27 rule 2; from the sea it stays at sea). A
    beaten defender at sea falls back to a free sea hex beside it, on land to a free tile of its own; with
    neither, the fleet is destroyed (p27 rule 4).
13. **The landing** is two battles: the water, then the shore. Each pays both sides 2 gc and each counts its
    own result.
14. **The harbour bonus** (+1 at the Winter) is for a fleet in a harbour of its own realm that is not
    blockaded.
15. **Mercenaries** are counted in the battlegroup's points and leave at the Winter.
16. **Breaking a blockade:** a battle at sea against a fleet that blockades one of the attacker's harbours is
    marked as Dystopian Wars' Blockade Run encounter.

## Open questions for Damon

These came up while building. The app leaves each as a marked blank.

1. **What does a realm lose when it cannot pay upkeep?** The open war takes army points. Here the shortfall is
   only written in the log and the chest stays at 0.
2. **Dusk House Kallyss and Minions** have no default navy in F12. Their players must choose one at setup.
3. **A realm's last fleet destroyed:** should P5 (a destroyed army returns as an ally at half strength) apply
   to fleets? At present the fleet is simply gone, and the realm commissions a new one if it can.
4. **Mighty Empires' siege (p27)** as a way to flee: the app has no sieges yet.

## Not proposed (left for Damon to ask for)

- Coal as a second resource (warjacks burn it; Llael and Merin have it). It would deepen the map but adds a
  second number to track. Claude's idea, not proposed.
- Warcaster advancement between battles.
