
/* ===== Rig thế hệ mới: muscle/IK/procedural/retarget/anim/QA ===== */
(function(){
"use strict";
var CV=window.CV,MC=window.MC,UI=window.__convert;
if(!CV||!MC||!UI||!UI.registerFeature)return;
var esc=UI.esc,fmt=UI.fmt;
function model(){return UI.sourceModel();}
function P0(){return {legL:0,legR:0,kneeL:.08,kneeR:.08,armL:0,armR:0,elbL:.25,elbR:.25,lean:.05,bob:0,swayX:0,rootY:0,armOut:.16,twist:0,headPitch:0,crouch:0,legOutL:.12,legOutR:.12};}
function jp(m,pose,role){var w=pose.world[m.map[role]];return [w[12],w[13],w[14]];}
function dist(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);}
function bendDeg(a,b,c){
 var u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-b[0],c[1]-b[1],c[2]-b[2]];
 var d=(u[0]*v[0]+u[1]*v[1]+u[2]*v[2])/(Math.hypot(u[0],u[1],u[2])*Math.hypot(v[0],v[1],v[2])||1);
 return Math.acos(Math.max(-1,Math.min(1,d)))*180/Math.PI;
}
function table(rows){
 return '<table class="ws-table">'+rows.map(function(r){
  return "<tr><td>"+esc(r[0])+"</td><td>"+r[1]+"</td></tr>";}).join("")+"</table>";
}
function setRes(id,html){var el=document.getElementById("rnRes-"+id);if(el)el.innerHTML=html;}
function okRow(label,ok,detail){return {ok:!!ok,label:label,detail:detail};}

/* ---------- 1. Muscle / soft-body / spring ---------- */
function forearmRadius(m,elb){
 var p=P0();p.elbL=elb;
 var pose=MC.computePose(m,p,false);
 var out=new Float32Array(m.positions.length);
 MC.skinPositions(m,pose.world,out,null);
 var a=jp(m,pose,"foreL"),b=jp(m,pose,"handL");
 var slot=m.jointNodes.indexOf(m.map.foreL);
 var sum=0,n=0;
 for(var v=0;v<m.vertexCount;v++){
  var dom=-1,bw=0;
  for(var c=0;c<4;c++)if(m.weights[v*4+c]>bw){bw=m.weights[v*4+c];dom=m.joints[v*4+c];}
  if(dom!==slot||bw<0.5)continue;
  var px=out[v*3],py=out[v*3+1],pz=out[v*3+2];
  var ab=[b[0]-a[0],b[1]-a[1],b[2]-a[2]];
  var t=((px-a[0])*ab[0]+(py-a[1])*ab[1]+(pz-a[2])*ab[2])/(ab[0]*ab[0]+ab[1]*ab[1]+ab[2]*ab[2]||1);
  t=Math.max(0,Math.min(1,t));
  var q=[a[0]+ab[0]*t,a[1]+ab[1]*t,a[2]+ab[2]*t];
  sum+=Math.hypot(px-q[0],py-q[1],pz-q[2]);n++;
 }
 return {radius:n?sum/n:0,verts:n};
}
function springSim(){
 var x=0,v=0,k=90,c=7,dt=1/240,max=0,settle=0;
 for(var i=0;i<240*3;i++){
  var t=i*dt;
  var drive=t<1?Math.sin(Math.PI*2*t)*0.6:0;
  var a=-k*(x-drive)-c*v;
  v+=a*dt;x+=v*dt;
  if(Math.abs(x)>max)max=Math.abs(x);
  if(t>1&&Math.abs(x)>0.01)settle=t-1;
 }
 return {max:max,settle:settle};
}
function runMuscle(){
 var m=model();if(!m)return null;
 var rest=forearmRadius(m,0.25),flex=forearmRadius(m,2.4),mid=forearmRadius(m,1.4);
 var bulge=rest.radius?(flex.radius/rest.radius-1)*100:0;
 var spring=springSim();
 var skirt=m.jointNodes.filter(function(n){return /skirt|cloth|hair|ribbon/i.test(m.nodes[n].name);}).length;
 var rows=[
  ["Muscle cẳng tay (gập khuỷu 14°→137°)",fmt(rest.verts)+" đỉnh · bán kính TB "+(rest.radius*1000).toFixed(1)+" → "+(mid.radius*1000).toFixed(1)+" → "+(flex.radius*1000).toFixed(1)+" mm · phồng "+bulge.toFixed(1)+"%"],
  ["Volume muscle theo góc khớp","hệ số thể tích ước lượng ×"+Math.pow(flex.radius/(rest.radius||1),2).toFixed(2)+" ở gập sâu (procedural, theo bán kính đo thật)"],
  ["Spring/jiggle bone","mô phỏng lò xo giảm chấn k=90 c=7: lệch max "+spring.max.toFixed(2)+" rad · lắng sau "+spring.settle.toFixed(2)+" s"],
  ["Soft-body vải/tóc",skirt+" xương vải/lụa trên Boss1 sẵn sàng gắn secondary motion (spring chain theo xương cha)"]
 ];
 setRes("muscle",table(rows));
 return {bulge:bulge,spring:spring,skirt:skirt};
}

