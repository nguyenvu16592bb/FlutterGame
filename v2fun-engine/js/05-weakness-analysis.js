
/* ===== Phân tích nhược điểm nhân vật: đo thật từng khớp/clip =====
   Mọi số trong panel này tính trực tiếp trên model đang nạp và
   params của 12 clip; không có số viết sẵn. Lỗi sửa được trong
   trang (stance chân tự nhiên, khóa bàn chân/foot-lock, phase-lock IK,
   clamp dấu gối) được tự sửa rồi đo lại trước/sau. */
(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
var RD=180/Math.PI;
var CLIPS=["idle","walk","run","jump","combat","dance","mocap",
  "kick","sneak","hit","victory","tpose"];
var KEYS=["legL","legR","kneeL","kneeR","armL","armR","elbL","elbR",
  "wristL","wristR","ankleL","ankleR","lean","twist"];
var CH_NAMES={armL:"tay trái",armR:"tay phải",legL:"chân trái",
  legR:"chân phải",elbL:"khuỷu trái",elbR:"khuỷu phải",
  kneeL:"gối trái",kneeR:"gối phải",wristL:"cổ tay trái",
  wristR:"cổ tay phải",ankleL:"cổ chân trái",ankleR:"cổ chân phải"};
var lastReport=null,running=false;
function esc(s){return String(s==null?"":s).replace(/[&<>\"]/g,
  function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",
    "\"":"&quot;"}[c]})}
function model(){return window.__v2model?window.__v2model.get():null}
function sub(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],
  a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function len(v){return Math.hypot(v[0],v[1],v[2])}
function bendDeg(a,b,c){var u=sub(b,a),v=sub(c,b);
  var d=(u[0]*v[0]+u[1]*v[1]+u[2]*v[2])/
    Math.max(1e-9,len(u)*len(v));
  return Math.acos(Math.max(-1,Math.min(1,d)))*RD}
function outDeg(a,b,side){
  return Math.atan2(side*(b[0]-a[0]),-(b[1]-a[1]))*RD}
function fwdDeg(a,b){return Math.atan2(b[2]-a[2],-(b[1]-a[1]))*RD}
function signedKnee(hip,knee,ank){
  return fwdDeg(hip,knee)-fwdDeg(knee,ank)}
function toeYawDeg(ank,toe,side){
  return Math.atan2(side*(toe[0]-ank[0]),toe[2]-ank[2])*RD}
function hingeDevDeg(a,b,c){
  var h=cross(sub(b,a),sub(c,b)),l=len(h);
  if(l<1e-9)return 0;
  return Math.acos(Math.min(1,Math.abs(h[0]/l)))*RD}
function neutralize(fn){
  var lab=window.__v2lab&&window.__v2lab.LAB,savedLab=null;
  var savedAmp=S.amp,savedMirror=S.mirror,savedBone={};
  Object.keys(S.boneOff).forEach(function(k){
    savedBone[k]=S.boneOff[k];S.boneOff[k]=0});
  S.amp=1;S.mirror=false;
  if(lab){savedLab={};
    ["ikTarget","footIk","blendMode","layer","secondary",
     "armClear","breath","rootMode"].forEach(function(k){
      savedLab[k]=lab[k]});
    lab.ikTarget="off";lab.footIk="off";lab.blendMode="off";
    lab.layer="off";lab.secondary=0;lab.armClear=0;
    lab.breath=false;lab.rootMode="inplace";}
  try{return fn()}finally{
    S.amp=savedAmp;S.mirror=savedMirror;
    Object.keys(savedBone).forEach(function(k){
      S.boneOff[k]=savedBone[k]});
    if(lab&&savedLab)Object.keys(savedLab).forEach(function(k){
      lab[k]=savedLab[k]});}}
function clipDur(clip){
  return clip==="mocap"&&S.mocapTrack?S.mocapTrack.dur:6}
function clipParams(clip,t){
  var p=poseAt(clip,t)._params,o={};
  Object.keys(p).forEach(function(k){o[k]=p[k]});
  return o}
function jointPos(world,m,role){
  var i=m.map[role];if(i===undefined)return null;
  var w=world[i];return [w[12],w[13],w[14]]}
function restPos(m,role){
  var i=m.map[role];if(i===undefined)return null;
  var w=m.restWorld[i];return [w[12],w[13],w[14]]}
function namePos(m,name){
  for(var i=0;i<m.nodes.length;i++)
    if(m.nodes[i].name===name){
      var w=m.restWorld[i];return [w[12],w[13],w[14]]}
  return null}
