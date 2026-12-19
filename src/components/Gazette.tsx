import { useMemo, useState } from 'react'
import type { Campaign, LogEntry } from '../campaign/types'
import { Shield } from './Heraldry'

interface Props {
  campaign: Campaign
  onClose: () => void
  /** Show a place on the map. */
  onShow: (hexId: string) => void
}

/** Entries the gazette prints: anything with a story. */
export function gazetteEntries(c: Campaign): LogEntry[] {
  return c.log.filter((e) => e.story)
}

/**
 * The Campaign Gazette, pulled out of the printer: every story in order under its dateline. The table
 * record tab holds the dice (roll-offs, Tile Type rolls). Accounts are not printed here.
 */
export default function Gazette({ campaign, onClose, onShow }: Props) {
  const [tab, setTab] = useState<'news' | 'record'>('news')
  const [realm, setRealm] = useState<string | null>(null)
  const stories = useMemo(() => gazetteEntries(campaign), [campaign])
  const shown = realm ? stories.filter((e) => e.players?.includes(realm)) : stories
  const record = useMemo(
    () => campaign.log.filter((e) => !e.story && e.kind !== 'income' && e.kind !== 'reinforce'),
    [campaign],
  )
  const byDate: { date: string; entries: LogEntry[] }[] = []
  for (const e of shown) {
    const date = e.date ?? `Round ${e.round}`
    const last = byDate[byDate.length - 1]
    if (last && last.date === date) last.entries.push(e)
    else byDate.push({ date, entries: [e] })
  }
  const player = (id: string) => campaign.players.find((p) => p.id === id)

  return (
    <div className="gazette paper" role="dialog" aria-label="The Campaign Gazette">
      <button type="button" className="paper-close" onClick={onClose} aria-label="Close the gazette">
        ✕
      </button>
      <h2 className="masthead">The Campaign Gazette</h2>
      <div className="masthead-rule" />
      <div className="gazette-bar">
        <button type="button" className={tab === 'news' ? 'on' : ''} onClick={() => setTab('news')}>
          Dispatches
        </button>
        <button type="button" className={tab === 'record' ? 'on' : ''} onClick={() => setTab('record')}>
          Table record
        </button>
        {tab === 'news' && (
          <span className="gazette-realms">
            <button type="button" className={realm === null ? 'on' : ''} onClick={() => setRealm(null)}>
              All
            </button>
            {campaign.players.map((p) => (
              <button
                type="button"
                key={p.id}
                className={realm === p.id ? 'on' : ''}
                title={p.name}
                onClick={() => setRealm(realm === p.id ? null : p.id)}
              >
                <Shield heraldry={p.heraldry} size={16} />
              </button>
            ))}
          </span>
        )}
      </div>

      <div className="gazette-body">
        {tab === 'news' &&
          byDate.map((group) => (
            <section key={`${group.date}-${group.entries[0].id}`}>
              <div className="dateline">{group.date.toUpperCase()}</div>
              <div className="gazette-cols">
                {group.entries.map((e) => (
                  <article key={e.id} className={e.hexId ? 'has-place' : ''} onClick={e.hexId ? () => onShow(e.hexId!) : undefined}>
                    <h3>
                      {e.players?.slice(0, 2).map((id) => {
                        const p = player(id)
                        return p ? <Shield key={id} heraldry={p.heraldry} size={14} /> : null
                      })}
                      {e.story!.headline}
                    </h3>
                    <p>{e.story!.story}</p>
                    <div className="fx">
                      {e.story!.effect}
                      {e.battle?.attackerCaster || e.battle?.defenderCaster
                        ? ` ${[e.battle.attackerCaster && `${player(e.battle.attackerId)?.name}: ${e.battle.attackerCaster}`, e.battle.defenderCaster && `${player(e.battle.defenderId)?.name}: ${e.battle.defenderCaster}`].filter(Boolean).join(' against ')}.`
                        : ''}
                    </div>
                    {e.battle?.notes && <p className="note">“{e.battle.notes}”</p>}
                    {e.story!.source && <div className="src">{e.story!.source}</div>}
                    {e.hexId && <span className="show">show on the map ▸</span>}
                  </article>
                ))}
              </div>
            </section>
          ))}
        {tab === 'news' && !shown.length && <p className="quiet">Nothing has come over the wire yet.</p>}
        {tab === 'record' && (
          <ol className="record">
            {record.map((e) => (
              <li key={e.id}>
                <span>{e.date ?? `Round ${e.round}`}</span>
                {e.text}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  )
}
