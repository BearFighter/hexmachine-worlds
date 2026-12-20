import type { Campaign } from '../campaign/types'
import { findHex, getStandings } from '../campaign/engine'
import { Shield } from './Heraldry'

interface Props {
  campaign: Campaign
  /** Fly the map to a tile. */
  onShow: (hexId: string) => void
}

/**
 * How an open war (three or more realms) stands, along the top of the table, each thing said once: the
 * month of the campaign against its length, the realms in the order the engine ranks them (getStandings:
 * tiles held, then army points, then battles won), the tiles and victories of each, and one line of the
 * land in the realms' colours against the unclaimed ground. Nothing here scores anything.
 */
export default function OpenWarBar({ campaign, onShow }: Props) {
  if (campaign.oblivion) return null
  const playing = campaign.phase === 'play'
  // before the capitals are founded there are no armies to rank by: the realms stand in turn order
  const rows = playing
    ? getStandings(campaign)
    : campaign.players.map((player, i) => ({ player, hexes: 0, rank: i + 1, army: undefined }))
  const land = campaign.hexes.length
  const free = Math.max(0, land - rows.reduce((n, r) => n + r.hexes, 0))
  const toMove = campaign.winter ? null : campaign.players[campaign.activePlayerIndex]?.id
  const pb = campaign.pendingBattle
  const fought = Math.min(campaign.round - 1, campaign.rounds)
  const crowd = rows.length > 8 ? ' crowd' : rows.length > 5 ? ' close' : ''

  return (
    <div className={`standing open${crowd}`} aria-label="How the campaign stands">
      <div className="st-row">
        <div className="st-mid st-month">
          {!playing ? (
            <>
              <b>Capitals</b>
              <i>being founded</i>
            </>
          ) : campaign.winter ? (
            <>
              <b>
                {fought} of {campaign.rounds}
              </b>
              <i>months fought</i>
            </>
          ) : (
            <>
              <b>Month {Math.min(campaign.round, campaign.rounds)}</b>
              <i>of {campaign.rounds}</i>
            </>
          )}
        </div>
        <div className="st-realms">
          {rows.map((r) => {
            const p = r.player
            const capital = p.capitalHexId ? findHex(campaign, p.capitalHexId) : undefined
            const fallen = !!capital && capital.owner !== p.id
            const fighting = !!pb && (pb.attackerId === p.id || pb.defenderId === p.id)
            // Mighty Empires p27, p40, and PROPOSALS.md P5: a destroyed army, and the alliance it came back in
            const destroyed = playing && !!p.fallen
            const ally = p.allyOf ? campaign.players.find((x) => x.id === p.allyOf) : undefined
            // an alliance comes first: it says who this realm may not fight until the Winter
            const status = ally
              ? `ally of ${ally.name}`
              : fallen
                ? 'capital lost'
                : fighting
                  ? 'in battle'
                  : destroyed
                    ? 'army destroyed'
                    : `${p.battlesWon} ${p.battlesWon === 1 ? 'victory' : 'victories'}`
            return (
              <button
                type="button"
                key={p.id}
                className={`st-realm${toMove === p.id ? ' to-move' : ''}`}
                title={`${p.name}, ${p.faction}: ${r.hexes} tiles, ${p.battlesWon} battles won${r.army ? `, army of ${r.army.points} points` : destroyed ? ', army destroyed' : ''}${ally ? `, allied with ${ally.name} until the Winter` : ''}. Press to see the capital.`}
                onClick={() => p.capitalHexId && onShow(p.capitalHexId)}
              >
                <Shield heraldry={p.heraldry} size={38} />
                <span className="st-who">
                  <b>{p.name}</b>
                  <i className={ally ? '' : fallen || destroyed ? 'fallen' : fighting ? 'fighting' : ''}>{status}</i>
                </span>
                {playing && (
                  <span className="st-tiles" title="Tiles held">
                    <b>{r.hexes}</b>
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
      <div
        className="st-land"
        role="img"
        aria-label={`${rows.map((r) => `${r.player.name} holds ${r.hexes} tiles`).join(', ')}, ${free} unclaimed`}
      >
        {rows.map((r) => (
          <span key={r.player.id} style={{ flexGrow: r.hexes, background: r.player.heraldry.primary }} title={`${r.player.name}: ${r.hexes} tiles`} />
        ))}
        <span className="free" style={{ flexGrow: free }} title={`Unclaimed: ${free} tiles`}>
          {free > 0 && <b>{free} unclaimed</b>}
        </span>
      </div>
    </div>
  )
}
