import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import {
  DEFAULT_VISIBLE,
  NO_KEY,
  PROVIDERS,
  extractProviders,
  formatAge,
  formatChartLabel,
  formatPct,
  formatReset,
  limitForModel,
  limitLabel,
  poolsOf,
  sourceStatusList,
  statusTextRu,
  toneFor,
  type HistoryRange,
  type HistoryResponse,
  type ProviderId,
  type ProviderView,
  type QuotaItemView,
  type Snapshot,
} from "./model"

interface ServerCache {
  snapshot: Snapshot | null
  error: string | null
  loading: boolean
  refreshing: boolean
  history: Partial<Record<HistoryRange, HistoryResponse>>
  historyLoading: boolean
  historyError: string | null
  requestSeq: number
  historySeq: number
}

const RPC_ID = "ai-limits"
const TRIGGER_KEY = "ai-limits-trigger"
const PANEL_ID = "details"
const POLL_MS = 60_000

const CHART_COLORS: Color[] = [
  "accent",
  "status-success",
  "status-warning",
  "status-info",
  "status-danger",
  "avatar-cyan",
  "avatar-orange",
  "avatar-yellow",
]

const RANGE_TABS = [
  { id: "24h", label: "24ч" },
  { id: "7d", label: "7д" },
  { id: "31d", label: "31д" },
]

function createCache(): ServerCache {
  return {
    snapshot: null,
    error: null,
    loading: false,
    refreshing: false,
    history: {},
    historyLoading: false,
    historyError: null,
    requestSeq: 0,
    historySeq: 0,
  }
}

/** The RPC route answers `{ output: { text } }`, and `text` holds the payload as JSON. */
function parseOutput(body: any): any {
  const text = (body?.output ?? body?.data?.output ?? body)?.text
  if (typeof text !== "string") throw new Error("Неожиданный ответ сервера")
  return JSON.parse(text)
}

function parseSnapshot(body: any): Snapshot {
  const data = parseOutput(body)
  if (!Array.isArray(data?.groups)) throw new Error("Неожиданный ответ сервера")
  return { ...data, extra: data.extra ?? {}, alerts: data.alerts ?? [], risks: data.risks ?? {}, sameOpenAIAccount: data.sameOpenAIAccount ?? null }
}

function parseHistory(body: any): HistoryResponse {
  const data = parseOutput(body)
  if (!Array.isArray(data?.series)) throw new Error("Неожиданный ответ сервера")
  return data
}

