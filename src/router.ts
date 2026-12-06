import { createRouter, createWebHashHistory } from 'vue-router'
import ConnectView from './views/ConnectView.vue'

// Hash history so the build works from any static host or a local file path.
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'connect', component: ConnectView },
    { path: '/scanner', name: 'scanner', component: () => import('./views/ScannerView.vue') },
    { path: '/live', name: 'live', component: () => import('./views/LiveDataView.vue') },
    { path: '/vin', name: 'vin', component: () => import('./views/VinView.vue') },
  ],
})
