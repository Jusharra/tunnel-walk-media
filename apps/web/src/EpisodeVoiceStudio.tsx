import VoicePicker,{type Assignment,type Speaker} from "./VoicePicker";
import {useEffect,useRef,useState} from "react";
import {supabase} from "./lib/supabase";

export type VoiceCue={key:string;who:string;text:string;speaker?:string;cast?:Assignment|null;at:number;voice:string;direction:string};
export type VoiceAsset={id:string;status:string;cue_key:string;voice:string;model:string;created_at:string;asset_version:number;signed_url:string|null};
export type VoiceLibrary={cues:VoiceCue[];frozen:boolean;can_record:boolean;version:number;script:string;cast:Speaker[];assets:VoiceAsset[];can_generate:boolean;can_approve:boolean;model:string;disclosure:string};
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
 const [speaker,pick]=useState(""),[text,write]=useState(""),[at,time]=useState("");
 const person=library?.cast.find(x=>x.id===speaker)??library?.cast[0];
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [recordingCue,setRecordingCue]=useState("");
 const recorderRef=useRef<MediaRecorder|null>(null);
 const [recordedClip,setRecordedClip]=useState<{key:string;voice_id:string;blob:Blob;mime:string;url:string}|null>(null);
 useEffect(()=>()=>{if(recordedClip?.url)URL.revokeObjectURL(recordedClip.url)},[recordedClip]);
 async function refresh(){
  if(!episodeId)return;
  try{setError("");const result=await voiceRequest(episodeId);setLibrary(result);onRefresh?.(result)}
  catch(e){setError(e instanceof Error?e.message:String(e))}
 }
 useEffect(()=>{setLibrary(null);setError("");void refresh()},[episodeId]);
 useEffect(()=>()=>{const rec=recorderRef.current;if(rec){rec.onstop=null;rec.stream.getTracks().forEach(t=>t.stop())}},[]);
 async function addLine(existing?:VoiceCue){
  if(!library)return;
  const start=existing?window.prompt("Start time in seconds (0–49.99)",String(existing.at)):at;
  if(!start?.trim())return;
  setBusy("line");setNotice("");
  try{
   await voiceRequest(episodeId,{action:"cue",version:library.version,speaker:existing?.speaker||person?.id,text:existing?.text||text,at:Number(start),cue_key:existing?.key});
   await refresh();write("");time("");setNotice("Timing saved.");
  }catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy("")}
 }
 async function generate(cue:VoiceCue,attempt:number){
  if(!window.confirm("Use ElevenLabs credits for "+cue.who+" as "+cue.voice+"? This sends "+cue.text.length+" characters to ElevenLabs for one take. Credits are separate from the image and script budget."))return;
  setBusy(cue.key);setError("");setNotice("");
  try{
   await voiceRequest(episodeId,{action:"generate",version:library?.version,voice_id:cue.cast?.id,cue_key:cue.key,attempt,confirm_paid_request:true});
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
    setRecordedClip({key:cue.key,voice_id:cue.cast!.id,blob,mime:base,url:URL.createObjectURL(blob)});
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
   const init=(await voiceRequest(episodeId,{action:"init_recording",version:library?.version,voice_id:recordedClip.voice_id,cue_key:key,mime_type:mime,size_bytes:blob.size})) as VoiceLibrary&{upload?:{id:string;path:string;token:string}};
   if(!init.upload)throw Error("Private microphone upload could not be initialized");
   const {error:uploadError}=await supabase.storage.from("production-private")
    .uploadToSignedUrl(init.upload.path,init.upload.token,blob,{contentType:mime,upsert:false});
   if(uploadError)throw Error("Private recording upload failed: "+uploadError.message);
   await voiceRequest(episodeId,{action:"complete_recording",version:library?.version,voice_id:recordedClip.voice_id,cue_key:key,
    path:init.upload.path,size_bytes:blob.size,mime_type:mime});
   setRecordedClip(null);await refresh();
   setNotice("Voice saved privately for editorial review. No AI credits or local software required.");
  }catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy("")}
 }
 async function review(asset:VoiceAsset,decision:"approved"|"rejected"){
  setBusy(asset.id);setError("");setNotice("");
  try{
   await voiceRequest(episodeId,{action:"review",version:library?.version,asset_id:asset.id,decision});
   await refresh();setNotice("Voice "+decision+". The video is unchanged until you render a new audio mix.");
  }catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy("")}
 }
 if(!episodeId)return null;
 return <section className="production-panel" style={{marginBottom:22}}>
  <h2>Episode dialogue</h2>
  <p className="muted">Record or generate takes from the approved script and set when each line plays. Choose recurring character voices in Voice Studio.</p>
  <p className="muted">{episodeTitle} · {library?.disclosure||"Choose an episode with an approved script."}</p>
  {error&&<div className="error-box" role="alert">{error}</div>}
  {notice&&<div className="production-message" role="status">{notice}</div>}
  <button className="secondary" disabled={Boolean(busy)} onClick={()=>void refresh()}>Refresh episode dialogue</button>
  {library&&!library.frozen&&library.can_approve&&<>
   {person?<><label className="field-label">SPEAKER<select value={person.id} onChange={e=>pick(e.target.value)}>
    {library.cast.map(p=><option key={p.id} value={p.id}>{p.name} · {p.cast?.name||"Needs casting"}</option>)}
   </select></label>
   <details key={person.id}><summary style={{cursor:"pointer"}}>Recording source for {person.name}</summary>
    <VoicePicker key={person.id} person={person.id} name={person.name} changed={()=>{setRecordedClip(null);void refresh()}}/>
   </details>
   <details><summary style={{cursor:"pointer"}}>Approved script · select a line to copy it</summary>
    <p style={{whiteSpace:"pre-wrap",userSelect:"text"}}>{library.script}</p></details>
   <form onSubmit={e=>{e.preventDefault();void addLine()}}>
    <label>Dialogue from the approved script<textarea required value={text} onChange={e=>write(e.target.value)} maxLength={450} rows={2} placeholder="Paste only the words the character says"/></label>
    <label>Start in seconds<input required type="number" min="0" max="49.99" step="0.01" value={at} onChange={e=>time(e.target.value)}/></label>
    <button className="primary" disabled={!!busy||!library.script?.includes(text.trim())||!text.trim()}>Add line for {person.name}</button>
   </form>
   <p className="production-tip">ElevenLabs uses separate credits. Up to two generated takes per line and voice, 18 per script version. Each take requires review.</p>
   </>:<p>No characters are linked to this episode.</p>}
  </>}
  <div className="pipeline-asset-list" style={{marginTop:16}}>
  {library?.cues.map(c=>{
   const existing=library.assets.filter(a=>a.cue_key===c.key);
   const approved=existing.find(a=>a.status==="approved");
   return <article className="pipeline-asset" key={c.key}>
    <strong>{c.who} · {c.at.toFixed(1)}s</strong>
    <span>{c.text}</span>
    <small>Voice: {c.voice} · {approved?"Newest approved take ready for mix":"No approved voice"}</small>
    {existing.map(a=><div key={a.id} style={{padding:"8px 0",borderTop:"1px solid #36505a"}}>
     <p className="muted">Voice version · {a.status.replaceAll("_"," ")} · {new Date(a.created_at).toLocaleString()}</p>
     {a.signed_url?<audio controls preload="none" src={a.signed_url} style={{width:"100%"}}/>:<p className="muted">Private preview unavailable; refresh the library.</p>}
     {a.status==="review"&&library.can_approve&&<div className="row-actions">
      <button className="secondary danger" disabled={Boolean(busy)} onClick={()=>void review(a,"rejected")}>Reject voice</button>
      <button className="primary" disabled={Boolean(busy)} onClick={()=>void review(a,"approved")}>Approve this voice</button>
     </div>}
    </div>)}
    <div className="row-actions" style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:10}}>
    {library.can_approve&&<button className="secondary" disabled={!!busy} onClick={()=>void addLine(c)}>Adjust timing</button>}
    {library.can_record&&c.cast?.provider==="actor"&&(recordingCue===c.key?
      <button className="secondary" onClick={()=>recorderRef.current?.stop()}>Stop voice recording</button>:
      <button className="secondary" disabled={Boolean(busy)||Boolean(recordingCue)}
       onClick={()=>void record(c)}>Record this dialogue · Free</button>)}
    {c.cast?.provider==="elevenlabs"&&library.can_generate&&<button className="secondary" disabled={Boolean(busy)||existing.filter(a=>a.model).length>=2}
     onClick={()=>void generate(c,existing.filter(a=>a.model).length)}>{busy===c.key?"Generating AI voice…":"Generate take · ElevenLabs credits"}</button>}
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
  {library&&!library.frozen&&!library.can_generate&&<p className="muted">Paid AI voice generation is currently unavailable or not authorized. Choose a human performer to record with your microphone.</p>}
 </section>;
}
