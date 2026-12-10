import { useEffect } from 'react'
import { RouterProvider } from 'react-router'
import { Toaster } from 'sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { applyTheme, useTheme } from '@/app/theme'
import { startSync } from '@/data/store'
import { router } from '@/router'

export default function App() {
  const theme = useTheme((s) => s.theme)
  useEffect(() => applyTheme(theme), [theme])
  useEffect(() => startSync(), [])

  return (
    <TooltipProvider delayDuration={300}>
      <RouterProvider router={router} />
      <Toaster position="bottom-right" theme={theme} richColors />
    </TooltipProvider>
  )
}
