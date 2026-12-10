// One line of the change feed: "Dana used some Glycine · 2 g", used on Home and the Activity page.
import { Link } from 'react-router'
import { Lock } from 'lucide-react'
import type { ActivityEntry, Item } from '@/data/types'
import { ago, KIND_LABEL } from '@/lib/items'

export const itemPath = (i: Item) => `${KIND_LABEL[i.kind].path}/${i.id}`

export const VERB: Record<ActivityEntry['action'], string> = {
  create: 'added',
  update: 'edited',
  move: 'moved',
  use: 'used some',
  adjust: 'changed the amount of',
  delete: 'deleted',
  loadStarter: 'loaded',
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/** `time`: "3 hours ago" (Home) or the time of day (Activity, where lines are grouped by day). */
export function ChangeLine({ entry: a, item, time = 'ago' }: { entry: ActivityEntry; item?: Item; time?: 'ago' | 'clock' }) {
  return (
    <li className="flex items-baseline gap-3 rounded-md px-2 py-1.5 text-sm">
      <p className="min-w-0 flex-1">
        <span className="font-medium">{a.who || 'Someone'}</span> {VERB[a.action]}{' '}
        {item ? (
          <Link to={itemPath(item)} className="font-medium text-brand-teal hover:underline" dir="auto">
            {a.name}
          </Link>
        ) : (
          <span className="font-medium" dir="auto">
            {a.name}
          </span>
        )}
        {a.details && <span className="text-muted-foreground"> · {a.details}</span>}
        {a.private && (
          <span className="ml-1.5 inline-flex items-center gap-0.5 align-middle text-xs text-muted-foreground" title="A private item: only you see this">
            <Lock className="size-3" /> private
          </span>
        )}
      </p>
      <time dateTime={a.at} title={new Date(a.at).toLocaleString()} className="tabular shrink-0 text-xs text-muted-foreground">
        {time === 'clock' ? clock(a.at) : ago(a.at)}
      </time>
    </li>
  )
}
