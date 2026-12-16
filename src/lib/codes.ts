/** Short codes (location codes, item type codes): 1-10 uppercase letters/digits. The lowercased code is the doc id. */
export const normaliseCode = (code: string) => code.trim().toUpperCase()
export const isValidCode = (code: string) => /^[A-Z0-9]{1,10}$/.test(normaliseCode(code))
export const codeToId = (code: string) => normaliseCode(code).toLowerCase()

/** `PW-TM-0001`. Numbers grow past 4 digits rather than wrap. */
export const assetTag = (typeCode: string, n: number) =>
  `PW-${typeCode}-${String(n).padStart(4, '0')}`
