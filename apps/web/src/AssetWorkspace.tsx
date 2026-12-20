import {useEffect,useState} from "react";
import type {Episode} from "./lib/supabase";
import {supabase} from "./lib/supabase";
import {workflow,downloadJson} from "./WorkflowClient";
import BrowserAnimationStudio from "./BrowserAnimationStudio";
import type {Artifact,ArtifactRole,Shot} from "./WorkflowClient";

const roles:Record<ArtifactRole,string>={
 scene_video:"Animated scene clip",master_video:"Final assembled MP4",
 audio:"Voiceover / music / sound",thumbnail:"YouTube thumbnail",other:"Supporting file"
};
const sources=["manual","local_ffmpeg","local_comfyui","recorded","licensed","other"] as const;
export default function AssetWorkspace({episodes,initialEpisode=""}:{episodes:Episode[];initialEpisode?:string}){
 const [episodeId,setEpisodeId]=useState(initialEpisode);
 const [role,setRole]=useState<ArtifactRole>("scene_video"),[shotId,setShotId]=useState("");
 const [file,setFile]=useState<File|null>(null),[name,setName]=useState("");
 const [source,setSource]=useState<(typeof sources)[number]>("manual");
 const [license,setLicense]=useState("");
 const [artifacts,setArtifacts]=useState<Artifact[]>([]),[shots,setShots]=useState<Shot[]>([]);
 const [permissions,setPermissions]=useState<{producer:boolean;editor:boolean}|null>(null);
 const [limits,setLimits]=useState<Record<string,number>>({});
 const [busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [notes,setNotes]=useState<Record<string,string>>({});
 useEffect(()=>{if(!episodeId&&episodes.length)setEpisodeId(episodes.find(e=>e.title==="The Tryout")?.id??episodes[0].id)},[episodeId,episodes]);
 async function refresh(){
  if(!episodeId)return;
  try{const r=await workflow("GET",episodeId);
   setArtifacts(r.artifacts??[]);setShots(r.shots??[]);setPermissions(r.permissions??null);
   setLimits(r.upload_limits_mb??{});
  }catch(e){setError(e instanceof Error?e.message:String(e))}
 }
 useEffect(()=>{void refresh()},[episodeId]);
 useEffect(()=>{if(shots.length&&!shots.some(s=>s.id===shotId))setShotId(shots[0].id)},[shots,shotId]);
 async function upload(){
  if(!file)return;
  setBusy("upload");setError("");setNotice("");
  try{
   if(!supabase)throw Error("Storage is unavailable");
   const mime=file.type,limitMb=limits[role]??0;
   if(!mime||file.size>limitMb*1024*1024||file.size<512)throw Error("Unsupported file size or type. Maximum "+limitMb+" MB.");
   const r=await workflow("POST",episodeId,{action:"init_upload",episode_id:episodeId,
     role,mime_type:mime,size_bytes:file.size,name:name||file.name,source,license_note:license,
     ...(role==="scene_video"?{shot_id:shotId}:{})});
   if(!r.upload)throw Error("Server did not issue a signed upload token");
   const {error:uploadError}=await supabase.storage.from("production-private")
     .uploadToSignedUrl(r.upload.path,r.upload.token,file,{contentType:mime,upsert:false});
   if(uploadError)throw Error("Private upload failed: "+uploadError.message+
     ". Use smaller compressed files or review Supabase Storage upload limits.");
   await workflow("POST",episodeId,{action:"complete_upload",
     artifact_id:r.upload.id,size_bytes:file.size});
   setNotice("Uploaded to private storage. An owner/editor must approve the asset before release.");
   setFile(null);setName("");await refresh();
  }catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy("")}
 }
 async function review(a:Artifact,decision:"approved"|"rejected"){
  setBusy(a.id);setError("");setNotice("");
  try{await workflow("POST",episodeId,{action:"review_asset",artifact_id:a.id,
     decision,note:notes[a.id]??""});
   setNotice(decision==="approved"?"Asset approved for production use.":"Asset rejected; review recorded.");
   await refresh();
  }catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy("")}
 }
 const active=artifacts.filter(a=>a.status==="approved");
 function manifest(){
  const frames=shots.map(s=>{
   const a=active.find(a=>a.role==="scene_video"&&a.shot_id===s.id);
   return {shot_number:s.shot_number,scene:s.scene_title,
    local_file:"shot-"+String(s.shot_number).padStart(2,"0")+".mp4",
    source_download_url:a?.signed_url??null,asset_status:a?"approved":"missing"};
  });
  const audio=active.find(a=>a.role==="audio");
  downloadJson("tunnel-walk-"+(episodes.find(e=>e.id===episodeId)?.episode_number??1)+"-assembly.json",{
   project:"Tunnel Walk Media",schema_version:1,episode_id:episodeId,
   created_at:new Date().toISOString(),output_file:"episode-master.mp4",
   target:"1080x1920 30fps H.264/AAC, vertical",clips:frames,
   optional_audio:audio?{local_file:"audio.wav",source_download_url:audio.signed_url}:null,
   instructions:"Place clip files named shot-01.mp4, shot-02.mp4 etc next to this manifest. Run python tools/assemble_episode.py <manifest>. Missing clips must be supplied. Download links expire in 10 minutes."
  });
 }
 return <div className="content-container pipeline-workspace">
  <div className="page-top"><div><p className="eyebrow">TUNNEL WALK / FREE-FIRST PRODUCTION</p>
   <h1>Asset & Animation Studio.</h1>
   <p className="subtitle">Produce a motion-comic in your browser, or import original clips and audio. Review all private assets before release.</p>
  </div><button className="secondary" onClick={()=>void refresh()} disabled={Boolean(busy)}>Refresh assets</button></div>
  <div className="production-banner"><strong>BROWSER-FIRST PRODUCTION</strong>
   <span>Built-in motion-comic renderer · local tools optional</span><span>Private storage</span>
   <span>Human approval required</span></div>
  {error&&<div className="error-box" role="alert">{error}</div>}
  {notice&&<div className="production-message" role="status">{notice}</div>}
  <BrowserAnimationStudio episodes={episodes} initialEpisode={initialEpisode}/>
  <div className="production-grid">
   <section className="production-panel" data-tour="asset-import">
    <p className="eyebrow">01 / SELECT EPISODE</p>
    <select aria-label="Episode" value={episodeId} onChange={e=>{setEpisodeId(e.target.value);setError("");setNotice("")}}>
     {episodes.map(e=><option key={e.id} value={e.id}>{e.episode_number}. {e.title}</option>)}
    </select>
    <p className="eyebrow pipeline-section-title">02 / LOCAL ASSET IMPORT</p>
    <label className="field-label" htmlFor="asset-role">ASSET TYPE</label>
    <select id="asset-role" value={role} onChange={e=>setRole(e.target.value as ArtifactRole)}>
     {Object.entries(roles).map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select>
    {role==="scene_video"&&<>
     <label className="field-label" htmlFor="asset-shot">STORYBOARD SCENE</label>
     <select id="asset-shot" value={shotId} onChange={e=>setShotId(e.target.value)}>
      {shots.map(s=><option key={s.id} value={s.id}>#{s.shot_number} · {s.scene_title}</option>)}
     </select>
    </>}
    <label className="field-label" htmlFor="asset-file">MEDIA FILE</label>
    <input type="file" id="asset-file"
     accept={role.endsWith("video")?".mp4,.webm,.mov":role==="audio"?".wav,.mp3,.m4a,.ogg":role==="thumbnail"?"image/jpeg,image/png,image/webp":"image/*,.pdf,.txt"}
     onChange={e=>{const f=e.target.files?.[0]??null;setFile(f);setName(f?.name??"")}}/>
    <p className="muted">Max {limits[role]??"—"} MB for this category (subject to your Supabase Storage plan and transfer limits).</p>
    <label className="field-label" htmlFor="asset-label">DISPLAY NAME</label>
    <input id="asset-label" maxLength={160} value={name} onChange={e=>setName(e.target.value)}/>
    <label className="field-label" htmlFor="asset-source">PRODUCTION SOURCE</label>
    <select id="asset-source" value={source} onChange={e=>setSource(e.target.value as typeof source)}>
     {sources.map(s=><option key={s} value={s}>{s.replaceAll("_"," ")}</option>)}
    </select>
    <label className="field-label" htmlFor="asset-license">LICENSE / ORIGINALITY NOTES</label>
    <textarea id="asset-license" value={license} maxLength={1000}
     onChange={e=>setLicense(e.target.value)} placeholder="Original recording, licensed library, copyright ownership, etc."/>
    <button className="primary pipeline-action" disabled={Boolean(busy)||!file||!permissions?.producer||(role==="scene_video"&&!shotId)}
     onClick={()=>void upload()}>{busy==="upload"?"Uploading to private storage…":"Upload for editorial review"}</button>
    <p className="production-tip">Upload is not publication. Files remain private until explicitly approved and released. Local generation tools are optional and run on your own machine.</p>
   </section>
   <section className="production-panel">
    <p className="eyebrow">03 / PRIVATE PRODUCTION LIBRARY</p><h2>Assets <span className="count-pill">{artifacts.length}</span></h2>
    {!artifacts.length?<p className="muted">No local media imported for this episode yet.</p>:
    <div className="pipeline-asset-list">{artifacts.map(a=><article key={a.id} className="pipeline-asset">
     <strong>{a.name||roles[a.role]}</strong>
     <span>{roles[a.role]} · {a.status.replaceAll("_"," ")} · {a.source}</span>
     <small>{a.byte_size?Math.round(a.byte_size/1024)+" KB":"Upload pending"} · {a.mime_type}</small>
     {a.signed_url&&<a href={a.signed_url} target="_blank" rel="noreferrer">Open private preview / download</a>}
     {a.role==="audio"&&a.signed_url&&<audio controls src={a.signed_url} preload="none"/>}
     {a.role==="thumbnail"&&a.signed_url&&<img className="pipeline-thumbnail" src={a.signed_url} alt="Thumbnail awaiting review"/>}
     {a.status==="review"&&permissions?.editor&&<>
      <textarea aria-label={"Review note for "+a.name} value={notes[a.id]??""}
       maxLength={2000} onChange={e=>setNotes(v=>({...v,[a.id]:e.target.value}))}
       placeholder="Review note (required to reject)"/>
      <div className="pipeline-buttons">
       <button className="secondary danger" disabled={Boolean(busy)||(notes[a.id]??"").trim().length<10}
        onClick={()=>void review(a,"rejected")}>Reject</button>
       <button className="primary" disabled={Boolean(busy)} onClick={()=>void review(a,"approved")}>Approve asset</button>
      </div>
     </>}
    </article>)}</div>}
   </section>
  </div>
  <section className="production-panel pipeline-local-guide">
   <p className="eyebrow">04 / LOCAL ANIMATION & VIDEO ASSEMBLY</p><h2>Optional offline production fallback</h2>
   <p className="muted">The browser renderer above creates a draft video without desktop installation. This offline workflow is optional for advanced edits, more motion, or browser codec limitations. It is not required to test the current episode.</p>
   <div className="pipeline-steps">
    <div><strong>1. Create shots</strong><p>Use approved storyboard frames, imported artwork, ComfyUI, video editors or motion graphics.</p></div>
    <div><strong>2. Record or synthesize audio</strong><p>Import narration, dialogue, music and sound effects. Confirm licenses and mixes.</p></div>
    <div><strong>3. Assemble locally</strong><p>Download the manifest below, obtain the scene clips, run the included FFmpeg assembly helper, inspect the master.</p></div>
    <div><strong>4. Upload the final MP4</strong><p>Choose “Final assembled MP4” above, upload it and approve it, then open Publishing Command Center.</p></div>
   </div>
   <button className="secondary pipeline-action" disabled={!shots.length} onClick={manifest}>
    Download local assembly manifest (free)</button>
   <p className="muted">The helper script is in the GitHub repository at <code>tools/assemble_episode.py</code>. Place downloaded clips in the same folder as the manifest and rename them according to the manifest. Requires FFmpeg installed on the computer.</p>
  </section>
 </div>;
}
