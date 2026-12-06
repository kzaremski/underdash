<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import NotConnected from '../components/NotConnected.vue'
import TimeSeriesChart from '../components/TimeSeriesChart.vue'
import { PID_MAP, pidHex, type PidDefinition } from '../obd/pids'
import { connection } from '../stores/connection'
import {
  clearLive,
  clearSession,
  liveSeries,
  logger,
  sessionCsv,
  startPolling,
  startRecording,
  stopPolling,
  stopRecording,
  version,
} from '../stores/logger'
import { settings } from '../stores/settings'
import { displayUnit, formatValue, toDisplay } from '../units'

const windows = [
  { ms: 60_000, label: '1 min' },
  { ms: 5 * 60_000, label: '5 min' },
  { ms: 10 * 60_000, label: '10 min' },
]
const windowMs = ref(60_000)
const pickerOpen = ref(false)

const available = computed<PidDefinition[]>(() =>
  connection.supportedPids.flatMap((pid) => {
    const def = PID_MAP.get(pid)
    return def ? [def] : []
  }),
)
const selected = computed<PidDefinition[]>(() =>
  settings.loggedPids.flatMap((pid) => {
    const def = PID_MAP.get(pid)
    return def && connection.supportedPids.includes(pid) ? [def] : []
  }),
)

function toggle(pid: number) {
  const i = settings.loggedPids.indexOf(pid)
  if (i >= 0) settings.loggedPids.splice(i, 1)
  else settings.loggedPids.push(pid)
}

// One converter per PID per unit system, stable across renders so charts only redraw on data.
const converters = computed(() => {
  const units = settings.units
  return new Map(selected.value.map((d) => [d.pid, (v: number) => toDisplay(d, v, units)]))
})

const now = ref(Date.now())
const ticker = setInterval(() => (now.value = Date.now()), 1000)
const elapsed = computed(() => {
  if (!logger.recordStartedAt) return '0:00'
  const s = Math.floor((now.value - logger.recordStartedAt) / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
})

const recordedDuration = ref<string | null>(null)
watch(
  () => logger.recording,
  (rec, was) => {
    if (was && !rec) recordedDuration.value = elapsed.value
    if (rec) recordedDuration.value = null
  },
)

function exportCsv() {
  const blob = new Blob([sessionCsv(settings.units)], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const stamp = new Date(logger.recordStartedAt ?? Date.now()).toISOString().replace(/[:.]/g, '-').slice(0, 19)
  a.href = url
  a.download = `underdash-${stamp}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

watch(
  () => connection.status,
  (s) => {
    if (s === 'connected') startPolling()
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  clearInterval(ticker)
  stopPolling()
})
</script>

<template>
  <div class="stack">
    <div class="row">
      <h1>Live data</h1>
      <span v-if="connection.status === 'connected'" class="muted rate">
        {{ logger.sweepRate.toFixed(1) }} samples/s per sensor
      </span>
    </div>

    <NotConnected v-if="connection.status !== 'connected'" />

    <template v-else>
      <div class="card row toolbar">
        <button v-if="!logger.recording" class="primary" @click="startRecording">● Record</button>
        <button v-else class="danger" @click="stopRecording">■ Stop</button>
        <span class="mono">{{ logger.recording ? elapsed : recordedDuration ?? '' }}</span>
        <span class="muted">{{ logger.sessionRows.toLocaleString() }} rows</span>
        <button :disabled="logger.recording || logger.sessionRows === 0" @click="exportCsv">Export CSV</button>
        <button :disabled="logger.recording || logger.sessionRows === 0" @click="clearSession">Discard</button>
        <span class="spacer" />
        <label class="row">
          Window
          <select v-model.number="windowMs">
            <option v-for="w in windows" :key="w.ms" :value="w.ms">{{ w.label }}</option>
          </select>
        </label>
        <button @click="clearLive">Reset charts</button>
        <button @click="pickerOpen = !pickerOpen">{{ pickerOpen ? 'Done' : `Sensors (${selected.length})` }}</button>
      </div>

      <p v-if="logger.error" class="card error">{{ logger.error }}</p>

      <div v-if="pickerOpen" class="card stack">
        <p class="muted hint">
          Every sensor is a separate request to the car, so each one you add lowers the sample rate of all the others.
          A typical ELM327 manages 10–20 requests per second in total.
        </p>
        <div class="picker">
          <label v-for="d in available" :key="d.pid" class="pick">
            <input type="checkbox" :checked="settings.loggedPids.includes(d.pid)" @change="toggle(d.pid)" />
            <span>{{ d.name }}</span>
            <span class="muted mono">01 {{ pidHex(d.pid) }}</span>
          </label>
        </div>
      </div>

      <div v-if="selected.length" class="tiles">
        <div v-for="d in selected" :key="d.pid" class="card tile">
          <div class="head">
            <span class="name" :title="d.name">{{ d.name }}</span>
          </div>
          <div class="value">
            <span class="mono num">{{ formatValue(d, logger.latest[d.pid], settings.units) }}</span>
            <span class="muted unit">{{ displayUnit(d, settings.units) }}</span>
          </div>
          <TimeSeriesChart
            :points="liveSeries(d.pid)"
            :version="version"
            :window-ms="windowMs"
            :min="d.min"
            :max="d.max"
            :convert="converters.get(d.pid)!"
            :precision="d.precision"
          />
        </div>
      </div>
      <div v-else class="card empty">
        No sensors selected. <button @click="pickerOpen = true">Choose sensors</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.rate {
  margin-left: auto;
  font-size: 0.9rem;
}

.toolbar {
  gap: 0.6rem;
}

.spacer {
  flex: 1;
}

.hint {
  margin: 0;
  font-size: 0.9rem;
}

.picker {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 0.25rem 1rem;
}

.pick {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.25rem 0;
}

.pick .mono {
  margin-left: auto;
  font-size: 0.8rem;
}

.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 1rem;
}

.tile {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.75rem;
  min-width: 0;
}

.name {
  color: var(--muted);
  font-size: 0.9rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: block;
}

.value {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
}

.num {
  font-size: 1.9rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.unit {
  font-size: 0.95rem;
}

@media (max-width: 400px) {
  .tiles {
    grid-template-columns: 1fr;
  }
}
</style>
