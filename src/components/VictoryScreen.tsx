import { useEffect, useMemo, useRef, useState } from 'react'
import { Shield } from './Heraldry'
import HexWorld from './HexWorld'
import { gazetteEntries } from './Gazette'
import { getStandings } from '../campaign/engine'
import { AGENDAS } from '../campaign/oblivion'
import type { Campaign } from '../campaign/types'
import type { WorldRenderer } from '../world/renderer'

interface Props {
  campaign: Campaign
  /** Not given on the War Room display, which takes no orders. */
  onNewCampaign?: () => void
}

const NONE: ReadonlySet<string> = new Set()

/**
 * The end of the campaign (CRITIQUE 5.5): the world is replayed from the first month, the headlines
 * passing as they happened, beside the standings as the engine computes them and each realm's record.
 * The record is a tally of what the log holds; nothing here scores anything.
 */
export default function VictoryScreen({ campaign, onNewCampaign }: Props) {
  const standings = getStandings(campaign)
  const winner = standings[0]
  // an Oblivion campaign is won by an Agenda (p89); the table below is the record of the war on the map
  const won = campaign.oblivion?.winner
  const frames = campaign.timeline
  // The ending is staged on the table (docs/CRITIQUE-2.md, section c 9): the war is replayed across the
  // map once, the camera goes to the victor's capital and their banner unfurls over the table, and the
  // standings arrive last, as a sheet on the rim.
  const [at, setAt] = useState(0)
  const [stage, setStage] = useState<'replay' | 'banner' | 'sheet'>(frames.length < 2 ? 'banner' : 'replay')
  const worldRef = useRef<WorldRenderer | null>(null)
  const victors = won ? campaign.players.filter((p) => campaign.oblivion!.players[p.id].agenda === won) : [winner.player]
  useEffect(() => {
    if (stage !== 'replay') return
    const end = at >= frames.length - 1
    const t = window.setTimeout(() => (end ? setStage('banner') : setAt(at + 1)), end ? 2200 : 1300)
    return () => window.clearTimeout(t)
  }, [at, frames.length, stage])
  useEffect(() => {
    if (stage === 'banner') {
      const capital = victors[0]?.capitalHexId
      if (capital) worldRef.current?.flyToHex(capital)
      const t = window.setTimeout(() => setStage('sheet'), 4200)
      return () => window.clearTimeout(t)
    }
    if (stage === 'sheet') {
      const dock = () => worldRef.current?.setDock(window.innerWidth > 900 ? Math.min(500, window.innerWidth * 0.4) : 0)
      dock()
      window.addEventListener('resize', dock)
      return () => window.removeEventListener('resize', dock)
    }
  }, [stage]) // eslint-disable-line react-hooks/exhaustive-deps
  const frame = frames[at]
  const shown = useMemo(() => {
    if (!frame) return campaign
    return {
      ...campaign,
      round: frame.round,
      winter: frame.winter,
      armies: [],
      pendingBattle: null,
      log: campaign.log.filter((e) => e.round <= frame.round),
      hexes: campaign.hexes.map((h, i) => ({ ...h, owner: frame.owners[i] >= 0 ? (campaign.players[frame.owners[i]]?.id ?? null) : null })),
    }
  }, [campaign, frame])
  const headlines = useMemo(() => gazetteEntries(shown).slice(0, 3), [shown])
  const record = (id: string) => {
    const battles = campaign.log.filter((e) => e.battle?.winnerId && (e.battle.attackerId === id || e.battle.defenderId === id))
    return {
      fought: battles.length,
      won: battles.filter((e) => e.battle!.winnerId === id).length,
      taken: campaign.log.filter((e) => e.kind === 'conquest' && e.players?.[0] === id).length,
      lost: campaign.log.filter((e) => e.kind === 'conquest' && e.from === id).length,
    }
  }

  return (
    <div className="table victory">
      <HexWorld
        campaign={shown}
        selectedHexId={null}
        reachable={NONE}
        onSelectHex={() => {}}
        options={{ clouds: true, labels: true }}
        orbit
        onWorld={(w) => (worldRef.current = w)}
      />
      <div className="table-lip" />
      {stage !== 'replay' && (
        <div className={`victory-banners${stage === 'sheet' ? ' aside' : ''}`} aria-hidden="true">
          {victors.map((p) => (
            <div className="victory-banner" key={p.id} style={{ '--field': p.heraldry.primary, '--trim': p.heraldry.secondary } as React.CSSProperties}>
              <Shield heraldry={p.heraldry} size={120} />
              <b>{p.name}</b>
              <i>{p.faction}</i>
            </div>
          ))}
        </div>
      )}
      {stage === 'replay' && (
        <button type="button" className="victory-skip plate brassm engrave" onClick={() => setStage('banner')}>
          To the ending
        </button>
      )}
      {frame && stage === 'replay' && (
        <div className="victory-wire">
          <span className="plate brassm engrave">{frame.date}</span>
          {headlines.map((e) => (
            <span className="victory-headline" key={e.id}>
              {e.story!.headline}
            </span>
          ))}
        </div>
      )}
      {stage === 'sheet' && (
      <div className="rim-sheet">
      <div className="victory-card paper">
        {won ? (
          <>
            <div className="eyebrow center">Stygian Prophecies · Gateway to Oblivion is fought</div>
            <h1>The {AGENDAS[won].plural} Win</h1>
            <p className="victory-winner">
              {campaign.players
                .filter((p) => campaign.oblivion!.players[p.id].agenda === won)
                .map((p) => (
                  <span key={p.id}>
                    <Shield heraldry={p.heraldry} size={40} /> {p.name} of {p.faction}
                  </span>
                ))}
            </p>
          </>
        ) : (
          <>
            <div className="eyebrow center">After {campaign.rounds} rounds of war</div>
            <h1>Campaign Complete</h1>
            <p className="victory-winner">
              <Shield heraldry={winner.player.heraldry} size={40} /> {winner.player.name} of {winner.player.faction} holds the field
            </p>
          </>
        )}
        <table className="standings-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Realm</th>
              <th>Hexes</th>
              <th title="Battles won of battles fought">Battles</th>
              <th title="Hexes taken from others, and lost to them">Taken / lost</th>
            </tr>
          </thead>
          <tbody>
            {standings.map((s) => {
              const r = record(s.player.id)
              return (
                <tr key={s.player.id}>
                  <td>{s.rank}</td>
                  <td>
                    <Shield heraldry={s.player.heraldry} size={18} /> {s.player.name}{' '}
                    <span className="muted">
                      · {s.player.faction}
                      {campaign.oblivion && ` · ${AGENDAS[campaign.oblivion.players[s.player.id].agenda].label}`}
                    </span>
                  </td>
                  <td>{s.hexes}</td>
                  <td>
                    {r.won} of {r.fought}
                  </td>
                  <td>
                    {r.taken} / {r.lost}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {onNewCampaign && (
          <button className="btn btn-primary" onClick={onNewCampaign}>
            Start a New Campaign
          </button>
        )}
      </div>
      </div>
      )}
    </div>
  )
}

