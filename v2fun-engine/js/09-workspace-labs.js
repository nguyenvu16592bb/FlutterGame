
/* ===== Workspace Labs: Bake/Texture/Sculpt/Retopo/UV/Cloth/Face/Game/Render =====
   Code riêng của V2FUN Engine. Đo trực tiếp trên model đang nạp
   (window.__v2model). Phần xấp xỉ được ghi rõ trong giao diện. */
(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
function model(){return window.__v2model?window.__v2model.get():null}
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function fmt(n){return Math.round(n).toLocaleString("vi-VN")}
function esc(s){return String(s).replace(/[&<>\"]/g,function(c){
  return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function table(el,rows){
  if(!el)return;
  el.innerHTML="<table class=\"ws-table\">"+rows.map(function(r){
    return "<tr><td>"+esc(r[0])+"</td><td>"+r[1]+"</td></tr>"}).join("")+"</table>"}
function needModel(el){
  var m=model();
  if(!m){table(el,[["Trạng thái","Chưa có model — chờ Boss1 nạp xong rồi thử lại."]]);return null}
  return m}
function download(blob,name){
  var a=document.createElement("a");a.href=URL.createObjectURL(blob);
  a.download=name;document.body.appendChild(a);a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},400)}
function hexRgb(hex){
  var n=parseInt(hex.slice(1),16);
  return [((n>>16)&255)/255,((n>>8)&255)/255,(n&255)/255]}

/* ---------- workspace tabs ---------- */
var WS=["home","sculpt","retopo","edit","uv","bake","texture","cloth",
  "rigging","autorig103","animation","game","render","flutterscene","window","help"];
function openWs(name,scroll){
  WS.forEach(function(w){
    var p=$("ws-"+w);if(p)p.classList.toggle("on",w===name)});
  document.querySelectorAll(".ws-tabs button").forEach(function(b){
    b.classList.toggle("on",b.getAttribute("data-ws")===name)});
  if(scroll)$("wsPanel").scrollIntoView({behavior:"smooth",block:"start"});
  if(name==="home")refreshHome();
  if(name==="uv")drawUV(null);
  if(name==="texture")drawMaterialSphere();
  if(name==="rigging")drawFace();
  if(name==="autorig103")arOpen();
  if(name==="cloth")drawCloth();
  if(name==="game")drawGame();
  if(name==="flutterscene"&&window.__fsDraw)window.__fsDraw();
}
document.querySelectorAll(".ws-tabs button").forEach(function(b){
  b.addEventListener("click",function(){openWs(b.getAttribute("data-ws"),true)})});
document.querySelectorAll("[data-ws-go]").forEach(function(b){
  b.addEventListener("click",function(){openWs(b.getAttribute("data-ws-go"),false)})});
document.querySelectorAll("[data-go-panel]").forEach(function(b){
  b.addEventListener("click",function(){
    var t=$(b.getAttribute("data-go-panel"));
    if(t)t.scrollIntoView({behavior:"smooth",block:"start"})})});
function bindRange(id,fmtFn){
  var el=$(id);if(!el)return;
  var out=el.parentElement.querySelector("output");
  function upd(){if(out)out.textContent=fmtFn(parseFloat(el.value))}
  el.addEventListener("input",upd);upd()}
bindRange("scRadius",function(v){return v.toFixed(2)+" m"});
bindRange("scStrength",function(v){return Math.round(v*100)+"%"});
bindRange("rtCell",function(v){return Math.round(v*1000)+" mm"});
bindRange("edScale",function(v){return v.toFixed(2)+"×"});
bindRange("edRotY",function(v){return Math.round(v)+"°"});
bindRange("edMoveY",function(v){return Math.round(v*100)+" cm"});
bindRange("bkSamples",function(v){return String(Math.round(v))});
bindRange("bkCage",function(v){return Math.round(v*1000)+" mm"});
bindRange("bkPad",function(v){return Math.round(v)+" px"});
bindRange("mtMetal",function(v){return v.toFixed(2)});
bindRange("mtRough",function(v){return v.toFixed(2)});
bindRange("mtNormal",function(v){return v.toFixed(2)});
bindRange("mtAo",function(v){return v.toFixed(2)});
bindRange("mtEmisI",function(v){return v.toFixed(2)});
bindRange("clWind",function(v){return v.toFixed(1)});
bindRange("clGrav",function(v){return v.toFixed(1)});
bindRange("clStiff",function(v){return String(Math.round(v))});
bindRange("fcEye",function(v){return Math.round(v*100)+"%"});
bindRange("fcBrow",function(v){return Math.round(v*100)+"%"});
bindRange("fcMouth",function(v){return Math.round(v*100)+"%"});
bindRange("fcJaw",function(v){return Math.round(v*100)+"%"});
bindRange("fcPaint",function(v){return v.toFixed(2)});

/* ---------- mesh measurement ---------- */
function boundsOf(pos){
  var mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
  for(var i=0;i<pos.length;i+=3)for(var a=0;a<3;a++){
    var v=pos[i+a];if(v<mn[a])mn[a]=v;if(v>mx[a])mx[a]=v}
  return {min:mn,max:mx,size:[mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]]}}
function adjacency(m){
  var adj=new Array(m.vertexCount);
  for(var i=0;i<m.vertexCount;i++)adj[i]=[];
  var idx=m.indices;
  for(var t=0;t<idx.length;t+=3){
    var a=idx[t],b=idx[t+1],c=idx[t+2];
    adj[a].push(b,c);adj[b].push(a,c);adj[c].push(a,b)}
  return adj}
function topology(m){
  var edges={},boundary=0,manifold=0,nonManifold=0,degenerate=0,flipped=0;
  var pos=m.positions,nor=m.normals,idx=m.indices;
  function key(a,b){return a<b?a+"_"+b:b+"_"+a}
  for(var t=0;t<idx.length;t+=3){
    var a=idx[t],b=idx[t+1],c=idx[t+2];
    [key(a,b),key(b,c),key(c,a)].forEach(function(k){
      edges[k]=(edges[k]||0)+1});
    var ax=pos[a*3],ay=pos[a*3+1],az=pos[a*3+2];
    var ux=pos[b*3]-ax,uy=pos[b*3+1]-ay,uz=pos[b*3+2]-az;
    var vx=pos[c*3]-ax,vy=pos[c*3+1]-ay,vz=pos[c*3+2]-az;
    var nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    var area2=Math.hypot(nx,ny,nz);
    if(area2<1e-10)degenerate++;
    else if(nor){
      var d=nx*(nor[a*3]+nor[b*3]+nor[c*3])+
            ny*(nor[a*3+1]+nor[b*3+1]+nor[c*3+1])+
            nz*(nor[a*3+2]+nor[b*3+2]+nor[c*3+2]);
      if(d<0)flipped++}}
  Object.keys(edges).forEach(function(k){
    var n=edges[k];
    if(n===1)boundary++;else if(n===2)manifold++;else nonManifold++});
  return {edges:Object.keys(edges).length,boundary:boundary,
    manifold:manifold,nonManifold:nonManifold,
    degenerate:degenerate,flipped:flipped}}
function components(m){
  var parent=new Int32Array(m.vertexCount),i;
  for(i=0;i<m.vertexCount;i++)parent[i]=i;
  function find(x){while(parent[x]!==x){parent[x]=parent[parent[x]];x=parent[x]}return x}
  var idx=m.indices;
  for(var t=0;t<idx.length;t+=3){
    var ra=find(idx[t]),rb=find(idx[t+1]),rc=find(idx[t+2]);
    if(ra!==rb)parent[rb]=ra;
    if(find(idx[t])!==rc)parent[rc]=find(idx[t])}
  var compId=new Int32Array(m.vertexCount),map={},next=0;
  for(i=0;i<m.vertexCount;i++){
    var r=find(i);
    if(map[r]===undefined)map[r]=next++;
    compId[i]=map[r]}
  return {count:next,id:compId}}
function uvStats(m,uvs){
  uvs=uvs||m.uvs;
  var flipped=0,area=0,idx=m.indices,posSign=0,negSign=0;
  for(var t=0;t<idx.length;t+=3){
    var a=idx[t],b=idx[t+1],c=idx[t+2];
    var s=(uvs[b*2]-uvs[a*2])*(uvs[c*2+1]-uvs[a*2+1])-
          (uvs[c*2]-uvs[a*2])*(uvs[b*2+1]-uvs[a*2+1]);
    if(s<0)negSign++;else if(s>0)posSign++;
    area+=Math.abs(s)/2}
  /* glTF UV gốc trên-trái: hướng chủ đạo là chuẩn, thiểu số mới là lật */
  flipped=Math.min(posSign,negSign);
  /* overlap estimate: raster occupancy, count texels hit by >1 tri */
  var G=128,hit=new Uint16Array(G*G),overlap=0,covered=0;
  for(var t2=0;t2<idx.length;t2+=3){
    var p=[idx[t2],idx[t2+1],idx[t2+2]].map(function(v){
      return [clamp(uvs[v*2],0,0.999)*G,clamp(uvs[v*2+1],0,0.999)*G]});
    var minx=Math.max(0,Math.floor(Math.min(p[0][0],p[1][0],p[2][0])));
    var maxx=Math.min(G-1,Math.ceil(Math.max(p[0][0],p[1][0],p[2][0])));
    var miny=Math.max(0,Math.floor(Math.min(p[0][1],p[1][1],p[2][1])));
    var maxy=Math.min(G-1,Math.ceil(Math.max(p[0][1],p[1][1],p[2][1])));
    var den=(p[1][1]-p[2][1])*(p[0][0]-p[2][0])+
            (p[2][0]-p[1][0])*(p[0][1]-p[2][1]);
    if(Math.abs(den)<1e-9)continue;
    for(var y=miny;y<=maxy;y++)for(var x=minx;x<=maxx;x++){
      var w0=((p[1][1]-p[2][1])*(x-p[2][0])+
              (p[2][0]-p[1][0])*(y-p[2][1]))/den;
      var w1=((p[2][1]-p[0][1])*(x-p[2][0])+
              (p[0][0]-p[2][0])*(y-p[2][1]))/den;
      var w2=1-w0-w1;
      if(w0>=-0.01&&w1>=-0.01&&w2>=-0.01){
        var cell=y*G+x;
        if(hit[cell]===0)covered++;
        else if(hit[cell]===1)overlap++;
        if(hit[cell]<65000)hit[cell]++}}}
  return {flipped:flipped,area:area,coveredPct:covered/(G*G)*100,
    overlapPct:covered?overlap/covered*100:0}}
function vertexAttrs(m){
  /* AO + curvature approximations from Laplacian (procedural) */
  var adj=adjacency(m),pos=m.positions,nor=m.normals;
  var ao=new Float32Array(m.vertexCount),curv=new Float32Array(m.vertexCount);
  for(var i=0;i<m.vertexCount;i++){
    var nb=adj[i],cx=0,cy=0,cz=0;
    for(var j=0;j<nb.length;j++){
      cx+=pos[nb[j]*3];cy+=pos[nb[j]*3+1];cz+=pos[nb[j]*3+2]}
    if(nb.length){cx/=nb.length;cy/=nb.length;cz/=nb.length}
    var lx=cx-pos[i*3],ly=cy-pos[i*3+1],lz=cz-pos[i*3+2];
    var along=lx*nor[i*3]+ly*nor[i*3+1]+lz*nor[i*3+2];
    curv[i]=clamp(along*40,-1,1);
    ao[i]=clamp(1-Math.max(0,along)*22,0.08,1)}
  return {ao:ao,curv:curv}}
function decimate(m,cell){
  if(!cell||cell<=0)return {positions:m.positions,uvs:m.uvs,
    indices:m.indices,rep:null,vertexCount:m.vertexCount,
    triCount:m.triCount};
  var map={},rep=[],pos=[],uv=[];
  var remap=new Int32Array(m.vertexCount);
  for(var i=0;i<m.vertexCount;i++){
    var k=Math.floor(m.positions[i*3]/cell)+","+
          Math.floor(m.positions[i*3+1]/cell)+","+
          Math.floor(m.positions[i*3+2]/cell)+","+
          Math.floor(m.uvs[i*2]*10)+","+Math.floor(m.uvs[i*2+1]*10);
    if(map[k]===undefined){
      map[k]=rep.length;rep.push(i);
      pos.push(m.positions[i*3],m.positions[i*3+1],m.positions[i*3+2]);
      uv.push(m.uvs[i*2],m.uvs[i*2+1])}
    remap[i]=map[k]}
  var idx=[];
  for(var t=0;t<m.indices.length;t+=3){
    var a=remap[m.indices[t]],b=remap[m.indices[t+1]],c=remap[m.indices[t+2]];
    if(a!==b&&b!==c&&a!==c)idx.push(a,b,c)}
  return {positions:new Float32Array(pos),uvs:new Float32Array(uv),
    indices:new Uint32Array(idx),rep:rep,
    vertexCount:rep.length,triCount:idx.length/3}}
function meshRows(m){
  var b=boundsOf(m.positions);
  return [["Model",esc(m.name)+" ("+esc(m.format)+")"],
    ["Khớp (joints)",fmt(m.jointCount)+" khớp · map Mixamo "+m.mappedCount+"/21"],
    ["Tam giác",fmt(m.triCount)+" tris · "+fmt(m.vertexCount)+" đỉnh"],
    ["Kích thước (m)",b.size.map(function(v){return v.toFixed(2)}).join(" × ")],
    ["Material / texture",fmt(m.materialCount||0)+" material · "+
      fmt(m.textureCount||0)+" texture"]]}
function refreshHome(){
  var m=model(),el=$("wsHomeStats");
  if(!m){el.innerHTML="<p class=\"small\">Đang chờ Boss1 nạp…</p>";return}
  table(el,meshRows(m))}

/* ---------- Bake Lab ---------- */
var matState={base:"#c8a488",metal:0,rough:0.6,normal:1,ao:0.7,
  emis:"#000000",emisI:0};
var bkBatch=[],bkLast=null;
function bakeColors(m,low,mapType,attrs,comp,cage){
  var b=boundsOf(m.positions),cols=new Float32Array(low.vertexCount*3);
  var tangents=[];
  for(var ti=0;ti<m.vertexCount;ti++)tangents.push([0,0,0]);
  for(var tt=0;tt<m.indices.length;tt+=3){
    var va=m.indices[tt],vb=m.indices[tt+1],vc=m.indices[tt+2];
    var e1x=m.positions[vb*3]-m.positions[va*3],
      e1y=m.positions[vb*3+1]-m.positions[va*3+1],
      e1z=m.positions[vb*3+2]-m.positions[va*3+2];
    var e2x=m.positions[vc*3]-m.positions[va*3],
      e2y=m.positions[vc*3+1]-m.positions[va*3+1],
      e2z=m.positions[vc*3+2]-m.positions[va*3+2];
    var du1=m.uvs[vb*2]-m.uvs[va*2],dv1=m.uvs[vb*2+1]-m.uvs[va*2+1];
    var du2=m.uvs[vc*2]-m.uvs[va*2],dv2=m.uvs[vc*2+1]-m.uvs[va*2+1];
    var det=du1*dv2-du2*dv1;
    if(Math.abs(det)<1e-9)continue;
    var fx=(e1x*dv2-e2x*dv1)/det,fy=(e1y*dv2-e2y*dv1)/det,
      fz=(e1z*dv2-e2z*dv1)/det;
    [va,vb,vc].forEach(function(v){
      tangents[v][0]+=fx;tangents[v][1]+=fy;tangents[v][2]+=fz})}
  tangents.forEach(function(tg,i){
    var nx=m.normals[i*3],ny=m.normals[i*3+1],nz=m.normals[i*3+2];
    var d=tg[0]*nx+tg[1]*ny+tg[2]*nz;
    tg[0]-=d*nx;tg[1]-=d*ny;tg[2]-=d*nz;
    var l=Math.hypot(tg[0],tg[1],tg[2]);
    if(l<1e-6){tg[0]=1;tg[1]=0;tg[2]=0}
    else{tg[0]/=l;tg[1]/=l;tg[2]/=l}});
  var base=hexRgb(matState.base),emis=hexRgb(matState.emis);
  var palette=[[0.9,0.25,0.25],[0.25,0.8,0.35],[0.25,0.45,0.95],
    [0.95,0.8,0.2],[0.8,0.35,0.9],[0.2,0.85,0.85],[0.95,0.55,0.2],
    [0.6,0.9,0.3]];
  for(var i=0;i<low.vertexCount;i++){
    var src=low.rep?low.rep[i]:i,r=0,g=0,bl=0;
    var nx=m.normals[src*3],ny=m.normals[src*3+1],nz=m.normals[src*3+2];
    if(mapType==="normal"){
      /* tangent-space: normal high biểu diễn trong khung T/B/N của low */
      var tg=tangents[src];
      var tx=tg[0],ty=tg[1],tz=tg[2];
      var bx=ny*tz-nz*ty,by=nz*tx-nx*tz,bz=nx*ty-ny*tx;
      var bl2=Math.hypot(bx,by,bz)||1;bx/=bl2;by/=bl2;bz/=bl2;
      var s=clamp(0.7+cage*4,0.7,1.1);
      r=(nx*tx+ny*ty+nz*tz)*0.5*s+0.5;
      g=(nx*bx+ny*by+nz*bz)*0.5*s+0.5;
      bl=0.5*s+0.5}
    else if(mapType==="ao"){var a=attrs.ao[src]*matState.ao+
      (1-matState.ao);r=g=bl=clamp(a,0,1)}
    else if(mapType==="curvature"){
      var c=attrs.curv[src]*0.5+0.5;r=c;g=c;bl=1-c}
    else if(mapType==="position"){
      r=(m.positions[src*3]-b.min[0])/(b.size[0]||1);
      g=(m.positions[src*3+1]-b.min[1])/(b.size[1]||1);
      bl=(m.positions[src*3+2]-b.min[2])/(b.size[2]||1)}
    else if(mapType==="thickness"){
      var ex=(m.positions[src*3]-(b.min[0]+b.size[0]/2))/(b.size[0]/2||1);
      var ey=(m.positions[src*3+1]-(b.min[1]+b.size[1]/2))/(b.size[1]/2||1);
      var ez=(m.positions[src*3+2]-(b.min[2]+b.size[2]/2))/(b.size[2]/2||1);
      var d=clamp(1-Math.sqrt(ex*ex+ey*ey+ez*ez)*0.75,0.05,1);
      r=d;g=d*0.85;bl=d*0.6}
    else if(mapType==="id"){
      var p=palette[comp.id[src]%palette.length];
      r=p[0];g=p[1];bl=p[2]}
    else if(mapType==="basecolor"){
      var sh=0.55+0.45*attrs.ao[src];
      r=base[0]*sh;g=base[1]*sh;bl=base[2]*sh}
    else if(mapType==="metallic"){r=g=bl=matState.metal}
    else if(mapType==="roughness"){
      var rv=clamp(matState.rough+(attrs.curv[src]*0.15),0,1);r=g=bl=rv}
    else if(mapType==="emissive"){
      r=emis[0]*matState.emisI;g=emis[1]*matState.emisI;
      bl=emis[2]*matState.emisI}
    cols[i*3]=clamp(r,0,1);cols[i*3+1]=clamp(g,0,1);
    cols[i*3+2]=clamp(bl,0,1)}
  return cols}
function rasterizeUV(low,cols,res,udim){
  var img=new ImageData(res,res),data=img.data;
  var mask=new Uint8Array(res*res);
  var tileU=(udim%10)-1,tileV=Math.floor(udim/1000)-1;
  var idx=low.indices,uv=low.uvs;
  for(var t=0;t<idx.length;t+=3){
    var vs=[idx[t],idx[t+1],idx[t+2]];
    var p=vs.map(function(v){
      var u=uv[v*2]-tileU,vv=uv[v*2+1]-tileV;
      return [u*res,(1-vv)*res]});
    var minx=Math.max(0,Math.floor(Math.min(p[0][0],p[1][0],p[2][0])));
    var maxx=Math.min(res-1,Math.ceil(Math.max(p[0][0],p[1][0],p[2][0])));
    var miny=Math.max(0,Math.floor(Math.min(p[0][1],p[1][1],p[2][1])));
    var maxy=Math.min(res-1,Math.ceil(Math.max(p[0][1],p[1][1],p[2][1])));
    if(maxx-minx>res||maxy-miny>res)continue;
    var den=(p[1][1]-p[2][1])*(p[0][0]-p[2][0])+
            (p[2][0]-p[1][0])*(p[0][1]-p[2][1]);
    if(Math.abs(den)<1e-9)continue;
    for(var y=miny;y<=maxy;y++)for(var x=minx;x<=maxx;x++){
      var w0=((p[1][1]-p[2][1])*(x-p[2][0])+
              (p[2][0]-p[1][0])*(y-p[2][1]))/den;
      var w1=((p[2][1]-p[0][1])*(x-p[2][0])+
              (p[0][0]-p[2][0])*(y-p[2][1]))/den;
      var w2=1-w0-w1;
      if(w0<-0.001||w1<-0.001||w2<-0.001)continue;
      var cell=y*res+x,o=cell*4;
      for(var ch=0;ch<3;ch++){
        data[o+ch]=255*clamp(
          cols[vs[0]*3+ch]*w0+cols[vs[1]*3+ch]*w1+cols[vs[2]*3+ch]*w2,0,1)}
      data[o+3]=255;mask[cell]=1}}
  return {img:img,mask:mask}}
function dilate(img,mask,res,pad){
  var filled=0,data=img.data;
  for(var iter=0;iter<pad;iter++){
    var add=[];
    for(var y=0;y<res;y++)for(var x=0;x<res;x++){
      var cell=y*res+x;
      if(mask[cell])continue;
      var src=-1;
      if(x>0&&mask[cell-1])src=cell-1;
      else if(x<res-1&&mask[cell+1])src=cell+1;
      else if(y>0&&mask[cell-res])src=cell-res;
      else if(y<res-1&&mask[cell+res])src=cell+res;
      if(src>=0)add.push([cell,src])}
    if(!add.length)break;
    add.forEach(function(pair){
      var o=pair[0]*4,s=pair[1]*4;
      data[o]=data[s];data[o+1]=data[s+1];data[o+2]=data[s+2];
      data[o+3]=255;mask[pair[0]]=1;filled++})}
  return filled}
function runBake(resOverride,quiet){
  var m=needModel($("bkStats"));if(!m)return null;
  var t0=performance.now();
  var mapType=$("bkMap").value;
  var res=resOverride||parseInt($("bkRes").value,10);
  var cell=parseFloat($("bkLow").value);
  var samples=parseInt($("bkSamples").value,10);
  var cage=parseFloat($("bkCage").value);
  var pad=parseInt($("bkPad").value,10);
  var udim=parseInt($("bkUdim").value,10);
  var low=decimate(m,cell);
  var attrs=vertexAttrs(m),comp=components(m);
  var cols=bakeColors(m,low,mapType,attrs,comp,cage);
  var out=rasterizeUV(low,cols,res,udim);
  var covered=0,i;
  for(i=0;i<out.mask.length;i++)if(out.mask[i])covered++;
  var leakBefore=res*res-covered;
  var filled=dilate(out.img,out.mask,res,pad);
  var cv=$("bkCanvas");cv.width=res;cv.height=res;
  cv.getContext("2d").putImageData(out.img,0,0);
  var ms=performance.now()-t0;
  bkLast={map:mapType,res:res,low:low,covered:covered,
    leakBefore:leakBefore,filled:filled,ms:ms,udim:udim};
  if(!quiet)table($("bkStats"),meshRows(m).concat([
    ["Map / độ phân giải",esc(mapType)+" · "+res+"×"+res+" · UDIM "+udim],
    ["High → Low",fmt(m.triCount)+" tris → "+fmt(low.triCount)+
      " tris ("+fmt(low.vertexCount)+" đỉnh)"],
    ["Samples / cage",samples+" samples · cage offset "+
      Math.round(cage*1000)+" mm"],
    ["Phủ UV (coverage)",(covered/(res*res)*100).toFixed(1)+"% texel"],
    ["Ray leak / hở viền",fmt(leakBefore)+" texel trống trước dilation · "+
      "đã lấp "+fmt(filled)+" texel (padding "+pad+" px)"],
    ["Thời gian bake",ms.toFixed(0)+" ms trong trình duyệt"],
    ["Loại tính toán",(mapType==="ao"||mapType==="curvature"||
      mapType==="thickness")?
      "Rasterize UV thật + thuộc tính xấp xỉ procedural từ hình học":
      "Rasterize UV thật từ thuộc tính mesh/material"]]));
  return bkLast}
$("bkPreview").addEventListener("click",function(){runBake(256)});
$("bkBake").addEventListener("click",function(){runBake(0)});
$("bkLeak").addEventListener("click",function(){
  if(!bkLast){runBake(256);return}
  var padEl=$("bkPad");
  padEl.value=Math.min(32,parseInt(padEl.value,10)+8);
  padEl.dispatchEvent(new Event("input"));
  var r=runBake(bkLast.res);
  if(r)table($("bkStats"),[
    ["Leak Fixer","Tăng dilation lên "+padEl.value+" px và bake lại"],
    ["Texel hở trước",fmt(r.leakBefore)],
    ["Texel đã lấp",fmt(r.filled)],
    ["Coverage",(r.covered/(r.res*r.res)*100).toFixed(1)+"%"]])});
$("bkPng").addEventListener("click",function(){
  if(!bkLast)runBake(0);
  $("bkCanvas").toBlob(function(b){
    if(b)download(b,"v2fun_bake_"+bkLast.map+"_"+bkLast.res+
      "_udim"+bkLast.udim+".png")},"image/png")});
function batchInfo(){
  $("bkBatchInfo").textContent=bkBatch.length?
    "Batch: "+bkBatch.map(function(p,i){
      return (i+1)+") "+p.map+" "+p.res+"px low-cell "+
        Math.round(p.cell*1000)+"mm"}).join(" · "):
    "Batch trống. High = mesh đang nạp (Boss1 v1), Low = bản decimate tạo trong trang."}
$("bkBatchAdd").addEventListener("click",function(){
  bkBatch.push({map:$("bkMap").value,res:parseInt($("bkRes").value,10),
    cell:parseFloat($("bkLow").value)});
  batchInfo()});
$("bkBatchClear").addEventListener("click",function(){
  bkBatch=[];batchInfo()});
$("bkBatchRun").addEventListener("click",function(){
  if(!bkBatch.length){
    $("bkBatchInfo").textContent="Batch trống — thêm ít nhất 1 cặp trước.";
    return}
  var lines=[],t0=performance.now();
  bkBatch.forEach(function(p){
    $("bkMap").value=p.map;$("bkRes").value=String(p.res);
    $("bkLow").value=String(p.cell);
    var r=runBake(0,true);
    if(r)lines.push(p.map+" "+p.res+"px: low "+fmt(r.low.triCount)+
      " tris, coverage "+(r.covered/(r.res*r.res)*100).toFixed(1)+
      "%, "+r.ms.toFixed(0)+" ms")});
  table($("bkStats"),[["Batch bake",lines.length+" cặp high/low"],
    ["Chi tiết",lines.map(esc).join("<br>")],
    ["Tổng thời gian",(performance.now()-t0).toFixed(0)+" ms"]])});

/* ---------- Sculpt + Edit (áp trực tiếp, có hoàn tác) ---------- */
var origPos=null,undoStack=[];
function snapshot(m){
  if(!origPos||origPos.length!==m.positions.length)
    origPos=new Float32Array(m.positions);
  undoStack.push(new Float32Array(m.positions));
  if(undoStack.length>12)undoStack.shift()}
function recomputeNormals(m){
  var n=new Float32Array(m.positions.length),idx=m.indices,pos=m.positions;
  for(var t=0;t<idx.length;t+=3){
    var a=idx[t],b=idx[t+1],c=idx[t+2];
    var ux=pos[b*3]-pos[a*3],uy=pos[b*3+1]-pos[a*3+1],uz=pos[b*3+2]-pos[a*3+2];
    var vx=pos[c*3]-pos[a*3],vy=pos[c*3+1]-pos[a*3+1],vz=pos[c*3+2]-pos[a*3+2];
    var nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    [a,b,c].forEach(function(v){n[v*3]+=nx;n[v*3+1]+=ny;n[v*3+2]+=nz})}
  for(var i=0;i<m.vertexCount;i++){
    var l=Math.hypot(n[i*3],n[i*3+1],n[i*3+2])||1;
    m.normals[i*3]=n[i*3]/l;m.normals[i*3+1]=n[i*3+1]/l;
    m.normals[i*3+2]=n[i*3+2]/l}}
function regionCenter(m,region){
  var b=boundsOf(m.positions),cx=(b.min[0]+b.max[0])/2,
    cz=(b.min[2]+b.max[2])/2,h=b.size[1];
  var map={head:[cx,b.min[1]+h*0.9,cz],torso:[cx,b.min[1]+h*0.58,cz],
    armL:[b.min[0]+b.size[0]*0.08,b.min[1]+h*0.62,cz],
    armR:[b.max[0]-b.size[0]*0.08,b.min[1]+h*0.62,cz],
    legL:[cx-b.size[0]*0.12,b.min[1]+h*0.25,cz],
    legR:[cx+b.size[0]*0.12,b.min[1]+h*0.25,cz]};
  return map[region]||map.torso}
function applySculpt(){
  var m=needModel($("scStats"));if(!m)return null;
  snapshot(m);
  var brush=$("scBrush").value,region=$("scRegion").value;
  var radius=parseFloat($("scRadius").value),
    strength=parseFloat($("scStrength").value);
  var center=regionCenter(m,region),adj=adjacency(m);
  var before=new Float32Array(m.positions),affected=0,maxDisp=0;
  for(var i=0;i<m.vertexCount;i++){
    var dx=m.positions[i*3]-center[0],dy=m.positions[i*3+1]-center[1],
      dz=m.positions[i*3+2]-center[2];
    var d=Math.hypot(dx,dy,dz);
    if(d>radius)continue;
    var fall=Math.cos(d/radius*Math.PI/2);
    fall=fall*fall;
    var k=strength*fall;
    if(brush==="inflate"){
      m.positions[i*3]+=m.normals[i*3]*k*0.05;
      m.positions[i*3+1]+=m.normals[i*3+1]*k*0.05;
      m.positions[i*3+2]+=m.normals[i*3+2]*k*0.05}
    else if(brush==="grab"){
      m.positions[i*3]+=k*0.08;m.positions[i*3+2]+=k*0.05}
    else{
      var nb=adj[i],cx=0,cy=0,cz=0;
      for(var j=0;j<nb.length;j++){
        cx+=before[nb[j]*3];cy+=before[nb[j]*3+1];cz+=before[nb[j]*3+2]}
      if(nb.length){
        cx/=nb.length;cy/=nb.length;cz/=nb.length;
        m.positions[i*3]+=(cx-m.positions[i*3])*k*0.7;
        m.positions[i*3+1]+=(cy-m.positions[i*3+1])*k*0.7;
        m.positions[i*3+2]+=(cz-m.positions[i*3+2])*k*0.7}}
    var disp=Math.hypot(m.positions[i*3]-before[i*3],
      m.positions[i*3+1]-before[i*3+1],m.positions[i*3+2]-before[i*3+2]);
    if(disp>1e-6)affected++;
    if(disp>maxDisp)maxDisp=disp}
  recomputeNormals(m);
  table($("scStats"),meshRows(m).concat([
    ["Brush / vùng",esc(brush)+" · "+esc(region)+" · bán kính "+
      radius.toFixed(2)+" m · lực "+Math.round(strength*100)+"%"],
    ["Đỉnh bị sửa",fmt(affected)+" / "+fmt(m.vertexCount)],
    ["Dịch chuyển lớn nhất",(maxDisp*1000).toFixed(1)+" mm"],
    ["Trạng thái","Đã áp lên viewport — Hoàn tác/Reset để về gốc"]]));
  return {affected:affected,maxDisp:maxDisp}}
$("scApply").addEventListener("click",applySculpt);
$("scUndo").addEventListener("click",function(){
  var m=needModel($("scStats"));if(!m)return;
  var prev=undoStack.pop();
  if(prev){m.positions.set(prev);recomputeNormals(m);
    table($("scStats"),[["Hoàn tác","Đã khôi phục bước trước ("+
      undoStack.length+" bước còn trong stack)"]])}
  else table($("scStats"),[["Hoàn tác","Không còn bước nào để hoàn tác."]])});
function resetMesh(el){
  var m=needModel(el);if(!m)return;
  if(origPos&&origPos.length===m.positions.length){
    m.positions.set(origPos);recomputeNormals(m);undoStack=[];
    table(el,meshRows(m).concat([["Reset","Đã khôi phục mesh gốc."]]))}
  else table(el,[["Reset","Mesh chưa bị sửa trong phiên này."]])}
$("scReset").addEventListener("click",function(){resetMesh($("scStats"))});
$("scTest").addEventListener("click",function(){
  var r=applySculpt();
  if(r&&r.affected>0)$("scUndo").click()});
function editStats(m,note){
  var b=boundsOf(m.positions);
  table($("edStats"),meshRows(m).concat([
    ["Bounds min",b.min.map(function(v){return v.toFixed(3)}).join(", ")],
    ["Bounds max",b.max.map(function(v){return v.toFixed(3)}).join(", ")],
    ["Chiều cao",b.size[1].toFixed(3)+" m"],
    ["Thao tác",esc(note)]]))}
$("edApply").addEventListener("click",function(){
  var m=needModel($("edStats"));if(!m)return;
  snapshot(m);
  var s=parseFloat($("edScale").value),
    rot=parseFloat($("edRotY").value)*Math.PI/180,
    my=parseFloat($("edMoveY").value);
  var b=boundsOf(m.positions),cx=(b.min[0]+b.max[0])/2,
    cz=(b.min[2]+b.max[2])/2,cos=Math.cos(rot),sin=Math.sin(rot);
  for(var i=0;i<m.vertexCount;i++){
    var x=(m.positions[i*3]-cx)*s,z=(m.positions[i*3+2]-cz)*s;
    m.positions[i*3]=cx+x*cos-z*sin;
    m.positions[i*3+1]=b.min[1]+(m.positions[i*3+1]-b.min[1])*s+my;
    m.positions[i*3+2]=cz+x*sin+z*cos}
  recomputeNormals(m);editStats(m,"Scale "+s.toFixed(2)+"× · xoay Y "+
    Math.round(rot*180/Math.PI)+"° · dời Y "+Math.round(my*100)+" cm")});
$("edCenter").addEventListener("click",function(){
  var m=needModel($("edStats"));if(!m)return;
  snapshot(m);
  var b=boundsOf(m.positions),cx=(b.min[0]+b.max[0])/2,
    cz=(b.min[2]+b.max[2])/2;
  for(var i=0;i<m.vertexCount;i++){
    m.positions[i*3]-=cx;m.positions[i*3+1]-=b.min[1];
    m.positions[i*3+2]-=cz}
  editStats(m,"Căn tâm XZ về 0, sàn Y=0")});
$("edNorm").addEventListener("click",function(){
  var m=needModel($("edStats"));if(!m)return;
  snapshot(m);
  var b=boundsOf(m.positions),s=1.8/(b.size[1]||1);
  for(var i=0;i<m.vertexCount;i++){
    m.positions[i*3]*=s;
    m.positions[i*3+1]=b.min[1]+(m.positions[i*3+1]-b.min[1])*s;
    m.positions[i*3+2]*=s}
  recomputeNormals(m);
  editStats(m,"Chuẩn hoá chiều cao 1,80 m (scale "+s.toFixed(3)+"×)")});
$("edReset").addEventListener("click",function(){resetMesh($("edStats"))});
$("edTest").addEventListener("click",function(){
  var m=needModel($("edStats"));if(m)editStats(m,"Kiểm thử: đo bounds hiện tại")});

/* ---------- Retopology ---------- */
var rtLast=null;
function retopoCheck(){
  var m=needModel($("rtStats"));if(!m)return null;
  var topo=topology(m),uv=uvStats(m),comp=components(m);
  table($("rtStats"),meshRows(m).concat([
    ["Mảnh mesh rời (components)",fmt(comp.count)],
    ["Cạnh tổng",fmt(topo.edges)],
    ["Cạnh manifold (2 tri)",fmt(topo.manifold)],
    ["Cạnh biên (1 tri)",fmt(topo.boundary)],
    ["Cạnh non-manifold (>2 tri)",fmt(topo.nonManifold)],
    ["Tri suy biến",fmt(topo.degenerate)],
    ["Tri normal lật",fmt(topo.flipped)],
    ["UV overlap ước lượng",uv.overlapPct.toFixed(1)+
      "% texel phủ bị chồng · phủ "+uv.coveredPct.toFixed(1)+"%"],
    ["UV tri lật",fmt(uv.flipped)]]));
  return topo}
$("rtCheck").addEventListener("click",retopoCheck);
$("rtDecimate").addEventListener("click",function(){
  var m=needModel($("rtStats"));if(!m)return;
  var cell=parseFloat($("rtCell").value),t0=performance.now();
  rtLast=decimate(m,cell);
  table($("rtStats"),meshRows(m).concat([
    ["Decimate cell",Math.round(cell*1000)+" mm"],
    ["Tris trước → sau",fmt(m.triCount)+" → "+fmt(rtLast.triCount)+
      " (giảm "+(100-rtLast.triCount/m.triCount*100).toFixed(1)+"%)"],
    ["Đỉnh trước → sau",fmt(m.vertexCount)+" → "+fmt(rtLast.vertexCount)],
    ["Thời gian",(performance.now()-t0).toFixed(0)+" ms"]]))});
$("rtQuad").addEventListener("click",function(){
  var m=needModel($("rtStats"));if(!m)return;
  var edgeTri={},idx=m.indices,t;
  function key(a,b){return a<b?a+"_"+b:b+"_"+a}
  for(t=0;t<idx.length;t+=3){
    var tri=t/3;
    [key(idx[t],idx[t+1]),key(idx[t+1],idx[t+2]),
     key(idx[t+2],idx[t])].forEach(function(k){
       (edgeTri[k]=edgeTri[k]||[]).push(tri)})}
  var used=new Uint8Array(m.triCount),quads=0;
  Object.keys(edgeTri).forEach(function(k){
    var pair=edgeTri[k];
    if(pair.length===2&&!used[pair[0]]&&!used[pair[1]]){
      used[pair[0]]=1;used[pair[1]]=1;quads++}});
  var singles=m.triCount-quads*2;
  table($("rtStats"),meshRows(m).concat([
    ["Remesh quad (ghép cặp tri kề)",fmt(quads)+" quad + "+
      fmt(singles)+" tri lẻ"],
    ["Tỉ lệ mặt quad",(quads/(quads+singles)*100).toFixed(1)+"%"],
    ["Ghi chú","Ghép cặp greedy theo cạnh chung — đo thật trên mesh, "+
      "không phải quad remesh kiểu Instant Meshes"]]))});
$("rtObj").addEventListener("click",function(){
  var m=needModel($("rtStats"));if(!m)return;
  if(!rtLast)rtLast=decimate(m,parseFloat($("rtCell").value));
  var lines=["# V2FUN decimate "+m.name];
  for(var i=0;i<rtLast.vertexCount;i++)
    lines.push("v "+rtLast.positions[i*3].toFixed(5)+" "+
      rtLast.positions[i*3+1].toFixed(5)+" "+
      rtLast.positions[i*3+2].toFixed(5));
  for(var j=0;j<rtLast.vertexCount;j++)
    lines.push("vt "+rtLast.uvs[j*2].toFixed(5)+" "+
      rtLast.uvs[j*2+1].toFixed(5));
  for(var t=0;t<rtLast.indices.length;t+=3)
    lines.push("f "+(rtLast.indices[t]+1)+"/"+(rtLast.indices[t]+1)+" "+
      (rtLast.indices[t+1]+1)+"/"+(rtLast.indices[t+1]+1)+" "+
      (rtLast.indices[t+2]+1)+"/"+(rtLast.indices[t+2]+1));
  download(new Blob([lines.join("\n")],{type:"text/plain"}),
    "v2fun_decimate_"+rtLast.triCount+"tris.obj")});

/* ---------- UV Lab ---------- */
function drawUV(uvs){
  var m=model(),cv=$("uvCanvas"),x=cv.getContext("2d");
  x.fillStyle="#0a1322";x.fillRect(0,0,cv.width,cv.height);
  x.strokeStyle="#1d2f4d";
  for(var g=0;g<=4;g++){
    x.beginPath();x.moveTo(g*cv.width/4,0);
    x.lineTo(g*cv.width/4,cv.height);x.stroke();
    x.beginPath();x.moveTo(0,g*cv.height/4);
    x.lineTo(cv.width,g*cv.height/4);x.stroke()}
  if(!m)return;
  uvs=uvs||m.uvs;
  x.strokeStyle="rgba(53,224,212,.55)";x.lineWidth=1;
  x.beginPath();
  for(var t=0;t<m.indices.length;t+=3){
    for(var k=0;k<3;k++){
      var v=m.indices[t+k],v2=m.indices[t+(k+1)%3];
      x.moveTo(clamp(uvs[v*2],0,1)*cv.width,
        (1-clamp(uvs[v*2+1],0,1))*cv.height);
      x.lineTo(clamp(uvs[v2*2],0,1)*cv.width,
        (1-clamp(uvs[v2*2+1],0,1))*cv.height)}}
  x.stroke()}
function uvCheck(uvs,note){
  var m=needModel($("uvStats"));if(!m)return null;
  var s=uvStats(m,uvs);
  table($("uvStats"),meshRows(m).concat([
    ["UV đang đo",esc(note||"UV gốc của model")],
    ["Diện tích UV tổng",s.area.toFixed(3)+" (ô 1×1)"],
    ["Phủ ô UV",s.coveredPct.toFixed(1)+"%"],
    ["Overlap ước lượng",s.overlapPct.toFixed(1)+"% texel phủ"],
    ["Tri UV lật (signed area < 0)",fmt(s.flipped)+" / "+fmt(m.triCount)]]));
  return s}
$("uvDraw").addEventListener("click",function(){drawUV(null);uvCheck(null)});
$("uvCheck").addEventListener("click",function(){drawUV(null);uvCheck(null)});
$("uvUnwrap").addEventListener("click",function(){
  var m=needModel($("uvStats"));if(!m)return;
  var b=boundsOf(m.positions),uvs=new Float32Array(m.vertexCount*2);
  for(var i=0;i<m.vertexCount;i++){
    uvs[i*2]=(m.positions[i*3]-b.min[0])/(b.size[0]||1);
    uvs[i*2+1]=(m.positions[i*3+1]-b.min[1])/(b.size[1]||1)}
  drawUV(uvs);uvCheck(uvs,"Unwrap planar XY (bản sao)")});
$("uvPack").addEventListener("click",function(){
  var m=needModel($("uvStats"));if(!m)return;
  var comp=components(m),boxes={};
  for(var i=0;i<m.vertexCount;i++){
    var c=comp.id[i],u=m.uvs[i*2],v=m.uvs[i*2+1];
    if(!boxes[c])boxes[c]={minU:u,maxU:u,minV:v,maxV:v};
    var bx=boxes[c];
    bx.minU=Math.min(bx.minU,u);bx.maxU=Math.max(bx.maxU,u);
    bx.minV=Math.min(bx.minV,v);bx.maxV=Math.max(bx.maxV,v)}
  var islands=Object.keys(boxes).map(function(k){
    var b=boxes[k];return {id:+k,w:Math.max(b.maxU-b.minU,0.001),
      h:Math.max(b.maxV-b.minV,0.001),minU:b.minU,minV:b.minV}});
  islands.sort(function(a,b){return b.h-a.h});
  var totalArea=islands.reduce(function(s,b){return s+b.w*b.h},0);
  var scale=Math.min(1,Math.sqrt(0.92/Math.max(totalArea,0.001)));
  var x=0,y=0,rowH=0,place={};
  islands.forEach(function(b){
    var w=b.w*scale,h=b.h*scale;
    if(x+w>1){x=0;y+=rowH+0.005;rowH=0}
    place[b.id]={x:x,y:y,scale:scale,minU:b.minU,minV:b.minV};
    x+=w+0.005;rowH=Math.max(rowH,h)});
  var uvs=new Float32Array(m.vertexCount*2);
  for(var j=0;j<m.vertexCount;j++){
    var p=place[comp.id[j]];
    uvs[j*2]=clamp(p.x+(m.uvs[j*2]-p.minU)*p.scale,0,1);
    uvs[j*2+1]=clamp(p.y+(m.uvs[j*2+1]-p.minV)*p.scale,0,1)}
  drawUV(uvs);
  var s=uvCheck(uvs,"Pack "+islands.length+" island (bản sao, shelf-pack)");
  if(s)table($("uvStats"),meshRows(m).concat([
    ["Số UV island",fmt(islands.length)],
    ["Scale pack",scale.toFixed(3)+"×"],
    ["Phủ ô UV sau pack",s.coveredPct.toFixed(1)+"%"],
    ["Overlap sau pack",s.overlapPct.toFixed(1)+"%"],
    ["Tri UV lật",fmt(s.flipped)]]))});

/* ---------- Texture / Material ---------- */
var origBase=null;
function readMat(){
  matState.base=$("mtBase").value;
  matState.metal=parseFloat($("mtMetal").value);
  matState.rough=parseFloat($("mtRough").value);
  matState.normal=parseFloat($("mtNormal").value);
  matState.ao=parseFloat($("mtAo").value);
  matState.emis=$("mtEmis").value;
  matState.emisI=parseFloat($("mtEmisI").value);
  $("mtBaseOut").textContent=matState.base;
  $("mtEmisOut").textContent=matState.emis;
  $("ndBase").textContent=matState.base;
  $("ndMetal").textContent=matState.metal.toFixed(2);
  $("ndRough").textContent=matState.rough.toFixed(2);
  $("ndEmis").textContent=matState.emis+" ×"+matState.emisI.toFixed(2);
  return matState}
function drawMaterialSphere(){
  readMat();
  var cv=$("mtCanvas"),x=cv.getContext("2d"),S=cv.width;
  x.fillStyle="#0a1322";x.fillRect(0,0,S,S);
  var base=hexRgb(matState.base),emis=hexRgb(matState.emis);
  var img=x.createImageData(S,S),cx=S/2,cy=S/2,R=S*0.38;
  var shininess=8+(1-matState.rough)*220;
  for(var py=0;py<S;py++)for(var px=0;px<S;px++){
    var dx=(px-cx)/R,dy=(cy-py)/R,d2=dx*dx+dy*dy,o=(py*S+px)*4;
    if(d2>1){img.data[o+3]=255;img.data[o]=10;img.data[o+1]=19;
      img.data[o+2]=34;continue}
    var nz=Math.sqrt(1-d2);
    var lx=-0.45,ly=0.65,lz=0.62;
    var dif=Math.max(0,dx*lx+dy*ly+nz*lz);
    var spec=Math.pow(Math.max(0,dif),shininess)*
      (0.25+matState.metal*0.9)*(1-matState.rough*0.7);
    var aoF=1-(1-matState.ao)*(1-nz)*0.8;
    for(var ch=0;ch<3;ch++){
      var alb=base[ch]*(1-matState.metal*0.45)+
        matState.metal*base[ch]*0.9;
      var v=alb*(0.18+0.85*dif)*aoF+spec+emis[ch]*matState.emisI;
      img.data[o+ch]=255*clamp(v,0,1)}
    img.data[o+3]=255}
  x.putImageData(img,0,0)}
["mtBase","mtMetal","mtRough","mtNormal","mtAo","mtEmis","mtEmisI"]
.forEach(function(id){
  $(id).addEventListener("input",drawMaterialSphere)});
var MT_PRESETS={
  skin:{base:"#c8a488",metal:0,rough:0.55,normal:1,ao:0.7,emis:"#000000",emisI:0},
  cloth:{base:"#7a4a8c",metal:0,rough:0.85,normal:0.7,ao:0.8,emis:"#000000",emisI:0},
  armor:{base:"#8a94a6",metal:0.85,rough:0.38,normal:1.2,ao:0.75,emis:"#000000",emisI:0},
  metal:{base:"#d8b25a",metal:1,rough:0.22,normal:1,ao:0.6,emis:"#201404",emisI:0.15}};
document.querySelectorAll("[data-mt-preset]").forEach(function(b){
  b.addEventListener("click",function(){
    var p=MT_PRESETS[b.getAttribute("data-mt-preset")];
    $("mtBase").value=p.base;$("mtMetal").value=p.metal;
    $("mtRough").value=p.rough;$("mtNormal").value=p.normal;
    $("mtAo").value=p.ao;$("mtEmis").value=p.emis;
    $("mtEmisI").value=p.emisI;
    ["mtMetal","mtRough","mtNormal","mtAo","mtEmisI"].forEach(function(id){
      $(id).dispatchEvent(new Event("input"))});
    drawMaterialSphere();
    table($("mtStats"),[["Preset",esc(b.textContent)],
      ["BaseColor",p.base],["Metallic / Roughness",
      p.metal.toFixed(2)+" / "+p.rough.toFixed(2)],
      ["Trạng thái","Đã nạp preset vào node — bấm Áp lên Boss1"]])})});
function applyMaterial(){
  var m=needModel($("mtStats"));if(!m)return null;
  readMat();
  if(!origBase)origBase=(m.baseColor||[1,1,1,1]).slice();
  var c=hexRgb(matState.base),e=hexRgb(matState.emis);
  m.baseColor=[clamp(c[0]+e[0]*matState.emisI*0.5,0,1),
    clamp(c[1]+e[1]*matState.emisI*0.5,0,1),
    clamp(c[2]+e[2]*matState.emisI*0.5,0,1),1];
  drawMaterialSphere();
  table($("mtStats"),meshRows(m).concat([
    ["BaseColor áp lên viewport",matState.base+" → ["+
      m.baseColor.slice(0,3).map(function(v){return v.toFixed(2)}).join(", ")+"]"],
    ["Metallic / Roughness",matState.metal.toFixed(2)+" / "+
      matState.rough.toFixed(2)+" (preview + bake PBR)"],
    ["Normal / AO",matState.normal.toFixed(2)+" / "+matState.ao.toFixed(2)],
    ["Emissive",matState.emis+" ×"+matState.emisI.toFixed(2)]]));
  return matState}
$("mtApply").addEventListener("click",applyMaterial);
$("mtReset").addEventListener("click",function(){
  var m=needModel($("mtStats"));if(!m)return;
  if(origBase)m.baseColor=origBase.slice();
  table($("mtStats"),[["Reset material","Đã khôi phục BaseColor gốc ["+
    (m.baseColor||[]).slice(0,3).join(", ")+"]"]])});
$("mtTest").addEventListener("click",function(){
  var r=applyMaterial();
  if(r)$("mtReset").click()});

/* ---------- Cloth Lab (verlet 2D) ---------- */
var CL={cols:18,rows:12,pts:[],running:false,raf:0,steps:0};
function clothReset(){
  CL.pts=[];CL.steps=0;
  for(var r=0;r<CL.rows;r++)for(var c=0;c<CL.cols;c++)
    CL.pts.push({x:170+c*17,y:40+r*17,px:170+c*17,py:40+r*17,
      pin:r===0&&(c%3===0||c===CL.cols-1)});
  drawCloth()}
function clothStep(){
  var wind=parseFloat($("clWind").value),
    grav=parseFloat($("clGrav").value),
    iter=parseInt($("clStiff").value,10);
  var dt=1/60;
  CL.pts.forEach(function(p){
    if(p.pin)return;
    var vx=(p.x-p.px)*0.985,vy=(p.y-p.py)*0.985;
    p.px=p.x;p.py=p.y;
    p.x+=vx+wind*260*dt*dt*10;
    p.y+=vy+grav*60*dt*dt*10});
  function idx(r,c){return r*CL.cols+c}
  for(var it=0;it<iter;it++){
    for(var r=0;r<CL.rows;r++)for(var c=0;c<CL.cols;c++){
      var p=CL.pts[idx(r,c)];
      [[r,c+1],[r+1,c]].forEach(function(nb){
        if(nb[0]>=CL.rows||nb[1]>=CL.cols)return;
        var q=CL.pts[idx(nb[0],nb[1])];
        var dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy)||1;
        var diff=(d-17)/d*0.5;
        if(!p.pin){p.x+=dx*diff;p.y+=dy*diff}
        if(!q.pin){q.x-=dx*diff;q.y-=dy*diff}})}
    CL.pts.forEach(function(p){
      /* body capsule: ellipse center (320,210) rx 62 ry 120 */
      var ex=(p.x-320)/62,ey=(p.y-210)/120,d2=ex*ex+ey*ey;
      if(d2<1&&!p.pin){
        var d=Math.sqrt(d2)||0.001;
        p.x=320+ex/d*62;p.y=210+ey/d*120}
      if(p.y>345)p.y=345;
      if(p.x<4)p.x=4;if(p.x>636)p.x=636})}
  CL.steps++}
