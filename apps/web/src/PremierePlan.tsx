import {useEffect,useState} from "react";
import {supabase} from "./lib/supabase";

const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
function localInput(d:Date){
 return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
export function premiereTime(iso:string){
 return new Date(iso).toLocaleString(undefined,{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"});
}
type Plan={run_at:string;paused:boolean};
type Props={id:string;title:string;version:number;stage:string;master?:string|null;editor:boolean;busy:boolean;
 lock:(state:string)=>void;refresh:()=>Promise<void>;message:(value:string)=>void};
export function PremierePlan({id,title,version,stage,master,editor,busy,lock,refresh,message}:Props){
 const [plan,setPlan]=useState<Plan|null>(null);
 const [error,fail]=useState("");
 const [when,change]=useState("");
 const scheduled=stage==="scheduled";
 const ready=stage==="release_approved";
 const next=new Date(when);
 const valid=Number.isFinite(next.getTime())&&localInput(next)===when&&next.getTime()>Date.now();
 useEffect(()=>{
  let active=true;
  if(!scheduled||!supabase)return;
  supabase.rpc("website_premiere_status",{episode:id}).then(({data,error})=>{
   if(!active)return;
   if(error||!data){fail("No current schedule found. Refresh release to check its status.");return}
   setPlan(data);change(localInput(new Date(data.run_at)));
  });
  return ()=>{active=false};
 },[id,scheduled]);
 async function save(cancel=false){
  if(!supabase||busy||!editor||(!ready&&!plan)||(!cancel&&(!valid||!master)))return;
  const at=cancel?null:next.toISOString();
  const question=at?"Schedule “"+title+"” on the public website for "+premiereTime(at)+"? Social drafts stay private.":"Cancel the website premiere of “"+title+"”? The release will remain approved.";
  if(!window.confirm(question))return;
  lock("schedule");fail("");message("");
  try{
   const {error}=await supabase.rpc("schedule_website_premiere",{episode:id,version_no:version,master:master??null,run_at:at,expected_at:plan?.run_at??null});
   if(error)throw Error(error.message);
   message(at?"Website premiere saved for "+premiereTime(at)+".":"Website premiere cancelled.");
   await refresh();
   window.dispatchEvent(new Event("tunnel-walk-episodes-changed"));
  }catch(e){fail(e instanceof Error?e.message:"Refresh the release and check the schedule.")}
  finally{lock("")}
 }
 if(stage==="published")return null;
 return <div className="premiere-plan">
  <h3>Schedule a website premiere</h3>
  {scheduled&&(!plan?!error&&<p role="status">Checking schedule…</p>:<>
   <p><strong>{plan.paused?"Paused":"Scheduled"} · {premiereTime(plan.run_at)}</strong></p>
   {plan.paused?<p role="alert" className="error-box">The release check failed. Check editor access, approval, QA and the master video before choosing a new time.</p>:
    Date.parse(plan.run_at)<=Date.now()&&<p>Premiere time reached. Refresh release to check playback.</p>}
  </>)}
  <p className="muted">The site checks approved releases every minute, even with this portal closed. Social posts stay manual.</p>
  {!ready&&!scheduled?<p>Scheduling unlocks after QA and release approval in Episode Studio.</p>:
   editor&&(ready||plan)&&<>
    <label htmlFor="premiere-at" className="field-label">LOCAL DATE AND TIME · {zone}</label>
    <input id="premiere-at" type="datetime-local" value={when} disabled={busy} min={localInput(new Date(Date.now()+60000))}
     onChange={e=>change(e.target.value)}/>
    {when&&<p aria-live="polite">{valid?title+" · "+premiereTime(next.toISOString()):"Choose a valid future date and time."}</p>}
    <div className="pipeline-buttons">
     <button disabled={busy||!valid||!master||(!plan?.paused&&!!plan&&next.getTime()===Date.parse(plan.run_at))} className="primary" onClick={()=>void save()}>{scheduled?"Reschedule premiere":"Schedule premiere"}</button>
     {plan&&<button className="secondary" disabled={busy} onClick={()=>void save(true)}>Cancel premiere</button>}
    </div>
   </>}
  {error&&<p className="error-box" role="alert">{error}</p>}
 </div>;
}
