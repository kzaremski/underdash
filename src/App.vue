<script setup lang="ts">
import { connection } from './stores/connection'
import { logger } from './stores/logger'
import { settings } from './stores/settings'
</script>

<template>
  <header class="topbar">
    <div class="inner">
      <RouterLink to="/" class="brand">underdash</RouterLink>
      <nav>
        <RouterLink to="/">Connect</RouterLink>
        <RouterLink to="/scanner">Scanner</RouterLink>
        <RouterLink to="/live">Live data</RouterLink>
        <RouterLink to="/vin">VIN</RouterLink>
      </nav>
      <div class="right">
        <span v-if="logger.recording" class="rec" title="Recording">● REC</span>
        <span class="status" :class="connection.status">
          <span class="dot" />
          {{ connection.status === 'connected' ? `${connection.kind === 'simulator' ? 'Simulator' : 'Connected'}` : connection.status === 'connecting' ? 'Connecting…' : 'Not connected' }}
        </span>
        <select v-model="settings.units" aria-label="Units">
          <option value="imperial">Imperial</option>
          <option value="metric">Metric</option>
        </select>
      </div>
    </div>
  </header>
  <main class="page">
    <RouterView />
  </main>
</template>

<style scoped>
.topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}

.inner {
  max-width: 1200px;
  margin: 0 auto;
  padding: 0.6rem 16px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1.25rem;
}

.brand {
  font-weight: 700;
  font-family: var(--mono);
  color: var(--text);
  text-decoration: none;
}

nav {
  display: flex;
  gap: 0.25rem;
  overflow-x: auto;
}

nav a {
  color: var(--muted);
  text-decoration: none;
  padding: 0.3rem 0.6rem;
  border-radius: var(--radius);
  white-space: nowrap;
}

nav a.router-link-exact-active {
  color: var(--text);
  background: var(--surface-2);
}

.right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.right select {
  padding: 0.25rem 0.4rem;
}

.status {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--muted);
  font-size: 0.9rem;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--muted);
}

.status.connected .dot {
  background: var(--ok);
}

.status.connecting .dot {
  background: var(--warn);
}

.rec {
  color: var(--danger);
  font-weight: 600;
  font-size: 0.85rem;
}
</style>
