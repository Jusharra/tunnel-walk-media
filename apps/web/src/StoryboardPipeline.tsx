import {useEffect,useState} from "react";
import type {Episode} from "./lib/supabase";
import {supabase} from "./lib/supabase";
import {downloadJson} from "./WorkflowClient";

type Shot={
 id:string;episode_id:string;episode_version:number;shot_number:number;scene_key:string;
 scene_title:string;script_excerpt:string;prompt_text:string;status:string;
 reference_manifest:Array<{character_name:string;entity_id:string;asset_id:string;design_id:string}>;
 missing_references?:string[];reference_characters?:string[];approved_reference_count?:number;
 required_character_count?:number;dependency_error?:string;job_id:string|null;
 asset_id:string|null;signed_url:string|null;environment_only?:boolean;
};
type Production={image_ready:boolean;model:string|null;can_produce:boolean;can_approve:boolean;
 pilot_image_jobs:number;estimate_usd:number;monthly_estimated_usd:number};
type Payload={shots?:Shot[];production?:Production;prepared?:boolean;existing?:boolean;count?:number;job?:{id:string;state:string};review?:{decision:string};upload?:{id:string;path:string;token:string};resume_pending?:boolean};
async function action(method:"GET"|"POST",body?:Record<string,unknown>){
 if(!supabase)throw Error("Backend unavailable");
 const {data,error}=await supabase.functions.invoke("storyboard-pipeline",{method,...(body?{body}:{})});
 if(error){
  const response=(error as {context?:Response}).context;
  if(response&&typeof response.json==="function"){
   const json=await response.json().catch(()=>null) as {error?:string}|null;
   if(json?.error)throw Error(json.error);
  }
  throw Error(error.message);
 }
 if(data?.error)throw Error(data.error);
 return data as Payload;
}
export default function StoryboardPipeline({episodes,initialEpisode=""}:{episodes:Episode[];initialEpisode?:string}){
 const [episodeId,setEpisodeId]=useState(initialEpisode);
 const [shots,setShots]=useState<Shot[]>([]);
 const [selectedId,setSelectedId]=useState("");
 const [production,setProduction]=useState<Production|null>(null);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [reviewNote,setReviewNote]=useState("");
 const [localFile,setLocalFile]=useState<File|null>(null);
 const [sheetFile,setSheetFile]=useState<File|null>(null);
 const [sheetLayout,setSheetLayout]=useState<"columns3"|"columns2">("columns3");
 useEffect(()=>{
  if(!episodeId&&episodes.length){
   const active=episodes.find(e=>e.stage==="producing");
   setEpisodeId(active?.id??episodes[0].id);
  }
 },[episodes,episodeId]);
 async function refresh(){
  try{
   const result=await action("GET");
   setShots(result.shots??[]);setProduction(result.production??null);
  }catch(e){setError(e instanceof Error?e.message:String(e))}
 }
 useEffect(()=>{void refresh()},[]);
 const episode=episodes.find(e=>e.id===episodeId);
 const episodeShots=shots.filter(s=>s.episode_id===episodeId&&s.episode_version===episode?.content_version)
  .sort((a,b)=>a.shot_number-b.shot_number);
 const selected=episodeShots.find(s=>s.id===selectedId)??episodeShots[0]??null;
 const isCurrent=selected?.episode_version===episode?.content_version;
 const missing=selected?.missing_references??[];
 const canQueue=Boolean(production?.can_produce&&production.image_ready&&selected?.status==="draft"&&
  isCurrent&&(selected?.approved_reference_count??0)>0&&missing.length===0&&!selected?.dependency_error);
 const canRun=Boolean(production?.can_produce&&selected?.status==="queued"&&selected.job_id);
 const canManual=Boolean(production?.can_produce&&selected?.status==="draft"&&isCurrent&&missing.length===0&&!selected?.dependency_error&&((selected?.required_character_count??0)===0||(selected?.approved_reference_count??0)>0));
 async function doAction(label:string,body:Record<string,unknown>,success:string){
  setBusy(label);setError("");setNotice("");
  try{
   const result=await action("POST",body);
   setNotice(result.existing?"This approved script version already has a storyboard plan.":success);
   await refresh();
  }catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy("")}
 }
 function prepare(){
  void doAction("prepare",{action:"prepare",episode_id:episodeId},
   "Storyboard shots prepared from the approved screenplay. No image API charges occurred.");
 }
 function queue(){
  if(!selected)return;
  void doAction("queue",{action:"queue_panel",shot_id:selected.id},
   "Reference-locked storyboard job queued. Click Run separately to incur the API charge.");
 }
 function run(){
  if(!selected)return;
  void doAction("run",{action:"run_panel",shot_id:selected.id},
   "Reference-guided storyboard image rendered privately. Editorial review is now required.");
 }
 async function uploadManual(){
   if(!selected||!localFile||!supabase)return;
   setBusy("manual");setError("");setNotice("");
   try{
    if(!["image/jpeg","image/png","image/webp"].includes(localFile.type)||
       localFile.size<512||localFile.size>5000000)throw Error("Use a JPEG, PNG or WebP image under 5 MB");
    const start=await action("POST",{action:"init_manual_panel",shot_id:selected.id,
      mime_type:localFile.type,size_bytes:localFile.size});
    if(!start.upload)throw Error("Private upload token not issued");
    const {error:upError}=await supabase.storage.from("production-private")
      .uploadToSignedUrl(start.upload.path,start.upload.token,localFile,
        {contentType:localFile.type,upsert:false});
    if(upError)throw Error("Local storyboard upload failed: "+upError.message);
    await action("POST",{action:"complete_manual_panel",upload_id:start.upload.id});
    setLocalFile(null);setNotice("Local storyboard image imported privately. Approve it below after inspecting the image.");
    await refresh();
   }catch(e){setError(e instanceof Error?e.message:String(e))}
   finally{setBusy("")}
 }
 async function importStoryboardSheet(){
  if(!sheetFile||!supabase||!episode)return;
  setBusy("sheet");setError("");setNotice("");
  let completed=0;
  try{
   if(episodeShots.length!==6)throw Error("Contact-sheet import requires exactly six storyboard scenes.");
   if(episodeShots.some(s=>s.status!=="draft"||s.asset_id||s.job_id))
    throw Error("All six scenes must be empty drafts. Existing reviewed or queued scenes will not be overwritten.");
   if(episodeShots.some(s=>s.missing_references?.length||s.dependency_error))
    throw Error("Some scenes still require character references. Refresh and resolve dependencies first.");
   if(!production?.can_produce)throw Error("Production workspace permissions required.");
   if(!["image/jpeg","image/png","image/webp"].includes(sheetFile.type))
    throw Error("Choose a PNG, JPEG or WebP storyboard contact sheet.");
   const bitmap=await createImageBitmap(sheetFile);
   try{
    const cols=sheetLayout==="columns3"?3:2,rows=6/cols;
    if(bitmap.width<cols*180||bitmap.height<rows*180)
     throw Error("Contact sheet is too small; use at least 180 pixels per scene.");
    const cw=bitmap.width/cols,ch=bitmap.height/rows;
    for(let idx=0;idx<6;idx++){
     const row=Math.floor(idx/cols),col=idx%cols,shot=episodeShots[idx];
     const canvas=document.createElement("canvas");
     canvas.width=Math.floor(cw);canvas.height=Math.floor(ch);
     const ctx=canvas.getContext("2d");
     if(!ctx)throw Error("Browser image processing is unavailable.");
     ctx.drawImage(bitmap,col*cw,row*ch,cw,ch,0,0,canvas.width,canvas.height);
     const blob=await new Promise<Blob>((resolve,reject)=>{
      canvas.toBlob(b=>b?resolve(b):reject(Error("Could not encode scene "+(idx+1))),"image/jpeg",0.92);
     });
     if(blob.size<512||blob.size>5000000)
      throw Error("Frame "+(idx+1)+" must be under 5 MB after splitting.");
     const start=await action("POST",{action:"init_manual_panel",shot_id:shot.id,
      mime_type:"image/jpeg",size_bytes:blob.size});
     if(!start.upload)throw Error("Private upload request not initialized for frame "+(idx+1));
     if(!start.resume_pending){
      if(!start.upload.token)throw Error("Private upload token not issued for frame "+(idx+1));
      const {error:upError}=await supabase.storage.from("production-private")
       .uploadToSignedUrl(start.upload.path,start.upload.token,blob,
        {contentType:"image/jpeg",upsert:false});
      if(upError)throw Error("Frame "+(idx+1)+" upload failed: "+upError.message);
     }
     await action("POST",{action:"complete_manual_panel",upload_id:start.upload.id});
     completed++;
     setNotice("Imported "+completed+" of six frames privately. No images approved or published.");
    }
   }finally{bitmap.close()}
   setSheetFile(null);
   setNotice("Six storyboard scenes imported privately for visual review. Inspect each frame and approve individually. No API image-generation charges.");
  }catch(e){
   setError((e instanceof Error?e.message:String(e))+
    (completed?" "+completed+" scene(s) were saved; refresh and review before retrying.":""));
  }finally{await refresh();setBusy("")}
 }
 function exportLocalPrompts(){
  downloadJson("tunnel-walk-storyboard-local-prompts.json",{
   schema_version:1,episode_id:episodeId,episode_title:episode?.title,
   episode_version:episode?.content_version,
   provider:"local_comfyui_or_manual",paid_ai:false,
   scenes:episodeShots.map(s=>({
    shot_number:s.shot_number,scene_title:s.scene_title,scene_key:s.scene_key,
    prompt:s.prompt_text,local_image_name:"panel-"+String(s.shot_number).padStart(2,"0")+".png",
    character_references:s.reference_characters??[],
    missing_references:s.missing_references??[]
   })),
   note:"Generate the images locally, then upload each PNG/JPEG/WebP under its scene in Storyboard Pipeline. Review and approve character reference art first."
  });
 }
 function review(decision:"approved"|"rejected"){
  if(!selected)return;
  void doAction("review",{action:"review_panel",shot_id:selected.id,decision,note:reviewNote},
   decision==="approved"?"Shot approved as a private storyboard asset. No publishing occurred.":
    "Shot rejected; the private reference and audit trail remain available.");
  setReviewNote("");
 }
 return <section data-tour="storyboard-pipeline" className="storyboard-pipeline">
  <div className="page-top"><div>
   <p className="eyebrow">TUNNEL WALK / CANON-TO-SCENE</p><h1>Storyboard Pipeline.</h1>
   <p className="subtitle">Approved screenplay → scene briefs → character reference checks → controlled image generation → visual review.</p>
  </div><button className="secondary" disabled={Boolean(busy)} onClick={()=>void refresh()}>Refresh storyboard</button></div>
  <div className="production-banner">
   <strong>REFERENCE-LOCKED PRODUCTION</strong>
   <span>Paid image edits require approved character artwork</span>
   <span>Sunburst: {production?.image_ready?"configured":"not configured"}</span>
   <span>Publishing: disabled</span>
  </div>
  {error&&<div className="error-box" role="alert">{error}</div>}
  {notice&&<div className="production-message" role="status">{notice}</div>}
  <div className="production-grid">
   <section className="production-panel">
    <p className="eyebrow">07 / APPROVED STORY TO STORYBOARD</p>
    <label className="field-label" htmlFor="storyboard-episode">APPROVED EPISODE</label>
    <select id="storyboard-episode" value={episodeId} onChange={e=>{
     setEpisodeId(e.target.value);setSelectedId("");setError("");setNotice("");
    }}>
     {episodes.map(e=><option key={e.id} value={e.id}>EP {e.episode_number} · {e.title}</option>)}
    </select>
    <p className="muted">Episode content version: {episode?.content_version??"—"} · Stage: {episode?.stage??"—"}</p>
    <p className="muted">Existing storyboard scenes for this version: <strong>{episodeShots.length}</strong>.</p>
    <button className="primary" disabled={Boolean(busy)||!episodeId||!production?.can_produce}
     onClick={prepare}>{busy==="prepare"?"Preparing…":"Prepare storyboard from approved script · Free"}</button>
    <p className="production-tip">Preparing creates a free, versioned panel for each screenplay scene. It does not render images, change the script, or approve a design.</p>
    <div className="storyboard-manual-upload">
     <h2 style={{margin:"8px 0 12px"}}>Import a six-panel storyboard sheet — Free</h2>
     <p className="production-tip">STEP 1: Keep the panel arrangement at 3 columns × 2 rows for the provided six-scene sheet. STEP 2: Choose the downloaded image using the button below. STEP 3: Import all six panels for private review.</p>
     <p className="muted">Bring in a six-scene contact sheet created in ChatGPT or another image editor. Your browser cuts it into six individual panels and saves them directly in the private Storyboard Pipeline. No desktop software needed, no paid generation request. All six frames must still be in Draft status.</p>
     <label className="field-label" htmlFor="storyboard-sheet-layout">PANEL ARRANGEMENT</label>
     <select id="storyboard-sheet-layout" value={sheetLayout}
      onChange={e=>setSheetLayout(e.target.value as "columns3"|"columns2")}>
      <option value="columns3">3 columns × 2 rows (left to right, top to bottom)</option>
      <option value="columns2">2 columns × 3 rows (left to right, top to bottom)</option>
     </select>
     <div style={{border:"1px solid #4e6863",borderRadius:10,padding:16,margin:"14px 0",background:"#0c191e"}}>
      <p className="eyebrow">STEP 2 / SELECT YOUR STORYBOARD IMAGE</p>
      <label htmlFor="storyboard-contact-sheet-file" className="secondary" style={{
       display:"inline-flex",alignItems:"center",justifyContent:"center",cursor:"pointer",
       padding:"13px 20px",border:"1px solid #7caa9b",borderRadius:7,fontWeight:800
      }}>Choose six-panel image from your computer</label>
      <input id="storyboard-contact-sheet-file" type="file" accept="image/png,image/jpeg,image/webp"
       aria-label="Choose six-panel storyboard image" style={{position:"absolute",width:1,height:1,opacity:0,overflow:"hidden"}}
       onChange={e=>setSheetFile(e.target.files?.[0]??null)}/>
      <p className="muted" aria-live="polite" style={{marginTop:12}}>
       {sheetFile?"Selected: "+sheetFile.name:"No image selected yet. First download the six-panel image from ChatGPT, then choose that file here."}
      </p>
     </div>
     <p className="eyebrow">STEP 3 / SAVE SIX FRAMES</p>
     <button className="primary" disabled={!sheetFile||Boolean(busy)||episodeShots.length!==6||
       episodeShots.some(s=>s.status!=="draft"||!!s.asset_id||!!s.job_id||!!s.missing_references?.length||!!s.dependency_error)}
      onClick={()=>void importStoryboardSheet()}>
      {busy==="sheet"?"Importing six scenes…":"Import all six panels for review · Free"}
     </button>
     <p className="muted">Import is private and never approves artwork automatically. Review the images against character canon and the actual approved screenplay before approving.</p>
    </div>
    <p className="muted">Optional offline backup (not required for contact-sheet import):</p>
    <button className="secondary" disabled={!episodeShots.length} onClick={exportLocalPrompts}>Download local ComfyUI scene prompts · Free</button>
    <p className="eyebrow">08 / SCENE QUEUE</p>
    <div className="storyboard-shot-list">
     {!episodeShots.length?<p className="muted">No storyboard planned. Prepare the approved script to see scene-by-scene visual dependencies.</p>:
      episodeShots.map(s=><button key={s.id} type="button"
       className={"storyboard-shot-row "+(selected?.id===s.id?"active":"")}
       onClick={()=>{setSelectedId(s.id);setReviewNote("");setLocalFile(null)}}>
        <span><strong>#{String(s.shot_number).padStart(2,"0")} · {s.scene_title}</strong>
         <small>{s.status.replaceAll("_"," ")} · {s.required_character_count??0} on-screen characters</small></span>
        <span className={s.missing_references?.length?"storyboard-warning":"storyboard-ready"}>
         {s.missing_references?.length?"References missing":s.approved_reference_count?"References ready":"No reference detected"}
        </span>
       </button>)}
    </div>
   </section>
   <section className="production-panel">
    <p className="eyebrow">09 / SELECTED FRAME</p>
    {!selected?<p className="muted">Select an approved episode and prepare its scenes.</p>:
    <>
     <h2>Frame {selected.shot_number}</h2>
     <p className="muted">{selected.scene_title}</p>
     {selected.signed_url?<img className="storyboard-image" src={selected.signed_url}
       alt={"Generated storyboard frame "+selected.shot_number}/>:
      <div className="storyboard-placeholder">Storyboard image not rendered<br/><small>Free scene instructions are available below.</small></div>}
     <p className="eyebrow">APPROVED CHARACTER REFERENCES</p>
     {selected.reference_characters?.length?<p className="muted">{selected.reference_characters.join(", ")}</p>:
      <p className="muted">No approved character image currently attached to this shot.</p>}
     {missing.length>0&&<div className="error-box" role="alert">
      <strong>Visual dependency blocked.</strong><p>Missing approved character artwork: {missing.join(", ")}.</p>
      <p>Visit Character Design to upload or generate and approve the official reference images.</p>
     </div>}
     {selected.dependency_error&&<div className="error-box">{selected.dependency_error}</div>}
     <details className="storyboard-text"><summary>Approved script scene</summary><pre>{selected.script_excerpt}</pre></details>
     <details className="storyboard-text"><summary>Complete image-generation prompt</summary><pre>{selected.prompt_text}</pre></details>
     <div className="storyboard-actions">
      {selected.status==="draft"&&<div className="storyboard-manual-upload">
       <p className="eyebrow">FREE / LOCAL STORYBOARD IMAGE</p>
       <p className="muted">Import a PNG/JPEG/WebP from local ComfyUI, drawing software or a manual artist. An approved character reference is required for character scenes; environment-only scenes can be imported without one.</p>
       <input type="file" accept="image/jpeg,image/png,image/webp"
        onChange={e=>setLocalFile(e.target.files?.[0]??null)}/>
       <button className="primary" disabled={Boolean(busy)||!canManual||!localFile}
        onClick={()=>void uploadManual()}>{busy==="manual"?"Uploading image…":"Upload local storyboard frame · Free"}</button>
      </div>}
      {selected.status==="draft"&&<div className="storyboard-manual-upload">
       <p className="eyebrow">GENERATE A NEW SCENE IN THIS DASHBOARD · API</p>
       <p className="muted">Uses the configured Sunburst/OpenAI image model with official character reference files. First queue the scene (no charge), then confirm Run (separately billable). ChatGPT/Astra subscription allowances do not apply to API usage. The pilot currently allows {production?.pilot_image_jobs??0} image attempt(s) total.</p>
       <button className="secondary" disabled={Boolean(busy)||!canQueue}
        onClick={queue}>Queue new reference-guided image · No charge yet</button>
      </div>}
      {selected.status==="queued"&&<button className="primary" disabled={Boolean(busy)||!canRun}
       onClick={()=>{if(window.confirm("This triggers a separately billable image API request (estimated $"+Number(production?.estimate_usd??0.4).toFixed(2)+"). This is not covered by your ChatGPT/Astra subscription. Proceed?"))run()}}>
       Confirm generation · Paid API request</button>}
      {selected.status==="needs_review"&&<>
       <p className="muted">Compare the generated image to the approved character references. Completing the render does not mean the panel is approved.</p>
       <label htmlFor="storyboard-review-note" className="field-label">EDITORIAL REVIEW NOTE</label>
       <textarea id="storyboard-review-note" value={reviewNote}
        maxLength={2000} onChange={e=>setReviewNote(e.target.value)}/>
       {production?.can_approve&&<>
        <button className="secondary danger" disabled={Boolean(busy)||reviewNote.trim().length<10}
         onClick={()=>review("rejected")}>Reject frame</button>
        <button className="primary" disabled={Boolean(busy)}
         onClick={()=>review("approved")}>Approve storyboard frame</button>
       </>}
      </>}
      {["approved","rejected"].includes(selected.status)&&
       <p className="production-message">Editorial decision: {selected.status}. This image remains private.</p>}
     </div>
     <p className="production-tip">Paid image estimate: ${Number(production?.estimate_usd??0.4).toFixed(2)}.
      Monthly application estimate cap: ${Number(production?.monthly_estimated_usd??2).toFixed(2)}.
      These are accounting estimates, not guaranteed charges. The shared daily and monthly production budget applies.</p>
    </>}
   </section>
  </div>
 </section>;
}
