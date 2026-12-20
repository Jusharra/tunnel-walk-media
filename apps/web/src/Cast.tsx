import {useState} from "react";
import {RotateCw, Shield} from "lucide-react";

const cast=[
 {first:"Marcus",last:"Reed",role:"Running back",tag:"RB 34",stat:"29 years old",title:"The late bloomer",
  story:"After twelve hours on the warehouse floor, Marcus heads straight to an open tryout. He’s older than the other prospects. One cut could change what they see.",
  detail:"Look for the orange and black bracelet on his right wrist."},
 {first:"Della",last:"Price",role:"Head coach",tag:"HC",stat:"15+ years coaching",title:"The standard",
  story:"Coach Price has spent more than fifteen years on the sidelines. She watches the small things, especially what a player does after a mistake.",
  detail:"Talent opens the door. Discipline keeps you in the game."},
 {first:"Bay City",last:"Ironhawks",role:"Football club",tag:"BC",stat:"Bay City",title:"The open tryout",
  story:"The Ironhawks have opened their field to hopefuls. Under Della Price, every prospect has to earn a place, including a warehouse worker with the number 34.",
  detail:"Watch The Tryout to see Marcus take his first shot."}
];
function Card({item,index}:{item:typeof cast[number];index:number}){
 const [back,flip]=useState(false);
 return <button className="foil" type="button" aria-pressed={back} onClick={()=>flip(!back)}>
   <span className="foil-turn">
    <span className="foil-face" aria-hidden={back}>
     <span className="foil-top">TWM &nbsp; / &nbsp; 00{index+1}<b>{item.tag}</b></span>
     {index===2&&<><Shield className="club-badge" strokeWidth={1}/><span className="club-mark">BC</span></>}
     <span className="foil-name">{item.first}<br/>{item.last}</span>
     <span className="foil-foot">{item.role}<span>Flip <RotateCw size={14}/></span></span>
    </span>
    <span className="foil-face foil-back" aria-hidden={!back}>
     <span className="foil-top">{item.first} {item.last}<b>00{index+1}</b></span>
     <span className="foil-bio"><strong>{item.title}</strong><b>{item.stat}</b>{item.story}<i>{item.detail}</i></span>
     <span className="foil-foot">The Late Bloom<span>Front <RotateCw size={14}/></span></span>
    </span>
   </span>
 </button>;
}
export default function Cast(){
 return <section className="tw-cast-showcase"><span className="public-kicker">MEET THE WORLD &nbsp; / &nbsp; SERIES 01</span>
 <div className="tw-cast-grid">{cast.map((item,index)=><Card key={item.last} item={item} index={index}/>)}</div></section>
}