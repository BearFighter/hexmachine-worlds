# Hexton Hills tile catalogue

Every Hexton tile staged for the map. **Name** and **Category** are copied exactly from the Hexton Hills tile
guides on the drive (`HH Tile Guide CORE.pdf`, `HH Tile Guide EXPANSIONS.pdf`, `HH Tile Guide EPIC CITIES.pdf`).
Tiles that no guide lists have no printed name; their **Set** is the archive they came from.
**Edges** are measured from each mesh (edge 0 faces 30 degrees, counter-clockwise): L land, R river, a/b coast,
S sea, W swamp. **Mighty Empires role** follows `tools/tile_pipeline/build_catalog.py`, which cites the rule
for each.

Source data: `data/hexton_tiles.json` (names) and `src/world/tile-catalog.json` (roles). Regenerate this file
with `py tools/tile_pipeline/write_tile_doc.py` (build_catalog.py runs it).

| Code | Name (guide) | Category (guide) | Set | ME role | Edges |
|---|---|---|---|---|---|
| AA01 | Windmill | Agriculture | Agriculture Set 01 | village | LLLLLL |
| AA02 | Barn | Agriculture | Agriculture Set 01 | village | LLLLLL |
| AA03 | Pumpkin Patch | Agriculture | Agriculture Set 01 | village | LLLLLL |
| AA04 | Crops | Agriculture | Agriculture Set 01 | village | LLLLLL |
| AA05 | Harvest Time | Agriculture | Agriculture Set 01 | village | LLLLLL |
| AB01 | Crossing 01 | River Crossings | River Crossing Set 01 | riverValley | LLRLLR |
| AB02 | Crossing 02 | River Crossings | River Crossing Set 01 | riverValley | LLRLLR |
| AB03 | Crossing 03 | River Crossings | River Crossing Set 01 | riverValley | RLLRLL |
| AB04 | Crossing 04 | River Crossings | River Crossing Set 01 | riverValley | LRLRLL |
| AB05 | Crossing 05 | River Crossings | River Crossing Set 01 | riverValley | LRLLLR |
| AB06 | Crossing 06 | River Crossings | River Crossing Set 01 | riverValley | RLRLLL |
| AB07 | 3 Way Crossing | River Crossings | River Crossing Set 01 | riverValley (fork) | LRLRLR |
| AB08 | Ferry | River Crossings | River Crossing Set 01 | riverValley | LRLRLL |
| AB09 | Ford | River Crossings | River Crossing Set 01 | riverValley | LLRLLR |
| AC01 | Coastal Cliff 01 | Coastal Set 1 | Coast Set 01 | coastal (riverEnd) | SLLRLL |
| AC02 | Coastal Cliff 02 | Coastal Set 1 | Coast Set 01 | coastal | abSSSS |
| AC03 | Coastal Cliff 03 | Coastal Set 1 | Coast Set 01 | coastal | abSSSS |
| AC04 | Coastal Cliff 04 | Coastal Set 1 | Coast Set 01 | coastal | SSSLLb |
| AC05 | Coastal Cliff 05 | Coastal Set 1 | Coast Set 01 | coastal | SSaLLb |
| AC06 | Coastal Cliff 06 | Coastal Set 1 | Coast Set 01 | coastal | bSaLLL |
| AC07 | Coastal Cliff 07 | Coastal Set 1 | Coast Set 01 | coastal | LbaLLL |
| AC08 | Beach 01 | Coastal Set 1 | Coast Set 02 | coastal (riverEnd) | SaLRLL |
| AC09 | Beach 02 | Coastal Set 2 | Coast Set 02 | coastal | abSSSS |
| AC10 | Beach 03 | Coastal Set 2 | Coast Set 02 | coastal | SSSaLb |
| AC11 | Beach 04 | Coastal Set 2 | Coast Set 02 | coastal | SSaLLb |
| AC12 | Beach 05 | Coastal Set 2 | Coast Set 02 | coastal | bSLLLL |
| AC13 | Beach 06 | Coastal Set 2 | Coast Set 02 | coastal | LbLLLL |
| AC14 | Beach 07 | Coastal Set 2 | Coast Set 02 | coastal | SSaLLb |
| AC15 | Beach 08 | Coastal Set 2 | Coast Set 02 | coastal | SSaLLb |
| AC16 | — | — | Coastal Settlements Set 01 | coastal | SabSSS |
| AF01 | Fort 01 | Forts | Core set | fortress | LLLLLL |
| AF02 | Fort 02 | Forts | Core set | fortress | LLLLLL |
| AF03 | — | — | Coastal Settlements Set 01 | fortress | LLSSSa |
| AG01 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG02 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG03 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG04 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG05 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG06 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG07 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG08 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG09 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG10 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG11 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG12 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG13 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG14 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG15 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AG16 | — | — | Marshes Set 01 | riverValley (swamp) | WWWWWW |
| AH01 | Hills 01 | Hills | Core set | lowland | LLLLLL |
| AH02 | Hills 02 | Hills | Core set | lowland | LLLLLL |
| AH03 | Hills 03 | Hills | Core set | lowland | LLLLLL |
| AH04 | Hills 04 | Hills | Core set | lowland | LLLLLL |
| AH05 | Hills 05 | Hills | Core set | lowland | LLLLLL |
| AH06 | Hills 06 | Hills | Core set | lowland | LLLLLL |
| AI11 | — | — | Woodland Roads Set 01 | not laid |  |
| AL01 | Portal | Legendaries | Core set |  | LLLLLL |
| AL02 | Great Tree | Legendaries | Core set |  | LLLLLL |
| AL03 | Villain's Lair | Legendaries | Core set |  | LLLLLL |
| AL04 | Volcano | Legendaries | Core set | highland | LLLLLL |
| AL05 | Wizard's Tower | Legendaries | Core set |  | LLLLLL |
| AL06 | Volcanic Fortress | Legendaries | Core set |  | LLLLLL |
| AL07 | Castle Gravenhof | Legendaries | Castle Gravenhof |  | LLLLLL |
| AM01 | Mountains 01 | Mountains | Core set | highland | LLLLLL |
| AM02 | Mountains 02 | Mountains | Core set | highland | LLLLLL |
| AM03 | Mountains 03 | Mountains | Core set | highland | LLLLLL |
| AM04 | Mountains 04 | Mountains | Core set | highland | LLLLLL |
| AM05 | Mountains 05 | Mountains | Core set | highland | LLLLLL |
| AM06 | Mountains 06 | Mountains | Core set | highland | LLLLLL |
| AM07 | Mountains 07 | Mountains | Core set | highland | LLLLLL |
| AM08 | Mountains 08 | Mountains | Core set | highland | LLLLLL |
| AM09 | Mountains 09 | Mountains | Core set | highland | LLLLLL |
| AM10 | Mountains 10 | Mountains | Core set | highland | LLLLLL |
| AO01 | Ocean 01 | Coastal Set 1 | Coast Set 01 | open sea (filler) | SSSSSS |
| AO02 | Islands 01 | Coastal Set 1 | Coast Set 01 | not laid |  |
| AO03 | Islands 02 | Coastal Set 2 | Coast Set 02 | not laid |  |
| AO04 | Shipwrecks | Coastal Set 2 | Ocean Set 01 | not laid |  |
| AO05 | Monstrous Fish | Coastal Set 2 | Ocean Set 01 | not laid |  |
| AO06 | Skull Island | Coastal Set 2 | Ocean Set 01 | not laid |  |
| AO07 | Whirlpool | Coastal Set 2 | Ocean Set 01 | not laid |  |
| AO08 | Sunken Temple | Coastal Set 2 | Ocean Set 01 | not laid |  |
| AO09 | Pirate Temple | Coastal Set 2 | Ocean Set 01 | not laid |  |
| AP01 | Plains 01 | Plains | Core set | lowland | LLLLLL |
| AP02 | Plains 02 | Plains | Core set | lowland | LLLLLL |
| AP03 | Plains 03 | Plains | Core set | lowland | LLLLLL |
| AP04 | Plains 04 | Plains | Core set | lowland | LLLLLL |
| AP05 | Plains 05 | Plains | Core set | lowland | LLLLLL |
| AP06 | Plains 06 | Plains | Core set | lowland | LLLLLL |
| AQ01 | Tracks | Mines | Mining Set 01 |  | LLLLLL |
| AQ02 | Claypit | Mines | Mining Set 01 |  | LLLLLL |
| AQ03 | Quarry | Mines | Mining Set 01 |  | LLLLLL |
| AQ04 | Headframe | Mines | Mining Set 01 |  | LLLLLL |
| AQ05 | — | — | Woodland Roads Set 01 | not laid |  |
| AR01 | Road 01 | Roads | Core set | not laid |  |
| AR02 | Road 02 | Roads | Core set | not laid |  |
| AR03 | Road 03 | Roads | Core set | not laid |  |
| AR04 | Road 04 | Roads | Core set | not laid |  |
| AR05 | Road 05 | Roads | Core set | not laid |  |
| AR06 | Road 06 | Roads | Core set | not laid |  |
| AR07 | Road 07 | Roads | Core set | not laid |  |
| AR08 | Road 08 | Roads | Core set | not laid |  |
| AR09 | Road 09 | Roads | Core set | not laid |  |
| AR10 | Road 10 | Roads | Core set | not laid |  |
| AR11 | Road 11 | Roads | Core set | not laid |  |
| AR12 | Road 12 | Roads | Core set | not laid |  |
| AR13 | Road 13 | Roads | Core set | not laid |  |
| AR14 | Road 14 | Roads | Core set | not laid |  |
| AR15 | Road 15 | Roads | Core set | not laid |  |
| AR16 | — | — | Woodland Roads Set 01 | not laid |  |
| AR17 | — | — | Woodland Roads Set 01 | not laid |  |
| AR18 | — | — | Woodland Roads Set 01 | not laid |  |
| AR19 | — | — | Woodland Roads Set 01 | not laid |  |
| AR20 | — | — | Woodland Roads Set 01 | not laid |  |
| AR21 | — | — | Woodland Roads Set 01 | not laid |  |
| AR22 | — | — | Woodland Roads Set 01 | not laid |  |
| AR23 | — | — | Woodland Roads Set 01 | not laid |  |
| AR24 | — | — | Woodland Roads Set 01 | not laid |  |
| AR25 | — | — | Woodland Roads Set 01 | not laid |  |
| AR26 | — | — | Woodland Roads Set 01 | not laid |  |
| AR27 | — | — | Woodland Roads Set 01 | not laid |  |
| AR28 | — | — | Woodland Roads Set 01 | not laid |  |
| AS01 | Village 01 | Settlements | Core set | village | LLLLLL |
| AS02 | Village 02 | Settlements | Core set | village | LLLLLL |
| AS03 | Town 01 | Settlements | Core set | village | LLLLLL |
| AS04 | Town 04 | Settlements | Core set | village | LLLLLL |
| AS05 | — | — | Woodland Roads Set 01 | village | LLLLLL |
| AS06 | — | — | Coastal Settlements Set 01 | village | bSaLLL |
| AS07 | — | — | Coastal Settlements Set 01 | village | SaLLLb |
| AS08 | — | — | Coastal Settlements Set 01 | village | bSaLLL |
| AS09 | — | — | Coastal Settlements Set 01 | village | bSaLLL |
| AS10 | — | — | Coastal Settlements Set 01 | village | SaLLLb |
| AS11 | — | — | Coastal Settlements Set 01 | village | bSLLLL |
| AV01 | Rivers 01 | Rivers | Core set | riverValley (lake) | LRLLLL |
| AV02 | Rivers 02 | Rivers | Core set | riverValley | LRLLLR |
| AV03 | Rivers 03 | Rivers | Core set | riverValley | LRLLRL |
| AV04 | Rivers 04 | Rivers | Core set | riverValley | LRLRLL |
| AV05 | Rivers 05 | Rivers | Core set | riverValley | LRRLLL |
| AV06 | Rivers 06 | Rivers | Core set | riverValley | RRLLLL |
| AV07 | Rivers 07 | Rivers | Core set | riverValley (fork) | RRRLLL |
| AV08 | Rivers 08 | Rivers | Core set | riverValley (fork) | LRLRLR |
| AV09 | Rivers 09 | Rivers | Core set | riverValley (lake) | LRLLLL |
| AV10 | Rivers 10 | Rivers | Core set | riverValley | LRLLLR |
| AV11 | Rivers 11 | Rivers | Core set | riverValley | LRLLRL |
| AV12 | Rivers 12 | Rivers | Core set | riverValley | LRLRLL |
| AV13 | Rivers 13 | Rivers | Core set | riverValley | RRLLLL |
| AV14 | Rivers 14 | Rivers | Core set | riverValley (fork) | RLRLRL |
| AV15 | — | — | River Expansion Set 01 | riverValley (riverEnd) | aRbSSS |
| AV16 | — | — | River Expansion Set 01 | riverValley (riverEnd) | bSSLLR |
| AV17 | — | — | River Expansion Set 01 | riverValley (riverEnd) | SSaRLL |
| AV18 | — | — | River Expansion Set 01 | riverValley (riverEnd) | LbSLLR |
| AV19 | — | — | River Expansion Set 01 | riverValley (riverEnd) | LRbaLL |
| AV20 | — | — | River Expansion Set 01 | riverValley (riverEnd) | RLbaLL |
| AV21 | — | — | River Expansion Set 01 | riverValley (riverEnd) | baLRLL |
| AV22 | — | — | River Expansion Set 01 | riverValley (riverEnd) | aRLLLb |
| AV23 | — | — | River Expansion Set 01 | riverValley (riverEnd) | RRSaLR |
| AV24 | — | — | River Expansion Set 01 | riverValley (riverEnd) | SaRRLb |
| AV25 | — | — | River Expansion Set 01 | riverValley (riverEnd) | aRRbSS |
| AV26 | — | — | River Expansion Set 01 | riverValley (riverEnd) | RRbSSa |
| AV27 | — | — | River Expansion Set 01 | riverValley (riverEnd) | RLbaLR |
| AV28 | — | — | River Expansion Set 01 | riverValley (riverEnd) | RRRbSa |
| AV29 | — | — | River Expansion Set 01 | riverValley (riverEnd) | aRRRLb |
| AV30 | — | — | River Expansion Set 01 | riverValley (riverEnd) | RRLaLR |
| AV31 | — | — | River Expansion Set 01 | riverValley (riverEnd) | RbaRLR |
| AV32 | — | — | River Expansion Set 01 | riverValley (riverEnd) | baRRLR |
| AV33 | — | — | River Expansion Set 01 | coastal | SSabSS |
| AV34 | — | — | River Expansion Set 01 | coastal | SSSaLb |
| AV35 | — | — | River Expansion Set 01 | coastal | bSSaLL |
| AV36 | — | — | River Expansion Set 01 | coastal | bSaLLL |
| AV37 | — | — | River Expansion Set 01 | coastal | LbaLLL |
| AV38 | — | — | River Expansion Set 01 | not laid |  |
| AV39 | — | — | River Expansion Set 01 | riverValley (lake) | LRLLLL |
| AV40 | — | — | River Expansion Set 01 | riverValley (lake) | LRLLLL |
| AV41 | — | — | River Expansion Set 01 | riverValley (lake) | LRLLLL |
| AV42 | — | — | River Expansion Set 01 | riverValley (lake) | LRLLLL |
| AW01 | Woodlands 01 | Woodlands | Core set | lowland | LLLLLL |
| AW02 | Woodlands 02 | Woodlands | Core set | lowland | LLLLLL |
| AW03 | Woodlands 03 | Woodlands | Core set | lowland | LLLLLL |
| AW04 | Woodlands 04 | Woodlands | Core set | lowland | LLLLLL |
| AW05 | Woodlands 05 | Woodlands | Core set | lowland | LLLLLL |
| AW06 | Woodlands 06 | Woodlands | Core set | lowland | LLLLLL |
| AW07 | Woodlands 07 | Woodlands | Core set | lowland | LLLLLL |
| AW08 | Woodlands 08 | Woodlands | Core set | lowland | LLLLLL |
| EM01 | — | — | Epic Cities Middle Class Districts Set 01 | city | LLLLLL |
| EM02 | — | — | Epic Cities Middle Class Districts Set 01 | city | LLLLLL |
| EM03 | — | — | Epic Cities Middle Class Districts Set 01 | city | LLLLLL |
| EM04 | — | — | Epic Cities Middle Class Districts Set 01 | city | LLLLLL |
| EM05 | — | — | Epic Cities Middle Class Districts Set 01 | city | LLLLLL |
| EM06 | — | — | Epic Cities Middle Class Districts Set 01 | city | LLLLLL |
| EM07 | — | — | Epic Cities Middle Class Districts Set 01 | city | LLLLLL |
| EM08 | — | — | Epic Cities Middle Class Districts Set 01 | city | LLLLLL |
| EM09 | — | — | Epic Cities Middle Class Districts Set 01 | city | LLLLLL |
| EM10 | — | — | Epic Cities Middle Class Districts Set 01 | city | LLLLLL |
| EM11 | — | — | Epic Cities Middle Class Districts Set 01 | city | LLLLLL |
| EM12 | — | — | Epic Cities Middle Class Districts Set 01 | city | LLLLLL |
| EW01 | Gatehouse 1 | Walls | Epic Cities Wall Set 01 | city wall (citylayout.ts) | LLLLLL |
| EW02 | Gatehouse 2 | Walls | Epic Cities Wall Set 01 | city wall (citylayout.ts) | LLLLLL |
| EW03 | Wall AB | Walls | Epic Cities Wall Set 01 | city wall (citylayout.ts) | LLLLLL |
| EW04 | Wall AC | Walls | Epic Cities Wall Set 01 | city wall (citylayout.ts) | LLLLLL |
| EW05 | Wall AC Alt | Walls | Epic Cities Wall Set 01 | city wall (citylayout.ts) | LLLLLL |
| EW06 | Wall AD | Walls | Epic Cities Wall Set 01 | city wall (citylayout.ts) | LLLLLL |
| EW07 | Wall AD Alt | Walls | Epic Cities Wall Set 01 | city wall (citylayout.ts) | LLLLLL |
| EW08 | Wall AE | Walls | Epic Cities Wall Set 01 | city wall (citylayout.ts) | LLLLLL |
| EW09 | Wall AE Alt | Walls | Epic Cities Wall Set 01 | city wall (citylayout.ts) | LLLLLL |
| EW10 | Wall - AF | Walls | Epic Cities Wall Set 01 | city wall (citylayout.ts) | LLLLLL |
| EW11 | Wall BC | Walls | Epic Cities Wall Set 01 | city wall (citylayout.ts) | LLLLLL |
| EW12 | Wall EF | Walls | Epic Cities Wall Set 01 | city wall (citylayout.ts) | LLLLLL |
| EB01 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | LLRLLR |
| EB02 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | RLLRLL |
| EB03 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | LLRLLR |
| EB04 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | LRLRLL |
| EB05 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | LRLRLR |
| EV01 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | RLLLLR |
| EV02 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | RLRRLR |
| EV03 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | LRLRLL |
| EV04 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | RRLRLL |
| EV05 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | RRLRLR |
| EV06 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | LRLRLR |
| EV07 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | RLLRLL |
| EV08 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | RLLRLR |
| EV09 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | RRRLLL |
| EV10 | — | — | Epic Cities Canals Set 01 | city canal (citylayout.ts) | LRLLLL |
| EW13 | — | — | Epic Cities Canals Set 01 | city wall (citylayout.ts) | RLLRLL |
| EW14 | — | — | Epic Cities Canals Set 01 | city wall (citylayout.ts) | RLLRLL |
| ED01 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | aRbSSS |
| ED02 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | bSSaLR |
| ED03 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | bSaLLR |
| ED04 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | LRbaLL |
| ED05 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | SSaRLb |
| ED06 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | bSaRLL |
| ED07 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | baRLLL |
| ED08 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | SaLRLL |
| ED09 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | baLRLL |
| ED10 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | LbaLLR |
| ED11 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | bSSSSa |
| ED12 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | SSSaLb |
| ED13 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | SSaLLb |
| ED14 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | bSaLLL |
| ED15 | — | — | Epic Cities Docks Set 01 | city docks (citylayout.ts) | LbaLLL |
