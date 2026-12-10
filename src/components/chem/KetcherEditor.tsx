// The Ketcher drawing canvas (from SugarShelf). Loaded lazily: it is large.
import { useEffect, useRef, useState } from 'react'
import { Editor } from 'ketcher-react'
import { StandaloneStructServiceProvider } from 'ketcher-standalone'
import type { Ketcher } from 'ketcher-core'
import 'ketcher-react/dist/index.css'
import { Box, ChevronDown, ClipboardCopy, FileDown } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { download } from '@/lib/download'
import { Molecule3DDialog } from './Molecule3DDialog'

// One provider for the app: Indigo runs as WebAssembly in a worker, in the browser.
const provider = new StandaloneStructServiceProvider()

/** Toolbar buttons replaced by the app's own (3D view) or not useful here. */
const HIDDEN_BUTTONS = { miew: { hidden: true }, help: { hidden: true }, about: { hidden: true }, fullscreen: { hidden: true } }

/** `initial` may be MOL, SMILES or ChemDraw CDXML text. */
export default function KetcherEditor({ initial, onUse, onCancel, useLabel = 'Use this structure' }: { initial?: string | null; onUse: (molblock: string) => void; onCancel: () => void; useLabel?: string }) {
  const ketcher = useRef<Ketcher | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [view3d, setView3d] = useState<string | null>(null)

  const currentMol = async (): Promise<string | null> => {
    const k = ketcher.current
    if (!k) return null
    const mol = await k.getMolfile('v2000')
    // An empty canvas still gives a molfile header; check for atoms.
    return /^\s*0\s+0/m.test(mol.split('\n')[3] ?? '') ? null : mol
  }

  const use = async () => {
    if (!ketcher.current || busy) return
    setBusy(true)
    try {
      onUse(await ketcher.current.getMolfile('v2000'))
    } catch (e) {
      setError(`Could not read the drawing: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }
  const useRefFn = useRef(use)
  useRefFn.current = use

  // Ctrl/Cmd+Enter uses the drawing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        e.stopPropagation()
        void useRefFn.current()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const copy = async (what: 'smiles' | 'mol') => {
    const k = ketcher.current
    if (!k || !(await currentMol())) return void toast.error('Draw a structure first.')
    try {
      await navigator.clipboard.writeText(what === 'smiles' ? await k.getSmiles() : await k.getMolfile('v2000'))
      toast.success(what === 'smiles' ? 'SMILES copied. In ChemDraw: Edit → Paste Special → SMILES.' : 'MOL text copied. In ChemDraw: Edit → Paste Special → MOL Text.')
    } catch (e) {
      toast.error(`Couldn't copy: ${String(e)}`)
    }
  }

  const saveCdxml = async () => {
    const k = ketcher.current
    if (!k || !(await currentMol())) return void toast.error('Draw a structure first.')
    try {
      download(new Blob([await k.getCDXml()], { type: 'chemical/x-cdxml' }), 'structure.cdxml')
    } catch (e) {
      toast.error(`Couldn't save the ChemDraw file: ${String(e)}`)
    }
  }

  return (
    <div className="flex h-full flex-col">
      {/* Ketcher is always on a white "paper" panel, also in dark mode. */}
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg border bg-white">
        <Editor
          staticResourcesUrl={import.meta.env.BASE_URL}
          structServiceProvider={provider as never}
          disableMacromoleculesEditor
          buttons={HIDDEN_BUTTONS}
          errorHandler={(msg: string) => setError(msg)}
          onInit={(k: Ketcher) => {
            ketcher.current = k
            if (initial) k.setMolecule(initial).catch((e: unknown) => setError(`Could not open this structure: ${String(e)}`))
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-3">
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            const mol = await currentMol()
            if (mol) setView3d(mol)
            else toast.error('Draw a structure first.')
          }}
        >
          <Box /> 3D view
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm">
              <ClipboardCopy /> Copy for ChemDraw <ChevronDown className="opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Paste in ChemDraw with Edit → Paste Special</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => void copy('smiles')}>
              <ClipboardCopy /> Copy SMILES
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void copy('mol')}>
              <ClipboardCopy /> Copy MOL text
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void saveCdxml()}>
              <FileDown /> Save ChemDraw file (.cdxml)
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <p className="min-w-0 flex-1 truncate px-1 text-xs text-muted-foreground" title={error ?? undefined}>
          {error ?? 'Tip: point at an atom and press O or N to change it. Paste from ChemDraw with Ctrl+V.'}
        </p>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={busy} onClick={() => void use()} title="Ctrl+Enter">
          {useLabel}
        </Button>
      </div>
      <Molecule3DDialog open={view3d != null} onOpenChange={(o) => !o && setView3d(null)} structure={view3d} name="your drawing" />
    </div>
  )
}
