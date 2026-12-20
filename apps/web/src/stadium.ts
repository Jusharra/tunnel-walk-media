// Broadcast coordinates: x in yards relative to scrimmage, z toward the near sideline.
export const calls = [
  {name:"Cut inside", prompt:"Power run", result:"First down", detail:"Reed drives through contact for 3 yards. Bay City takes a timeout.", clock:4, down:"1st & goal", yards:3},
  {name:"Break outside", prompt:"Sideline sweep", result:"Out of bounds", detail:"Reed beats the edge and steps out at the 2. The clock stops.", clock:3, down:"1st & goal", yards:10},
  {name:"Go deep", prompt:"End zone pass", result:"Touchdown!", detail:"Reed hauls it in for 12 yards and puts Bay City ahead!", clock:2, down:"Try pending", yards:12}
];
export const whistle=4.55, end=6.6;
const clamp=(a:number)=>Math.max(0,Math.min(1,a));
const ramp=(t:number,a:number,b:number)=>clamp((t-a)/(b-a));
const smooth=(t:number,a:number,b:number)=>{const u=ramp(t,a,b);return u*u*(3-2*u)};
const mix=(a:number,b:number,u:number)=>a+(b-a)*u;
const TAU=Math.PI*2,ink="#10141b",ivory="#fff6da",orange="#ff7020";
type Paint=string|CanvasGradient;
type Point=[number,number];
type Player={x:number;z:number;num:number;away?:boolean;left?:boolean;stride:number;reach?:number;fall?:number;lean?:number;jump?:number;carry?:boolean;phase:number};

