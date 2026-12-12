
/* ===== Rig & Animation Lab · MoCap QA · Smart Size Optimizer =====
   Pose layers hook into poseAt() so viewport, BVH and GLB/FBX export
   all bake the same result. Optimizer rebuilds GLB (texture recompress,
   attribute quantization, keyframe reduction) and post-processes FBX
   (weld/prune + zlib array compression), then re-imports to verify. */
(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function lerp(a,b,t){return a+(b-a)*t}
function fmtMB(n){return (n/1048576).toFixed(2)+" MB"}
function fmtKB(n){return n>=1048576?fmtMB(n):Math.round(n/102.4)/10+" KB"}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){
  return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function model(){return window.__v2model?window.__v2model.get():null}
var ANG_KEYS=["legL","legR","kneeL","kneeR","armL","armR","elbL","elbR",
  "wristL","wristR","ankleL","ankleR",
  "lean","twist","headPitch","headYaw","armOut","armOutL","armOutR",
  "legOutL","legOutR"];
var ALL_KEYS=ANG_KEYS.concat(["bob","swayX","rootY","rootZ","crouch","rootYaw"]);
var LIMITS={legL:[-1.35,2.3],legR:[-1.35,2.3],kneeL:[0,2.45],kneeR:[0,2.45],
  armL:[-2.6,3.05],armR:[-2.6,3.05],elbL:[0,2.6],elbR:[0,2.6],
  wristL:[-1.2,1.2],wristR:[-1.2,1.2],
  ankleL:[-0.7,1.6],ankleR:[-0.7,1.6],
  lean:[-0.65,1.1],twist:[-0.95,0.95],headPitch:[-0.75,0.95],
  headYaw:[-1.1,1.1],armOut:[-0.25,2.75],armOutL:[-0.25,2.75],
  armOutR:[-0.25,2.75],legOutL:[-0.4,1.75],legOutR:[-0.4,1.75]};

/* ================= Rig & Animation Lab ================= */
var LAB={ikTarget:"off",footIk:"off",ikBlend:0.75,pole:0.35,
  blendMode:"off",clipB:"run",blendW:0.5,layer:"off",layerW:0.45,
  rootMode:"inplace",rootSpeed:1.6,secondary:0,armClear:0,
  limits:true,breath:false};
var labBusy=false;
var IK_TARGETS={
  guard:{swing:0.95,out:0.38,reach:0.55},
  punch:{swing:1.5,out:0.12,reach:0.97},
  raise:{swing:2.85,out:0.35,reach:0.92},
  hip:{swing:-0.15,out:0.78,reach:0.45},
  spread:{swing:0,out:1.52,reach:0.98}};
var LAYER_KEYS={
  idle:["bob","lean","armL","armR","armOutL","armOutR"],
  combat:["armL","armR","elbL","elbR","twist","lean"],
  dance:["bob","swayX","lean","twist","armOutL","armOutR"],
  hit:["lean","twist","headPitch","armL","armR","elbL","elbR"]};
var NEUTRAL={legL:0,legR:0,kneeL:0.1,kneeR:0.1,armL:0,armR:0,elbL:0.3,
  elbR:0.3,wristL:0,wristR:0,ankleL:0,ankleR:0,lean:0.03,twist:0,headPitch:0,headYaw:0,armOut:0.2,
  armOutL:0.2,armOutR:0.2,legOutL:0,legOutR:0,bob:0,swayX:0,rootY:0,
  rootZ:0,crouch:0,rootYaw:0};
function rawParams(clip,t){
  var J=poseAt(clip,t);return J._params}
function blendParams(a,b,w){
  var out={};
  ALL_KEYS.forEach(function(k){
    var av=(a[k]===undefined?NEUTRAL[k]:a[k])||0;
    var bv=(b[k]===undefined?NEUTRAL[k]:b[k])||0;
    out[k]=lerp(av,bv,w)});
  return out}
function solveElbow(reach){
  var T=TEMPLATES[S.template]||TEMPLATES.hero;
  var u=0.31*T.limb,f=0.29*T.limb;
  var d=clamp(reach,0.05,0.995)*(u+f);
  var c=clamp((u*u+f*f-d*d)/(2*u*f),-1,1);
  return Math.PI-Math.acos(c)}
function footIkLeg(P,side){
  var T=TEMPLATES[S.template]||TEMPLATES.hero;
  var thigh=0.45*T.limb,shin=0.44*T.limb;
  var swing=P["leg"+side]||0,knee=P["knee"+side]||0;
  var pelvisY=(thigh+shin)*0.96+(P.bob||0)+(P.rootY||0);
  var hipY=pelvisY-0.03;
  var ankleY=hipY-thigh*Math.cos(swing)-shin*Math.cos(swing-knee);
  if(LAB.footIk==="plant"&&ankleY>0.16)return;
  var target=0.0;
  if(ankleY>=target-0.005&&LAB.footIk==="plant")return;
  var c=clamp((hipY-target-thigh*Math.cos(swing))/shin,-1,1);
  var a=Math.acos(c);
  var cand=[swing+a,swing-a].filter(function(k){return k>=-0.05});
  if(!cand.length)return;
  cand.sort(function(x,y){
    return Math.abs(x-knee)-Math.abs(y-knee)});
  P["knee"+side]=lerp(knee,clamp(cand[0],0,2.45),LAB.ikBlend);
}
function rigLabApply(P,clip,t){
  if(labBusy)return P;
  var active=LAB.blendMode!=="off"||LAB.layer!=="off"||
    LAB.ikTarget!=="off"||LAB.footIk!=="off"||LAB.secondary>0||
    LAB.armClear>0||LAB.breath||LAB.rootMode!=="inplace";
  if(P.armOutL===undefined)P.armOutL=P.armOut;
  if(P.armOutR===undefined)P.armOutR=P.armOut;
  if(!active&&!LAB.limits)return P;
  labBusy=true;
  try{
    /* 1 · blend tree / crossfade */
    if(LAB.blendMode==="two"&&LAB.clipB!==clip){
      P=blendParams(P,rawParams(LAB.clipB,t),LAB.blendW);
    }else if(LAB.blendMode==="tree"){
      var w=LAB.blendW;
      if(w<0.5)P=blendParams(rawParams("idle",t),
        rawParams("walk",t),w*2);
      else P=blendParams(rawParams("walk",t),
        rawParams("run",t),(w-0.5)*2);
    }
    if(P.armOutL===undefined)P.armOutL=P.armOut;
    if(P.armOutR===undefined)P.armOutR=P.armOut;
    /* 2 · additive layer */
    if(LAB.layer!=="off"&&LAYER_KEYS[LAB.layer]){
      var lp=rawParams(LAB.layer,t);
      LAYER_KEYS[LAB.layer].forEach(function(k){
        var lv=(lp[k]===undefined?NEUTRAL[k]:lp[k])||0;
        P[k]=(P[k]||0)+(lv-(NEUTRAL[k]||0))*LAB.layerW});
    }
    /* 3 · secondary motion from root acceleration (deterministic) */
    if(LAB.secondary>0){
      var dt=1/30;
      var b0=rawParams(clip,Math.max(0,t-dt)).bob||0;
      var b1=rawParams(clip,t).bob||0;
      var b2=rawParams(clip,t+dt).bob||0;
      var acc=(b2-2*b1+b0)/(dt*dt);
      var lag=clamp(-acc*0.0035,-0.22,0.22)*LAB.secondary;
      P.lean=(P.lean||0)+lag;
      P.headPitch=(P.headPitch||0)-lag*0.55;
      P.armOutL+=clamp(acc*0.0016,-0.14,0.14)*LAB.secondary;
      P.armOutR+=clamp(acc*0.0016,-0.14,0.14)*LAB.secondary;
      P.twist=(P.twist||0)+lag*0.35;
    }
    if(LAB.breath){
      var br=Math.sin(t*Math.PI*2/3.6);
      P.lean=(P.lean||0)+br*0.012;
      P.bob=(P.bob||0)+br*0.004;
      P.armOutL+=br*0.01;P.armOutR+=br*0.01;
    }
    /* 4 · two-bone arm IK */
    if(LAB.ikTarget!=="off"&&IK_TARGETS[LAB.ikTarget]){
      var tg=IK_TARGETS[LAB.ikTarget];
      var elb=solveElbow(tg.reach);
      var out=tg.out+LAB.pole*0.22*Math.sin(elb);
      ["L","R"].forEach(function(side){
        P["arm"+side]=lerp(P["arm"+side]||0,tg.swing,LAB.ikBlend);
        P["elb"+side]=lerp(P["elb"+side]||0,elb,LAB.ikBlend);
        P["armOut"+side]=lerp(P["armOut"+side]||0,out,LAB.ikBlend);
      });
    }
    /* 5 · corrective: arms clear of torso */
    if(LAB.armClear>0){
      ["L","R"].forEach(function(side){
        var need=(0.14+LAB.armClear)*
          Math.max(0,Math.cos(P["arm"+side]||0));
        if(P["armOut"+side]<need)P["armOut"+side]=need;
      });
    }
    /* 6 · foot IK / plant */
    if(LAB.footIk!=="off"){footIkLeg(P,"L");footIkLeg(P,"R")}
    /* 7 · root motion mode */
    if(LAB.rootMode==="lock"){P.swayX=0;P.rootZ=0}
    else if(LAB.rootMode==="travel"){
      var range=2.4;
      P.rootZ=((t*LAB.rootSpeed)%range)-range/2;
    }
    /* 8 · anatomical joint limits */
    if(LAB.limits){
      Object.keys(LIMITS).forEach(function(k){
        if(P[k]!==undefined)
          P[k]=clamp(P[k],LIMITS[k][0],LIMITS[k][1])});
    }
    P.armOut=((P.armOutL||0)+(P.armOutR||0))/2;
  }catch(e){/* never break the render loop from a lab layer */}
  labBusy=false;
  return P;
}
window.__rigLabApply=rigLabApply;
function labSummary(){
  var parts=[];
  if(LAB.blendMode==="tree")parts.push("blend tree Idle→Walk→Run "+
    Math.round(LAB.blendW*100)+"%");
  else if(LAB.blendMode==="two")parts.push("blend "+S.clip+" ↔ "+
    LAB.clipB+" "+Math.round(LAB.blendW*100)+"%");
  if(LAB.layer!=="off")parts.push("layer "+LAB.layer+" "+
    Math.round(LAB.layerW*100)+"%");
  if(LAB.ikTarget!=="off")parts.push("IK tay "+LAB.ikTarget+" "+
    Math.round(LAB.ikBlend*100)+"%");
  if(LAB.footIk!=="off")parts.push("IK chân "+LAB.footIk);
  if(LAB.secondary>0)parts.push("secondary "+
    Math.round(LAB.secondary*100)+"%");
  if(LAB.armClear>0)parts.push("đẩy tay khỏi thân "+
    Math.round(LAB.armClear*57.3)+"°");
  if(LAB.breath)parts.push("thở/vi chuyển động");
  if(LAB.rootMode!=="inplace")parts.push("root "+LAB.rootMode+
    (LAB.rootMode==="travel"?" "+LAB.rootSpeed.toFixed(1)+" m/s (wrap ±1,2 m)":""));
  if(LAB.limits)parts.push("giới hạn khớp");
  return parts.length?("Lab đang bật: "+parts.join(" · ")+
    ". Export GLB/FBX/BVH sẽ bake đúng các lớp này."):
    "Lab đang tắt mọi lớp phụ — clip gốc phát nguyên trạng.";
}
function syncLabStatus(){
  var el=$("labStatus");if(el)el.textContent=labSummary()}

/* ---------- graph editor ---------- */
function drawGraph(){
  var cv=$("graphCv");if(!cv)return;
  var key=$("labGraphKey").value;
  var dur=Math.max(0.5,S.dur||6),n=140,vals=[];
  var isAnim=/^anim\d+$/.test(S.clip);
  for(var i=0;i<=n;i++){
    var t=dur*i/n;
    var p=poseAt(S.clip,t)._params;
    vals.push(p[key]||0);
  }
  var isMeter=(key==="rootY"||key==="bob");
  var disp=vals.map(function(v){return isMeter?v:v*180/Math.PI});
  var mn=Math.min.apply(null,disp),mx=Math.max.apply(null,disp);
  if(mx-mn<1e-6){mx+=0.5;mn-=0.5}
  var x=cv.getContext("2d"),W=cv.width,H=cv.height;
  x.clearRect(0,0,W,H);
  x.strokeStyle="rgba(60,100,160,.35)";x.lineWidth=1;
  for(var g=0;g<=4;g++){
    var gy=18+(H-40)*g/4;
    x.beginPath();x.moveTo(44,gy);x.lineTo(W-12,gy);x.stroke();
    var gv=mx-(mx-mn)*g/4;
    x.fillStyle="#5f7699";x.font="20px JetBrains Mono,monospace";
    x.fillText(gv.toFixed(isMeter?2:0),2,gy+6);
  }
  if(mn<0&&mx>0){
    var zy=18+(H-40)*(mx/(mx-mn));
    x.strokeStyle="rgba(255,93,108,.55)";
    x.beginPath();x.moveTo(44,zy);x.lineTo(W-12,zy);x.stroke();
  }
  x.strokeStyle="#35e0d4";x.lineWidth=3;x.beginPath();
  disp.forEach(function(v,i){
    var px=44+(W-56)*i/n;
    var py=18+(H-40)*(mx-v)/(mx-mn);
    i?x.lineTo(px,py):x.moveTo(px,py)});
  x.stroke();
  var pu=clamp((S.t||0)/dur,0,1);
  x.strokeStyle="#ff9a3d";x.lineWidth=2;
  x.beginPath();x.moveTo(44+(W-56)*pu,10);
  x.lineTo(44+(W-56)*pu,H-14);x.stroke();
  var unit=isMeter?" m":"°";
  $("graphInfo").textContent=
    (CLIP_LABEL[S.clip]||S.clip)+" · "+key+": min "+
    mn.toFixed(isMeter?3:1)+unit+" · max "+mx.toFixed(isMeter?3:1)+unit+
    " · biên độ "+(mx-mn).toFixed(isMeter?3:1)+unit+" · "+dur.toFixed(2)+
    "s"+(isAnim?" · (clip import: đường cong procedural tham chiếu)":"");
}

/* ---------- rig deep analysis ---------- */
var lastRigReport=null;
function jointPos(m,role){
  var i=m.map[role];if(i===undefined)return null;
  var w=m.restWorld[i];return [w[12],w[13],w[14]]}
function dist3(a,b){
  return (!a||!b)?null:Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])}
