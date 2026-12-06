/**
 * Offline VIN decoding (ISO 3779 structure, North American check digit rules).
 *
 * What a VIN alone reliably gives you: region/country, manufacturer (WMI),
 * model year code, plant code, serial. Make/model/trim/engine come from the
 * VDS, whose meaning is manufacturer-specific; that needs a database such as
 * NHTSA vPIC and is out of scope for the offline decoder.
 */

import { WMI_MANUFACTURERS } from './wmi'

export interface VinIssue {
  level: 'error' | 'warning'
  message: string
}

export interface DecodedVin {
  vin: string
  valid: boolean
  issues: VinIssue[]
  wmi: string
  vds: string
  vis: string
  region: string | null
  country: string | null
  manufacturer: string | null
  checkDigit: { expected: string; actual: string; ok: boolean } | null
  /** Candidate model years for position 10. The code repeats every 30 years. */
  modelYears: number[]
  /** Best guess among modelYears, using position 7 for North American vehicles. */
  modelYear: number | null
  plantCode: string
  serial: string
}

const TRANSLITERATION: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
}
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2]

const valueOf = (c: string) => (/\d/.test(c) ? Number(c) : (TRANSLITERATION[c] ?? NaN))

export function computeCheckDigit(vin: string): string {
  let sum = 0
  for (let i = 0; i < 17; i++) sum += valueOf(vin[i]) * WEIGHTS[i]
  const r = sum % 11
  return r === 10 ? 'X' : String(r)
}

/** Position 10 codes in cycle order, starting at 1980 (A) / 2010 (A). I, O, Q, U, Z, 0 are not used. */
const YEAR_CODES = 'ABCDEFGHJKLMNPRSTVWXY123456789'

export function modelYearCandidates(code: string): number[] {
  const i = YEAR_CODES.indexOf(code)
  if (i < 0) return []
  const years: number[] = []
  for (let y = 1980 + i; y <= new Date().getFullYear() + 1; y += 30) years.push(y)
  return years
}

/** First-character regions per ISO 3780 (broad bands). */
function regionOf(c: string): string | null {
  if (/[A-H]/.test(c)) return 'Africa'
  if (/[J-R]/.test(c)) return 'Asia'
  if (/[S-Z]/.test(c)) return 'Europe'
  if (/[1-5]/.test(c)) return 'North America'
  if (/[67]/.test(c)) return 'Oceania'
  if (/[89]/.test(c)) return 'South America'
  return null
}

/** Common first-two-character country assignments. Not exhaustive. */
function countryOf(wmi: string): string | null {
  const a = wmi[0]
  const b = wmi[1]
  const inRange = (lo: string, hi: string) => b >= lo && b <= hi
  switch (a) {
    case '1': case '4': case '5': return 'United States'
    case '2': return 'Canada'
    case '3': return inRange('A', 'W') ? 'Mexico' : null
    case '6': return inRange('A', 'W') ? 'Australia' : null
    case '7': return inRange('A', 'E') ? 'New Zealand' : null
    case '8': return inRange('A', 'E') ? 'Argentina' : null
    case '9': return inRange('A', 'E') || inRange('3', '9') ? 'Brazil' : null
    case 'J': return 'Japan'
    case 'K': return inRange('L', 'R') ? 'South Korea' : null
    case 'L': return 'China'
    case 'M': return inRange('A', 'E') ? 'India' : inRange('L', 'R') ? 'Thailand' : null
    case 'S': return inRange('A', 'M') ? 'United Kingdom' : null
    case 'T': return inRange('J', 'P') ? 'Czech Republic' : inRange('R', 'V') ? 'Hungary' : null
    case 'V': return inRange('F', 'R') ? 'France' : inRange('S', 'W') ? 'Spain' : null
    case 'W': return 'Germany'
    case 'X': return inRange('3', '9') || b === '0' ? 'Russia' : null
    case 'Y': return inRange('S', 'W') ? 'Sweden' : inRange('A', 'E') ? 'Belgium' : null
    case 'Z': return inRange('A', 'R') ? 'Italy' : null
    default: return null
  }
}

export function normalizeVin(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '')
}

export function decodeVin(input: string): DecodedVin {
  const vin = normalizeVin(input)
  const issues: VinIssue[] = []

  if (vin.length !== 17) issues.push({ level: 'error', message: `VIN must be 17 characters (got ${vin.length}).` })
  const bad = [...new Set(vin.replace(/[A-HJ-NPR-Z0-9]/g, ''))]
  if (bad.length) issues.push({ level: 'error', message: `Invalid character(s): ${bad.join(' ')}. I, O and Q are never used.` })

  const structural = vin.length === 17 && bad.length === 0
  const wmi = vin.slice(0, 3)
  const region = vin[0] ? regionOf(vin[0]) : null
  const northAmerican = region === 'North America'

  let checkDigit: DecodedVin['checkDigit'] = null
  if (structural) {
    const expected = computeCheckDigit(vin)
    checkDigit = { expected, actual: vin[8], ok: expected === vin[8] }
    if (!checkDigit.ok) {
      issues.push({
        level: northAmerican ? 'error' : 'warning',
        message: northAmerican
          ? `Check digit is ${vin[8]}, expected ${expected}. The VIN is mistyped or not genuine.`
          : `Check digit is ${vin[8]}, expected ${expected}. The check digit is only mandatory in North America, so this may be normal.`,
      })
    }
  }

  const yearCode = vin[9] ?? ''
  const modelYears = modelYearCandidates(yearCode)
  if (vin.length >= 10 && modelYears.length === 0) {
    issues.push({ level: 'warning', message: `Position 10 (${yearCode}) is not a valid model year code.` })
  }
  let modelYear: number | null = null
  if (modelYears.length) {
    // For North American cars and light trucks, a letter in position 7 means 2010-2039, a digit 1980-2009.
    const p7 = vin[6]
    if (northAmerican && p7) {
      const modern = /[A-Z]/.test(p7)
      modelYear = modelYears.find((y) => (modern ? y >= 2010 : y < 2010)) ?? null
    }
    modelYear ??= modelYears[modelYears.length - 1]
  }

  const manufacturer = WMI_MANUFACTURERS[wmi] ?? null

  return {
    vin,
    valid: structural && !issues.some((i) => i.level === 'error'),
    issues,
    wmi,
    vds: vin.slice(3, 9),
    vis: vin.slice(9, 17),
    region,
    country: vin.length >= 2 ? countryOf(wmi) : null,
    manufacturer,
    checkDigit,
    modelYears,
    modelYear,
    plantCode: vin[10] ?? '',
    serial: vin.slice(11, 17),
  }
}
