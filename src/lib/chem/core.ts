/**
 * Pure chemistry functions on top of RDKit.js (MinimalLib). Used inside the web worker in the
 * app and directly in Node unit tests. Adapted from SugarShelf (sugar rules removed).
 */
import type { MainModule, Mol } from '@rdkit/rdkit'

export type RDKit = MainModule

const SYMBOLS = [
  '', 'H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne', 'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar', 'K', 'Ca',
  'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn', 'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr', 'Rb', 'Sr', 'Y', 'Zr',
  'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn', 'Sb', 'Te', 'I', 'Xe', 'Cs', 'Ba',
]
const symbol = (z: number) => SYMBOLS[z] ?? (z === 78 ? 'Pt' : z === 79 ? 'Au' : z === 80 ? 'Hg' : `Z${z}`)

export const FP_BITS = 2048

/** A category the lab defines itself: a name and a SMARTS pattern (Settings, step 8). */
export interface CategoryRule {
  name: string
  smarts: string
}

export interface Analysis {
  smiles: string
  molblock: string
  formula: string
  mw: number
  svg: string
  /** Every category the structure fits, most specific first. */
  categories: string[]
}

/**
 * A MOL block's counts line ("… V2000") must be its 4th line. Trimming the text removes an
 * empty title line and breaks the block, so put missing header lines back.
 */
export function fixMolHeader(text: string): string {
  const lines = text.split(/\r?\n/)
  const counts = lines.findIndex((l) => /V[23]000\s*$/.test(l))
  return counts >= 0 && counts < 3 ? '\n'.repeat(3 - counts) + text : text
}

/** Parse SMILES, MOL/SDF text or CXSMILES. Returns null when RDKit can't read it. */
export function parseMol(rd: RDKit, text: string): Mol | null {
  const t = text.includes('\n') ? fixMolHeader(text.trimEnd()) : text.trim()
  if (!t.trim()) return null
  const mol = rd.get_mol(t)
  if (!mol) return null
  if (!mol.is_valid() || mol.get_num_atoms() === 0) {
    mol.delete()
    return null
  }
  return mol
}

/** Atom counts by atomic number (hydrogens included as 1) and the total charge. */
function composition(mol: Mol) {
  const json = JSON.parse(mol.get_json())
  const defaults = json.defaults?.atom ?? { z: 6, impHs: 0, chg: 0 }
  const atoms: { z?: number; impHs?: number; chg?: number }[] = json.molecules[0].atoms
  const counts = new Map<number, number>()
  let charge = 0
  const add = (z: number, n: number) => counts.set(z, (counts.get(z) ?? 0) + n)
  for (const a of atoms) {
    add(a.z ?? defaults.z, 1)
    const h = a.impHs ?? defaults.impHs ?? 0
    if (h) add(1, h)
    charge += a.chg ?? defaults.chg ?? 0
  }
  return { counts, charge }
}

/** Hill-order formula (counts implicit and explicit H). */
export function formulaOf(mol: Mol): string {
  const { counts: byZ, charge } = composition(mol)
  const counts = new Map<string, number>()
  for (const [z, n] of byZ) counts.set(symbol(z), (counts.get(symbol(z)) ?? 0) + n)
  const parts: string[] = []
  const take = (s: string) => {
    const n = counts.get(s)
    if (n) parts.push(n === 1 ? s : `${s}${n}`)
    counts.delete(s)
  }
  if (counts.has('C')) {
    take('C')
    take('H')
  }
  for (const s of [...counts.keys()].sort()) take(s)
  const q = charge === 0 ? '' : `${Math.abs(charge) === 1 ? '' : Math.abs(charge)}${charge > 0 ? '+' : '-'}`
  return parts.join('') + q
}

/** '0101…' bit string → hex (4 bits per char). */
export function bitsToHex(bits: string): string {
  let out = ''
  for (let i = 0; i < bits.length; i += 4) out += parseInt(bits.slice(i, i + 4).padEnd(4, '0'), 2).toString(16)
  return out
}

