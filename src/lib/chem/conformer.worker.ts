/// <reference lib="webworker" />
import * as Comlink from 'comlink'
import * as OCL from 'openchemlib'
// The package's export map hides this file, so it is imported by path.
import resourcesUrl from '../../../node_modules/openchemlib/dist/resources.json?url'

export interface Conformer {
  /** V2000 molfile with 3D coordinates and explicit hydrogens. */
  molfile: string
  /** MMFF94s+ energy in kcal/mol, or null when the force field couldn't be used. */
  energy: number | null
  /** How many candidate shapes were tried. */
  tried: number
}

let ready: Promise<void> | null = null
const init = () => (ready ??= OCL.Resources.registerFromUrl(resourcesUrl))

/** Stop ranking more candidate shapes after this long (at least one is always ranked). */
const TIME_BUDGET_MS = 1500
const MAX_CONFORMERS = 12

function readMolecule(text: string): OCL.Molecule {
  return /V2000|V3000/.test(text) ? OCL.Molecule.fromMolfile(text) : OCL.Molecule.fromSmiles(text.trim())
}

const api = {
  /**
   * A low-energy 3D shape for a structure (SMILES or molfile): several likely
   * conformers are generated, each is relaxed with the MMFF94s+ force field,
   * and the lowest-energy one is returned. Stereocentres are kept.
   */
  async conformer(text: string): Promise<Conformer | null> {
    await init()
    const mol = readMolecule(text)
    if (mol.getAllAtoms() === 0) return null
    const gen = new OCL.ConformerGenerator(42)
    if (!gen.initializeConformers(mol, { strategy: OCL.ConformerGenerator.STRATEGY_LIKELY_RANDOM })) return null
    // 1. Collect candidate shapes (fast).
    const candidates: string[] = []
    for (let i = 0; i < MAX_CONFORMERS; i++) {
      const c = gen.getNextConformerAsMolecule()
      if (!c) break
      candidates.push(c.toMolfile())
    }
    if (!candidates.length) return null
    // 2. Relax each briefly to rank them (within the time budget, always at least one).
    const start = performance.now()
    let best: { molfile: string; energy: number } | null = null
    let tried = 0
    try {
      for (const mb of candidates) {
        if (tried > 0 && performance.now() - start > TIME_BUDGET_MS) break
        const m = OCL.Molecule.fromMolfile(mb)
        const ff = new OCL.ForceFieldMMFF94(m, OCL.ForceFieldMMFF94.MMFF94SPLUS)
        ff.minimise({ maxIts: 100 })
        tried++
        const energy = ff.getTotalEnergy()
        if (!best || energy < best.energy) best = { molfile: m.toMolfile(), energy }
      }
    } catch {
      // Some elements have no MMFF parameters: show the generated shape as it is.
      return { molfile: candidates[0], energy: null, tried: 1 }
    }
    if (!best) return { molfile: candidates[0], energy: null, tried: 1 }
    // 3. Fully relax the best one.
    const m = OCL.Molecule.fromMolfile(best.molfile)
    const ff = new OCL.ForceFieldMMFF94(m, OCL.ForceFieldMMFF94.MMFF94SPLUS)
    ff.minimise({ maxIts: 4000 })
    return { molfile: m.toMolfile(), energy: ff.getTotalEnergy(), tried }
  },
}

export type ConformerApi = typeof api
Comlink.expose(api)
