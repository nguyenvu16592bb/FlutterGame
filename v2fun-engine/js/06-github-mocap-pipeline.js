
/* ===== Pipeline MoCap GitHub + preset xuất Mixamo / v2fun =====
   Live = MediaPipe trong trình duyệt. HQ GVHMR/WiLoR và AnyMove
   DINOv2 là pass GPU ngoài (manifest/kết quả JSON). Preset xuất
   đổi tên xương, đặt bind pose (Mixamo T-pose / v2fun chân stance tự nhiên
   + cổ tay/ngón căn thẳng), skin.skeleton và scene roots, rồi
   import lại chính file vừa xuất để đo tương thích. */
(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
var RD=180/Math.PI;
function esc(s){return String(s==null?"":s).replace(/[&<>\"]/g,
  function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",
    "\"":"&quot;"}[c]})}
function model(){return window.__v2model?window.__v2model.get():null}
function stripPrefix(n){
  return String(n||"").replace(/^mixamorig[:_]?/i,"")}
function sub(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],
  a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function vlen(v){return Math.hypot(v[0],v[1],v[2])}
function bendRad(a,b,c){var u=sub(b,a),v=sub(c,b);
  var d=(u[0]*v[0]+u[1]*v[1]+u[2]*v[2])/
    Math.max(1e-9,vlen(u)*vlen(v));
  return Math.acos(Math.max(-1,Math.min(1,d)))}
function qAxis(ax,ang){var l=vlen(ax)||1,s=Math.sin(ang/2);
  return [ax[0]/l*s,ax[1]/l*s,ax[2]/l*s,Math.cos(ang/2)]}
function qMul(a,b){return MC._math.qMul(a,b)}
function qConj(q){return [-q[0],-q[1],-q[2],q[3]]}
function f1(v){return (Math.round(v*10)/10).toFixed(1)}
function fmtMB(n){return (n/1048576).toFixed(2)+" MB"}
var ROLE_NAME={hips:"Hips",spine:"Spine",chest:"Spine1",
  neck:"Neck",head:"Head",shoulderL:"LeftShoulder",
  armL:"LeftArm",foreL:"LeftForeArm",handL:"LeftHand",
  shoulderR:"RightShoulder",armR:"RightArm",
  foreR:"RightForeArm",handR:"RightHand",
  upLegL:"LeftUpLeg",legL:"LeftLeg",footL:"LeftFoot",
  toeL:"LeftToeBase",upLegR:"RightUpLeg",legR:"RightLeg",
  footR:"RightFoot",toeR:"RightToeBase"};
function presetBase(){
  var m=model();
  return m?m.name.replace(/\.[^.]+$/,"")
    .replace(/[^A-Za-z0-9_.-]+/g,"_"):"Boss1"}
function presetInfo(){
  var sel=$("presetClip").value;
  var clip=sel==="current"?S.clip:sel;
  if(/^anim\d+$/.test(clip))clip="run";
  var dur=clip==="mocap"&&S.mocapTrack?S.mocapTrack.dur:6;
  var rootMode=$("presetRoot").value;
  return {clip:clip,dur:dur,rootMode:rootMode,
    label:CLIP_LABEL[clip]||clip}}
function presetPoseFn(m,info){
  return function(t,need){
    var p=poseAt(info.clip,t)._params,o={};
    Object.keys(p).forEach(function(k){o[k]=p[k]});
    if(info.rootMode==="inplace"){o.swayX=0;o.rootZ=0}
    return MC.computePose(m,o,need)}}
/* ---- GLB byte transform ---- */
function parseGLBBytes(bytes){
  var dv=new DataView(bytes.buffer,bytes.byteOffset,
    bytes.byteLength);
  var jsonLen=dv.getUint32(12,true);
  var json=JSON.parse(new TextDecoder().decode(
    bytes.subarray(20,20+jsonLen)));
  var binOff=20+jsonLen;
  var binLen=dv.getUint32(binOff,true);
  var bin=bytes.subarray(binOff+8,binOff+8+binLen);
  return {json:json,bin:bin}}
function buildGLBBytes(json,bin){
  function pad4(n){return (4-(n%4))%4}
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
  return out}
