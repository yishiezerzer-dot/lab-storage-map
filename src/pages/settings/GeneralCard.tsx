// "Getting old" months, bringing back the getting-started list and welcome, and where the data lives.
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { backend } from '@/data/backend'
import { settingsProblem } from '@/data/permissions'
import { isStandIn, useStore } from '@/data/store'
import { BUILTIN_CATEGORIES } from '@/lib/categories'
import { resetWelcome } from '@/pages/help/welcome'

export const CHECKLIST_KEY = 'lsm-getting-started-hidden'

export function GeneralCard() {
  const settings = useStore((s) => s.settings)
  const user = useStore((s) => s.user)
  const role = useStore((s) => s.role)
  const [months, setMonths] = useState(String(settings.oldMonths))
  const [busy, setBusy] = useState(false)
  useEffect(() => setMonths(String(settings.oldMonths)), [settings.oldMonths])

  const save = async () => {
    if (!user) return
    const next = { ...settings, oldMonths: Number(months) }
    const problem = settingsProblem(role, next, BUILTIN_CATEGORIES)
    if (problem) return void toast.error(problem)
    setBusy(true)
    try {
      await backend.saveSettings(next, user, role)
      toast.success('Saved.')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading font-medium">General</CardTitle>
        <CardDescription>How the app judges old bottles, and the help for new people.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div>
          <label htmlFor="old-months" className="text-sm font-medium">
            “Getting old” after
          </label>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Input id="old-months" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} className="tabular w-20" disabled={role !== 'admin'} />
            <span className="text-sm text-muted-foreground">months from the day a bottle is opened</span>
            {role === 'admin' && (
              <Button size="sm" disabled={busy || months === String(settings.oldMonths)} onClick={() => void save()}>
                Save
              </Button>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Used by the Getting old card on Home and the warning on an item’s page.{role !== 'admin' && ' Only admins can change it.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              localStorage.removeItem(CHECKLIST_KEY)
              toast.success('The getting-started list is back on Home.')
            }}
          >
            Show the getting-started list again
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              resetWelcome()
              if (!user) toast('The welcome screen shows when you sign in.')
            }}
          >
            Show the welcome screen again
          </Button>
        </div>

        <p className="text-xs text-muted-foreground">
          {isStandIn
            ? 'Data: kept in this browser only (a demo until the lab’s Firebase project is connected).'
            : 'Data: the lab’s Firebase project (Firestore). Changes appear for everyone within seconds.'}
          {settings.updatedBy && ` Settings last changed by ${settings.updatedBy}.`}
        </p>
      </CardContent>
    </Card>
  )
}
