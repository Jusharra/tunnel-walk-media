import {useEffect,useState} from "react";
import {supabase} from "./lib/supabase";
export type Assignment={provider:"elevenlabs"|"actor";id:string;name:string};
export type Speaker={id:string;name:string;cast:Assignment|null};
type Voice={id:string;name:string;category:string;preview:string|null};
type Result={saved?:Assignment;can_edit?:boolean;configured?:boolean;voices?:Voice[];next?:string};
export default function VoicePicker({person,name,changed}:{person:string;name:string;changed?:()=>void}){
 const [info,setInfo]=useState<Result>({}),[voices,list]=useState<Voice[]>([]),[next,page]=useState("");
 const [notice,say]=useState(""),[busy,wait]=useState(false),[search,query]=useState("");
 const [actor,edit]=useState(""),[candidate,choose]=useState<Voice>(),[human,toggle]=useState(false);
 const [consent,confirm]=useState(false);
 async function call(action:string,params:Record<string,unknown>={}){
  if(!supabase)return;
  say("");wait(true);
  try{
   const {data,error}=await supabase.functions.invoke("voice-production",{body:{action,entity_id:person,...params}});
   if(error){const body=await error.context?.json?.().catch(()=>null);throw Error(body?.error||error.message)}
   const result=data as Result;
   if(action==="casting")setInfo(result);
   if(action==="voices"){
    list(old=>params.next?[...old,...(result.voices??[])]:result.voices??[]);page(result.next||"");
    if(!result.voices?.length)say("No voices found. Add a voice to My Voices in ElevenLabs or change your search.");
   }
   if(action==="assign"){
    setInfo(old=>({...old,saved:result.saved}));confirm(false);choose(undefined);changed?.();
    say("Voice saved for "+name+". It will apply to this character’s future lines.");
   }
  }catch(e){say(e instanceof Error?e.message:"Could not load voice choices")}finally{wait(false)}
 }
 useEffect(()=>{void call("casting")},[person]);
 const saved=info.saved;
 function save(){
   if(saved&&!window.confirm("Recast "+name+"? This changes future lines and excludes older takes from new mixes. Existing exports remain unchanged."))return;
   void call("assign",{provider:human?"actor":"elevenlabs",name:actor,id:candidate?.id,previous:saved?.id??"",confirm_rights:consent});
 }
 return <section className="production-panel" style={{marginBlock:18}}>
  <p className="eyebrow">VOICE CASTING / {name}</p>
  <h2>{saved?saved.name:"Choose a recurring voice"}</h2>
  <p className="muted">{saved?(saved.provider==="actor"?"Recorded performer":"ElevenLabs · Multilingual v2"):"Set this character’s voice once for every episode."}</p>
  {info.can_edit&&<>
   <a className="primary character-action" href={"/admin/voices?character="+encodeURIComponent(person)}>Open Voice Studio · Compare voices</a>
   <p className="muted">Search the full Voice Library and test dialogue in Voice Studio. Quick picks below come from My Voices.</p>
   <div className="pipeline-buttons">
    <button className={human?"secondary":"primary"} aria-pressed={!human} onClick={()=>{toggle(false);confirm(false)}}>ElevenLabs</button>
    <button className={human?"primary":"secondary"} aria-pressed={human} onClick={()=>{toggle(true);confirm(false)}}>Human recording</button>
   </div>
   {human?<label className="field-label">PERFORMER NAME<input value={actor} maxLength={100} onChange={e=>{edit(e.target.value);confirm(false)}} placeholder="Actor credited for this role"/></label>:
   info.configured?<>
    <p>Preview available samples from your account. Add licensed voices to <a href="https://elevenlabs.io/app/voice-library" target="_blank" rel="noreferrer">My Voices</a> to include them here.</p>
    <form onSubmit={e=>{e.preventDefault();choose(undefined);confirm(false);void call("voices",{search})}}>
     <input aria-label="Search ElevenLabs voices" placeholder="Search by name or description" value={search} onChange={e=>query(e.target.value)}/>
     <button className="secondary" disabled={busy}>Browse voices</button>
    </form>
    <div style={{maxHeight:360,overflowY:"auto"}}>
     {voices.map(v=><div key={v.id} style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap",paddingBlock:12,borderBottom:"1px solid #43525a"}}>
      <button className={candidate?.id===v.id?"primary":"secondary"} aria-pressed={candidate?.id===v.id} onClick={()=>{choose(v);confirm(false)}}>{v.name} · {v.category}</button>
      {v.preview?<audio controls preload="none" src={v.preview} aria-label={"Preview "+v.name} style={{maxWidth:"100%"}}/>:<span>No sample provided</span>}
     </div>)}
    </div>
    {next&&<button className="secondary" disabled={busy} onClick={()=>void call("voices",{search,next})}>More from My Voices</button>}
   </>:<p className="production-tip">Add ELEVENLABS_API_KEY in <a href="https://supabase.com/dashboard/project/nqvjfxsfijvrnjoqjawn/functions/secrets" target="_blank" rel="noreferrer">Edge Function Secrets</a> with Voices read and Text to Speech access. Then refresh this page.</p>}
   {(human||candidate)&&<>
    <label className="pipeline-checkbox"><input type="checkbox" checked={consent} onChange={e=>confirm(e.target.checked)}/>I have permission and appropriate usage rights for this voice.</label>
    <button className="primary" disabled={busy||!consent||(human?!actor.trim():!candidate)} onClick={save}>Save {human?actor:candidate?.name} for {name}</button>
   </>}
  </>}
  <p role="status" className="production-tip">{busy?"Checking voice library…":notice}</p>
 </section>
}
