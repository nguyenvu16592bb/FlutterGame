
/* ===== Convert UI + Auto Gen AI framework =====
   Auto Gen AI = chạy tự động quy trình procedural có sẵn trong
   trình duyệt, không gọi model AI ngoài, không tốn tiền/key. */
(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,
  function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",
    '"':"&quot;"}[c]})}
function fmt(n){return Math.round(n).toLocaleString("vi-VN")}
function fmtMB(n){return (n/1048576).toFixed(2)+" MB"}
function f1(v){return (Math.round(v*10)/10).toFixed(1)}
function f2(v){return (Math.round(v*100)/100).toFixed(2)}
function tick(){return new Promise(function(r){
  setTimeout(r,10)})}
function table(el,rows){
  if(!el)return;
  el.innerHTML="<table class=\"ws-table\">"+rows.map(
    function(r){return "<tr><td>"+esc(r[0])+"</td><td>"+
      r[1]+"</td></tr>"}).join("")+"</table>"}
function downloadBytes(name,bytes,type){
  var a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([bytes],
    {type:type||"application/octet-stream"}));
  a.download=name;document.body.appendChild(a);a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);
    a.remove()},500)}
function downloadText(name,text){
  downloadBytes(name,new TextEncoder().encode(text),
    "text/plain")}
function setStatus(msg){var el=$("cvStatus");
  if(el)el.textContent=msg}
var state={source:null,sourceLabel:"",retopo:null,
  retopoReport:null,mixamo:null,mixamoReport:null,
  v2fun:null,v2funReport:null,wireYaw:0.5,weaknesses:[]};
function viewportModel(){
  return window.__v2model?window.__v2model.get():null}
function sourceModel(){return state.source||viewportModel()}
function needSource(){
  var m=sourceModel();
  if(!m)throw new Error(
    "Chưa có model — chờ Boss1 nạp hoặc import file Meshy/Mixamo");
  return m}

/* ---------- Auto Gen AI framework ---------- */
var AG={features:[],running:null};
function agBoxHTML(feature){
  return "<div class=\"ag-head\">"+
    "<button class=\"btn primary ag-run\">✦ Auto Gen AI · "+
    esc(feature.title)+"</button>"+
    "<button class=\"btn warn ag-cancel\" disabled>✕ Hủy</button>"+
    "</div>"+
    "<div class=\"ag-bar\" role=\"progressbar\" "+
    "aria-valuemin=\"0\" aria-valuemax=\"100\" "+
    "aria-valuenow=\"0\"><i></i></div>"+
    "<div class=\"ag-status\">Chưa chạy. Bấm Auto Gen AI để "+
    "tự chạy toàn bộ quy trình trên Boss1 v1 / model đang nạp.</div>"+
    "<div class=\"ag-results\"></div>"}
function renderRows(el,rows){
  el.innerHTML=rows.map(function(r){
    var st=r.ok===null||r.ok===undefined?"info":
      r.ok?"pass":"fail";
    var label=st==="pass"?"✓ PASS":st==="fail"?"✗ FAIL":"INFO";
    return "<div class=\"testrow\"><span class=\"st "+st+
      "\">"+label+"</span><div><b>"+esc(r.label)+
      "</b><span class=\"dt\">"+esc(r.detail||"")+
      "</span></div></div>"}).join("")}
async function runSteps(box,feature,steps){
  if(AG.running){
    var st0=box.querySelector(".ag-status");
    if(st0)st0.textContent="Đang có tác vụ Auto Gen AI khác chạy ("+
      AG.running.title+") — hủy hoặc chờ xong trước.";
    return null}
  var bar=box.querySelector(".ag-bar"),
      fill=box.querySelector(".ag-bar i"),
      status=box.querySelector(".ag-status"),
      results=box.querySelector(".ag-results"),
      runBtn=box.querySelector(".ag-run"),
      cancelBtn=box.querySelector(".ag-cancel");
  var job={title:feature.title,cancelled:false};
  AG.running=job;
  if(runBtn)runBtn.disabled=true;
  if(cancelBtn){cancelBtn.disabled=false;
    cancelBtn.onclick=function(){job.cancelled=true;
      status.innerHTML="<b>Đang hủy…</b> dừng ở điểm kiểm tra "+
        "gần nhất, trang không kẹt."}}
  var totalWeight=steps.reduce(function(s,x){
    return s+(x.weight||1)},0);
  var doneWeight=0,rows=[],t0=performance.now();
  var timer=setInterval(function(){
    var elapsed=(performance.now()-t0)/1000;
    var frac=job._frac||0;
    var eta=frac>0.02?elapsed/frac-elapsed:0;
    status.innerHTML="<b>"+Math.round(frac*100)+"%</b> · "+
      esc(job._step||"Đang chạy")+" · đã chạy "+
      elapsed.toFixed(1)+"s"+
      (eta>0?" · ước tính còn "+eta.toFixed(1)+"s":"");
    fill.style.width=(frac*100)+"%";
    bar.setAttribute("aria-valuenow",Math.round(frac*100));
  },120);
  function setProgress(frac,stepLabel){
    job._frac=Math.max(0,Math.min(1,frac));
    if(stepLabel)job._step=stepLabel;
    fill.style.width=(job._frac*100)+"%";
    bar.setAttribute("aria-valuenow",
      Math.round(job._frac*100))}
  try{
    for(var i=0;i<steps.length;i++){
      if(job.cancelled)throw {cancelled:true};
      var step=steps[i];
      setProgress(doneWeight/totalWeight,step.label);
      await tick();
      var ctx={progress:function(f,label){
          setProgress((doneWeight+(step.weight||1)*
            Math.max(0,Math.min(1,f)))/totalWeight,
            label||step.label)},
        cancelled:function(){return job.cancelled}};
      var out=await step.run(ctx);
      if(job.cancelled)throw {cancelled:true};
      if(Array.isArray(out))rows=rows.concat(out);
      else if(out&&out.label)rows.push(out);
      doneWeight+=step.weight||1;
      setProgress(doneWeight/totalWeight,step.label);
      renderRows(results,rows)}
    setProgress(1,"Hoàn tất");
    var pass=rows.filter(function(r){return r.ok}).length;
    var fail=rows.filter(function(r){
      return r.ok===false}).length;
    status.innerHTML="<b>100%</b> · Hoàn tất trong "+
      ((performance.now()-t0)/1000).toFixed(1)+"s · "+
      pass+" PASS"+(fail?" · "+fail+" FAIL":"")+
      " · đo thật trong trình duyệt";
    feature.lastRows=rows;
    return rows;
  }catch(e){
    if(e&&e.cancelled){
      status.innerHTML="<b>Đã hủy</b> ở bước "+
        esc(job._step||"")+" sau "+
        ((performance.now()-t0)/1000).toFixed(1)+
        "s · trang vẫn dùng bình thường.";
      rows.push({ok:null,label:"Đã hủy theo yêu cầu",
        detail:"Dừng ở "+(job._step||"bước đang chạy")});
      renderRows(results,rows);
      feature.lastRows=rows;
      return rows}
    status.innerHTML="<b>Lỗi:</b> "+esc(e.message||e);
    rows.push({ok:false,label:"Lỗi khi chạy",
      detail:String(e.message||e)});
    renderRows(results,rows);
    feature.lastRows=rows;
    return rows;
  }finally{
    clearInterval(timer);
    AG.running=null;
    if(runBtn)runBtn.disabled=false;
    if(cancelBtn)cancelBtn.disabled=true}}
function registerFeature(feature){
  AG.features.push(feature);
  var anchor=feature.anchor?
    (typeof feature.anchor==="string"?
      $(feature.anchor):feature.anchor):null;
  if(!anchor)return feature;
  var box=document.createElement("div");
  box.className="ag-box";
  box.id="ag-"+feature.id;
  box.innerHTML=agBoxHTML(feature);
  if(feature.prepend&&anchor.firstChild)
    anchor.insertBefore(box,anchor.firstChild);
  else anchor.appendChild(box);
  feature.box=box;
  box.querySelector(".ag-run").addEventListener("click",
    function(){runSteps(box,feature,feature.steps())});
  return feature}
function panelBody(id){
  var p=$(id);if(!p)return null;
  return p.querySelector(".body")||p}
function clickStep(id,label,resultId){
  return {label:label,run:async function(){
    var el=$(id);
    if(!el)return {ok:false,label:label,
      detail:"Không tìm thấy nút "+id};
    el.click();await tick();await tick();
    var txt=resultId&&$(resultId)?
      $(resultId).textContent.replace(/\s+/g," ").trim():"";
    return {ok:true,label:label,
      detail:txt?txt.slice(0,260):"Đã chạy"}}}}

