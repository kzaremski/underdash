<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import NotConnected from '../components/NotConnected.vue'
import type { Dtc, DtcKind } from '../obd/dtc'
import { connection, getClient, refreshMonitorStatus } from '../stores/connection'

const codes = ref<Dtc[] | null>(null)
const busy = ref(false)
const error = ref<string | null>(null)
const lastRead = ref<Date | null>(null)
const confirmingClear = ref(false)
const clearedNote = ref<string | null>(null)

const groups: { kind: DtcKind; title: string; help: string }[] = [
  { kind: 'stored', title: 'Stored', help: 'Confirmed faults. These turn on the check engine light.' },
  { kind: 'pending', title: 'Pending', help: 'Seen once, not yet confirmed. They clear on their own if the fault does not repeat.' },
  { kind: 'permanent', title: 'Permanent', help: 'Cannot be cleared by a scan tool. The car removes them after it verifies the repair.' },
]

const byKind = computed(() => {
  const map: Record<DtcKind, Dtc[]> = { stored: [], pending: [], permanent: [] }
  for (const c of codes.value ?? []) map[c.kind].push(c)
  return map
})

async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
  const client = getClient()
  if (!client) return
  busy.value = true
  error.value = null
  try {
    return await fn()
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
  }
}

async function readCodes() {
  await run(async () => {
    codes.value = await getClient()!.readAllDtcs()
    await refreshMonitorStatus()
    lastRead.value = new Date()
  })
}

async function clearCodes() {
  confirmingClear.value = false
  await run(async () => {
    const ok = await getClient()!.clearDtcs()
    clearedNote.value = ok ? 'Codes cleared. Readiness monitors have been reset.' : 'The vehicle rejected the clear request.'
  })
  await readCodes()
}

onMounted(() => {
  if (connection.status === 'connected') void readCodes()
})

const searchUrl = (code: string) => `https://www.google.com/search?q=${encodeURIComponent(`${code} OBD-II code`)}`
</script>

<template>
  <div class="stack">
    <h1>Scanner</h1>
    <NotConnected v-if="connection.status !== 'connected'" />

    <template v-else>
      <div class="card row summary">
        <div class="mil" :class="{ on: connection.monitor?.mil }">
          <span class="lamp" aria-hidden="true" />
          <div>
            <strong>Check engine light {{ connection.monitor?.mil ? 'on' : 'off' }}</strong>
            <div class="muted">
              {{ connection.monitor?.dtcCount ?? '?' }} confirmed code{{ connection.monitor?.dtcCount === 1 ? '' : 's' }} reported
            </div>
          </div>
        </div>
        <div class="row actions">
          <span v-if="lastRead" class="muted small">Read {{ lastRead.toLocaleTimeString() }}</span>
          <button class="primary" :disabled="busy" @click="readCodes">{{ busy ? 'Reading…' : 'Read codes' }}</button>
          <button class="danger" :disabled="busy" @click="confirmingClear = true">Clear codes</button>
        </div>
      </div>

      <div v-if="confirmingClear" class="card stack confirm">
        <strong>Clear all diagnostic codes?</strong>
        <p class="muted">
          This turns off the check engine light, erases freeze frame data and resets the readiness monitors. The car
          will not pass an emissions inspection until it finishes its drive cycles again. Clearing does not fix the
          underlying fault.
        </p>
        <div class="row">
          <button class="danger" @click="clearCodes">Clear codes</button>
          <button @click="confirmingClear = false">Cancel</button>
        </div>
      </div>

      <p v-if="error" class="card error">{{ error }}</p>
      <p v-if="clearedNote" class="card">{{ clearedNote }}</p>

      <template v-if="codes">
        <section v-for="g in groups" :key="g.kind" class="card stack">
          <div>
            <h2>{{ g.title }} <span class="muted count">{{ byKind[g.kind].length }}</span></h2>
            <p class="muted small help">{{ g.help }}</p>
          </div>
          <table v-if="byKind[g.kind].length">
            <tbody>
              <tr v-for="c in byKind[g.kind]" :key="c.code">
                <td class="code mono">{{ c.code }}</td>
                <td>
                  <span v-if="c.description">{{ c.description }}</span>
                  <span v-else class="muted">No description in the built-in table (likely manufacturer specific)</span>
                </td>
                <td class="lookup"><a :href="searchUrl(c.code)" target="_blank" rel="noopener">Look up</a></td>
              </tr>
            </tbody>
          </table>
          <p v-else class="muted">None</p>
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.summary {
  justify-content: space-between;
}

.mil {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.lamp {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--surface-2);
  border: 1px solid var(--border);
}

.mil.on .lamp {
  background: var(--warn);
  border-color: var(--warn);
  box-shadow: 0 0 10px var(--warn);
}

.actions {
  margin-left: auto;
}

.small {
  font-size: 0.85rem;
}

.help {
  margin: 0.25rem 0 0;
}

.count {
  font-weight: 400;
}

.confirm p {
  margin: 0;
}

.confirm {
  border-color: var(--danger);
}

.code {
  width: 6rem;
  font-weight: 600;
}

.lookup {
  width: 5rem;
  text-align: right;
}
</style>
