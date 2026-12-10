// Guided tours: a card that walks through the app, pointing at one part of the page at a time.
// Parts are found by their data-tour attribute; a step whose part isn't on screen (e.g. the sidebar on a phone)
// shows its card in the middle instead.
import { useEffect, useLayoutEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { X } from 'lucide-react'
import { create } from 'zustand'
import { Button } from '@/components/ui/button'

export interface TourStep {
  /** The data-tour value of the part to point at; none = a card in the middle. */
  target?: string
  /** Go to this page first. */
  path?: string
  title: string
  body: string
}

export interface Tour {
  id: string
  title: string
  summary: string
  steps: TourStep[]
}

export const TOURS: Tour[] = [
  {
    id: 'first-look',
    title: 'A first look',
    summary: 'Home, finding things, the map and the lists, in a minute.',
    steps: [
      { path: '/', title: 'Welcome to the lab’s storage', body: 'This app shows where every reagent and product is kept, how much is left, and what needs reordering. Anyone with the link can look; lab members sign in to make changes.' },
      { path: '/', target: 'quick-find', title: 'Find anything', body: 'Type a name, a CAS number, a code or a synonym. Ctrl+K opens it from any page.' },
      { path: '/', target: 'nav/reagents', title: 'Reagents and products', body: 'The full lists, with filters for category, place, project and stock. Each item has its own page with its amount, place and history.' },
      { path: '/', target: 'nav/map', title: 'The map', body: 'The lab in 3D: click a cabinet to see what is on each shelf. From an item’s page, “Show on map” flies straight to its shelf.' },
      { path: '/', target: 'nav/search', title: 'Structure search', body: 'Draw or paste a structure to find what contains it, what is similar, or an exact match.' },
      { path: '/', target: 'home-cards', title: 'What needs attention', body: 'Home lists what is running low, bottles getting old, the reorder list and the latest changes.' },
      { path: '/', target: 'nav/help', title: 'Help is always here', body: 'Help & guides has short articles on every part of the app, and these tours.' },
    ],
  },
  {
    id: 'add-and-use',
    title: 'Adding and using items',
    summary: 'Add a new bottle, put it on a shelf, use some, and reorder.',
    steps: [
      { path: '/', target: 'new', title: 'Add something new', body: 'New… adds a reagent, a product you made, or a reorder request. You need to be signed in as a lab member.' },
      { path: '/reagents/new', target: 'form-structure', title: 'Start from the structure or the name', body: 'Draw or paste the structure, or look the name up on PubChem: the formula, CAS and category fill in by themselves.' },
      { path: '/reagents/new', target: 'form-location', title: 'Where it lives', body: 'Choose the cabinet and shelf from the lists, or press “Pick on the map” and click the shelf.' },
      { path: '/reagents', target: 'items-list', title: 'Using some', body: 'On an item’s page, “Used some” takes an amount off. When it drops below the minimum, it shows on Home as running low.' },
      { path: '/reorder', target: 'nav/reorder', title: 'Reorder', body: 'Ask for more from an item’s page or here. Whoever orders marks it ordered, then arrived.' },
    ],
  },
]

const useTourState = create<{ tour: Tour | null; index: number }>()(() => ({ tour: null, index: 0 }))
export const startTour = (id: string) => useTourState.setState({ tour: TOURS.find((t) => t.id === id) ?? null, index: 0 })
const stopTour = () => useTourState.setState({ tour: null, index: 0 })

/** Where the target is on screen, or null when it isn't showing. Follows scrolling and resizing. */
function useTargetRect(target: string | undefined, key: string) {
  const [rect, setRect] = useState<DOMRect | null>(null)
  useLayoutEffect(() => {
    if (!target) return setRect(null)
    let frame = 0
    let tries = 0
    let scrolled = false
    const measure = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`)
      const r = el?.getBoundingClientRect()
      const visible = !!r && r.width > 0 && r.height > 0
      if (visible && !scrolled) {
        scrolled = true
        el!.scrollIntoView({ block: 'nearest', behavior: 'instant' as ScrollBehavior })
      }
      setRect((prev) => (visible ? (prev && prev.x === r!.x && prev.y === r!.y && prev.width === r!.width && prev.height === r!.height ? prev : r!) : null))
      // Keep looking while the page settles (a page that just opened, a list still loading); then follow the target.
      if (visible || ++tries < 120) frame = requestAnimationFrame(measure)
    }
    measure()
    return () => cancelAnimationFrame(frame)
  }, [target, key])
  return rect
}

export function TourHost() {
  const { tour, index } = useTourState()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const step = tour?.steps[index]

  useEffect(() => {
    if (step?.path && step.path !== pathname) navigate(step.path)
  }, [step, pathname, navigate])
  useEffect(() => {
    if (!tour) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stopTour()
      if (e.key === 'ArrowRight') next()
      if (e.key === 'ArrowLeft') back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const rect = useTargetRect(step?.target, `${tour?.id}-${index}`)
  if (!tour || !step) return null
  const last = index === tour.steps.length - 1
  const next = () => (last ? stopTour() : useTourState.setState({ index: index + 1 }))
  const back = () => index > 0 && useTourState.setState({ index: index - 1 })

  // The card goes beside the target (right of the sidebar, else below or above), clamped to the window.
  const W = Math.min(340, window.innerWidth - 24)
  const pad = 8
  let style: React.CSSProperties = { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
  if (rect) {
    const right = rect.right + 16
    if (right + W < window.innerWidth && rect.width < window.innerWidth / 3) style = { left: right, top: Math.max(12, Math.min(rect.top, window.innerHeight - 260)) }
    else if (rect.bottom + 230 < window.innerHeight) style = { left: Math.max(12, Math.min(rect.left, window.innerWidth - W - 12)), top: rect.bottom + 14 }
    else style = { left: Math.max(12, Math.min(rect.left, window.innerWidth - W - 12)), top: Math.max(12, rect.top - 230) }
  }

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {rect ? (
        <div
          aria-hidden
          className="pointer-events-none fixed rounded-lg ring-2 ring-brand-teal transition-all duration-200"
          style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: '0 0 0 9999px rgb(15 23 42 / 0.45)' }}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 bg-slate-900/45" />
      )}
      <div className="fixed rounded-xl border bg-popover p-4 text-popover-foreground shadow-xl" style={{ ...style, width: W }}>
        <div className="mb-1 flex items-start gap-2">
          <p className="text-[0.7rem] font-medium tracking-[0.1em] text-brand-crimson uppercase">
            {tour.title} · {index + 1} of {tour.steps.length}
          </p>
          <button type="button" onClick={stopTour} className="-mt-1 -mr-1 ml-auto rounded p-1 text-muted-foreground hover:text-foreground" aria-label="End the tour">
            <X className="size-4" />
          </button>
        </div>
        <h2 id="tour-title" className="font-heading text-lg leading-snug font-medium">
          {step.title}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
        <div className="mt-4 flex items-center gap-2">
          <div className="flex gap-1" aria-hidden>
            {tour.steps.map((_, i) => (
              <span key={i} className={`size-1.5 rounded-full ${i === index ? 'bg-brand-teal' : 'bg-muted-foreground/30'}`} />
            ))}
          </div>
          <div className="ml-auto flex gap-2">
            {index > 0 && (
              <Button variant="ghost" size="sm" onClick={back}>
                Back
              </Button>
            )}
            <Button size="sm" onClick={next} autoFocus>
              {last ? 'Done' : 'Next'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
