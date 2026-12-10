import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { CircleHelp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ARTICLES } from '@/pages/help/articles'

interface PageHeaderProps {
  title: ReactNode
  description?: ReactNode
  eyebrow?: ReactNode
  actions?: ReactNode
  /** A help article's slug: shows a ? button that opens it. */
  help?: string
}

export function PageHeader({ title, description, eyebrow, actions, help }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-end gap-4 pb-5">
      <div className="min-w-0 flex-1 basis-60">
        {eyebrow && <div className="mb-1 text-[0.72rem] font-medium tracking-[0.1em] text-brand-crimson uppercase">{eyebrow}</div>}
        <h1 className="text-[1.95rem] leading-tight font-medium text-foreground" dir="auto">
          {title}
        </h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {(actions || help) && (
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          {help && (
            <Button asChild variant="ghost" size="icon" className="text-muted-foreground" title={`Help: ${ARTICLES.find((a) => a.slug === help)?.title ?? "help"}`}>
              <Link to={`/help/${help}`} aria-label={`Help: ${ARTICLES.find((a) => a.slug === help)?.title ?? "help"}`}>
                <CircleHelp />
              </Link>
            </Button>
          )}
        </div>
      )}
    </header>
  )
}
