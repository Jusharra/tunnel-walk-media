import "./editorial.css";
import VoiceStudio from "./VoiceStudio";
import Network from "./Network";
import Channels from "./Channels";
import { useCallback, useEffect, useMemo, useState } from "react";
import PublicSite from "./PublicSite";
import ProductionStudio from "./ProductionStudio";
import CharacterDesignStudio from "./CharacterDesignStudio";
import AssetWorkspace from "./AssetWorkspace";
import PublishingStudio from "./PublishingStudio";
import ProductionGuide from "./ProductionGuide";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  Activity, ArrowDownLeft, ArrowRight, Check, CheckCircle2, ChevronDown,
  CircleDollarSign, Clapperboard, Clock3, Film, GitBranch, LayoutDashboard,
  LockKeyhole, LogOut, Menu, RadioTower, RefreshCw, ShieldCheck, Sparkles,
  AudioLines, Users, X, XCircle, Zap,
} from "lucide-react";
import { configured, getEpisodes, reviewEpisode, supabase } from "./lib/supabase";
import type { Episode, ReviewDecision, ReviewKind } from "./lib/supabase";

type View = "voices" | "network" | "channels" | "overview" | "episodes" | "characters" | "assets" | "publishing" | "automation" | "finances";
const titles: Record<View,string> = {
  voices:"Voice Studio",network:"Network Studio",channels:"Channels",overview:"Overview",episodes:"Episode Studio",characters:"Character Design",assets:"Assets & Animation",publishing:"Publishing Center",
  automation:"Production Engine",finances:"Revenue & Costs",
};
const sidebar = [
  { id:"overview" as View, label:"Overview", icon:LayoutDashboard },
  { id:"network" as View,label:"Network Studio",icon:GitBranch },
  { id:"episodes" as View, label:"Episode Studio", icon:Clapperboard },
  { id:"characters" as View, label:"Character Design", icon:Users },
  { id:"voices" as View, label:"Voice Studio", icon:AudioLines },
  { id:"assets" as View, label:"Assets & Animation", icon:Film },
  { id:"channels" as View,label:"Channels",icon:RadioTower },
  { id:"publishing" as View, label:"Publishing Center", icon:RadioTower },
  { id:"automation" as View, label:"Production Engine", icon:Zap },
  { id:"finances" as View, label:"Revenue & Costs", icon:CircleDollarSign },
];
const stageNames:Record<string,string> = {
  idea:"Idea",writing:"Writing",awaiting_story_approval:"Story review",
  story_approved:"Story approved",producing:"Producing",qa:"Quality check",
  awaiting_release_approval:"Release review",release_approved:"Release approved",
  scheduled:"Scheduled",published:"Published",blocked:"Blocked",archived:"Archived",
};
const reviewStages:Record<string,{kind:ReviewKind, label:string}> = {
  awaiting_story_approval:{kind:"story",label:"Review story"},
  story_approved:{kind:"production",label:"Authorize production"},
  awaiting_release_approval:{kind:"release",label:"Review release"},
};
const dateString = (date:string) => new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric"}).format(new Date(date));

function Shell({children,view,onView,onLogout,role,email,loading,episodes,userId}:{
  children:React.ReactNode;view:View;onView:(v:View,episodeId?:string)=>void;onLogout:()=>void;
  role:string;email:string;loading:boolean;episodes:Episode[];userId:string
}) {
  const [open,setOpen]=useState(false);
 const visible=sidebar.filter(item=>item.id==="network"?["owner","editor"].includes(role):item.id!=="channels"||role==="owner");
  return <div className="app-shell">
    <aside className={`sidebar ${open?"sidebar-open":""}`}>
      <div className="brand"><div className="brand-icon"><span>T</span></div><div><strong>TUNNEL WALK</strong><small>MEDIA / STUDIOS</small></div></div>
      <div className="side-label">WORKSPACE</div>
      <nav aria-label="Main navigation">{visible.map(item=><button key={item.id} data-tour={"nav-"+item.id} className={`nav-item ${view===item.id?"active":""}`} onClick={()=>{onView(item.id);setOpen(false)}}><item.icon size={18}/><span>{item.label}</span>{item.id==="episodes"&&<span className="nav-dot"/>}</button>)}</nav>
      <div className="sidebar-bottom">
        <div className="network-card"><div className="network-orb"/><div><strong>NETWORK STATUS</strong><span><i className="live-dot"/>Foundation online</span><p>Website first. Paid generation and social posts require manual action.</p></div></div>
        <div className="user-row"><div className="avatar">{email.slice(0,1).toUpperCase()}</div><div className="user-text"><strong>{email}</strong><span>{role} access</span></div><button className="icon-btn" title="Sign out" aria-label="Sign out" onClick={onLogout}><LogOut size={17}/></button></div>
      </div>
    </aside>
    {open && <div className="scrim" onClick={()=>setOpen(false)}/>}
    <div className="app-body">
      <header className="topbar"><button className="mobile-toggle icon-btn" aria-label="Open menu" onClick={()=>setOpen(true)}><Menu size={22}/></button><div className="breadcrumbs">TUNNEL WALK <span>/</span> <strong>{titles[view]}</strong></div><div className="top-actions"><ProductionGuide page={view} onPage={onView} episodes={episodes} identity={userId} role={role} loading={loading} pages={Object.fromEntries(visible.map(item=>[item.id,item.label]))}/><span className="status-indicator"><i className="live-dot"/>Backend connected</span><span className="role-pill"><ShieldCheck size={13}/>{role}</span></div></header>
      <main aria-busy={loading}>{children}</main>
    </div>
  </div>;
}

