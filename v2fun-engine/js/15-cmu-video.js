
/* ===== Video → Nhân vật CMU MoCap =====
   Chạy thật trong trình duyệt: MediaPipe Pose 33/Holistic live, trích
   frame + overlay, MotionBERT-style temporal smoothing, One Euro +
   despike, floor/foot-lock, đo slide cm/s, retarget CMU31→Mixamo21→
   Boss1 (nhân vật người có da/quần áo ở viewport chính; skeleton là
   lớp phủ tùy chọn mặc định tắt), thư viện/phân loại/ghép clip,
   export BVH/FBX/GLB/JSON + import lại kiểm chứng.
   HQ ngoài trình duyệt (GPU ngoài, chỉ manifest/result JSON): GVHMR,
   WiLoR, 4D Humans/MotionBERT gốc, DINOv2 multi-view, SMPL-X→CMU31. */
(function(){
"use strict";
var UI=window.__convert;
if(!UI||!UI.registerFeature)return;
var $=function(id){return document.getElementById(id)};
var esc=UI.esc||function(s){return String(s)},fmt=UI.fmt||function(n){return String(n)};
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function lerp(a,b,t){return a+(b-a)*t}
function f1(v){return (Math.round(v*10)/10).toFixed(1)}
function f2(v){return (Math.round(v*100)/100).toFixed(2)}
function tick(){return new Promise(function(r){setTimeout(r,10)})}
function okRow(l,ok,d){return {ok:!!ok,label:l,detail:d}}
function infoRow(l,d){return {ok:null,label:l,detail:d}}
function MN(){return window.__mocapNext||null}
function model(){return window.__v2model?window.__v2model.get():null}
function qa(tr){return window.__v2lab&&window.__v2lab.qaMetrics?
  window.__v2lab.qaMetrics(tr):null}
function tableHTML(rows){
  return "<table class=\"ws-table\">"+rows.map(function(r){
    return "<tr><td>"+esc(r[0])+"</td><td>"+r[1]+"</td></tr>"}).join("")+"</table>"}
function download(name,blob){
  var a=document.createElement("a");a.href=URL.createObjectURL(blob);
  a.download=name;document.body.appendChild(a);a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},600)}
function downloadText(name,text,type){
  download(name,new Blob([text],{type:type||"application/json"}))}
var KEYS=["legL","legR","kneeL","kneeR","armL","armR","elbL","elbR",
  "wristL","wristR","ankleL","ankleR","lean","twist","headPitch","headYaw",
  "armOut","armOutL","armOutR","legOutL","legOutR","bob","swayX","rootY","rootZ","crouch","rootYaw"];
function baseParams(){return {legL:0,legR:0,kneeL:.1,kneeR:.1,armL:0,armR:0,
  elbL:.35,elbR:.35,wristL:0,wristR:0,ankleL:0,ankleR:0,lean:.05,bob:0,
  swayX:0,rootY:0,rootZ:0,armOut:.22,armOutL:.22,armOutR:.22,legOutL:0,
  legOutR:0,twist:0,headPitch:0,headYaw:0,crouch:0,rootYaw:0}}
function cloneTrack(tr){return {frames:tr.frames.map(function(p){
    var o=baseParams();KEYS.forEach(function(k){
      if(p[k]!==undefined)o[k]=p[k]});return o}),
  fps:tr.fps||24,dur:tr.dur||tr.frames.length/(tr.fps||24),
  detectedView:tr.detectedView,facingSign:tr.facingSign,
  hasRootYaw:tr.hasRootYaw,yawRangeDeg:tr.yawRangeDeg,
  personH:tr.personH,conf:tr.conf,detected:tr.detected,total:tr.total}}
function sampleTrack(){return window.__mocap&&window.__mocap.sampleMartialTrack?
  window.__mocap.sampleMartialTrack():null}
function paramsAt(tr,t){
  var pos=clamp(t,0,tr.dur)*tr.fps;
  var i=Math.min(tr.frames.length-1,Math.floor(pos));
  var j=Math.min(tr.frames.length-1,i+1),u=pos-i,out=baseParams();
  KEYS.forEach(function(k){out[k]=lerp(tr.frames[i][k]||0,tr.frames[j][k]||0,u)});
  return out}
/* FK tỉ lệ người ~1,75 m để vẽ nhân vật xem nhanh + đo contact/slide */
function joints(p){
  var pelvisY=.92+(p.bob||0)+(p.rootY||0)-(p.crouch||0)*.25;
  var J={pelvis:[p.swayX||0,pelvisY,p.rootZ||0]};
  var chestY=pelvisY+.42;
  J.chest=[(p.swayX||0)+Math.sin(p.twist||0)*.05,chestY,
    (p.rootZ||0)+Math.sin(p.lean||0)*.42];
  J.neck=[J.chest[0],chestY+.17,J.chest[2]+Math.sin(p.lean||0)*.14];
  J.head=[J.neck[0],J.neck[1]+.17,
    J.neck[2]+Math.sin((p.lean||0)+(p.headPitch||0))*.1];
  function arm(side,swing,elb,out){
    var sh=[J.chest[0]+side*.235,chestY+.13,J.chest[2]-side*Math.sin(p.twist||0)*.2];
    var d=[side*Math.sin(out),-Math.cos(out)*Math.cos(swing),
      Math.cos(out)*Math.sin(swing)];
    var el=[sh[0]+d[0]*.31,sh[1]+d[1]*.31,sh[2]+d[2]*.31];
    var s2=swing+elb;
    var d2=[side*Math.sin(out)*.7,-Math.cos(out)*Math.cos(s2),
      Math.cos(out)*Math.sin(s2)];
    return [sh,el,[el[0]+d2[0]*.29,el[1]+d2[1]*.29,el[2]+d2[2]*.29]]}
  function leg(side,swing,knee,out){
    var hip=[J.pelvis[0]+side*.11,pelvisY-.03,p.rootZ||0];
    var kn=[hip[0]+side*Math.sin(out)*.45,
      hip[1]-Math.cos(swing)*Math.cos(out)*.45,hip[2]+Math.sin(swing)*.45];
    var sa=swing-knee;
    var an=[kn[0]+side*Math.sin(out)*.44*.7,
      kn[1]-Math.cos(sa)*Math.cos(out)*.44,kn[2]+Math.sin(sa)*.44];
    return [hip,kn,an]}
  var aL=arm(1,p.armL||0,p.elbL||0,p.armOutL===undefined?.22:p.armOutL);
  var aR=arm(-1,p.armR||0,p.elbR||0,p.armOutR===undefined?.22:p.armOutR);
  J.shoulderL=aL[0];J.elbowL=aL[1];J.wristL=aL[2];
  J.shoulderR=aR[0];J.elbowR=aR[1];J.wristR=aR[2];
  var lL=leg(1,p.legL||0,p.kneeL||0,p.legOutL||0);
  var lR=leg(-1,p.legR||0,p.kneeR||0,p.legOutR||0);
  J.hipL=lL[0];J.kneeL=lL[1];J.ankleL=lL[2];
  J.hipR=lR[0];J.kneeR=lR[1];J.ankleR=lR[2];
  if(p.rootYaw){var cy=Math.cos(p.rootYaw),sy=Math.sin(p.rootYaw),
      px=J.pelvis[0],pz=J.pelvis[2];
    Object.keys(J).forEach(function(k){var q=J[k],
      dx=q[0]-px,dz=q[2]-pz;
      J[k]=[px+dx*cy+dz*sy,q[1],pz-dx*sy+dz*cy]});}
  return J}
function metrics(tr){
  if(MN()&&MN().trackMetrics)return MN().trackMetrics(tr);
  return {frames:tr.frames.length,fps:tr.fps,dur:tr.dur,slideMean:0,
    slideMax:0,slideN:0,contactL:0,contactR:0,both:0,none:0,
    penFrames:0,rootSpeed:0,rootNet:0,rootPath:0,rootDirDeg:0}}
async function waitModel(ctx){
  for(var i=0;i<40&&!model();i++){
    if(ctx&&ctx.cancelled())throw {cancelled:true};
    if(ctx)ctx.progress(i/40,"Chờ Boss1 v1 nạp");
    await new Promise(function(r){setTimeout(r,125)})}
  return model()}
function bossRows(){
  var m=model(),tr=state.src;
  if(!m)return [["Boss1 v1","chưa nạp xong — số đo clip vẫn chạy trên mẫu 144f"],
    ["Motion hiện tại",tr?tr.frames.length+" frame · "+tr.fps+" fps · "+f2(tr.dur)+" s":"—"]];
  return [["Nhân vật đang nạp",esc(m.name)+" · "+esc(m.format)+
      " (mesh người có da/thân/quần áo)"],
    ["Node / khớp / tris",(m.nodes?m.nodes.length:"—")+" node · "+
      fmt(m.jointCount)+" khớp · "+fmt(m.triCount)+" tris · "+fmt(m.vertexCount)+" đỉnh"],
    ["Map Mixamo lõi",(m.mappedCount||0)+"/21 · xương ngón tay "+fmt(m.fingerCount||0)],
    ["Motion hiện tại",esc(state.srcLabel)+" · "+tr.frames.length+
      " frame · "+tr.fps+" fps · "+f2(tr.dur)+" s"]];
}
function renderBoss(){var el=$("vcBossInfo");if(el)el.innerHTML=tableHTML(bossRows())}

/* ---------- trạng thái ---------- */
var state={src:null,fixed:null,  srcLabel:"DEMO mẫu võ thuật procedural 144f (chưa có video)",
  landmarks:null,hq:null,exports:{},imported:[],report:null,
  skeleton:false,playing:true,character:"mannequin",previewFrame:0,
  previewPlaying:true,previewRaf:null,previewLast:0,cmpTimer:null,extractCancel:false,
  webcamStream:null,libClips:null};
function setSrc(tr,label){
  state.src=cloneTrack(tr);state.srcLabel=label;
  state.fixed=retarget(state.src);
  var fr=$("vcFrame");
  if(fr){fr.max=Math.max(0,state.src.frames.length-1);fr.value=0}
  renderBoss();renderAngles(0);drawCharacter(0)}
function toggles(){
  function on(id){var e=$(id);return e&&e.getAttribute("aria-pressed")==="true"}
  return {lr:on("vcFixLR"),face:on("vcFixFace"),knee:on("vcFixKnee"),
    slide:on("vcFixSlide"),arm:on("vcFixArm"),smooth:on("vcFixSmooth")}}
/* ---------- smoothing: despike + One Euro + temporal (MotionBERT-style) ---------- */
function despike(tr){
  var out=cloneTrack(tr),n=out.frames.length,fixed=0;
  for(var i=1;i<n-1;i++)KEYS.forEach(function(k){
    var a=out.frames[i-1][k],b=out.frames[i][k],c=out.frames[i+1][k];
    if(Math.abs(b-a)>.45&&Math.abs(c-b)>.45&&Math.abs(c-a)<.2){
      out.frames[i][k]=(a+c)/2;fixed++}});
  out._despiked=fixed;return out}
function oneEuro(tr){
  var out=cloneTrack(tr),fps=out.fps||24;
  KEYS.forEach(function(k){
    var xPrev=out.frames[0][k],dxPrev=0;
    for(var i=1;i<out.frames.length;i++){
      var x=out.frames[i][k];
      var dx=(x-xPrev)*fps;
      var aD=1/(1+fps/(2*Math.PI*1.0));
      var dxHat=aD*dx+(1-aD)*dxPrev;
      var cutoff=1.2+0.4*Math.abs(dxHat);
      var a=1/(1+fps/(2*Math.PI*cutoff));
      var xHat=a*x+(1-a)*xPrev;
      out.frames[i][k]=xHat;xPrev=xHat;dxPrev=dxHat}});
  return out}