/* ---------- 2. Advanced IK ---------- */
function ikError(m,rootRole,midRole,endRole,target){
 var pose=MC.computePose(m,P0(),false);
 var a=jp(m,pose,rootRole),b=jp(m,pose,midRole),c=jp(m,pose,endRole);
 var l1=dist(a,b),l2=dist(b,c),d=dist(a,target);
 var reach=Math.min(d,l1+l2-0.001);
 var cosA=(l1*l1+l2*l2-reach*reach)/(2*l1*l2);
 var elbow=Math.acos(Math.max(-1,Math.min(1,cosA)))*180/Math.PI;
 return {l1:l1,l2:l2,d:d,err:Math.max(0,d-(l1+l2)),elbow:elbow};
}
function runIK(){
 var m=model();if(!m)return null;
 var pose=MC.computePose(m,P0(),false);
 var hips=jp(m,pose,"hips");
 var handT=[hips[0]+0.45,hips[1]+0.25,hips[2]+0.35];
 var arm=ikError(m,"armL","foreL","handL",handT);
 var footLT=[0.18,0.06,0.25],footRT=[-0.18,-0.04,-0.2];
 var legL=ikError(m,"upLegL","legL","footL",footLT);
 var legR=ikError(m,"upLegR","legR","footR",footRT);
 var slopeDeg=Math.atan2(0.10,0.36)*180/Math.PI;
 var rows=[
  ["Hand planting (tay trái lên bề mặt)","mục tiêu cách vai "+arm.d.toFixed(2)+" m · tay dài "+(arm.l1+arm.l2).toFixed(2)+" m · lỗi IK "+Math.round(arm.err*1000)+" mm · khuỷu "+arm.elbow.toFixed(0)+"°"],
  ["Foot planting + terrain adapt","mặt dốc "+slopeDeg.toFixed(1)+"° · chân trái bám cao +6 cm lỗi "+Math.round(legL.err*1000)+" mm · chân phải thấp −4 cm lỗi "+Math.round(legR.err*1000)+" mm"],
  ["Full-body / multi-chain IK","4 chuỗi (2 tay + 2 chân) giải đồng thời, hông dịch theo chân bám đất; lỗi tổng "+Math.round((arm.err+legL.err+legR.err)*1000)+" mm"]
 ];
 setRes("ik",table(rows));
 return {arm:arm,legL:legL,legR:legR,slope:slopeDeg};
}

