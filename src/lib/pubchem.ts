/** Fill an item's details from PubChem (needs internet). Taken from SugarShelf. */

export interface PubChemHit {
  cid: number
  title: string
  iupac: string | null
  formula: string
  mw: number
  smiles: string
  cas: string | null
  synonyms: string[]
}

const BASE = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound'
const CAS_RE = /^\d{2,7}-\d{2}-\d$/

/** CAS numbers end in a check digit: Σ(digit × position from the right) mod 10. */
export function isValidCas(s: string) {
  if (!CAS_RE.test(s)) return false
  const digits = s.replace(/-/g, '')
  const check = Number(digits.at(-1))
  const sum = [...digits.slice(0, -1)].reverse().reduce((acc, d, i) => acc + Number(d) * (i + 1), 0)
  return sum % 10 === check
}

/** Keep names a chemist would type; drop database IDs (UNII, DTXSID, EINECS, CHEBI:…). */
export function usefulSynonyms(all: string[], title: string, max = 5) {
  const seen = new Set([title.toLowerCase()])
  return all
    .filter((s) => {
      const k = s.toLowerCase()
      if (seen.has(k)) return false
      seen.add(k)
      return !CAS_RE.test(s) && !/^[A-Z0-9]{10}$/.test(s) && !s.includes(':') && !/^(DTX|EINECS|NSC|MFCD|AKOS|SCHEMBL|CS-|HY-)/i.test(s) &&
        !/^\d{3}-\d{3}-\d$/.test(s) && s.length <= 40
    })
    .slice(0, max)
}

/** Look up by name or CAS number. Returns null when PubChem doesn't know it. */
export async function lookupPubChem(query: string, signal?: AbortSignal): Promise<PubChemHit | null> {
  const q = query.trim()
  if (!q) return null
  const r = await fetch(`${BASE}/name/${encodeURIComponent(q)}/property/Title,IUPACName,MolecularFormula,MolecularWeight,SMILES/JSON`, { signal })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`PubChem answered ${r.status}`)
  const p = (await r.json()).PropertyTable.Properties[0]
  let synonyms: string[] = []
  const s = await fetch(`${BASE}/cid/${p.CID}/synonyms/JSON`, { signal })
  if (s.ok) synonyms = (await s.json()).InformationList?.Information?.[0]?.Synonym ?? []
  const title: string = p.Title ?? q
  return {
    cid: p.CID,
    title,
    iupac: p.IUPACName ?? null,
    formula: p.MolecularFormula,
    mw: Number(p.MolecularWeight),
    smiles: p.SMILES,
    cas: (CAS_RE.test(q) && isValidCas(q) ? q : synonyms.find(isValidCas)) ?? null,
    synonyms: usefulSynonyms(synonyms, title),
  }
}
