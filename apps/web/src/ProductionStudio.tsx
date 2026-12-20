import {useEffect,useState} from "react";
import {supabase} from "./lib/supabase";
import MediaStudio from "./MediaStudio";
import ProviderHealth from "./ProviderHealth";
import type {Episode} from "./lib/supabase";
type Job={id:string;episode_id:string;job_type:string;run_mode:string;state:string;output_text:string|null;error_details:string|null;created_at:string;result?:{quality_status?:string;quality_reason?:string;stop_reason?:string}|null};
type Settings={ai_enabled:boolean;provider_ready:boolean;text_provider?:string;text_model?:string;can_authorize_script_retry?:boolean;pilot_max_text_jobs?:number;daily_estimated_usd?:number;monthly_estimated_usd?:number;max_job_estimated_usd?:number};
async function request(method:"GET"|"POST",body?:object){
 if(!supabase)throw Error("Backend unavailable");
 const {data,error}=await supabase.functions.invoke("production-engine",{method,...(body?{body}:{})});
 if(error){
   const context=(error as {context?:Response}).context;
   if(context && typeof context.json==="function"){
     const details=await context.json().catch(()=>null) as {error?:string}|null;
     if(details?.error)throw Error(details.error);
   }
   throw Error(error.message);
 }
 if(data?.error)throw Error(data.error);
 return data as {jobs?:Job[];job?:Job;production?:Settings};
}
const tasks=[["script_draft","Script draft"],["storyboard_draft","Storyboard"],["video_prompt","Video direction"],["continuity_review","Continuity audit"]];
export default function ProductionStudio({episodes}:{episodes:Episode[]}){
 const [episodeId,setEpisodeId]=useState("");const [type,setType]=useState("script_draft");
 const [mode,setMode]=useState("prompt_preview");const [jobs,setJobs]=useState<Job[]>([]);
 const [settings,setSettings]=useState<Settings|null>(null);const [selected,setSelected]=useState<Job|null>(null);
 const [busy,setBusy]=useState("");const [error,setError]=useState("");const [message,setMessage]=useState("");
 useEffect(()=>{if(episodes.length&&!episodeId)setEpisodeId(episodes[0].id)},[episodes,episodeId]);
 async function refresh(){try{const r=await request("GET");setJobs(r.jobs??[]);setSettings(r.production??null)}catch(e){setError(String(e))}}
 useEffect(()=>{void refresh()},[]);
 async function queue(){setBusy("queue");setError("");setMessage("");
   try{const r=await request("POST",{action:"queue",episode_id:episodeId,kind:type,mode});setMessage("Job queued. Select Run to execute.");if(r.job)setSelected(r.job);await refresh()}
   catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy("")}
 }
 async function run(job:Job){setBusy(job.id);setError("");setMessage("");
   try{const r=await request("POST",{action:"execute",job_id:job.id});if(r.job)setSelected(r.job);setMessage(r.job?.result?.quality_status==="incomplete"?"Output was truncated and is flagged for revision. Nothing was published.":"Output saved. Nothing was published or changed in the episode.");await refresh()}
   catch(e){setError(e instanceof Error?e.message:String(e));await refresh()}finally{setBusy("")}
 }
 const retryNeeded=jobs.some(j=>j.job_type==="script_draft"&&j.run_mode==="anthropic_text"&&j.result?.quality_status==="incomplete");
 const showRetryAuthorization=retryNeeded&&settings?.can_authorize_script_retry&&settings?.pilot_max_text_jobs===2;
 async function authorizeRetry(){
   setBusy("authorize");setError("");setMessage("");
   try{
     const r=await request("POST",{action:"authorize_script_retry",confirm_extra_estimated_usd:0.5}) as {authorized?:boolean};
     if(!r.authorized)throw Error("Authorization was not recorded");
     setMessage("One additional Claude script attempt authorized. Queue and Run it manually; no generation has started.");
     await refresh();
   }catch(e){setError(e instanceof Error?e.message:String(e))}
   finally{setBusy("")}
 }
 const ready=Boolean(settings?.ai_enabled&&settings?.provider_ready);
 const formatState=(job:Job)=>job.result?.quality_status==="incomplete"?"Incomplete — review blocked":job.state.replaceAll("_"," ");
 const pilot=episodes.find(e=>e.title==="The Tryout");
 const pilotApproved=pilot?.stage==="producing";
 return <div className="content-container production-page"><div className="page-top"><div><p className="eyebrow">TUNNEL WALK / CREATIVE SYSTEM</p><h1>Production Engine.</h1><p className="subtitle">Queue original scripts, storyboard briefs, video prompts, and continuity audits.</p></div><button className="secondary" onClick={()=>void refresh()}>Refresh</button></div>
 <div className="production-banner"><strong>THE TRYOUT · ONE-TIME PAID PILOT</strong><span>Approve story, then authorize production in Episode Studio.</span><span>Claude Opus 5.5 for scripts; Sunburst for images. All generated material requires review.</span></div><div className="production-banner"><strong>PRODUCTION BACKEND CONNECTED</strong><span>Free creative briefs: ready</span><span>Claude text: {ready?"configured":"not configured"}</span><span>Publishing: not connected</span></div>
 <ProviderHealth/><div className="production-grid"><section className="production-panel"><p className="eyebrow">01 / CREATE JOB</p>
 <label className="field-label" htmlFor="episode-select">EPISODE</label><select id="episode-select" value={episodeId} onChange={e=>setEpisodeId(e.target.value)}>{episodes.map(e=><option key={e.id} value={e.id}>EP {e.episode_number} · {e.title}</option>)}</select>
 <label className="field-label" htmlFor="task-select">TASK</label><select id="task-select" value={type} onChange={e=>setType(e.target.value)}>{tasks.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
 <label className="field-label" htmlFor="mode-select">MODE</label><select id="mode-select" value={mode} onChange={e=>setMode(e.target.value)}><option value="prompt_preview">Creative brief · no external AI charge</option><option value="anthropic_text" disabled={!ready||episodeId!==pilot?.id||!pilotApproved}>Claude Opus 5.5 script draft · {ready?"ready":"disabled"}</option></select>
 {showRetryAuthorization&&<div className="production-message" role="region" aria-label="Authorize one additional Claude attempt">
  <strong>Next step: complete The Tryout script</strong>
  <p>The two Claude pilot attempts were used, and the latest script is incomplete. To allow one more manually executed attempt, authorize an additional <strong>$0.50 estimated</strong> job and raise the application's daily estimate cap from <strong>$1.00 to $1.50</strong>. The monthly cap stays $2.00. These are estimates, not hard Anthropic billing limits.</p>
  <button className="secondary" disabled={Boolean(busy)} onClick={()=>void authorizeRetry()}>{busy==="authorize"?"Authorizing…":"Authorize one more Claude script attempt (estimated $0.50)"}</button>
  <p>Authorizing changes the pilot budget only. It does not queue, run, or automatically retry any paid job.</p>
 </div>}
 {retryNeeded&&settings?.pilot_max_text_jobs===3&&<div className="production-message">One additional Claude attempt is authorized. Select The Tryout / Script draft / Claude, then Queue and Run.</div>}
 <p className="production-tip">Outputs are saved separately and require review. For paid Claude testing, The Tryout must have story and production approvals. All other episodes stay in preview-only mode. This screen cannot publish or render video.</p>
 <button className="primary" disabled={!episodeId||Boolean(busy)} onClick={()=>void queue()}>{busy==="queue"?"Queuing…":"Queue Production Job"}</button></section>
 <section className="production-panel"><p className="eyebrow">02 / JOB QUEUE</p><h2>Recent jobs <span className="count-pill">{jobs.length}</span></h2>
 {!jobs.length?<p className="muted">Queue a production brief to get started.</p>:<div className="production-list">{jobs.map(j=><div className="production-job" key={j.id}><button onClick={()=>setSelected(j)}><strong>{tasks.find(t=>t[0]===j.job_type)?.[1]??j.job_type}</strong><small>{episodes.find(e=>e.id===j.episode_id)?.title??"Episode"} · {j.run_mode==="prompt_preview"?"Creative brief":"AI draft"}</small></button><span>{formatState(j)}</span>{j.state==="failed"&&j.error_details&&<small className="production-job-error" title={j.error_details}>{j.error_details}</small>}{j.state==="queued"&&<button className="production-run" disabled={Boolean(busy)} onClick={()=>void run(j)}>{busy===j.id?"Running…":"Run"}</button>}</div>)}</div>}</section></div>
 {(error||message)&&<div role="status" className={error?"error-box":"production-message"}>{error||message}</div>}
 {selected&&<section className="production-panel production-output"><div className="production-output-heading"><div><p className="eyebrow">03 / OUTPUT</p><h2>{tasks.find(t=>t[0]===selected.job_type)?.[1]} · {formatState(selected)}</h2></div><button className="secondary" onClick={()=>setSelected(null)}>Close</button></div>
 {selected.result?.quality_status==="incomplete"&&<div role="alert" className="error-box">
    <strong>Incomplete generation — do not approve or send to artwork.</strong><p>{selected.result.quality_reason??"The script is missing its ending."}</p>
    <p>The original text is preserved below for editorial reference. No additional paid generation occurs automatically.</p>
   </div>}
 {selected.result?.quality_status==="complete"&&<p className="production-message">Complete draft detected; editorial approval is still required.</p>}
 {selected.run_mode==="prompt_preview"&&<p className="muted">This is a creative prompt assembled from canon, not generated by an AI model.</p>}
 {selected.output_text?<><pre>{selected.output_text}</pre><button className="secondary" onClick={()=>void navigator.clipboard.writeText(selected.output_text||"")}>Copy Output</button></>:<p className="muted">{selected.error_details||"Queue this job, then click Run."}</p>}</section>}<MediaStudio episodes={episodes}/></div>;
}