/** hex → Uint32Array words for fast popcount tests. */
export function hexToWords(hex: string): Uint32Array {
  const words = new Uint32Array(Math.ceil(hex.length / 8))
  for (let i = 0; i < words.length; i++) words[i] = parseInt(hex.slice(i * 8, i * 8 + 8).padEnd(8, '0'), 16) >>> 0
  return words
}

function popcount(x: number) {
  x -= (x >>> 1) & 0x55555555
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333)
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24
}

export function tanimoto(a: Uint32Array, b: Uint32Array): number {
  let and = 0
  let or = 0
  for (let i = 0; i < a.length; i++) {
    and += popcount(a[i] & b[i])
    or += popcount(a[i] | b[i])
  }
  return or === 0 ? 0 : and / or
}

/** Morgan fingerprint (radius 2) as words, for similarity search. */
export function fingerprint(mol: Mol, useChirality = false): Uint32Array {
  return hexToWords(bitsToHex(mol.get_morgan_fp(JSON.stringify({ radius: 2, nBits: FP_BITS, useChirality }))))
}

const qmolCache = new Map<string, Mol | null>()
export function qmol(rd: RDKit, smarts: string): Mol | null {
  if (!qmolCache.has(smarts)) {
    const q = rd.get_qmol(smarts)
    qmolCache.set(smarts, q && q.is_valid() ? q : null)
  }
  return qmolCache.get(smarts) ?? null
}

/** How many separate places in the molecule match the pattern. */
export function countMatches(rd: RDKit, mol: Mol, smarts: string): number {
  const q = qmol(rd, smarts)
  if (!q) return 0
  const res = JSON.parse(mol.get_substruct_matches(q) || '[]')
  return Array.isArray(res) ? res.length : 0
}

const has = (rd: RDKit, mol: Mol, smarts: string) => countMatches(rd, mol, smarts) > 0

// ---- Categories ------------------------------------------------------------------------------

const COOH = '[CX3](=O)[OX2H1,OX1-]'
/** A free amine (not an amide, nitro or similar) or an ammonium, on the carbon next to a carboxylic acid. */
const ALPHA_AMINO_ACID = `[$([NX3;!$(N[C,S,P]=[O,S,N]);!$(N~O)]),$([NX4+;!$(N~O)])][CX4]${COOH}`
const HYDROXY_ACID = [`[OX2H][CX4]${COOH}`, `[OX2H][CX4][CX4]${COOH}`]
/** Phosphoric acid, its esters, salts and amides (P with =O and three O or N). */
const PHOSPHATE = '[PX4](=O)([#8,#7])([#8,#7])[#8,#7]'
const ALCOHOL_OH = '[CX4][OX2H]'

const METALS = new Set([
  3, 4, 11, 12, 13, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49,
  50, 55, 56, ...Array.from({ length: 15 }, (_, i) => 57 + i), 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83,
])

/** Element counts with metal counter-ions left out, so sodium palmitate still reads as a fatty acid. */
function organicPart(mol: Mol) {
  const { counts } = composition(mol)
  let metal = false
  const other = new Map<number, number>()
  for (const [z, n] of counts) {
    if (METALS.has(z)) metal = true
    else other.set(z, n)
  }
  const onlyCHO = [...other.keys()].every((z) => z === 1 || z === 6 || z === 8)
  return { metal, onlyCHO, carbons: other.get(6) ?? 0, oxygens: other.get(8) ?? 0 }
}

/**
 * The built-in categories, most specific first. Each test sees the molecule; an item gets the
 * first category that fits (the others are offered as alternatives).
 */