function removeNamedNodes(json,names){
  var remove={};
  json.nodes.forEach(function(n,i){
    if(names.indexOf(stripPrefix(n.name))>=0)remove[i]=1});
  if(!Object.keys(remove).length)
    return {json:json,map:json.nodes.map(function(_,i){return i})};
  var map=[],nodes=[];
  json.nodes.forEach(function(n,i){
    if(remove[i]){map[i]=-1;return}
    map[i]=nodes.length;nodes.push(n)});
  function remapIdx(i){return map[i]}
  nodes.forEach(function(n){
    if(n.children){
      var kids=[];
      n.children.forEach(function(c){
        if(remove[c]){
          (json.nodes[c].children||[]).forEach(function(g){
            if(!remove[g])kids.push(map[g])});
        }else kids.push(map[c]);});
      if(kids.length)n.children=kids;else delete n.children;}});
  json.nodes=nodes;
  (json.scenes||[]).forEach(function(sc){
    var roots=[];
    (sc.nodes||[]).forEach(function(i){
      if(remove[i]){
        (json.nodes[map[i]]?[]:[]).forEach(function(){});
        /* children of removed root were promoted above via
           parent children; scene root promotion handled below */
      }else roots.push(map[i]);});
    sc.nodes=roots;});
  (json.skins||[]).forEach(function(sk){
    sk.joints=(sk.joints||[]).filter(function(i){
      return !remove[i]}).map(remapIdx);
    if(sk.skeleton!==undefined)
      sk.skeleton=remove[sk.skeleton]?undefined:map[sk.skeleton];});
  (json.animations||[]).forEach(function(an){
    an.channels=(an.channels||[]).filter(function(ch){
      return !remove[ch.target.node]});
    an.channels.forEach(function(ch){
      ch.target.node=map[ch.target.node]});});
  return {json:json,map:map}}
/* bind pose locals: Mixamo T-pose / v2fun neutral, natural leg
   stance via legAlign, wrist + fingers straightened in bind pose.
   IBMs stay original so baked animation skinning is unchanged;
   finger nodes have no animation channel, so straight fingers
   persist while the clip plays. */
function bindLocals(m,preset){
  var P=preset==="mixamo"?
    {legL:0,legR:0,kneeL:.02,kneeR:.02,armL:0,armR:0,elbL:0,
     elbR:0,armOut:1.52,lean:0,twist:0}:
    {legL:0,legR:0,kneeL:.08,kneeR:.08,armL:0,armR:0,elbL:.3,
     elbR:.3,armOut:.16,lean:.02,twist:0};
  var pose=MC.computePose(m,P,true);
  var locals=pose.locals.map(function(l){
    return {t:l.t.slice(),q:l.q.slice(),s:l.s.slice()}});
  var byName={};
  m.nodes.forEach(function(n,i){byName[stripPrefix(n.name)]=i});
  function posOf(name){var i=byName[name];if(i===undefined)return null;
    var w=pose.world[i];return [w[12],w[13],w[14]]}
  var delta={};
  ["Left","Right"].forEach(function(side){
    var fore=posOf(side+"ForeArm"),wrist=posOf(side+"Hand"),
        mid1=posOf(side+"HandMiddle1");
    if(fore&&wrist&&mid1&&byName[side+"Hand"]!==undefined){
      var ax=cross(sub(wrist,fore),sub(mid1,wrist));
      if(vlen(ax)>1e-9)
        delta[byName[side+"Hand"]]=
          qAxis(ax,-bendRad(fore,wrist,mid1));}
    ["Thumb","Index","Middle","Ring","Pinky"].forEach(function(f){
      var j1=posOf(side+"Hand"+f+"1"),
          j2=posOf(side+"Hand"+f+"2"),
          j3=posOf(side+"Hand"+f+"3");
      if(!wrist||!j1||!j2||!j3)return;
      var ax1=cross(sub(j1,wrist),sub(j2,j1));
      if(vlen(ax1)>1e-9&&byName[side+"Hand"+f+"1"]!==undefined)
        delta[byName[side+"Hand"+f+"1"]]=
          qAxis(ax1,-bendRad(wrist,j1,j2));
      var ax2=cross(sub(j2,j1),sub(j3,j2));
      if(vlen(ax2)>1e-9&&byName[side+"Hand"+f+"2"]!==undefined)
        delta[byName[side+"Hand"+f+"2"]]=
          qAxis(ax2,-bendRad(j1,j2,j3));});});
  var cum={};
  m.order.forEach(function(i){
    var p=m.nodes[i].parent;
    var parentCum=(p!==undefined&&p>=0&&cum[p])?cum[p]:null;
    var own=delta[i]||null;
    if(own&&parentCum)cum[i]=qMul(own,parentCum);
    else if(own)cum[i]=own;
    else if(parentCum)cum[i]=parentCum;});
  m.order.forEach(function(i){
    if(!cum[i])return;
    var p=m.nodes[i].parent;
    var parentRot=(p!==undefined&&p>=0)?
      MC._math.qFromMat(pose.world[p]):[0,0,0,1];
    var parentCum=(p!==undefined&&p>=0&&cum[p])?cum[p]:[0,0,0,1];
    /* local' = parentRot^-1 * parentCum^-1 * cum * parentRot * local */
    var q=qMul(qConj(parentRot),
      qMul(qConj(parentCum),qMul(cum[i],
        qMul(parentRot,locals[i].q))));
    var l=Math.hypot(q[0],q[1],q[2],q[3])||1;
    locals[i].q=[q[0]/l,q[1]/l,q[2]/l,q[3]/l];});
  return locals}
