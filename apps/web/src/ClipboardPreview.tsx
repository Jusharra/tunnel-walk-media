import {useEffect,useRef,useState} from "react";
import {supabase} from "./lib/supabase";
import {workflow} from "./WorkflowClient";
import {loadApprovedSheet,MARCUS_ART} from "./ClipboardWebtoon";
import {createEpisodeMotion,SCENE_ONE,TRE_ART,DELLA_ART} from "./CampCutDayMotion";
import type {WebtoonDirection,WebtoonShot} from "./CampCutDayMotion";

type Reference={asset_id:string;url:string|null};
export type WebtoonSceneResponse={game_scene?:{direction:WebtoonDirection|null;reference_images:Reference[]}};
type Props={shot:WebtoonShot;episodeId:string;number:number;title:string;
 request:(method:"POST",body:Record<string,unknown>)=>Promise<WebtoonSceneResponse>};

const sizes:Record<string,[number,number]>={
 [MARCUS_ART]:[1536,1024],[TRE_ART]:[1024,1536],[DELLA_ART]:[1536,504],
};
function mp4Type(){
 return typeof MediaRecorder==="undefined"?"":["video/mp4;codecs=avc1.42E01E","video/mp4"]
  .find(type=>MediaRecorder.isTypeSupported(type))??"";
}
function message(err:unknown){return err instanceof Error?err.message:String(err)}

async function savePrivateClip(episodeId:string,shotId:string,name:string,file:Blob){
 if(!supabase)throw Error("Private storage is unavailable.");
 const slot=await workflow("POST",episodeId,{action:"init_upload",episode_id:episodeId,
  role:"scene_video",shot_id:shotId,mime_type:file.type,size_bytes:file.size,name,source:"manual",
  license_note:"Original Camp Cut Day motion comic. Uses approved character references and existing Astra direction."});
 if(!slot.upload)throw Error("The portal did not return a private upload slot.");
 const {error}=await supabase.storage.from("production-private")
  .uploadToSignedUrl(slot.upload.path,slot.upload.token,file,{contentType:file.type,upsert:false});
 if(error)throw Error(error.message);
 await workflow("POST",episodeId,{action:"complete_upload",artifact_id:slot.upload.id,size_bytes:file.size});
}

