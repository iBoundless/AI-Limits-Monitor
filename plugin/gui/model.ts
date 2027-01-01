export type LimitRow = [name: string, window: string, value: number, reset: string | null]

export interface LimitGroup {
  source: string
  status: string
  rows: LimitRow[]
  blocked?: boolean
}

export interface ExtraEntry {
  status: string
  values?: Record<string, number>
}

export interface Snapshot {
  ts?: number
  groups: LimitGroup[]
  extra: Record<string, ExtraEntry>
  alerts: string[]
  risks: Record<string, number>
  sameOpenAIAccount: boolean | null
}

export type HistoryRange = "24h" | "7d" | "31d"

export interface HistorySeries {
  id: string
  source: string
  name: string
  window: string
  label: string
  points: [number, number][]
}

export interface HistoryResponse {
  range: HistoryRange
  generatedAt: number
  series: HistorySeries[]
}

export type ProviderId = "claude" | "codex" | "antigravity" | "kimi" | "zai" | "deepseek"

export interface ProviderMeta {
  id: ProviderId
  name: string
  icon: ProviderId
  kind: "quota" | "balance"
  sourceKey: string
}

export const PROVIDERS: ProviderMeta[] = [
  { id: "claude", name: "Claude", icon: "claude", kind: "quota", sourceKey: "claude" },
  { id: "codex", name: "Codex", icon: "codex", kind: "quota", sourceKey: "codex" },
  { id: "antigravity", name: "Antigravity", icon: "antigravity", kind: "quota", sourceKey: "agy" },
  { id: "kimi", name: "Kimi", icon: "kimi", kind: "quota", sourceKey: "kimi-code-plan-global" },
  { id: "zai", name: "Z.AI", icon: "zai", kind: "quota", sourceKey: "zai-coding-plan" },
  { id: "deepseek", name: "DeepSeek", icon: "deepseek", kind: "balance", sourceKey: "deepseek" },
]

/** Status the server collector reports for a provider without an active key. */
export const NO_KEY = "нет активного ключа"

export const DEFAULT_VISIBLE: ProviderId[] = PROVIDERS.map(p => p.id)

export interface QuotaItemView {
  name: string
  window: string
  windowLabel: string
  label: string
  value: number
  reset: string | null
  riskEta?: number
}

export interface ProviderView {
  id: ProviderId
  name: string
  icon: ProviderId
  kind: "quota" | "balance"
  status: string
  blocked: boolean
  items: QuotaItemView[]
  minValue: number | null
  balanceText: string | null
  balances: Record<string, number>
}

export interface SourceStatusView {
  key: string
  name: string
  status: string
  statusText: string
  ok: boolean
}

export function windowLabel(windowName: string): string {
  if (windowName === "5h") return "5 часов"
  if (windowName === "weekly") return "Неделя"
  if (windowName === "primary") return "основной"
  if (windowName === "secondary") return "доп."
  if (windowName === "remaining") return "остаток"
  if (windowName === "TIME_LIMIT") return "лимит времени"
  if (windowName === "TOKENS_LIMIT") return "токены"
  return windowName
}

export function statusTextRu(status: string | undefined): string {
  if (!status) return "нет данных"
  if (status === "ok") return "работает"
  if (status === "empty") return "нет данных"
  if (status === "missing") return "CLI не найден"
  if (status === "timeout") return "таймаут"
  if (status === "permission") return "нет доступа"
  if (status === "error") return "ошибка"
  return status
}

export function toneFor(pct: number): "danger" | "warning" | "success" {
  if (pct < 10) return "danger"
  if (pct < 25) return "warning"
  return "success"
}

export function formatPct(value: number): string {
  const clamped = Math.max(0, Math.min(100, value))
  const rounded = Math.round(clamped)
  return `${rounded}%`
}

export function formatBalance(values: Record<string, number> | undefined): string | null {
  if (!values || typeof values !== "object") return null
  const parts: string[] = []
  if (typeof values.USD === "number" && Number.isFinite(values.USD)) {
    parts.push(`$${values.USD.toFixed(2)}`)
  }
  if (typeof values.CNY === "number" && Number.isFinite(values.CNY)) {
    parts.push(`¥${values.CNY.toFixed(2)}`)
  }
  for (const [k, v] of Object.entries(values)) {
    if (k === "USD" || k === "CNY") continue
    if (typeof v === "number" && Number.isFinite(v)) {
      parts.push(`${v.toFixed(2)} ${k}`)
    }
  }
  return parts.length > 0 ? parts.join(" · ") : null
}

