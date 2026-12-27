import {useEffect,useRef,useState} from "react";
import {AudioLines, Check, Headphones, Search, X} from "lucide-react";
import {supabase} from "./lib/supabase";
import type {Assignment} from "./VoicePicker";
import "./voice-studio.css";

type Person={id:string;name:string;role:string|null;universe_id:string;lines:string[]};
type AuditionEpisode={id:string;title:string;universe_id:string;stage:string};
type ScriptLines={source:"approved"|"draft"|null;lines:string[]};
type Read={id:string;name:string;characters:number;started:number;url:string};
type Voice={library?:boolean;category?:string;id:string;name:string;tags:string[];description:string;preview:string|null;owner:string|null;rate:number|null};
type Filter={search:string;gender:string;age:string};
type Page={voices:Voice[];next:string|null};
type Roster={people:Person[];episodes?:AuditionEpisode[];owner:boolean;can_edit:boolean;configured:boolean};
type Slot=Voice|null;
const letters=["A","B"];
const empty:Filter={search:"",gender:"",age:""};
const voiceType=(v:Voice)=>v.category==="premade"?"Built-in · ":v.library?"Shared · Paid API required · ":"";
const library="https://elevenlabs.io/app/voice-library";
const castingLines=[
 {label:"Conversational",text:"Come on in. I saved you a seat. Tell me what happened from the beginning."},
 {label:"Excited",text:"Did you catch that? For a second I thought we were out of time!"},
 {label:"Measured",text:"Take a breath. We’ve still got one decision to make, and we can make it together."},
];
const fanCastingLines=[
 {label:"Game-day excitement",text:"Get up, get up! I told you the good seats were all the way up here."},
 {label:"Playful",text:"I’ve been in this row so long, the usher asks me where people sit."},
 {label:"Quiet conviction",text:"I’ll yell when we get it right. I’ll still be here when we get it wrong."},
];
async function call<T>(action:string,entity_id?:string,params:Record<string,unknown>={}):Promise<T>{
 if(!supabase)throw Error("Sign in to use the studio.");
 const {data,error}=await supabase.functions.invoke("voice-production",{body:{action,entity_id,...params}});
 if(error){
  const body=await error.context?.json?.().catch(()=>null);
  throw Error(body?.error||error.message);
 }
 if(data?.error)throw Error(data.error);
 return data as T;
}
const message=(e:unknown)=>e instanceof Error?e.message:"Studio request failed.";
// Prefer dialogue over broadcasts for the opening pair. Catalog order stays intact.
function roleFit(v:Voice,person:Person){
 const text=[v.name,...v.tags,v.description].join(" ").toLowerCase();
 let score=0;
 if(/conversational|dialogue|character|acting/.test(text))score+=3;
 if(/announcer|commercial|radio|presenter|newscast|podcast|goofy/.test(text))score-=5;
 if(person.lines.length){
  const marcus=person.name.includes("Marcus");
  if(v.tags.includes(marcus?"young":"middle aged"))score+=3;
  if((marcus?/gritty|raspy|grounded|natural|relaxed/:/authoritative|confident|mature|commanding/).test(text))score+=2;
 }
 return score;
}
function sample(v:Voice){
 return v.preview?<audio key={v.preview} controls preload="none" src={v.preview} aria-label={"Free sample of "+v.name}/>:<small>No free sample available</small>;
}
export default function VoiceStudio(){
 const [info,load]=useState<Roster>();
 const [id,pick]=useState("");
 const [failure,fail]=useState("");
 const [busy,lock]=useState(false);
 useEffect(()=>{
  let active=true;
  call<Roster>("roster").then(r=>{
   if(!active)return;
   const wanted=new URLSearchParams(location.search).get("character");
   const first=r.people.find(p=>p.id===wanted)??r.people.find(p=>p.name.includes("Marcus"))??r.people[0];
   pick(first?.id??"");load(r);
  }).catch(e=>fail(message(e)));
  return ()=>{active=false};
 },[]);
 const person=info?.people.find(p=>p.id===id);
 return <div className="content-container vs">
  <div className="page-top">
   <div><p className="eyebrow">TUNNEL WALK / CASTING</p><h1>Voice Studio</h1></div>
   {person&&<label className="vs-person">Character
    <select disabled={busy} value={id} onChange={e=>{
     pick(e.target.value);window.history.replaceState({},"","/admin/voices?character="+e.target.value);
    }}>{info?.people.map(p=><option key={p.id} value={p.id}>{p.name} · {p.role}</option>)}</select>
   </label>}
  </div>
  {failure?<p className="error-box">{failure}</p>:!info?<p>Loading characters…</p>:!person?<p>Create a character in Character Design first.</p>:
   !info.can_edit?<p>Owner or editor access is required for casting.</p>:!info.configured?<p>Connect ElevenLabs in Supabase to audition voices.</p>:
   <Desk key={person.id} person={person} episodes={(info.episodes??[]).filter(e=>e.universe_id===person.universe_id)}
    owner={info.owner} busy={busy} lock={lock}/>}
 </div>;
}

