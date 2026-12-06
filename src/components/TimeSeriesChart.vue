<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Point } from '../stores/logger'

const props = defineProps<{
  points: readonly Point[]
  /** Bump to redraw; the points array is mutated in place for performance. */
  version: number
  windowMs: number
  /** Physical limits; the axis auto-scales to the data inside these. */
  min: number
  max: number
  convert: (v: number) => number
  precision: number
}>()

const canvas = ref<HTMLCanvasElement>()
let observer: ResizeObserver | null = null
let frame = 0

function niceSpan(lo: number, hi: number): [number, number] {
  if (hi - lo < 1e-6) {
    const pad = Math.max(1, Math.abs(hi) * 0.05)
    return [lo - pad, hi + pad]
  }
  const pad = (hi - lo) * 0.1
  return [lo - pad, hi + pad]
}

function draw() {
  const el = canvas.value
  if (!el) return
  const dpr = window.devicePixelRatio || 1
  const { width, height } = el.getBoundingClientRect()
  if (width === 0 || height === 0) return
  if (el.width !== Math.round(width * dpr) || el.height !== Math.round(height * dpr)) {
    el.width = Math.round(width * dpr)
    el.height = Math.round(height * dpr)
  }
  const ctx = el.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)

  const css = getComputedStyle(el)
  const grid = css.getPropertyValue('--chart-grid').trim()
  const line = css.getPropertyValue('--chart-line').trim()
  const muted = css.getPropertyValue('--muted').trim()

  const now = Date.now()
  const t0 = now - props.windowMs
  const visible = props.points.filter((p) => p.t >= t0)
  const values = visible.flatMap((p) => (p.v === null ? [] : [props.convert(p.v)]))
  const physLo = props.convert(props.min)
  const physHi = props.convert(props.max)
  let [lo, hi] = values.length ? niceSpan(Math.min(...values), Math.max(...values)) : [physLo, physHi]
  lo = Math.max(lo, physLo)
  hi = Math.min(hi, physHi)
  if (hi <= lo) hi = lo + 1

  const left = 44
  const right = 8
  const top = 6
  const bottom = 6
  const w = width - left - right
  const h = height - top - bottom
  const x = (t: number) => left + ((t - t0) / props.windowMs) * w
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * h

  ctx.font = '11px ui-monospace, monospace'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 1
  const step = (hi - lo) / 3
  const digits = Math.min(3, Math.max(props.precision, Math.ceil(-Math.log10(step))))
  for (let i = 0; i <= 3; i++) {
    const v = lo + ((hi - lo) * i) / 3
    const yy = Math.round(y(v)) + 0.5
    ctx.strokeStyle = grid
    ctx.beginPath()
    ctx.moveTo(left, yy)
    ctx.lineTo(width - right, yy)
    ctx.stroke()
    ctx.fillStyle = muted
    ctx.fillText(v.toFixed(Math.max(0, digits)), left - 6, yy)
  }

  ctx.strokeStyle = line
  ctx.lineWidth = 1.75
  ctx.lineJoin = 'round'
  ctx.beginPath()
  let pen = false
  for (const p of visible) {
    if (p.v === null) {
      pen = false
      continue
    }
    const px = x(p.t)
    const py = y(props.convert(p.v))
    if (pen) ctx.lineTo(px, py)
    else ctx.moveTo(px, py)
    pen = true
  }
  ctx.stroke()
}

function schedule() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(draw)
}

watch(() => [props.version, props.windowMs, props.convert], schedule)

onMounted(() => {
  observer = new ResizeObserver(schedule)
  if (canvas.value) observer.observe(canvas.value)
  schedule()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(frame)
})
</script>

<template>
  <canvas ref="canvas" class="chart" />
</template>

<style scoped>
.chart {
  display: block;
  width: 100%;
  height: 110px;
}
</style>
