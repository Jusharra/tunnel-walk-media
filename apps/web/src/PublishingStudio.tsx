import {useEffect,useState} from "react";
import type {Episode} from "./lib/supabase";
import {workflow} from "./WorkflowClient";
import type {Artifact,ReleasePackage} from "./WorkflowClient";

const pilotMetadata={
 title:"The Tryout | Episode 1 — They Said He Was Too Old 🏈 #Shorts",
 description:"After a grueling warehouse shift, 29-year-old Marcus Reed gets one shot at proving he belongs with the Bay City Ironhawks. A brutal tryout. One breakthrough run. And a decision that could change everything.\n\nTHE LATE BLOOM — Episode 1: THE TRYOUT\nAn original fictional sports motion-comic series by Tunnel Walk Media.\n\n#Shorts #SportsAnime #Football #AnimatedSeries #TheLateBloom",
 tags:"The Tryout, The Late Bloom, Tunnel Walk Media, football animation, sports anime, animated series, football short, Marcus Reed, Bay City Ironhawks, YouTube Shorts"
};
const attestations={
 music_rights_confirmed:"I own or have permission to use all music, SFX, dialogue and other third-party content.",
 likeness_rights_confirmed:"All characters and assets are original or appropriately licensed; no unauthorized real likenesses.",
 video_specs_confirmed:"I checked playback and video specs (MP4, H.264, 9:16, 1080 × 1920 and correct runtime).",
 audio_mix_checked:"I listened to the complete episode and checked dialogue, music levels and sound effects.",
 captions_checked:"I reviewed caption accuracy and accessibility.",
 thumbnail_checked:"I reviewed the intended YouTube thumbnail or accepted the auto-generated thumbnail.",
 creator_reviewed:"I watched the complete final episode and verified the beginning, ending and continuity."
};
type Attestation=keyof typeof attestations;
const base={title:"",description:"",tags:"",youtube_visibility:"private" as "private"|"unlisted"|"public",
 master_artifact_id:"",thumbnail_artifact_id:"",
 music_rights_confirmed:false,likeness_rights_confirmed:false,video_specs_confirmed:false,
 audio_mix_checked:false,captions_checked:false,thumbnail_checked:false,creator_reviewed:false
};
export default function PublishingStudio({episodes}:{episodes:Episode[]}){
 const [episodeId,setEpisodeId]=useState("");
 const [current,setCurrent]=useState<{stage:string;version:number;title:string}|null>(null);
 const [assets,setAssets]=useState<Artifact[]>([]);
 const [pkg,setPkg]=useState<ReleasePackage|null>(null);
 const [form,setForm]=useState<typeof base>({...base});
 const [canEdit,setCanEdit]=useState(false);
 const [youtubeUrl,setYoutubeUrl]=useState("");
 const [busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
 useEffect(()=>{if(!episodeId&&episodes.length)setEpisodeId(episodes.find(e=>e.title==="The Tryout")?.id??episodes[0].id)},[episodeId,episodes]);
 async function refresh(){
  if(!episodeId)return;
  try{
   const data=await workflow("GET",episodeId);
   setCurrent(data.episode?{title:data.episode.title,stage:data.episode.stage,version:data.episode.version}:null);
   setAssets(data.artifacts??[]);setPkg(data.release??null);
   setCanEdit(Boolean(data.permissions?.editor));
   if(data.release){
    const p=data.release;
    setForm({title:p.title,description:p.description,tags:p.tags,youtube_visibility:p.youtube_visibility,
     master_artifact_id:p.master_artifact_id??"",thumbnail_artifact_id:p.thumbnail_artifact_id??"",
     music_rights_confirmed:p.music_rights_confirmed,likeness_rights_confirmed:p.likeness_rights_confirmed,
     video_specs_confirmed:p.video_specs_confirmed,audio_mix_checked:p.audio_mix_checked,
     captions_checked:p.captions_checked,thumbnail_checked:p.thumbnail_checked,
     creator_reviewed:p.creator_reviewed});
   }else{
    setForm({...base,...(episodeId==="b9f1e123-31db-443a-a6a7-e8101bd1aae3"?pilotMetadata:{title:(data.episode?.title??"Episode")+" | Tunnel Walk Media"}),youtube_visibility:"private"});
   }
  }catch(e){setError(e instanceof Error?e.message:String(e))}
 }
 useEffect(()=>{void refresh()},[episodeId]);
 async function submit(label:string,body:Record<string,unknown>,message:string){
  setBusy(label);setError("");setNotice("");
  try{await workflow("POST",episodeId,body);setNotice(message);await refresh();
   if(["request_release_review","mark_published"].includes(String(body.action)))
    window.dispatchEvent(new Event("tunnel-walk-episodes-changed"));}
  catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy("")}
 }
 const editable=canEdit&&["producing","qa"].includes(current?.stage??"");
 const master=assets.filter(a=>a.role==="master_video"&&a.status==="approved"&&a.mime_type==="video/mp4");
 const thumbs=assets.filter(a=>a.role==="thumbnail"&&a.status==="approved");
 const selectedMaster=master.find(a=>a.id===form.master_artifact_id);
 const report=pkg?.qa_report;
 const checklist=(Object.keys(attestations) as Attestation[]);
 function save(){
  void submit("save",{action:"save_release",episode_id:episodeId,...form},
   "Release package saved. Run QA again after any changes.");
 }
 function qa(){
  void submit("qa",{action:"run_qa",episode_id:episodeId},"QA checks recorded. Review any blockers.");
 }
 function requestReview(){
  void submit("request",{action:"request_release_review",episode_id:episodeId},
   "Release review requested. Open Episode Studio and approve the release. Nothing has been uploaded.");
 }
 function markPublished(){
  void submit("published",{action:"mark_published",episode_id:episodeId,
    youtube_url:youtubeUrl.trim(),confirm_published:true},
   "YouTube publishing link recorded. Episode marked published in Tunnel Walk Media.");
 }
 function copy(text:string,label:string){
  void navigator.clipboard.writeText(text).then(()=>setNotice(label+" copied to clipboard."),
    ()=>setError("Clipboard access unavailable; select and copy text manually."));
 }
 return <div className="content-container pipeline-workspace">
  <div className="page-top"><div><p className="eyebrow">TUNNEL WALK / DISTRIBUTION</p>
   <h1>Publishing Command Center.</h1>
   <p className="subtitle">Prepare, inspect, approve and publish your episodes on YouTube without a paid AI API.</p>
  </div><button className="secondary" disabled={Boolean(busy)} onClick={()=>void refresh()}>Refresh release</button></div>
  <div className="production-banner"><strong>MANUAL YOUTUBE STUDIO ROUTE</strong>
   <span>No YouTube OAuth connection required</span><span>Release approval required</span>
   <span>No automatic uploads</span></div>
  {error&&<div className="error-box" role="alert">{error}</div>}
  {notice&&<div className="production-message" role="status">{notice}</div>}
  <div className="production-panel">
   <label className="field-label" htmlFor="publish-episode">EPISODE</label>
   <select id="publish-episode" value={episodeId}
    onChange={e=>{setEpisodeId(e.target.value);setPkg(null);setError("");setNotice("")}}>
    {episodes.map(e=><option key={e.id} value={e.id}>EP {e.episode_number} · {e.title}</option>)}
   </select>
   <p className="muted">Current stage: <strong>{current?.stage.replaceAll("_"," ")??"—"}</strong>
    {" · "}Script version: <strong>{current?.version??"—"}</strong>
    {" · "}Release package: <strong>{pkg?.stage.replaceAll("_"," ")??"not created"}</strong></p>
  </div>
  <div className="production-grid">
   <section className="production-panel" data-tour="publishing-metadata">
    <p className="eyebrow">01 / YOUTUBE METADATA</p><h2>Upload package</h2>
    {episodeId==="b9f1e123-31db-443a-a6a7-e8101bd1aae3"&&<div className="production-message">
     <strong>Episode 1 publishing preparation</strong>
     <p>A proposed title, description and tags have been prefilled for your review. The first upload is set to <strong>Private</strong>. Choose only the newly rendered, approved 50-second clean-dialogue MP4—not the original motion-comic draft. Nothing will be saved, approved or posted until you take the corresponding actions.</p>
     {!assets.some(a=>a.role==="master_video"&&a.name.includes("Clean Dialogue Mix")&&a.status==="approved")&&
      <p><strong>Waiting on final master:</strong> Save the latest render in Assets & Animation and approve that asset before preparing your release package.</p>}
    </div>}
    <label className="field-label" htmlFor="youtube-title">VIDEO TITLE (MAX 100)</label>
    <input id="youtube-title" maxLength={100} disabled={!editable} value={form.title}
     onChange={e=>setForm({...form,title:e.target.value})}/>
    <label className="field-label" htmlFor="youtube-description">DESCRIPTION</label>
    <textarea id="youtube-description" rows={8} maxLength={5000} disabled={!editable}
     value={form.description} onChange={e=>setForm({...form,description:e.target.value})}
     placeholder="Summarize this original fictional episode; add credits and copyright/licensing disclosures."/>
    <label className="field-label" htmlFor="youtube-tags">TAGS (COMMA-SEPARATED)</label>
    <input id="youtube-tags" maxLength={500} disabled={!editable} value={form.tags}
     onChange={e=>setForm({...form,tags:e.target.value})}/>
    <label className="field-label" htmlFor="youtube-visibility">INTENDED VISIBILITY</label>
    <select id="youtube-visibility" value={form.youtube_visibility} disabled={!editable}
     onChange={e=>setForm({...form,youtube_visibility:e.target.value as typeof form.youtube_visibility})}>
     <option value="private">Private (recommended for first test)</option>
     <option value="unlisted">Unlisted</option><option value="public">Public</option>
    </select>
    <label className="field-label" htmlFor="youtube-master">FINAL APPROVED VIDEO</label>
    <select id="youtube-master" value={form.master_artifact_id} disabled={!editable}
     onChange={e=>setForm({...form,master_artifact_id:e.target.value})}>
     <option value="">Select approved final MP4</option>
     {master.map(a=><option key={a.id} value={a.id}>{a.name||"Master MP4"} · {Math.round((a.byte_size??0)/1024/1024)} MB</option>)}
    </select>
    <label className="field-label" htmlFor="youtube-thumbnail">THUMBNAIL (OPTIONAL)</label>
    <select id="youtube-thumbnail" value={form.thumbnail_artifact_id} disabled={!editable}
     onChange={e=>setForm({...form,thumbnail_artifact_id:e.target.value})}>
     <option value="">Use YouTube-generated thumbnail</option>
     {thumbs.map(a=><option key={a.id} value={a.id}>{a.name||"Approved thumbnail"}</option>)}
    </select>
    <p className="muted">No approved master yet? Upload and approve one in Asset & Animation Studio. You may use a fully manual video assembled in a local editor.</p>
   </section>
   <section className="production-panel">
    <p className="eyebrow">02 / QUALITY & RIGHTS</p><h2>Release checklist</h2>
    <p className="muted">These are explicit human attestations. The server validates presence and approvals but cannot inspect the visual content or confirm codec specifications without a media-probing worker.</p>
    <div className="pipeline-checklist">
     {checklist.map(k=><label key={k} className="pipeline-checkbox">
      <input type="checkbox" disabled={!editable} checked={form[k]}
       onChange={e=>setForm({...form,[k]:e.target.checked})}/>
      <span>{attestations[k]}</span>
     </label>)}
    </div>
    {editable&&<button className="primary pipeline-action" disabled={Boolean(busy)}
     onClick={save}>Save release package · Free</button>}
    <button className="secondary pipeline-action" disabled={Boolean(busy)||!editable||!pkg}
     onClick={qa}>Run release QA · Free</button>
    <p className="muted">QA state: <strong>{pkg?.qa_status??"not_run"}</strong>.</p>
    {report&&<>
     {report.blockers?.length>0&&<div className="error-box" role="alert"><strong>QA blockers:</strong>
      <ul>{report.blockers.map((b,i)=><li key={i}>{b}</li>)}</ul></div>}
     {report.passed&&<p className="production-message">QA passed for the current saved release package. Approval is still required.</p>}
     {report.advisories?.length>0&&<details className="storyboard-text">
      <summary>QA advisories ({report.advisories.length})</summary>
      <ul>{report.advisories.map((x,i)=><li key={i}>{x}</li>)}</ul>
     </details>}
    </>}
   </section>
  </div>
  <section className="production-panel pipeline-release" data-tour="publishing-release">
   <p className="eyebrow">03 / RELEASE APPROVAL → YOUTUBE STUDIO</p><h2>Get Episode 1 posted</h2>
   <div className="pipeline-steps">
    <div><strong>A · QA</strong><p>Save the package and resolve every blocking QA check.</p></div>
    <div><strong>B · Authorize</strong><p>Request release approval, then approve it in Episode Studio.</p></div>
    <div><strong>C · Upload</strong><p>Download your approved MP4, upload it to YouTube Studio, and use your saved metadata.</p></div>
    <div><strong>D · Confirm</strong><p>Paste the real YouTube video URL below to record the published episode.</p></div>
   </div>
   {editable&&pkg?.qa_status==="passed"&&<button className="primary pipeline-action"
    disabled={Boolean(busy)} onClick={requestReview}>Request explicit release approval</button>}
   {current?.stage==="awaiting_release_approval"&&
    <p className="production-message">Release review is pending. Go to Episode Studio and choose “Review release.” No upload will occur automatically.</p>}
   {current?.stage==="release_approved"&&<p className="production-message">
    Release is approved. You may now upload the video manually through YouTube Studio.</p>}
   {selectedMaster?.signed_url&&<a className="secondary pipeline-action pipeline-link"
    href={selectedMaster.signed_url} rel="noreferrer" target="_blank">Download approved final video</a>}
   <div className="pipeline-buttons">
    <button className="secondary" disabled={!pkg} onClick={()=>copy(form.title,"Title")}>Copy YouTube title</button>
    <button className="secondary" disabled={!pkg} onClick={()=>copy(form.description,"Description")}>Copy description</button>
    <button className="secondary" disabled={!pkg} onClick={()=>copy(form.tags,"Tags")}>Copy tags</button>
    <a className="secondary pipeline-link" target="_blank" rel="noreferrer" href="https://studio.youtube.com/">Open YouTube Studio</a>
   </div>
   {current?.stage==="release_approved"&&<div className="pipeline-published">
    <label className="field-label" htmlFor="published-url">ACTUAL YOUTUBE VIDEO URL</label>
    <input id="published-url" value={youtubeUrl} maxLength={220}
     placeholder="https://www.youtube.com/watch?v=XXXXXXXXXXX" onChange={e=>setYoutubeUrl(e.target.value)}/>
    <p className="muted">Only confirm after YouTube Studio shows the video uploaded and published with your intended visibility.</p>
    <button className="primary pipeline-action" disabled={Boolean(busy)||!canEdit||youtubeUrl.trim().length<20}
     onClick={markPublished}>Confirm published video and record link</button>
   </div>}
   {current?.stage==="published"&&pkg?.published_url&&
    <p className="production-message">Episode published! <a href={pkg.published_url} target="_blank" rel="noreferrer">Open the YouTube video</a>.</p>}
   <p className="production-tip">This application never uploads or publishes to YouTube automatically. Manual YouTube Studio uploads require no paid AI generation API. YouTube account eligibility, channel restrictions and publishing status must be checked in YouTube Studio itself.</p>
  </section>
 </div>;
}