function SignIn({onAuthenticated}: {onAuthenticated:()=>void}) {
  const [email,setEmail]=useState("");const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false);const [error,setError]=useState("");
  async function submit(event:FormEvent){event.preventDefault();setError("");setBusy(true);
    const {error}=await supabase!.auth.signInWithPassword({email,password});
    setBusy(false);if(error)setError(error.message);else onAuthenticated();
  }
  return <div className="login-page"><div className="login-glow"/><div className="login-card">
    <div className="login-logo"><span>T</span></div><p className="eyebrow">TUNNEL WALK / PRIVATE WORKSPACE</p>
    <h1>Behind every <em>great story.</em></h1><p className="muted login-intro">Welcome to your production command center. Sign in to review episodes and manage your universe.</p>
    <form onSubmit={submit}><label htmlFor="email">EMAIL ADDRESS</label><input id="email" type="email" autoComplete="email" placeholder="you@example.com" required value={email} onChange={e=>setEmail(e.target.value)}/><label htmlFor="password">PASSWORD</label><input id="password" type="password" autoComplete="current-password" required placeholder="••••••••••••" value={password} onChange={e=>setPassword(e.target.value)}/>
      {error&&<div role="alert" className="error-box">{error}</div>}
      <button className="primary login-button" disabled={busy}>{busy?"Signing in…":"Enter Control Center"}<ArrowRight size={17}/></button>
    </form><p className="login-foot"><LockKeyhole size={14}/> Access is restricted to authorized team members. No public sign-up.</p>
  </div><p className="login-copyright">© Tunnel Walk Media · Private production workspace</p></div>;
}