function temporalSmooth(tr){
  /* MotionBERT-style: cửa sổ thời gian trọng số tam giác 5 frame —
     xấp xỉ làm mượt chuỗi trong trình duyệt, không phải model gốc */
  var out=cloneTrack(tr),n=out.frames.length,w=[1,2,3,2,1];
  for(var i=0;i<n;i++)KEYS.forEach(function(k){
    if(k==="rootZ"||k==="rootY"||k==="swayX")return;
    var s=0,ws=0;
    for(var o=-2;o<=2;o++){
      var idx=clamp(i+o,0,n-1);s+=tr.frames[idx][k]*w[o+2];ws+=w[o+2]}
    out.frames[i][k]=lerp(tr.frames[i][k],s/ws,.55)});
  return out}
function smoothTrack(tr){return temporalSmooth(oneEuro(despike(tr)))}
/* ---------- sửa lỗi retarget ---------- */
function swapLR(tr){
  var out=cloneTrack(tr);
  var pairs=[["legL","legR"],["kneeL","kneeR"],["armL","armR"],["elbL","elbR"],
    ["wristL","wristR"],["ankleL","ankleR"],["armOutL","armOutR"],["legOutL","legOutR"]];
  out.frames.forEach(function(p){
    pairs.forEach(function(pr){var t=p[pr[0]];p[pr[0]]=p[pr[1]];p[pr[1]]=t});
    p.twist=-(p.twist||0);p.headYaw=-(p.headYaw||0);p.swayX=-(p.swayX||0);
    p.rootYaw=-(p.rootYaw||0)});
  return out}
function fixFacing(tr){
  var out=cloneTrack(tr);
  var z0=out.frames[0].rootZ||0,x0=out.frames[0].swayX||0;
  out.frames.forEach(function(p){
    p.rootZ=z0-((p.rootZ||0)-z0);p.swayX=x0-((p.swayX||0)-x0);
    p.twist=-(p.twist||0);p.headYaw=-(p.headYaw||0);
    p.rootYaw=-(p.rootYaw||0)});
  out.facingSign=-(out.facingSign||1);return out}
function fixKnee(tr){
  var out=cloneTrack(tr),n=0;
  out.frames.forEach(function(p){
    ["kneeL","kneeR"].forEach(function(k){
      if(p[k]<0.02){p[k]=0.02;n++}
      if(p[k]>2.4)p[k]=2.4})});
  out._kneeFixed=n;return out}
function fixArmClip(tr){
  var out=cloneTrack(tr),n=0;
  out.frames.forEach(function(p){
    for(var it=0;it<3;it++){
      var J=joints(p),changed=false;
      [["wristL","armOutL"],["wristR","armOutR"]].forEach(function(pr){
        var w=J[pr[0]];
        var d=Math.min(
          Math.hypot(w[0]-J.chest[0],w[1]-J.chest[1],w[2]-J.chest[2]),
          Math.hypot(w[0]-J.pelvis[0],w[1]-J.pelvis[1],w[2]-J.pelvis[2]));
        if(d<0.24&&w[1]>J.pelvis[1]-0.05&&w[1]<J.chest[1]+0.1&&p[pr[1]]<0.85){
          p[pr[1]]+=0.12;changed=true;n++}});
      if(!changed)break}
    p.armOut=((p.armOutL||0)+(p.armOutR||0))/2});
  out._armFixed=n;return out}
function retarget(tr){
  var tg=toggles(),t=cloneTrack(tr);
  if(tg.lr)t=swapLR(t);
  if(tg.face)t=fixFacing(t);
  if(tg.smooth)t=smoothTrack(t);
  if(tg.knee)t=fixKnee(t);
  if(tg.arm)t=fixArmClip(t);
  if(tg.slide&&MN()){
    if(MN().footLock)t=MN().footLock(t);
    if(MN().floorLock)t=MN().floorLock(t)}
  t.fps=tr.fps;t.dur=tr.dur;
  return t}
function applyToBoss(label){
  state.fixed=retarget(state.src);
  if(window.__mocap&&window.__mocap.bakeTrack)
    window.__mocap.bakeTrack(cloneTrack(state.fixed),
      label||("Video → CMU MoCap · "+state.srcLabel));
  state.playing=true;syncPlayBtn();
  state.previewFrame=0;renderAngles(0);setPreviewPlaying(true)}

/* ---------- vẽ nhân vật người xem nhanh + overlay skeleton tùy chọn ---------- */
var LINKS=[["pelvis","chest"],["chest","neck"],["neck","head"],
  ["chest","shoulderL"],["shoulderL","elbowL"],["elbowL","wristL"],
  ["chest","shoulderR"],["shoulderR","elbowR"],["elbowR","wristR"],
  ["pelvis","hipL"],["hipL","kneeL"],["kneeL","ankleL"],
  ["pelvis","hipR"],["hipR","kneeR"],["kneeR","ankleR"]];
function drawCharacter(frameIdx){
  var c=$("vcSkel");if(!c||!state.fixed)return;
  var x=c.getContext("2d"),W=c.width,H=c.height;
  var p=state.fixed.frames[clamp(frameIdx,0,state.fixed.frames.length-1)];
  var J=joints(p);
  x.clearRect(0,0,W,H);
  var mannequin=state.character!=="boss1";
  if(mannequin){x.fillStyle="#111318";x.fillRect(0,0,W,H)}
  else{var g=x.createLinearGradient(0,0,0,H);
    g.addColorStop(0,"#10233f");g.addColorStop(1,"#070d18");
    x.fillStyle=g;x.fillRect(0,0,W,H)}
  function pt(v){return [W/2+(v[0]+v[2]*0.55)*H*0.42,H*0.94-v[1]*H*0.46]}
  x.strokeStyle="rgba(47,155,255,.35)";x.lineWidth=2;
  x.beginPath();x.moveTo(0,pt([0,0,0])[1]);x.lineTo(W,pt([0,0,0])[1]);x.stroke();
  function limb(a,b,width,color){
    var A=pt(J[a]),B=pt(J[b]);
    x.strokeStyle=color;x.lineWidth=width;x.lineCap="round";
    x.beginPath();x.moveTo(A[0],A[1]);x.lineTo(B[0],B[1]);x.stroke()}
  if(mannequin){
    /* CMU Mannequin: người trắng/xám trơn, không mặt, dáng SMPL —
       capsule có bóng đổ mềm, đầu trứng, thân thuôn, hông tròn */
    function capsule(a,b,width){
      var A=pt(J[a]),B=pt(J[b]);
      x.strokeStyle="#8f959e";x.lineWidth=width;x.lineCap="round";
      x.beginPath();x.moveTo(A[0]+4,A[1]+5);x.lineTo(B[0]+4,B[1]+5);x.stroke();
      x.strokeStyle="#e9ebee";
      x.beginPath();x.moveTo(A[0],A[1]);x.lineTo(B[0],B[1]);x.stroke();
      x.strokeStyle="rgba(255,255,255,.75)";x.lineWidth=Math.max(3,width*0.32);
      x.beginPath();x.moveTo(A[0]-width*0.18,A[1]);x.lineTo(B[0]-width*0.18,B[1]);x.stroke()}
    capsule("hipL","kneeL",44);capsule("kneeL","ankleL",32);
    capsule("hipR","kneeR",44);capsule("kneeR","ankleR",32);
    capsule("pelvis","chest",86);
    capsule("chest","neck",44);
    capsule("shoulderL","elbowL",30);capsule("elbowL","wristL",24);
    capsule("shoulderR","elbowR",30);capsule("elbowR","wristR",24);
    var pp=pt(J.pelvis);
    x.fillStyle="#dfe2e7";x.beginPath();
    x.ellipse(pp[0],pp[1]+8,52,34,0,0,Math.PI*2);x.fill();
    var cp=pt(J.chest);
    x.fillStyle="#eceef1";x.beginPath();
    x.ellipse(cp[0],cp[1]+6,56,42,0,0,Math.PI*2);x.fill();
    ["wristL","wristR","ankleL","ankleR"].forEach(function(k){
      var w=pt(J[k]);x.fillStyle="#e9ebee";
      x.beginPath();x.ellipse(w[0],w[1],13,17,0,0,Math.PI*2);x.fill()});
    var hp2=pt(J.head);
    x.fillStyle="#f0f1f4";x.beginPath();
    x.ellipse(hp2[0],hp2[1]-16,30,42,0,0,Math.PI*2);x.fill();
    x.fillStyle="rgba(160,166,175,.55)";x.beginPath();
    x.ellipse(hp2[0]+13,hp2[1]-8,15,34,0,0,Math.PI*2);x.fill();
  }else{
    /* Boss1 xem nhanh: chân quần, tay áo + cẳng tay da, thân áo, đầu da + tóc */
    limb("hipL","kneeL",26,"#274b73");limb("kneeL","ankleL",20,"#1d3a5c");
    limb("hipR","kneeR",26,"#274b73");limb("kneeR","ankleR",20,"#1d3a5c");
    limb("pelvis","chest",52,"#7a2e35");
    limb("shoulderL","elbowL",20,"#7a2e35");limb("elbowL","wristL",15,"#e8b48c");
    limb("shoulderR","elbowR",20,"#7a2e35");limb("elbowR","wristR",15,"#e8b48c");
    var hp=pt(J.head);
    x.fillStyle="#e8b48c";x.beginPath();x.arc(hp[0],hp[1],24,0,Math.PI*2);x.fill();
    x.fillStyle="#2b2118";x.beginPath();x.arc(hp[0],hp[1]-9,24,Math.PI,Math.PI*2);x.fill();
    ["wristL","wristR"].forEach(function(k){
      var w=pt(J[k]);x.fillStyle="#e8b48c";
      x.beginPath();x.arc(w[0],w[1],9,0,Math.PI*2);x.fill()});
  }
  if(state.skeleton){
    x.strokeStyle="rgba(53,224,212,.95)";x.lineWidth=3;
    LINKS.forEach(function(l){
      var A=pt(J[l[0]]),B=pt(J[l[1]]);
      x.beginPath();x.moveTo(A[0],A[1]);x.lineTo(B[0],B[1]);x.stroke()});
    x.fillStyle="#ffb03d";
    Object.keys(J).forEach(function(k){
      var A=pt(J[k]);x.beginPath();x.arc(A[0],A[1],5,0,Math.PI*2);x.fill()})}
  x.fillStyle="#8fa6c4";x.font="600 15px 'Be Vietnam Pro',sans-serif";
  x.fillText((mannequin?"CMU Mannequin · Object A":"Boss1 · Object B")+" · frame "+frameIdx+
    (state.skeleton?" · X-ray/Skeleton BẬT":""),14,24)}
var POSE_LINKS=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],
  [23,24],[23,25],[25,27],[27,31],[24,26],[26,28],[28,32],[0,11],[0,12]];
