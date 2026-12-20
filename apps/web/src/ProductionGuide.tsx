import {useEffect,useRef,useState} from "react";
import {ArrowRight,BookOpen,CheckCircle2,ChevronLeft,ChevronRight,ClipboardCheck,X} from "lucide-react";
import {supabase,type Episode} from "./lib/supabase";
import {defaultEpisode,guideSteps,nextAction,updates,type Readiness,type TourPage} from "./guideSteps";

type Mode="tour"|"news"|"checklist";
type Go=(page:TourPage,episodeId?:string)=>void;
type Pages=Partial<Record<TourPage,string>>;
const labels={tour:"Production guide",news:"What's new",checklist:"Launch checklist"};
export default function ProductionGuide({page,onPage,episodes,identity,pages,role,loading}:{
 page:TourPage;onPage:Go;episodes:Episode[];identity:string;pages:Pages;role:string;loading:boolean
}){
 const [open,show]=useState<Mode|null>(null);
 const [position,move]=useState(0);
 const [episodeId,choose]=useState("");
 const ref=useRef<HTMLDialogElement>(null);
 const key="tw-whatsnew-v4:"+identity;
 const steps=guideSteps(role==="owner").filter(s=>pages[s.page]);
 const index=Math.min(position,steps.length-1);
 const step=steps[index];
 const selected=episodes.find(e=>e.id===episodeId)??defaultEpisode(episodes);
 useEffect(()=>{
  if(!identity||page!=="overview")return;
  try{if(!localStorage.getItem(key))show("news")}catch{/* Guide is still available. */}
 },[identity,key]);
 useEffect(()=>{
  const dialog=ref.current;
  if(!dialog)return;
  if(open){
   if(!dialog.open)dialog.showModal();
   dialog.scrollTop=0;
   dialog.querySelector<HTMLElement>("h2")?.focus({preventScroll:true});
  }else dialog.close();
 },[open,index]);
 function switchTo(mode:Mode|null){
  if(open==="news")try{localStorage.setItem(key,"seen")}catch{/* Optional. */}
  if(mode==="tour"){
   const matches=steps.flatMap((s,i)=>s.page===page?[i]:[]);
   const late=(page==="episodes"&&selected?.stage==="awaiting_release_approval")||
    (page==="publishing"&&["published","scheduled","release_approved"].includes(selected?.stage??""))||
    (page==="network"&&!!episodeId&&["idea","writing"].includes(selected?.stage??""));
   move((late?matches.at(-1):matches[0])??0);
  }
  show(mode);
 }
 function go(target:TourPage,id?:string){
  switchTo(null);
  if(target!==page)onPage(target,id);
 }
 const close=()=>switchTo(null);
 const currentPage=step.page===page;
 return <>
  <div className="guide-toolbar" aria-label="Studio help">
   <button onClick={()=>switchTo("tour")}><BookOpen size={14}/>Guide</button>
   <button onClick={()=>switchTo("news")}>What's new</button>
   <button onClick={()=>switchTo("checklist")}><ClipboardCheck size={14}/>Launch checklist</button>
  </div>
  <dialog className="studio-guide" ref={ref} aria-labelledby="guide-heading"
   onCancel={e=>{e.preventDefault();close()}}
   onClick={e=>{if(e.target===e.currentTarget)close()}}>
   {open&&<div className="guide-body">
    <button className="guide-close" onClick={close} aria-label="Close guide"><X size={20}/></button>
    <div className="guide-kicker">{open==="tour"?"STEP "+(index+1)+" OF "+steps.length+"  /  "+pages[step.page]+(step.optional?"  /  OPTIONAL":""):"TUNNEL WALK MEDIA  /  "+(open==="news"?"STUDIO UPDATES":"EPISODE READINESS")}</div>
    <h2 id="guide-heading" tabIndex={-1}>{open==="tour"?step.heading:labels[open]}</h2>
    {open==="tour"?<>
     <p>{step.intro}</p>
     <label className="guide-label">Jump to a step
      <select value={index} onChange={e=>move(Number(e.target.value))}>
       {steps.map((s,i)=><option key={s.heading} value={i}>{i+1}. {pages[s.page]} · {s.heading}{s.optional?" (optional)":""}</option>)}
      </select>
     </label>
     <progress aria-label="Walkthrough progress" value={index+1} max={steps.length}/>
     <ol className="guide-tasks">{step.tasks.map(item=><li key={item}>{item}</li>)}</ol>
     <div className="guide-next">
      <span className="guide-kicker">{index+1<steps.length?"UP NEXT":"WALKTHROUGH COMPLETE"}</span>
      <strong>{steps[index+1]?.heading??"Check an episode or return to Overview."}</strong>
     </div>
     <div className="guide-actions">
      <button className="secondary" disabled={!index} onClick={()=>move(index-1)}><ChevronLeft size={15}/>Back</button>
      <button className="secondary" onClick={()=>go(step.page,episodeId&&["automation","assets","publishing","episodes"].includes(step.page)?selected?.id:undefined)}>{currentPage?"Return to ":"Open "}{pages[step.page]}</button>
      <button className="primary" onClick={()=>index+1<steps.length?move(index+1):switchTo("checklist")}>{index+1<steps.length?"Next step":"Launch checklist"}<ChevronRight size={15}/></button>
     </div>
    </>:open==="news"?<>
     <p>Guide now starts on the page you’re using. Follow the numbered steps or choose a task. Launch checklist shows the next action for each episode.</p>
     <div className="guide-news">{updates.filter(x=>pages[x.page]).map(x=>
      <button key={x.page} onClick={()=>go(x.page)}>
       <span className="guide-kicker">{pages[x.page]} <ArrowRight size={14}/></span>
       <strong>{x.title}</strong>{x.copy}
      </button>)}</div>
     <div className="guide-actions">
      <button className="secondary" onClick={close}>Close</button>
      <button className="secondary" onClick={()=>switchTo("checklist")}>Launch checklist</button>
      <button className="primary" onClick={()=>{switchTo("tour");move(0)}}>Start at step 1 <ArrowRight size={15}/></button>
     </div>
    </>:<>
     <p>Check saved progress without running a job or publishing anything.</p>
     {selected?<>
      <label className="guide-label">Episode
       <select value={selected.id} onChange={e=>choose(e.target.value)}>
        {episodes.map(e=><option value={e.id} key={e.id}>EP {e.episode_number} · {e.title}</option>)}
       </select>
      </label>
      <Checklist key={selected.id} id={selected.id} pages={pages} page={page} go={go} guide={()=>switchTo("tour")}/>
     </>:loading?<p>Loading episodes…</p>:<>
      <p>No episodes are available yet. Start in Network Studio or ask an editor to create a draft.</p>
      {pages.network&&<button className="primary" onClick={()=>go("network")}>Open Network Studio</button>}
     </>}
    </>}
   </div>}
  </dialog>
 </>;
}

