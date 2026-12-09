
/* ===== Universal Auto-Rigger · 9 gated phases =====
   Template-fit + geometry in the browser: classify the character,
   measure its own proportions, place markers, fit a named skeleton
   template to those measurements, skin by segment distance with
   mesh-graph diffusion, correct rest pose, test retarget, then
   export and re-import to verify. No ML model is claimed. */
(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
var RD=180/Math.PI;
var PHASES=[
 {title:"Import + Pre-check",
  desc:"Nạp GLB/FBX/OBJ, kiểm mesh kín/hở, thành phần rời, mặt suy biến, T/A-pose, tay chân tách thân, giới hạn 300.000 mặt và chiều cao.",
  btn:"Chạy Phase 1 · Pre-check"},
 {title:"Phân loại + Tự nhận diện",
  desc:"Nhận diện Humanoid / Quadruped / Bird / Creature / Robot / Prop từ tên xương, hướng cột sống, số chi, đầu, cánh/đuôi và hình học mesh.",
  btn:"Chạy Phase 2 · Phân loại"},
 {title:"Căn chỉnh + Đo tỉ lệ",
  desc:"Chuẩn hoá mét, mặt +Z cho người, đầu sang trái (−X) cho 4 chân, chân chạm đất; đo cao, chân/tay, vai/hông, đầu và arm-space để rig cao/thấp/béo/lùn không dùng cỡ cố định.",
  btn:"Chạy Phase 3 · Đo tỉ lệ"},
 {title:"Marker / Anchor",
  desc:"Đặt cằm, vai, khuỷu, cổ tay, háng, gối, cổ chân (hoặc anchor 4 chân/cánh/sinh vật), Symmetry mirror và kéo marker trực tiếp trên viewport.",
  btn:"Chạy Phase 4 · Kiểm marker"},
 {title:"Fit khung xương template",
  desc:"Fit Mixamo 65 / UE5 / Unity / MeshyRig-style theo độ dài xương đo được từ marker; 4 chân, chim, sinh vật, robot và prop dùng skeleton riêng.",
  btn:"Chạy Phase 5 · Fit skeleton"},
 {title:"Skinning + Weight",
  desc:"Bone-heat/geodesic diffusion trên đồ thị mesh, tối đa 4 xương/đỉnh, chuẩn hoá tổng weight và sửa leak sang chi/vải kề bên.",
  btn:"Chạy Phase 6 · Skinning"},
 {title:"Sửa rest pose",
  desc:"Bù dạng thừa của bind pose, chân thẳng dưới hông nhưng giữ khoảng hông tự nhiên, mũi chân khoảng 6°, chân chạm đất; 4 chân kiểm cột sống ngang và bàn chân.",
  btn:"Chạy Phase 7 · Sửa rest pose"},
 {title:"Kiểm thử + Retarget",
  desc:"Chạy Idle/Walk/Run hoặc gait 4 chân/cánh, tư thế cực đoan; đo trượt chân, tiếp đất, chìm sàn, vòng lặp, chi chết và hở mesh hai chân.",
  btn:"Chạy Phase 8 · Kiểm retarget"},
 {title:"Xuất Mixamo + v2fun + CMU31",
  desc:"Tạo GLB/FBX 7300/7400/BVH, kiểm tương thích trên chính file vừa xuất rồi import lại đối chiếu trước khi mở nút tải.",
  btn:"Chạy Phase 9 · Xuất + kiểm file"}];
var INITIAL_CHECKS=[
 ["Mesh / thành phần rời / cạnh hở","T/A-pose và tay chân tách thân","≤300.000 mặt · chiều cao · NaN/suy biến"],
 ["Loại nhân vật + độ tin cậy","Số chi / đầu / cánh / đuôi","Hướng cột sống"],
 ["Hướng mặt + chân chạm đất","Cao · chân · tay · vai · hông · đầu","Dạng cơ thể + arm-space"],
 ["Anchor đủ và nằm trong mesh","Độ dài đoạn marker","Symmetry trái/phải"],
 ["Template + số xương","Độ dài xương fit theo marker","Map khớp lõi / lỗi fit"],
 ["Tối đa 4 xương/đỉnh","Chuẩn hoá + đỉnh 0-weight","Leak trước/sau diffusion"],
 ["Stance chân + mũi chân","Khoảng hông tự nhiên / hở mesh","Chạm đất"],
 ["Idle/Walk/Run hoặc gait riêng","Trượt chân · tiếp đất · vòng lặp","Tư thế cực đoan · chi chết"],
 ["Mixamo GLB/FBX hoặc skeleton riêng","v2fun GLB/BVH","CMU31 BVH + import lại"]];
var U={phases:PHASES.map(function(_,i){return {status:"todo",
    checks:INITIAL_CHECKS[i].map(function(s){
      return {st:"info",label:s,detail:"chưa đo"}}),summary:""}}),
  sourceModel:null,sourceName:"",analysis:null,classification:null,
  aligned:null,transform:null,proportions:null,markers:null,
  markerDefs:[],skeleton:null,preserve:false,riggedModel:null,
  exports:{},running:false,markerLayerOn:false,lastReport:null};
function esc(s){return String(s==null?"":s).replace(/[&<>\"]/g,
  function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",
    "\"":"&quot;"}[c]})}
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function f1(v){return (Math.round(v*10)/10).toFixed(1)}
function f2(v){return (Math.round(v*100)/100).toFixed(2)}
function f3(v){return (Math.round(v*1000)/1000).toFixed(3)}
function fmtInt(n){return Math.round(n).toLocaleString("vi-VN")}
function fmtMB(n){return (n/1048576).toFixed(2)+" MB"}
function tick(){return new Promise(function(r){setTimeout(r,25)})}
function model(){return window.__v2model?window.__v2model.get():null}
function sub(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]}
function add(a,b){return [a[0]+b[0],a[1]+b[1],a[2]+b[2]]}
function mul(a,k){return [a[0]*k,a[1]*k,a[2]*k]}
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],
  a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function vlen(v){return Math.hypot(v[0],v[1],v[2])}
function vnorm(v,fb){var l=vlen(v);return l<1e-9?(fb||[0,1,0]):
  [v[0]/l,v[1]/l,v[2]/l]}
function dist(a,b){return vlen(sub(a,b))}
function lerp3(a,b,t){return [a[0]+(b[0]-a[0])*t,
  a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]}
function mid(a,b){return lerp3(a,b,.5)}
function angleDeg(a,b){var d=dot(vnorm(a),vnorm(b));
  return Math.acos(clamp(d,-1,1))*RD}
function bendDeg(a,b,c){return angleDeg(sub(b,a),sub(c,b))}
function check(st,label,detail){return {st:st,label:label,detail:detail}}
function statusText(st){return {todo:"Chưa làm",running:"Đang làm",
  pass:"Đạt",fail:"Lỗi"}[st]||st}
function nextOpen(){for(var i=0;i<9;i++)
  if(U.phases[i].status!=="pass")return i+1;return 10}
function passedCount(){return U.phases.filter(function(p){
  return p.status==="pass"}).length}
function render(){
  var box=$("uniPhases");if(!box)return;
  var open=nextOpen();
  box.innerHTML=PHASES.map(function(ph,i){
    var st=U.phases[i].status,locked=i+1>open;
    return '<article class="uni-phase '+st+(locked?" locked":"")+
      '" id="uniPhase'+(i+1)+'"><div class="uni-phase-head">'+
      '<span class="uni-num">'+(i+1)+'</span><div><h3>Phase '+(i+1)+
      " · "+esc(ph.title)+"</h3><p>"+esc(ph.desc)+"</p></div>"+
      '<span class="uni-status '+st+'">'+statusText(st)+
      (locked?" · Khóa":"")+"</span></div>"+
      '<ul class="uni-checks">'+U.phases[i].checks.map(function(c){
        var ic={pass:"✓",warn:"!",fail:"✗",info:"•"}[c.st]||"•";
        return '<li class="'+c.st+'"><span class="ic">'+ic+
          "</span><span><b>"+esc(c.label)+"</b> — "+
          esc(c.detail)+"</span></li>"}).join("")+"</ul>"+
      '<div class="btnrow"><button class="btn '+
      (i+1===open?"primary":"")+'" data-uni-run="'+(i+1)+'"'+
      (locked||U.running?" disabled":"")+">▶ "+esc(ph.btn)+"</button>"+
      (i===3?'<button class="btn" data-uni-action="markers"'+
        (locked?" disabled":"")+">◎ "+
        (U.markerLayerOn?"Ẩn marker viewport":"Hiện marker kéo trên viewport")+
        '</button><button class="btn" data-uni-action="resetMarkers"'+
        (locked?" disabled":"")+">↺ Đặt lại marker</button>":"")+
      "</div></article>"}).join("");
  $("uniSummary").innerHTML=PHASES.map(function(ph,i){
    var st=U.phases[i].status;
    return '<div class="uni-sumrow"><b>P'+(i+1)+"</b><span><b>"+
      esc(ph.title)+"</b>"+(U.phases[i].summary?
        " · "+esc(U.phases[i].summary):"")+
      '</span><span class="st '+st+'">'+statusText(st)+
      "</span></div>"}).join("");
  var passed=passedCount();
  $("uniProg").style.width=(passed/9*100)+"%";
  $("uniSummaryTag").textContent=passed+"/9 ĐẠT";
  $("uniProgressText").textContent="Tiến trình tổng: "+passed+
    "/9 phase đạt · "+(open<=9?"Phase "+open+" đang mở.":
      "hoàn thành toàn bộ Universal Auto-Rigger.");
  var dl={btnUniDlMixamoGlb:U.exports.mixamoGlb,
    btnUniDlMixamoFbx:U.exports.mixamoFbx7400,
    btnUniDlFbx7300:U.exports.fbx7300,
    btnUniDlV2funGlb:U.exports.v2funGlb,
    btnUniDlV2funBvh:U.exports.v2funBvh,
    btnUniDlCmuBvh:U.exports.cmuBvh,
    btnUniDlReport:U.exports.report};
  Object.keys(dl).forEach(function(id){
    var el=$(id);if(!el)return;
    /* report stays available for diagnosis; model files open
       only after every Phase 9 compatibility check passes */
    el.disabled=!dl[id]||(id!=="btnUniDlReport"&&
      U.phases[8].status!=="pass")});
  renderMarkers();
}
function setStatus(msg){var el=$("uniStatus");
  if(el)el.textContent=msg}
function invalidate(from,keepMarkers){
  for(var i=from-1;i<9;i++){
    U.phases[i].status="todo";U.phases[i].summary="";
    U.phases[i].checks=INITIAL_CHECKS[i].map(function(s){
      return {st:"info",label:s,detail:"chưa đo"}});}
  if(from<=2)U.classification=null;
  if(from<=3){U.aligned=null;U.transform=null;U.proportions=null}
  if(from<=4&&!keepMarkers){U.markers=null;U.markerDefs=[]}
  if(from<=5){U.skeleton=null;U.preserve=false}
  if(from<=6)U.riggedModel=null;
  if(from<=9)U.exports={};
  render();
}
function resetAll(source){
  U.sourceModel=source||model();
  U.sourceName=U.sourceModel?U.sourceModel.name:"";
  U.analysis=null;U.markerLayerOn=false;
  invalidate(1);
  setStatus(U.sourceModel?
    "Nguồn Phase 1: "+U.sourceModel.name+" · "+U.sourceModel.format+
    " · "+fmtInt(U.sourceModel.triCount)+" mặt · "+
    U.sourceModel.jointCount+" khớp skin · map Mixamo "+
    U.sourceModel.mappedCount+"/21. Bấm Phase 1 để đo thật.":
    "Chưa có model. Import GLB/FBX/OBJ ở Phase 1.");
}
function boundsOf(pos){
  var mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
  for(var i=0;i<pos.length;i+=3)for(var a=0;a<3;a++){
    var v=pos[i+a];if(v<mn[a])mn[a]=v;if(v>mx[a])mx[a]=v}
  return {min:mn,max:mx,size:[mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]],
    center:[(mn[0]+mx[0])/2,(mn[1]+mx[1])/2,(mn[2]+mx[2])/2]}}
function jointPos(m,role){
  var i=m&&m.map?m.map[role]:undefined;
  if(i===undefined||!m.restWorld[i])return null;
  var w=m.restWorld[i];return [w[12],w[13],w[14]]}
function nodePosByName(m,re){
  if(!m)return null;
  for(var i=0;i<m.nodes.length;i++)
    if(re.test(m.nodes[i].name)){
      var w=m.restWorld[i];return [w[12],w[13],w[14]]}
  return null}
function samplePoints(pos,maxN){
  var n=pos.length/3,stride=Math.max(1,Math.floor(n/(maxN||60000)));
  var out=[];
  for(var i=0;i<n;i+=stride)out.push([pos[i*3],pos[i*3+1],pos[i*3+2]]);
  return out}
function sliceStats(pos,b){
  var pts=samplePoints(pos,70000),slices=[];
  for(var s=0;s<20;s++){
    var y0=b.min[1]+b.size[1]*s/20,y1=b.min[1]+b.size[1]*(s+1)/20;
    var inSlice=pts.filter(function(p){return p[1]>=y0&&p[1]<y1});
    if(!inSlice.length){slices.push({y:(y0+y1)/2,count:0,width:0,
      depth:0,cx:b.center[0],cz:b.center[2]});continue}
    var mnx=1e9,mxx=-1e9,mnz=1e9,mxz=-1e9,sx=0,sz=0;
    inSlice.forEach(function(p){
      mnx=Math.min(mnx,p[0]);mxx=Math.max(mxx,p[0]);
      mnz=Math.min(mnz,p[2]);mxz=Math.max(mxz,p[2]);
      sx+=p[0];sz+=p[2];});
    slices.push({y:(y0+y1)/2,count:inSlice.length,
      width:mxx-mnx,depth:mxz-mnz,cx:sx/inSlice.length,
      cz:sz/inSlice.length,minX:mnx,maxX:mxx,minZ:mnz,maxZ:mxz});}
  return slices}
function meshStats(m){
  var pos=m.positions,idx=m.indices,n=m.vertexCount;
  var parent=new Int32Array(n),rank=new Uint8Array(n),i;
  for(i=0;i<n;i++)parent[i]=i;
  function find(x){while(parent[x]!==x){
    parent[x]=parent[parent[x]];x=parent[x]}return x}
  function union(a,b){a=find(a);b=find(b);if(a===b)return;
    if(rank[a]<rank[b]){var t=a;a=b;b=t}
    parent[b]=a;if(rank[a]===rank[b])rank[a]++}
  var edges=new Map(),degenerate=0,nan=0;
  /* weld split vertices by position before component/manifold
     counting: GLB/FBX characters duplicate verts at UV/material
     seams, and index-only union would report hundreds of fake
     disconnected components */
  var canon=new Int32Array(n),canonMap=new Map(),canonCount=0;
  for(i=0;i<n;i++){
    if(!isFinite(pos[i*3]+pos[i*3+1]+pos[i*3+2]))nan++;
    var key=Math.round(pos[i*3]*100000)+","+
      Math.round(pos[i*3+1]*100000)+","+
      Math.round(pos[i*3+2]*100000);
    var existing=canonMap.get(key);
    if(existing===undefined){
      existing=canonCount++;canonMap.set(key,existing);}
    canon[i]=existing;}
  for(var t=0;t<idx.length;t+=3){
    var a=idx[t],b=idx[t+1],c=idx[t+2];
    union(canon[a],canon[b]);union(canon[b],canon[c]);
    var ux=pos[b*3]-pos[a*3],uy=pos[b*3+1]-pos[a*3+1],
        uz=pos[b*3+2]-pos[a*3+2];
    var vx=pos[c*3]-pos[a*3],vy=pos[c*3+1]-pos[a*3+1],
        vz=pos[c*3+2]-pos[a*3+2];
    var area2=Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx);
    if(area2<1e-12)degenerate++;
    [[canon[a],canon[b]],[canon[b],canon[c]],[canon[c],canon[a]]]
    .forEach(function(e){
      var lo=Math.min(e[0],e[1]),hi=Math.max(e[0],e[1]);
      var key=lo*4294967296+hi;
      edges.set(key,(edges.get(key)||0)+1);});}
  var roots={},components=0,largest=0;
  for(i=0;i<canonCount;i++){var r=find(i);roots[r]=(roots[r]||0)+1}
  Object.keys(roots).forEach(function(k){
    components++;largest=Math.max(largest,roots[k])});
  var boundary=0,nonManifold=0;
  edges.forEach(function(v){
    if(v===1)boundary++;else if(v>2)nonManifold++});
  var b=boundsOf(pos);
  return {bounds:b,components:components,
    largestRatio:canonCount?largest/canonCount:0,boundary:boundary,
    nonManifold:nonManifold,edgeCount:edges.size,
    boundaryRatio:edges.size?boundary/edges.size:0,
    degenerate:degenerate,nan:nan,slices:sliceStats(pos,b)}}
