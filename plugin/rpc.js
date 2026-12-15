export const limits = /** @type {const} */ ({
  id:"ai-limits",
  methods:{snapshot:{
    input:{type:"object",additionalProperties:false},
    output:{type:"object",properties:{text:{type:"string"}},required:["text"],additionalProperties:false}
  }}, events:{}
})
