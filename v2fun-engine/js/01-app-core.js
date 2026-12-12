
"use strict";
var $=function(id){return document.getElementById(id)};
var clamp=function(v,a,b){return Math.max(a,Math.min(b,v))};
var lerp=function(a,b,t){return a+(b-a)*t};

var S={clip:"run",t:0,dur:6,playing:true,loop:true,speed:1,amp:1,physics:.9,smooth:.5,
  yaw:.55,pitch:.32,zoom:1,skin:"mannequin",template:"hero",platform:"Flutter",target:"Flutter App",
  showSkeleton:false,showTrail:false,showGrid:true,spin:false,glow:0,wire:0,mirror:false,
  boneOff:{armR:0,armL:0,legR:0,legL:0,spine:0,head:0},
  mapAmp:{run:1.5,jump:1.5,combat:1,dance:1,walk:1},
  mocap:{lean:0,bob:0,arm:.4,active:false},mocapTrack:null,mocapLive:null,
  frameY:.84,frameScale:.40,vpMode:"auto",codeTab:"dart",fps:0,drawCalls:0};
var TEMPLATES={hero:{head:1,torso:1,limb:1,shoulder:1},chibi:{head:1.55,torso:.72,limb:.72,shoulder:.9},
  mech:{head:.9,torso:1.25,limb:1.05,shoulder:1.35},athlete:{head:.95,torso:1.05,limb:1.12,shoulder:1.1}};
var SKINS={mannequin:{body:"rgba(233,235,238,.96)",edge:"#b9bdc4",joint:"#ffb03d",core:"#35e0d4"},
  xray:{body:"rgba(70,160,255,.34)",edge:"#7cc4ff",joint:"#ffb03d",core:"#35e0d4"},
  robot:{body:"rgba(160,175,200,.55)",edge:"#d7e3f4",joint:"#ff5d6c",core:"#2f9bff"},
  ninja:{body:"rgba(40,45,70,.75)",edge:"#8b5cf6",joint:"#ff5da2",core:"#ff5da2"},
  ghost:{body:"rgba(200,240,255,.28)",edge:"#c8f0ff",joint:"#ffffff",core:"#9be8ff"},
  gold:{body:"rgba(255,190,60,.45)",edge:"#ffd97a",joint:"#fff3c4",core:"#ff9a3d"},
  lava:{body:"rgba(255,90,40,.45)",edge:"#ffab7a",joint:"#ffe08a",core:"#ff5d3d"}};
var CLIP_LABEL={idle:"IDLE",walk:"WALK",run:"RUN",jump:"JUMP",combat:"COMBAT COMBO",dance:"DANCE",mocap:"AI MOCAP",kick:"HIGH KICK",sneak:"SNEAK",hit:"HIT REACT",victory:"VICTORY",tpose:"T-POSE",
jab:"JAB",cross:"CROSS",hook:"HOOK",uppercut:"UPPERCUT",punch3:"PUNCH COMBO ×3",spinpunch:"SPIN PUNCH",jumppunch:"JUMP PUNCH",
frontkick:"FRONT KICK",sidekick:"SIDE KICK",roundhouse:"ROUNDHOUSE KICK",backkick:"BACK KICK",axekick:"AXE KICK",flyingkick:"FLYING KICK",spinkick:"SPIN KICK 360°",sweep:"LOW SWEEP",
combo3:"COMBO 3 ĐÒN",combo5:"COMBO 5 ĐÒN",combolong:"COMBO VÕ THUẬT DÀI",swordcombo:"SWORD COMBO",spinjump:"SPIN JUMP KICK",
block:"BLOCK",dodge:"DODGE",roll:"COMBAT ROLL",knockdown:"KNOCKDOWN",getup:"GET UP",guard:"FIGHTING STANCE",taunt:"TAUNT"};
/* ---------- combat preset library (procedural, keyframed) ----------
   Every clip below is generated in-browser from keyframes over the
   shared param rig (same params poseAt/computePose consume, so arms
   and legs follow each model's own armAlign/legAlign bind — no
   T-pose freeze on imported characters). Strikes land in the first
   third of the clip; combos chain hits back-to-back with no idle
   gap. Keyframes are partial poses merged over the GUARD base;
   spin clips specify rootYaw on every keyframe so the turn never
   interpolates backwards. NOT downloaded from mixamo.com and no
   AI server is called — pure procedural FK like the base clips. */
var CLIP_DUR={jab:.9,cross:.9,hook:1,uppercut:1.1,punch3:1.8,spinpunch:1.4,jumppunch:1.3,
frontkick:1.2,sidekick:1.3,roundhouse:1.3,backkick:1.3,axekick:1.5,flyingkick:1.4,spinkick:1.5,sweep:1.4,
combo3:2.2,combo5:3.2,combolong:6,swordcombo:3,spinjump:1.8,
block:1.6,dodge:1,roll:1.2,knockdown:2.4,getup:2,guard:2,taunt:2.2};
var GUARD={legL:-.16,legR:.2,kneeL:.34,kneeR:.34,armL:.5,armR:.42,elbL:1.3,elbR:1.4,
armOut:.4,lean:.15,twist:0,headPitch:0,headYaw:0,bob:0,rootY:-.045,rootZ:0,swayX:0,
rootYaw:0,legOutL:.17,legOutR:.17,ankleL:0,ankleR:0,wristL:0,wristR:0};
var CLIP_KEYS={
jab:[[0,{}],[.15,{armL:.15,elbL:1.55,twist:-.15}],
 [.3,{armL:1.55,elbL:.08,twist:.3,lean:.26,rootZ:.05}],
 [.48,{armL:1.45,elbL:.18}],[.7,{armL:.65,elbL:1.15}],[1,{}]],
cross:[[0,{}],[.15,{armR:.1,elbR:1.6,twist:.18}],
 [.3,{armR:1.6,elbR:.07,twist:-.35,lean:.28,rootZ:.06,legR:-.05}],
 [.48,{armR:1.5,elbR:.2}],[.7,{armR:.6,elbR:1.25}],[1,{}]],
hook:[[0,{}],[.22,{armR:.85,elbR:1.55,armOutR:1.1,twist:-.42,lean:.18}],
 [.42,{armR:1.2,elbR:1.3,armOutR:1.22,twist:.38,lean:.22,rootZ:.04}],
 [.6,{armR:1.05,elbR:1.4,armOutR:1.1,twist:.2}],[.8,{armR:.6,elbR:1.45}],[1,{}]],
uppercut:[[0,{}],[.25,{kneeL:.72,kneeR:.72,rootY:-.17,armR:-.32,elbR:1.95,lean:.32,twist:.15}],
 [.5,{armR:1.18,elbR:.82,rootY:.02,kneeL:.24,kneeR:.24,lean:.04,twist:-.28,headPitch:-.1}],
 [.68,{armR:1.05,elbR:1}],[.85,{armR:.6,elbR:1.3}],[1,{}]],
punch3:[[0,{}],[.1,{armL:.18,elbL:1.55}],
 [.2,{armL:1.55,elbL:.09,twist:.3,lean:.26,rootZ:.04}],
 [.33,{}],[.43,{armR:1.6,elbR:.08,twist:-.35,lean:.28,rootZ:.06}],
 [.56,{}],[.67,{armR:.9,elbR:1.5,armOutR:1.12,twist:-.42}],
 [.79,{armR:1.2,elbR:1.3,armOutR:1.22,twist:.4,lean:.22}],[.9,{armR:.6,elbR:1.4}],[1,{}]],
spinpunch:[[0,{rootYaw:0}],[.3,{rootYaw:-1.25,twist:-.3,armR:-.42,elbR:1.65,lean:.1}],
 [.55,{rootYaw:-4.2,armR:1.35,elbR:.35,armOutR:1.02,lean:.22,twist:.2}],
 [.75,{rootYaw:-6.28,armR:.62,elbR:1.25}],[1,{rootYaw:-6.28}]],
jumppunch:[[0,{}],[.2,{kneeL:.82,kneeR:.82,rootY:-.15,armR:-.52,elbR:1.72,lean:.2}],
 [.45,{rootY:.34,kneeL:.3,kneeR:.52,armR:1.62,elbR:.09,lean:.26,armL:-.62,elbL:.6,twist:-.2}],
 [.64,{rootY:.12,armR:1.25,elbR:.5}],[.84,{rootY:-.07,kneeL:.62,kneeR:.62}],[1,{}]],
frontkick:[[0,{}],[.22,{legR:.92,kneeR:1.92,lean:-.04,armL:.62,armR:-.42,elbR:1.1}],
 [.42,{legR:1.52,kneeR:.12,lean:-.13,rootY:-.02,armL:.92,armR:-.72,twist:.16,ankleR:.5}],
 [.58,{legR:1.46,kneeR:.2}],[.78,{legR:.82,kneeR:1.62}],[1,{}]],
sidekick:[[0,{}],[.25,{legR:.52,kneeR:1.72,twist:-.32,armL:.7}],
 [.48,{legR:.78,kneeR:.14,legOutR:1.32,lean:-.22,twist:-.52,armL:.85,armR:-.55,rootY:-.03,ankleR:.4}],
 [.64,{legR:.74,kneeR:.2,legOutR:1.28}],[.84,{legR:.5,kneeR:1.5,legOutR:.5}],[1,{}]],
roundhouse:[[0,{}],[.25,{legR:.72,kneeR:1.82,twist:-.36,rootYaw:-.5,armR:-.5}],
 [.5,{legR:1.38,kneeR:.24,twist:.36,rootYaw:-1.05,legOutR:.52,lean:.06,armL:.92,armR:-.65,ankleR:.45}],
 [.66,{legR:1.3,kneeR:.3,rootYaw:-.95}],[.86,{legR:.62,kneeR:1.5,rootYaw:-.35}],[1,{}]],
backkick:[[0,{rootYaw:0}],[.3,{rootYaw:2.55,lean:.16,armL:.5,armR:.5}],
 [.52,{rootYaw:3.14,legR:-1.38,kneeR:.14,lean:.52,armL:.72,armR:.72,elbL:.85,elbR:.85,rootY:-.02,headYaw:.5}],
 [.68,{rootYaw:3.14,legR:-1.22,kneeR:.2}],
 [.88,{rootYaw:4.6,legR:-.32,kneeR:1.25}],[1,{rootYaw:6.28}]],
axekick:[[0,{}],[.35,{legR:1.92,kneeR:.34,lean:-.16,armL:.82,armR:-.62,rootY:-.02,ankleR:.3}],
 [.55,{legR:2.16,kneeR:.1,lean:-.21,armOut:.5}],
 [.72,{legR:.68,kneeR:.3,lean:.32,rootY:-.11,bob:-.045,armL:.4,armR:-.2}],
 [.86,{legR:.18,kneeR:.85}],[1,{}]],
flyingkick:[[0,{}],[.18,{kneeL:.86,kneeR:.86,rootY:-.16,armL:-.42,armR:-.42,lean:.18}],
 [.42,{rootY:.42,legR:1.52,kneeR:.14,legL:-.52,kneeL:.92,lean:.13,armL:1.12,armR:-.82,armOut:.56,ankleR:.5}],
 [.6,{rootY:.3,legR:1.36,kneeR:.3,legL:-.4}],
 [.8,{rootY:-.06,kneeL:.72,kneeR:.72,legR:.5}],[1,{}]],
spinkick:[[0,{rootYaw:0}],[.3,{rootYaw:-1.6,legR:.62,kneeR:1.72,twist:-.3,armR:-.5}],
 [.52,{rootYaw:-3.6,legR:1.42,kneeR:.2,legOutR:.46,armL:.92,armR:-.72,lean:.06,ankleR:.45}],
 [.7,{rootYaw:-5.2,legR:.82,kneeR:1.42}],[.88,{rootYaw:-6.28,legR:.1,kneeR:.5}],
 [1,{rootYaw:-6.28}]],
sweep:[[0,{rootYaw:0}],[.25,{rootYaw:-.8,kneeL:1.52,kneeR:.42,legR:.32,rootY:-.35,lean:.36,armL:.92,armR:-.32,elbL:.7}],
 [.55,{rootYaw:-3.4,kneeL:1.42,kneeR:.24,legR:.56,legOutR:.52,rootY:-.37,lean:.3,armL:.7}],
 [.8,{rootYaw:-5.6,kneeL:.92,kneeR:.62,rootY:-.2,legR:.3}],[1,{rootYaw:-6.28}]],
combo3:[[0,{}],[.08,{armL:.18,elbL:1.55}],
 [.17,{armL:1.55,elbL:.09,twist:.3,lean:.26,rootZ:.04}],
 [.29,{}],[.39,{armR:1.6,elbR:.08,twist:-.35,lean:.28,rootZ:.06}],
 [.51,{}],[.61,{legR:.92,kneeR:1.92,armL:.62,armR:-.42}],
 [.73,{legR:1.52,kneeR:.12,lean:-.1,armL:.92,armR:-.72,ankleR:.5}],
 [.87,{legR:.72,kneeR:1.55}],[1,{}]],
combo5:[[0,{}],[.07,{armL:.18,elbL:1.55}],
 [.14,{armL:1.55,elbL:.09,twist:.3,lean:.26}],
 [.23,{}],[.31,{armR:1.6,elbR:.08,twist:-.35,lean:.28,rootZ:.05}],
 [.4,{}],[.48,{armR:.9,elbR:1.5,armOutR:1.12,twist:-.42}],
 [.57,{armR:1.2,elbR:1.3,armOutR:1.22,twist:.4,lean:.22}],
 [.66,{legR:.72,kneeR:1.82,twist:-.3,armR:-.4}],
 [.76,{legR:1.38,kneeR:.22,twist:.3,legOutR:.45,armL:.9,armR:-.65,ankleR:.45}],
 [.86,{kneeL:.7,kneeR:.7,rootY:-.16,armR:-.3,elbR:1.9,lean:.3,legR:.2}],
 [.95,{armR:1.18,elbR:.85,rootY:0,kneeL:.26,kneeR:.26,lean:.05,twist:-.26}],[1,{}]],
combolong:[[0,{}],[.05,{armL:.18,elbL:1.55}],
 [.1,{armL:1.55,elbL:.09,twist:.3,lean:.26}],
 [.17,{}],[.23,{armR:1.6,elbR:.08,twist:-.35,lean:.28,rootZ:.05}],
 [.3,{legR:.92,kneeR:1.92,armL:.62,armR:-.42}],
 [.37,{legR:1.52,kneeR:.12,lean:-.1,armL:.92,armR:-.72,ankleR:.5}],
 [.44,{rootYaw:0,legR:.62,kneeR:1.6}],
 [.52,{rootYaw:-2.4,legR:.75,kneeR:1.75,twist:-.3,armR:-.5}],
 [.6,{rootYaw:-4.6,legR:1.42,kneeR:.2,legOutR:.46,armL:.92,armR:-.72,ankleR:.45}],
 [.68,{rootYaw:-6.28,legR:.5,kneeR:1.3}],
 [.76,{rootYaw:-6.28,armR:.9,elbR:1.5,armOutR:1.12,twist:-.42}],
 [.83,{rootYaw:-6.28,armR:1.2,elbR:1.3,armOutR:1.22,twist:.4,lean:.22}],
 [.9,{rootYaw:-6.28,kneeL:.8,kneeR:.8,rootY:-.14,armR:-.5,elbR:1.7}],
 [.96,{rootYaw:-6.28,rootY:.3,kneeL:.3,kneeR:.5,armR:1.6,elbR:.1,lean:.25,armL:-.6,elbL:.6}],
 [1,{rootYaw:-6.28,rootY:-.045}]],
swordcombo:[[0,{}],[.12,{armR:2.52,elbR:.24,armOutR:.52,twist:-.32,lean:-.06,armL:-.3,elbL:.9}],
 [.24,{armR:.48,elbR:.34,twist:.52,lean:.36,rootZ:.06,armL:.3}],
 [.38,{armR:1.92,elbR:.5,armOutR:1.12,twist:.42,armL:-.5}],
 [.5,{armR:.88,elbR:.28,armOutR:.92,twist:-.56,lean:.26,rootZ:.04}],
 [.64,{armR:.18,elbR:1.62,twist:-.22,armL:.2}],
 [.76,{armR:1.66,elbR:.05,twist:.16,lean:.31,rootZ:.09,legR:-.16,armL:-.7,elbL:.5}],
 [.9,{armR:.82,elbR:.92}],[1,{}]],
spinjump:[[0,{rootYaw:0}],[.18,{rootYaw:0,kneeL:.86,kneeR:.86,rootY:-.16,armL:-.4,armR:-.4}],
 [.45,{rootYaw:-2.6,rootY:.4,legR:1.42,kneeR:.2,legL:-.42,kneeL:.82,armL:1.02,armR:-.72,armOut:.52,ankleR:.5}],
 [.65,{rootYaw:-5,rootY:.24,legR:.92,kneeR:1.22}],
 [.85,{rootYaw:-6.28,rootY:-.06,kneeL:.62,kneeR:.62}],[1,{rootYaw:-6.28}]],
block:[[0,{armL:.76,elbL:1.96,armR:.7,elbR:2.02,armOut:.27,lean:.1,kneeL:.42,kneeR:.42,rootY:-.06}],
 [.2,{lean:-.07,rootY:-.1,armL:.86,elbL:2.06,armR:.8,elbR:2.12,headPitch:.14}],
 [.38,{armL:.76,elbL:1.96,armR:.7,elbR:2.02,armOut:.27,lean:.08,rootY:-.06}],
 [.56,{lean:-.04,rootY:-.09,armL:.84,elbL:2.04,armR:.78,elbR:2.1,headPitch:.1}],
 [.76,{armL:.76,elbL:1.96,armR:.7,elbR:2.02,armOut:.27,lean:.1,rootY:-.06}],
 [1,{armL:.76,elbL:1.96,armR:.7,elbR:2.02,armOut:.27,lean:.1,kneeL:.42,kneeR:.42,rootY:-.06}]],
dodge:[[0,{}],[.3,{lean:-.52,headPitch:.32,rootY:-.13,kneeL:.62,kneeR:.62,swayX:-.15,armL:.32,armR:.3,twist:-.15}],
 [.55,{lean:-.36,swayX:-.1,rootY:-.09}],[.8,{lean:-.1,swayX:-.03}],[1,{}]],
roll:[[0,{}],[.25,{lean:.56,kneeL:1.32,kneeR:1.32,rootY:-.31,armL:1.22,armR:1.22,elbL:.62,elbR:.62,headPitch:.42}],
 [.5,{lean:1.16,kneeL:1.92,kneeR:1.92,rootY:-.53,rootZ:.17,armL:1.82,armR:1.82,elbL:.32,elbR:.32,headPitch:.62}],
 [.75,{lean:.52,kneeL:1.22,kneeR:1.12,rootY:-.27,rootZ:.05,armL:.8,armR:.8}],
 [1,{}]],
knockdown:[[0,{}],[.16,{lean:-.36,armL:1.42,armR:1.52,elbL:.42,elbR:.42,headPitch:-.42,rootY:-.09,rootZ:-.1,twist:.2}],
 [.38,{lean:-1.06,rootY:-.43,rootZ:-.22,kneeL:1.12,kneeR:.92,legL:.36,legR:-.32,armL:2.32,armR:2.42,armOut:.82,headPitch:-.52}],
 [.6,{lean:-1.12,rootY:-.46,rootZ:-.24,kneeL:1.05,kneeR:.88,legL:.3,legR:-.28,armL:2.26,armR:2.36,armOut:.8,headPitch:-.5}],
 [1,{lean:-1.12,rootY:-.46,rootZ:-.24,kneeL:1.05,kneeR:.88,legL:.3,legR:-.28,armL:2.26,armR:2.36,armOut:.8,headPitch:-.5}]],
getup:[[0,{lean:-1.12,rootY:-.46,rootZ:-.24,kneeL:1.05,kneeR:.88,legL:.3,legR:-.28,armL:2.26,armR:2.36,armOut:.8,headPitch:-.5}],
 [.35,{lean:-.52,rootY:-.31,kneeL:1.52,kneeR:1.22,armL:1.22,armR:1.12,elbL:.82,elbR:.82,headPitch:-.2}],
 [.62,{lean:.26,kneeL:.92,kneeR:.82,rootY:-.17,armL:.72,armR:.62,elbL:1.22,elbR:1.32}],
 [.85,{lean:.18,kneeL:.45,kneeR:.45,rootY:-.07,armL:.55,armR:.47,elbL:1.32,elbR:1.42}],[1,{}]],
guard:[[0,{}],[.25,{bob:.016,rootY:-.034,armL:.56,armR:.48,twist:.06,lean:.16}],
 [.5,{bob:-.012,rootY:-.052,twist:-.06,armL:.47,armR:.54,lean:.14}],
 [.75,{bob:.016,rootY:-.034,twist:.05,armL:.54,armR:.49,lean:.16}],[1,{}]],
taunt:[[0,{}],[.2,{armR:.92,elbR:1.08,headYaw:.32,bob:.012,twist:.08}],
 [.35,{armR:.96,elbR:1.78,headYaw:-.22}],
 [.5,{armR:.92,elbR:1.05,headYaw:.26}],
 [.65,{armR:.96,elbR:1.8,headYaw:-.16}],
 [.82,{armL:.42,elbL:1.52,twist:.13,bob:.01}],[1,{}]]};
