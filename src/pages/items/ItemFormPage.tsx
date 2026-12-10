import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Link2, Lock, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/app/PageHeader'
import { StructureField } from '@/components/chem/StructureField'
import { useAnalysis } from '@/components/chem/StructureImage'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { newId } from '@/data/ops'
import { useStore } from '@/data/store'
import { makeItem, type Item, type ItemKind, type ItemLink, type Snapshot } from '@/data/types'
import { categoryChoices, UNIT_CHOICES } from '@/lib/categories'
import { KIND_LABEL, splitList } from '@/lib/items'
import { setPhoto, usePhoto } from '@/lib/photos'
import { toNum } from '@/ui/fields'
import { LocationPicker } from './LocationPicker'
import { FormField, Section } from './parts'
import { PhotoField } from './PhotoField'
import { PubChemFill } from './PubChemFill'

/** /reagents/new, /reagents/:id/edit (and the same for products). */
export function ItemFormPage({ kind }: { kind: ItemKind }) {
  const { id } = useParams()
  const db = useStore((s) => s.db)
  const status = useStore((s) => s.status)
  const label = KIND_LABEL[kind]
  const item = id ? db.items.find((i) => i.id === id) : undefined

  if (id && !item) {
    return status === 'loading' ? (
      <p className="text-sm text-muted-foreground">Loading…</p>
    ) : (
      <NotFound path={label.path} what={label.one} />
    )
  }
  // A fresh form per item, so its fields start from that item.
  return <ItemForm key={item?.id ?? 'new'} kind={item?.kind ?? kind} item={item} db={db} />
}

export function NotFound({ path, what }: { path: string; what: string }) {
  return (
    <div className="rounded-xl border border-dashed p-10 text-center">
      <p className="font-heading text-lg font-medium">This {what} isn't here</p>
      <p className="mt-1 text-sm text-muted-foreground">It was deleted, or it is someone's private item.</p>
      <Button asChild variant="outline" className="mt-4">
        <Link to={path}>Back to the list</Link>
      </Button>
    </div>
  )
}

/** The fields the form edits. Who made it, when, its owner and version are kept by the data layer. */
const EDITABLE = [
  'kind', 'sectionId', 'name', 'synonyms', 'code', 'cas', 'pubchemCid', 'smiles', 'molfile', 'category', 'supplier', 'catalogNo', 'lot',
  'purity', 'hazard', 'containerSize', 'quantity', 'unit', 'minQuantity', 'receivedAt', 'openedAt', 'expiresAt', 'private',
  'tags', 'project', 'notes', 'links',
] as const satisfies readonly (keyof Item)[]

type Draft = Omit<Item, 'quantity' | 'minQuantity' | 'synonyms' | 'tags'> & {
  quantity: string
  minQuantity: string
  synonyms: string
  tags: string
}

const toDraft = (i: Item): Draft => ({
  ...i,
  quantity: String(i.quantity),
  minQuantity: i.minQuantity ? String(i.minQuantity) : '',
  synonyms: i.synonyms.join('; '),
  tags: i.tags.join(', '),
})

