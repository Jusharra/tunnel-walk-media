import {CLIPBOARD_SHOT,MARCUS_ART,createClipboardScene,glow,line,paintLockerRoom,polygon} from "./ClipboardWebtoon";
import type {ClipboardDirection} from "./ClipboardWebtoon";
import {makeMarcusPose,smooth} from "./MarcusPose";

export const TRE_ART="881dd658-e13e-4eb2-85fa-36be4e585dff";
export const DELLA_ART="011055f1-a4ad-4c56-a661-0ca22befb1ce";
export const SCENE_ONE="c186f77c-628a-45ea-b200-040c1df6dbef";
const shots=[
 {id:"5ee0a062-ed23-4df6-84a3-c211132ee1bc",beat:"arrival",seconds:4,cast:[]},
 {id:SCENE_ONE,beat:"locker_banter",seconds:8,cast:[TRE_ART,MARCUS_ART]},
 {id:"7586c8f4-fc5a-4b92-aeef-fa00499fd0ea",beat:"wrist_tape",seconds:8,cast:[MARCUS_ART,TRE_ART]},
 {id:"109ad8eb-c0d5-42dd-8bd3-15d8a26bc424",beat:"front_office",seconds:11,cast:[DELLA_ART,MARCUS_ART]},
 {id:CLIPBOARD_SHOT,beat:"clipboard",seconds:11,cast:[MARCUS_ART]},
 {id:"42bbb459-36ee-487a-81e4-6707fcbadce6",beat:"cliffhanger",seconds:8,cast:[DELLA_ART,TRE_ART]},
] as const;
export type WebtoonShot=(typeof shots)[number];
export type WebtoonDirection=Omit<ClipboardDirection,"beat">&{beat:WebtoonShot["beat"]};
export function webtoonShot(id:string){return shots.find(shot=>shot.id===id)}
type Pose=ReturnType<typeof makeMarcusPose>;
type Context=CanvasRenderingContext2D;

