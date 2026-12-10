// Counted units read naturally: "1 bottle", "2 bottles". Measured units (g, mL…) never change.
const SINGULAR: Record<string, string> = { bottles: 'bottle', boxes: 'box', packs: 'pack', vials: 'vial', plates: 'plate' }

/** The unit as it reads after the number `n`. */
export const unitFor = (n: number, unit: string) => (n === 1 && SINGULAR[unit]) || unit
