import {Plugin} from "@opencode/plugin"
import {Rpc} from "@opencode/plugin/rpc"
import {limits} from "./rpc.js"
export default Plugin.define({
  id:"ai-limits",
  async setup(ctx){
    await ctx.rpc.register(Rpc.define(limits),{snapshot:async()=>{
      const res=await fetch("http://127.0.0.1:8765/limits",{redirect:"error",signal:AbortSignal.timeout(25000)})
      if(!res.ok) throw Error("AI Limits unavailable")
      const {ts,groups,extra,alerts}=await res.json()
      return {text:JSON.stringify({ts,groups,extra,alerts})}
    }})
  }
})
