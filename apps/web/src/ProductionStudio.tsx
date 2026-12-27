import {useEffect,useState} from "react";
import {supabase} from "./lib/supabase";
import MediaStudio from "./MediaStudio";
import StoryboardPipeline from "./StoryboardPipeline";
import ProviderHealth from "./ProviderHealth";
import type {Episode} from "./lib/supabase";
type Job={id:string;episode_id:string;input_version?:number;job_type:string;run_mode:string;state:string;output_text:string|null;error_details:string|null;created_at:string;result?:{quality_status?:string;quality_reason?:string;stop_reason?:string;editorial_status?:string}|null};
type ScriptReview={id:string;job_id:string;episode_id:string;decision:string;review_note:string|null;source_version:number;created_at:string};
type Screenplay={id:string;title:string;version:number;script:string;approved:boolean};
type Settings={ai_enabled:boolean;provider_ready:boolean;text_provider?:string;text_model?:string;can_authorize_script_retry?:boolean;pilot_max_text_jobs?:number;daily_estimated_usd?:number;monthly_estimated_usd?:number;max_job_estimated_usd?:number;can_review_scripts?:boolean};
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
 return data as {jobs?:Job[];job?:Job;production?:Settings;reviews?:ScriptReview[];review?:{decision:string;content_version:number};screenplay?:Screenplay};
}
const tasks=[["script_draft","Script draft"],["storyboard_draft","Storyboard"],["video_prompt","Video direction"],["continuity_review","Continuity audit"]];
export default function ProductionStudio({episodes,initialEpisode=""}:{episodes:Episode[];initialEpisode?:string}){
 const [episodeId,setEpisodeId]=useState(initialEpisode);const [type,setType]=useState("script_draft");
 const [mode,setMode]=useState("prompt_preview");const [jobs,setJobs]=useState<Job[]>([]);
 const [settings,setSettings]=useState<Settings|null>(null);const [selected,setSelected]=useState<Job|null>(null);
 const [reviews,setReviews]=useState<ScriptReview[]>([]);const [reviewNote,setReviewNote]=useState("");
 const [screenplay,setScreenplay]=useState<Screenplay|null>(null);
 const [busy,setBusy]=useState("");const [error,setError]=useState("");const [message,setMessage]=useState("");
 useEffect(()=>{if(episodes.length&&!episodeId)setEpisodeId(episodes.find(e=>e.stage==="producing")?.id??episodes[0].id)},[episodes,episodeId]);
 async function refresh(){try{const r=await request("GET");setJobs(r.jobs??[]);setSettings(r.production??null);setReviews(r.reviews??[]);setSelected(prev=>prev?(r.jobs??[]).find(j=>j.id===prev.id)??prev:null)}catch(e){setError(String(e))}}
 useEffect(()=>{void refresh()},[]);
 async function queue(){setBusy("queue");setError("");setMessage("");
   try{const r=await request("POST",{action:"queue",episode_id:episodeId,kind:type,mode});setMessage("Job queued. Select Run to execute.");if(r.job)setSelected(r.job);await refresh()}
   catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy("")}
 }
 async function run(job:Job){if(job.run_mode==="anthropic_text"&&!window.confirm("Start this paid script generation using your shared production budget?"))return;setBusy(job.id);setError("");setMessage("");
   try{const r=await request("POST",{action:"execute",job_id:job.id});if(r.job)setSelected(r.job);setMessage(r.job?.result?.quality_status==="incomplete"?"Output was truncated and is flagged for revision. Nothing was published.":"Output saved. Nothing was published or changed in the episode.");await refresh()}
   catch(e){setError(e instanceof Error?e.message:String(e));await refresh()}finally{setBusy("")}
 }
 async function openSavedScreenplay(){
   setBusy("open_screenplay");setError("");setMessage("");setSelected(null);setScreenplay(null);
   try{
     const r=await request("POST",{action:"saved_screenplay",episode_id:episodeId});
     if(!r.screenplay)throw Error("No saved screenplay returned");
     setScreenplay(r.screenplay);
   }catch(e){setError(e instanceof Error?e.message:String(e))}
   finally{setBusy("")}
 }
 async function approveSavedScreenplay(){
   if(!screenplay||screenplay.approved)return;
   setBusy("approve_screenplay");setError("");setMessage("");
   try{
     const r=await request("POST",{action:"approve_saved_screenplay",episode_id:screenplay.id,
        episode_version:screenplay.version,script:screenplay.script});
     if(r.review?.decision!=="approved")throw Error("No editorial approval returned");
     setScreenplay({...screenplay,approved:true});
     setMessage("Saved screenplay approved. You can now prepare its storyboard.");
     await refresh();
   }catch(e){setError(e instanceof Error?e.message:String(e))}
   finally{setBusy("")}
 }
 async function reviewScript(decision:"approved"|"revision_requested"|"rejected"){
   if(!selected||!settings?.can_review_scripts)return;
   if(decision!=="approved"&&reviewNote.trim().length<10){
     setError("Please explain what needs to change in at least 10 characters.");return;
   }
   setBusy("review");setError("");setMessage("");
   try{
     const response=await request("POST",{
       action:"review_script",job_id:selected.id,episode_version:selected.input_version,
       decision,note:reviewNote.trim()
     });
     if(!response.review)throw Error("No editorial review response returned");
     setMessage(decision==="approved"?
       "Script approved and saved to the episode canon. The content version has advanced. Nothing was published.":
       decision==="revision_requested"?"Revision requested and recorded; the episode script was not changed.":
       "Draft rejected and recorded; the episode script was not changed.");
     setReviewNote("");await refresh();
   }catch(e){setError(e instanceof Error?e.message:String(e))}
   finally{setBusy("")}
 }
 const selectedReview=selected?reviews.find(r=>r.job_id===selected.id):null;
 const isReviewable=Boolean(selected&&selected.state==="needs_review"&&
   selected.run_mode==="anthropic_text"&&selected.job_type==="script_draft"&&
   selected.result?.quality_status==="complete"&&!selectedReview&&!selected.result?.editorial_status);
 const ready=Boolean(settings?.ai_enabled&&settings?.provider_ready);
 const formatState=(job:Job)=>job.result?.editorial_status?`Editorial: ${job.result.editorial_status.replaceAll("_"," ")}`:job.result?.quality_status==="incomplete"?"Incomplete — review blocked":job.state.replaceAll("_"," ");
 const producing=episodes.find(e=>e.id===episodeId)?.stage==="producing";
 const eligible=producing&&type==="script_draft";
 return <div className="content-container production-page"><div className="page-top"><div><p className="eyebrow">TUNNEL WALK / CREATIVE SYSTEM</p><h1>Production Engine.</h1><p className="subtitle">Queue original scripts, storyboard briefs, video prompts, and continuity audits.</p></div><button className="secondary" onClick={()=>void refresh()}>Refresh</button></div>
 <div className="production-banner"><strong>EPISODE PRODUCTION</strong><span>Approve story, then authorize production in Episode Studio.</span><span>Scripts and reference-guided images use shared budget limits. All generated material requires review.</span></div><div className="production-banner"><strong>PRODUCTION BACKEND CONNECTED</strong><span>Free creative briefs: ready</span><span>Claude text: {ready?"configured":"not configured"}</span><span>Website publishing available</span></div>
 <ProviderHealth/><div className="production-grid"><section className="production-panel"><p className="eyebrow">01 / CREATE JOB</p>
 <label className="field-label" htmlFor="episode-select">EPISODE</label><select id="episode-select" value={episodeId} disabled={!!busy} onChange={e=>{setEpisodeId(e.target.value);setScreenplay(null);setError("");setMessage("")}}>{episodes.map(e=><option key={e.id} value={e.id}>EP {e.episode_number} · {e.title}</option>)}</select>
 <label className="field-label" htmlFor="task-select">TASK</label><select id="task-select" value={type} onChange={e=>setType(e.target.value)}>{tasks.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
 <label className="field-label" htmlFor="mode-select">MODE</label><select id="mode-select" value={mode} onChange={e=>setMode(e.target.value)}><option value="prompt_preview">Creative brief · no external AI charge</option><option value="anthropic_text" disabled={!ready||!eligible}>Claude script draft · {ready?"ready":"disabled"}</option></select>
 <p className="production-tip">Approve the story and production first. Paid script drafts require manual execution and editorial review. Manage shared limits in Character Design.</p>
 <button className="primary" disabled={mode==="anthropic_text"&&(!eligible||!ready)||!episodeId||Boolean(busy)} onClick={()=>void queue()}>{busy==="queue"?"Queuing…":"Queue Production Job"}</button>
 {producing&&settings?.can_review_scripts&&<div className="modal-actions">
  <button className="secondary" disabled={!!busy} onClick={()=>void openSavedScreenplay()}>{busy==="open_screenplay"?"Loading screenplay…":"Review saved screenplay · Free"}</button>
 </div>}</section>
 <section className="production-panel"><p className="eyebrow">02 / JOB QUEUE</p><h2>Recent jobs <span className="count-pill">{jobs.length}</span></h2>
 {!jobs.length?<p className="muted">Queue a production brief to get started.</p>:<div className="production-list">{jobs.map(j=><div className="production-job" key={j.id}><button onClick={()=>{setSelected(j);setReviewNote("");setScreenplay(null)}}><strong>{tasks.find(t=>t[0]===j.job_type)?.[1]??j.job_type}</strong><small>{episodes.find(e=>e.id===j.episode_id)?.title??"Episode"} · {j.result?.quality_status==="saved_screenplay"?"Saved screenplay":j.run_mode==="prompt_preview"?"Creative brief":"AI draft"}</small></button><span>{formatState(j)}</span>{j.state==="failed"&&j.error_details&&<small className="production-job-error" title={j.error_details}>{j.error_details}</small>}{j.state==="queued"&&<button className="production-run" disabled={Boolean(busy)} onClick={()=>void run(j)}>{busy===j.id?"Running…":"Run"}</button>}</div>)}</div>}</section></div>
 {(error||message)&&<div role="status" className={error?"error-box":"production-message"}>{error||message}</div>}
 {screenplay&&<section className="production-panel production-output" aria-label="Saved screenplay review">
  <div className="production-output-heading"><div><h2>{screenplay.title} · Saved screenplay</h2>
   <p className="muted">Version {screenplay.version} · {screenplay.approved?"Approved":"Awaiting editorial approval"}</p>
  </div><button className="secondary" disabled={!!busy} onClick={()=>setScreenplay(null)}>Close</button></div>
  <pre>{screenplay.script}</pre>
  {!screenplay.approved&&<button className="primary" disabled={!!busy} onClick={()=>void approveSavedScreenplay()}>
   {busy==="approve_screenplay"?"Approving…":"Approve saved screenplay"}
  </button>}
 </section>}
 {selected&&<section className="production-panel production-output"><div className="production-output-heading"><div><p className="eyebrow">03 / OUTPUT</p><h2>{tasks.find(t=>t[0]===selected.job_type)?.[1]} · {formatState(selected)}</h2></div><button className="secondary" onClick={()=>setSelected(null)}>Close</button></div>
 {selected.result?.quality_status==="incomplete"&&<div role="alert" className="error-box">
    <strong>Incomplete generation — do not approve or send to artwork.</strong><p>{selected.result.quality_reason??"The script is missing its ending."}</p>
    <p>The original text is preserved below for editorial reference. No additional paid generation occurs automatically.</p>
   </div>}
 {selected.result?.quality_status==="complete"&&<p className="production-message">Complete draft detected; editorial approval is still required.</p>}
 {selected.run_mode==="prompt_preview"&&selected.result?.quality_status!=="saved_screenplay"&&<p className="muted">This is a creative prompt assembled from canon, not generated by an AI model.</p>}
 {selected.output_text?<><pre>{selected.output_text}</pre><button className="secondary" onClick={()=>void navigator.clipboard.writeText(selected.output_text||"")}>Copy Output</button></>:<p className="muted">{selected.error_details||"Queue this job, then click Run."}</p>}
 {selectedReview&&<div className="production-message" role="status">
   <strong>Editorial decision: {selectedReview.decision.replaceAll("_"," ")}</strong>
   <p>{selectedReview.review_note||"No notes recorded."}</p>
   <small>Reviewed {new Date(selectedReview.created_at).toLocaleString()} · Episode source version {selectedReview.source_version}</small>
  </div>}
 {isReviewable&&<div className="production-panel" role="region" aria-label="Editorial script approval">
   <p className="eyebrow">EDITORIAL APPROVAL CENTER</p>
   <h3>Review this complete Claude script</h3>
   <p className="muted">Completeness is a technical check, not editorial approval. Compare the script and continuity flags above before deciding.</p>
   <p className="muted"><strong>Approve:</strong> atomically replaces the episode's current canonical script, saves the previous script in review history, and increments its content version. This does not publish content or generate media.</p>
   <p className="muted"><strong>Request changes / Reject:</strong> records your decision and leaves the canonical episode script untouched.</p>
   <label htmlFor="editorial-review-note" className="field-label">REVIEW NOTES (REQUIRED FOR CHANGES OR REJECTION)</label>
   <textarea id="editorial-review-note" maxLength={2000} value={reviewNote} onChange={e=>setReviewNote(e.target.value)}
     placeholder="Check Marcus's eyes, open-tryout uniform, stopwatch, and the owner's storyline before approval."/>
   {settings?.can_review_scripts?<div className="modal-actions">
     <button className="secondary danger" disabled={Boolean(busy)} onClick={()=>void reviewScript("rejected")}>Reject draft</button>
     <button className="secondary" disabled={Boolean(busy)} onClick={()=>void reviewScript("revision_requested")}>Request changes</button>
     <button className="primary" disabled={Boolean(busy)} onClick={()=>void reviewScript("approved")}>Approve and save episode script</button>
   </div>:<p className="muted">Only owners and editors can make editorial decisions.</p>}
  </div>}
 </section>} <StoryboardPipeline episodes={episodes} initialEpisode={initialEpisode}/><MediaStudio episodes={episodes}/></div>;
}