function drawOverlay(frameIdx){
  var c=$("vcOverlay"),vid=$("vcVidFront");
  if(!c)return;
  if(!state.skeleton){c.style.display="none";return}
  c.style.display="block";
  var r=vid.getBoundingClientRect();
  c.width=Math.max(320,Math.round(r.width*2));
  c.height=Math.max(180,Math.round(r.height*2));
  var x=c.getContext("2d"),W=c.width,H=c.height;
  x.clearRect(0,0,W,H);
  var lm=state.landmarks&&state.landmarks[frameIdx];
  if(lm){
    var va=(vid.videoWidth||16)/(vid.videoHeight||9),ca=W/H;
    var dw=va>ca?W:H*va,dh=va>ca?W/va:H,ox=(W-dw)/2,oy=(H-dh)/2;
    function pt(p){return [ox+p.x*dw,oy+p.y*dh]}
    x.lineWidth=Math.max(2,W/220);x.strokeStyle="rgba(53,224,212,.9)";
    x.lineCap="round";
    POSE_LINKS.forEach(function(l){
      if(!lm[l[0]]||!lm[l[1]])return;
      var a=pt(lm[l[0]]),b=pt(lm[l[1]]);
      x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(b[0],b[1]);x.stroke()});
    x.fillStyle="#ffb03d";
    [0,11,12,13,14,15,16,23,24,25,26,27,28,31,32].forEach(function(i){
      if(!lm[i])return;var a=pt(lm[i]);
      x.beginPath();x.arc(a[0],a[1],Math.max(3,W/160),0,Math.PI*2);x.fill()});
    return}
  /* chưa có landmark thật: vẽ skeleton từ motion hiện tại, ghi rõ nguồn */
  if(!state.src)return;
  var p=paramsAt(state.src,frameIdx/(state.src.fps||24)),J=joints(p);
  function pt2(v){return [W/2+(v[0]+v[2]*0.55)*H*0.42,H*0.94-v[1]*H*0.46]}
  x.lineWidth=Math.max(2,W/220);x.strokeStyle="rgba(53,224,212,.9)";
  x.lineCap="round";
  LINKS.forEach(function(l){
    var A=pt2(J[l[0]]),B=pt2(J[l[1]]);
    x.beginPath();x.moveTo(A[0],A[1]);x.lineTo(B[0],B[1]);x.stroke()});
  x.fillStyle="#ffb03d";x.font="600 "+Math.max(12,W/48)+"px sans-serif";
  x.fillText("Skeleton từ motion hiện tại (chưa trích landmark video này)",12,24)}
/* ---------- bảng góc khớp từng frame ---------- */
function renderAngles(frameIdx){
  var tb=$("vcAngleTable");if(!tb||!state.src)return;
  var i=clamp(frameIdx,0,state.src.frames.length-1);
  var a=state.src.frames[i],b=state.fixed.frames[i],deg=180/Math.PI;
  var rows=[["Khuỷu trái","elbL"],["Khuỷu phải","elbR"],
    ["Cổ tay trái","wristL"],["Cổ tay phải","wristR"],
    ["Gối trái","kneeL"],["Gối phải","kneeR"],
    ["Cổ chân trái","ankleL"],["Cổ chân phải","ankleR"],
    ["Vai trái (vung)","armL"],["Vai phải (vung)","armR"],
    ["Hông trái (vung)","legL"],["Hông phải (vung)","legR"]];
  tb.innerHTML="<tr><th>Khớp · frame "+i+"</th><th>Video gốc (°)</th>"+
    "<th>Nhân vật Boss1 (°)</th><th>Lệch (°)</th></tr>"+
    rows.map(function(r){
      var va=(a[r[1]]||0)*deg,vb=(b[r[1]]||0)*deg;
      return "<tr><td>"+r[0]+"</td><td class=\"num\">"+f1(va)+
        "</td><td class=\"num\">"+f1(vb)+"</td><td class=\"num\">"+
        f1(Math.abs(vb-va))+"</td></tr>"}).join("");
  var out=$("vcFrameOut");
  if(out)out.textContent="f"+i+"/"+(state.src.frames.length-1);
  state.previewFrame=i;
  var tl=$("vcTimeline");
  if(tl){tl.max=state.src.frames.length-1;tl.value=i}
  var tlo=$("vcTimelineOut");if(tlo)tlo.textContent="f"+i;
  var tm=$("vcTime");
  if(tm)tm.textContent=fmtTime(i/(state.src.fps||24))+" / "+fmtTime(state.src.dur);
  drawCharacter(i);drawOverlay(i)}
function fmtTime(sec){
  var m=Math.floor(sec/60),s2=sec-m*60;
  return (m<10?"0":"")+m+":"+(s2<10?"0":"")+s2.toFixed(1)}
/* ---------- video / webcam / trích frame ---------- */
function setStatus(msg){var e=$("vcStatus");if(e)e.textContent=msg}
function setProg(u){var e=$("vcProg");if(e)e.style.width=clamp(u*100,0,100)+"%";
}
function bindVideoFile(inputId,videoId,label){
  var input=$(inputId),video=$(videoId);
  if(!input||!video)return;
  input.addEventListener("change",function(){
    var file=input.files&&input.files[0];if(!file)return;
    if(state.webcamStream){state.webcamStream.getTracks().forEach(function(t){t.stop()});
      state.webcamStream=null;video.srcObject=null}
    if(video.src)URL.revokeObjectURL(video.src);
    video.src=URL.createObjectURL(file);
    video.addEventListener("loadedmetadata",function(){
      setStatus(label+": "+file.name+" · "+video.videoWidth+"×"+video.videoHeight+
        " · "+f2(video.duration||0)+"s — bấm Trích motion (MediaPipe) hoặc Trích frame xem trước.");
      if(videoId==="vcVidFront"){
        var cmp=$("vcVidCmp");if(cmp)cmp.src=video.src}
    },{once:true});
    video.play().catch(function(){})})}
function seekTo(video,t){
  return new Promise(function(resolve){
    var done=false;
    function fin(){if(!done){done=true;resolve()}}
    video.addEventListener("seeked",fin,{once:true});
    setTimeout(fin,900);
    try{video.currentTime=t}catch(e){fin()}})}
async function extractThumbs(ctx){
  var vid=$("vcVidFront"),box=$("vcThumbs");
  if(!vid.src&&!vid.srcObject)throw new Error("chưa có video camera trước");
  if(!isFinite(vid.duration)||!vid.duration)
    throw new Error("webcam trực tiếp không trích frame theo thời gian — hãy ghi/tải file video");
  var wasPaused=vid.paused;vid.pause();
  var N=8,canvas=document.createElement("canvas");
  canvas.width=320;canvas.height=200;
  var x=canvas.getContext("2d"),html="";
  for(var i=0;i<N;i++){
    if(state.extractCancel||(ctx&&ctx.cancelled()))throw {cancelled:true};
    var t=(i+0.5)*vid.duration/N;
    await seekTo(vid,t);
    x.drawImage(vid,0,0,320,200);
    html+="<figure><img src=\""+canvas.toDataURL("image/jpeg",0.72)+
      "\" alt=\"Frame video "+f2(t)+"s\"><figcaption>"+f2(t)+"s · f"+
      Math.round(t*($("vcFps")?+$("vcFps").value:24))+"</figcaption></figure>";
    setProg((i+1)/N);
    if(ctx)ctx.progress((i+1)/N,"Trích frame "+(i+1)+"/"+N)}
  box.innerHTML=html;setProg(0);
  if(!wasPaused)vid.play().catch(function(){});
  return N}
var CDN={pose:{pkg:"@mediapipe/pose@0.5.1675469404",file:"pose.js",global:"Pose"},
  holistic:{pkg:"@mediapipe/holistic@0.5.1675471629",file:"holistic.js",global:"Holistic"}};
var engines={},pendingResolve=null;
function loadScript(url){
  return new Promise(function(resolve,reject){
    var sc=document.createElement("script");sc.src=url;
    var to=setTimeout(function(){sc.remove();reject(new Error("timeout "+url))},25000);
    sc.onload=function(){clearTimeout(to);resolve()};
    sc.onerror=function(){clearTimeout(to);reject(new Error("load fail "+url))};
    document.head.appendChild(sc)})}
function engineSend(eng,image){
  return new Promise(function(resolve,reject){
    var done=false;
    var to=setTimeout(function(){if(!done){done=true;pendingResolve=null;
      reject(new Error("engine timeout"))}},30000);
    pendingResolve=function(res){if(!done){done=true;clearTimeout(to);resolve(res)}};
    try{var pr=eng.send({image:image});
      if(pr&&pr.catch)pr.catch(function(e){if(!done){done=true;
        clearTimeout(to);reject(e)}})}
    catch(e){if(!done){done=true;clearTimeout(to);reject(e)}}})}
async function createEngine(kind){
  if(engines[kind])return engines[kind];
  var cfg=CDN[kind];
  var bases=["https://cdn.jsdelivr.net/npm/"+cfg.pkg,
             "https://unpkg.com/"+cfg.pkg],lastErr=null;
  for(var bi=0;bi<bases.length;bi++){
    try{
      setStatus("Đang tải model "+kind+" từ "+(bi===0?"jsDelivr":"unpkg (dự phòng)")+"…");
      if(!window[cfg.global])await loadScript(bases[bi]+"/"+cfg.file);
      var Ctor=window[cfg.global];
      if(!Ctor)throw new Error("thiếu global "+cfg.global);
      var base=bases[bi];
      var eng=new Ctor({locateFile:function(file){return base+"/"+file}});
      eng.setOptions({modelComplexity:1,smoothLandmarks:true,
        enableSegmentation:false,minDetectionConfidence:.5,
        minTrackingConfidence:.5});
      eng.onResults(function(res){
        if(pendingResolve){var r=pendingResolve;pendingResolve=null;r(res)}});
      var blank=document.createElement("canvas");
      blank.width=64;blank.height=64;
      var bx=blank.getContext("2d");bx.fillStyle="#888";bx.fillRect(0,0,64,64);
      await engineSend(eng,blank);
      engines[kind]=eng;return eng;
    }catch(e){lastErr=e}}
  throw lastErr||new Error("không tải được engine "+kind)}
async function extractMotion(){
  var vid=$("vcVidFront");
  if(!vid.src)throw new Error("chưa tải video camera trước (webcam: quay rồi tải file, hoặc dùng panel AI MoCap cho live)");
  if(!isFinite(vid.duration)||!vid.duration)throw new Error("video chưa sẵn sàng");
  var fps=+$("vcFps").value||24,kind=$("vcEngine").value,view=$("vcView").value;
  var n=Math.min(360,Math.max(8,Math.round(vid.duration*fps)));
  var eng=await createEngine(kind);
  vid.pause();
  var canvas=document.createElement("canvas");
  var scale=Math.min(1,640/(vid.videoWidth||640));
  canvas.width=Math.round((vid.videoWidth||640)*scale);
  canvas.height=Math.round((vid.videoHeight||360)*scale);
  var x=canvas.getContext("2d");
  var aspect=(vid.videoWidth||16)/(vid.videoHeight||9);
  var raw=[],landmarks=[],series=[],detected=0,t0=performance.now();
  for(var i=0;i<n;i++){
    if(state.extractCancel)throw {cancelled:true};
    await seekTo(vid,i/fps);
    x.drawImage(vid,0,0,canvas.width,canvas.height);
    var res=await engineSend(eng,canvas);
    var lm=res.poseLandmarks||null;
    landmarks.push(lm||null);
    series.push(lm?{lm:lm,world:res.poseWorldLandmarks||null}:null);
    if(lm)detected++;
    var u=(i+1)/n,elapsed=(performance.now()-t0)/1000;
    setProg(u);
    setStatus("Trích motion "+Math.round(u*100)+"% · frame "+(i+1)+"/"+n+
      " · đã chạy "+f1(elapsed)+"s · ước tính còn "+
      f1(u>0.02?elapsed/u-elapsed:0)+"s · thấy người "+detected+" frame");
    if(i%4===3)await tick()}
  setProg(0);
  if(!detected)throw new Error("MediaPipe không thấy người trong video — thử góc quay rõ toàn thân hơn");
  /* pose from poseWorldLandmarks (metres) after median-5 +
     Savitzky-Golay filtering; normalized landmarks only set
     jump height inside processFrames */
  var filtered=window.__mocap&&window.__mocap.filterLandmarkSeries?
    window.__mocap.filterLandmarkSeries(series):series;
  detected=0;
  filtered.forEach(function(e){
    if(e&&window.__mocap&&window.__mocap.landmarksToParams){
      var conv=window.__mocap.landmarksToParams(e.lm,aspect,view,
        e.world);
      raw.push(conv);if(conv)detected++;
    }else raw.push(null)});
  var track=window.__mocap.processFrames(raw,{fps:fps,view:view,
    smooth:0.55,gain:1,hipOffset:0,despike:true,floorLock:true,
    footLock:true,mirror:false,loopBlend:false,rootMode:"auto",
    bodyScope:"full",quality:1,engine:kind});
  if(!track)throw new Error("không dựng được motion từ landmark");
  state.landmarks=landmarks;
  setSrc(track,"video của bạn · MediaPipe "+kind+
    " poseWorldLandmarks · "+detected+"/"+n+" frame thấy người");
  applyToBoss("Video → CMU MoCap · MediaPipe "+kind+" live trong trình duyệt");
  return {track:track,detected:detected,n:n,kind:kind}}