function transformGLB(bytes,preset,m){
  var parsed=parseGLBBytes(bytes);
  var removed=removeNamedNodes(parsed.json,["SmartRigArmature"]);
  var json=removed.json,map=removed.map;
  var jointSet={};
  (json.skins&&json.skins[0]?json.skins[0].joints:[])
    .forEach(function(i){jointSet[i]=1});
  var roleByIdx={};
  Object.keys(m.map).forEach(function(role){
    roleByIdx[m.map[role]]=role});
  json.nodes.forEach(function(n,newIdx){
    var oldIdx=map.indexOf(newIdx);
    var base=stripPrefix(n.name);
    if(/^Bone_\d+$/i.test(base)&&roleByIdx[oldIdx])
      base=ROLE_NAME[roleByIdx[oldIdx]]||base;
    if(preset==="mixamo"&&jointSet[newIdx]&&
       !/skirt|hair|tail|cloth|ribbon/i.test(base))
      n.name="mixamorig:"+base;
    else n.name=base;});
  var locals=bindLocals(m,preset);
  json.nodes.forEach(function(n,newIdx){
    var oldIdx=map.indexOf(newIdx);
    if(oldIdx<0||!locals[oldIdx])return;
    if(stripPrefix(m.nodes[oldIdx].name)!==stripPrefix(n.name)&&
       !/^Bone_\d+$/i.test(stripPrefix(m.nodes[oldIdx].name)))
      return;
    n.translation=locals[oldIdx].t;
    n.rotation=locals[oldIdx].q;
    n.scale=locals[oldIdx].s;});
  var hipsIdx=-1,meshIdx=-1;
  json.nodes.forEach(function(n,i){
    if(stripPrefix(n.name)==="Hips")hipsIdx=i;
    if(n.mesh!==undefined&&meshIdx<0)meshIdx=i;});
  if(json.skins&&json.skins[0]&&hipsIdx>=0)
    json.skins[0].skeleton=hipsIdx;
  if(hipsIdx>=0&&meshIdx>=0&&hipsIdx!==meshIdx)
    json.scenes=[{name:"Scene",nodes:[hipsIdx,meshIdx]}];
  json.asset=json.asset||{version:"2.0"};
  json.asset.generator="V2FUN Engine v2027 preset "+
    (preset==="mixamo"?"Mixamo (mixamorig:*, T-pose bind, 24fps)":
      "v2fun (Mixamo-style names, Neck, skeleton=Hips, 24fps)");
  return buildGLBBytes(json,parsed.bin)}
function exportPresetGLBBytes(preset){
  var m=model();if(!m)throw new Error("chưa có model");
  var info=presetInfo();
  var out=MC.exportGLB(m,presetPoseFn(m,info),info.dur,24,
    info.clip);
  return {bytes:transformGLB(out.bytes,preset,m),info:info,
    channels:out.channels,frames:out.frames}}
function exportMixamoFBXBytes(){
  var m=model();if(!m)throw new Error("chưa có model");
  var info=presetInfo();
  var clone=Object.assign({},m);
  clone.nodes=m.nodes.map(function(n){
    var c=Object.assign({},n);
    var base=stripPrefix(n.name);
    if(m.jointNodes.indexOf(n.index)>=0&&
       !/skirt|hair|tail|cloth|ribbon/i.test(base))
      c.name="mixamorig:"+base;
    else c.name=base;
    return c});
  clone.map=MC.mapBones(clone.nodes);
  clone._legAlign=m._legAlign;
  var out=MC.exportFBX(clone,presetPoseFn(m,info),info.dur,24,
    info.clip);
  return {bytes:out.bytes,info:info,curves:out.curves,
    frames:out.frames}}
