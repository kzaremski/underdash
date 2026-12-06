import { reactive, watch } from 'vue'
import type { UnitSystem } from '../units'

const KEY = 'underdash:settings'

interface Settings {
  units: UnitSystem
  /** Service 01 PIDs selected in the data logger. */
  loggedPids: number[]
}

function load(): Settings {
  const defaults: Settings = { units: 'imperial', loggedPids: [0x0c, 0x0d, 0x05, 0x04, 0x11, 0x42] }
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...defaults, ...JSON.parse(raw) }
  } catch {
    // Storage blocked or corrupt; fall back to defaults.
  }
  return defaults
}

export const settings = reactive(load())

watch(
  settings,
  (s) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(s))
    } catch {
      // Not persisting is acceptable.
    }
  },
  { deep: true },
)