function ReviewDialog({episode,close,submitted}:{
 episode:Episode;close:()=>void;submitted:()=>Promise<void>
}) {
 const stage=reviewStages[episode.stage];const [note,setNote]=useState("");
 const [busy,setBusy]=useState<ReviewDecision|null>(null);const [error,setError]=useState("");
 const [copy,setCopy]=useState<{script:string|null;beats:string|null}>();
 const [issue,setIssue]=useState(""),[attempt,retry]=useState(0);
 useEffect(()=>{
  let active=true;
  async function loadStory(){
   try{
    const {data,error}=await supabase!.from("episodes").select("stage,content_version,script,beats").eq("id",episode.id).single();
    if(!active)return;
    if(error||!data)throw Error();
    if(data.stage!==episode.stage||data.content_version!==episode.content_version){
     setIssue("This episode changed. Close this window and refresh the episode list.");
    }else setCopy(data);
   }catch{if(active)setIssue("Could not load the review copy. Try again before deciding.")}
  }
  void loadStory();
  return ()=>{active=false};
 },[episode,attempt]);
 const action=async(decision:ReviewDecision)=>{if(!copy||busy)return;setBusy(decision);setError("");
   try{await reviewEpisode(episode.id,episode.content_version,stage.kind,decision,note);await submitted();close();}
   catch(e){setError(e instanceof Error?e.message:"Approval failed.");}
   finally{setBusy(null);}
 };
 return <div className="modal-backdrop" onClick={()=>{if(!busy)close()}}><section className="modal editorial-review" role="dialog" aria-modal="true" aria-labelledby="review-title" onClick={e=>e.stopPropagation()}>
   <div className="modal-top"><span className="eyebrow">EDITORIAL / {stage.kind.toUpperCase()}</span><button aria-label="Close" className="icon-btn" disabled={!!busy} onClick={close}><X size={20}/></button></div>
   <h2 id="review-title">{episode.title}</h2><p className="muted">{episode.logline||"No logline available."}</p>
   <div className="modal-info"><span>Episode {String(episode.episode_number).padStart(2,"0")}</span><span>Version {episode.content_version}</span><span>{stageNames[episode.stage]}</span></div>
   {issue?<div className="error-box" role="alert">{issue} <button className="secondary" onClick={()=>{setIssue("");retry(attempt+1)}}>Retry</button></div>:
    !copy?<p role="status">Loading story beats and script…</p>:<>
     <section><h3>Story beats</h3>
      <p className="review-copy">{copy.beats?.trim()||"No story beats have been saved for this version."}</p>
     </section>
     <section><h3>Full script</h3>
      <p className="review-copy">{copy.script?.trim()||"This version has a synopsis only. Script review is a separate step in Production Engine."}</p>
     </section>
    </>}
   {stage.kind==="production"&&<div className="notice"><Activity size={17}/> After approval, queue and run jobs manually in Production Engine.</div>}
   {stage.kind==="release"&&<div className="notice"><Activity size={17}/> After approval, confirm the website premiere in Publishing Center.</div>}
   <label htmlFor="review-notes" className="field-label">REVIEW NOTES (OPTIONAL)</label><textarea id="review-notes" value={note} onChange={e=>setNote(e.target.value)} maxLength={2000} placeholder="What should we change or keep?"/>
   {error&&<div className="error-box" role="alert">{error}</div>}
   <div className="modal-actions"><button className="secondary danger" disabled={!copy||busy!==null} onClick={()=>action("rejected")}><XCircle size={16}/> Reject</button><button className="secondary" disabled={!copy||busy!==null} onClick={()=>action("revision_requested")}>Request changes</button><button className="primary" disabled={!copy||busy!==null} onClick={()=>action("approved")}><Check size={16}/>{busy?"Saving…":"Approve"}</button></div>
 </section></div>;
}

function EpisodeCard({episode,onReview}: {episode:Episode;onReview:(episode:Episode)=>void}) {
 const review=reviewStages[episode.stage];
 const isReady=Boolean(review);
 return <article className="episode-card">
   <div className="episode-art"><div className="art-glow"/><Film size={32}/><span className="art-number">EP {String(episode.episode_number).padStart(2,"0")}</span></div>
   <div className="episode-content"><div className="episode-header"><span className="eyebrow">TUNNEL WALK ORIGINALS</span><span className={`badge ${isReady?"badge-warning":"badge-muted"}`}>{isReady&&<span className="badge-dot"/>}{stageNames[episode.stage]??episode.stage}</span></div>
   <h3>{episode.title}</h3><p className="episode-logline">{episode.logline||"No synopsis provided."}</p><div className="episode-bottom"><span><Clock3 size={14}/>Updated {dateString(episode.updated_at)}</span>{review?<button className="review-btn" onClick={()=>onReview(episode)}>{review.label}<ArrowRight size={16}/></button>:<span className="locked-action">No action required</span>}</div>
   </div>
 </article>;
}

function ComingSoon({view}:{view:View}) {
 const descriptions:Record<"publishing"|"automation"|"finances",string>={
   publishing:"YouTube, Instagram, Threads and Facebook distribution will appear here once platform authorizations and publishing workers are connected.",
   automation:"Manage research agents, production jobs, schedules, retry controls and spending limits after the processing engine is implemented.",
   finances:"Revenue, production costs and payout links will appear here after a verified payments and analytics integration is established.",
 };
 const Icon=view==="publishing"?RadioTower:view==="automation"?Zap:CircleDollarSign;
 return <section className="content-container"><div className="page-title"><p className="eyebrow">TUNNEL WALK / COMING NEXT</p><h1>{titles[view]}</h1></div><div className="soon-card"><div className="soon-icon"><Icon size={30}/></div><span className="badge badge-muted">Not connected</span><h2>This module is on the roadmap.</h2><p>{descriptions[view as keyof typeof descriptions]}</p><div className="notice"><ShieldCheck size={17}/> No external posts, generation charges or payouts will be triggered from this screen.</div></div></section>;
}

