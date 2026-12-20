import { useEffect, useState } from "react";
import { ArrowRight, ChevronRight, Compass, Film, LockKeyhole, LogIn, Menu, Play, Radio, Shield, Trophy, X, Zap } from "lucide-react";
import { supabase } from "./lib/supabase";
import TunnelPortal from "./TunnelPortal";

type Props = {path:string;navigate:(path:string)=>void;signedIn:boolean;isAdmin:boolean;signOut:()=>void};
type PublicEpisode={id:string;title:string;episode_number:number;logline:string|null;published_at:string|null};
const destinations=[{name:"Football",slug:"football",status:"NOW BUILDING",mark:"01"},{name:"Basketball",slug:"basketball",status:"COMING SOON",mark:"02"},{name:"Motorsport",slug:"motorsport",status:"COMING SOON",mark:"03"},{name:"Combat Sports",slug:"combat",status:"COMING SOON",mark:"04"}];
export default function PublicSite({path,navigate,signedIn,isAdmin,signOut}:Props){
 const [menu,setMenu]=useState(false),[episodes,setEpisodes]=useState<PublicEpisode[]>([]);
 const [loading,setLoading]=useState(true);
 const [fanPick,setFanPick]=useState<string|null>(null);
 const isFootball=path.startsWith("/sports/football")||path.startsWith("/originals/the-late-bloom");
 useEffect(()=>{
   let valid=true;
   if(!supabase){setLoading(false);return;}
   supabase.from("episodes").select("id,title,episode_number,logline,published_at").eq("stage","published")
   .order("episode_number",{ascending:true}).then(({data})=>{if(valid){setEpisodes((data??[]) as PublicEpisode[]);setLoading(false);}});
   return()=>{valid=false;};
 },[]);
 const go=(to:string)=>{navigate(to);setMenu(false)};
 return <div className="public-app">
   <header className="public-nav"><button className="wordmark" onClick={()=>go("/")} aria-label="Tunnel Walk Media homepage"><span className="logo-glyph">T</span><span>TUNNEL <strong>WALK</strong><small>MEDIA</small></span></button>
     <nav className={menu?"public-links open":"public-links"} aria-label="Public navigation">
       <button className={path==="/sports"?"selected":""} onClick={()=>go("/sports")}>SPORTS</button>
       <button className={path.startsWith("/originals")?"selected":""} onClick={()=>go("/originals")}>ORIGINALS</button>
       <button onClick={()=>go("/episodes")}>EPISODES</button>
       <button onClick={()=>go("/about")}>THE NETWORK</button>
     </nav>
     <div className="public-nav-actions">{isAdmin&&<button className="admin-link" onClick={()=>go("/admin")}><Shield size={14}/> CONTROL CENTER</button>}{signedIn?<button className="nav-signin" onClick={signOut}>SIGN OUT</button>:<button className="nav-signin" onClick={()=>go("/login")}><LogIn size={15}/> SIGN IN</button>}<button className="mobile-public-menu" aria-label="Toggle navigation" onClick={()=>setMenu(!menu)}>{menu?<X size={23}/>:<Menu size={23}/>}</button></div>
   </header>
   {path==="/"||path==="/home"?<><section className="public-hero tw-arrival"><TunnelPortal/><div className="tw-arrival-hud" aria-hidden="true"><span>01 / ORIGINAL WORLD</span><span>ATHLETE SELECT // RB 34</span><span>FIELD ACCESS: OPEN</span></div><div className="hero-inner"><p className="public-kicker"><span className="dash"/> INDEPENDENT SPORTS STORY WORLDS · EST. 2026</p><h1>EVERY LEGEND<br/><span>STARTS</span> IN<br/>THE TUNNEL<span className="hero-period">.</span></h1><p>One tunnel. Infinite stories. Walk into a new kind of sports universe—original athletes, cinematic chapters, and a front-row seat to what happens next.</p><div className="hero-actions"><button className="public-primary" onClick={()=>go("/originals/the-late-bloom")}>ENTER THE LATE BLOOM <ArrowRight size={18}/></button><button className="public-ghost" onClick={()=>go("/sports")}>EXPLORE THE ARENAS <ChevronRight size={18}/></button></div></div><div className="hero-side-text">FROM THE LOCKER ROOM TO THE LEGEND</div><div className="hero-baseline"><span>EST. 2026</span><span>YOU ARE THE CROWD / THE STORY IS JUST BEGINNING</span><span>SCROLL TO ENTER ↓</span></div></section><div className="tw-live-strip" role="note"><span className="tw-live-indicator"/><strong>THE LATE BLOOM · EPISODE 01</strong><span>THE TRYOUT — PREMIERED ON YOUTUBE</span><button onClick={()=>go("/originals/the-late-bloom")}>ENTER THE STORY <ArrowRight size={16}/></button></div>
     <section className="public-section"><div className="public-section-heading"><div><span className="public-kicker">01 / THE ARENA</span><h2>PICK YOUR <em>WORLD.</em></h2></div><button className="text-link" onClick={()=>go("/sports")}>ALL SPORTS <ArrowRight size={16}/></button></div><div className="sport-grid tw-arena-grid">{destinations.map(d=><button key={d.slug} className={d.slug==="football"?"sport-tile featured":"sport-tile"} onClick={()=>go("/sports/"+d.slug)}><span className="sport-number">{d.mark}</span><span className="sport-tile-bottom"><span><small>{d.status}</small><strong>{d.name}</strong></span><ArrowRight size={22}/></span></button>)}</div></section>
     <section className="feature-original"><div className="feature-label"><span className="public-kicker">02 / ORIGINAL SERIES</span><h2>EVERY LEGEND<br/>STARTS <em>SOMEWHERE.</em></h2><p>At 29, Marcus Reed has one shot to prove he belongs. The odds are against him. The world is watching.</p><button className="public-primary" onClick={()=>go("/originals/the-late-bloom")}>DISCOVER THE LATE BLOOM <ArrowRight size={17}/></button></div><div className="feature-art"><div className="feature-art-inner"><span>THE<br/>LATE<br/><em>BLOOM</em></span><small>AN ORIGINAL FOOTBALL UNIVERSE</small></div></div></section>
     <section className="public-bottom"><span>THE GAME IS JUST THE BEGINNING.</span><h2>YOUR SEAT IS WAITING.</h2><button className="public-ghost" onClick={()=>go("/originals")}>EXPLORE ORIGINALS <ArrowRight size={16}/></button></section></>:
    <main className="interior-public"><span className="public-kicker">TUNNEL WALK MEDIA / {path.replaceAll("/"," ").trim().toUpperCase()||"NETWORK"}</span>
    {path==="/sports"?<><h1>EVERY SPORT.<br/><em>ANOTHER WORLD.</em></h1><p>Choose your arena. Original universes emerge here, one story at a time.</p><div className="sport-grid">{destinations.map(d=><button key={d.slug} className="sport-tile" onClick={()=>go("/sports/"+d.slug)}><span className="sport-number">{d.mark}</span><span className="sport-tile-bottom"><span><small>{d.status}</small><strong>{d.name}</strong></span><ArrowRight size={20}/></span></button>)}</div></>:
    isFootball?<><h1>THE LATE<br/><em>BLOOM.</em></h1><p>A 29-year-old rookie. The league's worst team. One last opportunity to rewrite the narrative.</p><div className="pub-feature-box"><div className="badge badge-muted">ORIGINAL UNIVERSE · IN DEVELOPMENT</div><h2>BAY CITY IRONHAWKS</h2><p>Explore the story of Marcus “Late Bloom” Reed when the first approved episode arrives.</p><button className="public-ghost" onClick={()=>go("/episodes")}>EPISODE LIBRARY <ArrowRight size={18}/></button></div></>:
    path==="/episodes"?<><h1>THE EPISODE<br/><em>ARCHIVE.</em></h1><p>Only approved, published episodes appear here. Our first series is currently in production.</p>{loading?<p>Checking the archive…</p>:episodes.length? <div className="public-episode-grid">{episodes.map(ep=><article className="published-episode" key={ep.id}><span>EP {String(ep.episode_number).padStart(2,"0")}</span><h2>{ep.title}</h2><p>{ep.logline}</p></article>)}</div>:<div className="pub-feature-box"><Film size={31}/><h2>THE FIRST DROP IS COMING.</h2><p>No episodes have been published yet. When your production team approves one for release, it will appear here.</p></div>}</>:
    path==="/originals"?<><h1>ORIGINALS.<br/><em>NO LIMITS.</em></h1><p>New fictional athletes, leagues, characters, and moments beyond the scoreboard.</p><div className="pub-feature-box"><span className="public-kicker">SEASON ONE</span><h2>THE LATE BLOOM</h2><p>Start with football's most unlikely comeback story.</p><button className="public-primary" onClick={()=>go("/originals/the-late-bloom")}>VIEW THE SERIES <ArrowRight size={16}/></button></div></>:
    path==="/about"?<><h1>MORE THAN<br/><em>THE GAME.</em></h1><p>We're building an independent home for original, multi-sport storytelling and next-generation fan experiences.</p><div className="pub-feature-box"><Trophy size={30}/><h2>EVERY SPORT. EVERY STORY.</h2><p>Football comes first. New universes and interactive experiences follow.</p></div></>:
    <><h1>OFF THE<br/><em>PLAYBOOK.</em></h1><p>This part of the network isn't available yet.</p><button className="public-primary" onClick={()=>go("/")}>BACK TO HOME <ArrowRight size={16}/></button></>}
    </main>}
   <footer className="public-footer"><div className="footer-wordmark">TUNNEL <strong>WALK</strong><span> MEDIA</span></div><div className="footer-routes"><button onClick={()=>go("/")}>HOME</button><button onClick={()=>go("/sports")}>SPORTS</button><button onClick={()=>go("/originals")}>ORIGINALS</button><button onClick={()=>go("/episodes")}>EPISODES</button><button onClick={()=>go("/login")}>LOGIN</button></div><div className="footer-fine">© 2026 TUNNEL WALK MEDIA · FICTIONAL ORIGINAL SPORTS UNIVERSES</div></footer>
 </div>;
}