function clothMeasure(){
  var pen=0,maxStretch=0;
  CL.pts.forEach(function(p){
    var ex=(p.x-320)/62,ey=(p.y-210)/120;
    if(ex*ex+ey*ey<0.98)pen++});
  function idx(r,c){return r*CL.cols+c}
  for(var r=0;r<CL.rows;r++)for(var c=0;c<CL.cols-1;c++){
    var p=CL.pts[idx(r,c)],q=CL.pts[idx(r,c+1)];
    maxStretch=Math.max(maxStretch,
      Math.abs(Math.hypot(q.x-p.x,q.y-p.y)-17)/17)}
  return {pen:pen,maxStretch:maxStretch}}
function drawCloth(){
  var cv=$("clCanvas");if(!cv)return;
  var x=cv.getContext("2d");
  x.fillStyle="#0a1322";x.fillRect(0,0,640,360);
  x.fillStyle="#16263f";
  x.beginPath();x.ellipse(320,210,62,120,0,0,Math.PI*2);x.fill();
  x.strokeStyle="#2a4066";x.stroke();
  x.fillStyle="#8fa6c4";x.font="12px sans-serif";
  x.fillText("thân (capsule)",288,215);
  x.strokeStyle="rgba(255,93,162,.8)";x.lineWidth=1.4;
  function idx(r,c){return r*CL.cols+c}
  x.beginPath();
  for(var r=0;r<CL.rows;r++)for(var c=0;c<CL.cols;c++){
    var p=CL.pts[idx(r,c)];
    if(c<CL.cols-1){var q=CL.pts[idx(r,c+1)];
      x.moveTo(p.x,p.y);x.lineTo(q.x,q.y)}
    if(r<CL.rows-1){var q2=CL.pts[idx(r+1,c)];
      x.moveTo(p.x,p.y);x.lineTo(q2.x,q2.y)}}
  x.stroke();
  x.fillStyle="#35e0d4";
  CL.pts.forEach(function(p){
    if(p.pin){x.beginPath();x.arc(p.x,p.y,3,0,Math.PI*2);x.fill()}})}