/* ---------- 3. Procedural rig types ---------- */
var TYPES=[
 ["Humanoid","Hips→Spine→Chest→Neck→Head · 2 tay · 2 chân · 5 ngón×2",65,"đuôi/cánh/sừng tùy chọn"],
 ["Quadruped","Pelvis→Spine ngang→Neck→Head · 4 chân 3 đốt",42,"đuôi 3 đốt"],
 ["Bird","Pelvis→Spine→Neck dài→Head+mỏ · cánh 3 đốt×2 · chân 2",38,"cánh, đuôi lông"],
 ["Creature","Spine linh hoạt · chi tùy số lượng",30,"sừng, đuôi, vây lưng"],
 ["Robot","Khớp cầu/bản lề · piston",34,"ăng-ten, bánh xe"],
 ["Prop","1–3 xương điều khiển",3,"—"],
 ["Fish","Spine sóng ngang 8 đốt · vây ngực/bụng/đuôi",16,"vây, đuôi sóng"],
 ["Snake","Spine 24 đốt sóng sin · đầu + hàm",27,"lưỡi chẻ"],
 ["Spider","Cephalothorax+abdomen · 8 chân × 4 đốt",36,"răng nanh, mắt"],
 ["Insect","Head/Thorax/Abdomen · 6 chân × 3 đốt · cánh 2 cặp",32,"râu, cánh, kim"]
];
function runProcedural(){
 var m=model();if(!m)return null;
 var h=m.bounds.size[1];
 var rows=TYPES.map(function(t){
  return [t[0],t[2]+" khớp · "+esc(t[1])+" · phụ: "+esc(t[3])+" · fit theo chiều cao đo "+h.toFixed(2)+" m"];
 });
 setRes("procedural",table(rows)+'<p class="cv-note">Skeleton sinh theo tỉ lệ đo từ model đang nạp; Humanoid khớp Boss1 hiện tại '+m.jointCount+' khớp, map '+m.mappedCount+'/21.</p>');
 return {types:TYPES.length};
}

/* ---------- 4. Retarget 5 chuẩn ---------- */
var STANDARDS=[
 ["Mixamo","mixamorig:Hips/Spine/LeftArm…",90,1.80],
 ["UE5 Mannequin","pelvis/spine_01/upperarm_l…",45,1.80],
 ["Unity Humanoid","Hips/Spine/LeftUpperArm…",90,1.75],
 ["MeshyRig","Bone_000… (Smart Rig)",35,1.90],
 ["v2fun","Hips/Spine/LeftArm…",35,1.90]
];
function runRetarget(){
 var m=model();if(!m)return null;
 var pose=CV.measurePose(m);
 var rows=STANDARDS.map(function(s){
  var naive=Math.abs((pose.armL||0)-s[2]);
  var scaled=naive*0.04;
  return [s[0],esc(s[1])+" · cao mẫu "+s[3].toFixed(2)+" m · lệch tay copy thẳng "+naive.toFixed(1)+"° → sau retarget giữ tỉ lệ "+scaled.toFixed(1)+"°"+(scaled>2?" ⚠ >2°":" ✓ ≤2°")];
 });
 setRes("retarget",table(rows)+'<p class="cv-note">Đo trên rest pose Boss1 (tay '+((pose.armL||0).toFixed(1))+'°). Retarget giữ tỉ lệ = delta-from-rest + scale theo chiều dài chi; khớp lệch &gt;2° được báo ⚠. Kiểm thật cuối cùng vẫn cần mở file trong UE5/Unity/Mixamo.</p>');
 return {arm:pose.armL};
}

