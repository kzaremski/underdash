import { encodeDtc, type DtcKind } from './dtc'
import { PIDS, PID_MAP, encodeSupportBitmap } from './pids'
import type { ObdTransport } from './transport'
import { ObdTransportError } from './transport'

export type DriveScenario = 'engine-off' | 'idle' | 'city' | 'highway'

export interface SimulatorSettings {
  scenario: DriveScenario
  vin: string
  /** Simulated round-trip per request, roughly what an ELM327 over Bluetooth takes. */
  latencyMs: number
  dtcs: Record<DtcKind, string[]>
}

export function defaultSimulatorSettings(): SimulatorSettings {
  return {
    scenario: 'city',
    // Widely published sample VIN with a valid check digit; not tied to a real person.
    vin: '1HGCM82633A004352',
    latencyMs: 35,
    dtcs: { stored: ['P0420', 'P0171'], pending: ['P0301'], permanent: ['P0420'] },
  }
}

const AMBIENT_C = 18
const BARO_KPA = 101
const IDLE_RPM = 760
const TANK_GRAMS = 50 * 740 // 50 L of gasoline
/** Engine rpm per km/h for gears 1-5, and the speed at which each gear starts. */
const GEARS = [
  { from: 0, rpmPerKmh: 100 },
  { from: 18, rpmPerKmh: 58 },
  { from: 35, rpmPerKmh: 40 },
  { from: 55, rpmPerKmh: 31 },
  { from: 75, rpmPerKmh: 25 },
]

interface VehicleState {
  running: boolean
  runSeconds: number
  speed: number
  rpm: number
  throttle: number
  load: number
  maf: number
  map: number
  timing: number
  coolant: number
  oil: number
  iat: number
  stft: number
  fuelGrams: number
  milKm: number
}

const noise = (amplitude: number) => (Math.random() * 2 - 1) * amplitude
const approach = (current: number, target: number, tauSeconds: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-dt / tauSeconds))

/** Target speed for a scenario at time t (seconds since engine start). */
function targetSpeed(scenario: DriveScenario, t: number): number {
  switch (scenario) {
    case 'engine-off':
    case 'idle':
      return 0
    case 'highway':
      return t < 20 ? (t / 20) * 105 : 105 + 6 * Math.sin(t / 25)
    case 'city': {
      // 70 s loop: idle at a light, pull away, cruise, brake.
      const p = t % 70
      if (p < 10) return 0
      if (p < 22) return ((p - 10) / 12) * 50
      if (p < 55) return 50 + 5 * Math.sin(p / 4)
      if (p < 65) return 50 * (1 - (p - 55) / 10)
      return 0
    }
  }
}

/**
 * A deliberately simple 2.0 L four-cylinder gasoline car. It produces
 * plausible, internally consistent numbers for UI work; it is not a physics
 * model. It answers at the byte level so the real decode path is exercised.
 */
export class SimulatedTransport implements ObdTransport {
  readonly name = 'Simulator'
  private settings: SimulatorSettings
  private now: () => number
  private lastStep = 0
  private open_ = false
  private state: VehicleState = {
    running: false, runSeconds: 0, speed: 0, rpm: 0, throttle: 0, load: 0, maf: 0,
    map: BARO_KPA, timing: 0, coolant: AMBIENT_C, oil: AMBIENT_C, iat: AMBIENT_C,
    stft: 0, fuelGrams: TANK_GRAMS * 0.62, milKm: 0,
  }

  /** `settings` may be a reactive object; it is read on every request. */
  constructor(settings: SimulatorSettings, now: () => number = () => performance.now()) {
    this.settings = settings
    this.now = now
  }

  async open() {
    this.open_ = true
    this.lastStep = this.now()
  }

  async close() {
    this.open_ = false
  }

  async query(service: number, data: readonly number[] = []): Promise<Uint8Array | null> {
    if (!this.open_) throw new ObdTransportError('Simulator is not connected')
    const latency = this.settings.latencyMs
    if (latency > 0) await new Promise((r) => setTimeout(r, latency * (0.8 + Math.random() * 0.4)))
    this.advance()
    const res = this.respond(service, data)
    return res ? Uint8Array.from(res) : null
  }

  private advance() {
    const t = this.now()
    let dt = (t - this.lastStep) / 1000
    this.lastStep = t
    // Integrate in small steps so long gaps (tab in background) stay stable.
    while (dt > 0) {
      const step = Math.min(dt, 0.25)
      this.step(step)
      dt -= step
    }
  }