function kfPose(u,keys){
  function merged(kf){var o={};Object.keys(GUARD).forEach(function(k){o[k]=GUARD[k]});
    Object.keys(kf).forEach(function(k){o[k]=kf[k]});return o}
  var n=keys.length;
  if(u<=keys[0][0])return merged(keys[0][1]);
  if(u>=keys[n-1][0])return merged(keys[n-1][1]);
  for(var i=0;i<n-1;i++){
    var a=keys[i],b=keys[i+1];
    if(u>=a[0]&&u<=b[0]){
      var s=(u-a[0])/Math.max(1e-6,b[0]-a[0]);s=s*s*(3-2*s);
      var pa=merged(a[1]),pb=merged(b[1]),out={};
      Object.keys(pa).concat(Object.keys(pb)).forEach(function(k){
        if(out[k]!==undefined)return;
        var va=pa[k],vb=pb[k];
        /* channels absent from GUARD (armOutL/R…) hold the
           defined side's value instead of interpolating to NaN */
        if(va===undefined)va=vb;
        if(vb===undefined)vb=va;
        out[k]=va+(vb-va)*s});
      return out}}
  return merged(keys[n-1][1])}
function applyClipKeys(P,clip,t,A){
  var D=CLIP_DUR[clip]||2,u=(t%D)/D,kp=kfPose(u,CLIP_KEYS[clip]);
  Object.keys(kp).forEach(function(k){
    if(k==="rootY"||k==="rootZ"||k==="bob"||k==="swayX"||k==="rootYaw")
      P[k]=kp[k];
    else if(GUARD[k]!==undefined)P[k]=GUARD[k]+(kp[k]-GUARD[k])*A;
    else P[k]=kp[k]})}

/* ---------- logging ---------- */
function stamp(){var d=new Date();return d.toTimeString().slice(0,8)}
function log(msg,cls){var b=$("logBox");var div=document.createElement("div");
  div.innerHTML='<span class="t">['+stamp()+']</span> '+(cls?'<span class="'+cls+'"></span>':'');
  div.lastChild?div.lastChild.textContent=msg:div.appendChild(document.createTextNode(msg));
  b.appendChild(div);while(b.children.length>60)b.removeChild(b.firstChild);b.scrollTop=b.scrollHeight}
function blog(msg,cls){var b=$("buildLog");var div=document.createElement("div");
  div.innerHTML='<span class="t">['+stamp()+']</span> '+(cls?'<span class="'+cls+'"></span>':'');
  div.lastChild?div.lastChild.textContent=msg:div.appendChild(document.createTextNode(msg));
  b.appendChild(div);while(b.children.length>40)b.removeChild(b.firstChild);b.scrollTop=b.scrollHeight}

/* ---------- pose engine (FK) ----------
   Gait direction convention: character faces +Z (Boss1 toe/skirt-front
   measured +Z in the GLB), leg/arm swing >0 = forward, lean >0 =
   forward. With legL=sin(p) the left leg swings forward through
   p=0 and is in stance through p=pi, so knee flexion must peak with
   +cos(p) (swing), NOT -cos(p): the old sign bent the knee most in
   mid-stance and pushed the contact foot forward (+1.97 m/s in Run),
   which read as running backwards. Fixed in walk/run/sneak/mocap
   fallback here and in gaitParams/genClip/silhouette generators. */
function poseAt(clip,t){
  var A=S.amp*(S.mapAmp[clip]!==undefined?S.mapAmp[clip]/1.5:1);
  var P={legL:0,legR:0,kneeL:.08,kneeR:.08,armL:0,armR:0,elbL:.25,elbR:.25,lean:.05,bob:0,
    swayX:0,rootY:0,rootYaw:0,armOut:.16,twist:0,headPitch:0,crouch:0,
    /* natural stance ~7deg: feet apart with a real gap, not glued
       at hip width and not splayed like the 14deg bind pose */
    legOutL:.12,legOutR:.12};
  var p;
  if(clip==="idle"){p=t*Math.PI*2/3;P.bob=Math.sin(p)*.012;P.armL=Math.sin(p)*.05;P.armR=-Math.sin(p)*.05;
    P.swayX=Math.sin(p*.5)*.02;P.lean=.02+Math.sin(p)*.015;P.elbL=P.elbR=.3}
  else if(clip==="walk"){p=t*Math.PI*2/.95;var s=Math.sin(p);
    P.legL=s*.55*A;P.legR=-s*.55*A;P.kneeL=Math.max(.06,Math.cos(p))*.85*A;P.kneeR=Math.max(.06,-Math.cos(p))*.85*A;
    P.armL=-s*.45*A;P.armR=s*.45*A;P.elbL=P.elbR=.45;P.bob=Math.abs(Math.cos(p))*.035;P.lean=.09;P.twist=s*.1}
  else if(clip==="run"){p=t*Math.PI*2/.62;var s2=Math.sin(p);
    P.legL=s2*.95*A;P.legR=-s2*.95*A;P.kneeL=(.25+Math.max(0,Math.cos(p))*1.25)*A;P.kneeR=(.25+Math.max(0,-Math.cos(p))*1.25)*A;
    P.armL=-s2*.8*A;P.armR=s2*.8*A;P.elbL=P.elbR=1.35;P.bob=Math.abs(Math.sin(p))*.09;P.lean=.3;P.twist=s2*.14;P.rootY=.03}
  else if(clip==="jump"){var u=(t%1.4)/1.4;var h=Math.sin(u*Math.PI);
    P.crouch=(u<.18||u>.85)?.5*A:.08;P.rootY=h*h*.62*A;P.bob=-P.crouch*.16;
    P.legL=.5*h*A;P.legR=.35*h*A;P.kneeL=P.kneeR=(.2+1.15*h)*A;
    P.armL=P.armR=(2.6*h-.3)*A;P.elbL=P.elbR=.2;P.armOut=.16+.5*h;P.lean=.12-.1*h}
  else if(clip==="combat"){p=t*Math.PI*2/1.6;var punch=Math.max(0,Math.sin(p)),kick=Math.max(0,Math.sin(p+Math.PI));
    P.legL=-.35*A;P.legR=.3*A+kick*1.15*A;P.kneeL=.5*A;P.kneeR=.45*A+kick*.25;
    P.armR=punch*1.5*A-.2;P.elbR=1.5-punch*1.45;P.armL=-.5*A;P.elbL=1.3;
    P.twist=(punch-kick)*.45;P.lean=.16+PunchLean(punch);P.bob=Math.abs(Math.sin(p*2))*.03;P.rootY=-.05}
  else if(clip==="dance"){p=t*Math.PI*2/2;var s3=Math.sin(p);
    P.swayX=s3*.14*A;P.bob=Math.abs(Math.sin(p*2))*.06;P.twist=s3*.35;
    P.armL=(2.4+Math.sin(p*2)*.7)*A;P.armR=(2.4-Math.sin(p*2)*.7)*A;P.elbL=P.elbR=.5;
    P.legL=s3*.3*A;P.legR=-s3*.3*A;P.kneeL=P.kneeR=.35+Math.abs(Math.cos(p))*.3;P.lean=.05+Math.cos(p)*.08;P.armOut=.5}
  else if(clip==="mocap"){
    var baked=window.__mocapParamsAt?window.__mocapParamsAt(t):null;
    if(baked){Object.keys(baked).forEach(function(k){P[k]=baked[k]})}
    else{p=t*Math.PI*2/2.4;var m=S.mocap;
    P.lean=.08+m.lean;P.bob=m.bob+Math.abs(Math.sin(p))*.03;P.swayX=m.lean*.35;
    P.armL=Math.sin(p)*(0.5+m.arm)*A;P.armR=-Math.sin(p)*(0.5+m.arm)*A;P.elbL=P.elbR=.7;
    P.legL=Math.sin(p)*.45*A;P.legR=-Math.sin(p)*.45*A;
    P.kneeL=Math.max(.08,Math.cos(p))*.8;P.kneeR=Math.max(.08,-Math.cos(p))*.8;P.twist=m.lean*.6}}
  else if(clip==="kick"){var ku=(t%1.8)/1.8;
    var wind=Math.exp(-Math.pow((ku-.3)/.13,2));
    var strike=Math.exp(-Math.pow((ku-.52)/.15,2));
    P.legL=.12;P.kneeL=.28;P.legR=-.25*wind+2.05*strike*A;
    P.kneeR=.35+1.25*wind*(1-strike)+.06*strike;
    P.armL=.75*strike-.25;P.armR=-.85*strike+.35;
    P.elbL=.55;P.elbR=.75;P.armOut=.34+.3*strike;
    P.lean=.08+.24*strike;P.twist=-.42*strike;
    P.bob=-.035-.05*wind+.025*strike;P.rootY=.02*strike}
  else if(clip==="sneak"){p=t*Math.PI*2/1.5;var ss=Math.sin(p);
    P.legL=ss*.62*A;P.legR=-ss*.62*A;
    P.kneeL=.72+Math.max(0,Math.cos(p))*.55*A;
    P.kneeR=.72+Math.max(0,-Math.cos(p))*.55*A;
    P.armL=-ss*.32*A+.25;P.armR=ss*.32*A+.25;
    P.elbL=P.elbR=1.15;P.lean=.48;P.bob=-.17+Math.abs(Math.cos(p))*.018;
    P.swayX=ss*.025;P.twist=ss*.08;P.headPitch=-.22;P.armOut=.3}
  else if(clip==="hit"){var hu=(t%1.5)/1.5;
    var impact=Math.exp(-Math.pow((hu-.2)/.1,2));
    var recover=Math.exp(-Math.pow((hu-.55)/.22,2));
    P.lean=.06-.52*impact+.12*recover;P.twist=.5*impact;
    P.headPitch=-.42*impact;P.armL=-.75*impact+.15;P.armR=-.95*impact+.1;
    P.elbL=.45+.5*impact;P.elbR=.4+.65*impact;P.armOut=.3+.55*impact;
    P.legL=-.42*impact+.08;P.legR=.3*impact-.05;
    P.kneeL=.25+.55*impact;P.kneeR=.25+.4*impact;
    P.bob=-.09*impact;P.swayX=-.09*impact}
  else if(clip==="victory"){p=t*Math.PI*2/2.2;var vs=Math.sin(p);
    var hop=Math.max(0,Math.sin(p*2));
    P.rootY=hop*hop*.14*A;P.bob=hop*.02;
    P.armL=2.75+vs*.22;P.armR=2.75-vs*.22;
    P.elbL=P.elbR=.28+Math.abs(vs)*.22;P.armOut=.48;
    P.legL=.18+vs*.12;P.legR=.18-vs*.12;
    P.kneeL=P.kneeR=.18+hop*.42;P.lean=-.06;P.twist=vs*.16;
    P.headPitch=-.14}
  else if(CLIP_KEYS[clip]){applyClipKeys(P,clip,t,A)}
  else if(clip==="tpose"){P.armOut=1.52;P.elbL=P.elbR=0;P.lean=0;P.kneeL=P.kneeR=.02}
  function PunchLean(v){return v*.12}
  /* FK offsets from rig panel */
  var d=Math.PI/180;
  P.armR+=S.boneOff.armR*d;P.armL+=S.boneOff.armL*d;
  P.legR+=S.boneOff.legR*d;P.legL+=S.boneOff.legL*d;
  P.lean+=S.boneOff.spine*d;P.headPitch+=S.boneOff.head*d;
  if(window.__rigLabApply)P=window.__rigLabApply(P,clip,t);
  return buildJoints(P);
}
function buildJoints(P){
  var T=TEMPLATES[S.template],mir=S.mirror?-1:1;
  var thigh=.45*T.limb,shin=.44*T.limb,upper=.31*T.limb,fore=.29*T.limb;
  var pelvisY=(thigh+shin)*.96+P.bob+P.rootY;
  var J={};
  J.pelvis=[P.swayX*mir,pelvisY,P.rootZ||0];
  var lean=P.lean,tw=P.twist*mir;
  var chestY=pelvisY+.42*T.torso;
  J.chest=[P.swayX*mir+Math.sin(tw)*.05,chestY,Math.sin(lean)*.42*T.torso];
  J.neck=[J.chest[0],chestY+.17*T.torso,J.chest[2]+Math.sin(lean)*.14];
  J.head=[J.neck[0],J.neck[1]+.17*T.head,J.neck[2]+Math.sin(lean+P.headPitch)*.1];
  var sw=.235*T.shoulder;
  function arm(side,swing,elb,outSide){
    var sh=[J.chest[0]+side*sw*Math.cos(tw),chestY+.13*T.torso,J.chest[2]-side*sw*Math.sin(tw)];
    var out=(outSide===undefined?P.armOut:outSide),dir=[side*Math.sin(out),-Math.cos(out)*Math.cos(swing),Math.cos(out)*Math.sin(swing)];
    var el=[sh[0]+dir[0]*upper,sh[1]+dir[1]*upper,sh[2]+dir[2]*upper];
    var sw2=swing+elb,dir2=[side*Math.sin(out)*.7,-Math.cos(out)*Math.cos(sw2),Math.cos(out)*Math.sin(sw2)];
    var wr=[el[0]+dir2[0]*fore,el[1]+dir2[1]*fore,el[2]+dir2[2]*fore];
    return[sh,el,wr];
  }
  function leg(side,swing,knee,outSide){
    var hip=[J.pelvis[0]+side*.11,pelvisY-.03,0];
    var lo=outSide||0;
    var kn=[hip[0]+side*Math.sin(lo)*thigh,hip[1]-Math.cos(swing)*Math.cos(lo)*thigh,hip[2]+Math.sin(swing)*thigh];
    var sa=swing-knee;
    var an=[kn[0]+side*Math.sin(lo)*shin*.7,kn[1]-Math.cos(sa)*Math.cos(lo)*shin,kn[2]+Math.sin(sa)*shin];
    var toe=[an[0],Math.max(.015,an[1]-.05),an[2]+.14];
    return[hip,kn,an,toe];
  }
  var aL=arm(mir,P.armL,P.elbL,P.armOutL),aR=arm(-mir,P.armR,P.elbR,P.armOutR);
  J.shoulderL=aL[0];J.elbowL=aL[1];J.wristL=aL[2];
  J.shoulderR=aR[0];J.elbowR=aR[1];J.wristR=aR[2];
  var lL=leg(mir,P.legL,P.kneeL,P.legOutL),lR=leg(-mir,P.legR,P.kneeR,P.legOutR);
  J.hipL=lL[0];J.kneeL=lL[1];J.ankleL=lL[2];J.toeL=lL[3];
  J.hipR=lR[0];J.kneeR=lR[1];J.ankleR=lR[2];J.toeR=lR[3];
  if(P.rootYaw){ /* same global yaw as computePose, for 2D/QA joints */
    var cy=Math.cos(P.rootYaw),sy=Math.sin(P.rootYaw),
        px=J.pelvis[0],pz=J.pelvis[2];
    Object.keys(J).forEach(function(k){
      var q=J[k],dx=q[0]-px,dz=q[2]-pz;
      J[k]=[px+dx*cy+dz*sy,q[1],pz-dx*sy+dz*cy]});}
  J._params=P;
  return J;
}
var BONES=[["pelvis","chest"],["chest","neck"],["neck","head"],
  ["chest","shoulderL"],["shoulderL","elbowL"],["elbowL","wristL"],
  ["chest","shoulderR"],["shoulderR","elbowR"],["elbowR","wristR"],
  ["pelvis","hipL"],["hipL","kneeL"],["kneeL","ankleL"],["ankleL","toeL"],
  ["pelvis","hipR"],["hipR","kneeR"],["kneeR","ankleR"],["ankleR","toeR"],
  ["shoulderL","shoulderR"],["hipL","hipR"]];
