import { cn } from '@/lib/utils'

// The Chemical Evolution Lab mark: a zig-zag column of triangles running from maroon to amber,
// redrawn from the lab website's logo.
const FACETS: [string, string][] = [
  ['4,1 18,1 11,8', '#801424'],
  ['18,1 18,15 11,8', '#a3173a'],
  ['11,8 18,15 4,15', '#da1e48'],
  ['4,15 18,15 11,22', '#e8577a'],
  ['4,15 11,22 4,29', '#f37029'],
  ['11,22 18,29 4,29', '#f58a2a'],
  ['4,29 18,29 11,36', '#f6a21b'],
]

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 22 37" className={cn('shrink-0', className)} aria-hidden>
      {FACETS.map(([points, fill]) => (
        <polygon key={points} points={points} fill={fill} stroke="white" strokeWidth={0.5} strokeLinejoin="round" />
      ))}
    </svg>
  )
}

/** Mark + "Chemical Evolution Lab" in the website's teal, with what this app is underneath. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark className={compact ? 'h-8' : 'h-11'} />
      <div className="leading-[1.05]">
        <div className="font-heading text-[1.02rem] font-medium tracking-tight text-brand-teal">Chemical Evolution Lab</div>
        <div className="mt-0.5 text-[0.66rem] font-medium tracking-[0.14em] text-brand-crimson uppercase">Storage</div>
      </div>
    </div>
  )
}
