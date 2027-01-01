import { Plugin } from "@opencode/plugin"
import { Rpc } from "@opencode/plugin/rpc"
import { limits } from "./rpc.js"
import { buildHistory } from "./history.js"

const BASE_URL = "http://127.0.0.1:8765"

function pickSnapshot(data) {
  const { ts, groups, extra, alerts, risks, sameOpenAIAccount } = data || {}
  return {
    ts,
    groups: Array.isArray(groups) ? groups : [],
    extra: extra && typeof extra === "object" ? extra : {},
    alerts: Array.isArray(alerts) ? alerts : [],
    risks: risks && typeof risks === "object" ? risks : {},
    sameOpenAIAccount: typeof sameOpenAIAccount === "boolean" ? sameOpenAIAccount : null,
  }
}

export default Plugin.define({
  id: "ai-limits",
  async setup(ctx) {
    await ctx.rpc.register(Rpc.define(limits), {
      snapshot: async () => {
        const res = await fetch(`${BASE_URL}/limits`, {
          redirect: "error",
          signal: AbortSignal.timeout(25000),
        })
        if (!res.ok) throw Error("AI Limits unavailable")
        return { text: JSON.stringify(pickSnapshot(await res.json())) }
      },
      refresh: async () => {
        const res = await fetch(`${BASE_URL}/refresh`, {
          method: "POST",
          headers: { "X-AI-Limits": "1" },
          redirect: "error",
          signal: AbortSignal.timeout(30000),
        })
        if (!res.ok) throw Error("AI Limits refresh unavailable")
        return { text: JSON.stringify(pickSnapshot(await res.json())) }
      },
      history: async (input) => {
        const range = input?.range ?? "24h"
        const res = await fetch(`${BASE_URL}/history`, {
          redirect: "error",
          signal: AbortSignal.timeout(25000),
        })
        if (!res.ok) throw Error("AI Limits history unavailable")
        const samples = await res.json()
        return { text: JSON.stringify(buildHistory(samples, range)) }
      },
    })
  },
})