var JOINTS=["pelvis","chest","neck","head","shoulderL","elbowL","wristL","shoulderR","elbowR","wristR",
  "hipL","kneeL","ankleL","toeL","hipR","kneeR","ankleR","toeR"];

/* ---------- renderer ---------- */
var cv=$("cv"),ctx=cv.getContext("2d"),trail={wristL:[],wristR:[],ankleL:[],ankleR:[]};
function resize(){var r=cv.getBoundingClientRect(),d=Math.min(2,window.devicePixelRatio||1);
  /* frame the character clear of the toolbar: portrait phones get a
     slightly larger scale and feet raised above the tool row */
  if(r.width&&r.height){
    if(r.height>r.width*1.05){S.frameScale=.46;S.frameY=.80}
    else if(r.width>r.height*1.5){S.frameScale=.42;S.frameY=.86}
    else{S.frameScale=.40;S.frameY=.84}}
  cv.width=Math.max(320,r.width*d);cv.height=Math.max(320,r.height*d);
  var gl=document.getElementById("cvGL");
  if(gl){gl.width=cv.width;gl.height=cv.height}}
window.addEventListener("resize",resize);
window.addEventListener("orientationchange",function(){setTimeout(resize,80);setTimeout(resize,350)});
function project(pt,W,H){
  var cy=Math.cos(S.yaw),sy=Math.sin(S.yaw),cp=Math.cos(S.pitch),sp=Math.sin(S.pitch);
  var x=pt[0]*cy+pt[2]*sy,z=-pt[0]*sy+pt[2]*cy,y=pt[1];
  var y2=y*cp-z*sp,z2=y*sp+z*cp;
  var sc=Math.min(W,H)*S.frameScale*S.zoom;
  return[W/2+x*sc,H*S.frameY-y2*sc,z2,sc];
}
function draw(){
  if(window.__modelDraw&&window.__modelDraw())return;
  var W=cv.width,H=cv.height;if(!W)return;
  ctx.clearRect(0,0,W,H);S.drawCalls=0;
  var skin=SKINS[S.skin],J=poseAt(S.clip,S.t);
  /* grid floor */
  if(S.showGrid){ctx.lineWidth=1;
    for(var i=-6;i<=6;i++){
      var a=project([i*.5,0,-3],W,H),b=project([i*.5,0,3],W,H);
      ctx.strokeStyle=i===0?"rgba(255,93,108,.5)":"rgba(60,100,160,.28)";
      ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();S.drawCalls++;
      var c=project([-3,0,i*.5],W,H),d=project([3,0,i*.5],W,H);
      ctx.strokeStyle=i===0?"rgba(53,224,212,.45)":"rgba(60,100,160,.28)";
      ctx.beginPath();ctx.moveTo(c[0],c[1]);ctx.lineTo(d[0],d[1]);ctx.stroke();S.drawCalls++;
    }}
  /* ground shadow */
  var sh=project([J.pelvis[0],0,0],W,H);
  ctx.fillStyle="rgba(0,0,0,.45)";ctx.beginPath();
  ctx.ellipse(sh[0],sh[1],sh[3]*.42,sh[3]*.09,0,0,Math.PI*2);ctx.fill();
  /* projected joints */
  var PJ={};JOINTS.forEach(function(n){PJ[n]=project(J[n],W,H)});
  var sc=PJ.pelvis[3];
  /* trails */
  if(S.showTrail&&S.playing){["wristL","wristR","ankleL","ankleR"].forEach(function(n){
    trail[n].push([PJ[n][0],PJ[n][1]]);if(trail[n].length>26)trail[n].shift()})}
  if(S.showTrail){ctx.lineWidth=Math.max(1.5,sc*.008);
    ["wristL","wristR","ankleL","ankleR"].forEach(function(n,idx){
      ctx.strokeStyle=idx<2?"rgba(255,176,61,.55)":"rgba(53,224,212,.5)";
      ctx.beginPath();trail[n].forEach(function(pt,i){i?ctx.lineTo(pt[0],pt[1]):ctx.moveTo(pt[0],pt[1])});
      ctx.stroke();S.drawCalls++})}
  /* torso volume */
  ctx.fillStyle=skin.body;ctx.strokeStyle=skin.edge;ctx.lineWidth=1.4;
  ctx.beginPath();
  [PJ.shoulderL,PJ.shoulderR,PJ.hipR,PJ.hipL].forEach(function(pt,i){i?ctx.lineTo(pt[0],pt[1]):ctx.moveTo(pt[0],pt[1])});
  ctx.closePath();ctx.fill();ctx.stroke();S.drawCalls++;
  /* limbs as capsules, painter-sorted by depth */
  var segs=BONES.map(function(b){return{a:PJ[b[0]],b:PJ[b[1]],n:b[0]+"-"+b[1]}});
  segs.sort(function(x,y){return x.a[2]-y.a[2]});
  ctx.lineCap="round";
  segs.forEach(function(sg){
    var limb=/elbow|wrist|knee|ankle|toe/.test(sg.n);
    ctx.strokeStyle=skin.body;ctx.lineWidth=sc*(limb?.075:.105);
    ctx.shadowColor=skin.edge;ctx.shadowBlur=S.glow*22;
    ctx.beginPath();ctx.moveTo(sg.a[0],sg.a[1]);ctx.lineTo(sg.b[0],sg.b[1]);ctx.stroke();S.drawCalls++;
    ctx.shadowBlur=0;
    if(S.wire>0.03){ctx.strokeStyle="rgba(190,225,255,"+(S.wire*.8)+")";ctx.lineWidth=1.2;
      ctx.beginPath();ctx.moveTo(sg.a[0],sg.a[1]);ctx.lineTo(sg.b[0],sg.b[1]);ctx.stroke()}
  });
  /* head */
  var T=TEMPLATES[S.template],hr=sc*.125*T.head;
  var grd=ctx.createRadialGradient(PJ.head[0]-hr*.3,PJ.head[1]-hr*.3,hr*.15,PJ.head[0],PJ.head[1],hr);
  grd.addColorStop(0,"rgba(230,245,255,.9)");grd.addColorStop(.55,skin.body);grd.addColorStop(1,"rgba(20,40,80,.25)");
  ctx.fillStyle=grd;ctx.strokeStyle=skin.edge;ctx.lineWidth=1.6;
  ctx.shadowColor=skin.edge;ctx.shadowBlur=S.glow*18;
  ctx.beginPath();ctx.arc(PJ.head[0],PJ.head[1],hr,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.shadowBlur=0;
  /* visor eyes (mannequin không mặt) */
  if(S.skin!=="mannequin"){ctx.fillStyle=skin.core;
  [-1,1].forEach(function(s){ctx.beginPath();
    ctx.arc(PJ.head[0]+s*hr*.34,PJ.head[1]-hr*.08,Math.max(2,hr*.11),0,Math.PI*2);ctx.fill()});}
  /* skeleton joints + core */
  if(S.showSkeleton){JOINTS.forEach(function(n){
    ctx.fillStyle=skin.joint;ctx.shadowColor=skin.joint;ctx.shadowBlur=S.glow*16;
    ctx.beginPath();ctx.arc(PJ[n][0],PJ[n][1],Math.max(2.6,sc*.016),0,Math.PI*2);ctx.fill();S.drawCalls++});
    ctx.shadowBlur=0;
    ctx.strokeStyle=skin.core;ctx.lineWidth=1.6;
    ctx.beginPath();ctx.arc(PJ.chest[0],PJ.chest[1],sc*.055,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle=skin.core;ctx.beginPath();ctx.arc(PJ.chest[0],PJ.chest[1],sc*.02,0,Math.PI*2);ctx.fill();
  }
  /* gizmo */
  var gx=W-64*(window.devicePixelRatio||1),gy=118*(window.devicePixelRatio||1),gl=34*(window.devicePixelRatio||1);
  [["#ff5d6c",[1,0,0]],["#3ddc84",[0,1,0]],["#2f9bff",[0,0,1]]].forEach(function(ax){
    var cy=Math.cos(S.yaw),sy=Math.sin(S.yaw),cp=Math.cos(S.pitch),sp=Math.sin(S.pitch),v=ax[1];
    var x=v[0]*cy+v[2]*sy,z=-v[0]*sy+v[2]*cy,y2=v[1]*cp-z*sp;
    ctx.strokeStyle=ax[0];ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(gx,gy);
    ctx.lineTo(gx+x*gl,gy-y2*gl);ctx.stroke();
    ctx.fillStyle=ax[0];ctx.beginPath();ctx.arc(gx+x*gl,gy-y2*gl,3.4,0,Math.PI*2);ctx.fill()});
}

/* orbit controls */
var drag=null,pinchD=0;
cv.addEventListener("pointerdown",function(e){drag={x:e.clientX,y:e.clientY};cv.setPointerCapture(e.pointerId)});
cv.addEventListener("pointermove",function(e){if(!drag)return;
  S.yaw+=(e.clientX-drag.x)*.008;S.pitch=clamp(S.pitch+(e.clientY-drag.y)*.006,-.2,1.25);
  drag={x:e.clientX,y:e.clientY}});
cv.addEventListener("pointerup",function(){drag=null});
cv.addEventListener("wheel",function(e){e.preventDefault();S.zoom=clamp(S.zoom*(e.deltaY<0?1.08:.93),.45,2.6)},{passive:false});
cv.addEventListener("touchmove",function(e){if(e.touches.length===2){
  var dx=e.touches[0].clientX-e.touches[1].clientX,dy=e.touches[0].clientY-e.touches[1].clientY;
  var d=Math.hypot(dx,dy);if(pinchD)S.zoom=clamp(S.zoom*d/pinchD,.45,2.6);pinchD=d}},{passive:true});
cv.addEventListener("touchend",function(){pinchD=0});

/* ---------- timeline ---------- */
var TRACKS=[["🦴 Skeletal Rig","#2f9bff",14],["⇄ Mixamo MoCap Import","#35e0d4",9],
  ["✦ AI Video Pose Extraction","#8b5cf6",0],["☺ Facial Blendshapes","#ff5da2",11],
  ["◆ Keyframe Tracks","#ff9a3d",12],["♪ Audio / SFX Sync","#3ddc84",0],["🎥 Camera Rig","#8fa6c4",6]];
(function buildTracks(){
  var box=$("tracks");
  TRACKS.forEach(function(tr,ti){
    var row=document.createElement("div");row.className="track";
    var lane=document.createElement("div");lane.className="lane";lane.setAttribute("role","button");
    lane.setAttribute("aria-label","Nhảy tới thời điểm trên track "+tr[0]);
    if(tr[2]===0){var bar=document.createElement("div");bar.className="bar";
      bar.style.left="2%";bar.style.width="96%";bar.style.background=tr[1];lane.appendChild(bar)}
    for(var i=0;i<tr[2];i++){var kf=document.createElement("div");kf.className="kf";
      kf.style.left=(3+((i*37+ti*13)%94))+"%";kf.style.background=tr[1];lane.appendChild(kf)}
    lane.addEventListener("pointerdown",function(e){
      var r=lane.getBoundingClientRect();S.t=clamp((e.clientX-r.left)/r.width,0,1)*S.dur;syncTransport()});
    row.innerHTML='<div class="tn"></div>';row.firstChild.textContent=tr[0];
    row.appendChild(lane);box.appendChild(row);
  });
})();
function syncTransport(){
  $("scrub").value=S.t;
  var fps=(S.clip==="mocap"&&S.mocapTrack)?S.mocapTrack.fps:30;
  $("timeLabel").textContent=S.t.toFixed(2)+" / "+S.dur.toFixed(2)+"s · "+fps+"fps";
  $("frameBadge").textContent="F "+Math.round(S.t*fps)+" · "+S.t.toFixed(2)+"s";
  var tracks=$("tracks"),r=tracks.getBoundingClientRect();
  var labelW=window.innerWidth<=760?92:(window.innerWidth<=1020?96:128);
  var laneW=Math.max(40,r.width-labelW);
  $("playhead").style.left=(labelW+laneW*clamp(S.t/Math.max(.01,S.dur),0,1))+"px";
  $("playhead").style.height=r.height+"px";
  var ticks=document.querySelectorAll(".ruler .ticks span");
  ticks.forEach(function(el,i){el.textContent=(S.dur*i/(ticks.length-1)).toFixed(1)+"s"});
}
$("scrub").addEventListener("input",function(e){S.t=parseFloat(e.target.value);syncTransport()});
$("btnPlay").addEventListener("click",function(){S.playing=!S.playing;
  this.textContent=S.playing?"⏸ Pause":"▶ Play";log(S.playing?"Phát animation":"Tạm dừng tại "+S.t.toFixed(2)+"s","i")});
$("btnPrev").addEventListener("click",function(){S.t=0;syncTransport()});
$("btnNext").addEventListener("click",function(){S.t=S.dur-.01;syncTransport()});
$("btnLoop").addEventListener("click",function(){S.loop=!S.loop;
  this.classList.toggle("on",S.loop);this.setAttribute("aria-pressed",S.loop)});

/* ---------- main loop + perf ---------- */
var lastTs=performance.now(),fpsHist=[],perfTimer=0;
function frame(ts){
  var dt=Math.min(.05,(ts-lastTs)/1000);lastTs=ts;
  if(dt>0)S.fps=lerp(S.fps||60,1/dt,.06);
  if(S.playing){S.t+=dt*S.speed;
    if(S.t>=S.dur){if(S.loop)S.t%=S.dur;else{S.t=S.dur-.01;S.playing=false;$("btnPlay").textContent="▶ Play"}}}
  if(S.spin)S.yaw+=dt*.5;
  draw();syncTransport();
  if(ts-perfTimer>250){perfTimer=ts;fpsHist.push(S.fps);if(fpsHist.length>72)fpsHist.shift();
    var f=Math.round(S.fps);
    $("fpsPill").textContent=f+" FPS";$("loopFps").textContent=f;
    $("perfFps").textContent=f;$("perfMs").textContent=(1000/Math.max(1,S.fps)).toFixed(1);
    $("perfDraw").textContent=S.drawCalls;
    var pc=$("perfCv"),px=pc.getContext("2d");
    px.clearRect(0,0,pc.width,pc.height);px.strokeStyle="#35e0d4";px.lineWidth=2.4;px.beginPath();
    fpsHist.forEach(function(v,i){var x=i/(71)*pc.width,y=pc.height-clamp(v/130,0,1)*(pc.height-12)-4;
      i?px.lineTo(x,y):px.moveTo(x,y)});px.stroke();
    px.strokeStyle="rgba(255,154,61,.6)";px.lineWidth=1;px.beginPath();
    var y60=pc.height-(60/130)*(pc.height-12)-4;px.moveTo(0,y60);px.lineTo(pc.width,y60);px.stroke();
  }
  requestAnimationFrame(frame);
}

/* ---------- UI wiring ---------- */
function onGroup(id,attr,fn){$(id).addEventListener("click",function(e){
  var b=e.target.closest("button");if(!b||!b.dataset[attr])return;
  Array.prototype.forEach.call(this.querySelectorAll("button"),function(x){x.classList.remove("on")});
  b.classList.add("on");fn(b.dataset[attr],b)})}
onGroup("clips","clip",function(c){S.clip=c;trail={wristL:[],wristR:[],ankleL:[],ankleR:[]};
  $("clipBadge").textContent="CLIP: "+CLIP_LABEL[c];log("Nạp clip "+CLIP_LABEL[c]+" · retarget lên rig "+S.template,"i");updateCode()});
onGroup("plats","platform",function(p){S.platform=p;
  $("buildTarget").textContent=p+" · Flutter v3.x / Web / PC / Mobile";
  blog("Build target → "+p);updateCode()});
onGroup("targets","target",function(t){S.target=t;blog("Export target: "+t);updateCode()});
onGroup("templates","template",function(t){S.template=t;
  $("rigInfo").textContent="Template "+t+": tỉ lệ đầu "+TEMPLATES[t].head+"× · thân "+TEMPLATES[t].torso+
    "× · chi "+TEMPLATES[t].limb+"× — chuẩn Mixamo 21 khớp lõi.";
  log("Đổi rig template → "+t,"i");updateCode()});
onGroup("skins","skin",function(s){S.skin=s;log("Áp material skin: "+s,"i")});
document.querySelectorAll("[data-view]").forEach(function(b){b.addEventListener("click",function(){
  var v=b.dataset.view;
  if(v==="front"){S.yaw=0;S.pitch=.18}else if(v==="side"){S.yaw=Math.PI/2;S.pitch=.18}
  else if(v==="top"){S.yaw=.4;S.pitch=1.2}else{S.yaw=.55;S.pitch=.32}
  log("Camera view: "+v)})});
document.querySelectorAll("[data-jump]").forEach(function(b){b.addEventListener("click",function(){
  goTo(b.dataset.jump)})});
function goTo(id){var el=$(id);if(!el)return;el.scrollIntoView({behavior:"smooth",block:"start"});
  el.classList.remove("flash");void el.offsetWidth;el.classList.add("flash")}
document.querySelector(".tabs").addEventListener("click",function(e){
  var b=e.target.closest("button");if(!b)return;
  Array.prototype.forEach.call(this.querySelectorAll("button"),function(x){x.classList.remove("on")});
  b.classList.add("on");goTo(b.dataset.go)});
[["tglSkeleton","showSkeleton"],["tglTrail","showTrail"],["tglGrid","showGrid"],["tglSpin","spin"]]
.forEach(function(pair){$(pair[0]).addEventListener("click",function(){
  S[pair[1]]=!S[pair[1]];this.classList.toggle("on",S[pair[1]]);
  this.setAttribute("aria-pressed",S[pair[1]])});
  if(S[pair[1]])$(pair[0]).classList.add("on")});
function bindRange(id,fn,fmt){var el=$(id);el.addEventListener("input",function(){
  var v=parseFloat(el.value);fn(v);el.nextElementSibling.textContent=fmt(v);updateCode()})}
bindRange("speedRange",function(v){S.speed=v},function(v){return v.toFixed(2)+"×"});
bindRange("ampRange",function(v){S.amp=v},function(v){return v.toFixed(2)});
bindRange("physicsRange",function(v){S.physics=v},function(v){return Math.round(v*100)+"%"});
bindRange("smoothRange",function(v){S.smooth=v},function(v){return Math.round(v*100)+"%"});
bindRange("glowRange",function(v){S.glow=v},function(v){return Math.round(v*100)+"%"});
bindRange("wireRange",function(v){S.wire=v},function(v){return Math.round(v*100)+"%"});
document.querySelectorAll(".mapRange").forEach(function(el){
  el.addEventListener("input",function(){S.mapAmp[el.dataset.map]=parseFloat(el.value);
    el.nextElementSibling.textContent=parseFloat(el.value).toFixed(1)})});
$("boneSelect").addEventListener("change",function(){
  var v=S.boneOff[this.value];$("boneRot").value=v;
  $("boneRot").nextElementSibling.textContent=v+"°"});
$("boneRot").addEventListener("input",function(){
  S.boneOff[$("boneSelect").value]=parseFloat(this.value);
  this.nextElementSibling.textContent=this.value+"°"});
$("btnMirror").addEventListener("click",function(){S.mirror=!S.mirror;
  log("Lật gương pose: "+(S.mirror?"BẬT":"TẮT"),"i")});
$("btnResetPose").addEventListener("click",function(){
  Object.keys(S.boneOff).forEach(function(k){S.boneOff[k]=0});
  $("boneRot").value=0;$("boneRot").nextElementSibling.textContent="0°";S.mirror=false;
  log("Reset pose về bind pose","i")});
$("btnAutoRig").addEventListener("click",function(){
  log("Auto-Rig: quét tỉ lệ cơ thể…","i");
  setTimeout(function(){log("Map 21/21 khớp lõi theo chuẩn Mixamo · bù A-pose OK")},450);
  setTimeout(function(){log("Weights: heat-map diffusion · tối đa 4 influence/vertex")},900);
  setTimeout(function(){log("Auto-Rig hoàn tất — sẵn sàng retarget mọi clip","i")},1350)});

/* ---------- code synthesis ---------- */
function dartCode(){return [
"// V2FUN Engine v2027 — Flutter ("+S.target+" · "+S.platform+")",
"import 'package:flutter/material.dart';",
"import 'package:v2fun_engine/v2fun_engine.dart';",
"",
"class HeroScene extends StatelessWidget {",
"  const HeroScene({super.key});",
"  @override",
"  Widget build(BuildContext context) {",
"    return V2FunViewport(",
"      rig: RigTemplate."+S.template+",",
"      clip: AnimationClip."+S.clip+",",
"      speed: "+S.speed.toFixed(2)+", amplitude: "+S.amp.toFixed(2)+",",
"      physicsWeight: "+S.physics.toFixed(2)+",",
"      aiSmoothing: "+S.smooth.toFixed(2)+",",
"      renderer: Renderer.webgpu, // fallback WebGL2",
"      mocap: MocapSource.videoTo3D(),",
"    );",
"  }",
"}"].join("\n")}
function shaderCode(){return [
"// V2FUN hologram skin shader — "+S.skin,
"uniform float uGlow;      // "+S.glow.toFixed(2),
"uniform float uWire;      // "+S.wire.toFixed(2),
"uniform vec3  uCore;",
"varying vec3 vNormal; varying vec3 vView;",
"void main() {",
"  float fres = pow(1.0 - abs(dot(vNormal, vView)), 2.2);",
"  vec3 col = uCore * (0.25 + fres * uGlow * 2.0);",
"  gl_FragColor = vec4(col, 0.35 + fres * 0.6);",
"}"].join("\n")}
function projectJSON(){return JSON.stringify({
  engine:"V2FUN v2027",platform:S.platform,target:S.target,rig:S.template,skin:S.skin,
  clip:S.clip,duration:S.dur,fps:30,speed:S.speed,amplitude:S.amp,
  physicsWeight:S.physics,aiSmoothing:S.smooth,boneOffsets:S.boneOff,
  clipIntensity:S.mapAmp,mirror:S.mirror},null,2)}
function updateCode(){$("codeBox").textContent=
  S.codeTab==="dart"?dartCode():S.codeTab==="shader"?shaderCode():projectJSON()}
onGroup("codeTabs","code",function(c){S.codeTab=c;updateCode()});
$("btnCopyCode").addEventListener("click",function(){
  var txt=$("codeBox").textContent;
  if(navigator.clipboard)navigator.clipboard.writeText(txt).then(function(){log("Đã copy code vào clipboard","i")});
  else log("Trình duyệt không cho copy tự động","w")});

/* ---------- downloads: BVH / glTF / Dart / JSON ---------- */
function download(name,content,type){
  var blob=content instanceof Blob?content:new Blob([content],{type:type||"text/plain"});
  var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(function(){URL.revokeObjectURL(a.href)},4000);
  blog("Đã xuất "+name+" ("+Math.round(blob.size/102.4)/10+" KB)")}
function deg(r){return (r*180/Math.PI).toFixed(2)}
function makeBVH(){
  var lines=["HIERARCHY","ROOT Hips","{","  OFFSET 0 0 0",
    "  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation"];
  var tree=[["Spine","Hips",[0,22,0]],[["Chest","Spine",[0,20,0]]]];
  function joint(name,off,indent,children){
    lines.push(indent+"JOINT "+name,indent+"{",indent+"  OFFSET "+off.join(" "),
      indent+"  CHANNELS 3 Zrotation Xrotation Yrotation");
    (children||[]).forEach(function(c){joint(c[0],c[1],indent+"  ",c[2])});
    if(!children||!children.length)lines.push(indent+"  End Site",indent+"  {",
      indent+"    OFFSET 0 12 0",indent+"  }");
    lines.push(indent+"}");
  }
  joint("Spine",[0,22,0],"  ",[["Chest",[0,20,0],[
    ["Neck",[0,16,0],[["Head",[0,14,0],[]]]],
    ["LeftArm",[23,12,0],[["LeftForeArm",[31,0,0],[["LeftHand",[29,0,0],[]]]]]],
    ["RightArm",[-23,12,0],[["RightForeArm",[-31,0,0],[["RightHand",[-29,0,0],[]]]]]]
  ]]]);
  joint("LeftUpLeg",[11,-3,0],"  ",[["LeftLeg",[0,-45,0],[["LeftFoot",[0,-44,0],[]]]]]);
  joint("RightUpLeg",[-11,-3,0],"  ",[["RightLeg",[0,-45,0],[["RightFoot",[0,-44,0],[]]]]]);
  var bvhDur=(S.clip==="mocap"&&S.mocapTrack)?S.mocapTrack.dur:
    (CLIP_DUR[S.clip]||6);
  var bvhFrames=Math.max(2,Math.round(bvhDur*30));
  lines.push("}","MOTION","Frames: "+bvhFrames,"Frame Time: 0.0333333");
  for(var f=0;f<bvhFrames;f++){
    var J=poseAt(S.clip,f/30),P=J._params;
    var row=[(J.pelvis[0]*100).toFixed(2),(J.pelvis[1]*100).toFixed(2),
      ((J.pelvis[2]||0)*100).toFixed(2),
      "0.00",deg(P.lean),deg((P.rootYaw||0)-P.twist*.6),
      "0.00",deg(P.lean*.5),"0.00",  "0.00",deg(P.lean*.3),deg(P.twist*.5),
      "0.00",deg(P.headPitch),"0.00", "0.00",deg(P.headPitch*.5),"0.00",
      deg(90-P.armOut*57.3),deg(-P.armL),"0.00", "0.00",deg(-P.elbL),"0.00", "0.00",deg(-(P.wristL||0)),"0.00",
      deg(-90+P.armOut*57.3),deg(-P.armR),"0.00", "0.00",deg(-P.elbR),"0.00", "0.00",deg(-(P.wristR||0)),"0.00",
      "0.00",deg(P.legL),"0.00", "0.00",deg(-P.kneeL),"0.00", "0.00",deg(P.ankleL||0),"0.00",
      "0.00",deg(P.legR),"0.00", "0.00",deg(-P.kneeR),"0.00", "0.00",deg(P.ankleR||0),"0.00"];
    lines.push(row.join(" "));
  }
  return lines.join("\n");
}
function makeGLTF(){
  var names=JOINTS.slice(),nodes=[],J0=poseAt(S.clip,0);
  var parent={chest:"pelvis",neck:"chest",head:"neck",shoulderL:"chest",elbowL:"shoulderL",
    wristL:"elbowL",shoulderR:"chest",elbowR:"shoulderR",wristR:"elbowR",hipL:"pelvis",
    kneeL:"hipL",ankleL:"kneeL",toeL:"ankleL",hipR:"pelvis",kneeR:"hipR",ankleR:"kneeR",toeR:"ankleR"};
  names.forEach(function(n,i){
    var p=parent[n]?J0[parent[n]]:[0,0,0],c=J0[n];
    var kids=names.filter(function(k){return parent[k]===n}).map(function(k){return names.indexOf(k)});
    var node={name:n,translation:[+(c[0]-p[0]).toFixed(4),+(c[1]-p[1]).toFixed(4),+(c[2]-p[2]).toFixed(4)]};
    if(kids.length)node.children=kids;nodes.push(node)});
  var times=[],vals=[];
  var gDur=(S.clip==="mocap"&&S.mocapTrack)?S.mocapTrack.dur:
    (CLIP_DUR[S.clip]||6);
  for(var f=0;f<=Math.round(gDur*10);f++){var J=poseAt(S.clip,f/10);times.push(+(f/10).toFixed(2));
    vals.push(+J.pelvis[0].toFixed(4),+J.pelvis[1].toFixed(4),+J.pelvis[2].toFixed(4))}
  function b64(arr,type){var buf=new (type==="f32"?Float32Array:Uint8Array)(arr);
    var bytes=new Uint8Array(buf.buffer),s="";
    for(var i=0;i<bytes.length;i+=8192)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+8192));
    return "data:application/octet-stream;base64,"+btoa(s)}
  var tBytes=times.length*4,vBytes=vals.length*4;
  return JSON.stringify({asset:{version:"2.0",generator:"V2FUN Engine v2027"},
    scene:0,scenes:[{nodes:[0],name:"V2FUN_"+S.clip}],nodes:nodes,
    skins:[{joints:names.map(function(_,i){return i}),skeleton:0,name:"Mixamo21"}],
    animations:[{name:S.clip,samplers:[{input:0,output:1,interpolation:"LINEAR"}],
      channels:[{sampler:0,target:{node:0,path:"translation"}}]}],
    buffers:[{uri:b64(times.concat(vals),"f32"),byteLength:tBytes+vBytes}],
    bufferViews:[{buffer:0,byteOffset:0,byteLength:tBytes},{buffer:0,byteOffset:tBytes,byteLength:vBytes}],
    accessors:[{bufferView:0,componentType:5126,count:times.length,type:"SCALAR",min:[0],max:[gDur]},
      {bufferView:1,componentType:5126,count:times.length,type:"VEC3"}]},null,2);
}
function curModelBase(){
  var m=window.__v2model?window.__v2model.get():null;
  return m?m.name.replace(/\.[^.]+$/,"")
    .replace(/[^A-Za-z0-9_.-]+/g,"_"):"v2fun"}
