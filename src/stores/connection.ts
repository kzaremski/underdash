import { reactive } from 'vue'
import { ObdClient, type MonitorStatus } from '../obd/client'
import { SimulatedTransport, defaultSimulatorSettings } from '../obd/simulator'
import type { ObdTransport } from '../obd/transport'

export type AdapterKind = 'simulator' | 'serial' | 'usb' | 'bluetooth'

export interface AdapterOption {
  kind: AdapterKind
  label: string
  description: string
  /** Browser exposes the API. */
  available: boolean
  /** A transport exists for it in this codebase. */
  implemented: boolean
}

const nav = navigator as Navigator & { serial?: unknown; usb?: unknown; bluetooth?: unknown }

export const ADAPTERS: AdapterOption[] = [
  {
    kind: 'simulator',
    label: 'Simulator',
    description: 'A virtual car with live sensor data and fault codes. No hardware needed.',
    available: true,
    implemented: true,
  },
  {
    kind: 'serial',
    label: 'USB serial (Web Serial)',
    description: 'ELM327 USB cables and Bluetooth Classic adapters paired as a serial port.',
    available: 'serial' in nav,
    implemented: false,
  },
  {
    kind: 'bluetooth',
    label: 'Bluetooth LE (Web Bluetooth)',
    description: 'BLE ELM327 adapters (Vgate, OBDLink CX, and most cheap clones).',
    available: 'bluetooth' in nav,
    implemented: false,
  },
  {
    kind: 'usb',
    label: 'USB (WebUSB)',
    description: 'Adapters with USB-serial chips the OS has not claimed with a driver.',
    available: 'usb' in nav,
    implemented: false,
  },
]

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected'

export const connection = reactive({
  status: 'disconnected' as ConnectionStatus,
  kind: null as AdapterKind | null,
  error: null as string | null,
  vin: null as string | null,
  monitor: null as MonitorStatus | null,
  supportedPids: [] as number[],
})

/** Reactive so the simulator panel can change scenario and fault codes live. */
export const simulatorSettings = reactive(defaultSimulatorSettings())

// Kept outside reactive state: the client holds a promise queue and a transport.
let client: ObdClient | null = null

export function getClient(): ObdClient | null {
  return client
}

function createTransport(kind: AdapterKind): ObdTransport {
  switch (kind) {
    case 'simulator':
      return new SimulatedTransport(simulatorSettings)
    default:
      throw new Error(`${ADAPTERS.find((a) => a.kind === kind)?.label} is not implemented yet.`)
  }
}

const listeners = new Set<() => void>()
/** Register cleanup to run before the connection closes (e.g. stop the logger). */
export function onDisconnect(fn: () => void) {
  listeners.add(fn)
}

export async function connect(kind: AdapterKind) {
  if (connection.status !== 'disconnected') return
  connection.status = 'connecting'
  connection.error = null
  connection.kind = kind
  try {
    const transport = createTransport(kind)
    await transport.open()
    client = new ObdClient(transport)
    connection.supportedPids = [...(await client.supportedPids())].sort((a, b) => a - b)
    connection.vin = await client.readVin()
    connection.monitor = await client.readMonitorStatus()
    connection.status = 'connected'
  } catch (e) {
    connection.error = e instanceof Error ? e.message : String(e)
    await disconnect()
  }
}

export async function disconnect() {
  listeners.forEach((fn) => fn())
  const c = client
  client = null
  connection.status = 'disconnected'
  connection.kind = null
  connection.vin = null
  connection.monitor = null
  connection.supportedPids = []
  await c?.close().catch(() => undefined)
}

export async function refreshMonitorStatus() {
  if (client) connection.monitor = await client.readMonitorStatus()
}