function Desk({person,episodes,owner,busy,lock}:{person:Person;episodes:AuditionEpisode[];owner:boolean;busy:boolean;lock:(b:boolean)=>void}){
 const {id,name}=person;
 const initial:Filter=person.lines.length?{search:"African American",gender:name.includes("Marcus")?"male":"female",age:""}:empty;
 const [shared,source]=useState(true);
 const [filters,edit]=useState(initial);
 const [applied,apply]=useState(initial);
 const [rows,list]=useState<Voice[]>([]),[next,page]=useState<string|null>(null);
 const [loading,wait]=useState(true),[problem,problemSet]=useState("");
 const [slots,place]=useState<Slot[]>([null,null]);
 const [saved,save]=useState<Assignment|null>();
 const suggestions=/\b(superfan|supporter|fan)\b/i.test(person.role??"")?fanCastingLines:castingLines;
 const [episodeId,setEpisodeId]=useState("");
 const episode=episodes.find(e=>e.id===episodeId);
 const [script,setScript]=useState<ScriptLines>();
 const [scriptError,setScriptError]=useState("");
 const [line,write]=useState("");
 const scriptLoading=!!episodeId&&!script&&!scriptError;
 const lines=script?.lines??[];
 useEffect(()=>{
  if(!episodeId)return;
  let active=true;
  call<ScriptLines>("audition_lines",id,{episode_id:episodeId}).then(result=>{
   if(!active)return;
   setScript(result);write(result.lines[0]??"");
  }).catch(e=>{if(active)setScriptError(message(e))});
  return ()=>{active=false};
 },[episodeId,id]);
 const [notice,say]=useState(""),[error,fail]=useState(""),[task,setTask]=useState("");
 const [history,setHistory]=useState<Read[]>([]);
 async function getHistory(){
  const result=await call<{reads:Read[]}>("history",id);
  setHistory(result.reads);
 }
 const [takes,keep]=useState<Record<string,string>>({});
 const [added,remember]=useState<Record<string,string>>({});
 const [consent,agree]=useState<string>("");
 const section=useRef<HTMLDivElement>(null);
 const results=useRef<HTMLDivElement>(null);
 const request=useRef(0);
 const activeLine=line.trim();
 const keyFor=(v:Voice)=>JSON.stringify([added[v.id]??v.id,activeLine]);
 const inAccount=(v:Voice)=>!v.owner||!!added[v.id];
 const isCast=(v:Voice)=>saved?.id===(added[v.id]??v.id);
 async function search(publicVoices:boolean,query:Filter,cursor?:string,fill=false){
  const token=++request.current;
  wait(true);problemSet("");
  if(!cursor){list([]);page(null);apply(query)}
  try{
   const result=await call<Page>(publicVoices?"discover":"voices",id,{...query,next:cursor});
   if(request.current!==token)return;
   const items=result.voices.map(v=>({...v,owner:publicVoices?v.owner:null}));
   list(prev=>Array.from(new Map((cursor?[...prev,...items]:items).map(v=>[v.id,v])).values()));
   if(!publicVoices)remember(old=>({...old,...Object.fromEntries(items.map(v=>[v.id,v.id]))}));
   page(result.next);
   if(fill){
    const samples=items.filter(v=>v.preview).sort((a,b)=>roleFit(b,person)-roleFit(a,person));
    place([samples[0]??null,samples[1]??null]);
   }
   if(!cursor)results.current?.scrollTo(0,0);
  }catch(e){if(request.current===token)problemSet(message(e))}
  finally{if(request.current===token)wait(false)}
 }
 useEffect(()=>{
  call<{saved:Assignment|null}>("casting",id).then(r=>save(r.saved)).catch(e=>fail(message(e)));
  if(owner)void getHistory().catch(()=>{});
  void search(true,initial,undefined,true);
  return ()=>{request.current++};
 },[id]);
 function changeSource(shared:boolean){
  source(shared);edit(empty);void search(shared,empty);
 }
 function select(v:Slot,index:number){
  agree("");say("");fail("");
  place(old=>old.map((other,i)=>i===index?v:other&&other.id===v?.id?old[index]:other));
 }
 async function run(label:string,fn:()=>Promise<void>){
  if(busy)return;
  lock(true);setTask(label);fail("");say("");
  try{await fn()}catch(e){fail(message(e))}finally{lock(false);setTask("")}
 }
 function read(v:Voice){
  const voice=added[v.id]??v.id;
  void run("Checking for a saved read…",async()=>{
   const params={id:voice,text:activeLine,library:!!v.library};
   const cached=await call<{url:string|null;plan?:"free"|"paid"|"unknown"}>("replay",id,params);
   let url=cached.url;
   if(!url){
    if(cached.plan==="free")throw Error(v.name+" is a shared voice. The connected ElevenLabs workspace is on Free. New dialogue needs a paid API plan, even in My Voices. No credits were used.");
    const warning=v.library&&cached.plan!=="paid"?"Voice Studio couldn’t verify the API plan. This shared voice requires paid API access. If you’re on Free, cancel here.\n\n":"";
    if(!window.confirm(warning+"Use ElevenLabs credits for one private read by "+v.name+"?\n\n“"+activeLine+"”\n\n"+activeLine.length+" characters will be sent. Voice rates may vary. This does not change the cast or publish audio."))return;
    setTask("Generating a private read…");
    try{
     url=(await call<{url:string}>("audition",id,{...params,label:v.name,confirm_paid_request:true})).url;
    }catch(e){
     const reason=message(e);
     if(reason.startsWith("ElevenLabs HTTP 402")){
      const hint=reason.replace(/^ElevenLabs HTTP 402( \([a-z_]+\))?\. /,"");
      throw Error(v.name+" · "+hint+" No new read was saved.");
     }
     throw e;
    }
   }
   if(!cached.url)void getHistory().catch(()=>{});
   keep(old=>({...old,[keyFor(v)]:url!}));
   say(cached.url?"Saved read loaded. No additional credits used.":"Private audition ready. Play it below the sample.");
  });
 }
 function add(v:Voice){
  if(!window.confirm("Add "+v.name+" to your ElevenLabs My Voices? This saves the voice to your account without assigning it to "+name+"."))return;
  void run("Adding to My Voices…",async()=>{
   const r=await call<{added:string}>("add_voice",id,{id:v.id,library_owner:v.owner,name:v.name,confirm_add:true});
   remember(old=>({...old,[v.id]:r.added}));
   say(v.name+" was added to My Voices. Shared voices still require paid API access for dialogue.");
  });
 }
 function assign(v:Voice){
  const text=saved?"Replace "+saved.name+" with "+v.name+" for "+name+"? Older takes will be excluded from new mixes. Published episodes stay unchanged.":"Save "+v.name+" as the recurring voice for "+name+" across future episodes?";
  if(!window.confirm(text))return;
  void run("Saving this role…",async()=>{
   const r=await call<{saved:Assignment}>("assign",id,{id:added[v.id]??v.id,previous:saved?.id??"",provider:"elevenlabs",confirm_rights:consent===v.id});
   save(r.saved);agree("");say("Saved "+r.saved.name+" for "+name+". Future lines will use this voice.");
  });
 }
 return <div onPlayCapture={e=>{for(const track of e.currentTarget.querySelectorAll("audio"))if(track!==e.target)track.pause()}}>
  <div className="vs-strip"><AudioLines size={20}/><span>{name}</span><span>{saved===undefined?"Checking cast…":saved?"Recurring voice · "+saved.name:"No recurring voice assigned"}</span></div>
  {owner&&history.length>0&&<section className="vs-box saved-reads">
   <div className="vs-between"><h2>Saved dialogue · {name}</h2>
    <button disabled={busy} onClick={()=>void run("Refreshing…",getHistory)}>Refresh audio</button></div>
   <p>Replay up to six recent auditions here for free. Choose A or B to compare or assign a voice below.</p>
   {history.map((r,i)=><details key={r.url} open={i===0}>
    <summary>{r.name} · {r.characters} characters · {new Date(r.started).toLocaleDateString()}</summary>
    <audio controls preload="none" src={r.url} aria-label={"Saved dialogue by "+r.name}/>
    <div className="vs-pair">{letters.map((s,index)=><button key={s} disabled={busy||loading} onClick={()=>{
     select(rows.find(v=>v.id===r.id)??{id:r.id,name:r.name,tags:["Saved audition"],owner:null,rate:null,preview:null,description:""},index);
     section.current?.scrollIntoView({behavior:"smooth"});
    }}>Compare {s} · {r.name}</button>)}</div>
   </details>)}
  </section>}
  <div className="vs-grid">
   <section className="vs-box vs-browser">
    <div className="vs-tabs">{["Voice Library","My Voices"].map((label,i)=>
     <button key={label} aria-pressed={shared===(i===0)} onClick={()=>changeSource(i===0)}>{label}</button>)}</div>
    <p>{shared?"Free samples from the wider English catalog. For free-plan dialogue tests, open My Voices and choose a built-in voice.":"My Voices includes saved shared voices. On Free, choose a built-in voice for a private test."}</p>
    <form onSubmit={e=>{e.preventDefault();void search(shared,filters)}}>
     <div className="vs-query"><input aria-label="Search voices" type="search" placeholder="Name, style or accent" maxLength={100} value={filters.search} onChange={e=>edit({...filters,search:e.target.value})}/>
     <button className="vs-main" aria-label="Search" disabled={loading}><Search size={17}/></button></div>
     <div className="vs-pair">
      <select aria-label="Gender" value={filters.gender} onChange={e=>edit({...filters,gender:e.target.value})}>
       <option value="">All genders</option><option value="male">Male</option><option value="female">Female</option><option value="neutral">Neutral</option>
      </select>
      <select aria-label="Age" value={filters.age} onChange={e=>edit({...filters,age:e.target.value})}>
       <option value="">All ages</option><option value="young">Young</option><option value="middle_aged">Middle aged</option><option value="old">Older</option>
      </select>
     </div>
     <div className="vs-between"><button type="button" onClick={()=>{edit(empty);void search(shared,empty)}}>Clear filters</button>
     <button disabled={loading}>Search voices</button></div>
     {shared&&<div className="vs-lines vs-styles">{["Conversational","Raspy","Deep","Confident"].map(style=>
      <button key={style} type="button" disabled={loading} onClick={()=>{const f={...filters,search:style};edit(f);void search(true,f)}}>{style}</button>)}</div>}
    </form>
    <div className="vs-results" ref={results}>
     {rows.map(v=><div key={v.id} className="vs-result">
      <strong>{v.name}</strong><small>{voiceType(v)}{v.tags.join(" · ")}</small>
      {sample(v)}
      <div className="vs-pair">{letters.map((s,i)=><button key={s} disabled={busy} aria-pressed={slots[i]?.id===v.id} onClick={()=>select(v,i)}>{slots[i]?.id===v.id?"✓ In ":"Compare "}{s}</button>)}</div>
     </div>)}
     {problem&&<p role="alert">{problem}</p>}
     {loading?<p>Searching…</p>:!problem&&!rows.length?<p>No matches. Try fewer filters.</p>:null}
     {next&&<button disabled={loading} onClick={()=>void search(shared,applied,next)}>More from {shared?"Voice Library":"My Voices"}</button>}
    </div>
    <button className="vs-jump" onClick={()=>section.current?.scrollIntoView({behavior:"smooth"})}>Go to comparison ↓</button>
   </section>
   <div ref={section} className="vs-stage">
    <section className="vs-box">
     <div className="vs-between"><h2>Compare voices</h2><Headphones size={21}/></div>
     <p>Choose A and B from the results. Use one line for both performances.</p>
     {episodes.length>0&&<label className="vs-person">Dialogue source
      <select disabled={busy} value={episodeId} onChange={e=>{
       setEpisodeId(e.target.value);setScript(undefined);setScriptError("");write("");say("");fail("");
      }}><option value="">Casting suggestions</option>
       {episodes.map(e=><option key={e.id} value={e.id}>{e.title}</option>)}</select>
     </label>}
     {!episodeId&&<>
      <p>Pick a practice line to compare the voices before writing an episode.</p>
      <div className="vs-lines">{suggestions.map(({label,text})=>
       <button key={label} style={{display:"grid",textAlign:"left"}} disabled={busy} aria-pressed={text===line} onClick={()=>write(text)}>
        <strong>{label}</strong><span>{text}</span>
       </button>)}</div>
     </>}
     {scriptLoading&&<p role="status">Loading dialogue from {episode?.title}…</p>}
     {scriptError&&<p role="alert">{scriptError}</p>}
     {script&&<p>{script.source==="approved"?"Approved script":script.source==="draft"?"Draft script · audition only":"No script available"} · {episode?.title}
      {script.source&&!lines.length&&" has no dialogue for "+name+" that fits the 240-character audition limit."}</p>}
     {lines.length>0&&<div className="vs-lines">{lines.map((l,i)=>
      <button key={l} title={l} disabled={busy} aria-pressed={l===line} onClick={()=>write(l)}>{episode?.title} · Line {i+1}</button>)}</div>}
     <textarea aria-label="Audition dialogue" disabled={busy||scriptLoading} placeholder="Type or paste a line for this character…" rows={2} maxLength={240} value={line} onChange={e=>write(e.target.value)}/>
     <small>{line.length}/240 · {owner?"New reads use credits after confirmation. Identical saved reads replay free.":"Only the owner can generate dialogue."}</small>
    </section>
    {task||error||notice?<div className={"vs-feedback"+(error?" vs-error":"")} role="status">{task||error||notice}</div>:null}
    <div className="vs-pair vs-cards">{slots.map((v,i)=><article key={letters[i]} className="vs-box">
     <div className="vs-between"><span className="vs-letter">{letters[i]}</span>
      {v&&<button aria-label={"Clear "+letters[i]} disabled={busy} onClick={()=>select(null,i)}><X size={15}/></button>}</div>
     {!v?<p>Choose Compare {letters[i]} on a voice to place it here.</p>:<>
      <h3>{v.name}</h3><small>{voiceType(v)}{v.tags.join(" · ")}</small>
      {v.description&&<details><summary>Voice profile</summary><p>{v.description}</p></details>}
      <span className="eyebrow">Free sample</span>{sample(v)}
      {owner&&<>
       {v.library&&<p>Free sample. New dialogue requires a paid ElevenLabs API plan, even in My Voices. <a href="https://elevenlabs.io/pricing/api" target="_blank" rel="noreferrer">Check API plans</a></p>}
       {v.rate!=null&&v.rate!==1&&<small>Check this voice’s custom credit rate in ElevenLabs.</small>}
       <button className="vs-main" disabled={busy||!activeLine} onClick={()=>read(v)}>{takes[keyFor(v)]?"Reload saved read":"Test dialogue"}</button>
       {takes[keyFor(v)]&&<><span className="eyebrow">Your dialogue</span><audio controls key={takes[keyFor(v)]} src={takes[keyFor(v)]} aria-label={"Dialogue by "+v.name}/></>}
      </>}
      <div className="vs-cast">
       {isCast(v)?<strong><Check size={16}/> Current voice</strong>:<>
        {inAccount(v)?<small>In My Voices</small>:<>
         {owner&&<button disabled={busy} onClick={()=>add(v)}>Add to My Voices</button>}
         <details><summary>Add manually</summary><p>Search this ID in the <a href={library} target="_blank" rel="noreferrer">ElevenLabs Voice Library</a>, save it, then select it under My Voices.</p><code>{v.id}</code></details>
        </>}
        <label><input type="checkbox" checked={consent===v.id} disabled={busy} onChange={e=>agree(e.target.checked?v.id:"")}/> I have rights to use this voice.</label>
        <button disabled={busy||consent!==v.id||saved===undefined} onClick={()=>assign(v)}>Assign {letters[i]} permanently</button>
       </>}
      </div>
     </>}
    </article>)}</div>
    <p>Assignments follow the character across episodes until you recast. Auditions stay private and never enter a production mix.</p>
   </div>
  </div>
 </div>;
}
