import { useEffect, useState } from 'react'
import { analyzeCached } from '@/lib/chem/chemClient'
import { useStore } from '@/data/store'
import type { Analysis } from '@/lib/chem/core'
import { cn } from '@/lib/utils'

/** Facts about a structure, worked out in the RDKit worker (null while working or when unreadable). */
export function useAnalysis(smiles: string | null | undefined) {
  const [result, setResult] = useState<{ smiles: string; analysis: Analysis | null } | null>(null)
  const custom = useStore((s) => s.settings.categories)
  useEffect(() => {
    if (!smiles) return
    let alive = true
    analyzeCached(smiles, custom)
      .then((analysis) => alive && setResult({ smiles, analysis }))
      .catch(() => alive && setResult({ smiles, analysis: null }))
    return () => {
      alive = false
    }
  }, [smiles, custom])
  const current = result && result.smiles === smiles ? result : null
  return { analysis: current?.analysis ?? null, loading: !!smiles && !current }
}

/** An SVG drawing (from RDKit). Without one it shows a quiet placeholder so rows keep their rhythm. */
export function StructureSvg({ svg, className, label, empty = 'no structure' }: { svg: string | null | undefined; className?: string; label?: string; empty?: string }) {
  if (!svg) {
    return <div className={cn('flex items-center justify-center rounded-md border border-dashed bg-muted/40 text-[0.65rem] text-muted-foreground', className)}>{empty}</div>
  }
  return (
    <div
      role="img"
      aria-label={label ?? 'Chemical structure'}
      className={cn('structure-svg flex items-center justify-center overflow-hidden [&>svg]:h-full [&>svg]:w-full', className)}
      // The class keeps parent "[&_svg]:size-4" rules (menus, buttons) from shrinking the drawing.
      dangerouslySetInnerHTML={{ __html: svg.replace('<svg', '<svg class="size-full"') }}
    />
  )
}

/** The drawing of a SMILES string. */
export function StructureImage({ smiles, className, label }: { smiles: string | null | undefined; className?: string; label?: string }) {
  const { analysis, loading } = useAnalysis(smiles)
  if (loading) return <div className={cn('animate-pulse rounded-md bg-muted/60', className)} aria-busy />
  return <StructureSvg svg={analysis?.svg} className={className} label={label} empty={smiles ? 'unreadable structure' : 'no structure'} />
}
