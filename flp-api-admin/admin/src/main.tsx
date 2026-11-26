import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { missingSettings } from '@/lib/config'
import { SetupNeeded } from '@/SetupNeeded'
import './index.css'

const root = createRoot(document.getElementById('root')!)
const missing = missingSettings()

if (missing.length) {
  root.render(<SetupNeeded missing={missing} />)
} else {
  // Loaded only once the settings exist: the Supabase client can't start without them.
  void import('./AppRoot').then(({ AppRoot }) =>
    root.render(
      <StrictMode>
        <AppRoot />
      </StrictMode>,
    ),
  )
}