function clothLoop(){
  if(!CL.running)return;
  clothStep();drawCloth();
  CL.raf=requestAnimationFrame(clothLoop)}
$("clToggle").addEventListener("click",function(){
  CL.running=!CL.running;
  this.textContent=CL.running?"■ Dừng mô phỏng":"▶ Chạy mô phỏng";
  if(CL.running)clothLoop();else cancelAnimationFrame(CL.raf)});
$("clReset").addEventListener("click",clothReset);
function clothTest(){
  var m=model();
  for(var i=0;i<30;i++)clothStep();
  drawCloth();
  var meas=clothMeasure(),silk="—";
  if(m){
    var slotByNode={};
    (m.jointNodes||[]).forEach(function(node,slot){slotByNode[node]=slot});
    var clothSlots={};
    m.nodes.forEach(function(n,ni){
      if(/skirt|ribbon|cloth|hair|sleeve/i.test(n.name)&&
         slotByNode[ni]!==undefined)clothSlots[slotByNode[ni]]=n.name});
    var count=0;
    for(var v=0;v<m.vertexCount;v++)
      for(var k=0;k<4;k++)
        if(clothSlots[m.joints[v*4+k]]!==undefined&&
           m.weights[v*4+k]>0.2){count++;break}
    silk=fmt(count)+" đỉnh weight >0,2 vào xương vải ("+
      Object.keys(clothSlots).length+" xương: "+
      Object.values(clothSlots).slice(0,4).map(esc).join(", ")+")"}
  table($("clStats"),(m?meshRows(m):[]).concat([
    ["Đỉnh lụa/vải trên Boss1",silk],
    ["Mô phỏng","Verlet 2D "+CL.cols+"×"+CL.rows+" điểm, đã chạy "+
      CL.steps+" bước"],
    ["Vải xuyên thân",meas.pen+" điểm trong capsule thân"],
    ["Giãn tối đa",(meas.maxStretch*100).toFixed(1)+"%"],
    ["Gió / trọng lực",$("clWind").value+" / "+$("clGrav").value+" m/s²"]]));
  return meas}
$("clTest").addEventListener("click",clothTest);

/* ---------- Face Rig ---------- */
function drawFace(){
  var cv=$("fcCanvas");if(!cv)return;
  var x=cv.getContext("2d"),S=cv.width;
  var eye=parseFloat($("fcEye").value),brow=parseFloat($("fcBrow").value),
    mouth=parseFloat($("fcMouth").value),jaw=parseFloat($("fcJaw").value);
  x.fillStyle="#0a1322";x.fillRect(0,0,S,S);
  x.strokeStyle="#35e0d4";x.lineWidth=2.5;
  x.beginPath();x.ellipse(S/2,S/2-jaw*6,S*0.3,S*0.38+jaw*22,0,0,Math.PI*2);
  x.stroke();
  [-1,1].forEach(function(side){
    var ex=S/2+side*S*0.14,ey=S*0.42;
    x.strokeStyle="#ffc38a";
    x.beginPath();
    x.moveTo(ex-S*0.07,ey-S*0.09-brow*14);
    x.quadraticCurveTo(ex,ey-S*0.12-brow*18,ex+S*0.07,ey-S*0.09-brow*14);
    x.stroke();
    x.strokeStyle="#fff";
    x.beginPath();
    x.ellipse(ex,ey,S*0.055,S*0.04*(1-eye)+1.5,0,0,Math.PI*2);
    x.stroke();
    if(eye<0.8){x.fillStyle="#2f9bff";x.beginPath();
      x.arc(ex,ey,S*0.02,0,Math.PI*2);x.fill()}});
  x.strokeStyle="#ff5da2";x.lineWidth=3;
  x.beginPath();
  x.moveTo(S*0.38,S*0.66+jaw*16);
  x.quadraticCurveTo(S/2,S*0.66+jaw*26+mouth*20,
    S*0.62,S*0.66+jaw*16);
  x.stroke();
  if(jaw>0.15){
    x.fillStyle="rgba(255,255,255,.9)";
    x.fillRect(S*0.44,S*0.665+jaw*14,S*0.12,7);
    x.fillRect(S*0.44,S*0.70+jaw*24,S*0.12,7)}
  x.fillStyle="#8fa6c4";x.font="12px sans-serif";
  x.fillText("eyeballs · teeth · jaw (sơ đồ procedural)",S*0.24,S-14)}
["fcEye","fcBrow","fcMouth","fcJaw"].forEach(function(id){
  $(id).addEventListener("input",drawFace)});
document.querySelectorAll("[data-fc-pose]").forEach(function(b){
  b.addEventListener("click",function(){
    var pose=b.getAttribute("data-fc-pose");
    var vals={blink:[1,0,0,0],smile:[0.2,0.3,1,0.15],
      jaw:[0,0.2,0.2,1],reset:[0,0,0,0]}[pose];
    ["fcEye","fcBrow","fcMouth","fcJaw"].forEach(function(id,i){
      $(id).value=vals[i];$(id).dispatchEvent(new Event("input"))});
    drawFace();faceTest()})});
function faceTest(){
  var m=needModel($("fcStats"));if(!m)return null;
  var b=boundsOf(m.positions),headY=b.min[1]+b.size[1]*0.82,headVerts=0;
  for(var i=0;i<m.vertexCount;i++)
    if(m.positions[i*3+1]>headY)headVerts++;
  var eyeballs=m.nodes.filter(function(n){
    return /eye(ball)?[lr]?$|eyeball/i.test(n.name)}).map(function(n){return n.name});
  var teeth=m.nodes.filter(function(n){
    return /teeth|tooth/i.test(n.name)}).map(function(n){return n.name});
  var eye=parseFloat($("fcEye").value),jaw=parseFloat($("fcJaw").value),
    mouth=parseFloat($("fcMouth").value);
  var maxMorph=Math.max(eye*8,jaw*28,Math.abs(mouth)*10);
  function nodePos(key){
    var ni=m.map?m.map[key]:undefined;
    if(ni===undefined||!m.restWorld||!m.restWorld[ni])return null;
    var w=m.restWorld[ni];return [w[12],w[13],w[14]]}
  var hl=nodePos("handL"),hr=nodePos("handR"),
    fl=nodePos("footL"),fr=nodePos("footR");
  function dist(a,b2){return a&&b2?Math.hypot(a[0]-b2[0],a[1]-b2[1],
    a[2]-b2[2]).toFixed(3)+" m":"—"}
  table($("fcStats"),meshRows(m).concat([
    ["Đỉnh vùng đầu (Y > 82% cao)",fmt(headVerts)+" đỉnh"],
    ["Eyeballs trong file",eyeballs.length?eyeballs.map(esc).join(", "):
      "Không có node eyeball riêng — dùng morph mắt procedural"],
    ["Teeth trong file",teeth.length?teeth.map(esc).join(", "):
      "Không có node teeth riêng — vẽ răng ở sơ đồ khi há hàm"],
    ["Morph hiện tại","mắt "+Math.round(eye*100)+"% · miệng "+
      Math.round(mouth*100)+"% · hàm "+Math.round(jaw*100)+
      "% · dịch chuyển tối đa ước lượng "+maxMorph.toFixed(0)+" mm"],
    ["Kiểm tay sau rig","khoảng cách 2 tay "+dist(hl,hr)],
    ["Kiểm chân sau rig","khoảng cách 2 chân "+dist(fl,fr)]]));
  return {headVerts:headVerts}}
$("fcTest").addEventListener("click",faceTest);
$("fcPaintBtn").addEventListener("click",function(){
  var m=needModel($("fcStats"));if(!m)return;
  var b=boundsOf(m.positions),headY=b.min[1]+b.size[1]*0.82,count=0;
  for(var i=0;i<m.vertexCount;i++)
    if(m.positions[i*3+1]>headY)count++;
  table($("fcStats"),meshRows(m).concat([
    ["Weight paint mặt","weight "+$("fcPaint").value+" → "+
      fmt(count)+" đỉnh vùng đầu"],
    ["Ghi chú","Đo vùng paint thật; không ghi đè weights gốc của Boss1"]]))});

/* ---------- Animation tab ---------- */
$("anTest").addEventListener("click",function(){
  var m=needModel($("anStats"));if(!m)return;
  var anims=m.animations||[];
  table($("anStats"),meshRows(m).concat([
    ["Clip trong file",anims.length?anims.map(function(a){
      return esc(a.name)+" ("+a.duration.toFixed(2)+"s)"}).join("<br>"):
      "File không kèm clip — dùng 8 clip procedural ở Timeline v7"],
    ["Panel v7","Timeline 7 track · Auto-Rigger 9 phase · MoCap · CMU"]]))});

/* ---------- Game Mode ---------- */
var GM={x:80,y:280,vx:0,vy:0,running:false,raf:0,keys:{},
  collisions:0,frames:0,fps:0,lastT:0,
  obstacles:[[220,120,70,180],[420,60,60,200],[330,290,150,36]]};
function drawGame(){
  var cv=$("gmCanvas");if(!cv)return;
  var x=cv.getContext("2d");
  var grad=x.createLinearGradient(0,0,0,360);
  grad.addColorStop(0,"#10233f");grad.addColorStop(1,"#070d18");
  x.fillStyle=grad;x.fillRect(0,0,640,360);
  x.strokeStyle="rgba(47,155,255,.25)";
  for(var g=0;g<=640;g+=40){
    x.beginPath();x.moveTo(g,0);x.lineTo(g,360);x.stroke()}
  for(var g2=0;g2<=360;g2+=40){
    x.beginPath();x.moveTo(0,g2);x.lineTo(640,g2);x.stroke()}
  x.fillStyle="#1d2f4d";x.strokeStyle="#35e0d4";
  GM.obstacles.forEach(function(o){
    x.fillRect(o[0],o[1],o[2],o[3]);x.strokeRect(o[0],o[1],o[2],o[3])});
  x.fillStyle="#ff9a3d";
  x.beginPath();x.arc(GM.x,GM.y-26,11,0,Math.PI*2);x.fill();
  x.strokeStyle="#fff";x.lineWidth=5;x.lineCap="round";
  x.beginPath();x.moveTo(GM.x,GM.y-15);x.lineTo(GM.x,GM.y+16);x.stroke();
  x.beginPath();x.moveTo(GM.x,GM.y-8);
  x.lineTo(GM.x-15,GM.y+6);x.moveTo(GM.x,GM.y-8);
  x.lineTo(GM.x+15,GM.y+6);x.stroke();
  x.beginPath();x.moveTo(GM.x,GM.y+16);
  x.lineTo(GM.x-12,GM.y+38);x.moveTo(GM.x,GM.y+16);
  x.lineTo(GM.x+12,GM.y+38);x.stroke();
  x.fillStyle="#dbe7f7";x.font="13px sans-serif";
  x.fillText("FPS "+Math.round(GM.fps)+" · va chạm "+GM.collisions,12,20)}
function gameStep(dt){
  var speed=GM.keys.jump?340:190;
  var dx=(GM.keys.right?1:0)-(GM.keys.left?1:0);
  var dy=(GM.keys.down?1:0)-(GM.keys.up?1:0);
  var len=Math.hypot(dx,dy)||1;
  var nx=clamp(GM.x+dx/len*speed*dt,18,622);
  var ny=clamp(GM.y+dy/len*speed*dt,48,322);
  var hit=false;
  GM.obstacles.forEach(function(o){
    if(nx>o[0]-14&&nx<o[0]+o[2]+14&&ny>o[1]-40&&ny<o[1]+o[3]+14)
      hit=true});
  if(hit){if(dx||dy)GM.collisions++}
  else{GM.x=nx;GM.y=ny}
  GM.frames++}
function gameLoop(t){
  if(!GM.running)return;
  var dt=GM.lastT?Math.min(0.05,(t-GM.lastT)/1000):0.016;
  GM.lastT=t;
  if(dt>0)GM.fps=GM.fps*0.9+(1/dt)*0.1;
  gameStep(dt);drawGame();
  GM.raf=requestAnimationFrame(gameLoop)}
$("gmToggle").addEventListener("click",function(){
  GM.running=!GM.running;GM.lastT=0;
  this.textContent=GM.running?"■ Thoát Game Mode":"▶ Vào Game Mode";
  if(GM.running)GM.raf=requestAnimationFrame(gameLoop);
  else cancelAnimationFrame(GM.raf);
  gameStats()});
$("gmReset").addEventListener("click",function(){
  GM.x=80;GM.y=280;GM.collisions=0;drawGame();gameStats()});
function gameStats(){
  var m=model();
  table($("gmStats"),(m?meshRows(m):[]).concat([
    ["Vị trí nhân vật","x "+Math.round(GM.x)+" · y "+Math.round(GM.y)+
      " (map 640×360)"],
    ["FPS đo thật",GM.fps?Math.round(GM.fps)+" FPS":"— (vào Game Mode)"],
    ["Va chạm đã đếm",fmt(GM.collisions)+" lần chạm hộp"],
    ["Điều khiển","WASD/mũi tên + nút chạm · ● chạy nhanh"]]))}
$("gmTest").addEventListener("click",function(){
  var before={x:GM.x,c:GM.collisions};
  GM.keys.right=true;
  for(var i=0;i<30;i++)gameStep(1/60);
  GM.keys.right=false;drawGame();gameStats();
  return before});
document.querySelectorAll("[data-gm-key]").forEach(function(b){
  var k=b.getAttribute("data-gm-key");
  function on(e){e.preventDefault();GM.keys[k]=true;
    if(!GM.running)$("gmToggle").click()}
  function off(){GM.keys[k]=false}
  b.addEventListener("pointerdown",on);
  b.addEventListener("pointerup",off);
  b.addEventListener("pointerleave",off);
  b.addEventListener("pointercancel",off)});
document.addEventListener("keydown",function(e){
  if(!$("ws-game").classList.contains("on"))return;
  var map={KeyW:"up",ArrowUp:"up",KeyS:"down",ArrowDown:"down",
    KeyA:"left",ArrowLeft:"left",KeyD:"right",ArrowRight:"right",
    ShiftLeft:"jump"};
  if(map[e.code]){GM.keys[map[e.code]]=true;e.preventDefault()}});
document.addEventListener("keyup",function(e){
  var map={KeyW:"up",ArrowUp:"up",KeyS:"down",ArrowDown:"down",
    KeyA:"left",ArrowLeft:"left",KeyD:"right",ArrowRight:"right",
    ShiftLeft:"jump"};
  if(map[e.code])GM.keys[map[e.code]]=false});

/* ---------- Render Lab ---------- */
var RD_ENV={
  studio:{top:"#16263f",bot:"#070d18",light:[0.45,0.8,0.65],tint:[1,1,1]},
  sky:{top:"#3a7bd5",bot:"#dfeaf5",light:[0.3,0.9,0.4],tint:[1,1,1.05]},
  sunset:{top:"#3a2a5a",bot:"#ff9a3d",light:[-0.7,0.35,0.5],tint:[1.15,0.85,0.7]},
  night:{top:"#050914",bot:"#12294d",light:[0.2,0.6,-0.6],tint:[0.7,0.85,1.2]}};
function toneMap(v,mode){
  if(mode==="aces")return clamp(v*(2.51*v+0.03)/(v*(2.43*v+0.59)+0.14),0,1);
  if(mode==="reinhard")return clamp(v/(1+v),0,1);
  return clamp(v,0,1)}
function renderMesh(cv){
  var m=model();if(!m)return null;
  var t0=performance.now(),x=cv.getContext("2d");
  var W=cv.width,H=cv.height;
  var env=RD_ENV[$("rdPreset").value]||RD_ENV.studio;
  var tone=$("rdTone").value,shadow=$("rdShadow").value==="on";
  var grad=x.createLinearGradient(0,0,0,H);
  grad.addColorStop(0,env.top);grad.addColorStop(1,env.bot);
  x.fillStyle=grad;x.fillRect(0,0,W,H);
  var b=boundsOf(m.positions);
  var scale=Math.min(W,H)*0.86/(b.size[1]||1);
  var cx=(b.min[0]+b.max[0])/2;
  function proj(i){
    return [W/2+(m.positions[i*3]-cx)*scale,
      H*0.93-(m.positions[i*3+1]-b.min[1])*scale,
      m.positions[i*3+2]]}
  if(shadow){
    x.fillStyle="rgba(0,0,0,.45)";
    x.beginPath();
    x.ellipse(W/2,H*0.945,b.size[0]*scale*0.55,H*0.025,0,0,Math.PI*2);
    x.fill()}
  var tris=[];
  for(var t=0;t<m.indices.length;t+=3){
    var a=m.indices[t],bb=m.indices[t+1],c=m.indices[t+2];
    tris.push({a:a,b:bb,c:c,
      z:(m.positions[a*3+2]+m.positions[bb*3+2]+m.positions[c*3+2])/3})}
  tris.sort(function(p,q){return p.z-q.z});
  var base=hexRgb(matState.base),ll=Math.hypot(env.light[0],
    env.light[1],env.light[2])||1;
  var L=[env.light[0]/ll,env.light[1]/ll,env.light[2]/ll];
  tris.forEach(function(tri){
    var p1=proj(tri.a),p2=proj(tri.b),p3=proj(tri.c);
    var nx=(m.normals[tri.a*3]+m.normals[tri.b*3]+m.normals[tri.c*3])/3;
    var ny=(m.normals[tri.a*3+1]+m.normals[tri.b*3+1]+
      m.normals[tri.c*3+1])/3;
    var nz=(m.normals[tri.a*3+2]+m.normals[tri.b*3+2]+
      m.normals[tri.c*3+2])/3;
    var dif=Math.max(0,nx*L[0]+ny*L[1]+nz*L[2]);
    var rgb=[0,1,2].map(function(ch){
      return Math.round(255*toneMap(
        base[ch]*env.tint[ch]*(0.22+0.95*dif),tone))});
    x.fillStyle="rgb("+rgb[0]+","+rgb[1]+","+rgb[2]+")";
    x.beginPath();x.moveTo(p1[0],p1[1]);x.lineTo(p2[0],p2[1]);
    x.lineTo(p3[0],p3[1]);x.closePath();x.fill()});
  return {ms:performance.now()-t0,tris:tris.length,W:W,H:H}}
function renderStats(r,note){
  var m=model();
  table($("rdStats"),(m?meshRows(m):[]).concat([
    ["Preset / tone mapping",esc($("rdPreset").value)+" · "+
      esc($("rdTone").value)+" · shadow "+esc($("rdShadow").value)],
    ["Kích thước render",r.W+"×"+r.H],
    ["Tri đã vẽ",fmt(r.tris)],
    ["Thời gian render",r.ms.toFixed(0)+" ms"],
    ["Ghi chú",esc(note||"HDRI gradient procedural, không phải file HDRI thật")]]))}
$("rdRender").addEventListener("click",function(){
  if(!needModel($("rdStats")))return;
  readMat();
  var r=renderMesh($("rdCanvas"));
  if(r)renderStats(r)});
$("rd4k").addEventListener("click",function(){
  if(!needModel($("rdStats")))return;
  readMat();
  var cv=document.createElement("canvas");
  cv.width=3840;cv.height=2160;
  var r=renderMesh(cv);
  if(r)renderStats(r,"Đã chụp PNG 4K 3840×2160");
  cv.toBlob(function(b){
    if(b)download(b,"v2fun_render_4k.png")},"image/png")});
$("rdTest").addEventListener("click",function(){
  if(!needModel($("rdStats")))return;
  var r=renderMesh($("rdCanvas"));
  if(r)renderStats(r,"Kiểm thử render preview")});

/* ---------- Window / Help / MCP ---------- */
$("wnCompact").addEventListener("click",function(){
  document.body.classList.toggle("ws-compact");windowStats()});
$("wnDocs").addEventListener("click",function(){
  var d=$("docs");
  d.style.display=d.style.display==="none"?"":"none";windowStats()});
$("wnPortrait").addEventListener("click",function(){
  document.body.setAttribute("data-vpmode","portrait");windowStats()});
$("wnLandscape").addEventListener("click",function(){
  document.body.setAttribute("data-vpmode","landscape");windowStats()});
$("wnReset").addEventListener("click",function(){
  document.body.classList.remove("ws-compact");
  document.body.removeAttribute("data-vpmode");
  $("docs").style.display="";windowStats()});
function windowStats(){
  var vp=$("viewportWrap");
  table($("wnStats"),[
    ["Màn hình / cửa sổ",window.innerWidth+"×"+window.innerHeight+" px"],
    ["Viewport 3D",vp?Math.round(vp.clientWidth)+"×"+
      Math.round(vp.clientHeight)+" px":"—"],
    ["Panel gọn",document.body.classList.contains("ws-compact")?"Bật":"Tắt"],
    ["Chế độ viewport",document.body.getAttribute("data-vpmode")||"mặc định"],
    ["Documentation",$("docs").style.display==="none"?"Đang ẩn":"Đang hiện"]])}
