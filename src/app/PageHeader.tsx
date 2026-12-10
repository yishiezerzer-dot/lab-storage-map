import type { ReactNode } from 'react'

interface PageHeaderProps {
  title: ReactNode
  description?: ReactNode
  eyebrow?: ReactNode
  actions?: ReactNode
}

export function PageHeader({ title, description, eyebrow, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-end gap-4 pb-5">
      <div className="min-w-0 flex-1 basis-72">
        {eyebrow && <div className="mb-1 text-[0.72rem] font-medium tracking-[0.1em] text-brand-crimson uppercase">{eyebrow}</div>}
        <h1 className="text-[1.95rem] leading-tight font-medium text-foreground" dir="auto">
          {title}
        </h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
