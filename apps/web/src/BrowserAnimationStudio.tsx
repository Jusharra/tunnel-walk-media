import {useEffect,useRef,useState} from "react";
import {supabase} from "./lib/supabase";
import {workflow} from "./WorkflowClient";
import EpisodeVoiceStudio, {voiceRequest} from "./EpisodeVoiceStudio";
import type {VoiceLibrary} from "./EpisodeVoiceStudio";
import {scheduleSceneSounds,scheduleVoiceAudio} from "./EpisodeSoundDesign";
import type {Episode} from "./lib/supabase";

type Panel={id:string;episode_id:string;episode_version:number;shot_number:number;scene_title:string;
 status:string;signed_url:string|null;script_excerpt:string};
type Library={shots?:Panel[];error?:string};
const timeline=[4,8,8,8,10,12] as const;
const captions=[
 "5:48 AM. Twelve-hour shift done. Tryout in 87 minutes.",
 "Don't sit down. If you sit down, you don't stand back up.",
 "Who invited unc?",
 "Footwork's heavy, Thirty-Four. Turf doesn't care about your bedtime.",
 "Just daylight. Give me one inch.",
 "Keep Thirty-Four. Cut the rest."
];
const totalSeconds=timeline.reduce((a,b)=>a+b,0);
const minValidDuration=totalSeconds-2,maxValidDuration=totalSeconds+3;
/** Detect MediaRecorder container/timestamp problems before a faulty draft can be saved. */
function probeDuration(blob:Blob):Promise<number>{
 return new Promise((resolve,reject)=>{
  const url=URL.createObjectURL(blob),video=document.createElement("video");
  let finished=false;
  const timeout=window.setTimeout(()=>finish(Error("Video metadata could not be read; refusing an unverified render.")),12000);
  function finish(result:number|Error){
   if(finished)return;finished=true;clearTimeout(timeout);
   video.removeAttribute("src");video.load();URL.revokeObjectURL(url);
   if(result instanceof Error)reject(result);else resolve(result);
  }
  video.preload="metadata";
  video.onloadedmetadata=()=>{const d=video.duration;
   if(Number.isFinite(d)&&d>0)finish(d);
   else finish(Error("Video duration is missing or invalid; this file cannot be approved."));
  };
  video.onerror=()=>finish(Error("Rendered video could not be decoded by this browser."));
  video.src=url;
 });
}

