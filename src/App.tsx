import { useEffect, useReducer, useState } from 'react'
import { campaignReducer } from './campaign/engine'
import { clearCampaign, loadCampaign, saveCampaign } from './campaign/storage'
import SetupScreen from './components/SetupScreen'
import CampaignScreen from './components/CampaignScreen'
import VictoryScreen from './components/VictoryScreen'
import LoadingScreen from './components/LoadingScreen'
import type { SetupConfig } from './campaign/types'

/** `?display=1`: the War Room display, a second layout of the same map for a TV at the gaming table. */
const DISPLAY = new URLSearchParams(location.search).has('display')

export default function App() {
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
  // "Begin the war": the loading screen goes up first, and the map is drawn once it has been painted
  // (drawing it takes up to a second or more, and the page would stand frozen on the muster roll)
  const [starting, setStarting] = useState<SetupConfig | null>(null)
  useEffect(() => {
    if (!starting) return
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        dispatch({ type: 'START', config: starting })
        setStarting(null)
      })
    })
    return () => cancelAnimationFrame(raf)
  }, [starting])

  useEffect(() => {
    if (campaign) saveCampaign(campaign)
    else clearCampaign()
  }, [campaign])

  if (starting) return <LoadingScreen stage="map" />
  if (!campaign) {
    return <SetupScreen onStart={(config) => setStarting(config)} />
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