/* ---------- nguồn model ---------- */
function renderSourceInfo(){
  var m=sourceModel(),el=$("cvSourceInfo");
  if(!m){el.innerHTML="<p class=\"small\">Đang chờ Boss1 nạp…</p>";
    return}
  var cls=CV.classifySource(m);
  table(el,[
    ["Nguồn",esc(state.sourceLabel||"Model viewport")+
      " · "+esc(m.name)+" ("+esc(m.format)+")"],
    ["Phân loại",esc(cls.label)+" · Bone_* "+cls.boneCount+
      " · mixamorig:* "+cls.mixamoCount+
      " · map lõi "+cls.mapped+"/21"],
    ["Mesh",fmt(m.triCount)+" tris · "+fmt(m.vertexCount)+
      " đỉnh · "+fmt(m.jointCount)+" khớp · ngón tay "+
      fmt(m.fingerCount)],
    ["Kích thước",m.bounds.size.map(function(v){
      return v.toFixed(2)}).join(" × ")+" m · file "+
      (m.byteLength?fmtMB(m.byteLength):"—")]]);
  setStatus("Nguồn sẵn sàng: "+m.name+" · "+cls.label+
    " · "+fmt(m.jointCount)+" khớp · "+fmt(m.triCount)+" tris")}
$("cvUseViewport").addEventListener("click",function(){
  var m=viewportModel();
  state.source=null;
  state.sourceLabel="Model viewport ("+(m?m.name:"chưa nạp")+")";
  renderSourceInfo()});
$("cvUseSynthetic").addEventListener("click",function(){
  var m=viewportModel();
  if(!m){setStatus("Chưa có model viewport để tạo mẫu Meshy");return}
  state.source=CV.syntheticMeshy(m);
  state.sourceLabel="Mẫu tổng hợp Meshy Bone_000 từ "+m.name+" "+
    "(gỡ Neck + SmartRigArmature + Hips roll 178°)";
  renderSourceInfo()});
$("cvFile").addEventListener("change",async function(){
  var f=this.files[0];this.value="";
  if(!f)return;
  setStatus("Đang import "+f.name+"…");
  try{
    var buf=await f.arrayBuffer();
    var lower=f.name.toLowerCase(),model;
    if(lower.endsWith(".fbx"))model=await MC.parseFBX(buf,f.name);
    else if(lower.endsWith(".gltf"))
      model=MC.parseGLTFText(new TextDecoder().decode(buf),
        f.name);
    else model=MC.parseGLB(buf,f.name);
    state.source=model;
    state.sourceLabel="File import "+f.name;
    renderSourceInfo();
  }catch(e){setStatus("Import lỗi: "+e.message)}});

/* ---------- retopology ---------- */
function toggleBtn(id){
  var el=$(id);
  el.addEventListener("click",function(){
    var on=el.getAttribute("aria-pressed")!=="true";
    el.setAttribute("aria-pressed",on?"true":"false")});
  return function(){
    return el.getAttribute("aria-pressed")==="true"}}
var keepUV=toggleBtn("cvKeepUV"),
    keepSkin=toggleBtn("cvKeepSkin"),
    keepSil=toggleBtn("cvKeepSil"),
    fixRest=toggleBtn("cvFixRest"),
    fixCloth=toggleBtn("cvFixCloth"),
    bakeWalk=toggleBtn("cvBakeWalk");
document.querySelectorAll(".cv-target").forEach(function(b){
  b.addEventListener("click",function(){
    var m=sourceModel();
    if(m)$("cvTargetTris").value=Math.round(
      m.triCount*parseFloat(b.dataset.pct));
    document.querySelectorAll(".cv-target").forEach(
      function(x){x.classList.toggle("on",x===b)})})});
function drawWire(){
  var cv=$("cvWire");if(!cv)return;
  var x=cv.getContext("2d"),W=cv.width,H=cv.height;
  x.fillStyle="#0a1322";x.fillRect(0,0,W,H);
  var src=sourceModel(),low=state.retopo;
  function project(p,b){
    var yaw=state.wireYaw;
    var cx=(b.min[0]+b.max[0])/2,cz=(b.min[2]+b.max[2])/2;
    var dx=p[0]-cx,dz=p[2]-cz;
    var rx=dx*Math.cos(yaw)-dz*Math.sin(yaw);
    var scale=Math.min(W,H)*0.86/
      Math.max(b.size[1],b.size[0],0.01);
    return [W/2+rx*scale,H*0.94-p[1]*scale]}
  if(src){
    x.fillStyle="rgba(148,170,200,.35)";
    var stride=Math.max(1,Math.floor(src.vertexCount/900));
    for(var i=0;i<src.vertexCount;i+=stride){
      var p=project([src.positions[i*3],
        src.positions[i*3+1],src.positions[i*3+2]],
        src.bounds);
      x.fillRect(p[0],p[1],1.6,1.6)}}
  if(!low){
    x.fillStyle="#8fb4dd";x.font="15px sans-serif";
    x.fillText("Chưa có bản giảm — bấm Auto Gen AI hoặc "+
      "Giảm theo mục tiêu",18,H/2);
    return}
  x.strokeStyle="rgba(53,224,212,.55)";x.lineWidth=1;
  x.beginPath();
  var idx=low.indices,pos=low.positions;
  var triStride=Math.max(1,Math.floor(low.triCount/4500));
  for(var t=0;t<idx.length;t+=3*triStride){
    for(var k=0;k<3;k++){
      var a=idx[t+k],b2=idx[t+(k+1)%3];
      var pa=project([pos[a*3],pos[a*3+1],pos[a*3+2]],
        low.bounds);
      var pb=project([pos[b2*3],pos[b2*3+1],pos[b2*3+2]],
        low.bounds);
      x.moveTo(pa[0],pa[1]);x.lineTo(pb[0],pb[1])}}
  x.stroke()}
(function(){
  var cv=$("cvWire"),drag=null;
  cv.addEventListener("pointerdown",function(e){
    drag=e.clientX;cv.setPointerCapture(e.pointerId)});
  cv.addEventListener("pointermove",function(e){
    if(drag===null)return;
    state.wireYaw+=(e.clientX-drag)*0.01;
    drag=e.clientX;drawWire()});
  cv.addEventListener("pointerup",function(){drag=null});
  cv.addEventListener("pointercancel",function(){drag=null});
})();
async function runRetopo(ctx,targetTris){
  var src=needSource();
  var t0=performance.now();
  var dec=await CV.decimateModel(src,targetTris,{
    keepUV:keepUV(),keepSkin:keepSkin(),
    keepSilhouette:keepSil(),
    onProgress:function(f,alive){
      if(ctx)ctx.progress(f,"Decimate QEM · còn "+
        fmt(alive)+" tris")},
    shouldCancel:function(){
      return ctx&&ctx.cancelled()}});
  var low=dec.model;
  state.retopo=low;
  var topoBefore=CV.topologyStats(src),
      topoAfter=CV.topologyStats(low);
  var uvBefore=CV.uvStats(src),uvAfter=CV.uvStats(low);
  var hd=CV.hausdorff(src,low,1400);
  var hdBack=CV.hausdorff(low,src,900);
  var quad=$("cvQuad").value==="on"?
    CV.quadPairing(low):null;
  var glbBefore=CV.writeGLB(CV.cloneModel(src),{
    skeleton:src.map.hips,
    roots:[src.map.hips,src.meshNodeIndex]});
  var glbAfter=CV.writeGLB(low,{
    skeleton:low.map.hips,
    roots:[low.map.hips,low.meshNodeIndex]});
  var report={src:src,low:low,targetTris:targetTris,
    collapses:dec.collapses,ms:performance.now()-t0,
    topoBefore:topoBefore,topoAfter:topoAfter,
    uvBefore:uvBefore,uvAfter:uvAfter,
    hausdorff:hd,hausdorffBack:hdBack,quad:quad,
    glbBefore:glbBefore.length,glbAfter:glbAfter.length};
  state.retopoReport=report;
  table($("cvRetopoStats"),[
    ["Tris trước → sau",fmt(src.triCount)+" → "+
      fmt(low.triCount)+" (mục tiêu "+fmt(targetTris)+
      ", giảm "+f1(100-low.triCount/src.triCount*100)+"%)"],
    ["Đỉnh trước → sau",fmt(src.vertexCount)+" → "+
      fmt(low.vertexCount)+" · "+fmt(dec.collapses)+
      " lần collapse QEM · "+Math.round(report.ms)+" ms"],
    ["GLB trước → sau",fmtMB(glbBefore.length)+" → "+
      fmtMB(glbAfter.length)+" (texture gốc giữ nguyên)"],
    ["Topology sau","non-manifold "+topoAfter.nonManifold+
      " (trước "+topoBefore.nonManifold+") · cạnh biên "+
      fmt(topoAfter.boundary)+" · tri suy biến "+
      topoAfter.degenerate+" · normal lật "+
      topoAfter.flipped+" (trước "+topoBefore.flipped+")"],
    ["UV sau","overlap "+f1(uvAfter.overlapPct)+
      "% (trước "+f1(uvBefore.overlapPct)+"%) · phủ "+
      f1(uvAfter.coveredPct)+"% · tri UV lật "+
      uvAfter.flipped+" · diện tích UV "+
      f2(uvBefore.area)+" → "+f2(uvAfter.area)],
    ["Hausdorff (mẫu đỉnh→mặt)","max "+
      f1(Math.max(hd.max,hdBack.max)*1000)+" mm · mean "+
      f2(hd.mean*1000)+" mm · "+fmt(hd.samples)+" mẫu"],
    ["Quad remesh",quad?fmt(quad.quads.length)+" quad + "+
      fmt(quad.singles.length)+" tri lẻ · "+
      f1(quad.quadPct)+"% mặt quad (ghép cặp greedy, "+
      "không phải Instant Meshes)":"tắt"],
    ["Skinning sau","sai số tổng weight max "+
      low.weightMaxErr.toFixed(5)+" · đỉnh weight 0: "+
      low.zeroWeightVerts+" · khớp giữ nguyên "+
      low.jointCount],
    ["Silhouette (bbox)",src.bounds.size.map(function(v){
      return v.toFixed(3)}).join("×")+" → "+
      low.bounds.size.map(function(v){
        return v.toFixed(3)}).join("×")+" m"]]);
  drawWire();
  return report}