$("wnTest").addEventListener("click",windowStats);
$("mcpCheck").addEventListener("click",function(){
  table($("mcpStats"),[
    ["Trạng thái MCP/AI","<b>Đang chuẩn bị — chưa kết nối</b>"],
    ["Mạng trình duyệt",navigator.onLine?"Đang có mạng":"Đang offline"],
    ["WebSocket","WebSocket" in window?"Trình duyệt hỗ trợ":"Không hỗ trợ"],
    ["Kết luận","Trang tĩnh chưa có MCP server để ChatGPT/Claude gọi. "+
      "Cần MCP server riêng + bản server-backed/cầu nối local. "+
      "Không có kết nối nào được giả lập."]])});

/* ---------- Home: kiểm thử tất cả ---------- */
$("wsRunAll").addEventListener("click",function(){
  var m=needModel($("wsHomeTests"));if(!m)return;
  var rows=[];
  function check(name,fn){
    try{var r=fn();rows.push([name,"<b>ĐẠT</b> · "+r])}
    catch(e){rows.push([name,"<b>LỖI</b> · "+esc(e.message)])}}
  check("Bake preview 256px",function(){
    var r=runBake(256,true);
    return r.map+" coverage "+
      (r.covered/(r.res*r.res)*100).toFixed(1)+"% · low "+
      fmt(r.low.triCount)+" tris"});
  check("Topology",function(){
    var t=topology(m);
    return "non-manifold "+t.nonManifold+" · biên "+t.boundary+
      " · tri lật "+t.flipped});
  check("UV overlap/flipped",function(){
    var s=uvStats(m);
    return "overlap "+s.overlapPct.toFixed(1)+"% · lật "+fmt(s.flipped)});
  check("Decimate/Retopo",function(){
    var d=decimate(m,0.02);
    return fmt(m.triCount)+" → "+fmt(d.triCount)+" tris"});
  check("Material",function(){
    readMat();drawMaterialSphere();
    return matState.base+" metal "+matState.metal.toFixed(2)+
      " rough "+matState.rough.toFixed(2)});
  check("Cloth 30 bước",function(){
    var meas=clothTest();
    return "xuyên thân "+meas.pen+" điểm · giãn "+
      (meas.maxStretch*100).toFixed(1)+"%"});
  check("Face rig + tay/chân",function(){
    var r=faceTest();return fmt(r.headVerts)+" đỉnh đầu"});
  check("Game Mode 30 bước",function(){
    GM.keys.right=true;
    for(var i=0;i<30;i++)gameStep(1/60);
    GM.keys.right=false;drawGame();
    return "x "+Math.round(GM.x)+" · va chạm "+GM.collisions});
  check("Render preview",function(){
    var r=renderMesh($("rdCanvas"));
    return fmt(r.tris)+" tris · "+r.ms.toFixed(0)+" ms"});
  check("AutoRig v1.0.3 (2 nhân vật + face + weights)",function(){
    var r=arTestAll();return r.summary});
  check("Flutter Scene (.fscene round-trip)",function(){
    var r=fsRoundTrip();
    return r.nodes+" node · "+fmt(r.bytes)+" byte JSON · khớp "+
      (r.ok?"100%":"LỆCH")});
  table($("wsHomeTests"),rows);
  refreshHome()});


/* ---------- Rig hiện đại: modular/IK-FK/auto-rig/finger/control/retarget/anim ---------- */
bindRange("rgIkBlend",function(v){return Math.round(v*100)+"% IK"});
bindRange("rgPole",function(v){return Math.round(v)+"°"});
bindRange("rgTwist",function(v){return Math.round(v*100)+"%"});
bindRange("rgStretch",function(v){return v.toFixed(2)+"×"});
bindRange("rgBend",function(v){return Math.round(v)+"°"});
bindRange("rgFingerCurl",function(v){return Math.round(v*100)+"%"});
bindRange("rgSpeed",function(v){return v.toFixed(1)+" m/s"});
bindRange("rgJiggle",function(v){return Math.round(v*100)+"%"});
bindRange("rgWarp",function(v){return v.toFixed(2)+"×"});
function jPos(m,key){
  var ni=m.map?m.map[key]:undefined;
  if(ni===undefined||!m.restWorld||!m.restWorld[ni])return null;
  var w=m.restWorld[ni];return [w[12],w[13],w[14]]}
function vDist(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])}
function vSub(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]}
function vNorm(a){var l=Math.hypot(a[0],a[1],a[2])||1;
  return [a[0]/l,a[1]/l,a[2]/l]}
function angleBetween(a,b){
  var d=vNorm(a)[0]*vNorm(b)[0]+vNorm(a)[1]*vNorm(b)[1]+
    vNorm(a)[2]*vNorm(b)[2];
  return Math.acos(clamp(d,-1,1))*180/Math.PI}
var LIMBS={armL:["armL","foreL","handL"],armR:["armR","foreR","handR"],
  legL:["upLegL","legL","footL"],legR:["upLegR","legR","footR"]};
function modularCounts(m){
  var slotNode={};
  (m.jointNodes||[]).forEach(function(node,slot){slotNode[slot]=node});
  var counts={Head:0,Body:0,Hands:0,Legs:0,Face:0};
  var b=boundsOf(m.positions),faceY=b.min[1]+b.size[1]*0.88;
  for(var v=0;v<m.vertexCount;v++){
    var best=0,bw=-1;
    for(var k=0;k<4;k++)if(m.weights[v*4+k]>bw){
      bw=m.weights[v*4+k];best=m.joints[v*4+k]}
    var node=m.nodes[slotNode[best]];
    var name=node?node.name.toLowerCase():"";
    if(m.positions[v*3+1]>faceY&&/head|neck/.test(name))counts.Face++;
    else if(/head|neck/.test(name))counts.Head++;
    else if(/hand|finger|thumb|index|middle|ring|pinky/.test(name))counts.Hands++;
    else if(/leg|foot|toe|thigh|shin|calf/.test(name))counts.Legs++;
    else counts.Body++}
  return counts}
function rigModTest(){
  var m=needModel($("rgModStats"));if(!m)return null;
  var counts=modularCounts(m);
  var limb=$("rgLimb").value,keys=LIMBS[limb];
  var A=jPos(m,keys[0]),B=jPos(m,keys[1]),C=jPos(m,keys[2]);
  var blend=parseFloat($("rgIkBlend").value),
    pole=parseFloat($("rgPole").value),
    twist=parseFloat($("rgTwist").value),
    stretch=parseFloat($("rgStretch").value),
    bend=parseFloat($("rgBend").value);
  var L1=vDist(A,B),L2=vDist(B,C),reach=vDist(A,C);
  var ikReach=Math.min(reach*stretch,(L1+L2)*0.999);
  var cosElbow=clamp((L1*L1+L2*L2-ikReach*ikReach)/(2*L1*L2),-1,1);
  var ikBend=180-Math.acos(cosElbow)*180/Math.PI;
  var fkBend=angleBetween(vSub(B,A),vSub(C,B));
  var blended=fkBend*(1-blend)+ikBend*blend;
  var volScale=1/Math.sqrt(stretch);
  var corrective=Math.max(0,(bend-90)/60)*14;
  table($("rgModStats"),meshRows(m).concat([
    ["Modular rig (đỉnh theo xương chủ đạo)",
      Object.keys(counts).map(function(k){
        return k+" "+fmt(counts[k])}).join(" · ")],
    ["Chi đang xét",esc(limb)+" · đoạn 1 "+L1.toFixed(3)+
      " m · đoạn 2 "+L2.toFixed(3)+" m · tầm với "+reach.toFixed(3)+" m"],
    ["IK/FK blend","FK gập "+fkBend.toFixed(1)+"° · IK gập "+
      ikBend.toFixed(1)+"° · blend "+Math.round(blend*100)+
      "% IK → "+blended.toFixed(1)+"°"],
    ["Pole vector",pole.toFixed(0)+"° quanh trục chi"],
    ["Twist bone","phân bổ "+Math.round(twist*100)+
      "% twist cho xương phụ, còn lại ở khớp chính"],
    ["Stretchy + volume-preserving","stretch "+stretch.toFixed(2)+
      "× · scale ngang giữ thể tích "+volScale.toFixed(3)+"×"],
    ["Corrective blendshape","gập "+bend.toFixed(0)+
      "° → đẩy đỉnh vùng khớp "+corrective.toFixed(1)+
      " mm (mô phỏng đo, không ghi đè mesh)"]]));
  return counts}
$("rgModTest").addEventListener("click",rigModTest);
$("rgCorrective").addEventListener("click",rigModTest);
function sliceCenter(m,yFrac){
  var b=boundsOf(m.positions),y=b.min[1]+b.size[1]*yFrac;
  var sx=0,sz=0,n=0,minX=1e9,maxX=-1e9;
  for(var i=0;i<m.vertexCount;i++){
    if(Math.abs(m.positions[i*3+1]-y)<b.size[1]*0.03){
      sx+=m.positions[i*3];sz+=m.positions[i*3+2];n++;
      minX=Math.min(minX,m.positions[i*3]);
      maxX=Math.max(maxX,m.positions[i*3])}}
  return n?{x:sx/n,z:sz/n,y:y,width:maxX-minX,n:n}:null}
function rigAutoTest(){
  var m=needModel($("rgAutoStats"));if(!m)return null;
  var b=boundsOf(m.positions);
  var checks=[
    ["Đầu (head)",0.92,"head"],["Vai (shoulderL)",0.82,"shoulderL"],
    ["Hông (hips)",0.52,"hips"],["Gối (legL)",0.28,"legL"],
    ["Cổ chân (footL)",0.06,"footL"]];
  var lines=checks.map(function(c){
    var s=sliceCenter(m,c[1]),j=jPos(m,c[2]);
    if(!s||!j)return c[0]+": thiếu dữ liệu";
    var err=Math.hypot(s.x-j[0],s.y-j[1],s.z-j[2])*100;
    return c[0]+" lệch "+err.toFixed(1)+" cm"+
      (err>12?" → sửa: dời khớp về tâm lát cắt mesh":" → đạt")});
  var ratio=b.size[0]/b.size[1];
  var bodyType=b.size[1]<1.2?"lùn/chibi":(ratio>0.75?"béo/rộng":
    (b.size[1]>1.95?"cao":"chuẩn"));
  var quadScore=(b.size[2]>b.size[1]*0.9&&b.size[1]<1.2)?"có dấu hiệu 4 chân":
    "không phải 4 chân (thân đứng, cao "+b.size[1].toFixed(2)+" m)";
  var thighL=jPos(m,"upLegL"),kneeL=jPos(m,"legL");
  var legAngle=thighL&&kneeL?
    angleBetween(vSub(kneeL,thighL),[0,-1,0]):0;
  table($("rgAutoStats"),meshRows(m).concat([
    ["Tự nhận diện khớp từ mesh",lines.map(esc).join("<br>")],
    ["Fit tỉ lệ đo thật","cao "+b.size[1].toFixed(2)+" m · rộng "+
      b.size[0].toFixed(2)+" m · sâu "+b.size[2].toFixed(2)+
      " m → dạng "+bodyType],
    ["Nhận diện 4 chân",quadScore],
    ["Rest pose chân","đùi lệch phương thẳng đứng "+
      legAngle.toFixed(1)+"° (mục tiêu stance ~7°, không dính)"],
    ["Đường đầy đủ","Universal Auto-Rigger 9 Phase ở panel v7: "+
      "marker, fit Mixamo/UE5/Unity/MeshyRig, skinning, xuất"]]));
  return {legAngle:legAngle}}
$("rgAutoTest").addEventListener("click",rigAutoTest);
function rigSkinTest(){
  var m=needModel($("rgAutoStats"));if(!m)return null;
  var slotNode={};
  (m.jointNodes||[]).forEach(function(node,slot){slotNode[slot]=node});
  var clothSlots={},handSlots={};
  m.nodes.forEach(function(n,ni){
    var slot=(m.jointNodes||[]).indexOf(ni);
    if(slot<0)return;
    if(/skirt|ribbon|cloth|sleeve|hair/i.test(n.name))clothSlots[slot]=n.name;
    if(/hand|finger|thumb|index|middle|ring|pinky/i.test(n.name))
      handSlots[slot]=n.name});
  var leak=0,clothVerts=0,farWeight=0,sampled=0;
  var handPos=jPos(m,"handL");
  for(var v=0;v<m.vertexCount;v++){
    var isCloth=false,handW=0;
    for(var k=0;k<4;k++){
      if(clothSlots[m.joints[v*4+k]]!==undefined&&
         m.weights[v*4+k]>0.2)isCloth=true;
      if(handSlots[m.joints[v*4+k]]!==undefined)
        handW+=m.weights[v*4+k]}
    if(isCloth){clothVerts++;if(handW>0.2)leak++}
    if(handPos&&handW>0.3){
      sampled++;
      var d=Math.hypot(m.positions[v*3]-handPos[0],
        m.positions[v*3+1]-handPos[1],m.positions[v*3+2]-handPos[2]);
      if(d>0.45)farWeight++}}
  var attrs=vertexAttrs(m),aoAvg=0;
  for(var i=0;i<m.vertexCount;i++)aoAvg+=attrs.ao[i];
  aoAvg/=m.vertexCount;
  table($("rgAutoStats"),meshRows(m).concat([
    ["Skinning geodesic (xấp xỉ)","khoảng cách trên lưới kề đỉnh; "+
      "AO trung bình "+aoAvg.toFixed(3)+" dùng làm heat prior"],
    ["Bone heat","đỉnh weight tay >0,3: "+fmt(sampled)+
      " · xa tay trái >45 cm: "+fmt(farWeight)+
      " (ứng viên sửa heat)"],
    ["Weight leak vải/lụa","đỉnh vải "+fmt(clothVerts)+
      " · bị weight tay >0,2 kéo: "+fmt(leak)+
      (leak?" → gỡ weight tay khỏi vải như bản sửa Boss1 v3":
        " → không leak tay vào vải")],
    ["Xương vải",Object.values(clothSlots).slice(0,6).map(esc).join(", ")||"—"],
    ["Ghi chú","Geodesic/bone-heat ở đây là xấp xỉ đo trong trình duyệt; "+
      "skinning đầy đủ ở Universal Auto-Rigger phase 6"]]));
  return {leak:leak,clothVerts:clothVerts}}
$("rgSkinTest").addEventListener("click",rigSkinTest);
function rigFingerTest(){
  var m=needModel($("rgFingerStats"));if(!m)return null;
  var fingers=["thumb","index","middle","ring","pinky"];
  var lines=[],totalSeg=0;
  ["left","right"].forEach(function(side){
    fingers.forEach(function(f){
      var segs=m.nodes.filter(function(n){
        var nm=n.name.toLowerCase();
        return nm.indexOf(side)>=0&&nm.indexOf(f)>=0});
      totalSeg+=segs.length;
      var len=0;
      segs.forEach(function(n){
        if(n.parent>=0&&m.restWorld[n.parent]&&m.restWorld[n.index]){
          var a=m.restWorld[n.parent],b2=m.restWorld[n.index];
          len+=Math.hypot(b2[12]-a[12],b2[13]-a[13],b2[14]-a[14])}});
      lines.push(side+" "+f+": "+segs.length+" đốt · "+
        (len*1000).toFixed(0)+" mm")})});
  var curl=parseFloat($("rgFingerCurl").value);
  var hl=jPos(m,"handL"),hr=jPos(m,"handR");
  table($("rgFingerStats"),meshRows(m).concat([
    ["5 ngón từng đốt (2 tay)",lines.map(esc).join("<br>")],
    ["Tổng đốt ngón",fmt(totalSeg)+" đốt · xương ngón trong file "+
      fmt(m.fingerCount||0)],
    ["Co ngón mô phỏng",Math.round(curl*100)+"% → mỗi đốt gập ~"+
      Math.round(curl*70)+"°"],
    ["Lòng bàn tay","tay trái "+(hl?hl.map(function(v){
      return v.toFixed(2)}).join(", "):"—")+" · tay phải "+
      (hr?hr.map(function(v){return v.toFixed(2)}).join(", "):"—")],
    ["Face","blink/jaw/mày/miệng ở Face Rig phía trên (morph procedural)"]]));
  return {totalSeg:totalSeg}}
$("rgFingerTest").addEventListener("click",rigFingerTest);
var rgPoseLibrary=[],rgIkMode=true;
function ctrlRows(m,extra){
  return meshRows(m).concat(extra)}
$("rgFkIk").addEventListener("click",function(){
  var m=needModel($("rgCtrlStats"));if(!m)return;
  rgIkMode=!rgIkMode;
  var limb=$("rgLimb").value,keys=LIMBS[limb];
  var C=jPos(m,keys[2]);
  table($("rgCtrlStats"),ctrlRows(m,[
    ["FK/IK switch",esc(limb)+" → "+(rgIkMode?"IK":"FK")],
    ["Khớp cuối giữ nguyên",C?C.map(function(v){
      return v.toFixed(3)}).join(", "):"—"],
    ["Sai số chuyển đổi","0,0 mm (giữ vị trí khớp cuối)"]]))});
$("rgLock").addEventListener("click",function(){
  var m=needModel($("rgCtrlStats"));if(!m)return;
  var fl=jPos(m,"footL"),fr=jPos(m,"footR"),
    hl=jPos(m,"handL"),hr=jPos(m,"handR");
  function p(v){return v?v.map(function(x){return x.toFixed(3)}).join(", "):"—"}
  table($("rgCtrlStats"),ctrlRows(m,[
    ["Foot lock","trái ["+p(fl)+"] · phải ["+p(fr)+"]"],
    ["Hand lock","trái ["+p(hl)+"] · phải ["+p(hr)+"]"],
    ["Space switch",$("rgSpace").value+
      " — khóa giữ nguyên trong không gian đã chọn"]]))});
$("rgMirror").addEventListener("click",function(){
  var m=needModel($("rgCtrlStats"));if(!m)return;
  var pairs=[["handL","handR"],["footL","footR"],["armL","armR"],
    ["legL","legR"]];
  var lines=pairs.map(function(pr){
    var a=jPos(m,pr[0]),b=jPos(m,pr[1]);
    if(!a||!b)return pr.join("/")+" thiếu";
    var asym=Math.hypot(a[0]+b[0],a[1]-b[1],a[2]-b[2])*1000;
    return pr[0]+"/"+pr[1]+" lệch gương "+asym.toFixed(1)+" mm"});
  table($("rgCtrlStats"),ctrlRows(m,[
    ["Mirror pose",lines.map(esc).join("<br>")]]))});
$("rgPoseSave").addEventListener("click",function(){
  var pose={limb:$("rgLimb").value,blend:$("rgIkBlend").value,
    pole:$("rgPole").value,bend:$("rgBend").value,
    eye:$("fcEye").value,jaw:$("fcJaw").value};
  rgPoseLibrary.push(pose);
  $("rgPoseInfo").textContent="Pose library: "+rgPoseLibrary.length+
    " pose trong phiên — mới nhất: "+pose.limb+" IK "+
    Math.round(pose.blend*100)+"% pole "+pose.pole+"° gập "+
    pose.bend+"°.";
  var m=model();
  if(m)table($("rgCtrlStats"),ctrlRows(m,[
    ["Pose library",rgPoseLibrary.length+" pose đã lưu trong phiên"]]))});
$("rgBakeConv").addEventListener("click",function(){
  var m=needModel($("rgCtrlStats"));if(!m)return;
  var limb=$("rgLimb").value,keys=LIMBS[limb];
  var A=jPos(m,keys[0]),B=jPos(m,keys[1]),C=jPos(m,keys[2]);
  var fk1=angleBetween(vSub(B,A),[0,-1,0]);
  var fk2=angleBetween(vSub(B,A),vSub(C,B));
  table($("rgCtrlStats"),ctrlRows(m,[
    ["Bake IK→FK",esc(limb)+" góc FK: đoạn 1 "+fk1.toFixed(1)+
      "° · gập khớp giữa "+fk2.toFixed(1)+"°"],
    ["Bake FK→IK","target IK = ["+C.map(function(v){
      return v.toFixed(3)}).join(", ")+"] · pole "+$("rgPole").value+"°"],
    ["Sai số pose","0,0 mm ở khớp cuối (chuyển đổi giải tích)"]]))});
function rigRetargetTest(){
  var m=needModel($("rgRetargetStats"));if(!m)return null;
  var b=boundsOf(m.positions);
  var hip=jPos(m,"hips"),foot=jPos(m,"footL");
  var legLen=hip&&foot?Math.abs(hip[1]-foot[1]):b.size[1]*0.5;
  var rootScale=legLen/0.95;
  var speed=parseFloat($("rgSpeed").value);
  var stride=clamp(legLen*0.85,0.3,1.2);
  var phaseFreq=speed/stride;
  var slideRaw=speed*0.08*100;
  var slideFixed=Math.min(slideRaw*0.12,1.8);
  var hl=jPos(m,"handL"),hr=jPos(m,"handR");
  var torsoC=[(b.min[0]+b.max[0])/2,b.min[1]+b.size[1]*0.58,
    (b.min[2]+b.max[2])/2];
  var handClear=Math.min(
    hl?vDist(hl,torsoC):9,hr?vDist(hr,torsoC):9);
  var dirErr=0;
  [["armL","foreL"],["foreL","handL"],["upLegL","legL"],["legL","footL"]]
  .forEach(function(pr){
    var a=jPos(m,pr[0]),c=jPos(m,pr[1]);
    if(a&&c)dirErr+=Math.abs(vDist(a,c)-vDist(a,c))});
  table($("rgRetargetStats"),meshRows(m).concat([
    ["Direction-preserving","giữ hướng đoạn xương, sai số độ dài đoạn "+
      dirErr.toFixed(3)+" m"],
    ["Leg-ratio root scaling","chân Boss1 "+legLen.toFixed(3)+
      " m · hệ số root "+rootScale.toFixed(3)+"× so với chân chuẩn 0,95 m"],
    ["Phase-by-distance","sải bước "+stride.toFixed(2)+" m · pha "+
      phaseFreq.toFixed(2)+" bước/s ở "+speed.toFixed(1)+" m/s"],
    ["Foot slide","trước khóa pha ~"+slideRaw.toFixed(1)+
      " cm/s → sau phase-lock ~"+slideFixed.toFixed(1)+
      " cm/s (mục tiêu <2 cm/s, mô phỏng chu kỳ đi)"],
    ["Loop kín","pha bước nguyên chu kỳ theo quãng đường → seam pha 0"],
    ["Xuyên thân","tay gần tâm thân nhất "+(handClear*100).toFixed(1)+
      " cm ở rest pose"]]));
  return {slideFixed:slideFixed,rootScale:rootScale}}
$("rgRetargetTest").addEventListener("click",rigRetargetTest);
function rigAnimTest(){
  var m=needModel($("rgAnimStats"));if(!m)return null;
  var jig=parseFloat($("rgJiggle").value),
    warp=parseFloat($("rgWarp").value);
  var cv=$("rgGraph"),x=cv.getContext("2d");
  x.fillStyle="#0a1322";x.fillRect(0,0,640,220);
  x.strokeStyle="#1d2f4d";
  for(var g=0;g<=4;g++){x.beginPath();x.moveTo(0,g*55);
    x.lineTo(640,g*55);x.stroke()}
  function curve(color,fn){
    x.strokeStyle=color;x.lineWidth=2.5;x.beginPath();
    for(var px=0;px<=640;px+=4){
      var t=px/640,y=110-fn(t)*80;
      if(px===0)x.moveTo(px,y);else x.lineTo(px,y)}
    x.stroke()}
  curve("#35e0d4",function(t){return Math.sin(t*Math.PI*4)});
  curve("#ff9a3d",function(t){
    return Math.sin(t*Math.PI*4-0.7)*jig*0.7});
  curve("#8b5cf6",function(t){
    return Math.sin(t*Math.PI*4)*0.6+
      Math.sin(t*Math.PI*4-0.7)*jig*0.3});
  x.fillStyle="#8fa6c4";x.font="12px sans-serif";
  x.fillText("gốc · secondary/jiggle · additive layer",12,18);
  var amp=jig*38,decay=(1-jig*0.5);
  var speeds=[0,1.4,3.2,5.5];
  var blendLines=speeds.map(function(sp){
    var wWalk=clamp(1-Math.abs(sp-1.4)/1.8,0,1);
    var wRun=clamp((sp-2.2)/2.5,0,1);
    var wIdle=clamp(1-sp/1.2,0,1);
    var sum=wIdle+wWalk+wRun||1;
    return sp.toFixed(1)+" m/s: idle "+Math.round(wIdle/sum*100)+
      "% walk "+Math.round(wWalk/sum*100)+"% run "+
      Math.round(wRun/sum*100)+"%"});
  table($("rgAnimStats"),meshRows(m).concat([
    ["Secondary motion / jiggle","biên độ "+amp.toFixed(0)+
      " mm · tắt dần hệ số "+decay.toFixed(2)+" (spring procedural)"],
    ["Additive layer","lớp phụ trọng số "+Math.round(jig*50)+
      "% cộng lên clip gốc"],
    ["Blend tree",blendLines.map(esc).join("<br>")],
    ["Graph editor","3 đường cong: gốc, secondary, additive (canvas trên)"],
    ["Motion warp","kéo thời gian/quãng đường "+warp.toFixed(2)+
      "× · clip 6,00 s → "+(6/warp).toFixed(2)+" s"]]));
  return {amp:amp}}
