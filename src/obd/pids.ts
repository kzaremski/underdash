/**
 * Service 01 (current data) PID definitions, SAE J1979 formulas.
 *
 * Values are always decoded into the metric/SI unit given by `unit`; display
 * conversion happens in `src/units.ts`. `encode` is the inverse of `decode`
 * and exists for the simulator and tests.
 */

export type Unit = '%' | '°C' | 'kPa' | 'rpm' | 'km/h' | '°' | 'g/s' | 's' | 'V' | 'km'

export interface PidDefinition {
  pid: number
  name: string
  /** Short label for compact tiles and CSV headers. */
  short: string
  unit: Unit
  /** Number of data bytes the PID returns. */
  bytes: number
  /** Expected physical range, used for chart axes. */
  min: number
  max: number
  /** Decimal places to show. */
  precision: number
  decode(data: Uint8Array): number
  encode(value: number): number[]
}

const clampByte = (n: number) => Math.max(0, Math.min(255, Math.round(n)))
const word = (n: number) => {
  const v = Math.max(0, Math.min(0xffff, Math.round(n)))
  return [v >> 8, v & 0xff]
}
const u16 = (d: Uint8Array) => (d[0] << 8) | d[1]

/** A*100/255, used by load, throttle, fuel level. */
const percent = (pid: number, name: string, short: string): PidDefinition => ({
  pid, name, short, unit: '%', bytes: 1, min: 0, max: 100, precision: 1,
  decode: (d) => (d[0] * 100) / 255,
  encode: (v) => [clampByte((v * 255) / 100)],
})

/** A-40, used by all single-byte temperatures. */
const temperature = (pid: number, name: string, short: string, max = 215): PidDefinition => ({
  pid, name, short, unit: '°C', bytes: 1, min: -40, max, precision: 0,
  decode: (d) => d[0] - 40,
  encode: (v) => [clampByte(v + 40)],
})

/** A/1.28 - 100, used by fuel trims. */
const fuelTrim = (pid: number, name: string, short: string): PidDefinition => ({
  pid, name, short, unit: '%', bytes: 1, min: -100, max: 99.2, precision: 1,
  decode: (d) => d[0] / 1.28 - 100,
  encode: (v) => [clampByte((v + 100) * 1.28)],
})

export const PIDS: readonly PidDefinition[] = [
  percent(0x04, 'Calculated engine load', 'Load'),
  temperature(0x05, 'Engine coolant temperature', 'Coolant', 130),
  fuelTrim(0x06, 'Short term fuel trim, bank 1', 'STFT B1'),
  fuelTrim(0x07, 'Long term fuel trim, bank 1', 'LTFT B1'),
  {
    pid: 0x0b, name: 'Intake manifold absolute pressure', short: 'MAP', unit: 'kPa',
    bytes: 1, min: 0, max: 255, precision: 0,
    decode: (d) => d[0],
    encode: (v) => [clampByte(v)],
  },
  {
    pid: 0x0c, name: 'Engine speed', short: 'RPM', unit: 'rpm',
    bytes: 2, min: 0, max: 8000, precision: 0,
    decode: (d) => u16(d) / 4,
    encode: (v) => word(v * 4),
  },
  {
    pid: 0x0d, name: 'Vehicle speed', short: 'Speed', unit: 'km/h',
    bytes: 1, min: 0, max: 255, precision: 0,
    decode: (d) => d[0],
    encode: (v) => [clampByte(v)],
  },
  {
    pid: 0x0e, name: 'Timing advance', short: 'Timing', unit: '°',
    bytes: 1, min: -64, max: 63.5, precision: 1,
    decode: (d) => d[0] / 2 - 64,
    encode: (v) => [clampByte((v + 64) * 2)],
  },
  temperature(0x0f, 'Intake air temperature', 'IAT', 80),
  {
    pid: 0x10, name: 'Mass air flow rate', short: 'MAF', unit: 'g/s',
    bytes: 2, min: 0, max: 655.35, precision: 2,
    decode: (d) => u16(d) / 100,
    encode: (v) => word(v * 100),
  },
  percent(0x11, 'Throttle position', 'Throttle'),
  {
    pid: 0x1f, name: 'Run time since engine start', short: 'Run time', unit: 's',
    bytes: 2, min: 0, max: 65535, precision: 0,
    decode: (d) => u16(d),
    encode: (v) => word(v),
  },
  {
    pid: 0x21, name: 'Distance traveled with MIL on', short: 'MIL dist', unit: 'km',
    bytes: 2, min: 0, max: 65535, precision: 0,
    decode: (d) => u16(d),
    encode: (v) => word(v),
  },
  percent(0x2f, 'Fuel tank level', 'Fuel'),
  {
    pid: 0x33, name: 'Barometric pressure', short: 'Baro', unit: 'kPa',
    bytes: 1, min: 0, max: 255, precision: 0,
    decode: (d) => d[0],
    encode: (v) => [clampByte(v)],
  },
  {
    pid: 0x42, name: 'Control module voltage', short: 'Voltage', unit: 'V',
    bytes: 2, min: 0, max: 16, precision: 2,
    decode: (d) => u16(d) / 1000,
    encode: (v) => word(v * 1000),
  },
  temperature(0x46, 'Ambient air temperature', 'Ambient', 60),
  temperature(0x5c, 'Engine oil temperature', 'Oil', 150),
]

export const PID_MAP: ReadonlyMap<number, PidDefinition> = new Map(PIDS.map((p) => [p.pid, p]))

export const pidHex = (pid: number) => pid.toString(16).toUpperCase().padStart(2, '0')

/**
 * Decode a "PIDs supported" bitmap response (PIDs 00, 20, 40, ...).
 * Bit 7 of the first byte is base+1, bit 0 of the last byte is base+32.
 */
export function decodeSupportBitmap(base: number, data: Uint8Array): number[] {
  const out: number[] = []
  for (let i = 0; i < 32; i++) {
    if (data[i >> 3] & (0x80 >> (i & 7))) out.push(base + i + 1)
  }
  return out
}

export function encodeSupportBitmap(base: number, supported: Iterable<number>): number[] {
  const bytes = [0, 0, 0, 0]
  for (const pid of supported) {
    const i = pid - base - 1
    if (i >= 0 && i < 32) bytes[i >> 3] |= 0x80 >> (i & 7)
  }
  return bytes
}