function grade(ctx:Context){
 const fade=ctx.createRadialGradient(270,449,247,270,510,641);
 fade.addColorStop(0,"transparent");fade.addColorStop(1,"#060910cd");
 ctx.fillStyle=fade;ctx.fillRect(0,0,540,960);
}
function caption(ctx:Context,text:string,y:number,opacity:number,size=44){
 if(opacity<=0)return;
 ctx.save();ctx.globalAlpha=opacity;ctx.font="italic 900 "+size+"px Arial, sans-serif";
 ctx.strokeStyle="#111820";ctx.lineWidth=8;ctx.lineJoin="round";ctx.fillStyle="#f9e4b8";
 ctx.strokeText(text,30,y);ctx.fillText(text,30,y);ctx.restore();
}
function pose(ctx:Context,art:Pose,x:number,y:number,scale:number,look:number,gather:number,release:number,tilt=0){
 const frame=art.draw({look,gather,release,blink:0});
 ctx.save();ctx.translate(x,y);ctx.rotate(tilt);
 ctx.shadowColor="#060912c2";ctx.shadowBlur=16;ctx.shadowOffsetX=-7;
 ctx.drawImage(frame,-art.margin*scale,-art.margin*scale,art.width*scale,art.height*scale);
 ctx.restore();
}
function box(ctx:Context,x:number,y:number,scale:number){
 ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
 polygon(ctx,"#201a19",[-32,24,260,16,287,125,-42,132]);
 polygon(ctx,"#7a5134",[-26,22,78,-38,284,-21,230,25]);
 polygon(ctx,"#4f392c",[230,25,284,-21,280,81,228,127]);
 polygon(ctx,"#aa7952",[-26,22,230,25,228,127,-30,123]);
 polygon(ctx,"#c39768",[77,-39,111,-36,70,25,28,24]);
 line(ctx,"#3f2b24",4,[-26,22,230,25,284,-21]);
 line(ctx,"#3f2b24",3,[230,25,228,127,-30,123]);
 ctx.fillStyle="#a49980";ctx.fillRect(79,53,122,49);ctx.fillStyle="#302622";ctx.font="bold 19px Arial";
 ctx.fillText("LOCKER 34",91,84);ctx.restore();
}
function ball(ctx:Context,x:number,y:number,r:number,spin:number){
 ctx.save();ctx.translate(x,y);ctx.rotate(spin);
 const leather=ctx.createLinearGradient(0,-r,0,r);
 leather.addColorStop(0,"#ad7448");leather.addColorStop(.52,"#7e482d");leather.addColorStop(1,"#472c20");
 ctx.beginPath();ctx.ellipse(0,0,r,r*.59,0,0,Math.PI*2);
 ctx.fillStyle=leather;ctx.fill();ctx.lineWidth=3;ctx.strokeStyle="#36251f";ctx.stroke();
 line(ctx,"#e8d5af",2,[-r*.41,-r*.05,r*.39,-r*.16]);
 for(let i=-3;i<=3;i++)line(ctx,"#d9c4a1",1.4,[i*r*.105,-r*.18,i*r*.105,-r*.035]);
 ctx.restore();
}
function office(ctx:Context,shift:number){
 const light=ctx.createLinearGradient(0,20,540,850);
 light.addColorStop(0,"#111e30");light.addColorStop(.57,"#315663");light.addColorStop(1,"#101b29");
 ctx.fillStyle=light;ctx.fillRect(0,0,540,960);
 polygon(ctx,"#294859",[-20,86,560,37,560,556,-20,434]);
 polygon(ctx,"#4c676a",[-20,359,540,280,560,514,-10,501]);
 polygon(ctx,"#365854",[15,426,551,382,558,583,-10,534]);
 for(let i=0;i<4;i++)line(ctx,"#94a09a56",2,[30,484+i*19,540,425+i*18]);
 for(let i=0;i<4;i++){
  const x=88+i*144-shift*14;
  polygon(ctx,"#172d3c",[x,46,x+11,44,x+25,563,x+13,562]);
  line(ctx,"#6e8b9466",1.5,[x+11,44,x+25,562]);
 }
 polygon(ctx,"#8dbac316",[364,62,441,51,220,565,170,556]);
 glow(ctx,315,193,390,"#b5dbc033");
}
function desk(ctx:Context,y:number){
 polygon(ctx,"#0d1823",[-30,y+38,568,y-29,568,970,-30,970]);
 polygon(ctx,"#233d4a",[-20,y,500,y-75,583,y-27,20,y+112]);
 line(ctx,"#8aaeb0",3,[-20,y,500,y-75,583,y-27,20,y+112,-20,y]);
 polygon(ctx,"#30536155",[27,y+97,542,y-9,570,y+8,35,y+117]);
}
function tablet(ctx:Context,x:number,y:number,w:number,h:number){
 ctx.fillStyle="#07111b";ctx.beginPath();ctx.roundRect(x,y,w,h,15);ctx.fill();
 ctx.fillStyle="#336459";ctx.fillRect(x+11,y+10,w-22,h-22);
 for(let i=1;i<5;i++)line(ctx,"#9fb7a47a",2,[x+11,y+i*h/5,x+w-11,y+i*h/5]);
 line(ctx,"#4b7784",2,[x+10,y+1,x+w-10,y+1]);
}
function phone(ctx:Context,x:number,y:number,turn:number,shake:number){
 ctx.save();ctx.translate(x+shake,y);ctx.rotate(-.18+turn*.29);ctx.scale(Math.max(.1,Math.abs(Math.cos(turn*Math.PI))),1);
 ctx.fillStyle="#080e16";ctx.beginPath();ctx.roundRect(-70,-125,140,250,18);ctx.fill();
 ctx.lineWidth=4;ctx.strokeStyle="#607785";ctx.stroke();
 if(turn<.5){
  ctx.fillStyle="#213841";ctx.fillRect(-60,-106,120,207);
  ctx.fillStyle="#e8efde";ctx.font="bold 23px Arial";ctx.textAlign="center";ctx.fillText("OWNER",0,-29);
  ctx.fillStyle="#d47755";ctx.beginPath();ctx.arc(0,53,17,0,Math.PI*2);ctx.fill();
 }else{
  ctx.fillStyle="#253843";ctx.fillRect(-53,-108,30,32);
 }
 ctx.restore();
}

