<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { connection } from '../stores/connection'
import { decodeVin, normalizeVin } from '../vin/decode'

const route = useRoute()
const router = useRouter()

const input = ref(typeof route.query.vin === 'string' ? route.query.vin : (connection.vin ?? ''))
const vin = computed(() => normalizeVin(input.value))
const decoded = computed(() => (vin.value.length ? decodeVin(vin.value) : null))

// Keep the VIN in the URL so a decode can be linked or bookmarked.
watch(vin, (v) => {
  if (v.length === 17) void router.replace({ query: { vin: v } })
})

function useVehicleVin() {
  if (connection.vin) input.value = connection.vin
}

const sections = computed(() => {
  const d = decoded.value
  if (!d || d.vin.length !== 17) return []
  return [
    { label: 'WMI', range: '1–3', value: d.wmi, meaning: [d.manufacturer ?? 'Unknown manufacturer', d.country, d.region].filter(Boolean).join(' · ') },
    { label: 'VDS', range: '4–8', value: d.vds.slice(0, 5), meaning: 'Vehicle attributes (model, body, engine, restraints). Manufacturer-specific.' },
    { label: 'Check digit', range: '9', value: d.vin[8], meaning: d.checkDigit?.ok ? 'Valid' : `Expected ${d.checkDigit?.expected}` },
    {
      label: 'Model year',
      range: '10',
      value: d.vin[9],
      meaning: d.modelYear ? `${d.modelYear}${d.modelYears.length > 1 ? ` (code also used for ${d.modelYears.filter((y) => y !== d.modelYear).join(', ')})` : ''}` : 'Invalid code',
    },
    { label: 'Plant', range: '11', value: d.plantCode, meaning: 'Assembly plant code. Manufacturer-specific.' },
    { label: 'Serial', range: '12–17', value: d.serial, meaning: 'Production sequence number' },
  ]
})
</script>

<template>
  <div class="stack">
    <h1>VIN decoder</h1>

    <div class="card stack">
      <div class="row">
        <input
          v-model="input"
          class="mono vin-input"
          placeholder="17-character VIN"
          maxlength="25"
          spellcheck="false"
          autocomplete="off"
          aria-label="VIN"
        />
        <button v-if="connection.vin && vin !== connection.vin" @click="useVehicleVin">Use connected vehicle</button>
      </div>
      <div v-if="decoded" class="chars mono" aria-hidden="true">
        <span
          v-for="(c, i) in decoded.vin.padEnd(17, '·').slice(0, 17)"
          :key="i"
          :class="{ wmi: i < 3, vds: i >= 3 && i < 8, check: i === 8, vis: i > 8, bad: i === 8 && decoded.checkDigit && !decoded.checkDigit.ok }"
        >{{ c }}</span>
      </div>
      <ul v-if="decoded?.issues.length" class="issues">
        <li v-for="(issue, i) in decoded.issues" :key="i" :class="issue.level === 'error' ? 'error' : 'warn'">
          {{ issue.message }}
        </li>
      </ul>
      <p v-else-if="decoded?.valid" class="ok">Structurally valid VIN.</p>
    </div>

    <div v-if="sections.length" class="card">
      <table>
        <thead>
          <tr>
            <th>Field</th>
            <th>Position</th>
            <th>Value</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="s in sections" :key="s.label">
            <td>{{ s.label }}</td>
            <td class="muted">{{ s.range }}</td>
            <td class="mono">{{ s.value }}</td>
            <td>{{ s.meaning }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <p class="muted note">
      Decoded offline from the VIN structure. Make, model, trim and engine are encoded in the manufacturer-specific
      VDS and need a lookup database to decode.
    </p>
  </div>
</template>

<style scoped>
.vin-input {
  flex: 1;
  min-width: 0;
  font-size: 1.2rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.chars {
  display: grid;
  grid-template-columns: repeat(17, minmax(0, 1fr));
  gap: 2px;
  font-size: 1.05rem;
  text-align: center;
}

.chars span {
  padding: 0.35rem 0;
  border-radius: 4px;
  background: var(--surface-2);
  border-bottom: 3px solid transparent;
}

.chars .wmi {
  border-bottom-color: var(--accent);
}

.chars .vds {
  border-bottom-color: var(--muted);
}

.chars .check {
  border-bottom-color: var(--ok);
}

.chars .check.bad {
  border-bottom-color: var(--danger);
  color: var(--danger);
}

.chars .vis {
  border-bottom-color: var(--warn);
}

.issues {
  margin: 0;
  padding-left: 1.2rem;
}

.warn {
  color: var(--warn);
}

.ok {
  color: var(--ok);
  margin: 0;
}

.note {
  font-size: 0.9rem;
}

@media (max-width: 500px) {
  .chars {
    font-size: 0.8rem;
  }
}
</style>