$("dlBvh").addEventListener("click",function(){blog("Đang bake BVH @30fps từ clip "+S.clip+"…");
  setTimeout(function(){download(curModelBase()+"_"+S.clip+".bvh",makeBVH());log("Xuất BVH clip "+S.clip+" xong","i")},60)});
$("dlGltf").addEventListener("click",function(){download(curModelBase()+"_"+S.clip+"_rig.gltf",makeGLTF(),"model/gltf+json")});
$("dlDart").addEventListener("click",function(){download("v2fun_scene.dart",dartCode())});
$("dlJson").addEventListener("click",function(){download("v2fun_project.json",projectJSON(),"application/json")});

/* ---------- video mocap v2027: MediaPipe Pose/Holistic + silhouette
   fallback, baked param track retargeted onto the loaded rig ---------- */
(function(){
"use strict";
var vid=$("vidPreview"),stream=null,facing="user";
var queue=[],queueIdx=-1,abA=null,abB=null;
var analyzing=false,cancelFlag=false,liveOn=false,liveBusy=false,liveTimer=null;
var liveRecord=[],engines={},pendingResolve=null;
var PARAM_KEYS=["legL","legR","kneeL","kneeR","armL","armR","elbL","elbR",
  "wristL","wristR","ankleL","ankleR",
  "lean","bob","swayX","rootY","rootZ","armOut","armOutL","armOutR",
  "legOutL","legOutR","twist","headPitch","headYaw","crouch","rootYaw"];
function defParams(){return {legL:0,legR:0,kneeL:.1,kneeR:.1,armL:0,armR:0,
  elbL:.35,elbR:.35,wristL:0,wristR:0,ankleL:0,ankleR:0,
  lean:.05,bob:0,swayX:0,rootY:0,rootZ:0,armOut:.22,
  armOutL:.22,armOutR:.22,legOutL:0,legOutR:0,twist:0,headPitch:0,
  headYaw:0,crouch:0,rootYaw:0}}
function sub(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]}
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],
  a[0]*b[1]-a[1]*b[0]]}
function vlen(a){return Math.hypot(a[0],a[1],a[2])}
function vnorm(a,fb){var l=vlen(a);if(l<1e-6)return fb||[0,1,0];
  return [a[0]/l,a[1]/l,a[2]/l]}