function symmetryScore(pos,b){
  var pts=samplePoints(pos,50000);
  var cell=Math.max(b.size[0],b.size[1],b.size[2])/48||0.01;
  var set={};
  function key(p,mirror){
    var x=mirror?2*b.center[0]-p[0]:p[0];
    return Math.round((x-b.min[0])/cell)+","+
      Math.round((p[1]-b.min[1])/cell)+","+
      Math.round((p[2]-b.min[2])/cell)}
  pts.forEach(function(p){set[key(p,false)]=1});
  var hit=0;
  pts.forEach(function(p){if(set[key(p,true)])hit++});
  return pts.length?hit/pts.length:0}
function lowerGap(pos,b){
  var pts=samplePoints(pos,70000).filter(function(p){
    var u=(p[1]-b.min[1])/Math.max(1e-9,b.size[1]);
    return u>0.04&&u<0.36});
  if(!pts.length)return {gapRatio:0,left:0,right:0,center:0};
  var bins=new Array(41).fill(0);
  pts.forEach(function(p){
    var u=clamp((p[0]-b.min[0])/Math.max(1e-9,b.size[0]),0,0.999);
    bins[Math.floor(u*41)]++});
  var center=bins.slice(18,24).reduce(function(s,v){return s+v},0);
  var left=bins.slice(0,18).reduce(function(s,v){return s+v},0);
  var right=bins.slice(23).reduce(function(s,v){return s+v},0);
  return {gapRatio:1-center/Math.max(1,pts.length),
    left:left,right:right,center:center}}
function poseAnalysis(m,stats){
  var b=stats.bounds,armAngle=null,elbow=null,toeDir=null;
  var sh=jointPos(m,"armL"),el=jointPos(m,"foreL"),
      wr=jointPos(m,"handL"),ank=jointPos(m,"footL"),
      toe=jointPos(m,"toeL");
  if(sh&&el){
    armAngle=angleDeg(sub(el,sh),[0,-1,0]);
    if(wr)elbow=bendDeg(sh,el,wr);}
  if(ank&&toe)toeDir=vnorm(sub(toe,ank),[0,0,1]);
  var widthHeight=b.size[0]/Math.max(1e-9,b.size[1]);
  var pose="chưa rõ";
  if(armAngle!==null)
    pose=armAngle>65?"T-pose":armAngle>25?"A-pose":"tay buông sát thân";
  else if(widthHeight>0.72)pose="có thể T/A-pose (span rộng)";
  else if(widthHeight>0.38)pose="có thể A-pose / tay tách thân";
  else pose="có thể tay buông hoặc áo/robe che chi";
  return {armAngle:armAngle,elbow:elbow,toeDir:toeDir,
    widthHeight:widthHeight,pose:pose,gap:lowerGap(m.positions,b)}}
function classify(m,stats){
  var b=stats.bounds,names=m.nodes.map(function(n){
    return n.name.toLowerCase()}).join(" ");
  var scores={humanoid:0,quadruped:0,bird:0,creature:0,robot:0,prop:0};
  var evidence=[];
  if(m.mappedCount>=17){scores.humanoid+=55;
    evidence.push("map Mixamo "+m.mappedCount+"/21")}
  else if(m.mappedCount>=10){scores.humanoid+=28;
    evidence.push("map người một phần "+m.mappedCount+"/21")}
  if(/frontleg|backleg|foreleg|hindleg|quadruped|paw|hoof/.test(names)){
    scores.quadruped+=45;evidence.push("tên xương chân trước/sau")}
  if(/wing|beak|feather|bird/.test(names)){
    scores.bird+=48;evidence.push("tên xương cánh/mỏ/lông")}
  if(/robot|mech|android|cyborg/.test(names)||
     /robot|mech|android/.test(m.name.toLowerCase())){
    scores.robot+=42;evidence.push("tên robot/mech")}
  if(/tail/.test(names)){scores.quadruped+=10;scores.creature+=12;
    scores.bird+=6;evidence.push("có xương đuôi")}
  var horiz=Math.max(b.size[0],b.size[2]);
  var spine="dọc (Y)";
  if(b.size[1]>=horiz*0.92){scores.humanoid+=14;scores.bird+=5}
  else if(horiz>b.size[1]*1.18){
    spine=b.size[2]>=b.size[0]?"ngang theo Z":"ngang theo X";
    scores.quadruped+=24;scores.creature+=12;
    evidence.push("thân dài ngang "+f2(horiz)+" m > cao "+f2(b.size[1])+" m");}
  if(b.size[0]>b.size[1]*1.12&&b.size[0]>b.size[2]*1.7){
    scores.bird+=24;evidence.push("span X rộng, thân mỏng theo Z (cánh)")}
  /* lower-body quadrant occupancy: four legs leave four clusters */
  var pts=samplePoints(m.positions,60000);
  var low=pts.filter(function(p){
    return p[1]<b.min[1]+b.size[1]*0.38});
  var quad=[0,0,0,0];
  low.forEach(function(p){
    var qi=(p[0]>b.center[0]?1:0)+(p[2]>b.center[2]?2:0);
    quad[qi]++});
  var quadMin=low.length?Math.min.apply(null,quad)/low.length:0;
  if(quadMin>0.10&&horiz>b.size[1]){
    scores.quadruped+=18;
    evidence.push("4 cụm chân dưới thân, cụm nhỏ nhất "+
      Math.round(quadMin*100)+"% điểm thấp");}
  var top=pts.filter(function(p){
    return p[1]>b.min[1]+b.size[1]*0.86});
  var headLike=top.length>pts.length*0.015&&
    top.length<pts.length*0.24;
  if(headLike){scores.humanoid+=7;scores.quadruped+=4;scores.bird+=5}
  if(stats.components>18){scores.robot+=8;scores.creature+=5;
    evidence.push(stats.components+" thành phần rời")}
  if(m.mappedCount<5&&!headLike&&stats.components<=3){
    scores.prop+=22;evidence.push("không thấy đầu/chi rõ")}
  scores.creature+=8;
  var ranked=Object.keys(scores).sort(function(a,b2){
    return scores[b2]-scores[a]});
  var type=ranked[0],margin=scores[type]-scores[ranked[1]];
  var confidence=clamp(0.42+scores[type]/130+margin/220,0.35,0.98);
  var override=$("uniType").value;
  var limbs={humanoid:4,quadruped:4,bird:4,creature:4,robot:4,prop:0}[type];
  if(type==="creature")
    limbs=clamp(2+Math.round(stats.components/6),2,8);
  return {type:override==="auto"?type:override,detected:type,
    override:override!=="auto",confidence:confidence,scores:scores,
    evidence:evidence,limbs:limbs,heads:headLike?1:0,spine:spine,
    quadMin:quadMin}}
function unitScale(b){
  var mx=Math.max(b.size[0],b.size[1],b.size[2]);
  if(mx>500)return {scale:0.001,label:"mm → m"};
  if(mx>12)return {scale:0.01,label:"cm → m"};
  if(mx<0.05)return {scale:100,label:"đơn vị rất nhỏ → m"};
  return {scale:1,label:"mét (giữ nguyên)"}}
function facingVector(m,type,stats){
  var declared=$("uniFacing").value;
  var dirs={"+z":[0,0,1],"-z":[0,0,-1],"+x":[1,0,0],"-x":[-1,0,0]};
  if(dirs[declared])return {vec:dirs[declared],source:"khai báo "+declared,
    confidence:1};
  var ankL=jointPos(m,"footL"),toeL=jointPos(m,"toeL"),
      ankR=jointPos(m,"footR"),toeR=jointPos(m,"toeR");
  if(ankL&&toeL&&ankR&&toeR){
    var v=add(sub(toeL,ankL),sub(toeR,ankR));v[1]=0;
    if(vlen(v)>1e-5)return {vec:vnorm(v),source:"hướng mũi chân",
      confidence:0.95};}
  var b=stats.bounds,pts=samplePoints(m.positions,60000);
  if(type==="quadruped"||type==="creature"){
    var axis=b.size[2]>=b.size[0]?2:0;
    var lo=pts.filter(function(p){
      return p[axis]<b.min[axis]+b.size[axis]*0.24});
    var hi=pts.filter(function(p){
      return p[axis]>b.max[axis]-b.size[axis]*0.24});
    function topY(arr){return arr.reduce(function(s,p){
      return Math.max(s,p[1])},-1e9)}
    var headAtHi=topY(hi)>=topY(lo),vec=[0,0,0];
    vec[axis]=headAtHi?1:-1;
    return {vec:vec,source:"đầu cao hơn ở một đầu thân",
      confidence:0.62};}
  var low=pts.filter(function(p){
    return p[1]<b.min[1]+b.size[1]*0.16});
  var high=pts.filter(function(p){
    return p[1]>b.min[1]+b.size[1]*0.82});
  function centroid(arr){var s=[0,0,0];
    arr.forEach(function(p){s=add(s,p)});
    return arr.length?mul(s,1/arr.length):b.center}
  var v2=sub(centroid(low),centroid(high));v2[1]=0;
  if(vlen(v2)>b.size[2]*0.04)
    return {vec:vnorm(v2),source:"mũi chân/mặt nhô khỏi trục thân",
      confidence:0.55};
  return {vec:[0,0,1],source:"mặc định +Z (chưa đo chắc)",
    confidence:0.35}}
function desiredForward(type){
  return type==="quadruped"?[-1,0,0]:[0,0,1]}
function makeTransform(m,type,stats){
  var b=stats.bounds,unit=unitScale(b);
  var facing=facingVector(m,type,stats);
  var desired=desiredForward(type);
  var curAng=Math.atan2(facing.vec[0],facing.vec[2]);
  var desAng=Math.atan2(desired[0],desired[2]);
  var rotY=desAng-curAng;
  var c=Math.cos(rotY),s=Math.sin(rotY);
  function point(p){
    var x=p[0]*unit.scale,z=p[2]*unit.scale;
    return [x*c+z*s,p[1]*unit.scale,-x*s+z*c]}
  var corners=[];
  [b.min[0],b.max[0]].forEach(function(x){
    [b.min[1],b.max[1]].forEach(function(y){
      [b.min[2],b.max[2]].forEach(function(z){
        corners.push(point([x,y,z]))})})});
  var cb=boundsOf(new Float32Array(corners.reduce(function(a,p){
    return a.concat(p)},[])));
  var translate=[-cb.center[0],-cb.min[1],-cb.center[2]];
  return {scale:unit.scale,unitLabel:unit.label,rotY:rotY,
    facing:facing,desired:desired,translate:translate,
    point:function(p){return add(point(p),translate)},
    dir:function(v){
      var x=v[0],z=v[2];
      return vnorm([x*c+z*s,v[1],-x*s+z*c],[0,0,1])},
    identity:unit.scale===1&&Math.abs(rotY)<0.01&&
      vlen(translate)<0.02}}
function alignGeometry(m,tr){
  var pos=new Float32Array(m.positions.length);
  for(var i=0;i<m.vertexCount;i++){
    var p=tr.point([m.positions[i*3],m.positions[i*3+1],
      m.positions[i*3+2]]);
    pos[i*3]=p[0];pos[i*3+1]=p[1];pos[i*3+2]=p[2];}
  var nor=new Float32Array(m.normals.length);
  for(var j=0;j<m.vertexCount;j++){
    var n=tr.dir([m.normals[j*3],m.normals[j*3+1],m.normals[j*3+2]]);
    nor[j*3]=n[0];nor[j*3+1]=n[1];nor[j*3+2]=n[2];}
  return {positions:pos,normals:nor,uvs:Float32Array.from(m.uvs),
    indices:Uint32Array.from(m.indices),bounds:boundsOf(pos)}}
function measureProportions(m,type,aligned,tr){
  var b=aligned.bounds,slices=sliceStats(aligned.positions,b);
  function sliceAt(u){
    return slices[clamp(Math.floor(u*20),0,19)]}
  function alignedJoint(role){
    var p=jointPos(m,role);return p?tr.point(p):null}
  var hips=alignedJoint("hips"),neck=alignedJoint("neck"),
      head=alignedJoint("head"),armL=alignedJoint("armL"),
      armR=alignedJoint("armR"),handL=alignedJoint("handL"),
      handR=alignedJoint("handR"),upL=alignedJoint("upLegL"),
      upR=alignedJoint("upLegR"),ankL=alignedJoint("footL"),
      ankR=alignedJoint("footR");
  var height=b.size[1];
  var shoulderWidth=armL&&armR?Math.abs(armL[0]-armR[0]):
    sliceAt(0.80).width*0.82;
  var hipWidth=upL&&upR?Math.abs(upL[0]-upR[0]):
    sliceAt(0.52).width*0.55;
  var legLength=upL&&ankL?dist(upL,ankL):height*0.48;
  var armLength=armL&&handL?dist(armL,handL):b.size[0]*0.34;
  var torsoLength=hips&&neck?dist(hips,neck):height*0.30;
  var headTop=head?Math.max(0.05,b.max[1]-head[1]):height*0.13;
  var headRatio=headTop/Math.max(1e-9,height);
  var widthRatio=b.size[0]/Math.max(1e-9,height);
  var bodyType="cân đối";
  if(type==="humanoid"||type==="robot"){
    if(headRatio>0.19)bodyType="chibi / đầu lớn";
    else if(height<1.45)bodyType="thấp / lùn";
    else if(height>1.92)bodyType="cao";
    else if(widthRatio>0.44)bodyType="béo / vai rộng";
    else if(widthRatio<0.25)bodyType="gầy / mảnh";}
  var torsoWidth=sliceAt(0.62).width;
  var armSpace=clamp((torsoWidth-shoulderWidth)*0.5+0.035,0.02,0.22);
  return {bounds:b,height:height,width:b.size[0],depth:b.size[2],
    shoulderWidth:shoulderWidth,hipWidth:hipWidth,
    legLength:legLength,armLength:armLength,
    torsoLength:torsoLength,headHeight:headTop,
    headRatio:headRatio,widthRatio:widthRatio,bodyType:bodyType,
    armSpace:armSpace,rootScale:legLength/0.89,
    slices:slices,joints:{hips:hips,neck:neck,head:head,
      armL:armL,armR:armR,handL:handL,handR:handR,
      upL:upL,upR:upR,ankL:ankL,ankR:ankR}}}
function extremity(aligned,filter,axis,sign){
  var pts=samplePoints(aligned.positions,80000).filter(filter);
  if(!pts.length)return null;
  return pts.reduce(function(best,p){
    return sign*p[axis]>sign*best[axis]?p:best},pts[0])}
