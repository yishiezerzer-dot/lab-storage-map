import { useState } from 'react'
import { Globe, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { StructureImage } from '@/components/chem/StructureImage'
import { lookupPubChem, type PubChemHit } from '@/lib/pubchem'

/**
 * "Fill from PubChem": looks up the CAS number (or the name) and shows what it found before
 * anything is filled in, so a wrong match is easy to spot. (Taken from SugarShelf.)
 */
export function PubChemFill({ name, cas, onApply }: { name: string; cas: string; onApply: (hit: PubChemHit) => void }) {
  const [loading, setLoading] = useState(false)
  const [hit, setHit] = useState<PubChemHit | null>(null)

  const lookUp = async () => {
    const query = cas.trim() || name.trim()
    if (!query) return toast.error('Type a name or CAS number first, then look it up.')
    setLoading(true)
    try {
      const found = await lookupPubChem(query, AbortSignal.timeout(15000))
      if (!found) return toast.error(`PubChem doesn't know “${query}”. Try another name or the CAS number.`)
      setHit(found)
    } catch (e) {
      const unreachable = !navigator.onLine || e instanceof TypeError || (e as Error).name === 'TimeoutError'
      toast.error(unreachable ? 'Couldn’t reach PubChem. Check the internet connection and try again.' : `PubChem lookup failed: ${(e as Error).message}`)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={lookUp} disabled={loading}>
        {loading ? <Loader2 className="animate-spin" /> : <Globe />} Fill from PubChem
      </Button>
      <Dialog open={!!hit} onOpenChange={(o) => !o && setHit(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Is this the right compound?</DialogTitle>
            <DialogDescription>Found on PubChem. Fields you've already filled in are kept.</DialogDescription>
          </DialogHeader>
          {hit && <StructureImage smiles={hit.smiles} label={hit.title} className="h-36 w-full rounded-lg border" />}
          {hit && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Name</dt>
              <dd className="font-medium">{hit.title}</dd>
              <dt className="text-muted-foreground">CAS</dt>
              <dd className="font-mono">{hit.cas ?? '–'}</dd>
              <dt className="text-muted-foreground">Formula</dt>
              <dd>{hit.formula}</dd>
              <dt className="text-muted-foreground">MW</dt>
              <dd className="tabular">{Number.isFinite(hit.mw) ? hit.mw.toFixed(2) + ' g/mol' : '–'}</dd>
              {hit.synonyms.length > 0 && (
                <>
                  <dt className="text-muted-foreground">Also</dt>
                  <dd className="text-xs">{hit.synonyms.join('; ')}</dd>
                </>
              )}
              <dt className="text-muted-foreground">PubChem</dt>
              <dd className="text-xs">CID {hit.cid}</dd>
            </dl>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setHit(null)}>
              Not this one
            </Button>
            <Button
              onClick={() => {
                if (hit) onApply(hit)
                setHit(null)
              }}
            >
              Use these details
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
