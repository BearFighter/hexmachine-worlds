import { useState } from 'react'
import type { ReactNode } from 'react'
import type { Campaign, Player } from '../campaign/types'
import { Shield } from './Heraldry'

interface Props {
  campaign: Campaign
  onClose: () => void
  onEditHeraldry: (p: Player) => void
  onShowRealm: (p: Player) => void
  onHelp: () => void
  onNewCampaign: () => void
  /** The sound desk (volume and mute per channel). */
  sound?: ReactNode
  /** Extra entries (print the gazette, the war room display). */
  extras?: ReactNode
}

const CONFIRM_WORD = 'END THE WAR'

/** The table's drawer: realms and their heraldry, the sound desk, the rules, and ending the campaign. */
export default function Menu({ campaign, onClose, onEditHeraldry, onShowRealm, onHelp, onNewCampaign, sound, extras }: Props) {
  const [ending, setEnding] = useState(false)
  const [typed, setTyped] = useState('')
  const held = (p: Player) => campaign.hexes.filter((h) => h.owner === p.id).length
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="drawer frame" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Menu">
        <div className="inlay leather">
          <div className="drawer-head">
            <span className="plate brassm engrave">The War Table</span>
            <button type="button" className="btn" onClick={onClose}>
              Close
            </button>
          </div>

          <h3 className="drawer-title">Realms</h3>
          <ul className="drawer-realms">
            {campaign.players.map((p) => (
              <li key={p.id}>
                <button type="button" className="drawer-shield" title="Change colours and icon" onClick={() => onEditHeraldry(p)}>
                  <Shield heraldry={p.heraldry} size={30} />
                </button>
                <button type="button" className="drawer-realm" title="Show on the map" onClick={() => onShowRealm(p)}>
                  <b>{p.name}</b>
                  <small>{p.faction}</small>
                </button>
                <span className="num">
                  <strong>{held(p)}</strong>
                  <i>HEXES</i>
                </span>
                <span className="num">
                  <strong>{p.battlesWon}</strong>
                  <i>WON</i>
                </span>
              </li>
            ))}
          </ul>

          {sound && (
            <>
              <h3 className="drawer-title">Sound</h3>
              {sound}
            </>
          )}

          <h3 className="drawer-title">The table</h3>
          <div className="drawer-actions">
            <button type="button" className="btn" onClick={onHelp}>
              How to play
            </button>
            {extras}
            {!ending && (
              <button type="button" className="btn btn-danger" onClick={() => setEnding(true)}>
                New campaign…
              </button>
            )}
          </div>
          {ending && (
            <div className="drawer-end">
              <p>
                This clears the table: the map, the realms and the gazette are lost. Type <b>{CONFIRM_WORD}</b> to confirm.
              </p>
              <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus aria-label={`Type ${CONFIRM_WORD}`} />
              <button
                type="button"
                className="btn btn-danger"
                disabled={typed.trim().toUpperCase() !== CONFIRM_WORD}
                onClick={onNewCampaign}
              >
                Clear the table
              </button>
              <button type="button" className="btn" onClick={() => setEnding(false)}>
                Keep playing
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