function Checklist({id,pages,page,go,guide}:{id:string;pages:Pages;page:TourPage;go:Go;guide:()=>void}){
 const [result,set]=useState<Readiness>();
 const [error,fail]=useState("");
 const [revision,reload]=useState(0);
 useEffect(()=>{
  let active=true;
  async function read(){
   try{
    if(!supabase)throw Error();
    const {data,error}=await supabase.functions.invoke<Readiness>("production-workflow?checklist=1&episode_id="+encodeURIComponent(id),{method:"GET"});
    if(error||!data||data.id!==id||!Array.isArray(data.characters))throw Error();
    if(data.stage==="scheduled"){
     const status=await supabase.rpc("website_premiere_status",{episode:id});
     if(status.data)data.premiere=status.data;
    }
    if(active)set(data);
   }catch{if(active)fail("Could not load this episode’s status. Refresh the checklist to try again.")}
  }
  void read();
  return ()=>{active=false};
 },[id,revision]);
 return <>
  {error?<p role="alert">{error}</p>:result?<Progress r={result} page={page} pages={pages} go={go}/>:<p role="status">Checking the cast, production files and release…</p>}
  <div className="guide-actions">
   <button className="secondary" onClick={guide}>Guide</button>
   <button className="secondary" disabled={!result&&!error} onClick={()=>{set(undefined);fail("");reload(revision+1)}}>Refresh checklist</button>
  </div>
 </>;
}