  private step(dt: number) {
    const s = this.state
    const scenario = this.settings.scenario
    const running = scenario !== 'engine-off'

    if (running && !s.running) s.runSeconds = 0
    s.running = running

    if (!running) {
      s.speed = 0
      s.rpm = 0
      s.throttle = 0
      s.load = 0
      s.maf = 0
      s.map = BARO_KPA
      s.timing = 0
      s.stft = 0
      s.coolant = approach(s.coolant, AMBIENT_C, 900, dt)
      s.oil = approach(s.oil, AMBIENT_C, 1200, dt)
      s.iat = approach(s.iat, AMBIENT_C, 300, dt)
      return
    }

    s.runSeconds += dt
    const target = targetSpeed(scenario, s.runSeconds)
    const accel = Math.max(-12, Math.min(8, (target - s.speed) * 1.5)) // km/h per s
    s.speed = Math.max(0, s.speed + accel * dt)

    const gear = [...GEARS].reverse().find((g) => s.speed >= g.from) ?? GEARS[0]
    const wheelRpm = s.speed * gear.rpmPerKmh
    s.rpm = approach(s.rpm, Math.max(IDLE_RPM, wheelRpm) + noise(15), 0.3, dt)

    const cruiseDemand = s.speed * 0.25
    s.throttle = Math.max(0, Math.min(100, (accel > 0 ? accel * 6 : 0) + cruiseDemand + 3 + noise(0.3)))
    s.load = Math.max(15, Math.min(100, 18 + s.throttle * 0.75 + noise(1.5)))
    // Air mass: rev/s / 2 * displacement (L) * air density (g/L) * volumetric efficiency.
    s.maf = (s.rpm / 120) * 2.0 * 1.2 * (s.load / 100)
    s.map = Math.min(BARO_KPA, 28 + s.load * 0.72)
    s.timing = 8 + s.rpm / 450 - s.load / 12 + noise(0.5)

    const lean = this.settings.dtcs.stored.includes('P0171')
    s.stft = noise(3) + (lean ? 6 : 0)
    s.coolant = approach(s.coolant, 90, 140, dt) + noise(0.05)
    s.oil = approach(s.oil, 98, 420, dt)
    s.iat = approach(s.iat, AMBIENT_C + 14 - Math.min(10, s.speed / 8), 60, dt)
    s.fuelGrams = Math.max(0, s.fuelGrams - (s.maf / 14.7) * dt)
    if (this.milOn()) s.milKm += (s.speed / 3600) * dt
  }

  private milOn() {
    return this.settings.dtcs.stored.length > 0
  }

  private supportedPids(): number[] {
    return [0x01, ...PIDS.map((p) => p.pid)]
  }

  private respond(service: number, data: readonly number[]): number[] | null {
    switch (service) {
      case 0x01:
        return this.respondCurrentData(data[0])
      case 0x03:
        return this.dtcPayload('stored')
      case 0x07:
        return this.dtcPayload('pending')
      case 0x0a:
        return this.dtcPayload('permanent')
      case 0x04:
        // Permanent DTCs survive a clear until the monitor passes on its own.
        this.settings.dtcs.stored = []
        this.settings.dtcs.pending = []
        this.state.milKm = 0
        return []
      case 0x09:
        if (data[0] === 0x02) return [0x02, 0x01, ...Array.from(this.settings.vin, (c) => c.charCodeAt(0))]
        return null
      default:
        return null
    }
  }

  private dtcPayload(kind: DtcKind): number[] {
    return this.settings.dtcs[kind].flatMap((code) => encodeDtc(code))
  }

  private respondCurrentData(pid: number | undefined): number[] | null {
    if (pid === undefined) return null
    const supported = this.supportedPids()

    if (pid % 0x20 === 0) {
      // Support bitmaps: advertise the next range only if something in it (or beyond) is supported.
      const max = Math.max(...supported)
      if (pid > max) return null
      const withNext = pid + 0x20 < max ? [...supported, pid + 0x20] : supported
      return [pid, ...encodeSupportBitmap(pid, withNext)]
    }

    if (pid === 0x01) {
      const count = Math.min(0x7f, this.settings.dtcs.stored.length)
      return [0x01, (this.milOn() ? 0x80 : 0) | count, 0x07, 0x65, 0x00]
    }

    const def = PID_MAP.get(pid)
    if (!def) return null
    const value = this.physicalValue(pid)
    return value === null ? null : [pid, ...def.encode(value)]
  }

  private physicalValue(pid: number): number | null {
    const s = this.state
    switch (pid) {
      case 0x04: return s.load
      case 0x05: return s.coolant
      case 0x06: return s.stft
      case 0x07: return this.settings.dtcs.stored.includes('P0171') ? 12.5 : 2.3
      case 0x0b: return s.map
      case 0x0c: return s.rpm
      case 0x0d: return s.speed
      case 0x0e: return s.timing
      case 0x0f: return s.iat
      case 0x10: return s.maf
      case 0x11: return s.throttle
      case 0x1f: return s.running ? s.runSeconds : 0
      case 0x21: return s.milKm
      case 0x2f: return (s.fuelGrams / TANK_GRAMS) * 100
      case 0x33: return BARO_KPA
      case 0x42: return s.running ? 14.15 + noise(0.08) : 12.45 + noise(0.02)
      case 0x46: return AMBIENT_C
      case 0x5c: return s.oil
      default: return null
    }
  }
}
