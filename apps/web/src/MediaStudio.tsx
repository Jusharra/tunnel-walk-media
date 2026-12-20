import {useEffect,useState} from "react";
import type {Episode} from "./lib/supabase";
import {supabase} from "./lib/supabase";

type Job={id:string;episode_id:string;job_type:string;run_mode:string;state:string;output_text:string|null;error_details:string|null;created_at:string};
type Asset={id:string;episode_id:string;kind:string;status:string;signed_url:string|null;created_at:string;provenance:Record<string,unknown>};
type State={image_ready:boolean;voice_ready:boolean;image_configured:boolean;voice_configured:boolean;paid_enabled:boolean};
async function call(method:"GET"|"POST", body?:Record<string,unknown>){
 if(!supabase)throw Error("Supabase connection unavailable");
 const {data,error}=await supabase.functions.invoke("media-generation",{method,...(body?{body}:{})});
 if(error)throw Error(error.message);
 if(data?.error)throw Error(data.error);
 return data as {jobs?:Job[];assets?:Asset[];status?:State;job?:Job};
}

export default function MediaStudio({episodes}:{episodes:Episode[]}){
 const [episode,setEpisode]=useState("");
 const [type,setType]=useState<"image_panel"|"voiceover">("image_panel");
 const [mode,setMode]=useState<"prompt_preview"|"openai_media">("prompt_preview");
 const [narration,setNarration]=useState("");
 const [jobs,setJobs]=useState<Job[]>([]);
 const [assets,setAssets]=useState<Asset[]>([]);
 const [status,setStatus]=useState<State|null>(null);
 const [selected,setSelected]=useState<Job|null>(null);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 useEffect(()=>{if(!episode&&episodes.length)setEpisode(episodes[0].id)},[episodes,episode]);
 async function refresh(){
   try{const data=await call("GET");setJobs(data.jobs??[]);setAssets(data.assets??[]);setStatus(data.status??null)}
   catch(e){setError(e instanceof Error?e.message:"Media service failed");}
 }
 useEffect(()=>{void refresh()},[]);
 const pilot=episodes.find(e=>e.title==="The Tryout");
 const allowed=type==="voiceover"&&Boolean(status?.voice_ready)&&episode===pilot?.id&&pilot?.stage==="producing";
 async function queue(){
   setBusy("queue");setError("");setMessage("");
   try{const data=await call("POST",{action:"queue",episode_id:episode,kind:type,mode,narration});
     if(data.job)setSelected(data.job);
     setMessage("Media job queued. Click Run when ready.");await refresh();
   }catch(e){setError(e instanceof Error?e.message:"Unable to create media job");}
   finally{setBusy("");}
 }
 async function run(job:Job){
   setBusy(job.id);setError("");setMessage("");
   try{const data=await call("POST",{action:"execute",job_id:job.id});
     if(data.job)setSelected(data.job);
     setMessage("Media operation completed. Review the output below.");await refresh();
   }catch(e){setError(e instanceof Error?e.message:"Media generation failed");await refresh();}
   finally{setBusy("");}
 }
 return <section className="media-studio">
   <div className="page-top"><div><p className="eyebrow">TUNNEL WALK / IMAGE & AUDIO</p><h1>Media Generation.</h1><p className="subtitle">Build character-consistent panels and synthetic narration using secured storage.</p></div><button className="secondary" onClick={()=>void refresh()}>Refresh Media</button></div>
   <div className="production-banner"><strong>MEDIA PIPELINE</strong><span>Image API: {status?.image_ready?"Enabled":"Off"}</span><span>Speech API: {status?.voice_ready?"Enabled":"Off"}</span><span>Private storage: configured</span></div>
   <div className="production-grid">
    <div className="production-panel">
     <p className="eyebrow">04 / MEDIA JOB</p>
     <label htmlFor="media-episode" className="field-label">EPISODE</label>
     <select id="media-episode" value={episode} onChange={e=>setEpisode(e.target.value)}>{episodes.map(e=><option value={e.id} key={e.id}>EP {e.episode_number} · {e.title}</option>)}</select>
     <label htmlFor="media-type" className="field-label">ASSET TYPE</label>
     <select id="media-type" value={type} onChange={e=>{setType(e.target.value as "image_panel"|"voiceover");setMode("prompt_preview")}}>
       <option value="image_panel">Visual storyboard panel (portrait)</option>
       <option value="voiceover">AI narration (audio)</option>
     </select>
     {type==="voiceover"&&<><label className="field-label" htmlFor="narration">NARRATION SCRIPT (OPTIONAL FOR PREVIEW)</label>
       <textarea id="narration" value={narration} onChange={e=>setNarration(e.target.value)} maxLength={1300} placeholder="Short, original narration to speak aloud. Leave empty to use the episode logline."/></>}
     <label htmlFor="media-mode" className="field-label">EXECUTION MODE</label>
     <select id="media-mode" value={mode} onChange={e=>setMode(e.target.value as "prompt_preview"|"openai_media")}>
       <option value="prompt_preview">Creative brief · $0 external API spend</option>
       <option value="openai_media" disabled={!allowed}>AI generation · {allowed?"ready":"provider not enabled"}</option>
     </select>
     <p className="production-tip">Images and audio remain private and require review. For all paid storyboard images, use the reference-locked Storyboard Pipeline above. The legacy media tool retains free creative briefs; it cannot bypass character approval. Synthetic voice stays disabled.</p>
     <button className="primary" onClick={()=>void queue()} disabled={!episode||Boolean(busy)}>{busy==="queue"?"Queuing…":"Queue Media Job"}</button>
    </div>
    <div className="production-panel"><p className="eyebrow">05 / MEDIA QUEUE</p><h2>Recent media jobs <span className="count-pill">{jobs.length}</span></h2>
     {!jobs.length?<p className="muted">Create a media brief to initialize the queue.</p>:<div className="production-list">{jobs.map(j=><div className="production-job" key={j.id}>
       <button onClick={()=>setSelected(j)}><strong>{j.job_type==="image_panel"?"Image panel":"Narration"}</strong><small>{episodes.find(e=>e.id===j.episode_id)?.title??"Episode"} · {j.run_mode==="prompt_preview"?"Creative brief":"Provider-generated"}</small></button>
       <span>{j.state.replaceAll("_"," ")}</span>{j.state==="queued"&&<button className="production-run" onClick={()=>void run(j)} disabled={Boolean(busy)}>{busy===j.id?"Working…":"Run"}</button>}
      </div>)}</div>}
    </div>
   </div>
   {(error||message)&&<p role="status" className={error?"error-box":"production-message"}>{error||message}</p>}
   {selected&&<div className="production-panel production-output">
    <div className="production-output-heading"><h2>Media job · {selected.state.replaceAll("_"," ")}</h2><button className="secondary" onClick={()=>setSelected(null)}>Close</button></div>
    {selected.run_mode==="prompt_preview"&&<p className="muted">Preview is an instruction brief only; no image or voice has been generated.</p>}
    {selected.output_text?<pre>{selected.output_text}</pre>:<p className="muted">{selected.error_details??"The job has not produced text output. Check the artifact library for generated media."}</p>}
   </div>}
   <div className="production-panel production-output"><p className="eyebrow">06 / PRIVATE ASSET LIBRARY</p><h2>Generated artwork & audio <span className="count-pill">{assets.length}</span></h2>
    {!assets.length?<p className="muted">Your private media library will populate after you enable AI generation and render approved assets.</p>:
    <div className="asset-grid">{assets.map(a=><div key={a.id} className="asset-card">
      {a.kind==="panel"&&a.signed_url?<img src={a.signed_url} alt="AI-generated storyboard panel awaiting review"/>:
       a.kind==="audio"&&a.signed_url?<audio controls src={a.signed_url} preload="none"/>:<p>Media preview unavailable</p>}
      <span>{a.kind==="audio"?"Synthetic audio":"Storyboard panel"} · {a.status}</span>
      {a.signed_url&&<a href={a.signed_url} target="_blank" rel="noreferrer">Open temporary preview</a>}
    </div>)}</div>}
    <p className="muted" style={{fontSize:11,marginTop:17}}>Private signed links expire after 10 minutes. Refresh to renew access. Audio is AI-generated and must be disclosed if published.</p>
   </div>
 </section>;
}
