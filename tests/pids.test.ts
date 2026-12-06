import { describe, expect, it } from 'vitest'
import { PIDS, PID_MAP, decodeSupportBitmap, encodeSupportBitmap } from '../src/obd/pids'

describe('PID formulas', () => {
  it('decodes known SAE J1979 examples', () => {
    expect(PID_MAP.get(0x0c)!.decode(Uint8Array.of(0x1a, 0xf8))).toBe(1726) // RPM
    expect(PID_MAP.get(0x05)!.decode(Uint8Array.of(0x7b))).toBe(83) // coolant
    expect(PID_MAP.get(0x0d)!.decode(Uint8Array.of(0x3c))).toBe(60) // speed
    expect(PID_MAP.get(0x06)!.decode(Uint8Array.of(0x80))).toBe(0) // fuel trim midpoint
    expect(PID_MAP.get(0x42)!.decode(Uint8Array.of(0x37, 0x46))).toBeCloseTo(14.15, 2) // voltage
  })

  it.each(PIDS.map((p) => [p.short, p] as const))('%s encode/decode round-trips', (_, def) => {
    const mid = (def.min + def.max) / 2
    const bytes = def.encode(mid)
    expect(bytes).toHaveLength(def.bytes)
    // One count of quantization error at most.
    const step = (def.max - def.min) / (def.bytes === 1 ? 255 : 65535)
    expect(Math.abs(def.decode(Uint8Array.from(bytes)) - mid)).toBeLessThanOrEqual(step + 1e-9)
  })
})

describe('support bitmaps', () => {
  it('decodes a real-world 01 00 response', () => {
    // BE 1F A8 13: a common response from a 2000s gasoline car.
    expect(decodeSupportBitmap(0, Uint8Array.of(0xbe, 0x1f, 0xa8, 0x13))).toEqual([
      0x01, 0x03, 0x04, 0x05, 0x06, 0x07, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x13, 0x15, 0x1c, 0x1f, 0x20,
    ])
  })

  it('round-trips', () => {
    const pids = [0x41, 0x42, 0x46, 0x5c, 0x60]
    expect(decodeSupportBitmap(0x40, Uint8Array.from(encodeSupportBitmap(0x40, pids)))).toEqual(pids)
  })
})