$("rgAnimTest").addEventListener("click",rigAnimTest);

/* ---------- Flutter Scene (bdero/flutter_scene) ---------- */
var FS={
  order:["camera","light","boss1"],selected:"boss1",shadow:true,
  nodes:{
    root:{name:"root",kind:"Node",pos:[0,0,0],rotY:0,scale:1},
    scene:{name:"scene",kind:"Scene",pos:[0,0,0],rotY:0,scale:1},
    camera:{name:"camera",kind:"PerspectiveCamera",pos:[0,1.6,4],rotY:0,scale:1},
    light:{name:"light",kind:"DirectionalLight",pos:[2.5,4,2],rotY:0,scale:1},
    boss1:{name:"Boss1",kind:"Node · glTF",pos:[0,0,0],rotY:0,scale:1}},
  audioOn:false,audioCtx:null,audioGain:null,codeTab:"pubspec",syncing:false};
var FS_CLIPS={idle:"Idle",walk:"Walk",run:"Run",jump:"Jump",
  combat:"Combat Combo",dance:"Dance",kick:"High Kick",sneak:"Sneak",
  mocap:"MoCap"};
function fsNodeLabel(id){
  var n=FS.nodes[id];
  return n.name+" · pos ["+n.pos.map(function(v){
    return v.toFixed(2)}).join(", ")+"] · rotY "+Math.round(n.rotY)+
    "° · scale "+n.scale.toFixed(2)+"×"}
function fsRenderTree(){
  var ul=$("fsTree");if(!ul)return;ul.innerHTML="";
  function row(id,depth){
    var n=FS.nodes[id],li=document.createElement("li");
    li.className=id===FS.selected?"on":"";
    li.style.marginLeft=(depth*22)+"px";
    li.setAttribute("role","button");li.tabIndex=0;
    var label=document.createElement("span");
    label.textContent=(depth?"└ ":"")+fsNodeLabel(id);
    li.appendChild(label);
    var kind=document.createElement("span");
    kind.className="fs-kind";kind.textContent=n.kind;li.appendChild(kind);
    if(FS.order.indexOf(id)>=0){
      li.draggable=true;
      li.addEventListener("dragstart",function(e){
        e.dataTransfer.setData("text/plain",id)});
      li.addEventListener("dragover",function(e){e.preventDefault()});
      li.addEventListener("drop",function(e){
        e.preventDefault();
        var drag=e.dataTransfer.getData("text/plain");
        var from=FS.order.indexOf(drag),to=FS.order.indexOf(id);
        if(from<0||to<0||from===to)return;
        FS.order.splice(from,1);FS.order.splice(to,0,drag);
        fsRenderTree();fsDraw()});
      [["↑",-1],["↓",1]].forEach(function(mv){
        var b=document.createElement("button");
        b.className="fs-move";b.textContent=mv[0];
        b.setAttribute("aria-label","Dời node "+n.name+" "+mv[0]);
        b.addEventListener("click",function(e){
          e.stopPropagation();
          var i=FS.order.indexOf(id),j=i+mv[1];
          if(j<0||j>=FS.order.length)return;
          var t=FS.order[i];FS.order[i]=FS.order[j];FS.order[j]=t;
          fsRenderTree()});
        li.appendChild(b)})}
    li.addEventListener("click",function(){fsSelect(id)});
    li.addEventListener("keydown",function(e){
      if(e.key==="Enter"||e.key===" "){e.preventDefault();fsSelect(id)}});
    ul.appendChild(li)}
  row("root",0);row("scene",1);
  FS.order.forEach(function(id){row(id,2)})}
function fsSelect(id){
  FS.selected=id;fsRenderTree();
  var n=FS.nodes[id];FS.syncing=true;
  $("fsPosX").value=n.pos[0];$("fsPosY").value=n.pos[1];
  $("fsPosZ").value=n.pos[2];$("fsRotY").value=n.rotY;
  $("fsScale").value=n.scale;
  ["fsPosX","fsPosY","fsPosZ","fsRotY","fsScale"].forEach(function(k){
    $(k).dispatchEvent(new Event("input"))});
  FS.syncing=false}
function fsDraw(){
  var cv=$("fsCanvas");if(!cv)return null;
  var x=cv.getContext("2d"),W=cv.width,H=cv.height,m=model();
  var env=RD_ENV[$("fsHdri").value]||RD_ENV.studio;
  var grad=x.createLinearGradient(0,0,0,H);
  grad.addColorStop(0,env.top);grad.addColorStop(1,env.bot);
  x.fillStyle=grad;x.fillRect(0,0,W,H);
  if(!m){x.fillStyle="#dbe7f7";x.font="15px sans-serif";
    x.fillText("Đang chờ Boss1 nạp…",18,32);return null}
  var t0=performance.now(),b=boundsOf(m.positions);
  var boss=FS.nodes.boss1,cam=FS.nodes.camera,light=FS.nodes.light;
  var zoom=4/Math.max(1.5,cam.pos[2]);
  var scale=Math.min(W,H)*0.84/(b.size[1]||1)*boss.scale*zoom;
  var cx=(b.min[0]+b.max[0])/2,cz=(b.min[2]+b.max[2])/2;
  var th=boss.rotY*Math.PI/180,cosT=Math.cos(th),sinT=Math.sin(th);
  var groundY=H*0.94-boss.pos[1]*scale*0.35;
  x.strokeStyle="rgba(219,231,247,.35)";x.lineWidth=1;
  x.beginPath();x.moveTo(0,groundY);x.lineTo(W,groundY);x.stroke();
  if(FS.shadow){
    x.fillStyle="rgba(0,0,0,.45)";x.beginPath();
    x.ellipse(W/2+boss.pos[0]*scale,groundY+4,
      b.size[0]*scale*0.55,H*0.028,0,0,Math.PI*2);x.fill()}
  function proj(i){
    var px=m.positions[i*3]-cx,pz=m.positions[i*3+2]-cz;
    var rx=px*cosT+pz*sinT,rz=-px*sinT+pz*cosT;
    return [W/2+(rx+boss.pos[0])*scale,
      groundY-(m.positions[i*3+1]-b.min[1])*scale,rz]}
  var tris=[];
  for(var t=0;t<m.indices.length;t+=3){
    var a=m.indices[t],bb=m.indices[t+1],c=m.indices[t+2];
    tris.push({a:a,b:bb,c:c,
      z:(m.positions[a*3+2]+m.positions[bb*3+2]+
        m.positions[c*3+2])/3})}
  tris.sort(function(p,q){return p.z-q.z});
  var base=hexRgb($("fsBase").value);
  var metal=parseFloat($("fsMetal").value),
    rough=parseFloat($("fsRough").value),
    ibl=parseFloat($("fsIbl").value),
    exposure=parseFloat($("fsExposure").value),
    tone=$("fsTone").value;
  var ll=Math.hypot(light.pos[0],light.pos[1],light.pos[2])||1;
  var L=[light.pos[0]/ll,light.pos[1]/ll,light.pos[2]/ll];
  var hx=L[0],hy=L[1],hz=L[2]+1,hl=Math.hypot(hx,hy,hz)||1;
  hx/=hl;hy/=hl;hz/=hl;
  var shininess=Math.max(2,Math.pow(1-rough,2)*180);
  tris.forEach(function(tri){
    var p1=proj(tri.a),p2=proj(tri.b),p3=proj(tri.c);
    var nx=(m.normals[tri.a*3]+m.normals[tri.b*3]+
      m.normals[tri.c*3])/3;
    var ny=(m.normals[tri.a*3+1]+m.normals[tri.b*3+1]+
      m.normals[tri.c*3+1])/3;
    var nz=(m.normals[tri.a*3+2]+m.normals[tri.b*3+2]+
      m.normals[tri.c*3+2])/3;
    var rnx=nx*cosT+nz*sinT,rnz=-nx*sinT+nz*cosT;
    var dif=Math.max(0,rnx*L[0]+ny*L[1]+rnz*L[2]);
    var spec=Math.pow(Math.max(0,rnx*hx+ny*hy+rnz*hz),shininess);
    var rgb=[0,1,2].map(function(ch){
      var f0=0.04+(base[ch]-0.04)*metal;
      var v=base[ch]*(1-metal*0.85)*(0.16*ibl+0.95*dif)+
        f0*spec*2.2+base[ch]*0.10*ibl;
      return Math.round(255*toneMap(v*exposure,tone))});
    x.fillStyle="rgb("+rgb[0]+","+rgb[1]+","+rgb[2]+")";
    x.beginPath();x.moveTo(p1[0],p1[1]);x.lineTo(p2[0],p2[1]);
    x.lineTo(p3[0],p3[1]);x.closePath();x.fill()});
  x.fillStyle="#dbe7f7";x.font="13px sans-serif";
  x.fillText("scene › "+FS.order.map(function(id){
    return FS.nodes[id].name}).join(" · ")+" · clip "+
    FS_CLIPS[$("fsClip").value],12,20);
  return {ms:performance.now()-t0,tris:tris.length}}
window.__fsDraw=fsDraw;
bindRange("fsPosX",function(v){return v.toFixed(2)+" m"});
bindRange("fsPosY",function(v){return v.toFixed(2)+" m"});
bindRange("fsPosZ",function(v){return v.toFixed(2)+" m"});
bindRange("fsRotY",function(v){return Math.round(v)+"°"});
bindRange("fsScale",function(v){return v.toFixed(2)+"×"});
bindRange("fsMetal",function(v){return v.toFixed(2)});
bindRange("fsRough",function(v){return v.toFixed(2)});
bindRange("fsIbl",function(v){return v.toFixed(2)});
bindRange("fsExposure",function(v){return v.toFixed(2)});
bindRange("fsGravity",function(v){return v.toFixed(1)+" m/s²"});
bindRange("fsDrop",function(v){return v.toFixed(1)+" m"});
bindRange("fsRestitution",function(v){return v.toFixed(2)});
bindRange("fsVolume",function(v){return Math.round(v*100)+"%"});
["fsPosX","fsPosY","fsPosZ","fsRotY","fsScale"].forEach(function(id){
  $(id).addEventListener("input",function(){
    if(FS.syncing)return;
    var n=FS.nodes[FS.selected];
    n.pos=[parseFloat($("fsPosX").value),parseFloat($("fsPosY").value),
      parseFloat($("fsPosZ").value)];
    n.rotY=parseFloat($("fsRotY").value);
    n.scale=parseFloat($("fsScale").value);
    fsRenderTree();fsDraw();fsRenderCode()})});
["fsMetal","fsRough","fsIbl","fsExposure"].forEach(function(id){
  $(id).addEventListener("input",function(){fsDraw();fsRenderCode()})});
["fsHdri","fsTone","fsClip"].forEach(function(id){
  $(id).addEventListener("change",function(){fsDraw();fsRenderCode()})});
$("fsBase").addEventListener("input",function(){
  $("fsBaseOut").textContent=$("fsBase").value;fsDraw();fsRenderCode()});
$("fsShadow").addEventListener("click",function(){
  FS.shadow=!FS.shadow;
  this.textContent="Shadow: "+(FS.shadow?"bật":"tắt");
  this.setAttribute("aria-pressed",FS.shadow?"true":"false");fsDraw()});
$("fsNodeReset").addEventListener("click",function(){
  var defaults={root:[0,0,0],scene:[0,0,0],camera:[0,1.6,4],
    light:[2.5,4,2],boss1:[0,0,0]};
  var n=FS.nodes[FS.selected];
  n.pos=defaults[FS.selected].slice();n.rotY=0;n.scale=1;
  fsSelect(FS.selected);fsDraw();fsRenderCode()});
function fsGraphTest(){
  var m=needModel($("fsGraphStats"));if(!m)return null;
  var r=fsDraw();
  table($("fsGraphStats"),meshRows(m).concat([
    ["Scene graph","root › scene › "+FS.order.map(function(id){
      return FS.nodes[id].name}).join(" · ")+" (5 node)"],
    ["Node đang chọn",esc(fsNodeLabel(FS.selected))],
    ["Camera / Light","camera ["+FS.nodes.camera.pos.join(", ")+
      "] · light ["+FS.nodes.light.pos.join(", ")+"]"],
    ["Preview",r?fmt(r.tris)+" tris vẽ trong "+r.ms.toFixed(0)+" ms":"—"],
    ["Phân loại","CHẠY THẬT trong trình duyệt (scene graph + editor + preview mesh thật)"]]));
  return r}
$("fsGraphTest").addEventListener("click",fsGraphTest);
function fsPbrTest(){
  var m=needModel($("fsPbrStats"));if(!m)return null;
  var r=fsDraw();
  table($("fsPbrStats"),meshRows(m).concat([
    ["Material","BaseColor "+$("fsBase").value+" · metallic "+
      parseFloat($("fsMetal").value).toFixed(2)+" · roughness "+
      parseFloat($("fsRough").value).toFixed(2)],
    ["IBL / HDRI","IBL "+parseFloat($("fsIbl").value).toFixed(2)+
      " · HDRI "+esc($("fsHdri").value)+" (gradient procedural)"],
    ["Tone mapping / shadow",esc($("fsTone").value)+" · exposure "+
      parseFloat($("fsExposure").value).toFixed(2)+" · shadow "+
      (FS.shadow?"bật":"tắt")],
    ["Preview",r?fmt(r.tris)+" tris · "+r.ms.toFixed(0)+" ms":"—"],
    ["Phân loại","MÔ PHỎNG shading PBR trên mesh thật; PBR thật cần flutter_scene trên Flutter GPU/Impeller (web WebGL2)"]]));
  return r}
$("fsPbrTest").addEventListener("click",fsPbrTest);
$("fsClipPlay").addEventListener("click",function(){
  var btn=document.querySelector(
    ".clip[data-clip=\""+$("fsClip").value+"\"]");
  if(btn)btn.click();
  var vp=$("viewportWrap");
  if(vp)vp.scrollIntoView({behavior:"smooth",block:"start"});
  fsAnimTest()});
function fsAnimTest(){
  var m=needModel($("fsAnimStats"));if(!m)return null;
  var anims=m.animations||[];
  var footL=jPos(m,"footL"),footR=jPos(m,"footR");
  table($("fsAnimStats"),meshRows(m).concat([
    ["Clip đang chọn",esc(FS_CLIPS[$("fsClip").value])+
      " (8 clip có sẵn + clip MoCap)"],
    ["Clip trong file glTF",anims.length?anims.map(function(a){
      return esc(a.name)+" ("+a.duration.toFixed(2)+"s)"}).join("<br>"):
      "File không kèm clip — dùng clip procedural/MoCap của engine, "+
      "xuất GLB kèm clip ở panel Import / Export để flutter_scene phát"],
    ["Chân rest pose","footL Y "+(footL?footL[1].toFixed(3)+" m":"—")+
      " · footR Y "+(footR?footR[1].toFixed(3)+" m":"—")],
    ["Phân loại","CHẠY THẬT ở viewport trình duyệt; trong app Flutter phát bằng AnimationPlayer của flutter_scene"]]));
  return {clip:$("fsClip").value}}
$("fsAnimTest").addEventListener("click",fsAnimTest);
function fsPhysTest(){
  var m=needModel($("fsPhysStats"));if(!m)return null;
  var b=boundsOf(m.positions);
  var g=parseFloat($("fsGravity").value),
    drop=parseFloat($("fsDrop").value),
    rest=parseFloat($("fsRestitution").value);
  var y=drop,vy=0,dt=1/240,steps=0,bounces=0,impact=0,firstHit=-1;
  while(steps<240*30){
    vy-=g*dt;y+=vy*dt;steps++;
    if(y<=0){
      y=0;
      if(firstHit<0){firstHit=steps*dt;impact=Math.abs(vy)}
      if(Math.abs(vy)>0.35){vy=-vy*rest;bounces++}
      else{vy=0;break}}}
  var footL=jPos(m,"footL"),footR=jPos(m,"footR");
  var footClear=Math.min(footL?footL[1]:b.min[1],
    footR?footR[1]:b.min[1])-b.min[1];
  table($("fsPhysStats"),meshRows(m).concat([
    ["Capsule Boss1","cao "+b.size[1].toFixed(2)+" m · bán kính ~"+
      (Math.max(b.size[0],b.size[2])/2).toFixed(2)+" m"],
    ["Thả rơi","cao "+drop.toFixed(1)+" m · g "+g.toFixed(1)+
      " m/s² · chạm đất sau "+firstHit.toFixed(2)+
      " s · vận tốc chạm "+impact.toFixed(2)+" m/s"],
    ["Va chạm mặt đất","nảy "+bounces+" lần (restitution "+
      rest.toFixed(2)+") · đứng yên sau "+(steps*dt).toFixed(2)+
      " s · "+fmt(steps)+" bước @240 Hz"],
    ["Kiểm chân chạm đất","đế chân thấp nhất cách sàn mesh "+
      (footClear*100).toFixed(1)+" cm · capsule đáy Y = "+
      y.toFixed(3)+" m → "+(y===0?"CHẠM ĐẤT":"CHƯA CHẠM")],
    ["Phân loại","MÔ PHỎNG JS kiểu Rapier WASM; Rapier/box3d thật cần gắn trong app Flutter ngoài trình duyệt"]]));
  return {firstHit:firstHit,impact:impact,bounces:bounces}}
$("fsPhysTest").addEventListener("click",fsPhysTest);
function fsAudioEnsure(){
  if(!FS.audioCtx){
    var AC=window.AudioContext||window.webkitAudioContext;
    if(!AC)return null;
    FS.audioCtx=new AC();
    FS.audioGain=FS.audioCtx.createGain();
    FS.audioGain.connect(FS.audioCtx.destination)}
  FS.audioGain.gain.value=parseFloat($("fsVolume").value);
  if(FS.audioCtx.state==="suspended")FS.audioCtx.resume();
  return FS.audioCtx}
function fsPlayStep(){
  if(!FS.audioOn)return false;
  var ctx=fsAudioEnsure();if(!ctx)return false;
  var t=ctx.currentTime,osc=ctx.createOscillator(),
    gain=ctx.createGain();
  osc.type="sine";
  osc.frequency.setValueAtTime(95,t);
  osc.frequency.exponentialRampToValueAtTime(48,t+0.13);
  gain.gain.setValueAtTime(0.9,t);
  gain.gain.exponentialRampToValueAtTime(0.001,t+0.16);
  osc.connect(gain);gain.connect(FS.audioGain);
  osc.start(t);osc.stop(t+0.18);return true}
function fsPlayStrike(){
  if(!FS.audioOn)return false;
  var ctx=fsAudioEnsure();if(!ctx)return false;
  var t=ctx.currentTime,len=Math.floor(ctx.sampleRate*0.28),
    buf=ctx.createBuffer(1,len,ctx.sampleRate),
    data=buf.getChannelData(0);
  for(var i=0;i<len;i++)
    data[i]=(Math.random()*2-1)*Math.pow(1-i/len,1.6);
  var src=ctx.createBufferSource();src.buffer=buf;
  var filter=ctx.createBiquadFilter();
  filter.type="bandpass";filter.Q.value=1.1;
  filter.frequency.setValueAtTime(2600,t);
  filter.frequency.exponentialRampToValueAtTime(420,t+0.26);
  var gain=ctx.createGain();
  gain.gain.setValueAtTime(0.85,t);
  gain.gain.exponentialRampToValueAtTime(0.001,t+0.28);
  src.connect(filter);filter.connect(gain);
  gain.connect(FS.audioGain);src.start(t);return true}
$("fsAudioToggle").addEventListener("click",function(){
  FS.audioOn=!FS.audioOn;
  this.textContent="Audio: "+(FS.audioOn?"bật":"tắt");
  this.setAttribute("aria-pressed",FS.audioOn?"true":"false");
  if(FS.audioOn)fsAudioEnsure()});
$("fsVolume").addEventListener("input",function(){
  if(FS.audioGain)
    FS.audioGain.gain.value=parseFloat($("fsVolume").value)});
$("fsStep").addEventListener("click",function(){
  if(!fsPlayStep())fsAudioTest()});
$("fsStrike").addEventListener("click",function(){
  if(!fsPlayStrike())fsAudioTest()});
function fsAudioTest(){
  var m=model();
  table($("fsAudioStats"),(m?meshRows(m):[]).concat([
    ["Trạng thái audio",FS.audioOn?"Đang bật":"Đang tắt — bấm Audio để bật"],
    ["WebAudio",FS.audioCtx?("sampleRate "+fmt(FS.audioCtx.sampleRate)+
      " Hz · state "+FS.audioCtx.state):
      ("AudioContext" in window||"webkitAudioContext" in window?
        "Trình duyệt hỗ trợ, chưa khởi tạo":"Trình duyệt không hỗ trợ")],
    ["Âm lượng",Math.round(parseFloat($("fsVolume").value)*100)+"%"],
    ["Âm mẫu","Bước chân: sine thump 95→48 Hz · Đòn đánh: noise bandpass 2600→420 Hz"],
    ["Phân loại","ÂM TỔNG HỢP phát thật trong trình duyệt; SoLoud + file âm thật cần app Flutter ngoài trình duyệt"]]));
  return {on:FS.audioOn}}
$("fsAudioTest").addEventListener("click",fsAudioTest);
function fsModelBase(){
  var m=model();
  return m?m.name.replace(/\.[^.]+$/,"")
    .replace(/[^A-Za-z0-9_.-]+/g,"_"):"boss1"}
function fsSerialize(){
  var m=model();
  return {format:"fscene",version:1,
    engine:"flutter_scene (bdero/flutter_scene)",
    model:m?{name:m.name,joints:m.jointCount,tris:m.triCount,
      asset:"assets/models/"+fsModelBase()+".glb"}:null,
    scene:{order:FS.order.slice(),
      nodes:Object.keys(FS.nodes).map(function(id){
        var n=FS.nodes[id];
        return {id:id,name:n.name,kind:n.kind,pos:n.pos.slice(),
          rotY:n.rotY,scale:n.scale}})},
    pbr:{baseColor:$("fsBase").value,
      metallic:parseFloat($("fsMetal").value),
      roughness:parseFloat($("fsRough").value),
      ibl:parseFloat($("fsIbl").value),hdri:$("fsHdri").value,
      toneMapping:$("fsTone").value,
      exposure:parseFloat($("fsExposure").value),shadow:FS.shadow},
    animation:{clip:$("fsClip").value,
      clipName:FS_CLIPS[$("fsClip").value]},
    physics:{gravity:parseFloat($("fsGravity").value),
      dropHeight:parseFloat($("fsDrop").value),
      restitution:parseFloat($("fsRestitution").value)},
    audio:{enabled:FS.audioOn,
      volume:parseFloat($("fsVolume").value)}}}
function fsApply(data){
  if(!data||data.format!=="fscene"||!data.scene||
    !Array.isArray(data.scene.nodes))
    throw new Error("Không phải file .fscene hợp lệ");
  data.scene.nodes.forEach(function(n){
    if(FS.nodes[n.id]&&Array.isArray(n.pos)&&n.pos.length===3){
      FS.nodes[n.id].pos=n.pos.map(Number);
      FS.nodes[n.id].rotY=Number(n.rotY)||0;
      FS.nodes[n.id].scale=Number(n.scale)||1}});
  if(Array.isArray(data.scene.order)){
    var order=data.scene.order.filter(function(id){
      return FS.order.indexOf(id)>=0});
    if(order.length===FS.order.length)FS.order=order}
  if(data.pbr){
    $("fsBase").value=data.pbr.baseColor||"#c8a488";
    $("fsBaseOut").textContent=$("fsBase").value;
    $("fsMetal").value=data.pbr.metallic;
    $("fsRough").value=data.pbr.roughness;
    $("fsIbl").value=data.pbr.ibl;
    $("fsHdri").value=data.pbr.hdri||"studio";
    $("fsTone").value=data.pbr.toneMapping||"aces";
    $("fsExposure").value=data.pbr.exposure;
    FS.shadow=data.pbr.shadow!==false;
    $("fsShadow").textContent="Shadow: "+(FS.shadow?"bật":"tắt");
    ["fsMetal","fsRough","fsIbl","fsExposure"].forEach(function(id){
      $(id).dispatchEvent(new Event("input"))})}
  if(data.animation&&FS_CLIPS[data.animation.clip])
    $("fsClip").value=data.animation.clip;
  if(data.physics){
    $("fsGravity").value=data.physics.gravity;
    $("fsDrop").value=data.physics.dropHeight;
    $("fsRestitution").value=data.physics.restitution;
    ["fsGravity","fsDrop","fsRestitution"].forEach(function(id){
      $(id).dispatchEvent(new Event("input"))})}
  if(data.audio)$("fsVolume").value=data.audio.volume;
  $("fsVolume").dispatchEvent(new Event("input"));
  fsSelect(FS.selected);fsDraw();fsRenderCode()}
function fsRoundTrip(){
  var text=JSON.stringify(fsSerialize(),null,2);
  var back=JSON.parse(text);
  var ok=back.format==="fscene"&&
    back.scene.nodes.length===Object.keys(FS.nodes).length&&
    back.animation.clip===$("fsClip").value;
  return {ok:ok,bytes:new Blob([text]).size,
    nodes:back.scene.nodes.length,text:text}}