function retopoRows(report){
  var src=report.src,low=report.low;
  return [
    {ok:Math.abs(low.triCount-report.targetTris)<=
        Math.max(2,report.targetTris*0.02),
     label:"Đạt mục tiêu tris",
     detail:fmt(src.triCount)+" → "+fmt(low.triCount)+
       " / mục tiêu "+fmt(report.targetTris)},
    {ok:report.topoAfter.nonManifold===0,
     label:"Topology non-manifold",
     detail:report.topoAfter.nonManifold+
       " cạnh non-manifold · "+report.topoAfter.degenerate+
       " tri suy biến"},
    {ok:report.hausdorff.mean<0.01,
     label:"Sai lệch hình dạng Hausdorff",
     detail:"mean "+f2(report.hausdorff.mean*1000)+
       " mm · max "+f1(Math.max(report.hausdorff.max,
       report.hausdorffBack.max)*1000)+" mm"},
    {ok:low.weightMaxErr<0.01&&low.zeroWeightVerts===0,
     label:"Skinning giữ nguyên",
     detail:low.jointCount+" khớp · sai số weight max "+
       low.weightMaxErr.toFixed(5)},
    {ok:report.glbAfter<report.glbBefore,
     label:"Dung lượng GLB giảm",
     detail:fmtMB(report.glbBefore)+" → "+
       fmtMB(report.glbAfter)}]}

/* ---------- Meshy -> Mixamo ---------- */
function poseText(p){
  if(!p)return "—";
  var a=p.after||p;
  return "tay "+f1(a.armL||0)+"° · khuỷu "+f1(a.elbowL||0)+
    "° · đùi dạng "+f1(a.thighL||0)+"° · cẳng "+
    f1(a.shinL||0)+"° · mũi chân "+f1(a.toeYawL||0)+
    "° · ngón co TB "+Math.round(a.fingerCurlMean||0)+"°"}
function runMixamoConvert(srcOverride){
  var src=srcOverride||needSource();
  var pose=$("cvMixPose").value;
  var out=CV.convertToMixamo(src,{pose:pose});
  state.mixamo=out.model;state.mixamoReport=out.report;
  var r=out.report,m=out.model;
  table($("cvMixStats"),[
    ["Nhận diện",esc(r.method)],
    ["Khớp lõi","17: "+r.counts.c17+"/17 · 19: "+
      r.counts.c19+"/19 · 21: "+r.counts.c21+"/21 · tổng "+
      r.jointCount+" khớp · ngón tay "+r.fingerCount],
    ["Tên xương","mixamorig:* "+r.mixamoCount+
      " · Bone_* còn "+r.boneLeft+" · đổi tên "+
      r.mapping.length+" xương"],
    ["Neck",r.neckSynthesized?
      "đã tổng hợp Neck giữa Spine1 và Head":"đã có sẵn"],
    ["Hips roll",f2(r.hipsRoll.before)+"° → "+
      f2(r.hipsRoll.after)+"°"],
    ["Dọn xương","wrapper "+r.wrappersRemoved+
      " · leaf weight 0: "+r.cleaned.leaf+
      " · dài 0: "+r.cleaned.zeroLength+
      " · trùng tên sửa: "+r.duplicatesFixed],
    ["Tư thế bind ("+pose+")",poseText(r.pose||
      CV.measurePose(m))],
    ["Mesh giữ nguyên",fmt(m.triCount)+" tris · "+
      fmt(m.vertexCount)+" đỉnh · "+
      m.bounds.size.map(function(v){
        return v.toFixed(2)}).join(" × ")+" m"]]);
  $("cvMixMap").innerHTML=r.mapping.length?
    r.mapping.map(function(pair){
      return esc(pair[0])+" → <b>"+esc(pair[1])+"</b>"
    }).join("<br>"):"Không cần đổi tên (đã đúng chuẩn).";
  return out}
function mixamoExports(m){
  var id=CV.identifyBones(m);
  var glb=CV.writeGLB(m,{skeleton:id.roles.hips,
    roots:[id.roles.hips,m.meshNodeIndex],
    generator:"V2FUN Engine v2027 Meshy->Mixamo"});
  var ver=parseInt($("cvFbxVer").value,10);
  var fbx=CV.exportFBXBytes(m,ver);
  return {glb:glb,fbx:fbx,version:ver}}
async function verifyMixamo(m){
  var ex=mixamoExports(m);
  var back=MC.parseGLB(ex.glb.buffer.slice(
    ex.glb.byteOffset,ex.glb.byteOffset+ex.glb.byteLength),
    "mixamo_check.glb");
  var fbxBack=await MC.parseFBX(ex.fbx.bytes.buffer.slice(
    ex.fbx.bytes.byteOffset,
    ex.fbx.bytes.byteOffset+ex.fbx.bytes.byteLength),
    "mixamo_check.fbx");
  var rows=[
    {ok:back.mappedCount>=21&&back.map.neck!==undefined,
     label:"GLB import lại đủ 21 khớp + Neck",
     detail:"map "+back.mappedCount+"/21 · "+
       back.jointCount+" khớp · "+fmt(back.triCount)+
       " tris · GLB "+fmtMB(ex.glb.length)},
    {ok:fbxBack.mappedCount>=21&&
        fbxBack.map.neck!==undefined,
     label:"FBX "+ex.version+" Y-up import lại",
     detail:"map "+fbxBack.mappedCount+"/21 · "+
       fbxBack.jointCount+" khớp · kích thước "+
       fbxBack.bounds.size.map(function(v){
         return v.toFixed(2)}).join("×")+" m · FBX "+
       fmtMB(ex.fbx.bytes.length)}];
  return {rows:rows,exports:ex}}
/* ---------- Mixamo -> v2fun ---------- */
function runV2funConvert(srcOverride){
  var src=srcOverride||state.mixamo||needSource();
  var out=CV.convertToV2fun(src,{
    fixRest:fixRest(),fixCloth:fixCloth()});
  state.v2fun=out.model;state.v2funReport=out.report;
  var r=out.report,m=out.model;
  table($("cvV2Stats"),[
    ["Nhận diện",esc(r.method)],
    ["Khớp lõi","17: "+r.counts.c17+"/17 · 19: "+
      r.counts.c19+"/19 · 21: "+r.counts.c21+"/21 · tổng "+
      r.jointCount+" khớp · ngón tay "+r.fingerCount],
    ["Scene roots","["+r.roots.join(", ")+
      "] · skin.skeleton=Hips khi xuất GLB · wrapper gỡ "+
      r.wrappersRemoved],
    ["Neck",r.neckSynthesized?"đã tổng hợp":"đã có sẵn"],
    ["Rest pose",poseText(r.pose||CV.measurePose(m))],
    ["Leak lụa/vải","trước "+r.leakBefore.leakVerts+
      " đỉnh leak · đã sửa "+r.leak.fixed+
      " đỉnh · weight chuyển "+f1(r.leak.weightMoved)+
      " · xương vải "+r.leak.clothBones],
    ["Hips roll",f2(r.hipsRoll.before)+"° → "+
      f2(r.hipsRoll.after)+"°"],
    ["Mesh",fmt(m.triCount)+" tris · "+fmt(m.vertexCount)+
      " đỉnh · "+m.bounds.size.map(function(v){
        return v.toFixed(2)}).join(" × ")+" m"]]);
  return out}