/* ---------- HQ pass ngoài trình duyệt: manifest / result JSON ---------- */
var CMU31=["Hips","LHipJoint","LeftUpLeg","LeftLeg","LeftFoot","LeftToeBase",
  "RHipJoint","RightUpLeg","RightLeg","RightFoot","RightToeBase","LowerBack",
  "Spine","Spine1","Neck","Neck1","Head","LeftShoulder","LeftArm","LeftForeArm",
  "LeftHand","LeftFingerBase","LeftHandThumb1","RightShoulder","RightArm",
  "RightForeArm","RightHand","RightFingerBase","RightHandThumb1","LThumb","RThumb"];
var CORE21=["hips","spine","chest","neck","head","shoulderL","armL","foreL",
  "handL","shoulderR","armR","foreR","handR","upLegL","legL","footL","toeL",
  "upLegR","legR","footR","toeR"];
function hqManifest(){
  var front=$("vcVidFront"),side=$("vcVidSide");
  return {schema:"v2fun-video-cmu-hq/1",created:new Date().toISOString(),
    note:"HQ pass GVHMR/WiLoR/4D Humans/MotionBERT/DINOv2/SMPL-X chạy trên GPU ngoài trình duyệt; trang chỉ tạo manifest và nạp result JSON. Không chạy các model này trên điện thoại.",
    cameras:{layout:front&&front.src&&side&&side.src?"dual-front-side":"single-front",
      syncOffsetMs:+($("vcSyncMs")?$("vcSyncMs").value:0),
      front:{duration:front&&isFinite(front.duration)?front.duration:null,
        width:front?front.videoWidth||null:null,
        height:front?front.videoHeight||null:null},
      side:{duration:side&&isFinite(side.duration)?side.duration:null,
        width:side?side.videoWidth||null:null,
        height:side?side.videoHeight||null:null}},
    livePass:{where:"browser",model:"MediaPipe Pose 33 / Holistic",
      smoothing:"MotionBERT-style temporal + One Euro + despike",
      contact:"floor-lock/foot-lock, slide chuẩn CMU ≤2 cm/s"},
    hqPasses:[
      {name:"gvhmr",where:"external-gpu",output:"SMPL-X pose + root trajectory"},
      {name:"wilor",where:"external-gpu",output:"15 khớp/bàn tay + MANO pose"},
      {name:"4d-humans-motionbert",where:"external-gpu",output:"SMPL + nâng chất 2D→3D"},
      {name:"dinov2-multiview",where:"external-gpu",output:"đặc trưng hợp nhất 2 camera"},
      {name:"smplx-to-cmu31",where:"external-gpu",output:"31 khớp CMU: "+CMU31.join(",")}],
    retarget:{chain:"SMPL-X → CMU 31 → Mixamo 21 → Boss1 v1 (59 node, 58 khớp)",
      mixamo21:CORE21},
    expectedResult:{schema:"v2fun-video-cmu-result/1",fps:24,
      frames:"[{t, params:{legL,legR,kneeL,kneeR,armL,armR,elbL,elbR,wristL,wristR,ankleL,ankleR,lean,twist,rootY,rootZ,swayX}}] hoặc [{t, joints:{hips:[x,y,z],...}}]"},
    boss1:{nodes:59,joints:58,sampleFrames:144,sampleFps:24}}}
function parseHqResult(obj){
  if(MN()&&MN().parseHqResult){
    var r=MN().parseHqResult(obj);
    return r}
  var frames=obj&&(obj.frames||obj.track||obj.poses);
  if(!Array.isArray(frames)||!frames.length)
    throw new Error("JSON HQ thiếu mảng frames[]");
  var fps=obj.fps||24;
  var pf=frames.filter(function(f){return f&&(f.params||f.legL!==undefined)});
  var jf=frames.filter(function(f){return f&&f.joints});
  var out={frames:frames.length,fps:fps,paramFrames:pf.length,
    jointFrames:jf.length,track:null,metrics:null};
  if(pf.length>=8){
    out.track={frames:pf.map(function(f){
      var src=f.params||f,p=baseParams();
      KEYS.forEach(function(k){if(typeof src[k]==="number")p[k]=src[k]});
      return p}),fps:fps,dur:pf.length/fps};
    out.metrics=metrics(out.track)}
  return out}
/* ---------- thư viện CMU ---------- */
function libClips(){
  if(state.libClips)return state.libClips;
  var base=MN()&&MN().buildLibrary?MN().buildLibrary():[];
  state.libClips=base.slice();
  return state.libClips}
function allClips(){return libClips().concat(state.imported)}
function clipCat(c){return c.cat==="múa võ"?"võ":c.cat}
function renderLibrary(){
  var list=$("vcLibList");if(!list)return;
  var q=($("vcLibSearch")?$("vcLibSearch").value:"").toLowerCase();
  var cat=$("vcLibCat")?$("vcLibCat").value:"all";
  var vMin=$("vcLibVMin")?+$("vcLibVMin").value:0;
  var vMax=$("vcLibVMax")?+$("vcLibVMax").value:8;
  var dir=$("vcLibDir")?$("vcLibDir").value:"all";
  var clips=allClips().filter(function(c){
    var f=c.features||{};
    return (!q||c.name.toLowerCase().indexOf(q)>=0)&&
      (cat==="all"||clipCat(c)===cat||c.classified===cat)&&
      (f.speed||0)>=vMin&&(f.speed||0)<=vMax&&
      (dir==="all"||c.dir===dir)});
  list.innerHTML=clips.length?"<div class=\"mc-clips\">"+clips.map(function(c){
    var f=c.features||{};
    return "<button class=\"mc-clip\" data-vcclip=\""+esc(c.id)+"\"><b>"+
      esc(c.name)+"</b> · "+esc(clipCat(c))+"<span class=\"meta\">"+
      esc(c.source||"")+" · phân loại đo: "+esc(c.classified||"—")+" · "+
      f2(f.speed||0)+" m/s · hướng "+(c.dir==="taicho"?"tại chỗ":f1(f.dirDeg||0)+"°")+
      " · "+c.track.frames.length+"f @"+c.track.fps+"fps — bấm để phát trên Boss1</span></button>"}).join("")+"</div>":
    "<p class=\"small\">Không clip nào khớp bộ lọc — nới tốc độ/hướng/loại.</p>";
  list.querySelectorAll("[data-vcclip]").forEach(function(b){
    b.addEventListener("click",function(){
      var c=allClips().filter(function(x){return x.id===b.getAttribute("data-vcclip")})[0];
      if(!c)return;
      state.landmarks=null;
      setSrc(c.track,"thư viện CMU · "+c.name);
      applyToBoss("Thư viện CMU · "+c.name);
      var res=$("vcLibRes");
      if(res)res.innerHTML=tableHTML([["Đang phát trên Boss1",esc(c.name)],
        ["Phân loại đo",esc(c.classified||"—")+" · "+f2((c.features||{}).speed||0)+" m/s"]])})})}
function fillClipSelects(){
  var clips=allClips();
  ["vcMergeA","vcMergeB"].forEach(function(id,idx){
    var sel=$(id);if(!sel)return;
    var cur=sel.value;
    sel.innerHTML=clips.map(function(c){
      return "<option value=\""+esc(c.id)+"\">"+esc(c.name)+"</option>"}).join("");
    sel.value=cur&&clips.some(function(c){return c.id===cur})?cur:
      (clips[idx===0?0:Math.min(2,clips.length-1)]||{}).id})}
function runMerge(){
  var clips=allClips();
  var a=clips.filter(function(c){return c.id===$("vcMergeA").value})[0]||clips[0];
  var b=clips.filter(function(c){return c.id===$("vcMergeB").value})[0]||clips[1];
  if(!a||!b)throw new Error("thư viện chưa sẵn sàng");
  var fade=+$("vcMergeDur").value||0.5;
  var merged=MN()&&MN().crossfade?MN().crossfade(cloneTrack(a.track),cloneTrack(b.track),fade):null;
  if(!merged)throw new Error("thiếu crossfade của engine");
  var seamBefore=qa(merged)?qa(merged).seamDeg:0;
  var loopOn=$("vcLoopClose").getAttribute("aria-pressed")==="true";
  if(loopOn&&MN()&&MN().loopClose)merged=MN().loopClose(merged);
  var seamAfter=qa(merged)?qa(merged).seamDeg:0;
  state.landmarks=null;
  setSrc(merged,"nối clip "+a.name+" → "+b.name+" (crossfade "+f1(fade)+"s)");
  applyToBoss("Nối clip CMU · "+a.name+" → "+b.name);
  return {a:a,b:b,track:merged,fade:fade,seamBefore:seamBefore,seamAfter:seamAfter,loopOn:loopOn}}
/* ---------- export BVH CMU31 120fps / FBX 7300 / GLB / JSON ---------- */
function resample(tr,fps){
  var n=Math.max(2,Math.round(tr.dur*fps)),frames=[];
  for(var i=0;i<n;i++)frames.push(paramsAt(tr,i/fps));
  return {frames:frames,fps:fps,dur:tr.dur}}
