
/* ===== Browser-local ONNX / TFJS tier (inside AI MoCap) =====
   Everything here runs on the user's device: MediaPipe Pose 33 /
   Holistic for extraction, ONNX Runtime Web (WebGPU -> WASM/WebGL)
   or TensorFlow.js (WebGPU -> WebGL -> WASM) for a user-chosen
   lightweight model, then One Euro + despike, motion classification
   and heel/toe ground-contact measurement on the current track. */
(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
if(!$("btnLocalRun"))return;
var ORT_URL="https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.all.min.js";
var ORT_WASM="https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
var TF_URL="https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js";
var TF_WEBGPU_URL="https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-webgpu@4.22.0/dist/tf-backend-webgpu.min.js";
var TF_WASM_URL="https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-wasm@4.22.0/dist/tf-backend-wasm.min.js";
var TF_WASM_PATH="https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-wasm@4.22.0/dist/";
var KEYS=["legL","legR","kneeL","kneeR","armL","armR","elbL","elbR",
  "wristL","wristR","ankleL","ankleR","armOutL","armOutR",
  "legOutL","legOutR","lean","twist","headPitch","headYaw",
  "bob","rootY","rootZ","swayX","rootYaw"];
var state={kind:null,name:"",size:0,backend:"",session:null,
  tfModel:null,bytes:null,url:"",loadMs:0};
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function fmtMB(n){return (n/1048576).toFixed(2)+" MB"}
function setStatus(msg){$("localStatus").textContent=msg}
function ramMB(){
  if(performance&&performance.memory&&
     performance.memory.usedJSHeapSize)
    return performance.memory.usedJSHeapSize/1048576;
  return null}
function backendOrder(){
  var pref=$("localBackend").value;
  var all=["webgpu","wasm","webgl"];
  if(pref==="auto")return all;
  return [pref].concat(all.filter(function(b){return b!==pref}))}
var scriptCache={};
function loadScript(url){
  if(scriptCache[url])return scriptCache[url];
  scriptCache[url]=new Promise(function(resolve,reject){
    var s=document.createElement("script");
    s.src=url;s.async=true;
    s.onload=function(){resolve(true)};
    s.onerror=function(){
      delete scriptCache[url];
      reject(new Error("không tải được runtime: "+url))};
    document.head.appendChild(s);});
  return scriptCache[url]}
async function loadOrt(){
  if(!window.ort)await loadScript(ORT_URL);
  if(window.ort&&ort.env&&ort.env.wasm)
    ort.env.wasm.wasmPaths=ORT_WASM;
  return window.ort}
async function loadTf(){
  if(!window.tf)await loadScript(TF_URL);
  var order=backendOrder(),errors=[];
  for(var i=0;i<order.length;i++){
    var b=order[i];
    try{
      if(b==="webgpu"&&!tf.getBackend||b==="webgpu")
        await loadScript(TF_WEBGPU_URL).catch(function(){});
      if(b==="wasm"){
        await loadScript(TF_WASM_URL).catch(function(){});
        if(tf.wasm&&tf.wasm.setWasmPaths)
          tf.wasm.setWasmPaths(TF_WASM_PATH);}
      var ok=await tf.setBackend(b);
      await tf.ready();
      if(ok&&tf.getBackend()===b)return b;
      errors.push(b+": backend không nhận");
    }catch(e){errors.push(b+": "+e.message)}
  }
  throw new Error("TFJS không mở được backend ("+
    errors.join(" · ")+")")}
function modelKind(name,url){
  var s=(name+" "+url).toLowerCase();
  if(s.indexOf(".onnx")>=0)return "onnx";
  if(s.indexOf(".tfjs")>=0||s.indexOf("model.json")>=0||
     s.indexOf(".json")>=0)return "tfjs";
  return $("localRuntime").value==="tfjs"?"tfjs":"onnx"}
async function fetchModelBytes(url){
  var res=await fetch(url);
  if(!res.ok)throw new Error("HTTP "+res.status+" khi tải model");
  return await res.arrayBuffer()}
async function loadModel(){
  var file=$("localModelFile").files[0];
  var url=$("localModelUrl").value.trim();
  if(!file&&!url){
    setStatus("Chưa chọn model: chọn file .onnx/.tfjs từ máy hoặc dán URL model rồi bấm Tải / nạp model.");
    return null}
  var name=file?file.name:(url.split("/").pop()||"model");
  var kind=modelKind(name,url);
  var t0=performance.now();
  setStatus("Đang nạp model "+name+" bằng "+
    (kind==="onnx"?"ONNX Runtime Web":"TensorFlow.js")+" trên máy…");
  state={kind:kind,name:name,size:file?file.size:0,backend:"",
    session:null,tfModel:null,bytes:null,url:url,loadMs:0};
  if(kind==="onnx"){
    await loadOrt();
    var buf=file?await file.arrayBuffer():await fetchModelBytes(url);
    state.bytes=buf;state.size=buf.byteLength;
    var errors=[];
    for(var i=0;i<backendOrder().length;i++){
      var ep=backendOrder()[i];
      try{
        state.session=await ort.InferenceSession.create(buf,
          {executionProviders:[ep]});
        state.backend=ep;break;
      }catch(e){errors.push(ep+": "+e.message)}
    }
    if(!state.session)
      throw new Error("ONNX không tạo được session ("+
        errors.join(" · ")+")");
  }else{
    state.backend=await loadTf();
    if(url&&!file){
      try{state.tfModel=await tf.loadGraphModel(url)}
      catch(e1){state.tfModel=await tf.loadLayersModel(url)}
      state.size=0;
    }else{
      var text=await file.text();
      state.bytes=new TextEncoder().encode(text).buffer;
      state.size=file.size;
      try{
        state.tfModel=await tf.loadGraphModel(
          tf.io.browserFiles([file]));
      }catch(e2){
        state.tfModel=await tf.loadLayersModel(
          tf.io.browserFiles([file]));}
    }
  }
  state.loadMs=performance.now()-t0;
  $("localRuntime").value=kind;
  setStatus("Đã nạp "+name+" ("+
    (state.size?fmtMB(state.size):"kích thước theo URL")+
    ") · backend thật: "+state.backend+" · nạp trong "+
    Math.round(state.loadMs)+" ms. Model chạy trên máy này; "+
    "video không được gửi đi đâu.");
  return state}
async function cacheOffline(){
  var urls=[ORT_URL,TF_URL,TF_WEBGPU_URL,TF_WASM_URL];
  var url=$("localModelUrl").value.trim();
  if(url)urls.push(url);
  var notes=[];
  if(!("caches" in window)){
    setStatus("Trình duyệt này không có Cache Storage, không cache offline được.");
    return}
  var cache=await caches.open("v2fun-local-models-v1");
  for(var i=0;i<urls.length;i++){
    try{await cache.add(urls[i]);notes.push("cache ✓ "+urls[i].split("/").pop())}
    catch(e){notes.push("cache ✗ "+urls[i].split("/").pop()+
      " ("+e.message+")")}}
  if(state.bytes){
    try{
      await cache.put("https://v2fun.local/model/"+
        encodeURIComponent(state.name||"model"),
        new Response(state.bytes.slice(0)));
      notes.push("cache ✓ model "+state.name);
    }catch(e){notes.push("cache model ✗ "+e.message)}}
  var swNote="Service Worker: chưa có registration trong khung trang này; Cache Storage đã lưu runtime/model để lần sau nạp nhanh hơn.";
  if("serviceWorker" in navigator&&navigator.serviceWorker.getRegistration){
    try{
      var reg=await navigator.serviceWorker.getRegistration();
      if(reg)swNote="Service Worker: đã có registration scope "+reg.scope;
    }catch(e){}}
  setStatus(notes.join(" · ")+". "+swNote)}
function median3(a,b,c){
  return [a,b,c].sort(function(x,y){return x-y})[1]}
function cleanTrack(track){
  var frames=track.frames.map(function(p){
    var o={};KEYS.forEach(function(k){o[k]=p[k]||0});return o});
  var spikes=0;
  for(var i=1;i<frames.length-1;i++)KEYS.forEach(function(k){
    var m=median3(frames[i-1][k],frames[i][k],frames[i+1][k]);
    if(Math.abs(frames[i][k]-m)>0.55){frames[i][k]=m;spikes++}});
  /* One Euro filter, per channel */
  var fps=track.fps||24,minCutoff=1.2,beta=0.55,dCutoff=1.0;
  function alpha(cutoff){
    var tau=1/(2*Math.PI*cutoff),te=1/fps;
    return 1/(1+tau/te)}
  KEYS.forEach(function(k){
    var xPrev=frames[0][k],dxPrev=0;
    for(var i=1;i<frames.length;i++){
      var x=frames[i][k];
      var dx=(x-xPrev)*fps;
      var aD=alpha(dCutoff);
      var dxHat=aD*dx+(1-aD)*dxPrev;
      var cutoff=minCutoff+beta*Math.abs(dxHat);
      var a=alpha(cutoff);
      var y=a*x+(1-a)*xPrev;
      frames[i][k]=y;xPrev=y;dxPrev=dxHat;}});
  return {frames:frames,spikes:spikes}}
function jitter(frames){
  if(frames.length<3)return 0;
  var sum=0,count=0;
  for(var i=2;i<frames.length;i++)KEYS.forEach(function(k){
    sum+=Math.abs(frames[i][k]-2*frames[i-1][k]+frames[i-2][k]);
    count++});
  return count?sum/count*180/Math.PI:0}
function classify(frames,fps){
  var n=frames.length,deg=180/Math.PI;
  function mx(fn){return Math.max.apply(null,frames.map(fn))}
  function avg(fn){
    return frames.reduce(function(s,p){return s+fn(p)},0)/n}
  var maxLeg=mx(function(p){return Math.max(p.legL,p.legR)});
  var air=frames.filter(function(p){return p.rootY>0.09}).length;
  var maxRootY=mx(function(p){return p.rootY});
  var kneeAvg=avg(function(p){return (p.kneeL+p.kneeR)/2});
  var legAvg=avg(function(p){return (p.legL+p.legR)/2});
  var crossings=0,motion=0;
  for(var i=1;i<n;i++){
    if((frames[i-1].legL<=0&&frames[i].legL>0)||
       (frames[i-1].legL>=0&&frames[i].legL<0))crossings++;
    motion+=Math.abs(frames[i].armL-frames[i-1].armL)+
      Math.abs(frames[i].armR-frames[i-1].armR)+
      Math.abs(frames[i].legL-frames[i-1].legL)+
      Math.abs(frames[i].legR-frames[i-1].legR);}
  motion=n>1?motion/(n-1)*fps:0;
  var legAmp=mx(function(p){return p.legL})-
    Math.min.apply(null,frames.map(function(p){return p.legL}));
  var steps=n>fps?crossings/(n/fps)*60:0;
  var punch=frames.filter(function(p){
    return (p.armL>1.35&&p.elbL<0.75)||
      (p.armR>1.35&&p.elbR<0.75)}).length;
  var scores={
    "đá":clamp((maxLeg-0.8)/1.2,0,1),
    "nhảy":clamp(Math.max(maxRootY/0.3,air/Math.max(1,fps*0.35)),0,1),
    "đấm":clamp(punch/Math.max(2,fps*0.18),0,1),
    "chạy":steps>150&&legAmp>0.7?clamp(steps/220,0,1):0,
    "đi":steps>55&&legAmp>0.45?clamp(steps/150,0,1):0,
    "ngồi":kneeAvg>1.05&&legAvg>0.65&&legAvg<1.55&&motion<1.2?
      clamp(kneeAvg/1.6,0,1):0};
  var ranked=Object.keys(scores).sort(function(a,b){
    return scores[b]-scores[a]});
  var label=scores[ranked[0]]>0.18?ranked[0]:"đứng / chuyển động nhẹ";
  if(scores["đá"]>0.45&&scores["nhảy"]>0.35)
    label="võ thuật · đá + nhảy";
  return {label:label,scores:scores,maxKickDeg:maxLeg*deg,
    airFrames:air,maxRootY:maxRootY,stepsPerMin:steps,
    motion:motion}}
function footGround(frames){
  var model=window.__v2model&&window.__v2model.get();
  var out={measured:false,heelMin:1e9,toeMin:1e9,contact:0,
    floating:0,sinking:0,total:frames.length};
  if(!model||!window.MC||!model.map||
     model.map.footL===undefined||model.map.toeL===undefined)
    return out;
  function pos(world,role){
    var i=model.map[role];if(i===undefined)return null;
    var w=world[i];return [w[12],w[13],w[14]]}
  frames.forEach(function(p){
    var world=MC.computePose(model,p,false).world;
    var lows=[];
    ["L","R"].forEach(function(s){
      var ankle=pos(world,"foot"+s),toe=pos(world,"toe"+s);
      if(!ankle||!toe)return;
      var dx=toe[0]-ankle[0],dz=toe[2]-ankle[2];
      var len=Math.hypot(dx,dz)||1;
      var heel=[ankle[0]-dx/len*0.06,toe[1],
        ankle[2]-dz/len*0.06];
      out.heelMin=Math.min(out.heelMin,heel[1]);
      out.toeMin=Math.min(out.toeMin,toe[1]);
      lows.push(Math.min(heel[1],toe[1]));});
    if(!lows.length)return;
    var low=Math.min.apply(null,lows);
    if(low<0.035)out.contact++;
    if(lows.every(function(v){return v>0.09}))out.floating++;
    if(low<-0.02)out.sinking++;});
  out.measured=true;
  return out}
async function inferenceBenchmark(){
  if(state.kind==="onnx"&&state.session){
    var meta=state.session.inputMetadata||[];
    var feeds={};
    for(var i=0;i<meta.length;i++){
      var dims=(meta[i].shape||[1]).map(function(d){
        return d>0?d:1});
      var size=dims.reduce(function(a,b){return a*b},1);
      if(size>1000000)
        return "model ONNX input quá lớn để benchmark tự động ("+
          size+" phần tử)";
      var type=meta[i].type||"float32";
      var data=type==="int64"?new BigInt64Array(size):
        type==="int32"?new Int32Array(size):
        new Float32Array(size);
      feeds[meta[i].name]=new ort.Tensor(type,data,dims);}
    if(!Object.keys(feeds).length)
      return "ONNX session sẵn sàng; model không công bố input metadata để chạy thử tự động";
    await state.session.run(feeds);
    var t0=performance.now(),runs=3;
    for(var r=0;r<runs;r++)await state.session.run(feeds);
    return "ONNX inference thử "+runs+" lần: "+
      ((performance.now()-t0)/runs).toFixed(2)+" ms/lần · backend "+
      state.backend}
  if(state.kind==="tfjs"&&state.tfModel){
    var inputs=state.tfModel.inputs||[];
    var tensors=inputs.map(function(inp){
      var shape=(inp.shape||[1]).map(function(d){
        return d&&d>0?d:1});
      return tf.zeros(shape)});
    var t1=performance.now(),runs2=3,out=null;
    for(var r2=0;r2<runs2;r2++){
      out=state.tfModel.predict(
        tensors.length===1?tensors[0]:tensors);
      if(out&&out.dataSync)out.dataSync();
      if(Array.isArray(out))out.forEach(function(o){
        if(o.dataSync)o.dataSync()});}
    tensors.forEach(function(t){t.dispose()});
    return "TFJS inference thử "+runs2+" lần: "+
      ((performance.now()-t1)/runs2).toFixed(2)+" ms/lần · backend "+
      state.backend}
  return null}
async function runLocal(forceSample){
  var runtime=$("localRuntime").value;
  if(runtime==="pose"||runtime==="holistic"){
    var engine=$("mocapEngine");
    if(engine)engine.value=runtime;}
  var track=null,source="";
  var st=window.__mocap&&window.__mocap.getState();
  if(!forceSample&&st&&st.track&&st.track.frames&&
     st.track.frames.length){
    track=st.track;
    source="motion hiện có trong trang ("+
      (track.source||"đã trích/bake")+"), "+track.frames.length+
      " frame @"+track.fps+"fps";
  }else{
    track=window.__mocap.sampleMartialTrack();
    source="mẫu mô phỏng võ thuật góc nghiêng 6s / 144 frame @24fps "+
      "(không phải trích từ file video thật; tải video của bạn và "+
      "Trích motion để đo trên video thật)";}
  var ramBefore=ramMB();
  var t0=performance.now();
  var beforeJitter=jitter(track.frames);
  var cleaned=cleanTrack(track);
  var afterJitter=jitter(cleaned.frames);
  var cls=classify(cleaned.frames,track.fps||24);
  var foot=footGround(cleaned.frames);
  var elapsed=performance.now()-t0;
  var inferNote=null,inferError=null;
  if(state.session||state.tfModel){
    try{inferNote=await inferenceBenchmark()}
    catch(e){inferError=e.message}}
  else if(runtime==="onnx"||runtime==="tfjs"){
    try{
      if(runtime==="onnx"){await loadOrt();
        inferNote="ONNX Runtime Web đã nạp, chưa có model riêng để inference; phần phân loại/làm mượt/chân chạm đất chạy local bằng CPU."}
      else{var b=await loadTf();
        inferNote="TensorFlow.js đã nạp, backend thật: "+b+
          "; chưa có model riêng để inference."}
    }catch(e){inferError=e.message}}
  var ramAfter=ramMB();
  var fps=elapsed>0?track.frames.length/(elapsed/1000):0;
  $("localAction").textContent=cls.label;
  $("localFps").textContent=Math.round(fps)+" fps";
  $("localLatency").textContent=
    (elapsed/track.frames.length).toFixed(2)+" ms";
  $("localRam").textContent=ramAfter===null?"không báo":
    Math.round(ramAfter)+" MB";
  var scoreText=Object.keys(cls.scores).map(function(k){
    return k+" "+Math.round(cls.scores[k]*100)+"%"}).join(" · ");
  var lines=[
    "Nguồn: "+source,
    "Runtime: "+runtime+
      (state.name?" · model "+state.name+" · backend "+state.backend:
        " · chưa nạp model ONNX/TFJS riêng"),
    "Phân loại: "+cls.label+" ("+scoreText+")",
    "Đá cao nhất "+Math.round(cls.maxKickDeg)+"° · rootY cao nhất "+
      Math.round(cls.maxRootY*100)+" cm · frame rời đất "+
      cls.airFrames+" · nhịp chân "+Math.round(cls.stepsPerMin)+
      " bước/phút",
    "Làm mượt: despike sửa "+cleaned.spikes+" điểm spike · jitter "+
      beforeJitter.toFixed(2)+" → "+afterJitter.toFixed(2)+
      " °/frame² sau One Euro + despike",
    foot.measured?
      "Chân chạm đất trên rig đang nạp: gót thấp nhất "+
        (foot.heelMin*100).toFixed(1)+" cm · mũi chân thấp nhất "+
        (foot.toeMin*100).toFixed(1)+" cm · frame tiếp đất "+
        foot.contact+"/"+foot.total+" · lơ lửng cả 2 chân "+
        foot.floating+" frame · chìm sàn "+foot.sinking+" frame":
      "Chân chạm đất: chưa đo được vì rig đang nạp thiếu khớp foot/toe",
    "Hiệu năng local: xử lý "+track.frames.length+" frame trong "+
      elapsed.toFixed(1)+" ms = "+Math.round(fps)+
      " fps throughput · latency "+
      (elapsed/track.frames.length).toFixed(2)+" ms/frame · RAM JS heap "+
      (ramAfter===null?"trình duyệt không báo":
        Math.round(ramAfter)+" MB"+
        (ramBefore===null?"":" (trước "+Math.round(ramBefore)+" MB)")),
    inferNote||(inferError?
      "Inference model riêng lỗi: "+inferError:
      "MediaPipe "+(runtime==="holistic"?"Holistic tay+mặt":"Pose 33")+
      " là đường trích pose local; test này đo trên track đã có/mẫu.")
  ];
  $("localReport").textContent=lines.join("\n");
  setStatus("Chạy offline xong trên máy: "+cls.label+" · "+
    Math.round(fps)+" fps xử lý track · dữ liệu không rời máy.");
  return {classification:cls,foot:foot,fps:fps,
    latencyMs:elapsed/track.frames.length}}
$("localModelFile").addEventListener("change",function(){
  var f=this.files[0];
  if(f)setStatus("Đã chọn model "+f.name+" ("+fmtMB(f.size)+
    "). Bấm Tải / nạp model để tạo session local.")});
$("btnLocalLoadModel").addEventListener("click",function(){
  loadModel().catch(function(e){
    setStatus("Nạp model lỗi: "+e.message)})});
$("btnLocalCache").addEventListener("click",function(){
  cacheOffline().catch(function(e){
    setStatus("Cache offline lỗi: "+e.message)})});
$("btnLocalRun").addEventListener("click",function(){
  runLocal(false).catch(function(e){
    setStatus("Chạy offline lỗi: "+e.message)})});
$("btnLocalSample").addEventListener("click",function(){
  runLocal(true).catch(function(e){
    setStatus("Test mẫu 144f lỗi: "+e.message)})});
window.__localOnnx={runLocal:runLocal,loadModel:loadModel,
  cacheOffline:cacheOffline,state:function(){return state}};
})();
