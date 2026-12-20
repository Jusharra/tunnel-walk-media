import {useEffect,useRef,useState} from "react";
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
 const [recordingCue,setRecordingCue]=useState("");
 const recorderRef=useRef<MediaRecorder|null>(null);
 const [recordedClip,setRecordedClip]=useState<{key:string;blob:Blob;mime:string;url:string}|null>(null);
 useEffect(()=>()=>{if(recordedClip?.url)URL.revokeObjectURL(recordedClip.url)},[recordedClip]);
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
 async function record(cue:VoiceCue){
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined"){
   setError("Microphone recording is unsupported in this browser.");return;
  }
  const mime=["audio/webm;codecs=opus","audio/webm","audio/ogg;codecs=opus","audio/ogg"]
   .find(m=>MediaRecorder.isTypeSupported(m));
  if(!mime){setError("Browser voice recording requires WebM or OGG audio support.");return}
  setError("");setNotice("");
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   const recorder=new MediaRecorder(stream,{mimeType:mime});
   const chunks:Blob[]=[];
   recorderRef.current=recorder;setRecordingCue(cue.key);
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
   recorder.onstop=()=>{
    stream.getTracks().forEach(t=>t.stop());setRecordingCue("");recorderRef.current=null;
    const base=mime.split(";")[0],blob=new Blob(chunks,{type:base});
    if(blob.size<512||blob.size>5000000){setError("Recording must contain audio and be under 5 MB.");return}
    setRecordedClip({key:cue.key,blob,mime:base,url:URL.createObjectURL(blob)});
    setNotice("Recorded "+cue.who+"'s line locally. Preview it, then save it privately for review. No API charges.");
   };
   recorder.onerror=()=>{stream.getTracks().forEach(t=>t.stop());setRecordingCue("");setError("Microphone recording failed")};
   recorder.start();
  }catch(e){setRecordingCue("");setError(e instanceof Error?e.message:String(e))}
 }
 async function saveRecording(){
  if(!recordedClip||!supabase)return;
  setBusy("recording");setError("");setNotice("");
  try{
   const {key,blob,mime}=recordedClip;
   const init=await voiceRequest(episodeId,{action:"init_recording",cue_key:key,mime_type:mime,size_bytes:blob.size})
    as VoiceLibrary&{upload?:{id:string;path:string;token:string}};
   if(!init.upload)throw Error("Private microphone upload could not be initialized");
   const {error:uploadError}=await supabase.storage.from("production-private")
    .uploadToSignedUrl(init.upload.path,init.upload.token,blob,{contentType:mime,upsert:false});
   if(uploadError)throw Error("Private recording upload failed: "+uploadError.message);
   await voiceRequest(episodeId,{action:"complete_recording",cue_key:key,
    path:init.upload.path,size_bytes:blob.size,mime_type:mime});
   setRecordedClip(null);await refresh();
   setNotice("Voice saved privately for editorial review. No AI credits or local software required.");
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
  <div className="production-message"><strong>Two ways to create a voice</strong><p><b>Generate AI voice:</b> uses provider credits with explicit confirmation. <b>Record voice:</b> use your microphone in this browser for free (no downloads or desktop software). Both routes require approval before they enter the episode.</p></div>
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
    <div className="row-actions" style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:10}}>
    {recordingCue===c.key?
      <button className="secondary" onClick={()=>recorderRef.current?.stop()}>Stop voice recording</button>:
      <button className="secondary" disabled={Boolean(busy)||Boolean(recordingCue)}
       onClick={()=>void record(c)}>Record this dialogue · Free</button>}
    {library.can_generate&&<button className="secondary" disabled={Boolean(busy)||existing.filter(a=>a.model).length>=2}
     onClick={()=>void generate(c)}>{busy===c.key?"Generating AI voice…":"Generate character voice · Paid API"}</button>}
    </div>
    {recordedClip?.key===c.key&&<div style={{marginTop:10}}>
     <p className="muted">Your new microphone recording (not yet uploaded)</p>
     <audio controls src={recordedClip.url} style={{width:"100%"}}/>
     <button className="primary" disabled={Boolean(busy)} onClick={()=>void saveRecording()}>
      {busy==="recording"?"Saving recording…":"Save recording privately for review"}</button>
    </div>}
   </article>
  })}
  </div>
  {library&&!library.can_generate&&<p className="muted">Paid AI voice generation is currently unavailable or not authorized. Free browser microphone recording remains available.</p>}
 </section>;
}
