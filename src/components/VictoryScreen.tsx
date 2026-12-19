import { inkFor } from '../campaign/data'
import { getStandings } from '../campaign/engine'
import type { Campaign } from '../campaign/types'

interface Props {
  campaign: Campaign
  onNewCampaign: () => void
}

export default function VictoryScreen({ campaign, onNewCampaign }: Props) {
  const standings = getStandings(campaign)
  const winner = standings[0]

  return (
    <div className="victory-screen">
      <div className="victory-card">
        <img className="victory-art" src="/art/infernals.png" alt="" />
        <div className="victory-body">
          <div className="eyebrow center">After {campaign.rounds} rounds of war</div>
          <h1>Campaign Complete</h1>
          <p className="victory-winner" style={{ color: inkFor(winner.player.heraldry.primary) }}>
            {winner.player.name} of {winner.player.faction} claims Immoren
          </p>
          <table className="standings-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Player</th>
                <th>Hexes</th>
                <th>Army</th>
                <th>Battles Won</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((s) => (
                <tr key={s.player.id}>
                  <td>{s.rank}</td>
                  <td>
                    {s.player.name} <span className="muted">· {s.player.faction}</span>
                  </td>
                  <td>{s.hexes}</td>
                  <td>{s.army.points} pts</td>
                  <td>{s.player.battlesWon}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="ornament">◆ ◆ ◆</div>
          <button className="btn btn-primary" onClick={onNewCampaign}>
            Start a New Campaign
          </button>
        </div>
      </div>
    </div>
  )
}