export function formatReset(iso: string | null | undefined, nowMs = Date.now()): string | null {
  if (!iso) return null
  const target = Date.parse(iso)
  if (!Number.isFinite(target)) return null
  const diffSec = Math.floor((target - nowMs) / 1000)
  if (diffSec <= 0) return "скоро"
  const days = Math.floor(diffSec / 86400)
  const hours = Math.floor((diffSec % 86400) / 3600)
  const mins = Math.floor((diffSec % 3600) / 60)
  if (days > 0) return `сброс через ${days}д ${hours}ч`
  if (hours > 0) return `сброс через ${hours}ч ${mins}м`
  return `сброс через ${Math.max(1, mins)}м`
}

export function formatAge(tsSec: number | null | undefined, nowMs = Date.now()): string {
  if (typeof tsSec !== "number" || !Number.isFinite(tsSec)) return "не обновлялось"
  const diffSec = Math.max(0, Math.floor(nowMs / 1000 - tsSec))
  if (diffSec < 45) return "только что"
  const mins = Math.floor(diffSec / 60)
  if (mins < 60) return `${mins} мин назад`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} ч назад`
  const days = Math.floor(hours / 24)
  return `${days} д назад`
}

export function formatChartLabel(tsSec: number, range: HistoryRange): string {
  const d = new Date(tsSec * 1000)
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  if (range === "24h") return `${hh}:${mm}`
  const dd = String(d.getDate()).padStart(2, "0")
  const mo = String(d.getMonth() + 1).padStart(2, "0")
  return `${dd}.${mo}`
}

export function extractProviders(snapshot: Snapshot | null): ProviderView[] {
  const groupBySource = new Map<string, LimitGroup>()
  for (const g of snapshot?.groups ?? []) {
    if (g && typeof g.source === "string") groupBySource.set(g.source, g)
  }
  const extra = snapshot?.extra ?? {}
  const risks = snapshot?.risks ?? {}

  return PROVIDERS.map(meta => {
    if (meta.sourceKey === "claude" || meta.sourceKey === "codex" || meta.sourceKey === "agy") {
      const group = groupBySource.get(meta.sourceKey)
      const items: QuotaItemView[] = []
      for (const row of group?.rows ?? []) {
        if (!Array.isArray(row) || row.length < 3) continue
        const [name, win, val, reset] = row
        if (typeof name !== "string" || typeof win !== "string" || typeof val !== "number") continue
        if (!Number.isFinite(val)) continue
        const winRu = windowLabel(win)
        const riskKey = `${name} ${win}`
        const riskEta = typeof risks[riskKey] === "number" ? risks[riskKey] : undefined
        items.push({
          name,
          window: win,
          windowLabel: winRu,
          label: meta.sourceKey === "agy" ? `${name} · ${winRu}` : winRu,
          value: Math.max(0, Math.min(100, val)),
          reset: typeof reset === "string" ? reset : null,
          riskEta,
        })
      }
      // Same order everywhere: the pools as reported, each with its 5-hour window first.
      const pools = [...new Set(items.map(i => i.name))]
      const rank = (i: QuotaItemView) => pools.indexOf(i.name) * 2 + (i.window === "5h" ? 0 : 1)
      items.sort((a, b) => rank(a) - rank(b))
      const minValue = items.length > 0 ? Math.min(...items.map(i => i.value)) : null
      return {
        id: meta.id,
        name: meta.name,
        icon: meta.icon,
        kind: meta.kind,
        status: group?.status ?? "empty",
        blocked: group?.blocked === true,
        items,
        minValue,
        balanceText: null,
        balances: {},
      }
    }

    const entry = extra[meta.sourceKey]
    const values = entry?.values && typeof entry.values === "object" ? entry.values : {}
    if (meta.kind === "balance") {
      return {
        id: meta.id,
        name: meta.name,
        icon: meta.icon,
        kind: "balance",
        status: entry?.status ?? "empty",
        blocked: false,
        items: [],
        minValue: null,
        balanceText: formatBalance(values),
        balances: values,
      }
    }

    const items: QuotaItemView[] = Object.entries(values)
      .filter(([, v]) => typeof v === "number" && Number.isFinite(v))
      .map(([k, v]) => {
        const winRu = windowLabel(k)
        return {
          name: meta.name,
          window: k,
          windowLabel: winRu,
          label: winRu,
          value: Math.max(0, Math.min(100, v)),
          reset: null,
        }
      })
    const minValue = items.length > 0 ? Math.min(...items.map(i => i.value)) : null
    return {
      id: meta.id,
      name: meta.name,
      icon: meta.icon,
      kind: "quota",
      status: entry?.status ?? "empty",
      blocked: false,
      items,
      minValue,
      balanceText: null,
      balances: {},
    }
  })
}

export interface PoolView {
  provider: ProviderView
  /** The quota pool, such as `Gemini Models`. */
  name: string
  title: string
  items: QuotaItemView[]
}

/** The quota pools of a provider: one for Claude and Codex, one per model family for Antigravity. */
export function poolsOf(provider: ProviderView): PoolView[] {
  const names = [...new Set(provider.items.map(i => i.name))]
  return names.map(name => ({
    provider,
    name,
    title: names.length > 1 || provider.id === "antigravity"
      ? `${provider.name}: ${name.replace(/ models$/i, "").replace(" and ", " и ")}`
      : provider.name,
    items: provider.items.filter(i => i.name === name),
  }))
}

export type ModelLimit = { pool: PoolView } | { balance: ProviderView }

/** The limit the selected model spends, or null when the monitor does not track one for it. */
export function limitForModel(
  providers: ProviderView[],
  model: { providerId: string; modelId: string } | null | undefined,
  sameOpenAIAccount: boolean | null,
): ModelLimit | null {
  if (!model) return null
  const pool = (id: ProviderId, match?: RegExp): ModelLimit | null => {
    const provider = providers.find(p => p.id === id)
    const found = provider && poolsOf(provider).find(x => !match || match.test(x.name))
    return found ? { pool: found } : null
  }
  switch (model.providerId) {
    case "claude-agent": return pool("claude")
    case "codex-default": return pool("codex")
    // The monitor reads the Codex CLI account; OpenCode's own login may be a different one.
    case "openai": return sameOpenAIAccount === true ? pool("codex") : null
    case "antigravity":
      if (/^gemini-/i.test(model.modelId)) return pool("antigravity", /gemini/i)
      if (/^(claude|gpt)-/i.test(model.modelId)) return pool("antigravity", /claude|gpt/i)
      return null
    case "deepseek": {
      const provider = providers.find(p => p.id === "deepseek")
      return provider?.balanceText ? { balance: provider } : null
    }
    default: return null
  }
}

/** Desktop may request compact mode even on a wide toolbar. Keep both periods. */
export function limitLabel(limit: ModelLimit | null): string {
  if (!limit) return "Лимиты"
  if ("balance" in limit) return limit.balance.balanceText ?? "Лимиты"
  const part = (i: QuotaItemView) =>
    `${i.window === "5h" ? "5ч" : i.window === "weekly" ? "7д" : i.windowLabel} ${formatPct(i.value)}`
  return limit.pool.items.map(part).join(" · ")
}

export function sourceStatusList(snapshot: Snapshot | null): SourceStatusView[] {
  const groupBySource = new Map<string, LimitGroup>()
  for (const g of snapshot?.groups ?? []) {
    if (g && typeof g.source === "string") groupBySource.set(g.source, g)
  }
  const extra = snapshot?.extra ?? {}

  return PROVIDERS.map(meta => {
    const status =
      meta.sourceKey === "claude" || meta.sourceKey === "codex" || meta.sourceKey === "agy"
        ? groupBySource.get(meta.sourceKey)?.status ?? "empty"
        : extra[meta.sourceKey]?.status ?? "empty"
    return {
      key: meta.sourceKey,
      name: meta.name,
      status,
      statusText: statusTextRu(status),
      ok: status === "ok",
    }
  })
}
