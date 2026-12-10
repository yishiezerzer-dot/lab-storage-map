import { useState } from 'react'
import { Link } from 'react-router'
import { FlaskRound, Hexagon, Map, ShoppingCart } from 'lucide-react'
import { PageHeader } from '@/app/PageHeader'
import { useStore } from '@/data/store'

const greeting = (h: number) => (h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening')

const ACTIONS = [
  { to: '/reagents/new', icon: FlaskRound, title: 'Add a reagent', text: 'A bottle the lab bought or was given', tone: 'text-brand-teal bg-brand-teal/10' },
  { to: '/products/new', icon: Hexagon, title: 'Add a product', text: 'Something you made, with its structure', tone: 'text-brand-crimson bg-brand-crimson/10' },
  { to: '/map', icon: Map, title: 'Find it on the map', text: 'Walk through the lab in 3D', tone: 'text-brand-orange bg-brand-orange/10' },
  { to: '/reorder?new=1', icon: ShoppingCart, title: 'We need more…', text: 'Add something to the reorder list', tone: 'text-brand-maroon bg-brand-maroon/10' },
]

export function HomePage() {
  const [today] = useState(() => new Date())
  const db = useStore((s) => s.db)
  const storage = db.units.filter((u) => !['bench', 'instrument', 'wall', 'other'].includes(u.type)).length

  return (
    <>
      <PageHeader
        eyebrow={today.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
        title={greeting(today.getHours())}
        description={`${db.items.length} items in ${storage} cabinets, fridges and drawers across ${db.rooms.filter((r) => !r.partOf).length} rooms.`}
      />
      <div className="brand-band mb-6" />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {ACTIONS.map((a) => (
          <Link
            key={a.to}
            to={a.to}
            className="group flex flex-col gap-2 rounded-xl border bg-card p-4 transition-colors hover:border-brand-teal/60"
          >
            <span className={`flex size-9 items-center justify-center rounded-lg ${a.tone}`}>
              <a.icon className="size-[1.1rem]" strokeWidth={1.75} />
            </span>
            <span className="font-heading font-medium">{a.title}</span>
            <span className="text-xs text-muted-foreground">{a.text}</span>
          </Link>
        ))}
      </div>
    </>
  )
}
