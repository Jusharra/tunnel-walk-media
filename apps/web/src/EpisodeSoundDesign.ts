/** Original procedural SFX. All sounds are synthesized in the browser; no licensed samples or API. */
type Event={at:number;type:"impact"|"buzz"|"metal"|"foghorn"|"whistle"|"whoosh"|"click"|"static"|"beep";gain:number};
export const soundTimeline:Event[]=[
 {at:0.5,type:"metal",gain:.35}, {at:1.9,type:"foghorn",gain:.32},
 {at:6.0,type:"buzz",gain:.30}, {at:7.7,type:"beep",gain:.13},
 {at:12.2,type:"metal",gain:.37}, {at:20.8,type:"whistle",gain:.30},
 {at:23.5,type:"whoosh",gain:.19}, {at:28.5,type:"click",gain:.35},
 {at:29.4,type:"impact",gain:.34}, {at:31.1,type:"impact",gain:.55},
 {at:32.6,type:"whoosh",gain:.38}, {at:33.9,type:"impact",gain:.40},
 {at:39.7,type:"whoosh",gain:.15},{at:40.2,type:"click",gain:.40},
 {at:44.9,type:"static",gain:.26},{at:49.4,type:"click",gain:.26}
];
function noise(ctx:AudioContext,duration:number){
 const length=Math.max(1,Math.floor(ctx.sampleRate*duration));
 const buffer=ctx.createBuffer(1,length,ctx.sampleRate),data=buffer.getChannelData(0);
 for(let i=0;i<length;i++)data[i]=(Math.random()*2-1);
 return buffer;
}
function tone(ctx:AudioContext,dest:AudioNode,at:number,freq:number,duration:number,volume:number,shape:OscillatorType="sine",endFreq?:number){
 const o=ctx.createOscillator(),g=ctx.createGain();o.type=shape;o.frequency.setValueAtTime(freq,at);
 if(endFreq)o.frequency.exponentialRampToValueAtTime(Math.max(20,endFreq),at+duration);
 g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),at+.015);
 g.gain.exponentialRampToValueAtTime(.0001,at+duration);
 o.connect(g).connect(dest);o.start(at);o.stop(at+duration+.025);
}
function hiss(ctx:AudioContext,dest:AudioNode,at:number,duration:number,volume:number){
 const n=ctx.createBufferSource();n.buffer=noise(ctx,duration);const f=ctx.createBiquadFilter();f.type="highpass";f.frequency.value=450;
 const g=ctx.createGain();g.gain.setValueAtTime(.0001,at);g.gain.linearRampToValueAtTime(volume,at+.018);
 g.gain.exponentialRampToValueAtTime(.0001,at+duration);
 n.connect(f).connect(g).connect(dest);n.start(at);n.stop(at+duration);
}
export function scheduleSceneSounds(ctx:AudioContext,destination:AudioNode,origin:number){
 for(const e of soundTimeline){
  const t=origin+e.at,g=e.gain*.32;
  switch(e.type){
   case "metal":tone(ctx,destination,t,410,.32,g*.45,"triangle",95);hiss(ctx,destination,t,.18,g*.5);break;
   case "foghorn":tone(ctx,destination,t,95,.95,g*.5,"sawtooth",84);break;
   case "buzz":for(let k=0;k<3;k++)tone(ctx,destination,t+k*.13,135,.11,g*.4,"square");break;
   case "beep":for(let k=0;k<2;k++)tone(ctx,destination,t+k*.3,850,.1,g*.23);break;
   case "whistle":tone(ctx,destination,t,1700,.37,g*.48,"sine",2100);break;
   case "whoosh":hiss(ctx,destination,t,.43,g*.40);break;
   case "impact":tone(ctx,destination,t,145,.22,g*.55,"triangle",43);hiss(ctx,destination,t,.20,g*.5);break;
   case "click":tone(ctx,destination,t,960,.065,g*.3,"square",250);break;
   case "static":hiss(ctx,destination,t,.56,g*.65);break;
  }
 }
}
export type VoicePlacement={at:number;duration:number;who:string;speed:number};
export function scheduleVoiceAudio(ctx:AudioContext,destination:AudioNode,
 clips:Array<{at:number;buffer:AudioBuffer;who:string}>,origin:number):VoicePlacement[]{
 const ordered=[...clips].sort((a,b)=>a.at-b.at);
 const placed:VoicePlacement[]=[];
 let lastEnd=0;
 const compressor=ctx.createDynamicsCompressor();
 compressor.threshold.value=-21;compressor.knee.value=14;
 compressor.ratio.value=2.3;compressor.attack.value=.008;compressor.release.value=.16;
 compressor.connect(destination);
 for(let i=0;i<ordered.length;i++){
  const clip=ordered[i],next=ordered[i+1];
  // Preserve story order and short pauses; modest time compression minimizes overlap.
  const start=Math.max(clip.at,lastEnd+.22);
  const sceneBound=clip.at<12?12:clip.at<20?20:clip.at<28?28:clip.at<38?38:50;
  const nextBound=next?Math.max(start+.5,next.at-.20):sceneBound-.35;
  const available=Math.max(.7,Math.min(sceneBound-.2,nextBound)-start);
  const speed=Math.min(1.20,Math.max(.96,clip.buffer.duration/available));
  const duration=clip.buffer.duration/speed;
  // Never cut dialogue: flag scenes needing a script-level timing revision separately.
  const source=ctx.createBufferSource();source.buffer=clip.buffer;source.playbackRate.value=speed;
  const gain=ctx.createGain(),at=origin+start;
  const envelope=.025;
  const volume=clip.who.includes("Owner")?.85:1;
  gain.gain.setValueAtTime(.0001,at);
  gain.gain.linearRampToValueAtTime(volume,at+envelope);
  gain.gain.setValueAtTime(volume,at+Math.max(envelope,duration-.09));
  gain.gain.linearRampToValueAtTime(.0001,at+duration);
  if(clip.who.includes("Owner")){
   // Slight radio filtering without the harsh high-Q scratch of the original version.
   const hp=ctx.createBiquadFilter();hp.type="highpass";hp.frequency.value=210;
   const lp=ctx.createBiquadFilter();lp.type="lowpass";lp.frequency.value=4100;
   source.connect(hp).connect(lp).connect(gain).connect(compressor);
  }else source.connect(gain).connect(compressor);
  source.start(at);
  placed.push({at:start,duration,who:clip.who,speed});
  lastEnd=start+duration;
 }
 return placed;
}
