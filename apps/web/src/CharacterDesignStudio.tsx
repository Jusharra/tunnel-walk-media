import type {Assignment} from "./VoicePicker";
import {AudioLines} from "lucide-react";
import {useEffect,useState} from "react";
import {supabase} from "./lib/supabase";

type Workspace={id?:string;day:number;month:number;today:number;used:number;series:{id:string;title:string}[]};
async function workspace(task="read",payload:object={}):Promise<Workspace>{
 if(!supabase)throw Error("Supabase unavailable");
 const {data,error}=await supabase.rpc("character_workspace",{task,payload});
 if(error)throw Error(error.message);
 return data;
}
type Character={universe_id:string;
 id:string;name:string;role:string|null;kind:string;look_notes:string|null;
 prompt_snippet:string|null;reference_sheet:string|null;canonical_version:number;
 metadata:Record<string,unknown>;
};
type Design={
 id:string;entity_id:string;design_version:number;design_type:string;source:string;
 status:string;source_canon_version:number;prompt_text:string;direction_notes:string|null;
 asset_id:string|null;generation_job_id:string|null;review_note:string|null;created_at:string;
};
type Asset={id:string;signed_url:string|null;status:string;asset_version:number};
type Job={id:string;state:string;error_details:string|null;result:Record<string,unknown>|null};
type ProfileDraft={name:string;role:string;look:string;prompt:string;direction:string};
type Settings={
 can_edit:boolean;can_produce:boolean;can_authorize:boolean;image_ready:boolean;
 image_model:string|null;image_estimate_usd:number;
 profile_ready?:boolean;profile_estimate_usd?:number;
 daily_estimated_usd:number;monthly_estimated_usd:number;
};
type ResponseData={characters?:Character[];designs?:Design[];assets?:Asset[];jobs?:Job[];
 production?:Settings;design?:Design;job?:Job;authorized?:boolean;
 asset_id?:string;review?:{decision:string};profile?:{canonical_version:number};draft_profile?:ProfileDraft};
async function api(method:"GET"|"POST",body?:object):Promise<ResponseData>{
 if(!supabase)throw Error("Supabase not connected");
 const {data,error}=await supabase.functions.invoke("character-design",{method,...(body?{body}:{})});
 if(error){
  const response=(error as {context?:Response}).context;
  if(response&&typeof response.json==="function"){
   const details=await response.json().catch(()=>null) as {error?:string}|null;
   if(details?.error)throw Error(details.error);
  }
  throw Error(error.message);
 }
 if(data?.error)throw Error(data.error);
 return data as ResponseData;
}
const titles:Record<string,string>={
 model_sheet:"Character model sheet",portrait:"Portrait",expressions:"Expression sheet",wardrobe:"Wardrobe sheet"
};
function base64Image(file:File):Promise<string>{
 return file.arrayBuffer().then(buf=>{
  const bytes=new Uint8Array(buf);let binary="";
  for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(binary);
 });
}
function AssignedVoice({person,canManage,keepDraft}:{person:string;canManage:boolean;keepDraft:boolean}){
 const [label,setLabel]=useState("Loading…");
 useEffect(()=>{
  let current=0;
  async function refresh(){
   const request=++current;
   try{
    if(!supabase)throw Error();
    const {data,error}=await supabase.functions.invoke<{saved:Assignment|null}>("voice-production",{
     body:{action:"casting",entity_id:person}
    });
    if(error||!data||!("saved" in data))throw Error();
    if(request===current)setLabel(data.saved?.name??"Not assigned");
   }catch{
    if(request===current)setLabel("Unable to load voice");
   }
  }
  void refresh();
  window.addEventListener("focus",refresh);
  return ()=>{current++;window.removeEventListener("focus",refresh)};
 },[person]);
 return <div className="character-voice">
  <div><span className="eyebrow">Assigned voice</span><strong role="status">{label}</strong></div>
  {canManage&&<a className="secondary" href={"/admin/voices?character="+encodeURIComponent(person)}
   target={keepDraft?"_blank":undefined} rel="noopener"><AudioLines size={16} aria-hidden="true"/>Manage Voice</a>}
 </div>;
}

