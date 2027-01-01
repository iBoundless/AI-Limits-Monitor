// Renders the Desktop GUI against a stub host, so a crash or a missing provider shows up here.
import test from "node:test"
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { limits } from "./rpc.js"

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "@opencode/plugin") return { url: "stub:plugin", shortCircuit: true }
    if (spec === "@opencode/ui") return { url: "stub:ui", shortCircuit: true }
    if (spec === "./model") return next("./model.ts", ctx)
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url === "stub:plugin") return { format: "module", shortCircuit: true, source: "export default {defineWindow: f => f}" }
    if (url === "stub:ui") return { format: "module", shortCircuit: true,
      source: "export default new Proxy({}, {get: (_, kind) => (...args) => ({kind, args})})" }
    return next(url, ctx)
  },
})
const setup = (await import("./gui/init.ts")).default

const now = Math.floor(Date.now() / 1000)
const reset = new Date(Date.now() + 3600e3).toISOString()
const snapshot = {
  ts: now, alerts: [], risks: {}, sameOpenAIAccount: null,
  groups: [
    { source: "codex", status: "ok", blocked: false, rows: [["Codex", "5h", 71, reset], ["Codex", "weekly", 52, reset]] },
    { source: "claude", status: "ok", blocked: false, rows: [["Claude", "5h", 94, reset], ["Claude", "weekly", 8, reset]] },
    { source: "agy", status: "ok", blocked: false, rows: [["Gemini Models", "weekly", 85, reset], ["Gemini Models", "5h", 97, null], ["Claude and GPT models", "weekly", 96, null], ["Claude and GPT models", "5h", 99, null]] },
  ],
  extra: { deepseek: { status: "ok", values: { USD: 3.55 } }, "kimi-code-plan-global": { status: "нет активного ключа" } },
}
const history = { range: "24h", generatedAt: now, series: Array.from({ length: 8 }, (_, i) =>
  ({ id: `s${i}`, source: "x", name: "n", window: "5h", label: `Ряд ${i}`, points: [[now - 60, 50], [now, 40]] })) }

const good = method => ({ text: JSON.stringify(method === "history" ? history : snapshot) })

async function mount(info, reply = good) {
  const calls = [], ui = {}
  let version = 0
  const signal = () => ({ Connect() {}, Fire() { version++ }, Version: () => version })
  const state = { model: { providerId: "claude-agent", modelId: "opus", name: "Opus" } }
  const services = {
    Composer: { Model: () => state.model },
    Server: { IsLive: () => true, RpcAsync: async (id, method) => {
      assert.equal(id, limits.id); assert.ok(limits.methods[method]); calls.push(method)
      // The real wire format: POST /api/rpc/<id>/<method> answers {"output": ...}.
      const json = { output: reply(method) }
      return { ok: true, status: 200, text: JSON.stringify(json), json }
    } },
    Servers: { Current: () => "srv", List: () => [{ key: "srv", state: "ready", isLocal: false, ...info }], Health: () => null, Changed: signal() },
    Store: { Value: (_, initial) => ({ Get: () => initial, Set() {}, Version: () => 0, Changed: signal() }) },
    Layout: { TogglePanel(id) { state.panel = state.panel === id ? null : id } }, Toast: { Error() {} },
  }
  let dispose
  setup({
    GetService: name => services[name], CreateSignal: signal, Disposing: { Connect: f => { dispose = f } },
    AddSlot: s => { ui.slot = s }, AddPanel: s => { ui.panel = s }, AddCommand: s => { ui.command = s },
  })
  const view = { Memo: (_k, _v, f) => f(), Handler: f => f }
  const settle = () => new Promise(r => setTimeout(r, 10))
  await settle()
  const draw = async name => { ui[name].render(view, {}); await settle(); return JSON.stringify(ui[name].render(view, {})) }
  return { ui, calls, draw, state, button: compact => ui.slot.render(view, {compact}).args[0], dispose: () => dispose() }
}

test("remote server: button and panel show the remaining limits", async () => {
  const app = await mount({})
  try {
    assert.equal(app.ui.slot.at, "composer.toolbar")
    assert.equal(app.ui.command.slash.name, "limits")
    assert.match(await app.draw("slot"), /"5ч 94% · 7д 8%"/)
    const panel = await app.draw("panel")
    for (const text of ["Claude", "Codex", "Antigravity", "$3.55"]) assert.ok(panel.includes(text), text)
    assert.ok(!panel.split('"История"')[0].includes("Kimi"), "provider without a key is hidden")
    for (let i = 0; i < 8; i++) assert.ok(panel.includes(`Ряд ${i}`), `series ${i}`)
    assert.deepEqual(app.calls, ["snapshot", "history"])
  } finally { app.dispose() }
})

test("local server: no RPC at all", async () => {
  const app = await mount({ isLocal: true })
  try {
    assert.match(await app.draw("panel"), /Доступно только для удаленного сервера/)
    await app.draw("panel")
    assert.deepEqual(app.calls, [])
  } finally { app.dispose() }
})

test("unexpected answer: a message instead of a crash", async () => {
  const app = await mount({}, () => ({ text: "{}" }))
  try {
    for (const name of ["slot", "panel"]) await app.draw(name)
    assert.match(await app.draw("panel"), /Неожиданный ответ сервера/)
  } finally { app.dispose() }
})

test("the button follows the selected model; the panel lists every window", async () => {
  const app = await mount({})
  try {
    const cases = [
      ["claude-agent", "opus", "5ч 94% · 7д 8%"],
      ["codex-default", "gpt-6.3-astra", "5ч 71% · 7д 52%"],
      ["antigravity", "gemini-4-neon-high", "5ч 97% · 7д 85%"],
      ["antigravity", "claude-opus-5-5-low", "5ч 99% · 7д 96%"],
      ["deepseek", "deepseek-flash", "$3.55"],
      ["openai", "gpt-6.3-astra", "Лимиты"],
      ["lmstudio", "qwen", "Лимиты"],
    ]
    for (const [providerId, modelId, label] of cases) {
      app.state.model = { providerId, modelId, name: modelId }
      for (const compact of [true, false]) {
        const button = app.button(compact)
        assert.equal(button.text, label)
        button.onPress({})
        assert.equal(app.state.panel, app.ui.panel.id)
        app.ui.command.run()
        assert.equal(app.state.panel, null)
      }
    }
    app.state.model = { providerId: "antigravity", modelId: "gemini-4-neon-high", name: "Gemini" }
    const panel = await app.draw("panel")
    for (const pct of [94, 8, 71, 52, 97, 85, 99, 96]) assert.ok(panel.includes(`"${pct}%"`), `${pct}%`)
    assert.equal(panel.match(/"5 часов"/g).length, 4)
    assert.equal(panel.match(/"Неделя"/g).length, 4)
    assert.ok(panel.includes("сброс через"))
    assert.equal(panel.match(/"выбрана"/g).length, 1)
    assert.ok(panel.indexOf("Antigravity: Gemini") < panel.indexOf('"Claude"'), "selected model first")
  } finally { app.dispose() }
})
