/**
 * Diagnostic trouble code parsing (services 03, 07, 0A).
 *
 * Each DTC is two bytes:
 *   bits 15-14: system (P, C, B, U)
 *   bits 13-12: first digit (0-3; 0 = SAE generic, 1 = manufacturer specific, ...)
 *   bits 11-0:  three hex digits
 */

export type DtcKind = 'stored' | 'pending' | 'permanent'

export interface Dtc {
  code: string
  kind: DtcKind
  description: string | null
}

const SYSTEMS = ['P', 'C', 'B', 'U'] as const

export function decodeDtc(hi: number, lo: number): string {
  const system = SYSTEMS[hi >> 6]
  const digit = (hi >> 4) & 0x3
  const rest = (((hi & 0x0f) << 8) | lo).toString(16).toUpperCase().padStart(3, '0')
  return `${system}${digit}${rest}`
}

export function encodeDtc(code: string): [number, number] {
  const m = /^([PCBU])([0-3])([0-9A-F]{3})$/i.exec(code)
  if (!m) throw new Error(`Invalid DTC: ${code}`)
  const system = SYSTEMS.indexOf(m[1].toUpperCase() as (typeof SYSTEMS)[number])
  const rest = parseInt(m[3], 16)
  return [(system << 6) | (Number(m[2]) << 4) | (rest >> 8), rest & 0xff]
}

/** Parse a DTC payload (byte pairs). 00 00 pairs are padding and are skipped. */
export function parseDtcPayload(payload: Uint8Array): string[] {
  const codes: string[] = []
  for (let i = 0; i + 1 < payload.length; i += 2) {
    if (payload[i] === 0 && payload[i + 1] === 0) continue
    codes.push(decodeDtc(payload[i], payload[i + 1]))
  }
  return codes
}

/**
 * Descriptions for a small set of common generic codes. This is a starter
 * table, not a complete database; manufacturer-specific codes (P1xxx, etc.)
 * intentionally return null.
 */
const DESCRIPTIONS: Record<string, string> = {
  P0100: 'Mass or volume air flow circuit malfunction',
  P0101: 'Mass or volume air flow circuit range/performance',
  P0102: 'Mass or volume air flow circuit low input',
  P0103: 'Mass or volume air flow circuit high input',
  P0110: 'Intake air temperature circuit malfunction',
  P0115: 'Engine coolant temperature circuit malfunction',
  P0120: 'Throttle position sensor A circuit malfunction',
  P0128: 'Coolant temperature below thermostat regulating temperature',
  P0130: 'O2 sensor circuit malfunction (bank 1, sensor 1)',
  P0133: 'O2 sensor circuit slow response (bank 1, sensor 1)',
  P0135: 'O2 sensor heater circuit malfunction (bank 1, sensor 1)',
  P0141: 'O2 sensor heater circuit malfunction (bank 1, sensor 2)',
  P0171: 'System too lean (bank 1)',
  P0172: 'System too rich (bank 1)',
  P0174: 'System too lean (bank 2)',
  P0175: 'System too rich (bank 2)',
  P0300: 'Random/multiple cylinder misfire detected',
  P0301: 'Cylinder 1 misfire detected',
  P0302: 'Cylinder 2 misfire detected',
  P0303: 'Cylinder 3 misfire detected',
  P0304: 'Cylinder 4 misfire detected',
  P0305: 'Cylinder 5 misfire detected',
  P0306: 'Cylinder 6 misfire detected',
  P0307: 'Cylinder 7 misfire detected',
  P0308: 'Cylinder 8 misfire detected',
  P0325: 'Knock sensor 1 circuit malfunction (bank 1)',
  P0335: 'Crankshaft position sensor A circuit malfunction',
  P0340: 'Camshaft position sensor circuit malfunction',
  P0401: 'Exhaust gas recirculation flow insufficient',
  P0420: 'Catalyst system efficiency below threshold (bank 1)',
  P0430: 'Catalyst system efficiency below threshold (bank 2)',
  P0440: 'Evaporative emission control system malfunction',
  P0442: 'Evaporative emission system leak detected (small leak)',
  P0446: 'Evaporative emission system vent control circuit malfunction',
  P0455: 'Evaporative emission system leak detected (large leak)',
  P0456: 'Evaporative emission system leak detected (very small leak)',
  P0500: 'Vehicle speed sensor malfunction',
  P0505: 'Idle control system malfunction',
  P0562: 'System voltage low',
  P0563: 'System voltage high',
  P0700: 'Transmission control system malfunction',
  U0100: 'Lost communication with ECM/PCM "A"',
  U0101: 'Lost communication with TCM',
}

export function describeDtc(code: string): string | null {
  return DESCRIPTIONS[code] ?? null
}
