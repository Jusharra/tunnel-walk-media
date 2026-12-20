import type {Directory} from "./Network";
import FanGame from "./FanGame";
import Cast from "./Cast";
import { releases, ReleaseCard, Screening } from "./Releases";
import { useEffect, useState } from "react";
import { ArrowRight, ChevronRight, Compass, Film, LockKeyhole, LogIn, Menu, Play, Radio, Shield, Trophy, X, Zap } from "lucide-react";
import { supabase } from "./lib/supabase";
import "@fontsource/barlow-condensed/latin-900.css";

type Props = {path:string;navigate:(path:string)=>void;signedIn:boolean;isAdmin:boolean;signOut:()=>void};
type PublicEpisode={id:string;title:string;episode_number:number;logline:string|null;video_path:string};
const fallback=[{name:"Football",slug:"football",status:"NOW BUILDING",mark:"01"},{name:"Basketball",slug:"basketball",status:"COMING SOON",mark:"02"},{name:"Motorsport",slug:"motorsport",status:"COMING SOON",mark:"03"},{name:"Combat Sports",slug:"combat",status:"COMING SOON",mark:"04"}];
export default function PublicSite({path,navigate,signedIn,isAdmin,signOut}:Props){
 const [menu,setMenu]=useState(false),[episodes,setEpisodes]=useState<PublicEpisode[]>([]);
 const [loading,setLoading]=useState(true);
 const [playRequest,setPlayRequest]=useState("");
 const [directory,setDirectory]=useState<Directory>({home:{},sports:[],shows:[]});
 const {home,shows}=directory;
 const sports=directory.sports.map(s=>({slug:s.slug,name:s.name,status:s.status==="active"?"ACTIVE":"COMING SOON"}));
 const destinations=[...sports,...fallback.filter(x=>!sports.some(s=>s.slug===x.slug))].map((d,i)=>({...d,mark:String(i+1).padStart(2,"0")}));
 const catalog=[...episodes.map(ep=>{
   const show=shows.find(x=>x.episodes?.includes(ep.id));
   return {slug:ep.id,series:show?.title||"Tunnel Walk Originals",title:ep.title,episodeNumber:ep.episode_number,
    summary:ep.logline??"",label:"EP "+ep.episode_number,poster:show?.poster||(show?.slug==="the-late-bloom"?"/ironhawks.webp":"/arena.svg"),portrait:true,
    video:"",storagePath:ep.video_path};
 }),...releases];
 const featured=catalog.find(item=>item.slug===home.featured)??catalog[0];
 const launch=featured.slug==="the-tryout";
 const featureSlug=shows.find(s=>s.episodes?.includes(featured.slug))?.slug??"the-late-bloom";
 const showList=[{slug:"the-late-bloom",title:"The Late Bloom",sport:"football",episodes:shows.find(x=>x.slug==="the-late-bloom")?.episodes??[]},...shows.filter(x=>x.slug!=="the-late-bloom")];
 const sport=destinations.find(d=>path==="/sports/"+d.slug);
 const show=showList.find(x=>path==="/originals/"+x.slug);
 const linked=showList.filter(x=>x.sport===sport?.slug);
 const showLinks=(items:typeof showList)=>items.map(item=><div key={item.slug} className="pub-feature-box"><span className="public-kicker">{item.sport.toUpperCase()}</span><h2>{item.title.toUpperCase()}</h2><button className="public-primary" onClick={()=>go("/originals/"+item.slug)}>VIEW SERIES <ArrowRight size={16}/></button></div>);
 const selected=catalog.find(item=>path.replace(/\/$/,"")==="/watch/"+item.slug);
 const isFootball=path==="/sports/football"||path==="/originals/the-late-bloom";
 useEffect(()=>{
   let valid=true;
   if(!supabase){setLoading(false);return;}
   Promise.all([supabase.rpc("website_catalog"),supabase.rpc("network_directory")]).then(([episodes,network])=>{
    if(valid){if(network.data)setDirectory(network.data);setEpisodes(episodes.data??[]);setLoading(false)}
   });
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
   {loading&&!selected&&path.startsWith("/watch/")?<main className="interior-public">Loading episode…</main>:selected?<Screening key={selected.slug} item={selected} start={playRequest===selected.slug} back={()=>go("/episodes")}/>:path==="/"||path==="/home"?<><section className="cast-hero" aria-labelledby="arrival-title">
       <img className="cast-poster" src={home.poster||featured.poster} alt={home.star||featured.series} onError={e=>{e.currentTarget.onerror=null;if(!e.currentTarget.src.endsWith("/arena.svg"))e.currentTarget.src="/arena.svg"}} fetchPriority="high"/>
       <div className="cast-intro">
         <p className="public-kicker">{featured.series.toUpperCase()} &nbsp; / &nbsp; {home.star?.toUpperCase()||("EP "+featured.episodeNumber)}</p>
         {home.headline?<h1 id="arrival-title" className="network-headline">{home.headline}</h1>:<h1 id="arrival-title">EVERY LEGEND<br/>STARTS IN<br/><span>THE TUNNEL.</span></h1>}
         <p>{home.intro||(launch?"At 29, Marcus Reed walks off a twelve-hour warehouse shift and into an open tryout. He has one shot to make Coach Price look twice.":featured.summary)}</p>
         <div className="hero-actions">
           <button className="public-primary" onClick={()=>watch(featured)}><Play size={17} fill="currentColor"/> WATCH EPISODE {featured.episodeNumber}</button>
           <button className="public-ghost" onClick={()=>go("/sports")}>ALL SPORTS <ChevronRight size={18}/></button>
         </div>
       </div>
     </section><div className="tw-live-strip" role="note"><span className="tw-live-indicator"/><strong>{featured.series.toUpperCase()} · EPISODE {featured.episodeNumber}</strong><span>{featured.title.toUpperCase()} — NOW PLAYING</span><button onClick={()=>watch(featured)}>WATCH NOW <ArrowRight size={16}/></button></div>
     <section className="public-section"><div className="public-section-heading"><div><span className="public-kicker">01 / THE ARENA</span><h2>PICK YOUR <em>WORLD.</em></h2></div><button className="text-link" onClick={()=>go("/sports")}>ALL SPORTS <ArrowRight size={16}/></button></div><div className="sport-grid tw-arena-grid">{destinations.map(d=><button key={d.slug} className={d.slug==="football"?"sport-tile featured":"sport-tile"} onClick={()=>go("/sports/"+d.slug)}><span className="sport-number">{d.mark}</span><span className="sport-tile-bottom"><span><small>{d.status}</small><strong>{d.name}</strong></span><ArrowRight size={22}/></span></button>)}</div></section>
     <section className="feature-original"><div className="feature-label"><span className="public-kicker">02 / ORIGINAL SERIES</span><h2>EVERY LEGEND<br/>STARTS <em>SOMEWHERE.</em></h2><p>{featured.summary}</p><button className="public-primary" onClick={()=>go("/originals/"+featureSlug)}>DISCOVER {featured.series.toUpperCase()} <ArrowRight size={17}/></button></div><div className="feature-art"><div className="feature-art-inner">{featureSlug==="the-late-bloom"?<span>THE<br/>LATE<br/><em>BLOOM</em></span>:<span style={{fontSize:"clamp(38px,5vw,84px)"}}>{featured.series.toUpperCase()}</span>}<small>A TUNNEL WALK ORIGINAL</small></div></div></section>
     {home.game!=="off"&&<FanGame/>}
     <section className="public-bottom"><span>THE GAME IS JUST THE BEGINNING.</span><h2>YOUR SEAT IS WAITING.</h2><button className="public-ghost" onClick={()=>go("/originals")}>EXPLORE ORIGINALS <ArrowRight size={16}/></button></section></>:
    <main className="interior-public"><span className="public-kicker">TUNNEL WALK MEDIA / {path.replaceAll("/"," ").trim().toUpperCase()||"NETWORK"}</span>
    {path==="/sports"?<><h1>EVERY SPORT.<br/><em>ANOTHER WORLD.</em></h1><p>Choose your arena. Original universes emerge here, one story at a time.</p><div className="sport-grid">{destinations.map(d=><button key={d.slug} className="sport-tile" onClick={()=>go("/sports/"+d.slug)}><span className="sport-number">{d.mark}</span><span className="sport-tile-bottom"><span><small>{d.status}</small><strong>{d.name}</strong></span><ArrowRight size={20}/></span></button>)}</div></>:
    isFootball?<><h1>THE LATE<br/><em>BLOOM.</em></h1><p>Twenty-nine. Twelve-hour warehouse shifts. One tryout that could change everything. Marcus Reed is the oldest rookie nobody believes in.</p>
 <div className="tw-series-hud"><span>SEASON 01 / FOOTBALL</span><span>MARCUS REED · RB #34</span><span>THE BAY CITY IRONHAWKS</span></div>
 <div className="pub-feature-box tw-episode-feature"><div className="tw-episode-number">01</div><div><span className="public-kicker">EPISODE 01 · PREMIERE</span><h2>THE TRYOUT</h2>
 <p>Marcus walks into an open tryout on almost no sleep. The prospects laugh. Coach Price isn't impressed. Then he finds daylight.</p>
 <div className="hero-actions"><button className="public-primary" onClick={()=>watch()}><Play size={17} fill="currentColor"/> WATCH EPISODE 1</button><button className="public-ghost" onClick={()=>go("/episodes")}>ALL EPISODES <ArrowRight size={16}/></button></div>
 </div></div>
 <Cast/>
 {catalog.filter(item=>showList[0].episodes.includes(item.slug)).map(item=><ReleaseCard key={item.slug} item={item} watch={()=>watch(item)}/>)}
 {sport&&showLinks(linked.filter(x=>x.slug!=="the-late-bloom"))}</>:
 sport?<><h1>{sport.name.toUpperCase()}</h1>{linked.length?showLinks(linked):<p>Coming soon. Explore our other sports while this arena takes shape.</p>}<button className="public-ghost" onClick={()=>go("/sports")}>ALL SPORTS</button></>:
 show?<><h1>{show.title.toUpperCase()}</h1>{catalog.filter(item=>show.episodes.includes(item.slug)).map(item=><ReleaseCard key={item.slug} item={item} watch={()=>watch(item)}/>)}</>:

    path==="/episodes"||path==="/episodes/"?<><h1>EPISODES<em>.</em></h1>
      {catalog.map(item=><ReleaseCard key={item.slug} item={item} watch={()=>watch(item)}/>)}
      {loading?<p>Checking for other episodes…</p>:null}</>:
    path==="/originals"?<><h1>ORIGINALS.<br/><em>NO LIMITS.</em></h1><p>New fictional athletes, leagues, characters, and moments beyond the scoreboard.</p>{showLinks(showList)}</>:
    path==="/about"?<><h1>MORE THAN<br/><em>THE GAME.</em></h1><p>We're building an independent home for original, multi-sport storytelling and next-generation fan experiences.</p><div className="pub-feature-box"><Trophy size={30}/><h2>EVERY SPORT. EVERY STORY.</h2><p>Football comes first. New universes and interactive experiences follow.</p></div></>:
    <><h1>OFF THE<br/><em>PLAYBOOK.</em></h1><p>This part of the network isn't available yet.</p><button className="public-primary" onClick={()=>go("/")}>BACK TO HOME <ArrowRight size={16}/></button></>}
    </main>}
   <footer className="public-footer"><div className="footer-wordmark">TUNNEL <strong>WALK</strong><span> MEDIA</span></div><div className="footer-routes"><button onClick={()=>go("/")}>HOME</button><button onClick={()=>go("/sports")}>SPORTS</button><button onClick={()=>go("/originals")}>ORIGINALS</button><button onClick={()=>go("/episodes")}>EPISODES</button><button onClick={()=>go("/login")}>LOGIN</button></div><div className="footer-fine">© 2026 TUNNEL WALK MEDIA · FICTIONAL ORIGINAL SPORTS UNIVERSES</div></footer>
 </div>;
}
