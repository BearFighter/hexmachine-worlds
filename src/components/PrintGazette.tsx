import type { Campaign, LogEntry } from '../campaign/types'
import { WEATHER_NAMES } from '../campaign/data'
import { gazetteEntries } from './Gazette'

function battleLines(c: Campaign, e: LogEntry): string[] {
  const b = e.battle
  if (!b?.winnerId) return []
  const name = (id: string) => c.players.find((p) => p.id === id)?.name ?? id
  const out = [`${b.name}: ${name(b.attackerId)} attacked ${name(b.defenderId)}. ${b.level}, ${b.points} points, ${WEATHER_NAMES[b.weather].toLowerCase()}. ${name(b.winnerId)} held the field.`]
  if (b.attackerCaster) out.push(`${name(b.attackerId)} was led by ${b.attackerCaster}.`)
  if (b.defenderCaster) out.push(`${name(b.defenderId)} was led by ${b.defenderCaster}.`)
  if (b.notes) out.push(b.notes)
  return out
}

/** The gazette as plain text, for a group chat. */
export function gazetteText(c: Campaign): string {
  const lines: string[] = ['THE CAMPAIGN GAZETTE', '']
  let date = ''
  for (const e of gazetteEntries(c).reverse()) {
    const d = e.date ?? `Round ${e.round}`
    if (d !== date) {
      date = d
      lines.push('', `== ${d} ==`)
    }
    lines.push(`${e.story!.headline}. ${e.story!.story}`, `  ${e.story!.effect}`)
    for (const l of battleLines(c, e)) lines.push(`  ${l}`)
  }
  return lines.join('\n')
}

/** The gazette laid out for the printer (browser print, or print to PDF). Hidden on screen. */
export default function PrintGazette({ campaign, picture }: { campaign: Campaign; picture: string | null }) {
  const groups: { date: string; entries: LogEntry[] }[] = []
  for (const e of gazetteEntries(campaign).reverse()) {
    const date = e.date ?? `Round ${e.round}`
    const last = groups[groups.length - 1]
    if (last && last.date === date) last.entries.push(e)
    else groups.push({ date, entries: [e] })
  }
  return (
    <div className="print-sheet">
      <h1>The Campaign Gazette</h1>
      <p className="print-realms">{campaign.players.map((p) => `${p.name} (${p.faction})`).join(' · ')}</p>
      {picture && <img src={picture} alt="The map" />}
      {groups.map((g) => (
        <section key={g.date + g.entries[0].id}>
          <h2>{g.date}</h2>
          {g.entries.map((e) => (
            <article key={e.id}>
              <h3>{e.story!.headline}</h3>
              <p>{e.story!.story}</p>
              <p className="print-fx">{e.story!.effect}</p>
              {battleLines(campaign, e).map((l, i) => (
                <p className="print-fx" key={i}>
                  {l}
                </p>
              ))}
            </article>
          ))}
        </section>
      ))}
    </div>
  )
}