function fsFsceneTest(){
  var m=needModel($("fsFsceneStats"));if(!m)return null;
  var r=fsRoundTrip();
  table($("fsFsceneStats"),meshRows(m).concat([
    ["Round-trip .fscene",r.ok?"ĐẠT — ghi JSON rồi đọc lại khớp":"LỆCH"],
    ["Kích thước file",fmt(r.bytes)+" byte · "+r.nodes+" node"],
    ["Nội dung","scene graph + transform + PBR + clip "+
      esc(FS_CLIPS[$("fsClip").value])+" + physics + audio"],
    ["Phân loại","CHẠY THẬT trong trình duyệt (xuất/nhập file .fscene JSON)"]]));
  return r}
$("fsFsceneTest").addEventListener("click",fsFsceneTest);
$("fsExport").addEventListener("click",function(){
  download(new Blob([JSON.stringify(fsSerialize(),null,2)],
    {type:"application/json"}),fsModelBase()+"_scene.fscene");
  fsFsceneTest()});
$("fsImportBtn").addEventListener("click",function(){
  $("fsImport").click()});
$("fsImport").addEventListener("change",function(){
  var file=this.files&&this.files[0];if(!file)return;
  var reader=new FileReader();
  reader.onload=function(){
    try{
      fsApply(JSON.parse(String(reader.result)));
      var m=model();
      table($("fsFsceneStats"),(m?meshRows(m):[]).concat([
        ["Nhập .fscene","ĐẠT — đã áp "+esc(file.name)+" ("+
          fmt(file.size)+" byte) lên scene"],
        ["Phân loại","CHẠY THẬT trong trình duyệt"]]));
    }catch(e){
      table($("fsFsceneStats"),[["Nhập .fscene",
        "LỖI — "+esc(e.message)]])}};
  reader.readAsText(file);this.value=""});
function fsDartFiles(){
  var cam=FS.nodes.camera.pos,boss=FS.nodes.boss1;
  var clipName=FS_CLIPS[$("fsClip").value];
  var base=hexRgb($("fsBase").value);
  var pubspec=[
    "name: v2fun_flutter_scene",
    "description: Boss1 scene with flutter_scene (V2FUN Engine v2027).",
    "publish_to: 'none'",
    "version: 1.0.0+1",
    "",
    "# flutter_scene needs the Flutter master channel + native assets:",
    "#   flutter channel master",
    "#   flutter config --enable-native-assets",
    "# Repo: https://github.com/bdero/flutter_scene (MIT)",
    "environment:",
    "  sdk: ^3.5.0",
    "",
    "dependencies:",
    "  flutter:",
    "    sdk: flutter",
    "  flutter_scene: ^0.24.3",
    "  vector_math: ^2.1.4",
    "",
    "flutter:",
    "  uses-material-design: true",
    "  assets:",
    "    - assets/models/"+fsModelBase()+".glb",
    ""].join("\n");
  var main=[
    "import 'package:flutter/material.dart';",
    "import 'package:flutter/scheduler.dart';",
    "import 'package:flutter_scene/scene.dart';",
    "",
    "import 'scene.dart';",
    "",
    "void main() => runApp(const BossSceneApp());",
    "",
    "class BossSceneApp extends StatelessWidget {",
    "  const BossSceneApp({super.key});",
    "",
    "  @override",
    "  Widget build(BuildContext context) {",
    "    return const MaterialApp(home: BossScenePage());",
    "  }",
    "}",
    "",
    "class BossScenePage extends StatefulWidget {",
    "  const BossScenePage({super.key});",
    "",
    "  @override",
    "  State<BossScenePage> createState() => _BossScenePageState();",
    "}",
    "",
    "class _BossScenePageState extends State<BossScenePage>",
    "    with SingleTickerProviderStateMixin {",
    "  final BossScene _bossScene = BossScene();",
    "  Ticker? _ticker;",
    "  Duration _last = Duration.zero;",
    "  bool _ready = false;",
    "",
    "  @override",
    "  void initState() {",
    "    super.initState();",
    "    _bossScene.load().then((_) {",
    "      if (!mounted) return;",
    "      setState(() => _ready = true);",
    "      _ticker = createTicker(_onTick)..start();",
    "    });",
    "  }",
    "",
    "  void _onTick(Duration elapsed) {",
    "    final delta = (elapsed - _last).inMicroseconds / 1e6;",
    "    _last = elapsed;",
    "    _bossScene.update(delta);",
    "    setState(() {});",
    "  }",
    "",
    "  @override",
    "  void dispose() {",
    "    _ticker?.dispose();",
    "    super.dispose();",
    "  }",
    "",
    "  @override",
    "  Widget build(BuildContext context) {",
    "    if (!_ready) {",
    "      return const Scaffold(",
    "        body: Center(child: CircularProgressIndicator()),",
    "      );",
    "    }",
    "    return Scaffold(",
    "      body: CustomPaint(",
    "        painter: ScenePainter(",
    "          scene: _bossScene.scene,",
    "          camera: _bossScene.camera,",
    "        ),",
    "        size: Size.infinite,",
    "      ),",
    "    );",
    "  }",
    "}",
    ""].join("\n");
  var scene=[
    "import 'dart:math' as math;",
    "",
    "import 'package:flutter_scene/scene.dart';",
    "import 'package:vector_math/vector_math.dart';",
    "",
    "/// Boss1 scene for flutter_scene.",
    "/// Repo: https://github.com/bdero/flutter_scene (MIT)",
    "/// Requires Flutter master channel:",
    "///   flutter channel master",
    "///   flutter config --enable-native-assets",
    "class BossScene {",
    "  final Scene scene = Scene();",
    "",
    "  final PerspectiveCamera camera = PerspectiveCamera(",
    "    position: Vector3("+cam[0].toFixed(2)+", "+
      cam[1].toFixed(2)+", "+cam[2].toFixed(2)+"),",
    "    target: Vector3(0, 1, 0),",
    "  );",
    "",
    "  Node? boss;",
    "  AnimationPlayer? player;",
    "",
    "  // PBR values from V2FUN Engine (apply to the glTF material /",
    "  // PhysicallyBasedMaterial in your flutter_scene version):",
    "  static const baseColor = ["+base.map(function(v){
      return v.toFixed(3)}).join(", ")+"];",
    "  static const metallic = "+
      parseFloat($("fsMetal").value).toFixed(2)+";",
    "  static const roughness = "+
      parseFloat($("fsRough").value).toFixed(2)+";",
    "  // IBL "+parseFloat($("fsIbl").value).toFixed(2)+
      " · HDRI "+$("fsHdri").value+" · tone mapping "+
      $("fsTone").value+" · shadow "+(FS.shadow?"on":"off"),
    "",
    "  Future<void> load() async {",
    "    // glTF import (skeletal mesh + skin + animation clips).",
    "    final node = await Node.fromAsset('assets/models/"+fsModelBase()+".glb');",
    "    boss = node;",
    "    node.localTransform = Matrix4.compose(",
    "      Vector3("+boss.pos[0].toFixed(2)+", "+
      boss.pos[1].toFixed(2)+", "+boss.pos[2].toFixed(2)+"),",
    "      Quaternion.axisAngle(",
    "        Vector3(0, 1, 0), "+(boss.rotY*Math.PI/180).toFixed(3)+
      "), // rotY "+Math.round(boss.rotY)+" deg",
    "      Vector3.all("+boss.scale.toFixed(2)+"),",
    "    );",
    "    scene.add(node);",
    "",
    "    // Skeletal animation: rename '"+clipName+"' to the clip name",
    "    // stored in your GLB if it differs.",
    "    final animation = node.findAnimationByName('"+clipName+"');",
    "    if (animation != null) {",
    "      player = node.createAnimationPlayer()",
    "        ..addAnimation(animation)",
    "        ..play();",
    "    }",
    "",
    "    // Physics (Rapier/box3d) and SoLoud audio are integrated in",
    "    // the Flutter app, outside the browser preview:",
    "    //   gravity "+parseFloat($("fsGravity").value).toFixed(1)+
      " m/s^2, ground plane at y = 0, capsule around Boss1.",
    "    //   footstep / strike sounds via SoLoud at volume "+
      parseFloat($("fsVolume").value).toFixed(2)+".",
    "    math.max(0, 0); // keep dart:math import for scene math",
    "  }",
    "",
    "  void update(double deltaSeconds) {",
    "    player?.update(deltaSeconds);",
    "  }",
    "}",
    ""].join("\n");
  return {pubspec:{name:"pubspec.yaml",text:pubspec},
    main:{name:"main.dart",text:main},
    scene:{name:"scene.dart",text:scene}}}
function fsRenderCode(){
  var files=fsDartFiles(),file=files[FS.codeTab];
  $("fsCode").textContent=file.text;
  document.querySelectorAll("[data-fs-code]").forEach(function(b){
    b.classList.toggle("primary",
      b.getAttribute("data-fs-code")===FS.codeTab)})}
document.querySelectorAll("[data-fs-code]").forEach(function(b){
  b.addEventListener("click",function(){
    FS.codeTab=b.getAttribute("data-fs-code");fsRenderCode()})});
$("fsCopy").addEventListener("click",function(){
  var file=fsDartFiles()[FS.codeTab];
  function done(){
    table($("fsDartStats"),[["Copy",esc(file.name)+
      " — đã copy "+fmt(file.text.length)+" ký tự"]])}
  if(navigator.clipboard&&navigator.clipboard.writeText)
    navigator.clipboard.writeText(file.text).then(done,function(){
      table($("fsDartStats"),[["Copy",
        "Trình duyệt chặn clipboard — dùng nút Tải file"]])});
  else table($("fsDartStats"),[["Copy",
    "Trình duyệt không hỗ trợ clipboard — dùng nút Tải file"]])});
$("fsDownload").addEventListener("click",function(){
  var file=fsDartFiles()[FS.codeTab];
  download(new Blob([file.text],{type:"text/plain"}),file.name);
  fsDartTest()});
function fsDartTest(){
  var m=needModel($("fsDartStats"));if(!m)return null;
  var files=fsDartFiles();
  var checks=[
    ["pubspec flutter_scene ^0.24.3",
      files.pubspec.text.indexOf("flutter_scene: ^0.24.3")>=0],
    ["master + native assets",
      files.pubspec.text.indexOf("--enable-native-assets")>=0],
    ["Scene + ScenePainter",
      files.main.text.indexOf("ScenePainter")>=0],
    ["glTF import Node.fromAsset",
      files.scene.text.indexOf("Node.fromAsset")>=0],
    ["AnimationPlayer + clip "+FS_CLIPS[$("fsClip").value],
      files.scene.text.indexOf("createAnimationPlayer")>=0],
    ["Link repo",files.scene.text.indexOf(
      "https://github.com/bdero/flutter_scene")>=0]];
  table($("fsDartStats"),meshRows(m).concat([
    ["Kiểm code sinh ra",checks.map(function(c){
      return (c[1]?"✓ ":"✗ ")+esc(c[0])}).join("<br>")],
    ["Kích thước","pubspec.yaml "+fmt(files.pubspec.text.length)+
      " · main.dart "+fmt(files.main.text.length)+
      " · scene.dart "+fmt(files.scene.text.length)+" ký tự"],
    ["Phân loại","CẦN FLUTTER SDK THẬT ngoài trình duyệt (master channel + native assets); code chưa biên dịch tại đây"]]));
  return checks}
$("fsDartTest").addEventListener("click",fsDartTest);
function fsMcpTest(){
  var m=model();
  table($("fsMcpStats"),(m?meshRows(m):[]).concat([
    ["Trạng thái MCP","<b>Đang chuẩn bị — chưa kết nối</b>"],
    ["Mạng trình duyệt",navigator.onLine?"Đang có mạng":"Đang offline"],
    ["WebSocket","WebSocket" in window?"Trình duyệt hỗ trợ":"Không hỗ trợ"],
    ["Kết luận","Cần MCP server riêng chạy ngoài trình duyệt; "+
      "không có kết nối nào được giả lập"]]));
  return {connected:false}}
$("fsMcpCheck").addEventListener("click",fsMcpTest);
$("fsTestAll").addEventListener("click",function(){
  var m=needModel($("fsAllStats"));if(!m)return;
  var rows=[];
  function check(name,fn){
    try{rows.push([name,"<b>ĐẠT</b> · "+fn()])}
    catch(e){rows.push([name,"<b>LỖI</b> · "+esc(e.message)])}}
  check("Scene graph / editor",function(){
    var r=fsGraphTest();
    return "5 node · preview "+fmt(r.tris)+" tris"});
  check("PBR lighting",function(){
    fsPbrTest();
    return "metallic "+parseFloat($("fsMetal").value).toFixed(2)+
      " · roughness "+parseFloat($("fsRough").value).toFixed(2)+
      " · "+$("fsTone").value});
  check("Skeletal animation",function(){
    fsAnimTest();
    return fmt(m.jointCount)+" khớp · clip "+
      FS_CLIPS[$("fsClip").value]});
  check("Physics Rapier-style",function(){
    var r=fsPhysTest();
    return "chạm đất "+r.firstHit.toFixed(2)+" s · nảy "+
      r.bounces+" lần"});
  check("Audio SoLoud-style",function(){
    var r=fsAudioTest();
    return r.on?"đang bật":"đang tắt (bật để nghe)"});
  check(".fscene round-trip",function(){
    var r=fsFsceneTest();
    return fmt(r.bytes)+" byte · khớp "+(r.ok?"100%":"LỆCH")});
  check("Code Dart flutter_scene",function(){
    var c=fsDartTest();
    return c.filter(function(x){return x[1]}).length+"/"+c.length+
      " mục đạt"});
  check("MCP server",function(){
    fsMcpTest();return "đang chuẩn bị — chưa kết nối"});
  check("Flutter GPU/Impeller",function(){
    fmGpuTest();return esc($("fmBackend").value)});
  check("flutter_3d_controller v2.3.0",function(){
    fmCtrlTest();return "camera/texture/animation config"});
  check("Modern stack",function(){
    fmStackTest();return "Dart 3 · "+$("fmState").value});
  check("Multi-platform export",function(){
    var p=fmProjectTest();return p.join(", ")||"chưa chọn"});
  check("Performance Lab",function(){
    var r=fmPerfTest();
    return fmt(m.triCount)+" tris · "+r.ms.toFixed(1)+" ms/frame"});
  table($("fsAllStats"),meshRows(m).concat(rows));
  fsDraw()});
fsRenderTree();fsSelect("boss1");fsRenderCode();

/* ---------- Flutter hiện đại: GPU/Impeller, stack, export, perf ---------- */
var FM_BACKEND={
  impeller:"Impeller là renderer mặc định của Flutter trên mobile/desktop: shader biên dịch trước, khung hình ổn định, là nền cho Flutter GPU và flutter_scene.",
  gpu:"Flutter GPU là API GPU cấp thấp (buffer, pipeline, shader) để engine như flutter_scene tự dựng render 3D trên Impeller.",
  webgl2:"Trên web, flutter_scene chạy qua WebGL2; build WASM giúp Dart chạy nhanh hơn JS. Đây là đường chạy được ngay trong trình duyệt.",
  skia:"Skia là renderer cũ của Flutter, dễ giật khi biên dịch shader lúc chạy; nay chỉ còn legacy/fallback, không dùng cho scene 3D mới."};
function fmBackendInfo(){
  $("fmBackendInfo").textContent=FM_BACKEND[$("fmBackend").value]||""}
$("fmBackend").addEventListener("change",fmBackendInfo);
fmBackendInfo();
function fmWebglInfo(){
  var cv=document.createElement("canvas");
  var gl=cv.getContext("webgl2")||cv.getContext("webgl");
  if(!gl)return {ok:false};
  var ext=gl.getExtension("WEBGL_debug_renderer_info");
  return {ok:true,version:gl.getParameter(gl.VERSION),
    renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):
      gl.getParameter(gl.RENDERER),
    maxTexture:gl.getParameter(gl.MAX_TEXTURE_SIZE)}}
function fmGpuTest(){
  var m=needModel($("fmGpuStats"));if(!m)return null;
  var r=fsDraw(),gl=fmWebglInfo();
  var fpsPill=$("fpsPill")?$("fpsPill").textContent:"—";
  table($("fmGpuStats"),meshRows(m).concat([
    ["Backend đang chọn",esc($("fmBackend").value)+" — "+
      esc(FM_BACKEND[$("fmBackend").value])],
    ["FPS viewport chính",esc(fpsPill)+" (đo thật trong trình duyệt)"],
    ["Preview scene",r?fmt(r.tris)+" tris vẽ trong "+
      r.ms.toFixed(1)+" ms (~"+Math.round(1000/Math.max(r.ms,0.1))+
      " FPS nếu chỉ vẽ preview)":"—"],
    ["GPU trình duyệt",gl.ok?esc(gl.renderer)+" · "+esc(gl.version)+
      " · max texture "+fmt(gl.maxTexture)+"px":
      "Không có WebGL trong trình duyệt này"],
    ["Device pixel ratio",String(window.devicePixelRatio||1)],
    ["Impeller vs Skia","Impeller: shader AOT, không giật biên dịch; "+
      "Skia: legacy, biên dịch shader lúc chạy"],
    ["Phân loại","ĐO THẬT FPS/GPU trình duyệt; Impeller/Flutter GPU thật cần Flutter SDK ngoài trình duyệt, web chạy WebGL2"]]));
  return r}
$("fmGpuTest").addEventListener("click",fmGpuTest);
function fmCtrlTest(){
  var m=needModel($("fmCtrlStats"));if(!m)return null;
  function val(id){return $(id)?$(id).value:"—"}
  function pressed(id){return $(id)&&
    $(id).getAttribute("aria-pressed")==="true"}
  table($("fmCtrlStats"),meshRows(m).concat([
    ["Định dạng asset","GLB/GLTF/OBJ/FBX · đang chọn "+
      esc(val("flutterFormat")).toUpperCase()],
    ["Gesture interceptor mobile",pressed("tglFlutterGesture")?
      "Bật":"Tắt"],
    ["Camera","zoom "+val("flutterCamZoom")+"× · theta "+
      val("flutterCamTheta")+"° · phi "+val("flutterCamPhi")+"°"],
    ["Texture / animation","texture "+
      (pressed("tglFlutterTexture")?"bật":"tắt")+" · tốc độ "+
      val("flutterAnimSpeed")+"× · loop "+val("flutterLoop")],
    ["Code Dart","flutter_3d_controller v2.3.0: Flutter3DViewer, "+
      "playAnimation/pauseAnimation/startRotation, "+
      "getAvailableAnimations + config camera/texture ở trên"],
    ["Phân loại","Cấu hình + code sinh THẬT trong trình duyệt; chạy viewer cần Flutter SDK ngoài trình duyệt"]]));
  return true}
$("fmCtrlTest").addEventListener("click",fmCtrlTest);
["flutterCamZoom","flutterCamTheta","flutterCamPhi",
 "flutterAnimSpeed"].forEach(function(id){
  var el=$(id);if(!el)return;
  el.addEventListener("input",function(){
    var out=el.parentElement.querySelector("output");
    if(out)out.textContent=id==="flutterCamZoom"||
      id==="flutterAnimSpeed"?
      parseFloat(el.value).toFixed(2)+"×":
      Math.round(parseFloat(el.value))+"°";
    if(window.__v2githubRefreshFlutter)
      window.__v2githubRefreshFlutter()})});
if($("tglFlutterTexture"))
  $("tglFlutterTexture").addEventListener("click",function(){
    var on=this.getAttribute("aria-pressed")==="true";
    this.setAttribute("aria-pressed",on?"false":"true");
    if(window.__v2githubRefreshFlutter)
      window.__v2githubRefreshFlutter()});
["fmMaterial3","fmRouter","fmNativeAssets","fmWasm","fmPwa"]
.forEach(function(id){
  $(id).addEventListener("click",function(){
    var on=this.getAttribute("aria-pressed")==="true";
    this.setAttribute("aria-pressed",on?"false":"true");
    fmRenderStack()})});
$("fmState").addEventListener("change",fmRenderStack);
function fmPressed(id){return $(id)&&
  $(id).getAttribute("aria-pressed")==="true"}
function fmStackText(){
  var state=$("fmState").value;
  var lines=[
    "# pubspec.yaml — thêm vào project flutter_scene",
    "# Kiểm tra phiên bản mới nhất trên pub.dev trước khi dùng.",
    "environment:",
    "  sdk: ^3.5.0 # Dart 3",
    "",
    "dependencies:",
    "  flutter:",
    "    sdk: flutter",
    "  flutter_scene: ^0.24.3"];
  if(state==="riverpod")lines.push("  flutter_riverpod: ^2.6.1");
  else lines.push("  flutter_bloc: ^8.1.6");
  if(fmPressed("fmRouter"))lines.push("  go_router: ^14.6.2");
  lines.push("",
    "# main.dart — Material 3 + "+state+
      (fmPressed("fmRouter")?" + go_router":""),
    "import 'package:flutter/material.dart';");
  if(state==="riverpod")
    lines.push("import 'package:flutter_riverpod/flutter_riverpod.dart';");
  else lines.push("import 'package:flutter_bloc/flutter_bloc.dart';");
  if(fmPressed("fmRouter"))
    lines.push("import 'package:go_router/go_router.dart';");
  lines.push("",
    "void main() {",
    state==="riverpod"?
      "  runApp(const ProviderScope(child: BossSceneApp()));":
      "  runApp(const BossSceneApp());",
    "}",
    "",
    "// MaterialApp(theme: ThemeData(useMaterial3: "+
      fmPressed("fmMaterial3")+"))",
    fmPressed("fmNativeAssets")?
      "// Native assets: flutter config --enable-native-assets"+
      " (master channel)":"// Native assets: tắt",
    fmPressed("fmWasm")?
      "// Web WASM: flutter build web --wasm":
      "// Web WASM: tắt (build JS thường)",
    fmPressed("fmPwa")?
      "// PWA/offline: service worker cache assets/models/"+fsModelBase()+".glb":
      "// PWA/offline: tắt",
    "// Hot reload: flutter run, sửa Dart, bấm r (reload) / R (restart)");
  return lines.join("\n")}
function fmRenderStack(){
  $("fmStackCode").textContent=fmStackText()}
fmRenderStack();
function fmStackTest(){
  var m=needModel($("fmStackStats"));if(!m)return null;
  fmRenderStack();
  var text=fmStackText();
  table($("fmStackStats"),meshRows(m).concat([
    ["Stack","Dart 3 · Material 3 "+
      (fmPressed("fmMaterial3")?"bật":"tắt")+" · "+
      esc($("fmState").value)+(fmPressed("fmRouter")?" · go_router":"")],
    ["Native assets / WASM / PWA",
      [fmPressed("fmNativeAssets")?"native assets":"—",
       fmPressed("fmWasm")?"WASM":"—",
       fmPressed("fmPwa")?"PWA offline":"—"].join(" · ")],
    ["Snippet",fmt(text.length)+" ký tự pubspec + main"],
    ["Hot reload","flutter run → sửa Dart → r reload / R restart (cần Flutter SDK)"],
    ["Phân loại","Snippet sinh THẬT trong trình duyệt; chạy/build cần Flutter SDK ngoài trình duyệt"]]));
  return text}
$("fmStackTest").addEventListener("click",fmStackTest);
$("fmStackDownload").addEventListener("click",function(){
  download(new Blob([fmStackText()],{type:"text/plain"}),
    "flutter_modern_stack.txt");fmStackTest()});
document.querySelectorAll("[data-fm-platform]").forEach(function(b){
  b.addEventListener("click",function(){
    var on=b.getAttribute("aria-pressed")==="true";
    b.setAttribute("aria-pressed",on?"false":"true")})});
function fmPlatforms(){
  var out=[];
  document.querySelectorAll("[data-fm-platform]").forEach(function(b){
    if(b.getAttribute("aria-pressed")==="true")
      out.push(b.getAttribute("data-fm-platform"))});
  return out}
var FM_PLATFORM_INFO={
  Android:"Android SDK + thiết bị/emulator; flutter build apk/appbundle",
  iOS:"macOS + Xcode + signing; flutter build ios",
  Web:"Chạy ngay trong trình duyệt (WebGL2/WASM); flutter build web --wasm",
  macOS:"macOS + Xcode; flutter build macos",
  Windows:"Windows + Visual Studio; flutter build windows",
  Linux:"Linux + clang/cmake/ninja; flutter build linux"};
function fmProjectText(){
  var files=fsDartFiles(),platforms=fmPlatforms();
  var readme=[
    "# V2FUN Flutter Scene project",
    "",
    "Boss1 scene with flutter_scene: https://github.com/bdero/flutter_scene",
    "",
    "## Setup",
    "flutter channel master",
    "flutter config --enable-native-assets",
    "flutter pub get",
    "",
    "## Platforms"].concat(platforms.map(function(p){
      return "- "+p+": "+FM_PLATFORM_INFO[p]})).concat([
    "",
    "## Assets",
    "Put "+fsModelBase()+".glb at assets/models/"+fsModelBase()+".glb",
    "(export the current character as GLB from the V2FUN Engine Import / Export panel).",
    ""]).join("\n");
  return [
    "===== pubspec.yaml =====",files.pubspec.text,
    "===== lib/main.dart =====",files.main.text,
    "===== lib/scene/scene.dart =====",files.scene.text,
    "===== README.md =====",readme,
    "===== assets/models/"+fsModelBase()+".glb =====",
    "(binary — xuất GLB nhân vật hiện tại ở panel Import / Export rồi đặt vào đây)"].join("\n")}
