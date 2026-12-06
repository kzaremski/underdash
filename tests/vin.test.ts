import { describe, expect, it } from 'vitest'
import { computeCheckDigit, decodeVin, modelYearCandidates } from '../src/vin/decode'

describe('VIN decoder', () => {
  it('validates the standard sample VIN', () => {
    const d = decodeVin('1HGCM82633A004352')
    expect(d.valid).toBe(true)
    expect(d.checkDigit).toEqual({ expected: '3', actual: '3', ok: true })
    expect(d.manufacturer).toBe('Honda')
    expect(d.country).toBe('United States')
    expect(d.modelYear).toBe(2003) // position 7 is a digit -> pre-2010 cycle
    expect(d.serial).toBe('004352')
  })

  it('computes X for remainder 10', () => {
    // All-ones VIN has check digit 1; this one is known to produce X.
    expect(computeCheckDigit('11111111111111111')).toBe('1')
    expect(computeCheckDigit('1M8GDM9AXKP042788')).toBe('X')
  })

  it('flags a bad check digit as an error for North American VINs', () => {
    const d = decodeVin('1HGCM82643A004352')
    expect(d.valid).toBe(false)
    expect(d.issues[0].level).toBe('error')
  })

  it('treats a bad check digit as a warning outside North America', () => {
    const d = decodeVin('WVWZZZ1JZ3W386752')
    expect(d.checkDigit?.ok).toBe(false)
    expect(d.issues.every((i) => i.level === 'warning')).toBe(true)
    expect(d.valid).toBe(true)
    expect(d.manufacturer).toBe('Volkswagen')
  })

  it('rejects I, O, Q and wrong length', () => {
    expect(decodeVin('1HGCM82633A00435').valid).toBe(false)
    expect(decodeVin('1HGCM82633AO04352').issues.some((i) => i.message.includes('O'))).toBe(true)
  })

  it('normalizes case and whitespace', () => {
    expect(decodeVin(' 1hgcm8263 3a004352 ').vin).toBe('1HGCM82633A004352')
  })

  it('lists 30-year model year cycles', () => {
    expect(modelYearCandidates('A').slice(0, 2)).toEqual([1980, 2010])
    expect(modelYearCandidates('Y')[0]).toBe(2000)
    expect(modelYearCandidates('1')[0]).toBe(2001)
    expect(modelYearCandidates('U')).toEqual([])
  })
})
