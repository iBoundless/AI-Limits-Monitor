import test from "node:test"
import assert from "node:assert/strict"
import { allowed } from "./guard.js"

const remote = {connected:true,compatible:true,builtin:false,local:false}
test("fail closed before creating RPC",()=>{
  for(const server of [undefined,{}, {...remote,connected:false},{...remote,builtin:true},
      {...remote,local:true},{...remote,compatible:false}]) assert.equal(allowed(server),false)
  assert.equal(allowed(remote),true)
})