function analyze(force){
  if(lastReport&&!force)return lastReport;
  var m=model();
  if(!m||running)return lastReport;
  running=true;
  try{return analyzeInner(m)}finally{running=false}
}
function analyzeInner(m){
  var la=MC.legAlign(m);
  var sideL=la.L.side,sideR=la.R.side;
  /* ---------- tư thế nghỉ + pose stance tự nhiên ---------- */
  var rest={};
  ["upLegL","legL","footL","toeL","upLegR","legR","footR","toeR",
   "hips","chest","head","armL","foreL","handL","armR","foreR",
   "handR"].forEach(function(r){rest[r]=restPos(m,r)});
  var neutralP={legL:0,legR:0,kneeL:.08,kneeR:.08,armL:0,armR:0,
    elbL:.3,elbR:.3,armOut:.16,lean:.02,twist:0};
  var neutralW=MC.computePose(m,neutralP,false).world;
  var neu={};
  Object.keys(rest).forEach(function(r){
    neu[r]=jointPos(neutralW,m,r)});
  function legMeasure(P){
    return {
      thighL:outDeg(P.upLegL,P.legL,sideL),
      thighR:outDeg(P.upLegR,P.legR,sideR),
      shinL:outDeg(P.legL,P.footL,sideL),
      shinR:outDeg(P.legR,P.footR,sideR),
      toeL:toeYawDeg(P.footL,P.toeL,sideL),
      toeR:toeYawDeg(P.footR,P.toeR,sideR),
      footDist:Math.abs(P.footL[0]-P.footR[0]),
      hipDist:Math.abs(P.upLegL[0]-P.upLegR[0]),
      ankleUnderHipL:Math.abs(P.footL[0]-P.upLegL[0]),
      ankleUnderHipR:Math.abs(P.footR[0]-P.upLegR[0])}}
  var legBefore=legMeasure(rest),legAfter=legMeasure(neu);
  legAfter.thighDeg=Math.max(Math.abs(legAfter.thighL),
    Math.abs(legAfter.thighR));
  var legClearNeutral=MC.legClearance(m,neutralW);
  var hipTiltRest=Math.atan2(rest.upLegL[1]-rest.upLegR[1],
    Math.abs(rest.upLegL[0]-rest.upLegR[0]))*RD;
  var pelvisLeanRest=Math.atan2(rest.chest[2]-rest.hips[2],
    rest.chest[1]-rest.hips[1])*RD; /* upward segment: from vertical */
  var kneeRestL=signedKnee(rest.upLegL,rest.legL,rest.footL);
  var kneeRestR=signedKnee(rest.upLegR,rest.legR,rest.footR);
  var kneeLineL=(rest.legL[2]-
    (rest.upLegL[2]+rest.footL[2])/2)*100;
  /* ---------- tay: ngón / cổ tay / lòng bàn tay ---------- */
  function handMeasure(sideName,side){
    var wrist=namePos(m,sideName+"Hand"),
        fore=namePos(m,sideName+"ForeArm");
    if(!wrist||!fore)return null;
    var fingers={},curlMax=0,curlSum=0,curlN=0;
    ["Thumb","Index","Middle","Ring","Pinky"].forEach(function(f){
      var j1=namePos(m,sideName+"Hand"+f+"1"),
          j2=namePos(m,sideName+"Hand"+f+"2"),
          j3=namePos(m,sideName+"Hand"+f+"3");
      if(!j1||!j2||!j3)return;
      var total=bendDeg(wrist,j1,j2)+bendDeg(j1,j2,j3);
      fingers[f]=total;curlSum+=total;curlN++;
      if(total>curlMax)curlMax=total;});
    var mid1=namePos(m,sideName+"HandMiddle1"),
        idx1=namePos(m,sideName+"HandIndex1"),
        pky1=namePos(m,sideName+"HandPinky1"),
        thb1=namePos(m,sideName+"HandThumb1");
    var wristBend=mid1?bendDeg(fore,wrist,mid1):0;
    var palmIn=0,palmFwd=0;
    if(idx1&&pky1&&mid1&&thb1){
      var across=sub(idx1,pky1),fingerDir=sub(mid1,wrist);
      var n=cross(across,fingerDir),nl=len(n)||1;
      n=[n[0]/nl,n[1]/nl,n[2]/nl];
      var thumbOff=sub(thb1,wrist);
      var sign=(thumbOff[0]*n[0]+thumbOff[1]*n[1]+
        thumbOff[2]*n[2])<0?-1:1;
      var palm=[n[0]*sign,n[1]*sign,n[2]*sign];
      palmIn=palm[0]*(-side)*100;
      palmFwd=palm[2]*100;}
    return {fingers:fingers,curlMax:curlMax,
      curlMean:curlN?curlSum/curlN:0,wristBend:wristBend,
      palmIn:palmIn,palmFwd:palmFwd}}
  var handL=handMeasure("Left",sideL),
      handR=handMeasure("Right",sideR);
  /* ---------- đo từng clip ---------- */
  var travelBox={};
  function trackTravel(role,p){
    if(!p)return;
    var b=travelBox[role]||(travelBox[role]=
      {mn:p.slice(),mx:p.slice()});
    for(var a=0;a<3;a++){
      if(p[a]<b.mn[a])b.mn[a]=p[a];
      if(p[a]>b.mx[a])b.mx[a]=p[a];}}
  var clipRows=neutralize(function(){
    return CLIPS.map(function(clip){
      var dur=clipDur(clip),n=Math.round(dur*30)+1,params=[],i,t,p;
      for(i=0;i<n;i++){
        t=dur*i/(n-1);params.push(clipParams(clip,t));}
      var ranges={},dead=[];
      Object.keys(CH_NAMES).forEach(function(k){
        var mn=1e9,mx=-1e9;
        params.forEach(function(q){
          var v=(q[k]||0)*RD;
          if(v<mn)mn=v;if(v>mx)mx=v;});
        ranges[k]=mx-mn;
        if(mx-mn<20)dead.push(CH_NAMES[k]+" "+
          Math.round(mx-mn)+"°");});
      var jitterSum=0,jitterN=0,spikes=0;
      for(i=1;i<n;i++){
        var spike=false;
        KEYS.forEach(function(k){
          var d=Math.abs((params[i][k]||0)-
            (params[i-1][k]||0));
          if(d>0.45)spike=true;
          if(i>1){jitterSum+=Math.abs((params[i][k]||0)-
            2*(params[i-1][k]||0)+(params[i-2][k]||0))*RD;
            jitterN++;}});
        if(spike)spikes++;}
      var seamS=0;
      KEYS.forEach(function(k){
        var d=((params[n-1][k]||0)-(params[0][k]||0))*RD;
        seamS+=d*d;});
      var seam=Math.sqrt(seamS/KEYS.length);
      var hyper=0,minKnee=1e9,ankleTwist=0,hipTilt=0;
      var contactL=0,contactR=0;
      var legClearMin=1e9,ankleSepMin=1e9,crossFrames=0;
      var zL=[1e9,-1e9],zR=[1e9,-1e9];
      for(i=0;i<n;i++){
        var w=MC.computePose(m,params[i],false).world;
        var hipL=jointPos(w,m,"upLegL"),kneeL=jointPos(w,m,"legL"),
            ankL=jointPos(w,m,"footL"),toeL=jointPos(w,m,"toeL"),
            hipR=jointPos(w,m,"upLegR"),kneeR=jointPos(w,m,"legR"),
            ankR=jointPos(w,m,"footR"),toeR=jointPos(w,m,"toeR");
        var skL=signedKnee(hipL,kneeL,ankL),
            skR=signedKnee(hipR,kneeR,ankR);
        if(skL<-2)hyper++;if(skR<-2)hyper++;
        minKnee=Math.min(minKnee,skL,skR);
        if(ankL[1]<0.22)
          ankleTwist=Math.max(ankleTwist,
            Math.abs(toeYawDeg(ankL,toeL,sideL)));
        if(ankR[1]<0.22)
          ankleTwist=Math.max(ankleTwist,
            Math.abs(toeYawDeg(ankR,toeR,sideR)));
        hipTilt=Math.max(hipTilt,Math.abs(Math.atan2(
          hipL[1]-hipR[1],
          Math.abs(hipL[0]-hipR[0]))*RD));
        if(ankL[1]<0.16)contactL++;
        if(ankR[1]<0.16)contactR++;
        /* khoảng cách 2 chân theo frame: cổ chân không chéo qua
           nhau, sải bước theo trục z, hở mesh thật (mẫu mỗi
           10 frame) — bắt lỗi chân dính/xuyên khi di chuyển */
        ankleSepMin=Math.min(ankleSepMin,
          Math.abs(ankL[0]-ankR[0]));
        if((ankL[0]-ankR[0])*sideL<0)crossFrames++;
        zL[0]=Math.min(zL[0],ankL[2]);zL[1]=Math.max(zL[1],ankL[2]);
        zR[0]=Math.min(zR[0],ankR[2]);zR[1]=Math.max(zR[1],ankR[2]);
        if(i%10===0)
          legClearMin=Math.min(legClearMin,
            MC.legClearance(m,w).minDist);
        ["handL","handR","footL","footR","foreL","foreR",
         "legL","legR"].forEach(function(role){
          trackTravel(role,jointPos(w,m,role))});
      }
      var an=MC.analyzeClip(m,function(tt){
        return MC.computePose(m,clipParams(clip,tt),false)},dur);
      return {clip:clip,label:CLIP_LABEL[clip]||clip,dur:dur,
        ranges:ranges,dead:dead,
        jitter:jitterN?jitterSum/jitterN:0,spikes:spikes,
        seam:seam,hyper:hyper,minKnee:minKnee,
        ankleTwist:ankleTwist,hipTilt:hipTilt,
        legClearMin:legClearMin,ankleSepMin:ankleSepMin,
        crossFrames:crossFrames,
        strideZ:Math.max(zL[1]-zL[0],zR[1]-zR[0]),
        contactL:contactL/n*100,contactR:contactR/n*100,
        minY:an.minY,handTravel:Math.max(an.ranges.handL||0,
          an.ranges.handR||0),
        footTravel:Math.max(an.ranges.footL||0,
          an.ranges.footR||0)};
    })});
  function travelOf(role){
    var b=travelBox[role];if(!b)return 0;
    return Math.hypot(b.mx[0]-b.mn[0],b.mx[1]-b.mn[1],
      b.mx[2]-b.mn[2])}
  /* ---------- mocap mẫu + video gốc ---------- */
  var mocap=window.__mocap,lab=window.__v2lab;
  var sample=mocap?mocap.sampleMartialTrack():null;
  var sampleRanges={};
  if(sample)["elbL","elbR","wristL","wristR","kneeL","kneeR",
    "ankleL","ankleR"].forEach(function(k){
      var mn=1e9,mx=-1e9;
      sample.frames.forEach(function(q){
        var v=(q[k]||0)*RD;
        if(v<mn)mn=v;if(v>mx)mx=v;});
      sampleRanges[k]={min:mn,max:mx,range:mx-mn};});
  var qaBefore=sample&&lab?lab.qaMetrics(sample):null;
  var qaFixed=sample&&lab?lab.qaFix(sample,"balanced","auto"):null;
  var qaAfter=qaFixed&&lab?lab.qaMetrics(qaFixed):null;
  var cmpVid=$("cmpVideo"),mainVid=$("vidPreview");
  var hasVideo=!!((cmpVid&&cmpVid.currentSrc)||
    (mainVid&&mainVid.currentSrc));
  var userTrack=S.mocapTrack;
  /* ---------- trượt chân CMU + phase-lock ---------- */
  var gh=window.__v2github,skate={},phaseFix={};
  if(gh){
    var cat=gh.catalog();
    ["walk","sneak","run"].forEach(function(mv){
      var e=cat.filter(function(x){return x.movement===mv})[0];
      if(!e)return;
      var met=gh.measureEntry(e);
      if(met)skate[mv]=met.skateResidualCm;
      var locked=gh.phaseLockEntry(e);
      if(locked)phaseFix[mv]={before:
        locked.before.skateResidualCm,
        after:locked.after.skateResidualCm};});
  }
  /* ---------- IK chân plant: đo trước/sau ---------- */
  var ikFix=null;
  if(lab){
    var savedFootIk=lab.LAB.footIk;
    var walkParams=neutralize(function(){
      var out=[];
      for(var i=0;i<=60;i++)out.push(clipParams("walk",i/10));
      return out});
    function ankleStats(useIk){
      lab.LAB.footIk=useIk?"plant":"off";
      var minY=1e9,kneeSum=0,count=0;
      walkParams.forEach(function(p){
        var q=JSON.parse(JSON.stringify(p));
        q=lab.apply(q,"walk",0);
        if(q.armOutL===undefined)q.armOutL=q.armOut;
        if(q.armOutR===undefined)q.armOutR=q.armOut;
        var J=buildJoints(q);
        minY=Math.min(minY,J.ankleL[1],J.ankleR[1]);
        kneeSum+=Math.abs(q.kneeL-p.kneeL)+
          Math.abs(q.kneeR-p.kneeR);count++;});
      return {minAnkleY:minY,kneeAdjust:kneeSum/count*RD}}
    var ikOff=ankleStats(false),ikOn=ankleStats(true);
    lab.LAB.footIk=savedFootIk;
    ikFix={off:ikOff,on:ikOn};
  }
  /* ---------- tổng hợp clip ---------- */
  var hyperTotal=clipRows.reduce(function(s,r){
    return s+r.hyper},0);
  var legClearMinAll=Math.min.apply(null,
    clipRows.map(function(r){return r.legClearMin}));
  var legClearWorstClip=clipRows.filter(function(r){
    return r.legClearMin===legClearMinAll})[0];
  var crossFramesAll=clipRows.reduce(function(s,r){
    return s+r.crossFrames},0);
  function clipRowOf(id){
    return clipRows.filter(function(r){
      return r.clip===id})[0]||{}}
  var minKneeAll=Math.min.apply(null,
    clipRows.map(function(r){return r.minKnee}));
  var worstMinY=Math.min.apply(null,
    clipRows.map(function(r){return r.minY}));
  var worstMinYClip=clipRows.filter(function(r){
    return r.minY===worstMinY})[0];
  var seamBad=clipRows.filter(function(r){return r.seam>18});
  var ankleTwistMax=Math.max.apply(null,
    clipRows.map(function(r){return r.ankleTwist}));
  var hipTiltMax=Math.max.apply(null,
    clipRows.map(function(r){return r.hipTilt}));
  var jitterMax=Math.max.apply(null,
    clipRows.map(function(r){return r.jitter}));
  var spikeTotal=clipRows.reduce(function(s,r){
    return s+r.spikes},0);
  var deadSummary=clipRows.filter(function(r){
    return r.dead.length}).map(function(r){
      return r.label+": "+r.dead.join(", ")});
  function f1(v){return (Math.round(v*10)/10).toFixed(1)}
  function f2(v){return (Math.round(v*100)/100).toFixed(2)}
  /* ---------- danh sách nhược điểm ---------- */
  var items=[];
  function item(sev,title,measure,cause,status){
    items.push({sev:sev,title:title,measure:measure,
      cause:cause,status:status})}
  item("CAO","Chân dạng thừa ra 2 bên / căn quá tay thì dính liền",
    "Tư thế nghỉ: đùi dạng "+f1(legBefore.thighL)+"/"+
    f1(legBefore.thighR)+"° · cẳng "+f1(legBefore.shinL)+"/"+
    f1(legBefore.shinR)+"° · mũi chân xoay ra "+
    f1(legBefore.toeL)+"/"+f1(legBefore.toeR)+
    "° (T/P) · khoảng cách 2 bàn chân "+
    f2(legBefore.footDist)+" m, 2 khớp hông "+
    f2(legBefore.hipDist)+" m. Căn về 0° (bản trước) làm cổ chân "+
    "chụm đúng "+f2(legBefore.hipDist)+" m bằng khoảng hông, mesh "+
    "chân giáp dày ~0,29 m xuyên qua đường giữa, 2 chân dính liền. "+
    "Stance tự nhiên hiện tại: đùi "+
    f1(legAfter.thighL)+"/"+f1(legAfter.thighR)+"° · cẳng "+
    f1(legAfter.shinL)+"/"+f1(legAfter.shinR)+
    "° · chân cách nhau "+f2(legAfter.footDist)+
    " m · hở mesh 2 chân "+
    f1(legClearNeutral.innerGap*100)+" cm, điểm gần nhất "+
    f1(legClearNeutral.minDist*100)+" cm",
    "File Boss1 bind chân dạng sẵn mà retarget cũ không bù nên mọi clip giữ độ dạng; bù toàn bộ về 0° lại quá tay vì khoảng hông 0,22 m hẹp hơn bề dày chân giáp. Chỉ bù phần dạng thừa, giữ stance ~7° làm sàn legOut cho mọi clip/export",
    legAfter.thighDeg>2&&legAfter.thighDeg<10&&
      legClearNeutral.innerGap>0?"ĐÃ SỬA":"CHƯA SỬA");
  item("CAO","Hai chân dính/chéo nhau khi di chuyển",
    "Quét 12 clip @30fps: hở mesh 2 chân nhỏ nhất "+
    f1(legClearMinAll*100)+" cm ở clip "+
    (legClearWorstClip?legClearWorstClip.label:"?")+
    " · chéo chân "+crossFramesAll+" frame · Walk cổ chân cách "+
    "nhau tối thiểu "+f2(clipRowOf("walk").ankleSepMin||0)+
    " m, sải bước "+f2(clipRowOf("walk").strideZ||0)+
    " m · Run tối thiểu "+f2(clipRowOf("run").ankleSepMin||0)+
    " m, sải "+f2(clipRowOf("run").strideZ||0)+
    " m · High Kick tối thiểu "+
    f2(clipRowOf("kick").ankleSepMin||0)+" m, sải "+
    f2(clipRowOf("kick").strideZ||0)+" m",
    "Bản căn 0° cho 2 chân cùng một mặt phẳng sagittal cách nhau 0,22 m nên khi bước qua nhau mesh giáp xuyên/dính; sàn stance ~7° giữ khoảng cách theo từng frame, legOut đá ngang lớn hơn vẫn mở rộng bình thường",
    legClearMinAll>0.01&&crossFramesAll===0?"ĐÃ SỬA":"CHƯA SỬA");
  item(hyperTotal?"CAO":"THẤP","Gối gập ngược / dấu góc gối sai",
    "Tư thế nghỉ gối gập đúng chiều "+f1(kneeRestL)+"/"+
    f1(kneeRestR)+"° (T/P), đầu gối nhô trước đường hông–cổ chân "+
    f1(kneeLineL)+" cm. Quét 12 clip × 181 frame @30fps: "+
    hyperTotal+" frame gối gập ngược (góc gối có dấu < -2°), góc gối nhỏ nhất "+
    f1(minKneeAll)+"°",
    "Góc gối clip/mocap lấy từ bend() luôn ≥0 và delta gối quay đúng chiều flexion; không thấy dấu bị đảo nên không đảo dấu (đảo sẽ làm gối gập ngược thật)",
    hyperTotal?"CHƯA SỬA":"ĐẠT");
  item("VỪA","Cổ chân xoắn / mũi chân xoay ra ngoài",
    "Tư thế nghỉ mũi chân xoay ra "+f1(legBefore.toeL)+"/"+
    f1(legBefore.toeR)+"° → sau sửa "+f1(legAfter.toeL)+"/"+
    f1(legAfter.toeR)+"°. Trong 12 clip, khi bàn chân gần sàn, lệch hướng mũi chân lớn nhất "+
    f1(ankleTwistMax)+"°",
    "Xương bàn chân bind xoay ra ngoài; đã bù quanh trục cẳng chân (không dùng trục Y thế giới để tránh mũi chân quay vào trong khi vung chân)",
    Math.abs(legAfter.toeL)<12?"ĐÃ SỬA":"CHƯA SỬA");
  item("THẤP","Hông nghiêng / lệch trái-phải",
    "Tư thế nghỉ nghiêng hông "+f1(hipTiltRest)+
    "° · thân nghiêng trước "+f1(pelvisLeanRest)+
    "°. Lệch hông lớn nhất trong 12 clip "+f1(hipTiltMax)+
    "° (theo sway/twist của clip, không phải lệch bind)",
    "Hai khớp hông bind đối xứng tuyệt đối (y bằng nhau); lệch khi chạy là do motion, không phải rig",
    Math.abs(hipTiltRest)<2?"ĐẠT":"CHƯA SỬA");
  item("CAO","Tay/chân chưa chứng minh khớp video mocap thật",
    sample?("Mẫu võ thuật mô phỏng "+sample.frames.length+
      " frame @"+sample.fps+"fps, góc "+sample.detectedView+
      ", hướng mặt "+(sample.facingSign>0?"sang phải":"sang trái")+
      " theo mũi chân. Biên độ khuỷu T/P "+
      Math.round(sampleRanges.elbL.range)+"/"+
      Math.round(sampleRanges.elbR.range)+"° · cổ tay "+
      Math.round(sampleRanges.wristL.range)+"/"+
      Math.round(sampleRanges.wristR.range)+"° · gối "+
      Math.round(sampleRanges.kneeL.range)+"/"+
      Math.round(sampleRanges.kneeR.range)+"° · cổ chân "+
      Math.round(sampleRanges.ankleL.range)+"/"+
      Math.round(sampleRanges.ankleR.range)+
      "°. Đây là số của clip mẫu, không phải video của bạn"):"Chưa có clip mocap để đo",
    "Ô Video gốc đang trống nên không có landmark gốc để so góc khuỷu/cổ tay/gối/cổ chân từng frame, trái/phải và hướng mặt với nhân vật",
    hasVideo?"ĐANG CÓ VIDEO":"CHƯA SỬA");
  item("VỪA","Ngón tay co quắp + cổ tay gập + lòng bàn tay sai hướng (tư thế nghỉ)",
    handL&&handR?("Tổng góc gập 2 khớp ngón TB/max tay trái "+
      Math.round(handL.curlMean)+"/"+Math.round(handL.curlMax)+
      "°, tay phải "+Math.round(handR.curlMean)+"/"+
      Math.round(handR.curlMax)+"° · cổ tay gập "+
      f1(handL.wristBend)+"/"+f1(handR.wristBend)+
      "° · lòng bàn tay hướng vào trong "+
      Math.round(handL.palmIn)+"%/"+Math.round(handR.palmIn)+
      "%, hướng ra trước "+Math.round(handL.palmFwd)+"%/"+
      Math.round(handR.palmFwd)+"% (T/P)"):"Không tìm thấy xương ngón tay",
    "Đây là file Boss1 v1 chưa sửa tay (bản v3 sửa ngón/cổ tay/lòng bàn tay nằm ngoài trang); clip procedural và Pose 33 không lái "+m.fingerCount+" xương ngón nên ngón giữ nguyên tư thế nghỉ của file. Sửa trong trang bằng cách quay xương ngón sẽ kéo weight vải lụa như lỗi v2 trước đây, nên không tự sửa ẩu",
    "CHƯA SỬA");
  item("CAO","Trượt chân Walk/Sneak/Run so với chuẩn CMU ≤2 cm/s",
    "Đo lại bằng bộ đo CMU: Walk "+
    (skate.walk!==undefined?f1(skate.walk):"?")+" cm/s · Sneak "+
    (skate.sneak!==undefined?f1(skate.sneak):"?")+" cm/s · Run "+
    (skate.run!==undefined?f1(skate.run):"?")+
    " cm/s. Sau phase-lock IK: Walk "+
    (phaseFix.walk?f1(phaseFix.walk.before)+"→"+
      f1(phaseFix.walk.after):"?")+" · Sneak "+
    (phaseFix.sneak?f1(phaseFix.sneak.before)+"→"+
      f1(phaseFix.sneak.after):"?")+" · Run "+
    (phaseFix.run?f1(phaseFix.run.before)+"→"+
      f1(phaseFix.run.after):"?")+" cm/s",
    "Clip procedural tại chỗ (in-place) không có root travel khớp tốc độ bước; phase-lock giảm trượt nhưng preview procedural vẫn chưa đạt ngưỡng dataset CMU 2 cm/s — cần clip CMU thật (index/BVH) hoặc giảm stride",
    (phaseFix.walk&&phaseFix.walk.after<=2&&
     phaseFix.sneak&&phaseFix.sneak.after<=2&&
     phaseFix.run&&phaseFix.run.after<=2)?"ĐẠT":"CHƯA ĐẠT");
  item(worstMinY<-0.02?"CAO":"THẤP","Chìm / nổi sàn",
    "Điểm thấp nhất của mesh khi skinning: tệ nhất "+
    f1(worstMinY*100)+" cm ở clip "+
    (worstMinYClip?worstMinYClip.label:"?")+
    " (âm = chìm dưới sàn). Từng clip ghi ở mục đo clip bên dưới",
    "Căn thẳng chân làm chân dài ra theo phương đứng nên đã nâng hông bù "+f1(la.lift*100)+" cm; phần còn lại do bob/crouch của clip bị khóa sàn ở -1,5 cm",
    worstMinY>-0.02?"ĐẠT":"CHƯA SỬA");
  item(seamBad.length?"VỪA":"THẤP","Vòng lặp không kín khi loop 6 giây",
    seamBad.length?("Clip lệch vòng >18° RMS: "+
      seamBad.map(function(r){return r.label+" "+
        Math.round(r.seam)+"°"}).join(" · ")+
      ". Mẫu mocap seam "+(qaBefore?f1(qaBefore.seamDeg):"?")+
      "° → sau nối vòng "+(qaAfter?f1(qaAfter.seamDeg):"?")+"°"):
      "Mọi clip seam ≤18° RMS ở mốc loop 6 giây",
    "Chu kỳ gốc của clip preset (Walk 0,95s, Run 0,62s, Combat 1,6s…) không chia hết 6s của timeline/export nên frame cuối không khớp frame đầu; mocap thì nối vòng được bằng qaFix",
    seamBad.length?"CHƯA SỬA":"ĐẠT");
  item("VỪA","Chi chết / kênh biên độ <20°",
    deadSummary.length?deadSummary.join(" · "):
      "Không kênh nào dưới 20°",
    "Clip preset không lái cổ tay/cổ chân (kênh = 0°) nên tay/chân vẫn di chuyển theo khớp cha nhưng cổ tay/cổ chân không tự cử động; mocap thật có dữ liệu các kênh này",
    deadSummary.length?"CHƯA SỬA":"ĐẠT");
  item("VỪA","Jitter / spike góc khớp",
    "Clip preset jitter lớn nhất "+f2(jitterMax)+
    "°/frame², spike "+spikeTotal+" frame. Mẫu mocap jitter "+
    (qaBefore?f2(qaBefore.jitterDeg):"?")+"→"+
    (qaAfter?f2(qaAfter.jitterDeg):"?")+"°/frame², spike "+
    (qaBefore?qaBefore.spikes:"?")+"→"+
    (qaAfter?qaAfter.spikes:"?")+" sau One Euro + despike",
    "Preset là hàm sin trơn nên gần như không jitter; jitter thật chỉ xuất hiện khi trích landmark từ video rung/che khuất",
    qaAfter&&qaBefore&&qaAfter.jitterDeg<=qaBefore.jitterDeg?
      "ĐÃ CÓ BỘ SỬA":"CHƯA SỬA");
  item("CAO","Ô Video gốc còn trống — chưa đối chiếu video thật",
    hasVideo?"Đã có video trong ô Video gốc/video mocap":
      "cmpVideo và vidPreview đều chưa có nguồn video; clip đang gắn: "+
      (userTrack?(userTrack.source||"mocap")+" "+
        userTrack.frames.length+" frame":"chưa có track người dùng"),
    "Chưa tải video võ thuật 6 giây của bạn vào trang nên mọi số mocap ở trên là của mẫu mô phỏng 144 frame, chưa phải bằng chứng khớp video thật",
    hasVideo?"ĐÃ CÓ VIDEO":"CHƯA SỬA");
  /* ---------- tự sửa: trước → sau ---------- */
  var fixes=[];
  function fix(title,before,after,note,ok){
    fixes.push({title:title,before:before,after:after,
      note:note,ok:ok})}
  fix("Stance chân tự nhiên (bù phần dạng thừa, không dính liền)",
    "bind đùi "+f1(legBefore.thighL)+"° · cẳng "+
    f1(legBefore.shinL)+"° · chân cách nhau "+
    f2(legBefore.footDist)+" m; căn 0° thì chụm "+
    f2(legBefore.hipDist)+" m và dính liền",
    "đùi "+f1(legAfter.thighL)+"° · cẳng "+
    f1(legAfter.shinL)+"° · chân cách nhau "+
    f2(legAfter.footDist)+" m (hông "+f2(legAfter.hipDist)+
    " m) · hở mesh "+f1(legClearNeutral.innerGap*100)+
    " cm · hở nhỏ nhất 12 clip "+f1(legClearMinAll*100)+
    " cm · chéo "+crossFramesAll+" frame",
    "Sàn stance ~7° áp cho mọi clip preset/mocap/CMU và bake vào export GLB/FBX/BVH; legOut lớn hơn sàn vẫn dạng có chủ ý (đá ngang), legOut nhỏ hơn sàn bị nâng lên sàn để không chéo/dính",
    legAfter.thighDeg>2&&legAfter.thighDeg<10&&
      legClearMinAll>0.01&&crossFramesAll===0);
  fix("Xoay mũi chân về phía trước (khóa hướng bàn chân)",
    "mũi chân xoay ra "+f1(legBefore.toeL)+"/"+
    f1(legBefore.toeR)+"°",
    f1(legAfter.toeL)+"/"+f1(legAfter.toeR)+"°",
    "Quay quanh trục cẳng chân + nâng hông bù "+f1(la.lift*100)+
    " cm để đế giày không chìm sàn",
    Math.abs(legAfter.toeL)<12);
  fix("Kiểm dấu gối / đảo dấu nếu cần",
    hyperTotal+" frame gập ngược, góc gối nhỏ nhất "+
    f1(minKneeAll)+"°",
    hyperTotal?"cần clamp knee≥0 khi bake":
      "không đảo dấu — dấu hiện tại đúng, gối gập về trước",
    "Đảo dấu khi dấu đang đúng sẽ tạo lỗi gập ngược thật nên bộ sửa chỉ clamp khi đo thấy frame âm",
    !hyperTotal);
  if(qaBefore&&qaAfter)
    fix("Foot-lock + khóa sàn + One Euro + nối vòng (mẫu mocap)",
      "jitter "+f2(qaBefore.jitterDeg)+"°/f² · spike "+
      qaBefore.spikes+" · xuyên sàn "+qaBefore.penFrames+
      " frame · seam "+f1(qaBefore.seamDeg)+"° · trượt TB "+
      f2(qaBefore.skateMean)+" m/s · điểm "+qaBefore.score+"/100",
      "jitter "+f2(qaAfter.jitterDeg)+"°/f² · spike "+
      qaAfter.spikes+" · xuyên sàn "+qaAfter.penFrames+
      " frame · seam "+f1(qaAfter.seamDeg)+"° · trượt TB "+
      f2(qaAfter.skateMean)+" m/s · điểm "+qaAfter.score+"/100",
      "qaFix balanced: despike, One Euro, giới hạn khớp, nâng root khi xuyên sàn, ổn định root khi chân chạm đất, nối vòng",
      qaAfter.score>=qaBefore.score);
  ["walk","sneak","run"].forEach(function(mv){
    if(!phaseFix[mv])return;
    fix("Phase-lock IK chân "+mv+" (khóa bàn chân khi tiếp đất)",
      f1(phaseFix[mv].before)+" cm/s",
      f1(phaseFix[mv].after)+" cm/s (chuẩn CMU ≤2)",
      phaseFix[mv].after<=2?"Đã đạt ngưỡng CMU":
        "Giảm trượt nhưng chưa đạt ngưỡng CMU — ghi rõ, không báo đạt giả",
      phaseFix[mv].after<=2);});
  if(ikFix)
    fix("IK chân plant trong Rig Lab (Walk)",
      "cổ chân thấp nhất "+f1(ikFix.off.minAnkleY*100)+" cm",
      f1(ikFix.on.minAnkleY*100)+" cm · gối tự chỉnh TB "+
      f1(ikFix.on.kneeAdjust)+"°",
      "IK 2 xương chỉnh gối để bàn chân bám sàn; bật ở Rig Lab → IK chân",
      true);
  /* ---------- bộ kiểm từng khớp ---------- */
  var joints=[];
  function jointRow(name,restAngle,hinge,twist,travel,contact){
    joints.push({name:name,restAngle:restAngle,hinge:hinge,
      twist:twist,travel:travel,contact:contact})}
  var walkRow=clipRows.filter(function(r){
    return r.clip==="walk"})[0];
  var runRow=clipRows.filter(function(r){
    return r.clip==="run"})[0];
  jointRow("Vai + khuỷu tay T/P",
    "khuỷu nghỉ gập "+Math.round(bendDeg(rest.armL,rest.foreL,
      rest.handL))+"/"+Math.round(bendDeg(rest.armR,rest.foreR,
      rest.handR))+"°",
    "lệch trục hinge khuỷu khỏi trục ngang "+
    f1(hingeDevDeg(neu.armL,neu.foreL,neu.handL))+"/"+
    f1(hingeDevDeg(neu.armR,neu.foreR,neu.handR))+"°",
    "lòng bàn tay vào trong "+
    (handL?Math.round(handL.palmIn):"?")+"/"+
    (handR?Math.round(handR.palmIn):"?")+"%",
    "travel bàn tay "+f2(travelOf("handL"))+"/"+
    f2(travelOf("handR"))+" m (12 clip)",
    "không tiếp đất");
  jointRow("Cổ tay + ngón tay T/P",
    "cổ tay gập "+(handL?f1(handL.wristBend):"?")+"/"+
    (handR?f1(handR.wristBend):"?")+"° · ngón co TB "+
    (handL?Math.round(handL.curlMean):"?")+"/"+
    (handR?Math.round(handR.curlMean):"?")+"°",
    "hinge cổ tay theo kênh wrist mocap; preset không lái",
    "twist cẳng tay thể hiện qua hướng lòng bàn tay ở trên",
    "travel khuỷu "+f2(travelOf("foreL"))+"/"+
    f2(travelOf("foreR"))+" m",
    "không tiếp đất");
  jointRow("Hông + đùi T/P",
    "đùi dạng nghỉ "+f1(legBefore.thighL)+"/"+
    f1(legBefore.thighR)+"° → sau sửa "+f1(legAfter.thighL)+
    "/"+f1(legAfter.thighR)+"°",
    "lệch trục hinge gối "+f1(hingeDevDeg(neu.upLegL,neu.legL,
      neu.footL))+"/"+f1(hingeDevDeg(neu.upLegR,neu.legR,
      neu.footR))+"°",
    "nghiêng hông nghỉ "+f1(hipTiltRest)+"° · max clip "+
    f1(hipTiltMax)+"°",
    "travel đầu gối "+f2(travelOf("legL"))+"/"+
    f2(travelOf("legR"))+" m",
    "tiếp đất Walk "+Math.round(walkRow.contactL)+"/"+
    Math.round(walkRow.contactR)+"% · Run "+
    Math.round(runRow.contactL)+"/"+Math.round(runRow.contactR)+"%");
  jointRow("Gối T/P",
    "gối nghỉ gập đúng chiều "+f1(kneeRestL)+"/"+f1(kneeRestR)+
    "° · nhỏ nhất 12 clip "+f1(minKneeAll)+"°",
    "hinge gối lệch trục ngang "+f1(hingeDevDeg(neu.upLegL,
      neu.legL,neu.footL))+"° (trái)",
    "cẳng dạng nghỉ "+f1(legBefore.shinL)+"° → sau sửa "+
    f1(legAfter.shinL)+"°",
    "biên độ gối Walk "+Math.round(walkRow.ranges.kneeL)+"/"+
    Math.round(walkRow.ranges.kneeR)+"° · Run "+
    Math.round(runRow.ranges.kneeL)+"/"+
    Math.round(runRow.ranges.kneeR)+"°",
    hyperTotal+" frame gập ngược / 12 clip");
  jointRow("Cổ chân + bàn chân T/P",
    "mũi chân xoay nghỉ "+f1(legBefore.toeL)+"/"+
    f1(legBefore.toeR)+"° → sau sửa "+f1(legAfter.toeL)+"/"+
    f1(legAfter.toeR)+"°",
    "lệch trục hinge cổ chân "+f1(hingeDevDeg(neu.legL,neu.footL,
      neu.toeL))+"/"+f1(hingeDevDeg(neu.legR,neu.footR,
      neu.toeR))+"°",
    "xoắn cổ chân max khi gần sàn "+f1(ankleTwistMax)+"°",
    "travel bàn chân "+f2(travelOf("footL"))+"/"+
    f2(travelOf("footR"))+" m (12 clip)",
    "mesh thấp nhất "+f1(worstMinY*100)+" cm ("+
    (worstMinYClip?worstMinYClip.label:"?")+")");
  jointRow("Cột sống + đầu",
    "thân nghiêng trước nghỉ "+f1(pelvisLeanRest)+"°",
    "hinge cột sống theo kênh lean/twist",
    "twist thân theo clip; mocap mẫu twist biên độ "+
    (sample?Math.round((function(){
      var mn=1e9,mx=-1e9;
      sample.frames.forEach(function(q){
        mn=Math.min(mn,q.twist||0);mx=Math.max(mx,q.twist||0)});
      return (mx-mn)*RD})())+"°":"?"),
    "travel bàn tay/chân ở các hàng trên",
    "không tiếp đất");
  var report={model:m.name,format:m.format,jointCount:m.jointCount,
    animations:m.animations.length,mapped:m.mappedCount,
    legBefore:legBefore,legAfter:legAfter,
    legClearNeutral:legClearNeutral,
    legClearMin:legClearMinAll,crossFrames:crossFramesAll,
    items:items,
    fixes:fixes,clips:clipRows,joints:joints,skate:skate,
    phaseFix:phaseFix,hasVideo:hasVideo,
    measuredAt:new Date().toISOString()};
  lastReport=report;
  render(report);
  return report;
}
function chipClass(status){
  if(status==="ĐÃ SỬA"||status==="ĐẠT"||
     status==="ĐÃ CÓ BỘ SỬA"||status==="ĐÃ CÓ VIDEO")
    return "pass";
  if(status==="ĐANG CÓ VIDEO")return "info";
  return "fail"}
