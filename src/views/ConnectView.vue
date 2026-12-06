<script setup lang="ts">
import { computed, ref } from 'vue'
import type { DtcKind } from '../obd/dtc'
import type { DriveScenario } from '../obd/simulator'
import {
  ADAPTERS,
  connect,
  connection,
  disconnect,
  refreshMonitorStatus,
  simulatorSettings,
  type AdapterKind,
} from '../stores/connection'
import { decodeVin } from '../vin/decode'

const secure = window.isSecureContext
const decoded = computed(() => (connection.vin ? decodeVin(connection.vin) : null))

const scenarios: { value: DriveScenario; label: string }[] = [
  { value: 'engine-off', label: 'Key on, engine off' },
  { value: 'idle', label: 'Idling' },
  { value: 'city', label: 'City driving' },
  { value: 'highway', label: 'Highway cruise' },
]

const dtcKinds: DtcKind[] = ['stored', 'pending', 'permanent']
const newCode = ref<Record<DtcKind, string>>({ stored: '', pending: '', permanent: '' })
const codeError = ref<string | null>(null)

function addCode(kind: DtcKind) {
  const code = newCode.value[kind].trim().toUpperCase()
  if (!/^[PCBU][0-3][0-9A-F]{3}$/.test(code)) {
    codeError.value = `"${code}" is not a valid DTC (e.g. P0420).`
    return
  }
  codeError.value = null
  if (!simulatorSettings.dtcs[kind].includes(code)) simulatorSettings.dtcs[kind].push(code)
  newCode.value[kind] = ''
  void refreshMonitorStatus()
}

function removeCode(kind: DtcKind, code: string) {
  simulatorSettings.dtcs[kind] = simulatorSettings.dtcs[kind].filter((c) => c !== code)
  void refreshMonitorStatus()
}

function onConnect(kind: AdapterKind) {
  void connect(kind)
}
</script>

<template>
  <div class="stack">
    <h1>Connect</h1>

    <p v-if="!secure" class="card error">
      This page is not served over HTTPS or localhost. Browsers only expose Web Serial, WebUSB and Web Bluetooth in a
      secure context, so only the simulator will work.
    </p>
    <p v-if="connection.error" class="card error">{{ connection.error }}</p>

    <template v-if="connection.status !== 'connected'">
      <div class="adapters">
        <div v-for="a in ADAPTERS" :key="a.kind" class="card adapter">
          <h2>{{ a.label }}</h2>
          <p class="muted">{{ a.description }}</p>
          <p v-if="!a.available" class="muted small">This browser does not support it. Chrome and Edge do.</p>
          <p v-else-if="!a.implemented" class="muted small">Coming soon.</p>
          <button
            class="primary"
            :disabled="!a.available || !a.implemented || connection.status === 'connecting'"
            @click="onConnect(a.kind)"
          >
            {{ connection.status === 'connecting' && connection.kind === a.kind ? 'Connecting…' : 'Connect' }}
          </button>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="card stack">
        <div class="row">
          <h2>Vehicle</h2>
          <button class="danger" style="margin-left: auto" @click="disconnect()">Disconnect</button>
        </div>
        <table>
          <tbody>
            <tr>
              <th>VIN</th>
              <td>
                <template v-if="connection.vin">
                  <RouterLink :to="{ path: '/vin', query: { vin: connection.vin } }" class="mono">{{ connection.vin }}</RouterLink>
                  <span v-if="decoded" class="muted">
                    &nbsp;{{ [decoded.modelYear, decoded.manufacturer].filter(Boolean).join(' ') }}
                  </span>
                </template>
                <span v-else class="muted">Not reported (common on pre-2005 vehicles)</span>
              </td>
            </tr>
            <tr>
              <th>Check engine light</th>
              <td>
                <span v-if="!connection.monitor" class="muted">Unknown</span>
                <span v-else-if="connection.monitor.mil" class="error">On</span>
                <span v-else>Off</span>
                <template v-if="connection.monitor">
                  · {{ connection.monitor.dtcCount }} stored code{{ connection.monitor.dtcCount === 1 ? '' : 's' }}
                  · <RouterLink to="/scanner">Open scanner</RouterLink>
                </template>
              </td>
            </tr>
            <tr>
              <th>Supported sensors</th>
              <td>
                {{ connection.supportedPids.length }} PIDs ·
                <RouterLink to="/live">Live data</RouterLink>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="connection.kind === 'simulator'" class="card stack">
        <h2>Simulator</h2>
        <div class="row">
          <label class="row">
            Scenario
            <select v-model="simulatorSettings.scenario">
              <option v-for="s in scenarios" :key="s.value" :value="s.value">{{ s.label }}</option>
            </select>
          </label>
          <label class="row">
            Latency
            <input v-model.number="simulatorSettings.latencyMs" type="range" min="0" max="200" step="5" />
            <span class="mono">{{ simulatorSettings.latencyMs }} ms</span>
          </label>
        </div>
        <p v-if="codeError" class="error">{{ codeError }}</p>
        <div class="dtc-groups">
          <div v-for="kind in dtcKinds" :key="kind" class="stack dtc-group">
            <h3 class="cap">{{ kind[0].toUpperCase() + kind.slice(1) }} codes</h3>
            <div class="row">
              <span v-for="code in simulatorSettings.dtcs[kind]" :key="code" class="chip mono">
                {{ code }}
                <button aria-label="Remove" @click="removeCode(kind, code)">×</button>
              </span>
              <span v-if="!simulatorSettings.dtcs[kind].length" class="muted">None</span>
            </div>
            <form class="row" @submit.prevent="addCode(kind)">
              <input v-model="newCode[kind]" placeholder="P0420" maxlength="5" size="7" class="mono" />
              <button type="submit">Add</button>
            </form>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.adapters {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 1rem;
}

.adapter {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.adapter p {
  margin: 0;
}

.adapter button {
  margin-top: auto;
  align-self: flex-start;
}

.small {
  font-size: 0.85rem;
}

th {
  width: 12rem;
}

.dtc-groups {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 1rem;
}

.dtc-group {
  gap: 0.5rem;
}

.cap {
  font-size: 0.95rem;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 999px;
  padding: 0.1rem 0.25rem 0.1rem 0.6rem;
}

.chip button {
  border: none;
  background: none;
  padding: 0 0.35rem;
  color: var(--muted);
}

@media (max-width: 600px) {
  th {
    width: auto;
  }
}
</style>
