// Small pieces shared by the item list, form and detail pages.
import type { ReactNode } from 'react'
import { CalendarX2, FlaskConical, Lock, TriangleAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { Item } from '@/data/types'
import { isExpired, isLow } from '@/lib/items'
import { cn } from '@/lib/utils'

const ALL = '__all'

/** A Select where '' means "any" (Radix does not allow an empty value). */
export function FilterSelect({
  label,
  value,
  onChange,
  anyLabel,
  options,
  className,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  anyLabel: string
  options: { value: string; label: string; depth?: number }[]
  className?: string
}) {
  const active = value !== ''
  return (
    <Select value={value || ALL} onValueChange={(v) => onChange(v === ALL ? '' : v)}>
      <SelectTrigger
        size="sm"
        aria-label={label}
        className={cn('max-w-56 min-w-0', active && 'border-brand-teal/60 bg-brand-teal/5 text-brand-teal', className)}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{anyLabel}</SelectItem>
        <SelectSeparator />
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className={o.depth ? 'pl-5' : o.depth === 0 ? 'font-medium' : ''}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Private / low stock / expired / example markers next to an item's name. */
export function ItemBadges({ item, today, className }: { item: Item; today: string; className?: string }) {
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-1', className)}>
      {item.private && (
        <Badge variant="outline" className="gap-1 border-brand-maroon/30 text-brand-maroon dark:text-brand-crimson">
          <Lock className="size-3" /> Private
        </Badge>
      )}
      {isLow(item) && (
        <Badge variant="outline" className="gap-1 border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          <TriangleAlert className="size-3" /> Low
        </Badge>
      )}
      {isExpired(item, today) && (
        <Badge variant="outline" className="gap-1 border-brand-crimson/40 text-brand-crimson">
          <CalendarX2 className="size-3" /> Expired
        </Badge>
      )}
      {item.isExample && (
        <Badge variant="outline" className="gap-1 text-muted-foreground">
          <FlaskConical className="size-3" /> Example
        </Badge>
      )}
    </span>
  )
}

/** A titled block inside a form or detail card. */
export function Section({ title, description, children, className, tour }: { title: string; description?: ReactNode; children: ReactNode; className?: string; tour?: string }) {
  return (
    <section data-tour={tour} className={cn('rounded-xl border bg-card p-4 md:p-5', className)}>
      <h2 className="font-heading text-[0.95rem] font-medium">{title}</h2>
      {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      <div className="mt-3.5">{children}</div>
    </section>
  )
}

/** Label + control, for the item form. */
export function FormField({ label, hint, children, className, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-xs font-medium text-foreground/80">
        {label}
      </label>
      {children}
      {hint && <p className="text-[0.7rem] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  )
}
