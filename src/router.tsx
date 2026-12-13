import { createHashRouter } from 'react-router'
import { AppShell } from '@/app/AppShell'
import { ActivityPage } from '@/pages/activity/ActivityPage'
import { MapPage } from '@/map/MapPage'
import { HomePage } from '@/pages/HomePage'
import { HelpPage } from '@/pages/help/HelpPage'
import { ProjectsPage } from '@/pages/ProjectsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { StructureSearchPage } from '@/pages/StructureSearchPage'
import { ItemDetailPage } from '@/pages/items/ItemDetailPage'
import { ItemFormPage } from '@/pages/items/ItemFormPage'
import { ItemsPage } from '@/pages/items/ItemsPage'
import { ReorderPage } from '@/pages/reorder/ReorderPage'
import { ReportsPage } from '@/pages/reports/ReportsPage'

// Hash routing: GitHub Pages serves one index.html and has no rewrites for deep links.
export const router = createHashRouter([
  {
    element: <AppShell />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/map', element: <MapPage /> },
      { path: '/reagents', element: <ItemsPage kind="reagent" key="reagent" /> },
      { path: '/reagents/new', element: <ItemFormPage kind="reagent" key="reagent-new" /> },
      { path: '/reagents/:id', element: <ItemDetailPage kind="reagent" /> },
      { path: '/reagents/:id/edit', element: <ItemFormPage kind="reagent" key="reagent-edit" /> },
      { path: '/products', element: <ItemsPage kind="product" key="product" /> },
      { path: '/products/new', element: <ItemFormPage kind="product" key="product-new" /> },
      { path: '/products/:id', element: <ItemDetailPage kind="product" /> },
      { path: '/products/:id/edit', element: <ItemFormPage kind="product" key="product-edit" /> },
      { path: '/search', element: <StructureSearchPage /> },
      { path: '/reorder', element: <ReorderPage /> },
      { path: '/reports', element: <ReportsPage /> },
      { path: '/activity', element: <ActivityPage /> },
      { path: '/projects', element: <ProjectsPage /> },
      { path: '/help/*', element: <HelpPage /> },
      { path: '/settings', element: <SettingsPage /> },
    ],
  },
])