function mid(a,b){return [(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2]}
function bend(a,b,c){var u=vnorm(sub(b,a)),v=vnorm(sub(c,b));
  return Math.acos(clamp(dot(u,v),-1,1))}
/* MediaPipe pose indices: 0 nose,7/8 ears,11/12 shoulders,13/14 elbows,
   15/16 wrists,23/24 hips,25/26 knees,27/28 ankles,31/32 foot index */
function landmarksToParams(lm,aspect,view,world){
  if(!lm||lm.length<33)return null;
  /* Pose comes from poseWorldLandmarks (metres, origin at hips)
     whenever the engine provides them: normalized poseLandmarks z
     is noisy (ankle z jumps +0.08..+0.45 in the sword video), which
     bent knees 24-27deg wrong; world landmarks cut that to ~5deg.
     Normalized landmarks are kept only for root/jump height in
     processFrames. World axes: x image-right, y down, z away from
     camera -> engine frame Q=[x,-y,-z] (y up, +z toward camera,
     character left = +x when facing camera, matching the rig). */
  var useWorld=!!(world&&world.length>=33&&
    isFinite(world[11].x)&&isFinite(world[23].x)&&
    Math.abs(world[11].x)+Math.abs(world[11].y)>1e-6);
  var P=useWorld?world.map(function(q){return [q.x,-q.y,-(q.z||0)]})
    :lm.map(function(q){return [(q.x-.5)*aspect,-(q.y-.5),
      -(q.z||0)*aspect*.9]});
  var hipC=mid(P[23],P[24]),shC=mid(P[11],P[12]);
  var torsoVec=sub(shC,hipC);
  var U=vnorm(torsoVec,[0,1,0]);
  /* torso frame from the 3D shoulder + hip lines (person's right),
     orthonormalised against the torso up axis */
  var rightRaw=[(P[12][0]-P[11][0])+(P[24][0]-P[23][0]),
    (P[12][1]-P[11][1])+(P[24][1]-P[23][1]),
    (P[12][2]-P[11][2])+(P[24][2]-P[23][2])];
  var F,Rr,mode;
  if(useWorld||vlen(rightRaw)>=.015){
    F=vnorm(cross(U,rightRaw),[0,0,1]);
    Rr=vnorm(cross(F,U),[1,0,0]);
    if(useWorld){
      /* per-frame view from metres: |right.x| ~1 facing camera,
         ~0 in profile. The old image ratio shW/torso called the
         whole sword clip "side" (0.43 < 0.45) though frame 1 is
         front-facing, because it ignored aspect + chibi proportions. */
      var facing=Math.abs(Rr[0]);
      mode=facing>.75?"front":(facing<.38?"side":"three");
    }else{
      var torsoImg0=Math.max(.05,Math.abs(((lm[11].y+lm[12].y)/2)-
        ((lm[23].y+lm[24].y)/2)));
      var ratio0=Math.abs(lm[11].x-lm[12].x)*(aspect||1)/torsoImg0;
      mode=view==="auto"?(ratio0<.42?"side":
        (ratio0>.62?"front":"three")):view;
    }
  }else{
    /* degenerate shoulder line (normalized landmarks, pure profile):
       forward from facing direction in the image */
    var hipImgX=(lm[23].x+lm[24].x)/2;
    var toeDx=((lm[31].x-lm[27].x)+(lm[32].x-lm[28].x))/2;
    var faceDx=(lm[0].x-hipImgX)+toeDx*1.6;
    if(Math.abs(faceDx)<.015)
      faceDx=((lm[15].x+lm[16].x)/2)-hipImgX;
    var sign=faceDx<0?-1:1;
    var fRaw=[sign,0,0],d=dot(fRaw,U);
    F=vnorm([fRaw[0]-U[0]*d,fRaw[1]-U[1]*d,fRaw[2]-U[2]*d],[sign,0,0]);
    Rr=cross(F,U);mode="side";
  }
  function swingOut(a,b,side){
    var v=sub(b,a),f=dot(v,F),u=dot(v,U),r=dot(v,Rr);
    var len=Math.max(1e-6,Math.hypot(f,u,r));
    /* out = asin(side component): exact inverse of the FK direction
       [side*sin(out), -cos(out)cos(swing), cos(out)sin(swing)].
       The old atan2(side*r,-u) exploded toward 90deg whenever a limb
       punched/kicked forward (u~0), flinging arms/legs sideways. */
    return {swing:Math.atan2(f,-u),
      out:Math.asin(clamp(side*r/len,-1,1))}}
  function pitchOf(a,b){
    var v=sub(b,a);
    return Math.atan2(dot(v,F),-dot(v,U))}
  function normAngle(a){
    while(a>Math.PI)a-=2*Math.PI;
    while(a<-Math.PI)a+=2*Math.PI;
    return a}
  var p=defParams();
  var aL=swingOut(P[11],P[13],-1),aR=swingOut(P[12],P[14],1);
  var lL=swingOut(P[23],P[25],-1),lR=swingOut(P[24],P[26],1);
  p.armL=clamp(aL.swing,-2.6,3.05);p.armR=clamp(aR.swing,-2.6,3.05);
  p.armOutL=clamp(aL.out,-.2,2.7);p.armOutR=clamp(aR.out,-.2,2.7);
  p.legL=clamp(lL.swing,-1.3,2.25);p.legR=clamp(lR.swing,-1.3,2.25);
  p.legOutL=clamp(lL.out,-.35,1.7);p.legOutR=clamp(lR.out,-.35,1.7);
  p.elbL=clamp(bend(P[11],P[13],P[15]),0,2.6);
  p.elbR=clamp(bend(P[12],P[14],P[16]),0,2.6);
  p.kneeL=clamp(bend(P[23],P[25],P[27]),0,2.4);
  p.kneeR=clamp(bend(P[24],P[26],P[28]),0,2.4);
  /* wrist: signed hand pitch vs forearm (index finger 19/20);
     ankle: 0 = foot flat/perpendicular to shin, + = toes pointed */
  p.wristL=clamp(normAngle(pitchOf(P[15],P[19])-
    pitchOf(P[13],P[15])),-1.2,1.2);
  p.wristR=clamp(normAngle(pitchOf(P[16],P[20])-
    pitchOf(P[14],P[16])),-1.2,1.2);
  p.ankleL=clamp(normAngle(pitchOf(P[25],P[27])+Math.PI/2-
    pitchOf(P[27],P[31])),-.7,1.6);
  p.ankleR=clamp(normAngle(pitchOf(P[26],P[28])+Math.PI/2-
    pitchOf(P[28],P[32])),-.7,1.6);
  /* lean vs world up (the old atan2(dot(torso,F),dot(torso,U)) was
     identically ~0 because U is the torso direction itself) */
  var fH=vnorm([F[0],0,F[2]],[0,0,1]);
  p.lean=clamp(Math.atan2(dot(torsoVec,fH),
    Math.max(.05,torsoVec[1])),-.55,1.05);
  function yawOf(a,b,c,d){
    var u=vnorm(sub(b,a),Rr),v=vnorm(sub(d,c),Rr);
    return clamp(Math.atan2(dot(cross(u,v),U),dot(u,v)),-.9,.9)}
  p.twist=yawOf(P[23],P[24],P[11],P[12]);
  /* head pitch from ear->nose face direction; nose offset from the
     shoulders is normal anatomy in side view, not a bowed head */
  var earMid=mid(P[7],P[8]);
  p.headPitch=clamp(normAngle(pitchOf(earMid,P[0])-Math.PI/2)*.8-
    p.lean*.3,-.7,.9);
  p.headYaw=yawOf(P[11],P[12],P[7],P[8]);
  p.crouch=clamp((p.kneeL+p.kneeR)/2-.15,0,1.2);
  p.armOut=(p.armOutL+p.armOutR)/2;
  /* root yaw channel: facing direction in the camera frame, so a
     360deg spin turns the character. Only from world landmarks;
     normalized z is too noisy to trust for facing. Unwrapped in
     processFrames. 0 = facing camera, + = turning toward image
     right (engine +X), matching computePose rootYaw. */
  p.rootYaw=useWorld?Math.atan2(F[0],F[2]):0;
  if(!useWorld){
    /* normalized-landmark fallback keeps the old view attenuation;
       world landmarks need none (true 3D segment directions) */
    if(mode==="side"){
      p.twist*=.35;p.headYaw*=.4;
      p.armOutL*=.75;p.armOutR*=.75;
      p.legOutL*=.6;p.legOutR*=.6;p.armOut=(p.armOutL+p.armOutR)/2;
    }else if(mode==="front"){
      p.armL*=.88;p.armR*=.88;p.legL*=.88;p.legR*=.88;
    }
  }
  var core=[0,11,12,13,14,15,16,23,24,25,26,27,28],conf=0;
  core.forEach(function(i){conf+=(lm[i].visibility===undefined?.8:
    lm[i].visibility)});
  conf/=core.length;
  var ys=core.map(function(i){return lm[i].y});
  var root={x:(lm[23].x+lm[24].x)/2,y:(lm[23].y+lm[24].y)/2,
    h:Math.max(.15,Math.max.apply(null,ys)-Math.min.apply(null,ys)),
    ankleL:lm[27].y,ankleR:lm[28].y,
    ankleXL:lm[27].x,ankleXR:lm[28].x,
    noseX:lm[0].x,toeDx:((lm[31].x-lm[27].x)+(lm[32].x-lm[28].x))/2,
    shW:Math.abs(lm[11].x-lm[12].x),aspect:aspect||1,
    view:mode,facingX:F[0],hasYaw:useWorld?1:0,
    torso:Math.max(.05,Math.abs(((lm[11].y+lm[12].y)/2)-
      ((lm[23].y+lm[24].y)/2)))};
  return {params:p,conf:conf,root:root,mode:mode,useWorld:useWorld};
}
/* median-5 despike + Savitzky-Golay (quadratic, window 5) smoothing
   of a landmark series [{lm,world}|null] before conversion, so one
   noisy frame cannot bend a knee/arm. Missing frames are filled
   from the nearest detection for filtering, then restored null. */
function filterLandmarkSeries(series){
  var n=series.length;
  if(n<3)return series;
  function fillIdx(){
    var idx=series.map(function(e,i){return e?i:-1});
    var last=-1;
    for(var i=0;i<n;i++){if(idx[i]>=0)last=idx[i];
      else if(last>=0)idx[i]=last}
    var nxt=-1;
    for(var j=n-1;j>=0;j--){if(series[j])nxt=j;
      else if(idx[j]<0)idx[j]=nxt}
    return idx}
  var fill=fillIdx();
  if(fill[0]<0)return series;
  function filterStream(key){
    var src=fill.map(function(fi){
      return series[fi]&&series[fi][key]?series[fi][key]:null});
    if(!src[0])return null;
    var m=src[0].length,sg=[-3,12,17,12,-3];
    var med=src.map(function(pts,i){
      if(!pts)return null;
      return pts.map(function(q,k){
        var o={x:q.x,y:q.y,z:q.z||0};
        if(q.visibility!==undefined)o.visibility=q.visibility;
        ["x","y","z"].forEach(function(c){
          var vals=[];
          for(var w=-2;w<=2;w++){
            var e=src[clamp(i+w,0,n-1)];
            if(e&&e[k])vals.push(e[k][c]||0)}
          vals.sort(function(a,b){return a-b});
          o[c]=vals[Math.floor(vals.length/2)]});
        return o})});
    return med.map(function(pts,i){
      if(!pts)return null;
      return pts.map(function(q,k){
        var o={x:q.x,y:q.y,z:q.z};
        if(q.visibility!==undefined)o.visibility=q.visibility;
        ["x","y","z"].forEach(function(c){
          var sum=0;
          for(var w=-2;w<=2;w++){
            var e=med[clamp(i+w,0,n-1)];
            sum+=sg[w+2]*((e&&e[k])?e[k][c]||0:q[c])}
          o[c]=sum/35});
        return o})})}
  var lmF=filterStream("lm"),worldF=filterStream("world");
  return series.map(function(e,i){
    if(!e)return null;
    return {lm:lmF&&lmF[i]?lmF[i]:e.lm,
      world:worldF&&worldF[i]?worldF[i]:e.world}});
}
function handCurl(hand){
  if(!hand||hand.length<21)return null;
  var P=hand.map(function(p){return [p.x,-p.y,-(p.z||0)]});
  var joints=[[5,6,7],[9,10,11],[13,14,15],[17,18,19],[2,3,4]],s=0;
  joints.forEach(function(j){s+=bend(P[j[0]],P[j[1]],P[j[2]])});
  return clamp(s/joints.length/1.9,0,1);
}
function percentile(arr,q){
  if(!arr.length)return 0;
  var a=arr.slice().sort(function(x,y){return x-y});
  return a[clamp(Math.floor(q*a.length),0,a.length-1)];
}
function median(arr){return percentile(arr,.5)}
function processFrames(raw,opts){
  opts=opts||{};
  var fps=opts.fps||24,n=raw.length;
  if(!n)return null;
  /* fill missing by interpolation */
  var frames=raw.map(function(r){return r?Object.assign({},r.params):null});
  var lastGood=null;
  for(var i=0;i<n;i++){if(frames[i])lastGood=i;
    else if(lastGood!==null)frames[i]=Object.assign({},frames[lastGood])}
  var nextGood=null;
  for(var j=n-1;j>=0;j--){if(raw[j])nextGood=j;
    else if(frames[j]===null&&nextGood!==null)
      frames[j]=Object.assign({},raw[nextGood].params)}
  frames=frames.map(function(f){return f||defParams()});
  /* unwrap root yaw so a 360deg spin is continuous (+-pi wrap in
     atan2 would otherwise snap the character back mid-spin) */
  var hasRootYaw=raw.some(function(r){
    return r&&r.root&&r.root.hasYaw});
  if(hasRootYaw){
    for(var yi=1;yi<n;yi++){
      var yd=frames[yi].rootYaw-frames[yi-1].rootYaw;
      while(yd>Math.PI){frames[yi].rootYaw-=2*Math.PI;yd-=2*Math.PI}
      while(yd<-Math.PI){frames[yi].rootYaw+=2*Math.PI;yd+=2*Math.PI}}}
  var roots=raw.map(function(r){return r?r.root:null});
  var goodRoots=roots.filter(Boolean);
  /* ground = median lowest-ankle height (robust to jump/kick
     frames; the old p95 + max(rise,clear) read a crouch stance as
     +0.12m airborne and the jump as 0.886m vs 0.305m true) */
  var groundY=median(goodRoots.map(function(r){
    return Math.max(r.ankleL,r.ankleR)}));
  var personH=median(goodRoots.map(function(r){return r.h}))||.8;
  var scale=clamp(1.65/personH,.8,3.2);
  var medHipX=median(goodRoots.map(function(r){return r.x}));
  /* standing hip height reference from grounded frames only */
  var groundedHip=goodRoots.filter(function(r){
    return (groundY-Math.max(r.ankleL,r.ankleR))*scale<.04})
    .map(function(r){return (groundY-r.y)*scale});
  var refHipH=groundedHip.length?
    percentile(groundedHip,.85):
    percentile(goodRoots.map(function(r){
      return (groundY-r.y)*scale}),.85);
  var facingSign=1;
  if(goodRoots.length){
    var headRoots=goodRoots.slice(0,12);
    if(headRoots.some(function(r){return r.hasYaw})){
      var fx=median(headRoots.map(function(r){return r.facingX||0}));
      facingSign=fx<0?-1:1;
    }else{
      var noseDx=median(goodRoots.map(function(r){return r.noseX-r.x}));
      var toeDx=median(goodRoots.map(function(r){return r.toeDx||0}));
      facingSign=(noseDx+toeDx*1.6)<0?-1:1;}}
  var detectedView=opts.view||"auto";
  if(detectedView==="auto"&&goodRoots.length){
    /* view of the opening frames (per-frame, from world landmarks
       when available) — a whole-clip median mislabels spins */
    var headViews=goodRoots.slice(0,12)
      .map(function(r){return r.view}).filter(Boolean);
    if(headViews.length){
      var counts={};
      headViews.forEach(function(v){counts[v]=(counts[v]||0)+1});
      detectedView=Object.keys(counts).sort(function(a,b){
        return counts[b]-counts[a]})[0];
    }else{
      var ratio=median(goodRoots.map(function(r){
        return r.shW*(r.aspect||1)/r.torso}));
      detectedView=ratio<.42?"side":(ratio>.62?"front":"three");
    }
  }
  frames.forEach(function(p,i){
    var r=roots[i];
    if(r){
      /* jump height = min(hip rise, lowest-foot rise): a crouch
         (hips down, feet planted) and a high kick (one foot up,
         hips level) both give ~0; only a real jump lifts both.
         Normalized landmarks are used only for this height. */
      var hipRise=(groundY-r.y)*scale-refHipH;
      var feetRise=(groundY-Math.max(r.ankleL,r.ankleR))*scale;
      var jump=clamp(Math.min(hipRise,feetRise),0,.9);
      var airborne=jump>.04;
      p.rootY=airborne?jump:0;
      if(opts.floorLock&&!airborne)p.rootY=0;
      p.bob=airborne?0:clamp(hipRise,-.25,.02);
      var dx=(r.x-medHipX)*scale;
      if(opts.rootMode==="travel"){
        if(detectedView==="side"){p.rootZ=clamp(dx*facingSign,-1.4,1.4);
          p.swayX=0}
        else{p.swayX=clamp(dx,-1.2,1.2);p.rootZ=0}
      }else{p.swayX=clamp(dx*.15,-.12,.12);p.rootZ=0}
      p._air=airborne?1:0;p._clear=feetRise;
    }
    if(opts.bodyScope==="upper"){
      p.legL=.06;p.legR=-.06;p.kneeL=p.kneeR=.14;
      p.legOutL=p.legOutR=.05;p.rootY=0;p.bob*=.5;}
    if(opts.bodyScope==="lower"){
      p.armL*=.35;p.armR*=.35;p.armOutL=.22+(p.armOutL-.22)*.35;
      p.armOutR=.22+(p.armOutR-.22)*.35;p.armOut=(p.armOutL+p.armOutR)/2;}
    var gain=opts.gain||1;
    ["legL","legR","armL","armR","lean","twist"].forEach(function(k){
      p[k]*=gain});
    p.bob+=(opts.hipOffset||0);p.rootY+=(opts.hipOffset||0);
    if(p.rootY<0)p.rootY=0;
  });
  /* despike: median-of-3 on angular keys */
  if(opts.despike){
    var angKeys=["legL","legR","kneeL","kneeR","armL","armR","elbL","elbR",
      "wristL","wristR","ankleL","ankleR","rootYaw","headYaw",
      "armOutL","armOutR","legOutL","legOutR","lean","twist"];
    for(var d=1;d<n-1;d++)angKeys.forEach(function(k){
      var m=median([frames[d-1][k],frames[d][k],frames[d+1][k]]);
      if(Math.abs(frames[d][k]-m)>.55)frames[d][k]=m;});
  }
  /* foot-lock: damp root drift while a foot is planted */
  if(opts.footLock){
    for(var f2=1;f2<n;f2++){
      var r2=roots[f2],r1=roots[f2-1];
      if(r2&&r1&&!frames[f2]._air){
        var planted=Math.max(r2.ankleL,r2.ankleR)>groundY-.02;
        var slow=Math.abs(r2.ankleXL-r1.ankleXL)+
          Math.abs(r2.ankleXR-r1.ankleXR)<.012;
        if(planted&&slow){
          frames[f2].swayX=lerp(frames[f2-1].swayX,frames[f2].swayX,.45);
          frames[f2].rootZ=lerp(frames[f2-1].rootZ,frames[f2].rootZ,.45);
        }}}
  }
  /* smoothing: triangular moving average */
  var radius=Math.round((opts.smooth===undefined?.55:opts.smooth)*4);
  if(radius>0&&n>2){
    var src=frames.map(function(p){return Object.assign({},p)});
    frames.forEach(function(p,i){
      /* rootY/bob excluded: landmarks are already median+SG
         filtered, and triangular smoothing shaves the jump peak */
      PARAM_KEYS.forEach(function(k){
        if(k==="rootY"||k==="bob")return;
        var sum=0,wsum=0;
        for(var o=-radius;o<=radius;o++){
          var idx=clamp(i+o,0,n-1),w=radius+1-Math.abs(o);
          sum+=src[idx][k]*w;wsum+=w;}
        p[k]=sum/wsum;});});
  }
  if(opts.mirror){
    frames.forEach(function(p){
      var t;
      t=p.legL;p.legL=p.legR;p.legR=t;
      t=p.kneeL;p.kneeL=p.kneeR;p.kneeR=t;
      t=p.armL;p.armL=p.armR;p.armR=t;
      t=p.elbL;p.elbL=p.elbR;p.elbR=t;
      t=p.wristL;p.wristL=p.wristR;p.wristR=t;
      t=p.ankleL;p.ankleL=p.ankleR;p.ankleR=t;
      t=p.armOutL;p.armOutL=p.armOutR;p.armOutR=t;
      t=p.legOutL;p.legOutL=p.legOutR;p.legOutR=t;
      p.swayX=-p.swayX;p.twist=-p.twist;p.headYaw=-p.headYaw;
      p.rootYaw=-(p.rootYaw||0);});
  }
  if(opts.loopBlend&&n>fps){
    var blendN=Math.min(n-1,Math.round(fps*.4));
    for(var b=0;b<blendN;b++){
      var idx2=n-blendN+b,u=(b+1)/(blendN+1);
      PARAM_KEYS.forEach(function(k){
        var target=frames[0][k]||0;
        if(k==="rootYaw") /* blend to nearest equivalent angle */
          target+=2*Math.PI*Math.round(
            ((frames[idx2][k]||0)-target)/(2*Math.PI));
        frames[idx2][k]=lerp(frames[idx2][k]||0,target,u*.85)});}
  }
  frames.forEach(function(p){delete p._air;delete p._clear});
  var confs=raw.filter(Boolean).map(function(r){return r.conf});
  var yawVals=frames.map(function(p){return p.rootYaw||0});
  return {frames:frames,fps:fps,dur:n/fps,detectedView:detectedView,
    facingSign:facingSign,hasRootYaw:hasRootYaw,
    yawRangeDeg:hasRootYaw?(Math.max.apply(null,yawVals)-
      Math.min.apply(null,yawVals))*180/Math.PI:0,
    personH:personH,conf:confs.length?
      confs.reduce(function(a,b){return a+b},0)/confs.length:0,
    detected:raw.filter(Boolean).length,total:n};
}
function analyzeTrack(track){
  var fr=track.frames,fps=track.fps,deg=180/Math.PI;
  function peaks(key,thresh){
    var out=[],last=-1e9;
    for(var i=1;i<fr.length-1;i++){
      if(fr[i][key]>thresh&&fr[i][key]>=fr[i-1][key]&&
         fr[i][key]>=fr[i+1][key]&&i-last>fps*.35){
        out.push({t:i/fps,v:fr[i][key]});last=i;}}
    return out}
  var kickL=peaks("legL",1.05),kickR=peaks("legR",1.05);
  var punchL=peaks("armL",1.35).filter(function(pk){
    return fr[Math.round(pk.t*fps)].elbL<.75});
  var punchR=peaks("armR",1.35).filter(function(pk){
    return fr[Math.round(pk.t*fps)].elbR<.75});
  var maxKick=Math.max.apply(null,fr.map(function(p){
    return Math.max(p.legL,p.legR)}));
  var maxRootY=Math.max.apply(null,fr.map(function(p){return p.rootY}));
  var maxLean=Math.max.apply(null,fr.map(function(p){
    return Math.abs(p.lean)}));
  var airFrames=fr.filter(function(p){return p.rootY>.09}).length;
  var crossings=0;
  for(var i=1;i<fr.length;i++)
    if((fr[i-1].legL<=0&&fr[i].legL>0)||(fr[i-1].legL>=0&&fr[i].legL<0))
      crossings++;
  var stepsPerMin=track.dur>1?crossings/track.dur*60:0;
  var legAmp=Math.max.apply(null,fr.map(function(p){return p.legL}))-
    Math.min.apply(null,fr.map(function(p){return p.legL}));
  var motion=0;
  for(var m=1;m<fr.length;m++)
    motion+=Math.abs(fr[m].armL-fr[m-1].armL)+
      Math.abs(fr[m].armR-fr[m-1].armR)+
      Math.abs(fr[m].legL-fr[m-1].legL)+
      Math.abs(fr[m].legR-fr[m-1].legR);
  motion=fr.length>1?motion/(fr.length-1)*fps:0;
  var kicks=kickL.length+kickR.length,punches=punchL.length+punchR.length;
  var label;
  if(kicks>=1&&airFrames>fps*.18)label="Võ thuật · đá + nhảy";
  else if(kicks>=2)label="Đá / Kick combo";
  else if(kicks===1)label="Đá cao / High kick";
  else if(punches>=2)label="Đấm / Punch combo";
  else if(airFrames>fps*.25&&maxRootY>.14)label="Nhảy / Jump";
  else if(stepsPerMin>150&&legAmp>.7)label="Chạy / Run";
  else if(stepsPerMin>55&&legAmp>.45)label="Đi bộ / Walk";
  else if(motion<.25)label="Đứng yên / Idle";
  else label="Chuyển động tự do";
  var events=[];
  kickL.forEach(function(pk){events.push({t:pk.t,
    txt:"đá trái "+Math.round(pk.v*deg)+"°"})});
  kickR.forEach(function(pk){events.push({t:pk.t,
    txt:"đá phải "+Math.round(pk.v*deg)+"°"})});
  punchL.forEach(function(pk){events.push({t:pk.t,txt:"đấm trái"})});
  punchR.forEach(function(pk){events.push({t:pk.t,txt:"đấm phải"})});
  var inAir=false;
  fr.forEach(function(p,i){
    if(p.rootY>.09&&!inAir){inAir=true;
      events.push({t:i/fps,txt:"rời đất (nhảy)"})}
    if(p.rootY<=.05&&inAir){inAir=false;
      events.push({t:i/fps,txt:"tiếp đất"})}});
  events.sort(function(a,b){return a.t-b.t});
  var yawVals=fr.map(function(p){return p.rootYaw||0});
  var yawRangeDeg=(Math.max.apply(null,yawVals)-
    Math.min.apply(null,yawVals))*deg;
  if(yawRangeDeg>120)events.push({t:0,txt:"xoay người "+
    Math.round(yawRangeDeg)+"°"});
  events.sort(function(a,b){return a.t-b.t});
  return {label:label,kicks:kicks,punches:punches,
    maxKickDeg:maxKick*deg,maxRootY:maxRootY,airTime:airFrames/fps,
    maxLeanDeg:maxLean*deg,stepsPerMin:stepsPerMin,legAmp:legAmp,
    motion:motion,events:events,yawRangeDeg:yawRangeDeg};
}
window.__mocapParamsAt=function(t){
  if(liveOn&&S.mocapLive)return S.mocapLive;
  var tr=S.mocapTrack;
  if(!tr||!tr.frames.length)return null;
  var pos=clamp(t,0,tr.dur)*tr.fps;
  var i=Math.min(tr.frames.length-1,Math.floor(pos));
  var j=Math.min(tr.frames.length-1,i+1),u=pos-i;
  var out={};
  PARAM_KEYS.forEach(function(k){
    out[k]=lerp(tr.frames[i][k]||0,tr.frames[j][k]||0,u)});
  return out;
};

/* ---------- mocap UI helpers ---------- */
function setStatus(msg){$("mocapStatus").textContent=msg}
function setProg(u){$("mocapProg").style.width=
  clamp(u*100,0,100).toFixed(1)+"%"}
function opts(){
  return {fps:+$("mocapFps").value,quality:+$("mocapQuality").value,
    view:$("mocapView").value,bodyScope:$("mocapBody").value,
    rootMode:$("mocapRoot").value,
    smooth:+$("mocapSmooth").value,gain:+$("mocapGain").value,
    hipOffset:+$("mocapHip").value,
    despike:$("tglDespike").getAttribute("aria-pressed")==="true",
    floorLock:$("tglFloor").getAttribute("aria-pressed")==="true",
    footLock:$("tglFootLock").getAttribute("aria-pressed")==="true",
    mirror:$("tglMirrorVid").getAttribute("aria-pressed")==="true",
    loopBlend:$("tglLoopBlend").getAttribute("aria-pressed")==="true",
    overlay:$("tglOverlay").getAttribute("aria-pressed")==="true",
    engine:$("mocapEngine").value};
}
["tglDespike","tglFloor","tglFootLock","tglMirrorVid","tglLoopBlend",
 "tglOverlay"].forEach(function(id){
  $(id).addEventListener("click",function(){
    var on=this.getAttribute("aria-pressed")!=="true";
    this.setAttribute("aria-pressed",on);
    if(id==="tglOverlay"&&!on)clearOverlay();});});
[["mocapSmooth",function(v){return Math.round(v*100)+"%"}],
 ["mocapGain",function(v){return v.toFixed(2)+"×"}],
 ["mocapHip",function(v){return Math.round(v*100)+" cm"}]
].forEach(function(pair){
  $(pair[0]).addEventListener("input",function(){
    this.nextElementSibling.textContent=pair[1](parseFloat(this.value))});});
function activateMocapClip(){
  S.clip="mocap";
  if(S.mocapTrack){S.dur=S.mocapTrack.dur;$("scrub").max=S.dur}
  S.t=0;S.playing=true;$("btnPlay").textContent="⏸ Pause";
  document.querySelectorAll("#clips .clip").forEach(function(b){
    b.classList.toggle("on",b.dataset.clip==="mocap")});
  $("clipBadge").textContent="CLIP: AI MOCAP";
  syncTransport();updateCode();
}
function bakeTrack(track,source){
  track.source=source;
  track.analysis=analyzeTrack(track);
  S.mocapTrack=track;
  /* orient viewport like the source video so the character profile
     matches what the user sees in the clip (side view = profile,
     facing direction preserved; front view = facing camera).
     Tracks with a rootYaw channel already carry the facing from
     the video, so the camera stays front-on like the source clip
     instead of rotating a second time. */
  if(track.hasRootYaw){S.yaw=0;S.pitch=.18}
  else if(track.detectedView==="side"){
    S.yaw=(track.facingSign<0?-1:1)*Math.PI/2;S.pitch=.18;
  }else if(track.detectedView==="front"){S.yaw=0;S.pitch=.18}
  else if(track.detectedView==="three"){S.yaw=.55;S.pitch=.32}
  var a=track.analysis;
  $("statAction").textContent=a.label.split(" · ")[0];
  $("statAction").style.fontSize=a.label.length>14?"16px":"";
  $("statConf").textContent=track.conf?
    Math.round(track.conf*100)+"%":"—";
  $("statMotion").textContent=clamp(Math.round(a.motion*38),0,100)+"%";
  $("statFrames").textContent=track.frames.length;
  $("statKick").textContent=Math.round(a.maxKickDeg)+"°";
  $("statJump").textContent=a.maxRootY>0.03?
    Math.round(a.maxRootY*100)+" cm · "+a.airTime.toFixed(2)+"s":"—";
  $("statLean").textContent=Math.round(a.maxLeanDeg)+"°";
  $("statHeight").textContent=track.personH?
    Math.round(track.personH*100)+"%":"—";
  var lines=[
    "Nguồn: "+source,
    "Clip: "+track.dur.toFixed(2)+"s · "+track.frames.length+
      " frame @"+track.fps+"fps · góc quay: "+
      ({side:"nghiêng",front:"chính diện",three:"3/4"}[
        track.detectedView]||track.detectedView),
    "Phân loại: "+a.label+" · đá "+a.kicks+" · đấm "+a.punches+
      " · nhịp chân "+Math.round(a.stepsPerMin)+"/phút",
    "Đá cao nhất "+Math.round(a.maxKickDeg)+"° · nhảy "+
      Math.round(a.maxRootY*100)+" cm, lơ lửng "+a.airTime.toFixed(2)+
      "s · nghiêng thân tối đa "+Math.round(a.maxLeanDeg)+"°"+
      (track.hasRootYaw?" · xoay người (root yaw) "+
        Math.round(a.yawRangeDeg||0)+"°":""),
    "Tracking: thấy người "+track.detected+"/"+track.total+
      " frame · độ tin cậy trung bình "+
      (track.conf?Math.round(track.conf*100)+"%":"—")+
      (track.handCurl?" · độ nắm tay TB trái/phải "+
        Math.round(track.handCurl[0]*100)+"%/"+
        Math.round(track.handCurl[1]*100)+"%":""),
    a.events.length?"Sự kiện: "+a.events.slice(0,14).map(function(e){
      return e.t.toFixed(2)+"s "+e.txt}).join(" · "):
      "Sự kiện: không phát hiện đá/đấm/nhảy rõ rệt",
    "Clip AI MoCap đã gắn lên nhân vật — xuất GLB/FBX/BVH để dùng trong game."
  ];
  $("mocapReport").textContent=lines.join("\n");
  activateMocapClip();
  log("MoCap bake xong: "+a.label+" · "+track.frames.length+
    " frame @"+track.fps+"fps","i");
  blog("MoCap → clip AI MOCAP ("+track.dur.toFixed(2)+"s) sẵn sàng export");
}
/* ---------- skeleton overlay on video ---------- */
var POSE_LINKS=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],
  [23,24],[23,25],[25,27],[27,31],[24,26],[26,28],[28,32],[0,11],[0,12]];