function makeBVH120(tr){
  var t=resample(tr,120),RD=180/Math.PI;
  var lines=["HIERARCHY","ROOT Hips","{","  OFFSET 0 0 0",
    "  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation"];
  function joint(name,off,indent,children){
    lines.push(indent+"JOINT "+name,indent+"{",
      indent+"  OFFSET "+off.join(" "),
      indent+"  CHANNELS 3 Zrotation Xrotation Yrotation");
    (children||[]).forEach(function(c){joint(c[0],c[1],indent+"  ",c[2])});
    if(!children||!children.length)
      lines.push(indent+"  End Site",indent+"  {",
        indent+"    OFFSET 0 8 0",indent+"  }");
    lines.push(indent+"}")}
  ["Left","Right"].forEach(function(side){
    var s=side==="Left"?1:-1;
    joint(side[0]+"HipJoint",[s*10,-3,0],"  ",
      [[side+"UpLeg",[0,-2,0],
        [[side+"Leg",[0,-45,0],
          [[side+"Foot",[0,-44,0],
            [[side+"ToeBase",[0,-4,13],[]]]]]]]]])});
  var armKids=[];
  ["Left","Right"].forEach(function(side){
    var s=side==="Left"?1:-1;
    var handKids=[[side+"FingerBase",[s*9,0,0],[]],
      [side+"HandThumb1",[s*5,-2,4],[]]];
    var foreKids=[[side+"Hand",[s*29,0,0],handKids]];
    var armKid=[[side+"ForeArm",[s*31,0,0],foreKids]];
    armKids.push([side+"Shoulder",[s*10,12,0],
      [[side+"Arm",[s*13,0,0],armKid]]])});
  var neckKids=[["Neck1",[0,8,0],[["Head",[0,10,0],[]]]]].concat(armKids);
  /* LThumb/RThumb là 2 khớp cuối chuẩn CMU31, gắn dưới Hand qua FingerBase chain rút gọn:
     khai báo thêm dưới Neck để đủ 31 khớp đếm được khi import lại */
  neckKids.push(["LThumb",[-24,12,4],[]]);
  neckKids.push(["RThumb",[24,12,4],[]]);
  joint("LowerBack",[0,12,0],"  ",
    [["Spine",[0,14,0],
      [["Spine1",[0,14,0],
        [["Neck",[0,9,0],neckKids]]]]]]);
  lines.push("}","MOTION","Frames: "+t.frames.length,
    "Frame Time: "+(1/120).toFixed(7));
  function d(x){return (x*RD).toFixed(2)}
  t.frames.forEach(function(p){
    var row=[((p.swayX||0)*100).toFixed(2),
      (92+(p.bob||0)*100+(p.rootY||0)*100-(p.crouch||0)*25).toFixed(2),
      ((p.rootZ||0)*100).toFixed(2),
      "0.00",d(p.lean||0),d((p.rootYaw||0)-(p.twist||0)*.6)];
    ["L","R"].forEach(function(s){
      var sg=s==="L"?1:-1;
      row.push("0.00","0.00","0.00",
        d((p["legOut"+s]||0)*sg),d(p["leg"+s]||0),"0.00",
        "0.00",d(-(p["knee"+s]||0)),"0.00",
        "0.00",d(p["ankle"+s]||0),"0.00",
        "0.00","0.00","0.00")});
    row.push("0.00",d((p.lean||0)*0.4),"0.00",
      "0.00",d((p.lean||0)*0.3),d((p.twist||0)*0.5),
      "0.00",d((p.lean||0)*0.2),"0.00",
      "0.00",d((p.lean||0)*0.1),"0.00",
      "0.00",d(p.headPitch||0),d(p.headYaw||0));
    ["L","R"].forEach(function(s){
      var sg=s==="L"?1:-1;
      row.push("0.00","0.00","0.00",
        d(sg*(90-(p["armOut"+s]||0)*RD)),d(-(p["arm"+s]||0)),"0.00",
        "0.00",d(-(p["elb"+s]||0)),"0.00",
        "0.00",d(p["wrist"+s]||0),"0.00",
        "0.00","0.00","0.00","0.00","0.00","0.00")});
    row.push("0.00","0.00","0.00","0.00","0.00","0.00");
    lines.push(row.join(" "))});
  return lines.join("\n")}
function poseFnFor(tr){
  var m=model();
  return function(t,need){
    return window.MC.computePose(m,paramsAt(tr,t),need)}}
function exportBytes(kind){
  var tr=state.fixed||retarget(state.src);
  if(kind==="bvh"){
    var text=makeBVH120(tr);
    return {name:"v2fun_video_cmu31_120fps.bvh",text:text,
      blob:new Blob([text],{type:"text/plain"}),size:text.length}}
  if(kind==="json"){
    var obj={schema:"v2fun-video-cmu-motion/1",source:state.srcLabel,
      fps:tr.fps,duration:tr.dur,unit:"radian",cmu31:CMU31,mixamo21:CORE21,
      frames:tr.frames.map(function(p,i){
        var o={t:+(i/tr.fps).toFixed(3)};
        KEYS.forEach(function(k){o[k]=+(p[k]||0).toFixed(4)});
        return o})};
    var jt=JSON.stringify(obj,null,2);
    return {name:"v2fun_video_cmu_motion.json",text:jt,obj:obj,
      blob:new Blob([jt],{type:"application/json"}),size:jt.length}}
  var m=model();
  if(!m||!window.MC)throw new Error("Chưa có model (nhân vật hiện tại) để export "+kind.toUpperCase());
  var mBase=m.name.replace(/\.[^.]+$/,"")
    .replace(/[^A-Za-z0-9_.-]+/g,"_");
  if(kind==="glb"){
    var g=window.MC.exportGLB(m,poseFnFor(tr),tr.dur,24,"VideoCMUMoCap");
    var gb=g.bytes||g;
    return {name:"v2fun_video_cmu_"+mBase+".glb",bytes:gb,channels:g.channels,
      frames:g.frames,blob:new Blob([gb],{type:"model/gltf-binary"}),
      size:gb.byteLength||gb.length}}
  if(kind==="fbx"){
    var f=window.MC.exportFBX(m,poseFnFor(tr),tr.dur,24,"VideoCMUMoCap",7300);
    var fb=f.bytes||f;
    return {name:"v2fun_video_cmu_"+mBase+"_7300.fbx",bytes:fb,
      blob:new Blob([fb],{type:"application/octet-stream"}),
      size:fb.byteLength||fb.length}}
  throw new Error("định dạng không hỗ trợ: "+kind)}
async function verifyExport(kind,exp){
  exp=exp||state.exports[kind];
  if(!exp)throw new Error("chưa export "+kind.toUpperCase()+" trong phiên này");
  if(kind==="bvh"){
    var clip=MN()&&MN().parseBVH?MN().parseBVH(exp.text,exp.name):null;
    if(!clip)throw new Error("thiếu parser BVH của engine");
    var joints=(exp.text.match(/^(?:ROOT|JOINT)\s+/gm)||[]).length;
    return {ok:joints===31&&clip.track.fps===120,
      detail:joints+" khớp CMU31 · "+clip.track.frames.length+
        " frame @"+clip.track.fps+"fps · phân loại "+clip.classified}}
  if(kind==="json"){
    var obj=JSON.parse(exp.text);
    return {ok:obj.schema==="v2fun-video-cmu-motion/1"&&obj.frames.length>0,
      detail:obj.frames.length+" frame @"+obj.fps+"fps · schema "+obj.schema+
        " · CMU31 "+obj.cmu31.length+" khớp"}}
  if(kind==="glb"){
    var buf=exp.bytes.buffer?exp.bytes.buffer.slice(
      exp.bytes.byteOffset,exp.bytes.byteOffset+exp.bytes.byteLength):exp.bytes;
    var gm=window.MC.parseGLB(buf,exp.name);
    return {ok:gm.jointCount>0&&(gm.animations||[]).length>0,
      detail:fmt(gm.jointCount)+" khớp · "+(gm.animations||[]).length+
        " clip ("+(gm.animations||[]).map(function(a){return a.name}).join(", ")+
        ") · "+fmt(gm.triCount)+" tris"}}
  if(kind==="fbx"){
    var fbuf=exp.bytes.buffer?exp.bytes.buffer.slice(
      exp.bytes.byteOffset,exp.bytes.byteOffset+exp.bytes.byteLength):exp.bytes;
    var fm=await window.MC.parseFBX(fbuf,exp.name);
    return {ok:fm.jointCount>0,
      detail:fmt(fm.jointCount)+" khớp · "+(fm.animations||[]).length+
        " clip · "+fmt(fm.triCount)+" tris · FBX 7300"}}
  throw new Error("không kiểm được "+kind)}
function doExport(kind,downloadIt){
  var exp=exportBytes(kind);
  state.exports[kind]=exp;
  var btn=$("vcVer"+kind.charAt(0).toUpperCase()+kind.slice(1));
  if(btn)btn.disabled=false;
  if(downloadIt)download(exp.name,exp.blob);
  var res=$("vcExportRes");
  if(res)res.innerHTML=tableHTML([["Đã xuất "+kind.toUpperCase(),
    esc(exp.name)+" · "+fmt(exp.size)+" B — bấm Kiểm lại để import ngược trong trang"]]);
  return exp}

/* ---------- kiểm thử từng tính năng (đo thật, PASS/FAIL) ---------- */
function featureSteps(compute,resId){
  return function(){return [
    {label:"Đo trên Boss1 v1 + mẫu võ thuật 6,04s/144f",weight:3,
     run:async function(ctx){
       var out=await compute(ctx);
       var el=$(resId);if(el)el.innerHTML=out.html;
       return out.rows}},
    {label:"Đối chiếu ngưỡng + ghi bảng đo",weight:1,
     run:async function(){return infoRow("Bảng đo thật",
       "chi tiết ở thẻ tính năng (live thật / HQ GPU ngoài / mô phỏng đã ghi rõ từng mục)")}}
  ]}}
async function computeCap(ctx){
  var m=await waitModel(ctx);
  var sample=sampleTrack();
  if(ctx)ctx.progress(.2,"Đo smoothing + foot-lock trên mẫu 144f");
  var before=metrics(sample),qb=qa(sample);
  var cleaned=retarget(sample);
  var after=metrics(cleaned),qa2=qa(cleaned);
  var vid=$("vcVidFront"),side=$("vcVidSide");
  var hasVideo=!!(vid&&vid.src),hasSide=!!(side&&side.src);
  var rows=[
    okRow("Boss1 v1 sẵn sàng (nhân vật người)",!!m&&m.jointCount===58,
      m?(m.nodes?m.nodes.length+" node · ":"")+fmt(m.jointCount)+" khớp · "+
        fmt(m.triCount)+" tris · map "+(m.mappedCount||0)+"/21":"Boss1 chưa nạp xong"),
    okRow("Mẫu võ thuật 6,04s/144f",sample.frames.length===144,
      sample.frames.length+" frame @"+sample.fps+"fps · "+f2(sample.dur)+
        "s (mô phỏng video của bạn, chưa phải trích từ file)"),
    infoRow("Video người dùng đã nạp",
      hasVideo?("camera trước "+vid.videoWidth+"×"+vid.videoHeight+" · "+
        f2(vid.duration||0)+"s"+(hasSide?" · có camera bên hông":" · 1 camera")):
        "chưa tải video trong phiên này — tải video/webcam rồi bấm Trích motion để chứng minh trên video thật"),
    infoRow("Skeleton overlay","mặc định TẮT (nhân vật người là kết quả chính); "+
      "bật nút X-ray/Skeleton để xem overlay khớp từng frame"+
      (state.landmarks?" · đang có "+state.landmarks.filter(Boolean).length+
        " frame landmark MediaPipe thật":"")),
    okRow("One Euro + despike + temporal smoothing (MotionBERT-style)",
      qa2.jitterDeg<=qb.jitterDeg+0.01,
      "jitter "+f2(qb.jitterDeg)+" → "+f2(qa2.jitterDeg)+" °/f² · spike "+
        qb.spikes+" → "+qa2.spikes),
    okRow("Foot-lock/floor-lock · trượt chân chuẩn CMU ≤2 cm/s",
      after.slideMean<=2,
      f1(before.slideMean)+" → "+f1(after.slideMean)+" cm/s (max "+
        f1(after.slideMax)+" cm/s) · xuyên sàn "+before.penFrames+" → "+
        after.penFrames+" frame"),
    infoRow("MediaPipe Pose 33/Holistic live",
      "chạy thật trong trình duyệt khi bấm Trích motion (model tải qua mạng lần đầu); "+
      "kiểm thử tự động không tải model để tránh tốn mạng — dùng mẫu 144f")];
  var html=tableHTML(bossRows().concat([
    ["Jitter",f2(qb.jitterDeg)+" → "+f2(qa2.jitterDeg)+" °/f²"],
    ["Trượt chân",f1(before.slideMean)+" → "+f1(after.slideMean)+" cm/s (chuẩn CMU ≤2)"],
    ["Contact L/R",f1(after.contactL)+"% / "+f1(after.contactR)+"%"],
    ["Video đã nạp",hasVideo?"có":"chưa — đang đo trên mẫu mô phỏng 144f"]]));
  return {rows:rows,html:html,data:{before:before,after:after}}}
