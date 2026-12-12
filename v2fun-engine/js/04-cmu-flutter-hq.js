
/* ===== CMU Library · Flutter 3D Controller · HQ Video MoCap =====
   CMU: searchable index + bvh_probe-style measurement before retarget.
   Flutter: Dart export using Flutter3DController API.
   HQ mocap: MediaPipe is the in-browser live pass; GVHMR/WiLoR is an
   external GPU pass exchanged through manifest/result JSON. */
(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function lerp(a,b,t){return a+(b-a)*t}
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){
  return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function model(){return window.__v2model?window.__v2model.get():null}
function num(v,fb){var n=parseFloat(v);return isFinite(n)?n:(fb||0)}
function boolVal(v,fb){
  if(typeof v==="boolean")return v;
  if(v===undefined||v===null||v==="")return fb;
  return /^(1|true|yes|pass|ok)$/i.test(String(v).trim())}

/* ================= CMU library ================= */
var CMU_TIERS={
  objects:{label:"objects",info:"objects · bản đầy đủ: mesh + texture gốc, "+
    "clip 60fps, metadata retarget_ok/retarget_issue."},
  mobile:{label:"mobile",info:"mobile · giảm 50% tris, texture tối đa 512px "+
    "KTX2, clip 30fps; meshopt + quaternion 16-bit + texture WebP."},
  engine:{label:"engine",info:"engine · cân bằng cho game: texture ≤1024px, "+
    "clip 30fps, meshopt + quaternion 16-bit, root motion + ground path."},
  skeleton:{label:"skeleton",info:"skeleton · chỉ khung CMU 31 khớp + motion, "+
    "nhẹ nhất để retarget sang Mixamo/Boss1."}};
var cmuCatalog=[
 {id:"preview-idle",name:"Idle stand · breathing",style:"gesture",
  movement:"idle",group:"idle-gesture",clip:"idle",dur:6,fps:60,
  source:"built-in preview index",retarget_ok:true},
 {id:"preview-walk",name:"Walk cycle · locomotion",style:"locomotion",
  movement:"walk",group:"locomotion",clip:"walk",dur:3.8,fps:60,
  source:"built-in preview index",retarget_ok:true},
 {id:"preview-run",name:"Run cycle · locomotion",style:"locomotion",
  movement:"run",group:"locomotion",clip:"run",dur:3.1,fps:60,
  source:"built-in preview index",retarget_ok:true},
 {id:"preview-sneak",name:"Sneak walk · stealth",style:"locomotion",
  movement:"sneak",group:"locomotion",clip:"sneak",dur:4.5,fps:60,
  source:"built-in preview index",retarget_ok:true},
 {id:"preview-jump",name:"Jump · vertical",style:"action",
  movement:"jump",group:"jump",clip:"jump",dur:4.2,fps:60,
  source:"built-in preview index",retarget_ok:true},
 {id:"preview-combat",name:"Combat combo · punch + kick",style:"martial arts",
  movement:"combat",group:"martial",clip:"combat",dur:4.8,fps:60,
  source:"built-in preview index",retarget_ok:true},
 {id:"preview-kick",name:"High kick · martial",style:"martial arts",
  movement:"kick",group:"martial",clip:"kick",dur:3.6,fps:60,
  source:"built-in preview index",retarget_ok:true},
 {id:"preview-martial-side",name:"Martial side-view · 144 frame sample",
  style:"martial arts",movement:"kick-punch-jump",group:"martial",
  clip:"mocap",dur:6,fps:24,source:"built-in martial sample",
  retarget_ok:true},
 {id:"preview-dance",name:"Dance groove · rhythm",style:"dance",
  movement:"dance",group:"dance",clip:"dance",dur:6,fps:60,
  source:"built-in preview index",retarget_ok:true},
 {id:"preview-hit",name:"Hit react · impact",style:"action",
  movement:"hit-react",group:"action",clip:"hit",dur:4.5,fps:60,
  source:"built-in preview index",retarget_ok:true},
 {id:"preview-victory",name:"Victory celebrate · gesture",style:"gesture",
  movement:"victory",group:"idle-gesture",clip:"victory",dur:4.4,fps:60,
  source:"built-in preview index",retarget_ok:true},
 {id:"preview-tpose",name:"T-Pose calibration · static",style:"calibration",
  movement:"t-pose",group:"calibration",clip:"tpose",dur:2,fps:60,
  source:"built-in preview index",retarget_ok:false,
  retarget_issue:"static calibration pose, no cadence/contacts"}];
var selectedCmu=null,selectedCmuMetrics=null,cmuMetricsCache={};

function targetLegLength(){
  var m=model();
  if(m&&m.map&&m.restWorld){
    function pos(role){var i=m.map[role];
      if(i===undefined||!m.restWorld[i])return null;
      var w=m.restWorld[i];return [w[12],w[13],w[14]]}
    var total=0,count=0;
    ["L","R"].forEach(function(side){
      var hip=pos("upLeg"+side),knee=pos("leg"+side),foot=pos("foot"+side);
      if(hip&&knee&&foot){
        total+=Math.hypot(knee[0]-hip[0],knee[1]-hip[1],knee[2]-hip[2])+
          Math.hypot(foot[0]-knee[0],foot[1]-knee[1],foot[2]-knee[2]);
        count++;}});
    if(count&&total/count>0.3&&total/count<1.4)return total/count;
  }
  return 0.89;
}
function withNeutralPose(fn){
  var lab=window.__v2lab&&window.__v2lab.LAB;
  var savedLab=null,savedAmp=S.amp,savedMirror=S.mirror;
  var savedBone={};
  Object.keys(S.boneOff).forEach(function(k){
    savedBone[k]=S.boneOff[k];S.boneOff[k]=0});
  S.amp=1;S.mirror=false;
  if(lab){
    savedLab={ikTarget:lab.ikTarget,footIk:lab.footIk,
      blendMode:lab.blendMode,layer:lab.layer,secondary:lab.secondary,
      armClear:lab.armClear,breath:lab.breath,rootMode:lab.rootMode};
    lab.ikTarget="off";lab.footIk="off";lab.blendMode="off";
    lab.layer="off";lab.secondary=0;lab.armClear=0;lab.breath=false;
    lab.rootMode="inplace";
  }
  try{return fn()}finally{
    S.amp=savedAmp;S.mirror=savedMirror;
    Object.keys(savedBone).forEach(function(k){S.boneOff[k]=savedBone[k]});
    if(lab&&savedLab)Object.keys(savedLab).forEach(function(k){
      lab[k]=savedLab[k]});
  }
}
function measureJointSeries(series,fps,rootTravel){
  var n=series.length,dur=n/Math.max(1,fps);
  if(!n)return null;
  function arr(name){return series.map(function(J){return J[name]})}
  var pelvis=arr("pelvis"),ankleL=arr("ankleL"),ankleR=arr("ankleR");
  var shoulderL=arr("shoulderL"),shoulderR=arr("shoulderR");
  var rootPath=0;
  for(var i=1;i<n;i++)rootPath+=Math.hypot(
    pelvis[i][0]-pelvis[i-1][0],pelvis[i][2]-pelvis[i-1][2]);
  var rootDisp=Math.hypot(pelvis[n-1][0]-pelvis[0][0],
    pelvis[n-1][2]-pelvis[0][2]);
  var rootSpeed=dur>0?rootPath/dur:0;
  var contacts=0,contactFrames=0,skateSpeeds=[],stanceSpeeds=[];
  [ankleL,ankleR].forEach(function(ankle){
    var minY=Math.min.apply(null,ankle.map(function(p){return p[1]}));
    var threshold=minY+0.045,was=false;
    function isContact(f){
      if(rootTravel)return ankle[f][1]<=threshold;
      /* in-place preview: stance = foot low and travelling backward
         relative to pelvis (ankle height alone misses run mid-stance) */
      if(f===0)return ankle[f][1]<=threshold;
      var relVel=((ankle[f][2]-pelvis[f][2])-
        (ankle[f-1][2]-pelvis[f-1][2]))*fps;
      return ankle[f][1]<=Math.max(0.30,minY+0.32)&&relVel<0;
    }
    var contactArr=[];
    for(var cf=0;cf<n;cf++)contactArr.push(isContact(cf));
    /* hysteresis: merge short gaps, drop one-frame contacts */
    var gapMax=Math.max(2,Math.round(fps*0.08));
    for(var gf=0;gf<n;gf++){
      if(contactArr[gf])continue;
      var gapEnd=gf;
      while(gapEnd<n&&!contactArr[gapEnd])gapEnd++;
      if(gf>0&&gapEnd<n&&gapEnd-gf<=gapMax)
        for(var fill=gf;fill<gapEnd;fill++)contactArr[fill]=true;
      gf=gapEnd;
    }
    for(var rf=0;rf<n;rf++){
      if(!contactArr[rf])continue;
      var runEnd=rf;
      while(runEnd<n&&contactArr[runEnd])runEnd++;
      if(runEnd-rf<3)
        for(var drop=rf;drop<runEnd;drop++)contactArr[drop]=false;
      rf=runEnd;
    }
    was=contactArr[0];
    for(var f=0;f<n;f++){
      var contact=contactArr[f];
      if(contact&&!was&&f>0)contacts++;
      if(contact)contactFrames++;
      if(contact&&f>0&&contactArr[f-1]){
        var v=Math.hypot(ankle[f][0]-ankle[f-1][0],
          ankle[f][2]-ankle[f-1][2])*fps;
        skateSpeeds.push(v);stanceSpeeds.push(v);
      }
      was=contact;
    }
  });
  var cadence=dur>0?contacts/dur*60:0;
  var stanceMean=stanceSpeeds.length?
    stanceSpeeds.reduce(function(a,b){return a+b},0)/stanceSpeeds.length:0;
  /* stride from ankle travel relative to pelvis; speed from
     cadence x step length is stabler than brief contact samples */
  var strideRanges=[ankleL,ankleR].map(function(ankle){
    var rel=ankle.map(function(p,i){return p[2]-pelvis[i][2]});
    return Math.max.apply(null,rel)-Math.min.apply(null,rel)});
  var strideRange=(strideRanges[0]+strideRanges[1])/2;
  var locomotionSpeed=cadence>20?
    cadence/60*strideRange*0.95:0;
  var speed=rootTravel&&rootSpeed>0.15?rootSpeed:
    (locomotionSpeed&&stanceMean>locomotionSpeed*0.65&&
     stanceMean<locomotionSpeed*1.35?stanceMean:
     (locomotionSpeed||stanceMean));
  var skateRawCm=stanceMean*100;
  var skateResidualCm=(rootTravel&&rootSpeed>0.15?stanceMean:
    (stanceSpeeds.length?stanceSpeeds.reduce(function(a,v){
      return a+Math.abs(v-speed)},0)/stanceSpeeds.length:0))*100;
  var shoulderDiffs=series.map(function(J){
    return Math.abs(J.shoulderL[1]-J.shoulderR[1])*100});
  var shoulderMean=shoulderDiffs.reduce(function(a,b){return a+b},0)/n;
  var shoulderMax=Math.max.apply(null,shoulderDiffs);
  var kneeHyperFrames=0,kneeMaxDeg=0;
  series.forEach(function(J){
    ["L","R"].forEach(function(side){
      var hip=J["hip"+side],knee=J["knee"+side],ankle=J["ankle"+side];
      var a=[hip[0]-knee[0],hip[1]-knee[1],hip[2]-knee[2]];
      var b=[ankle[0]-knee[0],ankle[1]-knee[1],ankle[2]-knee[2]];
      var la=Math.hypot(a[0],a[1],a[2])||1,lb=Math.hypot(b[0],b[1],b[2])||1;
      var cos=clamp((a[0]*b[0]+a[1]*b[1]+a[2]*b[2])/(la*lb),-1,1);
      var deg=Math.acos(cos)*180/Math.PI;
      kneeMaxDeg=Math.max(kneeMaxDeg,deg);
      /* knee behind hip-ankle line in sagittal plane = hyperextension */
      var lineZ=lerp(hip[2],ankle[2],0.5);
      if(deg>178.5&&knee[2]<lineZ-0.01)kneeHyperFrames++;
    });});
  var stepLength=cadence>1?speed/(cadence/60):strideRange;
  return {frames:n,fps:fps,dur:dur,speed:speed,rootSpeed:rootSpeed,
    rootPath:rootPath,rootDisplacement:rootDisp,cadence:cadence,
    contacts:contacts,contactPct:n?contactFrames/(2*n)*100:0,
    skateRawCm:skateRawCm,skateResidualCm:skateResidualCm,
    shoulderMeanCm:shoulderMean,shoulderMaxCm:shoulderMax,
    kneeHyperFrames:kneeHyperFrames,kneeMaxDeg:kneeMaxDeg,
    stepLength:stepLength,cycleDistance:stepLength*2,
    sourceLegLength:0.89,targetLegLength:targetLegLength(),
    groundPathScale:targetLegLength()/0.89};
}
function measureEntry(entry){
  if(!entry)return null;
  if(entry.metrics&&entry.metrics.speed!==undefined)
    return entry.metrics;
  var cacheKey=entry.id+"|"+(entry.clip||"")+"|"+(entry.dur||0);
  if(cmuMetricsCache[cacheKey])return cmuMetricsCache[cacheKey];
  var metrics=null;
  if(entry.track&&entry.track.frames){
    var series=entry.track.frames.map(function(p){
      var P={};Object.keys(p).forEach(function(k){P[k]=p[k]});
      if(P.armOutL===undefined)P.armOutL=P.armOut||0.2;
      if(P.armOutR===undefined)P.armOutR=P.armOut||0.2;
      return buildJoints(P)});
    metrics=measureJointSeries(series,entry.track.fps||60,
      !!entry.rootTravel);
  }else if(entry.clip==="mocap"&&window.__mocap){
    var track=window.__mocap.sampleMartialTrack();
    var s2=track.frames.map(function(p){return buildJoints(p)});
    metrics=measureJointSeries(s2,track.fps,false);
  }else if(entry.clip&&CLIP_LABEL[entry.clip]){
    var dur=entry.dur||6,fps=60,n=Math.max(2,Math.round(dur*fps));
    var s3=withNeutralPose(function(){
      var out=[];
      for(var i=0;i<n;i++)out.push(poseAt(entry.clip,i/fps));
      return out});
    metrics=measureJointSeries(s3,fps,false);
  }else if(entry.suppliedMetrics){
    metrics=entry.suppliedMetrics;
  }
  if(metrics)cmuMetricsCache[cacheKey]=metrics;
  return metrics;
}
function cmuIssues(entry,metrics){
  var issues=[];
  if(entry.retarget_issue)issues.push(String(entry.retarget_issue));
  if(entry.retarget_ok===false&&!entry.retarget_issue)
    issues.push("retarget_ok=false");
  if(metrics){
    if(metrics.skateResidualCm>2)
      issues.push("trượt chân dư "+
        metrics.skateResidualCm.toFixed(1)+" cm/s (>2)");
    if(metrics.shoulderMaxCm>4)
      issues.push("vai lệch tối đa "+
        metrics.shoulderMaxCm.toFixed(1)+" cm");
    if(metrics.kneeHyperFrames>0)
      issues.push("gối gập ngược "+metrics.kneeHyperFrames+" frame");
    if((entry.movement==="walk"||entry.movement==="run")&&
       metrics.cadence<20)
      issues.push("không thấy tiếp đất/cadence locomotion");
  }else if(!entry.clip&&!entry.track){
    issues.push("chưa có file clip để đo — nạp BVH/index kèm metrics");
  }
  return issues;
}
function cmuPass(entry,metrics){
  return cmuIssues(entry,metrics).length===0}
function phaseFor(entry,metrics){
  var target=num($("cmuTargetSpeed")&&$("cmuTargetSpeed").value,1.4);
  var legScale=num($("cmuLegScale")&&$("cmuLegScale").value,1);
  if(!metrics||!metrics.speed)
    return {targetSpeed:target,legScale:legScale,multiplier:1,
      phaseRate:0,stepLength:0,cycleDistance:0,groundPathScale:legScale};
  var multiplier=target/Math.max(0.01,metrics.speed);
  var stepLength=(metrics.stepLength||0)*legScale;
  var cycleDistance=stepLength*2;
  return {targetSpeed:target,legScale:legScale,multiplier:multiplier,
    phaseRate:cycleDistance>0?target/cycleDistance:0,
    stepLength:stepLength,cycleDistance:cycleDistance,
    groundPathScale:(metrics.groundPathScale||1)*legScale};
}
function renderCmuPhase(){
  var box=$("cmuPhaseInfo");if(!box)return;
  if(!selectedCmu||!selectedCmuMetrics){
    box.innerHTML="<span>Phase theo quãng đường</span>"+
      "<output>chọn clip locomotion</output>";return}
  var ph=phaseFor(selectedCmu,selectedCmuMetrics);
  box.innerHTML=
    "<span>Tốc độ clip đo được</span><output>"+
      selectedCmuMetrics.speed.toFixed(2)+" m/s</output>"+
    "<span>Phase rate</span><output>"+
      ph.phaseRate.toFixed(2)+" cycle/s</output>"+
    "<span>Bước / chu kỳ</span><output>"+
      ph.stepLength.toFixed(2)+" / "+
      ph.cycleDistance.toFixed(2)+" m</output>"+
    "<span>Playback multiplier</span><output>"+
      ph.multiplier.toFixed(2)+"×</output>"+
    "<span>Ground path scale</span><output>"+
      ph.groundPathScale.toFixed(2)+"× theo chân đích</output>";
}
function selectCmu(entry,announce){
  selectedCmu=entry;
  selectedCmuMetrics=measureEntry(entry);
  document.querySelectorAll(".cmucard").forEach(function(card){
    card.classList.toggle("on",card.dataset.cmuId===entry.id)});
  var m=selectedCmuMetrics,issues=cmuIssues(entry,m);
  var lines=[
    entry.name+" · "+entry.id,
    "Style/movement: "+entry.style+" / "+entry.movement+
      " · nhóm "+(entry.group||"—")+" · tier "+
      $("cmuTier").value+" · nguồn "+(entry.source||"index"),
    "Clip: "+(entry.frames||(m?m.frames:0)).toLocaleString("vi-VN")+
      " frame @"+(entry.fps||(m?m.fps:60))+"fps · "+
      (entry.dur||(m?m.dur:0)).toFixed(2)+"s · khung CMU 31 khớp",
  ];
  if(m){
    lines.push("Đo trước retarget: tốc độ "+m.speed.toFixed(2)+
      " m/s · cadence "+Math.round(m.cadence)+" bước/phút · tiếp đất "+
      m.contacts+" lần ("+m.contactPct.toFixed(0)+"% frame chạm)");
    lines.push("Trượt chân: thô "+m.skateRawCm.toFixed(1)+
      " cm/s · dư sau phase-match "+m.skateResidualCm.toFixed(1)+
      " cm/s · vai lệch TB/max "+m.shoulderMeanCm.toFixed(1)+"/"+
      m.shoulderMaxCm.toFixed(1)+" cm");
    lines.push("Gối: góc trong tối đa "+m.kneeMaxDeg.toFixed(1)+
      "° · gập ngược "+m.kneeHyperFrames+" frame · root path "+
      m.rootPath.toFixed(2)+" m · ground path scale "+
      m.groundPathScale.toFixed(2)+"×");
  }
  lines.push(issues.length?"FAIL / cờ lỗi: "+issues.join(" · "):
    "PASS: retarget_ok, không cờ trượt chân/vai/gối.");
  $("cmuReport").textContent=lines.join("\n");
  renderCmuPhase();
  if(window.__v2githubRefreshFlutter)
    window.__v2githubRefreshFlutter();
  if(announce)log("CMU chọn clip "+entry.name+" · "+
    (issues.length?"FAIL":"PASS"),issues.length?"w":"i");
  return entry;
}
function populateCmuFilters(){
  [["cmuStyle","style"],["cmuMovement","movement"]].forEach(function(pair){
    var sel=$(pair[0]);if(!sel)return;
    var current=sel.value||"all";
    var values=[];
    cmuCatalog.forEach(function(e){
      if(e[pair[1]]&&values.indexOf(e[pair[1]])<0)
        values.push(e[pair[1]])});
    values.sort();
    sel.innerHTML='<option value="all">Mọi '+
      (pair[1]==="style"?"style":"movement")+"</option>"+
      values.map(function(v){
        return '<option value="'+esc(v)+'">'+esc(v)+"</option>"}).join("");
    sel.value=values.indexOf(current)>=0?current:"all";
  });
}
function renderCmu(){
  populateCmuFilters();
  var q=($("cmuSearch").value||"").trim().toLowerCase();
  var style=$("cmuStyle").value,movement=$("cmuMovement").value;
  var quality=$("cmuQuality").value;
  var rows=cmuCatalog.filter(function(e){
    if(style!=="all"&&e.style!==style)return false;
    if(movement!=="all"&&e.movement!==movement)return false;
    if(q){
      var hay=(e.id+" "+e.name+" "+e.style+" "+e.movement+" "+
        (e.group||"")+" "+(e.source||"")).toLowerCase();
      if(q.split(/\s+/).some(function(tok){
        return hay.indexOf(tok)<0}))return false;
    }
    if(quality!=="all"){
      var pass=cmuPass(e,measureEntry(e));
      if(quality==="pass"&&!pass)return false;
      if(quality==="fail"&&pass)return false;
    }
    return true;
  });
  $("cmuLoadedStat").textContent=cmuCatalog.length.toLocaleString("vi-VN");
  var shown=rows.slice(0,80);
  $("cmuResults").innerHTML=
    '<p class="small" style="margin:0">Hiện '+shown.length+" / "+
      rows.length.toLocaleString("vi-VN")+" mục khớp bộ lọc"+
      (rows.length>shown.length?" (giới hạn 80 thẻ đầu)":"")+".</p>"+
    shown.map(function(e){
      var m=measureEntry(e),pass=cmuPass(e,m);
      return '<button class="cmucard'+
        (selectedCmu&&selectedCmu.id===e.id?" on":"")+
        '" data-cmu-id="'+esc(e.id)+'"><b>'+esc(e.name)+'</b> '+
        '<span class="qbadge '+(pass?"pass":"fail")+'">'+
        (pass?"PASS":"FAIL")+"</span>"+
        '<span class="meta">'+esc(e.style)+" · "+esc(e.movement)+
        " · "+esc(e.group||"")+" · "+
        (e.frames||(m?m.frames:0)).toLocaleString("vi-VN")+
        "f @"+(e.fps||(m?m.fps:60))+"fps"+
        (m?" · "+m.speed.toFixed(2)+" m/s · "+
          Math.round(m.cadence)+" bước/ph · skate dư "+
          m.skateResidualCm.toFixed(1)+" cm/s":" · chưa đo")+
        "</span></button>"}).join("");
  if(!selectedCmu&&rows.length)selectCmu(rows[0],false);
  else if(selectedCmu)renderCmuPhase();
}
function previewCmu(entry,goViewport){
  if(!entry)return false;
  if(entry.track&&window.__mocap){
    window.__mocap.bakeTrack(entry.track,
      "CMU BVH retarget · "+entry.name);
  }else if(entry.clip==="mocap"&&window.__mocap){
    window.__mocap.bakeTrack(window.__mocap.sampleMartialTrack(),
      "DEMO mẫu võ thuật procedural (CMU preview — không phải từ video)");
  }else if(entry.clip&&CLIP_LABEL[entry.clip]){
    S.clip=entry.clip;S.dur=entry.dur||6;$("scrub").max=S.dur;
    if(S.t>S.dur)S.t=0;
    S.playing=true;$("btnPlay").textContent="⏸ Pause";
    document.querySelectorAll("#clips .clip").forEach(function(b){
      b.classList.toggle("on",b.dataset.clip===entry.clip)});
    $("clipBadge").textContent="CLIP: "+CLIP_LABEL[entry.clip];
    syncTransport();updateCode();
  }else{
    $("cmuReport").textContent+="\nMục index này chưa kèm file clip để "+
      "xem trước — nạp BVH tương ứng bằng nút BVH probe / retarget.";
    log("CMU index chưa có file clip cho "+entry.name,"w");
    return false;
  }
  log("CMU preview: "+entry.name,"i");
  if(goViewport)goTo("viewportWrap");
  return true;
}
function contactArrays(series,fps,rootTravel){
  var pelvis=series.map(function(J){return J.pelvis});
  return ["ankleL","ankleR"].map(function(name){
    var ankle=series.map(function(J){return J[name]});
    var minY=Math.min.apply(null,ankle.map(function(p){return p[1]}));
    var threshold=minY+0.045;
    var arr=ankle.map(function(p,f){
      if(rootTravel)return p[1]<=threshold;
      if(f===0)return p[1]<=threshold;
      var relVel=((p[2]-pelvis[f][2])-
        (ankle[f-1][2]-pelvis[f-1][2]))*fps;
      return p[1]<=Math.max(0.30,minY+0.32)&&relVel<0;
    });
    var gapMax=Math.max(2,Math.round(fps*0.08));
    for(var gf=0;gf<arr.length;gf++){
      if(arr[gf])continue;
      var gapEnd=gf;
      while(gapEnd<arr.length&&!arr[gapEnd])gapEnd++;
      if(gf>0&&gapEnd<arr.length&&gapEnd-gf<=gapMax)
        for(var fill=gf;fill<gapEnd;fill++)arr[fill]=true;
      gf=gapEnd;
    }
    for(var rf=0;rf<arr.length;rf++){
      if(!arr[rf])continue;
      var runEnd=rf;
      while(runEnd<arr.length&&arr[runEnd])runEnd++;
      if(runEnd-rf<3)
        for(var drop=rf;drop<runEnd;drop++)arr[drop]=false;
      rf=runEnd;
    }
    return arr;
  });
}
function phaseLockEntry(entry){
  var isLoco=["walk","run","sneak"].indexOf(entry.movement)>=0;
  if(!isLoco&&!entry.track)return null;
  var fps=60,params=null,dur=entry.dur||6;
  if(entry.track&&entry.track.frames){
    fps=entry.track.fps||60;dur=entry.track.dur||entry.dur||6;
    params=entry.track.frames.map(function(p){
      var o={};Object.keys(p).forEach(function(k){o[k]=p[k]});
      if(o.armOutL===undefined)o.armOutL=o.armOut||0.2;
      if(o.armOutR===undefined)o.armOutR=o.armOut||0.2;
      return o});
  }else if(entry.clip&&CLIP_LABEL[entry.clip]){
    var n=Math.max(2,Math.round(dur*fps));
    params=withNeutralPose(function(){
      var out=[];
      for(var i=0;i<n;i++){
        var p=poseAt(entry.clip,i/fps)._params,o={};
        Object.keys(p).forEach(function(k){o[k]=p[k]});
        if(o.armOutL===undefined)o.armOutL=o.armOut||0.2;
        if(o.armOutR===undefined)o.armOutR=o.armOut||0.2;
        out.push(o);
      }
      return out});
  }else return null;
  var before=measureEntry(entry);
  var T=TEMPLATES[S.template]||TEMPLATES.hero;
  var thigh=0.45*T.limb,shin=0.44*T.limb;
  for(var iter=0;iter<2;iter++){
  var series=params.map(function(p){return buildJoints(p)});
  var contacts=contactArrays(series,fps,!!entry.rootTravel);
  ["L","R"].forEach(function(side,sideIdx){
    var arr=contacts[sideIdx],sign=side==="L"?1:-1;
    for(var start=0;start<arr.length;start++){
      if(!arr[start])continue;
      var end=start;
      while(end<arr.length&&arr[end])end++;
      end--;
      if(end-start>=3){
        var a0=series[start]["ankle"+side].slice();
        var a1=series[end]["ankle"+side].slice();
        for(var f=start;f<=end;f++){
          var u=(f-start)/Math.max(1,end-start);
          var desired=[
            lerp(a0[0],a1[0],u),
            lerp(a0[1],a1[1],u)-Math.sin(Math.PI*u)*0.008,
            lerp(a0[2],a1[2],u)];
          var hip=series[f]["hip"+side];
          var dx=desired[0]-hip[0],dy=desired[1]-hip[1],
              dz=desired[2]-hip[2];
          var d2=Math.hypot(dy,dz);
          var maxD=thigh+shin-0.012,minD=Math.abs(thigh-shin)+0.03;
          if(d2>maxD||d2<minD){
            var scale=clamp(d2,minD,maxD)/Math.max(1e-6,d2);
            dy*=scale;dz*=scale;d2=clamp(d2,minD,maxD);
          }
          var alpha=Math.atan2(dz,-dy);
          var beta=Math.acos(clamp(
            (thigh*thigh+d2*d2-shin*shin)/(2*thigh*d2),-1,1));
          var leg=alpha+beta;
          var knee=Math.PI-Math.acos(clamp(
            (thigh*thigh+shin*shin-d2*d2)/(2*thigh*shin),-1,1));
          var legOut=Math.asin(clamp(
            dx/(sign*(thigh+0.7*shin)),-1,1));
          var w=1;
          var p=params[f];
          p["leg"+side]=lerp(p["leg"+side]||0,leg,w);
          p["knee"+side]=lerp(p["knee"+side]||0,knee,w);
          p["legOut"+side]=lerp(p["legOut"+side]||0,legOut,w);
        }
      }
      start=end;
    }
  });
  }
  var correctedSeries=params.map(function(p){return buildJoints(p)});
  var after=measureJointSeries(correctedSeries,fps,false);
  var track={frames:params,fps:fps,dur:dur,detectedView:"three",
    facingSign:1,personH:0,conf:1,detected:params.length,
    total:params.length};
  entry.phaseLockedTrack=track;
  entry.phaseMetrics=after;
  return {track:track,before:before,after:after};
}
function applyCmuPhase(entry){
  if(!entry||!selectedCmuMetrics)return null;
  var locked=phaseLockEntry(entry);
  if(locked&&window.__mocap){
    selectedCmuMetrics=locked.after;
    window.__mocap.bakeTrack(locked.track,
      "CMU phase-lock · "+entry.name);
    var phLocked=phaseFor(entry,locked.after);
    S.speed=clamp(phLocked.multiplier,0.1,2.5);
    var speedElLocked=$("speedRange");
    if(speedElLocked){speedElLocked.value=S.speed;
      speedElLocked.nextElementSibling.textContent=
        S.speed.toFixed(2)+"×"}
    var labLocked=window.__v2lab&&window.__v2lab.LAB;
    if(labLocked){
      labLocked.rootMode="travel";
      labLocked.rootSpeed=phLocked.targetSpeed;
      labLocked.footIk="plant";
      if($("labRootMode"))$("labRootMode").value="travel";
      if($("labFootIk"))$("labFootIk").value="plant";
      if($("labRootSpeed")){
        $("labRootSpeed").value=phLocked.targetSpeed;
        $("labRootSpeed").nextElementSibling.textContent=
          phLocked.targetSpeed.toFixed(1)+" m/s";}
    }
    renderCmuPhase();updateCode();
    $("cmuReport").textContent+="\nPhase-lock IK chân: trượt dư "+
      locked.before.skateResidualCm.toFixed(1)+" → "+
      locked.after.skateResidualCm.toFixed(1)+
      " cm/s · tốc độ pha "+locked.after.speed.toFixed(2)+
      " m/s · playback "+phLocked.multiplier.toFixed(2)+
      "× để đạt "+phLocked.targetSpeed.toFixed(2)+
      " m/s."+(locked.after.skateResidualCm>2?
        " Preview procedural này vẫn FAIL ngưỡng 2 cm/s — cần clip "+
        "CMU thật (index/BVH) hoặc giảm stride; phase-lock chỉ giảm "+
        "trượt, chưa đạt chuẩn dataset.":
        " Đã đạt ngưỡng trượt chân ≤2 cm/s.")+
      " Clip đã khóa đang phát trên nhân vật.";
    log("CMU phase-lock: skate dư "+
      locked.before.skateResidualCm.toFixed(1)+" → "+
      locked.after.skateResidualCm.toFixed(1)+" cm/s","i");
    return phLocked;
  }
  var ph=phaseFor(entry,selectedCmuMetrics);
  S.speed=clamp(ph.multiplier,0.1,2.5);
  var speedEl=$("speedRange");
  if(speedEl){speedEl.value=S.speed;
    speedEl.nextElementSibling.textContent=S.speed.toFixed(2)+"×"}
  var lab=window.__v2lab&&window.__v2lab.LAB;
  if(lab){
    lab.rootMode="travel";lab.rootSpeed=ph.targetSpeed;
    lab.footIk="plant";
    if($("labRootMode"))$("labRootMode").value="travel";
    if($("labFootIk"))$("labFootIk").value="plant";
    if($("labRootSpeed")){
      $("labRootSpeed").value=ph.targetSpeed;
      $("labRootSpeed").nextElementSibling.textContent=
        ph.targetSpeed.toFixed(1)+" m/s";}
  }
  renderCmuPhase();updateCode();
  log("CMU phase-match: "+ph.targetSpeed.toFixed(2)+" m/s · "+
    ph.phaseRate.toFixed(2)+" cycle/s · playback "+
    ph.multiplier.toFixed(2)+"× · foot IK plant","i");
  return ph;
}
function retargetCmu(entry){
  if(!previewCmu(entry,false))return false;
  applyCmuPhase(entry);
  $("cmuReport").textContent+="\nĐã retarget lên rig đang nạp "+
    "(Boss1/Mixamo), bật IK 2 xương chân bám sàn và root travel theo "+
    "phase quãng đường. Export GLB/FBX/BVH sẽ bake motion này.";
  blog("CMU retarget: "+entry.name);
  goTo("viewportWrap");
  return true;
}
function normalizeCmuRecord(r,i){
  if(!r||typeof r!=="object")return null;
  var name=r.name||r.title||r.clip||r.file||("CMU clip "+(i+1));
  var fps=num(r.fps||r.frame_rate,60);
  var frames=Math.round(num(r.frames||r.frame_count||r.num_frames,0));
  var dur=num(r.duration||r.dur||r.duration_s,
    frames&&fps?frames/fps:0);
  var supplied=null;
  if(r.speed!==undefined||r.cadence!==undefined||
     r.foot_skate_cm_s!==undefined){
    supplied={frames:frames,fps:fps,dur:dur,
      speed:num(r.speed,0),rootSpeed:num(r.root_speed,r.speed),
      rootPath:num(r.root_path,0),rootDisplacement:num(r.root_displacement,0),
      cadence:num(r.cadence,0),contacts:Math.round(num(r.contacts,0)),
      contactPct:num(r.contact_pct,0),
      skateRawCm:num(r.foot_skate_raw_cm_s,r.foot_skate_cm_s),
      skateResidualCm:num(r.foot_skate_cm_s,0),
      shoulderMeanCm:num(r.shoulder_diff_cm,0),
      shoulderMaxCm:num(r.shoulder_diff_max_cm,r.shoulder_diff_cm),
      kneeHyperFrames:Math.round(num(r.knee_hyperextension_frames,0)),
      kneeMaxDeg:num(r.knee_max_deg,170),
      stepLength:num(r.step_length,0),cycleDistance:num(r.cycle_distance,0),
      sourceLegLength:0.89,targetLegLength:targetLegLength(),
      groundPathScale:targetLegLength()/0.89};
  }
  return {id:String(r.id||r.clip_id||name).replace(/\s+/g,"-"),
    name:String(name),
    style:String(r.style||r.category||r.group||"cmu"),
    movement:String(r.movement||r.action||r.motion||"unknown"),
    group:String(r.group||r.category||"cmu"),
    clip:r.preview_clip||r.engine_clip||null,
    dur:dur,fps:fps,frames:frames,
    source:String(r.source||"imported CMU index"),
    retarget_ok:boolVal(
      r.retarget_ok!==undefined?r.retarget_ok:r.retargetOk,true),
    retarget_issue:r.retarget_issue||r.retargetIssue||r.issue||"",
    suppliedMetrics:supplied};
}
function parseCsv(text){
  var lines=text.trim().split(/\r?\n/).filter(Boolean);
  if(lines.length<2)return [];
  function splitLine(line){
    var out=[],cur="",quoted=false;
    for(var i=0;i<line.length;i++){
      var ch=line[i];
      if(ch==='"'){
        if(quoted&&line[i+1]==='"'){cur+='"';i++}
        else quoted=!quoted;
      }else if(ch===","&&!quoted){out.push(cur);cur=""}
      else cur+=ch;
    }
    out.push(cur);return out;
  }
  var head=splitLine(lines[0]).map(function(h){return h.trim()});
  return lines.slice(1).map(function(line){
    var vals=splitLine(line),o={};
    head.forEach(function(h,i){o[h]=vals[i]});
    return o});
}
function importCmuIndexText(text,name){
  var records;
  if(/\.csv$/i.test(name||"")||(!/^\s*[\[{]/.test(text)))
    records=parseCsv(text);
  else{
    var data=JSON.parse(text);
    records=Array.isArray(data)?data:
      (data.clips||data.items||data.data||data.library||[]);
  }
  if(!Array.isArray(records)||!records.length)
    throw new Error("Index không có mảng clip");
  var added=0,seen={};
  cmuCatalog.forEach(function(e){seen[e.id]=1});
  records.forEach(function(r,i){
    var e=normalizeCmuRecord(r,i);
    if(!e)return;
    if(seen[e.id])e.id=e.id+"-"+(i+1);
    seen[e.id]=1;cmuCatalog.push(e);added++;
  });
  cmuMetricsCache={};
  renderCmu();
  log("CMU index: nạp thêm "+added+" mục từ "+name,"i");
  return added;
}

/* ---------- BVH probe + retarget ---------- */
function matIdent(){return [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}
function matMul(a,b){
  var o=new Array(16);
  for(var c=0;c<4;c++)for(var r=0;r<4;r++)
    o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+
      a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
  return o;
}
function matTrans(t){var m=matIdent();m[12]=t[0];m[13]=t[1];m[14]=t[2];return m}
function matRot(axis,deg){
  var a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a),m=matIdent();
  if(axis==="X"){m[5]=c;m[6]=s;m[9]=-s;m[10]=c}
  else if(axis==="Y"){m[0]=c;m[2]=-s;m[8]=s;m[10]=c}
  else{m[0]=c;m[1]=s;m[4]=-s;m[5]=c}
  return m;
}
function parseBVH(text,name){
  var lines=text.split(/\r?\n/);
  var joints=[],stack=[],motionStart=-1,channelCount=0;
  for(var li=0;li<lines.length;li++){
    var line=lines[li].trim();
    if(/^MOTION\b/i.test(line)){motionStart=li;break}
    var jm=line.match(/^(ROOT|JOINT)\s+(.+)$/i);
    if(jm){
      var joint={name:jm[2].trim(),parent:stack.length?
        stack[stack.length-1]:-1,offset:[0,0,0],channels:[],
        channelStart:channelCount,children:[]};
      joints.push(joint);
      if(joint.parent>=0)joints[joint.parent].children.push(joints.length-1);
      stack.push(joints.length-1);
      continue;
    }
    if(/^End\s+Site/i.test(line)){
      var end={name:(stack.length?joints[stack[stack.length-1]].name:"")+
        "_End",parent:stack.length?stack[stack.length-1]:-1,
        offset:[0,0,0],channels:[],channelStart:channelCount,children:[]};
      joints.push(end);
      if(end.parent>=0)joints[end.parent].children.push(joints.length-1);
      stack.push(joints.length-1);
      continue;
    }
    if(line==="{")continue;
    if(line==="}"){stack.pop();continue}
    var om=line.match(/^OFFSET\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/i);
    if(om&&stack.length){
      joints[stack[stack.length-1]].offset=
        [+om[1],+om[2],+om[3]];continue}
    var cm=line.match(/^CHANNELS\s+(\d+)\s+(.+)$/i);
    if(cm&&stack.length){
      var j2=joints[stack[stack.length-1]];
      j2.channels=cm[2].trim().split(/\s+/);
      j2.channelStart=channelCount;
      channelCount+=j2.channels.length;
    }
  }
  if(motionStart<0||!joints.length)
    throw new Error("BVH thiếu HIERARCHY/MOTION");
  var frames=0,frameTime=1/60,dataStart=-1;
  for(var mi=motionStart+1;mi<lines.length;mi++){
    var fm=lines[mi].match(/^Frames:\s*(\d+)/i);
    if(fm)frames=+fm[1];
    var tm=lines[mi].match(/^Frame\s+Time:\s*([-\d.eE+]+)/i);
    if(tm){frameTime=+tm[1];dataStart=mi+1;break}
  }
  if(dataStart<0)throw new Error("BVH thiếu Frame Time");
  var rows=[];
  for(var ri=dataStart;ri<lines.length&&rows.length<frames;ri++){
    var vals=lines[ri].trim().split(/\s+/).filter(Boolean).map(Number);
    if(vals.length>=channelCount&&vals.every(isFinite))
      rows.push(vals.slice(0,channelCount));
  }
  if(!rows.length)throw new Error("BVH không có dòng motion hợp lệ");
  frames=rows.length;
  var fps=frameTime>0?1/frameTime:60;
  /* unit scale: CMU BVH commonly centimetres */
  var rootY=Math.abs(rows[0][1]||0);
  var scale=rootY>10?0.01:1;
  var positions=rows.map(function(row){
    var world=new Array(joints.length),pos=new Array(joints.length);
    joints.forEach(function(joint,idx){
      var local=matTrans([
        joint.offset[0]*scale,joint.offset[1]*scale,
        joint.offset[2]*scale]);
      var trans=[0,0,0],rots=[];
      joint.channels.forEach(function(ch,ci){
        var v=row[joint.channelStart+ci];
        if(/position/i.test(ch)){
          var axis=ch.charAt(0).toUpperCase();
          trans[axis==="X"?0:axis==="Y"?1:2]=v*scale;
        }else if(/rotation/i.test(ch)){
          rots.push([ch.charAt(0).toUpperCase(),v]);
        }
      });
      if(joint.parent<0)local=matTrans(trans);
      else if(trans[0]||trans[1]||trans[2])
        local=matMul(matTrans(trans),local);
      rots.forEach(function(r){local=matMul(local,matRot(r[0],r[1]))});
      world[idx]=joint.parent>=0?
        matMul(world[joint.parent],local):local;
      pos[idx]=[world[idx][12],world[idx][13],world[idx][14]];
    });
    return pos;
  });
  function findJoint(patterns){
    for(var p=0;p<patterns.length;p++)
      for(var i=0;i<joints.length;i++)
        if(patterns[p].test(joints[i].name.replace(/[^a-z0-9]/gi,"")))
          return i;
    return -1;
  }
  var roleIdx={
    pelvis:0,
    shoulderL:findJoint([/leftshoulder|leftclavicle|lshoulder/i]),
    shoulderR:findJoint([/rightshoulder|rightclavicle|rshoulder/i]),
    elbowL:findJoint([/leftforearm|leftelbow|lforearm/i]),
    elbowR:findJoint([/rightforearm|rightelbow|rforearm/i]),
    wristL:findJoint([/lefthand|leftwrist|lhand/i]),
    wristR:findJoint([/righthand|rightwrist|rhand/i]),
    hipL:findJoint([/leftupleg|leftthigh|lefthip|lupleg/i]),
    hipR:findJoint([/rightupleg|rightthigh|righthip|rupleg/i]),
    kneeL:findJoint([/leftleg|leftshin|leftknee|lleg/i]),
    kneeR:findJoint([/rightleg|rightshin|rightknee|rleg/i]),
    ankleL:findJoint([/leftfoot|leftankle|lfoot/i]),
    ankleR:findJoint([/rightfoot|rightankle|rfoot/i]),
    toeL:findJoint([/lefttoe|lefttoebase|ltoe/i]),
    toeR:findJoint([/righttoe|righttoebase|rtoe/i]),
    neck:findJoint([/^neck/i]),head:findJoint([/^head/i])};
  Object.keys(roleIdx).forEach(function(role){
    if(roleIdx[role]<0)roleIdx[role]=0});
  var series=positions.map(function(pos){
    var J={};
    Object.keys(roleIdx).forEach(function(role){
      J[role]=pos[roleIdx[role]].slice()});
    J.chest=[(J.shoulderL[0]+J.shoulderR[0])/2,
      (J.shoulderL[1]+J.shoulderR[1])/2,
      (J.shoulderL[2]+J.shoulderR[2])/2];
    return J;
  });
  var metrics=measureJointSeries(series,fps,true);
  /* BVH -> engine params by segment direction, rebuilt on target rig */
  function sub(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]}
  function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}
  function cross(a,b){return [a[1]*b[2]-a[2]*b[1],
    a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
  function norm(a,fb){var l=Math.hypot(a[0],a[1],a[2]);
    return l<1e-6?(fb||[0,1,0]):[a[0]/l,a[1]/l,a[2]/l]}
  var hipYs=series.map(function(J){return J.pelvis[1]}).sort(
    function(a,b){return a-b});
  var medianHipY=hipYs[Math.floor(hipYs.length/2)]||0.9;
  var legRatio=targetLegLength()/0.89;
  var params=series.map(function(J){
    var leftVec=norm([J.shoulderL[0]-J.shoulderR[0],0,
      J.shoulderL[2]-J.shoulderR[2]],[1,0,0]);
    var up=[0,1,0],fwd=norm(cross(leftVec,up),[0,0,1]);
    function swingOut(a,b,side){
      var v=sub(b,a),len=Math.max(1e-6,Math.hypot(v[0],v[1],v[2]));
      return {swing:Math.atan2(dot(v,fwd),-dot(v,up)),
        out:Math.asin(clamp(side*dot(v,leftVec)/len,-1,1))};
    }
    function bend(a,b,c){
      var u=norm(sub(b,a)),v=norm(sub(c,b));
      return Math.acos(clamp(dot(u,v),-1,1));
    }
    function pitch(a,b){
      var v=sub(b,a);
      return Math.atan2(dot(v,fwd),Math.max(0.001,dot(v,up)));
    }
    var armL=swingOut(J.shoulderL,J.elbowL,1);
    var armR=swingOut(J.shoulderR,J.elbowR,-1);
    var legL=swingOut(J.hipL,J.kneeL,1);
    var legR=swingOut(J.hipR,J.kneeR,-1);
    var chest=J.chest;
    var torso=sub(chest,J.pelvis);
    var p={legL:legL.swing,legR:legR.swing,
      kneeL:bend(J.hipL,J.kneeL,J.ankleL),
      kneeR:bend(J.hipR,J.kneeR,J.ankleR),
      armL:armL.swing,armR:armR.swing,
      elbL:bend(J.shoulderL,J.elbowL,J.wristL),
      elbR:bend(J.shoulderR,J.elbowR,J.wristR),
      wristL:clamp(pitch(J.elbowL,J.wristL)-armL.swing,-1.2,1.2),
      wristR:clamp(pitch(J.elbowR,J.wristR)-armR.swing,-1.2,1.2),
      ankleL:clamp(Math.atan2(-(J.toeL[1]-J.ankleL[1]),
        Math.max(0.02,Math.hypot(J.toeL[0]-J.ankleL[0],
          J.toeL[2]-J.ankleL[2]))),-0.7,1.6),
      ankleR:clamp(Math.atan2(-(J.toeR[1]-J.ankleR[1]),
        Math.max(0.02,Math.hypot(J.toeR[0]-J.ankleR[0],
          J.toeR[2]-J.ankleR[2]))),-0.7,1.6),
      lean:Math.atan2(dot(torso,fwd),Math.max(0.05,dot(torso,up))),
      bob:clamp((J.pelvis[1]-medianHipY)*legRatio,-0.25,0.35),
      swayX:0,rootY:0,rootZ:0,
      armOut:(armL.out+armR.out)/2,armOutL:armL.out,armOutR:armR.out,
      legOutL:legL.out,legOutR:legR.out,twist:0,
      headPitch:clamp(pitch(J.neck,J.head)-0.2,-0.75,0.95),
      headYaw:0,crouch:0};
    return p;
  });
  var track={frames:params,fps:fps,dur:frames/fps,
    detectedView:"three",facingSign:1,personH:0,conf:1,
    detected:frames,total:frames};
  var entry={id:"bvh-"+String(name||"clip").replace(/[^a-z0-9]+/gi,"-"),
    name:String(name||"CMU BVH clip"),style:"cmu-bvh",
    movement:"imported",group:"cmu-import",clip:"mocap",
    dur:frames/fps,fps:fps,frames:frames,source:"BVH probe",
    retarget_ok:true,retarget_issue:"",track:track,
    rootTravel:true,metrics:metrics,jointCount:joints.length};
  return {entry:entry,joints:joints,metrics:metrics,track:track};
}
function importCmuBvhText(text,name){
  var parsed=parseBVH(text,name);
  var existing=cmuCatalog.findIndex(function(e){
    return e.id===parsed.entry.id});
  if(existing>=0)cmuCatalog[existing]=parsed.entry;
  else cmuCatalog.unshift(parsed.entry);
  delete cmuMetricsCache[parsed.entry.id+"|mocap|"+parsed.entry.dur];
  renderCmu();
  selectCmu(parsed.entry,true);
  $("cmuReport").textContent+="\nBVH probe: "+parsed.joints.length+
    " joint · "+parsed.entry.frames+" frame @"+
    parsed.entry.fps.toFixed(1)+"fps · root path "+
    parsed.metrics.rootPath.toFixed(2)+" m. Bấm Retarget để bake lên Boss1.";
  return parsed;
}

/* ================= Flutter 3D Controller export ================= */
var flutterSig="";
function dartString(s){return "'"+String(s).replace(/\\/g,"\\\\")
  .replace(/'/g,"\\'")+"'"}
function assetFileName(){
  var m=model(),format=$("flutterFormat")?$("flutterFormat").value:"glb";
  if(["glb","gltf","obj","fbx"].indexOf(format)<0)format="glb";
  var base=m?m.name.replace(/\.[^.]+$/,""):"Boss1_naraka_v2fun_fixed";
  base=base.replace(/[^A-Za-z0-9_.-]+/g,"_");
  return base+"."+format;
}
function availableAnimations(){
  var m=model(),out=[];
  if(m)m.animations.forEach(function(a,i){
    out.push({name:a.name,source:"model file",clip:"anim"+i,
      duration:a.duration})});
  ["idle","walk","run","jump","combat","dance","mocap","kick","sneak",
   "hit","victory"].forEach(function(clip){
    out.push({name:clip,source:"engine bake",clip:clip,
      duration:clip==="mocap"&&S.mocapTrack?S.mocapTrack.dur:6})});
  if(selectedCmu&&!out.some(function(a){
      return a.name===selectedCmu.name}))
    out.push({name:selectedCmu.name,source:"CMU selected",
      clip:selectedCmu.clip||"mocap",duration:selectedCmu.dur||6});
  return out;
}
function selectedFlutterAnimation(){
  var sel=$("flutterAnimation");
  var list=availableAnimations();
  var found=list.find(function(a){
    return sel&&a.name===sel.value});
  return found||list.find(function(a){return a.clip===S.clip})||list[0];
}
function flutterCode(){
  var viewer=$("flutterViewer")?$("flutterViewer").value:"controller";
  if(viewer!=="three")viewer="controller";
  var format=$("flutterFormat")?$("flutterFormat").value:"glb";
  if(["glb","gltf","obj","fbx"].indexOf(format)<0)format="glb";
  var anim=selectedFlutterAnimation();
  var animName=anim?anim.name:S.clip;
  var loop=$("flutterLoop")?$("flutterLoop").value:"0";
  var autoplay=$("tglFlutterAutoplay")&&
    $("tglFlutterAutoplay").getAttribute("aria-pressed")==="true";
  var gesture=$("tglFlutterGesture")&&
    $("tglFlutterGesture").getAttribute("aria-pressed")==="true";
  var ar=$("tglFlutterAr")&&
    $("tglFlutterAr").getAttribute("aria-pressed")==="true";
  var texture=!$("tglFlutterTexture")||
    $("tglFlutterTexture").getAttribute("aria-pressed")==="true";
  var camZoom=$("flutterCamZoom")?$("flutterCamZoom").value:"1";
  var camTheta=$("flutterCamTheta")?$("flutterCamTheta").value:"0";
  var camPhi=$("flutterCamPhi")?$("flutterCamPhi").value:"15";
  var animSpeed=$("flutterAnimSpeed")?$("flutterAnimSpeed").value:"1";
  var asset="assets/models/"+assetFileName();
  if(viewer==="three"){
    return [
"// V2FUN Engine v2027 — three_d_viewer (Three.js + InAppWebView)",
"// Asset: "+asset+" · animation: "+animName+
  " · AR: "+(ar?"on":"off")+" · scrub animation: on",
"import 'package:flutter/material.dart';",
"// import 'package:three_d_viewer/three_d_viewer.dart';",
"",
"class V2FunThreeDViewer extends StatelessWidget {",
"  const V2FunThreeDViewer({super.key});",
"",
"  static const modelConfig = <String, Object>{",
"    'src': "+dartString(asset)+",",
"    'format': "+dartString(format)+",",
"    'animationName': "+dartString(animName)+",",
"    'loopCount': "+loop+",",
"    'autoplay': "+autoplay+",",
"    'ar': "+ar+",",
"    'scrubAnimation': true,",
"    'gestureInterceptor': "+gesture+",",
"    'texture': "+texture+",",
"    'cameraZoom': "+camZoom+",",
"    'cameraThetaDeg': "+camTheta+",",
"    'cameraPhiDeg': "+camPhi+",",
"    'animationSpeed': "+animSpeed+",",
"  };",
"",
"  @override",
"  Widget build(BuildContext context) {",
"    // Bind modelConfig to the three_d_viewer widget in your app:",
"    // Three.js renders inside InAppWebView; enable its AR entry and",
"    // animation scrubber with the asset/animation above.",
"    return const Center(child: Text('V2FUN 3D Viewer'));",
"  }",
"}"].join("\n");
  }
  return [
"// V2FUN Engine v2027 — flutter_3d_controller v2.3.0",
"// Asset: "+asset+" ("+format.toUpperCase()+
  ") · animation: "+animName,
"import 'package:flutter/material.dart';",
"import 'package:flutter_3d_controller/flutter_3d_controller.dart';",
"",
"class V2FunFlutter3D extends StatefulWidget {",
"  const V2FunFlutter3D({super.key});",
"",
"  @override",
"  State<V2FunFlutter3D> createState() => _V2FunFlutter3DState();",
"}",
"",
"class _V2FunFlutter3DState extends State<V2FunFlutter3D> {",
"  final Flutter3DController _controller = Flutter3DController();",
"",
"  // Camera / texture / animation control (V2FUN export settings).",
"  // Apply these through the viewer's camera + texture options in",
"  // flutter_3d_controller v2.3.0 for your target platform.",
"  static const cameraZoom = "+camZoom+";",
"  static const cameraThetaDeg = "+camTheta+";",
"  static const cameraPhiDeg = "+camPhi+";",
"  static const animationSpeed = "+animSpeed+";",
"  static const textureEnabled = "+texture+";",
"",
"  Future<void> _onModelLoaded(String modelAddress) async {",
"    final animations = await _controller.getAvailableAnimations();",
"    debugPrint('Available animations: $animations');",
(autoplay?
"    await _controller.playAnimation("+
  "animationName: "+dartString(animName)+", loopCount: "+loop+");":
"    // Autoplay off: call playAnimation from your UI when ready."),
"  }",
"",
"  @override",
"  Widget build(BuildContext context) {",
"    return Column(",
"      children: [",
"        Expanded(",
"          child: Flutter3DViewer(",
"            controller: _controller,",
"            src: "+dartString(asset)+",",
"            enableTouch: true,",
(gesture?
"            // Gesture interceptor enabled in V2FUN export settings.":
"            // Gesture interceptor disabled in V2FUN export settings."),
"            onLoad: _onModelLoaded,",
"            onError: (String error) =>",
"                debugPrint('Flutter3DViewer error: $error'),",
"          ),",
"        ),",
"        Wrap(",
"          spacing: 8,",
"          children: [",
"            ElevatedButton(",
"              onPressed: () => _controller.playAnimation(",
"                animationName: "+dartString(animName)+",",
"                loopCount: "+loop+",",
"              ),",
"              child: const Text('Play'),",
"            ),",
"            ElevatedButton(",
"              onPressed: _controller.pauseAnimation,",
"              child: const Text('Pause'),",
"            ),",
"            ElevatedButton(",
"              onPressed: _controller.startRotation,",
"              child: const Text('Rotate'),",
"            ),",
"            ElevatedButton(",
"              onPressed: _controller.stopRotation,",
"              child: const Text('Stop rotation'),",
"            ),",
"          ],",
"        ),",
"      ],",
"    );",
"  }",
"}"].join("\n");
}
function refreshFlutter(force){
  var sel=$("flutterAnimation");if(!sel)return;
  var list=availableAnimations();
  var sig=list.map(function(a){return a.name}).join("|")+"|"+
    (model()?model().name:"")+"|"+S.clip+"|"+
    (selectedCmu?selectedCmu.id:"");
  if(force||sig!==flutterSig){
    flutterSig=sig;
    var current=sel.value;
    sel.innerHTML=list.map(function(a){
      return '<option value="'+esc(a.name)+'">'+esc(a.name)+
        " · "+esc(a.source)+"</option>"}).join("");
    var preferred=list.find(function(a){return a.name===current})||
      list.find(function(a){return a.clip===S.clip})||list[0];
    if(preferred)sel.value=preferred.name;
  }
  if($("flutterCode"))$("flutterCode").textContent=flutterCode();
}
window.__v2githubRefreshFlutter=function(){refreshFlutter(false)};
function renderFlutterList(){
  refreshFlutter(true);
  var m=model(),list=availableAnimations();
  var lines=[
    "getAvailableAnimations() · model file: "+
      (m&&m.animations.length?
        m.animations.map(function(a){return a.name}).join(", "):
        "0 animation nhúng (Boss1 chuẩn)"),
    "Engine bake sẵn để export: "+
      list.filter(function(a){return a.source!=="model file"})
        .map(function(a){return a.name}).join(", "),
    "Đang chọn: "+(selectedFlutterAnimation()||{}).name+
      " · asset "+assetFileName()
  ];
  $("flutterAnimList").textContent=lines.join("\n");
  log("Flutter getAvailableAnimations: "+list.length+
    " animation khả dụng","i");
  return list;
}
function playFlutterPreview(){
  var anim=selectedFlutterAnimation();
  if(!anim)return;
  if(selectedCmu&&anim.name===selectedCmu.name){
    previewCmu(selectedCmu,true);return}
  S.clip=anim.clip;
  S.dur=anim.duration||6;$("scrub").max=S.dur;
  if(S.t>S.dur)S.t=0;
  S.playing=true;$("btnPlay").textContent="⏸ Pause";
  document.querySelectorAll("#clips .clip").forEach(function(b){
    b.classList.toggle("on",b.dataset.clip===anim.clip)});
  $("clipBadge").textContent="CLIP: "+
    (CLIP_LABEL[anim.clip]||anim.name.toUpperCase());
  syncTransport();refreshFlutter(false);updateCode();
  log("Flutter playAnimation(animationName: "+anim.name+
    ", loopCount: "+$("flutterLoop").value+")","i");
  goTo("viewportWrap");
}

/* ================= HQ video mocap ================= */
var hqActive=false,hqBeforeTrack=null,hqTimer=null;
function hqSettings(){
  return {engine:$("hqEngine").value||"gvhmr-wilor",
    cameraLayout:$("hqCameraLayout").value||"single",
    hands:$("hqHands").value||"wilor15",
    trajectory:$("hqTrajectory").value||"camera-true",
    zoom:$("hqZoom").value||"full",
    target:$("hqTarget").value||"mixamo21"};
}
function hqManifest(){
  var state=window.__mocap&&window.__mocap.getState?
    window.__mocap.getState():{};
  var vid=$("vidPreview"),track=S.mocapTrack;
  return {
    schema:"v2fun.hq-mocap-job.v1",
    createdAt:new Date().toISOString(),
    runtime:{
      browserLivePass:"MediaPipe Pose/Holistic",
      hqPass:"external GPU required",
      note:"GVHMR/WiLoR is not executed inside this web page."},
    input:{
      videoName:state.currentName||null,
      videoDuration:vid&&isFinite(vid.duration)?vid.duration:null,
      cameraLayout:hqSettings().cameraLayout,
      abStart:state.abA,abEnd:state.abB},
    pipeline:{
      engine:hqSettings().engine,
      body:"GVHMR -> SMPL-X joint rotations",
      hands:hqSettings().hands==="wilor15"?
        "WiLoR 15 joints per hand":hqSettings().hands,
      retarget:"preserve segment directions; rebuild positions "+
        "from target bone lengths",
      cleanup:["foot-lock","floor clamp","despike","One Euro"],
      trajectory:hqSettings().trajectory,
      target:hqSettings().target},
    currentTrack:track?{
      source:track.source||null,frames:track.frames.length,
      fps:track.fps,duration:track.dur,
      view:track.detectedView,facingSign:track.facingSign}:null,
    expectedResult:{
      format:"JSON frames with engine params, or SMPL-X rotations "+
        "plus converter metadata",
      handJointsPerHand:hqSettings().hands==="wilor15"?15:null,
      review:"2x2 original / overlay / before / after + hand-foot zoom"}
  };
}
function drawSkeletonCanvas(canvas,J,zoom){
  if(!canvas||!J)return;
  var x=canvas.getContext("2d"),W=canvas.width,H=canvas.height;
  x.fillStyle="#070d18";x.fillRect(0,0,W,H);
  var side=S.mocapTrack&&S.mocapTrack.detectedView==="side";
  function raw(p){return [side?p[2]:p[0],p[1]]}
  var pts={};
  JOINTS.forEach(function(n){pts[n]=raw(J[n])});
  var center=[0,0.95],scale=Math.min(W,H)*0.42;
  if(zoom==="hand"){center=pts.wristR;scale*=2.4}
  else if(zoom==="foot"){center=pts.ankleR;scale*=2.4}
  function pt(n){
    return [W/2+(pts[n][0]-center[0])*scale,
      H*0.88-(pts[n][1]-(zoom==="full"?0:center[1]-0.35))*scale];
  }
  x.strokeStyle="rgba(60,100,160,.35)";x.lineWidth=1;
  x.beginPath();x.moveTo(0,pt("ankleL")[1]+18);
  x.lineTo(W,pt("ankleL")[1]+18);x.stroke();
  x.lineCap="round";
  BONES.forEach(function(b){
    var a=pt(b[0]),c=pt(b[1]);
    x.strokeStyle="#35e0d4";x.lineWidth=5;
    x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(c[0],c[1]);x.stroke();
  });
  JOINTS.forEach(function(n){
    var a=pt(n);
    x.fillStyle="#ffb03d";x.beginPath();
    x.arc(a[0],a[1],5,0,Math.PI*2);x.fill();
  });
}
function drawAfterCanvas(){
  var canvas=$("hqAfterCanvas");if(!canvas)return;
  var x=canvas.getContext("2d"),W=canvas.width,H=canvas.height;
  x.fillStyle="#070d18";x.fillRect(0,0,W,H);
  [$("cvGL"),$("cv")].forEach(function(src){
    if(!src||!src.width||!src.height)return;
    var sw=src.width*0.66,sx=(src.width-sw)/2;
    var scale=Math.min(W/sw,H/src.height);
    var dw=sw*scale,dh=src.height*scale;
    try{x.drawImage(src,sx,0,sw,src.height,
      (W-dw)/2,(H-dh)/2,dw,dh)}catch(e){}
  });
}
function paramsAtTrack(track,t){
  if(!track||!track.frames.length)return null;
  var pos=clamp(t,0,track.dur)*track.fps;
  var i=Math.min(track.frames.length-1,Math.floor(pos));
  var j=Math.min(track.frames.length-1,i+1),u=pos-i,out={};
  Object.keys(track.frames[i]).forEach(function(k){
    out[k]=lerp(track.frames[i][k]||0,track.frames[j][k]||0,u)});
  if(out.armOutL===undefined)out.armOutL=out.armOut||0.2;
  if(out.armOutR===undefined)out.armOutR=out.armOut||0.2;
  return out;
}
function drawHqReview(){
  if(!hqActive)return;
  var zoom=hqSettings().zoom;
  var current=poseAt(S.clip,S.t);
  drawSkeletonCanvas($("hqOverlayCanvas"),current,zoom);
  var beforeParams=paramsAtTrack(hqBeforeTrack||S.mocapTrack,S.t);
  drawSkeletonCanvas($("hqBeforeCanvas"),
    beforeParams?buildJoints(beforeParams):current,zoom);
  drawAfterCanvas();
}
function syncHqReview(){
  hqActive=true;
  var mainVid=$("vidPreview"),hqVid=$("hqVideo"),hasVideo=false;
  if(mainVid&&hqVid){
    if(mainVid.srcObject){
      if(hqVid.srcObject!==mainVid.srcObject)
        hqVid.srcObject=mainVid.srcObject;
      hasVideo=true;
    }else{
      var src=mainVid.currentSrc||mainVid.src;
      if(src){
        if(hqVid.src!==src)hqVid.src=src;
        hasVideo=true;
      }
    }
    if(hasVideo&&isFinite(mainVid.currentTime)){
      try{hqVid.currentTime=mainVid.currentTime}catch(e){}
    }
  }
  if(!hqBeforeTrack&&S.mocapTrack)hqBeforeTrack=S.mocapTrack;
  drawHqReview();
  if(hqTimer)clearInterval(hqTimer);
  hqTimer=setInterval(drawHqReview,220);
  var track=S.mocapTrack;
  $("hqReport").textContent=
    (hasVideo?"Đã đồng bộ video gốc vào review 2×2. ":
      "Chưa có video gốc — ô 1 trống, 3 ô còn lại dùng clip hiện tại. ")+
    (track?"Track: "+track.frames.length+" frame @"+track.fps+
      "fps · "+(track.source||"AI MoCap")+". ":
      "Chưa có track mocap; nạp mẫu/trích video để review đúng frame. ")+
    "Live pass: MediaPipe trong trình duyệt. HQ pass: "+
    hqSettings().engine+" cần GPU ngoài, dùng Manifest HQ JSON.";
  log("HQ review 2×2 đã đồng bộ","i");
}
function normalizeHqFrame(frame){
  var src=frame&&(frame.params||frame.poseParams||frame);
  if(!src||typeof src!=="object"||Array.isArray(src))return null;
  var keys=["legL","legR","kneeL","kneeR","armL","armR","elbL","elbR",
    "wristL","wristR","ankleL","ankleR","lean","bob","swayX","rootY",
    "rootZ","armOut","armOutL","armOutR","legOutL","legOutR","twist",
    "headPitch","headYaw","crouch","rootYaw"];
  if(!keys.some(function(k){return src[k]!==undefined}))return null;
  var out={legL:0,legR:0,kneeL:0.1,kneeR:0.1,armL:0,armR:0,
    elbL:0.35,elbR:0.35,wristL:0,wristR:0,ankleL:0,ankleR:0,
    lean:0.05,bob:0,swayX:0,rootY:0,rootZ:0,armOut:0.22,
    armOutL:0.22,armOutR:0.22,legOutL:0,legOutR:0,twist:0,
    headPitch:0,headYaw:0,crouch:0,rootYaw:0};
  keys.forEach(function(k){
    if(src[k]!==undefined)out[k]=num(src[k],out[k])});
  return out;
}
function importHqData(data,name){
  var frames=data&&(data.frames||data.poses||data.motion||
    (data.track&&data.track.frames));
  if(!Array.isArray(frames)||!frames.length)
    throw new Error("HQ JSON thiếu mảng frames/poses");
  var params=frames.map(normalizeHqFrame);
  if(params.some(function(p){return !p})){
    var hasRotations=frames.some(function(f){
      return f&&(f.rotations||f.smplx||f.smplX||f.pose||f.jointRotations)});
    throw new Error(hasRotations?
      "File chứa SMPL-X rotations thô — cần converter GPU/HQ xuất "+
      "engine params hoặc BVH/GLB trước khi bake trong trang":
      "Frame HQ không có engine params nhận diện được");
  }
  var fps=num(data.fps||data.frameRate,24);
  var track={frames:params,fps:fps,dur:params.length/fps,
    detectedView:data.view||data.detectedView||"three",
    facingSign:data.facingSign||1,personH:num(data.personH,0),
    conf:num(data.confidence,1),detected:params.length,
    total:params.length,handCurl:data.handCurl};
  hqBeforeTrack=track;
  window.__mocap.bakeTrack(track,
    "HQ result JSON · "+(name||"GVHMR/WiLoR external GPU pass"));
  syncHqReview();
  $("hqReport").textContent="Đã nạp kết quả HQ: "+params.length+
    " frame @"+fps+"fps từ "+(name||"JSON")+
    ". Đây là kết quả do HQ pass ngoài trả về; trang chỉ retarget, "+
    "foot-lock/floor và review.";
  log("HQ result JSON đã bake: "+params.length+" frame","i");
  return track;
}
function cleanHqTrack(){
  var track=S.mocapTrack;
  if(!track){
    $("hqReport").textContent="Chưa có track để foot-lock/floor. "+
      "Trích MediaPipe live, nạp mẫu võ thuật hoặc kết quả HQ trước.";
    return null;
  }
  if(!window.__v2lab||!window.__v2lab.qaFix){
    $("hqReport").textContent="MoCap QA chưa sẵn sàng để sửa track.";
    return null;
  }
  hqBeforeTrack=track;
  var before=window.__v2lab.qaMetrics(track);
  var fixed=window.__v2lab.qaFix(track,"balanced","auto");
  var after=window.__v2lab.qaMetrics(fixed);
  window.__mocap.bakeTrack(fixed,
    (track.source||"MoCap")+" · HQ foot-lock + floor");
  syncHqReview();
  $("hqReport").textContent="Foot-lock + floor xong: điểm QA "+
    before.score+" → "+after.score+"/100 · xuyên sàn "+
    before.penFrames+" → "+after.penFrames+
    " frame · trượt chân TB "+before.skateMean.toFixed(2)+" → "+
    after.skateMean.toFixed(2)+" m/s.";
  log("HQ foot-lock/floor: QA "+before.score+" → "+after.score,"i");
  return fixed;
}

/* ================= bindings / code synthesis ================= */
var prevDartCode=dartCode,prevProjectJSON=projectJSON;
dartCode=function(){return flutterCode()};
projectJSON=function(){
  var obj={};
  try{obj=JSON.parse(prevProjectJSON())}catch(e){}
  obj.cmu={dataset:"codepawl/cmu-mocap-glb",clips:2426,
    frames:2276379,hoursAt60Fps:10.5,joints:31,groups:6,
    tier:$("cmuTier")?$("cmuTier").value:"mobile",
    selected:selectedCmu?selectedCmu.id:null,
    loadedIndex:cmuCatalog.length};
  obj.flutter={viewer:$("flutterViewer")?$("flutterViewer").value:"controller",
    format:$("flutterFormat")?$("flutterFormat").value:"glb",
    animation:(selectedFlutterAnimation()||{}).name||S.clip,
    loopCount:+($("flutterLoop")?$("flutterLoop").value:0)};
  obj.hqMocap={browserLivePass:"MediaPipe",
    hqPass:"GVHMR/WiLoR external GPU",settings:hqSettings()};
  return JSON.stringify(obj,null,2);
};
function bindChange(id,fn){
  var el=$(id);if(el)el.addEventListener("change",function(){
    fn(el.value);updateCode()});
}
function bindClick(id,fn){
  var el=$(id);if(el)el.addEventListener("click",fn);
}
function bindToggleGithub(id,fn){
  var el=$(id);if(!el)return;
  el.addEventListener("click",function(){
    var on=el.getAttribute("aria-pressed")!=="true";
    el.setAttribute("aria-pressed",on?"true":"false");
    if(fn)fn(on);
    refreshFlutter(false);updateCode();
  });
}
function syncCmuTier(){
  var tier=$("cmuTier").value;
  if(!CMU_TIERS[tier]){tier="mobile";$("cmuTier").value=tier}
  $("cmuTierInfo").textContent=CMU_TIERS[tier].info;
}
bindChange("cmuTier",function(){syncCmuTier();
  if(selectedCmu)selectCmu(selectedCmu,false)});
["cmuQuality","cmuStyle","cmuMovement"].forEach(function(id){
  bindChange(id,function(){renderCmu()})});
if($("cmuSearch"))$("cmuSearch").addEventListener("input",renderCmu);
if($("cmuResults"))$("cmuResults").addEventListener("click",function(e){
  var card=e.target.closest?e.target.closest("[data-cmu-id]"):null;
  if(!card)return;
  var entry=cmuCatalog.find(function(x){
    return x.id===card.dataset.cmuId});
  if(entry)selectCmu(entry,true);
});
[["cmuTargetSpeed",function(v){return v.toFixed(1)+" m/s"}],
 ["cmuLegScale",function(v){return v.toFixed(2)+"×"}]
].forEach(function(pair){
  var el=$(pair[0]);if(!el)return;
  el.addEventListener("input",function(){
    el.nextElementSibling.textContent=pair[1](parseFloat(el.value));
    renderCmuPhase();
  });
});
bindClick("btnCmuPreview",function(){
  if(selectedCmu)previewCmu(selectedCmu,true)});
bindClick("btnCmuRetarget",function(){
  if(selectedCmu)retargetCmu(selectedCmu)});
bindClick("btnCmuPhase",function(){
  if(selectedCmu)applyCmuPhase(selectedCmu)});
bindClick("btnCmuReport",function(){
  if(!selectedCmu)return;
  download("v2fun_cmu_report.json",JSON.stringify({
    dataset:{clips:2426,frames:2276379,hoursAt60Fps:10.5,
      joints:31,groups:6},
    tier:$("cmuTier").value,entry:{
      id:selectedCmu.id,name:selectedCmu.name,
      style:selectedCmu.style,movement:selectedCmu.movement,
      group:selectedCmu.group,source:selectedCmu.source,
      retarget_ok:selectedCmu.retarget_ok,
      retarget_issue:selectedCmu.retarget_issue||""},
    metrics:selectedCmuMetrics,
    issues:cmuIssues(selectedCmu,selectedCmuMetrics),
    phase:phaseFor(selectedCmu,selectedCmuMetrics)
  },null,2),"application/json");
});
bindClick("btnCmuTierOpt",function(){
  var tier=$("cmuTier").value;
  var map={objects:["keep","4096","30"],
    mobile:["mobile","512","30"],
    engine:["balanced","1024","30"],
    skeleton:["tiny","256","15"]};
  var cfg=map[tier]||map.mobile;
  if($("optPreset")){
    $("optPreset").value=cfg[0];
    $("optPreset").dispatchEvent(new Event("change",{bubbles:true}));
  }
  if($("optTexMax"))$("optTexMax").value=cfg[1];
  if($("optFps"))$("optFps").value=cfg[2];
  log("CMU tier "+tier+" đã áp vào Smart Optimizer: texture ≤"+
    cfg[1]+"px · "+cfg[2]+"fps","i");
  goTo("optimizePanel");
});
if($("cmuIndexFile"))$("cmuIndexFile").addEventListener("change",
  async function(){
    var f=this.files[0];this.value="";if(!f)return;
    try{
      var added=importCmuIndexText(await f.text(),f.name);
      $("cmuReport").textContent="Đã nạp index "+f.name+": thêm "+
        added+" mục. Tổng index trong trang: "+
        cmuCatalog.length.toLocaleString("vi-VN")+
        " mục. Tìm/lọc PASS-FAIL ở phía trên.";
    }catch(e){
      $("cmuReport").textContent="Nạp index CMU lỗi: "+e.message;
      log("CMU index lỗi: "+e.message,"e");
    }
  });
if($("cmuBvhFile"))$("cmuBvhFile").addEventListener("change",
  async function(){
    var f=this.files[0];this.value="";if(!f)return;
    try{importCmuBvhText(await f.text(),f.name)}
    catch(e){
      $("cmuReport").textContent="BVH probe lỗi: "+e.message;
      log("CMU BVH lỗi: "+e.message,"e");
    }
  });

["flutterViewer","flutterFormat","flutterAnimation","flutterLoop"]
.forEach(function(id){
  bindChange(id,function(){refreshFlutter(false)})});
bindToggleGithub("tglFlutterAutoplay");
bindToggleGithub("tglFlutterGesture");
bindToggleGithub("tglFlutterAr",function(on){
  if(on&&$("flutterViewer").value!=="three"){
    $("flutterViewer").value="three";
    log("AR dùng three_d_viewer · đã chuyển viewer","i");
  }
});
bindClick("btnFlutterList",renderFlutterList);
bindClick("btnFlutterPlay",playFlutterPreview);
bindClick("btnFlutterPause",function(){
  S.playing=false;$("btnPlay").textContent="▶ Play";
  log("Flutter pauseAnimation()","i")});
bindClick("btnFlutterRotate",function(){
  S.spin=true;
  var t=$("tglSpin");
  if(t){t.classList.add("on");t.setAttribute("aria-pressed","true")}
  log("Flutter startRotation()","i")});
bindClick("btnFlutterStopRotate",function(){
  S.spin=false;
  var t=$("tglSpin");
  if(t){t.classList.remove("on");t.setAttribute("aria-pressed","false")}
  log("Flutter stopRotation()","i")});
bindClick("btnFlutterCopy",function(){
  var txt=flutterCode();
  if(navigator.clipboard)
    navigator.clipboard.writeText(txt).then(function(){
      log("Đã copy Flutter Dart","i")});
  else log("Trình duyệt không cho copy tự động","w");
});
bindClick("btnFlutterDownload",function(){
  download("v2fun_flutter_3d.dart",flutterCode())});

["hqEngine","hqCameraLayout","hqHands","hqTrajectory","hqZoom","hqTarget"]
.forEach(function(id){
  bindChange(id,function(){drawHqReview()})});
bindClick("btnHqReview",syncHqReview);
bindClick("btnHqManifest",function(){
  download("v2fun_hq_mocap_manifest.json",
    JSON.stringify(hqManifest(),null,2),"application/json");
  log("Đã xuất manifest HQ cho GPU pass GVHMR/WiLoR","i");
});
bindClick("btnHqClean",cleanHqTrack);
if($("hqResultFile"))$("hqResultFile").addEventListener("change",
  async function(){
    var f=this.files[0];this.value="";if(!f)return;
    try{
      importHqData(JSON.parse(await f.text()),f.name);
    }catch(e){
      $("hqReport").textContent="Nạp kết quả HQ lỗi: "+e.message;
      log("HQ result lỗi: "+e.message,"e");
    }
  });

/* documentation cards */
var mods=$("mods");
if(mods){
  [["🏃","CMU Motion Library","2.426 clip · 2.276.379 frame · 10,5 giờ @60fps, khung CMU 31 khớp, tier objects/mobile/engine/skeleton, lọc PASS/FAIL và bvh_probe trước retarget.",["CMU 31","Phase Match"]],
   ["🦋","Flutter3DController","GLB/GLTF/OBJ/FBX, playAnimation, getAvailableAnimations, startRotation, gesture interceptor; three_d_viewer cho AR + scrub.",["Flutter","AR"]],
   ["🎥","HQ Video MoCap","MediaPipe live trong trình duyệt; GVHMR → SMPL-X + WiLoR tay 15 khớp là GPU pass ngoài, review 2×2 và zoom tay/chân.",["GVHMR","WiLoR"]]]
  .forEach(function(card){
    var div=document.createElement("div");div.className="mod";
    div.innerHTML='<div class="ic">'+card[0]+"</div><h3>"+
      esc(card[1])+"</h3><p>"+esc(card[2])+'</p><div class="tags">'+
      card[3].map(function(t){return "<span>"+esc(t)+"</span>"}).join("")+
      "</div>";
    mods.appendChild(div);
  });
}

/* boot */
syncCmuTier();
renderCmu();
if(cmuCatalog.length){
  var walk=cmuCatalog.find(function(e){return e.id==="preview-walk"});
  if(walk)selectCmu(walk,false);
}
refreshFlutter(true);
renderFlutterList();
updateCode();
var lastGithubSig="";
setInterval(function(){
  var sig=(model()?model().name+"|"+model().animations.length:"")+
    "|"+S.clip+"|"+(selectedCmu?selectedCmu.id:"");
  if(sig!==lastGithubSig){
    lastGithubSig=sig;
    refreshFlutter(false);
  }
},1000);
window.__v2github={
  catalog:function(){return cmuCatalog},
  selectedCmu:function(){return selectedCmu},
  metrics:function(){return selectedCmuMetrics},
  measureEntry:measureEntry,cmuIssues:cmuIssues,phaseFor:phaseFor,
  selectCmu:selectCmu,previewCmu:previewCmu,retargetCmu:retargetCmu,
  applyCmuPhase:applyCmuPhase,phaseLockEntry:phaseLockEntry,
  importCmuIndexText:importCmuIndexText,
  parseBVH:parseBVH,importCmuBvhText:importCmuBvhText,
  availableAnimations:availableAnimations,flutterCode:flutterCode,
  renderFlutterList:renderFlutterList,hqManifest:hqManifest,
  importHqData:importHqData,syncHqReview:syncHqReview,
  cleanHqTrack:cleanHqTrack};
/* Preload the 144-frame martial proof (angle table + compare frame)
   without hijacking the default Run viewport. */
setTimeout(function(){
  if(S.mocapTrack||!window.__v2lab||!window.__v2lab.syncCompare)return;
  var prevClip=S.clip,prevDur=S.dur,prevT=S.t,prevPlaying=S.playing;
  var prevYaw=S.yaw,prevPitch=S.pitch;
  window.__v2lab.syncCompare(true);
  window.__v2lab.seekCompare(28,false);
  syncHqReview();
  if(window.__v2lab.stopCompareMirror)
    window.__v2lab.stopCompareMirror();
  S.clip=prevClip;S.dur=prevDur;S.t=prevT;S.playing=prevPlaying;
  S.yaw=prevYaw;S.pitch=prevPitch;
  var scrubEl=$("scrub");if(scrubEl)scrubEl.max=S.dur;
  var bp=$("btnPlay");
  if(bp)bp.textContent=S.playing?"⏸ Pause":"▶ Play";
  document.querySelectorAll("#clips .clip").forEach(function(b){
    b.classList.toggle("on",b.dataset.clip===S.clip)});
  $("clipBadge").textContent="CLIP: "+(CLIP_LABEL[S.clip]||S.clip);
  syncTransport();
},1600);
log("CMU Library · Flutter3DController · HQ Video MoCap sẵn sàng","i");
})();
