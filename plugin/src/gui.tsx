import {Command,Panel,Plugin} from "@opencode/plugin/gui"
import {createSignal,onCleanup} from "solid-js"
import {limits} from "../rpc.js"
import {allowed} from "../guard.js"

type Snapshot={ts:number,groups:{source:string,rows:[string,string,number,string|null][]}[],alerts:string[],extra:Record<string,{status:string,values?:Record<string,number>}>}
export default Plugin.define({
  setup(ctx){
    const [data,setData]=createSignal<Record<string,Snapshot>>({})
    const [failed,setFailed]=createSignal<Record<string,boolean>>({})
    let pending=false
    async function refresh(){
      const session=ctx.sessions.current()
      if(!session||pending||!allowed(session.server))return
      pending=true
      const key=session.server.id
      try {
        const response=await session.server.client.rpc(limits).snapshot({})
        if(!allowed(session.server)||ctx.sessions.current()?.server.id!==key)return
        const snapshot:Snapshot=JSON.parse((response as {text:string}).text)
        if(snapshot.ts!==data()[key]?.ts && snapshot.alerts?.length){
          void ctx.attention.notify({id:`limits-${key}-${snapshot.ts}`,title:"AI Limits",
            message:snapshot.alerts.join(", "),session:{server:key,id:session.id},sound:false})
        }
        setData(old=>({...old,[key]:snapshot}))
        setFailed(old=>({...old,[key]:false}))
      }catch{setFailed(old=>({...old,[key]:true}))}finally{pending=false}
    }
    const timer=setInterval(refresh,60000)
    onCleanup(()=>clearInterval(timer))
    void refresh()
    ctx.add(Command,()=>({id:"open",title:"Лимиты AI",slash:{name:"limits"},
      run:()=>{const s=ctx.sessions.current();if(s){void refresh();ctx.layout.toggle(`${ctx.id}:main`,s)}}}))
    ctx.add(Panel,{id:"main",region:"side",
      list:input=>input.open.includes("main")?[{id:"main",title:"AI Limits",closable:"compact",fallback:true}]:[],
      render:props=>{
        const online=()=>allowed(props.session.server)&&ctx.sessions.current()?.server.id===props.session.server.id
        const current=()=>online()?data()[props.session.server.id]:undefined
        return <div style={{padding:"16px",overflow:"auto",height:"100%","font-size":"13px"}}>
          <strong>Лимиты AI</strong> <button disabled={!online()} onClick={refresh}>↻ Обновить</button>
          <p>Server Only · {props.session.server.name}</p>
          <p>{!online()?"Нет активного удаленного подключения. Локальный сбор отключен.":failed()[props.session.server.id]?"Нет связи. Данные могут устареть":current()?new Date(current().ts*1000).toLocaleString():"Загрузка..."}</p>
          {current()?.groups.map(g=><div style={{"margin-top":"16px"}}>
            <b>{g.source==="agy"?"Antigravity":g.source}</b>
            {!g.rows.length&&<p>Нет данных</p>}
            {g.rows.map(([name,w,v,reset])=><div style={{margin:"9px 0"}}>
              {g.source==="agy"?name+" · ":""}{w==="weekly"?"Неделя":"5 ч"} <b>{v}%</b>
              <div style={{background:"#8884",height:"5px",margin:"5px 0"}}><div style={{width:v+"%",height:"100%",background:v<=10?"#fa776a":v<=20?"#ecad45":"#36b887"}}/></div>
              <small>{reset?"Сброс: "+new Date(reset).toLocaleString():"Сброс не указан"}</small>
            </div>)}
          </div>)}
          {Object.entries(current()?.extra||{}).map(([k,d])=><p>{k}: {d.status==="ok"?Object.entries(d.values||{}).map(([unit,v])=>`${v} ${unit}`).join(", "):d.status}</p>)}
        </div>
      }})
  }
})