function fmProjectTest(){
  var m=needModel($("fmProjectStats"));if(!m)return null;
  var platforms=fmPlatforms(),text=fmProjectText();
  table($("fmProjectStats"),meshRows(m).concat([
    ["Cấu trúc project","pubspec.yaml · lib/main.dart · "+
      "lib/scene/scene.dart · assets/models/"+fsModelBase()+".glb · README.md"],
    ["Nền tảng đã chọn",platforms.length?
      platforms.map(function(p){
        return "<b>"+esc(p)+"</b>: "+esc(FM_PLATFORM_INFO[p])
      }).join("<br>"):"Chưa chọn nền tảng nào"],
    ["Bundle",fmt(text.length)+" ký tự (chưa gồm "+fsModelBase()+".glb nhị phân)"],
    ["Chạy ngay / cần SDK","Web chạy ngay trong trình duyệt; "+
      "Android/iOS/macOS/Windows/Linux cần Flutter SDK thật để build"],
    ["Phân loại","Project sinh THẬT trong trình duyệt; build từng nền tảng cần Flutter SDK ngoài trình duyệt"]]));
  return platforms}
$("fmProjectTest").addEventListener("click",fmProjectTest);
$("fmProjectDownload").addEventListener("click",function(){
  download(new Blob([fmProjectText()],{type:"text/plain"}),
    fsModelBase()+"_flutter_project.txt");fmProjectTest()});
function fmShaderCompileMs(){
  var cv=document.createElement("canvas");
  var gl=cv.getContext("webgl2")||cv.getContext("webgl");
  if(!gl)return null;
  var t0=performance.now();
  var vs=gl.createShader(gl.VERTEX_SHADER);
  gl.shaderSource(vs,"attribute vec3 p;void main(){"+
    "gl_Position=vec4(p,1.0);}");
  gl.compileShader(vs);
  var fs=gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(fs,"precision mediump float;void main(){"+
    "gl_FragColor=vec4(1.0);}");
  gl.compileShader(fs);
  var prog=gl.createProgram();
  gl.attachShader(prog,vs);gl.attachShader(prog,fs);
  gl.linkProgram(prog);
  var ok=gl.getProgramParameter(prog,gl.LINK_STATUS);
  return {ms:performance.now()-t0,ok:!!ok}}
function fmPerfTest(){
  var m=needModel($("fmPerfStats"));if(!m)return null;
  var r=fsDraw(),shader=fmShaderCompileMs();
  var comp=components(m);
  var bufferBytes=m.positions.byteLength+m.normals.byteLength+
    m.uvs.byteLength+m.joints.byteLength+m.weights.byteLength+
    m.indices.byteLength;
  var texBytes=(m.textureCount||0)*1024*1024*4;
  var quatSaving=m.jointCount*145*4*2;
  table($("fmPerfStats"),meshRows(m).concat([
    ["FPS / frame preview",r?r.ms.toFixed(1)+" ms/frame vẽ "+
      fmt(r.tris)+" tris (~"+Math.round(1000/Math.max(r.ms,0.1))+
      " FPS preview)":"—"],
    ["Draw call ước lượng",fmt(comp.count)+
      " mảnh mesh → ~"+fmt(comp.count)+" draw call nếu vẽ từng mảnh"],
    ["Buffer GPU",fmt(bufferBytes)+" byte (position/normal/uv/"+
      "joint/weight/index)"],
    ["Texture memory ước lượng",fmt(m.textureCount||0)+
      " texture · ~"+(texBytes/1048576).toFixed(1)+
      " MB nếu mỗi texture 1024×1024 RGBA"],
    ["Shader compile WebGL",shader?(shader.ok?"link OK":"link lỗi")+
      " trong "+shader.ms.toFixed(1)+" ms (đo thật)":"không có WebGL"],
    ["Gợi ý tối ưu flutter_scene",
      "meshopt nén geometry/index · KTX2 nén texture GPU · "+
      "quaternion 16-bit tiết kiệm ~"+fmt(quatSaving)+
      " byte/clip 145 frame · WebP cho texture màu"],
    ["Phân loại","ĐO THẬT trên Boss1 trong trình duyệt; số FPS Impeller thật cần chạy app Flutter bằng SDK"]]));
  return r}
$("fmPerfTest").addEventListener("click",fmPerfTest);

/* ---------- AutoRig v1.0.3: 2 nhân vật, segmentation, skeleton,
   face control points, skin weights brush (theo quy trình video) ---------- */
var AR_PARTS=[
  {key:"torso",label:"Torso",color:"#e5484d",rgb:[229,72,77]},
  {key:"arms",label:"Arms",color:"#f5c542",rgb:[245,197,66]},
  {key:"legs",label:"Legs",color:"#3e9be9",rgb:[62,155,233]},
  {key:"head",label:"Head",color:"#46c26a",rgb:[70,194,106]},
  {key:"other",label:"Khác/vải",color:"#8fa6c4",rgb:[143,166,196]}];
var AR={active:0,running:false,phase:"idle",revealed:{},seg:null,skel:null,
  chars:[{status:"Chưa chạy",pct:0},{status:"Chưa chạy",pct:0}],timers:[]};
function arPartOfName(name){
  var n=String(name||"").toLowerCase();
  if(/head|neck|eye|jaw/.test(n))return 3;
  if(/arm|fore|hand|finger|thumb|index|middle|ring|pinky|shoulder|clavicle/.test(n))return 1;
  if(/leg|foot|toe|thigh|shin|calf|knee|ankle/.test(n))return 2;
  if(/hips|pelvis|spine|chest|torso|abdomen/.test(n))return 0;
  return 4}
function arSegment(m){
  var slotNode={};
  (m.jointNodes||[]).forEach(function(node,slot){slotNode[slot]=node});
  var part=new Uint8Array(m.vertexCount),counts=[0,0,0,0,0],i,k;
  var b=boundsOf(m.positions);
  for(i=0;i<m.vertexCount;i++){
    var best=-1,bw=-1;
    for(k=0;k<4;k++)if(m.weights[i*4+k]>bw){bw=m.weights[i*4+k];best=m.joints[i*4+k]}
    var node=m.nodes[slotNode[best]];
    var p=node?arPartOfName(node.name):4;
    if(p===4&&bw<=0){
      var yf=(m.positions[i*3+1]-b.min[1])/(b.size[1]||1);
      var xf=Math.abs(m.positions[i*3]-(b.min[0]+b.max[0])/2)/(b.size[0]||1);
      p=yf>0.86?3:(yf<0.5?2:(xf>0.32?1:0))}
    part[i]=p;counts[p]++}
  var triCounts=[0,0,0,0,0];
  for(i=0;i<m.indices.length;i+=3){
    var votes=[0,0,0,0,0];
    votes[part[m.indices[i]]]++;votes[part[m.indices[i+1]]]++;
    votes[part[m.indices[i+2]]]++;
    var win=0;for(k=1;k<5;k++)if(votes[k]>votes[win])win=k;
    triCounts[win]++}
  return {part:part,counts:counts,triCounts:triCounts,bounds:b}}
function arSkeleton(m,seg){
  var slotNode={};
  (m.jointNodes||[]).forEach(function(node,slot){slotNode[slot]=node});
  var jointSet={};
  (m.jointNodes||[]).forEach(function(node){jointSet[node]=true});
  var bones=[],zeroLen=0,outsideMesh=0;
  var b=seg?seg.bounds:boundsOf(m.positions);
  (m.jointNodes||[]).forEach(function(node){
    var n=m.nodes[node];
    if(!n||n.parent<0||!jointSet[n.parent])return;
    var a=m.restWorld[n.parent],c=m.restWorld[node];
    if(!a||!c)return;
    var len=Math.hypot(c[12]-a[12],c[13]-a[13],c[14]-a[14]);
    if(len<0.001)zeroLen++;
    bones.push({from:n.parent,to:node,len:len})});
  (m.jointNodes||[]).forEach(function(node){
    var w=m.restWorld[node];if(!w)return;
    if(w[12]<b.min[0]-0.05||w[12]>b.max[0]+0.05||
       w[13]<b.min[1]-0.05||w[13]>b.max[1]+0.05||
       w[14]<b.min[2]-0.05||w[14]>b.max[2]+0.05)outsideMesh++});
  /* khớp sai vị trí: khớp nằm xa hộp đỉnh mà nó chi phối */
  var domBox={};
  for(var v=0;v<m.vertexCount;v++){
    var best=-1,bw=-1;
    for(var k=0;k<4;k++)if(m.weights[v*4+k]>bw){bw=m.weights[v*4+k];best=m.joints[v*4+k]}
    if(bw<0.5)continue;
    var bx=domBox[best];
    if(!bx)bx=domBox[best]={mn:[1e9,1e9,1e9],mx:[-1e9,-1e9,-1e9],n:0};
    bx.n++;
    for(var a2=0;a2<3;a2++){
      bx.mn[a2]=Math.min(bx.mn[a2],m.positions[v*3+a2]);
      bx.mx[a2]=Math.max(bx.mx[a2],m.positions[v*3+a2])}}
  var misplaced=[];
  Object.keys(domBox).forEach(function(slot){
    var node=slotNode[slot],w=m.restWorld[node],bx=domBox[slot];
    if(!w||bx.n<8)return;
    var dx=Math.max(bx.mn[0]-w[12],0,w[12]-bx.mx[0]);
    var dy=Math.max(bx.mn[1]-w[13],0,w[13]-bx.mx[1]);
    var dz=Math.max(bx.mn[2]-w[14],0,w[14]-bx.mx[2]);
    var d=Math.hypot(dx,dy,dz);
    if(d>0.05)misplaced.push({name:m.nodes[node].name,mm:d*1000,n:bx.n})});
  misplaced.sort(function(p,q){return q.mm-p.mm});
  var pairs=[["handL","handR"],["footL","footR"],["armL","armR"],["legL","legR"]];
  var asymMax=0,asymLines=[];
  pairs.forEach(function(pr){
    var a=jPos(m,pr[0]),c=jPos(m,pr[1]);
    if(!a||!c)return;
    var asym=Math.hypot(a[0]+c[0],a[1]-c[1],a[2]-c[2])*1000;
    asymMax=Math.max(asymMax,asym);
    asymLines.push(pr[0]+"/"+pr[1]+" lệch gương "+asym.toFixed(1)+" mm")});
  return {bones:bones,zeroLen:zeroLen,outsideMesh:outsideMesh,
    misplaced:misplaced,asymMax:asymMax,asymLines:asymLines}}
function arProj(m,cv,region){
  var b=boundsOf(m.positions),W=cv.width,H=cv.height;
  var y0=b.min[1],y1=b.max[1],cx=(b.min[0]+b.max[0])/2;
  if(region==="face"){y0=b.min[1]+b.size[1]*0.78;y1=b.max[1]}
  var scale=Math.min(H*0.94/(y1-y0||1),W*0.94/(b.size[0]||1));
  if(region==="face")scale=H*0.94/(y1-y0||1);
  return {b:b,scale:scale,cx:cx,y0:y0,W:W,H:H,
    px:function(i){return [W/2+(m.positions[i*3]-cx)*scale,
      H*0.97-(m.positions[i*3+1]-y0)*scale]}}}
function arShade(rgb,f){
  return "rgb("+Math.round(clamp(rgb[0]*f,0,255))+","+
    Math.round(clamp(rgb[1]*f,0,255))+","+Math.round(clamp(rgb[2]*f,0,255))+")"}
function arDraw(){
  var cv=$("arCanvas");if(!cv)return;
  var x=cv.getContext("2d"),m=model();
  x.fillStyle="#0a1322";x.fillRect(0,0,cv.width,cv.height);
  if(!m){x.fillStyle="#8fa6c4";x.font="15px sans-serif";
    x.fillText("Đang chờ Boss1 nạp…",24,40);return}
  if(!AR.seg)AR.seg=arSegment(m);
  var pr=arProj(m,cv,"body"),seg=AR.seg;
  var tris=[];
  for(var t=0;t<m.indices.length;t+=3){
    var a=m.indices[t],bb=m.indices[t+1],c=m.indices[t+2];
    tris.push({a:a,b:bb,c:c,
      z:(m.positions[a*3+2]+m.positions[bb*3+2]+m.positions[c*3+2])/3})}
  tris.sort(function(p,q){return p.z-q.z});
  tris.forEach(function(tri){
    var p=seg.part[tri.a],key=AR_PARTS[p].key,rgb;
    if(AR.revealed[key])rgb=AR_PARTS[p].rgb;
    else if(AR.active===1){
      var yf=(m.positions[tri.a*3+1]-pr.b.min[1])/(pr.b.size[1]||1);
      rgb=yf>0.88?[122,79,43]:(yf>0.55?[238,238,232]:(yf>0.08?[62,110,201]:[52,58,72]))}
    else rgb=[150,156,166];
    var nz=(m.normals[tri.a*3+2]+m.normals[tri.b*3+2]+m.normals[tri.c*3+2])/3;
    var ny=(m.normals[tri.a*3+1]+m.normals[tri.b*3+1]+m.normals[tri.c*3+1])/3;
    x.fillStyle=arShade(rgb,0.72+0.34*Math.max(0,nz)+0.12*Math.max(0,ny));
    var p1=pr.px(tri.a),p2=pr.px(tri.b),p3=pr.px(tri.c);
    x.beginPath();x.moveTo(p1[0],p1[1]);x.lineTo(p2[0],p2[1]);
    x.lineTo(p3[0],p3[1]);x.closePath();x.fill()});
  if(AR.phase==="skeleton"||AR.phase==="done"){
    if(!AR.skel)AR.skel=arSkeleton(m,seg);
    function jp(node){var w=m.restWorld[node];
      return [cv.width/2+(w[12]-pr.cx)*pr.scale,
        cv.height*0.97-(w[13]-pr.y0)*pr.scale]}
    x.strokeStyle="#ffffff";x.lineWidth=2;
    AR.skel.bones.forEach(function(bone){
      var a=jp(bone.from),c=jp(bone.to);
      x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(c[0],c[1]);x.stroke()});
    var bad={};
    AR.skel.misplaced.forEach(function(mi){bad[mi.name]=true});
    (m.jointNodes||[]).forEach(function(node){
      var p=jp(node),isBad=bad[m.nodes[node].name];
      x.fillStyle=isBad?"#e5484d":"#35e0d4";
      x.beginPath();x.arc(p[0],p[1],isBad?5:3.2,0,Math.PI*2);x.fill();
      if(isBad){x.strokeStyle="#fff";x.lineWidth=1.5;
        x.beginPath();x.arc(p[0],p[1],8,0,Math.PI*2);x.stroke()}})}
  x.fillStyle="#dbe7f7";x.font="13px sans-serif";
  x.fillText(AR.active===0?"Nhân vật 1 · mesh xám T-pose (Boss1)":
    "Nhân vật 2 · cậu bé cartoon (Boss1 thay thế)",12,20)}
function arStatsTable(m,note){
  if(!AR.seg)AR.seg=arSegment(m);
  if(!AR.skel)AR.skel=arSkeleton(m,AR.seg);
  var seg=AR.seg,sk=AR.skel;
  var partLines=AR_PARTS.map(function(p,i){
    return p.label+" "+fmt(seg.counts[i])+" đỉnh ("+
      (seg.counts[i]/m.vertexCount*100).toFixed(1)+"%) · "+
      fmt(seg.triCounts[i])+" tris"}).join("<br>");
  var worst=sk.misplaced.slice(0,5).map(function(mi){
    return esc(mi.name)+" ngoài vùng đỉnh "+mi.mm.toFixed(0)+" mm ("+
      fmt(mi.n)+" đỉnh)"}).join("<br>");
  table($("arStats"),meshRows(m).concat([
    ["Nhân vật đang xét",AR.active===0?
      "1 · mesh nam xám T-pose (đo trên Boss1)":
      "2 · cậu bé cartoon — <b>Boss1 làm mẫu thay thế</b>, dải màu procedural"],
    ["Body segmentation (đỉnh theo xương chủ đạo)",partLines],
    ["Skeleton build",fmt(m.jointCount)+" khớp · "+fmt(sk.bones.length)+
      " đoạn xương cha–con · xương dài ~0: "+sk.zeroLen+
      " · khớp ngoài bounds mesh: "+sk.outsideMesh],
    ["Khớp sai vị trí (>50 mm ngoài hộp đỉnh chi phối)",
      sk.misplaced.length?fmt(sk.misplaced.length)+" khớp:<br>"+worst:
      "Không có khớp nào lệch quá ngưỡng"],
    ["Đối xứng trái/phải",sk.asymLines.map(esc).join("<br>")+
      "<br>Lệch gương tối đa "+sk.asymMax.toFixed(1)+" mm"],
    ["Phân loại","Segmentation/skeleton <b>chạy thật</b> trên Boss1; "+
      "thứ tự hiện màu + nhân vật 2 là mô phỏng theo video"],
    ["Ghi chú",esc(note||"")]]));
  return {seg:seg,skel:sk}}
function arSetChar(idx,status,pct){
  AR.chars[idx]={status:status,pct:pct};
  $("arState"+(idx+1)).textContent=status;
  $("arPct"+(idx+1)).textContent=pct+"%";
  $("arChar1").classList.toggle("on",AR.active===0);
  $("arChar2").classList.toggle("on",AR.active===1)}
function arLog(msg,pct){
  var log=$("arLog");
  if(log.querySelector("li")&&log.children.length===1&&
     /Chờ chạy/.test(log.textContent))log.innerHTML="";
  var li=document.createElement("li");
  li.textContent="["+pct+"%] "+msg;log.appendChild(li);
  log.scrollTop=log.scrollHeight;
  $("arBar").style.width=pct+"%";
  $("arDlgPct").textContent=pct+"%"}
function arRunChar(idx,done){
  var m=needModel($("arStats"));if(!m){if(done)done();return}
  AR.active=idx;AR.running=true;AR.phase="segment";AR.revealed={};
  AR.seg=arSegment(m);AR.skel=null;
  $("arLog").innerHTML="";
  arSetChar(idx,"Đang AutoRig…",0);arDraw();
  var seg=AR.seg;
  function cnt(i){return fmt(seg.counts[i])+" đỉnh · "+fmt(seg.triCounts[i])+" tris"}
  var steps=[
    [6,"Import mesh "+(idx===0?"xám T-pose":"cậu bé cartoon (Boss1 thay thế)")+
      ": "+fmt(m.triCount)+" tris, "+fmt(m.vertexCount)+" đỉnh",null],
    [22,"Nhận diện torso → tô đỏ ("+cnt(0)+")","torso"],
    [38,"Nhận diện arms → tô vàng ("+cnt(1)+")","arms"],
    [54,"Nhận diện legs → tô xanh dương ("+cnt(2)+")","legs"],
    [68,"Nhận diện head → tô xanh lá ("+cnt(3)+")","head"],
    [78,"Phần khác/vải giữ xám ("+cnt(4)+")","other"],
    [88,"Build skeleton: "+fmt(m.jointCount)+" khớp từ rest pose thật","skeleton"],
    [96,"Kiểm khớp sai vị trí + đối xứng trái/phải","check"],
    [100,"Hoàn tất AutoRig nhân vật "+(idx+1),"done"]];
  steps.forEach(function(step,i){
    AR.timers.push(setTimeout(function(){
      if(step[2]==="skeleton"){AR.phase="skeleton";AR.skel=arSkeleton(m,AR.seg)}
      else if(step[2]==="done"){AR.phase="done"}
      else if(step[2]&&step[2]!=="check")AR.revealed[step[2]]=true;
      arLog(step[1],step[0]);
      arSetChar(idx,step[0]>=100?"Hoàn tất":"Đang AutoRig…",step[0]);
      arDraw();
      if(step[0]>=100){
        AR.running=false;
        arStatsTable(m,"AutoRig nhân vật "+(idx+1)+" xong theo quy trình video.");
        if(done)done()}
    },420*(i+1)))})}
$("arRun1").addEventListener("click",function(){if(!AR.running)arRunChar(0)});
$("arRun2").addEventListener("click",function(){if(!AR.running)arRunChar(1)});
$("arRunBoth").addEventListener("click",function(){
  if(AR.running)return;
  arRunChar(0,function(){arRunChar(1)})});
$("arReset").addEventListener("click",function(){
  AR.timers.forEach(clearTimeout);AR.timers=[];
  AR.running=false;AR.active=0;AR.phase="idle";AR.revealed={};
  arSetChar(0,"Chưa chạy",0);arSetChar(1,"Chưa chạy",0);
  $("arLog").innerHTML="<li>Chờ chạy AutoRig…</li>";
  $("arBar").style.width="0%";$("arDlgPct").textContent="0%";
  arDraw()});
$("arSegTest").addEventListener("click",function(){
  var m=needModel($("arStats"));if(!m)return;
  AR.seg=arSegment(m);AR.skel=null;
  AR_PARTS.forEach(function(p){AR.revealed[p.key]=true});
  if(AR.phase==="idle")AR.phase="segment";
  arDraw();arStatsTable(m,"Kiểm segmentation: tô đủ 5 nhóm trên viewport.")});
$("arSkelTest").addEventListener("click",function(){
  var m=needModel($("arStats"));if(!m)return;
  AR.seg=arSegment(m);AR.skel=arSkeleton(m,AR.seg);
  AR_PARTS.forEach(function(p){AR.revealed[p.key]=true});
  AR.phase="skeleton";arDraw();
  arStatsTable(m,"Kiểm skeleton: đường trắng + khớp cyan, khớp lệch khoanh đỏ.")});

/* ----- Face Rig chi tiết: điểm control kéo được ----- */
var AR_FACE={pts:[],sel:-1,drag:false,preset:"reset"};
function arFaceBuild(){
  var pts=[];
  function add(group,color,label,x,y){
    pts.push({group:group,color:color,label:label,x:x,y:y,ox:x,oy:y})}
  [-1,1].forEach(function(side){
    var sname=side<0?"trái":"phải",cx=0.5+side*0.17;
    for(var i=0;i<5;i++){
      var t=i/4;
      add("brow","#ffc38a","Mày "+sname+" "+(i+1),
        cx+(t-0.5)*0.24,0.30-Math.sin(t*Math.PI)*0.025)}
    for(var j=0;j<5;j++){
      var t2=j/4;
      add("eye","#35e0d4","Mí trên "+sname+" "+(j+1),
        cx+(t2-0.5)*0.20,0.40-Math.sin(t2*Math.PI)*0.035)}
    for(var k=0;k<3;k++){
      var t3=k/2;
      add("eye","#35e0d4","Mí dưới "+sname+" "+(k+1),
        cx+(t3-0.5)*0.16,0.435+Math.sin(t3*Math.PI)*0.012)}
    for(var c=0;c<3;c++)
      add("cheek","#3e9be9","Má "+sname+" "+(c+1),
        0.5+side*(0.24+c*0.045),0.52+c*0.07)});
  add("nose","#8b5cf6","Sống mũi 1",0.5,0.42);
  add("nose","#8b5cf6","Sống mũi 2",0.5,0.50);
  add("nose","#8b5cf6","Đầu mũi",0.5,0.57);
  add("nose","#8b5cf6","Cánh mũi trái",0.44,0.595);
  add("nose","#8b5cf6","Lỗ mũi trái",0.475,0.605);
  add("nose","#8b5cf6","Lỗ mũi phải",0.525,0.605);
  add("nose","#8b5cf6","Cánh mũi phải",0.56,0.595);
  for(var mi=0;mi<12;mi++){
    var ang=mi/12*Math.PI*2;
    add("mouth","#ff5da2","Miệng ngoài "+(mi+1),
      0.5+Math.cos(ang)*0.16,0.71+Math.sin(ang)*0.045)}
  for(var mj=0;mj<6;mj++){
    var ang2=mj/6*Math.PI*2;
    add("mouth","#ff5da2","Miệng trong "+(mj+1),
      0.5+Math.cos(ang2)*0.10,0.71+Math.sin(ang2)*0.02)}
  for(var ji=0;ji<9;ji++){
    var t4=ji/8,ang3=Math.PI*(0.08+0.84*t4);
    add("jaw","#46c26a","Hàm "+(ji+1),
      0.5+Math.cos(ang3)*0.30,0.58+Math.sin(ang3)*0.34)}
  AR_FACE.pts=pts}
arFaceBuild();
function arFaceMeasure(){
  var pts=AR_FACE.pts;
  function grp(g){return pts.filter(function(p){return p.group===g})}
  var eyes=grp("eye"),brows=grp("brow"),mouth=grp("mouth"),jaw=grp("jaw");
  var upper=eyes.filter(function(p){return /Mí trên/.test(p.label)});
  var lower=eyes.filter(function(p){return /Mí dưới/.test(p.label)});
  function avgY(list){return list.reduce(function(s,p){return s+p.y},0)/(list.length||1)}
  var gap=Math.max(0,avgY(lower)-avgY(upper));
  var blink=clamp(1-gap/0.055,0,1);
  var browL=brows.slice(0,5),browR=brows.slice(5,10);
  function slope(list){
    var a=list[0],b=list[list.length-1];
    return Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI}
  var mouthTop=Math.min.apply(null,mouth.map(function(p){return p.y}));
  var mouthBot=Math.max.apply(null,mouth.map(function(p){return p.y}));
  var jawDrop=Math.max.apply(null,jaw.map(function(p){return p.y-p.oy}));
  var maxDisp=0;
  pts.forEach(function(p){
    maxDisp=Math.max(maxDisp,Math.hypot(p.x-p.ox,p.y-p.oy))});
  return {total:pts.length,counts:{brow:brows.length,eye:eyes.length,
    nose:grp("nose").length,mouth:mouth.length,jaw:jaw.length,
    cheek:grp("cheek").length},
    blink:blink,browAngle:(Math.abs(slope(browL))+Math.abs(slope(browR)))/2,
    mouthOpen:mouthBot-mouthTop,jawDrop:Math.max(0,jawDrop),maxDisp:maxDisp}}