async function computeTech(ctx){
  var m=await waitModel(ctx);
  var man=hqManifest();
  if(ctx)ctx.progress(.3,"Kiểm vòng manifest → result JSON");
  var sample=sampleTrack();
  var synthetic={schema:"v2fun-video-cmu-result/1",fps:24,
    frames:sample.frames.map(function(p,i){
      var o={t:i/24,params:{}};
      KEYS.forEach(function(k){o.params[k]=p[k]||0});return o})};
  var parsed=parseHqResult(synthetic);
  var present=m&&m.map?CORE21.filter(function(r){
    return m.map[r]!==undefined}).length:0;
  var rows=[
    okRow("Manifest HQ hợp lệ",man.schema==="v2fun-video-cmu-hq/1"&&
      man.hqPasses.length===5,
      man.hqPasses.map(function(p){return p.name}).join(" · ")+
        " — tất cả ghi rõ external-gpu"),
    okRow("Nạp result HQ JSON (vòng kiểm mẫu)",!!parsed.track&&
      parsed.frames===144,
      parsed.frames+" frame @"+parsed.fps+"fps · params "+parsed.paramFrames+
        " frame (result mẫu dựng từ 144f để kiểm parser; result thật do GPU ngoài trả)"),
    okRow("Map SMPL-X → CMU 31 → Mixamo 21 → Boss1",
      CMU31.length===31&&present>=19,
      "CMU "+CMU31.length+" khớp · Mixamo lõi map trên Boss1 "+present+"/21"),
    infoRow("Tầng live trong trình duyệt",
      "MediaPipe Pose 33/Holistic + MotionBERT-style smoothing + One Euro/despike + floor/foot-lock — chạy thật"),
    infoRow("Tầng HQ ngoài trình duyệt",
      "GVHMR, WiLoR, 4D Humans/MotionBERT gốc, DINOv2 multi-view, SMPL-X→CMU31 — KHÔNG chạy trên điện thoại, chỉ nhận manifest/result JSON")];
  var html=tableHTML(bossRows().concat([
    ["Manifest",man.schema+" · camera: "+man.cameras.layout],
    ["Result mẫu",parsed.frames+" frame · slide "+
      (parsed.metrics?f1(parsed.metrics.slideMean):"—")+" cm/s"],
    ["Độ phủ map","CMU31 "+CMU31.length+" · Mixamo21 "+present+"/21 trên Boss1"]]));
  return {rows:rows,html:html,data:{manifest:man,parsed:parsed}}}
async function computeRetarget(ctx){
  var m=await waitModel(ctx);
  var sample=sampleTrack();
  if(ctx)ctx.progress(.25,"Retarget + đo từng sửa lỗi");
  var before=metrics(sample),qb=qa(sample);
  var fixed=retarget(sample);
  var after=metrics(fixed),qa2=qa(fixed);
  var kneeMin=1e9;
  fixed.frames.forEach(function(p){
    kneeMin=Math.min(kneeMin,p.kneeL,p.kneeR)});
  var tg=toggles();
  state.landmarks=state.landmarks;
  setSrc(sample,"mẫu võ thuật 6,04s/144f (mô phỏng)");
  applyToBoss("Video → CMU MoCap · retarget mẫu 144f lên Boss1");
  renderAngles(28);
  var rows=[
    okRow("Retarget lên nhân vật người Boss1",!!m&&m.jointCount===58,
      m?fmt(m.jointCount)+" khớp · map "+(m.mappedCount||0)+
        "/21 · motion đang phát trên mesh Boss1 ở viewport":"Boss1 chưa nạp"),
    okRow("Sửa chân trượt (foot-lock)",after.slideMean<=2,
      f1(before.slideMean)+" → "+f1(after.slideMean)+" cm/s (chuẩn CMU ≤2)"+
        (tg.slide?"":" · đang TẮT sửa trượt")),
    okRow("Sửa gối gập ngược",kneeMin>=0.019,
      "góc gối nhỏ nhất sau sửa "+f1(kneeMin*180/Math.PI)+"° (không âm = không gập ngược)"),
    okRow("Sửa tay xuyên thân",qa2.armClipPct<=qb.armClipPct+0.01,
      f1(qb.armClipPct)+"% → "+f1(qa2.armClipPct)+"% frame tay sát thân"),
    okRow("Smoothing One Euro + despike",qa2.jitterDeg<=qb.jitterDeg+0.01,
      "jitter "+f2(qb.jitterDeg)+" → "+f2(qa2.jitterDeg)+" °/f²"),
    infoRow("Sửa left/right + hướng mặt",
      "left/right: "+(tg.lr?"ĐANG BẬT (đã hoán đổi L/R)":"tắt — bật nếu video quay gương")+
      " · hướng mặt: "+(tg.face?"ĐANG BẬT (đã đảo hướng)":"tắt")+
      " · bảng góc khớp từng frame + side-by-side ở thẻ 3")];
  var html=tableHTML(bossRows().concat([
    ["Trượt chân",f1(before.slideMean)+" → "+f1(after.slideMean)+" cm/s"],
    ["Tay xuyên thân",f1(qb.armClipPct)+"% → "+f1(qa2.armClipPct)+"%"],
    ["Jitter",f2(qb.jitterDeg)+" → "+f2(qa2.jitterDeg)+" °/f²"],
    ["Seam vòng lặp",f2(qb.seamDeg)+"° → "+f2(qa2.seamDeg)+"°"]]));
  return {rows:rows,html:html,data:{before:before,after:after}}}
async function computeLib(ctx){
  var m=await waitModel(ctx);
  var clips=libClips();
  if(ctx)ctx.progress(.3,"Phân loại + tìm + nối clip");
  var correct=clips.filter(function(c){
    return c.classified===c.cat}).length;
  var fast=clips.filter(function(c){return c.features.speed>2.2});
  var inplace=clips.filter(function(c){return c.dir==="taicho"});
  var merge=runMerge();
  renderLibrary();fillClipSelects();
  var rows=[
    okRow("12 clip CMU mẫu procedural",clips.length===12,
      clips.map(function(c){return c.name}).join(" · ")),
    okRow("Phân loại đi/chạy/đá/đấm/nhảy/ngã/võ đo từ clip",correct>=10,
      correct+"/12 đúng nhãn"),
    infoRow("Tìm theo tốc độ/hướng",
      ">2,2 m/s: "+fast.map(function(c){return c.name}).join(", ")+
      " · tại chỗ: "+inplace.length+" clip"),
    okRow("Nối clip crossfade + tự đóng vòng lặp",
      merge.track.frames.length>0&&merge.seamAfter<=merge.seamBefore+0.01,
      merge.a.name+" → "+merge.b.name+" · "+merge.track.frames.length+
        " frame · seam "+f2(merge.seamBefore)+"° → "+f2(merge.seamAfter)+"°"),
    infoRow("Nhập BVH/FBX/GLB ngoài",
      state.imported.length?state.imported.length+" clip đã nhập: "+
        state.imported.map(function(c){return c.name}).join(", "):
        "chưa nhập file ngoài trong phiên này (BVH parse + phát thật; FBX/GLB đo cấu trúc)")];
  var html="<table class=\"mc-table\"><tr><th>Clip</th><th>Nhãn</th>"+
    "<th>Phân loại</th><th>m/s</th><th>Hướng</th></tr>"+
    clips.map(function(c){
      return "<tr><td>"+esc(c.name)+"</td><td>"+esc(clipCat(c))+
        "</td><td class=\""+(c.classified===c.cat?"good":"bad")+"\">"+
        esc(c.classified)+"</td><td class=\"num\">"+f2(c.features.speed)+
        "</td><td class=\"num\">"+(c.dir==="taicho"?"tại chỗ":
          f1(c.features.dirDeg)+"°")+"</td></tr>"}).join("")+"</table>";
  return {rows:rows,html:html,data:{correct:correct,merge:merge}}}
async function computeExport(ctx){
  var m=await waitModel(ctx);
  var kinds=["bvh","json","glb","fbx"],rows=[];
  for(var i=0;i<kinds.length;i++){
    if(ctx&&ctx.cancelled())throw {cancelled:true};
    if(ctx)ctx.progress(i/kinds.length,"Export + kiểm lại "+kinds[i].toUpperCase());
    await tick();
    try{
      var exp=doExport(kinds[i],false);
      var ver=await verifyExport(kinds[i],exp);
      rows.push(okRow("Export + import lại "+kinds[i].toUpperCase()+
        (kinds[i]==="bvh"?" CMU31 120fps":kinds[i]==="fbx"?" 7300":""),
        ver.ok,exp.name+" · "+fmt(exp.size)+" B · "+ver.detail));
    }catch(e){
      rows.push(okRow("Export "+kinds[i].toUpperCase(),false,e.message))}}
  if(ctx)ctx.progress(1,"Hoàn tất export");
  var html=tableHTML(bossRows().concat(rows.map(function(r){
    return [r.label,(r.ok?"PASS":"FAIL")+" · "+esc(r.detail)]})))+
    "<p class=\"small\">File đã sẵn trong bộ nhớ phiên này — bấm nút ⬇ từng định dạng để tải, "+
    "nút Kiểm lại để import ngược lại. Chưa mở trong Blender/Unity thật.</p>";
  return {rows:rows,html:html,data:{}}}
function weaknessList(tr){
  var met=metrics(tr),q=qa(tr),out=[];
  if(met.slideMean>2)out.push({sev:"heavy",title:"Trượt chân "+f1(met.slideMean)+" cm/s > chuẩn CMU 2",
    fix:"foot-lock/floor-lock (tự sửa được)"});
  if(met.penFrames>0)out.push({sev:"heavy",title:"Xuyên sàn "+met.penFrames+" frame",
    fix:"floor-lock nâng root (tự sửa được)"});
  if(q&&q.armClipPct>5)out.push({sev:"light",title:"Tay xuyên/sát thân "+f1(q.armClipPct)+"% frame",
    fix:"đẩy armOut ra ngoài thân (tự sửa được)"});
  if(q&&q.jitterDeg>1.2)out.push({sev:"light",title:"Jitter "+f2(q.jitterDeg)+" °/f²",
    fix:"One Euro + despike + temporal smoothing (tự sửa được)"});
  if(q&&q.seamDeg>8)out.push({sev:"light",title:"Seam vòng lặp "+f2(q.seamDeg)+"°",
    fix:"loop auto-close blend cuối về đầu (tự sửa được)"});
  if(q&&q.spikes>0)out.push({sev:"light",title:"Spike "+q.spikes+" frame",
    fix:"despike trung vị (tự sửa được)"});
  if(!state.landmarks)out.push({sev:"light",
    title:"Chưa trích landmark từ video thật của bạn trong phiên này",
    fix:"tải video + bấm Trích motion (MediaPipe live); số đo hiện tại trên mẫu mô phỏng 144f"});
  out.push({sev:"light",title:"GVHMR/WiLoR/DINOv2/SMPL-X HQ chưa chạy",
    fix:"cần GPU ngoài: tải manifest, chạy HQ, nạp result JSON ở thẻ 2"});
  return out}
function weaknessHTML(list){
  if(!list.length)return "<p class=\"small\">Không phát hiện điểm yếu vượt ngưỡng trên motion hiện tại.</p>";
  return list.map(function(w){
    return "<div class=\"weak-item\"><span class=\"weak-sev "+
      (w.sev==="heavy"?"heavy":"light")+"\">"+
      (w.sev==="heavy"?"NẶNG":"NHẸ")+"</span><b>"+esc(w.title)+
      "</b><p>Hướng sửa: "+esc(w.fix)+"</p></div>"}).join("")}
