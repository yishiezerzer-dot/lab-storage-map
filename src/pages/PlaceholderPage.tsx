import { Construction } from 'lucide-react'
import { PageHeader } from '@/app/PageHeader'

/** Stand-in for a page that is still being built. */
export function PlaceholderPage({ title, eyebrow, step }: { title: string; eyebrow: string; step: string }) {
  return (
    <>
      <PageHeader eyebrow={eyebrow} title={title} />
      <div className="brand-band mb-6" />
      <div className="flex items-center gap-3 rounded-xl border border-dashed bg-card/80 p-6 text-sm text-muted-foreground">
        <Construction className="size-5 text-brand-orange" />
        This page is being built ({step} of the plan).
      </div>
    </>
  )
}