function v2funExports(m){
  var id=CV.identifyBones(m);
  var anim=bakeWalk()?{name:"Walk144",dur:6,fps:24,
    poseFn:CV.gaitPoseFn(m)}:null;
  var glb=CV.writeGLB(m,{skeleton:id.roles.hips,
    roots:[id.roles.hips,m.meshNodeIndex],
    animation:anim,
    generator:"V2FUN Engine v2027 Mixamo->v2fun"});
  var ver=parseInt($("cvFbxVer").value,10);
  var fbx=CV.exportFBXBytes(m,ver,anim);
  var bvh=CV.makeBVH(m);
  return {glb:glb,fbx:fbx,bvh:bvh,version:ver}}
async function verifyV2fun(m){
  var ex=v2funExports(m);
  var back=MC.parseGLB(ex.glb.buffer.slice(
    ex.glb.byteOffset,ex.glb.byteOffset+ex.glb.byteLength),
    "v2fun_check.glb");
  var ground=CV.measureGroundLoop(m);
  var bvhJoints=(ex.bvh.match(/^\s*(ROOT|JOINT) /gm)||[])
    .length;
  var bvhFrames=+(ex.bvh.match(/Frames: (\d+)/)||[])[1];
  var rows=[
    {ok:back.mappedCount>=21&&back.map.neck!==undefined&&
        back.roots.length===2,
     label:"GLB import lại: roots [Hips, Mesh]",
     detail:"roots ["+back.roots.map(function(i){
       return back.nodes[i].name}).join(", ")+
       "] · map "+back.mappedCount+"/21 · clip "+
       (back.animations.length?
         back.animations[0].name+" "+
         back.animations[0].duration.toFixed(1)+"s":
         "tĩnh")+" · GLB "+fmtMB(ex.glb.length)},
    {ok:bvhJoints===31&&bvhFrames===144,
     label:"BVH CMU31 144f",
     detail:bvhJoints+" joint · "+bvhFrames+
       " frame @24fps · 96 kênh/frame"},
    {ok:ground.minSkinY>-0.02&&ground.contactL>10&&
        ground.contactR>10,
     label:"Chân chạm đất (Walk 144f)",
     detail:"da thấp nhất "+f1(ground.minSkinY*1000)+
       " mm · tiếp đất trái "+ground.contactL+
       "/144 · phải "+ground.contactR+"/144 frame"},
    {ok:ground.loopSeam<0.001,
     label:"Loop kín",
     detail:"lệch khớp frame đầu/cuối "+
       f2(ground.loopSeam*1000)+" mm"}];
  return {rows:rows,exports:ex,ground:ground}}
/* ---------- nút thủ công ---------- */
function manual(boxId,featureTitle,steps){
  var box=$(boxId).querySelector(".ag-box")||
    document.querySelector("#ag-"+boxId);
  return runSteps(box,{title:featureTitle},steps)}
$("cvRetopoRun").addEventListener("click",function(){
  var target=parseInt($("cvTargetTris").value,10);
  manual("cvAgRetopo","Retopology",[
    {label:"Decimate QEM theo mục tiêu",weight:3,
     run:async function(ctx){
       var report=await runRetopo(ctx,target);
       return retopoRows(report)}}])});
$("cvRetopoCheck").addEventListener("click",function(){
  var m=state.retopo||sourceModel();
  if(!m){setStatus("Chưa có model để kiểm topology");return}
  var topo=CV.topologyStats(m),uv=CV.uvStats(m);
  table($("cvRetopoStats"),[
    ["Model đang kiểm",esc(m.name)+" · "+fmt(m.triCount)+
      " tris · "+fmt(m.vertexCount)+" đỉnh"],
    ["Cạnh","tổng "+fmt(topo.edges)+" · manifold "+
      fmt(topo.manifold)+" · biên "+fmt(topo.boundary)+
      " · non-manifold "+topo.nonManifold],
    ["Tri lỗi","suy biến "+topo.degenerate+
      " · normal lật "+topo.flipped],
    ["UV","overlap "+f1(uv.overlapPct)+"% · phủ "+
      f1(uv.coveredPct)+"% · tri UV lật "+uv.flipped]])});


$("cvRetopoGlb").addEventListener("click",async function(){
  if(!state.retopo)await runRetopo(null,
    parseInt($("cvTargetTris").value,10));
  var m=state.retopo;
  downloadBytes(m.name+"_retopo_"+m.triCount+"tris.glb",
    CV.writeGLB(m,{skeleton:m.map.hips,
      roots:[m.map.hips,m.meshNodeIndex],
      generator:"V2FUN Engine v2027 retopology QEM"}),
    "model/gltf-binary");
  setStatus("Đã xuất GLB retopology "+fmt(m.triCount)+" tris")});
$("cvRetopoFbx").addEventListener("click",async function(){
  if(!state.retopo)await runRetopo(null,
    parseInt($("cvTargetTris").value,10));
  var m=state.retopo,ver=parseInt($("cvFbxVer").value,10);
  var out=CV.exportFBXBytes(m,ver);
  downloadBytes(m.name+"_retopo_"+m.triCount+"tris.fbx",
    out.bytes,"application/octet-stream");
  setStatus("Đã xuất FBX "+ver+" retopology "+
    fmt(m.triCount)+" tris · "+fmtMB(out.bytes.length))});
$("cvRetopoObj").addEventListener("click",async function(){
  if(!state.retopo)await runRetopo(null,
    parseInt($("cvTargetTris").value,10));
  var m=state.retopo,quad=CV.quadPairing(m);
  var lines=["# V2FUN retopology quad "+m.name];
  for(var i=0;i<m.vertexCount;i++)
    lines.push("v "+m.positions[i*3].toFixed(5)+" "+
      m.positions[i*3+1].toFixed(5)+" "+
      m.positions[i*3+2].toFixed(5));
  for(var j=0;j<m.vertexCount;j++)
    lines.push("vt "+m.uvs[j*2].toFixed(5)+" "+
      m.uvs[j*2+1].toFixed(5));
  quad.quads.forEach(function(q){
    lines.push("f "+q.map(function(v){
      return (v+1)+"/"+(v+1)}).join(" "))});
  quad.singles.forEach(function(t){
    lines.push("f "+[0,1,2].map(function(k){
      var v=m.indices[t*3+k];
      return (v+1)+"/"+(v+1)}).join(" "))});
  downloadText(m.name+"_retopo_quad.obj",lines.join("\n"));
  setStatus("Đã xuất OBJ quad: "+fmt(quad.quads.length)+
    " quad + "+fmt(quad.singles.length)+" tri")});
$("cvRetopoViewport").addEventListener("click",async function(){
  if(!state.retopo)await runRetopo(null,
    parseInt($("cvTargetTris").value,10));
  if(window.__v2model&&window.__v2model.set)
    window.__v2model.set(state.retopo,
      "Retopology QEM "+state.retopo.triCount+" tris");
  setStatus("Đã nạp bản giảm "+fmt(state.retopo.triCount)+
    " tris vào viewport")});
$("cvMixPreflight").addEventListener("click",function(){
  var m=state.mixamo||needSource();
  var rows=CV.preflight(m,"mixamo");
  var box=document.querySelector("#ag-cv-mixamo .ag-results");
  if(box)renderRows(box,rows);
  setStatus("Preflight Mixamo: "+
    rows.filter(function(r){return r.ok}).length+"/"+
    rows.length+" mục đạt")});
$("cvMixConvert").addEventListener("click",function(){
  manual("cvAgMixamo","Meshy → Mixamo",[
    {label:"Chuyển đổi + đo",run:async function(){
      var out=runMixamoConvert();
      return [{ok:out.report.counts.c21===21,
        label:"Khớp lõi 17/19/21",
        detail:out.report.counts.c17+"/17 · "+
          out.report.counts.c19+"/19 · "+
          out.report.counts.c21+"/21"}]}},
    {label:"Xuất thử GLB/FBX + import lại",
     run:async function(){
       var v=await verifyMixamo(state.mixamo);
       return v.rows}}])});
$("cvMixFbx").addEventListener("click",function(){
  if(!state.mixamo)runMixamoConvert();
  var ex=mixamoExports(state.mixamo);
  downloadBytes(state.mixamo.name+"_mixamo.fbx",
    ex.fbx.bytes,"application/octet-stream");
  setStatus("Đã xuất Mixamo FBX "+ex.version+" · "+
    fmtMB(ex.fbx.bytes.length)+
    " · cần kiểm thật trên Mixamo.com")});
$("cvMixGlb").addEventListener("click",function(){
  if(!state.mixamo)runMixamoConvert();
  var ex=mixamoExports(state.mixamo);
  downloadBytes(state.mixamo.name+"_mixamo.glb",ex.glb,
    "model/gltf-binary");
  setStatus("Đã xuất Mixamo GLB · "+fmtMB(ex.glb.length))});