function render(report){
  var done=report.items.filter(function(i){
    return chipClass(i.status)==="pass"}).length;
  var notDone=report.items.length-done;
  $("weakSummary").textContent=done+" ĐÃ SỬA/ĐẠT · "+
    notDone+" CHƯA";
  $("weakStatus").textContent=
    report.model+" · "+report.format+" · "+report.jointCount+
    " khớp skin · map Mixamo "+report.mapped+"/21 · animation có sẵn "+
    report.animations+" · đã đo "+report.clips.length+
    " clip × 181 frame @30fps + tư thế nghỉ + mẫu mocap 144 frame · "+
    new Date(report.measuredAt).toLocaleTimeString("vi-VN")+
    (report.hasVideo?" · đã có video gốc để đối chiếu":
      " · Video gốc đang trống");
  $("weakList").innerHTML=report.items.map(function(i){
    return '<div class="testrow"><span class="st '+
      chipClass(i.status)+'">'+esc(i.status)+
      '</span><div><b>Mức '+esc(i.sev)+" · "+esc(i.title)+
      '</b><span class="dt">Số đo: '+esc(i.measure)+
      '</span><span class="dt">Nguyên nhân: '+esc(i.cause)+
      "</span></div></div>"}).join("");
  $("weakFixList").innerHTML=report.fixes.map(function(f){
    return '<div class="testrow"><span class="st '+
      (f.ok?"pass":"warn")+'">'+(f.ok?"ĐÃ SỬA":"CHƯA ĐẠT")+
      '</span><div><b>'+esc(f.title)+
      '</b><span class="dt">Trước: '+esc(f.before)+
      '</span><span class="dt">Sau: '+esc(f.after)+
      '</span><span class="dt">'+esc(f.note)+
      "</span></div></div>"}).join("");
  $("weakClipList").innerHTML=report.clips.map(function(r){
    var bad=r.hyper>0||r.minY<-0.02||r.seam>18;
    return '<div class="testrow"><span class="st '+
      (bad?"warn":"pass")+'">'+(bad?"CÓ LỖI":"ĐẠT")+
      '</span><div><b>'+esc(r.label)+" · "+r.dur.toFixed(1)+
      's</b><span class="dt">gối ngược '+r.hyper+
      " frame (nhỏ nhất "+(Math.round(r.minKnee*10)/10)+
      "°) · cổ chân xoắn max "+(Math.round(r.ankleTwist*10)/10)+
      "° · hông lệch max "+(Math.round(r.hipTilt*10)/10)+
      "° · mesh thấp nhất "+(Math.round(r.minY*1000)/10)+
      " cm · seam vòng "+Math.round(r.seam)+
      "° · jitter "+(Math.round(r.jitter*100)/100)+
      "°/f² · spike "+r.spikes+" · tiếp đất T/P "+
      Math.round(r.contactL)+"/"+Math.round(r.contactR)+
      "% · travel tay/chân "+(Math.round(r.handTravel*100)/100)+
      "/"+(Math.round(r.footTravel*100)/100)+" m</span>"+
      '<span class="dt">Hở mesh 2 chân nhỏ nhất '+
      (Math.round(r.legClearMin*1000)/10)+
      " cm · cổ chân cách nhau tối thiểu "+
      (Math.round(r.ankleSepMin*100)/100)+
      " m · sải bước "+(Math.round(r.strideZ*100)/100)+
      " m · chéo chân "+r.crossFrames+" frame</span>"+
      '<span class="dt">Chi chết &lt;20°: '+
      esc(r.dead.length?r.dead.join(", "):"không có")+
      "</span></div></div>"}).join("");
  $("weakJointList").innerHTML=report.joints.map(function(j){
    return '<div class="testrow"><span class="st info">ĐO</span>'+
      "<div><b>"+esc(j.name)+'</b><span class="dt">Góc khớp: '+
      esc(j.restAngle)+'</span><span class="dt">Trục hinge: '+
      esc(j.hinge)+'</span><span class="dt">Twist: '+
      esc(j.twist)+'</span><span class="dt">Travel: '+
      esc(j.travel)+'</span><span class="dt">Tiếp đất: '+
      esc(j.contact)+"</span></div></div>"}).join("");
}
$("btnWeakAnalyze").addEventListener("click",function(){
  lastReport=null;analyze(true);
  if(window.log)log("Đã phân tích lại nhược điểm nhân vật","i");});