function analyzeRig(m){
  var warnings=[],lines=[];
  var missing=MC.CORE.filter(function(r){
    return m.map[r[0]]===undefined}).map(function(r){return r[0]});
  lines.push(m.name+" · "+m.format+" · "+fmtMB(m.byteLength)+
    " · "+m.nodes.length+" node · "+m.jointCount+" khớp skin");
  lines.push("Map Mixamo: "+m.mappedCount+"/21 khớp lõi"+
    (missing.length?" · THIẾU: "+missing.join(", "):" · đủ 21/21")+
    " · ngón tay "+m.fingerCount+" xương");
  if(missing.indexOf("neck")>=0)
    warnings.push("Thiếu Neck riêng: góc cổ gộp vào Head khi retarget");
  if(missing.length>2)
    warnings.push("Thiếu "+missing.length+" khớp lõi: retarget sẽ kém chính xác, nên đổi tên xương theo chuẩn Mixamo");
  var hips=jointPos(m,"hips"),head=jointPos(m,"head"),
      chest=jointPos(m,"chest");
  var armLenL=(dist3(jointPos(m,"armL"),jointPos(m,"foreL"))||0)+
    (dist3(jointPos(m,"foreL"),jointPos(m,"handL"))||0);
  var armLenR=(dist3(jointPos(m,"armR"),jointPos(m,"foreR"))||0)+
    (dist3(jointPos(m,"foreR"),jointPos(m,"handR"))||0);
  var legLenL=(dist3(jointPos(m,"upLegL"),jointPos(m,"legL"))||0)+
    (dist3(jointPos(m,"legL"),jointPos(m,"footL"))||0);
  var legLenR=(dist3(jointPos(m,"upLegR"),jointPos(m,"legR"))||0)+
    (dist3(jointPos(m,"legR"),jointPos(m,"footR"))||0);
  function asym(a,b){
    return (a&&b)?Math.abs(a-b)/Math.max(a,b)*100:0}
  lines.push("Chiều cao mesh "+m.bounds.size[1].toFixed(2)+
    " m · hông y="+(hips?hips[1].toFixed(2):"?")+
    " · đầu y="+(head?head[1].toFixed(2):"?")+
    " · khớp vai Arm cách nhau "+(dist3(jointPos(m,"armL"),
      jointPos(m,"armR"))||0).toFixed(2)+" m");
  lines.push("Tay trái/phải "+armLenL.toFixed(2)+"/"+armLenR.toFixed(2)+
    " m (lệch "+asym(armLenL,armLenR).toFixed(1)+"%) · chân "+
    legLenL.toFixed(2)+"/"+legLenR.toFixed(2)+" m (lệch "+
    asym(legLenL,legLenR).toFixed(1)+"%)");
  if(asym(armLenL,armLenR)>4||asym(legLenL,legLenR)>4)
    warnings.push("Chi trái/phải lệch >4%: clip đối xứng sẽ trông lệch, kiểm tra lại vị trí khớp");
  /* rest arm pose classification */
  var shL=jointPos(m,"armL"),elL=jointPos(m,"foreL");
  var armAngle=null,poseKind="không rõ";
  if(shL&&elL){
    var v=[elL[0]-shL[0],elL[1]-shL[1],elL[2]-shL[2]];
    var l=Math.hypot(v[0],v[1],v[2])||1;
    armAngle=Math.acos(clamp(-v[1]/l,-1,1))*180/Math.PI;
    poseKind=armAngle>72?"T-pose":(armAngle>28?"A-pose":"tay xuôi (I-pose)");
  }
  lines.push("Tư thế nghỉ tay: "+poseKind+
    (armAngle!==null?" ("+armAngle.toFixed(0)+"° so với phương thẳng xuống)":"")+
    " · engine tự bù khi retarget");
  if(poseKind.indexOf("I-pose")===0)
    warnings.push("Tay nghỉ xuôi sát thân: retarget clip giơ tay dễ xuyên thân, bật Đẩy tay khỏi thân trong Lab");
  /* rest leg splay (Boss1 binds thighs 14deg out): engine compensates
     the excess in retarget, keeping a natural ~7deg stance so the
     armored legs neither splay nor glue together */
  if(MC.legAlign){
    var la=MC.legAlign(m),rd=180/Math.PI;
    lines.push("Tư thế nghỉ chân: đùi dạng "+
      (la.L.thighOut*rd).toFixed(1)+"/"+(la.R.thighOut*rd).toFixed(1)+
      "° · cẳng "+(la.L.shinOut*rd).toFixed(1)+"/"+
      (la.R.shinOut*rd).toFixed(1)+"° · mũi chân xoay ra "+
      ((la.L.toeYaw+0.10)*rd).toFixed(1)+"/"+
      ((la.R.toeYaw+0.10)*rd).toFixed(1)+
      "° (T/P) · engine bù phần dạng thừa, giữ stance tự nhiên "+
      ((la.L.stanceOut||0)*rd).toFixed(1)+"° khi retarget");
    if(Math.max(la.L.thighOut,la.R.thighOut)>0.12)
      warnings.push("Chân tư thế nghỉ dạng ra 2 bên "+
        (Math.max(la.L.thighOut,la.R.thighOut)*rd).toFixed(1)+
        "°: đã bù phần thừa trong retarget (stance ~"+
        ((la.L.stanceOut||0)*rd).toFixed(1)+
        "°, không căn về 0° vì chân giáp dày sẽ dính liền), file gốc vẫn dạng nếu mở thẳng trong Blender/Mixamo");
  }
  /* weights distribution */
  var hist=[0,0,0,0,0],small=0,totalInf=0;
  for(var i=0;i<m.vertexCount;i++){
    var c=0;
    for(var k=0;k<4;k++){
      var w=m.weights[i*4+k];
      if(w>0.001){c++;totalInf++}
      if(w>0&&w<0.01)small++;
    }
    hist[c]++;
  }
  lines.push("Weights: trung bình "+
    (totalInf/Math.max(1,m.vertexCount)).toFixed(2)+
    " influence/đỉnh · 4 influence: "+
    Math.round(hist[4]/Math.max(1,m.vertexCount)*100)+
    "% đỉnh · weight nhỏ <1%: "+small+
    " · sai số tổng "+m.weightMaxErr.toExponential(1)+
    " · 0-weight "+m.zeroWeightVerts);
  if(hist[4]/Math.max(1,m.vertexCount)>0.6)
    warnings.push("Hơn 60% đỉnh dùng 4 influence: mobile yếu nên tỉa weight ở panel Tối ưu");
  if(m.zeroWeightVerts>0)
    warnings.push(m.zeroWeightVerts+" đỉnh không có weight: sẽ đứng yên khi animation chạy");
  if(m.extraBones.length){
    lines.push("Xương phụ: "+m.extraBones.join(", "));
    warnings.push("Có xương phụ (váy/tóc/đuôi): clip procedural không lái các xương này, cần secondary physics/cloth ở engine đích");
  }
  if(m.fingerCount>0)
    lines.push("Ngón tay: "+m.fingerCount+
      " xương — clip procedural/mocap Pose 33 không có dữ liệu ngón, ngón giữ tư thế nghỉ của file");
  lines.push("Texture: "+m.textureCount+" · material "+
    m.materialCount+" · animation có sẵn "+m.animations.length+
    (m.animations.length?" ("+m.animations.map(function(a){
      return a.name}).join(", ")+")":""));
  if(warnings.length){
    lines.push("CẢNH BÁO:");
    warnings.forEach(function(w){lines.push("• "+w)});
  }else lines.push("Không phát hiện cảnh báo rig nghiêm trọng.");
  var data={model:m.name,format:m.format,bytes:m.byteLength,
    nodes:m.nodes.length,joints:m.jointCount,mapped:m.mappedCount,
    missing:missing,fingers:m.fingerCount,extraBones:m.extraBones,
    height:m.bounds.size[1],armLen:[armLenL,armLenR],
    legLen:[legLenL,legLenR],restArmAngleDeg:armAngle,poseKind:poseKind,
    weightHist:hist,smallWeights:small,warnings:warnings,
    map:{}};
  MC.CORE.forEach(function(r){
    data.map[r[0]]=m.map[r[0]]!==undefined?
      m.nodes[m.map[r[0]]].name:null});
  return {lines:lines,data:data,warnings:warnings};
}
function renderRigAnalysis(){
  var m=model();
  if(!m){$("rigReport").textContent=
    "Chưa có model — import GLB/FBX hoặc dùng mẫu Boss1.";return}
  var r=analyzeRig(m);lastRigReport=r.data;
  $("rigReport").textContent=r.lines.join("\n");
  $("boneMapGrid").innerHTML=MC.CORE.map(function(role){
    var name=r.data.map[role[0]];
    return '<span class="'+(name?"":"miss")+'"><b>'+esc(role[0])+
      "</b> "+esc(name||"THIẾU")+"</span>"}).join("");
}

/* ================= MoCap QA: analyze + auto-fix ================= */
var QA_KEYS=["legL","legR","kneeL","kneeR","armL","armR","elbL","elbR",
  "wristL","wristR","ankleL","ankleR","lean","twist"];
