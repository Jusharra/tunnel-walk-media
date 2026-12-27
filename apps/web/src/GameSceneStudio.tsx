import {useEffect,useRef,useState} from "react";
import {supabase} from "./lib/supabase";
import {workflow} from "./WorkflowClient";
import {makeGameScene} from "./GameSceneRenderer";
import type {GameDirection} from "./GameSceneRenderer";
import {loadMarcusArtwork,marcusSheetAsset} from "./MarcusArtwork";

type Reference={name:string;url:string|null;asset_id:string};
type Scene={title:string;direction:GameDirection|null;reference_images:Reference[]};
export type GameResponse={game_scene?:Scene};
type Props={
 shotId:string;episodeId:string;
 request:(method:"POST",body:Record<string,unknown>)=>Promise<GameResponse>;
};

function recorderType(){
 if(typeof MediaRecorder==="undefined")return "";
 return ["video/mp4;codecs=avc1.42E01E","video/mp4","video/webm;codecs=vp9","video/webm"]
  .find(type=>MediaRecorder.isTypeSupported(type))??"";
}
function message(error:unknown){return error instanceof Error?error.message:String(error)}

export default function GameSceneStudio({shotId,episodeId,request}:Props){
 const canvas=useRef<HTMLCanvasElement>(null);
 const renderer=useRef<ReturnType<typeof makeGameScene>|null>(null);
 const animation=useRef(0);
 const recording=useRef<MediaRecorder|null>(null);
 const stream=useRef<MediaStream|null>(null);
 const [scene,setScene]=useState<Scene|null>(null);
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState("loading");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [video,setVideo]=useState<Blob|null>(null);
 const [url,setUrl]=useState("");
 const direction=scene?.direction;
 const references=scene?.reference_images??[];
 const marcus=references.length===1&&references[0].asset_id===marcusSheetAsset?references[0]:null;
 const artworkUrl=direction?.beat==="clipboard"?marcus?.url:null;
 const type=recorderType();

 useEffect(()=>{
  let active=true;
  request("POST",{action:"game_scene",shot_id:shotId}).then(result=>{
   if(active)setScene(result.game_scene??null);
  }).catch(error=>{if(active)setError(message(error))})
   .finally(()=>{if(active)setBusy("")});
  return ()=>{active=false};
 },[shotId,request]);

 useEffect(()=>{
  if(!video)return;
  const value=URL.createObjectURL(video);
  setUrl(value);
  return ()=>URL.revokeObjectURL(value);
 },[video]);

 function play(onEnd?:()=>void) {
  const view=renderer.current;
  if(!view)return;
  cancelAnimationFrame(animation.current);
  const start=performance.now();
  const paint=(now:number)=>{
   const time=Math.max(0,Math.min(view.length,(now-start)/1000));
   view.draw(time);
   if(time<view.length)animation.current=requestAnimationFrame(paint);
   else onEnd?.();
  };
  animation.current=requestAnimationFrame(paint);
 }

 useEffect(()=>{
  if(!direction||!artworkUrl)return;
  let active=true;
  setReady(false);
  loadMarcusArtwork(artworkUrl).then(artwork=>{
   if(!active||!canvas.current)return;
   renderer.current=makeGameScene(canvas.current,direction,artwork);
   setReady(true);
  }).catch(error=>{if(active)setError("3D playback is unavailable. "+message(error))});
  return ()=>{
   active=false;
   cancelAnimationFrame(animation.current);
   if(recording.current?.state==="recording"){
    recording.current.onstop=null;
    recording.current.stop();
   }
   stream.current?.getTracks().forEach(track=>track.stop());
   renderer.current?.dispose();
   renderer.current=null;
  };
 },[direction,artworkUrl]);

 function renderClip(){
  if(!canvas.current||!renderer.current||!type)return;
  setError("");setNotice("");setBusy("recording");setVideo(null);setUrl("");
  try{
   const clip=canvas.current.captureStream(30);
   stream.current=clip;
   const recorder=new MediaRecorder(clip,{mimeType:type,videoBitsPerSecond:5_000_000});
   recording.current=recorder;
   const chunks:Blob[]=[];
   recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data)};
   recorder.onstop=()=>{
    clip.getTracks().forEach(track=>track.stop());stream.current=null;recording.current=null;
    const result=new Blob(chunks,{type:type.startsWith("video/mp4")?"video/mp4":"video/webm"});
    setBusy("");
    if(!result.size){setError("The browser returned an empty recording.");return}
    setVideo(result);setNotice("Scene rendered. Review the clip before saving it.");
   };
   recorder.onerror=()=>{
    cancelAnimationFrame(animation.current);
    recorder.onstop=null;
    if(recorder.state==="recording")recorder.stop();
    clip.getTracks().forEach(track=>track.stop());stream.current=null;recording.current=null;
    setBusy("");setError("The browser could not finish recording this scene.");
   };
   renderer.current.draw(0);
   recorder.start();
   play(()=>{if(recorder.state==="recording")recorder.stop()});
  }catch(error){
   stream.current?.getTracks().forEach(track=>track.stop());
   stream.current=null;recording.current=null;setBusy("");setError(message(error));
  }
 }

 async function saveClip(){
  if(!video||!scene||!supabase)return;
  setError("");setNotice("");setBusy("saving");
  try{
   const r=await workflow("POST",episodeId,{action:"init_upload",episode_id:episodeId,
    role:"scene_video",shot_id:shotId,mime_type:video.type,size_bytes:video.size,
    name:scene.title+" · Marcus approved artwork",source:"manual",
    license_note:"Marcus Reed’s approved portrait and jersey animated in the 3D scene using saved Astra direction."});
   if(!r.upload)throw Error("The portal did not return an upload slot.");
   const result=await supabase.storage.from("production-private").uploadToSignedUrl(r.upload.path,r.upload.token,video,{
    contentType:video.type,upsert:false
   });
   if(result.error)throw Error(result.error.message);
   await workflow("POST",episodeId,{action:"complete_upload",artifact_id:r.upload.id,
    size_bytes:video.size});
   setNotice("Saved privately for review in Assets & Animation.");
  }catch(error){setError(message(error))}
  finally{setBusy("")}
 }

 return <section className="game-scene" aria-label="Astra 3D scene">
  <h3>Astra 3D scene</h3>
  {error&&<div className="error-box" role="alert">{error}</div>}
  {notice&&<p className="production-message" role="status">{notice}</p>}
  {busy==="loading"&&<p role="status">Checking approved artwork and saved direction…</p>}
  {!busy&&!error&&!artworkUrl&&<p className="muted">
   {marcus&&!direction?"This frame has no saved Astra direction. No paid request was started.":
    marcus&&direction?.beat==="clipboard"?"The approved artwork link is unavailable. Reload this frame.":
    "Approved-character animation is unavailable for this frame."}
  </p>}
  {artworkUrl&&<>
   <p className="muted">Marcus’s approved portrait and jersey move as layers in the 3D locker room. Playback and recording reuse saved direction.</p>
   {!ready&&!error&&<p role="status">Loading Marcus’s approved artwork…</p>}
   <div className="game-scene-preview"><canvas ref={canvas} aria-label="Stylized 3D scene playback"/></div>
   <div className="row-actions">
    <button className="secondary" disabled={!!busy||!ready} onClick={()=>play()}>Play Marcus’s scene · Free</button>
    {type&&<button className="primary" disabled={!!busy||!ready} onClick={renderClip}>
     {busy==="recording"?"Rendering clip…":"Record Marcus’s clip · Free"}
    </button>}
   </div>
   {!type&&<p className="muted">This browser supports playback. Clip recording needs a supported browser encoder.</p>}
   {video&&url&&<><div className="game-scene-preview">
     <video src={url} controls playsInline aria-label="Rendered 3D scene clip"/>
    </div><button className="secondary" disabled={!!busy||notice.startsWith("Saved privately")} onClick={()=>void saveClip()}>
     {busy==="saving"?"Saving clip…":"Save clip for review"}
    </button></>}
  </>}
  {!!scene?.reference_images.length&&<details>
   <summary>Approved character references</summary>
   <div className="game-reference">{scene.reference_images.map(ref=>ref.url&&
    <img key={ref.name} src={ref.url} alt={ref.name}/>)}</div>
   <p className="muted">Compare the 3D character’s likeness and wardrobe with these references before approving the clip.</p>
  </details>}
 </section>;
}