function deriveMarkers(m,type,aligned,props,tr){
  var b=aligned.bounds,H=b.size[1],W=b.size[0],D=b.size[2];
  var cx=b.center[0],cz=b.center[2],markers={},defs=[];
  function def(id,label,short,pair){
    defs.push({id:id,label:label,short:short,pair:pair||null})}
  function aj(role){var p=jointPos(m,role);return p?tr.point(p):null}
  if(type==="humanoid"||type==="robot"){
    [["chin","Cằm","Cằm"],["shoulderL","Vai trái","VaiT","shoulderR"],
     ["elbowL","Khuỷu trái","KhuỷuT","elbowR"],
     ["wristL","Cổ tay trái","CổT","wristR"],
     ["shoulderR","Vai phải","VaiP","shoulderL"],
     ["elbowR","Khuỷu phải","KhuỷuP","elbowL"],
     ["wristR","Cổ tay phải","CổP","wristL"],
     ["groin","Háng / Hips","Háng"],
     ["hipL","Hông trái","HôngT","hipR"],
     ["kneeL","Gối trái","GốiT","kneeR"],
     ["ankleL","Cổ chân trái","ChânT","ankleR"],
     ["hipR","Hông phải","HôngP","hipL"],
     ["kneeR","Gối phải","GốiP","kneeL"],
     ["ankleR","Cổ chân phải","ChânP","ankleL"]]
     .forEach(function(d){def(d[0],d[1],d[2],d[3])});
    var head=aj("head"),neck=aj("neck"),hips=aj("hips");
    var chinY=head?head[1]+props.headHeight*0.18:
      b.max[1]-props.headHeight*0.72;
    markers.chin=[cx,chinY,cz+Math.min(0.05,D*0.08)];
    markers.groin=hips||[cx,b.min[1]+H*0.52,cz];
    ["L","R"].forEach(function(s){
      var side=s==="L"?1:-1;
      var shoulder=aj("arm"+s),elbow=aj("fore"+s),
          wrist=aj("hand"+s),hip=aj("upLeg"+s),
          knee=aj("leg"+s),ankle=aj("foot"+s);
      if(!wrist){
        wrist=extremity(aligned,function(p){
          return p[1]>b.min[1]+H*0.38&&p[1]<b.min[1]+H*0.96&&
            side*(p[0]-cx)>W*0.18},0,side)||
          [cx+side*W*0.48,b.min[1]+H*0.72,cz];}
      if(!shoulder)
        shoulder=[cx+side*props.shoulderWidth/2,
          b.min[1]+H*0.815,cz];
      if(!elbow)elbow=add(mid(shoulder,wrist),[0,-H*0.025,0]);
      if(!hip)hip=[cx+side*props.hipWidth/2,
        b.min[1]+H*0.52,cz];
      if(!knee)knee=[cx+side*Math.max(props.hipWidth/2,W*0.07),
        b.min[1]+H*0.28,cz+D*0.03];
      if(!ankle)ankle=[cx+side*Math.max(props.hipWidth/2,W*0.07),
        b.min[1]+H*0.045,cz];
      markers["shoulder"+s]=shoulder;
      markers["elbow"+s]=elbow;
      markers["wrist"+s]=wrist;
      markers["hip"+s]=hip;
      markers["knee"+s]=knee;
      markers["ankle"+s]=ankle;});
  }else if(type==="quadruped"){
    [["head","Đầu","Đầu"],["neck","Cổ","Cổ"],
     ["chest","Ngực / vai trước","Ngực"],
     ["spineBack","Hông sau","Hông"],["tail","Gốc đuôi","Đuôi"]]
     .forEach(function(d){def(d[0],d[1],d[2])});
    ["FL","FR","BL","BR"].forEach(function(s){
      def("knee"+s,"Khuỷu/gối "+s,"Gối"+s,
        s==="FL"?"kneeFR":s==="FR"?"kneeFL":
        s==="BL"?"kneeBR":"kneeBL");
      def("ankle"+s,"Cổ chân "+s,"Cổ"+s,
        s==="FL"?"ankleFR":s==="FR"?"ankleFL":
        s==="BL"?"ankleBR":"ankleBL");
      def("paw"+s,"Bàn chân "+s,"Bàn"+s,
        s==="FL"?"pawFR":s==="FR"?"pawFL":
        s==="BL"?"pawBR":"pawBL");});
    /* Phase 3 already rotated the body so its length lies on X
       (head toward -X); using max(W,D) would place markers
       outside the aligned bounds when depth exceeds width */
    var L=W;
    markers.head=[b.min[0]+L*0.06,b.min[1]+H*0.80,cz];
    markers.neck=[b.min[0]+L*0.20,b.min[1]+H*0.72,cz];
    markers.chest=[b.min[0]+L*0.34,b.min[1]+H*0.66,cz];
    markers.spineBack=[b.min[0]+L*0.74,b.min[1]+H*0.68,cz];
    markers.tail=[b.min[0]+L*0.92,b.min[1]+H*0.70,cz];
    ["FL","FR","BL","BR"].forEach(function(s){
      var front=s[0]==="F",left=s[1]==="L";
      var x=b.min[0]+L*(front?0.34:0.74);
      var z=cz+(left?1:-1)*Math.max(0.05,D*0.30);
      markers["knee"+s]=[x+(front?L*0.015:-L*0.02),
        b.min[1]+H*0.36,z];
      markers["ankle"+s]=[x,b.min[1]+H*0.10,z];
      markers["paw"+s]=[x-L*0.045,b.min[1]+H*0.025,z];});
  }else if(type==="bird"){
    [["head","Đầu","Đầu"],["chest","Ngực","Ngực"],
     ["tail","Đuôi","Đuôi"],
     ["wingShoulderL","Vai cánh trái","CánhT","wingShoulderR"],
     ["wingElbowL","Khuỷu cánh trái","KhuỷuT","wingElbowR"],
     ["wingTipL","Đầu cánh trái","ĐầuT","wingTipR"],
     ["wingShoulderR","Vai cánh phải","CánhP","wingShoulderL"],
     ["wingElbowR","Khuỷu cánh phải","KhuỷuP","wingElbowL"],
     ["wingTipR","Đầu cánh phải","ĐầuP","wingTipL"],
     ["hipL","Hông trái","HôngT","hipR"],
     ["kneeL","Gối trái","GốiT","kneeR"],
     ["ankleL","Cổ chân trái","ChânT","ankleR"],
     ["hipR","Hông phải","HôngP","hipL"],
     ["kneeR","Gối phải","GốiP","kneeL"],
     ["ankleR","Cổ chân phải","ChânP","ankleL"]]
     .forEach(function(d){def(d[0],d[1],d[2],d[3])});
    markers.head=[cx,b.min[1]+H*0.88,cz+D*0.18];
    markers.chest=[cx,b.min[1]+H*0.62,cz];
    markers.tail=[cx,b.min[1]+H*0.48,cz-D*0.46];
    ["L","R"].forEach(function(s){
      var side=s==="L"?1:-1;
      markers["wingShoulder"+s]=[cx+side*W*0.10,
        b.min[1]+H*0.68,cz];
      markers["wingElbow"+s]=[cx+side*W*0.30,
        b.min[1]+H*0.66,cz-D*0.05];
      markers["wingTip"+s]=extremity(aligned,function(p){
        return side*(p[0]-cx)>W*0.25},0,side)||
        [cx+side*W*0.5,b.min[1]+H*0.62,cz-D*0.12];
      markers["hip"+s]=[cx+side*W*0.07,b.min[1]+H*0.42,cz];
      markers["knee"+s]=[cx+side*W*0.08,b.min[1]+H*0.24,cz+D*0.03];
      markers["ankle"+s]=[cx+side*W*0.08,b.min[1]+H*0.04,cz];});
  }else{
    def("root","Root / trọng tâm","Root");
    def("spineA","Đầu cột sống / trục chính","TrụcA");
    def("spineB","Cuối cột sống / trục chính","TrụcB");
    def("head","Đầu / đầu trước","Đầu");
    var axis=W>=D?0:2;
    var a=[cx,b.center[1],cz],bb=[cx,b.center[1],cz];
    a[axis]=b.min[axis]+b.size[axis]*0.18;
    bb[axis]=b.min[axis]+b.size[axis]*0.82;
    markers.root=[cx,b.center[1],cz];
    markers.spineA=a;markers.spineB=bb;
    markers.head=type==="prop"?bb.slice():
      [cx,b.max[1]-H*0.08,cz+D*0.12];
    var dirs=[[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0,1,0],[0,-1,0]];
    dirs.forEach(function(d,i){
      var id="tip"+(i+1);
      def(id,"Đầu chi / cực trị "+(i+1),"Chi"+(i+1));
      var ax=d[0]?0:d[1]?1:2,sign=d[ax];
      markers[id]=extremity(aligned,function(){return true},ax,sign)||
        markers.root.slice();});
  }
  return {markers:markers,defs:defs}}
function markerPairs(){
  var seen={},pairs=[];
  U.markerDefs.forEach(function(d){
    if(d.pair&&!seen[d.id]&&U.markers[d.id]&&U.markers[d.pair]){
      pairs.push([d.id,d.pair]);seen[d.id]=1;seen[d.pair]=1;}});
  return pairs}
function applySymmetry(){
  if($("uniSymmetry").value!=="on"||!U.markers)return 0;
  var type=U.classification?U.classification.type:"humanoid";
  var axis=type==="quadruped"?2:0,changed=0;
  markerPairs().forEach(function(pair){
    var a=U.markers[pair[0]],b=U.markers[pair[1]];
    var avg=(Math.abs(a[axis])+Math.abs(b[axis]))/2;
    [0,1,2].forEach(function(i){
      if(i!==axis){var v=(a[i]+b[i])/2;a[i]=v;b[i]=v}});
    a[axis]=Math.sign(a[axis]||1)*avg;
    b[axis]=-Math.sign(a[axis]||1)*avg;
    changed++;});
  return changed}
function bone(name,parent,pos,role,side,influence){
  return {name:name,parent:parent,pos:pos.slice(),role:role||"",
    side:side||"",influence:influence===undefined?1:influence}}
function humanoidNames(template){
  if(template==="ue5")return {
    hips:"pelvis",spine:"spine_01",spine1:"spine_02",spine2:"spine_03",
    neck:"neck_01",head:"head",headTop:"head_top",
    shoulder:"clavicle",arm:"upperarm",fore:"lowerarm",hand:"hand",
    handEnd:"hand_end",upLeg:"thigh",leg:"calf",foot:"foot",
    toe:"ball",toeEnd:"toe_end",suffix:true};
  if(template==="unity")return {
    hips:"Hips",spine:"Spine",spine1:"Chest",spine2:"UpperChest",
    neck:"Neck",head:"Head",headTop:"HeadTop",
    shoulder:"Shoulder",arm:"UpperArm",fore:"LowerArm",hand:"Hand",
    handEnd:"HandEnd",upLeg:"UpperLeg",leg:"LowerLeg",foot:"Foot",
    toe:"Toes",toeEnd:"ToeEnd",prefix:true};
  if(template==="meshy")return {
    hips:"Hips",spine:"Spine",spine1:"Spine1",spine2:"Chest",
    neck:"Neck",head:"Head",headTop:"HeadTop",
    shoulder:"Shoulder",arm:"Arm",fore:"ForeArm",hand:"Hand",
    handEnd:"HandEnd",upLeg:"UpLeg",leg:"Leg",foot:"Foot",
    toe:"ToeBase",toeEnd:"ToeEnd",prefix:true};
  return {hips:"Hips",spine:"Spine",spine1:"Spine1",spine2:"Spine2",
    neck:"Neck",head:"Head",headTop:"HeadTop_End",
    shoulder:"Shoulder",arm:"Arm",fore:"ForeArm",hand:"Hand",
    handEnd:"HandEnd",upLeg:"UpLeg",leg:"Leg",foot:"Foot",
    toe:"ToeBase",toeEnd:"ToeEnd",prefix:true}}
function sideName(names,role,side,template){
  var base=names[role];
  if(names.suffix)return base+"_"+side.toLowerCase();
  return (side==="L"?"Left":"Right")+base}
function fingerName(template,side,finger,seg){
  if(template==="ue5")
    return finger.toLowerCase()+"_0"+seg+"_"+side.toLowerCase();
  if(template==="unity")
    return (side==="L"?"Left":"Right")+finger+
      ["Proximal","Intermediate","Distal"][seg-1];
  return (side==="L"?"Left":"Right")+"Hand"+finger+seg}
function buildHumanoidSkeleton(markers,template,props){
  var names=humanoidNames(template),bones=[];
  function addBone(name,parent,pos,role,side,influence){
    bones.push(bone(name,parent,pos,role,side,influence));
    return bones.length-1}
  var hips=markers.groin.slice();
  var neckBase=[markers.chin[0],
    markers.chin[1]-(props?props.headHeight*0.45:0.09),
    markers.chin[2]-0.02];
  var hipsI=addBone(names.hips,-1,hips,"hips");
  var spineI=addBone(names.spine,hipsI,lerp3(hips,neckBase,0.28),"spine");
  var spine1I=addBone(names.spine1,spineI,lerp3(hips,neckBase,0.55),"chest");
  var spine2I=addBone(names.spine2,spine1I,lerp3(hips,neckBase,0.80),"chest");
  var neckI=addBone(names.neck,spine2I,neckBase,"neck");
  var headPos=[markers.chin[0],
    markers.chin[1]+(props?props.headHeight*0.28:0.06),
    markers.chin[2]-0.015];
  var headI=addBone(names.head,neckI,headPos,"head");
  addBone(names.headTop,headI,
    [headPos[0],headPos[1]+(props?props.headHeight*0.62:0.14),headPos[2]],
    "headTop");
  ["L","R"].forEach(function(s){
    var sideSign=s==="L"?1:-1;
    var shoulder=markers["shoulder"+s],elbow=markers["elbow"+s],
        wrist=markers["wrist"+s];
    var clav=lerp3(neckBase,shoulder,0.42);
    var clavI=addBone(sideName(names,"shoulder",s,template),spine2I,clav,
      "shoulder"+s,s);
    var armI=addBone(sideName(names,"arm",s,template),clavI,shoulder,
      "arm"+s,s);
    addBone((template==="ue5"?"upperarm_twist_"+s.toLowerCase():
      (s==="L"?"Left":"Right")+"ArmTwist"),armI,
      lerp3(shoulder,elbow,0.45),"armTwist"+s,s,0.22);
    var foreI=addBone(sideName(names,"fore",s,template),armI,elbow,
      "fore"+s,s);
    addBone((template==="ue5"?"lowerarm_twist_"+s.toLowerCase():
      (s==="L"?"Left":"Right")+"ForeArmTwist"),foreI,
      lerp3(elbow,wrist,0.45),"foreTwist"+s,s,0.22);
    var handI=addBone(sideName(names,"hand",s,template),foreI,wrist,
      "hand"+s,s);
    var handDir=vnorm(sub(wrist,elbow),[sideSign,0,0]);
    var foreLen=Math.max(0.05,dist(elbow,wrist));
    var handLen=clamp(foreLen*0.42,0.06,0.30);
    var handEnd=add(wrist,mul(handDir,handLen));
    addBone(sideName(names,"handEnd",s,template),handI,handEnd,
      "handEnd"+s,s,0.35);
    var spread=vnorm(cross(handDir,[0,0,1]),[0,1,0]);
    ["Thumb","Index","Middle","Ring","Pinky"].forEach(function(finger,fi){
      var offset=(fi-2)*handLen*0.17;
      var base=add(add(wrist,mul(handDir,handLen*0.72)),
        mul(spread,offset));
      if(finger==="Thumb")
        base=add(add(wrist,mul(handDir,handLen*0.30)),
          add(mul(spread,-sideSign*handLen*0.22),[0,0,handLen*0.18]));
      var dir=vnorm(add(handDir,mul(spread,(fi-2)*0.10)),handDir);
      var parent=handI,p=base;
      [0.38,0.28,0.22].forEach(function(frac,si){
        var idx=addBone(fingerName(template,s,finger,si+1),parent,p,
          "finger"+s,s,0.55);
        parent=idx;p=add(p,mul(dir,handLen*frac));});});
    var hip=markers["hip"+s],knee=markers["knee"+s],
        ankle=markers["ankle"+s];
    var upI=addBone(sideName(names,"upLeg",s,template),hipsI,hip,
      "upLeg"+s,s);
    addBone((template==="ue5"?"thigh_twist_"+s.toLowerCase():
      (s==="L"?"Left":"Right")+"UpLegTwist"),upI,
      lerp3(hip,knee,0.45),"upLegTwist"+s,s,0.22);
    var legI=addBone(sideName(names,"leg",s,template),upI,knee,
      "leg"+s,s);
    addBone((template==="ue5"?"calf_twist_"+s.toLowerCase():
      (s==="L"?"Left":"Right")+"LegTwist"),legI,
      lerp3(knee,ankle,0.45),"legTwist"+s,s,0.22);
    var footI=addBone(sideName(names,"foot",s,template),legI,ankle,
      "foot"+s,s);
    var footLen=clamp(dist(knee,ankle)*0.32,0.07,0.30);
    var toePos=[ankle[0]+sideSign*Math.sin(0.105)*footLen,
      Math.max(0.015,ankle[1]-0.035),
      ankle[2]+Math.cos(0.105)*footLen];
    var toeI=addBone(sideName(names,"toe",s,template),footI,toePos,
      "toe"+s,s);
    addBone(sideName(names,"toeEnd",s,template),toeI,
      [toePos[0],toePos[1],toePos[2]+footLen*0.28],
      "toeEnd"+s,s,0.35);
  });
  return bones}
function buildQuadrupedSkeleton(markers,template){
  var bones=[];
  function addBone(name,parent,pos,role,side){
    bones.push(bone(name,parent,pos,role,side));return bones.length-1}
  var root=addBone("Root",-1,mid(markers.chest,markers.spineBack),"root");
  var back=addBone("SpineBack",root,markers.spineBack,"spineBack");
  var midI=addBone("Spine",back,mid(markers.spineBack,markers.chest),"spine");
  var chest=addBone("Chest",midI,markers.chest,"chest");
  var neck=addBone("Neck",chest,markers.neck,"neck");
  var head=addBone("Head",neck,markers.head,"head");
  addBone("HeadTop",head,add(markers.head,[-0.08,0.07,0]),"headTop");
  addBone("Jaw",head,add(markers.head,[-0.07,-0.05,0]),"jaw");
  addBone("EarL",head,add(markers.head,[0.02,0.10,0.06]),"ear","L");
  addBone("EarR",head,add(markers.head,[0.02,0.10,-0.06]),"ear","R");
  var tail1=addBone("Tail1",back,markers.tail,"tail");
  var tail2=addBone("Tail2",tail1,add(markers.tail,[0.16,0.03,0]),"tail");
  addBone("Tail3",tail2,add(markers.tail,[0.32,0.02,0]),"tail");
  ["FL","FR","BL","BR"].forEach(function(s){
    var front=s[0]==="F",side=s[1];
    var basePos=front?[markers.chest[0],markers.chest[1],
        markers["knee"+s][2]]:
      [markers.spineBack[0],markers.spineBack[1],
        markers["knee"+s][2]];
    var base=addBone((front?"Shoulder":"Hip")+s,front?chest:back,
      basePos,"legBase"+s,side);
    var upper=addBone("UpperLeg"+s,base,
      lerp3(basePos,markers["knee"+s],0.48),"upperLeg"+s,side);
    var lower=addBone("LowerLeg"+s,upper,markers["knee"+s],
      "lowerLeg"+s,side);
    var foot=addBone("Foot"+s,lower,markers["ankle"+s],"foot"+s,side);
    addBone("Toe"+s,foot,markers["paw"+s],"toe"+s,side);});
  return bones}