async function readPanels(episodeId:string){
 if(!supabase)throw Error("Production backend unavailable");
 const {data,error}=await supabase.functions.invoke("storyboard-pipeline",{method:"GET"});
 if(error)throw Error(error.message);
 if(data?.error)throw Error(data.error);
 return ((data as Library).shots??[]).filter(s=>s.episode_id===episodeId)
  .sort((a,b)=>a.shot_number-b.shot_number);
}
function wrapped(ctx:CanvasRenderingContext2D,s:string,x:number,y:number,maxWidth:number,lineHeight:number){
 const words=s.split(/\s+/),lines:string[]=[];let line="";
 for(const word of words){
  const probe=line?line+" "+word:word;
  if(ctx.measureText(probe).width>maxWidth&&line){lines.push(line);line=word}else line=probe;
 }
 if(line)lines.push(line);
 lines.slice(0,4).forEach((l,i)=>ctx.fillText(l,x,y+i*lineHeight));
}
function renderFrame(canvas:HTMLCanvasElement,images:HTMLImageElement[],seconds:number,showCaptions:boolean,cinematic:boolean,episodeTitle:string,mixCaptions:string[],dialogue?:string){
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("Canvas unavailable");
 const w=canvas.width,h=canvas.height;
 let start=0,idx=0;
 for(;idx<timeline.length-1;idx++){if(seconds<start+timeline[idx])break;start+=timeline[idx]}
 const local=Math.min(1,Math.max(0,(seconds-start)/timeline[idx]));
 const image=images[idx], zoom=cinematic&&idx===4?.24:cinematic&&idx===3?.15:.11;
 const scale=Math.max(w/image.width,h/image.height)*(1.07+zoom*local);
 const shift=(idx%2===0?1:-1)*Math.sin(local*Math.PI)*w*(cinematic?.056:.037);
 const iw=image.width*scale,ih=image.height*scale;
 ctx.fillStyle="#07151c";ctx.fillRect(0,0,w,h);
 ctx.save();ctx.translate(w/2,h/2);
 const shake=cinematic&&(idx===4||idx===3)?Math.sin(local*57)*Math.sin(local*Math.PI)*w*.009:0;
 const roll=cinematic&&idx===4?Math.sin(local*3.14)*.028:0;
 ctx.rotate(roll);
 ctx.drawImage(image,-iw/2+shift+shake,-ih/2+Math.cos(local*Math.PI)*h*.025,iw,ih);
 ctx.restore();
 if(cinematic&&idx===4){
  ctx.save();ctx.strokeStyle="rgba(255,201,118,0.20)";ctx.lineWidth=Math.max(2,w*.005);
  for(let k=0;k<14;k++){
   const y=h*(.18+k*.053),travel=((local*.8+k*.21)%1)*w*.4;
   ctx.beginPath();ctx.moveTo(-w*.08+travel,y);
   ctx.lineTo(w*.09+travel+local*w*.25,y-h*.035);ctx.stroke();
  }
  ctx.restore();
 }
 if(cinematic&&idx===5&&local>.2){
  ctx.fillStyle="rgba(9,24,36,"+(.13*Math.sin(local*Math.PI))+")";
  ctx.fillRect(0,0,w,h);
 }
 const fade=Math.max(0,1-local/.10,(local-.90)/.10);
 if(fade>0){ctx.fillStyle="rgba(2,8,16,"+Math.min(.85,fade*.75)+")";ctx.fillRect(0,0,w,h)}
 const v=ctx.createLinearGradient(0,h*.56,0,h);v.addColorStop(0,"rgba(0,0,0,0)");
 v.addColorStop(1,"rgba(0,0,0,.91)");ctx.fillStyle=v;ctx.fillRect(0,h*.56,w,h*.44);
 ctx.textAlign="left";ctx.fillStyle="#ffad52";ctx.font="bold "+Math.round(w*.024)+"px system-ui";
 ctx.fillText("TUNNEL WALK  /  "+episodeTitle.toUpperCase().slice(0,48),w*.055,h*.075);
 ctx.fillStyle="#ffffff";ctx.font="700 "+Math.round(w*.046)+"px system-ui";
 ctx.fillText("0"+(idx+1)+"  /  06",w*.055,h*.84);
 ctx.font="600 "+Math.round(w*.033)+"px system-ui";
 if(showCaptions)wrapped(ctx,dialogue??mixCaptions[idx]??"",w*.055,h*.89,w*.89,w*.047);
 ctx.fillStyle="#ffad52";ctx.fillRect(w*.055,h*.957,w*.89*(seconds/totalSeconds),Math.max(3,w*.006));
}
async function fetchImages(shots:Panel[],episodeId:string){
 const urls:string[]=[],images:HTMLImageElement[]=[];
 try{
  // Signed private URLs expire after ten minutes. The studio can be left open
  // while voices are cast; fetch fresh URLs at render time, not only page load.
  let fresh=await readPanels(episodeId);
  async function getImage(s:Panel){
   let panel=fresh.find(p=>p.id===s.id&&p.episode_version===s.episode_version);
   if(!panel||panel.status!=="approved"||!panel.signed_url)
    throw Error("Approved frame "+s.shot_number+" is unavailable. Check the Storyboard Pipeline.");
   let response=await fetch(panel.signed_url,{mode:"cors",cache:"no-store"});
   if(!response.ok&&(response.status===401||response.status===403||response.status===404)){
    // One safe refresh in case an image URL expired between listing and download.
    fresh=await readPanels(episodeId);
    panel=fresh.find(p=>p.id===s.id&&p.episode_version===s.episode_version);
    if(!panel?.signed_url)throw Error("Private preview link for frame "+s.shot_number+" is missing.");
    response=await fetch(panel.signed_url,{mode:"cors",cache:"no-store"});
   }
   if(!response.ok)throw Error("Frame "+s.shot_number+" download failed (HTTP "+response.status+"). Try Refresh approved frames.");
   const blob=await response.blob();
   if(!blob.type.startsWith("image/")||blob.size<100)
    throw Error("Frame "+s.shot_number+" returned an invalid image file.");
   return blob;
  }
  for(const shot of shots){
   const url=URL.createObjectURL(await getImage(shot));urls.push(url);
   const image=new Image();image.src=url;
   try{await image.decode()}catch{throw Error("Frame "+shot.shot_number+" could not be decoded as an image.")}
   images.push(image);
  }
  return {images,cleanup:()=>urls.forEach(u=>URL.revokeObjectURL(u))};
 }catch(e){urls.forEach(u=>URL.revokeObjectURL(u));throw e}
}
function supportedFormat():{mime:string;extension:"mp4"|"webm"}|null{
 if(typeof MediaRecorder==="undefined")return null;
 const mp4=["video/mp4;codecs=avc1.42E01E,mp4a.40.2","video/mp4;codecs=avc1.42E01E","video/mp4"];
 const webm=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"];
 for(const mime of [...mp4,...webm])if(MediaRecorder.isTypeSupported(mime))
  return {mime,extension:mime.startsWith("video/mp4")?"mp4":"webm"};
 return null;
}
export default function BrowserAnimationStudio({episodes,initialEpisode=""}:{episodes:Episode[];initialEpisode?:string}){
 const [episodeId,setEpisodeId]=useState(initialEpisode);
 const [panels,setPanels]=useState<Panel[]>([]);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [progress,setProgress]=useState(0);
 const [resolution,setResolution]=useState<"preview"|"full">("full");
 const [captionsOn,setCaptionsOn]=useState(true);
 const [soundFile,setSoundFile]=useState<File|null>(null);
 const [voiceLibrary,setVoiceLibrary]=useState<VoiceLibrary|null>(null);
 const [soundEffectsOn,setSoundEffectsOn]=useState(false);
 const [soundLevel,setSoundLevel]=useState(30);
 const [voiceLevel,setVoiceLevel]=useState(100);
 const [cinematicMotion,setCinematicMotion]=useState(true);
 const [recorded,setRecorded]=useState<Blob|null>(null);
 const [recordedType,setRecordedType]=useState<"mp4"|"webm">("mp4");
 const [actualDuration,setActualDuration]=useState<number|null>(null);
 const [fileUrl,setFileUrl]=useState("");
 const canvasRef=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{if(!episodeId&&episodes.length)
  setEpisodeId(episodes.find(e=>e.stage==="producing"||e.stage==="qa")?.id??episodes[0].id)},[episodes,episodeId]);
 useEffect(()=>{if(!episodeId)return;let canceled=false;setPanels([]);setError("");
  void readPanels(episodeId).then(s=>{if(!canceled)setPanels(s)}).catch(e=>{if(!canceled)setError(String(e))});
  return()=>{canceled=true};
 },[episodeId]);
 useEffect(()=>()=>{if(fileUrl)URL.revokeObjectURL(fileUrl)},[fileUrl]);
 const episode=episodes.find(e=>e.id===episodeId);
 const current=panels.filter(s=>s.episode_id===episodeId&&s.episode_version===episode?.content_version);
 const ready=current.length===6&&current.every((s,i)=>s.status==="approved"&&s.shot_number===i+1&&!!s.signed_url);
 const fmt=supportedFormat();
 async function refresh(){
  setBusy("refresh");setError("");
  try{setPanels(await readPanels(episodeId))}
  catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy("")}
 }
 async function render(){
  const canvas=canvasRef.current;
  if(!canvas||!ready||!fmt)return;
  setBusy("render");setError("");setNotice("");setProgress(0);setActualDuration(null);
  setRecorded(null);setFileUrl(old=>{if(old)URL.revokeObjectURL(old);return ""});
  let cleanup=()=>{};let audio:AudioContext|null=null;let recorder:MediaRecorder|null=null;
  let stream:MediaStream|null=null;let imageStream:MediaStream|null=null;let tick=0;
  let deadlineTimer:number|undefined;
  try{
   const loaded=await fetchImages(current,episodeId);cleanup=loaded.cleanup;
   canvas.width=resolution==="full"?1080:720;
   canvas.height=resolution==="full"?1920:1280;
   const title=episode?.title??"Episode";
   const mixCaptions=episodeId==="b9f1e123-31db-443a-a6a7-e8101bd1aae3"?captions:current.map(x=>x.scene_title);
   renderFrame(canvas,loaded.images,0,captionsOn,cinematicMotion,title,mixCaptions);
   imageStream=canvas.captureStream(30);
   audio=new AudioContext();await audio.resume();
   const destination=audio.createMediaStreamDestination();
   // No continuous oscillator: the old 55 Hz drone caused undesirable background hum.
   const soundBus=audio.createGain();soundBus.gain.value=soundLevel/100;
   soundBus.connect(destination);
   const voiceBus=audio.createGain();voiceBus.gain.value=voiceLevel/100;
   voiceBus.connect(destination);
   const renderVoiceLibrary=await voiceRequest(episodeId);
   if(renderVoiceLibrary.version!==episode?.content_version)throw Error("The script changed. Refresh and retry.");
   const approvedVoices=(renderVoiceLibrary?.assets??[]).filter(a=>a.status==="approved"&&a.signed_url);
   const decoded:Array<{at:number;buffer:AudioBuffer;who:string;text:string}>=[];
   for(const cue of renderVoiceLibrary?.cues??[]){
    const asset=approvedVoices.find(a=>a.cue_key===cue.key);
    if(!asset?.signed_url)continue;
    let response=await fetch(asset.signed_url,{cache:"no-store"});
    if(!response.ok){
     // Like storyboard links, approved voice URLs expire while the studio remains open.
     const renewed=await voiceRequest(episodeId);
     const fresh=renewed.assets.find(a=>a.id===asset.id&&a.status==="approved");
     if(!fresh?.signed_url)throw Error("Approved voice for "+cue.who+" is no longer available.");
     response=await fetch(fresh.signed_url,{cache:"no-store"});
    }
    if(!response.ok)throw Error("Approved voice for "+cue.who+" could not be loaded (HTTP "+response.status+").");
    const buffer=await audio.decodeAudioData(await response.arrayBuffer());
    if(cue.at+buffer.duration>totalSeconds)throw Error("Move the line for "+cue.who+" earlier so it finishes before the end.");
    decoded.push({at:cue.at,buffer,who:cue.who,text:cue.text});
   }
   if(soundFile){
    const buffer=await audio.decodeAudioData(await soundFile.arrayBuffer());
    const source=audio.createBufferSource();source.buffer=buffer;
    const g=audio.createGain();g.gain.value=.75;
    source.connect(g).connect(destination);source.start(0);
   }
   stream=new MediaStream([...imageStream.getVideoTracks(),...destination.stream.getAudioTracks()]);
   const chunks:Blob[]=[];
   recorder=new MediaRecorder(stream,{mimeType:fmt.mime,videoBitsPerSecond:resolution==="full"?4000000:2000000});
   const finished=new Promise<Blob>((resolve,reject)=>{
    recorder!.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    recorder!.onerror=()=>reject(Error("Browser video encoder failed"));
    recorder!.onstop=()=>{
     const blob=new Blob(chunks,{type:fmt.extension==="mp4"?"video/mp4":"video/webm"});
     if(blob.size<50000)reject(Error("Video output was unexpectedly small"));else resolve(blob);
    };
   });
   const begin=performance.now();
   // Recording one contiguous clip avoids fragmented MP4 timeslice timestamp anomalies.
   recorder.start();
   const origin=audio.currentTime+.08;
   if(soundEffectsOn)scheduleSceneSounds(audio,soundBus,origin);
   const placements=scheduleVoiceAudio(audio,voiceBus,decoded,origin);
   await new Promise<void>((resolve,reject)=>{
    let settled=false;
    const complete=()=>{if(settled)return;settled=true;resolve()};
    const fail=(error:Error)=>{if(settled)return;settled=true;reject(error)};
    // Independent 50-second cutoff even if painting stalls or the tab gets throttled.
    deadlineTimer=window.setTimeout(complete,totalSeconds*1000);
    const frame=(now:number)=>{
     if(settled)return;
     if(document.visibilityState!=="visible"){
      fail(Error("Keep this tab visible: the recording was interrupted before 50 seconds."));return;
     }
     const t=Math.min(totalSeconds,(now-begin)/1000);
     renderFrame(canvas,loaded.images,t,captionsOn,cinematicMotion,title,mixCaptions,decoded.find(clip=>t>=clip.at&&t<clip.at+clip.buffer.duration)?.text);
     setProgress(Math.round(100*t/totalSeconds));
     if(t>=totalSeconds){complete();return}
     tick=requestAnimationFrame(frame);
    };
    tick=requestAnimationFrame(frame);
   });
   if(deadlineTimer!==undefined){window.clearTimeout(deadlineTimer);deadlineTimer=undefined}
   cancelAnimationFrame(tick);
   // Stop recording as soon as the timeline ends; do not extend or loop final frames.
   if(recorder.state==="recording")recorder.stop();
   const blob=await finished;
   const duration=await probeDuration(blob);
   setActualDuration(duration);
   if(duration<minValidDuration||duration>maxValidDuration)
    throw Error("The browser encoded a "+duration.toFixed(1)+"-second file instead of "+totalSeconds+
     " seconds. This incorrect draft was blocked from saving. Try the 720×1280 preview encoder, "+
     "or report the browser version so we can replace its video encoder.");
   setRecorded(blob);setRecordedType(fmt.extension);
   setFileUrl(old=>{if(old)URL.revokeObjectURL(old);return URL.createObjectURL(blob)});
   const overlap=placements.some((p,i)=>i>0&&p.at<placements[i-1].at+placements[i-1].duration-.02);
   setNotice("Verified "+duration.toFixed(1)+"-second render. Original-voice mix ready with "+decoded.length+" approved character line(s) at their exact original speed and pitch. Continuous hum removed; effects "+(soundEffectsOn?"mixed softly":"muted")+". "+(overlap?"Some dialogue still overlaps—review timing carefully. ":"")+(fmt.extension==="webm"?"WebM produced; release QA requires MP4.":"MP4 draft ready.")+(decoded.length<(renderVoiceLibrary?.cues.length??9)?" Missing dialogue needs review.":""));
  }catch(e){
   if(recorder?.state==="recording")recorder.stop();
   setError(e instanceof Error?e.message:String(e));
  }finally{
   if(deadlineTimer!==undefined)window.clearTimeout(deadlineTimer);
   cancelAnimationFrame(tick);stream?.getTracks().forEach(t=>t.stop());
   imageStream?.getTracks().forEach(t=>t.stop());
   if(audio)await audio.close();cleanup();setBusy("");
  }
 }
 async function save(){
  if(!recorded||!episodeId||!supabase||actualDuration===null||actualDuration<minValidDuration||actualDuration>maxValidDuration)return;
  setBusy("upload");setError("");setNotice("");
  try{
   const mime=recordedType==="mp4"?"video/mp4":"video/webm";
   const init=await workflow("POST",episodeId,{action:"init_upload",episode_id:episodeId,
    role:"master_video",mime_type:mime,size_bytes:recorded.size,
    name:(episode?.title??"Episode")+" — Clean Dialogue Mix Draft",
    source:"manual",license_note:"Browser-rendered cinematic motion-comic of owner-approved original frames and individually approved voice clips. Clean audio bus with optional original synthesized SFX; human visual/audio rights and timing QA required."});
   if(!init.upload)throw Error("Could not initialize private video upload");
   const result=await supabase.storage.from("production-private")
    .uploadToSignedUrl(init.upload.path,init.upload.token,recorded,{contentType:mime,upsert:false});
   if(result.error)throw Error("Private video upload failed: "+result.error.message);
   await workflow("POST",episodeId,{action:"complete_upload",artifact_id:init.upload.id,size_bytes:recorded.size});
   setNotice("Video draft stored privately in Assets & Animation. Review and approve it there. Nothing published.");
  }catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy("")}
 }
 return <section className="production-panel" data-tour="browser-animation" style={{marginBottom:22}}>
  <p className="eyebrow">BROWSER ANIMATION / NO DESKTOP SOFTWARE</p>
  <h2>Animate & assemble an episode</h2>
  <p className="muted">A browser-only motion-comic renderer using your six approved storyboard frames. Creates a 50-second vertical sequence with cinematic pans, zooms, transitions, chapter markers and optional captions. No AI generation API calls or third-party media credits. This is not full character-motion AI animation.</p>
  <label className="field-label" htmlFor="browser-render-episode">APPROVED EPISODE</label>
  <select id="browser-render-episode" disabled={!!busy} value={episodeId}
   onChange={e=>{setEpisodeId(e.target.value);setVoiceLibrary(null);setRecorded(null);setNotice("");setProgress(0)}}>
   {episodes.map(e=><option value={e.id} key={e.id}>EP {e.episode_number} · {e.title}</option>)}
  </select>
  <p className="muted">Current storyboard: <strong>{current.filter(s=>s.status==="approved").length} / 6 approved frames</strong>.
   {ready?" Ready for browser rendering.":" Approve all six scenes in Storyboard Pipeline first."}</p>
  <label className="field-label" htmlFor="browser-resolution">VIDEO RESOLUTION</label>
  <select id="browser-resolution" value={resolution} onChange={e=>setResolution(e.target.value as "preview"|"full")}>
   <option value="full">1080 × 1920 · release-quality size</option>
   <option value="preview">720 × 1280 · faster test</option>
  </select>
  <label style={{display:"flex",gap:10,alignItems:"center",margin:"12px 0",fontSize:13}}>
   <input type="checkbox" checked={captionsOn} onChange={e=>setCaptionsOn(e.target.checked)}/> Show approved-script text captions
  </label>
  <label style={{display:"flex",gap:10,alignItems:"center",margin:"12px 0",fontSize:13}}>
   <input type="checkbox" checked={cinematicMotion} onChange={e=>setCinematicMotion(e.target.checked)}/>
   Enhanced cinematic camera action (impact shake, tracking acceleration, speed trails)
  </label>
  <div className="production-message" role="region" aria-label="Clean audio mix settings">
   <strong>Clean dialogue mix · new</strong>
   <p>The original approved voice clips now play at their exact recorded speed and pitch—no time-stretching or voice filters. The continuous hum is removed. Artificial effects start muted; enable them only if they improve the scene.</p>
   <label style={{display:"flex",gap:10,alignItems:"center",margin:"12px 0",fontSize:13}}>
    <input type="checkbox" checked={soundEffectsOn} onChange={e=>setSoundEffectsOn(e.target.checked)}/>
    Add subtle original scene effects (optional)
   </label>
   <label className="field-label" htmlFor="voice-level">VOICE VOLUME · {voiceLevel}%</label>
   <input id="voice-level" type="range" min="40" max="100" step="5" value={voiceLevel}
    onChange={e=>setVoiceLevel(Number(e.target.value))} style={{width:"100%"}}/>
   {soundEffectsOn&&<><label className="field-label" htmlFor="sound-level">SOUND EFFECTS VOLUME · {soundLevel}%</label>
    <input id="sound-level" type="range" min="0" max="70" step="5" value={soundLevel}
     onChange={e=>setSoundLevel(Number(e.target.value))} style={{width:"100%"}}/></>}
  </div>
  <p className="muted">Approved dialogue lines available for the next render: <strong>{voiceLibrary?.cues.filter(c=>voiceLibrary.assets.some(a=>a.cue_key===c.key&&a.status==="approved")).length??0} / {voiceLibrary?.cues.length??0}</strong>.
   The renderer automatically places approved character voices at screenplay timestamps. This draft can be rendered without voices for testing.</p>
  <label className="field-label" htmlFor="episode-audio">OPTIONAL ADDITIONAL MUSIC / DIALOGUE TRACK</label>
  <input id="episode-audio" type="file" accept="audio/*" disabled={!!busy}
   onChange={e=>setSoundFile(e.target.files?.[0]??null)}/>
  <p className="muted">Optional uploaded audio is mixed into the video alongside approved dialogue and original synthesized sound effects. Check synchronization, intelligibility, and rights before release.</p>
  <p className="muted">Browser encoder: <strong>{fmt?(fmt.extension==="mp4"?"MP4 supported":"WebM only — MP4 required for release"):"No supported video encoder"}</strong>.
   Keep this tab visible for the 50-second real-time recording.</p>
  <canvas ref={canvasRef} width={720} height={1280} aria-label="Animation render preview" style={{width:"min(100%,310px)",aspectRatio:"9 / 16",background:"#09141a",borderRadius:10,display:"block",margin:"14px 0"}}/>
  {error&&<div className="error-box" role="alert">{error}</div>}
  {notice&&<div className="production-message" role="status">{notice}</div>}
  <div className="row-actions" style={{display:"flex",gap:12,flexWrap:"wrap"}}>
   <button className="secondary" disabled={!!busy||!episodeId} onClick={()=>void refresh()}>Refresh approved frames</button>
   <button className="primary" disabled={!!busy||!ready||!fmt} onClick={()=>void render()}>
    {busy==="render"?"Rendering… "+progress+"%":"Render 50-second video in browser · Free"}
   </button>
  </div>
  {recorded&&fileUrl&&<div style={{marginTop:20}}>
   <h3>Review before private upload</h3>
   <video src={fileUrl} controls playsInline preload="metadata" style={{width:"min(100%,330px)",maxHeight:600,borderRadius:10}}/>
   <p className="muted">Verified runtime: <strong>{actualDuration?.toFixed(1)} seconds</strong> · Format: {recordedType.toUpperCase()} · {(recorded.size/1024/1024).toFixed(1)} MB. Only videos within 48–53 seconds can be saved. Review dialogue and audio before approval.</p>
   <button className="primary" disabled={!!busy} onClick={()=>void save()}>
    {busy==="upload"?"Saving private video…":"Save draft to Assets & Animation"}
   </button>
  </div>}
  <EpisodeVoiceStudio key={episodeId} episodeId={episodeId} episodeTitle={episode?.title??"Episode"} onRefresh={setVoiceLibrary}/>
 </section>;
}