function frameJoints(p){
  var P={};
  ALL_KEYS.forEach(function(k){
    P[k]=(p[k]===undefined?NEUTRAL[k]:p[k])||0});
  if(p.armOutL===undefined)P.armOutL=P.armOut;
  if(p.armOutR===undefined)P.armOutR=P.armOut;
  return buildJoints(P);
}
function qaMetrics(track){
  var fr=track.frames,fps=track.fps||24,n=fr.length;
  var deg=180/Math.PI;
  var jitterSum=0,jitterN=0,spikes=0,maxStep=0;
  for(var i=1;i<n;i++){
    var frameSpike=false;
    QA_KEYS.forEach(function(k){
      var d=Math.abs((fr[i][k]||0)-(fr[i-1][k]||0));
      if(d>maxStep)maxStep=d;
      if(d>0.45)frameSpike=true;
      if(i>1){
        jitterSum+=Math.abs((fr[i][k]||0)-2*(fr[i-1][k]||0)+
          (fr[i-2][k]||0))*deg;jitterN++;
      }
    });
    if(frameSpike)spikes++;
  }
  var jitter=jitterN?jitterSum/jitterN:0;
  var minAnkle=1e9,penFrames=0,skateSum=0,skateMax=0,stance=0;
  var armClip=0,limitFrames=0;
  var prevJ=null;
  for(var f=0;f<n;f++){
    var J=frameJoints(fr[f]);
    var aY=Math.min(J.ankleL[1],J.ankleR[1]);
    if(aY<minAnkle)minAnkle=aY;
    if(aY<-0.02)penFrames++;
    if(prevJ){
      [["ankleL"],["ankleR"]].forEach(function(pair){
        var key=pair[0];
        if(J[key][1]<0.09&&(fr[f].rootY||0)<0.05){
          var dx=J[key][0]-prevJ[key][0],
              dz=J[key][2]-prevJ[key][2];
          var sp=Math.hypot(dx,dz)*fps;
          skateSum+=sp;stance++;
          if(sp>skateMax)skateMax=sp;
        }
      });
    }
    prevJ=J;
    var clip=false;
    ["wristL","wristR"].forEach(function(wk){
      var w=J[wk];
      var dChest=Math.hypot(w[0]-J.chest[0],w[1]-J.chest[1],
        w[2]-J.chest[2]);
      var dPelvis=Math.hypot(w[0]-J.pelvis[0],w[1]-J.pelvis[1],
        w[2]-J.pelvis[2]);
      if(Math.min(dChest,dPelvis)<0.2&&
         w[1]>J.pelvis[1]-0.05&&w[1]<J.chest[1]+0.1)clip=true;
    });
    if(clip)armClip++;
    var viol=false;
    Object.keys(LIMITS).forEach(function(k){
      var v=fr[f][k];
      if(v!==undefined&&(v<LIMITS[k][0]-0.02||v>LIMITS[k][1]+0.02))
        viol=true});
    if(viol)limitFrames++;
  }
  var seam=0;
  if(n>1){
    var s=0;
    QA_KEYS.forEach(function(k){
      var d=((fr[n-1][k]||0)-(fr[0][k]||0))*deg;s+=d*d});
    seam=Math.sqrt(s/QA_KEYS.length);
  }
  function rangeOf(k){
    var mn=1e9,mx=-1e9;
    fr.forEach(function(p){
      var v=p[k]||0;if(v<mn)mn=v;if(v>mx)mx=v});
    return mx-mn}
  var dead=ALL_KEYS.filter(function(k){return rangeOf(k)<1e-5});
  var limbRanges={};
  ["armL","armR","legL","legR","elbL","elbR","kneeL","kneeR",
   "wristL","wristR","ankleL","ankleR"].forEach(function(k){
    limbRanges[k]=rangeOf(k)*deg});
  var limbNames={armL:"tay trái",armR:"tay phải",legL:"chân trái",
    legR:"chân phải",elbL:"khuỷu trái",elbR:"khuỷu phải",
    kneeL:"gối trái",kneeR:"gối phải",wristL:"cổ tay trái",
    wristR:"cổ tay phải",ankleL:"cổ chân trái",ankleR:"cổ chân phải"};
  var deadLimbs=Object.keys(limbRanges).filter(function(k){
    return limbRanges[k]<6}).map(function(k){
    return limbNames[k]+" ("+limbRanges[k].toFixed(0)+"°)"});
  var score=100;
  score-=Math.min(30,jitter*2.2);
  score-=Math.min(20,spikes*4);
  score-=Math.min(18,penFrames/Math.max(1,n)*60);
  score-=Math.min(14,(stance?skateSum/stance:0)*7);
  score-=Math.min(12,seam*0.35);
  score-=Math.min(10,armClip/Math.max(1,n)*40);
  score-=Math.min(10,limitFrames/Math.max(1,n)*40);
  if(track.conf&&track.conf<0.6)score-=8;
  if(track.total&&track.detected/track.total<0.8)score-=8;
  return {frames:n,fps:fps,dur:track.dur,
    jitterDeg:jitter,spikes:spikes,maxStepDeg:maxStep*deg,
    minAnkleY:minAnkle,penFrames:penFrames,
    skateMean:stance?skateSum/stance:0,skateMax:skateMax,
    stanceSamples:stance,seamDeg:seam,
    swayRange:rangeOf("swayX"),rootZRange:rangeOf("rootZ"),
    bobRange:rangeOf("bob"),armClipPct:armClip/Math.max(1,n)*100,
    limitPct:limitFrames/Math.max(1,n)*100,
    deadChannels:dead,limbRanges:limbRanges,deadLimbs:deadLimbs,
    conf:track.conf||0,
    detectedRatio:track.total?track.detected/track.total:1,
    score:clamp(Math.round(score),0,100)};
}
function qaIssues(m,track){
  var out=[];
  if(m.jitterDeg>6)out.push({sev:"cao",txt:"Jitter "+m.jitterDeg.toFixed(1)+
    "°/frame²: landmark rung mạnh — sửa bằng One Euro, quay sáng hơn, camera cố định"});
  else if(m.jitterDeg>3)out.push({sev:"vừa",txt:"Jitter "+
    m.jitterDeg.toFixed(1)+"°/frame² hơi cao"});
  if(m.spikes>0)out.push({sev:"cao",txt:m.spikes+
    " frame spike (nhảy góc >26°/frame): mất dấu khớp hoặc người khác chen khung hình"});
  if(m.penFrames>0)out.push({sev:"cao",txt:"Xuyên sàn "+
    m.penFrames+" frame (cổ chân thấp nhất "+
    (m.minAnkleY*100).toFixed(0)+" cm): bù cao hông hoặc khóa sàn"});
  if(m.skateMean>0.55)out.push({sev:"vừa",txt:"Trượt chân trung bình "+
    m.skateMean.toFixed(2)+" m/s khi chạm đất: bật foot-lock, quay góc nghiêng rõ chân"});
  if(m.seamDeg>18)out.push({sev:"vừa",txt:"Lệch vòng lặp "+
    m.seamDeg.toFixed(0)+"°: nối vòng sẽ giật nếu loop trong game"});
  if(m.armClipPct>12)out.push({sev:"vừa",txt:"Tay sát/xuyên thân "+
    m.armClipPct.toFixed(0)+"% frame: góc quay che tay hoặc armOut quá nhỏ"});
  if(m.limitPct>5)out.push({sev:"vừa",txt:"Vượt giới hạn khớp "+
    m.limitPct.toFixed(0)+"% frame: pose ước lượng sai chiều sâu"});
  if(track.conf&&track.conf<0.6)out.push({sev:"cao",txt:"Độ tin cậy landmark chỉ "+
    Math.round(track.conf*100)+"%: quay toàn thân, đủ sáng, tránh ngược sáng"});
  if(m.detectedRatio<0.85)out.push({sev:"cao",txt:"Chỉ thấy người "+
    Math.round(m.detectedRatio*100)+"% frame: người ra khỏi khung hoặc bị che"});
  if(m.deadLimbs&&m.deadLimbs.length)out.push({sev:"vừa",
    txt:"Chi gần như đơ (biên độ <6° cả clip): "+
    m.deadLimbs.join(", ")+
    " — bị che khuất ở góc nghiêng hoặc mất dấu landmark"});
  if(m.deadChannels.length>6)out.push({sev:"thấp",txt:"Kênh đứng yên: "+
    m.deadChannels.join(", ")+" (nửa thân trên/dưới hoặc silhouette dự phòng)"});
  if(!out.length)out.push({sev:"ok",txt:"Không phát hiện nhược điểm đáng kể — clip sẵn sàng export"});
  return out;
}
/* One Euro filter (Casiez et al.) — adaptive low-pass for mocap */
function oneEuroSeries(values,fps,minCutoff,beta){
  var n=values.length,out=new Array(n);
  if(!n)return out;
  function alpha(cutoff){
    var tau=1/(2*Math.PI*cutoff);
    var te=1/fps;
    return 1/(1+tau/te)}
  var xPrev=values[0],dxPrev=0,outPrev=values[0];
  out[0]=values[0];
  var aD=alpha(1.0);
  for(var i=1;i<n;i++){
    var dx=(values[i]-xPrev)*fps;
    var dxHat=aD*dx+(1-aD)*dxPrev;
    var cutoff=minCutoff+beta*Math.abs(dxHat);
    var a=alpha(cutoff);
    var xHat=a*values[i]+(1-a)*outPrev;
    out[i]=xHat;xPrev=values[i];dxPrev=dxHat;outPrev=xHat;
  }
  return out;
}
function qaFix(track,level,loopMode){
  var fps=track.fps||24;
  var frames=track.frames.map(function(p){
    var o={};ALL_KEYS.forEach(function(k){o[k]=p[k]||0});return o});
  var n=frames.length;
  var cfg={light:{spike:0.55,cutoff:2.2,beta:0.04,armClear:0.1},
    balanced:{spike:0.42,cutoff:1.4,beta:0.03,armClear:0.16},
    strong:{spike:0.3,cutoff:0.9,beta:0.02,armClear:0.22}}[level]||
    {spike:0.42,cutoff:1.4,beta:0.03,armClear:0.16};
  /* 1 · despike median-of-3 */
  for(var i=1;i<n-1;i++)QA_KEYS.concat(["armOutL","armOutR"])
    .forEach(function(k){
      var a=frames[i-1][k],b=frames[i][k],c=frames[i+1][k];
      var med=[a,b,c].sort(function(x,y){return x-y})[1];
      if(Math.abs(b-med)>cfg.spike)frames[i][k]=med;
    });
  /* 2 · One Euro smoothing on every channel */
  ALL_KEYS.forEach(function(k){
    var series=frames.map(function(p){return p[k]});
    var smooth=oneEuroSeries(series,fps,cfg.cutoff,cfg.beta);
    frames.forEach(function(p,i){p[k]=smooth[i]});
  });
  /* 3 · joint limits + arm clearance corrective */
  frames.forEach(function(p){
    Object.keys(LIMITS).forEach(function(k){
      if(p[k]!==undefined)p[k]=clamp(p[k],LIMITS[k][0],LIMITS[k][1])});
    ["L","R"].forEach(function(side){
      var need=cfg.armClear*Math.max(0,Math.cos(p["arm"+side]||0));
      var key="armOut"+side;
      if((p[key]||0)<need)p[key]=need;
    });
    p.armOut=((p.armOutL||0)+(p.armOutR||0))/2;
  });
  /* 4 · floor penetration: raise root where ankles sink */
  var lift=new Array(n).fill(0);
  for(var f=0;f<n;f++){
    var J=frameJoints(frames[f]);
    var aY=Math.min(J.ankleL[1],J.ankleR[1]);
    if(aY<-0.01&&(frames[f].rootY||0)<0.06)
      lift[f]=clamp(-aY*0.85,0,0.14);
  }
  for(var f2=0;f2<n;f2++){
    var s=0,w=0;
    for(var o=-2;o<=2;o++){
      var idx=clamp(f2+o,0,n-1),ww=3-Math.abs(o);
      s+=lift[idx]*ww;w+=ww;
    }
    frames[f2].rootY=(frames[f2].rootY||0)+s/w;
  }
  /* 5 · foot-skate damping: stabilize root while a foot is planted */
  for(var f3=1;f3<n;f3++){
    var J3=frameJoints(frames[f3]);
    var planted=Math.min(J3.ankleL[1],J3.ankleR[1])<0.09&&
      (frames[f3].rootY||0)<0.06;
    if(planted){
      frames[f3].swayX=lerp(frames[f3-1].swayX,frames[f3].swayX,0.45);
      frames[f3].rootZ=lerp(frames[f3-1].rootZ,frames[f3].rootZ,0.45);
    }
  }
  /* center lateral drift */
  var meanSway=frames.reduce(function(a,p){return a+(p.swayX||0)},0)/
    Math.max(1,n);
  frames.forEach(function(p){p.swayX=(p.swayX||0)-meanSway});
  /* 6 · loop seam blend: smoothing must never make the seam worse
     than the original track (sample seam was 0.1deg, One Euro alone
     pushed it to 2.4deg), so blend whenever seam grew, and land the
     last frame exactly on the first */
  var before={frames:frames,fps:fps,dur:track.dur};
  var seam=qaMetrics(before).seamDeg;
  var seamOrig=qaMetrics(track).seamDeg;
  var doLoop=loopMode==="always"||
    (loopMode==="auto"&&(seam>14||seam>seamOrig+0.01));
  if(doLoop&&n>fps){
    var blendN=Math.min(n-1,Math.round(fps*0.4));
    for(var b=0;b<blendN;b++){
      var idx2=n-blendN+b,u=(b+1)/blendN;
      ALL_KEYS.forEach(function(k){
        frames[idx2][k]=lerp(frames[idx2][k],frames[0][k],u*u)});
    }
  }
  var out={frames:frames,fps:fps,dur:track.dur,
    detectedView:track.detectedView,facingSign:track.facingSign,
    personH:track.personH,
    conf:track.conf,detected:track.detected,total:track.total,
    handCurl:track.handCurl};
  return out;
}
var lastQa=null,qaUndoTrack=null;
function qaTable(before,after){
  function row(label,b,a,unit,lowerBetter,digits){
    var cls="";
    if(after){
      var better=lowerBetter?a<b-1e-9:a>b+1e-9;
      var worse=lowerBetter?a>b+1e-9:a<b-1e-9;
      cls=better?"good":(worse?"bad":"");
    }
    return "<tr><td>"+esc(label)+'</td><td class="num">'+
      b.toFixed(digits)+unit+"</td>"+
      (after?'<td class="num '+cls+'">'+a.toFixed(digits)+unit+"</td>":"")+
      "</tr>";
  }
  var html='<table class="qatable"><tr><th>Chỉ số</th><th>'+
    (after?"Trước":"Giá trị")+"</th>"+(after?"<th>Sau sửa</th>":"")+"</tr>";
  html+=row("Điểm chất lượng",before.score,after&&after.score,"/100",false,0);
  html+=row("Jitter",before.jitterDeg,after&&after.jitterDeg,"°/f²",true,2);
  html+=row("Frame spike",before.spikes,after&&after.spikes,"",true,0);
  html+=row("Bước góc lớn nhất",before.maxStepDeg,
    after&&after.maxStepDeg,"°",true,1);
  html+=row("Cổ chân thấp nhất",before.minAnkleY*100,
    after&&after.minAnkleY*100," cm",false,1);
  html+=row("Frame xuyên sàn",before.penFrames,
    after&&after.penFrames,"",true,0);
  html+=row("Trượt chân TB",before.skateMean,after&&after.skateMean,
    " m/s",true,2);
  html+=row("Lệch vòng lặp",before.seamDeg,after&&after.seamDeg,"°",true,1);
  html+=row("Tay xuyên thân",before.armClipPct,
    after&&after.armClipPct,"%",true,1);
  html+=row("Vượt giới hạn khớp",before.limitPct,
    after&&after.limitPct,"%",true,1);
  html+="</table>";
  return html;
}
function ensureMocapTrack(){
  if(S.mocapTrack)return S.mocapTrack;
  if(window.__mocap&&window.__mocap.sampleMartialTrack){
    var track=window.__mocap.sampleMartialTrack();
    window.__mocap.bakeTrack(track,
      "Mẫu võ thuật góc nghiêng (nạp tự động cho QA — "+
      "tải video thật để phân tích motion của bạn)");
    return S.mocapTrack;
  }
  return null;
}
function runQaAnalyze(){
  var track=ensureMocapTrack();
  if(!track){$("qaReport").textContent=
    "Chưa có clip mocap và không nạp được mẫu.";return null}
  var m=qaMetrics(track);
  var issues=qaIssues(m,track);
  lastQa={source:track.source,before:m,after:null,issues:issues};
  $("qaTableWrap").innerHTML=qaTable(m,null);
  $("qaReport").textContent=
    "Nguồn: "+(track.source||"clip AI MoCap")+"\n"+
    "Clip "+m.dur.toFixed(2)+"s · "+m.frames+" frame @"+m.fps+
    "fps · điểm chất lượng "+m.score+"/100\n"+
    "Góc quay: "+({side:"nghiêng",front:"chính diện",three:"3/4"}[
      track.detectedView]||track.detectedView||"?")+
    " · hướng mặt: "+(track.facingSign<0?"sang trái":"sang phải")+
    " · biên độ tay T/P "+Math.round(m.limbRanges.armL)+"/"+
    Math.round(m.limbRanges.armR)+"° · chân T/P "+
    Math.round(m.limbRanges.legL)+"/"+
    Math.round(m.limbRanges.legR)+"°\n"+
    issues.map(function(x){
      return "• ["+x.sev+"] "+x.txt}).join("\n")+
    "\nBấm Tự sửa nhược điểm để áp One Euro + despike + foot-lock + khóa sàn.";
  log("MoCap QA: điểm "+m.score+"/100 · jitter "+
    m.jitterDeg.toFixed(1)+"° · spike "+m.spikes,"i");
  return m;
}
function runQaFix(){
  var track=ensureMocapTrack();
  if(!track)return;
  var before=qaMetrics(track);
  var level=$("qaFixLevel").value;
  var fixed=qaFix(track,level,$("qaLoopFix").value);
  var after=qaMetrics(fixed);
  qaUndoTrack=track;
  $("btnQaUndo").disabled=false;
  var issues=qaIssues(after,fixed);
  lastQa={source:track.source,level:level,before:before,after:after,
    issues:issues};
  $("qaTableWrap").innerHTML=qaTable(before,after);
  $("qaReport").textContent=
    "Đã sửa mức "+level+": điểm "+before.score+" → "+after.score+
    "/100 · jitter "+before.jitterDeg.toFixed(1)+" → "+
    after.jitterDeg.toFixed(1)+"° · spike "+before.spikes+" → "+
    after.spikes+" · xuyên sàn "+before.penFrames+" → "+
    after.penFrames+" frame · lệch vòng "+before.seamDeg.toFixed(0)+
    "° → "+after.seamDeg.toFixed(0)+"°.\n"+
    issues.map(function(x){
      return "• ["+x.sev+"] "+x.txt}).join("\n")+
    "\nClip đã sửa đang phát trên nhân vật — xuất GLB/FBX/BVH để dùng. Hoàn tác để quay lại bản gốc.";
  window.__mocap.bakeTrack(fixed,
    (track.source||"MoCap")+" · đã sửa QA ("+level+")");
  log("MoCap QA fix: "+before.score+" → "+after.score+"/100","i");
  blog("MoCap đã sửa nhược điểm: điểm "+after.score+"/100");
}
function qaSelfTest(){
  var rows=[];
  function add(ok,name,detail){
    rows.push({st:ok?"pass":"fail",name:name,detail:detail})}
  var mocap=window.__mocap;
  if(!mocap){add(false,"Engine mocap","không tìm thấy module mocap");
    renderQaTests(rows);return}
  /* 1 · sample classification */
  var sample=mocap.sampleMartialTrack();
  var an=mocap.analyzeTrack(sample);
  add(an.kicks>=1&&an.maxRootY>0.1,
    "Phân loại mẫu võ thuật",
    an.label+" · đá "+an.kicks+" · đấm "+an.punches+
    " · nhảy "+Math.round(an.maxRootY*100)+" cm");
  /* 2 · landmark conversion sanity */
  function lm(x,y,z,v){return {x:x,y:y,z:z||0,visibility:v===undefined?0.95:v}}
  var stand=[];
  for(var i=0;i<33;i++)stand.push(lm(0.5,0.5));
  stand[0]=lm(0.5,0.12);stand[7]=lm(0.46,0.13);stand[8]=lm(0.54,0.13);
  stand[11]=lm(0.42,0.24);stand[12]=lm(0.58,0.24);
  stand[13]=lm(0.4,0.42);stand[14]=lm(0.6,0.42);
  stand[15]=lm(0.39,0.58);stand[16]=lm(0.61,0.58);
  stand[23]=lm(0.45,0.52);stand[24]=lm(0.55,0.52);
  stand[25]=lm(0.45,0.72);stand[26]=lm(0.55,0.72);
  stand[27]=lm(0.45,0.92);stand[28]=lm(0.55,0.92);
  stand[31]=lm(0.45,0.95);stand[32]=lm(0.55,0.95);
  var conv=mocap.landmarksToParams(stand,16/9,"front");
  add(!!conv&&Math.abs(conv.params.legL)<0.35&&
      Math.abs(conv.params.legR)<0.35&&conv.conf>0.8,
    "Landmark đứng yên → góc khớp",
    conv?("legL "+conv.params.legL.toFixed(2)+" rad · legR "+
      conv.params.legR.toFixed(2)+" · conf "+
      Math.round(conv.conf*100)+"%"):"không chuyển đổi được");
  /* 3 · processFrames fills missing + detects view */
  var raw=[];
  for(var r=0;r<48;r++){
    if(r===20||r===21)raw.push(null);
    else raw.push({params:Object.assign({},conv.params),
      conf:0.9,root:conv.root});
  }
  var processed=mocap.processFrames(raw,
    {fps:24,view:"front",smooth:0.4,despike:true,floorLock:true,
     footLock:true});
  add(!!processed&&processed.frames.length===48&&
      processed.detected===46,
    "processFrames lấp frame mất dấu",
    processed?("48 frame · thấy người "+processed.detected+
      "/48 · góc "+processed.detectedView):"lỗi");
  /* 4 · inject defects then auto-fix */
  var broken={frames:sample.frames.map(function(p){
      var o={};ALL_KEYS.forEach(function(k){o[k]=p[k]||0});return o}),
    fps:sample.fps,dur:sample.dur,detectedView:"side",
    personH:0.86,conf:0.9,detected:sample.frames.length,
    total:sample.frames.length};
  var seed=7;
  function rnd(){seed=(seed*1103515245+12345)%2147483648;
    return seed/2147483648-0.5}
  broken.frames.forEach(function(p,i){
    QA_KEYS.forEach(function(k){p[k]+=rnd()*0.09});
    if(i>60&&i<84)p.bob-=0.09;
    if(i>=broken.frames.length-6)p.lean+=0.32;
  });
  [30,75,110].forEach(function(idx){
    if(broken.frames[idx])broken.frames[idx].armR+=0.85});
  var mBefore=qaMetrics(broken);
  var fixed=qaFix(broken,"strong","always");
  var mAfter=qaMetrics(fixed);
  add(mAfter.jitterDeg<mBefore.jitterDeg*0.65,
    "Sửa jitter bằng One Euro",
    mBefore.jitterDeg.toFixed(1)+"° → "+mAfter.jitterDeg.toFixed(1)+"°/frame²");
  add(mAfter.spikes<mBefore.spikes,
    "Khử spike góc khớp",
    mBefore.spikes+" → "+mAfter.spikes+" frame spike");
  add(mAfter.penFrames<=mBefore.penFrames,
    "Khóa sàn chống xuyên",
    mBefore.penFrames+" → "+mAfter.penFrames+
    " frame xuyên · cổ chân thấp nhất "+
    (mAfter.minAnkleY*100).toFixed(0)+" cm");
  add(mAfter.seamDeg<mBefore.seamDeg,
    "Nối vòng lặp",
    mBefore.seamDeg.toFixed(0)+"° → "+mAfter.seamDeg.toFixed(0)+"°");
  add(mAfter.score>mBefore.score,
    "Điểm chất lượng sau sửa",
    mBefore.score+" → "+mAfter.score+"/100");
  renderQaTests(rows);
  var passed=rows.filter(function(r){return r.st==="pass"}).length;
  log("MoCap self-test: "+passed+"/"+rows.length+" PASS",
    passed===rows.length?"i":"w");
  return rows;
}
function renderQaTests(rows){
  $("qaTestList").innerHTML=rows.map(function(r){
    return '<div class="testrow"><span class="st '+r.st+'">'+
      (r.st==="pass"?"✓ PASS":"✗ FAIL")+'</span><div><b>'+
      esc(r.name)+'</b><span class="dt">'+esc(r.detail)+
      "</span></div></div>"}).join("");
}