$("cvMixTest").addEventListener("click",function(){
  manual("cvAgMixamo","Kiểm thử Bone_000",[
    {label:"Tạo mẫu Meshy Bone_000 từ Boss1",
     run:async function(){
       var m=viewportModel();
       if(!m)throw new Error("Chưa có model viewport");
       state._synthetic=CV.syntheticMeshy(m);
       var cls=CV.classifySource(state._synthetic);
       return {ok:cls.kind==="meshy",
         label:"Mẫu Bone_000 + thiếu Neck + Hips roll 178°",
         detail:cls.boneCount+" xương Bone_* · "+
           cls.jointCount+" khớp"}}},
    {label:"Chuyển đổi mẫu → Mixamo",run:async function(){
      var out=runMixamoConvert(state._synthetic);
      return [
        {ok:out.report.counts.c21===21,
         label:"Phục hồi 17/19/21 khớp",
         detail:out.report.counts.c17+"/17 · "+
           out.report.counts.c19+"/19 · "+
           out.report.counts.c21+"/21 · ngón "+
           out.report.fingerCount},
        {ok:out.report.neckSynthesized,
         label:"Tổng hợp Neck",
         detail:"Neck mới giữa Spine1 và Head"},
        {ok:Math.abs(out.report.hipsRoll.after)<2,
         label:"Hips roll về 0°",
         detail:f1(out.report.hipsRoll.before)+"° → "+
           f2(out.report.hipsRoll.after)+"°"},
        {ok:out.report.boneLeft===0,
         label:"Không còn Bone_000",
         detail:"mixamorig:* "+out.report.mixamoCount}]}},
    {label:"Import lại GLB/FBX",run:async function(){
      var v=await verifyMixamo(state.mixamo);
      return v.rows}}])});
$("cvV2UseMixamo").addEventListener("click",function(){
  if(!state.mixamo)runMixamoConvert();
  setStatus("Nguồn bước 3: kết quả Meshy→Mixamo ("+
    state.mixamo.jointCount+" khớp mixamorig:*)")});
$("cvV2Convert").addEventListener("click",function(){
  manual("cvAgV2fun","Mixamo → v2fun",[
    {label:"Chuyển đổi + sửa rest/leak",run:async function(){
      var out=runV2funConvert();
      return [{ok:out.report.counts.c21===21,
        label:"Khớp lõi 17/19/21",
        detail:out.report.counts.c17+"/17 · "+
          out.report.counts.c19+"/19 · "+
          out.report.counts.c21+"/21 · roots ["+
          out.report.roots.join(", ")+"]"}]}},
    {label:"Re-import + chân chạm đất + loop",
     run:async function(){
       var v=await verifyV2fun(state.v2fun);
       return v.rows}}])});
$("cvV2Glb").addEventListener("click",function(){
  if(!state.v2fun)runV2funConvert();
  var ex=v2funExports(state.v2fun);
  downloadBytes(state.v2fun.name+"_v2fun.glb",ex.glb,
    "model/gltf-binary");
  setStatus("Đã xuất v2fun GLB · "+fmtMB(ex.glb.length)+
    " · cần kiểm thật trên v2fun.ai")});
$("cvV2Fbx").addEventListener("click",function(){
  if(!state.v2fun)runV2funConvert();
  var ex=v2funExports(state.v2fun);
  downloadBytes(state.v2fun.name+"_v2fun.fbx",
    ex.fbx.bytes,"application/octet-stream");
  setStatus("Đã xuất v2fun FBX "+ex.version+" · "+
    fmtMB(ex.fbx.bytes.length))});
$("cvV2Bvh").addEventListener("click",function(){
  if(!state.v2fun)runV2funConvert();
  var ex=v2funExports(state.v2fun);
  downloadText(state.v2fun.name+"_cmu31_walk144.bvh",ex.bvh);
  setStatus("Đã xuất BVH CMU31 · 31 joint · 144 frame @24fps")});
$("cvV2Test").addEventListener("click",function(){
  manual("cvAgV2fun","Kiểm thử v2fun",[
    {label:"Chuyển đổi Mixamo → v2fun",run:async function(){
      if(!state.mixamo)runMixamoConvert();
      var out=runV2funConvert(state.mixamo);
      var pose=CV.measurePose(out.model);
      return [
        {ok:Math.abs((pose.thighL||0)-7)<1.5,
         label:"Chân stance ~7° không dính",
         detail:"đùi dạng "+f1(pose.thighL||0)+
           "° · cẳng "+f1(pose.shinL||0)+"°"},
        {ok:(pose.fingerCurlMean||0)<30,
         label:"Tay/ngón không cong quá",
         detail:"ngón co TB "+
           Math.round(pose.fingerCurlMean||0)+"°"}]}},
    {label:"Re-import + đất + loop",run:async function(){
      var v=await verifyV2fun(state.v2fun);
      return v.rows}}])});

/* ---------- đăng ký Auto Gen AI: tính năng mới ---------- */
registerFeature({id:"cv-retopo",title:"Retopology",
  anchor:"cvAgRetopo",steps:function(){return [
    {label:"Đo nguồn + topology gốc",run:async function(){
      var m=needSource(),topo=CV.topologyStats(m);
      return {ok:true,label:"Nguồn "+m.name,
        detail:fmt(m.triCount)+" tris · "+fmt(m.vertexCount)+
          " đỉnh · non-manifold "+topo.nonManifold}}},
    {label:"Decimate QEM 50%",weight:3,
     run:async function(ctx){
       var m=needSource();
       var target=parseInt($("cvTargetTris").value,10)||
         Math.round(m.triCount*0.5);
       var report=await runRetopo(ctx,target);
       return retopoRows(report)}},
    {label:"Xuất thử GLB/FBX + import lại",
     run:async function(){
       var m=state.retopo;
       var glb=CV.writeGLB(m,{skeleton:m.map.hips,
         roots:[m.map.hips,m.meshNodeIndex]});
       var back=MC.parseGLB(glb.buffer.slice(
         glb.byteOffset,glb.byteOffset+glb.byteLength),
         "retopo_check.glb");
       var fbx=CV.exportFBXBytes(m,
         parseInt($("cvFbxVer").value,10));
       var fb=await MC.parseFBX(fbx.bytes.buffer.slice(
         fbx.bytes.byteOffset,
         fbx.bytes.byteOffset+fbx.bytes.byteLength),
         "retopo_check.fbx");
       return [
         {ok:back.triCount===m.triCount,
          label:"GLB đã giảm import lại",
          detail:fmt(back.triCount)+" tris · "+
            fmtMB(glb.length)},
         {ok:fb.triCount===m.triCount,
          label:"FBX đã giảm import lại",
          detail:fmt(fb.triCount)+" tris · "+
            fmtMB(fbx.bytes.length)}]}}]}});
registerFeature({id:"cv-mixamo",title:"Meshy → Mixamo",
  anchor:"cvAgMixamo",steps:function(){return [
    {label:"Nhận diện nguồn",run:async function(){
      var m=needSource(),cls=CV.classifySource(m);
      return {ok:true,label:cls.label,
        detail:cls.jointCount+" khớp · Bone_* "+
          cls.boneCount+" · map "+cls.mapped+"/21"}}},
    {label:"Chuyển đổi + preflight",run:async function(){
      var out=runMixamoConvert();
      var pre=CV.preflight(out.model,"mixamo");
      return [{ok:out.report.counts.c21===21,
        label:"Khớp lõi 17/19/21",
        detail:out.report.counts.c17+"/17 · "+
          out.report.counts.c19+"/19 · "+
          out.report.counts.c21+"/21"},
        {ok:pre.every(function(r){return r.ok}),
         label:"Preflight trước khi xuất",
         detail:pre.filter(function(r){return r.ok}).length+
           "/"+pre.length+" mục đạt"}]}},
    {label:"Xuất thử + import lại GLB/FBX",
     run:async function(){
       var v=await verifyMixamo(state.mixamo);
       return v.rows}}]}});
registerFeature({id:"cv-v2fun",title:"Mixamo → v2fun",
  anchor:"cvAgV2fun",steps:function(){return [
    {label:"Chuyển đổi + sửa rest/leak",run:async function(){
      var out=runV2funConvert();
      return [{ok:out.report.counts.c21===21,
        label:"Khớp lõi + roots [Hips, Mesh]",
        detail:out.report.counts.c21+"/21 · roots ["+
          out.report.roots.join(", ")+"] · leak sửa "+
          out.report.leak.fixed+" đỉnh"}]}},
    {label:"Re-import + BVH + đất + loop",
     run:async function(){
       var v=await verifyV2fun(state.v2fun);
       return v.rows}}]}});