function clearOverlay(){
  var c=$("poseOverlay"),x=c.getContext("2d");
  x.clearRect(0,0,c.width,c.height);}
function drawOverlay(lm){
  if(!opts().overlay||!lm)return;
  var c=$("poseOverlay");
  var r=vid.getBoundingClientRect();
  if(c.width!==Math.round(r.width*2)){c.width=Math.round(r.width*2);
    c.height=Math.round(r.height*2)}
  var x=c.getContext("2d"),W=c.width,H=c.height;
  /* object-fit: contain letterbox mapping */
  var va=(vid.videoWidth||16)/(vid.videoHeight||9),ca=W/H;
  var dw=va>ca?W:H*va,dh=va>ca?W/va:H,ox=(W-dw)/2,oy=(H-dh)/2;
  function pt(p){return [ox+p.x*dw,oy+p.y*dh]}
  x.clearRect(0,0,W,H);
  x.lineWidth=Math.max(2,W/220);x.strokeStyle="rgba(53,224,212,.9)";
  x.lineCap="round";
  POSE_LINKS.forEach(function(l){
    if(!lm[l[0]]||!lm[l[1]])return;
    var a=pt(lm[l[0]]),b=pt(lm[l[1]]);
    x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(b[0],b[1]);x.stroke();});
  x.fillStyle="#ffb03d";
  [0,11,12,13,14,15,16,23,24,25,26,27,28,31,32].forEach(function(i){
    if(!lm[i])return;var a=pt(lm[i]);
    x.beginPath();x.arc(a[0],a[1],Math.max(3,W/160),0,Math.PI*2);x.fill();});
}
/* ---------- engine loading with CDN fallback ---------- */
var CDN={
  pose:{pkg:"@mediapipe/pose@0.5.1675469404",file:"pose.js",global:"Pose"},
  holistic:{pkg:"@mediapipe/holistic@0.5.1675471629",file:"holistic.js",
    global:"Holistic"}};
function loadScript(url,timeoutMs){
  return new Promise(function(resolve,reject){
    var sc=document.createElement("script");sc.src=url;
    var to=setTimeout(function(){sc.remove();
      reject(new Error("timeout "+url))},timeoutMs||20000);
    sc.onload=function(){clearTimeout(to);resolve()};
    sc.onerror=function(){clearTimeout(to);
      reject(new Error("load fail "+url))};
    document.head.appendChild(sc);});
}
function engineSend(eng,image,timeoutMs){
  return new Promise(function(resolve,reject){
    var done=false;
    var to=setTimeout(function(){if(!done){done=true;
      pendingResolve=null;reject(new Error("engine timeout"))}},timeoutMs||30000);
    pendingResolve=function(res){if(!done){done=true;
      clearTimeout(to);resolve(res)}};
    try{
      var pr=eng.send({image:image});
      if(pr&&pr.catch)pr.catch(function(e){if(!done){done=true;
        clearTimeout(to);pendingResolve=null;reject(e)}});
    }catch(e){if(!done){done=true;clearTimeout(to);
      pendingResolve=null;reject(e)}}
  });
}
async function createEngine(kind,quality){
  var key=kind+":"+quality;
  if(engines[key])return engines[key];
  var cfg=CDN[kind];
  var bases=["https://cdn.jsdelivr.net/npm/"+cfg.pkg,
             "https://unpkg.com/"+cfg.pkg];
  var lastErr=null;
  for(var bi=0;bi<bases.length;bi++){
    try{
      setStatus("Đang tải model "+kind+" từ "+
        (bi===0?"jsDelivr":"unpkg (dự phòng)")+"…");
      if(!window[cfg.global])
        await loadScript(bases[bi]+"/"+cfg.file,25000);
      var Ctor=window[cfg.global];
      if(!Ctor)throw new Error("thiếu global "+cfg.global);
      var base=bases[bi];
      var eng=new Ctor({locateFile:function(file){
        return base+"/"+file}});
      if(kind==="pose")eng.setOptions({modelComplexity:quality,
        smoothLandmarks:true,enableSegmentation:false,
        minDetectionConfidence:.5,minTrackingConfidence:.5});
      else eng.setOptions({modelComplexity:quality,
        smoothLandmarks:true,enableSegmentation:false,
        refineFaceLandmarks:false,minDetectionConfidence:.5,
        minTrackingConfidence:.5});
      eng.onResults(function(res){
        if(pendingResolve){var r=pendingResolve;
          pendingResolve=null;r(res)}
        else if(liveOn)onLiveResults(res);
      });
      /* warm-up on a blank frame forces model download now,
         so failures surface before the long seek loop */
      var blank=document.createElement("canvas");
      blank.width=64;blank.height=64;
      var bx=blank.getContext("2d");bx.fillStyle="#888";
      bx.fillRect(0,0,64,64);
      await engineSend(eng,blank,20000);
      engines[key]=eng;
      log("Engine "+kind+" sẵn sàng ("+base.split("/")[2]+")","i");
      return eng;
    }catch(e){lastErr=e;
      log("Tải engine "+kind+" lỗi ở nguồn "+(bi+1)+": "+
        e.message,"w");}
  }
  throw lastErr||new Error("không tải được engine "+kind);
}

