import {useEffect,useRef,useState} from "react";
import {Pause,Play,RotateCcw,Volume2,VolumeX} from "lucide-react";
import {calls,stadium,whistle,end} from "./stadium";
import "./fan.css";

// Layer filtered noise with a moving band of voices and a short referee whistle.
function crowd(){
 const audio=new AudioContext();
 const gain=audio.createGain();gain.gain.value=0;gain.connect(audio.destination);
 const samples=audio.createBuffer(1,audio.sampleRate*3,audio.sampleRate);
 const wave=samples.getChannelData(0);
 for(let i=0;i<wave.length;i++)wave[i]=Math.random()*2-1;
 for(const frequency of [370,780,1400]){
  const src=audio.createBufferSource();src.buffer=samples;src.loop=true;
  const filter=audio.createBiquadFilter();filter.type="bandpass";filter.frequency.value=frequency;filter.Q.value=2;
  const lfo=audio.createOscillator(),depth=audio.createGain();
  lfo.frequency.value=frequency/850;depth.gain.value=frequency*.14;
  lfo.connect(depth).connect(filter.frequency);lfo.start();
  src.connect(filter).connect(gain);src.start();
 }
 let signal=false;
 function level(t:number,enabled:boolean){
  const now=audio.currentTime;
  const loud=t>3.7&&t<5.9;
  gain.gain.setTargetAtTime(!enabled||t>=end?0:loud?.48:t>1?.19:.09,now,.08);
  if(t<whistle)signal=false;
  if(t>=whistle&&t<end&&!signal&&enabled){
   signal=true;
   const tone=audio.createOscillator(),env=audio.createGain();
   tone.frequency.value=2120;tone.frequency.linearRampToValueAtTime(2330,now+.16);
   env.gain.value=.035;env.gain.exponentialRampToValueAtTime(.0001,now+.34);
   tone.connect(env).connect(audio.destination);tone.start();tone.stop(now+.35);
  }
 }
 return {level,resume:()=>void audio.resume().catch(()=>{}),close:()=>void audio.close()};
}
const routes=["M4 28H16L27 14H47M40 7L47 14L40 21","M4 28Q16 28 20 14T46 6M39 1L46 6L39 13","M4 27L46 6M36 4L46 6L42 16"];
export default function FanGame(){
 const canvas=useRef<HTMLCanvasElement>(null);
 const sound=useRef<ReturnType<typeof crowd>|null>(null);
 const [pick,choose]=useState(-1),[time,setTime]=useState(0);
 const [muted,mute]=useState(false),[paused,pause]=useState(false);
 const [round,restart]=useState(0);
 const at=useRef(0),render=useRef<ReturnType<typeof stadium>|null>(null);
 const call=calls[pick],finished=time>=end,over=time>=whistle;
 const running=!!call&&!finished;
 const clock=call?Math.max(call.clock,8-Math.floor(Math.min(1,time/whistle)*(8-call.clock))):8;
 useEffect(()=>{
  render.current=stadium(canvas.current!);
  render.current(-1,0);
  if(location.hash==="#make-the-call")canvas.current?.closest("section")?.scrollIntoView();
  document.fonts.ready.then(()=>{if(at.current===0)render.current?.(-1,0)});
  const hidden=()=>{if(document.hidden&&at.current>0&&at.current<end)pause(true)};
  document.addEventListener("visibilitychange",hidden);
  return ()=>{document.removeEventListener("visibilitychange",hidden);sound.current?.close();sound.current=null};
 },[]);
 useEffect(()=>{
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  render.current?.(pick,at.current,reduced);
  if(pick<0||paused||at.current>=end){
   sound.current?.level(at.current,false);return;
  }
  let frame=0,last=performance.now(),stamp=-1;
  const animate=(now:number)=>{
   at.current=Math.min(end,at.current+Math.max(0,Math.min(80,now-last))/1000);last=now;
   const t=at.current;
   render.current?.(pick,t,reduced);
   if(Math.floor(t*20)!==stamp||t>=end){
    stamp=Math.floor(t*20);setTime(t);sound.current?.level(t,!muted);
   }
   if(t<end)frame=requestAnimationFrame(animate);
  };
  frame=requestAnimationFrame(animate);
  return ()=>cancelAnimationFrame(frame);
 },[pick,round,paused,muted]);
 function start(index:number){
  if(index>=0){
   const board=canvas.current?.closest(".game-board");
   if(board&&board.getBoundingClientRect().top<85)board.scrollIntoView({block:"start"});
   if(!muted){
    try{sound.current??=crowd();sound.current.resume()}catch{mute(true)}
   }
  }
  at.current=0;setTime(0);choose(index);restart(n=>n+1);pause(false);
 }
 function toggle(){
  if(muted){
   try{sound.current??=crowd();sound.current.resume()}catch{return}
  }
  mute(!muted);
 }
 const description=!call?"Pick a play for Marcus Reed.":over?call.detail:pick===0?"Reed lowers his shoulder and drives up the middle.":pick===1?"Reed cuts toward the sideline and outruns the pursuit.":time<2.28?"Reed sprints past the secondary.":"The pass is up. Reed leaps for it!";
 return <section id="make-the-call" className="fan-game" aria-label="You make the call">
  <div className="game-frame">
   <div className="game-title">
    <div><span className="public-kicker">03 / FAN EXPERIENCE</span><h2>YOU MAKE <em>THE CALL.</em></h2></div>
    <p>Fourth and one at the 12. Eight seconds left. Can Marcus Reed put Bay City ahead?</p>
   </div>
   <div className="game-board">
    <div className="game-score">
     <strong>IRONHAWKS <b>{over&&pick===2?23:17}</b></strong>
     <strong>VISITORS <b>21</b></strong>
     <span>Q4 &nbsp; 0:0{clock}</span><span>{over?call.down:"4th & 1"}</span>
     <button aria-label={muted?"Turn crowd sound on":"Mute crowd"} title={muted?"Turn crowd sound on":"Mute crowd"} onClick={toggle}>{muted?<VolumeX/>:<Volume2/>}</button>
    </div>
    <div className="game-scene">
     <canvas width="1296" height="614" ref={canvas} role="img" aria-label={"Marcus Reed, number 34. "+description}/>
     {running&&<button className="game-pause" aria-label={paused?"Resume play":"Pause play"} onClick={()=>pause(!paused)}>{paused?<Play/>:<Pause/>}</button>}
     {paused&&<strong className="game-banner">PAUSED</strong>}
     {over&&!paused&&<strong className="game-banner">{call.result} &nbsp; +{call.yards} YD</strong>}
     <div className="game-track" style={{width:time/end*100+"%"}}/>
    </div>
    <div className="game-caption" role="status">
      <b>{!call?"WHAT’S THE PLAY?":over?pick===2?"CROWD ERUPTS":"CROWD CHEERS":call.name}</b>
      <span>{description}</span>
    </div>
    {finished?<div className="game-reset">
     <button className="public-primary" onClick={()=>start(-1)}>TRY ANOTHER PLAY</button>
     <button className="public-ghost" onClick={()=>start(pick)}><RotateCcw size={16}/> REPLAY</button>
    </div>:<div className="game-calls">{calls.map((entry,i)=>
     <button key={entry.name} onClick={()=>start(i)} disabled={running} className={pick===i?"chosen":""}>
      <svg aria-hidden="true" viewBox="0 0 52 34"><path d={routes[i]}/><circle cx="4" cy={i===2?27:28} r="3"/></svg>
      <span>{entry.name}<small>{entry.prompt}</small></span>
     </button>)}</div>}
   </div>
  </div>
 </section>;
}