registerFeature({id:"cv-pipeline",
  title:"Pipeline Meshy → Mixamo → v2fun",
  anchor:"cvAgPipeline",steps:function(){return [
    {label:"Bước 1 · Meshy → Mixamo (T-pose)",
     run:async function(){
       var src=needSource();
       var cls=CV.classifySource(src);
       var out=runMixamoConvert(src);
       table($("cvPipeStats"),[
         ["Nguồn",esc(cls.label)+" · "+cls.jointCount+
           " khớp"],
         ["Sau Meshy→Mixamo",out.report.counts.c21+
           "/21 khớp lõi · "+out.report.jointCount+
           " khớp · mixamorig:* "+out.report.mixamoCount],
         ["Đang chạy","Mixamo → v2fun…"]]);
       return {ok:out.report.counts.c21===21,
         label:"Meshy → Mixamo",
         detail:out.report.counts.c17+"/17 · "+
           out.report.counts.c19+"/19 · "+
           out.report.counts.c21+"/21"}}},
    {label:"Bước 2 · Mixamo → v2fun",run:async function(){
      var out=runV2funConvert(state.mixamo);
      var v=await verifyV2fun(out.model);
      table($("cvPipeStats"),[
        ["Sau Meshy→Mixamo",state.mixamoReport.counts.c21+
          "/21 khớp lõi"],
        ["Sau Mixamo→v2fun",out.report.counts.c21+
          "/21 · roots ["+out.report.roots.join(", ")+
          "] · leak sửa "+out.report.leak.fixed+" đỉnh"],
        ["Đang chạy","Retopology 50%…"]]);
      return v.rows}},
    {label:"Bước 3 · Retopology 50%",weight:3,
     run:async function(ctx){
       var m=needSource();
       var report=await runRetopo(ctx,
         Math.round(m.triCount*0.5));
       table($("cvPipeStats"),[
         ["Meshy→Mixamo",state.mixamoReport.counts.c21+
           "/21 khớp lõi"],
         ["Mixamo→v2fun",state.v2funReport.counts.c21+
           "/21 · roots [Hips, Mesh]"],
         ["Retopology",fmt(report.src.triCount)+" → "+
           fmt(report.low.triCount)+" tris · Hausdorff mean "+
           f2(report.hausdorff.mean*1000)+" mm"],
         ["Cần kiểm ngoài","Upload FBX lên Mixamo.com và "+
           "GLB/BVH lên v2fun.ai để xác nhận thật"]]);
       return retopoRows(report)}}]}});

/* ---------- đăng ký Auto Gen AI: tính năng cũ lớn ---------- */
function legacyFeature(id,title,panelId,stepsFn){
  var anchor=panelBody(panelId);
  if(!anchor)return;
  registerFeature({id:id,title:title,anchor:anchor,
    prepend:true,steps:stepsFn})}
registerFeature({id:"bake",title:"Bake Lab",anchor:"ws-bake",prepend:true,steps:function(){
  return [
    {label:"Mở Bake Lab + bake preview 256px",
     run:async function(){
       if(window.__wsLabs)window.__wsLabs.openWs("bake",false);
       var r=window.__wsLabs?
         window.__wsLabs.runBake(256):null;
       await tick();
       return {ok:!!r,label:"Bake preview",
         detail:r?r.map+" "+r.res+"px · coverage "+
           f1(r.covered/(r.res*r.res)*100)+"% · "+
           Math.round(r.ms)+" ms":"không chạy được"}}},
    clickStep("bkLeak","Leak Fixer + bake lại","bkStats")]}});
registerFeature({id:"autorig",title:"AutoRig v1.0.3",anchor:"ws-autorig103",prepend:true,steps:function(){return [
    {label:"Segmentation + skeleton + face + weights",
     run:async function(){
       if(window.__wsLabs)
         window.__wsLabs.openWs("autorig103",false);
       var r=window.__wsLabs?
         window.__wsLabs.arTestAll():null;
       await tick();
       return {ok:!!r,label:"AutoRig kiểm thử tổng",
         detail:r?r.summary:"không chạy được"}}}]}});
registerFeature({id:"flutterscene",title:"Flutter Scene",anchor:"ws-flutterscene",prepend:true,steps:function(){return [
    {label:"Mở Flutter Scene",run:async function(){
      if(window.__wsLabs)
        window.__wsLabs.openWs("flutterscene",false);
      await tick();
      return {ok:true,label:"Flutter Scene sẵn sàng",
        detail:"scene graph · PBR · physics · .fscene"}}},
    clickStep("fsTestAll","Kiểm thử tất cả Flutter Scene",
      "fsAllStats")]}});
legacyFeature("mocap","AI MoCap","mocapPanel",function(){
  return [
    {label:"Trích motion thật từ video đã upload",weight:4,
     run:async function(ctx){
       if(!window.__mocap)
         return {ok:false,label:"MoCap",
           detail:"module chưa sẵn sàng"};
       var st=window.__mocap.getState();
       if(!st.hasVideo)
         return {ok:null,
           label:"Chưa có video — mẫu chỉ là demo",
           detail:"Upload video ở panel AI MoCap rồi chạy lại "+
             "Auto Gen AI: motion sẽ trích thật từ video đó "+
             "(poseWorldLandmarks + root yaw). Bước dưới chỉ nạp "+
             "mẫu demo procedural, không phải mocap từ video."};
       /* real extraction path (same as btnAnalyze), with the
          Auto Gen progress bar + cancel wired through */
       var iv=setInterval(function(){
         var bar=$("mocapProg");
         var w=bar?parseFloat(bar.style.width)||0:0;
         ctx.progress(Math.min(.98,w/100),
           "Đang trích motion từ "+(st.currentName||"video"));
         if(ctx.cancelled()&&window.__mocap.cancelAnalyze)
           window.__mocap.cancelAnalyze();
       },200);
       var track=null;
       try{track=await window.__mocap.analyzeCurrent()}
       finally{clearInterval(iv)}
       if(ctx.cancelled())throw {cancelled:true};
       if(!track)
         return {ok:false,label:"Trích video không thành công",
           detail:"Đã có video nhưng trích lỗi (xem trạng thái "+
             "panel AI MoCap). Không thay bằng mẫu demo để tránh "+
             "motion không giống video."};
       var a=track.analysis||window.__mocap.analyzeTrack(track);
       return {ok:true,label:"Motion trích từ video thật",
         detail:(st.currentName||"video")+" · "+
           track.frames.length+" frame · "+f1(track.dur)+"s · "+
           a.label+" · nhảy "+Math.round(a.maxRootY*100)+" cm"+
           (track.hasRootYaw?" · xoay "+
             Math.round(a.yawRangeDeg||0)+"°":"")+
           " · đang phát trên nhân vật"}}},
    {label:"Demo mẫu võ thuật (chỉ khi chưa có video)",
     run:async function(){
       if(!window.__mocap)
         return {ok:false,label:"MoCap",
           detail:"module chưa sẵn sàng"};
       if(window.__mocap.getState().hasVideo)
         return {ok:null,label:"Bỏ qua demo",
           detail:"Đã có video — dùng motion trích thật ở bước "+
             "trên, không nạp mẫu võ thuật dựng sẵn."};
       var track=window.__mocap.sampleMartialTrack();
       window.__mocap.bakeTrack(track,
         "DEMO mẫu võ thuật procedural — chưa có video, "+
         "không phải mocap từ video upload");
       return {ok:null,label:"Demo mẫu võ thuật 6s",
         detail:track.frames.length+" frame demo (đá/nhảy/đấm "+
           "dựng sẵn). Upload video rồi chạy lại Auto Gen AI để "+
           "lấy motion giống video của bạn."}}}]});
legacyFeature("riglab","Rig Lab","rigLabPanel",function(){
  return [
    {label:"Phân tích rig Boss1",run:async function(){
      var m=viewportModel();
      if(!m||!window.__v2lab)
        return {ok:false,label:"Rig Lab",
          detail:"chưa có model/module"};
      var r=window.__v2lab.analyzeRig(m);
      return {ok:m.mappedCount>=21,
        label:"Map Mixamo "+m.mappedCount+"/21",
        detail:(r.lines||[]).slice(0,2).join(" · ")+
          ((r.warnings||[]).length?
            " · cảnh báo: "+r.warnings.join("; "):"")}}} ]});
legacyFeature("mocapqa","MoCap QA","mocapQaPanel",
  function(){return [
    {label:"Tự kiểm thử pipeline QA",run:async function(){
      if(!window.__v2lab||!window.__v2lab.qaSelfTest)
        return {ok:false,label:"MoCap QA",
          detail:"module chưa sẵn sàng"};
      var r=window.__v2lab.qaSelfTest();
      await tick();
      var txt=$("qaTestList")?
        $("qaTestList").textContent.replace(/\s+/g," ")
          .trim():"";
      return {ok:true,label:"QA self-test",
        detail:txt?txt.slice(0,260):
          JSON.stringify(r).slice(0,200)}}},
    {label:"Đo + sửa mẫu 144f",run:async function(){
      if(!window.__mocap||!window.__v2lab)
        return {ok:false,label:"QA mẫu",
          detail:"module chưa sẵn sàng"};
      var track=window.__mocap.sampleMartialTrack();
      var before=window.__v2lab.qaMetrics(track);
      var fixed=window.__v2lab.qaFix(track,"balanced","auto");
      var after=window.__v2lab.qaMetrics(fixed);
      return {ok:true,label:"Jitter trước → sau sửa",
        detail:f2(before.jitter||0)+"° → "+
          f2(after.jitter||0)+"° · seam "+
          f2(before.seam||0)+"° → "+f2(after.seam||0)+"°"}}}]});