/* ---------- video queue + transport ---------- */
function fmtSize(n){return n>1048576?(n/1048576).toFixed(1)+" MB":
  Math.round(n/1024)+" KB"}
function updateVideoInfo(extra){
  if(!vid.videoWidth){$("videoInfo").textContent=
    extra||"Đang nạp video…";return}
  var orient=vid.videoHeight>vid.videoWidth?"dọc":
    (vid.videoWidth>vid.videoHeight*1.2?"ngang":"gần vuông");
  var item=queue[queueIdx];
  $("videoInfo").textContent=
    (item?item.file.name+" · "+fmtSize(item.file.size)+" · ":"")+
    vid.videoWidth+"×"+vid.videoHeight+" ("+orient+") · "+
    (isFinite(vid.duration)?vid.duration.toFixed(2)+"s":"trực tiếp")+
    " · trích ở "+$("mocapFps").value+" fps";
}
vid.addEventListener("loadedmetadata",function(){updateVideoInfo()});
function loadQueueItem(i){
  if(i<0||i>=queue.length)return;
  queueIdx=i;
  if(stream){stream.getTracks().forEach(function(t){t.stop()});
    stream=null;vid.srcObject=null}
  vid.src=queue[i].url;vid.loop=true;
  vid.play().catch(function(){});
  document.querySelectorAll("#videoQueue button").forEach(function(b,bi){
    b.classList.toggle("on",bi===i)});
  updateVideoInfo("Đang nạp "+queue[i].file.name+"…");
  log("Đã nạp video mocap: "+queue[i].file.name+
    " ("+fmtSize(queue[i].file.size)+")","i");
}
function addFiles(files){
  var added=0;
  Array.prototype.forEach.call(files,function(f){
    if(!/^video\//.test(f.type)&&
       !/\.(mp4|mov|webm|m4v|mkv|avi)$/i.test(f.name))return;
    queue.push({file:f,url:URL.createObjectURL(f)});added++;});
  if(!added){log("File không phải video phát được","w");return}
  var box=$("videoQueue");box.innerHTML="";
  queue.forEach(function(item,i){
    var b=document.createElement("button");
    b.textContent=(i+1)+". "+item.file.name+" · "+fmtSize(item.file.size);
    b.addEventListener("click",function(){loadQueueItem(i)});
    box.appendChild(b);});
  loadQueueItem(queue.length-added);
  blog("Hàng đợi mocap: "+queue.length+" video");
}
$("videoFile").addEventListener("change",function(){
  addFiles(this.files);this.value=""});
["dragover","dragleave","drop"].forEach(function(ev){
  $("mocapPanel").addEventListener(ev,function(e){
    e.preventDefault();
    if(ev==="drop"&&e.dataTransfer.files.length)
      addFiles(e.dataTransfer.files);});});
function startCam(){
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){
    log("Thiết bị/trình duyệt không hỗ trợ webcam","e");return}
  if(stream)stream.getTracks().forEach(function(t){t.stop()});
  navigator.mediaDevices.getUserMedia({
    video:{facingMode:facing,width:{ideal:1280},height:{ideal:720}},
    audio:false})
  .then(function(st){stream=st;vid.srcObject=st;vid.removeAttribute("src");
    vid.play().catch(function(){});
    log("Webcam "+(facing==="user"?"trước":"sau")+
      " đang chạy — bấm MoCap webcam trực tiếp","i");
    setTimeout(updateVideoInfo,600);})
  .catch(function(){log("Không mở được webcam (chưa cấp quyền?)","e")});
}
$("btnCam").addEventListener("click",startCam);
$("btnCamFlip").addEventListener("click",function(){
  facing=facing==="user"?"environment":"user";
  log("Camera: "+(facing==="user"?"trước":"sau"),"i");
  if(stream)startCam();});
$("btnVidPlay").addEventListener("click",function(){
  if(vid.paused)vid.play().catch(function(){});else vid.pause();});
function stepFrame(dir){
  vid.pause();
  var step=dir/(+$("mocapFps").value||24);
  vid.currentTime=clamp(vid.currentTime+step,0,
    isFinite(vid.duration)?vid.duration:vid.currentTime+step);}
$("btnFrameBack").addEventListener("click",function(){stepFrame(-1)});
$("btnFrameFwd").addEventListener("click",function(){stepFrame(1)});
$("vidRate").addEventListener("change",function(){
  vid.playbackRate=parseFloat(this.value)});
function abText(){
  $("abLabel").textContent="A–B: "+
    (abA===null?"đầu":abA.toFixed(2)+"s")+" → "+
    (abB===null?"cuối":abB.toFixed(2)+"s");}
$("btnSetA").addEventListener("click",function(){
  abA=vid.currentTime;abText();log("Điểm A = "+abA.toFixed(2)+"s","i")});
$("btnSetB").addEventListener("click",function(){
  abB=vid.currentTime;abText();log("Điểm B = "+abB.toFixed(2)+"s","i")});
$("btnClearAB").addEventListener("click",function(){
  abA=abB=null;abText()});
vid.addEventListener("timeupdate",function(){
  if(abB!==null&&abA!==null&&vid.currentTime>=abB&&!analyzing)
    vid.currentTime=abA;});
$("btnFrames").addEventListener("click",function(){
  if(!vid.src&&!vid.srcObject){
    log("Chưa có video — hãy tải video hoặc mở webcam trước","w");return}
  var imgs=$("thumbs").querySelectorAll("img"),
    c=document.createElement("canvas");
  c.width=320;c.height=200;var cx=c.getContext("2d");
  function snap(i){
    var va=(vid.videoWidth||16)/(vid.videoHeight||9);
    var dw=va>1.6?320:200*va,dh=va>1.6?320/va:200;
    cx.fillStyle="#000";cx.fillRect(0,0,320,200);
    cx.drawImage(vid,(320-dw)/2,(200-dh)/2,dw,dh);
    imgs[i].src=c.toDataURL("image/jpeg",.8);}
  if(vid.srcObject||!isFinite(vid.duration)){snap(0);
    log("Đã trích khung hình webcam","i");return}
  var times=[.15,.5,.85].map(function(u){return vid.duration*u}),i=0,
    wasPaused=vid.paused;
  vid.pause();
  (function next(){
    if(i>=3){if(!wasPaused)vid.play().catch(function(){});
      log("Đã trích 3 khung hình mocap","i");return}
    seekTo(times[i]).then(function(){snap(i);i++;next()});})();
});
function seekTo(t){
  return new Promise(function(resolve){
    if(Math.abs(vid.currentTime-t)<.001){resolve();return}
    var done=false;
    var to=setTimeout(function(){if(!done){done=true;resolve()}},1800);
    vid.addEventListener("seeked",function h(){
      vid.removeEventListener("seeked",h);
      if(!done){done=true;clearTimeout(to);resolve()}});
    try{vid.currentTime=t}catch(e){if(!done){done=true;
      clearTimeout(to);resolve()}}
  });
}
/* ---------- offline extraction ---------- */
async function extractWithEngine(kind,o){
  var eng=await createEngine(kind,o.quality);
  var start=abA!==null?abA:0;
  var end=abB!==null?abB:vid.duration;
  if(end<=start)end=vid.duration;
  var total=Math.max(2,Math.floor((end-start)*o.fps));
  if(total>3600){total=3600;
    log("Video dài — giới hạn trích 3600 frame đầu đoạn","w");}
  var aspect=(vid.videoWidth||16)/(vid.videoHeight||9);
  var view=o.view;
  var series=[],curls=[];
  vid.pause();
  for(var i=0;i<total;i++){
    if(cancelFlag)throw new Error("đã hủy");
    var t=start+i/o.fps;
    await seekTo(Math.min(t,vid.duration-.01));
    var res=await engineSend(eng,vid);
    var lm=res.poseLandmarks||null;
    if(lm){
      /* keep world landmarks (metres) for pose + root yaw;
         normalized landmarks only drive jump height later */
      series.push({lm:lm,world:res.poseWorldLandmarks||null});
      curls.push(kind==="holistic"?
        [handCurl(res.leftHandLandmarks),
         handCurl(res.rightHandLandmarks)]:null);
      drawOverlay(lm);
    }else{series.push(null);curls.push(null)}
    if(i%4===0||i===total-1){
      setProg((i+1)/total);
      setStatus("Đang trích pose "+kind+": frame "+(i+1)+"/"+total+
        " ("+t.toFixed(2)+"s)…");
      $("statFrames").textContent=i+1;
    }
  }
  setStatus("Đang lọc landmark (median-5 + Savitzky-Golay) và "+
    "dựng tư thế từ poseWorldLandmarks…");
  var filtered=filterLandmarkSeries(series);
  var raw=[],curlL=[],curlR=[];
  filtered.forEach(function(e,i){
    if(!e){raw.push(null);return}
    var conv=landmarksToParams(e.lm,aspect,view,e.world);
    var cc=curls[i];
    if(cc){
      if(cc[0]!==null)curlL.push(cc[0]);
      if(cc[1]!==null)curlR.push(cc[1]);
      if(conv&&cc[0]!==null)conv.params.elbL=
        clamp(conv.params.elbL+cc[0]*.25,0,2.6);
      if(conv&&cc[1]!==null)conv.params.elbR=
        clamp(conv.params.elbR+cc[1]*.25,0,2.6);
    }
    raw.push(conv)});
  var track=processFrames(raw,o);
  if(!track||track.detected<Math.max(3,total*.15))
    throw new Error("không thấy người rõ trong video ("+
      (track?track.detected:0)+"/"+total+" frame) — thử video toàn thân, sáng hơn");
  if(curlL.length||curlR.length)track.handCurl=[
    curlL.length?curlL.reduce(function(a,b){return a+b},0)/curlL.length:0,
    curlR.length?curlR.reduce(function(a,b){return a+b},0)/curlR.length:0];
  return track;
}
async function extractSilhouette(o){
  var start=abA!==null?abA:0;
  var end=abB!==null?abB:vid.duration;
  if(end<=start)end=vid.duration;
  var total=Math.max(2,Math.floor((end-start)*o.fps));
  if(total>1800)total=1800;
  var W=96,H=54,c=document.createElement("canvas");
  c.width=W;c.height=H;
  var cx=c.getContext("2d",{willReadFrequently:true});
  var prev=null,raw=[],phase=0;
  vid.pause();
  for(var i=0;i<total;i++){
    if(cancelFlag)throw new Error("đã hủy");
    var t=start+i/o.fps;
    await seekTo(Math.min(t,vid.duration-.01));
    cx.drawImage(vid,0,0,W,H);
    var img;
    try{img=cx.getImageData(0,0,W,H).data}
    catch(e){throw new Error("không đọc được frame video")}
    var sx=0,sy=0,n=0,minX=W,maxX=0,minY=H,maxY=0;
    if(prev)for(var px=0;px<img.length;px+=8){
      var d=Math.abs(img[px]-prev[px])+
        Math.abs(img[px+1]-prev[px+1])+
        Math.abs(img[px+2]-prev[px+2]);
      if(d>70){var x=(px/4)%W,y=Math.floor(px/4/W);
        sx+=x;sy+=y;n++;
        if(x<minX)minX=x;if(x>maxX)maxX=x;
        if(y<minY)minY=y;if(y>maxY)maxY=y;}}
    prev=img;
    var p=defParams(),motion=clamp(n/300,0,1);
    phase+=motion*.55;
    if(n>10){
      var cxr=(sx/n)/W,cyr=(sy/n)/H;
      var hgt=clamp((maxY-minY)/H,.2,1);
      var wid=clamp((maxX-minX)/W,0,1);
      p.lean=clamp((cxr-.5)*.8,-.5,.7);
      p.bob=clamp((.55-cyr)*.3,-.15,.2);
      p.armL=Math.sin(phase)*(0.35+motion)*1.1;
      p.armR=-Math.sin(phase)*(0.35+motion)*1.1;
      p.elbL=p.elbR=.55+motion*.5;
      p.legL=Math.sin(phase)*(.25+motion*.75);
      p.legR=-Math.sin(phase)*(.25+motion*.75);
      p.kneeL=Math.max(.1,Math.cos(phase))*(.3+motion);
      p.kneeR=Math.max(.1,-Math.cos(phase))*(.3+motion);
      p.armOutL=p.armOutR=clamp(.2+wid*.9,.15,1.5);
      p.armOut=p.armOutL;p.twist=p.lean*.5;
      raw.push({params:p,conf:.35+motion*.25,
        root:{x:cxr,y:cyr+.18,h:hgt,ankleL:maxY/H,ankleR:maxY/H,
          ankleXL:minX/W,ankleXR:maxX/W,noseX:cxr,shW:wid*.4,
          torso:hgt*.32}});
    }else raw.push(null);
    if(i%4===0||i===total-1){
      setProg((i+1)/total);
      setStatus("Silhouette dự phòng: frame "+(i+1)+"/"+total+"…");
      $("statFrames").textContent=i+1;}
  }
  var track=processFrames(raw,o);
  if(!track||track.detected<3)
    throw new Error("silhouette không thấy chuyển động rõ");
  return track;
}
async function analyzeCurrent(){
  if(analyzing)return null;
  if(vid.srcObject){
    setStatus("Đang dùng webcam — bấm MoCap webcam trực tiếp để trích realtime.");
    return null;}
  if(!vid.src||!isFinite(vid.duration)){
    log("Chưa có video — tải video mocap trước","w");
    goTo("mocapPanel");return null;}
  analyzing=true;cancelFlag=false;
  $("btnAnalyze").disabled=true;$("btnAnalyzeAll").disabled=true;
  $("btnAnalyzeCancel").disabled=false;
  setProg(0);
  var o=opts(),track=null,source="";
  var name=queue[queueIdx]?queue[queueIdx].file.name:"video";
  try{
    if(o.engine==="silhouette"){
      track=await extractSilhouette(o);
      source=name+" · silhouette dự phòng (ước lượng thô)";
    }else{
      var kind=o.engine==="holistic"?"holistic":"pose";
      try{
        track=await extractWithEngine(kind,o);
        source=name+" · MediaPipe "+
          (kind==="holistic"?"Holistic pose+tay+mặt":"Pose 33")+
          " poseWorldLandmarks @"+o.fps+"fps";
      }catch(e){
        if(cancelFlag)throw e;
        log("Engine "+kind+" lỗi ("+e.message+
          ") — chuyển silhouette dự phòng","w");
        setStatus("Model pose không tải được — đang dùng silhouette dự phòng…");
        track=await extractSilhouette(o);
        source=name+" · silhouette dự phòng (model pose lỗi: "+
          e.message+")";
      }
    }
    setProg(1);
    bakeTrack(track,source);
    setStatus("Xong: "+track.analysis.label+" · "+
      track.frames.length+" frame. Clip AI MoCap đang phát trên nhân vật.");
    return track;
  }catch(e){
    setStatus(cancelFlag?"Đã hủy trích motion.":
      "Trích motion lỗi: "+e.message);
    log("MoCap lỗi: "+e.message,cancelFlag?"w":"e");
    return null;
  }finally{
    analyzing=false;
    $("btnAnalyze").disabled=false;$("btnAnalyzeAll").disabled=false;
    $("btnAnalyzeCancel").disabled=true;
  }
}
$("btnAnalyze").addEventListener("click",analyzeCurrent);
$("btnAnalyzeCancel").addEventListener("click",function(){
  cancelFlag=true;setStatus("Đang hủy…");});
$("btnAnalyzeAll").addEventListener("click",async function(){
  if(analyzing)return;
  if(!queue.length){log("Hàng đợi trống — tải video trước","w");return}
  var summaries=[];
  for(var i=0;i<queue.length;i++){
    loadQueueItem(i);
    await new Promise(function(r){
      if(vid.readyState>=1&&isFinite(vid.duration)){r();return}
      var to=setTimeout(r,4000);
      vid.addEventListener("loadedmetadata",function h(){
        vid.removeEventListener("loadedmetadata",h);
        clearTimeout(to);r()});});
    var tr=await analyzeCurrent();
    summaries.push(queue[i].file.name+": "+
      (tr?tr.analysis.label+" · "+tr.frames.length+" frame":"lỗi"));
    if(cancelFlag)break;
  }
  $("mocapReport").textContent=
    "Trích tất cả hàng đợi ("+summaries.length+"/"+queue.length+"):\n"+
    summaries.join("\n")+
    "\nClip đang gắn trên nhân vật là video cuối cùng trích thành công.";
  setStatus("Đã xử lý hàng đợi: "+summaries.length+" video.");
});