/* ================= Smart Size Optimizer ================= */
function simplifyIndices(times,vals,tol,isQuat){
  var n=times.length;
  if(n<=2||tol<=0)return vals.map(function(_,i){return i});
  var keep=new Array(n).fill(false);
  keep[0]=keep[n-1]=true;
  var stack=[[0,n-1]];
  function errAt(i,a,b){
    var span=times[b]-times[a]||1;
    var u=(times[i]-times[a])/span;
    if(isQuat){
      var qa=vals[a],qb=vals[b],qi=vals[i];
      var dot=qa[0]*qb[0]+qa[1]*qb[1]+qa[2]*qb[2]+qa[3]*qb[3];
      var s=dot<0?-1:1;
      var q=[0,0,0,0],l=0;
      for(var c=0;c<4;c++){
        q[c]=qa[c]+(s*qb[c]-qa[c])*u;l+=q[c]*q[c]}
      l=Math.sqrt(l)||1;
      var d=Math.abs((q[0]*qi[0]+q[1]*qi[1]+q[2]*qi[2]+
        q[3]*qi[3])/l);
      return 2*Math.acos(clamp(d,0,1));
    }
    var sum=0;
    for(var c2=0;c2<vals[i].length;c2++){
      var interp=vals[a][c2]+(vals[b][c2]-vals[a][c2])*u;
      var dd=vals[i][c2]-interp;sum+=dd*dd;
    }
    return Math.sqrt(sum);
  }
  while(stack.length){
    var seg=stack.pop(),a=seg[0],b=seg[1];
    if(b-a<2)continue;
    var maxErr=0,maxIdx=-1;
    for(var i=a+1;i<b;i++){
      var e=errAt(i,a,b);
      if(e>maxErr){maxErr=e;maxIdx=i}
    }
    if(maxIdx>0&&maxErr>tol){
      keep[maxIdx]=true;
      stack.push([a,maxIdx]);stack.push([maxIdx,b]);
    }
  }
  var out=[];
  keep.forEach(function(k,i){if(k)out.push(i)});
  return out;
}
function reduceSampled(sampled,tol){
  var keysBefore=0,keysAfter=0;
  var tracks=sampled.tracks.map(function(tr){
    keysBefore+=tr.rotations.length+
      (tr.moves?tr.translations.length:0);
    var rotIdx=simplifyIndices(sampled.times,tr.rotations,tol,true);
    var transIdx=tr.moves?simplifyIndices(sampled.times,
      tr.translations,Math.max(0.0008,tol*0.35),false):[];
    keysAfter+=rotIdx.length+transIdx.length;
    return {node:tr.node,moves:tr.moves,
      rotTimes:rotIdx.map(function(i){return sampled.times[i]}),
      rotations:rotIdx.map(function(i){return tr.rotations[i]}),
      transTimes:transIdx.map(function(i){return sampled.times[i]}),
      translations:transIdx.map(function(i){
        return tr.translations[i]})};
  });
  return {tracks:tracks,keysBefore:keysBefore,keysAfter:keysAfter,
    frames:sampled.frames};
}
function quantNormals(normals){
  var out=new Int8Array(normals.length);
  for(var i=0;i<normals.length;i++)
    out[i]=Math.round(clamp(normals[i],-1,1)*127);
  return out;
}
function quantUV(uvs){
  for(var i=0;i<uvs.length;i++)
    if(uvs[i]<-0.002||uvs[i]>1.002)return null;
  var out=new Uint16Array(uvs.length);
  for(var j=0;j<uvs.length;j++)
    out[j]=Math.round(clamp(uvs[j],0,1)*65535);
  return out;
}
function quantWeights(weights){
  var out=new Uint8Array(weights.length);
  for(var i=0;i<weights.length;i+=4){
    var sum=0,maxK=0;
    for(var k=0;k<4;k++){
      out[i+k]=Math.round(clamp(weights[i+k],0,1)*255);
      sum+=out[i+k];
      if(weights[i+k]>weights[i+maxK])maxK=k;
    }
    out[i+maxK]=clamp(out[i+maxK]+(255-sum),0,255);
  }
  return out;
}
function pruneAndWeld(m,weightTol,maxInf){
  weightTol=weightTol===undefined?0.008:weightTol;
  maxInf=maxInf||4;
  var n=m.vertexCount;
  var joints=new Uint16Array(n*4),weights=new Float32Array(n*4);
  var pruned=0;
  for(var i=0;i<n;i++){
    var slots=[];
    for(var k=0;k<4;k++){
      var w=m.weights[i*4+k];
      if(w>=weightTol)slots.push([m.joints[i*4+k],w]);
      else if(w>0)pruned++;
    }
    slots.sort(function(a,b){return b[1]-a[1]});
    slots=slots.slice(0,maxInf);
    if(!slots.length)slots=[[m.joints[i*4],1]];
    var sum=slots.reduce(function(a,s){return a+s[1]},0)||1;
    slots.forEach(function(s,k){
      joints[i*4+k]=s[0];weights[i*4+k]=s[1]/sum});
  }
  var map={},remap=new Uint32Array(n);
  var pos=[],nor=[],uv=[],jnt=[],wgt=[];
  for(var v=0;v<n;v++){
    var key=[m.positions[v*3],m.positions[v*3+1],m.positions[v*3+2],
      m.normals[v*3],m.normals[v*3+1],m.normals[v*3+2],
      m.uvs[v*2],m.uvs[v*2+1],
      joints[v*4],joints[v*4+1],joints[v*4+2],joints[v*4+3],
      weights[v*4],weights[v*4+1],weights[v*4+2],weights[v*4+3]
    ].join(",");
    var idx=map[key];
    if(idx===undefined){
      idx=pos.length/3;map[key]=idx;
      pos.push(m.positions[v*3],m.positions[v*3+1],m.positions[v*3+2]);
      nor.push(m.normals[v*3],m.normals[v*3+1],m.normals[v*3+2]);
      uv.push(m.uvs[v*2],m.uvs[v*2+1]);
      for(var k2=0;k2<4;k2++){
        jnt.push(joints[v*4+k2]);wgt.push(weights[v*4+k2])}
    }
    remap[v]=idx;
  }
  var idxOut=[];
  var degenerate=0;
  for(var t=0;t<m.indices.length;t+=3){
    var a=remap[m.indices[t]],b=remap[m.indices[t+1]],
        c=remap[m.indices[t+2]];
    if(a===b||b===c||a===c){degenerate++;continue}
    idxOut.push(a,b,c);
  }
  return {positions:new Float32Array(pos),
    normals:new Float32Array(nor),uvs:new Float32Array(uv),
    joints:new Uint16Array(jnt),weights:new Float32Array(wgt),
    indices:new Uint32Array(idxOut),vertexCount:pos.length/3,
    triCount:idxOut.length/3,
    stats:{vertsBefore:n,vertsAfter:pos.length/3,
      prunedWeights:pruned,degenerateRemoved:degenerate}};
}
function modelGeo(m){
  return {positions:m.positions,normals:m.normals,uvs:m.uvs,
    joints:m.joints,weights:m.weights,indices:m.indices,
    vertexCount:m.vertexCount,triCount:m.triCount,
    stats:{vertsBefore:m.vertexCount,vertsAfter:m.vertexCount,
      prunedWeights:0,degenerateRemoved:0}};
}
function pad4(n){return (4-(n%4))%4}
function buildGLBBytes(json,bin){
  var jsonBytes=new TextEncoder().encode(JSON.stringify(json));
  var jsonPad=pad4(jsonBytes.length),binPad=pad4(bin.length);
  var total=12+8+jsonBytes.length+jsonPad+8+bin.length+binPad;
  var out=new Uint8Array(total),dv=new DataView(out.buffer);
  dv.setUint32(0,0x46546C67,true);dv.setUint32(4,2,true);
  dv.setUint32(8,total,true);
  dv.setUint32(12,jsonBytes.length+jsonPad,true);
  dv.setUint32(16,0x4E4F534A,true);
  out.set(jsonBytes,20);
  for(var i=0;i<jsonPad;i++)out[20+jsonBytes.length+i]=0x20;
  var bo=20+jsonBytes.length+jsonPad;
  dv.setUint32(bo,bin.length+binPad,true);
  dv.setUint32(bo+4,0x004E4942,true);
  out.set(bin,bo+8);
  return out;
}
function typedBytes(typed){
  return new Uint8Array(typed.buffer,typed.byteOffset,
    typed.byteLength).slice()}