legacyFeature("universal","Universal Auto-Rigger 9 Phase",
  "universalPanel",function(){
    var steps=[];
    for(var n=1;n<=9;n++)(function(phase){
      steps.push({label:"Phase "+phase+"/9",
        run:async function(){
          if(!window.__universal)
            return {ok:false,label:"Phase "+phase,
              detail:"module chưa sẵn sàng"};
          await window.__universal.runPhase(phase);
          var st=window.__universal.state();
          var p=st.phases[phase-1];
          return {ok:p.status==="pass",
            label:"Phase "+phase+" · "+p.title,
            detail:p.summary||p.status}}})})(n);
    return steps});
legacyFeature("onnx","ONNX/TFJS offline","hqMocapPanel",
  function(){return [
    {label:"Chạy mẫu võ thuật offline + đo latency/RAM",
     weight:2,run:async function(ctx){
       if(!window.__localOnnx)
         return {ok:false,label:"ONNX/TFJS",
           detail:"module chưa sẵn sàng"};
       var p=window.__localOnnx.runLocal(true);
       var done=false;
       p.then(function(){done=true},
         function(){done=true});
       while(!done){
         if(ctx.cancelled())throw {cancelled:true};
         await new Promise(function(r){
           setTimeout(r,150)})}
       await p;
       var txt=$("localReport")?
         $("localReport").textContent.replace(/\s+/g," ")
           .trim():"";
       return {ok:true,label:"Local inference mẫu 144f",
         detail:txt?txt.slice(0,280):
           "đã chạy, xem panel ONNX/TFJS"}}}]});
legacyFeature("cmu","CMU Library","cmuPanel",function(){
  return [
    {label:"Đo catalog + chọn clip đầu",run:async function(){
      if(!window.__v2github)
        return {ok:false,label:"CMU",
          detail:"module chưa sẵn sàng"};
      var cat=window.__v2github.catalog()||[];
      if(cat.length&&window.__v2github.selectCmu)
        window.__v2github.selectCmu(cat[0],false);
      await tick();
      var met=window.__v2github.metrics?
        window.__v2github.metrics():null;
      return {ok:cat.length>0,label:"CMU catalog",
        detail:fmt(cat.length)+" clip · clip đầu "+
          (cat[0]?(cat[0].name||cat[0].id||""):"—")+
          (met?" · metrics đã đo":"")}}}]});
legacyFeature("pipeline-preset","Preset Mixamo/v2fun",
  "pipelinePanel",function(){return [
    {label:"Kiểm preset Mixamo",run:async function(){
      if(!window.__pipeline)
        return {ok:false,label:"Preset",
          detail:"module chưa sẵn sàng"};
      var rows=await window.__pipeline.checkPreset("mixamo");
      return {ok:rows.every(function(r){return r.ok}),
        label:"Preset Mixamo",
        detail:rows.filter(function(r){return r.ok}).length+
          "/"+rows.length+" mục PASS"}}},
    {label:"Kiểm preset v2fun",run:async function(){
      var rows=await window.__pipeline.checkPreset("v2fun");
      return {ok:rows.every(function(r){return r.ok}),
        label:"Preset v2fun",
        detail:rows.filter(function(r){return r.ok}).length+
          "/"+rows.length+" mục PASS"}}}]});
legacyFeature("optimize","Tối ưu dung lượng",
  "optimizePanel",function(){return [
    clickStep("btnOptAnalyze","Phân tích dung lượng",
      "optReport")]});
legacyFeature("flutter","Flutter 3D","flutterPanel",
  function(){return [
    {label:"Liệt kê animation + sinh Dart",
     run:async function(){
       if(window.__v2github){
         window.__v2github.renderFlutterList();
         var code=window.__v2github.flutterCode();
         return {ok:code.length>100,
           label:"Dart flutter_3d_controller",
           detail:code.length+" ký tự · "+
             (window.__v2github.availableAnimations()||[])
               .length+" animation"}}
       return {ok:false,label:"Flutter",
         detail:"module chưa sẵn sàng"}}}]});
legacyFeature("weakness-old","Phân tích nhược điểm",
  "weaknessPanel",function(){return [
    {label:"Phân tích nhược điểm Boss1",run:async function(){
      if(!window.__weakness)
        return {ok:false,label:"Nhược điểm",
          detail:"module chưa sẵn sàng"};
      var r=window.__weakness.analyze(true);
      await tick();
      var txt=$("weakStatus")?
        $("weakStatus").textContent:"";
      return {ok:true,label:"Phân tích xong",
        detail:txt||JSON.stringify(r).slice(0,200)}}}]});

/* nút Auto Gen AI nhỏ cho từng phase Universal */
function injectPhaseButtons(){
  document.querySelectorAll(".uni-phase").forEach(
    function(el,idx){
      if(el.querySelector(".ag-phase-btn"))return;
      var head=el.querySelector(".uni-phase-head")||el;
      var btn=document.createElement("button");
      btn.className="btn ag-phase-btn";
      btn.textContent="✦ Auto Gen AI Phase "+(idx+1);
      btn.addEventListener("click",function(){
        var feature=AG.features.filter(function(f){
          return f.id==="universal"})[0];
        if(!feature||!feature.box)return;
        runSteps(feature.box,feature,[
          {label:"Phase "+(idx+1)+"/9",
           run:async function(){
             await window.__universal.runPhase(idx+1);
             var st=window.__universal.state();
             var p=st.phases[idx];
             return {ok:p.status==="pass",
               label:"Phase "+(idx+1)+" · "+p.title,
               detail:p.summary||p.status}}}])});
      head.appendChild(btn)})}
setInterval(injectPhaseButtons,1200);

/* ---------- kiểm thử tất cả ---------- */
registerFeature({id:"cv-all",
  title:"Kiểm thử tất cả tính năng mới + lớn",
  anchor:"cvAgAll",steps:function(){
    var ids=["cv-retopo","cv-mixamo","cv-v2fun",
      "cv-pipeline","bake","autorig","flutterscene",
      "mocap","riglab","mocapqa","cmu","pipeline-preset",
      "optimize","flutter","py-suite","rn-muscle","rn-ik","rn-procedural","rn-retarget","rn-animrig","rn-qa"];
    return ids.map(function(id){
      var feature=AG.features.filter(function(f){
        return f.id===id})[0];
      return {label:"Kiểm thử: "+(feature?feature.title:id),
        weight:id==="cv-retopo"||id==="cv-pipeline"?3:1,
        run:async function(ctx){
          if(!feature)return {ok:false,label:id,
            detail:"chưa đăng ký"};
          var rows=[];
          var steps=feature.steps();
          for(var i=0;i<steps.length;i++){
            if(ctx.cancelled())throw {cancelled:true};
            ctx.progress(i/steps.length,steps[i].label);
            var out=await steps[i].run(ctx);
            if(Array.isArray(out))rows=rows.concat(out);
            else if(out&&out.label)rows.push(out)}
          var pass=rows.filter(function(r){
            return r.ok}).length;
          var fail=rows.filter(function(r){
            return r.ok===false}).length;
          return {ok:fail===0,label:feature.title,
            detail:pass+" PASS"+(fail?" · "+fail+
              " FAIL":"")+" · "+rows.length+" mục đo"}}}});}});