function makePresetBVH(){
  var info=presetInfo(),fps=24;
  var lines=["HIERARCHY","ROOT Hips","{","  OFFSET 0 0 0",
    "  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation"];
  function joint(name,off,indent,children){
    lines.push(indent+"JOINT "+name,indent+"{",
      indent+"  OFFSET "+off.join(" "),
      indent+"  CHANNELS 3 Zrotation Xrotation Yrotation");
    (children||[]).forEach(function(c){
      joint(c[0],c[1],indent+"  ",c[2])});
    if(!children||!children.length)
      lines.push(indent+"  End Site",indent+"  {",
        indent+"    OFFSET 0 12 0",indent+"  }");
    lines.push(indent+"}");}
  var chestKids=[
    ["Neck",[0,16,0],[["Head",[0,14,0],[]]]],
    ["LeftArm",[23,12,0],
      [["LeftForeArm",[31,0,0],[["LeftHand",[29,0,0],[]]]]]],
    ["RightArm",[-23,12,0],
      [["RightForeArm",[-31,0,0],[["RightHand",[-29,0,0],[]]]]]]];
  joint("Spine",[0,22,0],"  ",[["Chest",[0,20,0],chestKids]]);
  joint("LeftUpLeg",[11,-3,0],"  ",
    [["LeftLeg",[0,-45,0],[["LeftFoot",[0,-44,0],[]]]]]);
  joint("RightUpLeg",[-11,-3,0],"  ",
    [["RightLeg",[0,-45,0],[["RightFoot",[0,-44,0],[]]]]]);
  var frames=Math.max(2,Math.round(info.dur*fps));
  lines.push("}","MOTION","Frames: "+frames,
    "Frame Time: "+(1/fps).toFixed(7));
  function deg(r){return ((r||0)*RD).toFixed(2)}
  var stance=model()&&MC.legAlign?
    (MC.legAlign(model()).L.stanceOut||0):0.12;
  for(var f=0;f<frames;f++){
    var J=poseAt(info.clip,f/fps),P=J._params;
    var px=info.rootMode==="inplace"?0:J.pelvis[0]*100;
    var row=[px.toFixed(2),(J.pelvis[1]*100).toFixed(2),"0.00",
      "0.00",deg(P.lean),deg(P.twist),
      "0.00",deg(P.lean*.5),"0.00",
      "0.00",deg(P.lean*.3),deg(P.twist*.5),
      "0.00",deg(P.headPitch),"0.00",
      "0.00",deg(P.headPitch*.5),"0.00",
      deg(90-(P.armOutL!==undefined?P.armOutL:P.armOut)*RD),
        deg(-P.armL),"0.00",
      "0.00",deg(-P.elbL),"0.00",
      "0.00",deg(-(P.wristL||0)),"0.00",
      deg(-90+(P.armOutR!==undefined?P.armOutR:P.armOut)*RD),
        deg(-P.armR),"0.00",
      "0.00",deg(-P.elbR),"0.00",
      "0.00",deg(-(P.wristR||0)),"0.00",
      deg(Math.max(P.legOutL||0,stance)),deg(P.legL),"0.00",
      "0.00",deg(-P.kneeL),"0.00",
      "0.00",deg(P.ankleL||0),"0.00",
      deg(-Math.max(P.legOutR||0,stance)),deg(P.legR),"0.00",
      "0.00",deg(-P.kneeR),"0.00",
      "0.00",deg(P.ankleR||0),"0.00"];
    lines.push(row.join(" "));}
  return {text:lines.join("\n"),info:info,frames:frames}}
/* ---- đo tương thích trên file vừa xuất ---- */
function restJoint(back,role){
  var i=back.map[role];if(i===undefined)return null;
  var w=back.restWorld[i];return [w[12],w[13],w[14]]}
