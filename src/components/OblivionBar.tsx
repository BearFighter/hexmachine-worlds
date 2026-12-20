import type { Campaign, Player } from '../campaign/types'
import { AGENDAS, objectiveOf, oblivionLand, SCENARIO } from '../campaign/oblivion'
import { Shield } from './Heraldry'

interface Props {
  campaign: Campaign
  /** Fly the map to a tile. */
  onShow: (hexId: string) => void
}

const NUMERALS = ['I', 'II', 'III', 'IV', 'V']

/**
 * How an Oblivion campaign stands, along the top of the table, each thing said once (Damon, 2026-12-19:
 * the old strip "showed the same information for both players"): the land each realm holds against the
 * unclaimed ground, the battles each has won, the Omen draws each holds, the tier of the tree, and the
 * scenario to be played. A scenario both players share is named once in the middle; in tiers 2 to 4,
 * where each walks their own branch (p88), it is named on their own side.
 */
export default function OblivionBar({ campaign, onShow }: Props) {
  const o = campaign.oblivion
  if (!o || campaign.players.length !== 2) return null
  const [a, b] = campaign.players
  const held = (p: Player) => campaign.hexes.filter((h) => h.owner === p.id).length
  const land = oblivionLand(2)
  const ha = held(a)
  const hb = held(b)
  const free = Math.max(0, land - ha - hb)
  const na = objectiveOf(campaign, a.id)
  const nb = objectiveOf(campaign, b.id)
  const shared = na && nb && na.scenario.id === nb.scenario.id ? na : null
  const toMove = campaign.winter || o.winner ? null : campaign.players[campaign.activePlayerIndex]?.id

  const side = (p: Player, mine: typeof na, where: 'left' | 'right') => {
    const me = o.players[p.id]
    // tiers 2 to 4: the branch this player walks, and how the last one went
    const branch = !shared && o.tier > 1 && o.tier < 5 ? (mine ? mine.scenario : me.active ? SCENARIO[me.active] : null) : null
    return (
      <button
        type="button"
        className={`st-side ${where}${toMove === p.id ? ' to-move' : ''}`}
        title={`${p.name}, ${p.faction}, ${AGENDAS[me.agenda].label}. Press to see the capital.`}
        onClick={() => p.capitalHexId && onShow(p.capitalHexId)}
      >
        <Shield heraldry={p.heraldry} size={46} />
        <span className="st-who">
          <b>{p.name}</b>
          <i className={me.agenda}>{AGENDAS[me.agenda].label}</i>
        </span>
        <span className="st-tally">
          <span title="Battles won">
            <b>{p.battlesWon}</b>
            <i>{p.battlesWon === 1 ? 'victory' : 'victories'}</i>
          </span>
          <span title="Omen draws earned as Antagonist and not yet spent (Oblivion p90)">
            <b>{me.omenDraws}</b>
            <i>{me.omenDraws === 1 ? 'omen' : 'omens'}</i>
          </span>
        </span>
        {branch && (
          <span className="st-branch">
            <b>{branch.name}</b>
            <i>
              {mine ? `${branch.points} points · ${branch.page}` : me.journey ? (me.journey.won ? 'won' : 'lost') : 'played'}
            </i>
          </span>
        )}
      </button>
    )
  }

  return (
    <div className="standing" aria-label="How the campaign stands">
      <div className="st-row">
        {side(a, na, 'left')}
        <div className="st-mid">
          <div className="st-tiers" aria-label={`Tier ${o.tier} of 5`}>
            {NUMERALS.map((n, i) => (
              <span key={n} className={i + 1 === o.tier ? 'now' : i + 1 < o.tier ? 'past' : ''}>
                {n}
              </span>
            ))}
          </div>
          {o.winner ? (
            <div className="st-scn">
              <b>The {AGENDAS[o.winner].plural} have it</b>
            </div>
          ) : shared ? (
            <button type="button" className="st-scn" disabled={!shared.hexId} onClick={() => shared.hexId && onShow(shared.hexId)} title={shared.hexId ? 'Press to see its tile' : 'Fought on whatever tile is claimed and contested'}>
              <b>{shared.scenario.name}</b>
              <i>
                {shared.scenario.points} points · Oblivion {shared.scenario.page}
              </i>
            </button>
          ) : null}
        </div>
        {side(b, nb, 'right')}
      </div>
      <div className="st-land" role="img" aria-label={`${a.name} holds ${ha} tiles, ${b.name} holds ${hb}, ${free} unclaimed`}>
        <span style={{ flexGrow: ha, background: a.heraldry.primary }} title={`${a.name}: ${ha} tiles`}>
          <b>{ha}</b>
        </span>
        <span className="free" style={{ flexGrow: free }} title={`Unclaimed: ${free} tiles`}>
          {free > 0 && <b>{free} unclaimed</b>}
        </span>
        <span style={{ flexGrow: hb, background: b.heraldry.primary }} title={`${b.name}: ${hb} tiles`}>
          <b>{hb}</b>
        </span>
      </div>
    </div>
  )
}