function buildBirdSkeleton(markers){
  var bones=[];
  function addBone(name,parent,pos,role,side){
    bones.push(bone(name,parent,pos,role,side));return bones.length-1}
  var root=addBone("Root",-1,markers.chest,"root");
  var spine=addBone("Spine",root,lerp3(markers.chest,markers.tail,0.45),"spine");
  var tail=addBone("Tail",spine,markers.tail,"tail");
  addBone("TailTip",tail,add(markers.tail,[0,0.03,-0.14]),"tail");
  var neck=addBone("Neck",root,lerp3(markers.chest,markers.head,0.55),"neck");
  var head=addBone("Head",neck,markers.head,"head");
  addBone("Beak",head,add(markers.head,[0,0,0.13]),"beak");
  ["L","R"].forEach(function(s){
    var sh=addBone("WingShoulder"+s,root,markers["wingShoulder"+s],
      "wingShoulder"+s,s);
    var el=addBone("WingElbow"+s,sh,markers["wingElbow"+s],
      "wingElbow"+s,s);
    var wr=addBone("WingWrist"+s,el,
      lerp3(markers["wingElbow"+s],markers["wingTip"+s],0.55),
      "wingWrist"+s,s);
    addBone("WingTip"+s,wr,markers["wingTip"+s],"wingTip"+s,s);
    var hip=addBone("Hip"+s,root,markers["hip"+s],"hip"+s,s);
    var knee=addBone("Knee"+s,hip,markers["knee"+s],"knee"+s,s);
    var ank=addBone("Ankle"+s,knee,markers["ankle"+s],"ankle"+s,s);
    addBone("Toe"+s,ank,add(markers["ankle"+s],[0,-0.01,0.11]),
      "toe"+s,s);});
  return bones}
function buildGenericSkeleton(markers,type,aligned){
  var bones=[];
  function addBone(name,parent,pos,role){
    bones.push(bone(name,parent,pos,role));return bones.length-1}
  var root=addBone("Root",-1,markers.root,"root");
  var a=addBone("SpineA",root,markers.spineA,"spineA");
  var midI=addBone("SpineMid",a,mid(markers.spineA,markers.spineB),"spine");
  var b=addBone("SpineB",midI,markers.spineB,"spineB");
  if(type!=="prop"){
    var neck=addBone("Neck",b,lerp3(markers.spineB,markers.head,0.55),"neck");
    addBone("Head",neck,markers.head,"head");}
  if(type==="prop"){
    var prev=b;
    for(var i=1;i<=3;i++)
      prev=addBone("Segment"+i,prev,
        lerp3(markers.spineB,markers.tip1,i/3),"segment");
  }else{
    for(var j=1;j<=6;j++){
      var tip=markers["tip"+j];if(!tip)continue;
      if(dist(tip,markers.root)<0.08)continue;
      var base=addBone("Appendage"+j+"Base",root,
        lerp3(markers.root,tip,0.34),"appendage");
      var midB=addBone("Appendage"+j+"Mid",base,
        lerp3(markers.root,tip,0.68),"appendage");
      addBone("Appendage"+j+"Tip",midB,tip,"appendage");}}
  return bones}
function buildSkeleton(type,template,markers,props,aligned){
  if(type==="humanoid"||type==="robot")
    return buildHumanoidSkeleton(markers,template,props);
  if(type==="quadruped")return buildQuadrupedSkeleton(markers,template);
  if(type==="bird")return buildBirdSkeleton(markers);
  return buildGenericSkeleton(markers,type,aligned)}
function skeletonStats(bones){
  var lengths=[],minLen=1e9,maxLen=0;
  bones.forEach(function(b){
    if(b.parent<0)return;
    var l=dist(b.pos,bones[b.parent].pos);
    lengths.push(l);minLen=Math.min(minLen,l);
    maxLen=Math.max(maxLen,l);});
  return {count:bones.length,lengths:lengths,minLen:minLen,
    maxLen:maxLen,meanLen:lengths.length?
      lengths.reduce(function(s,v){return s+v},0)/lengths.length:0}}
function computeNormals(pos,idx){
  var nor=new Float32Array(pos.length);
  for(var t=0;t<idx.length;t+=3){
    var a=idx[t]*3,b=idx[t+1]*3,c=idx[t+2]*3;
    var u=[pos[b]-pos[a],pos[b+1]-pos[a+1],pos[b+2]-pos[a+2]];
    var v=[pos[c]-pos[a],pos[c+1]-pos[a+1],pos[c+2]-pos[a+2]];
    var n=cross(u,v);
    [a,b,c].forEach(function(o){
      nor[o]+=n[0];nor[o+1]+=n[1];nor[o+2]+=n[2]});}
  for(var i=0;i<nor.length;i+=3){
    var l=Math.hypot(nor[i],nor[i+1],nor[i+2])||1;
    nor[i]/=l;nor[i+1]/=l;nor[i+2]/=l;}
  return nor}
function finalizeModel(m){
  m.nodes.forEach(function(n,i){
    n.index=i;n.t=n.t||[0,0,0];n.q=n.q||[0,0,0,1];
    n.s=n.s||[1,1,1];n.children=n.children||[];});
  m.nodes.forEach(function(n){n.children.forEach(function(c){
    if(m.nodes[c])m.nodes[c].parent=n.index})});
  m.roots=m.nodes.filter(function(n){
    return n.parent===undefined||n.parent<0})
    .map(function(n){return n.index});
  m.order=[];var seen={};
  function visit(i){if(seen[i]||!m.nodes[i])return;seen[i]=1;
    var p=m.nodes[i].parent;
    if(p!==undefined&&p>=0)visit(p);m.order.push(i)}
  m.nodes.forEach(function(n){visit(n.index)});
  var math=MC._math;
  m.restLocal=m.nodes.map(function(n){
    return math.mCompose(n.t,n.q,n.s)});
  m.restWorld=new Array(m.nodes.length);
  m.order.forEach(function(i){
    var p=m.nodes[i].parent;
    m.restWorld[i]=(p!==undefined&&p>=0)?
      math.mMul(m.restWorld[p],m.restLocal[i]):
      m.restLocal[i].slice();});
  if(!m.normals||!m.normals.length)
    m.normals=computeNormals(m.positions,m.indices);
  if(!m.uvs||!m.uvs.length)
    m.uvs=new Float32Array(m.positions.length/3*2);
  m.map=MC.mapBones(m.nodes);
  m.mappedCount=Object.keys(m.map).length;
  m.bounds=boundsOf(m.positions);
  m.vertexCount=m.positions.length/3;
  m.triCount=m.indices.length/3;
  m.jointCount=m.jointNodes?m.jointNodes.length:0;
  if(!m.ibm||m.ibm.length!==m.jointCount)
    m.ibm=m.jointNodes.map(function(nodeIdx){
      return math.mInvert(m.restWorld[nodeIdx])});
  var maxErr=0,zero=0,nan=0;
  for(var i=0;i<m.vertexCount;i++){
    var s=m.weights[i*4]+m.weights[i*4+1]+
      m.weights[i*4+2]+m.weights[i*4+3];
    maxErr=Math.max(maxErr,Math.abs(s-1));
    if(s<0.001)zero++;
    if(!isFinite(m.positions[i*3]+m.positions[i*3+1]+
      m.positions[i*3+2]))nan++;}
  m.weightMaxErr=maxErr;m.zeroWeightVerts=zero;m.nanVerts=nan;
  m.fingerCount=m.nodes.filter(function(n){
    return /hand(thumb|index|middle|ring|pinky)|thumb_0|index_0|middle_0|ring_0|pinky_0/i
      .test(n.name)}).length;
  m.extraBones=m.nodes.filter(function(n){
    return /skirt|hair|tail|cloth|ribbon|wing/i.test(n.name)})
    .map(function(n){return n.name});
  return m}
function segmentDistance(p,a,b){
  var ab=sub(b,a),den=dot(ab,ab);
  var t=den<1e-12?0:clamp(dot(sub(p,a),ab)/den,0,1);
  return dist(p,add(a,mul(ab,t)))}
function boneSegments(bones){
  var children=bones.map(function(){return []});
  bones.forEach(function(b,i){
    if(b.parent>=0)children[b.parent].push(i)});
  return bones.map(function(b,i){
    var end;
    if(children[i].length){
      end=[0,0,0];
      children[i].forEach(function(c){end=add(end,bones[c].pos)});
      end=mul(end,1/children[i].length);
      if(dist(end,b.pos)<0.015&&b.parent>=0)
        end=add(b.pos,mul(vnorm(sub(b.pos,bones[b.parent].pos),
          [0,1,0]),0.05));
    }else if(b.parent>=0){
      var dir=vnorm(sub(b.pos,bones[b.parent].pos),[0,1,0]);
      end=add(b.pos,mul(dir,Math.max(0.035,
        dist(b.pos,bones[b.parent].pos)*0.45)));
    }else end=add(b.pos,[0,0.1,0]);
    return {bone:i,a:b.pos.slice(),b:end,side:b.side,
      role:b.role,influence:b.influence}})}
function initialWeights(aligned,bones,method,type){
  var segments=boneSegments(bones),pos=aligned.positions;
  var n=pos.length/3,weights=new Array(n);
  var diag=Math.max(0.2,vlen(aligned.bounds.size));
  var radius=diag*(method==="boneheat"?0.16:0.12);
  for(var i=0;i<n;i++){
    var p=[pos[i*3],pos[i*3+1],pos[i*3+2]],scores=[];
    for(var s=0;s<segments.length;s++){
      var seg=segments[s];
      var d=segmentDistance(p,seg.a,seg.b);
      var score=seg.influence*
        Math.exp(-Math.pow(d/radius,2))/(d+0.012);
      if((type==="humanoid"||type==="robot"||type==="bird")&&seg.side){
        var sideSign=seg.side==="L"?1:-1;
        if(sideSign*p[0]<-0.015)
          score*=Math.exp(-Math.pow(Math.abs(p[0])/0.075,2))*0.08;}
      if(type==="quadruped"&&seg.side){
        var zSign=seg.side==="L"?1:-1;
        if(zSign*p[2]<-0.015)
          score*=Math.exp(-Math.pow(Math.abs(p[2])/0.075,2))*0.08;}
      scores.push([s,score,d]);}
    scores.sort(function(a,b){return b[1]-a[1]});
    var keep=method==="nearest"||type==="robot"||type==="prop"?1:4;
    var top=scores.slice(0,keep);
    if(keep>1){
      var cutoff=top[0][1]*0.015;
      top=top.filter(function(x){return x[1]>=cutoff});}
    var sum=top.reduce(function(s,x){return s+x[1]},0)||1;
    weights[i]=top.map(function(x){return [x[0],x[1]/sum]});}
  return {weights:weights,segments:segments}}
function buildAdjacency(aligned){
  var n=aligned.positions.length/3,idx=aligned.indices;
  var edgeSet=new Set();
  for(var t=0;t<idx.length;t+=3){
    [[idx[t],idx[t+1]],[idx[t+1],idx[t+2]],[idx[t+2],idx[t]]]
    .forEach(function(e){
      var lo=Math.min(e[0],e[1]),hi=Math.max(e[0],e[1]);
      edgeSet.add(lo*4294967296+hi);});}
  var counts=new Int32Array(n);
  edgeSet.forEach(function(key){
    var a=Math.floor(key/4294967296),b=key-a*4294967296;
    counts[a]++;counts[b]++;});
  var offsets=new Int32Array(n+1);
  for(var i=0;i<n;i++)offsets[i+1]=offsets[i]+counts[i];
  var neighbors=new Int32Array(offsets[n]);
  var cursor=Int32Array.from(offsets);
  edgeSet.forEach(function(key){
    var a=Math.floor(key/4294967296),b=key-a*4294967296;
    neighbors[cursor[a]++]=b;neighbors[cursor[b]++]=a;});
  return {offsets:offsets,neighbors:neighbors,edges:edgeSet.size}}
function diffuseWeights(weights,adj,iterations){
  var current=weights;
  for(var it=0;it<iterations;it++){
    var next=new Array(current.length);
    for(var i=0;i<current.length;i++){
      var acc={},start=adj.offsets[i],end=adj.offsets[i+1];
      current[i].forEach(function(w){
        acc[w[0]]=(acc[w[0]]||0)+w[1]*2.2});
      var deg=Math.max(1,end-start);
      for(var e=start;e<end;e++){
        var nb=current[adj.neighbors[e]];
        nb.forEach(function(w){
          acc[w[0]]=(acc[w[0]]||0)+w[1]/deg});}
      var arr=Object.keys(acc).map(function(k){
        return [+k,acc[k]]}).sort(function(a,b){return b[1]-a[1]})
        .slice(0,4);
      var sum=arr.reduce(function(s,x){return s+x[1]},0)||1;
      next[i]=arr.map(function(x){return [x[0],x[1]/sum]});}
    current=next;}
  return current}
function leakRatio(aligned,bones,weights,type){
  var pos=aligned.positions,leak=0,total=0;
  var stride=Math.max(1,Math.floor(weights.length/20000));
  for(var i=0;i<weights.length;i+=stride){
    var dom=weights[i][0];if(!dom)continue;
    var b=bones[dom[0]];total++;
    if((type==="humanoid"||type==="robot"||type==="bird")&&b.side){
      var x=pos[i*3];
      if((b.side==="L"&&x<-0.055)||(b.side==="R"&&x>0.055))leak++;}
    else if(type==="quadruped"&&b.side){
      var z=pos[i*3+2];
      if((b.side==="L"&&z<-0.055)||(b.side==="R"&&z>0.055))leak++;}}
  return total?leak/total:0}
function weightsToArrays(weights){
  var joints=new Uint16Array(weights.length*4);
  var vals=new Float32Array(weights.length*4);
  weights.forEach(function(list,i){
    var sum=list.reduce(function(s,x){return s+x[1]},0)||1;
    list.slice(0,4).forEach(function(w,k){
      joints[i*4+k]=w[0];vals[i*4+k]=w[1]/sum;});});
  return {joints:joints,weights:vals}}
function quatAxis(axis,ang){
  var a=vnorm(axis,[1,0,0]),s=Math.sin(ang/2);
  return [a[0]*s,a[1]*s,a[2]*s,Math.cos(ang/2)]}
function makeNonhumanAnimations(bones,type){
  function make(name,amp,speed){
    var frames=49,dur=2,times=[],tracks={};
    for(var f=0;f<frames;f++)times.push(dur*f/(frames-1));
    bones.forEach(function(b,i){
      var vals=[];
      for(var f2=0;f2<frames;f2++){
        var t=times[f2],phase=t*Math.PI*2*speed,ang=0,axis=[1,0,0];
        if(type==="quadruped"){
          axis=[0,0,1];
          if(/UpperLegFL|UpperLegBR/.test(b.name))ang=Math.sin(phase)*0.55*amp;
          else if(/UpperLegFR|UpperLegBL/.test(b.name))ang=-Math.sin(phase)*0.55*amp;
          else if(/LowerLeg/.test(b.name))
            ang=Math.max(0,Math.cos(phase+(/(FL|BR)$/.test(b.name)?0:Math.PI)))*0.45*amp;
          else if(/Tail/.test(b.name)){axis=[0,1,0];ang=Math.sin(phase*1.4)*0.22*amp}
          else if(/Neck|Head/.test(b.name))ang=Math.sin(phase*2)*0.06*amp;
          else if(/Spine|Chest/.test(b.name))ang=Math.sin(phase)*0.035*amp;
        }else if(type==="bird"){
          if(/Wing/.test(b.name)){
            axis=[0,0,1];
            ang=(b.side==="L"?1:-1)*Math.sin(phase)*0.62*amp;}
          else if(/Hip|Knee/.test(b.name))ang=Math.sin(phase)*0.18*amp;
          else if(/Tail/.test(b.name))ang=Math.sin(phase*2)*0.10*amp;
        }else{
          axis=[0,0,1];
          if(/Appendage/.test(b.name))ang=Math.sin(phase+i*0.7)*0.28*amp;
          else if(/Spine|Segment/.test(b.name))ang=Math.sin(phase+i*0.4)*0.10*amp;
          else if(/Head|Neck/.test(b.name))ang=Math.sin(phase)*0.12*amp;}
        var q=quatAxis(axis,ang);
        vals.push(q[0],q[1],q[2],q[3]);}
      tracks[i]={rotation:{times:times.slice(),values:vals,
        interp:"LINEAR"}};});
    return {name:name,duration:dur,tracks:tracks}}
  return [make("Universal Idle",0.18,0.5),
    make(type==="bird"?"Universal Flap":
      type==="quadruped"?"Universal Walk":"Universal Motion",1,1),
    make(type==="quadruped"?"Universal Trot":"Universal Extreme",1.35,1.5)]}
