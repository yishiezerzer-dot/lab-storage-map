import { beforeAll, describe, expect, it } from 'vitest'
import initRDKitModule from '@rdkit/rdkit'
import { analyze, flatSmiles, formulaOf, parseMol, parseQuery, substructMatch, type RDKit } from './core'

let rd: RDKit
beforeAll(async () => {
  rd = (await initRDKitModule()) as RDKit
})

const category = (smiles: string) => analyze(rd, smiles)?.categories[0] ?? null
const categories = (smiles: string) => analyze(rd, smiles)?.categories ?? []

describe('built-in categories', () => {
  it.each([
    ['glycine', 'NCC(=O)O', 'Amino acid'],
    ['L-serine', 'N[C@@H](CO)C(=O)O', 'Amino acid'],
    ['glutamic acid (also two acids)', 'N[C@@H](CCC(=O)O)C(=O)O', 'Amino acid'],
    ['proline (ring NH)', 'OC(=O)[C@@H]1CCCN1', 'Amino acid'],
    ['glycine zwitterion', '[NH3+]CC(=O)[O-]', 'Amino acid'],
    ['lactic acid', 'CC(O)C(=O)O', 'Hydroxy acid'],
    ['glycolic acid', 'OCC(=O)O', 'Hydroxy acid'],
    ['3-hydroxybutyric acid', 'CC(O)CC(=O)O', 'Hydroxy acid'],
    ['palmitic acid', 'CCCCCCCCCCCCCCCC(=O)O', 'Fatty acid'],
    ['oleic acid', 'CCCCCCCC/C=C\\CCCCCCCC(=O)O', 'Fatty acid'],
    ['sodium decanoate', 'CCCCCCCCCC(=O)[O-].[Na+]', 'Fatty acid'],
    ['succinic acid', 'OC(=O)CCC(=O)O', 'Dicarboxylic acid'],
    ['disodium succinate', '[O-]C(=O)CCC([O-])=O.[Na+].[Na+]', 'Dicarboxylic acid'],
    ['1-hexadecanol', 'CCCCCCCCCCCCCCCCO', 'Fatty alcohol'],
    ['phosphoric acid', 'OP(O)(O)=O', 'Phosphate / amidophosphate'],
    ['disodium phosphate', '[Na+].[Na+].OP([O-])([O-])=O', 'Phosphate / amidophosphate'],
    ['diamidophosphate', 'NP(N)(=O)O', 'Phosphate / amidophosphate'],
    ['trimetaphosphate', 'O=P1(O)OP(=O)(O)OP(=O)(O)O1', 'Phosphate / amidophosphate'],
    ['magnesium chloride', '[Mg+2].[Cl-].[Cl-]', 'Metal ion'],
    ['sodium chloride', '[Na+].[Cl-]', 'Metal ion'],
    ['iron(III) chloride', 'Cl[Fe](Cl)Cl', 'Metal ion'],
  ])('%s → %s', (_name, smiles, expected) => {
    expect(category(smiles)).toBe(expected)
  })

  it.each([
    ['methanol', 'CO'],
    ['acetic acid (too short for a fatty acid)', 'CC(=O)O'],
    ['ethanol (too short for a fatty alcohol)', 'CCO'],
    ['acetonitrile', 'CC#N'],
    ['benzoic acid (a ring, not a chain)', 'OC(=O)c1ccccc1'],
    ['Gly-Gly (a peptide, not a free amino acid)', 'NCC(=O)NCC(=O)O'],
    ['nitroacetic acid', 'OC(=O)C[N+](=O)[O-]'],
  ])('%s has no category', (_name, smiles) => {
    expect(categories(smiles)).toEqual([])
  })

  it('lists every category that fits, most specific first', () => {
    // Malic acid: two acids and a hydroxy group.
    expect(categories('OC(=O)CC(O)C(=O)O')).toEqual(['Dicarboxylic acid', 'Hydroxy acid'])
    // Serine is an amino acid with a β-hydroxy group.
    expect(categories('N[C@@H](CO)C(=O)O')).toEqual(['Amino acid', 'Hydroxy acid'])
  })

  it('the lab’s own SMARTS rules come first', () => {
    const custom = [{ name: 'Thiol', smarts: '[SX2H]' }]
    expect(analyze(rd, 'N[C@@H](CS)C(=O)O', custom)?.categories).toEqual(['Thiol', 'Amino acid'])
  })
})

describe('structure facts', () => {
  it('formula, weight and a picture', () => {
    const a = analyze(rd, 'NCC(=O)O')!
    expect(a.formula).toBe('C2H5NO2')
    expect(a.mw).toBeCloseTo(75.067, 2)
    expect(a.svg).toContain('<svg')
    expect(a.smiles).toBe('NCC(=O)O')
  })

  it('charges in the formula, and nonsense is refused', () => {
    const m = parseMol(rd, 'CC(=O)[O-]')!
    expect(formulaOf(m)).toBe('C2H3O2-')
    m.delete()
    expect(analyze(rd, 'not a molecule')).toBeNull()
  })

  it('substructure search finds a carboxylic acid in glycine, and SMARTS queries work', () => {
    const gly = parseMol(rd, 'NCC(=O)O')!
    const q = parseQuery(rd, 'C(=O)O')!
    expect(substructMatch(gly, q, false)).toHaveLength(3)
    const smarts = parseQuery(rd, '[#7]~*')!
    expect(substructMatch(gly, smarts, false)).not.toBeNull()
    for (const m of [gly, q, smarts]) m.delete()
  })

  it('exact match ignores stereo when asked', () => {
    expect(flatSmiles(rd, 'N[C@@H](C)C(=O)O')).toBe(flatSmiles(rd, 'N[C@H](C)C(=O)O'))
  })
})