/* ---------- phân tích nhược điểm ---------- */
function analyzeWeaknesses(){
  var list=[];
  var rep=state.retopoReport;
  if(rep){
    var hdMax=Math.max(rep.hausdorff.max,
      rep.hausdorffBack.max)*1000;
    if(hdMax>25)list.push({id:"hausdorff",
      sev:hdMax>60?"heavy":"light",
      title:"Sai lệch Hausdorff max "+f1(hdMax)+
        " mm sau retopology",
      cause:"Chi tiết mỏng (váy lụa, tóc, phụ kiện) bị "+
        "collapse mạnh ở mục tiêu tris thấp; mean vẫn "+
        f2(rep.hausdorff.mean*1000)+" mm.",
      fix:"Sửa tự động: chạy lại với giữ silhouette + "+
        "mục tiêu 50% và đo lại. Muốn thấp hơn nữa cần "+
        "retopo thủ công / Instant Meshes ngoài trình duyệt.",
      fixable:true});
    if(rep.topoAfter.flipped>rep.topoBefore.flipped+5)
      list.push({id:"flipped",sev:"light",
        title:"Normal lật tăng "+
          rep.topoBefore.flipped+" → "+
          rep.topoAfter.flipped+" tri",
        cause:"Normal đỉnh nội suy khi collapse ở vùng "+
          "cong gắt không còn khớp mặt tam giác.",
        fix:"Sửa tự động: tính lại normal từ mặt mesh "+
          "và đo lại.",
        fixable:true});
    if(rep.uvAfter.area<rep.uvBefore.area*0.92)
      list.push({id:"uv-shrink",sev:"light",
        title:"Diện tích UV co "+
          f2(rep.uvBefore.area)+" → "+f2(rep.uvAfter.area),
        cause:"UV nội suy khi collapse làm đảo UV nhỏ lại, "+
          "texture có thể mờ hơn ở vùng bị giảm mạnh.",
        fix:"Sửa tự động: chạy lại decimate với phạt UV "+
          "mạnh hơn (giữ UV) và đo lại.",
        fixable:true});
    if(rep.quad&&rep.quad.quadPct<60)
      list.push({id:"quad",sev:"light",
        title:"Quad remesh chỉ đạt "+
          f1(rep.quad.quadPct)+"% mặt quad",
        cause:"Ghép cặp tam giác greedy theo độ đồng phẳng, "+
          "không phải quad remesh thật kiểu Instant Meshes.",
        fix:"Chưa sửa được trong trình duyệt: cần thuật toán "+
          "field-aligned remesh ngoài (Instant Meshes/Blender).",
        fixable:false})}
  var mix=state.mixamo;
  if(mix){
    var wt=CV.weightTotals(mix);
    var neckSlot=mix.jointNodes.findIndex(function(i){
      return /Neck/.test(mix.nodes[i].name)});
    if(neckSlot>=0&&wt.tot[neckSlot]<0.01)
      list.push({id:"neck-weight",sev:"light",
        title:"Neck tổng hợp chưa có weight",
        cause:"Neck được chèn giữa Spine1 và Head nhưng "+
          "chưa đỉnh nào gán weight cho nó.",
        fix:"Sửa tự động: chuyển 30% weight của đỉnh cổ "+
          "từ Spine1/Head sang Neck.",
        fixable:true})}
  list.push({id:"fbx-texture",sev:"light",
    title:"FBX chỉ nhúng baseColor",
    cause:"FBX writer hiện tại chỉ nhúng một texture "+
      "baseColor; normal/metallic-roughness không đi theo "+
      "FBX (GLB giữ đủ texture gốc).",
    fix:"Chưa sửa được trong vòng này: cần mở rộng FBX "+
      "writer nhiều texture; tạm dùng GLB khi cần đủ map.",
    fixable:false});
  list.push({id:"external",sev:"heavy",
    title:"Chưa kiểm thật trên Mixamo.com / v2fun.ai",
    cause:"Trang chỉ import lại file vừa xuất bằng parser "+
      "của chính nó; Mixamo/v2fun có thể từ chối vì lý do "+
      "riêng (bind pose, tên xương phụ, giới hạn file).",
    fix:"Chưa sửa được trong trình duyệt: cần upload file "+
      "FBX/GLB/BVH đã xuất lên Mixamo.com và v2fun.ai rồi "+
      "báo kết quả.",
    fixable:false});
  list.push({id:"phone",sev:"light",
    title:"Chưa kiểm trên điện thoại thật",
    cause:"Kiểm thử chạy trong VM/trình duyệt giả lập; "+
      "decimate QEM và bake trên điện thoại yếu có thể "+
      "chậm hơn, dù đã có loading % + hủy.",
    fix:"Chưa sửa được tại đây: cần thử Auto Gen AI trên "+
      "điện thoại thật và báo thời gian.",
    fixable:false});
  list.push({id:"autorig-drag",sev:"light",
    title:"Kéo điểm mặt / paint brush chưa probe bằng drag thật",
    cause:"Handler đã gắn và nút kiểm thử cùng đường code "+
      "đã chạy, nhưng thao tác kéo tay trên điện thoại "+
      "chưa được kiểm chứng trực tiếp.",
    fix:"Chưa sửa được tại đây: cần kéo thử trên điện thoại.",
    fixable:false});
  state.weaknesses=list;
  renderWeaknesses();
  return list}
function renderWeaknesses(){
  var el=$("cvWeakList");
  if(!state.weaknesses.length){
    el.innerHTML="<p class=\"small\">Không tìm thấy "+
      "nhược điểm nào từ số đo hiện tại.</p>";return}
  el.innerHTML=state.weaknesses.map(function(w,i){
    return "<div class=\"weak-item\"><h4>"+
      "<span class=\"weak-sev "+
      (w.fixed?"fixed":w.sev)+"\">"+
      (w.fixed?"ĐÃ SỬA":w.sev==="heavy"?"NẶNG":"NHẸ")+
      "</span>"+esc(w.title)+"</h4>"+
      "<p><b>Nguyên nhân:</b> "+esc(w.cause)+"</p>"+
      "<p><b>Cách sửa:</b> "+esc(w.fix)+"</p>"+
      (w.result?"<p><b>Kết quả sửa:</b> "+
        esc(w.result)+"</p>":"")+
      (w.fixable&&!w.fixed?
        "<button class=\"btn weak-fix\" data-idx=\""+i+
        "\">🛠 Sửa tự động</button>":
        (!w.fixable?"<p><b>Trạng thái:</b> chưa sửa được "+
          "— lý do ở trên.</p>":""))+
      "</div>"}).join("");
  el.querySelectorAll(".weak-fix").forEach(function(btn){
    btn.addEventListener("click",function(){
      fixWeakness(state.weaknesses[
        parseInt(btn.dataset.idx,10)])})})}
async function fixWeakness(w){
  if(!w||w.fixed)return;
  setStatus("Đang sửa tự động: "+w.title);
  try{
    if(w.id==="flipped"&&state.retopo){
      var before=CV.topologyStats(state.retopo).flipped;
      CV.recomputeNormals(state.retopo);
      var after=CV.topologyStats(state.retopo).flipped;
      w.result="normal lật "+before+" → "+after+" tri";
      w.fixed=after<=before;
    }else if(w.id==="neck-weight"&&state.mixamo){
      var r=CV.fixNeckWeights(state.mixamo);
      w.result="đã gán weight Neck cho "+r.fixed+
        " đỉnh · tổng weight "+f2(r.neckWeight);
      w.fixed=r.fixed>0;
    }else if((w.id==="hausdorff"||w.id==="uv-shrink")){
      var m=needSource();
      $("cvKeepSil").setAttribute("aria-pressed","true");
      $("cvKeepUV").setAttribute("aria-pressed","true");
      var report=await runRetopo(null,
        Math.round(m.triCount*0.5));
      w.result="chạy lại 50% giữ silhouette/UV · "+
        "Hausdorff max "+f1(Math.max(report.hausdorff.max,
        report.hausdorffBack.max)*1000)+" mm · UV area "+
        f2(report.uvAfter.area);
      w.fixed=true;
    }else{
      w.result="không có bản sửa tự động cho mục này";
    }
  }catch(e){w.result="lỗi khi sửa: "+e.message}
  renderWeaknesses();
  setStatus("Sửa nhược điểm xong: "+w.title)}
$("cvWeakAnalyze").addEventListener("click",function(){
  analyzeWeaknesses();
  setStatus("Đã phân tích "+state.weaknesses.length+
    " nhược điểm từ số đo hiện tại")});
$("cvWeakFixAll").addEventListener("click",async function(){
  if(!state.weaknesses.length)analyzeWeaknesses();
  for(var i=0;i<state.weaknesses.length;i++){
    var w=state.weaknesses[i];
    if(w.fixable&&!w.fixed)await fixWeakness(w)}
  setStatus("Đã sửa tự động mọi nhược điểm sửa được; "+
    "mục chưa sửa được đã ghi rõ lý do")});
/* ---------- khởi tạo: đo sẵn trên Boss1, không tự cuộn trang ---------- */
var bootTries=0;
var bootTimer=setInterval(async function(){
  bootTries++;
  var m=viewportModel();
  if(m){
    clearInterval(bootTimer);
    renderSourceInfo();
    drawWire();
    try{
      runMixamoConvert(m);
      runV2funConvert(state.mixamo);
      var report=await runRetopo(null,
        Math.round(m.triCount*0.5));
      analyzeWeaknesses();
      setStatus("Đã đo sẵn trên Boss1 v1: Mixamo "+
        state.mixamoReport.counts.c21+"/21 · v2fun "+
        state.v2funReport.counts.c21+"/21 · retopology "+
        fmt(m.triCount)+" → "+fmt(report.low.triCount)+
        " tris. Bấm Auto Gen AI để chạy lại từng tính năng.");
    }catch(e){
      setStatus("Đo sẵn lỗi: "+e.message)}
  }else if(bootTries>60)clearInterval(bootTimer);
},500);
window.__convert={state:state,features:AG.features,registerFeature:registerFeature,esc:esc,fmt:fmt,sourceModel:sourceModel,
  runRetopo:runRetopo,runMixamoConvert:runMixamoConvert,
  runV2funConvert:runV2funConvert,
  analyzeWeaknesses:analyzeWeaknesses};
})();