function handCurlBack(back,sideName){
  var byName={};
  back.nodes.forEach(function(n,i){
    byName[stripPrefix(n.name)]=i});
  function P(name){var i=byName[name];if(i===undefined)return null;
    var w=back.restWorld[i];return [w[12],w[13],w[14]]}
  var wrist=P(sideName+"Hand"),fore=P(sideName+"ForeArm"),
      mid1=P(sideName+"HandMiddle1");
  if(!wrist)return null;
  var curlMax=0,curlSum=0,curlN=0;
  ["Thumb","Index","Middle","Ring","Pinky"].forEach(function(f){
    var j1=P(sideName+"Hand"+f+"1"),j2=P(sideName+"Hand"+f+"2"),
        j3=P(sideName+"Hand"+f+"3");
    if(!j1||!j2||!j3)return;
    var total=(bendRad(wrist,j1,j2)+bendRad(j1,j2,j3))*RD;
    curlSum+=total;curlN++;curlMax=Math.max(curlMax,total);});
  return {curlMean:curlN?curlSum/curlN:0,curlMax:curlMax,
    wristBend:fore&&mid1?bendRad(fore,wrist,mid1)*RD:0}}
async function checkPreset(preset){
  var m=model();
  if(!m)throw new Error("chưa có model");
  var rows=[];
  function row(ok,label,detail){
    rows.push({ok:!!ok,label:label,detail:detail})}
  var glb=exportPresetGLBBytes(preset);
  var parsed=parseGLBBytes(glb.bytes),json=parsed.json;
  var names=json.nodes.map(function(n){return n.name});
  var boneCount=names.filter(function(n){
    return /^Bone_\d+$/i.test(stripPrefix(n))}).length;
  var smartCount=names.filter(function(n){
    return stripPrefix(n)==="SmartRigArmature"}).length;
  var mixamoCount=names.filter(function(n){
    return /^mixamorig:/.test(n)}).length;
  var back=MC.parseGLB(glb.bytes.buffer.slice(
    glb.bytes.byteOffset,glb.bytes.byteOffset+glb.bytes.byteLength),
    preset+"_check.glb");
  var anim=back.animations[back.animations.length-1];
  var hipsName=json.skins&&json.skins[0]&&
    json.skins[0].skeleton!==undefined?
    json.nodes[json.skins[0].skeleton].name:"thiếu";
  var rootNames=(json.scenes&&json.scenes[0]?
    json.scenes[0].nodes:[]).map(function(i){
      return json.nodes[i].name});
  var armL=restJoint(back,"armL"),foreL=restJoint(back,"foreL"),
      hipL=restJoint(back,"upLegL"),kneeL=restJoint(back,"legL"),
      ankL=restJoint(back,"footL"),toeL=restJoint(back,"toeL");
  var armAngle=armL&&foreL?Math.acos(Math.max(-1,Math.min(1,
    -(foreL[1]-armL[1])/Math.max(1e-9,
      vlen(sub(foreL,armL))))))*RD:0;
  var legSplay=hipL&&kneeL?Math.abs(Math.atan2(
    kneeL[0]-hipL[0],-(kneeL[1]-hipL[1]))*RD):0;
  var toeYaw=ankL&&toeL?Math.abs(Math.atan2(
    toeL[0]-ankL[0],toeL[2]-ankL[2])*RD):0;
  var hand=handCurlBack(back,"Left");
  if(preset==="mixamo"){
    row(mixamoCount>=21&&boneCount===0,
      "Tên xương mixamorig:*",
      mixamoCount+" xương có tiền tố mixamorig: · Bone_000 còn "+
      boneCount+" · ví dụ "+names.filter(function(n){
        return /^mixamorig:/.test(n)}).slice(0,4).join(", "));
    row(back.mappedCount>=21&&back.map.neck!==undefined,
      "Đủ 21 khớp lõi + Neck (import lại)",
      "map "+back.mappedCount+"/21 · Neck "+
      (back.map.neck!==undefined?
        back.nodes[back.map.neck].name:"THIẾU")+" · "+
      back.jointCount+" khớp skin");
    row(Math.abs(armAngle-90)<18&&legSplay>2&&legSplay<10,
      "Bind T-pose, chân stance tự nhiên (không dạng thừa, không dính)",
      "tay trái "+f1(armAngle)+"° so với phương thẳng xuống "+
      "(T-pose ≈90°) · đùi dạng "+f1(legSplay)+
      "° · mũi chân lệch "+f1(toeYaw)+"°");
    row(stripPrefix(hipsName)==="Hips",
      "skin.skeleton + scene roots",
      "skeleton = "+hipsName+" · roots ["+
      rootNames.join(", ")+"] · SmartRigArmature còn "+smartCount);
    row(anim&&Math.abs(anim.duration-glb.info.dur)<0.1,
      "Clip bake 24fps FK, "+glb.info.rootMode,
      (anim?anim.name+" "+anim.duration.toFixed(2)+"s":"thiếu clip")+
      " · "+glb.frames+" frame @24fps · "+glb.channels+
      " kênh xương · GLB "+fmtMB(glb.bytes.length));
    var fbx=exportMixamoFBXBytes();
    var dv=new DataView(fbx.bytes.buffer,fbx.bytes.byteOffset,
      fbx.bytes.byteLength);
    var version=dv.getUint32(23,true);
    var fbxBack=await MC.parseFBX(fbx.bytes.buffer.slice(
      fbx.bytes.byteOffset,fbx.bytes.byteOffset+fbx.bytes.byteLength),
      "mixamo_check.fbx");
    row(version===7400&&fbxBack.mappedCount>=21&&
        fbxBack.map.neck!==undefined,
      "FBX binary 7400, Y-up cm, import lại",
      "version "+version+" · map "+fbxBack.mappedCount+
      "/21 · Neck "+(fbxBack.map.neck!==undefined?"có":"THIẾU")+
      " · kích thước "+fbxBack.bounds.size.map(function(v){
        return v.toFixed(2)}).join("×")+" m · clip "+
      (fbxBack.animations[0]?
        fbxBack.animations[0].name+" "+
        fbxBack.animations[0].duration.toFixed(2)+"s":"thiếu")+
      " · FBX "+fmtMB(fbx.bytes.length)+
      " · bind FBX giữ A-pose gốc của file (T-pose nằm ở bản GLB)");
  }else{
    row(boneCount===0&&mixamoCount===0,
      "Tên xương kiểu Mixamo, không Bone_000",
      "Bone_000 còn "+boneCount+" · tiền tố mixamorig: còn "+
      mixamoCount+" · ví dụ "+names.slice(0,4).join(", "));
    row(back.map.neck!==undefined&&back.mappedCount>=21,
      "Có Neck riêng + đủ 21 khớp lõi (import lại)",
      "map "+back.mappedCount+"/21 · Neck "+
      (back.map.neck!==undefined?
        back.nodes[back.map.neck].name:"THIẾU"));
    row(hipsName==="Hips"&&rootNames.length===2&&
        rootNames[0]==="Hips"&&smartCount===0,
      "skin.skeleton=Hips · roots [Hips, Mesh] · không SmartRigArmature",
      "skeleton = "+hipsName+" · roots ["+rootNames.join(", ")+
      "] · SmartRigArmature còn "+smartCount);
    row(legSplay>2&&legSplay<10&&toeYaw<12&&hand&&hand.curlMean<25,
      "Tư thế nghỉ đã sửa: chân stance tự nhiên, mũi chân gần trước, tay căn thẳng",
      "đùi dạng "+f1(legSplay)+"° · mũi chân lệch "+f1(toeYaw)+
      "° · cổ tay gập "+(hand?f1(hand.wristBend):"?")+
      "° · ngón co TB/max "+(hand?Math.round(hand.curlMean)+
      "/"+Math.round(hand.curlMax):"?")+
      "° ở bind pose (file gốc v1: ngón co TB ~58-61°)");
    row(anim&&Math.abs(anim.duration-glb.info.dur)<0.1,
      "Clip bake 24fps, import lại đối chiếu",
      (anim?anim.name+" "+anim.duration.toFixed(2)+"s":"thiếu clip")+
      " · "+glb.frames+" frame @24fps · "+back.jointCount+
      " khớp · GLB "+fmtMB(glb.bytes.length));
    var bvh=makePresetBVH();
    var joints=(bvh.text.match(/JOINT (\w+)/g)||[])
      .map(function(s){return s.slice(6)});
    row(bvh.text.indexOf("ROOT Hips")>=0&&
        joints.indexOf("Neck")>=0&&
        joints.indexOf("LeftUpLeg")>=0&&
        bvh.text.indexOf("Bone_")<0,
      "BVH ngoài cho v2fun (24fps)",
      bvh.frames+" frame @24fps · khớp "+joints.join(", ")+
      " · không Bone_000 · nạp BVH ngoài ở panel CMU Library");
  }
  renderCheck(preset,rows,glb);
  return rows}
