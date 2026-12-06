import { describe, expect, it } from 'vitest'
import { ObdClient } from '../src/obd/client'
import { PIDS } from '../src/obd/pids'
import { SimulatedTransport, defaultSimulatorSettings } from '../src/obd/simulator'

async function setup() {
  let t = 0
  const settings = { ...defaultSimulatorSettings(), latencyMs: 0 }
  const transport = new SimulatedTransport(settings, () => t)
  await transport.open()
  return { client: new ObdClient(transport), settings, advance: (s: number) => (t += s * 1000) }
}

describe('ObdClient against the simulator', () => {
  it('discovers supported PIDs across bitmap ranges', async () => {
    const { client } = await setup()
    const supported = await client.supportedPids()
    for (const p of PIDS) expect(supported.has(p.pid)).toBe(true)
    expect(supported.has(0x5c)).toBe(true) // requires walking 00 -> 20 -> 40
  })

  it('reads the VIN', async () => {
    const { client } = await setup()
    expect(await client.readVin()).toBe('1HGCM82633A004352')
  })

  it('reads monitor status and DTCs, and clear keeps permanent codes', async () => {
    const { client } = await setup()
    expect(await client.readMonitorStatus()).toEqual({ mil: true, dtcCount: 2 })
    const before = await client.readAllDtcs()
    expect(before.map((d) => `${d.kind}:${d.code}`)).toEqual([
      'stored:P0420', 'stored:P0171', 'pending:P0301', 'permanent:P0420',
    ])
    expect(before[0].description).toMatch(/Catalyst/)
    expect(await client.clearDtcs()).toBe(true)
    expect((await client.readAllDtcs()).map((d) => d.code)).toEqual(['P0420'])
    expect(await client.readMonitorStatus()).toEqual({ mil: false, dtcCount: 0 })
  })

  it('produces plausible values while driving', async () => {
    const { client, settings, advance } = await setup()
    settings.scenario = 'highway'
    await client.readPid(0x0c)
    advance(120)
    const speed = (await client.readPid(0x0d))!
    const rpm = (await client.readPid(0x0c))!
    const coolant = (await client.readPid(0x05))!
    expect(speed).toBeGreaterThan(90)
    expect(rpm).toBeGreaterThan(2000)
    expect(rpm).toBeLessThan(3500)
    expect(coolant).toBeGreaterThan(50)
  })

  it('reports zero rpm with the engine off', async () => {
    const { client, settings } = await setup()
    settings.scenario = 'engine-off'
    expect(await client.readPid(0x0c)).toBe(0)
    expect(await client.readPid(0x0d)).toBe(0)
  })

  it('returns null for unsupported PIDs', async () => {
    const { client } = await setup()
    expect(await client.readPid(0x99)).toBeNull()
  })
})
