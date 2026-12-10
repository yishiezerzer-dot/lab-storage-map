import './lib/process-shim'
import { createRoot } from 'react-dom/client'
import '@fontsource/heebo/400.css'
import '@fontsource/heebo/500.css'
import '@fontsource/heebo/700.css'
import '@fontsource/rubik/400.css'
import '@fontsource/rubik/500.css'
import '@fontsource/rubik/600.css'
import './index.css'
import App from './App'

// No <StrictMode>: its double mount leaves the first drei <Html> label empty in dev.
createRoot(document.getElementById('root')!).render(<App />)
