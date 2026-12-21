import { useState } from 'react'
import type { Dispatch } from 'react'
import type { Action } from '../campaign/engine'
import { fleetPlace, revenue } from '../campaign/engine'
import type { Campaign } from '../campaign/types'
import {
  blockadedBy,
  buildLimit,
  canBuild,
  COMMISSION_COST,
  fleetLimit,
  fleetsOf,
  fleetValue,
  MAX_DW,
  MAX_WM,
  MUSTER,
  musterAt,
  priceOf,
  UPKEEP_PER_EXTRA_FLEET,
  WORKS,
  type Muster,
  type Work,
} from '../campaign/fleets'
import { isMineSite } from '../campaign/map'
import { cannotRaise, raiseCost } from '../campaign/construction'
import { Shield } from './Heraldry'

interface Props {
  campaign: Campaign
  dispatch: Dispatch<Action>
  /** The fleet the player has picked to move or muster. */
  fleetId: string | null
  onSelectFleet: (id: string) => void
  selectedHexId: string | null
  onClose: () => void
}

/**
 * Fleets and Foundries (docs/rules/FLEETS-AND-FOUNDRIES.md): the realm's fleets, what the picked fleet can buy
 * where it stands (F4), commissioning a new fleet (F3), and, in the Winter, building works (F5).
 */