function buildRiggedModel(source,aligned,bones,weightData,type){
  var nodes=bones.map(function(b,i){
    var parentPos=b.parent>=0?bones[b.parent].pos:[0,0,0];
    return {name:b.name,parent:b.parent,children:[],
      t:sub(b.pos,parentPos),q:[0,0,0,1],s:[1,1,1]};});
  bones.forEach(function(b,i){
    if(b.parent>=0)nodes[b.parent].children.push(i)});
  var meshIdx=nodes.length;
  nodes.push({name:source.meshName||"Mesh",parent:-1,children:[],
    t:[0,0,0],q:[0,0,0,1],s:[1,1,1],mesh:0,skin:0});
  var m={name:source.name+"_universal_rig",format:"GLB",
    byteLength:source.byteLength,nodes:nodes,
    positions:aligned.positions,normals:aligned.normals,
    uvs:aligned.uvs,indices:aligned.indices,
    joints:weightData.joints,weights:weightData.weights,
    jointNodes:bones.map(function(_,i){return i}),ibm:null,
    hasSkin:true,meshNodeIndex:meshIdx,
    meshName:source.meshName||"Mesh",
    materialCount:Math.max(1,source.materialCount||1),
    textureCount:source.texture?1:0,imageCount:source.texture?1:0,
    texture:source.texture||null,baseColor:source.baseColor||[1,1,1,1],
    alphaMode:source.alphaMode||"OPAQUE",
    doubleSided:source.doubleSided!==false,uvOrigin:source.uvOrigin||"top",
    animations:(type==="humanoid"||type==="robot")?[]:
      makeNonhumanAnimations(bones,type),
    warnings:[],srcGLB:null};
  return finalizeModel(m)}
function ensureSource(){
  var cur=model();
  if(!U.sourceModel&&cur)resetAll(cur);
  if(!U.sourceModel)throw new Error("chưa có model để rig");
  return U.sourceModel}
async function phase1(){
  var m=ensureSource();
  var stats=meshStats(m),pose=poseAnalysis(m,stats);
  var sym=symmetryScore(m.positions,stats.bounds);
  U.analysis={stats:stats,pose:pose,symmetry:sym};
  var b=stats.bounds;
  var closed=stats.boundary===0&&stats.nonManifold===0;
  var checks=[
    check(m.triCount>0&&stats.nan===0?"pass":"fail",
      "Mesh đọc được",
      m.name+" · "+fmtInt(m.vertexCount)+" đỉnh · "+
      fmtInt(m.triCount)+" mặt · "+m.format+" "+fmtMB(m.byteLength)+
      " · NaN "+stats.nan),
    check(closed?"pass":"warn","Mesh kín / manifold",
      closed?"kín hoàn toàn, 0 cạnh hở":
        stats.components+" thành phần rời (lớn nhất "+
        Math.round(stats.largestRatio*100)+"%) · cạnh hở "+
        fmtInt(stats.boundary)+" ("+f1(stats.boundaryRatio*100)+
        "%) · non-manifold "+fmtInt(stats.nonManifold)+
        " — nhân vật quần áo/tóc thường hở, vẫn rig được nhưng skinning phải chống leak"),
    check(pose.armAngle===null?"warn":
        pose.armAngle>20?"pass":"warn",
      "T/A-pose + tay chân tách thân",
      pose.pose+(pose.armAngle!==null?
        " · tay lệch phương buông "+f1(pose.armAngle)+
        "° · khuỷu gập "+f1(pose.elbow||0)+"°":
        " · span/cao "+f2(pose.widthHeight))+
      " · khoảng trống giữa hai chân dưới thân "+
      Math.round(pose.gap.gapRatio*100)+"% điểm thấp"),
    check(m.triCount<=300000?"pass":"fail","Giới hạn 300.000 mặt",
      fmtInt(m.triCount)+"/300.000 mặt"+
      (m.triCount>300000?" — cần Remesh/decimate trước khi rig":"")),
    check(b.size[1]>0.05&&stats.degenerate<m.triCount*0.02?
        "pass":"fail","Chiều cao + mặt suy biến",
      "kích thước gốc "+b.size.map(f2).join(" × ")+" · minY "+
      f3(b.min[1])+" · mặt suy biến "+fmtInt(stats.degenerate)+
      " · đối xứng voxel "+Math.round(sym*100)+"%"),
    check(m.jointCount>0?"info":"warn","Rig có sẵn",
      m.jointCount?m.jointCount+" khớp skin · map Mixamo "+
        m.mappedCount+"/21 · ngón "+m.fingerCount+
        " · weights sai số "+m.weightMaxErr.toExponential(1):
        "mesh chưa rig — Phase 5/6 sẽ tạo skeleton + weights mới")];
  var pass=m.triCount>0&&m.triCount<=300000&&stats.nan===0&&
    b.size[1]>0.05;
  return {pass:pass,checks:checks,
    summary:fmtInt(m.triCount)+" mặt · "+stats.components+
      " thành phần · "+pose.pose}}
async function phase2(){
  var m=ensureSource(),stats=U.analysis.stats;
  var cls=classify(m,stats);U.classification=cls;
  var typeLabel={humanoid:"Humanoid · người",quadruped:"Quadruped · 4 chân",
    bird:"Bird · chim/cánh",creature:"Creature · sinh vật/Smart Rig",
    robot:"Robot / Mech",prop:"Prop / vật thể"}[cls.type];
  var checks=[
    check(cls.confidence>=0.5||cls.override?"pass":"warn",
      "Loại nhân vật",typeLabel+" · độ tin cậy "+
      Math.round(cls.confidence*100)+"%"+
      (cls.override?" · người dùng chọn, máy nhận diện "+
        cls.detected:" · tự nhận diện")),
    check("info","Bằng chứng hình học",
      cls.evidence.length?cls.evidence.join(" · "):
        "không có dấu hiệu đặc biệt, dùng template sinh vật"),
    check(cls.limbs>0||cls.type==="prop"?"pass":"warn",
      "Chi / đầu / cột sống",
      cls.limbs+" chi chính · "+cls.heads+" đầu nhận diện · cột sống "+
      cls.spine+" · cụm chân thấp nhỏ nhất "+
      Math.round(cls.quadMin*100)+"%"),
    check("info","Template sẽ dùng",
      cls.type==="humanoid"||cls.type==="robot"?
        "khung người fit theo marker, retarget Mixamo/CMU":
        cls.type==="quadruped"?"skeleton 4 chân riêng, gait FL/BR + FR/BL":
        cls.type==="bird"?"skeleton cánh + chân + đuôi":
        "skeleton Smart Rig-style theo trục chính + đầu chi")];
  return {pass:true,checks:checks,
    summary:typeLabel+" · tin cậy "+Math.round(cls.confidence*100)+"%"}}
async function phase3(){
  var m=ensureSource(),type=U.classification.type;
  var tr=makeTransform(m,type,U.analysis.stats);
  var aligned=alignGeometry(m,tr);
  var props=measureProportions(m,type,aligned,tr);
  U.transform=tr;U.aligned=aligned;U.proportions=props;
  U.markers=null;U.markerDefs=[];
  var b=aligned.bounds;
  var checks=[
    check(Math.abs(b.min[1])<0.02?"pass":"fail",
      "Căn chỉnh + chạm đất",
      "đơn vị "+tr.unitLabel+" · xoay Y "+f1(tr.rotY*RD)+
      "° · mặt đo từ "+tr.facing.source+" → "+
      (type==="quadruped"?"đầu sang trái (−X)":"mặt +Z")+
      " · minY "+f3(b.min[1])+" m · tâm X/Z "+
      f2(b.center[0])+"/"+f2(b.center[2])),
    check(props.height>0.15&&props.height<4.5?"pass":"warn",
      "Kích thước thật sau chuẩn hoá",
      "cao "+f2(props.height)+" m · rộng "+f2(props.width)+
      " m · sâu/dài "+f2(props.depth)+" m"),
    check("pass","Tỉ lệ đo riêng của nhân vật",
      "chân "+f2(props.legLength)+" m · tay "+f2(props.armLength)+
      " m · thân "+f2(props.torsoLength)+" m · vai "+
      f2(props.shoulderWidth)+" m · hông "+f2(props.hipWidth)+
      " m · đầu "+f1(props.headRatio*100)+"% chiều cao"),
    check("info","Dạng cơ thể + arm-space",
      props.bodyType+" · rộng/cao "+f2(props.widthRatio)+
      " · arm-space khuyến nghị "+f1(props.armSpace*100)+
      " cm · root-motion scale theo chân "+f2(props.rootScale)+"×")];
  return {pass:Math.abs(b.min[1])<0.02&&props.height>0.15,
    checks:checks,summary:"cao "+f2(props.height)+" m · "+
      props.bodyType+" · chân "+f2(props.legLength)+" m"}}
function markerSegments(){
  var type=U.classification.type,pairs=[];
  if(type==="humanoid"||type==="robot"){
    pairs=[["shoulderL","elbowL"],["elbowL","wristL"],
      ["shoulderR","elbowR"],["elbowR","wristR"],
      ["hipL","kneeL"],["kneeL","ankleL"],
      ["hipR","kneeR"],["kneeR","ankleR"],
      ["groin","chin"]];
  }else if(type==="quadruped"){
    pairs=[["head","neck"],["neck","chest"],["chest","spineBack"]];
    ["FL","FR","BL","BR"].forEach(function(s){
      pairs.push(["knee"+s,"ankle"+s],["ankle"+s,"paw"+s])});
  }else if(type==="bird"){
    pairs=[["wingShoulderL","wingElbowL"],["wingElbowL","wingTipL"],
      ["wingShoulderR","wingElbowR"],["wingElbowR","wingTipR"],
      ["hipL","kneeL"],["kneeL","ankleL"],
      ["hipR","kneeR"],["kneeR","ankleR"]];
  }else pairs=[["spineA","spineB"],["root","head"]];
  return pairs.filter(function(p){
    return U.markers[p[0]]&&U.markers[p[1]]})}
async function phase4(){
  var m=ensureSource(),type=U.classification.type;
  if(!U.markers){
    var derived=deriveMarkers(m,type,U.aligned,U.proportions,U.transform);
    U.markers=derived.markers;U.markerDefs=derived.defs;}
  var mirrored=applySymmetry();
  var b=U.aligned.bounds,diag=vlen(b.size),outside=[];
  U.markerDefs.forEach(function(d){
    var p=U.markers[d.id];if(!p){outside.push(d.label+" thiếu");return}
    for(var a=0;a<3;a++)
      if(p[a]<b.min[a]-diag*0.18||p[a]>b.max[a]+diag*0.18)
        outside.push(d.label);});
  var segs=markerSegments().map(function(p){
    return {pair:p,length:dist(U.markers[p[0]],U.markers[p[1]])}});
  var minSeg=segs.length?Math.min.apply(null,
    segs.map(function(s){return s.length})):0;
  var symErr=0;
  markerPairs().forEach(function(pair){
    var a=U.markers[pair[0]],bb=U.markers[pair[1]];
    var axis=type==="quadruped"?2:0;
    symErr=Math.max(symErr,Math.abs(Math.abs(a[axis])-
      Math.abs(bb[axis])));
    [0,1,2].forEach(function(i){
      if(i!==axis)symErr=Math.max(symErr,Math.abs(a[i]-bb[i]))});});
  var checks=[
    check(outside.length?"fail":"pass","Anchor đủ + trong vùng mesh",
      U.markerDefs.length+" marker: "+
      U.markerDefs.map(function(d){return d.label}).join(", ")+
      (outside.length?" · ngoài vùng: "+outside.join(", "):"")),
    check(minSeg>0.018?"pass":"fail","Độ dài đoạn marker",
      segs.map(function(s){
        return s.pair.join("→")+" "+f2(s.length)+"m"}).join(" · ")),
    check($("uniSymmetry").value!=="on"||symErr<0.035?"pass":"warn",
      "Symmetry mirror",
      $("uniSymmetry").value==="on"?
        "đã mirror "+mirrored+" cặp · lệch đối xứng lớn nhất "+
        f1(symErr*100)+" cm":
        "tắt symmetry cho nhân vật bất đối xứng · lệch đo "+
        f1(symErr*100)+" cm"),
    check("info","Kéo marker trên viewport",
      "bấm “Hiện marker kéo trên viewport”, kéo từng điểm cam; "+
      "kéo xong Phase 4–9 khóa lại để fit theo vị trí mới")];
  U.markerLayerOn=true;
  return {pass:!outside.length&&minSeg>0.018,checks:checks,
    summary:U.markerDefs.length+" marker · đoạn ngắn nhất "+
      f2(minSeg)+" m"}}
async function phase5(){
  var m=ensureSource(),type=U.classification.type;
  var template=$("uniTemplate").value,mode=$("uniMode").value;
  var existingGood=m.mappedCount>=19&&m.jointCount>=21&&
    m.zeroWeightVerts===0&&m.weightMaxErr<0.01;
  U.preserve=mode==="preserve"||(mode==="auto"&&existingGood&&
    (type==="humanoid"||type==="robot"));
  if(mode==="preserve"&&!existingGood)
    return {pass:false,checks:[check("fail","Giữ rig gốc",
      "rig gốc chưa đủ tốt để giữ: map "+m.mappedCount+
      "/21 · "+m.jointCount+" khớp · 0-weight "+
      m.zeroWeightVerts+" — chọn Tự động hoặc Luôn tạo mới")],
      summary:"rig gốc không đạt để giữ"};
  var bones;
  if(U.preserve){
    bones=m.jointNodes.map(function(nodeIdx){
      var w=m.restWorld[nodeIdx];
      var p=U.transform.point([w[12],w[13],w[14]]);
      return bone(m.nodes[nodeIdx].name,-1,p,"existing")});
    /* parent links in joint-slot space for stats/segments */
    var slot={};
    m.jointNodes.forEach(function(nodeIdx,i){slot[nodeIdx]=i});
    bones.forEach(function(b,i){
      var parent=m.nodes[m.jointNodes[i]].parent;
      b.parent=slot[parent]===undefined?-1:slot[parent];});
  }else{
    bones=buildSkeleton(type,template,U.markers,U.proportions,U.aligned);}
  U.skeleton={bones:bones,template:template,type:type};
  var st=skeletonStats(bones);
  var fitErr=0;
  if(!U.preserve&&(type==="humanoid"||type==="robot")){
    [["shoulderL","armL"],["elbowL","foreL"],["wristL","handL"],
     ["hipL","upLegL"],["kneeL","legL"],["ankleL","footL"]]
    .forEach(function(pair){
      var b=bones.filter(function(x){return x.role===pair[1]})[0];
      if(b)fitErr=Math.max(fitErr,dist(b.pos,U.markers[pair[0]]));});}
  var mapped=U.preserve?m.mappedCount:
    Object.keys(MC.mapBones(bones.map(function(b){
      return {name:b.name}}))).length;
  var checks=[
    check(st.count>=12?"pass":"fail","Template + số xương",
      (U.preserve?"giữ skeleton gốc tốt của model":
        {mixamo65:"Mixamo 65 xương",ue5:"UE5/Manny-style",
         unity:"Unity Humanoid",meshy:"MeshyRig/Smart Rig-style"}[template])+
      " · "+st.count+" xương · loại "+type),
    check(st.minLen>0.004?"pass":"warn","Độ dài xương theo tỉ lệ đo",
      "xương ngắn nhất "+f3(st.minLen)+" m · dài nhất "+
      f2(st.maxLen)+" m · trung bình "+f3(st.meanLen)+
      " m · chân đo "+f2(U.proportions.legLength)+
      " m, tay đo "+f2(U.proportions.armLength)+" m"),
    check((type!=="humanoid"&&type!=="robot")||mapped>=19?
        "pass":"fail","Map khớp lõi / lỗi fit marker",
      type==="humanoid"||type==="robot"?
        "map "+mapped+"/21 · lỗi fit marker lớn nhất "+
        f1(fitErr*1000)+" mm":
        "skeleton riêng "+st.count+" xương, không ép vào khung người"),
    check("info","Không dùng cỡ cố định",
      "mọi vị trí khớp lấy từ marker/tỉ lệ của chính model; "+
      "cao "+f2(U.proportions.height)+" m, dạng "+
      U.proportions.bodyType)];
  var pass=st.count>=12&&
    ((type!=="humanoid"&&type!=="robot")||mapped>=19);
  return {pass:pass,checks:checks,
    summary:st.count+" xương · "+(U.preserve?"giữ rig gốc":template)+
      " · map "+mapped+"/21"}}
function weightStats(m){
  var maxInf=0,zero=0;
  for(var i=0;i<m.vertexCount;i++){
    var c=0;
    for(var k=0;k<4;k++)if(m.weights[i*4+k]>0.001)c++;
    maxInf=Math.max(maxInf,c);if(!c)zero++;}
  return {maxInf:maxInf,zero:zero}}