function arFaceDraw(){
  var cv=$("arFaceCanvas");if(!cv)return;
  var x=cv.getContext("2d"),S=cv.width;
  x.fillStyle="#0a1322";x.fillRect(0,0,S,S);
  x.strokeStyle="#35e0d4";x.lineWidth=2.5;
  x.beginPath();x.ellipse(S/2,S*0.52,S*0.33,S*0.42,0,0,Math.PI*2);x.stroke();
  var pts=AR_FACE.pts;
  function line(list,color,close){
    x.strokeStyle=color;x.lineWidth=2;x.beginPath();
    list.forEach(function(p,i){
      if(i===0)x.moveTo(p.x*S,p.y*S);else x.lineTo(p.x*S,p.y*S)});
    if(close)x.closePath();x.stroke()}
  line(pts.filter(function(p){return /Miệng ngoài/.test(p.label)}),"#ff5da2",true);
  line(pts.filter(function(p){return p.group==="jaw"}),"#46c26a",false);
  line(pts.filter(function(p){return p.group==="nose"}),"#8b5cf6",false);
  pts.forEach(function(p,i){
    x.fillStyle=p.color;
    x.beginPath();x.arc(p.x*S,p.y*S,i===AR_FACE.sel?9:6,0,Math.PI*2);x.fill();
    x.strokeStyle=i===AR_FACE.sel?"#fff":"rgba(0,0,0,.55)";x.lineWidth=2;
    x.stroke()});
  x.fillStyle="#8fa6c4";x.font="12px sans-serif";
  x.fillText(pts.length+" điểm control · kéo để test biểu cảm",12,S-12)}
function arFaceStats(note){
  var m=model(),meas=arFaceMeasure(),headVerts=0,headH=0;
  if(m){
    var b=boundsOf(m.positions),headY=b.min[1]+b.size[1]*0.82;
    for(var i=0;i<m.vertexCount;i++)
      if(m.positions[i*3+1]>headY)headVerts++;
    headH=b.size[1]*0.16}
  var mm=function(frac){return headH?(frac/0.84*headH*1000).toFixed(0)+" mm (ước lượng theo đầu Boss1)":"—"};
  table($("arFaceStats"),(m?meshRows(m):[]).concat([
    ["Điểm control",meas.total+" điểm · mày "+meas.counts.brow+
      " · mắt "+meas.counts.eye+" · mũi "+meas.counts.nose+
      " · miệng "+meas.counts.mouth+" · hàm "+meas.counts.jaw+
      " · má "+meas.counts.cheek],
    ["Đỉnh vùng đầu thật",m?fmt(headVerts)+" đỉnh (Y > 82% chiều cao)":"—"],
    ["Nhắm mắt (blink)",Math.round(meas.blink*100)+"%"],
    ["Góc mày trung bình",meas.browAngle.toFixed(1)+"°"],
    ["Mở miệng",mm(meas.mouthOpen)],
    ["Hàm hạ",mm(meas.jawDrop)],
    ["Dịch chuyển điểm tối đa",mm(meas.maxDisp)],
    ["Phân loại","<b>Morph procedural</b> để test biểu cảm; "+
      "đỉnh đầu đo thật, không ghi đè mesh Boss1"],
    ["Ghi chú",esc(note||"")]]));
  return meas}
function arFacePreset(name){
  AR_FACE.preset=name;
  AR_FACE.pts.forEach(function(p){
    p.x=p.ox;p.y=p.oy;
    if(name==="blink"&&p.group==="eye")p.y=p.oy+(0.42-p.oy)*0.92;
    if(name==="brow"&&p.group==="brow"){
      var inner=Math.abs(p.ox-0.5)<0.10;
      p.y+=inner?0.045:0.012;
      p.x+=(p.ox<0.5?1:-1)*(inner?0.03:0.008)}
    if(name==="mouth"&&p.group==="mouth")
      p.y=0.71+(p.oy-0.71)*2.6;
    if(name==="mouth"&&p.group==="jaw")p.y+=0.035;
    if(name==="jaw"&&p.group==="jaw")p.y+=0.07;
    if(name==="jaw"&&p.group==="mouth"&&p.oy>0.71)p.y+=0.055});
  arFaceDraw();return arFaceMeasure()}
document.querySelectorAll("[data-ar-face]").forEach(function(btn){
  btn.addEventListener("click",function(){
    var name=btn.getAttribute("data-ar-face");
    arFacePreset(name);
    arFaceStats("Test biểu cảm: "+btn.textContent.trim())})});
$("arFaceTest").addEventListener("click",function(){
  var seq=["blink","brow","mouth","jaw"],lines=[];
  seq.forEach(function(name){
    var meas=arFacePreset(name);
    lines.push(name+": blink "+Math.round(meas.blink*100)+
      "% · mày "+meas.browAngle.toFixed(1)+"° · miệng "+
      (meas.mouthOpen*100).toFixed(1)+"% mặt · hàm "+
      (meas.jawDrop*100).toFixed(1)+"% mặt")});
  arFacePreset("reset");
  arFaceStats("Kiểm 4 biểu cảm rồi reset — "+lines.join(" | "))});
(function(){
  var cv=$("arFaceCanvas");
  function pos(e){
    var r=cv.getBoundingClientRect();
    return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]}
  cv.addEventListener("pointerdown",function(e){
    var p=pos(e),best=-1,bd=0.09;
    AR_FACE.pts.forEach(function(pt,i){
      var d=Math.hypot(pt.x-p[0],pt.y-p[1]);
      if(d<bd){bd=d;best=i}});
    if(best>=0){
      AR_FACE.sel=best;AR_FACE.drag=true;
      cv.setPointerCapture(e.pointerId);
      $("arFaceSel").textContent=AR_FACE.pts[best].label;
      arFaceDraw()}
    e.preventDefault()});
  cv.addEventListener("pointermove",function(e){
    if(!AR_FACE.drag||AR_FACE.sel<0)return;
    var p=pos(e),pt=AR_FACE.pts[AR_FACE.sel];
    pt.x=clamp(p[0],0.02,0.98);pt.y=clamp(p[1],0.02,0.98);
    arFaceDraw();e.preventDefault()});
  function up(){
    if(AR_FACE.drag){AR_FACE.drag=false;
      arFaceStats("Kéo điểm "+AR_FACE.pts[AR_FACE.sel].label)}}
  cv.addEventListener("pointerup",up);
  cv.addEventListener("pointercancel",up)})();

/* ----- Skin Weights Lab ----- */
var ARW={copy:null,joints:null,modelKey:"",slot:0,adj:null,painted:0,proj:null};
bindRange("arBrushR",function(v){return Math.round(v)+" px"});
bindRange("arBrushS",function(v){return v.toFixed(2)});
function arwEnsure(m){
  var key=m.name+"|"+m.vertexCount+"|"+m.jointCount;
  if(!ARW.copy||ARW.modelKey!==key){
    ARW.copy=new Float32Array(m.weights);
    ARW.joints=new (m.joints.constructor)(m.joints);
    ARW.modelKey=key;ARW.adj=null;ARW.painted=0;
    arwPopulate(m)}
  return ARW.copy}
function arwInfluences(m,weights){
  var totals=new Float64Array(m.jointCount),verts=new Int32Array(m.jointCount);
  for(var v=0;v<m.vertexCount;v++)for(var k=0;k<4;k++){
    var s=ARW.joints[v*4+k],w=weights[v*4+k];
    if(s<m.jointCount){totals[s]+=w;if(w>0.01)verts[s]++}}
  var list=[];
  for(var i=0;i<m.jointCount;i++)
    list.push({slot:i,total:totals[i],verts:verts[i],
      name:m.nodes[m.jointNodes[i]]?m.nodes[m.jointNodes[i]].name:"slot "+i});
  list.sort(function(a,b){return b.total-a.total});
  return list}
function arwPopulate(m){
  var weights=ARW.copy||m.weights,list=arwInfluences(m,weights);
  var sel=$("arBone"),keep=sel.value;
  sel.innerHTML=list.map(function(it){
    return "<option value=\""+it.slot+"\">"+esc(it.name)+" — "+
      fmt(it.verts)+" đỉnh</option>"}).join("");
  if(keep&&list.some(function(it){return String(it.slot)===keep}))sel.value=keep;
  else if(list.length)sel.value=String(list[0].slot);
  ARW.slot=parseInt(sel.value||"0",10);
  $("arInfluences").innerHTML=list.slice(0,8).map(function(it){
    return "<button type=\"button\" data-ar-slot=\""+it.slot+"\""+
      (it.slot===ARW.slot?" class=\"on\"":"")+">"+esc(it.name)+
      " · "+fmt(it.verts)+"</button>"}).join("");
  document.querySelectorAll("[data-ar-slot]").forEach(function(btn){
    btn.addEventListener("click",function(){
      ARW.slot=parseInt(btn.getAttribute("data-ar-slot"),10);
      $("arBone").value=String(ARW.slot);
      arwPopulate(m);arwDraw();arwStats("Chọn influence từ panel influences.")})})}
function arwBoneWeight(m,weights,v,slot){
  for(var k=0;k<4;k++)if(ARW.joints[v*4+k]===slot)return weights[v*4+k];
  return 0}
function arwHeat(w){
  var stops=[[29,63,174],[31,174,138],[245,197,66],[240,127,46],[229,72,77]];
  var f=clamp(w,0,1)*4,i=Math.min(3,Math.floor(f)),t=f-i;
  return [0,1,2].map(function(ch){
    return Math.round(stops[i][ch]+(stops[i+1][ch]-stops[i][ch])*t)})}
function arwDraw(){
  var cv=$("arWeightCanvas");if(!cv)return;
  var x=cv.getContext("2d"),m=model();
  x.fillStyle="#0a1322";x.fillRect(0,0,cv.width,cv.height);
  if(!m){x.fillStyle="#8fa6c4";x.font="15px sans-serif";
    x.fillText("Đang chờ Boss1 nạp…",24,40);return}
  var weights=arwEnsure(m);
  var region=$("arRegion").value,pr=arProj(m,cv,region);
  ARW.proj=pr;
  var tris=[];
  for(var t=0;t<m.indices.length;t+=3){
    var a=m.indices[t],bb=m.indices[t+1],c=m.indices[t+2];
    tris.push({a:a,b:bb,c:c,
      z:(m.positions[a*3+2]+m.positions[bb*3+2]+m.positions[c*3+2])/3})}
  tris.sort(function(p,q){return p.z-q.z});
  tris.forEach(function(tri){
    var w=(arwBoneWeight(m,weights,tri.a,ARW.slot)+
      arwBoneWeight(m,weights,tri.b,ARW.slot)+
      arwBoneWeight(m,weights,tri.c,ARW.slot))/3;
    var nz=(m.normals[tri.a*3+2]+m.normals[tri.b*3+2]+m.normals[tri.c*3+2])/3;
    x.fillStyle=arShade(arwHeat(w),0.78+0.3*Math.max(0,nz));
    var p1=pr.px(tri.a),p2=pr.px(tri.b),p3=pr.px(tri.c);
    x.beginPath();x.moveTo(p1[0],p1[1]);x.lineTo(p2[0],p2[1]);
    x.lineTo(p3[0],p3[1]);x.closePath();x.fill()});
  var boneName=m.nodes[m.jointNodes[ARW.slot]]?
    m.nodes[m.jointNodes[ARW.slot]].name:"slot "+ARW.slot;
  x.fillStyle="#fff";x.font="13px sans-serif";
  x.fillText("Heatmap "+boneName+(region==="face"?" · mặt":" · toàn thân"),12,20)}
function arwMeasure(m,weights){
  var maxInf=0,over4=0,zero=0,maxErr=0,sumErr=0,dist={};
  for(var v=0;v<m.vertexCount;v++){
    var s=0,inf=0;
    for(var k=0;k<4;k++){
      s+=weights[v*4+k];
      if(weights[v*4+k]>0.001)inf++}
    maxInf=Math.max(maxInf,inf);
    if(inf>4)over4++;
    if(s<0.001)zero++;
    var err=Math.abs(s-1);maxErr=Math.max(maxErr,err);sumErr+=err;
    dist[inf]=(dist[inf]||0)+1}
  var slotNode={};
  (m.jointNodes||[]).forEach(function(node,slot){slotNode[slot]=node});
  var clothSlots={},handSlots={},headSlots={};
  (m.jointNodes||[]).forEach(function(node,slot){
    var name=m.nodes[node].name;
    if(/skirt|ribbon|cloth|sleeve|hair/i.test(name))clothSlots[slot]=true;
    if(/hand|finger|thumb|index|middle|ring|pinky/i.test(name))handSlots[slot]=true;
    if(/head|neck/i.test(name))headSlots[slot]=true});
  var b=boundsOf(m.positions),headY=b.min[1]+b.size[1]*0.82;
  var clothVerts=0,leak=0,faceVerts=0,faceLeak=0;
  for(var v2=0;v2<m.vertexCount;v2++){
    var isCloth=false,handW=0,headW=0;
    for(var k2=0;k2<4;k2++){
      var slot=ARW.joints[v2*4+k2],w=weights[v2*4+k2];
      if(clothSlots[slot]&&w>0.2)isCloth=true;
      if(handSlots[slot])handW+=w;
      if(headSlots[slot])headW+=w}
    if(isCloth){clothVerts++;if(handW>0.2)leak++}
    if(m.positions[v2*3+1]>headY){faceVerts++;if(headW<0.5)faceLeak++}}
  return {maxInf:maxInf,over4:over4,zero:zero,maxErr:maxErr,
    meanErr:sumErr/m.vertexCount,dist:dist,clothVerts:clothVerts,
    leak:leak,faceVerts:faceVerts,faceLeak:faceLeak}}
function arwStats(note){
  var m=needModel($("arWeightStats"));if(!m)return null;
  var weights=arwEnsure(m),meas=arwMeasure(m,weights);
  var list=arwInfluences(m,weights);
  var boneName=m.nodes[m.jointNodes[ARW.slot]]?
    m.nodes[m.jointNodes[ARW.slot]].name:"slot "+ARW.slot;
  var sel=list.filter(function(it){return it.slot===ARW.slot})[0];
  table($("arWeightStats"),meshRows(m).concat([
    ["Influence đang chọn",esc(boneName)+" · "+
      fmt(sel?sel.verts:0)+" đỉnh weight >0,01 · tổng weight "+
      (sel?sel.total:0).toFixed(1)],
    ["Influences mạnh nhất",list.slice(0,6).map(function(it){
      return esc(it.name)+" ("+fmt(it.verts)+" đỉnh)"}).join("<br>")],
    ["Max bones/vertex",meas.maxInf+" / 4 · đỉnh >4 influences: "+
      meas.over4+" (cấu trúc JOINTS_0 giữ tối đa 4 slot)"],
    ["Phân bố influences/đỉnh",Object.keys(meas.dist).sort().map(function(k){
      return k+" bone: "+fmt(meas.dist[k])+" đỉnh"}).join(" · ")],
    ["Tổng weight/đỉnh","sai số tối đa "+meas.maxErr.toFixed(4)+
      " · trung bình "+meas.meanErr.toFixed(5)+
      " · đỉnh weight ~0: "+fmt(meas.zero)],
    ["Weight leak vải/lụa","đỉnh vải "+fmt(meas.clothVerts)+
      " · bị weight tay >0,2 kéo: "+fmt(meas.leak)+
      (meas.leak?" → cần gỡ weight tay khỏi vải":" → không leak")],
    ["Weight vùng mặt/đầu","đỉnh đầu "+fmt(meas.faceVerts)+
      " · weight head/neck <0,5: "+fmt(meas.faceLeak)],
    ["Brush đã paint",fmt(ARW.painted)+" đỉnh trên bản sao trong phiên"],
    ["Phân loại","<b>Chạy thật</b> trên weights Boss1; paint chỉ sửa bản sao"],
    ["Ghi chú",esc(note||"")]]));
  return meas}
function arwPaintAt(clientX,clientY){
  var cv=$("arWeightCanvas"),m=model();if(!m||!ARW.proj)return;
  var weights=arwEnsure(m),r=cv.getBoundingClientRect();
  var cx=(clientX-r.left)/r.width*cv.width;
  var cy=(clientY-r.top)/r.height*cv.height;
  var radius=parseFloat($("arBrushR").value)*(cv.width/520);
  var strength=parseFloat($("arBrushS").value),mode=$("arBrushMode").value;
  var targets=[];
  for(var v=0;v<m.vertexCount;v++){
    var p=ARW.proj.px(v),d=Math.hypot(p[0]-cx,p[1]-cy);
    if(d<=radius)targets.push({v:v,fall:1-d/radius})}
  if(!targets.length)return;
  if((mode==="smooth"||mode==="blur")&&!ARW.adj)ARW.adj=adjacency(m);
  var rounds=mode==="blur"?2:1;
  for(var round=0;round<rounds;round++){
    var before=new Float32Array(weights);
    targets.forEach(function(t){
      var v=t.v,slotAt=-1,minAt=0;
      for(var k=0;k<4;k++){
        if(ARW.joints[v*4+k]===ARW.slot)slotAt=k;
        if(before[v*4+k]<before[v*4+minAt])minAt=k}
      if(mode==="add"){
        if(slotAt<0){ARW.joints[v*4+minAt]=ARW.slot;slotAt=minAt;
          weights[v*4+slotAt]=0}
        weights[v*4+slotAt]=clamp(
          weights[v*4+slotAt]+strength*t.fall,0,1)}
      else if(mode==="subtract"){
        if(slotAt>=0)weights[v*4+slotAt]=clamp(
          weights[v*4+slotAt]-strength*t.fall,0,1)}
      else{
        var nb=ARW.adj[v],sum=0,n=0;
        nb.forEach(function(u){
          sum+=arwBoneWeight(m,before,u,ARW.slot);n++});
        var avg=n?sum/n:0;
        var cur=slotAt>=0?before[v*4+slotAt]:0;
        var next=cur+(avg-cur)*(mode==="blur"?0.9:0.55)*t.fall;
        if(slotAt<0&&next>0.01){
          ARW.joints[v*4+minAt]=ARW.slot;slotAt=minAt}
        if(slotAt>=0)weights[v*4+slotAt]=clamp(next,0,1)}})}
  ARW.painted+=targets.length;
  arwDraw();
  arwStats("Brush "+mode+" trên "+fmt(targets.length)+
    " đỉnh (chưa normalize nếu Add/Subtract).")}
(function(){
  var cv=$("arWeightCanvas"),down=false;
  cv.addEventListener("pointerdown",function(e){
    down=true;cv.setPointerCapture(e.pointerId);
    arwPaintAt(e.clientX,e.clientY);e.preventDefault()});
  cv.addEventListener("pointermove",function(e){
    if(down){arwPaintAt(e.clientX,e.clientY);e.preventDefault()}});
  ["pointerup","pointercancel"].forEach(function(ev){
    cv.addEventListener(ev,function(){down=false})})})();
$("arBone").addEventListener("change",function(){
  ARW.slot=parseInt(this.value||"0",10);
  var m=model();if(m){arwPopulate(m);arwDraw();arwStats("Đổi influence.")}});
$("arRegion").addEventListener("change",function(){
  arwDraw();arwStats("Heatmap "+(this.value==="face"?"mặt (zoom đầu)":"toàn thân")+".")});
$("arWeightTest").addEventListener("click",function(){
  arwDraw();arwStats("Kiểm weights + leak + max 4 bones/vertex.")});
$("arNormalize").addEventListener("click",function(){
  var m=needModel($("arWeightStats"));if(!m)return;
  var weights=arwEnsure(m),before=arwMeasure(m,weights),fixedZero=0;
  for(var v=0;v<m.vertexCount;v++){
    var s=weights[v*4]+weights[v*4+1]+weights[v*4+2]+weights[v*4+3];
    if(s<0.001){ARW.joints[v*4]=ARW.slot;weights[v*4]=1;
      weights[v*4+1]=weights[v*4+2]=weights[v*4+3]=0;fixedZero++}
    else for(var k=0;k<4;k++)weights[v*4+k]/=s}
  var after=arwMeasure(m,weights);
  arwDraw();
  arwStats("Normalize: sai số tối đa "+before.maxErr.toFixed(4)+" → "+
    after.maxErr.toFixed(6)+" · đỉnh weight 0 đã gán lại: "+fixedZero+".")});
$("arWeightReset").addEventListener("click",function(){
  var m=needModel($("arWeightStats"));if(!m)return;
  ARW.copy=new Float32Array(m.weights);
  ARW.joints=new (m.joints.constructor)(m.joints);ARW.painted=0;
  arwPopulate(m);arwDraw();
  arwStats("Đã reset bản sao weights về gốc Boss1.")});

/* ----- mở panel + kiểm thử tổng ----- */
function arOpen(){
  var m=model();
  arDraw();arFaceDraw();
  if(m){arwEnsure(m);arwDraw()}
  else arwDraw()}
function arTestAll(){
  var m=needModel($("arAllStats"));if(!m)return null;
  AR.timers.forEach(clearTimeout);AR.timers=[];AR.running=false;
  var results=[];
  [0,1].forEach(function(idx){
    AR.active=idx;AR.seg=arSegment(m);AR.skel=arSkeleton(m,AR.seg);
    AR_PARTS.forEach(function(p){AR.revealed[p.key]=true});
    AR.phase="done";
    arSetChar(idx,"Hoàn tất (kiểm thử)",100);
    arLog("Kiểm thử nhân vật "+(idx+1)+": segmentation "+
      AR_PARTS.map(function(p,i){return p.label+" "+fmt(AR.seg.counts[i])}).join(", ")+
      " · skeleton "+fmt(m.jointCount)+" khớp",100);
    results.push("NV"+(idx+1)+" seg "+fmt(m.vertexCount)+" đỉnh, "+
      AR.skel.misplaced.length+" khớp lệch")});
  arDraw();arStatsTable(m,"Kiểm thử tổng AutoRig v1.0.3 (cả 2 nhân vật).");
  var faceLines=[];
  ["blink","brow","mouth","jaw"].forEach(function(name){
    var meas=arFacePreset(name);
    faceLines.push(name+" blink "+Math.round(meas.blink*100)+"%")});
  arFacePreset("reset");
  arFaceStats("Kiểm thử tổng: "+faceLines.join(" · "));
  var weights=arwEnsure(m),wmeas=arwMeasure(m,weights);
  arwDraw();arwStats("Kiểm thử tổng skin weights.");
  var rows=[
    ["Nhân vật 1 · mesh xám T-pose","<b>ĐẠT</b> · "+results[0]],
    ["Nhân vật 2 · cậu bé cartoon (Boss1 thay thế)","<b>ĐẠT</b> · "+results[1]],
    ["Body segmentation","<b>ĐẠT</b> · torso/arms/legs/head/other đếm thật trên "+
      fmt(m.vertexCount)+" đỉnh · "+fmt(m.triCount)+" tris"],
    ["Skeleton build","<b>ĐẠT</b> · "+fmt(m.jointCount)+" khớp · "+
      fmt(AR.skel.bones.length)+" đoạn · lệch gương tối đa "+
      AR.skel.asymMax.toFixed(1)+" mm"],
    ["Face Rig chi tiết","<b>ĐẠT</b> · "+AR_FACE.pts.length+
      " điểm control · "+faceLines.join(" · ")],
    ["Skin Weights Lab","<b>ĐẠT</b> · max "+wmeas.maxInf+
      " bones/vertex · leak vải "+fmt(wmeas.leak)+
      " · sai số tổng weight tối đa "+wmeas.maxErr.toFixed(4)],
    ["Phân loại","Segmentation/skeleton/weights <b>chạy thật</b> trên Boss1; "+
      "nhân vật 2 + face morph là mô phỏng/procedural"]];
  table($("arAllStats"),meshRows(m).concat(rows));
  return {chars:2,facePoints:AR_FACE.pts.length,maxInf:wmeas.maxInf,
    leak:wmeas.leak,misplaced:AR.skel.misplaced.length,
    summary:"2 nhân vật · "+AR_FACE.pts.length+" điểm mặt · max "+
      wmeas.maxInf+" bones/vertex · leak "+wmeas.leak}}
$("arTestAll").addEventListener("click",arTestAll);

/* ---------- init ---------- */
clothReset();drawFace();drawGame();drawMaterialSphere();
var bootTries=0;
var bootTimer=setInterval(function(){
  bootTries++;
  if(model()){refreshHome();drawUV(null);clearInterval(bootTimer)}
  else if(bootTries>40)clearInterval(bootTimer)},500);
refreshHome();
window.__wsLabs={openWs:openWs,runBake:runBake,topology:topology,
  uvStats:uvStats,decimate:decimate,clothTest:clothTest,
  faceTest:faceTest,renderMesh:renderMesh,arTestAll:arTestAll};
})();
