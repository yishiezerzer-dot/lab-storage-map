import * as Comlink from 'comlink'
import type { Analysis } from './core'
import type { ChemApi } from './rdkit.worker'
import type { ConformerApi } from './conformer.worker'

let remote: Comlink.Remote<ChemApi> | null = null

/** The RDKit worker (created on first use, so pages without structures never load it). */
export function chem(): Comlink.Remote<ChemApi> {
  if (!remote) {
    const worker = new Worker(new URL('./rdkit.worker.ts', import.meta.url), { type: 'module', name: 'rdkit' })
    remote = Comlink.wrap<ChemApi>(worker)
  }
  return remote
}

let remote3d: Comlink.Remote<ConformerApi> | null = null

/** The 3D-shape worker (OpenChemLib; created on first use). */
export function chem3d(): Comlink.Remote<ConformerApi> {
  if (!remote3d) {
    const worker = new Worker(new URL('./conformer.worker.ts', import.meta.url), { type: 'module', name: 'conformer' })
    remote3d = Comlink.wrap<ConformerApi>(worker)
  }
  return remote3d
}

/** Pictures and facts are worked out in the browser, never stored: remembered here for this visit. */
const cache = new Map<string, Promise<Analysis | null>>()
export function analyzeCached(smiles: string): Promise<Analysis | null> {
  let p = cache.get(smiles)
  if (!p) {
    p = chem().analyze(smiles)
    cache.set(smiles, p)
  }
  return p
}