function renderCheck(preset,rows,glb){
  var el=$(preset==="mixamo"?"mixamoCheckList":"v2funCheckList");
  var passed=rows.filter(function(r){return r.ok}).length;
  el.innerHTML=rows.map(function(r){
    return '<div class="testrow"><span class="st '+
      (r.ok?"pass":"fail")+'">'+(r.ok?"✓ PASS":"✗ FAIL")+
      "</span><div><b>"+esc(r.label)+
      '</b><span class="dt">'+esc(r.detail)+
      "</span></div></div>"}).join("");
  $("pipeStatus").textContent="Preset "+
    (preset==="mixamo"?"Mixamo":"v2fun")+": "+passed+"/"+
    rows.length+" mục tương thích PASS · clip "+
    glb.info.label+" "+glb.info.dur.toFixed(1)+"s @24fps · "+
    glb.info.rootMode+" · đo trên file vừa xuất + import lại, "+
    new Date().toLocaleTimeString("vi-VN");
  $("pipeSummary").textContent="3 ĐƯỜNG · MIXAMO/V2FUN "+passed+
    "/"+rows.length;
  return passed}
function saveBytes(name,bytes,type){
  download(name,new Blob([bytes],{type:type}))}
function bind(id,fn){
  var el=$(id);if(el)el.addEventListener("click",function(){
    try{var r=fn();if(r&&r.catch)r.catch(function(e){
      $("pipeStatus").textContent="Lỗi: "+e.message;});}
    catch(e){$("pipeStatus").textContent="Lỗi: "+e.message;}})}