export default function FleetsPanel({ campaign, dispatch, fleetId, onSelectFleet, selectedHexId, onClose }: Props) {
  const winter = campaign.winter === 'winter'
  const active = campaign.players[campaign.activePlayerIndex]
  const fleets = fleetsOf(campaign, active.id)
  const limit = fleetLimit(campaign, active.id)
  const picked = fleets.find((f) => f.id === fleetId) ?? fleets.find((f) => !f.movedThisTurn) ?? fleets[0]
  const at = picked ? campaign.hexes.find((h) => h.id === picked.hexId) : undefined
  const offers = picked && at ? musterAt(campaign, at, active.id) : []
  const [kind, setKind] = useState<Muster | ''>('')
  const [points, setPoints] = useState('')
  const row = kind && offers.includes(kind) ? kind : offers[0]
  const game = row ? MUSTER[row].game : 'wm'
  const n = /^\d+$/.test(points.trim()) ? Number(points) : 0
  const cost = n ? priceOf(game, n) : 0
  const room = picked ? (game === 'wm' ? MAX_WM - picked.points : MAX_DW - (picked.dw ?? 0)) : 0
  const order = picked ? fleets.indexOf(picked) : 0
  const why = !picked
    ? 'No fleet.'
    : campaign.pendingBattle
      ? 'A battle is waiting.'
      : picked.movedThisTurn && !picked.mustered
        ? 'This fleet has marched this turn.'
        : order >= limit
          ? `Past the realm's limit of ${limit} (one fleet a city): it cannot buy until a city is won.`
          : !at
            ? 'A fleet at sea buys nothing: bring it into one of your settlements.'
            : at.owner !== active.id
              ? 'A fleet buys only in a settlement of its own realm.'
              : blockadedBy(campaign, at)
                ? 'This harbour is blockaded: nothing can be bought here.'
                : !offers.length
                  ? 'Nothing is bought on open land: bring the fleet into a settlement.'
                  : !n
                    ? 'Enter the points to buy.'
                    : n > room
                      ? `Only ${room} more points fit (${game === 'wm' ? `${MAX_WM}` : `${MAX_DW}`} at most).`
                      : cost > active.warChest
                        ? `${cost} gc needed, ${active.warChest} in the chest.`
                        : null
  const capital = campaign.hexes.find((h) => h.id === active.capitalHexId)
  const commissionWhy =
    campaign.pendingBattle || campaign.winter
      ? 'Only on your turn.'
      : !capital || capital.owner !== active.id || capital.razed
        ? 'The capital is lost.'
        : fleets.length >= limit
          ? `One fleet for each city held: ${limit} allowed.`
          : active.warChest < COMMISSION_COST
            ? `${COMMISSION_COST} gc needed.`
            : campaign.armies.some((a) => a.hexId === capital.id)
              ? 'A fleet stands in the capital: move it out first.'
              : null

  // the Winter: whoever builds, on the hex picked on the map
  const site = selectedHexId ? campaign.hexes.find((h) => h.id === selectedHexId) : undefined
  const [builderId, setBuilderId] = useState<string>('')
  const builder = campaign.players.find((p) => p.id === builderId) ?? campaign.players.find((p) => p.id === site?.owner) ?? active
  const upkeep = UPKEEP_PER_EXTRA_FLEET * Math.max(0, fleets.length - 1)

  return (
    <div className="slip paper fleets-slip">
      <button type="button" className="paper-close" onClick={onClose} aria-label="Close">
        ✕
      </button>
      {winter ? (
        <>
          <h3>Construction · the Winter</h3>
          <p className="fx">Mighty Empires p46: each realm builds up to one work for each forest tile it holds.</p>
          <label className="field field-inline">
            <span>Builder</span>
            <select value={builder.id} onChange={(e) => setBuilderId(e.target.value)}>
              {campaign.players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.warChest} gc · {buildLimit(campaign, p.id) - (p.buildsThisYear ?? 0)} of {buildLimit(campaign, p.id)} builds left
                </option>
              ))}
            </select>
          </label>
          {!site ? (
            <p>Pick a tile on the map to build on.</p>
          ) : (
            <>
              <p>
                <b>{fleetPlace(campaign, site.id, builder.id)}</b>
                {isMineSite(site) ? ' · a mine site' : ''}
                {site.works && Object.keys(site.works).length ? ` · built: ${(Object.keys(site.works) as Work[]).map((w) => WORKS[w].label).join(', ')}` : ''}
              </p>
              <div className="fleets-works">
                {(Object.keys(WORKS) as Work[]).map((w) => {
                  const no = canBuild(campaign, builder.id, site, w)
                  return (
                    <button
                      type="button"
                      key={w}
                      className="btn"
                      disabled={!!no}
                      title={no ?? WORKS[w].text}
                      onClick={() => dispatch({ type: 'BUILD', playerId: builder.id, hexId: site.id, work: w })}
                    >
                      {WORKS[w].label} · {WORKS[w].cost} gc
                    </button>
                  )
                })}
                {/* Mighty Empires p46: a village built up into a city or a fortress (campaign/construction.ts) */}
                {(['city', 'fortress'] as const).map((to) => {
                  const cost = raiseCost(site, to)
                  if (cost === null) return null
                  const no = cannotRaise(campaign, builder.id, site, to)
                  return (
                    <button
                      type="button"
                      key={to}
                      className="btn"
                      disabled={!!no}
                      title={no ?? (to === 'city' ? 'A village built up into a city: beside one of your cities, it joins it and the walls move out round both.' : 'A fortress, against the forest limit.')}
                      onClick={() => dispatch({ type: 'RAISE', playerId: builder.id, hexId: site.id, to })}
                    >
                      {to === 'city' ? 'City' : 'Fortress'} · {cost} gc
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <h3>
            <Shield heraldry={active.heraldry} size={22} /> {active.name}'s fleets
          </h3>
          <p className="fx">
            {active.warChest} gc · {revenue(campaign, active)} a round · upkeep {upkeep} · {fleets.length} of {limit} fleet{limit === 1 ? '' : 's'} (one a city, 4 at most)
          </p>
          <ul className="fleets-list">
            {fleets.map((f, i) => (
              <li key={f.id}>
                <button type="button" className={`fleets-row${f.id === picked?.id ? ' picked' : ''}`} onClick={() => onSelectFleet(f.id!)}>
                  <b>Fleet {i + 1}</b>
                  <span>
                    {f.points} Warmachine · {f.dw} Dystopian Wars · value {fleetValue(f)}
                    {f.mercs ? ` · ${f.mercs} mercenary` : ''}
                  </span>
                  <span>
                    {fleetPlace(campaign, f.hexId, active.id)} · {f.mustered ? 'mustering' : f.movedThisTurn ? 'moved' : 'ready'}
                    {i >= limit ? ' · past the limit' : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {picked && (
            <div className="fleets-muster">
              <h4>Muster · Fleet {fleets.indexOf(picked) + 1}</h4>
              {offers.length > 0 && (
                <>
                  <label className="field">
                    <span>What</span>
                    <select value={row} onChange={(e) => setKind(e.target.value as Muster)}>
                      {offers.map((m) => (
                        <option key={m} value={m}>
                          {MUSTER[m].label} ({MUSTER[m].game === 'wm' ? 'Warmachine' : 'Dystopian Wars'})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Points (list cost)</span>
                    <input inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value)} placeholder={game === 'wm' ? 'e.g. 8' : 'e.g. 160'} />
                  </label>
                </>
              )}
              <p className={why ? 'warn' : ''}>{why ?? `${n} points for ${cost} gc. Buying ends the fleet's move.`}</p>
              <button
                type="button"
                className="btn btn-fire"
                disabled={!!why}
                onClick={() => {
                  if (!row) return
                  dispatch({ type: 'MUSTER', armyId: picked.id!, muster: row, points: n })
                  setPoints('')
                }}
              >
                Buy
              </button>
            </div>
          )}
          <button type="button" className="btn" disabled={!!commissionWhy} title={commissionWhy ?? ''} onClick={() => dispatch({ type: 'COMMISSION' })}>
            Commission a fleet at the capital · {COMMISSION_COST} gc
          </button>
          {commissionWhy && <p className="fx">{commissionWhy}</p>}
        </>
      )}
    </div>
  )
}
