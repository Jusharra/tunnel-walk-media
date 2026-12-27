import * as T from "three";
import {addMarcusArtwork} from "./MarcusArtwork";

export type GameDirection={
 beat:"arrival"|"locker_banter"|"wrist_tape"|"front_office"|"clipboard"|"cliffhanger";
 camera:"track"|"push"|"hold";turn:number;energy:number;
};

const length=7;
const ease=T.MathUtils.smoothstep;
type Material=T.MeshStandardMaterial;
const matte=(color:number,metalness=0)=>new T.MeshStandardMaterial({color,metalness,roughness:0.8});

function mesh(parent:T.Object3D,geometry:T.BufferGeometry,material:Material,x:number,y:number,z:number){
 const object=new T.Mesh(geometry,material);
 object.position.set(x,y,z);object.castShadow=true;object.receiveShadow=true;
 parent.add(object);
 return object;
}
function box(parent:T.Object3D,m:Material,x:number,y:number,z:number,w:number,h:number,d:number){
 return mesh(parent,new T.BoxGeometry(w,h,d),m,x,y,z);
}
function oval(parent:T.Object3D,m:Material,x:number,y:number,z:number,w:number,h:number,d:number){
 const o=mesh(parent,new T.SphereGeometry(1,22,14),m,x,y,z);
 o.scale.set(w,h,d);return o;
}
function group(parent:T.Object3D,x=0,y=0,z=0){
 const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g;
}
function label(value:string,color:string,background:string){
 const c=document.createElement("canvas");c.width=256;c.height=128;
 const ctx=c.getContext("2d");
 if(ctx){
  ctx.fillStyle=background;ctx.fillRect(0,0,256,128);
  ctx.font="900 79px Arial";ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.strokeStyle="#0b131b";ctx.lineWidth=8;ctx.strokeText(value,128,68);
  ctx.fillStyle=color;ctx.fillText(value,128,68);
 }
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t;
}
function numberMark(parent:T.Object3D,value:string,color:string,background:string,y:number,z:number){
 const m=new T.MeshStandardMaterial({map:label(value,color,background),transparent:true,roughness:1});
 return mesh(parent,new T.PlaneGeometry(.28,.14),m,0,y,z);
}

function actor(parent:T.Object3D,kind:"marcus"|"tre"|"coach"|"director"){
 const coach=kind==="coach",staff=coach||kind==="director",tre=kind==="tre";
 const body=group(parent);
 const clothes=matte(coach?0x151c25:staff?0x242b2e:0x282b30);
 const trim=matte(coach||tre?0x24b6bf:staff?0x424a4b:0xb75934);
 const trousers=matte(staff?0x24292e:0x23282d),shoe=matte(0x12191e);
 const skin=matte(tre?0x80533d:staff?0x71442f:0x5a3027);
 const hair=matte(0x171415),stubble=matte(0x3a2520),white=matte(0xb99a7c),iris=matte(0x714924);
 const hips=group(body,0,.91,0);
 const chest=group(hips);
 oval(chest,clothes,0,.26,0,staff ? .216 : .285,.31,.144);
 oval(chest,trousers,0,-.04,0,.208,.11,.13);
 if(!staff)numberMark(chest,tre?"1":"34",tre?"#b8fcff":"#fff4eb","rgba(0,0,0,0)",.29,.147);
 const neck=group(chest,0,.575,0);
 oval(neck,skin,0,.02,0,.075,.105,.075);
 const head=group(neck,0,.1,0);
 oval(head,skin,0,.077,0,.133,.171,.111);
 oval(head,stubble,0,.008,.026,.118,.083,.098);
 oval(head,skin,0,.033,.047,.113,.073,.076);
 oval(head,hair,0,.163,-.013,.135,.083,.107);
 for(const side of [-1,1]){
  oval(head,skin,side*.132,.073,-.009,.025,.046,.026);
  const eye=group(head,side*.055,.095,.103);
  oval(eye,white,0,0,0,.037,.016,.009);
  oval(eye,iris,0,-.001,.009,.014,.014,.004);
  oval(eye,hair,0,0,.013,.006,.01,.003);
  const brow=box(head,hair,side*.054,.126,.106,.063,.012,.015);
  brow.rotation.z=side*.10;
 }
 if(kind==="marcus"){
  const scar=box(head,matte(0xb07865),-.068,.132,.117,.013,.026,.005);
  scar.rotation.z=-.45;
 }
 oval(head,skin,0,.066,.106,.025,.035,.033);
 oval(head,matte(0x35201f),0,.021,.107,.042,.01,.007);
 const arms=[-1,1].map(side=>{
  const shoulder=group(chest,side*(staff ? .217 : .26),.40,0);
  oval(shoulder,clothes,side*.006,-.091,0,.092,.17,.09);
  oval(shoulder,trim,side*.052,-.102,0,.045,.047,.089);
  const elbow=group(shoulder,0,-.243,0);
  oval(elbow,staff?clothes:shoe,0,-.085,0,.057,.114,.056);
  const hand=group(elbow,0,-.202,0);
  oval(hand,skin,0,-.008,0,.042,.066,.034);
  if(kind==="marcus"&&side===1)oval(hand,shoe,0,.042,0,.043,.018,.038);
  return {shoulder,elbow,hand};
 });
 const legs=[-1,1].map(side=>{
  const hip=group(hips,side*.112,-.06,0);
  oval(hip,trousers,0,-.16,0,.088,.24,.088);
  const knee=group(hip,0,-.40,0);
  oval(knee,trousers,0,-.16,0,.067,.22,.068);
  oval(knee,shoe,0,-.36,.068,.079,.068,.149);
  return {hip,knee};
 });
 const eyeGroups=head.children.filter(o=>o instanceof T.Group);
 return {body,hips,chest,head,arms,legs,eyeGroups};
}