export function stadium(canvas:HTMLCanvasElement){
 const c=canvas.getContext("2d",{alpha:false})!;
 const W=1080,H=512;
 function fill(p:Paint){c.fillStyle=p;c.fill()}
 function box(x:number,y:number,w:number,h:number,p:Paint){c.fillStyle=p;c.fillRect(x,y,w,h)}
 function oval(x:number,y:number,w:number,h:number,p:Paint,angle=0){
  c.beginPath();c.ellipse(x,y,w,h,angle,0,TAU);fill(p);
 }
 function path(p:Paint,...v:number[]){
  c.beginPath();c.moveTo(v[0],v[1]);for(let i=2;i<v.length;i+=2)c.lineTo(v[i],v[i+1]);c.closePath();fill(p)
 }
 function line(color:string,size:number,...v:number[]){
  c.beginPath();c.moveTo(v[0],v[1]);for(let i=2;i<v.length;i+=2)c.lineTo(v[i],v[i+1]);c.lineWidth=size;c.strokeStyle=color;c.stroke();
 }
 function grad(y:number,to:number,...colors:string[]){
  const g=c.createLinearGradient(0,y,0,to);colors.forEach((a,i)=>g.addColorStop(i/(colors.length-1),a));return g
 }
 function text(s:string,x:number,y:number,size:number,color:string){
  c.fillStyle=color;c.font='900 '+size+'px "Barlow Condensed",Impact,sans-serif';c.textAlign="center";c.fillText(s,x,y)
 }
 function ball(x:number,y:number,a:number){
  c.save();c.translate(x,y);c.rotate(a);
  path(ink,-22,0,-13,-9,0,-12,13,-9,22,0,13,9,0,12,-13,9);
  oval(0,0,19,10,grad(-10,10,"#ef9d5c","#a04622","#4d1f17"));
  for(const pos of [-12,12])box(pos,-7,2,14,ivory);
  line(ivory,1.4,-6,-4,6,-4);for(let i=-5;i<=5;i+=3)box(i,-6,1.4,5,ivory);
  c.restore();
 }
 function runner(p:Player){
  const {phase,away,carry,reach=0,fall=0,jump=0}=p;
  const s=p.stride*(1-fall);
  const team=away?"#e2f3ed":"#30303a",trim=away?"#14c9cb":orange,shade=away?"#668f9b":"#151823";
  const skin=p.num===34?"#9f512c":p.num%2?"#6a3525":"#cf8554";
  const hip=86-10*(1-s)-3*s*Math.cos(phase*2);
  c.save();c.scale(p.left?-1:1,1);
  c.translate(0,-mix(hip,23,fall)-jump);c.rotate(fall*1.42);
  function leg(side:number){
   const f=phase+(side<0?Math.PI:0),swing=Math.sin(f);
   // Solve the knee between a planted or recovering foot and the hip.
   const x=side*8,dx=mix(mix(-10+side*31,49*swing-9,s),-21+side*5,fall);
   const dy=mix(mix(hip-6,hip-8-50*Math.max(0,Math.cos(f))**2,s),94,fall)-jump*.25;
   const len=Math.hypot(dx,dy),k=Math.sqrt(Math.max(0,49**2-len**2))/len;
   const knee:Point=[x+dx*.5+dy*k,dy*.5-dx*k],foot:Point=[x+dx,dy];
   line(ink,23,...knee,...foot);
   line(side>0?skin:"#512b23",18,...knee,...foot);
   line(shade,18,mix(knee[0],foot[0],.48),mix(knee[1],foot[1],.48),...foot);
   line(trim,4,mix(knee[0],foot[0],.55),mix(knee[1],foot[1],.55),mix(knee[0],foot[0],.6),mix(knee[1],foot[1],.6));
   line(ink,35,x,-2,...knee);line(side>0?team:shade,30,x,-2,...knee);
   if(side>0)line(trim,5,x-7,4,knee[0]-8,knee[1]-3);
   oval(...knee,14,12,shade);
   c.save();c.translate(...foot);c.rotate(Math.max(0,-swing)*s*.95);
   path(ink,-10,-8,7,-8,24,2,24,7,-10,7);line(trim,3,-7,6,21,6);
   line(ivory,2,0,-2,10,1);c.restore();
  }
  leg(-1);leg(1);
  c.rotate((p.lean??.35)-fall*.16);
  function arm(side:number){
   const pump=-side*Math.sin(phase)*s;
   const sx=side>0?-15:15,sy=-53;
   const elbow:Point=[mix(sx+25*pump-8,side>0?8:32,reach),mix(-18-9*Math.abs(pump),-83,reach)];
   const hand:Point=[mix(elbow[0]+27,35+side*6,reach),mix(elbow[1]-14-23*pump,-113,reach)];
   if(carry&&side>0){
    elbow[0]=mix(-16,6,reach);elbow[1]=mix(-16,-83,reach);
    hand[0]=mix(32,41,reach);hand[1]=mix(-34,-113,reach)
   }
   line(ink,23,sx,sy,...elbow);line(skin,18,sx,sy,...elbow);
   if(carry&&side>0)ball(mix(25,35,reach),mix(-42,-116,reach),-.55);
   line(ink,19,...elbow,...hand);line(skin,15,...elbow,...hand);
   const armPart=(u:number):Point=>[mix(elbow[0],hand[0],u),mix(elbow[1],hand[1],u)];
   line(trim,17,...armPart(.62),...armPart(.72));
   line(ink,17,...armPart(.8),...hand);oval(...hand,9,10,ink);line(trim,3,hand[0]-4,hand[1]-3,hand[0]+4,hand[1]-4);
  }
  arm(-1);
  path(ink,-23,2,-34,-55,-24,-72,21,-70,34,-52,21,4);
  path(team,-19,0,-31,-55,-19,-68,21,-66,31,-51,18,0);
  path(shade,-19,0,-27,-53,0,-65,-7,-14,17,-8,17,-2);
  box(-20,-7,40,8,ink);box(5,-6,10,5,"#adb4b8");
  text(String(p.num),11,-25,38,away?"#142a39":ivory);
  if(!away)text(String(p.num),11,-26,35,orange);
  // Metallic helmet, wing stripe, face cage.
  c.save();c.translate(4,-87);c.rotate(-.12);
  oval(0,0,28,27,ink);
  oval(0,-1,26,25,grad(-26,23,away?"#49e5eb":"#868894",away?"#087988":"#373945",ink));
  path(trim,-25,-6,-7,-16,19,-17,4,-11,-14,-3,-4,-5,-19,6);
  path(ivory,-23,-10,-6,-20,10,-21,-7,-17);
  path(skin,6,-4,25,-6,30,9,22,22,5,16);
  path("#080e17",2,-7,29,-10,27,2,9,6);
  line("#93b5ba",2,10,-5,24,-7);line(ivory,3,-4,10,16,23,26,22);
  line(ink,4,0,4,34,4,32,17,15,18,6,3);line("#939fa1",2,8,7,34,6,32,16,17,16);
  line(ink,3,24,6,24,17);oval(-4,8,8,9,trim);oval(-4,8,4,5,ink);c.restore();
  arm(1);
  oval(-16,-52,21,21,ink);oval(-16,-53,19,18,grad(-72,-35,away?"#fff":"#696975",team,shade));
  path(trim,-35,-58,-27,-66,-9,-69,1,-61,-13,-63,-29,-55,-34,-48);
  text(String(p.num),-16,-44,20,away?ink:ivory);
  c.restore();
 }

 function stands(t:number,pan:number,cheer:number,ready:boolean){
  box(0,0,W,220,grad(0,195,"#101629","#534253","#f49756"));
  for(let i=-1;i<5;i++){
   const x=i*345+105-pan*6;
   box(x,12,8,110,ink);box(x-59,4,126,32,"#161e2b");
   for(let j=0;j<22;j++)box(x-54+j%11*10.6,8+Math.floor(j/11)*13,8,9,"#fffad6");
   const glow=c.createRadialGradient(x,22,0,x,22,115);
   glow.addColorStop(0,"#fff9d58c");glow.addColorStop(1,"#ffd66f00");oval(x,22,115,115,glow);
  }
  box(0,66,W,140,"#101c2c");box(0,60,W,5,"#e7a157");box(0,65,W,6,"#ff8121");
  for(let row=0;row<6;row++){
   const y=82+row*16;
   for(let j=-1;j<85;j++){
    const i=j+row*87,x=j*14+row%2*6-(pan*12)%14;
    const wave=Math.sin(t*13+i*2.12+row*3);
    const up=cheer*(.55+.45*wave);
    const col=["#da612b","#33465c","#eaaf71","#7c4439","#203045","#ea7128","#54576b"][Math.abs((i*53+row*7)%7)];
    const h=y-up*10-2*wave;
    box(x-5,h,11,19,col);
    oval(x,h-3,4,5,i%3?"#a57964":"#e6b683");
    if(up>.25||i%12===0)line(col,3,x-8,h-10,x-4,h+4,x+4,h+4,x+8,h-10);
   }
  }
  box(0,165,W,37,"#131b27");box(0,165,W,3,cheer>.65?ivory:orange);
  for(let i=-1;i<6;i++){
   const x=144+i*280-pan*15;if(ready&&Math.abs(x-435)<125)continue;
   text(cheer>.65?"GO  HAWKS!":i%2?"TUNNEL  WALK":"BAY CITY  //  34",x,192,24,cheer>.65?orange:"#f7d5b2");
   for(let k=0;k<4;k++)path(orange,x+98+k*9,174,x+105+k*9,174,x+97+k*9,194,x+90+k*9,194);
  }
  box(0,202,W,9,"#dbded0");
 }
 return function draw(play:number,t:number,quiet=false){
  c.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);c.lineCap="round";c.lineJoin="round";
  const deep=play===2,inside=play===0,ready=play===-1;
  const run=ready?0:smooth(t,.33,.88);
  const hit=inside?smooth(t,2.3,2.68):0;
  const finish=smooth(t,4,4.8);
  const x=inside?-2.45+4.1*ramp(t,.44,2.35)+1.35*smooth(t,2.35,4.42):
    -2.45+(deep?15.2:12.45)*ramp(t,.44,4.44)+(deep?1.1:.75)*smooth(t,4.44,5.76);
  const z=inside?1.68*smooth(t,.5,1.2)-1.28*smooth(t,1.2,2.4):
   deep?-.8*Math.sin(ramp(t,.45,4.35)*Math.PI):3.4*smooth(t,.64,2.46)+1.7*smooth(t,3.74,4.98);
  const air=ramp(t,3.12,4.46),jump=deep?4*air*(1-air)*78:0;
  const reach=deep?smooth(t,3.05,3.7)*(1-smooth(t,3.83,4.32)):0;
  const carried=!deep||t>=3.78;
  const stride=run*(1-smooth(t,4.41,deep?5.6:5.8))*(1-.45*hit);
  const phase=(t-.45)*(inside?9.3:deep?10.5:9.8);
  const gait=inside?stride*(1-smooth(t,3.8,4.4)):stride;
  const camera=x- (ready?0:run*1.0*(1-finish));
  const dx=(yard:number,depth:number)=>435+(yard-camera)*(103+depth*4);
  const dy=(depth:number)=>414+(depth-z*.54)*25;
  const cheer=ready?0:.24*run+.75*smooth(t,deep?3.74:3.96,4.6);
  stands(quiet?0:t,camera,cheer,ready);
  box(0,211,W,311,grad(211,512,"#3a8872","#227458","#104936"));
  function stripe(yard:number,width:number,color:string){
   path(color,dx(yard,(211-414)/25+z*.54),211,dx(yard+width,(211-414)/25+z*.54),211,dx(yard+width,(H-414)/25+z*.54),H,dx(yard,(H-414)/25+z*.54),H)
  }
  for(let i=-8;i<12;i+=2)stripe(i,1,"#0c35311e");
  stripe(12,18,"#a64822");stripe(12,.10,ivory);
  for(let i=0;i<14;i++)stripe(12+i*.52,.04,"#ffa65733");
  for(let i=-8;i<12;i++){
   if((i-2)%5===0)stripe(i,.052,"#ffffffa0");
   for(const q of [-4,2]){
    const px=dx(i,q),py=dy(q);box(px,py,5,19,"#f1fff0a0");
   }
  }
  stripe(0,.048,"#59c6ff");stripe(1,.067,"#ffdf38");
  const edge=dy(4.23);
  box(0,edge,W,19,ivory);box(0,edge+19,W,55,"#123231");
  for(const yard of [-3,2,7]){
   c.save();c.translate(dx(yard,-5),dy(-5));c.scale(1,.55);text(String(12-yard),0,28,85,"#ebfff1a0");c.restore();
  }
  const players:Player[]=[];
  const add=(num:number,px:number,pz:number,away:boolean,left:boolean,s:number,extra:Partial<Player>={})=>
    players.push({num,x:px,z:pz,away,left,stride:s*(1-finish),phase:t*10+num,...extra});
  // Two blocking pairs hold the edges of the pocket.
  for(const side of [-1,1]){
   const lane=side===1?-1.9:-5.2;
   const block=run*.18+.07*Math.sin(t*9)*run*(1-finish);
   add(side===1?72:63,-.74+block,lane,false,false,.38*run,{lean:.6});
   add(side===1?91:95,.84-block,lane-.1,true,true,.4*run,{lean:.65});
  }
  if(inside){
   add(54,2.98- .19*run+1.16*hit+.24*finish,-.28,true,true,.3*run,{fall:smooth(t,2.45,3.17),lean:.48});
   add(26,6.15-1.2*smooth(t,1,4),-2.1,true,true,run*(1-finish));
  }else if(deep){
   add(23,2.5+8.7*ramp(t,1.1,4.8),-1.78,true,t<1.25,.92*stride,{jump:jump*.6,reach});
   add(31,9+2.38*smooth(t,2,5),1.3,true,t<2.97,.7*stride,{fall:smooth(t,3.3,4.06)});
  }else{
   add(55,3.9-1.25*smooth(t,.45,1.99),.35+1.1*run,true,true,.68*run,{fall:smooth(t,1.79,2.38)});
   add(28,6+2.8*smooth(t,2.3,4.6),1.05+2.12*smooth(t,2.6,4.83),true,t<2.92,.92*stride,{fall:smooth(t,4.05,4.71)});
  }
  const celebrate=deep?smooth(t,4.95,5.46):0;
  const marcus:Player={num:34,x,z,phase,stride:gait,carry:carried,reach:reach+celebrate,jump,lean:mix(.5,.32,run)+.35*hit*(1-finish)-.45*reach-.27*finish-.34*celebrate};
  players.push(marcus);
  players.sort((a,b)=>a.z-b.z);
  for(const p of players){
   const px=dx(p.x,p.z),py=dy(p.z),scale=1+p.z*.038;
   if(px< -220||px>1300)continue;
   oval(px,py,72*scale,12*scale,"#09182359");oval(px,py,44*scale,7*scale,"#081a2450");
   if(p===marcus){
    c.beginPath();c.ellipse(px,py,71*scale,15*scale,0,0,TAU);c.lineWidth=3;c.strokeStyle="#ffb947";c.stroke();
    if(!quiet&&stride>.1)for(let j=0;j<13;j++){
     const u=(t*2+j*.167)%1;
     box(px-(42+u*101)*stride,py-u*(20+j%4*13)*stride,5*stride,3*stride,"#cef67a99");
    }
   }
   c.save();c.translate(px,py);c.scale(scale,scale);runner(p);c.restore();
  }
  if(deep&&t>=2.28&&t<3.78){
   const u=ramp(t,2.28,3.78);
   const bx=mix(-24,dx(x,z)+27,u),by=mix(134,dy(z)-jump-204,u)-210*u*(1-u);
   if(!quiet)line("#fff7c9a8",3,bx-65,by-12,bx-13,by-3);
   ball(bx,by,t*12);
  }
  if(ready){
   const px=dx(x,z);
   path(orange,px-11,162+44,px+11,206,px,217);
   box(px-76,163,152,42,ink);text("REED  /  34",px,194,28,ivory);
  }
  if(!quiet&&t>4.25&&deep){
   for(let j=0;j<100;j++){
    const u=(t-4.25)*(180+j%7*25)-j%23*19;
    if(u<0||u>510)continue;
    const px=(j*127+30*Math.sin(j+t*3))%1080;
    box(px,u,8*Math.sin(j+8*t),8,j%2?orange:ivory);
   }
  }
 };
}