function appendAnimation(json,reduced,clipName,opts,addAccessor){
  var samplers=[],channels=[];
  reduced.tracks.forEach(function(tr){
    var timeAcc=addAccessor(new Float32Array(tr.rotTimes),
      "SCALAR",5126,false,
      [[tr.rotTimes[0]||0],[tr.rotTimes[tr.rotTimes.length-1]||0]]);
    var rotAcc;
    if(opts.quantize){
      var q=new Int16Array(tr.rotations.length*4);
      tr.rotations.forEach(function(quat,i){
        for(var c=0;c<4;c++)
          q[i*4+c]=Math.round(clamp(quat[c],-1,1)*32767)});
      rotAcc=addAccessor(q,"VEC4",5122,true,null);
    }else{
      var rf=new Float32Array(tr.rotations.length*4);
      tr.rotations.forEach(function(quat,i){rf.set(quat,i*4)});
      rotAcc=addAccessor(rf,"VEC4",5126,false,null);
    }
    samplers.push({input:timeAcc,output:rotAcc,
      interpolation:"LINEAR"});
    channels.push({sampler:samplers.length-1,
      target:{node:tr.node,path:"rotation"}});
    if(tr.moves&&tr.translations.length){
      var ttAcc=addAccessor(new Float32Array(tr.transTimes),
        "SCALAR",5126,false,
        [[tr.transTimes[0]||0],
         [tr.transTimes[tr.transTimes.length-1]||0]]);
      var tf=new Float32Array(tr.translations.length*3);
      tr.translations.forEach(function(v,i){tf.set(v,i*3)});
      var tAcc=addAccessor(tf,"VEC3",5126,false,null);
      samplers.push({input:ttAcc,output:tAcc,
        interpolation:"LINEAR"});
      channels.push({sampler:samplers.length-1,
        target:{node:tr.node,path:"translation"}});
    }
  });
  json.animations=json.animations||[];
  json.animations.push({name:clipName,samplers:samplers,
    channels:channels});
}
function imageRoles(json){
  var roles={};
  (json.materials||[]).forEach(function(mat){
    var pbr=mat.pbrMetallicRoughness||{};
    function mark(tex,role){
      if(tex&&json.textures&&json.textures[tex.index]){
        var src=json.textures[tex.index].source;
        if(src!==undefined&&!roles[src])roles[src]=role;
      }
    }
    mark(pbr.baseColorTexture,"base");
    mark(pbr.metallicRoughnessTexture,"mr");
    mark(mat.normalTexture,"normal");
    mark(mat.emissiveTexture,"emissive");
    mark(mat.occlusionTexture,"occlusion");
  });
  return roles;
}
async function buildOptimizedGLB(m,poseFn,dur,clipName,opts,recompress){
  var sampled=MC.sampleTracks(m,poseFn,dur,opts.fps);
  var reduced=reduceSampled(sampled,opts.keyTol);
  var stats={keysBefore:reduced.keysBefore,
    keysAfter:reduced.keysAfter,frames:reduced.frames,
    texBefore:0,texAfter:0,texNotes:[],vertsBefore:m.vertexCount,
    vertsAfter:m.vertexCount,prunedWeights:0,mode:""};
  if(m.srcGLB&&m.srcGLB.json&&m.srcGLB.bin){
    stats.mode="rebuild GLB gốc (giữ mesh/skin/material)";
    var json=JSON.parse(JSON.stringify(m.srcGLB.json));
    var bin=m.srcGLB.bin;
    json.bufferViews=json.bufferViews||[];
    json.accessors=json.accessors||[];
    var pending=[]; /* {bytes,target,apply(viewIdx)} */
    var replacedAccessors={},replacedImages={};
    function queueData(bytes,target,apply){
      pending.push({bytes:bytes,target:target,apply:apply})}
    function addAccessor(typed,type,comp,normalized,minMax){
      var acc={bufferView:-1,componentType:comp,
        count:typed.length/({SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[type]),
        type:type};
      if(normalized)acc.normalized=true;
      if(minMax){acc.min=minMax[0];acc.max=minMax[1]}
      json.accessors.push(acc);
      var idx=json.accessors.length-1;
      queueData(typedBytes(typed),null,function(viewIdx){
        json.accessors[idx].bufferView=viewIdx});
      return idx;
    }
    /* texture recompression */
    var roles=imageRoles(json);
    var images=json.images||[];
    for(var ii=0;ii<images.length;ii++){
      var img=images[ii];
      if(img.bufferView===undefined)continue;
      var bv=json.bufferViews[img.bufferView];
      if(!bv)continue;
      var orig=bin.subarray(bv.byteOffset||0,
        (bv.byteOffset||0)+bv.byteLength);
      stats.texBefore+=orig.length;
      var role=roles[ii]||"other";
      var rec=null;
      if(opts.texMax>0&&recompress){
        try{rec=await recompress(orig.slice(),
          img.mimeType||"image/png",role,opts,m.alphaMode)}
        catch(e){rec=null}
      }
      if(rec&&rec.bytes&&rec.bytes.length<orig.length){
        replacedImages[ii]=true;
        stats.texAfter+=rec.bytes.length;
        stats.texNotes.push(role+" "+fmtKB(orig.length)+" → "+
          fmtKB(rec.bytes.length)+(rec.width?" ("+rec.width+"×"+
          rec.height+")":""));
        (function(imgRef,recRef){
          imgRef.mimeType=recRef.mime;
          queueData(recRef.bytes,null,function(viewIdx){
            imgRef.bufferView=viewIdx});
        })(img,rec);
      }else{
        stats.texAfter+=orig.length;
        stats.texNotes.push(role+" giữ nguyên "+fmtKB(orig.length));
      }
    }
    /* geometry weld/quantize when single primitive matches model */
    var prim=null,singlePrim=false;
    if(json.meshes&&json.meshes.length===1&&
       json.meshes[0].primitives.length===1){
      prim=json.meshes[0].primitives[0];
      var posAcc=json.accessors[prim.attributes.POSITION];
      var ext=(json.extensionsUsed||[]).join(",");
      singlePrim=posAcc&&posAcc.count===m.vertexCount&&
        ext.indexOf("KHR_draco")<0&&
        posAcc.min&&Math.abs(posAcc.min[1]-m.bounds.min[1])<0.001&&
        Math.abs(posAcc.max[1]-m.bounds.max[1])<0.001;
    }
    if(singlePrim&&(opts.weld||opts.quantize)){
      var geo=opts.weld?pruneAndWeld(m):modelGeo(m);
      stats.vertsAfter=geo.vertexCount;
      stats.prunedWeights=geo.stats.prunedWeights;
      function replaceAttr(name,typed,type,comp,normalized,minMax,target){
        var accIdx=prim.attributes[name];
        if(accIdx===undefined)return;
        replacedAccessors[accIdx]=true;
        var acc=json.accessors[accIdx];
        acc.componentType=comp;
        acc.count=typed.length/({SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[type]);
        acc.type=type;
        if(normalized)acc.normalized=true;
        else delete acc.normalized;
        delete acc.byteOffset;delete acc.sparse;
        if(minMax){acc.min=minMax[0];acc.max=minMax[1]}
        else{delete acc.min;delete acc.max}
        queueData(typedBytes(typed),target,function(viewIdx){
          acc.bufferView=viewIdx});
      }
      if(opts.weld){
        var mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
        for(var vi=0;vi<geo.positions.length;vi+=3)
          for(var a=0;a<3;a++){
            var vv=geo.positions[vi+a];
            if(vv<mn[a])mn[a]=vv;if(vv>mx[a])mx[a]=vv;
          }
        replaceAttr("POSITION",geo.positions,"VEC3",5126,false,
          [mn,mx],34962);
        var idxTyped=geo.vertexCount>65535?geo.indices:
          new Uint16Array(geo.indices);
        if(prim.indices!==undefined){
          replacedAccessors[prim.indices]=true;
          var iAcc=json.accessors[prim.indices];
          iAcc.componentType=geo.vertexCount>65535?5125:5123;
          iAcc.count=geo.indices.length;iAcc.type="SCALAR";
          delete iAcc.byteOffset;delete iAcc.sparse;
          delete iAcc.min;delete iAcc.max;delete iAcc.normalized;
          queueData(typedBytes(idxTyped),34963,function(viewIdx){
            iAcc.bufferView=viewIdx});
        }
        var jTyped=m.jointCount>255?geo.joints:
          new Uint8Array(geo.joints);
        replaceAttr("JOINTS_0",jTyped,"VEC4",
          m.jointCount>255?5123:5121,false,null,34962);
      }
      if(opts.quantize){
        replaceAttr("NORMAL",quantNormals(geo.normals),"VEC3",
          5120,true,null,34962);
        var quv=quantUV(geo.uvs);
        if(quv)replaceAttr("TEXCOORD_0",quv,"VEC2",5123,true,
          null,34962);
        replaceAttr("WEIGHTS_0",quantWeights(geo.weights),"VEC4",
          5121,true,null,34962);
      }else if(opts.weld){
        replaceAttr("NORMAL",geo.normals,"VEC3",5126,false,null,34962);
        replaceAttr("TEXCOORD_0",geo.uvs,"VEC2",5126,false,null,34962);
        replaceAttr("WEIGHTS_0",geo.weights,"VEC4",5126,false,
          null,34962);
      }
    }
    if(opts.dropAnim)delete json.animations;
    appendAnimation(json,reduced,clipName,opts,addAccessor);
    /* rebuild binary keeping only referenced original views */
    var referenced={};
    json.accessors.forEach(function(acc,ai){
      if(replacedAccessors[ai])return;
      if(acc.bufferView!==undefined&&acc.bufferView>=0)
        referenced[acc.bufferView]=true;
    });
    (json.images||[]).forEach(function(img2,ii2){
      if(replacedImages[ii2])return;
      if(img2.bufferView!==undefined)
        referenced[img2.bufferView]=true;
    });
    var chunks=[],offset=0,newViews=[],remap={};
    function pushChunk(bytes,target){
      var pad=pad4(offset);
      if(pad){chunks.push(new Uint8Array(pad));offset+=pad}
      var view={buffer:0,byteOffset:offset,byteLength:bytes.length};
      if(target)view.target=target;
      newViews.push(view);
      chunks.push(bytes);offset+=bytes.length;
      return newViews.length-1;
    }
    json.bufferViews.forEach(function(view,vi){
      if(!referenced[vi])return;
      var data=bin.subarray(view.byteOffset||0,
        (view.byteOffset||0)+view.byteLength);
      var nv=pushChunk(data.slice(),view.target);
      if(view.byteStride)newViews[nv].byteStride=view.byteStride;
      remap[vi]=nv;
    });
    json.accessors.forEach(function(acc,ai){
      if(replacedAccessors[ai]||acc.bufferView<0)return;
      acc.bufferView=remap[acc.bufferView];
    });
    (json.images||[]).forEach(function(img3,ii3){
      if(replacedImages[ii3])return;
      if(img3.bufferView!==undefined)
        img3.bufferView=remap[img3.bufferView];
    });
    pending.forEach(function(p){
      var viewIdx=pushChunk(p.bytes,p.target);
      p.apply(viewIdx);
    });
    json.bufferViews=newViews;
    json.buffers=[{byteLength:offset}];
    json.asset=json.asset||{version:"2.0"};
    json.asset.generator="V2FUN Engine v2027 Smart Optimizer";
    var binOut=new Uint8Array(offset),pos2=0;
    chunks.forEach(function(c){binOut.set(c,pos2);pos2+=c.length});
    return {bytes:buildGLBBytes(json,binOut),stats:stats};
  }
  /* generic path (FBX import / no source GLB) */
  stats.mode="dựng lại GLB từ mesh/skin đã nạp";
  var geo2=opts.weld?pruneAndWeld(m):modelGeo(m);
  stats.vertsAfter=geo2.vertexCount;
  stats.prunedWeights=geo2.stats.prunedWeights;
  var chunks2=[],offset2=0,views2=[],accessors2=[];
  function addData2(bytes,target){
    var pad=pad4(offset2);
    if(pad){chunks2.push(new Uint8Array(pad));offset2+=pad}
    var view={buffer:0,byteOffset:offset2,byteLength:bytes.length};
    if(target)view.target=target;
    views2.push(view);chunks2.push(bytes);offset2+=bytes.length;
    return views2.length-1;
  }
  function addAccessor2(typed,type,comp,normalized,minMax,target){
    var view=addData2(typedBytes(typed),target);
    var acc={bufferView:view,componentType:comp,
      count:typed.length/({SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[type]),
      type:type};
    if(normalized)acc.normalized=true;
    if(minMax){acc.min=minMax[0];acc.max=minMax[1]}
    accessors2.push(acc);return accessors2.length-1;
  }
  var mn2=[1e9,1e9,1e9],mx2=[-1e9,-1e9,-1e9];
  for(var v2=0;v2<geo2.positions.length;v2+=3)
    for(var a2=0;a2<3;a2++){
      var val=geo2.positions[v2+a2];
      if(val<mn2[a2])mn2[a2]=val;if(val>mx2[a2])mx2[a2]=val;
    }
  var posAcc2=addAccessor2(geo2.positions,"VEC3",5126,false,
    [mn2,mx2],34962);
  var norAcc2=opts.quantize?
    addAccessor2(quantNormals(geo2.normals),"VEC3",5120,true,null,34962):
    addAccessor2(geo2.normals,"VEC3",5126,false,null,34962);
  var quv2=opts.quantize?quantUV(geo2.uvs):null;
  var uvAcc2=quv2?
    addAccessor2(quv2,"VEC2",5123,true,null,34962):
    addAccessor2(geo2.uvs,"VEC2",5126,false,null,34962);
  var jTyped2=m.jointCount>255?geo2.joints:new Uint8Array(geo2.joints);
  var jntAcc2=addAccessor2(jTyped2,"VEC4",m.jointCount>255?5123:5121,
    false,null,34962);
  var wgtAcc2=opts.quantize?
    addAccessor2(quantWeights(geo2.weights),"VEC4",5121,true,null,34962):
    addAccessor2(geo2.weights,"VEC4",5126,false,null,34962);
  var idxTyped2=geo2.vertexCount>65535?geo2.indices:
    new Uint16Array(geo2.indices);
  var idxAcc2=addAccessor2(idxTyped2,"SCALAR",
    geo2.vertexCount>65535?5125:5123,false,null,34963);
  var ibmFlat=new Float32Array(m.jointCount*16);
  m.ibm.forEach(function(mm,j){ibmFlat.set(mm,j*16)});
  var ibmAcc2=addAccessor2(ibmFlat,"MAT4",5126,false,null);
  var material={name:"Material_0",doubleSided:!!m.doubleSided,
    pbrMetallicRoughness:{baseColorFactor:m.baseColor,
      metallicFactor:0,roughnessFactor:0.85}};
  if(m.alphaMode&&m.alphaMode!=="OPAQUE")
    material.alphaMode=m.alphaMode;
  var images2=[],textures2=[];
  if(m.texture&&m.texture.bytes&&m.texture.bytes.length){
    stats.texBefore=m.texture.bytes.length;
    var rec2=null;
    if(opts.texMax>0&&recompress){
      try{rec2=await recompress(m.texture.bytes.slice(),
        m.texture.mime||"image/png","base",opts,m.alphaMode)}
      catch(e){rec2=null}
    }
    var texBytes=(rec2&&rec2.bytes.length<m.texture.bytes.length)?
      rec2.bytes:m.texture.bytes;
    var texMime=(rec2&&rec2.bytes.length<m.texture.bytes.length)?
      rec2.mime:(m.texture.mime||"image/png");
    stats.texAfter=texBytes.length;
    stats.texNotes.push("base "+fmtKB(stats.texBefore)+" → "+
      fmtKB(stats.texAfter));
    var imgView=addData2(texBytes.slice());
    images2.push({bufferView:imgView,mimeType:texMime,name:"BaseColor"});
    textures2.push({source:0,sampler:0});
    material.pbrMetallicRoughness.baseColorTexture={index:0};
  }
  var nodes=m.nodes.map(function(n,i){
    var node={name:n.name,translation:n.t,rotation:n.q,scale:n.s};
    if(n.children.length)node.children=n.children.slice();
    if(i===m.meshNodeIndex){node.mesh=0;if(m.hasSkin)node.skin=0}
    return node});
  var roots=m.roots.slice();
  if(m.meshNodeIndex<0){
    nodes.push({name:m.meshName||"Mesh",mesh:0,
      skin:m.hasSkin?0:undefined});
    roots.push(nodes.length-1);
  }
  var json2={asset:{version:"2.0",
      generator:"V2FUN Engine v2027 Smart Optimizer"},
    scene:0,scenes:[{name:"Scene",nodes:roots}],nodes:nodes,
    meshes:[{name:m.meshName||"Mesh",primitives:[{
      attributes:{POSITION:posAcc2,NORMAL:norAcc2,
        TEXCOORD_0:uvAcc2,JOINTS_0:jntAcc2,WEIGHTS_0:wgtAcc2},
      indices:idxAcc2,material:0}]}],
    materials:[material],
    skins:m.hasSkin?[{name:"Skin",joints:m.jointNodes.slice(),
      inverseBindMatrices:ibmAcc2,
      skeleton:m.jointNodes.length?m.jointNodes[0]:undefined}]:undefined,
    buffers:[{byteLength:0}],bufferViews:views2,accessors:accessors2};
  if(images2.length){
    json2.images=images2;json2.textures=textures2;
    json2.samplers=[{magFilter:9729,minFilter:9987,
      wrapS:10497,wrapT:10497}];
  }
  appendAnimation(json2,reduced,clipName,opts,
    function(typed,type,comp,normalized,minMax){
      return addAccessor2(typed,type,comp,normalized,minMax)});
  json2.buffers[0].byteLength=offset2;
  var bin2=new Uint8Array(offset2),p3=0;
  chunks2.forEach(function(c){bin2.set(c,p3);p3+=c.length});
  return {bytes:buildGLBBytes(json2,bin2),stats:stats};
}
/* ---------- FBX array compression + curve reduction ---------- */
async function streamTransform(bytes,stream){
  var out=await new Response(
    new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
  return new Uint8Array(out);
}
async function deflateBytes(bytes){
  if(typeof CompressionStream==="undefined")return null;
  try{return await streamTransform(bytes,
    new CompressionStream("deflate"))}catch(e){return null}
}
async function inflateBytes(bytes){
  if(typeof DecompressionStream==="undefined")
    throw new Error("Trình duyệt không hỗ trợ giải nén zlib");
  return streamTransform(bytes,new DecompressionStream("deflate"));
}
async function parseFBXTree(bytes){
  var dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  var header=new TextDecoder().decode(bytes.subarray(0,21));
  if(header.indexOf("Kaydara FBX Binary")!==0)
    throw new Error("Không phải FBX binary");
  var version=dv.getUint32(23,true);
  if(version>=7500)throw new Error("FBX 7.5 chưa hỗ trợ nén lại");
  async function readNode(off){
    var end=dv.getUint32(off,true);
    if(end===0)return null;
    var numProps=dv.getUint32(off+4,true);
    var nameLen=dv.getUint8(off+12);
    var name=new TextDecoder().decode(
      bytes.subarray(off+13,off+13+nameLen));
    var p=off+13+nameLen,props=[];
    for(var i=0;i<numProps;i++){
      var type=String.fromCharCode(dv.getUint8(p));p++;
      if(type==="S"||type==="R"){
        var len=dv.getUint32(p,true);p+=4;
        var raw=bytes.subarray(p,p+len);p+=len;
        props.push({t:type,v:type==="S"?
          new TextDecoder().decode(raw):raw.slice()});
      }else if(type==="I"){props.push({t:type,v:dv.getInt32(p,true)});p+=4}
      else if(type==="Y"){props.push({t:type,v:dv.getInt16(p,true)});p+=2}
      else if(type==="C"){props.push({t:type,v:dv.getUint8(p)});p+=1}
      else if(type==="L"){
        props.push({t:type,v:Number(dv.getBigInt64(p,true))});p+=8}
      else if(type==="D"){props.push({t:type,v:dv.getFloat64(p,true)});p+=8}
      else if(type==="F"){props.push({t:type,v:dv.getFloat32(p,true)});p+=4}
      else if("fdilb".indexOf(type)>=0){
        var aLen=dv.getUint32(p,true),enc=dv.getUint32(p+4,true),
            cLen=dv.getUint32(p+8,true);p+=12;
        var rawArr=bytes.subarray(p,p+cLen);p+=cLen;
        var data=enc===1?await inflateBytes(rawArr.slice()):rawArr;
        var ddv=new DataView(data.buffer,data.byteOffset,
          data.byteLength);
        var arr;
        if(type==="f"){arr=new Float32Array(aLen);
          for(var j=0;j<aLen;j++)arr[j]=ddv.getFloat32(j*4,true)}
        else if(type==="d"){arr=new Float64Array(aLen);
          for(var j2=0;j2<aLen;j2++)arr[j2]=ddv.getFloat64(j2*8,true)}
        else if(type==="i"){arr=new Int32Array(aLen);
          for(var j3=0;j3<aLen;j3++)arr[j3]=ddv.getInt32(j3*4,true)}
        else if(type==="l"){arr=new Float64Array(aLen);
          for(var j4=0;j4<aLen;j4++)
            arr[j4]=Number(ddv.getBigInt64(j4*8,true))}
        else{arr=new Uint8Array(data.subarray(0,aLen))}
        props.push({t:type,v:arr});
      }else throw new Error("FBX prop type lạ: "+type);
    }
    var children=[];
    while(p<end-13){
      var child=await readNode(p);
      if(!child)break;
      children.push(child.node);p=child.end;
    }
    return {node:{name:name,props:props,children:children},end:end};
  }
  var roots=[],off=27;
  while(off+13<=bytes.length){
    var r=await readNode(off);
    if(!r)break;
    roots.push(r.node);off=r.end;
  }
  return {version:version,roots:roots};
}
function fbxArrayRawBytes(pr){
  var arr=pr.v;
  var itemSize=(pr.t==="d"||pr.t==="l")?8:
    (pr.t==="b"?1:4);
  var out=new Uint8Array(arr.length*itemSize);
  var dv=new DataView(out.buffer);
  for(var i=0;i<arr.length;i++){
    if(pr.t==="f")dv.setFloat32(i*4,arr[i],true);
    else if(pr.t==="d")dv.setFloat64(i*8,arr[i],true);
    else if(pr.t==="i")dv.setInt32(i*4,arr[i],true);
    else if(pr.t==="l")
      dv.setBigInt64(i*8,BigInt(Math.round(arr[i])),true);
    else out[i]=arr[i];
  }
  return out;
}
async function serializeFBXTree(tree,compress){
  var enc=new TextEncoder();
  var compressedCount=0,savedBytes=0;
  var deflateTasks=[];
  function prepare(node){
    for(var i=0;i<node.props.length;i++){
      var pr=node.props[i];
      if("fdilb".indexOf(pr.t)>=0&&pr.v&&pr.v.length!==undefined){
        pr._raw=fbxArrayRawBytes(pr);
        pr._enc=0;pr._data=pr._raw;
        if(compress&&pr._raw.length>=64)deflateTasks.push(pr);
      }
    }
    for(var c=0;c<node.children.length;c++)
      prepare(node.children[c]);
  }
  tree.roots.forEach(prepare);
  /* deflate arrays in parallel (capped) — sequential
     CompressionStream round-trips stall for minutes */
  var taskIdx=0;
  async function deflateWorker(){
    while(taskIdx<deflateTasks.length){
      var pr=deflateTasks[taskIdx++];
      var def=await deflateBytes(pr._raw);
      if(def&&def.length<pr._raw.length){
        pr._enc=1;pr._data=def;
        compressedCount++;
        savedBytes+=pr._raw.length-def.length;
      }
    }
  }
  var workers=[];
  for(var w=0;w<Math.min(16,deflateTasks.length);w++)
    workers.push(deflateWorker());
  await Promise.all(workers);
  function propBytes(pr){
    switch(pr.t){
      case "S":return 1+4+enc.encode(pr.v).length;
      case "R":return 1+4+pr.v.length;
      case "I":case "F":return 5;
      case "Y":return 3;
      case "C":return 2;
      case "L":case "D":return 9;
      default:return 1+12+pr._data.length;
    }
  }
  function nodeSize(node){
    var size=13+enc.encode(node.name).length;
    node.props.forEach(function(pr){size+=propBytes(pr)});
    if(node.children.length){
      node.children.forEach(function(c){size+=nodeSize(c)});
      size+=13;
    }
    return size;
  }
  var total=27;
  tree.roots.forEach(function(n){total+=nodeSize(n)});
  total+=13;
  var footerLen=16+4+120+16;
  var out=new Uint8Array(total+footerLen);
  var dv=new DataView(out.buffer);
  out.set(enc.encode("Kaydara FBX Binary  \x00\x1a\x00"),0);
  dv.setUint32(23,tree.version,true);
  var off=27;
  function writeProp(pr){
    out[off]=pr.t.charCodeAt(0);off++;
    if(pr.t==="S"){
      var b=enc.encode(pr.v);
      dv.setUint32(off,b.length,true);off+=4;
      out.set(b,off);off+=b.length;
    }else if(pr.t==="R"){
      dv.setUint32(off,pr.v.length,true);off+=4;
      out.set(pr.v,off);off+=pr.v.length;
    }else if(pr.t==="I"){dv.setInt32(off,pr.v,true);off+=4}
    else if(pr.t==="Y"){dv.setInt16(off,pr.v,true);off+=2}
    else if(pr.t==="C"){out[off]=pr.v;off+=1}
    else if(pr.t==="L"){
      dv.setBigInt64(off,BigInt(Math.round(pr.v)),true);off+=8}
    else if(pr.t==="D"){dv.setFloat64(off,pr.v,true);off+=8}
    else if(pr.t==="F"){dv.setFloat32(off,pr.v,true);off+=4}
    else{
      dv.setUint32(off,pr.v.length,true);
      dv.setUint32(off+4,pr._enc,true);
      dv.setUint32(off+8,pr._data.length,true);
      off+=12;
      out.set(pr._data,off);off+=pr._data.length;
    }
  }
  function writeNode(node){
    var start=off,size=nodeSize(node);
    var nameBytes=enc.encode(node.name);
    var propLen=0;
    node.props.forEach(function(pr){propLen+=propBytes(pr)});
    dv.setUint32(off,start+size,true);
    dv.setUint32(off+4,node.props.length,true);
    dv.setUint32(off+8,propLen,true);
    out[off+12]=nameBytes.length;
    off+=13;
    out.set(nameBytes,off);off+=nameBytes.length;
    node.props.forEach(writeProp);
    node.children.forEach(writeNode);
    if(node.children.length)off+=13;
  }
  tree.roots.forEach(writeNode);
  off+=13;
  out.set([0xfa,0xbc,0xab,0x09,0xd0,0xc8,0xd4,0x66,
    0xb1,0x76,0xfb,0x83,0x1c,0xf7,0x26,0x7e],off);off+=16;
  dv.setUint32(off,tree.version,true);off+=4;
  off+=120;
  out.set([0xf8,0x5a,0x8c,0x6a,0xde,0xf5,0xd9,0x7e,
    0xec,0xe9,0x0c,0xe3,0x75,0x8f,0x29,0x0b],off);off+=16;
  return {bytes:out.subarray(0,off),
    compressedCount:compressedCount,savedBytes:savedBytes};
}
async function compressFBX(bytes,opts){
  var tree=await parseFBXTree(bytes);
  var keysBefore=0,keysAfter=0;
  if(opts.keyTol>0){
    var tolCurve=Math.max(0.04,opts.keyTol*57.3*0.6);
    var objects=null;
    tree.roots.forEach(function(n){
      if(n.name==="Objects")objects=n});
    if(objects)objects.children.forEach(function(node){
      if(node.name!=="AnimationCurve")return;
      var kt=null,kv=null,kf=null,kr=null;
      node.children.forEach(function(c){
        if(c.name==="KeyTime")kt=c;
        else if(c.name==="KeyValueFloat")kv=c;
        else if(c.name==="KeyAttrFlags")kf=c;
        else if(c.name==="KeyAttrRefCount")kr=c;
      });
      if(!kt||!kv||!kt.props[0]||!kv.props[0])return;
      var times=Array.prototype.slice.call(kt.props[0].v);
      var vals=Array.prototype.slice.call(kv.props[0].v)
        .map(function(v){return [v]});
      keysBefore+=times.length;
      var keep=simplifyIndices(times,vals,tolCurve,false);
      keysAfter+=keep.length;
      kt.props[0].v=new Float64Array(keep.map(function(i){
        return times[i]}));
      kv.props[0].v=new Float32Array(keep.map(function(i){
        return vals[i][0]}));
      if(kf&&kf.props[0])
        kf.props[0].v=new Int32Array(keep.length).fill(4);
      if(kr&&kr.props[0])
        kr.props[0].v=new Int32Array([keep.length]);
    });
  }
  var out=await serializeFBXTree(tree,opts.zlib);
  out.keysBefore=keysBefore;out.keysAfter=keysAfter;
  return out;
}
/* ---------- browser texture recompression ---------- */
function loadImageBitmap(bytes,mime){
  var blob=new Blob([bytes],{type:mime||"image/png"});
  if(window.createImageBitmap)
    return createImageBitmap(blob).catch(function(){
      return loadImageElement(blob)});
  return loadImageElement(blob);
}
function loadImageElement(blob){
  return new Promise(function(resolve,reject){
    var url=URL.createObjectURL(blob);
    var img=new Image();
    img.onload=function(){URL.revokeObjectURL(url);resolve(img)};
    img.onerror=function(){URL.revokeObjectURL(url);
      reject(new Error("không decode được texture"))};
    img.src=url;
  });
}
async function recompressBrowser(bytes,mime,role,opts,alphaMode){
  if(!opts.texMax)return null;
  var img=await loadImageBitmap(bytes,mime);
  var w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
  if(!w||!h)return null;
  var scale=Math.min(1,opts.texMax/Math.max(w,h));
  var useJpeg=(role==="base"&&alphaMode!=="MASK"&&
    alphaMode!=="BLEND");
  if(scale>=1&&!useJpeg)return null;
  if(scale>=1&&mime==="image/jpeg"&&bytes.length<400000)return null;
  var nw=Math.max(1,Math.round(w*scale)),
      nh=Math.max(1,Math.round(h*scale));
  var canvas=document.createElement("canvas");
  canvas.width=nw;canvas.height=nh;
  var ctx=canvas.getContext("2d");
  ctx.imageSmoothingEnabled=true;
  ctx.imageSmoothingQuality="high";
  ctx.drawImage(img,0,0,nw,nh);
  if(img.close)img.close();
  var outMime=useJpeg?"image/jpeg":"image/png";
  var blob=await new Promise(function(resolve){
    canvas.toBlob(resolve,outMime,opts.jpegQ)});
  if(!blob)return null;
  var buf=new Uint8Array(await blob.arrayBuffer());
  return {bytes:buf,mime:outMime,width:nw,height:nh,
    origWidth:w,origHeight:h};
}
/* ---------- size breakdown ---------- */
function sizeBreakdown(m){
  var rows=[];
  if(m.srcGLB&&m.srcGLB.json){
    var json=m.srcGLB.json,bin=m.srcGLB.bin;
    var tex=0,geo=0,anim=0,usedViews={};
    (json.images||[]).forEach(function(img){
      if(img.bufferView!==undefined){
        var bv=json.bufferViews[img.bufferView];
        if(bv){tex+=bv.byteLength;usedViews[img.bufferView]=1}
      }
    });
    var geoViews={};
    (json.meshes||[]).forEach(function(mesh){
      mesh.primitives.forEach(function(prim){
        Object.keys(prim.attributes).forEach(function(k){
          var acc=json.accessors[prim.attributes[k]];
          if(acc)geoViews[acc.bufferView]=1});
        if(prim.indices!==undefined){
          var acc2=json.accessors[prim.indices];
          if(acc2)geoViews[acc2.bufferView]=1}
      })});
    (json.skins||[]).forEach(function(skin){
      if(skin.inverseBindMatrices!==undefined){
        var acc=json.accessors[skin.inverseBindMatrices];
        if(acc)geoViews[acc.bufferView]=1}
    });
    Object.keys(geoViews).forEach(function(vi){
      var bv=json.bufferViews[vi];
      if(bv&&!usedViews[vi]){geo+=bv.byteLength;usedViews[vi]=1}
    });
    (json.animations||[]).forEach(function(an){
      (an.samplers||[]).forEach(function(s){
        [s.input,s.output].forEach(function(ai){
          var acc=json.accessors[ai];
          if(acc&&!usedViews[acc.bufferView]){
            var bv=json.bufferViews[acc.bufferView];
            if(bv){anim+=bv.byteLength;usedViews[acc.bufferView]=1}
          }
        })});
    });
    var other=Math.max(0,m.byteLength-tex-geo-anim);
    rows=[["Texture",tex],["Hình học + skin",geo],
      ["Animation cũ",anim],["JSON + khác",other]];
  }else{
    var tex2=m.texture?m.texture.bytes.length:0;
    var geo2=m.positions.byteLength+m.normals.byteLength+
      m.uvs.byteLength+m.joints.byteLength+m.weights.byteLength+
      m.indices.byteLength+m.jointCount*64;
    rows=[["Texture baseColor",tex2],["Hình học + skin",geo2],
      ["Khác",Math.max(0,m.byteLength-tex2-geo2)]];
  }
  return rows;
}
function renderBreakdown(){
  var m=model(),box=$("optBreakdown");
  if(!box)return;
  if(!m){box.innerHTML='<p class="small">Chưa có model.</p>';return}
  var rows=sizeBreakdown(m);
  var total=rows.reduce(function(a,r){return a+r[1]},0)||1;
  box.innerHTML=rows.map(function(r){
    var pct=r[1]/total*100;
    return '<div class="sizerow"><span>'+esc(r[0])+
      '</span><span class="bar"><i style="width:'+
      pct.toFixed(1)+'%"></i></span><output>'+fmtKB(r[1])+
      " · "+pct.toFixed(0)+"%</output></div>"}).join("")+
    '<p class="small mono" style="margin:6px 0 0">'+esc(m.name)+
    " · "+fmtMB(m.byteLength)+" · texture chiếm "+
    Math.round(rows[0][1]/total*100)+
    "% — đây là phần nén được nhiều nhất.</p>";
}

/* ---------- optimizer UI ---------- */
function readOptOpts(){
  return {preset:$("optPreset").value,
    texMax:+$("optTexMax").value,
    fps:+$("optFps").value,
    keyTol:+$("optKeyTol").value,
    jpegQ:+$("optJpegQ").value,
    quantize:$("tglOptQuant").getAttribute("aria-pressed")==="true",
    weld:$("tglOptWeld").getAttribute("aria-pressed")==="true",
    dropAnim:$("tglOptDropAnim").getAttribute("aria-pressed")==="true",
    zlib:$("tglOptZlib").getAttribute("aria-pressed")==="true"};
}
var OPT_PRESETS={
  keep:{texMax:"0",fps:"30",keyTol:"0",jpegQ:0.9,
    quant:false,weld:false,drop:false,zlib:false},
  balanced:{texMax:"1024",fps:"30",keyTol:"0.006",jpegQ:0.82,
    quant:true,weld:true,drop:true,zlib:true},
  mobile:{texMax:"512",fps:"24",keyTol:"0.015",jpegQ:0.75,
    quant:true,weld:true,drop:true,zlib:true},
  tiny:{texMax:"256",fps:"15",keyTol:"0.04",jpegQ:0.65,
    quant:true,weld:true,drop:true,zlib:true}};
function setToggle(id,on){
  var el=$(id);if(el)el.setAttribute("aria-pressed",on?"true":"false")}
function applyOptPreset(name){
  var p=OPT_PRESETS[name];if(!p)return;
  $("optTexMax").value=p.texMax;
  $("optFps").value=p.fps;
  $("optKeyTol").value=p.keyTol;
  $("optJpegQ").value=p.jpegQ;
  $("optJpegQ").nextElementSibling.textContent=
    Math.round(p.jpegQ*100)+"%";
  setToggle("tglOptQuant",p.quant);
  setToggle("tglOptWeld",p.weld);
  setToggle("tglOptDropAnim",p.drop);
  setToggle("tglOptZlib",p.zlib);
}
function optProgress(u){
  var el=$("optProg");
  if(el)el.style.width=clamp(u*100,0,100).toFixed(0)+"%"}
var optBusy=false,optCancel=false;
$("btnOptCancel").addEventListener("click",function(){optCancel=true});
async function exportOptimized(kind){
  var m=model();
  if(!m){$("optReport").textContent=
    "Chưa có model — import GLB/FBX hoặc dùng mẫu Boss1 trước.";return}
  if(optBusy)return;
  optBusy=true;optCancel=false;
  var optT0=performance.now();
  var optElapsed=function(){
    return ((performance.now()-optT0)/1000).toFixed(1)+"s"};
  $("btnOptGlb").disabled=true;$("btnOptFbx").disabled=true;
  $("btnOptCancel").hidden=false;
  optProgress(0.08);
  var opts=readOptOpts();
  var info=window.__v2model.clipPoseFn(S.clip);
  var clipName=/^anim\d+$/.test(S.clip)?info.label:S.clip;
  var lines=[];
  try{
    $("optReport").textContent="Đang tối ưu "+kind.toUpperCase()+
      " (preset "+opts.preset+", clip "+clipName+")…";
    await new Promise(function(r){setTimeout(r,30)});
    var baseline=null;
    try{
      var baseOut=kind==="glb"?
        MC.exportGLB(m,info.fn,info.dur,30,clipName):
        MC.exportFBX(m,info.fn,info.dur,30,clipName);
      baseline=baseOut.bytes.length;
    }catch(e){baseline=null}
    if(optCancel)throw new Error("người dùng hủy");
    optProgress(0.3);
    var outBytes=null,verify="";
    if(kind==="glb"){
      var out=await buildOptimizedGLB(m,info.fn,info.dur,clipName,
        opts,recompressBrowser);
      outBytes=out.bytes;
      if(optCancel)throw new Error("người dùng hủy");
      optProgress(0.75);
      var back=MC.parseGLB(outBytes.buffer.slice(
        outBytes.byteOffset,outBytes.byteOffset+outBytes.byteLength),
        "optimized.glb");
      var anim=back.animations[back.animations.length-1];
      var ok=back.triCount===m.triCount&&
        back.jointCount===m.jointCount&&
        back.mappedCount===m.mappedCount&&anim&&
        Math.abs(anim.duration-info.dur)<0.08;
      verify=(ok?"✓":"✗")+" import lại: "+
        back.vertexCount.toLocaleString("vi-VN")+" đỉnh · "+
        back.triCount.toLocaleString("vi-VN")+" tris · "+
        back.jointCount+" khớp · map "+back.mappedCount+"/21 · anim "+
        (anim?anim.name+" "+anim.duration.toFixed(2)+"s":"thiếu")+
        " · texture "+back.textureCount;
      lines.push("Cách dựng: "+out.stats.mode);
      if(out.stats.texNotes.length)
        lines.push("Texture: "+out.stats.texNotes.join(" · "));
      lines.push("Keyframe animation: "+out.stats.keysBefore+" → "+
        out.stats.keysAfter+" ("+out.stats.frames+" frame @"+
        opts.fps+"fps)");
      if(out.stats.vertsAfter!==out.stats.vertsBefore)
        lines.push("Hàn đỉnh: "+out.stats.vertsBefore+" → "+
          out.stats.vertsAfter+" đỉnh");
      if(out.stats.prunedWeights)
        lines.push("Tỉa "+out.stats.prunedWeights+
          " weight nhỏ <0,8% rồi chuẩn hóa lại");
      if(opts.quantize)
        lines.push("Lượng tử hóa: normal int8 · UV uint16 · weights uint8 · rotation int16");
    }else{
      var clone=m,texNote="texture giữ nguyên";
      if(opts.weld||opts.texMax>0){
        clone=Object.assign({},m);
        if(opts.weld){
          var geo=pruneAndWeld(m);
          clone.positions=geo.positions;clone.normals=geo.normals;
          clone.uvs=geo.uvs;clone.joints=geo.joints;
          clone.weights=geo.weights;clone.indices=geo.indices;
          clone.vertexCount=geo.vertexCount;
          clone.triCount=geo.triCount;
          lines.push("Hàn đỉnh: "+geo.stats.vertsBefore+" → "+
            geo.stats.vertsAfter+" · tỉa "+
            geo.stats.prunedWeights+" weight nhỏ");
        }
        if(opts.texMax>0&&m.texture&&m.texture.bytes){
          var rec=null;
          try{rec=await recompressBrowser(m.texture.bytes.slice(),
            m.texture.mime||"image/png","base",opts,m.alphaMode)}
          catch(e){rec=null}
          if(rec&&rec.bytes.length<m.texture.bytes.length){
            clone.texture={bytes:rec.bytes,mime:rec.mime,
              flipY:m.texture.flipY};
            texNote="texture base "+fmtKB(m.texture.bytes.length)+
              " → "+fmtKB(rec.bytes.length)+" ("+rec.width+"×"+
              rec.height+")";
          }
        }
      }
      lines.push(texNote);
      var fbxOut=MC.exportFBX(clone,info.fn,info.dur,opts.fps,
        clipName);
      optProgress(0.6);
      var comp=await compressFBX(fbxOut.bytes,opts);
      if(optCancel)throw new Error("người dùng hủy");
      outBytes=comp.bytes;
      if(opts.zlib)
        lines.push("Nén zlib FBX: "+comp.compressedCount+
          " mảng dữ liệu · tiết kiệm "+fmtKB(comp.savedBytes)+
          " trong mảng");
      if(comp.keysBefore)
        lines.push("Keyframe curve FBX: "+comp.keysBefore+" → "+
          comp.keysAfter);
      optProgress(0.8);
      var backF=await MC.parseFBX(outBytes.buffer.slice(
        outBytes.byteOffset,outBytes.byteOffset+outBytes.byteLength),
        "optimized.fbx");
      var animF=backF.animations[0];
      var okF=backF.triCount===m.triCount&&
        backF.jointCount===m.jointCount&&
        backF.mappedCount===m.mappedCount&&animF;
      verify=(okF?"✓":"✗")+" import lại: "+
        backF.vertexCount.toLocaleString("vi-VN")+" đỉnh · "+
        backF.triCount.toLocaleString("vi-VN")+" tris · "+
        backF.jointCount+" khớp · map "+backF.mappedCount+
        "/21 · anim "+(animF?animF.name+" "+
        animF.duration.toFixed(2)+"s":"thiếu");
    }
    var fileName=m.name+"_"+clipName+"_opt."+kind;
    download(fileName,new Blob([outBytes],
      {type:kind==="glb"?"model/gltf-binary":
        "application/octet-stream"}));
    optProgress(1);
    var pct=baseline?Math.max(0,(1-outBytes.length/baseline)*100):0;
    var head="Đã xuất "+fileName+": "+fmtMB(outBytes.length)+
      (baseline?" (export thường "+fmtMB(baseline)+" → giảm "+
        pct.toFixed(1)+"%)":"")+
      " · file gốc "+fmtMB(m.byteLength)+
      " · nhân vật "+m.name+" · đã chạy "+optElapsed();
    $("optReport").textContent=[head].concat(lines)
      .concat([verify]).join("\n");
    if(window.__v2model.setExportStatus)
      window.__v2model.setExportStatus(head);
    log("Export "+kind.toUpperCase()+" tối ưu: "+
      fmtMB(outBytes.length)+" (giảm "+pct.toFixed(1)+"%)","i");
    blog("Smart Optimizer "+kind.toUpperCase()+": "+
      fmtMB(outBytes.length));
  }catch(e){
    optProgress(0);
    if(optCancel){
      $("optReport").textContent="Đã hủy export "+kind.toUpperCase()+
        " tối ưu của "+m.name+" sau "+optElapsed()+".";
      log("Export tối ưu "+kind.toUpperCase()+" đã hủy","w");
    }else{
      $("optReport").textContent="Tối ưu lỗi: "+e.message;
      log("Tối ưu "+kind.toUpperCase()+" lỗi: "+e.message,"e");
    }
  }finally{
    optBusy=false;
    $("btnOptGlb").disabled=false;$("btnOptFbx").disabled=false;
    $("btnOptCancel").hidden=true;
  }
}


/* ---------- side-by-side compare: source video vs character ---------- */
var cmpActive=false,cmpPlaying=false,cmpFrame=0,cmpOffset=0,
    cmpTrackSig="",cmpMirrorOn=false;
function cmpTrack(){return S.mocapTrack}
function orientCameraToTrack(track){
  if(!track)return;
  if(track.detectedView==="side"){
    S.yaw=(track.facingSign<0?-1:1)*Math.PI/2;S.pitch=0.18;
  }else if(track.detectedView==="front"){S.yaw=0;S.pitch=0.18}
  else{S.yaw=0.55;S.pitch=0.32}
}
function drawCompareFrame(){
  var cv=$("cmpCanvas");if(!cv)return;
  var x=cv.getContext("2d"),W=cv.width,H=cv.height;
  x.fillStyle="#070d18";x.fillRect(0,0,W,H);
  var gl=$("cvGL"),ov=$("cv");
  [gl,ov].forEach(function(src){
    if(!src||!src.width||!src.height)return;
    /* center-crop so the character fills the compare frame */
    var sw=src.width*0.66,sx=(src.width-sw)/2;
    var scale=Math.min(W/sw,H/src.height);
    var dw=sw*scale,dh=src.height*scale;
    try{x.drawImage(src,sx,0,sw,src.height,
      (W-dw)/2,(H-dh)/2,dw,dh)}catch(e){}
  });
}
function startCompareMirror(){
  if(cmpMirrorOn)return;
  cmpMirrorOn=true;
  (function loop(){
    if(cmpActive)drawCompareFrame();
    requestAnimationFrame(loop);
  })();
}
function angleDeg(v){return Math.round((v||0)*180/Math.PI)}
function renderAngleTable(){
  var track=cmpTrack(),table=$("angleTable");
  var usingSample=false;
  if(!table)return;
  if((!track||!track.frames.length)&&window.__mocap&&
     window.__mocap.sampleMartialTrack){
    track=window.__mocap.sampleMartialTrack();
    usingSample=true;
  }
  if(!track||!track.frames.length){
    table.innerHTML="";
    $("angleSummary").textContent="Chưa có clip mocap.";
    return;
  }
  var n=track.frames.length;
  var step=Math.max(1,Math.ceil(n/360));
  var html="<thead><tr><th>Frame</th><th>t (s)</th>"+
    "<th>Khuỷu T/P</th><th>Cổ tay T/P</th><th>Gối T/P</th>"+
    "<th>Cổ chân T/P</th><th>Đùi T/P</th><th>Vai T/P</th></tr></thead><tbody>";
  for(var i=0;i<n;i+=step){
    var p=track.frames[i];
    html+='<tr data-frame="'+i+'"><td>'+i+"</td><td>"+
      (i/track.fps).toFixed(2)+"</td><td>"+
      angleDeg(p.elbL)+"/"+angleDeg(p.elbR)+"</td><td>"+
      angleDeg(p.wristL)+"/"+angleDeg(p.wristR)+"</td><td>"+
      angleDeg(p.kneeL)+"/"+angleDeg(p.kneeR)+"</td><td>"+
      angleDeg(p.ankleL)+"/"+angleDeg(p.ankleR)+"</td><td>"+
      angleDeg(p.legL)+"/"+angleDeg(p.legR)+"</td><td>"+
      angleDeg(p.armL)+"/"+angleDeg(p.armR)+"</td></tr>";
  }
  html+="</tbody>";
  table.innerHTML=html;
  var m=qaMetrics(track);
  $("angleSummary").textContent=
    (usingSample?"Mẫu dựng sẵn mô phỏng video võ thuật của bạn "+
      "(chưa phải video gốc) · ":"")+
    n+" frame @"+track.fps+"fps · góc quay "+
    ({side:"nghiêng",front:"chính diện",three:"3/4"}[
      track.detectedView]||track.detectedView||"?")+
    " · hướng mặt "+(track.facingSign<0?"sang trái":"sang phải")+
    " · biên độ vai T/P "+Math.round(m.limbRanges.armL)+"/"+
    Math.round(m.limbRanges.armR)+"° · đùi T/P "+
    Math.round(m.limbRanges.legL)+"/"+
    Math.round(m.limbRanges.legR)+"° · khuỷu T/P "+
    Math.round(m.limbRanges.elbL)+"/"+
    Math.round(m.limbRanges.elbR)+"° · gối T/P "+
    Math.round(m.limbRanges.kneeL)+"/"+
    Math.round(m.limbRanges.kneeR)+"°"+
    (m.deadLimbs.length?" · ⚠ chi đơ: "+m.deadLimbs.join(", "):
      " · mọi chi đều cử động")+
    (step>1?" · bảng hiện mỗi "+step+" frame":"")+
    ". Chạm một hàng để nhảy tới frame đó.";
  var scrub=$("cmpScrub");
  if(scrub){scrub.max=n-1;scrub.step=step}
  highlightAngleRow(cmpFrame,false);
}
function highlightAngleRow(frame,scroll){
  var table=$("angleTable");if(!table)return;
  var rows=table.querySelectorAll("tbody tr");
  var best=null,bestDiff=1e9;
  rows.forEach(function(r){
    var f=+r.dataset.frame;
    r.classList.toggle("on",f===frame);
    if(Math.abs(f-frame)<bestDiff){bestDiff=Math.abs(f-frame);best=r}
  });
  if(scroll&&best){
    /* Chỉ cuộn hộp bảng (.angwrap), không dùng scrollIntoView:
       nó cuộn cả trang xuống panel này — lỗi mở bằng mobile bị
       tự kéo xuống dưới khi preload mẫu võ thuật lúc khởi động. */
    var wrap=table.parentElement;
    if(wrap){
      var wr=wrap.getBoundingClientRect(),
        br=best.getBoundingClientRect();
      if(br.top<wr.top||br.bottom>wr.bottom)
        wrap.scrollTop+=br.top-wr.top-
          (wrap.clientHeight-best.offsetHeight)/2;
    }
  }
}
function cmpFrameInfo(frame){
  var track=cmpTrack();if(!track)return "";
  var p=track.frames[clamp(frame,0,track.frames.length-1)];
  if(!p)return "";
  return "Frame "+frame+"/"+(track.frames.length-1)+" · "+
    (frame/track.fps).toFixed(2)+"s · khuỷu T/P "+
    angleDeg(p.elbL)+"/"+angleDeg(p.elbR)+"° · cổ tay T/P "+
    angleDeg(p.wristL)+"/"+angleDeg(p.wristR)+"° · gối T/P "+
    angleDeg(p.kneeL)+"/"+angleDeg(p.kneeR)+"° · cổ chân T/P "+
    angleDeg(p.ankleL)+"/"+angleDeg(p.ankleR)+"° · đùi T/P "+
    angleDeg(p.legL)+"/"+angleDeg(p.legR)+"°";
}
function seekCompare(frame,fromVideo){
  var track=cmpTrack();if(!track)return;
  frame=clamp(Math.round(frame),0,track.frames.length-1);
  cmpFrame=frame;
  S.clip="mocap";S.dur=track.dur;
  var scrubEl=$("scrub");if(scrubEl)scrubEl.max=track.dur;
  S.t=frame/track.fps;
  document.querySelectorAll("#clips .clip").forEach(function(b){
    b.classList.toggle("on",b.dataset.clip==="mocap")});
  $("clipBadge").textContent="CLIP: AI MOCAP";
  var scrub=$("cmpScrub");if(scrub)scrub.value=frame;
  var vid=$("cmpVideo");
  if(vid&&!fromVideo&&(vid.src||vid.srcObject)){
    try{vid.currentTime=cmpOffset+S.t}catch(e){}
  }
  highlightAngleRow(frame,true);
  $("cmpInfo").textContent=cmpFrameInfo(frame);
  syncTransport();
  drawCompareFrame();
}
function syncCompare(orient){
  var track=ensureMocapTrack();
  if(!track)return null;
  cmpActive=true;startCompareMirror();
  var mainVid=$("vidPreview"),cmpVid=$("cmpVideo");
  var state=window.__mocap.getState?window.__mocap.getState():{};
  cmpOffset=state.abA||0;
  var hasVideo=false;
  if(mainVid&&cmpVid){
    if(mainVid.srcObject){
      if(cmpVid.srcObject!==mainVid.srcObject)
        cmpVid.srcObject=mainVid.srcObject;
      hasVideo=true;
    }else{
      var src=mainVid.currentSrc||mainVid.src;
      if(src){
        if(cmpVid.src!==src)cmpVid.src=src;
        hasVideo=true;
      }
    }
  }
  if(orient)orientCameraToTrack(track);
  S.clip="mocap";S.dur=track.dur;
  if(!cmpPlaying){
    S.playing=false;
    var bp=$("btnPlay");if(bp)bp.textContent="▶ Play";
    if(cmpVid)cmpVid.pause();
  }
  renderAngleTable();
  seekCompare(cmpFrame,false);
  if(!hasVideo){
    $("cmpInfo").textContent=
      "Chưa có video gốc trong hàng đợi — nhân vật đang phát clip "+
      (track.source||"mocap")+
      ". Tải video của bạn ở panel AI MoCap, trích motion, rồi bấm Đồng bộ để so cạnh nhau. "+
      cmpFrameInfo(cmpFrame);
  }else{
    $("cmpInfo").textContent=
      "Đã đồng bộ "+(state.currentName||"video gốc")+
      " ↔ nhân vật · lệch điểm A "+cmpOffset.toFixed(2)+
      "s · "+cmpFrameInfo(cmpFrame);
  }
  log("So sánh mocap: video gốc ↔ nhân vật, góc quay "+
    (track.detectedView||"?")+", hướng mặt "+
    (track.facingSign<0?"trái":"phải"),"i");
  return track;
}
function toggleComparePlay(){
  var track=syncCompare(true);
  if(!track)return;
  var vid=$("cmpVideo");
  cmpPlaying=!cmpPlaying;
  $("btnCmpPlay").textContent=cmpPlaying?
    "⏸ Dừng so sánh":"▶ Phát so sánh";
  if(cmpPlaying){
    S.playing=true;$("btnPlay").textContent="⏸ Pause";
    if(vid&&(vid.src||vid.srcObject)){
      try{vid.currentTime=cmpOffset+S.t}catch(e){}
      vid.play().catch(function(){});
    }
  }else{
    S.playing=false;$("btnPlay").textContent="▶ Play";
    if(vid)vid.pause();
  }
}

/* ---------- UI bindings ---------- */
function bindSelect(id,fn){
  var el=$(id);if(!el)return;
  el.addEventListener("change",function(){fn(el.value);
    syncLabStatus()})}
function bindRangeLab(id,fn,fmt){
  var el=$(id);if(!el)return;
  el.addEventListener("input",function(){
    var v=parseFloat(el.value);fn(v);
    el.nextElementSibling.textContent=fmt(v);syncLabStatus()})}
function bindToggle(id,fn){
  var el=$(id);if(!el)return;
  el.addEventListener("click",function(){
    var on=el.getAttribute("aria-pressed")!=="true";
    el.setAttribute("aria-pressed",on?"true":"false");
    if(fn)fn(on);
    syncLabStatus()})}
bindSelect("labIkTarget",function(v){LAB.ikTarget=v});
bindSelect("labFootIk",function(v){LAB.footIk=v});
bindSelect("labBlendMode",function(v){LAB.blendMode=v;drawGraph()});
bindSelect("labClipB",function(v){LAB.clipB=v});
bindSelect("labLayer",function(v){LAB.layer=v});
bindSelect("labRootMode",function(v){LAB.rootMode=v});
bindRangeLab("labIkBlend",function(v){LAB.ikBlend=v},
  function(v){return Math.round(v*100)+"%"});
bindRangeLab("labPole",function(v){LAB.pole=v},
  function(v){return v.toFixed(2)});
bindRangeLab("labBlendW",function(v){LAB.blendW=v},
  function(v){return Math.round(v*100)+"%"});
bindRangeLab("labLayerW",function(v){LAB.layerW=v},
  function(v){return Math.round(v*100)+"%"});
bindRangeLab("labRootSpeed",function(v){LAB.rootSpeed=v},
  function(v){return v.toFixed(1)+" m/s"});
bindRangeLab("labSecondary",function(v){LAB.secondary=v},
  function(v){return Math.round(v*100)+"%"});
bindRangeLab("labArmClear",function(v){LAB.armClear=v},
  function(v){return Math.round(v*57.3)+"°"});
bindToggle("tglLabLimits",function(on){LAB.limits=on});
bindToggle("tglLabBreath",function(on){LAB.breath=on});
if($("btnLabReset"))$("btnLabReset").addEventListener("click",function(){
  LAB.ikTarget="off";LAB.footIk="off";LAB.blendMode="off";
  LAB.layer="off";LAB.rootMode="inplace";LAB.secondary=0;
  LAB.armClear=0;LAB.breath=false;LAB.limits=true;
  $("labIkTarget").value="off";$("labFootIk").value="off";
  $("labBlendMode").value="off";$("labLayer").value="off";
  $("labRootMode").value="inplace";
  $("labSecondary").value=0;
  $("labSecondary").nextElementSibling.textContent="0%";
  $("labArmClear").value=0;
  $("labArmClear").nextElementSibling.textContent="0°";
  setToggle("tglLabLimits",true);setToggle("tglLabBreath",false);
  syncLabStatus();drawGraph();
  log("Rig Lab đã reset về clip gốc","i");
});
if($("btnGraph"))$("btnGraph").addEventListener("click",drawGraph);
bindSelect("labGraphKey",function(){drawGraph()});
if($("btnRigAnalyze"))$("btnRigAnalyze")
  .addEventListener("click",function(){
    renderRigAnalysis();
    log("Đã phân tích rig chuyên sâu","i")});
if($("btnRigReport"))$("btnRigReport")
  .addEventListener("click",function(){
    if(!lastRigReport)renderRigAnalysis();
    if(lastRigReport)download("v2fun_rig_report.json",
      JSON.stringify(lastRigReport,null,2),"application/json")});
if($("btnQaAnalyze"))$("btnQaAnalyze")
  .addEventListener("click",runQaAnalyze);
if($("btnQaFix"))$("btnQaFix").addEventListener("click",runQaFix);
if($("btnQaSelfTest"))$("btnQaSelfTest")
  .addEventListener("click",qaSelfTest);
if($("btnQaUndo"))$("btnQaUndo").addEventListener("click",function(){
  if(!qaUndoTrack)return;
  var prev=qaUndoTrack;qaUndoTrack=null;
  $("btnQaUndo").disabled=true;
  window.__mocap.bakeTrack(prev,prev.source||"MoCap gốc");
  $("qaReport").textContent="Đã hoàn tác về clip mocap trước khi sửa.";
  log("MoCap QA: hoàn tác bản sửa","i");
});
if($("btnQaReport"))$("btnQaReport")
  .addEventListener("click",function(){
    if(!lastQa)runQaAnalyze();
    if(lastQa)download("v2fun_mocap_qa.json",
      JSON.stringify(lastQa,null,2),"application/json")});
if($("btnCmpPlay"))$("btnCmpPlay")
  .addEventListener("click",toggleComparePlay);
if($("btnCmpSync"))$("btnCmpSync").addEventListener("click",function(){
  cmpPlaying=false;$("btnCmpPlay").textContent="▶ Phát so sánh";
  syncCompare(true)});
if($("btnCmpBack"))$("btnCmpBack").addEventListener("click",function(){
  syncCompare(false);seekCompare(cmpFrame-1,false)});
if($("btnCmpFwd"))$("btnCmpFwd").addEventListener("click",function(){
  syncCompare(false);seekCompare(cmpFrame+1,false)});
if($("cmpScrub"))$("cmpScrub").addEventListener("input",function(){
  if(!cmpActive)syncCompare(true);
  cmpPlaying=false;$("btnCmpPlay").textContent="▶ Phát so sánh";
  S.playing=false;$("btnPlay").textContent="▶ Play";
  var v=$("cmpVideo");if(v)v.pause();
  seekCompare(+this.value,false)});
if($("angleTable"))$("angleTable").addEventListener("click",function(e){
  var tr=e.target.closest?e.target.closest("tr[data-frame]"):null;
  if(!tr)return;
  if(!cmpActive)syncCompare(true);
  cmpPlaying=false;$("btnCmpPlay").textContent="▶ Phát so sánh";
  S.playing=false;$("btnPlay").textContent="▶ Play";
  var v=$("cmpVideo");if(v)v.pause();
  seekCompare(+tr.dataset.frame,false)});
if($("cmpVideo"))$("cmpVideo").addEventListener("timeupdate",function(){
  if(!cmpPlaying||!cmpTrack())return;
  var track=cmpTrack();
  var t=this.currentTime-cmpOffset;
  if(t<0)t=0;
  if(t>track.dur)t=t%track.dur;
  S.t=t;
  var frame=Math.round(t*track.fps);
  if(frame!==cmpFrame){
    cmpFrame=frame;
    var scrub=$("cmpScrub");if(scrub)scrub.value=frame;
    highlightAngleRow(frame,false);
    $("cmpInfo").textContent=cmpFrameInfo(frame);
  }
});
if($("optPreset"))$("optPreset").addEventListener("change",function(){
  applyOptPreset(this.value);
  log("Preset tối ưu: "+this.value,"i")});
["optTexMax","optFps","optKeyTol"].forEach(function(id){
  var el=$(id);if(!el)return;
  el.addEventListener("change",function(){
    $("optPreset").value="custom"})});
if($("optJpegQ"))$("optJpegQ").addEventListener("input",function(){
  this.nextElementSibling.textContent=
    Math.round(parseFloat(this.value)*100)+"%";
  $("optPreset").value="custom"});
["tglOptQuant","tglOptWeld","tglOptDropAnim","tglOptZlib"]
.forEach(function(id){
  var el=$(id);if(!el)return;
  el.addEventListener("click",function(){
    var on=el.getAttribute("aria-pressed")!=="true";
    el.setAttribute("aria-pressed",on?"true":"false");
    $("optPreset").value="custom";
  })});
if($("btnOptAnalyze"))$("btnOptAnalyze")
  .addEventListener("click",function(){
    renderBreakdown();
    log("Đã phân tích dung lượng model","i")});
if($("btnOptGlb"))$("btnOptGlb").addEventListener("click",function(){
  exportOptimized("glb")});
if($("btnOptFbx"))$("btnOptFbx").addEventListener("click",function(){
  exportOptimized("fbx")});

/* ---------- boot / watchers ---------- */
syncLabStatus();
var lastModelSig="",lastClipSig="";
setInterval(function(){
  var m=model();
  var sig=m?(m.name+"|"+m.byteLength+"|"+m.vertexCount):"";
  if(sig&&sig!==lastModelSig){
    lastModelSig=sig;
    renderRigAnalysis();
    renderBreakdown();
  }
  var track=S.mocapTrack;
  var trackSig=track?(track.frames.length+"|"+track.fps+"|"+
    (track.source||"")):"";
  if(trackSig&&trackSig!==cmpTrackSig){
    cmpTrackSig=trackSig;
    cmpFrame=0;
    renderAngleTable();
  }
  var clipSig=S.clip+"|"+S.dur+"|"+LAB.blendMode+"|"+LAB.ikTarget+
    "|"+LAB.layer+"|"+LAB.secondary;
  if(clipSig!==lastClipSig){
    lastClipSig=clipSig;
    drawGraph();
  }
},900);
setTimeout(drawGraph,350);
function stopCompareMirror(){cmpActive=false;cmpPlaying=false}
window.__v2lab={LAB:LAB,apply:rigLabApply,analyzeRig:analyzeRig,
  stopCompareMirror:stopCompareMirror,
  qaMetrics:qaMetrics,qaFix:qaFix,qaSelfTest:qaSelfTest,
  syncCompare:syncCompare,seekCompare:seekCompare,
  renderAngleTable:renderAngleTable,orientCameraToTrack:orientCameraToTrack,
  oneEuroSeries:oneEuroSeries,drawGraph:drawGraph};
window.__v2opt={buildOptimizedGLB:buildOptimizedGLB,
  compressFBX:compressFBX,parseFBXTree:parseFBXTree,
  pruneAndWeld:pruneAndWeld,simplifyIndices:simplifyIndices,
  reduceSampled:reduceSampled,sizeBreakdown:sizeBreakdown,
  recompressBrowser:recompressBrowser,
  exportOptimized:exportOptimized};
log("Rig Lab · MoCap QA · Smart Optimizer sẵn sàng","i");
})();