function Dashboard({session,onLogout}:{session:Session;onLogout:()=>void}) {
 const [view,setView]=useState<View>(location.pathname==="/admin/voices"?"voices":location.pathname.startsWith("/admin/connect/")?"channels":"overview"),[episodes,setEpisodes]=useState<Episode[]>([]);
 const [role,setRole]=useState("member"),[loading,setLoading]=useState(true),[err,setErr]=useState("");
 const [launchId,setLaunchId]=useState("");
 const [reviewing,setReviewing]=useState<Episode|null>(null);
 const refresh=useCallback(async()=>{setLoading(true);setErr("");
   try{const result=await getEpisodes();setEpisodes(result.episodes);setRole(result.role)}
   catch(e){setErr(e instanceof Error?e.message:"Unable to reach backend.");}
   finally{setLoading(false)}
 },[]);
 useEffect(()=>{void refresh()},[refresh]);
 useEffect(()=>{const update=()=>void refresh();window.addEventListener("tunnel-walk-episodes-changed",update);
  return()=>window.removeEventListener("tunnel-walk-episodes-changed",update)},[refresh]);
 const awaiting=useMemo(()=>episodes.filter(e=>Boolean(reviewStages[e.stage])),[episodes]);
 const scheduled=episodes.filter(e=>e.stage==="scheduled"||e.stage==="published").length;
 return <Shell view={view} onView={(v,id)=>{setLaunchId(id??"");if(v==="voices"||view==="voices")window.history.replaceState({}, "", v==="voices"?"/admin/voices":"/admin");setView(v);window.scrollTo(0,0)}} onLogout={onLogout} email={session.user.email??"Team member"} role={role} loading={loading} episodes={episodes} userId={session.user.id}>
   {err ? <div className="content-container"><div className="access-error"><LockKeyhole size={30}/><h2>Workspace access is unavailable</h2><p>{err}</p><p className="muted">The owner account must exist in Supabase Auth and have an authorized record in <code>admin_members</code>.</p><div className="row-actions"><button className="secondary" onClick={()=>void refresh()}><RefreshCw size={16}/> Retry</button><button className="secondary" onClick={onLogout}>Sign out</button></div></div></div>:
   view==="voices"?<VoiceStudio/>:view==="network"?<Network owner={role==="owner"} initialDraft={launchId}/>:view==="channels"?role==="owner"?<Channels/>:<p>Checking owner access…</p>:view==="automation"?<ProductionStudio episodes={episodes} initialEpisode={launchId}/>:view==="characters"?<CharacterDesignStudio/>:view==="assets"?<AssetWorkspace episodes={episodes} initialEpisode={launchId}/>:view==="publishing"?<PublishingStudio episodes={episodes} initialEpisode={launchId}/>:view==="finances"?<ComingSoon view={view}/>:
   <div className="content-container">
     <div className="page-top"><div><p className="eyebrow">TUNNEL WALK / PRODUCTION SYSTEM</p><h1>{view==="overview"?"Your network, at a glance.":"The Episode Studio."}</h1><p className="subtitle">{view==="overview"?"Everything that needs your attention, in one place.":"Review stories, manage approvals, and keep the universe consistent."}</p></div><button className="secondary refresh" onClick={()=>void refresh()} disabled={loading}><RefreshCw size={16}/> Refresh</button></div>
     {view==="overview"&&<><div className="metric-grid">
       <div className="metric-card"><span className="metric-label">TOTAL EPISODES<Film size={17}/></span><strong>{loading?"—":episodes.length}</strong><small>All series</small></div>
       <div className="metric-card metric-attention"><span className="metric-label">NEEDS REVIEW<Clock3 size={17}/></span><strong>{loading?"—":awaiting.length}</strong><small>Editorial decisions pending</small></div>
       <div className="metric-card"><span className="metric-label">RELEASED / SCHEDULED<CheckCircle2 size={17}/></span><strong>{loading?"—":scheduled}</strong><small>Across the current catalog</small></div>
       <div className="metric-card"><span className="metric-label">WEBSITE PREMIERES<Zap size={17}/></span><strong>{loading?"—":episodes.filter(e=>e.stage==="scheduled").length}</strong><small>Check times in Publishing Center</small></div>
     </div><div className="section-split"><div><span className="eyebrow">YOUR REVIEW QUEUE</span><h2>Decisions waiting for you <span className="count-pill">{awaiting.length}</span></h2></div><button className="text-link" onClick={()=>setView("episodes")}>View all episodes <ArrowRight size={17}/></button></div></>}
     {view==="episodes"&&<div className="section-split"><div><span className="eyebrow">TUNNEL WALK ORIGINALS</span><h2>Episode catalog <span className="count-pill">{episodes.length}</span></h2></div></div>}
     <div className="episode-list">{loading?<div className="loading-state"><RefreshCw size={20} className="spin"/> Loading episodes…</div>:
        (view==="overview"?awaiting:episodes).length ? (view==="overview"?awaiting:launchId?[...episodes].sort((a,b)=>Number(b.id===launchId)-Number(a.id===launchId)):episodes).map(ep=><EpisodeCard key={ep.id} episode={ep} onReview={setReviewing}/>) :
        <div className="empty-state"><CheckCircle2 size={28}/><h3>{view==="overview"?"Your queue is clear.":"No episodes found."}</h3><p>{view==="overview"?"There are no editorial decisions awaiting review.":"Import or create an episode to begin."}</p></div>}
     </div>
     {view==="overview"&&<div className="bottom-grid"><div className="info-card"><div className="info-icon"><Sparkles size={19}/></div><h3>One creative universe. Infinite possibilities.</h3><p>Manage series and episode drafts in Network Studio. Only approved website releases reach the public catalog.</p><button className="text-link" onClick={()=>setView("episodes")}>Explore catalog <ArrowRight size={16}/></button></div>
       <div className="info-card"><div className="info-icon"><GitBranch size={19}/></div><h3>Your foundation is connected.</h3><p>GitHub holds versioned migrations, Supabase holds production data, and approvals require authorization.</p><span className="small-tag"><span className="live-dot"/> Security baseline active</span></div></div>}
   </div>}
   {reviewing&&<ReviewDialog episode={reviewing} close={()=>setReviewing(null)} submitted={refresh}/>}
 </Shell>;
}

