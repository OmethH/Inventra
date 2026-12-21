// Proposed mapping from the old system to Inventra. Pure, so it is unit-tested; the owner reviews
// and edits the result in migration/mapping.xlsx before anything is imported.

export const nameKey = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
export const itemKey = (category: string, name: string) => `${category.trim()}|${nameKey(name)}`

export interface ItemMapping {
  mode: 'quantity' | 'individual'
  typeName: string
  typeCode: string
  /** quantity: the category within the type, e.g. "10 kg" */
  category: string
  /** individual: the asset's name and brand */
  assetName: string
  brand: string
}

// Old category -> Inventra item type, for individually tracked equipment.
const INDIVIDUAL: Record<string, [string, string]> = {
  'Cardio Machines': ['Cardio machine', 'CM'],
  'Signal Station': ['Single-station machine', 'SS'],
  'Free Weights': ['Free-weight station', 'FW'],
  Bench: ['Bench', 'BN'],
  Rack: ['Rack', 'RK'],
  'Multi Station': ['Multi-station', 'MS'],
  'AC Machine': ['Air conditioner', 'AC'],
  Television: ['Television', 'TV'],
  'Electrical Items': ['Electrical item', 'EI'],
  Furniture: ['Furniture', 'FN'],
  Cabinet: ['Cabinet', 'CB'],
  Scales: ['Scale', 'SC'],
  Ball: ['Ball', 'BL'],
  Laptop: ['Laptop', 'LT'],
  Monitor: ['Monitor', 'MN'],
  Printer: ['Printer', 'PR'],
  'Network Equipment': ['Network equipment', 'NE'],
  Other: ['Other', 'OT'],
}
const WEIGHTS: Record<string, [string, string]> = {
  dumbbell: ['Dumbbell', 'DB'],
  plate: ['Plate', 'PL'],
  kettlebell: ['Kettlebell', 'KB'],
}
const BRANDS = [
  'Life Fitness',
  'Star Trac',
  'Cybex',
  'Concept 2',
  'Lukas',
  'Nitro',
  'Matrix',
  'Precor',
  'Technogym',
  'Hammer Strength',
  'Hoist',
]

export function proposeItem(category: string, name: string): ItemMapping {
  const n = name.trim().replace(/\s+/g, ' ')
  // "Dumbbell 10 kg", "Plate 1.25 kg Steel", "Kettle Bell 8 kg", "Dumbbell 25 Lb"
  const w = n.match(/^(dumbbell|plate|kettle ?bell)s?\s+(\d+(?:\.\d+)?)\s*(kg|lb)s?\.?\s*(.*)$/i)
  if (w) {
    const [typeName, typeCode] = WEIGHTS[w[1].toLowerCase().replace(' ', '')]
    const variant = w[4].trim()
    const cat = `${w[2]} ${w[3].toLowerCase()}` + (variant ? ` (${variant.toLowerCase()})` : '')
    return { mode: 'quantity', typeName, typeCode, category: cat, assetName: '', brand: '' }
  }
  if (category === 'Gym Bar' || category === 'Dumbbells & Plates')
    return {
      mode: 'quantity',
      typeName: 'Bar & handle',
      typeCode: 'BAR',
      category: n,
      assetName: '',
      brand: '',
    }
  const [typeName, typeCode] = INDIVIDUAL[category] ?? INDIVIDUAL.Other
  const brand = BRANDS.find((b) => n.toLowerCase().startsWith(b.toLowerCase())) ?? ''
  return { mode: 'individual', typeName, typeCode, category: '', assetName: n, brand }
}

/** "Power World Ethul Kotte" -> "Ethul Kotte"; codes are unique, 3+ letters. */
export function proposeLocations(names: string[]): { name: string; code: string }[] {
  const used = new Set(['SCRAP'])
  return names.map((full) => {
    const short = full.replace(/^Power World\s*/i, '').trim() || full
    const words = short
      .toUpperCase()
      .replace(/[^A-Z0-9 ]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
    const tries = [
      words.length > 1 ? words.map((x) => x[0]).join('') : '',
      words[0].slice(0, 3),
      words[0].slice(0, 2) + (words[1]?.[0] ?? words[0][2] ?? ''),
      words.join('').slice(0, 4),
    ].filter((c) => c.length >= 2)
    let code = tries.find((c) => !used.has(c)) ?? tries[0]
    for (let i = 2; used.has(code); i++) code = tries[0] + i
    used.add(code)
    return { name: full.trim(), code }
  })
}