export default plugin.defineWindow(ctx => {
  const server = ctx.GetService("Server")
  const servers = ctx.GetService("Servers")
  const store = ctx.GetService("Store")
  const layout = ctx.GetService("Layout")
  const toast = ctx.GetService("Toast")
  const composer = ctx.GetService("Composer")

  const changed = ctx.CreateSignal()
  const visibleStore = store.Value<string[]>("visibleProviders", DEFAULT_VISIBLE)
  const caches = new Map<string, ServerCache>()

  let settingsOpen = false
  let activeRange: HistoryRange = "24h"
  let disposed = false

  function notify() {
    if (!disposed) changed.Fire()
  }

  function currentRemoteKey(): { key: string | null; reason: string | null } {
    const key = servers.Current()
    if (!key) return { key: null, reason: "Нет активного сервера" }
    const info = servers.List().find(item => item.key === key)
    if (!info) return { key: null, reason: "Сервер не найден" }
    if (info.isLocal || info.key === "local") {
      return { key: null, reason: "Доступно только для удаленного сервера OpenCode" }
    }
    if (info.state !== "ready") {
      return { key: null, reason: "Удаленный сервер не готов" }
    }
    const health = servers.Health(key)
    if (health?.incompatible) {
      return { key: null, reason: "Несовместимая версия удаленного сервера" }
    }
    if (!server.IsLive()) {
      return { key: null, reason: "Нет связи с удаленным сервером" }
    }
    return { key, reason: null }
  }

  function modelKey(): string {
    const model = composer.Model()
    return model ? `${model.providerId}/${model.modelId}` : ""
  }

  function currentLimit(cache: ServerCache | null, providers: ProviderView[]) {
    return limitForModel(providers, composer.Model(), cache?.snapshot?.sameOpenAIAccount ?? null)
  }

  function getCache(key: string): ServerCache {
    let cache = caches.get(key)
    if (!cache) {
      cache = createCache()
      caches.set(key, cache)
    }
    return cache
  }

  function normalizeVisible(raw: string[] | undefined): ProviderId[] {
    const allowed = new Set<string>(DEFAULT_VISIBLE)
    if (!Array.isArray(raw)) return [...DEFAULT_VISIBLE]
    const filtered = raw.filter((id): id is ProviderId => allowed.has(id))
    return filtered
  }

  async function loadSnapshot(forceRefresh: boolean) {
    const { key } = currentRemoteKey()
    if (!key) return
    const cache = getCache(key)
    const seq = ++cache.requestSeq
    if (forceRefresh) cache.refreshing = true
    else cache.loading = true
    cache.error = null
    notify()
    try {
      const method = forceRefresh ? "refresh" : "snapshot"
      const res = await server.RpcAsync(RPC_ID, method, {})
      if (cache.requestSeq !== seq) return
      if (!res.ok) {
        throw new Error(res.error || `Ошибка RPC (${res.status})`)
      }
      cache.snapshot = parseSnapshot(res.json)
      cache.error = null
      if (forceRefresh) {
        cache.history = {}
      }
    } catch (err) {
      if (cache.requestSeq !== seq) return
      const msg = err instanceof Error ? err.message : "Монитор лимитов недоступен"
      cache.error = msg
      if (forceRefresh) toast.Error("Не удалось обновить лимиты", msg)
    } finally {
      if (cache.requestSeq === seq) {
        cache.loading = false
        cache.refreshing = false
        notify()
      }
    }
  }

  async function loadHistory(range: HistoryRange, force = false) {
    const { key } = currentRemoteKey()
    if (!key) return
    const cache = getCache(key)
    if (!force && cache.history[range]) return
    const seq = ++cache.historySeq
    cache.historyLoading = true
    cache.historyError = null
    notify()
    try {
      const res = await server.RpcAsync(
        RPC_ID,
        "history",
        { range },
      )
      if (cache.historySeq !== seq) return
      if (!res.ok) {
        throw new Error(res.error || `Ошибка RPC (${res.status})`)
      }
      cache.history[range] = parseHistory(res.json)
      cache.historyError = null
    } catch (err) {
      if (cache.historySeq !== seq) return
      cache.historyError = err instanceof Error ? err.message : "История недоступна"
    } finally {
      if (cache.historySeq === seq) {
        cache.historyLoading = false
        notify()
      }
    }
  }

  const pollTimer = setInterval(() => {
    void loadSnapshot(false)
  }, POLL_MS)

  servers.Changed.Connect(() => {
    const { key } = currentRemoteKey()
    if (key) {
      const cache = getCache(key)
      if (!cache.snapshot && !cache.loading) void loadSnapshot(false)
    }
    notify()
  })

  visibleStore.Changed.Connect(() => {
    notify()
  })

  ctx.Disposing.Connect(() => {
    disposed = true
    clearInterval(pollTimer)
  })

  void loadSnapshot(false)

  function renderQuotaLine(item: QuotaItemView): UiNode {
    const reset = formatReset(item.reset) ?? ""
    return ui.col({ gap: 2 }, [
      ui.row({ align: "center", gap: 8 }, [
        ui.text(item.windowLabel, { size: 12, color: "text-base", w: 56, noWrap: true }),
        ui.progressBar({ grow: 1, height: 6, value: item.value, max: 100, tone: toneFor(item.value) }),
        ui.text(formatPct(item.value), {
          size: 12, mono: true, tabular: true, color: "text-strong", minW: 36, textAlign: "end", noWrap: true,
        }),
      ]),
      reset ? ui.text(reset, { size: 11, color: "text-weak" }) : null,
      item.riskEta !== undefined
        ? ui.text(`По прогнозу закончится через ${item.riskEta} ч`, { size: 11, color: "status-warning" })
        : null,
    ])
  }

  function renderLimitBlock(provider: ProviderView, title: string, items: QuotaItemView[], current: boolean): UiNode {
    return ui.col({
      key: `limit-${title}`,
      gap: 5,
      px: 8,
      py: 7,
      radius: 6,
      fill: current ? "surface-2" : undefined,
    }, [
      ui.row({ align: "center", gap: 8 }, [
        ui.icon(provider.icon as IconName, { size: 16, color: "icon-base" }),
        ui.text(title, { size: 13, weight: "medium", color: "text-strong", grow: 1, truncate: true }),
        current ? ui.badge({ text: "выбрана", variant: "success" }) : null,
        provider.blocked ? ui.badge({ text: "лимит", variant: "danger" }) : null,
        items.length === 0
          ? ui.text(provider.balanceText ?? statusTextRu(provider.status), {
              size: 12, mono: true, tabular: true, color: provider.balanceText ? "text-strong" : "text-weak", noWrap: true,
            })
          : null,
      ]),
      ...items.map(renderQuotaLine),
    ])
  }

  /** Every limit in full, the one the selected model spends first. */
  function renderLimits(cache: ServerCache | null, shown: ProviderView[], providers: ProviderView[]): UiNode {
    const limit = currentLimit(cache, providers)
    const currentTitle = limit ? ("pool" in limit ? limit.pool.title : limit.balance.name) : null
    const blocks = [...shown, ...providers.filter(p => !shown.includes(p))].flatMap(provider => {
      const pools = poolsOf(provider)
      const list = pools.length > 0 ? pools : [{ title: provider.name, items: [] as QuotaItemView[] }]
      return list
        .filter(x => shown.includes(provider) || x.title === currentTitle)
        .map(x => ({ provider, title: x.title, items: x.items }))
    })
    blocks.sort((a, b) => Number(b.title === currentTitle) - Number(a.title === currentTitle))
    const model = composer.Model()
    return ui.col({ gap: 4 }, [
      model && !limit
        ? ui.text(`Для модели ${model.name} лимит не отслеживается.`, { size: 12, color: "text-weak", wrap: true, px: 8 })
        : null,
      ...blocks.map(b => renderLimitBlock(b.provider, b.title, b.items, b.title === currentTitle)),
    ])
  }

  function renderSettingsView(view: View): UiNode {
    const visible = new Set(normalizeVisible(visibleStore.Get()))
    return ui.col({ gap: 8 }, [
      ui.row({ align: "center", gap: 6 }, [
        ui.iconButton({
          key: "ai-limits-back-settings",
          icon: "chevron-left",
          size: "small",
          variant: "ghost",
          label: "Назад",
          onPress: view.Handler(() => {
            settingsOpen = false
            notify()
          }),
        }),
        ui.text("Видимые провайдеры", { size: 13, weight: "semibold", color: "text-strong" }),
      ]),
      ui.divider(),
      ui.col({ gap: 4 }, PROVIDERS.map(meta =>
        ui.checkbox({
          key: `ai-limits-vis-${meta.id}`,
          text: meta.name,
          checked: visible.has(meta.id),
          onChange: view.Handler((event: UiEvent) => {
            const next = new Set(normalizeVisible(visibleStore.Get()))
            const checked = event.checked ?? !next.has(meta.id)
            if (checked) next.add(meta.id)
            else next.delete(meta.id)
            visibleStore.Set(DEFAULT_VISIBLE.filter(id => next.has(id)))
          }),
        }),
      )),
    ])
  }

  function renderSourcesList(snapshot: Snapshot | null): UiNode {
    const list = sourceStatusList(snapshot)
    return ui.col({ gap: 6 }, [
      ...list.map(item =>
        ui.row({ align: "center", justify: "between", gap: 8, py: 2 }, [
          ui.text(item.name, { size: 12, color: "text-base" }),
          ui.badge({
            text: item.statusText,
            variant: item.ok
              ? "success"
              : item.status === "empty" || item.status === "missing" || item.status === NO_KEY
                ? "warning"
                : "danger",
          }),
        ]),
      ),
      snapshot && snapshot.sameOpenAIAccount !== null
        ? ui.row({ align: "center", justify: "between", gap: 8, pt: 4 }, [
            ui.text("Аккаунт OpenAI (CLI = OpenCode)", { size: 11, color: "text-weak", grow: 1 }),
            ui.badge({
              text: snapshot.sameOpenAIAccount ? "совпадает" : "разный",
              variant: snapshot.sameOpenAIAccount ? "success" : "warning",
            }),
          ])
        : null,
    ])
  }

  function toggleLimits() {
    settingsOpen = false
    layout.TogglePanel(PANEL_ID)
    const { key } = currentRemoteKey()
    if (key && !getCache(key).snapshot && !getCache(key).loading) void loadSnapshot(false)
  }

  ctx.AddSlot({
    id: "trigger",
    // The sidebar is absent in some Desktop layouts; the composer is always on screen.
    at: "composer.toolbar",
    order: 20,
    render(view) {
      const { key, reason } = currentRemoteKey()
      const cache = key ? getCache(key) : null
      const providers = extractProviders(cache?.snapshot ?? null)
      const limit = reason ? null : currentLimit(cache, providers)
      const label = limitLabel(limit)
      const model = composer.Model()
      const help = reason
        ?? (limit ? `Остаток для ${model?.name}: ${label}` : `Остатки лимитов${model ? `. Для ${model.name} лимит не отслеживается` : ""}`)
      changed.Version()
      return ui.button({
        key: TRIGGER_KEY,
        icon: "usage" as IconName,
        size: "small",
        variant: "ghost",
        text: label,
        label: "Открыть или скрыть лимиты",
        help: help + ". Нажмите, чтобы увидеть все лимиты",
        onPress: view.Handler(toggleLimits),
      })
    },
  })

  ctx.AddPanel({
    id: PANEL_ID,
    title: "Использование AI",
    description: "Лимиты, прогнозы и история AI-провайдеров",
    icon: "usage" as IconName,
    order: 40,
    launcher: true,
    render(view) {
      const { key, reason } = currentRemoteKey()
      const cache = key ? getCache(key) : null
      if (key && cache && !cache.history[activeRange] && !cache.historyLoading && !cache.historyError) {
        void loadHistory(activeRange)
      }
      const version = JSON.stringify([
        changed.Version(),
        key,
        reason,
        activeRange,
        settingsOpen,
        modelKey(),
        visibleStore.Version(),
      ])
      return view.Memo("ai-limits-panel", version, () => {
        const snapshot = cache?.snapshot ?? null
        const providers = extractProviders(snapshot)
        if (settingsOpen) return ui.col({ pad: 14, scrollY: true, h: "full" }, [renderSettingsView(view)])
        const visible = normalizeVisible(visibleStore.Get())
        const shown = providers.filter(p => visible.includes(p.id) && p.status !== NO_KEY)
        const historyData = cache?.history[activeRange] ?? null
        const seriesList = historyData?.series ?? []
        const chartSeries = seriesList.slice(0, CHART_COLORS.length).map((s, idx) => ({
          name: s.label,
          values: s.points.map(([, v]) => v),
          color: CHART_COLORS[idx % CHART_COLORS.length],
        }))
        const longestPoints = seriesList.slice(0, CHART_COLORS.length).reduce<[number, number][]>(
          (best, s) => (s.points.length > best.length ? s.points : best),
          [],
        )
        const chartLabels = longestPoints.map(([ts]) => formatChartLabel(ts, activeRange))
        const riskEntries = Object.entries(snapshot?.risks ?? {})
        const busy = Boolean(cache?.loading || cache?.refreshing)

        return ui.col({ pad: 14, gap: 14, scrollY: true, h: "full" }, [
          ui.row({ align: "center", justify: "between", gap: 8 }, [
            ui.col({ gap: 2, grow: 1 }, [
              ui.text("Остатки лимитов", { size: 15, weight: "semibold", color: "text-strong" }),
              ui.text(
                reason ?? formatAge(snapshot?.ts),
                { size: 12, color: "text-weak" },
              ),
            ]),
            ui.iconButton({
              key: "ai-limits-settings",
              icon: "settings-gear",
              size: "small",
              variant: "ghost",
              label: "Настройки отображения",
              onPress: view.Handler(() => {
                settingsOpen = true
                notify()
              }),
            }),
            ui.button({
              key: "ai-limits-panel-refresh",
              icon: "refresh",
              size: "small",
              variant: "ghost",
              text: busy ? "Обновление..." : "Обновить",
              disabled: Boolean(reason) || busy,
              onPress: view.Handler(() => {
                void loadSnapshot(true)
                void loadHistory(activeRange, true)
              }),
            }),
          ]),
          reason
            ? ui.row({ gap: 8, align: "center", pad: 10, radius: 8, fill: "surface-2" }, [
                ui.icon("server", { size: 16, color: "icon-weak" }),
                ui.text(reason, { size: 12, color: "text-weak", wrap: true, grow: 1 }),
              ])
            : null,
          !reason && cache?.error
            ? ui.row({ gap: 8, align: "center", pad: 10, radius: 8, fill: "status-danger-bg" }, [
                ui.icon("warning", { size: 16, tone: "danger" }),
                ui.text(cache.error, { size: 12, color: "status-danger", wrap: true, grow: 1 }),
              ])
            : null,
          snapshot && !reason ? renderLimits(cache, shown, providers) : null,
          snapshot && !reason && !shown.length
            ? ui.text("Проверьте настройки видимых провайдеров.", { size: 12, color: "text-weak" })
            : null,
          snapshot && snapshot.alerts.length > 0
            ? ui.col({ gap: 4, pad: 10, radius: 8, fill: "status-danger-bg" }, [
                ui.text("Оповещения", { size: 12, weight: "semibold", color: "status-danger" }),
                ...snapshot.alerts.map(msg =>
                  ui.text(`- ${msg}`, { size: 12, color: "status-danger", wrap: true }),
                ),
              ])
            : null,
          riskEntries.length > 0
            ? ui.col({ gap: 4, pad: 10, radius: 8, fill: "status-warning-bg" }, [
                ui.text("Прогнозы исчерпания", { size: 12, weight: "semibold", color: "status-warning" }),
                ...riskEntries.map(([label, eta]) =>
                  ui.row({ justify: "between", align: "center", gap: 8 }, [
                    ui.text(label, { size: 12, color: "text-base", grow: 1 }),
                    ui.text(`через ${eta} ч`, { size: 12, mono: true, tabular: true, color: "status-warning" }),
                  ]),
                ),
              ])
            : null,
          ui.col({ gap: 8 }, [
            ui.row({ align: "center", justify: "between", gap: 8 }, [
              ui.text("История", { size: 13, weight: "semibold", color: "text-strong" }),
              ui.tabs({
                items: RANGE_TABS,
                value: activeRange,
                variant: "pill",
                size: "small",
                onChange: view.Handler((event: UiEvent) => {
                  const next = event.value as HistoryRange | undefined
                  if (next === "24h" || next === "7d" || next === "31d") {
                    activeRange = next
                    void loadHistory(next)
                    notify()
                  }
                }),
              }),
            ]),
            cache?.historyLoading && !historyData
              ? ui.text("Загрузка истории...", { size: 12, color: "text-weak" })
              : cache?.historyError
                ? ui.text(cache.historyError, { size: 12, color: "status-danger" })
                : chartSeries.length > 0
                  ? ui.col({ gap: 6 }, [
                      ui.chart({
                        kind: "line",
                        height: 180,
                        range: [0, 100],
                        labels: chartLabels,
                        series: chartSeries,
                      }),
                    ])
                  : ui.text("Нет данных за выбранный период.", { size: 12, color: "text-weak" }),
          ]),
          ui.divider(),
          ui.col({ gap: 6 }, [
            ui.text("Статус источников на сервере", { size: 13, weight: "semibold", color: "text-strong" }),
            renderSourcesList(snapshot),
          ]),
        ])
      })
    },
  })

  ctx.AddCommand({
    id: "limits",
    title: "Использование AI",
    description: "Открыть или скрыть панель лимитов и истории AI-провайдеров",
    slash: { name: "limits" },
    requiresSession: false,
    run: toggleLimits,
  })
})
