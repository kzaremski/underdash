import { reactive, ref } from 'vue'
import { PID_MAP } from '../obd/pids'
import { displayUnit, formatValue, type UnitSystem } from '../units'
import { getClient, onDisconnect } from './connection'
import { settings } from './settings'

export interface Point {
  /** Epoch milliseconds. */
  t: number
  v: number | null
}

export interface SessionRow {
  t: number
  values: Record<number, number | null>
}

/** How much history the live charts keep, independent of recording. */
const LIVE_WINDOW_MS = 10 * 60 * 1000
/** Hard cap on a recording so a forgotten tab can't exhaust memory (~a few hours at typical rates). */
const MAX_SESSION_ROWS = 200_000

export const logger = reactive({
  polling: false,
  recording: false,
  recordStartedAt: null as number | null,
  sessionRows: 0,
  /** Full sweeps of the selected PIDs per second. */
  sweepRate: 0,
  latest: {} as Record<number, number | null>,
  error: null as string | null,
})

// Large buffers stay out of Vue's reactivity; `version` tells charts to redraw.
const live = new Map<number, Point[]>()
let session: SessionRow[] = []
export const version = ref(0)

export function liveSeries(pid: number): readonly Point[] {
  return live.get(pid) ?? []
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

let loopRunning = false

async function loop() {
  if (loopRunning) return
  loopRunning = true
  try {
    while (logger.polling) {
      const client = getClient()
      if (!client) break
      const pids = [...settings.loggedPids]
      if (pids.length === 0) {
        logger.sweepRate = 0
        await sleep(250)
        continue
      }
      const sweepStart = Date.now()
      const row: SessionRow = { t: sweepStart, values: {} }
      for (const pid of pids) {
        if (!logger.polling) break
        const v = await client.readPid(pid)
        const t = Date.now()
        row.values[pid] = v
        logger.latest[pid] = v
        let series = live.get(pid)
        if (!series) live.set(pid, (series = []))
        series.push({ t, v })
        const cutoff = t - LIVE_WINDOW_MS
        if (series[0].t < cutoff) series.splice(0, series.findIndex((p) => p.t >= cutoff))
      }
      if (logger.recording) {
        session.push(row)
        logger.sessionRows = session.length
        if (session.length >= MAX_SESSION_ROWS) stopRecording()
      }
      const elapsed = Date.now() - sweepStart
      logger.sweepRate = elapsed > 0 ? 1000 / elapsed : 0
      version.value++
    }
  } catch (e) {
    // A read failing because we just disconnected is not an error worth showing.
    if (logger.polling) logger.error = e instanceof Error ? e.message : String(e)
    logger.polling = false
    logger.recording = false
  } finally {
    loopRunning = false
  }
}

export function startPolling() {
  logger.error = null
  logger.polling = true
  void loop()
}

/** Stops live polling unless a recording needs it. */
export function stopPolling() {
  if (!logger.recording) logger.polling = false
}

export function startRecording() {
  session = []
  logger.sessionRows = 0
  logger.recordStartedAt = Date.now()
  logger.recording = true
  startPolling()
}

export function stopRecording() {
  logger.recording = false
}

export function clearSession() {
  session = []
  logger.sessionRows = 0
  logger.recordStartedAt = null
}

export function clearLive() {
  live.clear()
  logger.latest = {}
  version.value++
}

onDisconnect(() => {
  logger.polling = false
  logger.recording = false
  logger.sweepRate = 0
})

function csvCell(s: string) {
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV of the recorded session in the given unit system. Columns are every PID that appears in the session. */
export function sessionCsv(units: UnitSystem): string {
  // Object keys of numeric PIDs iterate in ascending order, so order columns by the user's selection first.
  const present = new Set(session.flatMap((r) => Object.keys(r.values).map(Number)))
  const pids = [...new Set([...settings.loggedPids, ...present])].filter((p) => present.has(p) && PID_MAP.has(p))
  const defs = pids.map((p) => PID_MAP.get(p)!)
  const start = session[0]?.t ?? 0
  const header = ['timestamp', 'elapsed_s', ...defs.map((d) => `${d.short} (${displayUnit(d, units)})`)]
  const lines = [header.map(csvCell).join(',')]
  for (const row of session) {
    const cells = [
      new Date(row.t).toISOString(),
      ((row.t - start) / 1000).toFixed(3),
      ...defs.map((d) => {
        const v = row.values[d.pid]
        return v === undefined || v === null ? '' : formatValue(d, v, units)
      }),
    ]
    lines.push(cells.join(','))
  }
  return lines.join('\n') + '\n'
}