export default function ClipboardPreview({shot,episodeId,number,title,request}:Props){
 const canvas=useRef<HTMLCanvasElement>(null);
 const renderer=useRef<ReturnType<typeof createEpisodeMotion>|null>(null);
 const clock=useRef(0);
 const recorder=useRef<MediaRecorder|null>(null);
 const stream=useRef<MediaStream|null>(null);
 const cached=useRef<Blob|null>(null);
 const [open,setOpen]=useState(false);
 const [ready,setReady]=useState(false);
 const [playing,setPlaying]=useState(false);
 const [time,setTime]=useState(0);
 const [error,setError]=useState("");
 const [save,setSave]=useState<""|"recording"|"uploading"|"saved">("");
 const seconds=shot.seconds;
 const mime=mp4Type();

 useEffect(()=>{
  if(!open)return;
  let active=true;
  request("POST",{action:"game_scene",shot_id:shot.id}).then(async result=>{
   const scene=result.game_scene;
   const direction=scene?.direction;
   if(!direction||direction.beat!==shot.beat||!Number.isFinite(direction.turn)||
      !Number.isFinite(direction.energy)||!["track","push","hold"].includes(direction.camera))
    throw Error("The saved Astra direction is unavailable for this frame.");
   const references=[...(scene?.reference_images??[])];
   // Tre appears by first name in two shots. Resolve his current canon from
   // the approved episode's two-character locker scene without rerunning Astra.
   if(shot.cast.some(id=>id===TRE_ART)&&!references.some(r=>r.asset_id===TRE_ART)){
    const locker=await request("POST",{action:"game_scene",shot_id:SCENE_ONE});
    references.push(...(locker.game_scene?.reference_images??[]));
   }
   const sheets=new Map(await Promise.all(shot.cast.map(async id=>{
    const reference=references.find(item=>item.asset_id===id);
    if(!reference?.url)throw Error("An approved character reference is unavailable for this frame.");
    return [id,await loadApprovedSheet(reference.url,...sizes[id])] as const;
   })));
   if(!active||!canvas.current)return;
   renderer.current=createEpisodeMotion(canvas.current,shot,sheets,direction);
   setReady(true);
  }).catch(err=>{if(active)setError(message(err))});
  return ()=>{
   active=false;
   cancelAnimationFrame(clock.current);
   if(recorder.current?.state==="recording"){
    recorder.current.onstop=null;
    recorder.current.stop();
   }
   stream.current?.getTracks().forEach(track=>track.stop());
   renderer.current?.dispose();
   renderer.current=null;
  };
 },[open,shot,request]);

 function changeTime(value:number){
  cancelAnimationFrame(clock.current);
  setPlaying(false);
  renderer.current?.draw(value);
  setTime(value);
 }
 function play(from:number,done:()=>void){
  const start=performance.now();
  function animate(now:number){
   const value=Math.min(seconds,from+(now-start)/1000);
   renderer.current?.draw(value);
   setTime(value);
   if(value<seconds)clock.current=requestAnimationFrame(animate);
   else done();
  }
  clock.current=requestAnimationFrame(animate);
 }
 function toggle(){
  if(!renderer.current)return;
  if(playing){changeTime(time);return}
  setPlaying(true);play(time>=seconds?0:time,()=>setPlaying(false));
 }

 async function upload(blob:Blob){
  setSave("uploading");
  try{
   await savePrivateClip(episodeId,shot.id,"Frame "+number+" · Webtoon motion · "+title,blob);
   cached.current=null;setSave("saved");
  }catch(err){setError(message(err));setSave("")}
 }
 function record(){
  if(!canvas.current||!renderer.current||!mime||save)return;
  setError("");
  if(cached.current){void upload(cached.current);return}
  changeTime(0);setSave("recording");
  const parts:Blob[]=[];
  try{
   const output=canvas.current.captureStream(30);
   stream.current=output;
   const writer=new MediaRecorder(output,{mimeType:mime,videoBitsPerSecond:4_000_000});
   recorder.current=writer;
   writer.ondataavailable=event=>{if(event.data.size)parts.push(event.data)};
   writer.onstop=()=>{
    output.getTracks().forEach(track=>track.stop());
    stream.current=null;recorder.current=null;
    const file=new Blob(parts,{type:"video/mp4"});
    if(!file.size){setError("The browser did not record a clip. Please try again.");setSave("");return}
    cached.current=file;void upload(file);
   };
   writer.onerror=()=>{
    cancelAnimationFrame(clock.current);
    writer.onstop=null;
    if(writer.state==="recording")writer.stop();
    output.getTracks().forEach(track=>track.stop());
    stream.current=null;recorder.current=null;
    setSave("");setError("The browser could not record this scene. Keep the tab visible and try again.");
   };
   writer.start();play(0,()=>{if(writer.state==="recording")writer.stop()});
  }catch(err){
   stream.current?.getTracks().forEach(track=>track.stop());
   stream.current=null;recorder.current=null;setSave("");setError(message(err));
  }
 }

 return <section className="game-scene" aria-label={"Private Frame "+number+" motion preview"}>
  <h3>Frame {number} motion preview</h3>
  <p className="muted">Silent preview · {seconds} seconds · No generation charge.</p>
  {!open&&<button className="primary" onClick={()=>setOpen(true)}>Open private motion preview · Free</button>}
  {open&&<>
   {error?<div className="error-box" role="alert">{error} {!ready&&
      <button className="secondary" onClick={()=>{setError("");setOpen(false)}}>Close preview</button>}</div>:
    !ready&&<p role="status">Loading approved artwork and saved direction…</p>}
   <div className="game-scene-preview" hidden={!ready}>
    <canvas ref={canvas} aria-label={"Frame "+number+" motion comic playback"}/>
   </div>
   {ready&&<>
    <div className="row-actions">
     <button className="secondary" disabled={save==="recording"||save==="uploading"} onClick={toggle}>
      {playing?"Pause":time>=seconds?"Replay":"Play webtoon preview"}
     </button>
     <label>Preview time <input type="range" min={0} max={seconds} step={.01} value={time}
      disabled={save==="recording"||save==="uploading"} onChange={e=>changeTime(Number(e.target.value))}/></label>
     <span>{time.toFixed(1)} / {seconds}s</span>
    </div>
    {mime?<button className="primary" disabled={!!save} onClick={record}>
     {save==="recording"?"Recording scene…":save==="uploading"?"Saving privately…":save==="saved"?"Saved for review":
      cached.current?"Retry private save":"Save clip for review · Free"}
    </button>:<p className="muted">Open this page in a browser with MP4 recording support to save the clip.</p>}
    {save==="recording"&&<p role="status">Keep this frame open while the browser records the full shot.</p>}
    {save==="saved"&&<p role="status">Saved privately. Open Assets &amp; Animation to preview and approve Frame {number}.</p>}
   </>}
  </>}
 </section>;
}
