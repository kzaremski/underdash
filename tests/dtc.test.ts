import { describe, expect, it } from 'vitest'
import { decodeDtc, encodeDtc, parseDtcPayload } from '../src/obd/dtc'

describe('DTC codec', () => {
  it('decodes the J1979 bit layout', () => {
    expect(decodeDtc(0x01, 0x33)).toBe('P0133')
    expect(decodeDtc(0x04, 0x20)).toBe('P0420')
    expect(decodeDtc(0x41, 0x23)).toBe('C0123')
    expect(decodeDtc(0x9a, 0xbc)).toBe('B1ABC')
    expect(decodeDtc(0xc1, 0x00)).toBe('U0100')
  })

  it('round-trips', () => {
    for (const code of ['P0171', 'P2BAD', 'C3FFF', 'B0001', 'U0101']) {
      expect(decodeDtc(...encodeDtc(code))).toBe(code)
    }
  })

  it('skips 00 00 padding', () => {
    expect(parseDtcPayload(Uint8Array.of(0x01, 0x33, 0x00, 0x00, 0x04, 0x20))).toEqual(['P0133', 'P0420'])
  })

  it('rejects malformed codes', () => {
    expect(() => encodeDtc('P04')).toThrow()
    expect(() => encodeDtc('X0420')).toThrow()
  })
})
