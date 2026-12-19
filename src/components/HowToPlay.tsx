interface Props {
  onClose: () => void
}

export default function HowToPlay({ onClose }: Props) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal how-to" onClick={(e) => e.stopPropagation()}>
        <div className="battle-inner">
          <div className="battle-eyebrow">HexMachine: Worlds</div>
          <h2 className="battle-title">How to Play</h2>

          <section className="battle-section">
            <h3>The three layers</h3>
            <ul className="how-list">
              <li>
                <strong>Warmachine MK4</strong> is the battle. Whenever the two armies meet, you
                play a real MK4 game at the encounter level the app sets.
              </li>
              <li>
                <strong>Mighty Empires</strong> is the map. It is laid from Hexton Hills tiles by the
                1990 rules: highland, lowland, river valley and coastal packs, edges matched so rivers
                and coastlines run on from tile to tile.
              </li>
              <li>
                <strong>Oblivion</strong> is the story. With two players the campaign is Stygian
                Prophecies: Guardians against Corruptors, up its scenario tree to Gateway to Oblivion.
              </li>
            </ul>
          </section>

          <section className="battle-section">
            <h3>An Oblivion campaign (two players)</h3>
            <ol className="how-list">
              <li>
                Each player takes an Agenda, Guardian or Corruptor, and keeps it for the campaign (Oblivion
                p87). Players of the same Agenda are on one side and never fight each other.
              </li>
              <li>
                Each realm starts as four tiles, a fifth where it is needed, spreading out from a neutral
                centre tile. No realm touches another. Every other tile is neutral, the Portal among them.
              </li>
              <li>
                The bar along the top shows the tier and the scenario each player has to play next.
              </li>
              <li>
                Nobody marches. On your turn, declare a claim on a lit tile beside your land. A player of the
                other Agenda whose land also touches it may contest the claim or let it go; a tile another
                realm holds is always defended. A contested claim is a battle: the next scenario either of
                you has to play, at the army size it prints, and the winner holds the tile. The first
                battle, Doomed Patrol, is fought over the centre tile.
              </li>
              <li>
                Tier 1 is the prologue: Doomed Patrol, Rising Tensions and Border War, in order, against
                the opponent across your centre tile. In tiers 2 to 4 you play your own scenario once as Protagonist; winning
                or losing it sets your scenario in the next tier. When everyone has played, the next tier
                opens for all.
              </li>
              <li>
                Tier 5 is Gateway to Oblivion at the Portal, with every player in it. The Agenda that
                wins it wins the campaign.
              </li>
              <li>Revenue, events, the seasons and the weather run alongside, as below.</li>
            </ol>
          </section>

          <section className="battle-section">
            <h3>Founding the realms</h3>
            <ol className="how-list">
              <li>Capitals are set evenly round the map and one is assigned to each player.</li>
              <li>
                Your realm starts as the capital alone. The first time anyone takes a tile, the app
                rolls 2D6 on the Tile Type chart for it: barren land, a village, a fortress or a city.
              </li>
              <li>
                Revenue: capital 4 crowns, city 2, village 1, fortress 1. A lost capital, or a
                settlement cut off from it, earns nothing.
              </li>
            </ol>
          </section>

          <section className="battle-section">
            <h3>A round</h3>
            <ol className="how-list">
              <li>A D6 roll-off decides who takes the first turn (reroll ties).</li>
              <li>Each player takes one turn.</li>
              <li>
                When the last player ends their turn, the round closes: every realm collects its revenue
                less army upkeep, then a new round begins.
              </li>
            </ol>
          </section>

          <section className="battle-section">
            <h3>Seasons and weather</h3>
            <p>
              Each round is one month (Mighty Empires p16): six months from the spring to the autumn
              equinox, then the Winter, when there are no campaign turns (p35). Press on through the
              Autumn Equinox and the winter, and the Spring Equinox opens the next year. The map follows
              the year, and weather fronts cross it each month: rain, thunderstorms, snow and blizzards.
              A battle records the weather it is fought in: rain, thunderstorms and blizzards each have a D6
              roll at the start of every battle round (printed on the battle orders); plain snow is scenery.
            </p>
          </section>

          <section className="battle-section">
            <h3>Events</h3>
            <p>
              Each round every realm may be struck by an event: tithe riots, a turncoat castellan, plague,
              brigands, a trade boom, a good harvest, a war tax, blight, treachery, or blighted dragonspawn
              burning a trail out of the mountains (Mighty Empires' Winter Events, p40). Effects on revenue
              last until the Winter. Razed settlements pay nothing until they are rebuilt in a Winter (p46).
            </p>
          </section>

          <section className="battle-section">
            <h3>Heraldry</h3>
            <p>
              Click a realm's shield (in setup, or under Menu on the table) to choose its colours and icon. Held
              settlements fly that flag, and a realm's towns are roofed in its colour. Icons from{' '}
              <a href="https://game-icons.net" target="_blank" rel="noreferrer">game-icons.net</a> by their
              authors, CC BY 3.0.
            </p>
          </section>

          <section className="battle-section">
            <h3>Your turn</h3>
            <ol className="how-list">
              <li>
                <strong>Claim or march.</strong> In an Oblivion campaign the tiles you may claim are lit; in the open war of three players or more, the hexes your army can reach. Press one, then press the
                furnace button (or double-click the hex). Any hex you enter becomes yours.
              </li>
              <li>
                <strong>Battle.</strong> If you march onto an enemy army, battle orders are printed: the
                encounter level, the battlefield and the weather. Fight the MK4 game, then record the
                winner on the orders.
              </li>
              <li>
                <strong>End turn.</strong> Press the furnace button again and the next realm moves. To
                hold your ground instead of marching, press it twice.
              </li>
            </ol>
          </section>

          <section className="battle-section">
            <h3>The table</h3>
            <ul className="how-list">
              <li>
                <strong>The ticker</strong> prints the latest headline. Press it to pull out the Campaign
                Gazette and read every dispatch; press a dispatch to see where it happened.
              </li>
              <li>
                <strong>The rail</strong> shows the season, the month, the rounds left before the Winter,
                and each realm's shield with the hexes it holds. The lamp marks whose turn it is.
              </li>
              <li>
                The table shows the world, not a player's books: army lists, war chests and purchases are
                kept away from the table.
              </li>
            </ul>
          </section>

          <section className="battle-section">
            <h3>Winning</h3>
            <p>
              An Oblivion campaign is won by the Agenda that wins Gateway to Oblivion. In open war (five
              players or more), after the final round the player holding the most hexes wins; ties go to
              army points, then battles won. Battles are fought on the tabletop; the app keeps the campaign.
            </p>
          </section>

          <div className="winner-buttons">
            <button className="btn btn-primary" onClick={onClose}>
              Got It
            </button>
          </div>

          <div className="battle-footer">◆ ◆ ◆</div>
        </div>
      </div>
    </div>
  )
}
