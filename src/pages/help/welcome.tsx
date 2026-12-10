// The welcome screen, shown once to each person the first time they sign in on this browser.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { FlaskRound, Map, ScanSearch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useStore } from '@/data/store'
import { startTour } from './tour'

const KEY = 'lsm-welcome-seen'
const seen = (uid: string) => (localStorage.getItem(KEY) ?? '').split(',').includes(uid)
const EVENT = 'lsm-welcome-reset'

/** Settings → "Show the welcome screen again". */
export function resetWelcome() {
  localStorage.removeItem(KEY)
  window.dispatchEvent(new Event(EVENT))
}

export function WelcomeDialog() {
  const user = useStore((s) => s.user)
  const role = useStore((s) => s.role)
  const navigate = useNavigate()
  const [, rerender] = useState(0)
  const [closedFor, setClosedFor] = useState<string | null>(null)
  useEffect(() => {
    const on = () => {
      setClosedFor(null)
      rerender((n) => n + 1)
    }
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])

  const open = !!user && closedFor !== user.uid && !seen(user.uid)
  const close = () => {
    if (!user) return
    localStorage.setItem(KEY, [...(localStorage.getItem(KEY) ?? '').split(',').filter(Boolean), user.uid].join(','))
    setClosedFor(user.uid)
  }

  const points = [
    { icon: FlaskRound, text: 'Every reagent and product, with how much is left and who changed it last.' },
    { icon: Map, text: 'The lab in 3D: each item is on a shelf you can fly to.' },
    { icon: ScanSearch, text: 'Search by name, CAS or code (Ctrl+K), or by drawing a structure.' },
  ]

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl font-medium">Welcome{user ? `, ${user.name.split(' ')[0]}` : ''}</DialogTitle>
          <DialogDescription>
            {role
              ? 'You are on the members list, so you can add, change and use items.'
              : 'You can look around. To make changes, ask a lab admin to add your email to the members list.'}
          </DialogDescription>
        </DialogHeader>
        <ul className="grid gap-3 py-1">
          {points.map((p) => (
            <li key={p.text} className="flex gap-3 text-sm">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-teal/10 text-brand-teal">
                <p.icon className="size-4" />
              </span>
              <span className="pt-1.5">{p.text}</span>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            Look around
          </Button>
          <Button
            onClick={() => {
              close()
              navigate('/')
              startTour('first-look')
            }}
          >
            Take the tour
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
