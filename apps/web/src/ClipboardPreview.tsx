import {useEffect,useRef,useState} from "react";
import {CLIPBOARD_SHOT,MARCUS_ART,SECONDS,createClipboardScene,loadApprovedSheet} from "./ClipboardWebtoon";
import type {ClipboardDirection} from "./ClipboardWebtoon";

type Reference={asset_id:string;url:string|null};
export type WebtoonSceneResponse={game_scene?:{direction:ClipboardDirection|null;reference_images:Reference[]}};
type Props={request:(method:"POST",body:Record<string,unknown>)=>Promise<WebtoonSceneResponse>};

export default function ClipboardPreview({request}:Props){
 const canvas=useRef<HTMLCanvasElement>(null);
 const renderer=useRef<ReturnType<typeof createClipboardScene>|null>(null);
 const clock=useRef(0);
 const [open,setOpen]=useState(false);
 const [ready,setReady]=useState(false);
 const [playing,setPlaying]=useState(false);
 const [time,setTime]=useState(0);
 const [error,setError]=useState("");

 useEffect(()=>{
  if(!open)return;
  let active=true;
  request("POST",{action:"game_scene",shot_id:CLIPBOARD_SHOT}).then(async result=>{
   const scene=result.game_scene;
   const reference=scene?.reference_images.length===1?scene.reference_images[0]:null;
   const direction=scene?.direction;
   if(!direction||direction.beat!=="clipboard"||!Number.isFinite(direction.turn)||
      !Number.isFinite(direction.energy)||!["track","push","hold"].includes(direction.camera))
    throw Error("The saved clipboard direction is unavailable for this version.");
   if(reference?.asset_id!==MARCUS_ART||!reference.url)
    throw Error("The current approved Marcus artwork is unavailable for this preview.");
   const sheet=await loadApprovedSheet(reference.url);
   if(!active||!canvas.current)return;
   renderer.current=createClipboardScene(canvas.current,sheet,direction);
   setReady(true);
  }).catch(err=>{if(active)setError(err instanceof Error?err.message:"Could not open this preview.")});
  return ()=>{
   active=false;
   cancelAnimationFrame(clock.current);
   renderer.current?.dispose();
   renderer.current=null;
  };
 },[open,request]);

 function changeTime(value:number){
  cancelAnimationFrame(clock.current);
  setPlaying(false);
  renderer.current?.draw(value);
  setTime(value);
 }
 function toggle(){
  if(!renderer.current)return;
  if(playing){changeTime(time);return}
  const start=performance.now(),from=time>=SECONDS?0:time;
  setPlaying(true);
  function animate(now:number){
   const value=Math.min(SECONDS,from+(now-start)/1000);
   renderer.current?.draw(value);
   setTime(value);
   if(value<SECONDS)clock.current=requestAnimationFrame(animate);
   else setPlaying(false);
  }
  clock.current=requestAnimationFrame(animate);
 }

 return <section className="game-scene" aria-label="Private Frame 5 motion preview">
  <h3>Frame 5 motion preview</h3>
  <p className="muted">Marcus’s approved comic art in motion. Silent preview · 11 seconds · No generation charge.</p>
  {!open&&<button className="primary" onClick={()=>setOpen(true)}>Open private motion preview · Free</button>}
  {open&&<>
   {error?<div className="error-box" role="alert">{error} <button className="secondary" onClick={()=>{setError("");setOpen(false)}}>Close preview</button></div>:
    !ready&&<p role="status">Loading the approved artwork and saved direction…</p>}
   <div className="game-scene-preview" hidden={!ready}>
    <canvas ref={canvas} aria-label="Marcus watches the clipboard pass his locker"/>
   </div>
   {ready&&<div className="row-actions">
    <button className="primary" onClick={toggle}>{playing?"Pause":time>=SECONDS?"Replay":"Play webtoon preview"}</button>
    <label>Preview time <input type="range" min={0} max={SECONDS} step={.01} value={time} onChange={e=>changeTime(Number(e.target.value))}/></label>
    <span>{time.toFixed(1)} / {SECONDS}s</span>
   </div>}
  </>}
 </section>;
}
