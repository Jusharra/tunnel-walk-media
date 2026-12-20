import {useEffect,useLayoutEffect,useRef,useState} from "react";
import type {Episode} from "./lib/supabase";
import {workflow} from "./WorkflowClient";
import {supabase} from "./lib/supabase";

export type TourPage="overview"|"episodes"|"characters"|"assets"|"publishing"|"automation"|"finances";
type GuideStep={page:TourPage;target:string;heading:string;text:string;action:string};
const steps:GuideStep[]=[
 {page:"overview",target:'[data-tour="nav-overview"]',heading:"Your production cockpit",
  text:"Track the episode queue and your approvals here. Your goal is to finish and release The Tryout. Use the guided route rather than jumping between tools.",
  action:"Review your production status"},
 {page:"episodes",target:'[data-tour="nav-episodes"]',heading:"Start with the approved screenplay",
  text:"Episode Studio manages the storyline and final release approvals. The Tryout already has an approved script: don't pay to generate another one.",
  action:"Open the episode catalog"},
 {page:"characters",target:'[data-tour="character-selector"]',heading:"Lock in the character look",
  text:"Select Marcus, Coach Price or another character. Create a design brief for free, upload reference art (also free), and approve the appearance before storyboard illustrations.",
  action:"Open Character Design"},
 {page:"automation",target:'[data-tour="storyboard-pipeline"]',heading:"Prepare and inspect the six scenes",
  text:"Production Engine contains the Storyboard Pipeline. Six draft frames already exist for The Tryout. Download local prompts, create artwork on your computer, then upload each panel for review. Avoid paid Sunburst unless you choose it.",
  action:"Open Production Engine"},
 {page:"assets",target:'[data-tour="asset-import"]',heading:"Animate, add audio, assemble",
  text:"Assets & Animation accepts local scene clips, recordings, music, thumbnails and the final MP4. Export the assembly manifest and use the repository's offline FFmpeg helpers. Approve imported files before release.",
  action:"Open Assets & Animation"},
 {page:"publishing",target:'[data-tour="publishing-metadata"]',heading:"Prepare your YouTube upload",
  text:"Choose an approved MP4, add a title, description and optional thumbnail, confirm your rights and quality checks, save the package, then run free QA. This does not upload anything.",
  action:"Open Publishing Center"},
 {page:"publishing",target:'[data-tour="publishing-release"]',heading:"Approve, publish, record the link",
  text:"When QA passes, request release approval. Approve in Episode Studio, then upload the MP4 manually in YouTube Studio. Paste the actual YouTube URL back into Publishing Center to finish. No paid AI API required.",
  action:"Finish the walkthrough"}
];
const newItems=[
 {name:"Free-first production",detail:"Use locally created character art and storyboard panels instead of a paid image API."},
 {name:"Assets & Animation",detail:"Import videos, recorded audio and thumbnails. Export a local assembly manifest."},
 {name:"Offline production helpers",detail:"ComfyUI prompt runner, FFmpeg motion panels and video assembly scripts live in the GitHub repository."},
 {name:"Publishing Command Center",detail:"Prepare YouTube metadata, validate editorial QA and record an authorized release."},
 {name:"Guided walkthrough",detail:"Follow a click-by-click tour and revisit it at any time from the top toolbar."}
];
const tourVersion="tw-tour-v1";
const whatsNewVersion="tw-whatsnew-v1";