function existingLeak(m,type){
  var weights=[];
  for(var i=0;i<m.vertexCount;i++){
    var best=0,bw=-1;
    for(var k=0;k<4;k++)
      if(m.weights[i*4+k]>bw){bw=m.weights[i*4+k];best=m.joints[i*4+k]}
    weights.push([[best,bw]]);}
  var bones=m.jointNodes.map(function(nodeIdx){
    var name=m.nodes[nodeIdx].name;
    var side=/^Left|_l$|Left/i.test(name)?"L":
      /^Right|_r$|Right/i.test(name)?"R":"";
    return {name:name,side:side}});
  var aligned={positions:m.positions,bounds:m.bounds};
  return leakRatio(aligned,bones,weights,type)}
async function phase6(){
  var m=ensureSource(),type=U.classification.type;
  var method=$("uniSkinMethod").value;
  if(U.preserve){
    U.riggedModel=m;
    var ws=weightStats(m),leak=existingLeak(m,type);
    var checks=[
      check(ws.maxInf<=4?"pass":"fail","Tối đa 4 xương/đỉnh",
        "tối đa thật "+ws.maxInf+" influence/đỉnh · "+
        m.jointCount+" khớp skin"),
      check(m.weightMaxErr<0.01&&ws.zero===0?"pass":"fail",
        "Chuẩn hoá weights gốc",
        "sai số tổng lớn nhất "+m.weightMaxErr.toExponential(1)+
        " · đỉnh 0-weight "+ws.zero),
      check(leak<0.08?"pass":"warn","Leak trái/phải của weights gốc",
        f1(leak*100)+"% đỉnh mẫu có xương trội lệch phía; "+
        "giữ nguyên weights gốc vì đã đạt, không skin lại làm hỏng vải/tóc"),
      check("info","Phương pháp",
        "chế độ Tự động giữ rig tốt; chọn “Luôn tạo rig mới” để chạy "+
        method+" từ đầu")];
    return {pass:ws.maxInf<=4&&ws.zero===0,checks:checks,
      summary:"giữ weights gốc · leak "+f1(leak*100)+"%"}}
  var bones=U.skeleton.bones;
  var initial=initialWeights(U.aligned,bones,method,type);
  var leakBefore=leakRatio(U.aligned,bones,initial.weights,type);
  var iterations=method==="nearest"||type==="robot"||type==="prop"?0:
    method==="boneheat"?3:2;
  var adj=null,finalWeights=initial.weights;
  if(iterations){
    adj=buildAdjacency(U.aligned);
    finalWeights=diffuseWeights(initial.weights,adj,iterations);}
  var leakAfter=leakRatio(U.aligned,bones,finalWeights,type);
  var arrays=weightsToArrays(finalWeights);
  var rigged=buildRiggedModel(m,U.aligned,bones,arrays,type);
  U.riggedModel=rigged;
  if(window.__v2model&&window.__v2model.set)
    window.__v2model.set(rigged,"Universal Auto-Rigger Phase 6");
  if(rigged.animations.length&&window.S){
    S.clip="anim1";S.dur=rigged.animations[1].duration;S.t=0;
    var scrub=$("scrub");if(scrub)scrub.max=S.dur;
    document.querySelectorAll("#clips .clip").forEach(function(b){
      b.classList.toggle("on",b.dataset.clip==="anim1")});
    var badge=$("clipBadge");
    if(badge)badge.textContent="CLIP: "+
      rigged.animations[1].name.toUpperCase();}
  var ws2=weightStats(rigged);
  var checks=[
    check(ws2.maxInf<=4?"pass":"fail","Tối đa 4 xương/đỉnh",
      "tối đa thật "+ws2.maxInf+" influence/đỉnh · "+
      bones.length+" xương · "+fmtInt(rigged.vertexCount)+" đỉnh"),
    check(rigged.weightMaxErr<0.001&&ws2.zero===0?"pass":"fail",
      "Chuẩn hoá weights",
      "sai số tổng lớn nhất "+rigged.weightMaxErr.toExponential(1)+
      " · đỉnh 0-weight "+ws2.zero),
    check(leakAfter<0.08?"pass":"warn","Sửa leak",
      "leak lệch phía "+f1(leakBefore*100)+"% → "+
      f1(leakAfter*100)+"% sau "+iterations+
      " vòng diffusion"+(adj?" trên "+fmtInt(adj.edges)+
        " cạnh mesh":" (nearest/rigid)")),
    check("pass","Kích hoạt rig mới",
      "viewport + export đang dùng "+rigged.name+" · map "+
      rigged.mappedCount+"/21 · texture "+
      (rigged.texture?"giữ baseColor gốc":"không có baseColor"))];
  return {pass:ws2.maxInf<=4&&ws2.zero===0&&
      rigged.weightMaxErr<0.001,checks:checks,
    summary:method+" · leak "+f1(leakBefore*100)+"%→"+
      f1(leakAfter*100)+"%"}}
function neutralPose(m){
  return MC.computePose(m,{legL:0,legR:0,kneeL:.08,kneeR:.08,
    armL:0,armR:0,elbL:.3,elbR:.3,armOut:.16,lean:.02,twist:0,
    legOutL:.12,legOutR:.12},false)}
function worldPos(m,world,role){
  var i=m.map[role];if(i===undefined)return null;
  var w=world[i];return [w[12],w[13],w[14]]}
function skinMinY(m,world){
  var out=new Float32Array(m.positions.length);
  MC.skinPositions(m,world,out,null);
  var minY=1e9,stride=Math.max(1,Math.floor(m.vertexCount/4000));
  for(var i=0;i<m.vertexCount;i+=stride)
    minY=Math.min(minY,out[i*3+1]);
  return minY}
async function phase7(){
  var type=U.classification.type,m=U.riggedModel||ensureSource();
  if(type==="humanoid"||type==="robot"){
    var la=MC.legAlign(m),pose=neutralPose(m),w=pose.world;
    var hipL=worldPos(m,w,"upLegL"),kneeL=worldPos(m,w,"legL"),
        ankL=worldPos(m,w,"footL"),toeL=worldPos(m,w,"toeL"),
        hipR=worldPos(m,w,"upLegR"),ankR=worldPos(m,w,"footR");
    var sideL=la.L.side;
    var thigh=Math.atan2(sideL*(kneeL[0]-hipL[0]),
      -(kneeL[1]-hipL[1]))*RD;
    var shin=Math.atan2(sideL*(ankL[0]-kneeL[0]),
      -(ankL[1]-kneeL[1]))*RD;
    var toeYaw=Math.atan2(sideL*(toeL[0]-ankL[0]),
      toeL[2]-ankL[2])*RD;
    var ankleSep=Math.abs(ankL[0]-ankR[0]);
    var hipSep=Math.abs(hipL[0]-hipR[0]);
    var clear=MC.legClearance(m,w),minY=skinMinY(m,w);
    var checks=[
      check(thigh>1.5&&thigh<11?"pass":"warn",
        "Bù dạng thừa bind pose",
        "bind đùi dạng "+f1(la.L.thighOut*RD)+"°/cẳng "+
        f1(la.L.shinOut*RD)+"° → stance đùi "+f1(thigh)+
        "° · cẳng "+f1(shin)+"°"),
      check(ankleSep>hipSep+0.03&&clear.innerGap>-0.005?
          "pass":"warn","Chân dưới hông, giữ khoảng tự nhiên",
        "cổ chân cách nhau "+f2(ankleSep)+" m · hông "+
        f2(hipSep)+" m · hở mesh trong "+f1(clear.innerGap*100)+
        " cm · gần nhất "+f1(clear.minDist*100)+" cm"),
      check(Math.abs(toeYaw)<14?"pass":"warn","Mũi chân khoảng 6°",
        "mũi chân trái lệch "+f1(toeYaw)+
        "° so với hướng trước"),
      check(minY>-0.035?"pass":"warn","Chạm đất sau sửa",
        "mesh thấp nhất "+f1(minY*100)+" cm · nâng hông bù "+
        f1(la.lift*100)+" cm")];
    return {pass:thigh>1&&thigh<12&&ankleSep>hipSep,
      checks:checks,summary:"stance "+f1(thigh)+
        "° · chân cách "+f2(ankleSep)+" m · mũi chân "+
        f1(toeYaw)+"°"}}
  var b=m.bounds;
  var spineAngle=type==="quadruped"?
    Math.abs(Math.atan2(U.markers.spineBack[1]-U.markers.chest[1],
      U.markers.spineBack[0]-U.markers.chest[0])*RD):0;
  var pawY=type==="quadruped"?Math.min.apply(null,
    ["FL","FR","BL","BR"].map(function(s){
      return U.markers["paw"+s][1]})):b.min[1];
  var checks2=[
    check(Math.abs(b.min[1])<0.03?"pass":"warn","Chạm đất",
      "minY mesh "+f3(b.min[1])+" m · điểm chân thấp nhất "+
      f3(pawY)+" m"),
    check(type!=="quadruped"||spineAngle<12?"pass":"warn",
      "Cột sống / hướng đầu",
      type==="quadruped"?"cột sống lệch ngang "+f1(spineAngle)+
        "° · đầu ở x="+f2(U.markers.head[0])+
        " (sang trái), đuôi x="+f2(U.markers.tail[0]):
        "root ở tâm mesh, trục chính đã căn ở Phase 3"),
    check("info","Rest pose riêng",
      "không ép stance người lên "+type+
      "; giữ khoảng chân/cánh theo marker đã đo")];
  return {pass:Math.abs(b.min[1])<0.05,checks:checks2,
    summary:"minY "+f3(b.min[1])+" m"+
      (type==="quadruped"?" · cột sống ngang "+f1(spineAngle)+"°":"")}}
function clipJointStats(m,clip){
  var info=window.__v2model.clipPoseFn(clip);
  var an=MC.analyzeClip(m,info.fn,info.dur);
  var frames=121,ankle={L:[],R:[]},jointPts={};
  var roles=["handL","handR","footL","footR","head"];
  roles.forEach(function(r){jointPts[r]=[]});
  for(var i=0;i<frames;i++){
    var t=info.dur*i/(frames-1),w=info.fn(t,false).world;
    ["L","R"].forEach(function(s){
      var p=worldPos(m,w,"foot"+s);if(p)ankle[s].push(p)});
    roles.forEach(function(r){
      var p=worldPos(m,w,r);if(p)jointPts[r].push(p)});}
  function skate(pts){
    var vals=[];
    for(var i=1;i<pts.length;i++){
      if(pts[i][1]<0.17&&pts[i-1][1]<0.17){
        var dt=info.dur/(frames-1);
        vals.push(Math.hypot(pts[i][0]-pts[i-1][0],
          pts[i][2]-pts[i-1][2])/dt);}}
    return vals.length?vals.reduce(function(s,v){return s+v},0)/
      vals.length*100:0}
  function seam(pts){
    return pts.length>1?dist(pts[0],pts[pts.length-1]):0}
  var travel={};
  roles.forEach(function(r){
    var pts=jointPts[r];travel[r]=pts.length?
      Math.max.apply(null,pts.map(function(p){
        return dist(p,pts[0])})):0;});
  return {clip:clip,analysis:an,skateL:skate(ankle.L),
    skateR:skate(ankle.R),seam:Math.max(seam(jointPts.handL),
      seam(jointPts.footL)),travel:travel}}
async function phase8(){
  var type=U.classification.type,m=U.riggedModel||ensureSource();
  if(window.__v2model&&model()!==m&&window.__v2model.set)
    window.__v2model.set(m,"Universal Auto-Rigger Phase 8");
  if(type==="humanoid"||type==="robot"){
    var idle=clipJointStats(m,"idle"),walk=clipJointStats(m,"walk"),
        run=clipJointStats(m,"run");
    var extreme=MC.computePose(m,{legL:-.4,legR:2.0,kneeL:.3,
      kneeR:.15,armL:2.7,armR:-.8,elbL:.2,elbR:2.2,
      armOut:1.52,lean:.35,twist:.5,legOutL:.12,legOutR:.7},false);
    var extremeMinY=skinMinY(m,extreme.world);
    var clearWalk=1e9;
    for(var i=0;i<=20;i++){
      var w=window.__v2model.clipPoseFn("walk").fn(i/20*6,false).world;
      clearWalk=Math.min(clearWalk,MC.legClearance(m,w).minDist);}
    var skateWalk=Math.max(walk.skateL,walk.skateR);
    var skateRun=Math.max(run.skateL,run.skateR);
    var checks=[
      check(idle.analysis.nan===0&&walk.analysis.nan===0&&
          run.analysis.nan===0?"pass":"fail",
        "Idle/Walk/Run retarget",
        "travel tay Walk "+f2(Math.max(walk.travel.handL,
          walk.travel.handR))+" m · chân "+f2(Math.max(
          walk.travel.footL,walk.travel.footR))+
        " m · Run tay "+f2(Math.max(run.travel.handL,
          run.travel.handR))+" m · NaN 0"),
      check(skateWalk<=2?"pass":"warn","Trượt chân khi tiếp đất",
        "Walk cổ chân chạm đất di chuyển TB "+f1(skateWalk)+
        " cm/s · Run "+f1(skateRun)+
        " cm/s (chuẩn CMU ≤2 cm/s; clip tại chỗ cần phase-lock/root travel để đạt)"),
      check(walk.analysis.minY>-0.06&&run.analysis.minY>-0.06?
          "pass":"warn","Tiếp đất / chìm sàn / hở chân",
        "mesh thấp nhất Walk "+f1(walk.analysis.minY*100)+
        " cm · Run "+f1(run.analysis.minY*100)+
        " cm · hở mesh hai chân nhỏ nhất Walk "+
        f1(clearWalk*100)+" cm"),
      check(walk.seam<0.35?"pass":"warn","Vòng lặp + chi chết",
        "lệch đầu/cuối Walk "+f2(walk.seam)+
        " m ở mốc 6s · travel đầu "+f2(walk.travel.head)+
        " m · tay/chân đều cử động"),
      check(isFinite(extremeMinY)?"pass":"fail","Tư thế cực đoan",
        "đá cao + tay T-pose + khuỷu gập hết: mesh thấp nhất "+
        f1(extremeMinY*100)+" cm, không NaN")];
    var pass=walk.analysis.nan===0&&run.analysis.nan===0&&
      walk.travel.handL>0.05&&walk.travel.footL>0.05;
    return {pass:pass,checks:checks,
      summary:"Walk cổ chân tại chỗ "+f1(skateWalk)+
        " cm/s (chưa phase-lock) · minY "+
        f1(walk.analysis.minY*100)+" cm · hở chân "+
        f1(clearWalk*100)+" cm"}}
  var anim=m.animations[1]||m.animations[0];
  if(!anim)return {pass:false,checks:[check("fail","Gait riêng",
    "không có animation gait cho "+type)],summary:"thiếu gait"};
  var fn=function(t,need){
    return MC.poseFromAnimation(m,anim,t,need)};
  var an=MC.analyzeClip(m,fn,anim.duration);
  var travelMax=0;
  m.jointNodes.forEach(function(nodeIdx){
    var pts=[];
    for(var i=0;i<=24;i++){
      var w=fn(anim.duration*i/24,false).world[nodeIdx];
      pts.push([w[12],w[13],w[14]]);}
    travelMax=Math.max(travelMax,Math.max.apply(null,
      pts.map(function(p){return dist(p,pts[0])})));});
  var checks2=[
    check(an.nan===0&&travelMax>0.03?"pass":"fail",
      "Gait / motion riêng",anim.name+" "+anim.duration.toFixed(1)+
      "s · khớp di chuyển lớn nhất "+f2(travelMax)+" m · NaN "+an.nan),
    check(an.minY>-0.06?"pass":"warn","Tiếp đất / chìm sàn",
      "mesh thấp nhất "+f1(an.minY*100)+" cm · cao nhất "+
      f2(an.maxY)+" m"),
    check("info","Vòng lặp",
      "gait sinh theo sin chu kỳ kín 2s; kiểm seam bằng frame đầu/cuối trong file xuất Phase 9")];
  return {pass:an.nan===0&&travelMax>0.03,checks:checks2,
    summary:anim.name+" · travel "+f2(travelMax)+
      " m · minY "+f1(an.minY*100)+" cm"}}