document.querySelectorAll("[data-pipe-go]").forEach(function(b){
  b.addEventListener("click",function(){
    var el=$(b.dataset.pipeGo);
    if(el)el.scrollIntoView({behavior:"smooth",block:"start"});});});
bind("btnPipeManifest",function(){
  if(window.__v2github)
    download("v2fun-hq-mocap-manifest.json",
      JSON.stringify(window.__v2github.hqManifest(),null,2),
      "application/json");});
bind("btnPipeGlb24",function(){
  var out=exportPresetGLBBytes("v2fun");
  saveBytes(presetBase()+"_v2fun_"+out.info.clip+"_24fps.glb",
    out.bytes,"model/gltf-binary");});
bind("btnPresetMixamoGlb",function(){
  var out=exportPresetGLBBytes("mixamo");
  saveBytes(presetBase()+"_mixamo_"+out.info.clip+"_24fps.glb",
    out.bytes,"model/gltf-binary");
  return checkPreset("mixamo")});
bind("btnPresetMixamoFbx",function(){
  var out=exportMixamoFBXBytes();
  saveBytes(presetBase()+"_mixamo_"+out.info.clip+"_24fps.fbx",
    out.bytes,"application/octet-stream");
  return checkPreset("mixamo")});
bind("btnCheckMixamo",function(){return checkPreset("mixamo")});
bind("btnPresetV2funGlb",function(){
  var out=exportPresetGLBBytes("v2fun");
  saveBytes(presetBase()+"_v2fun_"+out.info.clip+"_24fps.glb",
    out.bytes,"model/gltf-binary");
  return checkPreset("v2fun")});
bind("btnPresetV2funBvh",function(){
  var bvh=makePresetBVH();
  download(presetBase()+"_v2fun_"+bvh.info.clip+"_24fps.bvh",
    bvh.text,"text/plain");
  return checkPreset("v2fun")});
bind("btnCheckV2fun",function(){return checkPreset("v2fun")});
window.__pipeline={checkPreset:checkPreset,
  exportPresetGLBBytes:exportPresetGLBBytes,
  exportMixamoFBXBytes:exportMixamoFBXBytes,
  makePresetBVH:makePresetBVH};
/* tự đo tương thích cả 2 preset khi model sẵn sàng */
var tries=0;
var timer=setInterval(function(){
  tries++;
  if(model()&&window.__v2github){
    clearInterval(timer);
    checkPreset("mixamo").then(function(){
      return checkPreset("v2fun")}).catch(function(e){
        $("pipeStatus").textContent=
          "Lỗi đo tương thích preset: "+e.message;});
  }else if(tries>40)clearInterval(timer);
},900);
})();
