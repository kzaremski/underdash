/// <reference types="vitest/config" />
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Relative base so the build can be served from any subpath (e.g. GitHub Pages).
  base: './',
  plugins: [vue()],
  test: {
    include: ['tests/**/*.test.ts'],
  },
})
