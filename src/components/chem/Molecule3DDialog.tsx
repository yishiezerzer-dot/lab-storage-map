import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Box, Download, ImageDown, Loader2, RotateCcw } from 'lucide-react'
import { useTheme } from '@/app/theme'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { chem3d } from '@/lib/chem/chemClient'
import type { Conformer } from '@/lib/chem/conformer.worker'
import { download, safeName } from '@/lib/download'
import { cn } from '@/lib/utils'
import type { Style3D, Viewer3DHandle } from './Molecule3DViewer'

const Molecule3DViewer = lazy(() => import('./Molecule3DViewer'))

const STYLES: { value: Style3D; label: string }[] = [
  { value: 'BS', label: 'Ball & stick' },
  { value: 'LC', label: 'Sticks' },
  { value: 'VW', label: 'Space-filling' },
  { value: 'LN', label: 'Wire' },
]

/**
 * Rotatable 3D model of a structure (SMILES or molfile), worked out in the browser: likely shapes
 * are generated and relaxed with the MMFF94 force field. (From SugarShelf.)
 */
export function Molecule3DDialog({ open, onOpenChange, structure, name }: { open: boolean; onOpenChange: (o: boolean) => void; structure: string | null | undefined; name: string }) {
  const dark = useTheme((s) => s.theme === 'dark')
  const viewer = useRef<Viewer3DHandle>(null)
  const [result, setResult] = useState<Conformer | null>(null)
  const [state, setState] = useState<'idle' | 'working' | 'failed'>('idle')
  const [style, setStyle] = useState<Style3D>('BS')
  const [hydrogens, setHydrogens] = useState(true)
  const [labels, setLabels] = useState(false)
  const [spin, setSpin] = useState(false)

  useEffect(() => {
    if (!open || !structure) return
    let alive = true
    setResult(null)
    setState('working')
    chem3d()
      .conformer(structure)
      .then((r) => {
        if (!alive) return
        setResult(r)
        setState(r ? 'idle' : 'failed')
      })
      .catch(() => alive && setState('failed'))
    return () => {
      alive = false
    }
  }, [open, structure])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[88vh] w-[min(1100px,94vw)] max-w-none flex-col sm:max-w-none">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Box className="size-4 text-brand-teal" /> 3D view · {name}
          </DialogTitle>
          <DialogDescription>Drag to rotate, scroll to zoom. A low-energy shape relaxed with the MMFF94 force field, keeping the stereocentres.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div role="radiogroup" aria-label="Model style" className="inline-flex overflow-hidden rounded-md border">
            {STYLES.map((s) => (
              <button
                key={s.value}
                type="button"
                role="radio"
                aria-checked={style === s.value}
                onClick={() => setStyle(s.value)}
                className={cn('px-3 py-1.5 text-sm not-first:border-l', style === s.value ? 'bg-brand-teal text-white' : 'hover:bg-muted')}
              >
                {s.label}
              </button>
            ))}
          </div>
          {(
            [
              ['Hydrogens', hydrogens, setHydrogens],
              ['Atom labels', labels, setLabels],
              ['Spin', spin, setSpin],
            ] as const
          ).map(([label, value, set]) => (
            <label key={label} className="flex items-center gap-2 text-sm">
              <Switch checked={value} onCheckedChange={set} /> {label}
            </label>
          ))}
        </div>

        <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg border bg-white dark:bg-[#1c1f24]">
          {state === 'working' && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Working out the 3D shape…
            </div>
          )}
          {state === 'failed' && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-muted-foreground">
              Couldn’t build a 3D shape for this structure. Check the drawing for missing atoms or unusual valences.
            </div>
          )}
          {result && (
            <Suspense fallback={null}>
              <Molecule3DViewer ref={viewer} molfile={result.molfile} style={style} hydrogens={hydrogens} labels={labels} spin={spin} dark={dark} />
            </Suspense>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <p className="tabular mr-auto text-xs text-muted-foreground">
            {result &&
              (result.energy != null
                ? `Lowest of ${result.tried} shapes tried · MMFF94 energy ${result.energy.toFixed(1)} kcal/mol`
                : 'Generated shape (this structure has atoms the force field can’t relax)')}
          </p>
          <Button variant="ghost" size="sm" disabled={!result} onClick={() => viewer.current?.resetView()}>
            <RotateCcw /> Reset view
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!result}
            onClick={async () => {
              const url = viewer.current?.screenshot(1600, 1200)
              if (url) download(await (await fetch(url)).blob(), `${safeName(name)} 3D.png`)
            }}
          >
            <ImageDown /> Save picture
          </Button>
          <Button variant="outline" size="sm" disabled={!result} onClick={() => result && download(new Blob([result.molfile], { type: 'chemical/x-mdl-molfile' }), `${safeName(name)} 3D.mol`)}>
            <Download /> Save 3D file (.mol)
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** "3D view" button that opens the dialog for one structure. */
export function View3DButton({ structure, name }: { structure: string | null | undefined; name: string }) {
  const [open, setOpen] = useState(false)
  if (!structure) return null
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Box /> 3D view
      </Button>
      <Molecule3DDialog open={open} onOpenChange={setOpen} structure={structure} name={name} />
    </>
  )
}