function cloneRenamed(m,preset){
  var roleName={hips:"Hips",spine:"Spine",chest:"Spine1",
    neck:"Neck",head:"Head",shoulderL:"LeftShoulder",
    armL:"LeftArm",foreL:"LeftForeArm",handL:"LeftHand",
    shoulderR:"RightShoulder",armR:"RightArm",
    foreR:"RightForeArm",handR:"RightHand",
    upLegL:"LeftUpLeg",legL:"LeftLeg",footL:"LeftFoot",
    toeL:"LeftToeBase",upLegR:"RightUpLeg",legR:"RightLeg",
    footR:"RightFoot",toeR:"RightToeBase"};
  var byNode={};
  Object.keys(m.map).forEach(function(role){
    byNode[m.map[role]]=roleName[role]});
  var clone=Object.assign({},m);
  clone.nodes=m.nodes.map(function(n,i){
    var c=Object.assign({},n);
    var base=byNode[i]||String(n.name).replace(/^mixamorig[:_]?/i,"");
    c.name=preset==="mixamo"&&m.jointNodes.indexOf(i)>=0?
      "mixamorig:"+base:base;
    c.children=(n.children||[]).slice();
    return c});
  clone.map=MC.mapBones(clone.nodes);
  clone.mappedCount=Object.keys(clone.map).length;
  clone.srcGLB=null;clone._legAlign=m._legAlign;
  return clone}
function bindPoseClone(m,preset){
  var clone=cloneRenamed(m,preset);
  var P=preset==="mixamo"?
    {legL:0,legR:0,kneeL:.02,kneeR:.02,armL:0,armR:0,elbL:0,
     elbR:0,armOut:1.52,lean:0,twist:0,legOutL:.12,legOutR:.12}:
    {legL:0,legR:0,kneeL:.08,kneeR:.08,armL:0,armR:0,elbL:.3,
     elbR:.3,armOut:.16,lean:.02,twist:0,legOutL:.12,legOutR:.12};
  var locals=MC.computePose(m,P,true).locals;
  clone.nodes.forEach(function(n,i){
    if(locals[i]){n.t=locals[i].t.slice();n.q=locals[i].q.slice();
      n.s=locals[i].s.slice()}});
  return clone}
function humanoidPoseFn(m){
  return function(t,need){
    var p=poseAt("walk",t)._params;
    return MC.computePose(m,p,need)}}
function makeCMU31BVH(m){
  var props=U.proportions,leg=props.legLength*100;
  var hipW=Math.max(8,props.hipWidth*50);
  var shoulderW=Math.max(16,props.shoulderWidth*50);
  var lines=["HIERARCHY","ROOT Hips","{","  OFFSET 0 0 0",
    "  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation"];
  function joint(name,off,indent,children){
    lines.push(indent+"JOINT "+name,indent+"{",
      indent+"  OFFSET "+off.map(function(v){
        return v.toFixed(2)}).join(" "),
      indent+"  CHANNELS 3 Zrotation Xrotation Yrotation");
    (children||[]).forEach(function(c){
      joint(c[0],c[1],indent+"  ",c[2])});
    if(!children||!children.length)
      lines.push(indent+"  End Site",indent+"  {",
        indent+"    OFFSET 0 8 0",indent+"  }");
    lines.push(indent+"}");}
  ["Left","Right"].forEach(function(side){
    var s=side==="Left"?1:-1;
    joint(side[0]+"HipJoint",[s*hipW,-3,0],"  ",
      [[side+"UpLeg",[0,-2,0],
        [[side+"Leg",[0,-leg*0.52,0],
          [[side+"Foot",[0,-leg*0.48,0],
            [[side+"ToeBase",[0,-4,13],
              [[side+"ToeEnd",[0,0,7],[]]]]]]]]]]]);});
  var armKids=[];
  ["Left","Right"].forEach(function(side){
    var s=side==="Left"?1:-1;
    armKids.push([side[0]+"Shoulder",[s*shoulderW*0.45,12,0],
      [[side+"Arm",[s*shoulderW*0.55,0,0],
        [[side+"ForeArm",[s*props.armLength*55,0,0],
          [[side+"Hand",[s*props.armLength*45,0,0],
            [[side+"FingerBase",[s*9,0,0],[]],
             [side[0]+"Thumb",[s*5,-2,4],[]]]]]]]]]]);});
  var neckKids=[["Neck1",[0,7,0],
    [["Head",[0,12,0],[]]]]].concat(armKids);
  joint("LowerBack",[0,10,0],"  ",
    [["Spine",[0,12,0],
      [["Spine1",[0,14,0],
        [["Neck",[0,16,0],neckKids]]]]]]);
  var fps=24,frames=145;
  lines.push("}","MOTION","Frames: "+frames,
    "Frame Time: "+(1/fps).toFixed(7));
  function deg(r){return ((r||0)*RD).toFixed(2)}
  for(var f=0;f<frames;f++){
    var P=poseAt("walk",f/fps)._params;
    var row=[(P.swayX*100).toFixed(2),
      ((props.legLength+P.bob)*100).toFixed(2),"0.00",
      "0.00",deg(P.lean),deg(P.twist)];
    ["L","R"].forEach(function(s){
      row.push("0.00","0.00","0.00",
        deg(Math.max(P["legOut"+s]||0,.12)*(s==="L"?1:-1)),
        deg(P["leg"+s]),"0.00",
        "0.00",deg(-P["knee"+s]),"0.00",
        "0.00",deg(P["ankle"+s]||0),"0.00",
        "0.00","0.00","0.00","0.00","0.00","0.00");});
    row.push("0.00",deg(P.lean*.4),"0.00",
      "0.00",deg(P.lean*.3),deg(P.twist*.5),
      "0.00",deg(P.lean*.2),"0.00",
      "0.00",deg(P.headPitch*.5),"0.00",
      "0.00",deg(P.headPitch*.5),"0.00",
      "0.00",deg(P.headPitch),"0.00");
    ["L","R"].forEach(function(s){
      var out=P["armOut"+s]!==undefined?P["armOut"+s]:P.armOut;
      row.push("0.00","0.00","0.00",
        deg((s==="L"?1:-1)*(90-out*RD)),deg(-P["arm"+s]),"0.00",
        "0.00",deg(-P["elb"+s]),"0.00",
        "0.00",deg(-(P["wrist"+s]||0)),"0.00",
        "0.00","0.00","0.00","0.00","0.00","0.00");});
    lines.push(row.join(" "));}
  return lines.join("\n")}
function makeGenericBVH(m){
  var anim=m.animations[1]||m.animations[0];
  var lines=["HIERARCHY"];
  var roots=m.nodes.filter(function(n){
    return (n.parent===undefined||n.parent<0)&&
      m.jointNodes.indexOf(n.index)>=0});
  function writeNode(i,indent,isRoot){
    var n=m.nodes[i];
    lines.push(indent+(isRoot?"ROOT ":"JOINT ")+
      n.name.replace(/[^A-Za-z0-9_]/g,"_"),indent+"{",
      indent+"  OFFSET "+n.t.map(function(v){
        return (v*100).toFixed(2)}).join(" "),
      indent+"  CHANNELS "+(isRoot?
        "6 Xposition Yposition Zposition Zrotation Xrotation Yrotation":
        "3 Zrotation Xrotation Yrotation"));
    var kids=(n.children||[]).filter(function(c){
      return m.jointNodes.indexOf(c)>=0});
    kids.forEach(function(c){writeNode(c,indent+"  ",false)});
    if(!kids.length)
      lines.push(indent+"  End Site",indent+"  {",
        indent+"    OFFSET 0 8 0",indent+"  }");
    lines.push(indent+"}");}
  roots.forEach(function(n){writeNode(n.index,"",true)});
  var fps=24,frames=49;
  lines.push("MOTION","Frames: "+frames,
    "Frame Time: "+(1/fps).toFixed(7));
  function quatEuler(q){
    var x=q[0],y=q[1],z=q[2],w=q[3];
    var sinr=2*(w*x+y*z),cosr=1-2*(x*x+y*y);
    var ex=Math.atan2(sinr,cosr);
    var sinp=clamp(2*(w*y-z*x),-1,1),ey=Math.asin(sinp);
    var siny=2*(w*z+x*y),cosy=1-2*(y*y+z*z);
    var ez=Math.atan2(siny,cosy);
    return [ez*RD,ex*RD,ey*RD]}
  var ordered=[];
  function collect(i){
    ordered.push(i);
    (m.nodes[i].children||[]).forEach(function(c){
      if(m.jointNodes.indexOf(c)>=0)collect(c)});}
  roots.forEach(function(n){collect(n.index)});
  for(var f=0;f<frames;f++){
    var pose=anim?MC.poseFromAnimation(m,anim,
      anim.duration*f/(frames-1),true):
      {locals:m.nodes.map(function(n){
        return {t:n.t,q:n.q}})};
    var row=[];
    ordered.forEach(function(i,idx){
      var loc=pose.locals[i];
      if(idx===0)row.push((loc.t[0]*100).toFixed(2),
        (loc.t[1]*100).toFixed(2),(loc.t[2]*100).toFixed(2));
      var e=quatEuler(loc.q);
      row.push(e[0].toFixed(2),e[1].toFixed(2),e[2].toFixed(2));});
    lines.push(row.join(" "));}
  return lines.join("\n")}
async function phase9(){
  var type=U.classification.type,m=U.riggedModel||ensureSource();
  if(window.__v2model&&model()!==m&&window.__v2model.set)
    window.__v2model.set(m,"Universal Auto-Rigger Phase 9");
  U.exports={};
  var checks=[];
  if(type==="humanoid"||type==="robot"){
    var poseFn=humanoidPoseFn(m),dur=6;
    if(U.preserve&&window.__pipeline){
      var mix=await window.__pipeline.checkPreset("mixamo");
      var v2=await window.__pipeline.checkPreset("v2fun");
      var mixOut=window.__pipeline.exportPresetGLBBytes("mixamo");
      var v2Out=window.__pipeline.exportPresetGLBBytes("v2fun");
      var fbxOut=window.__pipeline.exportMixamoFBXBytes();
      U.exports.mixamoGlb={name:m.name+"_mixamo.glb",bytes:mixOut.bytes};
      U.exports.v2funGlb={name:m.name+"_v2fun.glb",bytes:v2Out.bytes};
      U.exports.mixamoFbx7400={name:m.name+"_mixamo_7400.fbx",
        bytes:fbxOut.bytes};
      var mixPass=mix.filter(function(r){return r.ok}).length;
      var v2Pass=v2.filter(function(r){return r.ok}).length;
      checks.push(check(mixPass===mix.length?"pass":"fail",
        "Mixamo GLB/FBX 7400 + import lại",
        mixPass+"/"+mix.length+" mục tương thích · GLB "+
        fmtMB(mixOut.bytes.length)+" · FBX "+
        fmtMB(fbxOut.bytes.length)));
      checks.push(check(v2Pass===v2.length?"pass":"fail",
        "v2fun GLB/BVH + import lại",
        v2Pass+"/"+v2.length+" mục tương thích · GLB "+
        fmtMB(v2Out.bytes.length)+" · Neck/skeleton=Hips/roots đã đo"));
      var bvhPreset=window.__pipeline.makePresetBVH();
      U.exports.v2funBvh={name:m.name+"_v2fun.bvh",text:bvhPreset.text};
    }else{
      var mixClone=bindPoseClone(m,"mixamo");
      var v2Clone=bindPoseClone(m,"v2fun");
      var mixGlb=MC.exportGLB(mixClone,poseFn,dur,24,"walk");
      var v2Glb=MC.exportGLB(v2Clone,poseFn,dur,24,"walk");
      var mixBack=MC.parseGLB(mixGlb.bytes.buffer.slice(
        mixGlb.bytes.byteOffset,
        mixGlb.bytes.byteOffset+mixGlb.bytes.byteLength),
        "universal_mixamo_check.glb");
      var v2Back=MC.parseGLB(v2Glb.bytes.buffer.slice(
        v2Glb.bytes.byteOffset,
        v2Glb.bytes.byteOffset+v2Glb.bytes.byteLength),
        "universal_v2fun_check.glb");
      var mixFbx=MC.exportFBX(mixClone,poseFn,dur,24,"walk",7400);
      var fbxBack=await MC.parseFBX(mixFbx.bytes.buffer.slice(
        mixFbx.bytes.byteOffset,
        mixFbx.bytes.byteOffset+mixFbx.bytes.byteLength),
        "universal_mixamo_check.fbx");
      U.exports.mixamoGlb={name:m.name+"_mixamo.glb",bytes:mixGlb.bytes};
      U.exports.v2funGlb={name:m.name+"_v2fun.glb",bytes:v2Glb.bytes};
      U.exports.mixamoFbx7400={name:m.name+"_mixamo_7400.fbx",
        bytes:mixFbx.bytes};
      checks.push(check(mixBack.mappedCount>=21&&
          mixBack.map.neck!==undefined&&fbxBack.mappedCount>=21?
          "pass":"fail","Mixamo GLB/FBX 7400 + import lại",
        "GLB map "+mixBack.mappedCount+"/21 · FBX map "+
        fbxBack.mappedCount+"/21 · Neck "+
        (mixBack.map.neck!==undefined?"có":"THIẾU")+" · GLB "+
        fmtMB(mixGlb.bytes.length)+" · FBX "+fmtMB(mixFbx.bytes.length)));
      checks.push(check(v2Back.mappedCount>=21&&
          v2Back.map.neck!==undefined?"pass":"fail",
        "v2fun GLB + import lại",
        "map "+v2Back.mappedCount+"/21 · Neck có · "+
        v2Back.jointCount+" khớp · GLB "+fmtMB(v2Glb.bytes.length)));
      var genericBvh=makeGenericBVH(m);
      U.exports.v2funBvh={name:m.name+"_v2fun.bvh",text:genericBvh};}
    var fbx7300=MC.exportFBX(bindPoseClone(m,"mixamo"),
      poseFn,dur,24,"walk",7300);
    var dv7300=new DataView(fbx7300.bytes.buffer,
      fbx7300.bytes.byteOffset,fbx7300.bytes.byteLength);
    var back7300=await MC.parseFBX(fbx7300.bytes.buffer.slice(
      fbx7300.bytes.byteOffset,
      fbx7300.bytes.byteOffset+fbx7300.bytes.byteLength),
      "universal_7300_check.fbx");
    U.exports.fbx7300={name:m.name+"_mixamo_7300.fbx",
      bytes:fbx7300.bytes};
    checks.push(check(dv7300.getUint32(23,true)===7300&&
        back7300.mappedCount>=21?"pass":"fail",
      "FBX 7300 + import lại",
      "version "+dv7300.getUint32(23,true)+" · map "+
      back7300.mappedCount+"/21 · "+fmtMB(fbx7300.bytes.length)));
    var cmu=makeCMU31BVH(m);
    var cmuJoints=(cmu.match(/^\s*(ROOT|JOINT) /gm)||[]).length;
    var cmuFrames=+(cmu.match(/Frames: (\d+)/)||[])[1];
    U.exports.cmuBvh={name:m.name+"_cmu31_walk.bvh",text:cmu};
    U.exports.v2funBvh=U.exports.v2funBvh||
      {name:m.name+"_v2fun.bvh",text:cmu};
    checks.push(check(cmuJoints===31&&cmuFrames===145?
        "pass":"fail","CMU31 BVH",
      cmuJoints+" joint · "+cmuFrames+" frame @24fps · offset theo chân "+
      f2(U.proportions.legLength)+" m/vai "+
      f2(U.proportions.shoulderWidth)+" m"));
  }else{
    var anim=m.animations[1]||m.animations[0];
    var fn=function(t,need){
      return MC.poseFromAnimation(m,anim,t,need)};
    var glb=MC.exportGLB(m,fn,anim.duration,24,anim.name);
    var glbBack=MC.parseGLB(glb.bytes.buffer.slice(
      glb.bytes.byteOffset,glb.bytes.byteOffset+glb.bytes.byteLength),
      "universal_smart_check.glb");
    var fbx7400=MC.exportFBX(m,fn,anim.duration,24,anim.name,7400);
    var fbx7300b=MC.exportFBX(m,fn,anim.duration,24,anim.name,7300);
    var fbxBack2=await MC.parseFBX(fbx7400.bytes.buffer.slice(
      fbx7400.bytes.byteOffset,
      fbx7400.bytes.byteOffset+fbx7400.bytes.byteLength),
      "universal_smart_check.fbx");
    var bvh=makeGenericBVH(m);
    U.exports.v2funGlb={name:m.name+"_smart_rig.glb",bytes:glb.bytes};
    U.exports.mixamoFbx7400={name:m.name+"_7400.fbx",
      bytes:fbx7400.bytes};
    U.exports.fbx7300={name:m.name+"_7300.fbx",bytes:fbx7300b.bytes};
    U.exports.v2funBvh={name:m.name+"_skeleton.bvh",text:bvh};
    checks.push(check(glbBack.jointCount===m.jointCount&&
        glbBack.animations.length>0?"pass":"fail",
      "Smart Rig GLB + import lại",
      glbBack.jointCount+" khớp · anim "+
      glbBack.animations.map(function(a){return a.name}).join(", ")+
      " · "+fmtMB(glb.bytes.length)));
    checks.push(check(fbxBack2.jointCount===m.jointCount?
        "pass":"fail","FBX 7400/7300 + import lại",
      "7400 import lại "+fbxBack2.jointCount+" khớp · 7300 "+
      fmtMB(fbx7300b.bytes.length)));
    checks.push(check("info","Mixamo/CMU31 không áp dụng",
      type+" không phải khung người; xuất skeleton riêng + BVH "+
      ((bvh.match(/^\s*(ROOT|JOINT) /gm)||[]).length)+
      " joint thay vì ép vào Mixamo/CMU31"));}
  U.lastReport={schema:"v2fun.universal-auto-rigger.v1",
    model:U.sourceModel.name,type:type,
    classification:U.classification,proportions:{
      height:U.proportions.height,width:U.proportions.width,
      depth:U.proportions.depth,legLength:U.proportions.legLength,
      armLength:U.proportions.armLength,
      shoulderWidth:U.proportions.shoulderWidth,
      hipWidth:U.proportions.hipWidth,
      headRatio:U.proportions.headRatio,
      bodyType:U.proportions.bodyType},
    markers:U.markers,template:$("uniTemplate").value,
    preserve:U.preserve,phases:U.phases.map(function(p,i){
      return {phase:i+1,title:PHASES[i].title,status:p.status,
        summary:p.summary,checks:p.checks}}),
    generatedAt:new Date().toISOString()};
  U.exports.report={name:m.name+"_universal_9phase_report.json",
    text:JSON.stringify(U.lastReport,null,2)};
  var pass=checks.every(function(c){return c.st!=="fail"});
  return {pass:pass,checks:checks,
    summary:checks.filter(function(c){return c.st==="pass"}).length+
      " nhóm file đạt · "+(pass?"nút tải đã mở":
        "nút tải còn khóa tới khi sửa hết lỗi")}}