function lockerRoom(scene:T.Scene,office:boolean){
 const concrete=matte(0x303942),locker=matte(0x333f46,.32),rail=matte(0x121c24,.32);
 const wood=matte(0x725440),floor=matte(office?0x364453:0x35464e);
 box(scene,floor,0,-.07,-1,7,.14,17);
 box(scene,concrete,-3.05,1.65,-1,.18,3.3,17);
 box(scene,concrete,3.05,1.65,-1,.18,3.3,17);
 box(scene,concrete,0,1.65,-9,6.1,3.3,.2);
 box(scene,rail,0,3.26,-1,6.1,.11,17);
 const strip=new T.MeshStandardMaterial({color:0xe4eced,emissive:0xa6cfdf,emissiveIntensity:2});
 for(let i=0;i<7;i++){
  const z=4.2-i*1.95;
  box(scene,strip,0,3.17,z,3.2,.035,.055);
  box(scene,rail,0,.003,z,5.95,.004,.014);
  if(office)continue;
  for(const side of [-1,1]){
   const cabinet=group(scene,side*2.68,0,z);
   cabinet.rotation.y=side*-Math.PI/2;
   box(cabinet,rail,0,1.26,0,1.80,2.47,.45);
   for(let door=0;door<3;door++){
    const x=(door-1)*.58;
    box(cabinet,locker,x,1.26,.25,.55,2.32,.1);
    for(let vent=0;vent<3;vent++)box(cabinet,rail,x,2.11-vent*.07,.306,.28,.021,.014);
    box(cabinet,rail,x+.15,1.15,.336,.036,.23,.039);
    box(cabinet,trimPlate,x,1.79,.307,.18,.07,.011);
   }
  }
 }
 if(office){
  const desk=matte(0x548091,.66);
  box(scene,desk,0,.90,-.40,2.55,.075,1.06);
  for(const x of [-1.08,1.08])box(scene,rail,x,.44,-.40,.09,.89,.84);
  box(scene,wood,.27,.948,-.24,.32,.019,.23);
  for(const x of [-1.95,0,1.95]){
   box(scene,matte(0x54778a,.65),x,1.8,-4.5,1.87,2.54,.07);
   box(scene,rail,x+.94,1.8,-4.45,.065,2.56,.09);
  }
 }else{
  for(const z of [1.5,-2.4,-5.7]){
   box(scene,wood,-1.40,.44,z,.65,.09,2.35);
   for(const offset of [-.90,.90])box(scene,rail,-1.40,.22,z+offset,.55,.42,.10);
  }
 }
}
const trimPlate=matte(0x748086,.52);

function clipBoard(parent:T.Object3D){
 const board=group(parent,0,-.065,.075);
 box(board,matte(0x101820),0,0,0,.23,.329,.022);
 box(board,matte(0xc6cdd0),0,.002,.015,.195,.289,.006);
 box(board,matte(0x72646a,.40),0,.129,.020,.103,.035,.019);
 for(let i=0;i<5;i++)box(board,matte(0x495664),0,.076-i*.044,.020,.132,.004,.002);
 return board;
}

