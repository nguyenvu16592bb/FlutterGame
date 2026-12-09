
/* ===== Model UI: GLB/FBX import-export, WebGL viewport, Boss1 test suite ===== */
(function(){
"use strict";
var MODEL=null,MODEL_SOURCE="",GL=null,GLP=null,GLB2=null;
var skinPos=null,skinNor=null,texImage=null,texReady=false,lastWorld=null;
var DEFAULT_MODEL_URL="data:application/octet-stream;base64,"+(window.__BOSS1_B64_PARTS||[]).join("");
var DEFAULT_MODEL_NAME="Boss1_naraka_v2fun_fixed.glb";
function fmtMB(n){return (n/1048576).toFixed(2)+" MB"}
function fmtInt(n){return Math.round(n).toLocaleString("vi-VN")}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){
  return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function tick(){return new Promise(function(r){setTimeout(r,30)})}
function paramsForClip(clip,t){
  var P=poseAt(clip,t)._params;
  if(S.mirror){
    var c={};Object.keys(P).forEach(function(k){c[k]=P[k]});
    c.armL=P.armR;c.armR=P.armL;c.elbL=P.elbR;c.elbR=P.elbL;
    c.legL=P.legR;c.legR=P.legL;c.kneeL=P.kneeR;c.kneeR=P.kneeL;
    c.armOutL=P.armOutR;c.armOutR=P.armOutL;
    c.legOutL=P.legOutR;c.legOutR=P.legOutL;
    c.swayX=-P.swayX;c.twist=-P.twist;c.headYaw=-(P.headYaw||0);return c}
  return P}
function isAnimClip(clip){return /^anim\d+$/.test(clip)}
function clipPoseFn(clip){
  if(isAnimClip(clip)&&MODEL&&MODEL.animations[+clip.slice(4)]){
    var anim=MODEL.animations[+clip.slice(4)];
    return {dur:Math.max(0.1,anim.duration),label:anim.name,
      fn:function(t,need){return MC.poseFromAnimation(MODEL,anim,t,need)}}}
  return {dur:(clip==="mocap"&&S.mocapTrack)?S.mocapTrack.dur:6,
    label:CLIP_LABEL[clip]||clip,
    fn:function(t,need){
      return MC.computePose(MODEL,paramsForClip(clip,t),need)}}}
/* ---------- WebGL renderer ---------- */
function initGL(){
  if(GL)return true;
  var canvas=$("cvGL");
  GL=canvas.getContext("webgl",{alpha:true,antialias:true,
    preserveDrawingBuffer:true})||
    canvas.getContext("experimental-webgl",{alpha:true,
      preserveDrawingBuffer:true});
  if(!GL){log("Thiết bị không có WebGL — giữ viewport skeleton 2D","e");
    return false}
  function shader(type,src){
    var sh=GL.createShader(type);GL.shaderSource(sh,src);
    GL.compileShader(sh);
    if(!GL.getShaderParameter(sh,GL.COMPILE_STATUS))
      throw new Error(GL.getShaderInfoLog(sh));
    return sh}
  function program(vs,fs){
    var pr=GL.createProgram();
    GL.attachShader(pr,shader(GL.VERTEX_SHADER,vs));
    GL.attachShader(pr,shader(GL.FRAGMENT_SHADER,fs));
    GL.linkProgram(pr);
    if(!GL.getProgramParameter(pr,GL.LINK_STATUS))
      throw new Error(GL.getProgramInfoLog(pr));
    return pr}
  try{
    GLP=program(
      "attribute vec3 aPos;attribute vec3 aNor;attribute vec2 aUv;"+
      "uniform mat4 uMvp;varying vec3 vNor;varying vec2 vUv;varying vec3 vPos;"+
      "void main(){vNor=aNor;vUv=aUv;vPos=aPos;"+
      "gl_Position=uMvp*vec4(aPos,1.0);}",
      "precision mediump float;varying vec3 vNor;varying vec2 vUv;varying vec3 vPos;"+
      "uniform sampler2D uTex;uniform float uHasTex;uniform vec4 uBase;"+
      "uniform vec3 uTint;uniform float uTintMix;uniform float uGlow;"+
      "uniform float uAlphaTest;uniform float uWire;"+
      "void main(){"+
      "vec4 tex=uHasTex>0.5?texture2D(uTex,vUv):vec4(1.0);"+
      "vec4 col=tex*uBase;"+
      "if(col.a<uAlphaTest)discard;"+
      "vec3 n=normalize(vNor);"+
      "vec3 key=normalize(vec3(0.45,0.8,0.65));"+
      "vec3 fill=normalize(vec3(-0.6,0.25,0.5));"+
      "float dif=max(dot(n,key),0.0);"+
      "float fil=max(dot(n,fill),0.0);"+
      "float rim=pow(1.0-abs(n.z),2.4);"+
      "vec3 rgb=col.rgb*(0.42+0.72*dif+0.28*fil);"+
      "rgb=mix(rgb,rgb*uTint*1.7,uTintMix);"+
      "rgb+=vec3(0.2,0.75,0.85)*rim*uGlow*0.35;"+
      "if(uWire>0.5)rgb=vec3(0.55,0.85,1.0);"+
      "gl_FragColor=vec4(rgb,uWire>0.5?uWire-0.5:col.a);}");
    GLB2=program(
      "attribute vec3 aPos;attribute vec4 aCol;uniform mat4 uMvp;"+
      "varying vec4 vCol;void main(){vCol=aCol;"+
      "gl_Position=uMvp*vec4(aPos,1.0);}",
      "precision mediump float;varying vec4 vCol;"+
      "void main(){gl_FragColor=vCol;}");
  }catch(e){
    log("Lỗi shader WebGL: "+e.message,"e");GL=null;return false}
  return true}
function mvpMatrix(W,H){
  var sc=Math.min(W,H)*S.frameScale*S.zoom;
  var sx=2*sc/W,sy=2*sc/H;
  var cy=Math.cos(S.yaw),syw=Math.sin(S.yaw);
  var cp=Math.cos(S.pitch),sp=Math.sin(S.pitch);
  return new Float32Array([
    sx*cy, sy*sp*syw, 0.3*cp*syw, 0,
    0, sy*cp, -0.3*sp, 0,
    sx*syw, -sy*sp*cy, -0.3*cp*cy, 0,
    0, 1-2*S.frameY, 0, 1])}
var glBuffers=null;
function setupGLBuffers(){
  if(!initGL()||!MODEL)return false;
  if(glBuffers){
    /* glBuffers also carries idxType/gridCount/discCount numbers
       and a texture; deleteBuffer on those throws and blocks
       loading a second model into the viewport */
    ["pos","nor","uv","idx","gridPos","gridCol","discPos","discCol"]
    .forEach(function(k){
      if(glBuffers[k])GL.deleteBuffer(glBuffers[k])});
    if(glBuffers.tex)GL.deleteTexture(glBuffers.tex);}
  function buf(target,data,usage){
    var b=GL.createBuffer();GL.bindBuffer(target,b);
    GL.bufferData(target,data,usage||GL.STATIC_DRAW);return b}
  skinPos=new Float32Array(MODEL.positions.length);
  skinNor=new Float32Array(MODEL.normals.length);
  var idxData=MODEL.vertexCount>65535?MODEL.indices:
    new Uint16Array(MODEL.indices);
  if(MODEL.vertexCount>65535&&!GL.getExtension("OES_element_index_uint")){
    log("Model quá lớn cho WebGL1 trên máy này (>65.536 đỉnh)","e");
    return false}
  /* grid lines */
  var gridPos=[],gridCol=[];
  for(var i=-6;i<=6;i++){
    var v=i*0.5;
    gridPos.push(v,0,-3, v,0,3, -3,0,v, 3,0,v);
    var cx=i===0?[1,0.36,0.42,0.55]:[0.24,0.4,0.65,0.3];
    var cz=i===0?[0.2,0.88,0.83,0.5]:[0.24,0.4,0.65,0.3];
    gridCol.push(cx[0],cx[1],cx[2],cx[3],cx[0],cx[1],cx[2],cx[3],
                 cz[0],cz[1],cz[2],cz[3],cz[0],cz[1],cz[2],cz[3]);
  }
  /* contact shadow disc */
  var discPos=[0,0.002,0],discCol=[0,0,0,0.42];
  for(var a=0;a<=28;a++){
    var ang=a/28*Math.PI*2;
    discPos.push(Math.cos(ang)*0.48,0.002,Math.sin(ang)*0.3);
    discCol.push(0,0,0,0.42);}
  glBuffers={
    pos:buf(GL.ARRAY_BUFFER,skinPos,GL.DYNAMIC_DRAW),
    nor:buf(GL.ARRAY_BUFFER,skinNor,GL.DYNAMIC_DRAW),
    uv:buf(GL.ARRAY_BUFFER,MODEL.uvs),
    idx:buf(GL.ELEMENT_ARRAY_BUFFER,idxData),
    gridPos:buf(GL.ARRAY_BUFFER,new Float32Array(gridPos)),
    gridCol:buf(GL.ARRAY_BUFFER,new Float32Array(gridCol)),
    discPos:buf(GL.ARRAY_BUFFER,new Float32Array(discPos)),
    discCol:buf(GL.ARRAY_BUFFER,new Float32Array(discCol)),
    idxType:MODEL.vertexCount>65535?GL.UNSIGNED_INT:GL.UNSIGNED_SHORT,
    gridCount:gridPos.length/3,discCount:discPos.length/3};
  /* texture */
  texReady=false;texImage=null;
  if(MODEL.texture&&MODEL.texture.bytes&&MODEL.texture.bytes.length){
    var blob=new Blob([MODEL.texture.bytes],
      {type:MODEL.texture.mime||"image/png"});
    var url=URL.createObjectURL(blob);
    var img=new Image();
    img.onload=function(){
      texImage=img;
      var tex=GL.createTexture();
      GL.bindTexture(GL.TEXTURE_2D,tex);
      GL.pixelStorei(GL.UNPACK_FLIP_Y_WEBGL,!!MODEL.texture.flipY);
      GL.texParameteri(GL.TEXTURE_2D,GL.TEXTURE_WRAP_S,GL.CLAMP_TO_EDGE);
      GL.texParameteri(GL.TEXTURE_2D,GL.TEXTURE_WRAP_T,GL.CLAMP_TO_EDGE);
      GL.texParameteri(GL.TEXTURE_2D,GL.TEXTURE_MAG_FILTER,GL.LINEAR);
      GL.texParameteri(GL.TEXTURE_2D,GL.TEXTURE_MIN_FILTER,GL.LINEAR);
      GL.texImage2D(GL.TEXTURE_2D,0,GL.RGBA,GL.RGBA,
        GL.UNSIGNED_BYTE,img);
      if(glBuffers)glBuffers.tex=tex;
      texReady=true;
      log("Texture baseColor đã nạp: "+img.naturalWidth+"×"+
        img.naturalHeight+"px","i");
      updateModelInfo();
      URL.revokeObjectURL(url);};
    img.onerror=function(){
      log("Không decode được texture của model","w");
      URL.revokeObjectURL(url);};
    img.src=url;
  }
  return true}
var SKIN_TINT={xray:[0.55,0.8,1],robot:[0.85,0.9,1],ninja:[0.55,0.45,0.9],
  ghost:[0.8,0.95,1],gold:[1,0.8,0.4],lava:[1,0.5,0.35]};
function drawModel(){
  if(!MODEL||!GL||!glBuffers)return false;
  var canvas=$("cvGL"),W=canvas.width,H=canvas.height;
  if(!W||!H)return false;
  var clip=clipPoseFn(S.clip);
  var pose=clip.fn(Math.min(S.t,clip.dur),false);
  lastWorld=pose.world;
  MC.skinPositions(MODEL,pose.world,skinPos,skinNor);
  GL.viewport(0,0,W,H);
  GL.clearColor(0,0,0,0);
  GL.clear(GL.COLOR_BUFFER_BIT|GL.DEPTH_BUFFER_BIT);
  GL.enable(GL.DEPTH_TEST);
  var mvp=mvpMatrix(W,H);
  S.drawCalls=0;
  /* grid + shadow */
  GL.useProgram(GLB2);
  var aPos2=GL.getAttribLocation(GLB2,"aPos");
  var aCol=GL.getAttribLocation(GLB2,"aCol");
  GL.uniformMatrix4fv(GL.getUniformLocation(GLB2,"uMvp"),false,mvp);
  GL.enableVertexAttribArray(aPos2);GL.enableVertexAttribArray(aCol);
  if(S.showGrid){
    GL.bindBuffer(GL.ARRAY_BUFFER,glBuffers.gridPos);
    GL.vertexAttribPointer(aPos2,3,GL.FLOAT,false,0,0);
    GL.bindBuffer(GL.ARRAY_BUFFER,glBuffers.gridCol);
    GL.vertexAttribPointer(aCol,4,GL.FLOAT,false,0,0);
    GL.enable(GL.BLEND);GL.blendFunc(GL.SRC_ALPHA,GL.ONE_MINUS_SRC_ALPHA);
    GL.drawArrays(GL.LINES,0,glBuffers.gridCount);S.drawCalls++;
    GL.disable(GL.BLEND);}
  GL.bindBuffer(GL.ARRAY_BUFFER,glBuffers.discPos);
  GL.vertexAttribPointer(aPos2,3,GL.FLOAT,false,0,0);
  GL.bindBuffer(GL.ARRAY_BUFFER,glBuffers.discCol);
  GL.vertexAttribPointer(aCol,4,GL.FLOAT,false,0,0);
  GL.enable(GL.BLEND);GL.blendFunc(GL.SRC_ALPHA,GL.ONE_MINUS_SRC_ALPHA);
  GL.depthMask(false);
  GL.drawArrays(GL.TRIANGLE_FAN,0,glBuffers.discCount);S.drawCalls++;
  GL.depthMask(true);GL.disable(GL.BLEND);
  GL.disableVertexAttribArray(aPos2);GL.disableVertexAttribArray(aCol);
  /* mesh */
  GL.useProgram(GLP);
  GL.bindBuffer(GL.ARRAY_BUFFER,glBuffers.pos);
  GL.bufferSubData(GL.ARRAY_BUFFER,0,skinPos);
  var aPos=GL.getAttribLocation(GLP,"aPos");
  GL.enableVertexAttribArray(aPos);
  GL.vertexAttribPointer(aPos,3,GL.FLOAT,false,0,0);
  GL.bindBuffer(GL.ARRAY_BUFFER,glBuffers.nor);
  GL.bufferSubData(GL.ARRAY_BUFFER,0,skinNor);
  var aNor=GL.getAttribLocation(GLP,"aNor");
  GL.enableVertexAttribArray(aNor);
  GL.vertexAttribPointer(aNor,3,GL.FLOAT,false,0,0);
  GL.bindBuffer(GL.ARRAY_BUFFER,glBuffers.uv);
  var aUv=GL.getAttribLocation(GLP,"aUv");
  GL.enableVertexAttribArray(aUv);
  GL.vertexAttribPointer(aUv,2,GL.FLOAT,false,0,0);
  GL.bindBuffer(GL.ELEMENT_ARRAY_BUFFER,glBuffers.idx);
  GL.uniformMatrix4fv(GL.getUniformLocation(GLP,"uMvp"),false,mvp);
  GL.activeTexture(GL.TEXTURE0);
  if(texReady&&glBuffers.tex)GL.bindTexture(GL.TEXTURE_2D,glBuffers.tex);
  GL.uniform1i(GL.getUniformLocation(GLP,"uTex"),0);
  GL.uniform1f(GL.getUniformLocation(GLP,"uHasTex"),texReady?1:0);
  var bc=MODEL.baseColor||[1,1,1,1];
  GL.uniform4f(GL.getUniformLocation(GLP,"uBase"),
    bc[0],bc[1],bc[2],bc[3]===undefined?1:bc[3]);
  var tint=SKIN_TINT[S.skin]||[1,1,1];
  GL.uniform3f(GL.getUniformLocation(GLP,"uTint"),tint[0],tint[1],tint[2]);
  GL.uniform1f(GL.getUniformLocation(GLP,"uTintMix"),
    S.skin==="xray"?0.08:0.2);
  GL.uniform1f(GL.getUniformLocation(GLP,"uGlow"),S.glow);
  GL.uniform1f(GL.getUniformLocation(GLP,"uAlphaTest"),
    MODEL.alphaMode==="MASK"?0.5:0.0);
  GL.uniform1f(GL.getUniformLocation(GLP,"uWire"),0);
  if(MODEL.doubleSided)GL.disable(GL.CULL_FACE);
  else{GL.enable(GL.CULL_FACE);GL.cullFace(GL.BACK)}
  GL.enable(GL.POLYGON_OFFSET_FILL);
  GL.polygonOffset(1,1);
  GL.drawElements(GL.TRIANGLES,MODEL.indices.length,
    glBuffers.idxType,0);S.drawCalls++;
  GL.disable(GL.POLYGON_OFFSET_FILL);
  if(S.wire>0.03){
    GL.uniform1f(GL.getUniformLocation(GLP,"uWire"),0.5+S.wire*0.45);
    GL.enable(GL.BLEND);
    GL.blendFunc(GL.SRC_ALPHA,GL.ONE_MINUS_SRC_ALPHA);
    GL.drawElements(GL.LINES,MODEL.indices.length,
      glBuffers.idxType,0);S.drawCalls++;
    GL.disable(GL.BLEND);
    GL.uniform1f(GL.getUniformLocation(GLP,"uWire"),0);}
  GL.disableVertexAttribArray(aPos);
  GL.disableVertexAttribArray(aNor);
  GL.disableVertexAttribArray(aUv);
  drawOverlay(W,H,pose.world);
  return true}
function drawOverlay(W,H,world){
  var c2=$("cv"),x=c2.getContext("2d");
  x.clearRect(0,0,W,H);
  function projNode(i){
    var w=world[i];return project([w[12],w[13],w[14]],W,H)}
  /* trails from wrists/ankles */
  var trailMap={wristL:"handL",wristR:"handR",
    ankleL:"footL",ankleR:"footR"};
  if(S.showTrail&&S.playing){
    Object.keys(trailMap).forEach(function(k){
      var idx=MODEL.map[trailMap[k]];
      if(idx===undefined)return;
      var pt=projNode(idx);
      trail[k].push([pt[0],pt[1]]);
      if(trail[k].length>26)trail[k].shift();});}
  if(S.showTrail){
    x.lineWidth=2;
    Object.keys(trailMap).forEach(function(k,ki){
      x.strokeStyle=ki<2?"rgba(255,176,61,.6)":"rgba(53,224,212,.55)";
      x.beginPath();
      trail[k].forEach(function(pt,i){
        i?x.lineTo(pt[0],pt[1]):x.moveTo(pt[0],pt[1])});
      x.stroke();});}
  if(S.showSkeleton){
    var jointSet={};
    MODEL.jointNodes.forEach(function(n){jointSet[n]=1});
    x.lineWidth=1.6;x.strokeStyle="rgba(53,224,212,.75)";
    MODEL.jointNodes.forEach(function(i){
      var p=MODEL.nodes[i].parent;
      if(p===undefined||p<0||!jointSet[p])return;
      var a=projNode(p),b=projNode(i);
      x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(b[0],b[1]);x.stroke();});
    var coreSet={};
    Object.keys(MODEL.map).forEach(function(r){coreSet[MODEL.map[r]]=1});
    MODEL.jointNodes.forEach(function(i){
      var pt=projNode(i),core=coreSet[i];
      x.fillStyle=core?"#ffb03d":"rgba(160,210,255,.8)";
      x.shadowColor=x.fillStyle;x.shadowBlur=S.glow*12;
      x.beginPath();
      x.arc(pt[0],pt[1],core?4:2.2,0,Math.PI*2);x.fill();});
    x.shadowBlur=0;}
  /* gizmo */
  var dpr=window.devicePixelRatio||1;
  var gx=W-64*dpr,gy=118*dpr,gl2=34*dpr;
  [["#ff5d6c",[1,0,0]],["#3ddc84",[0,1,0]],["#2f9bff",[0,0,1]]]
  .forEach(function(ax){
    var cy=Math.cos(S.yaw),sy=Math.sin(S.yaw),
        cp=Math.cos(S.pitch),sp=Math.sin(S.pitch),v=ax[1];
    var px=v[0]*cy+v[2]*sy,z=-v[0]*sy+v[2]*cy,y2=v[1]*cp-z*sp;
    x.strokeStyle=ax[0];x.lineWidth=2;
    x.beginPath();x.moveTo(gx,gy);
    x.lineTo(gx+px*gl2,gy-y2*gl2);x.stroke();
    x.fillStyle=ax[0];x.beginPath();
    x.arc(gx+px*gl2,gy-y2*gl2,3.4,0,Math.PI*2);x.fill();});
}
window.__modelDraw=function(){
  try{return drawModel()}catch(e){
    if(!window.__modelDrawErr){window.__modelDrawErr=1;
      log("Lỗi render model: "+e.message,"e")}
    return false}};
window.__recordCanvas=function(){
  return MODEL&&GL?$("cvGL"):cv};
/* ---------- model loading / info ---------- */
function updateModelInfo(){
  var box=$("modelInfo");
  if(!MODEL){box.textContent="Chưa có model — viewport đang dùng hero skeleton.";return}
  var b=MODEL.bounds;
  var lines=[
    MODEL.name+" · "+MODEL.format+" · "+fmtMB(MODEL.byteLength),
    "Nguồn: "+MODEL_SOURCE,
    "Mesh: "+fmtInt(MODEL.vertexCount)+" đỉnh · "+
      fmtInt(MODEL.triCount)+" tam giác",
    "Kích thước: "+b.size[0].toFixed(2)+" × "+b.size[1].toFixed(2)+
      " × "+b.size[2].toFixed(2)+" m · chân chạm đất y="+
      b.min[1].toFixed(3),
    "Skin: "+MODEL.jointCount+" khớp · map Mixamo "+
      MODEL.mappedCount+"/21 · ngón tay "+MODEL.fingerCount,
    "Material: "+MODEL.materialCount+" · texture "+MODEL.textureCount+
      " · ảnh "+MODEL.imageCount+
      (MODEL.texture?" · baseColor "+MODEL.texture.mime+" "+
        fmtMB(MODEL.texture.bytes.length):" · không có baseColor"),
    texImage?"Texture decode: "+texImage.naturalWidth+"×"+
      texImage.naturalHeight+"px":"",
    "Animation có sẵn: "+(MODEL.animations.length?
      MODEL.animations.map(function(a){
        return a.name+" ("+a.duration.toFixed(2)+"s)"}).join(", "):
      "0 — dùng clip procedural retarget"),
    MODEL.extraBones.length?"Xương phụ: "+MODEL.extraBones.join(", "):"",
    "Weights: sai số tổng lớn nhất "+MODEL.weightMaxErr.toExponential(1)+
      " · đỉnh 0-weight "+MODEL.zeroWeightVerts
  ].filter(Boolean);
  box.textContent=lines.join("\n");
  $("sceneInfo").innerHTML=esc(MODEL.name)+" · "+MODEL.jointCount+
    " khớp · "+fmtInt(MODEL.triCount)+" tris<br>Map Mixamo "+
    MODEL.mappedCount+"/21 · "+MODEL.format+" "+fmtMB(MODEL.byteLength);
  $("jointBadge").textContent=MODEL.jointCount+" JOINTS · "+
    MODEL.mappedCount+"/21 MIXAMO";
  $("perfJoints").textContent=MODEL.jointCount;
  $("rigInfo").textContent="Rig "+MODEL.name+": "+MODEL.jointCount+
    " khớp, map "+MODEL.mappedCount+"/21 khớp lõi Mixamo, "+
    MODEL.fingerCount+" xương ngón tay"+
    (MODEL.extraBones.length?", xương phụ "+MODEL.extraBones.join(", "):"")+
    ". Mọi clip retarget trực tiếp lên rig này.";
}
function refreshAnimClips(){
  var box=$("clips");
  Array.prototype.slice.call(box.querySelectorAll("[data-anim]"))
    .forEach(function(b){b.remove()});
  if(!MODEL)return;
  MODEL.animations.slice(0,4).forEach(function(anim,i){
    var key="anim"+i;
    CLIP_LABEL[key]=(anim.name||("ANIM "+(i+1))).toUpperCase();
    var btn=document.createElement("button");
    btn.className="clip";btn.dataset.clip=key;btn.dataset.anim="1";
    btn.textContent="▶ "+(anim.name||("Animation "+(i+1)))+
      " ("+anim.duration.toFixed(1)+"s)";
    box.appendChild(btn);});
}
function setModel(model,source){
  MODEL=model;MODEL_SOURCE=source;
  var ok=setupGLBuffers();
  $("dlGlb").disabled=false;$("dlFbx").disabled=false;
  refreshAnimClips();
  if(isAnimClip(S.clip)&&!MODEL.animations[+S.clip.slice(4)]){
    S.clip="run";S.dur=6;$("scrub").max=6;
    document.querySelectorAll("#clips .clip").forEach(function(b){
      b.classList.toggle("on",b.dataset.clip==="run")});
    $("clipBadge").textContent="CLIP: RUN";}
  updateModelInfo();updateCode();
  log("Đã nạp "+MODEL.format+" "+MODEL.name+": "+
    fmtInt(MODEL.vertexCount)+" đỉnh, "+fmtInt(MODEL.triCount)+
    " tris, "+MODEL.jointCount+" khớp, map "+MODEL.mappedCount+"/21","i");
  blog("Import "+MODEL.format+" xong: "+MODEL.name+" ("+
    fmtMB(MODEL.byteLength)+")");
  if(!ok)log("WebGL không sẵn sàng — model đã nạp nhưng viewport giữ skeleton","w");
  return ok}
async function loadModelBuffer(buf,name,source){
  var lower=name.toLowerCase();
  var model;
  if(lower.endsWith(".fbx"))model=await MC.parseFBX(buf,name);
  else if(lower.endsWith(".gltf"))
    model=MC.parseGLTFText(new TextDecoder().decode(buf),name);
  else{
    var magic=new DataView(buf).getUint32(0,true);
    if(magic===0x46546C67)model=MC.parseGLB(buf,name);
    else if(lower.endsWith(".glb"))
      throw new Error("File .glb sai magic glTF");
    else model=await MC.parseFBX(buf,name);}
  return setModel(model,source)}
async function loadDefaultBoss1(runTestsAfter){
  $("modelInfo").textContent="Đang nạp mẫu chuẩn Boss1 Naraka ("+
    DEFAULT_MODEL_NAME+")…";
  try{
    var res=await fetch(DEFAULT_MODEL_URL);
    if(!res.ok)throw new Error("HTTP "+res.status);
    var buf=await res.arrayBuffer();
    await loadModelBuffer(buf,DEFAULT_MODEL_NAME,
      "mẫu chuẩn đóng gói sẵn (file bạn mới upload)");
    log("Mẫu chuẩn Boss1 sẵn sàng cho mọi tính năng + kiểm thử","i");
    if(runTestsAfter)setTimeout(runTests,800);
  }catch(e){
    $("modelInfo").textContent="Không nạp được mẫu Boss1: "+e.message+
      "\nHãy import file .glb/.fbx của bạn ở ô phía trên.";
    log("Không nạp được Boss1 mặc định: "+e.message,"e");
    blog("Boss1 mặc định lỗi: "+e.message);
  }}
$("modelFile").addEventListener("change",async function(){
  var f=this.files[0];this.value="";
  if(!f)return;
  log("Đang import "+f.name+" ("+fmtMB(f.size)+")…","i");
  try{
    var buf=await f.arrayBuffer();
    await loadModelBuffer(buf,f.name,"file bạn import");
    runTests();
  }catch(e){
    log("Import lỗi: "+e.message,"e");
    blog("Import "+f.name+" lỗi: "+e.message);
    $("exportStatus").textContent="Import lỗi: "+e.message;}
});
$("btnBoss1").addEventListener("click",function(){
  loadDefaultBoss1(true)});
["dragover","dragleave","drop"].forEach(function(ev){
  $("dropZone").addEventListener(ev,function(e){
    e.preventDefault();
    this.classList.toggle("drag",ev==="dragover");
    if(ev==="drop"&&e.dataTransfer.files.length){
      var f=e.dataTransfer.files[0];
      f.arrayBuffer().then(function(buf){
        return loadModelBuffer(buf,f.name,"kéo & thả")})
      .then(function(){runTests()})
      .catch(function(err){log("Import lỗi: "+err.message,"e")});}
  });
  $("viewportWrap").addEventListener(ev,function(e){
    if(ev!=="drop"&&!e.dataTransfer)return;
    e.preventDefault();
    if(ev==="drop"&&e.dataTransfer.files.length){
      var f=e.dataTransfer.files[0];
      f.arrayBuffer().then(function(buf){
        return loadModelBuffer(buf,f.name,"kéo & thả vào viewport")})
      .then(function(){runTests()})
      .catch(function(err){log("Import lỗi: "+err.message,"e")});}
  });});
/* clip duration follows imported animation */
$("clips").addEventListener("click",function(e){
  var b=e.target.closest("button");if(!b||!b.dataset.clip)return;
  var info=clipPoseFn(b.dataset.clip);
  S.dur=info.dur;$("scrub").max=info.dur;
  if(S.t>S.dur)S.t=0;
  syncTransport();});
/* ---------- export GLB / FBX ---------- */
function exportName(ext){
  var clip=isAnimClip(S.clip)?CLIP_LABEL[S.clip].toLowerCase()
    .replace(/[^a-z0-9]+/g,"_"):S.clip;
  return MODEL.name+"_"+clip+"."+ext}
async function doExport(kind){
  if(!MODEL){log("Chưa có model để export","w");return}
  var btn=$(kind==="glb"?"dlGlb":"dlFbx");
  btn.disabled=true;
  $("exportStatus").textContent="Đang bake clip "+
    (CLIP_LABEL[S.clip]||S.clip)+" và xuất "+kind.toUpperCase()+"…";
  await tick();
  try{
    var info=clipPoseFn(S.clip);
    var clipName=isAnimClip(S.clip)?info.label:S.clip;
    var out=kind==="glb"?
      MC.exportGLB(MODEL,info.fn,info.dur,30,clipName):
      MC.exportFBX(MODEL,info.fn,info.dur,30,clipName);
    var blob=new Blob([out.bytes],
      {type:kind==="glb"?"model/gltf-binary":"application/octet-stream"});
    download(exportName(kind),blob);
    $("exportStatus").textContent="Đã xuất "+exportName(kind)+" · "+
      fmtMB(out.bytes.length)+" · "+out.frames+" frame @30fps · "+
      out.channels+" kênh xương"+
      (out.curves?" · "+out.curves+" curve":"")+".";
    log("Export "+kind.toUpperCase()+" xong: "+fmtMB(out.bytes.length)+
      ", "+out.channels+" kênh animation","i");
  }catch(e){
    $("exportStatus").textContent="Export lỗi: "+e.message;
    log("Export "+kind.toUpperCase()+" lỗi: "+e.message,"e");
  }finally{btn.disabled=false}}
$("dlGlb").addEventListener("click",function(){doExport("glb")});
$("dlFbx").addEventListener("click",function(){doExport("fbx")});
/* code synthesis includes model */
var origProjectJSON=projectJSON,origDartCode=dartCode;
projectJSON=function(){
  var obj=JSON.parse(origProjectJSON());
  if(MODEL)obj.model={name:MODEL.name,format:MODEL.format,
    bytes:MODEL.byteLength,vertices:MODEL.vertexCount,
    triangles:MODEL.triCount,joints:MODEL.jointCount,
    mixamoMapped:MODEL.mappedCount+"/21",
    animations:MODEL.animations.map(function(a){return a.name}),
    export:["glb","fbx","bvh"]};
  return JSON.stringify(obj,null,2)};
dartCode=function(){
  return origDartCode()+(MODEL?
    "\n// Model: "+MODEL.name+"."+MODEL.format.toLowerCase()+
    " ("+MODEL.jointCount+" joints, Mixamo "+MODEL.mappedCount+"/21)":"")};
/* ---------- Boss1 standard test suite ---------- */
var testsRunning=false;
function renderTests(rows){
  $("testList").innerHTML=rows.map(function(r){
    return '<div class="testrow"><span class="st '+r.st+'">'+
      ({pass:"✓ PASS",fail:"✗ FAIL",info:"INFO",run:"…"}[r.st])+
      '</span><div><b>'+esc(r.name)+'</b><span class="dt">'+
      esc(r.detail)+'</span></div></div>'}).join("");
  var done=rows.filter(function(r){return r.st==="pass"||r.st==="fail"});
  var passed=rows.filter(function(r){return r.st==="pass"}).length;
  $("testSummary").textContent=done.length?
    passed+"/"+done.length+" PASS":"ĐANG CHẠY";
  $("testProg").style.width=
    (rows.length?done.length/rows.length*100:0)+"%";}
async function runTests(){
  if(testsRunning)return;
  if(!MODEL){
    renderTests([{st:"fail",name:"Model chuẩn",
      detail:"Chưa nạp được model — import .glb/.fbx hoặc bấm Dùng mẫu chuẩn Boss1"}]);
    return}
  testsRunning=true;$("btnRunTests").disabled=true;
  var rows=[];
  function add(st,name,detail){
    rows.push({st:st,name:name,detail:detail});renderTests(rows)}
  async function step(name,fn){
    var row={st:"run",name:name,detail:"đang đo…"};
    rows.push(row);renderTests(rows);await tick();
    try{
      var r=fn();
      if(r&&r.then)r=await r;
      row.st=r.st||"pass";row.detail=r.detail;
    }catch(e){row.st="fail";row.detail="Lỗi: "+e.message}
    renderTests(rows);await tick();}
  var m=MODEL,b=m.bounds;
  await step("1 · Import "+m.format+" — mẫu chuẩn",function(){
    return {st:m.vertexCount>0&&m.triCount>0?"pass":"fail",
      detail:m.name+" · "+fmtMB(m.byteLength)+" · nguồn: "+MODEL_SOURCE}});
  await step("2 · Mesh & kích thước",function(){
    return {st:b.size[1]>0.3&&Math.abs(b.min[1])<0.05?"pass":"fail",
      detail:fmtInt(m.vertexCount)+" đỉnh · "+fmtInt(m.triCount)+
        " tris · "+b.size.map(function(v){return v.toFixed(2)}).join("×")+
        " m · minY="+b.min[1].toFixed(3)+" (chạm đất)"}});
  await step("3 · Skin & weights",function(){
    return {st:m.jointCount>0&&m.weightMaxErr<0.01&&
        m.zeroWeightVerts===0&&m.nanVerts===0?"pass":"fail",
      detail:m.jointCount+" khớp · sai số tổng weights "+
        m.weightMaxErr.toExponential(1)+" · 0-weight "+
        m.zeroWeightVerts+" · NaN "+m.nanVerts}});
  await step("4 · Map xương Mixamo 21 khớp lõi",function(){
    var missing=MC.CORE.filter(function(r){
      return m.map[r[0]]===undefined}).map(function(r){return r[0]});
    return {st:m.mappedCount>=19?"pass":"fail",
      detail:m.mappedCount+"/21 khớp"+(missing.length?
        " · thiếu: "+missing.join(", "):" · đủ Hips→Head, 2 tay, 2 chân")}});
  await step("5 · Ngón tay & xương phụ",function(){
    return {st:"info",
      detail:m.fingerCount+" xương ngón tay"+
        (m.extraBones.length?" · phụ: "+m.extraBones.join(", "):
          " · không có xương váy/tóc/đuôi")}});
  await step("6 · Material & texture (giữ màu gốc)",function(){
    return {st:m.materialCount>0?"pass":"fail",
      detail:m.materialCount+" material · "+m.textureCount+" texture · "+
        m.imageCount+" ảnh"+(m.texture?
          " · baseColor "+m.texture.mime+" "+fmtMB(m.texture.bytes.length)+
          (texImage?" · decode "+texImage.naturalWidth+"×"+
            texImage.naturalHeight+"px":" · đang decode…"):
          " · không có baseColor texture")}});
  var clipNames=["idle","walk","run","jump","combat","dance","mocap",
    "kick","sneak","hit","victory","tpose"];
  for(var ci=0;ci<clipNames.length;ci++){
    (function(clip){
      /* sequential via await below */
    })(clipNames[ci]);
    await step("7."+(ci+1)+" · Retarget clip "+
      (CLIP_LABEL[clipNames[ci]]||clipNames[ci]),(function(clip){
      return function(){
        var info=clipPoseFn(clip);
        var an=MC.analyzeClip(m,info.fn,info.dur);
        var hand=Math.max(an.ranges.handL||0,an.ranges.handR||0);
        var foot=Math.max(an.ranges.footL||0,an.ranges.footR||0);
        var ok=an.nan===0&&an.minY>-0.06;
        if(clip==="tpose"){
          var pose=info.fn(0.5,false);
          var handY=pose.world[m.map.handL][13];
          var shY=pose.world[m.map.shoulderL][13];
          ok=ok&&handY>shY-0.12;
          return {st:ok?"pass":"fail",
            detail:"tay ngang vai: handY="+handY.toFixed(2)+
              " shoulderY="+shY.toFixed(2)+" · minY="+an.minY.toFixed(3)}}
        if(clip==="idle")ok=ok&&hand>0.02;
        else ok=ok&&(hand>0.2||foot>0.2);
        return {st:ok?"pass":"fail",
          detail:"biên độ tay "+hand.toFixed(2)+" m · chân "+
            foot.toFixed(2)+" m · minY "+an.minY.toFixed(3)+
            " · maxY "+an.maxY.toFixed(2)+" · NaN "+an.nan}};
    })(clipNames[ci]));}
  await step("8 · Timeline & transport",function(){
    return {st:S.dur>0&&$("scrub").max>=S.dur?"pass":"fail",
      detail:"clip "+(CLIP_LABEL[S.clip]||S.clip)+" · "+S.dur.toFixed(2)+
        "s @30fps · "+Math.round(S.dur*30)+" frame · loop "+
        (S.loop?"bật":"tắt")+" · tốc độ "+S.speed.toFixed(2)+"×"}});
  var exportClip=isAnimClip(S.clip)?S.clip:"run";
  var exportInfo=clipPoseFn(exportClip);
  var glbBytes=null,fbxModel=null;
  await step("9 · Export GLB → import lại đối chiếu",function(){
    var out=MC.exportGLB(m,exportInfo.fn,exportInfo.dur,30,
      isAnimClip(exportClip)?exportInfo.label:exportClip);
    glbBytes=out.bytes;
    var back=MC.parseGLB(out.bytes.buffer.slice(
      out.bytes.byteOffset,out.bytes.byteOffset+out.bytes.byteLength),
      "roundtrip.glb");
    var anim=back.animations[back.animations.length-1];
    var ok=back.vertexCount===m.vertexCount&&
      back.triCount===m.triCount&&back.jointCount===m.jointCount&&
      anim&&Math.abs(anim.duration-exportInfo.dur)<0.05;
    return {st:ok?"pass":"fail",
      detail:fmtMB(out.bytes.length)+" · "+out.channels+" kênh xương · "+
        out.frames+" frame · import lại: "+fmtInt(back.vertexCount)+
        " đỉnh, "+back.jointCount+" khớp, anim "+
        (anim?anim.name+" "+anim.duration.toFixed(2)+"s":"thiếu")}});
  await step("10 · Export FBX → import lại đối chiếu",async function(){
    var out=MC.exportFBX(m,exportInfo.fn,exportInfo.dur,30,
      isAnimClip(exportClip)?exportInfo.label:exportClip);
    fbxModel=await MC.parseFBX(out.bytes.buffer.slice(
      out.bytes.byteOffset,out.bytes.byteOffset+out.bytes.byteLength),
      "roundtrip.fbx");
    var bb=fbxModel.bounds;
    var sizeErr=Math.max(
      Math.abs(bb.size[0]-b.size[0]),Math.abs(bb.size[1]-b.size[1]),
      Math.abs(bb.size[2]-b.size[2]));
    var jointErr=0;
    Object.keys(m.map).forEach(function(r){
      if(fbxModel.map[r]===undefined)return;
      var A=m.restWorld[m.map[r]],B=fbxModel.restWorld[fbxModel.map[r]];
      jointErr=Math.max(jointErr,
        Math.hypot(A[12]-B[12],A[13]-B[13],A[14]-B[14]));});
    var anim=fbxModel.animations[0];
    var ok=fbxModel.triCount===m.triCount&&
      fbxModel.jointCount===m.jointCount&&
      fbxModel.mappedCount===m.mappedCount&&sizeErr<0.01&&
      jointErr<0.01&&anim;
    return {st:ok?"pass":"fail",
      detail:fmtMB(out.bytes.length)+" FBX 7.4 · "+out.curves+
        " curve · import lại: "+fmtInt(fbxModel.vertexCount)+" đỉnh, "+
        fbxModel.jointCount+" khớp, map "+fbxModel.mappedCount+
        "/21 · lệch kích thước "+(sizeErr*1000).toFixed(1)+
        "mm · lệch khớp "+(jointErr*1000).toFixed(1)+"mm · anim "+
        (anim?anim.name+" "+anim.duration.toFixed(2)+"s":"thiếu")}});
  await step("11 · Import FBX → export GLB (chuỗi chuyển đổi)",function(){
    if(!fbxModel)throw new Error("chưa có model FBX từ bước 10");
    var anim=fbxModel.animations[0];
    var fn=function(t,need){
      return MC.poseFromAnimation(fbxModel,anim,t,need)};
    var out=MC.exportGLB(fbxModel,fn,anim.duration,30,anim.name);
    var back=MC.parseGLB(out.bytes.buffer.slice(
      out.bytes.byteOffset,out.bytes.byteOffset+out.bytes.byteLength),
      "fbx_to_glb.glb");
    var ok=back.triCount===fbxModel.triCount&&
      back.jointCount===fbxModel.jointCount&&back.animations.length>0;
    return {st:ok?"pass":"fail",
      detail:fmtMB(out.bytes.length)+" · "+fmtInt(back.vertexCount)+
        " đỉnh · "+back.jointCount+" khớp · texture "+
        (back.texture?"có":"không")+" · anim "+
        back.animations.length}});
  await step("12 · Export BVH motion",function(){
    var text=makeBVH();
    var frames=(text.match(/Frames: (\d+)/)||[])[1];
    var rows=text.split("\n").filter(function(l){
      return /^-?[\d.]/.test(l)}).length;
    return {st:+frames>=60&&rows>=+frames?"pass":"fail",
      detail:frames+" frame @30fps · "+rows+" dòng motion · "+
        Math.round(text.length/102.4)/10+" KB"}});
  await step("13 · Video mocap & quay video",function(){
    var cam=!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia);
    var rec=typeof MediaRecorder!=="undefined";
    return {st:"info",
      detail:"webcam "+(cam?"có":"không")+" · MediaRecorder "+
        (rec?"có":"không")+" · tải video ở panel AI MoCap để phân tích thật"}});
  await step("14 · Nền tảng & code sinh tự động",function(){
    var dart=dartCode(),json=projectJSON();
    return {st:dart.length>100&&json.length>100?"pass":"fail",
      detail:S.platform+" / "+S.target+" · Dart "+dart.length+
        " ký tự · JSON "+json.length+" ký tự · skin "+S.skin+
        " · template "+S.template}});
  await step("15 · Viewport WebGL render thật",function(){
    return {st:GL&&glBuffers?"pass":"fail",
      detail:GL?("canvas "+$("cvGL").width+"×"+$("cvGL").height+
        " · draw calls "+S.drawCalls+" · "+Math.round(S.fps)+" FPS · "+
        "texture "+(texReady?"đã lên GPU":"chưa/không có")):
        "WebGL không sẵn sàng trên máy này"}});

  /* ---- tính năng mới cập nhật: kiểm lại toàn bộ ---- */
  await step("16 · Chân đứng tự nhiên (không dạng thừa, không dính liền)",function(){
    var la=MC.legAlign(m),rd=180/Math.PI;
    var pose=MC.computePose(m,{legL:0,legR:0,kneeL:.08,kneeR:.08,
      armOut:.16,lean:.02,elbL:.3,elbR:.3},false);
    function jp(role){var w=pose.world[m.map[role]];
      return [w[12],w[13],w[14]]}
    function outAng(a,b,side){
      return Math.atan2(side*(b[0]-a[0]),-(b[1]-a[1]))*rd}
    var thL=outAng(jp("upLegL"),jp("legL"),la.L.side),
        thR=outAng(jp("upLegR"),jp("legR"),la.R.side),
        shL=outAng(jp("legL"),jp("footL"),la.L.side),
        shR=outAng(jp("legR"),jp("footR"),la.R.side);
    var footDist=Math.abs(jp("footL")[0]-jp("footR")[0]);
    var hipDist=Math.abs(jp("upLegL")[0]-jp("upLegR")[0]);
    var toeL=Math.atan2(la.L.side*(jp("toeL")[0]-jp("footL")[0]),
      jp("toeL")[2]-jp("footL")[2])*rd;
    var clear=MC.legClearance(m,pose.world);
    var stanceDeg=(la.L.stanceOut||0)*rd;
    /* stance tự nhiên: đùi còn ~7° (bù nửa phần dạng thừa 14°),
       chân cách nhau rộng hơn hông rõ rệt và mesh 2 chân có hở
       thật — căn về 0°/0,22 m từng làm chân dính liền */
    var ok=thL>2&&thL<10&&thR>2&&thR<10&&
      Math.abs(thL-stanceDeg)<2&&Math.abs(shL-stanceDeg)<2.5&&
      footDist>hipDist+0.05&&clear.innerGap>0&&
      clear.minDist>0.01&&Math.abs(toeL)<12;
    return {st:ok?"pass":"fail",
      detail:"bind đùi dạng "+(la.L.thighOut*rd).toFixed(1)+
        "°/cẳng "+(la.L.shinOut*rd).toFixed(1)+
        "° → stance tự nhiên đùi "+
        thL.toFixed(1)+"/"+thR.toFixed(1)+"° · cẳng "+
        shL.toFixed(1)+"/"+shR.toFixed(1)+"° · khoảng cách chân "+
        footDist.toFixed(3)+" m (hông "+hipDist.toFixed(3)+
        " m) · hở mesh 2 chân "+(clear.innerGap*100).toFixed(1)+
        " cm, gần nhất "+(clear.minDist*100).toFixed(1)+
        " cm · mũi chân "+toeL.toFixed(1)+"°"}});
  await step("17 · Rig & Animation Lab: IK/blend/limits/foot-IK",function(){
    var lab=window.__v2lab;
    if(!lab)throw new Error("không tìm thấy module Rig Lab");
    var L=lab.LAB,saved={};
    Object.keys(L).forEach(function(k){saved[k]=L[k]});
    try{
      var base={legL:.4,legR:-.4,kneeL:.2,kneeR:.9,armL:0,armR:0,
        elbL:.3,elbR:.3,armOut:.2,armOutL:.2,armOutR:.2,
        legOutL:9,legOutR:0,bob:0,rootY:0,lean:.05,twist:0};
      L.ikTarget="punch";L.ikBlend=.75;L.blendMode="off";
      L.layer="off";L.footIk="off";L.secondary=0;L.armClear=0;
      L.breath=false;L.rootMode="inplace";L.limits=true;
      var p1=lab.apply(JSON.parse(JSON.stringify(base)),"idle",0.5);
      var ikOk=p1.armL>0.8&&p1.elbL<0.6;
      var limitOk=p1.legOutL<=1.75;
      L.ikTarget="off";L.blendMode="tree";L.blendW=.75;
      var p2=lab.apply(JSON.parse(JSON.stringify(base)),"idle",0.5);
      var blendOk=isFinite(p2.legL)&&Math.abs(p2.legL)>0.05;
      L.blendMode="off";L.footIk="plant";
      var p3=lab.apply(JSON.parse(JSON.stringify(base)),"walk",0.5);
      var footOk=isFinite(p3.kneeL)&&isFinite(p3.kneeR);
      var rig=lab.analyzeRig(m);
      return {st:ikOk&&limitOk&&blendOk&&footOk&&
          rig.data.mapped>=19?"pass":"fail",
        detail:"IK punch armL "+p1.armL.toFixed(2)+" rad · khuỷu "+
          p1.elbL.toFixed(2)+" · limits legOut 9→"+
          p1.legOutL.toFixed(2)+" · blend tree legL "+
          p2.legL.toFixed(2)+" · foot-IK knee "+
          p3.kneeL.toFixed(2)+"/"+p3.kneeR.toFixed(2)+
          " · phân tích rig map "+rig.data.mapped+"/21, cảnh báo "+
          rig.warnings.length};
    }finally{
      Object.keys(saved).forEach(function(k){L[k]=saved[k]})}});
  await step("18 · MoCap QA: self-test + tự sửa đo trước/sau",function(){
    var lab=window.__v2lab,mocap=window.__mocap;
    if(!lab||!mocap)throw new Error("thiếu module MoCap QA");
    var rowsQ=lab.qaSelfTest()||[];
    var passQ=rowsQ.filter(function(r){return r.st==="pass"}).length;
    var sample=mocap.sampleMartialTrack();
    var before=lab.qaMetrics(sample);
    var fixed=lab.qaFix(sample,"balanced","auto");
    var after=lab.qaMetrics(fixed);
    var ok=rowsQ.length>=8&&passQ===rowsQ.length&&
      after.jitterDeg<=before.jitterDeg+0.01&&
      after.seamDeg<=before.seamDeg+0.01;
    return {st:ok?"pass":"fail",
      detail:"self-test "+passQ+"/"+rowsQ.length+" PASS · mẫu võ thuật "+
        sample.frames.length+" frame · jitter "+
        before.jitterDeg.toFixed(2)+"→"+after.jitterDeg.toFixed(2)+
        "°/f² · spike "+before.spikes+"→"+after.spikes+
        " · xuyên sàn "+before.penFrames+"→"+after.penFrames+
        " · seam "+before.seamDeg.toFixed(1)+"→"+
        after.seamDeg.toFixed(1)+"° · điểm "+before.score+"→"+
        after.score+"/100"}});
  await step("19 · Smart Size Optimizer GLB/FBX giảm dung lượng",async function(){
    var opt=window.__v2opt;
    if(!opt)throw new Error("không tìm thấy module Optimizer");
    var info=clipPoseFn("run");
    var out=await opt.buildOptimizedGLB(m,info.fn,info.dur,"run",
      {fps:15,texMax:256,keyTol:0.04,jpegQ:0.65,quantize:true,
       weld:true,dropAnim:true},opt.recompressBrowser);
    var back=MC.parseGLB(out.bytes.buffer.slice(
      out.bytes.byteOffset,out.bytes.byteOffset+out.bytes.byteLength),
      "optimized_test.glb");
    var fbxOut=MC.exportFBX(m,info.fn,info.dur,15,"run");
    var comp=await opt.compressFBX(fbxOut.bytes,
      {keyTol:0.04,zlib:true});
    var fbxBack=await MC.parseFBX(comp.bytes.buffer.slice(
      comp.bytes.byteOffset,comp.bytes.byteOffset+comp.bytes.byteLength),
      "optimized_test.fbx");
    var ok=out.bytes.length<m.byteLength&&
      back.triCount===m.triCount&&back.jointCount===m.jointCount&&
      back.animations.length>0&&comp.bytes.length<fbxOut.bytes.length&&
      fbxBack.jointCount===m.jointCount;
    return {st:ok?"pass":"fail",
      detail:"GLB "+fmtMB(m.byteLength)+"→"+fmtMB(out.bytes.length)+
        " (giảm "+Math.round((1-out.bytes.length/m.byteLength)*100)+
        "%) · key "+out.stats.keysBefore+"→"+out.stats.keysAfter+
        " · import lại "+fmtInt(back.triCount)+" tris/"+
        back.jointCount+" khớp · FBX "+fmtMB(fbxOut.bytes.length)+
        "→"+fmtMB(comp.bytes.length)+" zlib · import lại "+
        fbxBack.jointCount+" khớp, map "+fbxBack.mappedCount+"/21"}});
  await step("20 · CMU Library: đo clip + phase-lock chống trượt",function(){
    var gh=window.__v2github;
    if(!gh)throw new Error("không tìm thấy module CMU");
    var cat=gh.catalog();
    function entryOf(mv){return cat.filter(function(e){
      return e.movement===mv})[0]}
    var parts=[],ok=cat.length>=12;
    ["walk","sneak","run"].forEach(function(mv){
      var e=entryOf(mv),met=e?gh.measureEntry(e):null;
      if(!met){ok=false;parts.push(mv+" chưa đo");return}
      parts.push(mv+" skate dư "+met.skateResidualCm.toFixed(1)+
        " cm/s (chuẩn CMU ≤2)")});
    var walk=entryOf("walk");
    var locked=walk?gh.phaseLockEntry(walk):null;
    if(locked)parts.push("phase-lock walk "+
      locked.before.skateResidualCm.toFixed(1)+"→"+
      locked.after.skateResidualCm.toFixed(1)+" cm/s");
    else ok=false;
    var bvh=gh.parseBVH(
      "HIERARCHY\nROOT Hips\n{\n OFFSET 0 0 0\n CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation\n JOINT Spine\n {\n  OFFSET 0 10 0\n  CHANNELS 3 Zrotation Xrotation Yrotation\n  End Site\n  {\n   OFFSET 0 10 0\n  }\n }\n}\nMOTION\nFrames: 2\nFrame Time: 0.016667\n0 100 0 0 0 0 0 0 0\n0 101 0 0 0 0 0 0 0\n",
      "probe.bvh");
    if(!bvh||!bvh.joints||!bvh.joints.length)ok=false;
    else parts.push("BVH probe "+bvh.joints.length+" joint/"+
      bvh.entry.frames+" frame");
    return {st:ok?"pass":"fail",
      detail:cat.length+" mục catalog · "+parts.join(" · ")}});
  await step("21 · Flutter 3D Controller + Video MoCap HQ manifest",function(){
    var gh=window.__v2github;
    if(!gh)throw new Error("không tìm thấy module Flutter/HQ");
    var anims=gh.availableAnimations();
    var code=gh.flutterCode();
    var man=gh.hqManifest();
    var ok=anims.length>=11&&
      code.indexOf("getAvailableAnimations")>=0&&
      code.indexOf("playAnimation")>=0&&
      man.schema==="v2fun.hq-mocap-job.v1"&&
      man.runtime.hqPass.indexOf("GPU")>=0;
    return {st:ok?"pass":"fail",
      detail:anims.length+" animation khả dụng · Dart "+
        code.length+" ký tự có getAvailableAnimations/playAnimation"+
        " · manifest HQ "+man.schema+" · GVHMR/WiLoR: "+
        man.runtime.hqPass+" (không chạy trong trang)"}});
  await step("22 · Panel phân tích nhược điểm đo thật",function(){
    var wk=window.__weakness;
    if(!wk)throw new Error("không tìm thấy panel nhược điểm");
    var rep=wk.analyze(false);
    var ok=rep&&rep.items.length>=10&&rep.clips.length>=12&&
      rep.joints.length>=6&&rep.legAfter.thighDeg>2&&
      rep.legAfter.thighDeg<10&&rep.legClearMin>0.01&&
      rep.crossFrames===0;
    return {st:ok?"pass":"fail",
      detail:rep?rep.items.length+" nhược điểm liệt kê · "+
        rep.clips.length+" clip đo · "+rep.joints.length+
        " nhóm khớp kiểm · đùi sau sửa "+
        rep.legAfter.thighDeg.toFixed(1)+"° · hở chân nhỏ nhất "+
        (rep.legClearMin*100).toFixed(1)+" cm · chéo chân "+
        rep.crossFrames+" frame · chưa sửa "+
        rep.items.filter(function(i){
          return i.status==="CHƯA SỬA"||i.status==="CHƯA ĐẠT"}).length+
        " mục (ghi rõ trong panel)":"chưa có báo cáo"}});

  await step("23 · Pipeline GitHub + preset Mixamo/v2fun",async function(){
    var pipe=window.__pipeline;
    if(!pipe)throw new Error("không tìm thấy panel pipeline");
    var mix=await pipe.checkPreset("mixamo");
    var v2=await pipe.checkPreset("v2fun");
    var mixPass=mix.filter(function(r){return r.ok}).length;
    var v2Pass=v2.filter(function(r){return r.ok}).length;
    return {st:(mixPass===mix.length&&v2Pass===v2.length)?
      "pass":"fail",
      detail:"3 đường Live/HQ GPU/Two-view · Mixamo "+
        mixPass+"/"+mix.length+" tương thích (mixamorig:*, T-pose, "+
        "FBX 7400) · v2fun "+v2Pass+"/"+v2.length+
        " (Neck, skeleton=Hips, roots, BVH 24fps) · đo trên file "+
        "xuất ra + import lại"}});

  await step("24 · Universal Auto-Rigger 9 phase + template đa tỉ lệ",function(){
    var uni=window.__universal;
    if(!uni)throw new Error("không tìm thấy Universal Auto-Rigger");
    var st=uni.selfTest();
    var audit=uni.audit();
    return {st:st.ok&&audit.phases===9&&audit.gated?"pass":"fail",
      detail:"9 phase khóa tuần tự · synthetic cao/béo/chibi/4 chân: "+
        st.detail+" · trạng thái hiện tại "+audit.passed+
        "/9 đạt, phase mở tiếp theo "+audit.nextOpen}});

  var passed=rows.filter(function(r){return r.st==="pass"}).length;
  var total=rows.filter(function(r){
    return r.st==="pass"||r.st==="fail"}).length;
  log("Kiểm thử chuẩn "+m.name+": "+passed+"/"+total+" PASS",
    passed===total?"i":"w");
  blog("Test suite: "+passed+"/"+total+" PASS trên "+m.name);
  testsRunning=false;$("btnRunTests").disabled=false;
}
$("btnRunTests").addEventListener("click",runTests);
/* hooks for Rig Lab / optimizer / MoCap QA script */
window.__v2model={
  get:function(){return MODEL},
  set:function(model,source){return setModel(model,source||"Universal Auto-Rigger")},
  loadBuffer:loadModelBuffer,
  source:function(){return MODEL_SOURCE},
  clipPoseFn:clipPoseFn,
  fmtMB:fmtMB,fmtInt:fmtInt,esc:esc,
  setExportStatus:function(msg){$("exportStatus").textContent=msg}
};
/* ---------- boot ---------- */
resize();
loadDefaultBoss1(true);
})();
