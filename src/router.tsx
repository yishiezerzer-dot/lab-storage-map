import { createHashRouter } from 'react-router'
import { AppShell } from '@/app/AppShell'
import { MapPage } from '@/map/MapPage'
import { HomePage } from '@/pages/HomePage'
import { PlaceholderPage } from '@/pages/PlaceholderPage'

// Hash routing: GitHub Pages serves one index.html and has no rewrites for deep links.
export const router = createHashRouter([
  {
    element: <AppShell />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/map', element: <MapPage /> },
      { path: '/reagents/*', element: <PlaceholderPage eyebrow="Inventory" title="Reagents" step="step 4" /> },
      { path: '/products/*', element: <PlaceholderPage eyebrow="Inventory" title="Products" step="step 4" /> },
      { path: '/search', element: <PlaceholderPage eyebrow="Find & organize" title="Structure search" step="step 5" /> },
      { path: '/reorder', element: <PlaceholderPage eyebrow="Find & organize" title="Reorder list" step="step 4" /> },
      { path: '/activity', element: <PlaceholderPage eyebrow="Find & organize" title="Activity" step="step 8" /> },
      { path: '/projects', element: <PlaceholderPage eyebrow="Find & organize" title="Projects & tags" step="step 8" /> },
      { path: '/help/*', element: <PlaceholderPage eyebrow="Help" title="Help & guides" step="step 8" /> },
      { path: '/settings', element: <PlaceholderPage eyebrow="Settings" title="Settings" step="step 8" /> },
    ],
  },
])
