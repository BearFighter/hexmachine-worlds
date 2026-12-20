import { useEffect, useReducer, useState } from 'react'
import { campaignReducer } from './campaign/engine'
import { clearCampaign, loadCampaign, saveCampaign } from './campaign/storage'
import SetupScreen from './components/SetupScreen'
import CampaignScreen from './components/CampaignScreen'
import VictoryScreen from './components/VictoryScreen'
import LoginScreen from './components/LoginScreen'
import BattleScreen from './battle/BattleScreen'

/** `?display=1`: the War Room display, a second layout of the same map for a TV at the gaming table. */
const DISPLAY = new URLSearchParams(location.search).has('display')
/** `?battle=1`: the Learn-MkIV 2-player battle trainer (copy-paste code exchange). */
const BATTLE = new URLSearchParams(location.search).has('battle')

const AUTH_KEY = 'hexmachine-auth'

export default function App() {
  const [authed, setAuthed] = useState(() => sessionStorage.getItem(AUTH_KEY) === '1')
  if (!authed) {
    return (
      <LoginScreen
        onLogin={() => {
          sessionStorage.setItem(AUTH_KEY, '1')
          setAuthed(true)
        }}
      />
    )
  }
  if (BATTLE) return <BattleScreen />
  return DISPLAY ? <WarRoom /> : <Table />
}

/** Shows the campaign saved on this device and follows it as the table plays; takes no orders. */
function WarRoom() {
  const [campaign, setCampaign] = useState(() => loadCampaign())
  useEffect(() => {
    const onStorage = () => setCampaign(loadCampaign())
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  if (!campaign) return <div className="hex-world-loading">No campaign on the table yet.</div>
  if (campaign.status === 'finished') return <VictoryScreen campaign={campaign} />
  return <CampaignScreen campaign={campaign} dispatch={() => {}} display />
}

function Table() {
  const [campaign, dispatch] = useReducer(campaignReducer, null, () => loadCampaign())

  useEffect(() => {
    if (campaign) saveCampaign(campaign)
    else clearCampaign()
  }, [campaign])

  if (!campaign) {
    return <SetupScreen onStart={(config) => dispatch({ type: 'START', config })} />
  }
  if (campaign.status === 'finished') {
    return (
      <VictoryScreen
        campaign={campaign}
        onNewCampaign={() => dispatch({ type: 'RESET' })}
      />
    )
  }
  return <CampaignScreen campaign={campaign} dispatch={dispatch} />
}