// Single React app: the public website and /admin share this Supabase auth session.
export default function App(){
 const [session,setSession]=useState<Session|null>(null);
 const [checking,setChecking]=useState(true);
 const [path,setPath]=useState(window.location.pathname);
 const navigate=useCallback((to:string)=>{
   if(window.location.pathname!==to) window.history.pushState({}, "", to);
   setPath(to);window.scrollTo({top:0,behavior:"instant"});
 },[]);
 useEffect(()=>{
   const pop=()=>setPath(window.location.pathname);
   window.addEventListener("popstate",pop);
   return()=>window.removeEventListener("popstate",pop);
 },[]);
 useEffect(()=>{
   if(!supabase){setChecking(false);return;}
   supabase.auth.getSession().then(({data})=>{setSession(data.session);setChecking(false)}).catch(()=>setChecking(false));
   const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,newSession)=>{
     setSession(newSession);
   });
   return()=>subscription.unsubscribe();
 },[]);
 const [isAdmin,setIsAdmin]=useState(false);
 useEffect(()=>{
   let cancelled=false;
   if(!session || !supabase){setIsAdmin(false);return;}
   supabase.from("admin_members").select("role").eq("user_id",session.user.id)
    .maybeSingle().then(({data,error})=>{if(!cancelled)setIsAdmin(Boolean(data&&!error));});
   return()=>{cancelled=true;};
 },[session]);
 if(checking) return <div className="boot-screen"><span className="boot-logo">T</span><p>INITIALIZING TUNNEL WALK</p></div>;
 const inAdmin=path==="/admin"||path.startsWith("/admin/");
 const onLogin=path==="/login";
 if(inAdmin){
   if(!configured)return <div className="config-page"><LockKeyhole size={30}/><h1>Backend connection required</h1><p>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in your deployment.</p></div>;
   if(!session) return <SignIn onAuthenticated={()=>{if(path!=="/admin/voices")navigate("/admin")}}/>;
   return <Dashboard session={session} onLogout={async()=>{await supabase?.auth.signOut();navigate("/");}}/>;
 }
 if(onLogin){
   if(!configured)return <div className="config-page"><LockKeyhole size={30}/><h1>Sign-in unavailable</h1><p>Backend connection has not been configured.</p><button className="secondary" onClick={()=>navigate("/")}>Back to website</button></div>;
   if(session) return <div className="login-page"><div className="login-card"><p className="eyebrow">WELCOME BACK</p><h1>You're signed in.</h1><p className="muted">{session.user.email}</p><div className="row-actions">{isAdmin&&<button className="primary" onClick={()=>navigate("/admin")}>Open Control Center <ArrowRight size={16}/></button>}<button className="secondary" onClick={()=>navigate("/")}>Go to website</button><button className="secondary" onClick={()=>void supabase?.auth.signOut()}>Sign out</button></div></div></div>;
   return <SignIn onAuthenticated={()=>navigate("/admin")}/>;
 }
 return <PublicSite path={path} navigate={navigate} signedIn={Boolean(session)} isAdmin={isAdmin} signOut={async()=>{await supabase?.auth.signOut();navigate("/");}}/>;
}