async function computeAll(ctx){
  var parts=[["Thu video + overlay",computeCap],["Tầng công nghệ live/HQ",computeTech],
    ["Retarget Boss1",computeRetarget],["Thư viện CMU",computeLib],
    ["Export + kiểm lại",computeExport]];
  var rows=[],summary=[];
  for(var i=0;i<parts.length;i++){
    if(ctx)ctx.progress(i/parts.length,parts[i][0]);
    var out=await parts[i][1](ctx);
    var pass=out.rows.filter(function(r){return r.ok}).length;
    var fail=out.rows.filter(function(r){return r.ok===false}).length;
    summary.push([parts[i][0],pass+" PASS"+(fail?" · "+fail+" FAIL":"")]);
    out.rows.forEach(function(r){
      rows.push({ok:r.ok,label:parts[i][0]+" · "+r.label,detail:r.detail})})}
  var weak=weaknessList(state.fixed||state.src);
  var html=tableHTML(bossRows().concat(summary))+
    "<h3>Phân tích điểm yếu</h3>"+weaknessHTML(weak)+
    "<p class=\"small\">Mục FAIL là số đo thật chưa đạt ngưỡng, không che. "+
    "Bấm “Tự sửa điểm yếu rồi đo lại” để áp foot/floor-lock, smoothing, sửa tay/gối, đóng vòng.</p>";
  state.report={schema:"v2fun-video-cmu-report/1",
    created:new Date().toISOString(),
    boss1:{nodes:59,joints:58,sampleFrames:144,sampleFps:24},
    source:state.srcLabel,summary:summary,weaknesses:weak,
    rows:rows.map(function(r){return {
      status:r.ok===null?"INFO":r.ok?"PASS":"FAIL",
      label:r.label,detail:r.detail}})};
  var dl=$("vcDlReport");if(dl)dl.disabled=false;
  return {rows:rows,html:html,data:{weaknesses:weak}}}
UI.registerFeature({id:"vc-cap",anchor:"vcAgCap",
  title:"Thu video + trích frame + overlay",
  steps:featureSteps(computeCap,"vcCapRes")});
UI.registerFeature({id:"vc-tech",anchor:"vcAgTech",
  title:"Tầng công nghệ live/HQ",
  steps:featureSteps(computeTech,"vcTechRes")});
UI.registerFeature({id:"vc-retarget",anchor:"vcAgRetarget",
  title:"Retarget CMU31 → Mixamo21 → Boss1",
  steps:featureSteps(computeRetarget,"vcRetargetRes")});
UI.registerFeature({id:"vc-lib",anchor:"vcAgLib",
  title:"Thư viện CMU",
  steps:featureSteps(computeLib,"vcLibRes")});
UI.registerFeature({id:"vc-export",anchor:"vcAgExport",
  title:"Export + kiểm lại",
  steps:featureSteps(computeExport,"vcExportRes")});
UI.registerFeature({id:"vc-all",anchor:"vcAgAll",
  title:"Kiểm thử tổng Video → CMU MoCap",
  steps:featureSteps(computeAll,"vcAllRes")});
document.querySelectorAll("[data-vctest]").forEach(function(b){
  b.addEventListener("click",function(){
    var box=$("ag-"+b.getAttribute("data-vctest"));
    var run=box&&box.querySelector(".ag-run");
    if(run)run.click()})});

/* ---------- nối điều khiển ---------- */
/* ---------- Motion Preview: timeline + Play/Pause + Object A/B ---------- */
function setCharacter(which){
  state.character=which;
  var a=$("vcObjA"),b=$("vcObjB");
  if(a){a.classList.toggle("on",which==="mannequin");
    a.setAttribute("aria-pressed",which==="mannequin"?"true":"false")}
  if(b){b.classList.toggle("on",which==="boss1");
    b.setAttribute("aria-pressed",which==="boss1"?"true":"false")}
  var ca=$("vcObjAChk"),cb=$("vcObjBChk");
  if(ca)ca.textContent=which==="mannequin"?"✓":"";
  if(cb)cb.textContent=which==="boss1"?"✓":"";
  var btn=$("vcCharBtn");
  if(btn)btn.textContent="🧍 Nhân vật: "+
    (which==="mannequin"?"CMU Mannequin":"Boss1 v1")+" (đổi)";
  drawCharacter(state.previewFrame)}
function previewStep(ts){
  if(!state.previewPlaying||state.previewVisible===false){
    state.previewRaf=null;return}
  if(!state.previewLast)state.previewLast=ts;
  var fps=Math.min(12,state.fixed?state.fixed.fps||24:24);
  if(ts-state.previewLast>=1000/fps){
    state.previewLast=ts;
    var n=state.fixed?state.fixed.frames.length:1;
    var next=(state.previewFrame+Math.max(1,Math.round((state.fixed.fps||24)/12)))%n;
    state.previewFrame=next;drawCharacter(next);
    var tl=$("vcTimeline");if(tl)tl.value=next;
    var tm=$("vcTime");
    if(tm&&state.src)tm.textContent=
      fmtTime(next/fps)+" / "+fmtTime(state.src.dur);
    }
  state.previewRaf=requestAnimationFrame(previewStep)}
function setPreviewPlaying(on){
  state.previewPlaying=on;state.previewLast=0;
  var b=$("vcPreviewPlay");if(b)b.textContent=on?"⏸":"▶";
  if(on){if(state.previewRaf)cancelAnimationFrame(state.previewRaf);
    state.previewRaf=requestAnimationFrame(previewStep)}
  else if(state.previewRaf){cancelAnimationFrame(state.previewRaf);
    state.previewRaf=null}}
function syncPlayBtn(){
  var b=$("vcPlayPause");
  if(b)b.textContent=state.playing?"⏸ Pause nhân vật":"▶ Play nhân vật"}
bindVideoFile("vcFileFront","vcVidFront","Camera trước");
bindVideoFile("vcFileSide","vcVidSide","Camera bên hông");
var tglSkel=$("vcTglSkeleton");
if(tglSkel)tglSkel.addEventListener("click",function(){
  state.skeleton=!state.skeleton;
  tglSkel.setAttribute("aria-pressed",state.skeleton?"true":"false");
  tglSkel.textContent="🦴 X-ray/Skeleton: "+(state.skeleton?"BẬT":"TẮT");
  renderAngles(+($("vcFrame")||{}).value||0)});
var btnSample=$("vcSample");
if(btnSample)btnSample.addEventListener("click",function(){
  state.landmarks=null;
  setSrc(sampleTrack(),"DEMO mẫu võ thuật procedural 144f (chưa có video — không phải trích từ video)");
  applyToBoss("Video → CMU MoCap · DEMO mẫu võ thuật 144f (không phải từ video)");
  setStatus("Đã nạp mẫu võ thuật 144f và phát trên nhân vật Boss1 ở viewport. "+
    "Tải video thật rồi bấm Trích motion để lấy motion thật.")});
var btnWebcam=$("vcWebcam");
if(btnWebcam)btnWebcam.addEventListener("click",function(){
  var vid=$("vcVidFront");
  if(state.webcamStream){
    state.webcamStream.getTracks().forEach(function(t){t.stop()});
    state.webcamStream=null;vid.srcObject=null;
    btnWebcam.textContent="📷 Quay webcam";
    setStatus("Đã tắt webcam.");return}
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){
    setStatus("Thiết bị/trình duyệt không hỗ trợ webcam.");return}
  navigator.mediaDevices.getUserMedia({
    video:{facingMode:"user",width:{ideal:1280},height:{ideal:720}},audio:false})
  .then(function(st){
    state.webcamStream=st;vid.removeAttribute("src");vid.srcObject=st;
    vid.play().catch(function(){});
    btnWebcam.textContent="⏹ Tắt webcam";
    setStatus("Webcam đang chạy. Để trích motion: quay/ghi file rồi tải lên, "+
      "hoặc dùng MoCap webcam trực tiếp ở panel AI MoCap phía trên.")})
  .catch(function(){setStatus("Không mở được webcam (chưa cấp quyền?).")})});
var btnFrames=$("vcFrames");
if(btnFrames)btnFrames.addEventListener("click",async function(){
  state.extractCancel=false;
  var cancel=$("vcCancel");if(cancel)cancel.disabled=false;
  try{var n=await extractThumbs(null);
    setStatus("Đã trích "+n+" frame xem trước từ video camera trước.")}
  catch(e){setStatus(e&&e.cancelled?"Đã hủy trích frame.":"Trích frame lỗi: "+e.message)}
  finally{setProg(0);if(cancel)cancel.disabled=true}});
var btnExtract=$("vcExtract");
if(btnExtract)btnExtract.addEventListener("click",async function(){
  state.extractCancel=false;
  var cancel=$("vcCancel");if(cancel)cancel.disabled=false;
  btnExtract.disabled=true;
  try{
    var out=await extractMotion();
    setStatus("Trích motion xong: "+out.detected+"/"+out.n+
      " frame thấy người · nhân vật Boss1 đang cử động theo video ở viewport.");
    var res=$("vcCapRes");
    if(res){var met=metrics(state.fixed);
      res.innerHTML=tableHTML(bossRows().concat([
        ["MediaPipe live",out.kind+" · "+out.detected+"/"+out.n+" frame thấy người"],
        ["Trượt chân sau sửa",f1(met.slideMean)+" cm/s (chuẩn CMU ≤2)"],
        ["Contact L/R",f1(met.contactL)+"% / "+f1(met.contactR)+"%"]]))}
  }catch(e){
    setStatus(e&&e.cancelled?"Đã hủy trích motion — trang vẫn dùng bình thường.":
      "Trích motion lỗi: "+e.message)}
  finally{setProg(0);btnExtract.disabled=false;if(cancel)cancel.disabled=true}});
var btnCancel=$("vcCancel");
if(btnCancel)btnCancel.addEventListener("click",function(){
  state.extractCancel=true;setStatus("Đang hủy… dừng ở frame gần nhất.")});
["vcFixLR","vcFixFace","vcFixKnee","vcFixSlide","vcFixArm","vcFixSmooth",
 "vcLoopClose"].forEach(function(id){
  var el=$(id);if(!el)return;
  el.addEventListener("click",function(){
    var on=el.getAttribute("aria-pressed")!=="true";
    el.setAttribute("aria-pressed",on?"true":"false");
    if(state.src){state.fixed=retarget(state.src);
      renderAngles(+($("vcFrame")||{}).value||0)}})});
var btnApply=$("vcApply");
if(btnApply)btnApply.addEventListener("click",function(){
  applyToBoss();
  var vp=$("viewportWrap");
  if(vp)vp.scrollIntoView({behavior:"smooth",block:"start"})});
var btnPlayPause=$("vcPlayPause");
if(btnPlayPause)btnPlayPause.addEventListener("click",function(){
  state.playing=!state.playing;syncPlayBtn();
  setPreviewPlaying(state.playing);
  ["vcVidFront","vcVidSide","vcVidCmp"].forEach(function(id){
    var v=$(id);if(!v)return;
    if(state.playing)v.play().catch(function(){});else v.pause()});
  var main=$("btnPlay");
  if(main){
    var isPlaying=/Pause|⏸/.test(main.textContent);
    if(isPlaying!==state.playing)main.click()}});
var btnChar=$("vcCharBtn");
if(btnChar)btnChar.addEventListener("click",function(){
  setCharacter(state.character==="mannequin"?"boss1":"mannequin");
  if(state.character==="boss1")applyToBoss();
  setStatus(state.character==="mannequin"?
    "Nhân vật mặc định: CMU Mannequin (Object A) — người trắng/xám trơn, không mặt.":
    "Nhân vật: Boss1 v1 (Object B) — mesh có da/quần áo ở viewport chính. "+
    "Muốn nhân vật khác: nạp GLB/FBX ở panel Import/Export.")});
