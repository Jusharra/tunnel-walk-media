import {useEffect,useState} from "react";
import {supabase} from "./lib/supabase";
import type {Episode} from "./lib/supabase";

export function SocialKit({episode,url,live,scheduled,metadata}:{episode:Episode;url:string;live:boolean;scheduled?:boolean;metadata:string}){
 const [instagram,ig]=useState(false),[threads,th]=useState(false),[youtube,yt]=useState(false),[cross,setCross]=useState(false);
 useEffect(()=>{if(scheduled||live){ig(true);th(true);yt(true)}},[scheduled,live]);
 const pilot=episode.id==="b9f1e123-31db-443a-a6a7-e8101bd1aae3";
 const [name,rename]=useState(pilot?"The Late Bloom":"Tunnel Walk Originals");
 useEffect(()=>{let active=true;supabase?.rpc("network_studio").then(({data})=>{
  const group=data?.episodes?.find((e:{id:string})=>e.id===episode.id)?.parent;
  const series=data?.series?.find((s:{id:string})=>s.id===group)?.name;
  if(active&&series)rename(group==="29900e1d-1e29-4a78-bad0-6148068228d3"?"The Late Bloom":series);
 });return()=>{active=false}},[episode.id]);
 const hook=pilot?"Twelve hours on the warehouse floor. One shot at the Ironhawks.":episode.logline?.trim()||episode.title;
 const [editedCaption,setCaption]=useState<string|null>(null);
 const caption=editedCaption??(hook+"\n\n"+name+" · Episode "+episode.episode_number+" — "+episode.title+"\nWatch on Tunnel Walk Media.\n"+url+"\n\n#TunnelWalkMedia");
 const [post,setPost]=useState(hook.slice(0,235)+"\n\n"+(pilot?"Would you give a 29-year-old rookie a shot?":"What stood out to you in "+episode.title.slice(0,80)+"?")+"\n"+url);
 const [editedVideo,setVideo]=useState<string|null>(null);
 const video=editedVideo??metadata+"\n\nWatch on Tunnel Walk Media: "+url;
 const [notice,setNotice]=useState("");
 function draft(name:string,value:string,change:(s:string)=>void,href:string,max:number){
   return <div className="social-draft"><label>{name} · {Array.from(value).length} / {max}
    <textarea rows={5} value={value} onChange={e=>change(e.target.value)}/></label>
    <div className="pipeline-buttons"><button className="secondary" disabled={!value.trim()||Array.from(value).length>max}
     onClick={()=>navigator.clipboard.writeText(value).then(()=>setNotice(name+" copied."),()=>setNotice("Select and copy the draft manually."))}>Copy draft</button>
     {live&&<a className="secondary pipeline-link" href={href} target="_blank" rel="noreferrer">Open {name}</a>}</div></div>
 }
 return <section className="production-panel social-kit">
   <p className="eyebrow">04 / OPTIONAL SOCIAL CHANNELS</p><h2>Manual social drafts</h2>
   <p className="muted">Each draft uses this episode’s website link. Download edits before leaving this screen. Open each channel and post manually after the website premiere.</p>
   <div className="pipeline-buttons">{[["Website · Primary",true,()=>{}],["Instagram",instagram,()=>{ig(!instagram);setCross(false)}],["Threads",threads,()=>{th(!threads);setCross(false)}],["YouTube",youtube,()=>yt(!youtube)]].map(([name,on,toggle],i)=>
     <button key={String(name)} disabled={!i} className={on?"primary":"secondary"} aria-pressed={Boolean(on)} onClick={toggle as ()=>void}>{String(name)}</button>)}</div>
   {instagram&&threads&&<label className="pipeline-checkbox"><input type="checkbox" checked={cross} onChange={e=>setCross(e.target.checked)}/>Use Instagram’s Share to Threads option for this post if available.</label>}
   {cross&&<p>Verify the post on Threads before sharing again. Uncheck this option for a separate draft if Instagram can’t share it.</p>}
   {instagram&&threads&&!cross&&<p>Turn off Share to Threads in Instagram for this post to avoid duplicates.</p>}
   {instagram&&draft("Instagram",caption,setCaption,"https://www.instagram.com/",2200)}
   {threads&&!cross&&draft("Threads",post,setPost,"https://www.threads.com/",500)}
   {youtube&&draft("YouTube Studio",video,setVideo,"https://studio.youtube.com/",5500)}
   {(instagram||threads||youtube)&&<button className="secondary" onClick={()=>{
     const files=[instagram&&"INSTAGRAM"+(cross?" + THREADS":"")+"\n"+caption,threads&&!cross&&"THREADS\n"+post,youtube&&"YOUTUBE\n"+video].filter(Boolean);
     const href=URL.createObjectURL(new Blob([files.join("\n\n---\n\n")],{type:"text/plain;charset=utf-8"}));
     const a=document.createElement("a");a.href=href;a.download="episode-"+episode.episode_number+"-social.txt";a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);
   }}>Download selected drafts</button>}
   <p role="status">{notice}</p>
 </section>
}