export function makeGameScene(canvas:HTMLCanvasElement,plan:GameDirection,marcusArtwork:HTMLImageElement){
 if(String(plan.beat)!=="clipboard")throw Error("This scene needs approved character animation before it can be rendered.");
 const scene=new T.Scene();
 scene.background=new T.Color(0x14212a);scene.fog=new T.FogExp2(0x1f3038,.074);
 const camera=new T.PerspectiveCamera(43,9/16,.08,45);
 const engine=new T.WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"});
 engine.setSize(540,960,false);
 engine.shadowMap.enabled=true;engine.shadowMap.type=T.PCFSoftShadowMap;
 engine.toneMapping=T.ACESFilmicToneMapping;engine.toneMappingExposure=1.24;
 const office=plan.beat==="front_office";
 lockerRoom(scene,office);
 scene.add(new T.HemisphereLight(0xbfe2fa,0x44413a,2.0));
 const key=new T.SpotLight(0xffe8c7,67,15,Math.PI/4,.73,1.5);
 key.position.set(-.92,3.12,2.05);key.target.position.set(-1,.9,.45);
 key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.normalBias=.023;
 scene.add(key,key.target);
 const fill=new T.PointLight(0x5ac0e4,14,13,1.75);
 fill.position.set(1.2,2.15,-2.9);scene.add(fill);

 const clipboard=plan.beat==="clipboard",intro=plan.beat==="arrival";
 const banter=plan.beat==="locker_banter",wristTape=plan.beat==="wrist_tape";
 const lead=actor(scene,office?"coach":plan.beat==="cliffhanger"?"tre":"marcus");
 addMarcusArtwork(lead.head,lead.chest,marcusArtwork);
 const second=actor(scene,clipboard?"director":"tre");
 second.body.visible=clipboard||banter||wristTape;
 const board=clipBoard(second.arms[0].hand);
 board.visible=clipboard;
 const ball=oval(second.arms[1].hand,matte(0x74412d),0,0,.095,.077,.128,.077);
 ball.visible=second.body.visible&&!clipboard;
 const tape=oval(lead.arms[0].hand,matte(0xc8c2b2),0,-.018,.05,.043,.034,.043);
 tape.visible=wristTape||banter;
 const strip=box(scene,matte(0xe4d5b8),0,0,0,1,.020,.007);
 strip.visible=false;
 const tapeLeft=new T.Vector3(),tapeRight=new T.Vector3(),tapeAxis=new T.Vector3();
 const tapeForward=new T.Vector3(1,0,0);
 const carton=box(scene,matte(0x836751),1.22,.32,2.78,.67,.64,.57);
 carton.visible=intro;
 box(carton,matte(0x9d8461),0,.50,0,.23,.011,.96);
 const aim=new T.Vector3();
 function pose(t:number){
  const beat=ease(t,plan.turn-.36,plan.turn+.33);
  const settle=ease(t,plan.turn+.52,Math.min(6.75,plan.turn+1.62));
  const breath=Math.sin(t*3)*.007*(1+plan.energy);
  const seated=!office&&plan.beat!=="cliffhanger";
  lead.body.position.set(office?-.48:-1.36,0,office?-1.03:.77);
  lead.body.rotation.y=.38;
  lead.hips.position.y=seated ? .61 : .96;
  lead.chest.position.y=breath-settle*.035;
  lead.chest.rotation.x=.08*(1-settle)+(tape.visible ? .14 : 0);
  lead.head.rotation.y=clipboard?.36*(1-beat)-.24*beat:office ? .25*beat : -.18*beat;
  lead.head.rotation.x=(tape.visible ? .18 : 0)+settle*.12;
  lead.head.rotation.z=-.075*beat+.032*settle;
  const blink=t>.9&&t<1.04?.13:clipboard&&t>plan.turn+.45&&t<plan.turn+.90?.1:1;
  lead.eyeGroups.forEach(o=>{o.scale.y=blink});
  lead.arms.forEach(({shoulder,elbow},i)=>{
   shoulder.rotation.x=office?-1.05:.18+(seated?-.42:0)-beat*(office ? .23 : .06);
   shoulder.rotation.z=(i===0?-1:1)*(.13-settle*.052);
   elbow.rotation.x=seated?-1.01:office?-.44:-.21;
  });
  if(banter)lead.arms[0].elbow.rotation.x-=Math.sin(t*4)*.055;
  if(wristTape){
   const rip=ease(t,plan.turn-.11,plan.turn+.11);
   const restart=ease(t,plan.turn+.48,plan.turn+1.35);
   const pull=(1-rip)*.24+restart*.18+Math.sin(t*6)*.05;
   lead.arms.forEach(({shoulder,elbow},i)=>{
    shoulder.rotation.z=(i===0?1:-1)*(.44-pull);
    shoulder.rotation.x=-.43-(i===0?pull:0);
    elbow.rotation.x=-.94-(i===1?.16:0);
   });
   lead.arms[0].shoulder.rotation.z+=rip*(1-restart)*.36;
   lead.chest.rotation.x=.22+Math.sin(Math.PI*rip)*.075;
   lead.head.rotation.x=.32*(1-restart)+.05*restart;
   lead.head.rotation.y=0;
   lead.arms[0].hand.getWorldPosition(tapeLeft);
   lead.arms[1].hand.getWorldPosition(tapeRight);
   tapeAxis.subVectors(tapeRight,tapeLeft);
   strip.visible=rip<.48||restart>.52;
   if(tapeAxis.lengthSq()>.0001){
    strip.position.copy(tapeLeft).addScaledVector(tapeAxis,.5);
    strip.scale.x=tapeAxis.length();
    strip.quaternion.setFromUnitVectors(tapeForward,tapeAxis.normalize());
   }
  }
  lead.legs.forEach(({hip,knee},i)=>{
   hip.rotation.x=seated?-1.26:0;
   knee.rotation.x=seated?1.35:0;
   hip.rotation.z=(i===0?-1:1)*.07;
  });
  second.body.position.set(clipboard ? .52 : 1.03,0,clipboard?2.70-4.95*ease(t,0,6.75):-.9);
  second.body.rotation.y=clipboard?Math.PI:-.49;
  const gait=Math.sin(t*6.2);
  second.hips.position.y=.96+(clipboard?Math.abs(gait)*.032:breath);
  second.legs.forEach(({hip,knee},i)=>{
   hip.rotation.x=clipboard?gait*(i===0?-.39:.39):.025;
   knee.rotation.x=clipboard?Math.max(0,Math.sin(t*6.2+i*Math.PI))*.46:0;
  });
  second.arms.forEach(({shoulder,elbow},i)=>{
   shoulder.rotation.x=clipboard?(i===0?-.16+gait*.085:gait*.38):-.45;
   shoulder.rotation.z=(i===0?1:-1)*.14;
   elbow.rotation.x=clipboard?(i===0?-.89:-.32):-.87-Math.sin(t*3)*.19;
  });
  board.rotation.y=-.5+gait*.08;board.rotation.z=.12+gait*.039;
  // Tre tosses the ball during the introduction and holds it during Marcus's reaction.
  const tossPhase=(t/1.46)%1;
  const tossHeight=banter?(1-ease(t,plan.turn-.52,plan.turn+.25))*.36*4*tossPhase*(1-tossPhase):0;
  ball.position.y=-.012+tossHeight;
  ball.rotation.z=banter?tossHeight*5:.14;
  if(banter){
   const taunt=ease(t,plan.turn-.16,plan.turn+.62);
   second.head.rotation.y=-.44*taunt;
   second.head.rotation.x=-.08*taunt;
   second.chest.rotation.y=-.17*taunt;
  }
  if(wristTape){
   second.head.rotation.y=-.23*settle;
   second.head.rotation.z=.14*settle;
   second.arms[1].elbow.rotation.x=-.87;
  }
  carton.position.z=2.78-ease(t,0,3)*1.18;

  const travel=plan.camera==="hold"?0:plan.camera==="push" ? .52 : 1;
  if(clipboard){
   // Let the prop lead the frame, then use Marcus's reaction as the landing point.
   const follow=ease(t,.1,plan.turn+.22),focus=ease(t,plan.turn-.28,plan.turn+.92);
   camera.position.set(.40-travel*.56*follow-.51*focus,1.06+focus*.32,4.32-travel*1.23*follow-.46*focus);
   aim.set(.35*(1-focus)-1.19*focus,1.08+.26*focus,1.62-follow*.73);
  }else if(banter){
   const push=ease(t,0,plan.turn+.62);
   const address=ease(t,plan.turn-.32,plan.turn+1.28);
   camera.position.set(.16+travel*.32*push,1.61,6.90-travel*1.58*push);
   aim.set(-.14+.78*address,1.10+.36*address,.12-.55*address);
  }else if(wristTape){
   const reveal=ease(t,plan.turn+.61,plan.turn+2.33);
   camera.position.set(-1.32+1.21*reveal,3.07-1.02*reveal,1.63+.70*reveal);
   aim.set(-1.32+2.20*reveal,.96+.71*reveal,1.07-1.60*reveal);
  }else{
   camera.position.set((office?1.85:.39)-travel*beat*.57,1.37+breath,3.95-travel*beat*.85);
   aim.set(office?-.27:intro ? .99 : -1.31,office?1.36:intro ? .45 : 1.35,intro?2.0:.72);
  }
  camera.lookAt(aim);
  engine.render(scene,camera);
 }
 pose(0);
 return {length,draw:pose,dispose(){
  const materials=new Set<T.Material>(),geometries=new Set<T.BufferGeometry>();
  scene.traverse(node=>{
   if(node instanceof T.Mesh){
    geometries.add(node.geometry);
    if(!Array.isArray(node.material)&&node.material!==trimPlate)materials.add(node.material);
   }
  });
  geometries.forEach(value=>value.dispose());
  materials.forEach(value=>{
   if(value instanceof T.MeshStandardMaterial||value instanceof T.MeshBasicMaterial)value.map?.dispose();
   value.dispose();
  });
  key.shadow.map?.dispose();engine.dispose();engine.forceContextLoss();
 }};
}
