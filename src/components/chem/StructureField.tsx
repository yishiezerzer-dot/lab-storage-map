import { lazy, Suspense, useRef, useState } from 'react'
import { ClipboardPaste, FileUp, Loader2, PenLine, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useStore } from '@/data/store'
import { chem } from '@/lib/chem/chemClient'
import type { Analysis } from '@/lib/chem/core'
import { StructureSvg, useAnalysis } from './StructureImage'

const KetcherEditor = lazy(() => import('./KetcherEditor'))

/** Large drawing window (Ketcher). */
export function StructureEditorDialog({ open, onOpenChange, initial, onUse, title = 'Draw the structure', useLabel }: { open: boolean; onOpenChange: (o: boolean) => void; initial?: string | null; onUse: (molblock: string) => void; title?: string; useLabel?: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[94vh] w-[96vw] max-w-none flex-col sm:max-w-none"
        onPointerDownOutside={(e) => e.preventDefault()}
        // Esc is the editor's "selection tool" key; it must not close the window and lose the drawing.
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Draw with the tools around the canvas, or paste from ChemDraw. Wedge and hash bonds set the stereochemistry.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1">
          {open && (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Loading the drawing tools…
                </div>
              }
            >
              <KetcherEditor
                initial={initial}
                useLabel={useLabel}
                onCancel={() => onOpenChange(false)}
                onUse={(m) => {
                  onUse(m)
                  onOpenChange(false)
                }}
              />
            </Suspense>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export interface StructureValue {
  smiles: string
  /** The drawing as drawn (keeps its layout); '' when the structure came from SMILES. */
  molfile: string
}

/**
 * Structure input for the item form: picture, formula and weight, with Draw, Paste (SMILES/MOL)
 * and Import file (.mol/.sdf/.cdxml). Reports the analysis so the form can suggest a category.
 */
export function StructureField({ value, onChange }: { value: StructureValue; onChange: (v: StructureValue, analysis: Analysis | null) => void }) {
  const [drawOpen, setDrawOpen] = useState(false)
  const [drawInitial, setDrawInitial] = useState<string | null>(null)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const { analysis, loading } = useAnalysis(value.smiles)

  const accept = async (text: string, fromDrawing: boolean) => {
    setBusy(true)
    try {
      const a = await chem().analyze(text, useStore.getState().settings.categories)
      if (!a) {
        toast.error('That doesn’t look like a structure. Try SMILES or MOL text.')
        return false
      }
      onChange({ smiles: a.smiles, molfile: fromDrawing || text.includes('\n') ? text : '' }, a)
      return true
    } catch (e) {
      toast.error('Could not read the structure: ' + (e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const openDraw = () => {
    setDrawInitial(value.molfile || value.smiles || null)
    setDrawOpen(true)
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <button
        type="button"
        onClick={openDraw}
        className="group relative h-40 w-full shrink-0 overflow-hidden rounded-lg border bg-background/60 transition-colors hover:border-brand-teal/60 sm:w-56"
        aria-label={value.smiles ? 'Edit the structure' : 'Draw the structure'}
      >
        {busy || loading ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : value.smiles ? (
          <StructureSvg svg={analysis?.svg} className="h-full w-full p-2" empty="unreadable structure" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-1 text-sm text-muted-foreground">
            <PenLine className="size-5" /> Click to draw
          </div>
        )}
      </button>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={openDraw}>
            <PenLine /> {value.smiles ? 'Edit drawing' : 'Draw'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setPasteText('')
              setPasteOpen(true)
            }}
          >
            <ClipboardPaste /> Paste SMILES / MOL
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <FileUp /> Import file
          </Button>
          {value.smiles && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ smiles: '', molfile: '' }, null)}>
              <X /> Remove
            </Button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept=".mol,.sdf,.cdxml,.smi,.txt"
            className="hidden"
            aria-label="Structure file"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              const text = await f.text()
              // ChemDraw CDXML goes through the editor so you can check it before saving.
              if (f.name.toLowerCase().endsWith('.cdxml')) {
                setDrawInitial(text)
                setDrawOpen(true)
              } else await accept(text, false)
            }}
          />
        </div>

        {value.smiles && analysis ? (
          <div className="flex flex-col gap-1.5 rounded-lg bg-muted/50 p-3 text-sm">
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              <span>
                <span className="text-muted-foreground">Formula </span>
                {analysis.formula}
              </span>
              <span className="tabular">
                <span className="text-muted-foreground">MW </span>
                {analysis.mw.toFixed(2)}
              </span>
            </div>
            <div className="truncate font-mono text-[0.7rem] text-muted-foreground" title={value.smiles}>
              {value.smiles}
            </div>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-muted-foreground">Optional. It makes structure search work and fills in the category by itself.</p>
        )}
      </div>

      <StructureEditorDialog open={drawOpen} onOpenChange={setDrawOpen} initial={drawInitial} onUse={(m) => void accept(m, true)} />

      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Paste a structure</DialogTitle>
            <DialogDescription>SMILES (one line) or MOL text. In ChemDraw: select the structure, then Edit → Copy As → SMILES or MOL Text.</DialogDescription>
          </DialogHeader>
          <Textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={8} className="font-mono text-xs" placeholder="e.g. NCC(=O)O" autoFocus aria-label="SMILES or MOL text" />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPasteOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!pasteText.trim() || busy}
              onClick={async () => {
                if (await accept(pasteText, false)) setPasteOpen(false)
              }}
            >
              Use structure
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
