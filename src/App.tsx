import { useEffect, useReducer } from 'react'
import { campaignReducer } from './campaign/engine'
import { clearCampaign, loadCampaign, saveCampaign } from './campaign/storage'
import SetupScreen from './components/SetupScreen'
import CampaignScreen from './components/CampaignScreen'
import VictoryScreen from './components/VictoryScreen'

export default function App() {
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
