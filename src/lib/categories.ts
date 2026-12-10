// The lab's built-in categories. Step 5 adds detecting them from a structure, and your own categories.
export const BUILTIN_CATEGORIES = [
  'Amino acid',
  'Hydroxy acid',
  'Fatty acid',
  'Metal ion',
  'Phosphate / amidophosphate',
  'Dicarboxylic acid',
  'Fatty alcohol',
]

/** Built-ins first, then every other category already in use. */
export function categoryChoices(inUse: string[]) {
  const extra = [...new Set(inUse.filter((c) => c && !BUILTIN_CATEGORIES.includes(c)))].sort((a, b) => a.localeCompare(b))
  return [...BUILTIN_CATEGORIES, ...extra]
}

export const UNIT_CHOICES = ['g', 'mg', 'kg', 'mL', 'L', 'µL', 'mmol', 'bottles', 'boxes', 'packs', 'vials', 'plates', 'pcs']