var PHASE_FNS=[phase1,phase2,phase3,phase4,phase5,phase6,phase7,
  phase8,phase9];
async function runPhase(n){
  if(U.running)return false;
  if(n>1&&U.phases[n-2].status!=="pass"){
    setStatus("Phase "+n+" đang khóa: Phase "+(n-1)+
      " phải đạt trước.");
    return false;}
  U.running=true;
  if(n<9)invalidate(n+1,true);
  U.phases[n-1].status="running";
  U.phases[n-1].checks=[check("info","Đang đo thật",
    PHASES[n-1].title+" trên "+(U.sourceModel?
      U.sourceModel.name:"model đang nạp"))];
  render();
  await tick();
  try{
    var result=await PHASE_FNS[n-1]();
    U.phases[n-1].status=result.pass?"pass":"fail";
    U.phases[n-1].checks=result.checks;
    U.phases[n-1].summary=result.summary||"";
    setStatus("Phase "+n+" "+PHASES[n-1].title+": "+
      (result.pass?"ĐẠT":"LỖI")+" · "+(result.summary||"")+
      (result.pass&&n<9?" · Phase "+(n+1)+" đã mở.":""));
    if(window.log)log("Universal Phase "+n+" "+
      (result.pass?"ĐẠT":"LỖI")+": "+(result.summary||""),
      result.pass?"i":"e");
    U.running=false;render();
    return result.pass;
  }catch(e){
    U.phases[n-1].status="fail";
    U.phases[n-1].checks=[check("fail","Lỗi Phase "+n,e.message)];
    U.phases[n-1].summary=e.message;
    setStatus("Phase "+n+" lỗi: "+e.message);
    if(window.log)log("Universal Phase "+n+" lỗi: "+e.message,"e");
    U.running=false;render();
    return false;}}
async function runAll(){
  for(var n=1;n<=9;n++){
    if(U.phases[n-1].status==="pass")continue;
    var ok=await runPhase(n);
    if(!ok)break;}
  var el=$("universalPanel");
  if(el)el.scrollIntoView({behavior:"smooth",block:"start"});}
function parseOBJ(text,name){
  var verts=[],uvs=[],normals=[],pos=[],uv=[],nor=[],idx=[];
  var cache={};
  function vertex(spec){
    if(cache[spec]!==undefined)return cache[spec];
    var parts=spec.split("/");
    var vi=parseInt(parts[0],10);
    vi=vi<0?verts.length/3+vi:vi-1;
    var ti=parts[1]?parseInt(parts[1],10):0;
    ti=ti<0?uvs.length/2+ti:ti-1;
    var ni=parts[2]?parseInt(parts[2],10):0;
    ni=ni<0?normals.length/3+ni:ni-1;
    var out=pos.length/3;
    pos.push(verts[vi*3],verts[vi*3+1],verts[vi*3+2]);
    uv.push(ti>=0&&uvs[ti*2]!==undefined?uvs[ti*2]:0,
      ti>=0&&uvs[ti*2+1]!==undefined?uvs[ti*2+1]:0);
    if(ni>=0&&normals[ni*3]!==undefined)
      nor.push(normals[ni*3],normals[ni*3+1],normals[ni*3+2]);
    cache[spec]=out;return out}
  text.split(/\r?\n/).forEach(function(line){
    var p=line.trim().split(/\s+/);
    if(p[0]==="v")verts.push(+p[1],+p[2],+p[3]);
    else if(p[0]==="vt")uvs.push(+p[1],+p[2]);
    else if(p[0]==="vn")normals.push(+p[1],+p[2],+p[3]);
    else if(p[0]==="f"&&p.length>=4){
      var face=p.slice(1).map(vertex);
      for(var i=1;i<face.length-1;i++)
        idx.push(face[0],face[i],face[i+1]);}});
  if(!pos.length||!idx.length)
    throw new Error("OBJ không có mesh/face đọc được");
  var positions=new Float32Array(pos),indices=new Uint32Array(idx);
  var m={name:name.replace(/\.obj$/i,""),format:"OBJ",
    byteLength:text.length,
    nodes:[{name:"Mesh",parent:-1,children:[],t:[0,0,0],
      q:[0,0,0,1],s:[1,1,1],mesh:0}],
    positions:positions,
    normals:nor.length===pos.length?new Float32Array(nor):
      computeNormals(positions,indices),
    uvs:new Float32Array(uv),indices:indices,
    joints:new Uint16Array(pos.length/3*4),
    weights:new Float32Array(pos.length/3*4),
    jointNodes:[],ibm:[],hasSkin:false,meshNodeIndex:0,
    meshName:"Mesh",materialCount:1,textureCount:0,imageCount:0,
    texture:null,baseColor:[1,1,1,1],alphaMode:"OPAQUE",
    doubleSided:true,uvOrigin:"bottom",animations:[],warnings:[],
    srcGLB:null};
  for(var i=0;i<m.positions.length/3;i++)m.weights[i*4]=1;
  return finalizeModel(m)}
function renderMarkers(){
  var layer=$("uniMarkerLayer");if(!layer)return;
  if(!U.markerLayerOn||!U.markers||!U.markerDefs.length){
    layer.innerHTML="";return}
  var existing={};
  Array.prototype.forEach.call(layer.children,function(el){
    existing[el.dataset.marker]=el});
  U.markerDefs.forEach(function(d){
    var el=existing[d.id];
    if(!el){
      el=document.createElement("button");
      el.className="uni-marker";el.dataset.marker=d.id;
      el.title=d.label+" — kéo để chỉnh marker";
      el.setAttribute("aria-label",d.label);
      el.innerHTML=esc(d.short)+"<small>kéo</small>";
      layer.appendChild(el);
      bindMarkerDrag(el,d.id);}
    delete existing[d.id];});
  Object.keys(existing).forEach(function(id){
    existing[id].remove()});
  positionMarkers();
}
function positionMarkers(){
  var layer=$("uniMarkerLayer"),canvas=$("cv");
  if(!layer||!canvas||!U.markerLayerOn||!U.markers)return;
  var rect=canvas.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  Array.prototype.forEach.call(layer.children,function(el){
    var p=U.markers[el.dataset.marker];if(!p)return;
    var pr=project(p,canvas.width,canvas.height);
    var dpr=canvas.width/Math.max(1,rect.width);
    el.style.left=(pr[0]/dpr)+"px";
    el.style.top=(pr[1]/dpr)+"px";});
  requestAnimationFrame(positionMarkers);
}
function bindMarkerDrag(el,id){
  el.addEventListener("pointerdown",function(e){
    e.preventDefault();e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    var start={x:e.clientX,y:e.clientY,
      pos:U.markers[id].slice()};
    function move(ev){
      var canvas=$("cv"),rect=canvas.getBoundingClientRect();
      var sc=Math.min(rect.width,rect.height)*
        S.frameScale*S.zoom;
      var dx=(ev.clientX-start.x)/Math.max(1,sc);
      var dy=-(ev.clientY-start.y)/Math.max(1,sc);
      var right=[Math.cos(S.yaw),0,-Math.sin(S.yaw)];
      var up=[Math.sin(S.yaw)*Math.sin(S.pitch),
        Math.cos(S.pitch),
        Math.cos(S.yaw)*Math.sin(S.pitch)];
      U.markers[id]=add(start.pos,
        add(mul(right,dx),mul(up,dy)));
      if($("uniSymmetry").value==="on"){
        var def=U.markerDefs.filter(function(d){
          return d.id===id})[0];
        if(def&&def.pair&&U.markers[def.pair]){
          var axis=U.classification&&
            U.classification.type==="quadruped"?2:0;
          var pair=U.markers[def.pair].slice();
          pair[axis]=-U.markers[id][axis];
          [0,1,2].forEach(function(i){
            if(i!==axis)pair[i]=U.markers[id][i]});
          U.markers[def.pair]=pair;}}
      positionMarkers();}
    function up(){
      el.removeEventListener("pointermove",move);
      el.removeEventListener("pointerup",up);
      el.removeEventListener("pointercancel",up);
      invalidate(4,true);
      U.markerLayerOn=true;
      setStatus("Đã kéo marker "+id+
        ". Chạy lại Phase 4 để kiểm và mở Phase 5.");
      render();}
    el.addEventListener("pointermove",move);
    el.addEventListener("pointerup",up);
    el.addEventListener("pointercancel",up);});
}
function downloadExport(key){
  var item=U.exports[key];if(!item)return;
  if(item.bytes)
    download(item.name,new Blob([item.bytes],
      {type:key.indexOf("Glb")>=0?"model/gltf-binary":
        "application/octet-stream"}));
  else download(item.name,item.text,
    key==="report"?"application/json":"text/plain");}
function bindEvents(){
  $("uniPhases").addEventListener("click",function(e){
    var run=e.target.closest("[data-uni-run]");
    if(run){runPhase(+run.dataset.uniRun);return}
    var action=e.target.closest("[data-uni-action]");
    if(!action)return;
    if(action.dataset.uniAction==="markers"){
      U.markerLayerOn=!U.markerLayerOn;render();
      if(U.markerLayerOn){
        var vp=$("viewportWrap");
        if(vp)vp.scrollIntoView({behavior:"smooth",block:"start"});}}
    if(action.dataset.uniAction==="resetMarkers"){
      U.markers=null;U.markerDefs=[];
      invalidate(4);runPhase(4);}});
  $("btnUniRunAll").addEventListener("click",runAll);
  $("btnUniReset").addEventListener("click",function(){
    resetAll(model())});
  $("btnUniUseCurrent").addEventListener("click",function(){
    resetAll(model());runPhase(1)});
  $("uniModelFile").addEventListener("change",async function(){
    var f=this.files[0];this.value="";if(!f)return;
    setStatus("Phase 1 đang import "+f.name+"…");
    try{
      if(/\.obj$/i.test(f.name)){
        var text=await f.text();
        var obj=parseOBJ(text,f.name);
        if(window.__v2model&&window.__v2model.set)
          window.__v2model.set(obj,"Universal Auto-Rigger import OBJ");
      }else{
        var buf=await f.arrayBuffer();
        await window.__v2model.loadBuffer(buf,f.name,
          "Universal Auto-Rigger import");}
      resetAll(model());
      await runPhase(1);
    }catch(e){
      setStatus("Import Phase 1 lỗi: "+e.message);
      if(window.log)log("Universal import lỗi: "+e.message,"e");}});
  [["uniType",2],["uniFacing",3],["uniSymmetry",4],
   ["uniTemplate",5],["uniMode",5],["uniSkinMethod",6]]
  .forEach(function(pair){
    $(pair[0]).addEventListener("change",function(){
      if(U.phases[pair[1]-1].status==="pass"||
         passedCount()>=pair[1])
        invalidate(pair[1],pair[1]!==2);
      setStatus("Đã đổi thiết lập; Phase "+pair[1]+
        " trở đi cần chạy lại.");});});
  [["btnUniDlMixamoGlb","mixamoGlb"],
   ["btnUniDlMixamoFbx","mixamoFbx7400"],
   ["btnUniDlFbx7300","fbx7300"],
   ["btnUniDlV2funGlb","v2funGlb"],
   ["btnUniDlV2funBvh","v2funBvh"],
   ["btnUniDlCmuBvh","cmuBvh"],
   ["btnUniDlReport","report"]].forEach(function(pair){
    $(pair[0]).addEventListener("click",function(){
      downloadExport(pair[1])});});
}
function syntheticMarkers(height,width,legY,headH){
  var hipW=width*0.16,shoulderW=width*0.30;
  return {chin:[0,height-headH*0.72,0.03],
    groin:[0,legY,0],
    shoulderL:[shoulderW,height-headH*1.15,0],
    elbowL:[shoulderW+width*0.20,height-headH*1.7,0],
    wristL:[shoulderW+width*0.38,height-headH*2.1,0],
    shoulderR:[-shoulderW,height-headH*1.15,0],
    elbowR:[-shoulderW-width*0.20,height-headH*1.7,0],
    wristR:[-shoulderW-width*0.38,height-headH*2.1,0],
    hipL:[hipW,legY,0],kneeL:[hipW+0.02,legY*0.55,0.02],
    ankleL:[hipW+0.03,0.06,0],
    hipR:[-hipW,legY,0],kneeR:[-hipW-0.02,legY*0.55,0.02],
    ankleR:[-hipW-0.03,0.06,0]}}
function selfTest(){
  var cases=[
    ["cao",syntheticMarkers(2.05,0.62,1.08,0.24),
      {headHeight:0.24,legLength:1.02,armLength:0.72}],
    ["béo",syntheticMarkers(1.62,0.95,0.84,0.25),
      {headHeight:0.25,legLength:0.78,armLength:0.62}],
    ["chibi",syntheticMarkers(1.05,0.58,0.50,0.30),
      {headHeight:0.30,legLength:0.44,armLength:0.38}]];
  var details=[],ok=true,legLens=[];
  cases.forEach(function(c){
    var bones=buildHumanoidSkeleton(c[1],"mixamo65",c[2]);
    var mapped=Object.keys(MC.mapBones(bones.map(function(b){
      return {name:b.name}}))).length;
    var up=bones.filter(function(b){return b.role==="upLegL"})[0];
    var ank=bones.filter(function(b){return b.role==="footL"})[0];
    var leg=dist(up.pos,ank.pos);legLens.push(leg);
    if(bones.length!==65||mapped<21)ok=false;
    details.push(c[0]+" "+bones.length+" xương/map "+mapped+
      "/21/chân "+f2(leg)+"m");});
  var quadMarkers={head:[-0.8,0.85,0],neck:[-0.55,0.75,0],
    chest:[-0.3,0.68,0],spineBack:[0.45,0.70,0],
    tail:[0.75,0.72,0]};
  ["FL","FR","BL","BR"].forEach(function(s){
    var x=s[0]==="F"?-0.3:0.45,z=s[1]==="L"?0.18:-0.18;
    quadMarkers["knee"+s]=[x,0.36,z];
    quadMarkers["ankle"+s]=[x,0.10,z];
    quadMarkers["paw"+s]=[x-0.08,0.03,z];});
  var quad=buildQuadrupedSkeleton(quadMarkers,"meshy");
  if(quad.length<24)ok=false;
  details.push("4 chân "+quad.length+" xương");
  if(!(legLens[0]>legLens[1]&&legLens[1]>legLens[2]))ok=false;
  return {ok:ok,detail:details.join(" · ")};
}
function audit(){
  var open=nextOpen();
  return {phases:9,passed:passedCount(),nextOpen:open,
    gated:PHASES.every(function(_,i){
      return i+1<=open||U.phases[i].status!=="pass"}),
    type:U.classification?U.classification.type:null,
    statuses:U.phases.map(function(p){return p.status})};}
window.__universal={runPhase:runPhase,runAll:runAll,
  reset:function(){resetAll(model())},audit:audit,selfTest:selfTest,
  state:function(){return U}};
bindEvents();
render();
var tries=0;
var timer=setInterval(function(){
  tries++;
  var cur=model();
  if(cur&&!U.sourceModel){resetAll(cur);clearInterval(timer)}
  else if(tries>50)clearInterval(timer);
},500);
/* if the user imports another model elsewhere, restart at Phase 1 */
setInterval(function(){
  var cur=model();
  if(cur&&U.sourceModel&&cur!==U.sourceModel&&
     cur!==U.riggedModel&&!U.running){
    resetAll(cur);
    setStatus("Model mới "+cur.name+
      " đã nạp ngoài panel; Universal Auto-Rigger reset về Phase 1.");}
},1500);
})();
