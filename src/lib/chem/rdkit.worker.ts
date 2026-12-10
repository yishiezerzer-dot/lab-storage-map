/// <reference lib="webworker" />
// RDKit in a background worker: structure pictures, facts, categories and structure search.
import * as Comlink from 'comlink'
import initRDKitModule from '@rdkit/rdkit'
import wasmUrl from '@rdkit/rdkit/RDKit_minimal.wasm?url'
import type { Mol } from '@rdkit/rdkit'
import { analyze, qmol, fingerprint, flatSmiles, highlightSvg, parseMol, parseQuery, substructMatch, tanimoto, type CategoryRule, type RDKit } from './core'

export type SearchMode = 'substructure' | 'similarity' | 'exact'
export interface SearchHit {
  id: string
  score: number
  atoms?: number[]
}

let rdPromise: Promise<RDKit> | null = null
const rdkit = () => (rdPromise ??= initRDKitModule({ locateFile: () => wasmUrl }) as Promise<RDKit>)

interface Entry {
  smiles: string
  flat: string | null
  mol: Mol | null
  fp: Uint32Array | null
  fpc: Uint32Array | null
}
/** Parsed structures of the items, kept between searches; rebuilt only for changed items. */
const index = new Map<string, Entry>()

function sync(rd: RDKit, rows: { id: string; smiles: string }[]) {
  const keep = new Set<string>()
  for (const r of rows) {
    keep.add(r.id)
    if (index.get(r.id)?.smiles === r.smiles) continue
    index.get(r.id)?.mol?.delete()
    const mol = parseMol(rd, r.smiles)
    index.set(r.id, {
      smiles: r.smiles,
      flat: mol ? flatSmiles(rd, mol.get_smiles()) : null,
      mol,
      fp: mol ? fingerprint(mol) : null,
      fpc: mol ? fingerprint(mol, true) : null,
    })
  }
  for (const [id, e] of index) {
    if (keep.has(id)) continue
    e.mol?.delete()
    index.delete(id)
  }
}

const api = {
  async analyze(text: string, custom: CategoryRule[] = []) {
    return analyze(await rdkit(), text, custom)
  },
  /** Molblock for any readable input (used to load SMILES into the drawing editor). */
  async toMolblock(text: string) {
    const mol = parseMol(await rdkit(), text)
    if (!mol) return null
    try {
      return mol.get_molblock()
    } finally {
      mol.delete()
    }
  },
  async search(rows: { id: string; smiles: string }[], query: string, mode: SearchMode, useChirality: boolean, threshold = 0.5) {
    const rd = await rdkit()
    sync(rd, rows)
    const q = parseQuery(rd, query)
    if (!q) return { ok: false as const, hits: [] as SearchHit[] }
    const hits: SearchHit[] = []
    try {
      if (mode === 'substructure') {
        for (const [id, e] of index) {
          const atoms = e.mol && substructMatch(e.mol, q, useChirality)
          if (atoms) hits.push({ id, score: 1, atoms })
        }
      } else if (mode === 'exact') {
        const canon = q.get_smiles()
        const flat = useChirality ? null : flatSmiles(rd, canon)
        for (const [id, e] of index) {
          const same = useChirality ? e.mol?.get_smiles() === canon : flat != null && e.flat === flat
          if (same) hits.push({ id, score: 1 })
        }
      } else {
        const fp = fingerprint(q, useChirality)
        for (const [id, e] of index) {
          const t = useChirality ? e.fpc : e.fp
          const s = t ? tanimoto(fp, t) : 0
          if (s >= threshold) hits.push({ id, score: s })
        }
        hits.sort((a, b) => b.score - a.score)
      }
      return { ok: true as const, hits }
    } catch {
      // e.g. a similarity or exact search with a SMARTS query, which has no fingerprint or SMILES.
      return { ok: false as const, hits: [] as SearchHit[] }
    } finally {
      q.delete()
    }
  },
  /** Whether RDKit can read a SMARTS pattern (the lab's own categories in Settings). */
  async smartsOk(smarts: string) {
    return qmol(await rdkit(), smarts) !== null
  },
  async highlight(smiles: string, atoms: number[]) {
    return highlightSvg(await rdkit(), smiles, atoms)
  },
}

export type ChemApi = typeof api
Comlink.expose(api)