export default function CharacterDesignStudio(){
 const [characters,setCharacters]=useState<Character[]>([]);
 const [designs,setDesigns]=useState<Design[]>([]);
 const [assets,setAssets]=useState<Asset[]>([]);
 const [jobs,setJobs]=useState<Job[]>([]);
 const [settings,setSettings]=useState<Settings|null>(null);
 const [characterId,setCharacterId]=useState("");
 const [designId,setDesignId]=useState("");
 const [designType,setDesignType]=useState("model_sheet");
 const [direction,setDirection]=useState("");
 const [look,setLook]=useState("");
 const [snippet,setSnippet]=useState("");
 const [profileNote,setProfileNote]=useState("");
 const [reviewNote,setReviewNote]=useState("");
 const [uploadFile,setUploadFile]=useState<File|null>(null);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [ws,setWs]=useState<Workspace|null>(null);
 const cost=Number(settings?.image_estimate_usd??.4);
 const funded=!!ws&&ws.day-ws.today+.00001>=cost&&ws.month-ws.used+.00001>=cost;
 async function refresh(){
  try{
   const data=await api("GET");setWs(await workspace());
   setCharacters(data.characters??[]);setDesigns(data.designs??[]);
   setAssets(data.assets??[]);setJobs(data.jobs??[]);
   setSettings(data.production??null);
  }catch(e){setError(e instanceof Error?e.message:String(e))}
 }
 useEffect(()=>{void refresh()},[]);
 useEffect(()=>{
  if(!characterId&&characters.length)setCharacterId(characters[0].id);
 },[characters,characterId]);
 const character=characters.find(c=>c.id===characterId)??null;
 const drafts=designs.filter(d=>d.entity_id===characterId);
 const selected=drafts.find(d=>d.id===designId)??drafts[0]??null;
 const asset=selected?assets.find(a=>a.id===selected.asset_id):null;
 const generatedJob=selected?.generation_job_id?jobs.find(j=>j.id===selected.generation_job_id):null;
 const stale=Boolean(character&&selected&&selected.source_canon_version!==character.canonical_version);
 const approved=drafts.find(d=>d.status==="approved");
 const profileEstimate=Number(settings?.profile_estimate_usd??0);
 const defaultDirection=typeof character?.metadata?.default_art_direction==="string"?character.metadata.default_art_direction:"";
 useEffect(()=>{setDirection(defaultDirection)},[characterId,defaultDirection]);
 useEffect(()=>{
  setLook(character?.look_notes??"");
  setSnippet(character?.prompt_snippet??"");
  setProfileNote("");
 },[characterId,character?.canonical_version]);
 async function submit(label:string,fn:()=>Promise<void>){
  setBusy(label);setError("");setNotice("");
  try{await fn();await refresh()}
  catch(e){setError(e instanceof Error?e.message:String(e));await refresh()}
  finally{setBusy("")}
 }
 function chooseCharacter(id:string){
  setCharacterId(id);setDesignId("");setUploadFile(null);
  setDirection("");setReviewNote("");setError("");setNotice("");
 }
 const isDirty=Boolean(character&&(look.trim()!==(character.look_notes??"").trim()||
   snippet.trim()!==(character.prompt_snippet??"").trim()));
 function requestProfile(input:object,apply:(draft:ProfileDraft)=>void){
  if(!settings?.profile_ready)return;
  if(!window.confirm("Generate one editable text draft using the shared production budget? Estimated $"+profileEstimate.toFixed(2)+". Review and save the draft yourself. No image is generated."))return;
  void submit("draft_profile",async()=>{
   const result=await api("POST",{...input,action:"draft_profile",request_id:crypto.randomUUID(),estimate:profileEstimate,confirm:true});
   if(!result.draft_profile)throw Error("The profile draft could not be loaded.");
   apply(result.draft_profile);
   setNotice("AI draft ready. Edit the fields and save the profile when you’re ready.");
  });
 }
 function saveProfile(){if(!character)return;
  void submit("save_profile",async()=>{
   const r=await api("POST",{action:"save_profile",entity_id:character.id,expected_version:character.canonical_version,
    look_notes:look,prompt_snippet:snippet,note:profileNote});
   setNotice("Character canon updated to version "+r.profile?.canonical_version+". Old design briefs may need rebuilding.");
  });
 }
 function createBrief(){
  if(!character)return;
  void submit("create_brief",async()=>{
   const r=await api("POST",{action:"create_brief",entity_id:character.id,
      design_type:designType,direction_notes:direction});
   if(r.design)setDesignId(r.design.id);
   setNotice("New character design brief saved. No image generation or API charge occurred.");
  });
 }
 function upload(){
  if(!selected||!uploadFile)return;
  void submit("upload_reference",async()=>{
   if(uploadFile.size>5000000)throw Error("Maximum image size is 5 MB");
   if(!["image/jpeg","image/png","image/webp"].includes(uploadFile.type))
    throw Error("Use JPEG, PNG or WebP");
   const base64=await base64Image(uploadFile);
   await api("POST",{action:"upload_reference",design_id:selected.id,mime_type:uploadFile.type,base64});
   setUploadFile(null);
   setNotice("Reference image saved privately. It now awaits your visual approval.");
  });
 }
 function review(decision:"approved"|"rejected"|"changes_requested"){
  if(!selected)return;
  void submit("review_design",async()=>{
   await api("POST",{action:"review_design",design_id:selected.id,decision,note:reviewNote});
   setReviewNote("");
   setNotice(decision==="approved"?"Approved reference is now canonical for this character. No public release occurred.":
    decision==="changes_requested"?"Changes requested; character's approved reference remains unchanged.":
    "Draft rejected; the previous approved reference was preserved.");
  });
 }
 function queueImage(){
  if(!selected)return;
  void submit("queue_image",async()=>{
   await api("POST",{action:"queue_image",design_id:selected.id});
   setNotice("Image queued. Use Generate image in the preview to confirm the estimated cost.");
  });
 }
 function runImage(){
  if(!generatedJob||!window.confirm("Generate a private reference for "+character?.name+"? Estimated provider cost $"+cost.toFixed(2)+". Actual charges may differ."))return;
  void submit("run_image",async()=>{
   await api("POST",{action:"run_image",job_id:generatedJob.id,confirm_charge:true,estimate:cost});
   setNotice("Sunburst reference generated. Review its appearance before approving it as canon.");
  });
 }
 return <div className="content-container character-studio">
  <div className="page-top"><div>
   <p className="eyebrow">TUNNEL WALK / VISUAL CANON</p><h1>Character Design Studio.</h1>
   <p className="subtitle">Choose or create a character, write a free design brief, then queue and confirm a private image. Review it before approval.</p>
  </div><button className="secondary" disabled={Boolean(busy)} onClick={()=>void refresh()}>Refresh studio</button></div>
  <div className="production-banner">
   <strong>VISUAL CANON CONTROL</strong>
   <span>{characters.length} character profiles</span>
   <span>{designs.filter(x=>x.status==="approved").length} approved references</span>
   <span>Private storage • versioned approvals</span>
  </div>
  {error&&<div className="error-box" role="alert">{error}</div>}
  {notice&&<div className="production-message" role="status">{notice}</div>}
  {settings?.can_edit&&ws&&<details className="production-panel"><summary style={{cursor:"pointer",fontWeight:800}}>+ Create character</summary>
   <form onSubmit={ev=>{
    ev.preventDefault();const form=ev.currentTarget;
    const payload=Object.fromEntries(new FormData(form));
    void submit("create",async()=>{
     const data=await workspace("create",payload);form.reset();chooseCharacter(data.id!);
     form.closest("details")!.open=false;setNotice("Character saved. Create a design brief below to generate a reference.");
    });
   }}>
    <p className="muted">Save the character’s identity and visual guidance here. Use the Design Workspace to generate and approve an image.</p>
    <fieldset disabled={!!busy} style={{border:0,padding:0,margin:0}}>
    <label className="field-label">SERIES<select name="universe" required>{ws.series.map(u=><option key={u.id} value={u.id}>{u.title}</option>)}</select></label>
    <label className="field-label">NAME<input required name="name" maxLength={130}/></label>
    <label className="field-label">ROLE<input name="role" required maxLength={300} placeholder="Position or role in the story"/></label>
    <label className="field-label">APPEARANCE<textarea required name="look" minLength={8} maxLength={2600} rows={4} placeholder="Age, build, features, colors, uniform and distinctive details"/></label>
    <label className="field-label">IMAGE PROMPT ANCHOR<textarea name="prompt" rows={3} maxLength={2200} placeholder="Reusable visual prompt for this character"/></label>
    <label className="field-label">ART DIRECTION<textarea name="direction" rows={2} maxLength={1200} placeholder="Rendering style, composition and model-sheet guidance"/></label>
    {settings.can_authorize&&<><label className="field-label">CHARACTER IDEA FOR AI<textarea name="concept" maxLength={1200} rows={2} placeholder="A few story details. You can also start with a name or role above."/></label>
     <button type="button" className="secondary" disabled={!settings.profile_ready} onClick={event=>{
      const form=event.currentTarget.form;
      if(!form)return;
      const input=Object.fromEntries(new FormData(form));
      if(![input.name,input.role,input.concept].some(value=>typeof value==="string"&&value.trim())){
       setError("Enter a name, role, or short character idea first.");return;
      }
      requestProfile(input,draft=>{
       for(const [key,value] of Object.entries(draft)){
        const field=form.elements.namedItem(key);
        if(field instanceof HTMLInputElement||field instanceof HTMLTextAreaElement)field.value=value;
       }
      });
     }}>Draft profile with AI · estimated ${profileEstimate.toFixed(2)}</button>
     {!settings.profile_ready&&<p className="muted">AI drafting is unavailable. You can fill the fields directly.</p>}</>}
    <button className="primary">Save private character</button>
    </fieldset>
   </form>
  </details>}
  <div className="production-grid">
   <section className="production-panel">
    <p className="eyebrow">01 / CHARACTER ROSTER</p>
    <label className="field-label" htmlFor="character-select">CHARACTER</label>
    <select data-tour="character-selector" id="character-select" disabled={!!busy} value={characterId} onChange={e=>chooseCharacter(e.target.value)}>
     {characters.map(c=><option key={c.id} value={c.id}>{c.name} · {ws?.series.find(u=>u.id===c.universe_id)?.title}</option>)}
    </select>
    {character?<><h2 className="character-heading">{character.name}</h2>
     <p className="muted">{character.role||"Fictional character"} · Canon v{character.canonical_version}</p>
     <p className="muted">Official visual reference: <strong>{approved?"Approved v"+approved.design_version:"Not yet approved"}</strong></p>
     <AssignedVoice key={character.id} person={character.id} canManage={!!settings?.can_edit}
      keepDraft={isDirty||!!(direction||profileNote||reviewNote||uploadFile||busy)}/>
     {character.metadata?.visual_reference_needs_revalidation===true&&<div className="error-box">Character canon changed; the prior visual approval was archived. Create and approve a fresh reference sheet to restore visual continuity.</div>}
     <label className="field-label" htmlFor="character-look">CANONICAL APPEARANCE</label>
     <textarea id="character-look" value={look} onChange={e=>setLook(e.target.value)}
      readOnly={!settings?.can_edit} maxLength={3500} rows={7}/>
     <label className="field-label" htmlFor="character-snippet">IMAGE PROMPT ANCHOR</label>
     <textarea id="character-snippet" value={snippet} onChange={e=>setSnippet(e.target.value)}
      readOnly={!settings?.can_edit} maxLength={3500} rows={5}/>
     {settings?.can_authorize&&<button className="secondary character-action" disabled={!!busy||!settings.profile_ready}
      onClick={()=>requestProfile({entity_id:character.id,expected_version:character.canonical_version,look,prompt:snippet,direction},draft=>{
       setLook(draft.look);setSnippet(draft.prompt);setDirection(draft.direction);
      })}>Draft appearance and prompt with AI · estimated ${profileEstimate.toFixed(2)}</button>}
     {settings?.can_edit&&<><label className="field-label" htmlFor="character-profile-note">CHANGE REASON (OPTIONAL)</label>
      <input id="character-profile-note" maxLength={1000} value={profileNote}
       onChange={e=>setProfileNote(e.target.value)} placeholder="Why are we updating this character's canon?"/>
      <button className="secondary character-action" disabled={Boolean(busy)||!isDirty}
       onClick={saveProfile}>Save versioned character profile</button>
      <p className="muted">Editing canon increments its version. Existing reference drafts created from older canon cannot be approved.</p></>}
     <details className="character-bible"><summary>Existing character bible (read-only)</summary>
      <pre>{character.reference_sheet||"No detailed reference sheet stored."}</pre></details>
    </>:<p className="muted">No character profiles available.</p>}
   </section>
   <section className="production-panel">
    <p className="eyebrow">02 / NEW DESIGN BRIEF</p>
    <h2>Art direction</h2>
    <p className="muted">Start a versioned visual brief grounded in the character's official appearance. Creating a brief costs $0.</p>
    <label htmlFor="character-design-type" className="field-label">REFERENCE FORMAT</label>
    <select id="character-design-type" value={designType} onChange={e=>setDesignType(e.target.value)}>
     {Object.entries(titles).map(([id,title])=><option key={id} value={id}>{title}</option>)}
    </select>
    <label htmlFor="character-direction" className="field-label">ADDITIONAL ART DIRECTION</label>
    <textarea id="character-direction" value={direction} onChange={e=>setDirection(e.target.value)}
     maxLength={1200} rows={5} placeholder="Camera angles, athletic expressions, non-canonical styling notes, or lighting preferences."/>
    <button className="primary character-action" disabled={Boolean(busy)||!character||isDirty||!settings?.can_produce}
     onClick={createBrief}>Create character design brief · Free</button>
    <p className="production-tip">Image generation is never triggered by creating a brief. Only confirming Generate image starts the paid request.</p>
    <p className="eyebrow">03 / DESIGN VERSIONS</p>
    <div className="character-design-list">
     {drafts.length===0?<p className="muted">No design versions yet. Create a free brief above.</p>:
      drafts.map(d=><button key={d.id} type="button"
       className={"character-design-row "+(selected?.id===d.id?"active":"")}
       onClick={()=>{setDesignId(d.id);setReviewNote("");setUploadFile(null)}}>
       <strong>v{d.design_version} · {titles[d.design_type]||d.design_type}</strong>
       <span>{d.status.replaceAll("_"," ")} · {d.source}</span>
      </button>)}
    </div>
   </section>
  </div>
  {selected&&<section className="production-panel character-design-workspace">
   <div className="production-output-heading">
    <div><p className="eyebrow">04 / DESIGN WORKSPACE</p>
     <h2>{character?.name} · Design v{selected.design_version}</h2>
     <p className="muted">Status: <strong>{selected.status.replaceAll("_"," ")}</strong> · Canon source v{selected.source_canon_version}</p>
    </div>
    {asset?.signed_url&&<a className="secondary" target="_blank" rel="noreferrer" href={asset.signed_url}>Open private image</a>}
   </div>
   {stale&&(selected.status==="draft"||selected.status==="review")&&<div className="error-box" role="alert">
    Character canon has changed since this design brief was created. Start a new brief before approval or paid rendering.
   </div>}
   <div className="character-detail-grid">
    <div><p className="eyebrow">APPROVAL ARTIFACT</p>
     {asset?.signed_url?<img className="character-reference-image" src={asset.signed_url} alt={"Visual reference for "+(character?.name||"character")}/>:
      <div className="character-image-placeholder">No image attached yet.<br/><small>Upload your artwork or queue an image below.</small></div>}
     {selected.review_note&&<p className="muted">Last editorial note: {selected.review_note}</p>}
    </div>
    <div>
     <p className="eyebrow">CANONICAL PROMPT SNAPSHOT</p>
     <details className="character-bible"><summary>View complete image-generation prompt</summary><pre>{selected.prompt_text}</pre></details>
     {selected.status==="draft"&&!selected.generation_job_id&&!stale&&<>
      <label className="field-label" htmlFor="character-upload">UPLOAD REFERENCE IMAGE (FREE)</label>
      <input id="character-upload" type="file" accept="image/png,image/jpeg,image/webp"
       onChange={e=>setUploadFile(e.target.files?.[0]??null)}/>
      <p className="muted">PNG, JPEG, or WebP; up to 5 MB. Stored in private Supabase storage.</p>
      <button className="secondary character-action" disabled={!uploadFile||Boolean(busy)||!settings?.can_produce}
       onClick={upload}>Upload reference for review</button>
     </>}
     {selected.status==="draft"&&selected.generation_job_id&&<div className="production-message">
      <strong>Sunburst job: {generatedJob?.state??"queued"}</strong>
      {generatedJob?.error_details&&<p>{generatedJob.error_details}</p>}
      {generatedJob?.state==="queued"&&<button className="primary character-action"
       disabled={!!busy||!funded||isDirty||stale||!settings?.can_authorize||!settings.image_ready} onClick={runImage}>Generate image · estimated ${cost.toFixed(2)}</button>}
      <p>Running incurs an image API charge. The application's $0.40 estimate is not a provider billing guarantee.</p>
     </div>}
     {selected.status==="review"&&asset?.signed_url&&<div className="character-review">
      <p className="eyebrow">05 / VISUAL APPROVAL</p>
      <p className="muted">Verify facial features, hairstyle, skin tone, clothing, proportions, and distinguishing marks against the canonical profile.</p>
      <label className="field-label" htmlFor="character-review-note">EDITORIAL NOTES</label>
      <textarea id="character-review-note" rows={3} maxLength={2000}
       placeholder="Explain any visual changes required..." value={reviewNote}
       onChange={e=>setReviewNote(e.target.value)}/>
      {settings?.can_edit?<div className="character-button-group">
       <button className="secondary danger" disabled={Boolean(busy)||stale||reviewNote.trim().length<10}
        onClick={()=>review("rejected")}>Reject</button>
       <button className="secondary" disabled={Boolean(busy)||stale||reviewNote.trim().length<10}
        onClick={()=>review("changes_requested")}>Request changes</button>
       <button className="primary" disabled={Boolean(busy)||stale}
        onClick={()=>review("approved")}>Approve as official reference</button>
      </div>:<p className="muted">Only an owner or editor can approve the visual canon.</p>}
     </div>}
    </div>
   </div>
  </section>}
  <section className="production-panel character-pilot">
   <p className="eyebrow">06 / SUNBURST GENERATION CONTROLS</p>
   <h2>Generate a private reference</h2>
   <p className="muted">Provider {settings?.image_ready?"configured":"unavailable"} · Estimated ${cost.toFixed(2)} per image. Create a fresh brief for each variation. Review the image before making it official.</p>
   {settings?.can_authorize&&selected?.status==="draft"&&!selected.generation_job_id&&!selected.asset_id&&
    <button className="primary character-action" disabled={!!busy||stale||isDirty||!settings.image_ready}
     onClick={queueImage}>Queue selected brief · no charge</button>}
   {!settings?.can_authorize&&<p className="muted">Only the owner can queue and run paid images.</p>}
   {generatedJob?.state==="queued"&&<p className="production-tip">Use Generate image in the preview above to confirm the paid run.</p>}
   {ws&&<><p className="muted">Shared production estimates · Today ${ws.today.toFixed(2)} of ${ws.day.toFixed(2)} · Month ${ws.used.toFixed(2)} of ${ws.month.toFixed(2)} (UTC)</p>
    {!funded&&selected?.status==="draft"&&<p className="error-box">The shared budget has too little room to generate this image. Wait for the limit to reset or review the shared limits below.</p>}
    {settings?.can_authorize&&<details><summary style={{cursor:"pointer"}}>Manage shared production limits</summary>
     <form key={ws.day+"-"+ws.month} onSubmit={ev=>{
      ev.preventDefault();const fields=new FormData(ev.currentTarget);
      const day=Number(fields.get("day")),month=Number(fields.get("month"));
      if(window.confirm("Set shared estimates for all production to $"+day+" daily and $"+month+" monthly? This does not run any jobs."))
       void submit("budget",async()=>{await workspace("budget",{day,month,oldDay:ws.day,oldMonth:ws.month,confirm:true});setNotice("Shared estimates updated. No job started.")});
     }}>
      <p>These limits use estimated costs for scripts and images. Your provider may charge a different amount.</p>
      <label>Daily USD<input required name="day" type="number" min="0" step=".01" defaultValue={ws.day}/></label>
      <label>Monthly USD<input required name="month" type="number" min="0" step=".01" defaultValue={ws.month}/></label>
      <button className="secondary" disabled={!!busy}>Review budget change</button>
     </form>
    </details>}
   </>}
  </section>
 </div>;
}
