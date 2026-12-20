import {useEffect} from "react";
import {supabase} from "./lib/supabase";
import { useState } from "react";
import { ArrowRight, Play } from "lucide-react";

type Release = {
  slug: string;
  series: string;
  label: string;
  title: string;
  summary: string;
  video: string;
  storagePath?: string;
  poster: string;
  portrait: boolean;
  episodeNumber?: number;
};

// Only list material cleared for public website distribution.
export const releases: Release[] = [{
  slug: "the-tryout",
  series: "The Late Bloom",
  label: "S01 · E01",
  episodeNumber: 1,
  title: "The Tryout",
  summary: "A warehouse shift ends. The tryout begins. At 29, Marcus Reed has one chance to earn a spot with the Bay City Ironhawks.",
  video: "/media/the-tryout.mp4",
  poster: "/ironhawks.webp",
  portrait: true
}];

export function ReleaseCard({item,watch}:{item:Release;watch:()=>void}){
  return <article className="release-card">
    <img src={item.poster} alt=""/>
    <div>
      <span className="public-kicker">{item.series} · {item.label}</span>
      <h2>{item.title}</h2>
      <p>{item.summary}</p>
      <button className="public-primary" onClick={watch}><Play size={16} fill="currentColor"/> WATCH NOW</button>
    </div>
  </article>;
}

export function Screening({item,back,start}:{item:Release;back:()=>void;start:boolean}){
  const [failed,setFailed]=useState(false);
  const [url,setUrl]=useState(item.video);
  useEffect(()=>{
    let active=true;
    if(item.storagePath&&supabase){
      supabase.storage.from("production-private").createSignedUrl(item.storagePath,3600)
        .then(({data,error})=>{if(active){if(error)setFailed(true);else setUrl(data.signedUrl)}});
    }
    return ()=>{active=false};
  },[item.storagePath]);
  return <main className="screening" style={{backgroundImage:"linear-gradient(90deg,#080b0ded,#080b0dc4), url("+item.poster+")"}}>
    <div className="screen-info">
      <span className="public-kicker">{item.series} · {item.label}</span>
      <h1>{item.title}</h1>
      <p>{item.summary}</p>
      <button className="public-ghost" onClick={back}>ALL EPISODES <ArrowRight size={16}/></button>
    </div>
    <div className={item.portrait?"screen-video vertical":"screen-video"}>
      <video controls playsInline autoPlay={start} preload="metadata" aria-label={item.title} src={url||undefined} onError={()=>setFailed(true)}/>
      {failed && <p role="alert">Playback failed. <button className="public-ghost" onClick={()=>window.location.reload()}>Retry playback</button></p>}
    </div>
  </main>;
}