function ItemForm({ kind, item, db }: { kind: ItemKind; item?: Item; db: Snapshot }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const user = useStore((s) => s.user)
  const mutate = useStore((s) => s.mutate)
  const label = KIND_LABEL[kind]
  const [busy, setBusy] = useState(false)
  const [d, setD] = useState<Draft>(() =>
    toDraft(
      item ??
        makeItem({
          id: newId('item'),
          kind,
          // Products start private: only their maker sees them until shared with the lab.
          private: kind === 'product',
          name: params.get('name') ?? '',
          sectionId: db.sections.some((s) => s.id === params.get('section')) ? params.get('section')! : '',
          quantity: 1,
          unit: kind === 'reagent' ? 'bottles' : 'mg',
        }),
    ),
  )
  // The photo: undefined = unchanged, a data URL = new, null = removed.
  const { photo: savedPhoto } = usePhoto(item?.id)
  const [photo, setPhotoDraft] = useState<string | null | undefined>(undefined)
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setD((cur) => ({ ...cur, [key]: value }))
  const text = (key: keyof Draft) => ({ value: String(d[key] ?? ''), onChange: (e: { target: { value: string } }) => set(key, e.target.value as never) })

  // Only an item's owner can make it private (it then moves into their private space).
  const someoneElses = !!item && !!item.owner && item.owner !== user?.uid
  const categories = categoryChoices(db.items.map((i) => i.category))

  // The categories the structure fits. The first fills an empty category by itself; the others are offered.
  const { analysis } = useAnalysis(d.smiles)
  const detected = d.smiles ? (analysis?.categories ?? []) : []
  useEffect(() => {
    const first = analysis?.categories[0]
    if (first) setD((cur) => (cur.category.trim() ? cur : { ...cur, category: first }))
  }, [analysis])

  const save = async () => {
    if (!d.name.trim()) return
    const values: Partial<Item> = {
      ...Object.fromEntries(EDITABLE.map((k) => [k, d[k]])),
      name: d.name.trim(),
      synonyms: splitList(d.synonyms, ';'),
      tags: splitList(d.tags, ','),
      quantity: Math.max(0, toNum(d.quantity, 0)),
      minQuantity: Math.max(0, toNum(d.minQuantity, 0)),
      links: d.links.map((l) => ({ label: l.label.trim(), url: l.url.trim() })).filter((l) => l.url),
    }
    for (const k of ['code', 'cas', 'category', 'supplier', 'catalogNo', 'lot', 'purity', 'hazard', 'containerSize', 'unit', 'project', 'notes', 'smiles', 'pubchemCid'] as const) {
      values[k] = String(values[k] ?? '').trim()
    }
    setBusy(true)
    const ok = await mutate({ type: 'upsert', entity: 'items', record: { id: d.id, ...(item ? { version: item.version } : {}), ...values } })
    setBusy(false)
    if (!ok) return
    // The photo follows the item: saved after it, and private exactly when the item is.
    const keep = photo !== undefined ? photo : item && item.private !== d.private ? savedPhoto : undefined
    if (keep !== undefined && (keep || savedPhoto)) {
      await setPhoto({ id: d.id, private: d.private, owner: item?.owner || user?.uid || '' }, keep).catch((e: Error) =>
        toast.error(`The ${label.one} was saved, but its photo wasn't: ${e.message}`),
      )
    }
    navigate(`${label.path}/${d.id}`, { replace: true })
  }

  const setLink = (i: number, patch: Partial<ItemLink>) => set('links', d.links.map((l, j) => (j === i ? { ...l, ...patch } : l)))

  return (
    <form
      className="mx-auto max-w-3xl"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <PageHeader help="adding-items" eyebrow={item ? `Edit ${label.one}` : `New ${label.one}`} title={d.name.trim() || (item ? 'Unnamed' : `Add a ${label.one}`)} />

      <div className="grid grid-cols-1 gap-4">
        <Section title="What it is" tour="form-structure">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <FormField label="Name" htmlFor="f-name" className="sm:col-span-2">
              <Input id="f-name" autoFocus={!item} required placeholder={kind === 'reagent' ? 'e.g. Glycine' : 'e.g. Gly-Gly, batch 3'} dir="auto" {...text('name')} />
            </FormField>
            <FormField label="CAS number" htmlFor="f-cas" hint="PubChem fills in the rest from the CAS number or the name.">
              <div className="flex gap-2">
                <Input id="f-cas" placeholder="56-40-6" className="font-mono" {...text('cas')} />
                <PubChemFill
                  name={d.name}
                  cas={d.cas}
                  onApply={(hit) =>
                    setD((cur) => ({
                      ...cur,
                      name: cur.name.trim() || hit.title,
                      cas: cur.cas.trim() || hit.cas || '',
                      smiles: cur.smiles.trim() || hit.smiles,
                      pubchemCid: String(hit.cid),
                      synonyms: cur.synonyms.trim() || hit.synonyms.join('; '),
                    }))
                  }
                />
              </div>
            </FormField>
            <FormField label="Other names" htmlFor="f-synonyms" hint="Separate with ;  Search finds these too.">
              <Input id="f-synonyms" placeholder="Aminoacetic acid; Gly" dir="auto" {...text('synonyms')} />
            </FormField>
            <FormField label="Code on the label" htmlFor="f-code">
              <Input id="f-code" placeholder="e.g. AA-012" {...text('code')} />
            </FormField>
            <FormField label="Structure" className="sm:col-span-2">
              <StructureField value={{ smiles: d.smiles, molfile: d.molfile }} onChange={(v) => setD((cur) => ({ ...cur, ...v }))} />
            </FormField>
            <FormField label="Category" htmlFor="f-category" hint={
                detected.length > 0 ? (
                  <span className="flex flex-wrap items-center gap-1">
                    Fits:
                    {detected.map((c) => (
                      <button key={c} type="button" onClick={() => set('category', c)} className={c === d.category ? 'rounded-full bg-brand-teal/10 px-2 py-0.5 text-brand-teal' : 'rounded-full border px-2 py-0.5 hover:border-brand-teal/60'}>
                        {c}
                      </button>
                    ))}
                  </span>
                ) : (
                  'Pick one or type your own. Filled in by itself from the structure.'
                )
              }>
              <Input id="f-category" list="category-choices" placeholder="e.g. Amino acid" {...text('category')} />
              <datalist id="category-choices">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </FormField>
          </div>
          <FormField label="Photo" hint="The bottle or its label, to spot it on the shelf. Made small before it is saved." className="mt-3.5">
            <PhotoField value={photo === undefined ? savedPhoto : photo} onChange={setPhotoDraft} />
          </FormField>
        </Section>

        <Section title="How much, and where" tour="form-location">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <FormField label="Amount" htmlFor="f-qty">
              <Input id="f-qty" inputMode="decimal" className="tabular" {...text('quantity')} />
            </FormField>
            <FormField label="Unit" htmlFor="f-unit">
              <Input id="f-unit" list="unit-choices" placeholder="g, mL, bottles…" {...text('unit')} />
              <datalist id="unit-choices">
                {UNIT_CHOICES.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </FormField>
            <FormField label="Warn when below" htmlFor="f-min" hint="Shows as low stock. Empty = no warning.">
              <Input id="f-min" inputMode="decimal" className="tabular" placeholder="–" {...text('minQuantity')} />
            </FormField>
            <FormField label="Location" className="sm:col-span-3">
              <LocationPicker db={db} sectionId={d.sectionId} onChange={(s) => set('sectionId', s)} />
            </FormField>
          </div>
        </Section>

        <Section title={kind === 'reagent' ? 'Supplier and safety' : 'Details and safety'}>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            {kind === 'reagent' && (
              <>
                <FormField label="Supplier" htmlFor="f-supplier">
                  <Input id="f-supplier" placeholder="e.g. Sigma-Aldrich" {...text('supplier')} />
                </FormField>
                <FormField label="Catalog no." htmlFor="f-catalog">
                  <Input id="f-catalog" {...text('catalogNo')} />
                </FormField>
              </>
            )}
            <FormField label={kind === 'reagent' ? 'Lot' : 'Batch'} htmlFor="f-lot">
              <Input id="f-lot" {...text('lot')} />
            </FormField>
            <FormField label="Purity" htmlFor="f-purity">
              <Input id="f-purity" placeholder="≥99%" {...text('purity')} />
            </FormField>
            <FormField label="Hazard" htmlFor="f-hazard">
              <Input id="f-hazard" placeholder="e.g. Flammable, H225" {...text('hazard')} />
            </FormField>
            <FormField label="Container size" htmlFor="f-container">
              <Input id="f-container" placeholder="e.g. 100 g" {...text('containerSize')} />
            </FormField>
            <FormField label={kind === 'reagent' ? 'Received' : 'Made on'} htmlFor="f-received">
              <Input id="f-received" type="date" {...text('receivedAt')} />
            </FormField>
            <FormField label="Opened" htmlFor="f-opened" hint="Set by itself the first time someone uses some.">
              <Input id="f-opened" type="date" {...text('openedAt')} />
            </FormField>
            <FormField label="Expires" htmlFor="f-expires">
              <Input id="f-expires" type="date" {...text('expiresAt')} />
            </FormField>
          </div>
        </Section>

        <Section title="Sharing and notes">
          <div className="grid gap-3.5">
            <label className="flex items-start gap-3 rounded-lg border p-3">
              <Switch checked={d.private} onCheckedChange={(v) => set('private', v)} disabled={someoneElses} aria-label="Private" className="mt-0.5" />
              <span className="grid gap-0.5 text-sm">
                <span className="flex items-center gap-1.5 font-medium">
                  <Lock className="size-3.5" /> Private
                </span>
                <span className="text-xs text-muted-foreground">
                  {someoneElses
                    ? `Only ${item?.ownerName || 'its owner'} can make this private.`
                    : d.private
                      ? 'Only you see it: in lists, search, the dashboard and on the map.'
                      : 'A lab item: everyone sees it, and every member can change it.'}
                </span>
              </span>
            </label>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <FormField label="Project" htmlFor="f-project">
                <Input id="f-project" list="project-choices" {...text('project')} />
                <datalist id="project-choices">
                  {[...new Set(db.items.map((i) => i.project).filter(Boolean))].map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </FormField>
              <FormField label="Tags" htmlFor="f-tags" hint="Separate with commas.">
                <Input id="f-tags" placeholder="e.g. dry, light-sensitive" {...text('tags')} />
              </FormField>
            </div>
            <FormField label="Notes" htmlFor="f-notes">
              <Textarea id="f-notes" rows={3} dir="auto" {...text('notes')} />
            </FormField>
            <FormField label="Links" hint="Google Drive spectra, safety data sheets, the order…">
              <div className="grid gap-2">
                {d.links.map((l, i) => (
                  <div key={i} className="flex gap-2">
                    <Input aria-label={`Link ${i + 1} name`} placeholder="Name, e.g. NMR" value={l.label} onChange={(e) => setLink(i, { label: e.target.value })} className="w-40 shrink-0" />
                    <Input aria-label={`Link ${i + 1} address`} type="url" placeholder="https://drive.google.com/…" value={l.url} onChange={(e) => setLink(i, { url: e.target.value })} />
                    <Button type="button" variant="ghost" size="icon" aria-label={`Remove link ${i + 1}`} onClick={() => set('links', d.links.filter((_, j) => j !== i))}>
                      <Trash2 className="text-muted-foreground" />
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => set('links', [...d.links, { label: '', url: '' }])}>
                  {d.links.length ? <Plus /> : <Link2 />} Add a link
                </Button>
              </div>
            </FormField>
          </div>
        </Section>
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex items-center justify-end gap-2 border-t bg-background/90 px-4 py-3 backdrop-blur md:mx-0 md:rounded-xl md:border">
        <Button type="button" variant="ghost" onClick={() => navigate(item ? `${label.path}/${item.id}` : label.path)}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !d.name.trim()}>
          {busy ? 'Saving…' : item ? 'Save changes' : `Add ${label.one}`}
        </Button>
      </div>
    </form>
  )
}