export function createEpisodeMotion(canvas:HTMLCanvasElement,shot:WebtoonShot,sheets:Map<string,HTMLImageElement>,direction:WebtoonDirection){
 const marcusSheet=sheets.get(MARCUS_ART);
 if(shot.beat==="clipboard"){
  if(!marcusSheet||direction.beat!=="clipboard")throw Error("The approved Marcus preview is unavailable.");
  return createClipboardScene(canvas,marcusSheet,direction as ClipboardDirection);
 }
 canvas.width=540;canvas.height=960;
 const target=canvas.getContext("2d",{alpha:false});
 if(!target)throw Error("Browser canvas is unavailable.");
 const ctx=target;
 const poses:Pose[]=[];
 function actor(id:string,kind:"marcus"|"tre"|"della"|"dellaPhone"){
  const sheet=sheets.get(id);
  if(!sheet)return null;
  const art=makeMarcusPose(sheet,kind);poses.push(art);return art;
 }
 const turn=direction.turn*shot.seconds/7;
 const influence=direction.camera==="hold"?.35:direction.camera==="track"?.85:1;
 const marcus=actor(MARCUS_ART,"marcus"),tre=actor(TRE_ART,"tre"),della=actor(DELLA_ART,shot.beat==="cliffhanger"?"dellaPhone":"della");
 function draw(time:number){
  const t=Math.max(0,Math.min(shot.seconds,time)),p=t/shot.seconds;
  const aim=smooth(t,0,turn+.5),reaction=smooth(t,turn-.15,turn+.95);
  const breath=(.5+.5*Math.sin(t*2.4))*direction.energy*.38;
  switch(shot.beat){
   case "arrival":{
    const rack=smooth(t,turn-1.5,turn+.25);
    paintLockerRoom(ctx,.15+rack*.48,influence*aim);
    ctx.save();ctx.globalAlpha=1-rack*.93;
    box(ctx,-112+aim*212,554-aim*39,1.9-rack*.74);
    ctx.restore();grade(ctx);
    caption(ctx,"FINAL CUT DAY.",832,smooth(t,1.03,1.48));
    caption(ctx,"90 MEN. 53 SPOTS.",878,smooth(t,1.48,1.89),32);
    break;
   }
   case "locker_banter":{
    paintLockerRoom(ctx,.24+.22*aim*influence,.45*aim);
    if(marcus)pose(ctx,marcus,-32-35*aim,314,1.88+.18*aim,.26,breath,.20*reaction,-.025);
    if(tre)pose(ctx,tre,247-42*aim,275-28*aim,1.25+.52*aim,aim,.44*(1-reaction),.25*reaction);
    const cycle=(t/1.92)%1;
    const toss=t<turn+.2?Math.sin(cycle*Math.PI)*(1-smooth(t,turn-.25,turn+.2)):0;
    ball(ctx,401-22*aim,655-175*toss,41+aim*6,t*4.5*(1-reaction));
    grade(ctx);break;
   }
   case "wrist_tape":{
    const reveal=smooth(t,turn+.65,turn+1.55);
    paintLockerRoom(ctx,.40,.36+aim*.19);
    if(marcus)pose(ctx,marcus,-56-31*reveal,174-18*reaction,2.47-reveal*.53,.3+.6*reaction,.60*(1-reaction),.70*reaction,.05-.095*reveal);
    if(reveal<.94){
     ctx.save();ctx.globalAlpha=1-reveal;
     // Keep the tape break in a close inset so the hand silhouette remains readable.
     polygon(ctx,"#111d24",[24,592,466,563,514,781,62,821]);
     line(ctx,"#d6b395",3,[24,592,466,563,514,781,62,821,24,592]);
     polygon(ctx,"#332d2e",[52,714,211,626,278,657,288,728,136,800,72,808]);
     polygon(ctx,"#b7956e",[224,631,292,647,359,598,418,631,434,701,368,748,295,735,251,740]);
     polygon(ctx,"#e1d8bc",[199,637,238,621,286,715,255,743,232,715]);
     const rip=smooth(t,turn-.09,turn+.17),retry=smooth(t,turn+.29,turn+.84);
     line(ctx,"#ece2c4",12,[255,680,315+rip*76-retry*18,664+rip*31-retry*46,401-retry*17,682]);
     if(rip>.3&&retry<.65)line(ctx,"#fbebbd",2,[327,655,352,634,357,648,385,635]);
     ctx.restore();
    }
    if(tre&&reveal>.06){
     ctx.save();ctx.globalAlpha=reveal;
     pose(ctx,tre,325-87*reveal,225,1.65+.27*reveal,.72,.04,.20,.08);
     ctx.restore();
    }
    grade(ctx);break;
   }
   case "front_office":{
    office(ctx,aim);
    if(della)pose(ctx,della,119-42*aim,209-34*aim,2.92+.43*aim,.67*aim,.34+.48*breath,.72*reaction);
    desk(ctx,690);
    const report=smooth(t,turn-.36,turn+.03);
    polygon(ctx,"#d8cbb0",[61,848-report*124,213,814-report*124,280,867-report*124,125,905-report*124]);
    line(ctx,"#697575",2,[93,848-report*124,215,821-report*124]);
    if(marcus&&reaction>.04){
     ctx.save();ctx.globalAlpha=reaction;
     tablet(ctx,267,617,235,157);
     ctx.beginPath();ctx.rect(278,627,213,135);ctx.clip();
     pose(ctx,marcus,327-18*reaction,632,1.12,.21,1-reaction,.62*reaction,-.26*reaction);
     polygon(ctx,"#121e2bb8",[450,652,491,660,488,759,438,759,424,703]);
     ctx.restore();
    }
    grade(ctx);break;
   }
   case "cliffhanger":{
    const cut=t>=turn+.38;
    if(!cut){
     paintLockerRoom(ctx,.41+.25*aim,.36);
     if(tre)pose(ctx,tre,32-151*aim,229-129*aim,2.18+1.29*aim,.20+.76*aim,.50*breath,.15,.035);
     ball(ctx,401,750,65-aim*8,Math.min(t,turn-.3)*4.2);
    }else{
     office(ctx,reaction);
     if(della)pose(ctx,della,119-12*reaction,179-32*reaction,3.01+.25*reaction,.33,.21,.74*reaction,-.016);
     desk(ctx,668);
     const faceDown=smooth(t,turn+1.8,turn+2.69);
     phone(ctx,302,738,faceDown,(1-faceDown)*2.5*Math.sin(63*t));
    }
    grade(ctx);caption(ctx,"TO BE CONTINUED…",884,smooth(p,.90,.96),36);
    break;
   }
  }
 }
 draw(0);
 return {draw,dispose(){poses.forEach(art=>art.dispose())}};
}