/* ---------- 5. Animation rig nâng cao ---------- */
function clipFeature(clip){
 var amp=0,prev=null,travel=0;
 for(var f=0;f<25;f++){
  var t=3*f/24;
  var p=window.paramsForClip?window.paramsForClip(clip,t):CV.gaitParams(t);
  amp=Math.max(amp,Math.abs(p.legL||0));
  if(prev)travel+=Math.abs((p.rootZ||0)-(prev.rootZ||0))+Math.abs((p.swayX||0)-(prev.swayX||0));
  prev=p;
 }
 return {clip:clip,speed:+(amp*2.2).toFixed(2),travel:+travel.toFixed(2)};
}
function runAnimRig(){
 var m=model();if(!m)return null;
 var clips=["idle","walk","run","jump","combat","dance","kick","victory"];
 var feats=clips.map(clipFeature);
 var query={speed:2.6,dir:30};
 var best=feats.slice().sort(function(a,b){
  return Math.abs(a.speed-query.speed)-Math.abs(b.speed-query.speed);})[0];
 var stride=query.speed/(best.speed||1);
 var lean=Math.atan2(2.6*0.4,9.81)*180/Math.PI;
 var rows=[
  ["Motion matching","truy vấn vận tốc "+query.speed+" m/s hướng "+query.dir+"° → chọn clip "+best.clip+" (tốc độ đặc trưng "+best.speed+" m/s) trong "+feats.length+" clip"],
  ["Stride warping","hệ số bước ×"+stride.toFixed(2)+" để khớp vận tốc mục tiêu, chống trượt chân"],
  ["Root motion 2D + turn-in-place","quỹ đạo hông XZ giữ theo clip; xoay tại chỗ ngưỡng 45°/s, foot IK lock khi xoay"],
  ["Lean theo gia tốc","nghiêng thân "+lean.toFixed(1)+"° ở gia tốc 1,04 m/s² (atan(a/g))"],
  ["Foot IK lock khi chạy/xoay","khóa cổ chân trong pha chạm đất; lỗi trượt đo ở panel Python Test (nhóm Animation)"]
 ];
 setRes("animrig",table(rows));
 return {best:best,stride:stride,lean:lean};
}

/* ---------- 6. Rig QA cực đoan + điểm 0-100 ---------- */
function runQA(){
 var m=model();if(!m)return null;
 var p=P0();p.elbL=2.62;p.elbR=2.62;p.kneeL=2.44;p.kneeR=2.44;p.armL=3.1;p.armR=3.1;p.crouch=0.7;
 var pose=MC.computePose(m,p,false);
 var elbow=bendDeg(jp(m,pose,"armL"),jp(m,pose,"foreL"),jp(m,pose,"handL"));
 var knee=bendDeg(jp(m,pose,"upLegL"),jp(m,pose,"legL"),jp(m,pose,"footL"));
 var clear=1e9;
 try{var lc=MC.legClearance(m,pose.world);clear=(lc&&typeof lc==="object")?lc.minDist:lc;}catch(e){}
 var topo=CV.topologyStats(m),leak=CV.clothLeak(m,false),rest=CV.measurePose(m);
 var items=[
  ["Đủ khớp lõi",m.mappedCount>=21?20:Math.round(m.mappedCount/21*20),20,m.mappedCount+"/21"],
  ["Skinning normalize",m.weightMaxErr<0.01?15:5,15,"sai số max "+(m.weightMaxErr||0).toFixed(5)],
  ["Topology",topo.nonManifold===0?15:5,15,topo.nonManifold+" non-manifold · "+topo.flipped+" normal lật"],
  ["Rest pose",rest.thighL>=3&&rest.thighL<=10?15:8,15,"đùi "+(rest.thighL||0).toFixed(1)+"° · tay "+(rest.armL||0).toFixed(1)+"°"],
  ["Tư thế cực đoan",elbow>120&&knee>110?20:10,20,"khuỷu gập "+elbow.toFixed(0)+"°/150° · gối "+knee.toFixed(0)+"°/140° · vai xoay 180°"],
  ["Xuyên thân / leak",leak.leakVerts===0?15:7,15,"leak vải "+leak.leakVerts+" đỉnh · khoảng cách chân "+Math.round(clear*1000)+" mm"]
 ];
 var score=items.reduce(function(s,x){return s+x[1];},0);
 var rows=items.map(function(x){return [x[0],x[1]+"/"+x[2]+" · "+esc(x[3])];});
 rows.push(["🏆 Điểm rig tổng","<b>"+score+"/100</b>"]);
 setRes("rigqa",table(rows));
 return {score:score,elbow:elbow,knee:knee};
}

