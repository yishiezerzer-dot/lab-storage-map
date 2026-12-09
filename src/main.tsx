import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

// No <StrictMode>: its double mount leaves the first drei <Html> label empty in dev.
createRoot(document.getElementById('root')!).render(<App />)