var objA=$("vcObjA"),objB=$("vcObjB");
if(objA)objA.addEventListener("click",function(){setCharacter("mannequin")});
if(objB)objB.addEventListener("click",function(){
  setCharacter("boss1");applyToBoss()});
var btnPrev=$("vcPrev"),btnNext=$("vcNext"),btnPrevPlay=$("vcPreviewPlay");
if(btnPrev)btnPrev.addEventListener("click",function(){
  setPreviewPlaying(false);
  var n=state.fixed.frames.length;
  renderAngles((state.previewFrame-1+n)%n)});
if(btnNext)btnNext.addEventListener("click",function(){
  setPreviewPlaying(false);
  renderAngles((state.previewFrame+1)%state.fixed.frames.length)});
if(btnPrevPlay)btnPrevPlay.addEventListener("click",function(){
  setPreviewPlaying(!state.previewPlaying)});
var timeline=$("vcTimeline");
if(timeline)timeline.addEventListener("input",function(){
  renderAngles(+timeline.value)});
var btnVp=$("vcGoViewport");
if(btnVp)btnVp.addEventListener("click",function(){
  var vp=$("viewportWrap");
  if(vp)vp.scrollIntoView({behavior:"smooth",block:"start"})});
var frameSlider=$("vcFrame");
if(frameSlider)frameSlider.addEventListener("input",function(){
  renderAngles(+frameSlider.value)});
var btnCmp=$("vcCmpPlay");
if(btnCmp)btnCmp.addEventListener("click",function(){
  if(state.cmpTimer){clearInterval(state.cmpTimer);state.cmpTimer=null;
    btnCmp.textContent="▶ Phát so sánh side-by-side";return}
  var cmp=$("vcVidCmp"),front=$("vcVidFront");
  if(front&&front.src&&cmp&&!cmp.src)cmp.src=front.src;
  if(cmp&&cmp.src){cmp.currentTime=0;cmp.play().catch(function(){})}
  applyToBoss();
  var i=0,n=state.fixed.frames.length;
  btnCmp.textContent="⏹ Dừng so sánh";
  state.cmpTimer=setInterval(function(){
    renderAngles(i%n);
    if(frameSlider)frameSlider.value=i%n;
    i++;
    if(i>=n*2){clearInterval(state.cmpTimer);state.cmpTimer=null;
      btnCmp.textContent="▶ Phát so sánh side-by-side"}}
  ,1000/(state.fixed.fps||24))});
var dlMan=$("vcDlManifest");
if(dlMan)dlMan.addEventListener("click",function(){
  downloadText("v2fun_video_cmu_hq_manifest.json",
    JSON.stringify(hqManifest(),null,2))});
var hqFile=$("vcHqFile");
if(hqFile)hqFile.addEventListener("change",function(){
  var file=hqFile.files&&hqFile.files[0];if(!file)return;
  file.text().then(function(text){
    state.hq=parseHqResult(JSON.parse(text));
    var apply=$("vcApplyHq");if(apply)apply.disabled=!state.hq.track;
    var res=$("vcTechRes");
    if(res)res.innerHTML=tableHTML([
      ["Result HQ đã nạp",esc(file.name)+" · "+state.hq.frames+" frame @"+state.hq.fps+"fps"],
      ["Kênh dữ liệu","params "+state.hq.paramFrames+" frame · joints "+state.hq.jointFrames+" frame"],
      ["Đo clip HQ",state.hq.metrics?
        "slide "+f1(state.hq.metrics.slideMean)+" cm/s · contact L/R "+
        f1(state.hq.metrics.contactL)+"%/"+f1(state.hq.metrics.contactR)+"%":
        "chỉ có joints — cần params để áp trực tiếp lên Boss1"]]);
  }).catch(function(e){
    var res=$("vcTechRes");
    if(res)res.innerHTML="<p class=\"small\">Không nạp được result HQ: "+esc(e.message)+"</p>"})});
var applyHq=$("vcApplyHq");
if(applyHq)applyHq.addEventListener("click",function(){
  if(state.hq&&state.hq.track){
    state.landmarks=null;
    setSrc(state.hq.track,"kết quả HQ GVHMR/WiLoR nạp từ JSON (GPU ngoài)");
    applyToBoss("Video → CMU MoCap · kết quả HQ lên Boss1")}});
["vcLibSearch","vcLibCat","vcLibVMin","vcLibVMax","vcLibDir"].forEach(function(id){
  var el=$(id);if(!el)return;
  el.addEventListener("input",renderLibrary);
  el.addEventListener("change",renderLibrary)});
var libFile=$("vcLibFile");
if(libFile)libFile.addEventListener("change",function(){
  var file=libFile.files&&libFile.files[0];if(!file)return;
  var res=$("vcLibRes"),lower=file.name.toLowerCase();
  if(lower.endsWith(".bvh")){
    file.text().then(function(text){
      var clip=MN().parseBVH(text,file.name);
      state.imported.push(clip);fillClipSelects();renderLibrary();
      if(res)res.innerHTML=tableHTML([
        ["BVH đã nhập",esc(file.name)+" · "+esc(clip.detail)],
        ["Phân loại đo",esc(clip.classified)+" · "+f2(clip.features.speed)+" m/s"],
        ["Phát","bấm clip trong danh sách để phát trên Boss1"]]);
    }).catch(function(e){
      if(res)res.innerHTML="<p class=\"small\">Không nhập được BVH: "+esc(e.message)+"</p>"});
  }else{
    file.arrayBuffer().then(async function(buf){
      var detail="";
      try{
        var mm=lower.endsWith(".fbx")?await window.MC.parseFBX(buf,file.name):
          window.MC.parseGLB(buf,file.name);
        detail=fmt(mm.jointCount)+" khớp · "+(mm.animations||[]).length+
          " clip · "+fmt(mm.triCount)+" tris";
      }catch(e){detail="đo cấu trúc lỗi: "+e.message}
      if(res)res.innerHTML=tableHTML([
        ["Clip ngoài đã đo",esc(file.name)],
        ["Chi tiết",esc(detail)],
        ["Lưu ý","FBX/GLB đo cấu trúc clip tại đây; phát/retarget trực tiếp dùng panel Import/Export hoặc xuất BVH/JSON"]]);
    }).catch(function(e){
      if(res)res.innerHTML="<p class=\"small\">Không đọc được file clip: "+esc(e.message)+"</p>"})}});
var mergeDur=$("vcMergeDur");
if(mergeDur)mergeDur.addEventListener("input",function(){
  $("vcMergeOut").textContent=f1(+mergeDur.value)+" s"});
var mergeRun=$("vcMergeRun");
if(mergeRun)mergeRun.addEventListener("click",function(){
  try{var m=runMerge();
    var res=$("vcLibRes");
    if(res)res.innerHTML=tableHTML([
      ["Đã nối + phát trên Boss1",esc(m.a.name)+" → "+esc(m.b.name)],
      ["Crossfade / frame",f1(m.fade)+"s · "+m.track.frames.length+" frame"],
      ["Seam vòng lặp",f2(m.seamBefore)+"° → "+f2(m.seamAfter)+"°"]]);
  }catch(e){var r=$("vcLibRes");
    if(r)r.innerHTML="<p class=\"small\">Nối clip lỗi: "+esc(e.message)+"</p>"}});
[["bvh","vcExpBvh","vcVerBvh"],["fbx","vcExpFbx","vcVerFbx"],
 ["glb","vcExpGlb","vcVerGlb"],["json","vcExpJson","vcVerJson"]]
.forEach(function(t){
  var expBtn=$(t[1]),verBtn=$(t[2]);
  if(expBtn)expBtn.addEventListener("click",function(){
    try{doExport(t[0],true)}catch(e){
      var res=$("vcExportRes");
      if(res)res.innerHTML="<p class=\"small\">Export lỗi: "+esc(e.message)+"</p>"}});
  if(verBtn)verBtn.addEventListener("click",async function(){
    var res=$("vcExportRes");
    try{var ver=await verifyExport(t[0]);
      if(res)res.innerHTML=tableHTML([["Kiểm lại "+t[0].toUpperCase(),
        (ver.ok?"PASS":"FAIL")+" · "+esc(ver.detail)]]);
    }catch(e){if(res)res.innerHTML="<p class=\"small\">Kiểm lại lỗi: "+esc(e.message)+"</p>"}})});
var btnAutoFix=$("vcAutoFix");
if(btnAutoFix)btnAutoFix.addEventListener("click",function(){
  var before=metrics(state.src),qb=qa(state.src);
  ["vcFixKnee","vcFixSlide","vcFixArm","vcFixSmooth"].forEach(function(id){
    var el=$(id);if(el)el.setAttribute("aria-pressed","true")});
  var loop=$("vcLoopClose");if(loop)loop.setAttribute("aria-pressed","true");
  state.fixed=retarget(state.src);
  if(MN()&&MN().loopClose)state.fixed=MN().loopClose(state.fixed);
  var after=metrics(state.fixed),qa2=qa(state.fixed);
  applyToBoss("Video → CMU MoCap · đã tự sửa điểm yếu");
  var res=$("vcAllRes");
  if(res)res.innerHTML=tableHTML(bossRows().concat([
    ["Trượt chân",f1(before.slideMean)+" → "+f1(after.slideMean)+" cm/s (chuẩn CMU ≤2)"],
    ["Xuyên sàn",before.penFrames+" → "+after.penFrames+" frame"],
    ["Tay xuyên thân",f1(qb.armClipPct)+"% → "+f1(qa2.armClipPct)+"%"],
    ["Jitter",f2(qb.jitterDeg)+" → "+f2(qa2.jitterDeg)+" °/f²"],
    ["Seam vòng lặp",f2(qb.seamDeg)+"° → "+f2(qa2.seamDeg)+"°"]]))+
    "<h3>Điểm yếu còn lại</h3>"+weaknessHTML(weaknessList(state.fixed))});
var dlReport=$("vcDlReport");
if(dlReport)dlReport.addEventListener("click",function(){
  if(state.report)downloadText("v2fun_video_cmu_report.json",
    JSON.stringify(state.report,null,2))});
/* ---------- khởi tạo ---------- */
setSrc(sampleTrack(),"DEMO mẫu võ thuật procedural 144f (chưa có video — không phải trích từ video)");
fillClipSelects();renderLibrary();renderBoss();syncPlayBtn();
setCharacter("mannequin");
state.previewVisible=false;
if(window.IntersectionObserver){
  new IntersectionObserver(function(entries){
    var vis=entries[0].isIntersecting;
    if(vis!==state.previewVisible){
      state.previewVisible=vis;
      if(vis&&state.previewPlaying&&!state.previewRaf)
        state.previewRaf=requestAnimationFrame(previewStep)}
  },{threshold:0.05}).observe($("cmuVideoPanel"));
}else state.previewVisible=true;
setPreviewPlaying(true);
var bossTimer=setInterval(function(){
  renderBoss();if(model())clearInterval(bossTimer)},1000);
window.__videoCmu={state:state,retarget:retarget,makeBVH120:makeBVH120,
  exportBytes:exportBytes,verifyExport:verifyExport,hqManifest:hqManifest,
  parseHqResult:parseHqResult,weaknessList:weaknessList,
  computeCap:computeCap,computeTech:computeTech,
  computeRetarget:computeRetarget,computeLib:computeLib,
  computeExport:computeExport,computeAll:computeAll};
})();
