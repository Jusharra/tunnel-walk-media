import {useEffect,useState} from "react";
import {supabase} from "./lib/supabase";

export type VoiceCue={key:string;who:string;text:string;at:number;voice:string;direction:string};
export type VoiceAsset={id:string;status:string;cue_key:string;voice:string;model:string;created_at:string;asset_version:number;signed_url:string|null};
export type VoiceLibrary={cues:VoiceCue[];assets:VoiceAsset[];can_generate:boolean;can_approve:boolean;model:string;disclosure:string};
export async function voiceRequest(episodeId:string,body?:Record<string,unknown>):Promise<VoiceLibrary>{
 if(!supabase)throw Error("Supabase connection unavailable");
 const {data,error}=await supabase.functions.invoke("voice-production"+(body?"":"?episode_id="+encodeURIComponent(episodeId)),
  {method:body?"POST":"GET",...(body?{body:{episode_id:episodeId,...body}}:{})});
 if(error){
  const response=(error as {context?:Response}).context;
  if(response&&typeof response.json==="function"){
   const detail=await response.json().catch(()=>null) as {error?:string}|null;
   if(detail?.error)throw Error(detail.error);
  }
  throw Error(error.message);
 }
 if(data?.error)throw Error(data.error);
 return data as VoiceLibrary;
}
export default function EpisodeVoiceStudio({episodeId,episodeTitle,onRefresh}:{
 episodeId:string;episodeTitle:string;onRefresh?:(library:VoiceLibrary)=>void}){
 const [library,setLibrary]=useState<VoiceLibrary|null>(null);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 async function refresh(){
  if(!episodeId)return;
  try{const result=await voiceRequest(episodeId);setLibrary(result);onRefresh?.(result)}
  catch(e){setError(e instanceof Error?e.message:String(e))}
 }
 useEffect(()=>{setLibrary(null);setError("");void refresh()},[episodeId]);
 async function generate(cue:VoiceCue){
  if(!window.confirm("Generate the AI voice for "+cue.who+"? This uses separately billed OpenAI API credits, NOT ChatGPT/Astra subscription usage. This is one paid request; no automatic retries. Continue?"))return;
  setBusy(cue.key);setError("");setNotice("");
  try{
   await voiceRequest(episodeId,{action:"generate",cue_key:cue.key,confirm_paid_request:true});
   await refresh();setNotice("Generated "+cue.who+"'s voice privately. Listen and approve or reject it below.");
  }catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy("")}
 }
 async function review(asset:VoiceAsset,decision:"approved"|"rejected"){
  setBusy(asset.id);setError("");setNotice("");
  try{
   await voiceRequest(episodeId,{action:"review",asset_id:asset.id,decision});
   await refresh();setNotice("Voice "+decision+". The video is unchanged until you render a new audio mix.");
  }catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy("")}
 }
 if(!episodeId)return null;
 return <section className="production-panel" style={{marginBottom:22}}>
  <p className="eyebrow">CHARACTER VOICES / CANON-LOCKED DIALOGUE</p>
  <h2>Voice Casting & Dialogue</h2>
  <p className="muted">Nine screenplay-authentic dialogue cues from {episodeTitle}. Assigns consistent preset voices to Marcus, Coach Price, and supporting characters. Each generated line is saved privately, previewed, and approved before being mixed into a new render.</p>
  <div className="production-message"><strong>API billing control</strong><p>AI voice generation is optional, separately billable and requires clicking Generate and confirming each request. Your ChatGPT/Astra subscription does not pay these API requests. You may also use an optional uploaded dialogue/music track in the renderer.</p></div>
  <p className="muted">{library?.disclosure??"Loading voice production provider…"}</p>
  {error&&<div className="error-box" role="alert">{error}</div>}
  {notice&&<div className="production-message" role="status">{notice}</div>}
  <button className="secondary" disabled={Boolean(busy)} onClick={()=>void refresh()}>Refresh voice library</button>
  <div className="pipeline-asset-list" style={{marginTop:16}}>
  {library?.cues.map(c=>{
   const existing=library.assets.filter(a=>a.cue_key===c.key);
   const approved=existing.find(a=>a.status==="approved");
   return <article className="pipeline-asset" key={c.key}>
    <strong>{c.who} · {c.at.toFixed(1)}s</strong>
    <span>{c.text}</span>
    <small>Assigned AI voice: {c.voice} · {approved?"Approved voice ready for final mix":"No approved voice"}</small>
    {existing.map(a=><div key={a.id} style={{padding:"8px 0",borderTop:"1px solid #36505a"}}>
     <p className="muted">Voice version · {a.status.replaceAll("_"," ")} · {new Date(a.created_at).toLocaleString()}</p>
     {a.signed_url?<audio controls preload="none" src={a.signed_url} style={{width:"100%"}}/>:<p className="muted">Private preview unavailable; refresh the library.</p>}
     {a.status==="review"&&library.can_approve&&<div className="row-actions">
      <button className="secondary danger" disabled={Boolean(busy)} onClick={()=>void review(a,"rejected")}>Reject voice</button>
      <button className="primary" disabled={Boolean(busy)} onClick={()=>void review(a,"approved")}>Approve this voice</button>
     </div>}
    </div>)}
    {library.can_generate&&<button className="secondary" disabled={Boolean(busy)||existing.length>=2}
     onClick={()=>void generate(c)}>{busy===c.key?"Generating AI voice…":"Generate character voice · Paid API"}</button>}
   </article>
  })}
  </div>
  {library&&!library.can_generate&&<p className="muted">AI voice provider is unavailable or your role cannot generate voices. Existing approved audio remains usable.</p>}
 </section>;
}