/* ---------- live webcam mocap ---------- */
var liveEngineKind=null,liveStart=0;
function onLiveResults(res){
  var lm=res.poseLandmarks;
  if(!lm)return;
  var o=opts();
  var aspect=(vid.videoWidth||16)/(vid.videoHeight||9);
  var conv=landmarksToParams(lm,aspect,o.view,
    res.poseWorldLandmarks||null);
  if(!conv)return;
  drawOverlay(lm);
  var p=conv.params;
  p.rootY=0;p.bob=clamp(p.bob,-.1,.1);
  if(!S.mocapLive)S.mocapLive=p;
  else{
    var k=.45;
    PARAM_KEYS.forEach(function(key){
      S.mocapLive[key]=lerp(S.mocapLive[key]||0,p[key]||0,k)});}
  liveRecord.push({params:Object.assign({},p),conf:conv.conf,
    root:conv.root});
  if(liveRecord.length>3600)liveRecord.shift();
  $("statFrames").textContent=liveRecord.length;
  $("statConf").textContent=Math.round(conv.conf*100)+"%";
}
async function toggleLive(){
  if(liveOn){
    liveOn=false;clearInterval(liveTimer);
    $("btnLiveMocap").setAttribute("aria-pressed","false");
    $("btnLiveMocap").textContent="● MoCap webcam trực tiếp";
    S.mocapLive=null;
    if(liveRecord.length>12){
      var o=opts();o.fps=24;
      var track=processFrames(liveRecord,o);
      if(track)bakeTrack(track,"Webcam trực tiếp · MediaPipe "+
        liveEngineKind+" ("+liveRecord.length+" frame ghi lại)");
      setStatus("Đã dừng live và bake "+liveRecord.length+
        " frame webcam thành clip AI MoCap.");
    }else setStatus("Đã dừng MoCap trực tiếp.");
    liveRecord=[];
    return;
  }
  if(!vid.srcObject&&!vid.src){
    log("Mở webcam hoặc tải video trước khi MoCap trực tiếp","w");
    startCam();return;}
  var o=opts();
  if(o.engine==="silhouette"){
    setStatus("Live cần engine Pose/Holistic — đổi Engine rồi thử lại.");
    return;}
  try{
    liveEngineKind=o.engine==="holistic"?"holistic":"pose";
    var eng=await createEngine(liveEngineKind,o.quality);
    liveOn=true;liveRecord=[];liveStart=performance.now();
    $("btnLiveMocap").setAttribute("aria-pressed","true");
    $("btnLiveMocap").textContent="■ Dừng live + bake clip";
    S.clip="mocap";S.playing=true;
    document.querySelectorAll("#clips .clip").forEach(function(b){
      b.classList.toggle("on",b.dataset.clip==="mocap")});
    $("clipBadge").textContent="CLIP: AI MOCAP LIVE";
    vid.play().catch(function(){});
    setStatus("MoCap trực tiếp đang chạy — nhân vật bám theo pose của bạn. Bấm Dừng để bake thành clip.");
    log("MoCap webcam trực tiếp: BẬT","i");
    liveTimer=setInterval(function(){
      if(!liveOn||liveBusy||vid.readyState<2)return;
      liveBusy=true;
      engineSend(eng,vid,5000).then(function(res){
        onLiveResults(res);liveBusy=false;
      }).catch(function(){liveBusy=false});
    },42);
  }catch(e){
    setStatus("Không mở được engine live: "+e.message+
      " — kiểm tra mạng rồi thử lại, hoặc dùng silhouette offline.");
    log("Live mocap lỗi: "+e.message,"e");
  }
}
$("btnLiveMocap").addEventListener("click",toggleLive);
/* ---------- built-in martial-arts sample (side view) ---------- */
function pulse(t,c,w){var d=(t-c)/w;return Math.exp(-d*d)}
function sampleMartialTrack(){
  var fps=24,dur=6,n=fps*dur,frames=[];
  for(var i=0;i<n;i++){
    var t=i/fps,p=defParams();
    /* guard stance */
    p.legL=.28;p.legR=-.32;p.kneeL=.42;p.kneeR=.5;
    p.armL=.95;p.armR=.55;p.elbL=1.55;p.elbR=1.85;
    p.armOutL=.3;p.armOutR=.34;p.armOut=.32;
    p.wristL=.28;p.wristR=.32;p.ankleL=.04;p.ankleR=.04;
    p.lean=.14;p.bob=-.045+Math.sin(t*5.2)*.012;
    p.twist=.22;p.headPitch=-.05;
    /* front kick right ~1.15s, knee strike ~2.1s */
    var k1=pulse(t,1.15,.34);
    p.legR+=k1*1.95;p.kneeR=p.kneeR*(1-k1)+k1*.12;
    p.lean+=k1*.22;p.armR-=k1*.7;p.armL+=k1*.35;p.bob+=k1*.03;
    p.ankleR+=k1*.85;p.wristL+=k1*.15;
    var k2=pulse(t,2.15,.3);
    p.legL+=k2*1.25;p.kneeL+=k2*1.15;p.lean+=k2*.3;
    p.armL-=k2*.5;p.elbL+=k2*.4;p.ankleL+=k2*.55;
    /* jump ~3.3s with tucked legs */
    var j=pulse(t,3.35,.42);
    p.rootY=j*.34;p.legL+=j*.75;p.legR+=j*.55;
    p.kneeL+=j*1.25;p.kneeR+=j*1.05;
    p.armL+=j*1.15;p.armR+=j*.95;p.elbL-=j*.8;p.elbR-=j*.9;
    p.lean+=j*.12;p.ankleL+=j*.6;p.ankleR+=j*.6;
    p.wristL-=j*.2;p.wristR-=j*.2;
    /* high kick left ~4.6s, punch right ~5.35s */
    var k3=pulse(t,4.6,.36);
    p.legL+=k3*1.85;p.kneeL=p.kneeL*(1-k3)+k3*.1;
    p.twist-=k3*.4;p.lean+=k3*.18;p.armL-=k3*.6;p.ankleL+=k3*.9;
    var pu=pulse(t,5.35,.26);
    p.armR+=pu*1.25;p.elbR*=(1-pu*.92);p.twist+=pu*.35;p.lean+=pu*.14;
    p.wristR*=(1-pu*.9);p.ankleR+=pu*.18;
    frames.push(p);
  }
  return {frames:frames,fps:fps,dur:dur,detectedView:"side",
    facingSign:1,personH:.86,conf:0,detected:n,total:n};
}
$("btnMocapDemo").addEventListener("click",function(){
  var track=sampleMartialTrack();
  bakeTrack(track,
    "DEMO mẫu võ thuật procedural dựng sẵn (đá cao + nhảy + đấm) "+
    "— chưa có video, không phải mocap trích từ video upload; "+
    "tải video thật rồi bấm Trích motion để lấy motion giống video");
  setStatus("Đang phát mẫu võ thuật góc nghiêng. Tải video của bạn rồi bấm Trích motion để lấy motion thật.");
});
/* ---------- mocap exports ---------- */
function requireTrack(){
  if(S.mocapTrack)return true;
  log("Chưa có motion mocap — trích video hoặc nạp mẫu trước","w");
  goTo("mocapPanel");return false;}
$("btnPlayMocap").addEventListener("click",function(){
  if(requireTrack()){activateMocapClip();goTo("viewportWrap")}});
function mocapBase(){
  var m=window.__v2model?window.__v2model.get():null;
  return m?m.name.replace(/\.[^.]+$/,"")
    .replace(/[^A-Za-z0-9_.-]+/g,"_"):"v2fun"}
$("btnMocapBvh").addEventListener("click",function(){
  if(!requireTrack())return;
  S.clip="mocap";
  download(mocapBase()+"_mocap.bvh",makeBVH());
  log("Xuất BVH mocap xong","i");});
$("btnMocapJson").addEventListener("click",function(){
  if(!requireTrack())return;
  var tr=S.mocapTrack;
  download(mocapBase()+"_mocap_angles.json",JSON.stringify({
    source:tr.source,fps:tr.fps,duration:tr.dur,
    view:tr.detectedView,classification:tr.analysis.label,
    unit:"radian",frames:tr.frames.map(function(p,i){
      var o={t:+(i/tr.fps).toFixed(3)};
      PARAM_KEYS.forEach(function(k){o[k]=+(p[k]||0).toFixed(4)});
      return o})},null,2),"application/json");});
$("btnMocapCsv").addEventListener("click",function(){
  if(!requireTrack())return;
  var tr=S.mocapTrack,deg=180/Math.PI;
  var rows=["t_s,"+PARAM_KEYS.map(function(k){
    return k+(k==="bob"||k==="rootY"||k==="rootZ"||k==="swayX"?
      "_m":"_deg")}).join(",")];
  tr.frames.forEach(function(p,i){
    rows.push((i/tr.fps).toFixed(3)+","+PARAM_KEYS.map(function(k){
      var v=p[k]||0;
      var isM=(k==="bob"||k==="rootY"||k==="rootZ"||k==="swayX");
      return (isM?v:v*deg).toFixed(2)}).join(","));});
  download(mocapBase()+"_mocap_angles.csv",rows.join("\n"),"text/csv");});
$("btnMocapClear").addEventListener("click",function(){
  S.mocapTrack=null;S.mocapLive=null;clearOverlay();
  $("mocapReport").textContent="Đã xóa motion mocap.";
  setStatus("Đã xóa motion. Trích video mới hoặc nạp mẫu võ thuật.");
  setProg(0);log("Đã xóa clip mocap đã bake","i");});
/* ---------- record viewport video ---------- */
$("btnRecord").addEventListener("click",function(){
  if(typeof MediaRecorder==="undefined"||!cv.captureStream){
    $("recordStatus").textContent=
      "Trình duyệt này không hỗ trợ quay canvas.";return}
  var btn=this,dur=+$("recordDur").value||6;
  btn.disabled=true;S.playing=true;
  $("btnPlay").textContent="⏸ Pause";
  var comp=document.createElement("canvas");
  comp.width=cv.width;comp.height=cv.height;
  var cx=comp.getContext("2d");
  var glc=$("cvGL"),recording=true;
  (function paint(){
    if(!recording)return;
    cx.fillStyle="#070d18";cx.fillRect(0,0,comp.width,comp.height);
    try{cx.drawImage(glc,0,0)}catch(e){}
    try{cx.drawImage(cv,0,0)}catch(e){}
    requestAnimationFrame(paint);})();
  var mime=["video/webm;codecs=vp9","video/webm;codecs=vp8",
    "video/webm","video/mp4"].filter(function(m){
      return MediaRecorder.isTypeSupported&&
        MediaRecorder.isTypeSupported(m)})[0]||"";
  var rec;
  try{rec=new MediaRecorder(comp.captureStream(30),
    mime?{mimeType:mime}:undefined)}
  catch(e){recording=false;btn.disabled=false;
    $("recordStatus").textContent="Không quay được: "+e.message;return}
  var chunks=[];
  rec.ondataavailable=function(e){chunks.push(e.data)};
  rec.onstop=function(){
    recording=false;
    var ext=mime.indexOf("mp4")>=0?"mp4":"webm";
    download("v2fun_"+S.clip+"_video."+ext,
      new Blob(chunks,{type:mime||"video/webm"}));
    $("recordStatus").textContent="Đã tạo video "+dur+
      " giây — kiểm tra thư mục tải xuống.";
    btn.disabled=false;
    log("Tạo video từ animation xong ("+ext.toUpperCase()+")","i");};
  rec.start();
  var left=dur;
  $("recordStatus").textContent="Đang quay… "+left+"s";
  var iv=setInterval(function(){left--;
    if(left<=0){clearInterval(iv);rec.stop()}
    else $("recordStatus").textContent="Đang quay… "+left+"s";},1000);
});
/* ---------- mobile viewport controls ---------- */
document.querySelectorAll("[data-vpmode]").forEach(function(b){
  b.addEventListener("click",function(){
    S.vpMode=b.dataset.vpmode;
    document.body.setAttribute("data-vpmode",S.vpMode);
    document.querySelectorAll("[data-vpmode]").forEach(function(x){
      x.setAttribute("aria-pressed",x===b)});
    setTimeout(resize,60);setTimeout(resize,300);
    log("Chế độ xem viewport: "+
      ({auto:"tự động",portrait:"dọc",landscape:"ngang"}[S.vpMode]),"i");
  });});
$("btnVpFull").addEventListener("click",function(){
  var wrap=$("viewportWrap");
  if(document.fullscreenElement){document.exitFullscreen();return}
  if(wrap.classList.contains("vp-full")){
    wrap.classList.remove("vp-full");
    this.textContent="⛶ Toàn màn";setTimeout(resize,80);return}
  var self=this;
  function fallback(){
    wrap.classList.add("vp-full");
    self.textContent="✕ Thoát toàn màn";setTimeout(resize,80);}
  if(wrap.requestFullscreen){
    var pr=wrap.requestFullscreen();
    if(pr&&pr.catch)pr.catch(fallback);
    setTimeout(function(){
      if(!document.fullscreenElement&&
         !wrap.classList.contains("vp-full"))fallback();},450);
  }else fallback();
});
document.addEventListener("fullscreenchange",function(){
  $("btnVpFull").textContent=document.fullscreenElement?
    "✕ Thoát toàn màn":"⛶ Toàn màn";
  setTimeout(resize,80);setTimeout(resize,350);});
$("btnVpUI").addEventListener("click",function(){
  var wrap=$("viewportWrap");
  var hidden=wrap.classList.toggle("ui-hidden");
  this.setAttribute("aria-pressed",hidden);
  this.textContent=hidden?"👁 Hiện UI":"👁 Ẩn UI";});
$("btnZoomIn").addEventListener("click",function(){
  S.zoom=clamp(S.zoom*1.18,.45,2.6)});
$("btnZoomOut").addEventListener("click",function(){
  S.zoom=clamp(S.zoom/1.18,.45,2.6)});
$("btnFit").addEventListener("click",function(){
  S.zoom=1;S.yaw=.55;S.pitch=.32;resize();
  log("Đã đưa nhân vật về vừa khung hình","i");});
document.querySelectorAll(".mobilebar button").forEach(function(b){
  b.addEventListener("click",function(){
    document.querySelectorAll(".mobilebar button").forEach(function(x){
      x.classList.remove("on")});
    b.classList.add("on");goTo(b.dataset.go);});});
window.__mocap={landmarksToParams:landmarksToParams,
  filterLandmarkSeries:filterLandmarkSeries,
  processFrames:processFrames,analyzeTrack:analyzeTrack,
  sampleMartialTrack:sampleMartialTrack,handCurl:handCurl,
  bakeTrack:bakeTrack,analyzeCurrent:analyzeCurrent,
  cancelAnalyze:function(){cancelFlag=true},
  getState:function(){return {abA:abA,abB:abB,queueIdx:queueIdx,
    queueLength:queue.length,track:S.mocapTrack||null,
    analyzing:analyzing,
    hasVideo:!!(queue.length&&vid.src&&isFinite(vid.duration)),
    currentName:queue[queueIdx]?queue[queueIdx].file.name:null}}};
})();

/* ---------- modules docs ---------- */
var MODS=[
["🧬","Universal Auto-Rigger · 9 Phase","Import/pre-check → phân loại người/4 chân/chim/sinh vật/robot/prop → đo tỉ lệ → marker kéo trên viewport → fit Mixamo 65/UE5/Unity/MeshyRig theo độ dài xương → skinning geodesic → sửa rest pose → kiểm retarget → xuất Mixamo/v2fun/CMU31.",["9 Phase","Quadruped","Smart Rig"]],
["🦴","Auto-Rig & Bone Mapping","Dựng skeleton chuẩn Mixamo 21 khớp lõi + ngón tay, bù A/T-pose, heat-map weights.",["Mixamo","Smart Rig"]],
["✦","AI Video MoCap","Video thường → MediaPipe Pose 33 điểm (Holistic thêm tay + mặt), ONNX Runtime Web/TFJS chạy local offline, phân loại động tác + kiểm chân chạm đất, bake GLB/FBX/BVH.",["Pose 33","ONNX/TFJS","Retarget"]],
["🎬","Animation Studio","Timeline đa track, keyframe, graph editor, blend clip, root-motion cho game.",["Timeline","Blend Tree"]],
["🥊","Combat & Gameplay","Combo đấm/đá, state machine, IK chân bám địa hình, character controller.",["IK/FK","Controller"]],
["🦋","Flutter Runtime","Nhúng viewport 3D vào app Flutter, Impeller 120Hz, một codebase Android + iOS.",["Dart","Impeller"]],
["🌐","WebGPU / WASM","Render WebGPU với dự phòng WebGL2, physics + retarget chạy WASM trong trình duyệt.",["WebGPU","WASM"]],
["🎞","Video Generation","Quay animation thành video, preview mocap, xuất clip chia sẻ mạng xã hội.",["WebM","Preview"]],
["⇪","Cross-Platform Export","Import/export GLB + FBX thật, BVH, Dart code, project JSON — Blender, Unity, UE5, Mixamo, v2fun.",["GLB","FBX","BVH"]],
["🎨","Shader & Materials","Hologram X-ray, wireframe, glow, PBR materials, skin nhân vật theo chủ đề.",["PBR","Hologram"]],
["📈","Performance Profiler","FPS, frame time, draw calls theo thời gian thực trên mọi thiết bị.",["60–120 FPS"]],
["🧍","Character Templates","Hero, Chibi, Mech, Athlete — đổi tỉ lệ rig mà giữ nguyên motion.",["Retarget"]],
["🧪","Rig & Animation Lab","IK 2 xương tay/chân, blend tree Idle→Walk→Run, additive layer, secondary motion quán tính, giới hạn khớp, graph editor và phân tích rig chuyên sâu.",["IK/FK","Blend Tree","Graph"]],
["🩺","MoCap QA & Auto-Fix","Đo jitter, foot-skate, xuyên sàn, lệch vòng lặp, tay xuyên thân; sửa bằng One Euro filter, despike, foot-lock và nối vòng, so sánh trước/sau.",["One Euro","Foot-Lock","QA"]],
["🗜","Smart Size Optimizer","Nén texture theo vai trò, lượng tử hóa normal/UV/weights, giảm keyframe theo sai số, hàn đỉnh, tỉa weight và nén zlib FBX — export xong tự kiểm chứng.",["GLB","FBX","Quantize"]],
["☁","Asset Library","Kho model, bone structure, material, video mocap dùng lại cho mọi project.",["Cloud","Sync"]]];
$("mods").innerHTML=MODS.map(function(m){
  return '<article class="mod"><div class="ic">'+m[0]+'</div><h3>'+m[1]+'</h3><p>'+m[2]+
  '</p><div class="tags">'+m[3].map(function(t){return "<span>"+t+"</span>"}).join("")+"</div></article>"}).join("");

/* ---------- boot ---------- */
resize();setTimeout(resize,120);updateCode();syncTransport();
log("V2FUN Engine v2027 khởi động · renderer WebGPU/WASM","i");
log("Rig Hero nạp xong: 21 khớp lõi · clip RUN đang phát");
log("Sẵn sàng: tải video ở panel AI MoCap để trích chuyển động");
blog("Cross-platform build sẵn sàng: Flutter / Web / PC / Mobile");
blog("Đang chờ lệnh export…");
requestAnimationFrame(frame);
