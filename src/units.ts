import type { PidDefinition, Unit } from './obd/pids'

export type UnitSystem = 'metric' | 'imperial'

interface Conversion {
  unit: string
  convert: (v: number) => number
}

const IMPERIAL: Partial<Record<Unit, Conversion>> = {
  '°C': { unit: '°F', convert: (v) => (v * 9) / 5 + 32 },
  'km/h': { unit: 'mph', convert: (v) => v * 0.621371 },
  km: { unit: 'mi', convert: (v) => v * 0.621371 },
  kPa: { unit: 'psi', convert: (v) => v * 0.145038 },
}

function conversionFor(unit: Unit, system: UnitSystem): Conversion {
  return (system === 'imperial' && IMPERIAL[unit]) || { unit, convert: (v) => v }
}

export function displayUnit(def: PidDefinition, system: UnitSystem): string {
  return conversionFor(def.unit, system).unit
}

export function toDisplay(def: PidDefinition, value: number, system: UnitSystem): number {
  return conversionFor(def.unit, system).convert(value)
}

/** Converted min/max for chart axes. Conversions are monotonic increasing, so this holds. */
export function displayRange(def: PidDefinition, system: UnitSystem): [number, number] {
  const c = conversionFor(def.unit, system)
  return [c.convert(def.min), c.convert(def.max)]
}

export function formatValue(def: PidDefinition, value: number | null | undefined, system: UnitSystem): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const converted = toDisplay(def, value, system)
  // psi needs a decimal to be useful at these magnitudes.
  const precision = system === 'imperial' && def.unit === 'kPa' ? 1 : def.precision
  return converted.toFixed(precision)
}
