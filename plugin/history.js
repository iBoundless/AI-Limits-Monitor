export const RANGE_SECONDS = {
  "24h": 86400,
  "7d": 7 * 86400,
  "31d": 31 * 86400,
}

export const MAX_POINTS = 120

/**
 * Downsample an ordered array to at most maxPoints, preserving first and last items.
 * @template T
 * @param {T[]} points
 * @param {number} [maxPoints]
 * @returns {T[]}
 */
export function downsample(points, maxPoints = MAX_POINTS) {
  if (points.length <= maxPoints) return points
  if (maxPoints <= 1) return points.slice(-1)
  const result = []
  const lastIndex = points.length - 1
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.round((i * lastIndex) / (maxPoints - 1))
    result.push(points[idx])
  }
  return result
}

/**
 * Filter and downsample history samples from /history into per-quota series.
 * @param {Array<{ts?: number, groups?: Array<{source?: string, rows?: Array<[string, string, number, string|null]>}>}>} samples
 * @param {string} [range]
 * @param {number} [nowSec]
 */
export function buildHistory(samples, range = "24h", nowSec = Math.floor(Date.now() / 1000)) {
  const safeRange = Object.prototype.hasOwnProperty.call(RANGE_SECONDS, range) ? range : "24h"
  const cutoff = nowSec - RANGE_SECONDS[safeRange]
  const filtered = (Array.isArray(samples) ? samples : [])
    .filter(s => s && typeof s.ts === "number" && s.ts >= cutoff && Array.isArray(s.groups))
    .sort((a, b) => a.ts - b.ts)

  /** @type {Map<string, {id: string, source: string, name: string, window: string, label: string, points: [number, number][]}>} */
  const map = new Map()
  for (const sample of filtered) {
    for (const group of sample.groups) {
      if (!group || typeof group.source !== "string" || !Array.isArray(group.rows)) continue
      for (const row of group.rows) {
        if (!Array.isArray(row) || row.length < 3) continue
        const [name, windowName, value] = row
        if (typeof name !== "string" || typeof windowName !== "string" || typeof value !== "number") continue
        if (!Number.isFinite(value)) continue
        const id = `${group.source}:${name}:${windowName}`
        let entry = map.get(id)
        if (!entry) {
          const shortWin = windowName === "weekly" ? "7д" : windowName === "5h" ? "5ч" : windowName
          const label = group.source === "agy" ? `${name} · ${shortWin}` : `${name} ${shortWin}`
          entry = { id, source: group.source, name, window: windowName, label, points: [] }
          map.set(id, entry)
        }
        entry.points.push([sample.ts, value])
      }
    }
  }

  const series = Array.from(map.values()).map(entry => ({
    ...entry,
    points: downsample(entry.points, MAX_POINTS),
  }))

  return { range: safeRange, generatedAt: nowSec, series }
}
