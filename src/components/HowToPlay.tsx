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
                <strong>Oblivion</strong> is the campaign frame. It sets the length, the 30-to-100
                point arc, and later the Agendas and Omen cards.
              </li>
            </ul>
          </section>

          <section className="battle-section">
            <h3>Founding the realms</h3>
            <ol className="how-list">
              <li>Players roll a dice; the highest chooses a gold-ringed capital tile first.</li>
              <li>
                Your realm is the capital plus the tiles around it. The app rolls 2D6 on the Tile
                Type chart for each: barren land, a village, a fortress or a city.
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
                less army upkeep, then a new round begins. (Interim rules: the full Mighty Empires season is
                not wired in yet.)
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
              roll at the start of every battle round (shown in the battle dialog); plain snow is scenery.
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
              Click a player's banner (in setup or the Realms table) to choose its colours and icon. Held
              settlements fly that flag, and a realm's towns are roofed in its colour. Icons from{' '}
              <a href="https://game-icons.net" target="_blank" rel="noreferrer">game-icons.net</a> by their
              authors, CC BY 3.0.
            </p>
          </section>

          <section className="battle-section">
            <h3>Your turn</h3>
            <ol className="how-list">
              <li>
                <strong>March.</strong> Select an adjacent hex, then press March Here. Any hex you
                enter becomes yours.
              </li>
              <li>
                <strong>Battle.</strong> If you march onto the enemy army, a battle is declared.
                The app shows the encounter level and the battlefield; fight the MK4 game, then
                record the winner.
              </li>
              <li>
                <strong>Reinforce.</strong> Spend War Chest on +5 army points (5 WC each, up to
                100).
              </li>
              <li>
                <strong>End Turn.</strong> The other player takes theirs.
              </li>
            </ol>
          </section>

          <section className="battle-section">
            <h3>Winning</h3>
            <p>
              After the final round, the player holding the most hexes wins. Ties go to army points,
              then battles won. Battles are fought on the tabletop; the app keeps the campaign.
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