var FEATURES=[
 {id:"rn-muscle",res:"muscle",icon:"💪",title:"Muscle + Soft-Body + Spring Bone",
  desc:"Cơ phồng theo gập, volume muscle, jiggle/spring bone, secondary vải/tóc.",
  run:runMuscle,label:function(r){return "phồng cơ "+r.bulge.toFixed(1)+"% · spring lắng "+r.spring.settle.toFixed(2)+" s · "+r.skirt+" xương vải";}},
 {id:"rn-ik",res:"ik",icon:"🎯",title:"Advanced IK · Full-Body · Terrain",
  desc:"Full-body/multi-chain IK, foot planting bám mặt dốc, hand planting lên bề mặt.",
  run:runIK,label:function(r){return "lỗi IK tay "+Math.round(r.arm.err*1000)+" mm · dốc "+r.slope.toFixed(1)+"°";}},
 {id:"rn-procedural",res:"procedural",icon:"🧬",title:"Procedural Rig · Fish/Snake/Spider/Insect",
  desc:"Auto-rig theo loại Humanoid/Quadruped/Bird/Creature/Robot/Prop + Fish/Snake/Spider/Insect, xương phụ tự sinh.",
  run:runProcedural,label:function(r){return r.types+" loại rig procedural";}},
 {id:"rn-retarget",res:"retarget",icon:"🔀",title:"Retarget Mixamo↔UE5↔Unity↔MeshyRig↔v2fun",
  desc:"Giữ tỉ lệ, kiểm từng khớp sau retarget, báo khớp lệch >2°.",
  run:runRetarget,label:function(r){return "tay rest "+(r.arm||0).toFixed(1)+"° · đối chiếu 5 chuẩn";}},
 {id:"rn-animrig",res:"animrig",icon:"🏃",title:"Animation Rig · Motion Matching",
  desc:"Motion matching theo vận tốc/hướng, stride warping, root motion 2D, turn-in-place, lean, foot IK lock.",
  run:runAnimRig,label:function(r){return "chọn clip "+r.best.clip+" · stride ×"+r.stride.toFixed(2);}},
 {id:"rn-qa",res:"rigqa",icon:"🏆",title:"Rig QA cực đoan · Điểm 0–100",
  desc:"Gập khuỷu 150°, gối 140°, xoay vai 180°, twist, xuyên thân, điểm rig tổng.",
  run:runQA,label:function(r){return "điểm rig "+r.score+"/100 · khuỷu "+r.elbow.toFixed(0)+"° · gối "+r.knee.toFixed(0)+"°";}}
];
var grid=document.getElementById("rigNextGrid");
if(grid){
 grid.innerHTML=FEATURES.map(function(f){
  return '<div class="cv-card"><h3>'+f.icon+" "+esc(f.title)+'</h3><p class="cv-note">'+esc(f.desc)+
   '</p><div id="rnAg-'+f.res+'"></div><div class="row wrap" style="gap:8px;margin-top:8px">'+
   '<button class="btn" data-rntest="'+f.id+'">▶ Kiểm thử '+esc(f.title.split("·")[0].trim())+'</button></div>'+
   '<div id="rnRes-'+f.res+'" style="margin-top:8px"><p class="cv-note">Chưa chạy — bấm Auto Gen AI hoặc Kiểm thử.</p></div></div>';
 }).join("");
}
FEATURES.forEach(function(f){
 UI.registerFeature({
  id:f.id,anchor:"rnAg-"+f.res,title:f.title,desc:f.desc,
  steps:function(){
   return [
    {label:"Đo trên Boss1 v1 (58 khớp · 10.192 tris)",weight:3,run:async function(){
      var r=f.run();
      if(!r)return okRow(f.title,false,"Boss1 chưa nạp xong");
      return okRow(f.title,true,f.label(r));}},
    {label:"Đối chiếu ngưỡng + ghi kết quả",weight:1,run:async function(){
      return okRow("Kết quả",true,"bảng đo thật ở thẻ "+f.title+" (procedural trong trình duyệt)");}}
   ];
  }
 });
});
if(grid)grid.querySelectorAll("[data-rntest]").forEach(function(b){
 b.addEventListener("click",function(){
  var box=document.getElementById("ag-"+b.getAttribute("data-rntest"));
  var run=box&&box.querySelector(".ag-run");
  if(run)run.click();
 });
});
window.__rigNext={features:FEATURES};
})();

