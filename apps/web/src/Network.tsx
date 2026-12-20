import {useState,useEffect,type FormEvent} from "react";
import {supabase} from "./lib/supabase";
import "./network.css";
export type Directory={
 home:{featured?:string;poster?:string;headline?:string;intro?:string;star?:string;game?:string};
 sports:{name:string;slug:string;status:string}[];
 shows:{title:string;slug:string;episodes:string[];poster?:string;sport:string}[];
};
type Item={id:string;name:string;parent:string};
type Library={
 directory:Directory;sports:(Item&{status:string;poster?:string})[];series:Item[];
 roster:(Item&{kind:string;approved:boolean;league?:string})[];
 episodes:(Item&{version:number;number:number;story:string;stage:string;live:boolean;cast?:string[]})[];
};
const tabs={home:"Homepage",episode:"Episodes",sport:"Sports",series:"Series",league:"Leagues",team:"Teams"};
type Tab=keyof typeof tabs;
const options=(items:Item[])=>items.map(x=><option key={x.id} value={x.id}>{x.name}</option>);
const art=(value?:string)=><label>Public artwork URL<input type="url" name="poster" defaultValue={value??""} placeholder="https://…/poster.webp"/><small>Use cleared artwork on a permanent HTTPS URL. Leave blank for default artwork.</small></label>;
export default function Network({owner,initialDraft=""}:{owner:boolean;initialDraft?:string}){
 const [data,set]=useState<Library>(),[tab,change]=useState<Tab>(owner&&!initialDraft?"home":"episode");
 const [scope,pick]=useState(""),[record,select]=useState(initialDraft),[busy,wait]=useState(false);
 const [message,show]=useState(""),[revision,bump]=useState(0);
 async function load(){
  const result=await supabase!.rpc("network_studio");
  if(result.error)throw Error(result.error.message);
  set(result.data);
 }
 useEffect(()=>{load().catch(e=>show(String(e)))},[]);
 const switchTab=(key:Tab)=>{change(key);select("");pick("");show("")};
 const head=<div className="page-top"><div><p className="eyebrow">TUNNEL WALK / PROGRAMMING</p><h1>Network Studio</h1></div></div>;
 if(!data)return <div className="content-container">{head}{message||"Loading catalog…"}</div>;
 const home=data.directory.home,roster=data.roster??[],series=data.series??[],sports=data.sports??[],eps=data.episodes??[];
 const entry=eps.find(x=>x.id===record),sport=sports.find(x=>x.id===record);
 const parent=entry?.parent||scope||series[0]?.id;
 const members=roster.filter(x=>x.parent===parent);
 const role=tab==="league"?"organization":"team";
 const names=(id:string)=>series.find(x=>x.id===id)?.name||"";
 async function save(ev:FormEvent<HTMLFormElement>){
  ev.preventDefault();
  const fields=new FormData(ev.currentTarget);
  const payload=Object.fromEntries(fields);
  const task=tab==="sport"&&record?"sport_status":tab;
  if((tab==="sport"||tab==="home")&&!window.confirm("Apply these changes to the public website now?"))return;
  wait(true);show("");
  try{
   const result=tab==="episode"?await supabase!.rpc("episode_draft",{payload:{...payload,universe:parent,id:record||undefined,version:entry?.version,cast:fields.getAll("cast")}}):
    await supabase!.rpc("network_studio",{task,payload:{...payload,id:record||undefined}});
   if(result.error)throw Error(result.error.message);
   await load();select("");bump(n=>n+1);show(tab==="episode"?"Saved. Continue in Episode Studio for approvals.":"Saved to the network.");
   if(tab==="episode")window.dispatchEvent(new Event("tunnel-walk-episodes-changed"));
  }catch(e){show(String(e))}finally{wait(false)}
 }
 return <div className="content-container network-editor">{head}
 <div className="pipeline-buttons">{(Object.keys(tabs) as Tab[]).filter(t=>owner||t==="episode").map(t=>
  <button key={t} disabled={busy} className={t===tab?"primary":"secondary"} aria-pressed={t===tab} onClick={()=>switchTab(t)}>{tabs[t]}</button>)}</div>
 {message&&<p className="production-message" role="status">{message}</p>}
 <div className="production-grid">
 <section className="production-panel"><h2>{tabs[tab]}</h2>
 <form key={tab+record+revision} onSubmit={save}>
 {tab==="home"?<>
  <label>Featured episode<select name="featured" defaultValue={home.featured||"latest"}><option value="latest">Automatically feature the latest website release</option><option value="the-tryout">The Late Bloom · The Tryout</option>
   {eps.filter(x=>x.live).map(x=><option key={x.id} value={x.id}>{names(x.parent)} · {x.name}</option>)}</select></label>
  <label>Headline override<input name="headline" maxLength={58} placeholder="Every legend starts in the tunnel." defaultValue={home.headline||""}/></label>
  <label>Introduction<textarea name="intro" maxLength={300} rows={3} defaultValue={home.intro||""} placeholder="Leave blank for the episode synopsis"/></label>
  {art(home.poster)}
  <label>Character spotlight<select name="person" defaultValue={roster.find(x=>x.name===home.star)?.id||""}><option value="">No name above headline</option>{options(roster.filter(x=>x.approved))}</select>
   <small>Displays the name only. Use public artwork above for a portrait. Private reference sheets stay private.</small></label>
  <label>Fan experience<select name="game" defaultValue={home.game??"football"}><option value="football">You Make the Call · Marcus Reed</option><option value="off">Hide game</option></select></label>
  <p>Text, character and poster overrides remain pinned when the episode changes.</p>
 </>:tab==="episode"?<>
  <label>Draft<select value={record} onChange={e=>{select(e.target.value);pick("")}}><option value="">+ New episode</option>{eps.filter(x=>["idea","writing","awaiting_story_approval"].includes(x.stage)).map(x=><option key={x.id} value={x.id}>{names(x.parent)} · {x.name}</option>)}</select></label>
  <label>Series<select disabled={!!entry} value={parent} onChange={e=>pick(e.target.value)} required>{options(series)}</select></label>
  <label>Episode number<input type="number" name="number" min="1" required defaultValue={entry?.number} readOnly={!!entry}/></label>
  <label>Title<input name="title" required maxLength={150} defaultValue={entry?.name}/></label>
  <label>Story synopsis<textarea name="story" required minLength={10} maxLength={4000} rows={5} defaultValue={entry?.story??""}/></label>
  <fieldset key={parent}><legend>Episode cast · existing links stay in place</legend>
    {members.filter(x=>x.kind==="character").map(c=><label className="net-check" key={c.id}><input type="checkbox" name="cast" value={c.id} defaultChecked={!!entry?.cast?.includes(c.id)} disabled={!!entry?.cast?.includes(c.id)}/>{c.name}</label>)}
  </fieldset>
  <label className="net-check"><input type="checkbox" name="submit" value="true" defaultChecked={entry?.stage==="awaiting_story_approval"} disabled={entry?.stage==="awaiting_story_approval"}/>Submit for story review</label>
 </>:<>
  {tab==="sport"&&<label>Sport<select value={record} onChange={e=>select(e.target.value)}><option value="">+ New sport</option>{options(sports)}</select></label>}
  {tab==="series"&&<label>Sport<select name="parent" required>{options(sports)}</select></label>}
  {(tab==="league"||tab==="team")&&<label>Series<select name="parent" required value={parent} onChange={e=>pick(e.target.value)}>{options(series)}</select></label>}
  {tab==="team"&&<label>League<select key={parent} name="league"><option value="">Independent</option>{options(members.filter(x=>x.kind==="organization"))}</select></label>}
  {!sport&&<label>Name<input required minLength={2} name="name" maxLength={100}/></label>}
  {!sport&&(tab==="sport"||tab==="series")&&<label>URL slug<input required name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80} placeholder="lowercase-with-hyphens"/></label>}
  {tab==="series"&&<label>Series synopsis<textarea rows={4} name="summary" maxLength={2000}/></label>}
  {tab==="sport"&&<>{sport?<label>Launch status<select name="status" defaultValue={sport.status}><option value="active">Active</option><option value="coming_soon">Coming soon</option></select></label>:<p>New sports appear publicly as coming soon.</p>}{art(sport?.poster)}</>}
  {tab!=="sport"&&<p>Creates a private production record. Series titles appear publicly with their first website episode.</p>}
 </>}
 <button className="primary" disabled={busy}>{busy?"Saving…":tab==="home"?"Update homepage":tab==="episode"?"Save episode":sport?"Update sport":"Create "+tab}</button>
 </form></section>
 <aside className="production-panel"><p className="eyebrow">CATALOG</p>
 {tab==="home"?<><h2>Current homepage</h2><p>{home.featured==="the-tryout"?"The Tryout":eps.find(x=>x.id===home.featured)?.name||"Latest website release"}</p><p>{home.headline||"Every legend starts in the tunnel."}</p><p>{home.star}</p><a href="/" target="_blank" rel="noreferrer">View live homepage ↗</a></>:
 tab==="episode"?eps.map(x=><p key={x.id}>{names(x.parent)} · EP {x.number}<br/><b>{x.name}</b> · {x.stage.replaceAll("_"," ")}</p>):
 tab==="sport"?sports.map(x=><p key={x.id}>{x.name} · {x.status.replaceAll("_"," ")}</p>):
 tab==="series"?series.map(x=><p key={x.id}>{x.name} · {sports.find(s=>s.id===x.parent)?.name}</p>):
 <><h2>{names(parent)}</h2>{members.filter(x=>x.kind===role).map(x=><p key={x.id}>{x.name} {members.find(y=>y.id===x.league)?.name}</p>)}</>}
 </aside></div></div>
}
