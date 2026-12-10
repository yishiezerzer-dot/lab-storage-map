// The built-in categories, the lab's own (a name + a SMARTS pattern), and a box to test them on a structure.
import { useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { StructureSvg } from '@/components/chem/StructureImage'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { backend } from '@/data/backend'
import { settingsProblem } from '@/data/permissions'
import { useStore } from '@/data/store'
import type { CustomCategory } from '@/data/types'
import { BUILTIN_CATEGORIES } from '@/lib/categories'
import { chem } from '@/lib/chem/chemClient'
import type { Analysis } from '@/lib/chem/core'

export function CategoriesCard() {
  const settings = useStore((s) => s.settings)
  const user = useStore((s) => s.user)
  const role = useStore((s) => s.role)
  const isAdmin = role === 'admin'
  const [draft, setDraft] = useState<CustomCategory[]>(settings.categories)
  const [busy, setBusy] = useState(false)
  // Someone else saved: show their version.
  useEffect(() => setDraft(settings.categories), [settings.categories])

  const valid = useSmartsCheck(draft.map((c) => c.smarts))
  const changed = JSON.stringify(draft) !== JSON.stringify(settings.categories)
  const set = (i: number, patch: Partial<CustomCategory>) => setDraft((d) => d.map((c, j) => (j === i ? { ...c, ...patch } : c)))

  const save = async () => {
    if (!user) return
    const next = { ...settings, categories: draft.map((c) => ({ name: c.name.trim(), smarts: c.smarts.trim() })) }
    const problem = settingsProblem(role, next, BUILTIN_CATEGORIES) ?? (valid.includes(false) ? 'A SMARTS pattern can’t be read. Fix the one marked in red.' : null)
    if (problem) return void toast.error(problem)
    setBusy(true)
    try {
      await backend.saveSettings(next, user, role)
      toast.success('Categories saved.')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading font-medium">Categories</CardTitle>
        <CardDescription>
          An item’s category is filled in from its structure. The lab’s own categories are checked first, in this order; an item fits one when its structure contains the SMARTS pattern.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">Built in</p>
          <div className="flex flex-wrap gap-1.5">
            {BUILTIN_CATEGORIES.map((c) => (
              <Badge key={c} variant="outline">
                {c}
              </Badge>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">The lab’s own</p>
          {draft.length === 0 && <p className="mb-2 text-sm text-muted-foreground">None yet.{isAdmin ? ' Add one below, e.g. Thiol with [SX2H].' : ''}</p>}
          <ul className="grid gap-2">
            {draft.map((c, i) => (
              <li key={i} className="grid grid-cols-[1fr_auto] items-center gap-2 sm:grid-cols-[minmax(0,14rem)_1fr_auto]">
                <Input value={c.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Name, e.g. Thiol" aria-label="Category name" disabled={!isAdmin} />
                <div className="relative col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">
                  <Input value={c.smarts} onChange={(e) => set(i, { smarts: e.target.value })} placeholder="SMARTS, e.g. [SX2H]" className="pr-8 font-mono text-xs" aria-label={`SMARTS pattern for ${c.name || 'this category'}`} disabled={!isAdmin} />
                  {c.smarts.trim() && valid[i] !== undefined && (
                    <span className="absolute top-1/2 right-2.5 -translate-y-1/2" title={valid[i] ? 'RDKit can read this pattern' : 'RDKit can’t read this pattern'}>
                      {valid[i] ? <CircleCheck className="size-4 text-brand-teal" /> : <CircleAlert className="size-4 text-brand-crimson" />}
                    </span>
                  )}
                </div>
                {isAdmin && (
                  <Button variant="ghost" size="icon" aria-label={`Remove ${c.name || 'this category'}`} onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}>
                    <Trash2 />
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {isAdmin ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setDraft((d) => [...d, { name: '', smarts: '' }])}>
                <Plus /> Add a category
              </Button>
              <Button size="sm" disabled={!changed || busy} onClick={() => void save()}>
                Save categories
              </Button>
              {changed && (
                <Button variant="ghost" size="sm" onClick={() => setDraft(settings.categories)}>
                  Undo changes
                </Button>
              )}
            </div>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">Only admins can change the lab’s categories.</p>
          )}
        </div>

        <TestBox categories={draft} />
      </CardContent>
    </Card>
  )
}

/** For each pattern: true = RDKit reads it, false = it doesn't, undefined = not checked yet. */
function useSmartsCheck(patterns: string[]) {
  const [result, setResult] = useState<{ key: string; ok: boolean[] } | null>(null)
  const key = JSON.stringify(patterns)
  useEffect(() => {
    let alive = true
    const t = setTimeout(async () => {
      const ok = await Promise.all(patterns.map((p) => (p.trim() ? chem().smartsOk(p.trim()).catch(() => false) : Promise.resolve(true))))
      if (alive) setResult({ key, ok })
    }, 300)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return result?.key === key ? result.ok : []
}

/** "Test it": type a structure, see which categories it gets with the categories above (unsaved ones too). */
function TestBox({ categories }: { categories: CustomCategory[] }) {
  const [smiles, setSmiles] = useState('')
  const [result, setResult] = useState<Analysis | null | undefined>(undefined)
  const custom = categories.filter((c) => c.name.trim() && c.smarts.trim())
  const key = JSON.stringify([smiles, custom])
  useEffect(() => {
    if (!smiles.trim()) return setResult(undefined)
    let alive = true
    const t = setTimeout(() => {
      chem()
        .analyze(smiles.trim(), custom)
        .then((a) => alive && setResult(a), () => alive && setResult(null))
    }, 300)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const own = new Set(custom.map((c) => c.name.trim()))

  return (
    <div className="rounded-lg border bg-muted/30 p-3">
      <label htmlFor="cat-test" className="text-sm font-medium">
        Test it
      </label>
      <p className="mb-2 text-xs text-muted-foreground">Paste a SMILES to see which categories it would get.</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex-1">
          <Input id="cat-test" value={smiles} onChange={(e) => setSmiles(e.target.value)} placeholder="e.g. OCCS or NCC(=O)O" className="font-mono text-xs" />
          <div className="mt-2 min-h-6 text-sm" aria-live="polite">
            {result === null && <span className="text-brand-crimson">That isn’t a structure RDKit can read.</span>}
            {result && result.categories.length === 0 && <span className="text-muted-foreground">No category fits.</span>}
            {result && result.categories.length > 0 && (
              <span className="flex flex-wrap items-center gap-1.5">
                Fits:
                {result.categories.map((c, i) => (
                  <Badge key={c} variant={i === 0 ? 'default' : 'outline'} className={i === 0 ? 'bg-brand-teal' : ''}>
                    {c}
                    {own.has(c) && <span className="opacity-70"> · the lab’s</span>}
                  </Badge>
                ))}
              </span>
            )}
            {result && result.categories.length > 0 && <p className="mt-1 text-xs text-muted-foreground">The first one is filled in by itself; the others are offered.</p>}
          </div>
        </div>
        {result && <StructureSvg svg={result.svg} className="h-24 w-full rounded-md border sm:w-36" label="Test structure" />}
      </div>
    </div>
  )
}