export const BUILTIN_RULES: { name: string; test: (rd: RDKit, mol: Mol) => boolean }[] = [
  { name: 'Amino acid', test: (rd, m) => has(rd, m, ALPHA_AMINO_ACID) },
  { name: 'Phosphate / amidophosphate', test: (rd, m) => has(rd, m, PHOSPHATE) },
  { name: 'Dicarboxylic acid', test: (rd, m) => countMatches(rd, m, COOH) === 2 },
  { name: 'Hydroxy acid', test: (rd, m) => HYDROXY_ACID.some((s) => has(rd, m, s)) },
  {
    name: 'Fatty acid',
    test: (rd, m) => {
      const o = organicPart(m)
      return countMatches(rd, m, COOH) === 1 && o.onlyCHO && o.oxygens === 2 && o.carbons >= 4 && !has(rd, m, '[R]')
    },
  },
  {
    name: 'Fatty alcohol',
    test: (rd, m) => {
      const o = organicPart(m)
      return countMatches(rd, m, ALCOHOL_OH) === 1 && o.onlyCHO && o.oxygens === 1 && o.carbons >= 6 && !has(rd, m, '[R]')
    },
  },
  { name: 'Metal ion', test: (_rd, m) => organicPart(m).metal },
]

/** Every category a structure fits: the lab's own SMARTS rules first, then the built-ins. */
export function detectCategories(rd: RDKit, mol: Mol, custom: CategoryRule[] = []): string[] {
  const out: string[] = []
  for (const r of custom) if (r.smarts.trim() && has(rd, mol, r.smarts.trim()) && !out.includes(r.name)) out.push(r.name)
  for (const r of BUILTIN_RULES) if (r.test(rd, mol) && !out.includes(r.name)) out.push(r.name)
  return out
}

export const SVG_OPTS = { width: 320, height: 220, clearBackground: false, bondLineWidth: 1.6, padding: 0.06 }

/** Picture, formula, weight and categories of a structure (SMILES or MOL text). */
export function analyze(rd: RDKit, text: string, custom: CategoryRule[] = []): Analysis | null {
  const mol = parseMol(rd, text)
  if (!mol) return null
  try {
    const desc = JSON.parse(mol.get_descriptors())
    return {
      smiles: mol.get_smiles(),
      molblock: mol.get_molblock(),
      formula: formulaOf(mol),
      mw: Math.round(desc.amw * 1000) / 1000,
      svg: mol.get_svg_with_highlights(JSON.stringify(SVG_OPTS)),
      categories: detectCategories(rd, mol, custom),
    }
  } finally {
    mol.delete()
  }
}

/** Build a search query: a drawn molecule, or SMARTS if it doesn't parse as a molecule. */
export function parseQuery(rd: RDKit, text: string): Mol | null {
  const t = text.trim()
  if (!t) return null
  // One-line text with wildcards or SMARTS-only syntax is read as SMARTS (as SMILES, "*" would match nothing).
  if (!t.includes('\n') && /[*~;&$]|\[#/.test(t)) {
    const q = rd.get_qmol(t)
    if (q && q.is_valid()) return q
    q?.delete()
  }
  const m = parseMol(rd, t)
  if (m) return m
  const q = rd.get_qmol(t)
  if (q && q.is_valid()) return q
  q?.delete()
  return null
}

/** The atoms of `target` that match `query`, or null when it doesn't contain it. */
export function substructMatch(target: Mol, query: Mol, useChirality: boolean): number[] | null {
  const res = JSON.parse(target.get_substruct_match(query, JSON.stringify({ useChirality })) || '{}')
  return res.atoms ?? null
}

/** Canonical SMILES with stereochemistry removed (re-canonicalized, since atom order can change). */
export function flatSmiles(rd: RDKit, smiles: string): string | null {
  const m = rd.get_mol(smiles.replace(/[@/\\]/g, ''))
  if (!m) return null
  try {
    return m.is_valid() ? m.get_smiles() : null
  } finally {
    m.delete()
  }
}

export function highlightSvg(rd: RDKit, smiles: string, atoms: number[]): string {
  const mol = parseMol(rd, smiles)
  if (!mol) return ''
  try {
    return mol.get_svg_with_highlights(JSON.stringify({ ...SVG_OPTS, atoms, highlightColour: [0.12, 0.48, 0.53] }))
  } finally {
    mol.delete()
  }
}
