import { describeDtc, parseDtcPayload, type Dtc, type DtcKind } from './dtc'
import { PID_MAP, decodeSupportBitmap } from './pids'
import type { ObdTransport } from './transport'

export interface MonitorStatus {
  /** Malfunction indicator lamp ("check engine light") is on. */
  mil: boolean
  /** Number of confirmed emission-related DTCs. */
  dtcCount: number
}

const DTC_SERVICES: Record<DtcKind, number> = { stored: 0x03, pending: 0x07, permanent: 0x0a }

/**
 * Vehicle-level OBD-II operations on top of a transport.
 *
 * Requests are serialized: ELM327-style adapters handle one command at a time,
 * so the scanner and the logger must never interleave queries.
 */
export class ObdClient {
  private queue: Promise<unknown> = Promise.resolve()
  private transport: ObdTransport

  constructor(transport: ObdTransport) {
    this.transport = transport
  }

  get transportName() {
    return this.transport.name
  }

  private query(service: number, data: number[] = []): Promise<Uint8Array | null> {
    const run = this.queue.then(() => this.transport.query(service, data))
    this.queue = run.catch(() => undefined)
    return run
  }

  /** Walk the 00/20/40/... bitmaps and return every supported service 01 PID. */
  async supportedPids(): Promise<Set<number>> {
    const supported = new Set<number>()
    for (let base = 0x00; base <= 0xc0; base += 0x20) {
      const res = await this.query(0x01, [base])
      if (!res || res[0] !== base || res.length < 5) break
      for (const pid of decodeSupportBitmap(base, res.subarray(1, 5))) supported.add(pid)
      // The last PID of each range says whether the next range exists.
      if (!supported.has(base + 0x20)) break
    }
    return supported
  }

  /** Read and decode one service 01 PID. Returns null if unsupported or unknown. */
  async readPid(pid: number): Promise<number | null> {
    const def = PID_MAP.get(pid)
    if (!def) return null
    const res = await this.query(0x01, [pid])
    if (!res || res[0] !== pid || res.length < 1 + def.bytes) return null
    return def.decode(res.subarray(1, 1 + def.bytes))
  }

  async readMonitorStatus(): Promise<MonitorStatus | null> {
    const res = await this.query(0x01, [0x01])
    if (!res || res[0] !== 0x01 || res.length < 2) return null
    return { mil: (res[1] & 0x80) !== 0, dtcCount: res[1] & 0x7f }
  }

  async readDtcs(kind: DtcKind): Promise<Dtc[]> {
    const res = await this.query(DTC_SERVICES[kind])
    if (!res) return []
    return parseDtcPayload(res).map((code) => ({ code, kind, description: describeDtc(code) }))
  }

  async readAllDtcs(): Promise<Dtc[]> {
    const out: Dtc[] = []
    for (const kind of ['stored', 'pending', 'permanent'] as const) out.push(...(await this.readDtcs(kind)))
    return out
  }

  /**
   * Service 04: clear DTCs and freeze frame data, turn off the MIL. This also
   * resets readiness monitors, so the car will not pass an emissions test
   * until it completes its drive cycles again.
   */
  async clearDtcs(): Promise<boolean> {
    return (await this.query(0x04)) !== null
  }

  /** Service 09 PID 02. Payload is [0x02, frameCount, ...17 ASCII bytes]. */
  async readVin(): Promise<string | null> {
    const res = await this.query(0x09, [0x02])
    if (!res || res[0] !== 0x02 || res.length < 2 + 17) return null
    const vin = String.fromCharCode(...res.subarray(res.length - 17))
    return vin.replace(/[^A-Z0-9]/gi, '').toUpperCase() || null
  }

  close() {
    return this.transport.close()
  }
}