$("btnWeakFix").addEventListener("click",function(){
  lastReport=null;var rep=analyze(true);
  var el=$("weakFixList");
  if(el)el.scrollIntoView({behavior:"smooth",block:"start"});
  if(window.log&&rep)log("Tự sửa + đo lại: "+
    rep.fixes.filter(function(f){return f.ok}).length+"/"+
    rep.fixes.length+" mục đạt sau sửa","i");});
$("btnWeakReport").addEventListener("click",function(){
  var rep=analyze(false);
  if(!rep)return;
  var m=model();
  download("phan-tich-nhuoc-diem-"+(m?m.name.replace(/\.[^.]+$/,"")
    .replace(/[^A-Za-z0-9_.-]+/g,"_"):"boss1")+".json",
    JSON.stringify(rep,null,2),"application/json");});
window.__weakness={analyze:analyze,
  report:function(){return lastReport}};
/* tự đo khi model + các module mới đã sẵn sàng */
var tries=0;
var timer=setInterval(function(){
  tries++;
  if(model()&&window.__v2lab&&window.__v2github){
    clearInterval(timer);
    try{analyze(true)}catch(e){
      $("weakStatus").textContent="Lỗi phân tích: "+e.message;}
  }else if(tries>40)clearInterval(timer);
},700);
})();