export default function ProductionGuide({page,onPage,episodes,identity}:{
 page:TourPage;onPage:(p:TourPage)=>void;episodes:Episode[];identity:string
}){
 const [open,setOpen]=useState<"tour"|"news"|"checklist"|null>(null);
 const [index,setIndex]=useState(0);
 const [highlight,setHighlight]=useState<DOMRect|null>(null);
 const [ready,setReady]=useState<string[]>([]);
 const [failed,setFailed]=useState("");
 const [loading,setLoading]=useState(false);
 const dialog=useRef<HTMLDivElement>(null);
 const key=(name:string)=>name+":"+identity;
 useEffect(()=>{
  if(!identity)return;
  try{
   if(!localStorage.getItem(key(whatsNewVersion)))setOpen("news");
  }catch{/* Storage may be blocked; guide remains available from toolbar. */}
 },[identity]);
 useEffect(()=>{
  const onKey=(event:KeyboardEvent)=>{
   if(open&&event.key==="Escape"){event.preventDefault();close();}
  };
  window.addEventListener("keydown",onKey);
  return()=>window.removeEventListener("keydown",onKey);
 },[open,identity]);
 useEffect(()=>{
  if(!open)return;
  const id=requestAnimationFrame(()=>dialog.current?.focus());
  return()=>cancelAnimationFrame(id);
 },[open,index,page]);
 const step=steps[index];
 useLayoutEffect(()=>{
  if(open!=="tour"){setHighlight(null);return}
  const get=()=>{
   const element=document.querySelector<HTMLElement>(step.target)??document.querySelector<HTMLElement>('[data-tour="nav-'+step.page+'"]');
   if(!element){setHighlight(null);return}
   const rect=element.getBoundingClientRect();
   if(rect.top<0||rect.bottom>window.innerHeight)
    element.scrollIntoView({behavior:"instant",block:"center"});
   const current=element.getBoundingClientRect();
   setHighlight(current);
  };
  const id=requestAnimationFrame(get);
  window.addEventListener("resize",get);
  window.addEventListener("scroll",get,true);
  return()=>{cancelAnimationFrame(id);window.removeEventListener("resize",get);window.removeEventListener("scroll",get,true)};
 },[open,index,page,step.target,step.page]);
 function close(){
  if(open==="tour"){
   try{localStorage.setItem(key(tourVersion),"done")}catch{/* optional */}
  }
  if(open==="news"){
   try{localStorage.setItem(key(whatsNewVersion),"seen")}catch{/* optional */}
  }
  setHighlight(null);setOpen(null);
 }
 function tour(){
  setIndex(0);onPage(steps[0].page);setOpen("tour");
 }
 function next(offset:number){
  const to=index+offset;
  if(to<0||to>=steps.length){close();return}
  setIndex(to);onPage(steps[to].page);
 }
 async function checklist(){
  setOpen("checklist");setFailed("");setReady([]);setLoading(true);
  try{
   const ep=episodes.find(e=>e.title==="The Tryout");
   if(!ep){setFailed("The Tryout is not in your episode catalog.");return}
   const results:string[]=[];
   results.push("Episode: "+ep.title+" · "+ep.stage.replaceAll("_"," ")+" · script v"+ep.content_version);
   if(!supabase)throw Error("Supabase unavailable");
   const [{data:characters,error:characterError},status]=await Promise.all([
    supabase.functions.invoke("character-design",{method:"GET"}),
    workflow("GET",ep.id)
   ]);
   if(characterError)throw Error("Character lookup failed: "+characterError.message);
   const designs=(characters?.designs??[]) as Array<{status:string}>;
   const approvedReferences=designs.filter((x:{status:string})=>x.status==="approved").length;
   results.push("Approved character reference sheets: "+approvedReferences+
    (approvedReferences?" · available":" · missing; begin in Character Design"));
   const {data:story,error:storyError}=await supabase.functions.invoke("storyboard-pipeline",{method:"GET"});
   if(storyError)throw Error("Storyboard lookup failed: "+storyError.message);
   const storyboard=(story?.shots??[]) as Array<{episode_id:string;episode_version:number;status:string}>;
   const current=storyboard.filter((x:{episode_id:string;episode_version:number;status:string})=>x.episode_id===ep.id&&x.episode_version===ep.content_version);
   results.push("Storyboard scenes: "+current.length+" · approved frames "+
    current.filter(x=>x.status==="approved").length);
   const a=status.artifacts??[];
   results.push("Imported production assets: "+a.length+" · approved "+a.filter(x=>x.status==="approved").length);
   results.push("Approved final MP4: "+(a.some(x=>x.role==="master_video"&&x.status==="approved")?"ready":"missing"));
   results.push("Release QA: "+(status.release?.qa_status??"not run")+" · release stage "+(status.release?.stage??"not started"));
   results.push("Published YouTube URL: "+(status.release?.published_url??"not recorded"));
   setReady(results);
  }catch(e){setFailed(e instanceof Error?e.message:String(e))}
  finally{setLoading(false)}
 }
 // Anchored card position stays in the viewport even on small screens.
 const cardStyle:React.CSSProperties|undefined=highlight&&open==="tour"?{
  top:Math.min(Math.max(24,highlight.bottom+20),Math.max(24,window.innerHeight-390)),
  left:window.innerWidth>=740?Math.min(Math.max(20,highlight.left),window.innerWidth-430):16
 }:undefined;
 return <>
  <div className="guide-toolbar">
   <button type="button" className="guide-top-button" onClick={tour} aria-label="Start production walkthrough">ⓘ Guide</button>
   <button type="button" className="guide-top-button" onClick={()=>{setOpen("news")}}>What's new</button>
   <button type="button" className="guide-top-button guide-progress-button" onClick={()=>void checklist()}>Launch checklist</button>
  </div>
  {open==="tour"&&<div className="guide-overlay" role="presentation">
   {highlight&&<div className="guide-spotlight" style={{
    top:highlight.top-6,left:highlight.left-6,width:highlight.width+12,height:highlight.height+12
   }}/>}
   <div ref={dialog} className="guide-tour-card" role="dialog" aria-modal="true"
     tabIndex={-1} aria-label="Production walkthrough" style={cardStyle}>
    <div className="guide-eyebrow">YOUR ROUTE · STEP {index+1} OF {steps.length}</div>
    <h2>{step.heading}</h2><p>{step.text}</p>
    <div className="guide-dots" aria-label="Tour progress">
     {steps.map((_,i)=><span key={i} className={i===index?"active":""}/>)}
    </div>
    <div className="guide-actions">
     <button type="button" onClick={close} className="guide-skip">Close guide</button>
     {index>0&&<button type="button" className="secondary" onClick={()=>next(-1)}>Back</button>}
     <button type="button" className="primary" onClick={()=>next(1)}>
      {index===steps.length-1?"Done →":"Next →"}
     </button>
    </div>
   </div>
  </div>}
  {(open==="news"||open==="checklist")&&<div className="guide-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}>
   <div className="guide-modal" ref={dialog} tabIndex={-1} role="dialog" aria-modal="true"
     aria-label={open==="news"?"What's new in Tunnel Walk Media":"Launch readiness checklist"}>
    <button type="button" className="guide-close" onClick={close} aria-label="Close guide">×</button>
    {open==="news"?<>
     <div className="guide-eyebrow">TUNNEL WALK MEDIA · PRODUCT UPDATE</div>
     <h2>What's new in your studio</h2>
     <p className="guide-lead">We've added a free-first production route from approved screenplay to a YouTube-ready release package.</p>
     <div className="guide-updates">{newItems.map(x=><div key={x.name}><strong>{x.name}</strong><p>{x.detail}</p></div>)}</div>
     <div className="guide-actions"><button type="button" className="secondary" onClick={close}>Not now</button>
      <button type="button" className="primary" onClick={tour}>Show me around →</button></div>
    </>:<>
     <div className="guide-eyebrow">END-TO-END TESTING · READ-ONLY</div>
     <h2>The Tryout launch checklist</h2>
     <p className="guide-lead">Live readiness from your production database. Checking status is free and never queues a paid job or publishes a video.</p>
     {loading?<p>Checking the current episode and assets…</p>:failed?<p className="guide-error" role="alert">{failed}</p>:
      <div className="guide-readiness">{ready.map((line,i)=><div key={i}>{line}</div>)}</div>}
     <div className="guide-actions"><button type="button" className="secondary" onClick={()=>void checklist()}>Refresh checklist</button>
      <button type="button" className="primary" onClick={tour}>Walk through the flow →</button></div>
    </>}
   </div>
  </div>}
 </>;
}
