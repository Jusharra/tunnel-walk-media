import { releases, ReleaseCard, Screening } from "./Releases";
import { useEffect, useState } from "react";
import { ArrowRight, ChevronRight, Compass, Film, LockKeyhole, LogIn, Menu, Play, Radio, Shield, Trophy, X, Zap } from "lucide-react";
import { supabase } from "./lib/supabase";
import "@fontsource/barlow-condensed/latin-900.css";

type Props = {path:string;navigate:(path:string)=>void;signedIn:boolean;isAdmin:boolean;signOut:()=>void};
type PublicEpisode={id:string;title:string;episode_number:number;logline:string|null;published_at:string|null};
const destinations=[{name:"Football",slug:"football",status:"NOW BUILDING",mark:"01"},{name:"Basketball",slug:"basketball",status:"COMING SOON",mark:"02"},{name:"Motorsport",slug:"motorsport",status:"COMING SOON",mark:"03"},{name:"Combat Sports",slug:"combat",status:"COMING SOON",mark:"04"}];
export default function PublicSite({path,navigate,signedIn,isAdmin,signOut}:Props){
 const [menu,setMenu]=useState(false),[episodes,setEpisodes]=useState<PublicEpisode[]>([]);
 const [loading,setLoading]=useState(true);
 const [fanPick,setFanPick]=useState<string|null>(null);
 const [playRequest,setPlayRequest]=useState("");
 const selected=releases.find(item=>path.replace(/\/$/,"")==="/watch/"+item.slug);
 const otherEpisodes=episodes.filter(ep=>!releases.some(r=>r.episodeNumber===ep.episode_number && ep.title.trim().toLowerCase()===r.title.toLowerCase()));
 const isFootball=path.startsWith("/sports/football")||path.startsWith("/originals/the-late-bloom");
 useEffect(()=>{
   let valid=true;
   if(!supabase){setLoading(false);return;}
   supabase.from("episodes").select("id,title,episode_number,logline,published_at").eq("stage","published")
   .order("episode_number",{ascending:true}).then(({data})=>{if(valid){setEpisodes((data??[]) as PublicEpisode[]);setLoading(false);}});
   return()=>{valid=false;};
 },[]);
 const go=(to:string)=>{navigate(to);setMenu(false)};
 const watch=(item=releases[0])=>{setPlayRequest(item.slug);go("/watch/"+item.slug)};
 useEffect(()=>{if(!selected)setPlayRequest("")},[selected]);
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
   {selected?<Screening key={selected.slug} item={selected} start={playRequest===selected.slug} back={()=>go("/episodes")}/>:path==="/"||path==="/home"?<><section className="cast-hero" aria-labelledby="arrival-title">
       <img className="cast-poster" src="/ironhawks.webp" alt="Marcus Reed in his number 34 jersey and Coach Della Price at the stadium entrance" fetchPriority="high"/>
       <div className="cast-intro">
         <p className="public-kicker">THE LATE BLOOM &nbsp; / &nbsp; SEASON 01</p>
         <h1 id="arrival-title">EVERY LEGEND<br/>STARTS IN<br/><span>THE TUNNEL.</span></h1>
         <p>At 29, Marcus Reed walks off a twelve-hour warehouse shift and into an open tryout. He has one shot to make Coach Price look twice.</p>
         <div className="hero-actions">
           <button className="public-primary" onClick={()=>watch()}><Play size={17} fill="currentColor"/> WATCH EPISODE 1</button>
           <button className="public-ghost" onClick={()=>go("/sports")}>ALL SPORTS <ChevronRight size={18}/></button>
         </div>
       </div>
     </section><div className="tw-live-strip" role="note"><span className="tw-live-indicator"/><strong>THE LATE BLOOM · EPISODE 01</strong><span>THE TRYOUT — NOW PLAYING</span><button onClick={()=>watch()}>WATCH NOW <ArrowRight size={16}/></button></div>
     <section className="public-section"><div className="public-section-heading"><div><span className="public-kicker">01 / THE ARENA</span><h2>PICK YOUR <em>WORLD.</em></h2></div><button className="text-link" onClick={()=>go("/sports")}>ALL SPORTS <ArrowRight size={16}/></button></div><div className="sport-grid tw-arena-grid">{destinations.map(d=><button key={d.slug} className={d.slug==="football"?"sport-tile featured":"sport-tile"} onClick={()=>go("/sports/"+d.slug)}><span className="sport-number">{d.mark}</span><span className="sport-tile-bottom"><span><small>{d.status}</small><strong>{d.name}</strong></span><ArrowRight size={22}/></span></button>)}</div></section>
     <section className="feature-original"><div className="feature-label"><span className="public-kicker">02 / ORIGINAL SERIES</span><h2>EVERY LEGEND<br/>STARTS <em>SOMEWHERE.</em></h2><p>At 29, Marcus Reed has one shot to prove he belongs. The odds are against him. The world is watching.</p><button className="public-primary" onClick={()=>go("/originals/the-late-bloom")}>DISCOVER THE LATE BLOOM <ArrowRight size={17}/></button></div><div className="feature-art"><div className="feature-art-inner"><span>THE<br/>LATE<br/><em>BLOOM</em></span><small>AN ORIGINAL FOOTBALL UNIVERSE</small></div></div></section>
     <section className="tw-fan-zone" aria-label="The Late Bloom interactive fan challenge">
 <div className="tw-fan-copy"><span className="public-kicker">03 / FAN EXPERIENCE · INTERACTIVE DEMO</span><h2>YOU MAKE<br/><em>THE CALL.</em></h2>
 <p>Fourth and one. Marcus has one shot to prove he belongs. Call the play and reveal what might happen next.</p>
 <span className="tw-demo-note">STORY MODE PREVIEW · LOCAL ONLY · NO VOTES RECORDED</span></div>
 <div className="tw-play-call"><div className="tw-scoreboard"><span>IRONHAWKS 00</span><span>4TH & 01</span><span>00:08</span></div>
 <div className="tw-field-lines" aria-hidden="true"><span>10</span><span>20</span><span>30</span><span>40</span></div>
 <strong className="tw-call-label">WHAT'S THE PLAY?</strong>
 <div className="tw-play-buttons">{["CUT INSIDE","BREAK OUTSIDE","GO DEEP"].map(p=>
  <button key={p} className={fanPick===p?"active":""} onClick={()=>setFanPick(p)} aria-pressed={fanPick===p}>{p}<ArrowRight size={15}/></button>)}</div>
 <div className="tw-call-result" role="status">{fanPick==="CUT INSIDE"?"THE LINE COLLAPSES. MARCUS FIGHTS FOR EVERY INCH.":fanPick==="BREAK OUTSIDE"?"OPEN FIELD. ONE CUT. EVERYTHING CHANGES.":fanPick==="GO DEEP"?"A RISKY CALL. THE CROWD HOLDS ITS BREATH.":"SELECT A PLAY TO REVEAL YOUR SCENARIO."}</div></div>
 </section>
     <section className="public-bottom"><span>THE GAME IS JUST THE BEGINNING.</span><h2>YOUR SEAT IS WAITING.</h2><button className="public-ghost" onClick={()=>go("/originals")}>EXPLORE ORIGINALS <ArrowRight size={16}/></button></section></>:
    <main className="interior-public"><span className="public-kicker">TUNNEL WALK MEDIA / {path.replaceAll("/"," ").trim().toUpperCase()||"NETWORK"}</span>
    {path==="/sports"?<><h1>EVERY SPORT.<br/><em>ANOTHER WORLD.</em></h1><p>Choose your arena. Original universes emerge here, one story at a time.</p><div className="sport-grid">{destinations.map(d=><button key={d.slug} className="sport-tile" onClick={()=>go("/sports/"+d.slug)}><span className="sport-number">{d.mark}</span><span className="sport-tile-bottom"><span><small>{d.status}</small><strong>{d.name}</strong></span><ArrowRight size={20}/></span></button>)}</div></>:
    isFootball?<><h1>THE LATE<br/><em>BLOOM.</em></h1><p>Twenty-nine. Twelve-hour warehouse shifts. One tryout that could change everything. Marcus Reed is the oldest rookie nobody believes in.</p>
 <div className="tw-series-hud"><span>SEASON 01 / FOOTBALL</span><span>MARCUS REED · RB #34</span><span>THE BAY CITY IRONHAWKS</span></div>
 <div className="pub-feature-box tw-episode-feature"><div className="tw-episode-number">01</div><div><span className="public-kicker">EPISODE 01 · PREMIERE</span><h2>THE TRYOUT</h2>
 <p>Marcus walks into an open tryout on almost no sleep. The prospects laugh. Coach Price isn't impressed. Then he finds daylight.</p>
 <div className="hero-actions"><button className="public-primary" onClick={()=>watch()}><Play size={17} fill="currentColor"/> WATCH EPISODE 1</button><button className="public-ghost" onClick={()=>go("/episodes")}>ALL EPISODES <ArrowRight size={16}/></button></div>
 </div></div>
 <section className="tw-cast-showcase"><span className="public-kicker">MEET THE WORLD</span><div className="tw-cast-grid">
 <article className="tw-cast-card"><span>PLAYER / 034</span><strong>MARCUS<br/>REED</strong><small>THE LATE BLOOM · RUNNING BACK</small></article>
 <article className="tw-cast-card"><span>COACH / 001</span><strong>DELLA<br/>PRICE</strong><small>THE ONE WHO SEES EVERYTHING</small></article>
 <article className="tw-cast-card"><span>THE TEAM / 001</span><strong>IRON<br/>HAWKS</strong><small>BAY CITY · NOTHING GIVEN</small></article>
 </div></section></>:
    path==="/episodes"||path==="/episodes/"?<><h1>EPISODES<em>.</em></h1>
      {releases.map(item=><ReleaseCard key={item.slug} item={item} watch={()=>watch(item)}/>)}
      {loading?<p>Checking for other episodes…</p>:otherEpisodes.length>0&&<div className="public-episode-grid">{otherEpisodes.map(ep=><article className="published-episode" key={ep.id}><span>EP {String(ep.episode_number).padStart(2,"0")}</span><h2>{ep.title}</h2><p>{ep.logline}</p></article>)}</div>}</>:
    path==="/originals"?<><h1>ORIGINALS.<br/><em>NO LIMITS.</em></h1><p>New fictional athletes, leagues, characters, and moments beyond the scoreboard.</p><div className="pub-feature-box"><span className="public-kicker">SEASON ONE</span><h2>THE LATE BLOOM</h2><p>Start with football's most unlikely comeback story.</p><button className="public-primary" onClick={()=>go("/originals/the-late-bloom")}>VIEW THE SERIES <ArrowRight size={16}/></button></div></>:
    path==="/about"?<><h1>MORE THAN<br/><em>THE GAME.</em></h1><p>We're building an independent home for original, multi-sport storytelling and next-generation fan experiences.</p><div className="pub-feature-box"><Trophy size={30}/><h2>EVERY SPORT. EVERY STORY.</h2><p>Football comes first. New universes and interactive experiences follow.</p></div></>:
    <><h1>OFF THE<br/><em>PLAYBOOK.</em></h1><p>This part of the network isn't available yet.</p><button className="public-primary" onClick={()=>go("/")}>BACK TO HOME <ArrowRight size={16}/></button></>}
    </main>}
   <footer className="public-footer"><div className="footer-wordmark">TUNNEL <strong>WALK</strong><span> MEDIA</span></div><div className="footer-routes"><button onClick={()=>go("/")}>HOME</button><button onClick={()=>go("/sports")}>SPORTS</button><button onClick={()=>go("/originals")}>ORIGINALS</button><button onClick={()=>go("/episodes")}>EPISODES</button><button onClick={()=>go("/login")}>LOGIN</button></div><div className="footer-fine">© 2026 TUNNEL WALK MEDIA · FICTIONAL ORIGINAL SPORTS UNIVERSES</div></footer>
 </div>;
}