function Progress({r,page,pages,go}:{r:Readiness;page:TourPage;pages:Pages;go:Go}){
 const next=nextAction(r);
 const live=r.stage==="published";
 const cast=r.characters;
 const missing=(key:"voice"|"art")=>cast.filter(c=>!c[key]).map(c=>c.name);
 const summary=(key:"voice"|"art")=>!cast.length?"No linked characters":!missing(key).length?(cast.length===1?"1 of 1 character":"All "+cast.length+" linked characters"):"Missing for "+missing(key).join(", ");
 const premiere=r.premiere;
 const schedule=premiere?(premiere.paused?"Paused · ":"Scheduled · ")+new Date(premiere.run_at).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}):"Refresh in Publishing Center";
 const releaseStage=r.stage==="scheduled"?schedule:live?"Published":r.stage==="release_approved"?"Approved for website":r.stage==="awaiting_release_approval"?"Review pending":"Not yet approved";
 const checks=[
  ["Character references",summary("art")],
  ["Recurring voices",summary("voice")],
  ["Story review",r.stage==="awaiting_story_approval"?"Awaiting your decision":["writing","idea","blocked","archived"].includes(r.stage)?"Check Episode Studio":"Complete"],
  ["Production",r.stage==="story_approved"?"Awaiting authorization":["producing","qa","awaiting_release_approval","release_approved","scheduled","published"].includes(r.stage)?"Authorized":"Pending"],
  ["Production script",r.script?"Approved for this version":"Approval pending"],
  ["Storyboard",!r.panels?"No frames yet":r.approved+" of "+r.panels+" frames approved"],
  ["Production files",r.assets+" approved"],
  ["Final MP4",r.selected?"Approved and selected":r.master?"Approved, select it in the package":"No approved master"],
  ["Release package",r.release?r.release[0].toUpperCase()+r.release.slice(1).replaceAll("_"," "):"Not saved"],
  ["Release QA",r.qa==="not_run"?"Not run":r.qa==="passed"?"Passed":"Blocked"],
  ["Release review",["release_approved","scheduled","published"].includes(r.stage)?"Approved":r.stage==="awaiting_release_approval"?"Awaiting your decision":"Pending"],
  ["Website",releaseStage],
  ["Optional social drafts",live?"Review and post manually":r.stage==="scheduled"?"Ready in Publishing Center":"Share after premiere"]
 ];
 return <>
  <div className="guide-stage">{r.premiere?.paused?"premiere paused":r.stage.replaceAll("_"," ")} · Version {r.version}</div>
  <div className="guide-next" role="status">
   <span className="guide-kicker">{live?"ON THE WEBSITE":"NEXT ACTION"} · {pages[next.page]??"Ask an editor"}</span>
   <strong>{next.task}</strong>
   {live?<a className="primary" target="_blank" rel="noreferrer" href={"/watch/"+(r.id==="b9f1e123-31db-443a-a6a7-e8101bd1aae3"?"the-tryout":r.id)}>Watch on Tunnel Walk Media <ArrowRight size={14}/></a>:
    pages[next.page]&&<button className="primary" onClick={()=>go(next.page,r.id)}>{page===next.page?"Return to ":"Open "}{pages[next.page]} <ArrowRight size={14}/></button>}
   {page===next.page&&!live&&<small>Check that {r.title} is selected on this page.</small>}
  </div>
  {r.blockers.length>0&&<div className="guide-issues"><strong>Resolve before requesting approval</strong>
   <ul>{r.blockers.map((b,i)=><li key={i}>{b.replace(/^YouTube /,"Video ")}</li>)}</ul></div>}
  <dl className="guide-checks">{checks.map(([term,value])=><div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>
  <p className="guide-note"><CheckCircle2 size={15}/>Cast and frame counts help with production. An imported MP4 can use its own visuals and audio. Release QA and approval still apply.</p>
 </>;
}
