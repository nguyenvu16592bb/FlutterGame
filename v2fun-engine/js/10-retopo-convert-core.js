
/* ===== Retopology + Meshy/Mixamo/v2fun conversion core =====
   Chạy thật trong trình duyệt trên model đang nạp (MC core).
   Quad remesh = ghép cặp tam giác kề (greedy), Hausdorff = đo
   điểm-tới-mặt trên mẫu đỉnh; ghi rõ trong giao diện. */
var CV=(function(){
"use strict";
var MM=MC._math;
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function qNorm(q){var l=Math.hypot(q[0],q[1],q[2],q[3])||1;
  return [q[0]/l,q[1]/l,q[2]/l,q[3]/l]}
function qAxis(ax,ang){var l=Math.hypot(ax[0],ax[1],ax[2])||1,
  s=Math.sin(ang/2);return [ax[0]/l*s,ax[1]/l*s,ax[2]/l*s,Math.cos(ang/2)]}
function qMul(a,b){return MM.qMul(a,b)}
function qConj(q){return [-q[0],-q[1],-q[2],q[3]]}
function sub(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]}
function add(a,b){return [a[0]+b[0],a[1]+b[1],a[2]+b[2]]}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],
  a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function vlen(v){return Math.hypot(v[0],v[1],v[2])}
function vnorm(v,fb){var l=vlen(v);return l<1e-9?(fb||[0,1,0]):
  [v[0]/l,v[1]/l,v[2]/l]}
function dist(a,b){return vlen(sub(a,b))}
function bendRad(a,b,c){var u=sub(b,a),v=sub(c,b);
  var d=(u[0]*v[0]+u[1]*v[1]+u[2]*v[2])/
    Math.max(1e-9,vlen(u)*vlen(v));
  return Math.acos(clamp(d,-1,1))}
function stripPrefix(n){return String(n||"")
  .replace(/^mixamorig[:_]?/i,"")}
var RD=180/Math.PI;
var ROLE_NAME={hips:"Hips",spine:"Spine",chest:"Spine1",
  neck:"Neck",head:"Head",shoulderL:"LeftShoulder",
  armL:"LeftArm",foreL:"LeftForeArm",handL:"LeftHand",
  shoulderR:"RightShoulder",armR:"RightArm",
  foreR:"RightForeArm",handR:"RightHand",
  upLegL:"LeftUpLeg",legL:"LeftLeg",footL:"LeftFoot",
  toeL:"LeftToeBase",upLegR:"RightUpLeg",legR:"RightLeg",
  footR:"RightFoot",toeR:"RightToeBase"};
var CORE17=["hips","spine","chest","neck","head","armL","foreL",
  "handL","armR","foreR","handR","upLegL","legL","footL",
  "upLegR","legR","footR"];
var CORE19=CORE17.concat(["shoulderL","shoulderR"]);
var CORE21=CORE19.concat(["toeL","toeR"]);
function coreCounts(roles){
  function cnt(list){return list.filter(function(r){
    return roles[r]!==undefined}).length}
  return {c17:cnt(CORE17),c19:cnt(CORE19),c21:cnt(CORE21)}}

/* ---------- model clone / finalize ---------- */
function boundsOf(pos){
  var mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
  for(var i=0;i<pos.length;i+=3)for(var a=0;a<3;a++){
    var v=pos[i+a];if(v<mn[a])mn[a]=v;if(v>mx[a])mx[a]=v}
  return {min:mn,max:mx,size:[mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]]}}
function computeNormals(pos,idx){
  var n=new Float32Array(pos.length);
  for(var i=0;i<idx.length;i+=3){
    var a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3;
    var ux=pos[b]-pos[a],uy=pos[b+1]-pos[a+1],uz=pos[b+2]-pos[a+2];
    var vx=pos[c]-pos[a],vy=pos[c+1]-pos[a+1],vz=pos[c+2]-pos[a+2];
    var nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    [a,b,c].forEach(function(o){n[o]+=nx;n[o+1]+=ny;n[o+2]+=nz});}
  for(var j=0;j<n.length;j+=3){
    var l=Math.hypot(n[j],n[j+1],n[j+2])||1;
    n[j]/=l;n[j+1]/=l;n[j+2]/=l}
  return n}
function finalize(m){
  m.nodes.forEach(function(n,i){n.index=i;
    n.t=n.t||[0,0,0];n.q=qNorm(n.q||[0,0,0,1]);
    n.s=n.s||[1,1,1];n.children=[]});
  m.nodes.forEach(function(n){
    if(n.parent!==undefined&&n.parent>=0&&m.nodes[n.parent])
      m.nodes[n.parent].children.push(n.index);
    else n.parent=-1});
  m.roots=m.nodes.filter(function(n){return n.parent<0})
    .map(function(n){return n.index});
  m.order=[];var seen={};
  function visit(i){if(seen[i]||!m.nodes[i])return;seen[i]=1;
    var p=m.nodes[i].parent;
    if(p>=0)visit(p);m.order.push(i)}
  m.nodes.forEach(function(n){visit(n.index)});
  m.restLocal=m.nodes.map(function(n){
    return MM.mCompose(n.t,n.q,n.s)});
  m.restWorld=new Array(m.nodes.length);
  m.order.forEach(function(i){var p=m.nodes[i].parent;
    m.restWorld[i]=p>=0?MM.mMul(m.restWorld[p],m.restLocal[i]):
      m.restLocal[i].slice()});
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
  var maxErr=0,zeroW=0,nan=0,i;
  for(i=0;i<m.vertexCount;i++){
    var s=m.weights[i*4]+m.weights[i*4+1]+
      m.weights[i*4+2]+m.weights[i*4+3];
    if(Math.abs(s-1)>maxErr)maxErr=Math.abs(s-1);
    if(s<0.001)zeroW++;
    if(!isFinite(m.positions[i*3]+m.positions[i*3+1]+
      m.positions[i*3+2]))nan++;}
  m.weightMaxErr=maxErr;m.zeroWeightVerts=zeroW;m.nanVerts=nan;
  m.fingerCount=m.nodes.filter(function(n){
    return /hand(thumb|index|middle|ring|pinky)/i
      .test(MC.normName(n.name))}).length;
  m.extraBones=m.nodes.filter(function(n){
    return /skirt|hair|tail|cloth|ribbon/i.test(n.name)})
    .map(function(n){return n.name});
  delete m._legAlign;delete m._armAlign;delete m._legVerts;
  return m}
function cloneModel(m){
  var c={name:m.name,format:m.format,byteLength:m.byteLength,
    nodes:m.nodes.map(function(n){
      return {name:n.name,parent:(n.parent===undefined?-1:n.parent),
        children:(n.children||[]).slice(),
        t:(n.t||[0,0,0]).slice(),q:(n.q||[0,0,0,1]).slice(),
        s:(n.s||[1,1,1]).slice(),mesh:n.mesh,skin:n.skin}}),
    positions:new Float32Array(m.positions),
    normals:m.normals?new Float32Array(m.normals):null,
    uvs:new Float32Array(m.uvs),
    indices:new Uint32Array(m.indices),
    joints:new Uint16Array(m.joints),
    weights:new Float32Array(m.weights),
    jointNodes:(m.jointNodes||[]).slice(),
    ibm:(m.ibm||[]).map(function(x){return x.slice()}),
    hasSkin:!!m.hasSkin,meshNodeIndex:m.meshNodeIndex,
    meshName:m.meshName||"Mesh",baseColor:(m.baseColor||[1,1,1,1]).slice(),
    alphaMode:m.alphaMode||"OPAQUE",doubleSided:!!m.doubleSided,
    uvOrigin:m.uvOrigin||"top",texture:m.texture||null,
    materialCount:m.materialCount||0,
    textureCount:m.textureCount||0,imageCount:m.imageCount||0,
    srcGLB:m.srcGLB||null,animations:[],warnings:[]};
  return finalize(c)}
function nodePos(m,i){var w=m.restWorld[i];
  return [w[12],w[13],w[14]]}
function weightTotals(m){
  var tot=new Float64Array(m.jointCount),
      cnt=new Int32Array(m.jointCount);
  for(var v=0;v<m.vertexCount;v++)for(var k=0;k<4;k++){
    var j=m.joints[v*4+k],w=m.weights[v*4+k];
    if(j<m.jointCount){tot[j]+=w;if(w>0.001)cnt[j]++}}
  return {tot:tot,cnt:cnt}}
/* remove nodes; joint weights of removed joints move to the
   nearest surviving ancestor joint (or are dropped+renormalized) */
function removeNodes(m,removeSet){
  var remove={};
  Object.keys(removeSet).forEach(function(k){remove[+k]=1});
  if(!Object.keys(remove).length)return m;
  var jointSlot={};
  m.jointNodes.forEach(function(n,j){jointSlot[n]=j});
  function survivingAncestor(i){
    var p=m.nodes[i].parent,guard=0;
    while(p>=0&&guard++<200){
      if(!remove[p])return p;
      p=m.nodes[p].parent}
    return -1}
  function ancestorJointSlot(i){
    var p=m.nodes[i].parent,guard=0;
    while(p>=0&&guard++<200){
      if(!remove[p]&&jointSlot[p]!==undefined)
        return jointSlot[p];
      p=m.nodes[p].parent}
    return -1}
  var slotTransfer={};
  m.jointNodes.forEach(function(n,j){
    if(remove[n])slotTransfer[j]=ancestorJointSlot(n)});
  var map=[],nodes=[];
  m.nodes.forEach(function(n,i){
    map[i]=remove[i]?-1:nodes.length;
    if(!remove[i])nodes.push(null)});
  var oldWorld=m.restWorld;
  m.nodes.forEach(function(n,i){
    if(remove[i])return;
    var anc=survivingAncestor(i);
    var t=n.t.slice(),q=n.q.slice(),sc=n.s.slice();
    if(n.parent>=0&&remove[n.parent]&&oldWorld){
      var localM=anc>=0?MM.mMul(
        MM.mInvert(oldWorld[anc]),oldWorld[i]):oldWorld[i];
      var dec=MM.mDecompose(localM);
      t=dec.t;q=qNorm(dec.q);sc=dec.s}
    nodes[map[i]]={name:n.name,
      parent:anc>=0?map[anc]:-1,children:[],
      t:t,q:q,s:sc,
      mesh:n.mesh,skin:n.skin}});
  var newJointNodes=[],newIbm=[],slotMap={};
  m.jointNodes.forEach(function(n,j){
    if(remove[n])return;
    slotMap[j]=newJointNodes.length;
    newJointNodes.push(map[n]);newIbm.push(m.ibm[j])});
  var joints=new Uint16Array(m.joints),
      weights=new Float32Array(m.weights);
  for(var v=0;v<m.vertexCount;v++){
    var acc={};
    for(var k=0;k<4;k++){
      var j=m.joints[v*4+k],w=m.weights[v*4+k];
      if(w<=0)continue;
      var target=slotMap[j];
      if(target===undefined){
        var tr=slotTransfer[j];
        target=tr>=0?slotMap[tr]:undefined}
      if(target===undefined)continue;
      acc[target]=(acc[target]||0)+w}
    var list=Object.keys(acc).map(function(key){
      return [+key,acc[key]]}).sort(function(a,b){
      return b[1]-a[1]}).slice(0,4);
    var sum=list.reduce(function(s,x){return s+x[1]},0);
    for(var k2=0;k2<4;k2++){
      if(k2<list.length&&sum>0){
        joints[v*4+k2]=list[k2][0];
        weights[v*4+k2]=list[k2][1]/sum}
      else{joints[v*4+k2]=0;weights[v*4+k2]=0}}}
  m.nodes=nodes;m.jointNodes=newJointNodes;m.ibm=newIbm;
  m.joints=joints;m.weights=weights;
  if(m.meshNodeIndex>=0)m.meshNodeIndex=map[m.meshNodeIndex];
  return finalize(m)}
function classifySource(m){
  var names=m.jointNodes.map(function(i){return m.nodes[i].name});
  var bone=names.filter(function(n){
    return /^Bone_\d+$/i.test(stripPrefix(n))}).length;
  var mix=names.filter(function(n){
    return /^mixamorig:/i.test(n)}).length;
  var kind=bone>=Math.max(5,names.length*0.5)?"meshy":
    mix>=Math.max(5,names.length*0.5)?"mixamo":
    m.mappedCount>=17?"v2fun":"unknown";
  return {kind:kind,boneCount:bone,mixamoCount:mix,
    jointCount:names.length,mapped:m.mappedCount,
    label:kind==="meshy"?"Meshy Smart Rig (Bone_000)":
      kind==="mixamo"?"Mixamo (mixamorig:*)":
      kind==="v2fun"?"v2fun / tên chuẩn Mixamo không tiền tố":
      "Chưa rõ chuẩn xương"}}

/* ---------- nhận diện xương: tên + hình học (Bone_000) ---------- */
function identifyBones(m){
  var roles={},fingers={},extras={},method=[];
  Object.keys(m.map).forEach(function(r){roles[r]=m.map[r]});
  if(Object.keys(roles).length)method.push("tên xương");
  var jointSet={};
  m.jointNodes.forEach(function(i){jointSet[i]=1});
  m.jointNodes.forEach(function(i){
    var mm=MC.normName(m.nodes[i].name)
      .match(/^(left|right)hand(thumb|index|middle|ring|pinky)(\d)$/);
    if(mm)fingers[i]=(mm[1]==="left"?"Left":"Right")+"Hand"+
      mm[2].charAt(0).toUpperCase()+mm[2].slice(1)+mm[3]});
  var needGeo=Object.keys(roles).length<17||
    roles.hips===undefined;
  var H=m.bounds.size[1]||1;
  var jointYs=m.jointNodes.map(function(i){
    return nodePos(m,i)[1]});
  var Hj=jointYs.length?Math.max.apply(null,jointYs)-
    Math.min.apply(null,jointYs):H;
  if(!(Hj>0.2))Hj=H;
  var pos={};
  m.jointNodes.forEach(function(i){pos[i]=nodePos(m,i)});
  function jointChildren(i){
    return m.nodes[i].children.filter(function(c){
      return jointSet[c]})}
  var subCache={};
  function subtree(i){
    if(subCache[i])return subCache[i];
    var s={size:1,minY:pos[i][1],maxY:pos[i][1],
      maxAbsX:Math.abs(pos[i][0]),sumX:pos[i][0]};
    subCache[i]=s;
    jointChildren(i).forEach(function(c){
      var cs=subtree(c);
      s.size+=cs.size;s.sumX+=cs.sumX;
      s.minY=Math.min(s.minY,cs.minY);
      s.maxY=Math.max(s.maxY,cs.maxY);
      s.maxAbsX=Math.max(s.maxAbsX,cs.maxAbsX)});
    return s}
  var facing=1;
  if(needGeo&&m.jointNodes.length){
    method.push("hình học/topology (Bone_000)");
    /* hips: joint gốc có cây con lớn nhất */
    var roots=m.jointNodes.filter(function(i){
      var p=m.nodes[i].parent;return p<0||!jointSet[p]});
    var hips=roots.sort(function(a,b){
      return subtree(b).size-subtree(a).size})[0];
    if(roles.hips===undefined)roles.hips=hips;
    hips=roles.hips;
    var hipKids=jointChildren(hips);
    /* nhánh cột sống: vươn cao nhất */
    var spineRoot=null,bestTop=-1;
    hipKids.forEach(function(c){
      var t=subtree(c).maxY;
      if(t>bestTop&&t>pos[hips][1]+0.15*Hj){
        bestTop=t;spineRoot=c}});
    /* chân: nhánh chạm gần sàn, hai phía x */
    function legRoots(parent,depth){
      var out=[];
      jointChildren(parent).forEach(function(c){
        if(c===spineRoot)return;
        var s=subtree(c);
        if(s.minY>m.bounds.min[1]+0.1*H)return;
        var meanX=s.sumX/s.size;
        if(Math.abs(pos[c][0])<0.02*H&&depth<3){
          var inner=legRoots(c,depth+1);
          if(inner.length>=2){
            if(extras[c]===undefined&&
               /^Bone_\d+$/i.test(stripPrefix(m.nodes[c].name)))
              extras[c]="Pelvis";
            out=out.concat(inner);return}}
        out.push(c)});
      return out}
    var legs=legRoots(hips,0);
    function mainChild(i){
      var kids=jointChildren(i);
      if(!kids.length)return -1;
      return kids.sort(function(a,b){
        return subtree(b).size-subtree(a).size})[0]}
    function chainFrom(root,stopAtBranch){
      var chain=[root],cur=root,guard=0;
      while(guard++<12){
        var kids=jointChildren(cur);
        if(!kids.length)break;
        if(stopAtBranch&&kids.length>=3)break;
        var nxt=mainChild(cur);
        if(nxt<0)break;
        chain.push(nxt);cur=nxt}
      return chain}
    legs.forEach(function(root){
      var side=pos[root][0]>=0?"L":"R";
      var chain=chainFrom(root,false);
      if(roles["upLeg"+side]===undefined&&chain[0]!==undefined)
        roles["upLeg"+side]=chain[0];
      if(roles["leg"+side]===undefined&&chain[1]!==undefined)
        roles["leg"+side]=chain[1];
      if(roles["foot"+side]===undefined&&chain[2]!==undefined)
        roles["foot"+side]=chain[2];
      if(roles["toe"+side]===undefined&&chain[3]!==undefined)
        roles["toe"+side]=chain[3]});
    if(roles.footL!==undefined&&roles.toeL!==undefined)
      facing=(pos[roles.toeL][2]-pos[roles.footL][2])<0?-1:1;
    /* cột sống + tay + cổ/đầu */
    if(spineRoot!==null){
      var spineNodes=[],cur=spineRoot,guard=0,armBranches=[],
          centerBranch=null;
      while(cur>=0&&guard++<10){
        spineNodes.push(cur);
        var kids=jointChildren(cur);
        armBranches=kids.filter(function(c){
          return subtree(c).maxAbsX>0.16*Hj&&
            Math.abs(pos[c][0])>0.012*H});
        var center=kids.filter(function(c){
          return armBranches.indexOf(c)<0});
        if(armBranches.length){
          centerBranch=center.length?center.sort(
            function(a,b){
              return subtree(b).maxY-subtree(a).maxY})[0]:null;
          break}
        if(!center.length){centerBranch=null;break}
        if(center.length===1){cur=center[0];continue}
        centerBranch=center.sort(function(a,b){
          return subtree(b).maxY-subtree(a).maxY})[0];
        break}
      if(roles.spine===undefined&&spineNodes[0]!==undefined)
        roles.spine=spineNodes[0];
      var chest=spineNodes[spineNodes.length-1];
      if(roles.chest===undefined&&chest!==undefined&&
         spineNodes.length>1)roles.chest=chest;
      spineNodes.forEach(function(n,idx){
        if(extras[n]===undefined&&
           /^Bone_\d+$/i.test(stripPrefix(m.nodes[n].name))&&
           idx>0&&idx<spineNodes.length-1)
          extras[n]="Spine"+idx});
      if(centerBranch!==null&&centerBranch!==undefined){
        var headChain=chainFrom(centerBranch,false);
        if(headChain.length>=2){
          if(roles.neck===undefined)roles.neck=headChain[0];
          if(roles.head===undefined)
            roles.head=headChain[headChain.length-1];
          headChain.slice(1,-1).forEach(function(n,idx){
            if(extras[n]===undefined)extras[n]="Neck"+(idx+1)});
        }else if(headChain.length===1){
          if(roles.head===undefined)roles.head=headChain[0]}}
      /* tay */
      var armParents=spineNodes.slice();
      armBranches.forEach(function(root){
        var side=pos[root][0]>=0?"L":"R";
        var chain=chainFrom(root,true);
        var idx=0;
        if(chain.length>=4&&Math.abs(pos[root][0])<0.09*Hj){
          if(roles["shoulder"+side]===undefined)
            roles["shoulder"+side]=chain[0];
          idx=1}
        if(roles["arm"+side]===undefined&&chain[idx]!==undefined)
          roles["arm"+side]=chain[idx];
        if(roles["fore"+side]===undefined&&
           chain[idx+1]!==undefined)
          roles["fore"+side]=chain[idx+1];
        if(roles["hand"+side]===undefined&&
           chain[idx+2]!==undefined)
          roles["hand"+side]=chain[idx+2]});
      /* ngón tay */
      ["L","R"].forEach(function(side){
        var hand=roles["hand"+side];
        if(hand===undefined)return;
        var sideName=side==="L"?"Left":"Right";
        var branches=jointChildren(hand).map(function(c){
          return chainFrom(c,false)});
        if(branches.length<3)return;
        var thumbIdx=0,bestD=1e9;
        branches.forEach(function(ch,bi){
          var d=dist(pos[hand],pos[ch[0]]);
          if(d<bestD){bestD=d;thumbIdx=bi}});
        var rest=branches.filter(function(_,bi){
          return bi!==thumbIdx}).sort(function(a,b){
          return facing*(pos[b[0]][2]-pos[a[0]][2])});
        var order=[["Thumb",branches[thumbIdx]]];
        ["Index","Middle","Ring","Pinky"].forEach(
          function(fname,fi){
            if(rest[fi])order.push([fname,rest[fi]])});
        order.forEach(function(pair){
          pair[1].forEach(function(n,seg){
            if(fingers[n]===undefined)
              fingers[n]=sideName+"Hand"+pair[0]+(seg+1)})})});
    }
  }
  /* xương phụ còn lại: váy/tóc/đuôi/extra theo vị trí */
  var assigned={};
  Object.keys(roles).forEach(function(r){assigned[roles[r]]=1});
  Object.keys(fingers).forEach(function(i){assigned[+i]=1});
  Object.keys(extras).forEach(function(i){assigned[+i]=1});
  var extraSeq={};
  function extraName(base){
    extraSeq[base]=(extraSeq[base]||0)+1;
    return base+extraSeq[base]}
  m.jointNodes.forEach(function(i){
    if(assigned[i])return;
    var orig=stripPrefix(m.nodes[i].name);
    if(!/^Bone_\d+$/i.test(orig)&&orig){extras[i]=orig;return}
    var p=pos[i]||nodePos(m,i);
    var hipsY=roles.hips!==undefined?
      (pos[roles.hips]||nodePos(m,roles.hips))[1]:H*0.5;
    var base;
    if(p[1]<hipsY&&Math.abs(p[0])<0.06*H)
      base=facing*p[2]>=0?"SkirtFront":"SkirtBack";
    else if(p[1]>hipsY+0.35*H)base="Hair";
    else if(p[1]<hipsY&&facing*p[2]<0)base="Tail";
    else base="Extra";
    extras[i]=extraName(base)});
  return {roles:roles,fingers:fingers,extras:extras,
    method:method.join(" + ")||"tên xương",facing:facing}}
function hipsRollDeg(m,hipsIdx){
  if(hipsIdx===undefined)return 0;
  var q=MM.qFromMat(m.restWorld[hipsIdx]);
  var up=[2*(q[0]*q[1]+q[3]*q[2]),
          1-2*(q[0]*q[0]+q[2]*q[2]),
          2*(q[1]*q[2]-q[3]*q[0])];
  return Math.atan2(up[0],up[1])*RD}
function fixHipsRoll(m,hipsIdx){
  var before=hipsRollDeg(m,hipsIdx);
  if(Math.abs(before)<1)return {before:before,after:before};
  var oldWorld=m.restWorld.map(function(w){return w.slice()});
  var hp=nodePos(m,hipsIdx);
  var delta=qAxis([0,0,1],-before/RD);
  var R=MM.mCompose([0,0,0],delta,[1,1,1]);
  var T1=MM.mCompose(hp,[0,0,0,1],[1,1,1]);
  var T2=MM.mCompose([-hp[0],-hp[1],-hp[2]],[0,0,0,1],[1,1,1]);
  var D=MM.mMul(T1,MM.mMul(R,T2));
  var newHipsWorld=MM.mMul(D,oldWorld[hipsIdx]);
  var parent=m.nodes[hipsIdx].parent;
  var parentWorld=parent>=0?oldWorld[parent]:
    MM.mCompose([0,0,0],[0,0,0,1],[1,1,1]);
  var local=MM.mDecompose(MM.mMul(
    MM.mInvert(parentWorld),newHipsWorld));
  m.nodes[hipsIdx].t=local.t;m.nodes[hipsIdx].q=qNorm(local.q);
  m.nodes[hipsIdx].s=local.s;
  /* con trực tiếp bù local để world không đổi */
  m.nodes[hipsIdx].children.forEach(function(c){
    var cl=MM.mDecompose(MM.mMul(
      MM.mInvert(newHipsWorld),oldWorld[c]));
    m.nodes[c].t=cl.t;m.nodes[c].q=qNorm(cl.q);
    m.nodes[c].s=cl.s});
  finalize(m);
  return {before:before,after:hipsRollDeg(m,hipsIdx)}}
function insertNeck(m,chestIdx,headIdx){
  var chestW=m.restWorld[chestIdx],headW=m.restWorld[headIdx];
  var cp=nodePos(m,chestIdx),hp=nodePos(m,headIdx);
  var np=[cp[0]+(hp[0]-cp[0])*0.55,
          cp[1]+(hp[1]-cp[1])*0.55,
          cp[2]+(hp[2]-cp[2])*0.55];
  var neckWorld=MM.mCompose(np,MM.qFromMat(headW),[1,1,1]);
  var local=MM.mDecompose(MM.mMul(
    MM.mInvert(chestW),neckWorld));
  var idx=m.nodes.length;
  m.nodes.push({name:"Neck",parent:chestIdx,children:[],
    t:local.t,q:qNorm(local.q),s:[1,1,1]});
  m.nodes[headIdx].parent=idx;
  var headLocal=MM.mDecompose(MM.mMul(
    MM.mInvert(neckWorld),headW));
  m.nodes[headIdx].t=headLocal.t;
  m.nodes[headIdx].q=qNorm(headLocal.q);
  m.nodes[headIdx].s=headLocal.s;
  m.jointNodes.push(idx);
  m.ibm.push(MM.mInvert(neckWorld));
  finalize(m);
  return idx}

/* ---------- chỉnh tư thế nghỉ bằng delta world + deform mesh ---------- */
function applyWorldDeltas(m,deltas){
  var keys=Object.keys(deltas);
  if(!keys.length)return m;
  var newWorld=new Array(m.nodes.length);
  m.order.forEach(function(i){
    var p=m.nodes[i].parent;
    var base=p>=0?MM.mMul(newWorld[p],m.restLocal[i]):
      m.restLocal[i].slice();
    if(deltas[i]){
      var pos=[base[12],base[13],base[14]];
      var R=MM.mCompose([0,0,0],deltas[i],[1,1,1]);
      var T1=MM.mCompose(pos,[0,0,0,1],[1,1,1]);
      var T2=MM.mCompose([-pos[0],-pos[1],-pos[2]],
        [0,0,0,1],[1,1,1]);
      base=MM.mMul(MM.mMul(T1,MM.mMul(R,T2)),base)}
    newWorld[i]=base});
  var outPos=new Float32Array(m.positions.length);
  var outNor=new Float32Array(m.positions.length);
  MC.skinPositions(m,newWorld,outPos,outNor);
  m.positions=outPos;m.normals=outNor;
  m.order.forEach(function(i){
    var p=m.nodes[i].parent;
    var local=p>=0?MM.mMul(MM.mInvert(newWorld[p]),newWorld[i]):
      newWorld[i];
    var d=MM.mDecompose(local);
    m.nodes[i].t=d.t;m.nodes[i].q=qNorm(d.q);m.nodes[i].s=d.s});
  finalize(m);
  m.ibm=m.jointNodes.map(function(n){
    return MM.mInvert(m.restWorld[n])});
  return m}
function angleFromVertical(a,b){
  var d=sub(b,a);
  return Math.atan2(Math.hypot(d[0],d[2]),-d[1])*RD}
function splayDeg(a,b,side){
  var d=sub(b,a);
  return Math.atan2(side*d[0],-d[1])*RD}
function measurePose(m){
  var r=m.map,out={};
  function P(role){return r[role]!==undefined?
    nodePos(m,r[role]):null}
  ["L","R"].forEach(function(s){
    var arm=P("arm"+s),fore=P("fore"+s),hand=P("hand"+s);
    var up=P("upLeg"+s),leg=P("leg"+s),foot=P("foot"+s),
        toe=P("toe"+s);
    var side=s==="L"?1:-1;
    if(arm&&fore)out["arm"+s]=angleFromVertical(arm,fore);
    if(arm&&fore&&hand)out["elbow"+s]=bendRad(arm,fore,hand)*RD;
    if(up&&leg)out["thigh"+s]=splayDeg(up,leg,side);
    if(leg&&foot)out["shin"+s]=splayDeg(leg,foot,side);
    if(foot&&toe)out["toeYaw"+s]=Math.atan2(
      side*(toe[0]-foot[0]),toe[2]-foot[2])*RD});
  var byName={};
  m.nodes.forEach(function(n,i){
    byName[stripPrefix(n.name)]=i});
  var curls=[];
  ["Left","Right"].forEach(function(sideName){
    var wrist=byName[sideName+"Hand"]!==undefined?
      nodePos(m,byName[sideName+"Hand"]):null;
    if(!wrist)return;
    ["Thumb","Index","Middle","Ring","Pinky"].forEach(
      function(f){
        var j1=byName[sideName+"Hand"+f+"1"],
            j2=byName[sideName+"Hand"+f+"2"],
            j3=byName[sideName+"Hand"+f+"3"];
        if(j1===undefined||j2===undefined||j3===undefined)
          return;
        curls.push((bendRad(wrist,nodePos(m,j1),
            nodePos(m,j2))+
          bendRad(nodePos(m,j1),nodePos(m,j2),
            nodePos(m,j3)))*RD)})});
  out.fingerCurlMean=curls.length?
    curls.reduce(function(s,x){return s+x},0)/curls.length:0;
  out.fingerCurlMax=curls.length?Math.max.apply(null,curls):0;
  out.hipsRoll=r.hips!==undefined?hipsRollDeg(m,r.hips):0;
  return out}
function adjustRestPose(m,opts){
  opts=opts||{};
  var before=measurePose(m);
  for(var iter=0;iter<2;iter++){
    var r=m.map,deltas={};
    function P(role){return r[role]!==undefined?
      nodePos(m,r[role]):null}
    ["L","R"].forEach(function(s){
      var side=s==="L"?1:-1;
      var arm=P("arm"+s),fore=P("fore"+s),hand=P("hand"+s);
      var up=P("upLeg"+s),leg=P("leg"+s),foot=P("foot"+s),
          toe=P("toe"+s);
      if(opts.armTarget!==null&&opts.armTarget!==undefined&&
         arm&&fore){
        var cur=splayDeg(arm,fore,side);
        var dArm=(opts.armTarget-cur)/RD;
        if(Math.abs(dArm)>0.01&&r["arm"+s]!==undefined)
          deltas[r["arm"+s]]=qAxis([0,0,1],side*dArm)}
      if(opts.elbowMax!==undefined&&arm&&fore&&hand){
        var bend=bendRad(arm,fore,hand);
        if(bend*RD>opts.elbowMax&&r["fore"+s]!==undefined){
          var ax=cross(sub(fore,arm),sub(hand,fore));
          if(vlen(ax)>1e-9)
            deltas[r["fore"+s]]=qAxis(ax,
              -(bend-opts.elbowMax/RD)*0.85)}}
      if(opts.legTarget!==undefined&&up&&leg){
        var curLeg=splayDeg(up,leg,side);
        var dLeg=(opts.legTarget-curLeg)/RD;
        if(Math.abs(dLeg)>0.01&&r["upLeg"+s]!==undefined)
          deltas[r["upLeg"+s]]=qAxis([0,0,1],side*dLeg);
        if(foot&&r["leg"+s]!==undefined){
          var shinTarget=opts.shinTarget!==undefined?
            opts.shinTarget:3;
          var dShin=(shinTarget-splayDeg(leg,foot,side))/RD-
            dLeg;
          if(Math.abs(dShin)>0.01)
            deltas[r["leg"+s]]=qAxis([0,0,1],side*dShin)}}
      if(opts.toeYawTarget!==undefined&&foot&&toe){
        var yaw=Math.atan2(side*(toe[0]-foot[0]),
          toe[2]-foot[2])*RD;
        var dYaw=(yaw-opts.toeYawTarget)/RD;
        if(Math.abs(dYaw)>0.01&&r["foot"+s]!==undefined)
          deltas[r["foot"+s]]=qAxis([0,1,0],-side*dYaw)}});
    if(opts.fingerStraighten){
      var byName={};
      m.nodes.forEach(function(n,i){
        byName[stripPrefix(n.name)]=i});
      ["Left","Right"].forEach(function(sideName){
        var wristI=byName[sideName+"Hand"];
        if(wristI===undefined)return;
        var wrist=nodePos(m,wristI);
        var mid1=byName[sideName+"HandMiddle1"];
        var foreI=byName[sideName+(sideName==="Left"?"":"")+
          "ForeArm"];
        if(mid1!==undefined&&foreI!==undefined){
          var wb=bendRad(nodePos(m,foreI),wrist,
            nodePos(m,mid1));
          if(wb*RD>18){
            var wax=cross(sub(wrist,nodePos(m,foreI)),
              sub(nodePos(m,mid1),wrist));
            if(vlen(wax)>1e-9&&!deltas[wristI])
              deltas[wristI]=qAxis(wax,-(wb-10/RD)*0.8)}}
        ["Thumb","Index","Middle","Ring","Pinky"].forEach(
          function(f){
            var j1=byName[sideName+"Hand"+f+"1"],
                j2=byName[sideName+"Hand"+f+"2"],
                j3=byName[sideName+"Hand"+f+"3"];
            if(j1===undefined||j2===undefined||j3===undefined)
              return;
            var b1=bendRad(wrist,nodePos(m,j1),nodePos(m,j2));
            if(b1*RD>8){
              var ax1=cross(sub(nodePos(m,j1),wrist),
                sub(nodePos(m,j2),nodePos(m,j1)));
              if(vlen(ax1)>1e-9)
                deltas[j1]=qAxis(ax1,-b1*0.65)}
            var b2=bendRad(nodePos(m,j1),nodePos(m,j2),
              nodePos(m,j3));
            if(b2*RD>8){
              var ax2=cross(sub(nodePos(m,j2),nodePos(m,j1)),
                sub(nodePos(m,j3),nodePos(m,j2)));
              if(vlen(ax2)>1e-9)
                deltas[j2]=qAxis(ax2,-b2*0.65)}})})}
    if(!Object.keys(deltas).length)break;
    applyWorldDeltas(m,deltas)}
  if(opts.legTarget!==undefined){
    var shift=-m.bounds.min[1];
    if(Math.abs(shift)>0.002&&Math.abs(shift)<0.08){
      for(var vi=0;vi<m.vertexCount;vi++)
        m.positions[vi*3+1]+=shift;
      if(m.map.hips!==undefined)
        m.nodes[m.map.hips].t[1]+=shift;
      finalize(m);
      m.ibm=m.jointNodes.map(function(n){
        return MM.mInvert(m.restWorld[n])})}}
  return {before:before,after:measurePose(m)}}
/* ---------- dọn xương: wrapper / leaf / zero-length / trùng tên ---------- */
function cleanupBones(m){
  var removed={wrapper:0,leaf:0,zeroLength:0};
  var jointSet={};
  m.jointNodes.forEach(function(i){jointSet[i]=1});
  var wrap={};
  m.nodes.forEach(function(n,i){
    if(i===m.meshNodeIndex||jointSet[i])return;
    if(/smartrigarmature|armature/i.test(n.name)||
       (n.parent<0&&n.children.length===1&&
        jointSet[n.children[0]]))
      wrap[i]=1});
  if(Object.keys(wrap).length){
    removed.wrapper=Object.keys(wrap).length;
    removeNodes(m,wrap)}
  for(var pass=0;pass<4;pass++){
    var wt=weightTotals(m),slot={};
    m.jointNodes.forEach(function(n,j){slot[n]=j});
    var keepNames={};
    Object.keys(ROLE_NAME).forEach(function(r){
      keepNames[ROLE_NAME[r]]=1});
    var rem={};
    m.jointNodes.forEach(function(i){
      var name=stripPrefix(m.nodes[i].name);
      if(keepNames[name])return;
      if(/hand(thumb|index|middle|ring|pinky)\d/i.test(
           MC.normName(name)))return;
      var jointKids=m.nodes[i].children.filter(function(c){
        return m.jointNodes.indexOf(c)>=0});
      var total=wt.tot[slot[i]]||0;
      var parent=m.nodes[i].parent;
      var len=parent>=0?dist(nodePos(m,i),nodePos(m,parent)):1;
      if(len<0.001&&total<0.01){
        rem[i]=1;removed.zeroLength++}
      else if(!jointKids.length&&total<0.01){
        rem[i]=1;removed.leaf++}});
    if(!Object.keys(rem).length)break;
    removeNodes(m,rem)}
  return removed}
function dedupeNames(m){
  var seen={},renamed=0;
  m.nodes.forEach(function(n){
    if(seen[n.name]){
      var k=2;
      while(seen[n.name+"_"+k])k++;
      n.name=n.name+"_"+k;renamed++}
    seen[n.name]=1});
  return renamed}
function renameForTarget(m,id,target){
  var mapping=[];
  var roleByNode={};
  Object.keys(id.roles).forEach(function(r){
    roleByNode[id.roles[r]]=ROLE_NAME[r]});
  m.jointNodes.forEach(function(i){
    var base=roleByNode[i]||id.fingers[i]||id.extras[i]||
      stripPrefix(m.nodes[i].name);
    var isCloth=/skirt|hair|tail|cloth|ribbon/i.test(base);
    var next=target==="mixamo"&&!isCloth?
      "mixamorig:"+base:base;
    if(m.nodes[i].name!==next)
      mapping.push([m.nodes[i].name,next]);
    m.nodes[i].name=next});
  if(m.meshNodeIndex>=0)
    m.nodes[m.meshNodeIndex].name=
      target==="v2fun"?"Mesh":(m.meshName||"Mesh");
  var dup=dedupeNames(m);
  finalize(m);
  return {mapping:mapping,duplicatesFixed:dup}}
function ensureNeck(m,id){
  if(id.roles.neck!==undefined)
    return {synthesized:false,neck:id.roles.neck};
  if(id.roles.chest===undefined||id.roles.head===undefined)
    return {synthesized:false,neck:undefined};
  var idx=insertNeck(m,id.roles.chest,id.roles.head);
  id.roles.neck=idx;
  return {synthesized:true,neck:idx}}

/* ---------- sửa weight lụa/vải leak ---------- */
function clothLeak(m,fix){
  var clothSlots={},clothSegs=[];
  m.jointNodes.forEach(function(n,j){
    if(/skirt|cloth|ribbon/i.test(m.nodes[n].name)){
      clothSlots[j]=1;
      var p=nodePos(m,n);
      var kids=m.nodes[n].children.filter(function(c){
        return m.jointNodes.indexOf(c)>=0});
      if(kids.length)clothSegs.push([p,nodePos(m,kids[0])]);
      else if(m.nodes[n].parent>=0)
        clothSegs.push([nodePos(m,m.nodes[n].parent),p]);
      else clothSegs.push([p,p])}});
  if(!Object.keys(clothSlots).length)
    return {clothBones:0,leakVerts:0,fixed:0,weightMoved:0};
  var hipsY=m.map.hips!==undefined?
    nodePos(m,m.map.hips)[1]:m.bounds.size[1]*0.45;
  function segDist(p,a,b){
    var ab=sub(b,a),t=clamp(
      ((p[0]-a[0])*ab[0]+(p[1]-a[1])*ab[1]+
       (p[2]-a[2])*ab[2])/Math.max(1e-12,
       ab[0]*ab[0]+ab[1]*ab[1]+ab[2]*ab[2]),0,1);
    return dist(p,[a[0]+ab[0]*t,a[1]+ab[1]*t,a[2]+ab[2]*t])}
  var leakVerts=0,fixed=0,weightMoved=0;
  for(var v=0;v<m.vertexCount;v++){
    var cw=0,k;
    for(k=0;k<4;k++)
      if(clothSlots[m.joints[v*4+k]])cw+=m.weights[v*4+k];
    if(cw<=0.2)continue;
    var p=[m.positions[v*3],m.positions[v*3+1],
           m.positions[v*3+2]];
    var dMin=1e9;
    clothSegs.forEach(function(sg){
      dMin=Math.min(dMin,segDist(p,sg[0],sg[1]))});
    var leak=p[1]>hipsY+0.12||dMin>0.3;
    if(!leak)continue;
    leakVerts++;
    if(!fix)continue;
    var acc={},sum=0;
    for(k=0;k<4;k++){
      var j=m.joints[v*4+k],w=m.weights[v*4+k];
      if(clothSlots[j]||w<=0)continue;
      acc[j]=(acc[j]||0)+w;sum+=w}
    if(sum<1e-6){
      var bestJ=0,bestD=1e18;
      m.jointNodes.forEach(function(n,j){
        if(clothSlots[j])return;
        var d=dist(p,nodePos(m,n));
        if(d<bestD){bestD=d;bestJ=j}});
      acc[bestJ]=1;sum=1}
    var list=Object.keys(acc).map(function(key){
      return [+key,acc[key]/sum]}).sort(function(a,b){
      return b[1]-a[1]}).slice(0,4);
    for(k=0;k<4;k++){
      if(k<list.length){
        m.joints[v*4+k]=list[k][0];
        m.weights[v*4+k]=list[k][1]}
      else{m.joints[v*4+k]=0;m.weights[v*4+k]=0}}
    fixed++;weightMoved+=cw}
  if(fix&&fixed)finalize(m);
  return {clothBones:Object.keys(clothSlots).length,
    leakVerts:leakVerts,fixed:fixed,weightMoved:weightMoved}}
/* ---------- chuyển đổi ---------- */
function removeWrapperOnly(m){
  var jointSet={},wrap={};
  m.jointNodes.forEach(function(i){jointSet[i]=1});
  m.nodes.forEach(function(n,i){
    if(i===m.meshNodeIndex||jointSet[i])return;
    if(/smartrigarmature|armature/i.test(n.name)||
       (n.parent<0&&n.children.length===1&&
        jointSet[n.children[0]]))
      wrap[i]=1});
  if(Object.keys(wrap).length)removeNodes(m,wrap);
  return Object.keys(wrap).length}
function convertToMixamo(src,opts){
  opts=opts||{};
  var m=cloneModel(src);
  var wrappers=removeWrapperOnly(m);
  var id=identifyBones(m);
  var method0=id.method;
  var neck=ensureNeck(m,id);
  id=identifyBones(m);
  var ren=renameForTarget(m,id,"mixamo");
  var cleaned=cleanupBones(m);
  id=identifyBones(m);
  var hipsIdx=id.roles.hips;
  var roll=hipsIdx!==undefined?fixHipsRoll(m,hipsIdx):
    {before:0,after:0};
  var pose=null;
  if(opts.pose==="t"||opts.pose==="a"){
    pose=adjustRestPose(m,{
      armTarget:opts.pose==="t"?88:45,
      elbowMax:opts.pose==="t"?6:15,
      legTarget:7,toeYawTarget:6,
      fingerStraighten:true})}
  finalize(m);
  id=identifyBones(m);
  var counts=coreCounts(id.roles);
  var boneLeft=m.jointNodes.filter(function(i){
    return /^Bone_\d+$/i.test(stripPrefix(m.nodes[i].name))
  }).length;
  var mixCount=m.jointNodes.filter(function(i){
    return /^mixamorig:/.test(m.nodes[i].name)}).length;
  return {model:m,report:{
    method:method0,wrappersRemoved:wrappers,
    neckSynthesized:neck.synthesized,
    mapping:ren.mapping,duplicatesFixed:ren.duplicatesFixed,
    cleaned:cleaned,hipsRoll:roll,pose:pose,
    counts:counts,boneLeft:boneLeft,mixamoCount:mixCount,
    jointCount:m.jointCount,fingerCount:m.fingerCount,
    roles:id.roles}}}
function convertToV2fun(src,opts){
  opts=opts||{};
  var m=cloneModel(src);
  var wrappers=removeWrapperOnly(m);
  var id=identifyBones(m);
  var method0=id.method;
  var neck=ensureNeck(m,id);
  id=identifyBones(m);
  var ren=renameForTarget(m,id,"v2fun");
  var cleaned=cleanupBones(m);
  id=identifyBones(m);
  var hipsIdx=id.roles.hips;
  var roll=hipsIdx!==undefined?fixHipsRoll(m,hipsIdx):
    {before:0,after:0};
  var pose=null;
  if(opts.fixRest!==false){
    var cur=measurePose(m);
    var armT=null;
    var armCur=Math.max(cur.armL||0,cur.armR||0);
    if(armCur>55)armT=35;
    else if(armCur>0&&armCur<12)armT=20;
    pose=adjustRestPose(m,{armTarget:armT,elbowMax:32,
      legTarget:7,toeYawTarget:6,fingerStraighten:true})}
  var leakBefore=clothLeak(m,false);
  var leak=opts.fixCloth===false?leakBefore:clothLeak(m,true);
  finalize(m);
  id=identifyBones(m);
  var counts=coreCounts(id.roles);
  return {model:m,report:{
    method:method0,wrappersRemoved:wrappers,
    neckSynthesized:neck.synthesized,
    mapping:ren.mapping,duplicatesFixed:ren.duplicatesFixed,
    cleaned:cleaned,hipsRoll:roll,pose:pose,
    leakBefore:leakBefore,leak:leak,
    counts:counts,jointCount:m.jointCount,
    fingerCount:m.fingerCount,roles:id.roles,
    roots:m.roots.map(function(i){return m.nodes[i].name})}}}
function preflight(m,target){
  var id=identifyBones(m),counts=coreCounts(id.roles);
  var names=m.jointNodes.map(function(i){
    return m.nodes[i].name});
  var dup=names.length-new Set(names).size;
  var bone=names.filter(function(n){
    return /^Bone_\d+$/i.test(stripPrefix(n))}).length;
  var wt=weightTotals(m);
  var leafZero=0,zeroLen=0;
  m.jointNodes.forEach(function(i,j){
    var kids=m.nodes[i].children.filter(function(c){
      return m.jointNodes.indexOf(c)>=0});
    if(!kids.length&&wt.tot[j]<0.01)leafZero++;
    var p=m.nodes[i].parent;
    if(p>=0&&dist(nodePos(m,i),nodePos(m,p))<0.001)zeroLen++});
  var maxInf=0;
  for(var v=0;v<m.vertexCount;v++){
    var c=0;
    for(var k=0;k<4;k++)if(m.weights[v*4+k]>0.001)c++;
    if(c>maxInf)maxInf=c}
  var rows=[
    {ok:counts.c17===17,label:"Khớp lõi 17/17",
     detail:counts.c17+"/17 · 19: "+counts.c19+
       "/19 · 21: "+counts.c21+"/21"},
    {ok:id.roles.neck!==undefined,label:"Có Neck",
     detail:id.roles.neck!==undefined?
       m.nodes[id.roles.neck].name:"THIẾU Neck"},
    {ok:bone===0,label:"Không còn Bone_000",
     detail:"còn "+bone+" xương Bone_*"},
    {ok:dup===0,label:"Không trùng tên xương",
     detail:dup+" tên trùng"},
    {ok:Math.abs(hipsRollDeg(m,id.roles.hips))<2,
     label:"Hips roll ≈ 0°",
     detail:hipsRollDeg(m,id.roles.hips).toFixed(2)+"°"},
    {ok:zeroLen===0,label:"Không xương dài 0",
     detail:zeroLen+" xương dài <1 mm"},
    {ok:m.weightMaxErr<0.01&&m.zeroWeightVerts===0,
     label:"Weights chuẩn",
     detail:"sai số tổng max "+m.weightMaxErr.toFixed(4)+
       " · đỉnh weight 0: "+m.zeroWeightVerts+
       " · max "+maxInf+" bones/vertex"},
    {ok:m.bounds.size[1]>0.3&&m.bounds.size[1]<3,
     label:"Chiều cao hợp lệ (m, Y-up)",
     detail:m.bounds.size.map(function(x){
       return x.toFixed(2)}).join(" × ")+" m"},
    {ok:true,label:"Leaf weight 0 (thông tin)",
     detail:leafZero+" leaf không weight (Neck tổng hợp/"+
       "đầu ngón có thể thuộc nhóm này)"},
    {ok:true,label:"Texture nhúng khi xuất",
     detail:m.srcGLB?"giữ material/texture gốc của GLB nguồn":
       m.texture?"baseColor nhúng trong FBX/GLB":
       "không có texture"}];
  if(target==="mixamo"){
    var mix=names.filter(function(n){
      return /^mixamorig:/.test(n)}).length;
    rows.push({ok:mix>=21,label:"Tiền tố mixamorig:*",
      detail:mix+"/"+names.length+" xương có tiền tố "+
        "(váy/tóc/đuôi giữ tên riêng)"})}
  if(target==="v2fun"){
    rows.push({ok:m.roots.length===2&&
        stripPrefix(m.nodes[m.roots[0]].name)==="Hips",
      label:"Scene roots [Hips, Mesh]",
      detail:"roots ["+m.roots.map(function(i){
        return m.nodes[i].name}).join(", ")+
        "] · skin.skeleton=Hips khi xuất GLB"})}
  return rows}

/* ---------- xuất GLB (giữ texture gốc nếu nguồn là GLB) ---------- */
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
  return out}
function writeGLB(m,opts){
  opts=opts||{};
  var chunks=[],offset=0,views=[],accessors=[];
  function addData(bytes,target){
    var pad=pad4(offset);
    if(pad){chunks.push(new Uint8Array(pad));offset+=pad}
    var view={buffer:0,byteOffset:offset,
      byteLength:bytes.length};
    if(target)view.target=target;
    views.push(view);chunks.push(bytes);offset+=bytes.length;
    return views.length-1}
  function addAccessor(typed,type,comp,target,minMax){
    var bytes=new Uint8Array(typed.buffer,typed.byteOffset,
      typed.byteLength);
    var view=addData(bytes,target);
    var nComp={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[type];
    var acc={bufferView:view,componentType:comp,
      count:typed.length/nComp,type:type};
    if(minMax){acc.min=minMax[0];acc.max=minMax[1]}
    accessors.push(acc);return accessors.length-1}
  var b=m.bounds;
  var posAcc=addAccessor(m.positions,"VEC3",5126,34962,
    [b.min,b.max]);
  var norAcc=addAccessor(m.normals,"VEC3",5126,34962);
  var uvs=m.uvs;
  if(m.uvOrigin==="bottom"){
    uvs=new Float32Array(m.uvs);
    for(var u=0;u<m.vertexCount;u++)uvs[u*2+1]=1-uvs[u*2+1]}
  var uvAcc=addAccessor(uvs,"VEC2",5126,34962);
  var useShort=m.jointCount>255;
  var jntAcc=addAccessor(useShort?m.joints:
    new Uint8Array(m.joints),"VEC4",useShort?5123:5121,34962);
  var wgtAcc=addAccessor(m.weights,"VEC4",5126,34962);
  var idx32=m.vertexCount>65535;
  var idxAcc=addAccessor(idx32?m.indices:
    new Uint16Array(m.indices),"SCALAR",idx32?5125:5123,34963);
  var ibmFlat=new Float32Array(m.jointCount*16);
  m.ibm.forEach(function(x,j){ibmFlat.set(x,j*16)});
  var ibmAcc=addAccessor(ibmFlat,"MAT4",5126);
  var images=null,textures=null,samplers=null,materials=null;
  if(m.srcGLB&&m.srcGLB.json&&m.srcGLB.json.images&&
     m.srcGLB.json.images.length){
    var sj=m.srcGLB.json,sbin=m.srcGLB.bin;
    images=sj.images.map(function(img){
      if(img.bufferView!==undefined){
        var bv=sj.bufferViews[img.bufferView];
        var bytes=sbin.subarray(bv.byteOffset||0,
          (bv.byteOffset||0)+bv.byteLength);
        return {bufferView:addData(
          new Uint8Array(bytes)),mimeType:img.mimeType,
          name:img.name}}
      return img});
    textures=JSON.parse(JSON.stringify(sj.textures||[]));
    samplers=JSON.parse(JSON.stringify(sj.samplers||[]));
    materials=JSON.parse(JSON.stringify(sj.materials||[]));
  }else{
    var material={name:"Material_0",doubleSided:true,
      pbrMetallicRoughness:{baseColorFactor:m.baseColor,
        metallicFactor:0,roughnessFactor:0.85}};
    if(m.texture&&m.texture.bytes&&m.texture.bytes.length){
      var imgView=addData(m.texture.bytes);
      images=[{bufferView:imgView,
        mimeType:m.texture.mime||"image/png",name:"BaseColor"}];
      textures=[{source:0,sampler:0}];
      samplers=[{magFilter:9729,minFilter:9987,
        wrapS:10497,wrapT:10497}];
      material.pbrMetallicRoughness.baseColorTexture={index:0}}
    if(m.alphaMode&&m.alphaMode!=="OPAQUE")
      material.alphaMode=m.alphaMode;
    materials=[material]}
  var animations=null;
  if(opts.animation){
    var sampled=MC.sampleTracks(m,opts.animation.poseFn,
      opts.animation.dur,opts.animation.fps||24);
    if(sampled.tracks.length){
      var timeAcc=addAccessor(new Float32Array(sampled.times),
        "SCALAR",5126,null,
        [[0],[sampled.times[sampled.times.length-1]]]);
      var animSamplers=[],channels=[];
      sampled.tracks.forEach(function(tr){
        var rot=new Float32Array(tr.rotations.length*4);
        tr.rotations.forEach(function(q,i){rot.set(q,i*4)});
        var rotAcc=addAccessor(rot,"VEC4",5126);
        animSamplers.push({input:timeAcc,output:rotAcc,
          interpolation:"LINEAR"});
        channels.push({sampler:animSamplers.length-1,
          target:{node:tr.node,path:"rotation"}});
        if(tr.moves){
          var tt=new Float32Array(tr.translations.length*3);
          tr.translations.forEach(function(t,i){
            tt.set(t,i*3)});
          var tAcc=addAccessor(tt,"VEC3",5126);
          animSamplers.push({input:timeAcc,output:tAcc,
            interpolation:"LINEAR"});
          channels.push({sampler:animSamplers.length-1,
            target:{node:tr.node,path:"translation"}})}});
      animations=[{name:opts.animation.name||"Walk",
        samplers:animSamplers,channels:channels}]}}
  var meshIdx=m.meshNodeIndex;
  var nodes=m.nodes.map(function(n,i){
    var node={name:n.name,translation:n.t.slice(),
      rotation:n.q.slice(),scale:n.s.slice()};
    if(n.children.length)node.children=n.children.slice();
    if(i===meshIdx){
      node.mesh=0;if(m.hasSkin)node.skin=0;
      if(!n.children.length){
        node.translation=[0,0,0];node.rotation=[0,0,0,1];
        node.scale=[1,1,1]}}
    return node});
  var roots=(opts.roots||m.roots).slice();
  if(meshIdx<0){
    nodes.push({name:m.meshName||"Mesh",mesh:0,
      skin:m.hasSkin?0:undefined});
    meshIdx=nodes.length-1;
    if(roots.indexOf(meshIdx)<0)roots.push(meshIdx)}
  var json={asset:{version:"2.0",
      generator:opts.generator||"V2FUN Engine v2027 convert"},
    scene:0,scenes:[{name:"Scene",nodes:roots}],
    nodes:nodes,
    meshes:[{name:m.meshName||"Mesh",primitives:[{
      attributes:{POSITION:posAcc,NORMAL:norAcc,
        TEXCOORD_0:uvAcc,JOINTS_0:jntAcc,WEIGHTS_0:wgtAcc},
      indices:idxAcc,material:0}]}],
    materials:materials,
    skins:m.hasSkin?[{name:"Skin",
      joints:m.jointNodes.slice(),
      inverseBindMatrices:ibmAcc,
      skeleton:opts.skeleton!==undefined?opts.skeleton:
        (m.jointNodes.length?m.jointNodes[0]:undefined)}]:
      undefined,
    buffers:[{byteLength:offset}],
    bufferViews:views,accessors:accessors};
  if(images&&images.length){json.images=images;
    json.textures=textures;json.samplers=samplers}
  if(animations)json.animations=animations;
  var bin=new Uint8Array(offset),p=0;
  chunks.forEach(function(c){bin.set(c,p);p+=c.length});
  json.buffers[0].byteLength=offset;
  return buildGLBBytes(json,bin)}
function staticPoseFn(m){
  return function(t,need){
    return {world:m.restWorld,
      locals:m.nodes.map(function(n){
        return {t:n.t.slice(),q:n.q.slice(),
          s:n.s.slice()}})}}}
function exportFBXBytes(m,version,animation){
  if(animation)
    return MC.exportFBX(m,animation.poseFn,animation.dur,
      animation.fps||24,animation.name||"Walk",version);
  return MC.exportFBX(m,staticPoseFn(m),1/24,24,
    "BindPose",version)}
/* ---------- gait mẫu 144f + BVH CMU31 ---------- */
function gaitParams(t){
  var ph=Math.PI*2*t,s=Math.sin(ph),c=Math.cos(ph);
  return {legL:s*0.55,legR:-s*0.55,
    kneeL:Math.max(0.06,c)*0.85,
    kneeR:Math.max(0.06,-c)*0.85,
    armL:-s*0.45,armR:s*0.45,elbL:0.45,elbR:0.45,
    bob:Math.abs(c)*0.035,swayX:s*0.02,lean:0.09,
    twist:s*0.1,armOut:0.16,legOutL:0.12,legOutR:0.12,
    headPitch:0,rootY:0,rootZ:0}}
function gaitGroundShift(m){
  if(m._gaitShift!==undefined)return m._gaitShift;
  var stride=Math.max(1,Math.floor(m.vertexCount/1500));
  var out=new Float32Array(m.positions.length);
  var minY=1e9;
  for(var f=0;f<24;f++){
    var pose=MC.computePose(m,gaitParams(f/24),false);
    MC.skinPositions(m,pose.world,out,null);
    for(var i=0;i<m.vertexCount;i+=stride)
      if(out[i*3+1]<minY)minY=out[i*3+1]}
  m._gaitShift=clamp(minY,0,0.08);
  return m._gaitShift}
function gaitPoseFn(m){
  var shift=gaitGroundShift(m);
  return function(t,need){
    var pose=MC.computePose(m,gaitParams(t),true);
    if(shift>0.001){
      pose.world.forEach(function(w){w[13]-=shift});
      if(m.map.hips!==undefined)
        pose.locals[m.map.hips].t[1]-=shift}
    return need?pose:{world:pose.world,locals:null}}}
function makeBVH(m){
  var r=m.map;
  function P(role){return r[role]!==undefined?
    nodePos(m,r[role]):[0,0,0]}
  var hips=P("hips");
  var hipHalf=Math.max(6,Math.abs(P("upLegL")[0]-hips[0])*100);
  var thigh=Math.max(20,dist(P("upLegL"),P("legL"))*100);
  var shin=Math.max(20,dist(P("legL"),P("footL"))*100);
  var shoulderHalf=Math.max(10,Math.abs(P("armL")[0])*100);
  var upper=Math.max(15,dist(P("armL"),P("foreL"))*100);
  var fore=Math.max(15,dist(P("foreL"),P("handL"))*100);
  var spineH=Math.max(8,(P("chest")[1]-hips[1])*100);
  var neckH=Math.max(8,(P("head")[1]-P("chest")[1])*100);
  var lines=["HIERARCHY","ROOT Hips","{",
    "  OFFSET 0 0 0",
    "  CHANNELS 6 Xposition Yposition Zposition "+
      "Zrotation Xrotation Yrotation"];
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
    lines.push(indent+"}")}
  ["Left","Right"].forEach(function(side){
    var s=side==="Left"?1:-1;
    joint(side[0]+"HipJoint",[s*hipHalf,-3,0],"  ",
      [[side+"UpLeg",[0,-2,0],
        [[side+"Leg",[0,-thigh,0],
          [[side+"Foot",[0,-shin,0],
            [[side+"ToeBase",[0,-4,13],
              [[side+"ToeEnd",[0,0,7],[]]]]]]]]]]])}); 
  var armKids=[];
  ["Left","Right"].forEach(function(side){
    var s=side==="Left"?1:-1;
    armKids.push([side[0]+"Shoulder",
      [s*shoulderHalf*0.45,12,0],
      [[side+"Arm",[s*shoulderHalf*0.55,0,0],
        [[side+"ForeArm",[s*upper,0,0],
          [[side+"Hand",[s*fore,0,0],
            [[side+"FingerBase",[s*9,0,0],[]],
             [side[0]+"Thumb",[s*5,-2,4],[]]]]]]]]]])});
  var neckKids=[["Neck1",[0,neckH*0.45,0],
    [["Head",[0,neckH*0.55,0],[]]]]].concat(armKids);
  joint("LowerBack",[0,spineH*0.3,0],"  ",
    [["Spine",[0,spineH*0.35,0],
      [["Spine1",[0,spineH*0.35,0],
        [["Neck",[0,neckH*0.5,0],neckKids]]]]]]);
  var fps=24,frames=144;
  lines.push("}","MOTION","Frames: "+frames,
    "Frame Time: "+(1/fps).toFixed(7));
  function deg(x){return (x*RD).toFixed(2)}
  for(var f=0;f<frames;f++){
    var t=f/fps,Pm=gaitParams(t);
    var row=[(Pm.swayX*100).toFixed(2),
      ((hips[1]+Pm.bob-gaitGroundShift(m))*100).toFixed(2),"0.00",
      "0.00",deg(Pm.lean),deg(Pm.twist)];
    ["L","R"].forEach(function(s){
      row.push("0.00","0.00","0.00",
        deg(Pm["legOut"+s]*(s==="L"?1:-1)),
        deg(Pm["leg"+s]),"0.00",
        "0.00",deg(-Pm["knee"+s]),"0.00",
        "0.00",deg(0),"0.00",
        "0.00","0.00","0.00","0.00","0.00","0.00")});
    row.push("0.00",deg(Pm.lean*0.4),"0.00",
      "0.00",deg(Pm.lean*0.3),deg(Pm.twist*0.5),
      "0.00",deg(Pm.lean*0.2),"0.00",
      "0.00",deg(Pm.lean*0.1),"0.00",
      "0.00","0.00","0.00",
      "0.00","0.00","0.00");
    ["L","R"].forEach(function(s){
      row.push("0.00","0.00","0.00",
        deg((s==="L"?1:-1)*(90-Pm.armOut*RD)),
        deg(-Pm["arm"+s]),"0.00",
        "0.00",deg(-Pm["elb"+s]),"0.00",
        "0.00","0.00","0.00",
        "0.00","0.00","0.00","0.00","0.00","0.00")});
    lines.push(row.join(" "))}
  return lines.join("\n")}
function measureGroundLoop(m){
  var frames=144,fps=24;
  var restFootY=Math.min(
    m.restWorld[m.map.footL][13],
    m.restWorld[m.map.footR][13]);
  var minSkinY=1e9,minAnkleY=1e9,contactL=0,contactR=0;
  var first=null,last=null;
  var stride=Math.max(1,Math.floor(m.vertexCount/2000));
  var out=new Float32Array(m.positions.length);
  var prevFoot=null;
  for(var f=0;f<=frames;f++){
    var pose=gaitPoseFn(m)(f/fps,false);
    if(f===0)first=pose.world.map(function(w){
      return [w[12],w[13],w[14]]});
    if(f===frames)last=pose.world.map(function(w){
      return [w[12],w[13],w[14]]});
    var fl=pose.world[m.map.footL],fr=pose.world[m.map.footR];
    minAnkleY=Math.min(minAnkleY,fl[13],fr[13]);
    if(f<frames){
      if(fl[13]<restFootY+0.025)contactL++;
      if(fr[13]<restFootY+0.025)contactR++;
      MC.skinPositions(m,pose.world,out,null);
      for(var i=0;i<m.vertexCount;i+=stride)
        if(out[i*3+1]<minSkinY)minSkinY=out[i*3+1]}}
  var seam=0;
  first.forEach(function(p,i){
    seam=Math.max(seam,dist(p,last[i]))});
  return {frames:frames,fps:fps,minSkinY:minSkinY,
    minAnkleY:minAnkleY,restFootY:restFootY,
    contactL:contactL,contactR:contactR,loopSeam:seam}}

/* ---------- topology / UV / Hausdorff ---------- */
function topologyStats(m){
  var edges={},boundary=0,manifold=0,nonManifold=0,
      degenerate=0,flipped=0;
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
    if(Math.hypot(nx,ny,nz)<1e-10)degenerate++;
    else if(nor){
      var d=nx*(nor[a*3]+nor[b*3]+nor[c*3])+
            ny*(nor[a*3+1]+nor[b*3+1]+nor[c*3+1])+
            nz*(nor[a*3+2]+nor[b*3+2]+nor[c*3+2]);
      if(d<0)flipped++}}
  Object.keys(edges).forEach(function(k){
    var n=edges[k];
    if(n===1)boundary++;
    else if(n===2)manifold++;
    else nonManifold++});
  return {edges:Object.keys(edges).length,boundary:boundary,
    manifold:manifold,nonManifold:nonManifold,
    degenerate:degenerate,flipped:flipped}}
function uvStats(m){
  var uvs=m.uvs,idx=m.indices,posSign=0,negSign=0,area=0;
  for(var t=0;t<idx.length;t+=3){
    var a=idx[t],b=idx[t+1],c=idx[t+2];
    var s=(uvs[b*2]-uvs[a*2])*(uvs[c*2+1]-uvs[a*2+1])-
          (uvs[c*2]-uvs[a*2])*(uvs[b*2+1]-uvs[a*2+1]);
    if(s<0)negSign++;else if(s>0)posSign++;
    area+=Math.abs(s)/2}
  var G=128,hit=new Uint16Array(G*G),overlap=0,covered=0;
  for(var t2=0;t2<idx.length;t2+=3){
    var p=[idx[t2],idx[t2+1],idx[t2+2]].map(function(v){
      return [clamp(uvs[v*2],0,0.999)*G,
              clamp(uvs[v*2+1],0,0.999)*G]});
    var minx=Math.max(0,Math.floor(
      Math.min(p[0][0],p[1][0],p[2][0])));
    var maxx=Math.min(G-1,Math.ceil(
      Math.max(p[0][0],p[1][0],p[2][0])));
    var miny=Math.max(0,Math.floor(
      Math.min(p[0][1],p[1][1],p[2][1])));
    var maxy=Math.min(G-1,Math.ceil(
      Math.max(p[0][1],p[1][1],p[2][1])));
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
  return {flipped:Math.min(posSign,negSign),area:area,
    coveredPct:covered/(G*G)*100,
    overlapPct:covered?overlap/covered*100:0}}
function pointTriDist(p,a,b,c){
  var ab=sub(b,a),ac=sub(c,a),ap=sub(p,a);
  var d1=ab[0]*ap[0]+ab[1]*ap[1]+ab[2]*ap[2];
  var d2=ac[0]*ap[0]+ac[1]*ap[1]+ac[2]*ap[2];
  if(d1<=0&&d2<=0)return dist(p,a);
  var bp=sub(p,b);
  var d3=ab[0]*bp[0]+ab[1]*bp[1]+ab[2]*bp[2];
  var d4=ac[0]*bp[0]+ac[1]*bp[1]+ac[2]*bp[2];
  if(d3>=0&&d4<=d3)return dist(p,b);
  var vc=d1*d4-d3*d2;
  if(vc<=0&&d1>=0&&d3<=0){
    var v=d1/(d1-d3);
    return dist(p,add(a,[ab[0]*v,ab[1]*v,ab[2]*v]))}
  var cp=sub(p,c);
  var d5=ab[0]*cp[0]+ab[1]*cp[1]+ab[2]*cp[2];
  var d6=ac[0]*cp[0]+ac[1]*cp[1]+ac[2]*cp[2];
  if(d6>=0&&d5<=d6)return dist(p,c);
  var vb=d5*d2-d1*d6;
  if(vb<=0&&d2>=0&&d6<=0){
    var w=d2/(d2-d6);
    return dist(p,add(a,[ac[0]*w,ac[1]*w,ac[2]*w]))}
  var va=d3*d6-d5*d4;
  if(va<=0&&(d4-d3)>=0&&(d5-d6)>=0){
    var bc=sub(c,b),w2=(d4-d3)/((d4-d3)+(d5-d6));
    return dist(p,add(b,[bc[0]*w2,bc[1]*w2,bc[2]*w2]))}
  var denom=1/(va+vb+vc),vv=vb*denom,ww=vc*denom;
  return dist(p,[a[0]+ab[0]*vv+ac[0]*ww,
                 a[1]+ab[1]*vv+ac[1]*ww,
                 a[2]+ab[2]*vv+ac[2]*ww])}
function hausdorff(from,to,sampleMax){
  sampleMax=sampleMax||1600;
  var cell=0.06,grid={};
  function gkey(x,y,z){return x+","+y+","+z}
  var idx=to.indices,pos=to.positions;
  for(var t=0;t<idx.length;t+=3){
    var pts=[0,1,2].map(function(k){
      var v=idx[t+k];
      return [pos[v*3],pos[v*3+1],pos[v*3+2]]});
    var mn=[0,1,2].map(function(a){
      return Math.floor(Math.min(pts[0][a],pts[1][a],
        pts[2][a])/cell)});
    var mx=[0,1,2].map(function(a){
      return Math.floor(Math.max(pts[0][a],pts[1][a],
        pts[2][a])/cell)});
    for(var x=mn[0];x<=mx[0];x++)
    for(var y=mn[1];y<=mx[1];y++)
    for(var z=mn[2];z<=mx[2];z++){
      var k=gkey(x,y,z);
      (grid[k]=grid[k]||[]).push(t/3)}}
  var stride=Math.max(1,Math.floor(from.vertexCount/sampleMax));
  var maxD=0,sum=0,n=0;
  for(var v=0;v<from.vertexCount;v+=stride){
    var p=[from.positions[v*3],from.positions[v*3+1],
           from.positions[v*3+2]];
    var cx=Math.floor(p[0]/cell),cy=Math.floor(p[1]/cell),
        cz=Math.floor(p[2]/cell);
    var best=1e9,seen={};
    for(var ring=0;ring<=3;ring++){
      for(var dx=-ring;dx<=ring;dx++)
      for(var dy=-ring;dy<=ring;dy++)
      for(var dz=-ring;dz<=ring;dz++){
        if(Math.max(Math.abs(dx),Math.abs(dy),
             Math.abs(dz))!==ring)continue;
        var list=grid[gkey(cx+dx,cy+dy,cz+dz)];
        if(!list)continue;
        for(var li=0;li<list.length;li++){
          var tri=list[li];
          if(seen[tri])continue;seen[tri]=1;
          var a=idx[tri*3],b=idx[tri*3+1],c=idx[tri*3+2];
          var d=pointTriDist(p,
            [pos[a*3],pos[a*3+1],pos[a*3+2]],
            [pos[b*3],pos[b*3+1],pos[b*3+2]],
            [pos[c*3],pos[c*3+1],pos[c*3+2]]);
          if(d<best)best=d}}
      if(best<ring*cell)break}
    if(best<1e8){maxD=Math.max(maxD,best);sum+=best;n++}}
  return {max:maxD,mean:n?sum/n:0,samples:n}}
/* ---------- decimate QEM theo mục tiêu tris ---------- */
async function decimateModel(src,targetTris,opts){
  opts=opts||{};
  var keepUV=opts.keepUV!==false,
      keepSkin=opts.keepSkin!==false,
      keepSil=opts.keepSilhouette!==false;
  var m=cloneModel(src);
  var nV=m.vertexCount;
  var pos=[],uv=[],nor=[],jnt=[],wgt=[];
  var i,k;
  for(i=0;i<nV;i++){
    pos.push([m.positions[i*3],m.positions[i*3+1],
              m.positions[i*3+2]]);
    nor.push([m.normals[i*3],m.normals[i*3+1],
              m.normals[i*3+2]]);
    uv.push([m.uvs[i*2],m.uvs[i*2+1]]);
    var jj=[],ww=[];
    for(k=0;k<4;k++){jj.push(m.joints[i*4+k]);
      ww.push(m.weights[i*4+k])}
    jnt.push(jj);wgt.push(ww)}
  var tris=[];
  for(i=0;i<m.indices.length;i+=3)
    tris.push([m.indices[i],m.indices[i+1],m.indices[i+2]]);
  var triAlive=new Uint8Array(tris.length).fill(1);
  var vertAlive=new Uint8Array(nV).fill(1);
  var vertTris=[];
  for(i=0;i<nV;i++)vertTris.push(new Set());
  tris.forEach(function(t,ti){
    t.forEach(function(v){vertTris[v].add(ti)})});
  /* quadrics */
  var Q=[];
  for(i=0;i<nV;i++)Q.push(new Float64Array(10));
  function triNormal(t){
    var a=pos[t[0]],b=pos[t[1]],c=pos[t[2]];
    var u=sub(b,a),v=sub(c,a),n=cross(u,v);
    var l=vlen(n);
    return l<1e-12?null:{n:[n[0]/l,n[1]/l,n[2]/l],
      area:l/2}}
  tris.forEach(function(t){
    var tn=triNormal(t);if(!tn)return;
    var n=tn.n,a=pos[t[0]];
    var d=-(n[0]*a[0]+n[1]*a[1]+n[2]*a[2]);
    var p=[n[0],n[1],n[2],d],w=tn.area;
    t.forEach(function(v){
      var q=Q[v],idx=0;
      for(var r=0;r<4;r++)for(var c=r;c<4;c++)
        q[idx++]+=w*p[r]*p[c]})});
  function qError(q,p){
    var x=p[0],y=p[1],z=p[2];
    return q[0]*x*x+2*q[1]*x*y+2*q[2]*x*z+2*q[3]*x+
           q[4]*y*y+2*q[5]*y*z+2*q[6]*y+
           q[7]*z*z+2*q[8]*z+q[9]}
  function qAdd(a,b){
    var o=new Float64Array(10);
    for(var i2=0;i2<10;i2++)o[i2]=a[i2]+b[i2];
    return o}
  function optimalPoint(q,a,b){
    var A=[[q[0],q[1],q[2]],[q[1],q[4],q[5]],
           [q[2],q[5],q[7]]];
    var rhs=[-q[3],-q[6],-q[8]];
    var det=A[0][0]*(A[1][1]*A[2][2]-A[1][2]*A[2][1])-
            A[0][1]*(A[1][0]*A[2][2]-A[1][2]*A[2][0])+
            A[0][2]*(A[1][0]*A[2][1]-A[1][1]*A[2][0]);
    var scale=Math.abs(A[0][0])+Math.abs(A[1][1])+
      Math.abs(A[2][2]);
    if(Math.abs(det)>1e-12*Math.pow(scale||1,3)){
      function det3(M){
        return M[0][0]*(M[1][1]*M[2][2]-M[1][2]*M[2][1])-
               M[0][1]*(M[1][0]*M[2][2]-M[1][2]*M[2][0])+
               M[0][2]*(M[1][0]*M[2][1]-M[1][1]*M[2][0])}
      var p=[0,1,2].map(function(col){
        var M=A.map(function(row,r){
          return row.map(function(v,c){
            return c===col?rhs[r]:v})});
        return det3(M)/det});
      var edgeLen=dist(a,b);
      if(dist(p,a)<edgeLen*1.5&&dist(p,b)<edgeLen*1.5)
        return p}
    var cand=[a,b,[(a[0]+b[0])/2,(a[1]+b[1])/2,
      (a[2]+b[2])/2]];
    var best=cand[0],bestE=1e18;
    cand.forEach(function(p){
      var e=qError(q,p);
      if(e<bestE){bestE=e;best=p}});
    return best.slice()}
  /* boundary + seam */
  var edgeCount={};
  function ekey(a,b){return a<b?a+"_"+b:b+"_"+a}
  tris.forEach(function(t){
    [[t[0],t[1]],[t[1],t[2]],[t[2],t[0]]].forEach(
      function(e){
        var k2=ekey(e[0],e[1]);
        edgeCount[k2]=(edgeCount[k2]||0)+1})});
  var boundaryVert=new Uint8Array(nV);
  Object.keys(edgeCount).forEach(function(k2){
    if(edgeCount[k2]===1){
      var parts=k2.split("_");
      boundaryVert[+parts[0]]=1;boundaryVert[+parts[1]]=1}});
  var posKeyCount={};
  pos.forEach(function(p){
    var k2=p.map(function(x){
      return Math.round(x*2000)}).join(",");
    posKeyCount[k2]=(posKeyCount[k2]||0)+1});
  var seamVert=new Uint8Array(nV);
  pos.forEach(function(p,i2){
    var k2=p.map(function(x){
      return Math.round(x*2000)}).join(",");
    if(posKeyCount[k2]>1)seamVert[i2]=1});
  function neighbors(v){
    var set=new Set();
    vertTris[v].forEach(function(ti){
      if(!triAlive[ti])return;
      tris[ti].forEach(function(x){
        if(x!==v)set.add(x)})});
    return set}
  function collapseCost(a,b){
    var q=qAdd(Q[a],Q[b]);
    var p=optimalPoint(q,pos[a],pos[b]);
    var cost=Math.max(0,qError(q,p));
    var edgeLen=dist(pos[a],pos[b]);
    cost+=edgeLen*edgeLen*1e-5;
    if(keepUV){
      var duv=Math.hypot(uv[a][0]-uv[b][0],
        uv[a][1]-uv[b][1]);
      cost+=duv*duv*0.002;
      if(seamVert[a]||seamVert[b])cost*=3}
    if(keepSkin){
      var acc={};
      [[jnt[a],wgt[a],1],[jnt[b],wgt[b],-1]].forEach(
        function(pair){
          for(var k2=0;k2<4;k2++)
            acc[pair[0][k2]]=(acc[pair[0][k2]]||0)+
              pair[2]*pair[1][k2]});
      var wd=0;
      Object.keys(acc).forEach(function(key){
        wd+=acc[key]*acc[key]});
      cost+=wd*0.001}
    if(keepSil&&(boundaryVert[a]||boundaryVert[b]))
      cost*=4;
    return {cost:cost,point:p}}
  /* binary heap */
  var heap=[];
  function hpush(item){
    heap.push(item);var i2=heap.length-1;
    while(i2>0){
      var parent=(i2-1)>>1;
      if(heap[parent].cost<=heap[i2].cost)break;
      var tmp=heap[parent];heap[parent]=heap[i2];
      heap[i2]=tmp;i2=parent}}
  function hpop(){
    var top=heap[0],last=heap.pop();
    if(heap.length){
      heap[0]=last;var i2=0;
      for(;;){
        var l=2*i2+1,r=l+1,smallest=i2;
        if(l<heap.length&&heap[l].cost<heap[smallest].cost)
          smallest=l;
        if(r<heap.length&&heap[r].cost<heap[smallest].cost)
          smallest=r;
        if(smallest===i2)break;
        var tmp=heap[smallest];heap[smallest]=heap[i2];
        heap[i2]=tmp;i2=smallest}}
    return top}
  var version=new Int32Array(nV);
  function pushEdge(a,b){
    if(a===b||!vertAlive[a]||!vertAlive[b])return;
    var c=collapseCost(a,b);
    hpush({cost:c.cost,a:a,b:b,point:c.point,
      va:version[a],vb:version[b]})}
  Object.keys(edgeCount).forEach(function(k2){
    var parts=k2.split("_");
    pushEdge(+parts[0],+parts[1])});
  var aliveTris=tris.length,collapses=0,guard=0;
  var startTris=aliveTris,lastYield=0;
  function validCollapse(a,b,p){
    var na=neighbors(a),nb=neighbors(b);
    var opposite=new Set();
    vertTris[a].forEach(function(ti){
      if(!triAlive[ti])return;
      var t=tris[ti];
      if(t.indexOf(b)>=0)
        t.forEach(function(x){
          if(x!==a&&x!==b)opposite.add(x)})});
    var common=0;
    na.forEach(function(x){
      if(nb.has(x)){common++;
        if(!opposite.has(x))common+=100}});
    if(common!==opposite.size)return false;
    var check=new Set();
    vertTris[a].forEach(function(ti){check.add(ti)});
    vertTris[b].forEach(function(ti){check.add(ti)});
    var ok=true;
    check.forEach(function(ti){
      if(!ok||!triAlive[ti])return;
      var t=tris[ti];
      if(t.indexOf(a)>=0&&t.indexOf(b)>=0)return;
      var old=triNormal(t);
      if(!old)return;
      var nt=t.map(function(x){
        return (x===a||x===b)?p:pos[x]});
      var u=sub(nt[1],nt[0]),v=sub(nt[2],nt[0]);
      var n=cross(u,v),l=vlen(n);
      if(l<1e-12){ok=false;return}
      var dot=(n[0]*old.n[0]+n[1]*old.n[1]+
        n[2]*old.n[2])/l;
      if(dot<0.05)ok=false});
    return ok}
  while(aliveTris>targetTris&&heap.length&&
        guard++<nV*30){
    var item=hpop();
    var a=item.a,b=item.b;
    if(!vertAlive[a]||!vertAlive[b])continue;
    if(version[a]!==item.va||version[b]!==item.vb)continue;
    var stillEdge=false;
    vertTris[a].forEach(function(ti){
      if(triAlive[ti]&&tris[ti].indexOf(b)>=0)
        stillEdge=true});
    if(!stillEdge)continue;
    var p=item.point;
    if(!validCollapse(a,b,p))continue;
    /* giữ đỉnh biên/seam làm điểm neo nếu cần */
    if(keepSil&&boundaryVert[b]&&!boundaryVert[a])
      p=pos[b].slice();
    else if(keepSil&&boundaryVert[a]&&!boundaryVert[b])
      p=pos[a].slice();
    var edgeLen=dist(pos[a],pos[b])||1e-9;
    var wA=clamp(1-dist(p,pos[a])/edgeLen,0,1);
    var wB=1-wA;
    /* merge attrs into a, kill b */
    uv[a]=[uv[a][0]*wA+uv[b][0]*wB,
           uv[a][1]*wA+uv[b][1]*wB];
    nor[a]=vnorm([nor[a][0]*wA+nor[b][0]*wB,
                  nor[a][1]*wA+nor[b][1]*wB,
                  nor[a][2]*wA+nor[b][2]*wB],nor[a]);
    var acc={};
    [[jnt[a],wgt[a],wA],[jnt[b],wgt[b],wB]].forEach(
      function(pair){
        for(var k2=0;k2<4;k2++){
          if(pair[1][k2]<=0)continue;
          acc[pair[0][k2]]=(acc[pair[0][k2]]||0)+
            pair[2]*pair[1][k2]}});
    var list=Object.keys(acc).map(function(key){
      return [+key,acc[key]]}).sort(function(x,y){
      return y[1]-x[1]}).slice(0,4);
    var sum=list.reduce(function(s,x){return s+x[1]},0)||1;
    jnt[a]=[0,0,0,0];wgt[a]=[0,0,0,0];
    list.forEach(function(pair,k2){
      jnt[a][k2]=pair[0];wgt[a][k2]=pair[1]/sum});
    pos[a]=p.slice();
    Q[a]=qAdd(Q[a],Q[b]);
    boundaryVert[a]=boundaryVert[a]||boundaryVert[b];
    seamVert[a]=seamVert[a]||seamVert[b];
    var affected=new Set();
    vertTris[b].forEach(function(ti){
      if(!triAlive[ti])return;
      var t=tris[ti];
      if(t.indexOf(a)>=0){
        triAlive[ti]=0;aliveTris--;
        t.forEach(function(x){vertTris[x].delete(ti)});
      }else{
        tris[ti]=t.map(function(x){
          return x===b?a:x});
        vertTris[a].add(ti);
        tris[ti].forEach(function(x){affected.add(x)})}});
    vertTris[b].clear();
    vertAlive[b]=0;
    version[a]++;version[b]++;
    collapses++;
    affected.forEach(function(x){
      if(x!==a&&vertAlive[x])pushEdge(a,x)});
    if(opts.onProgress&&collapses-lastYield>=250){
      lastYield=collapses;
      var frac=startTris>targetTris?
        (startTris-aliveTris)/(startTris-targetTris):1;
      opts.onProgress(clamp(frac,0,1),aliveTris);
      if(opts.shouldCancel&&opts.shouldCancel()){
        var err=new Error("Đã hủy decimate");
        err.cancelled=true;throw err}
      await new Promise(function(r){setTimeout(r,0)})}}
  /* compact */
  var remap=new Int32Array(nV).fill(-1),newPos=[],newNor=[],
      newUv=[],newJnt=[],newWgt=[];
  for(i=0;i<nV;i++){
    if(!vertAlive[i])continue;
    remap[i]=newPos.length/3;
    newPos.push(pos[i][0],pos[i][1],pos[i][2]);
    newNor.push(nor[i][0],nor[i][1],nor[i][2]);
    newUv.push(uv[i][0],uv[i][1]);
    for(k=0;k<4;k++){
      newJnt.push(jnt[i][k]);newWgt.push(wgt[i][k])}}
  var newIdx=[];
  tris.forEach(function(t,ti){
    if(!triAlive[ti])return;
    var a2=remap[t[0]],b2=remap[t[1]],c2=remap[t[2]];
    if(a2>=0&&b2>=0&&c2>=0&&a2!==b2&&b2!==c2&&a2!==c2)
      newIdx.push(a2,b2,c2)});
  m.positions=new Float32Array(newPos);
  m.normals=new Float32Array(newNor);
  m.uvs=new Float32Array(newUv);
  m.joints=new Uint16Array(newJnt);
  m.weights=new Float32Array(newWgt);
  m.indices=new Uint32Array(newIdx);
  finalize(m);
  return {model:m,collapses:collapses,
    targetTris:targetTris}}
function quadPairing(m){
  var edgeTri={},idx=m.indices;
  function key(a,b){return a<b?a+"_"+b:b+"_"+a}
  for(var t=0;t<idx.length;t+=3){
    var tri=t/3;
    [key(idx[t],idx[t+1]),key(idx[t+1],idx[t+2]),
     key(idx[t+2],idx[t])].forEach(function(k){
       (edgeTri[k]=edgeTri[k]||[]).push(tri)})}
  function triNormal(tri){
    var a=idx[tri*3]*3,b=idx[tri*3+1]*3,c=idx[tri*3+2]*3;
    var u=[m.positions[b]-m.positions[a],
           m.positions[b+1]-m.positions[a+1],
           m.positions[b+2]-m.positions[a+2]];
    var v=[m.positions[c]-m.positions[a],
           m.positions[c+1]-m.positions[a+1],
           m.positions[c+2]-m.positions[a+2]];
    return vnorm(cross(u,v),[0,1,0])}
  var candidates=[];
  Object.keys(edgeTri).forEach(function(k){
    var pair=edgeTri[k];
    if(pair.length!==2)return;
    var n1=triNormal(pair[0]),n2=triNormal(pair[1]);
    var dot=n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2];
    if(dot>0.86)candidates.push({a:pair[0],b:pair[1],
      dot:dot,edge:k})});
  candidates.sort(function(x,y){return y.dot-x.dot});
  var used=new Uint8Array(m.triCount),quads=[];
  candidates.forEach(function(c){
    if(used[c.a]||used[c.b])return;
    used[c.a]=1;used[c.b]=1;
    var verts=[];
    [c.a,c.b].forEach(function(tri){
      for(var k2=0;k2<3;k2++){
        var v=idx[tri*3+k2];
        if(verts.indexOf(v)<0)verts.push(v)}});
    if(verts.length===4)quads.push(verts)});
  var singles=[];
  for(var s=0;s<m.triCount;s++)
    if(!used[s])singles.push(s);
  return {quads:quads,singles:singles,
    quadPct:(quads.length+singles.length)?
      quads.length/(quads.length+singles.length)*100:0}}

function fixNeckWeights(m){
  var id=identifyBones(m);
  if(id.roles.neck===undefined||id.roles.chest===undefined||
     id.roles.head===undefined)
    return {fixed:0,neckWeight:0};
  var slot={};
  m.jointNodes.forEach(function(n,j){slot[n]=j});
  var neckSlot=slot[id.roles.neck],
      chestSlot=slot[id.roles.chest],
      headSlot=slot[id.roles.head];
  var chestY=nodePos(m,id.roles.chest)[1],
      headY=nodePos(m,id.roles.head)[1];
  var fixed=0,total=0;
  for(var v=0;v<m.vertexCount;v++){
    var y=m.positions[v*3+1];
    if(y<chestY||y>headY)continue;
    for(var k=0;k<4;k++){
      var j=m.joints[v*4+k];
      if((j===chestSlot||j===headSlot)&&
         m.weights[v*4+k]>0.4){
        var move=m.weights[v*4+k]*0.3;
        /* tìm slot trống hoặc slot neck sẵn có */
        var target=-1;
        for(var k2=0;k2<4;k2++){
          if(m.joints[v*4+k2]===neckSlot){target=k2;break}
          if(m.weights[v*4+k2]<=0.001)target=k2}
        if(target<0)continue;
        m.weights[v*4+k]-=move;
        m.joints[v*4+target]=neckSlot;
        m.weights[v*4+target]+=move;
        fixed++;total+=move;
        break}}}
  if(fixed)finalize(m);
  return {fixed:fixed,neckWeight:total}}
function recomputeNormals(m){
  m.normals=computeNormals(m.positions,m.indices);
  return m}
/* ---------- mẫu tổng hợp Meshy từ Boss1 để kiểm thử ---------- */
function syntheticMeshy(src){
  var m=cloneModel(src);
  /* gỡ Neck (Meshy Smart Rig thường thiếu Neck) */
  var neckIdx=-1;
  m.nodes.forEach(function(n,i){
    if(stripPrefix(n.name)==="Neck")neckIdx=i});
  if(neckIdx>=0){
    var rem={};rem[neckIdx]=1;
    removeNodes(m,rem)}
  /* đổi tên mọi khớp thành Bone_000 + wrapper SmartRigArmature */
  m.jointNodes.forEach(function(n,j){
    m.nodes[n].name="Bone_"+String(j).padStart(3,"0")});
  var hipsIdx=m.jointNodes[0];
  m.nodes.forEach(function(n,i){
    if(m.jointNodes.indexOf(i)>=0&&n.parent<0)hipsIdx=i});
  var wrapIdx=m.nodes.length;
  m.nodes.push({name:"SmartRigArmature",parent:-1,children:[],
    t:[0,0,0],q:[0,0,0,1],s:[1,1,1]});
  m.nodes[hipsIdx].parent=wrapIdx;
  finalize(m);
  /* xoay Hips roll 178° nhưng giữ world của con (lỗi naraka_girl) */
  var id=identifyBones(m);
  var hi=id.roles.hips;
  var oldWorld=m.restWorld.map(function(w){return w.slice()});
  var hp=nodePos(m,hi);
  var delta=qAxis([0,0,1],178/RD);
  var R=MM.mCompose([0,0,0],delta,[1,1,1]);
  var T1=MM.mCompose(hp,[0,0,0,1],[1,1,1]);
  var T2=MM.mCompose([-hp[0],-hp[1],-hp[2]],[0,0,0,1],
    [1,1,1]);
  var newHips=MM.mMul(MM.mMul(T1,MM.mMul(R,T2)),oldWorld[hi]);
  var parent=m.nodes[hi].parent;
  var pw=parent>=0?oldWorld[parent]:
    MM.mCompose([0,0,0],[0,0,0,1],[1,1,1]);
  var local=MM.mDecompose(MM.mMul(MM.mInvert(pw),newHips));
  m.nodes[hi].t=local.t;m.nodes[hi].q=qNorm(local.q);
  m.nodes[hi].s=local.s;
  m.nodes[hi].children.forEach(function(c){
    var cl=MM.mDecompose(MM.mMul(
      MM.mInvert(newHips),oldWorld[c]));
    m.nodes[c].t=cl.t;m.nodes[c].q=qNorm(cl.q);
    m.nodes[c].s=cl.s});
  finalize(m);
  m.name=src.name+"_synthetic_meshy";
  return m}
return {
  cloneModel:cloneModel,finalize:finalize,
  classifySource:classifySource,identifyBones:identifyBones,
  coreCounts:coreCounts,measurePose:measurePose,
  convertToMixamo:convertToMixamo,
  convertToV2fun:convertToV2fun,preflight:preflight,
  clothLeak:clothLeak,writeGLB:writeGLB,
  exportFBXBytes:exportFBXBytes,staticPoseFn:staticPoseFn,
  gaitParams:gaitParams,gaitPoseFn:gaitPoseFn,
  makeBVH:makeBVH,measureGroundLoop:measureGroundLoop,
  topologyStats:topologyStats,uvStats:uvStats,
  hausdorff:hausdorff,decimateModel:decimateModel,
  quadPairing:quadPairing,syntheticMeshy:syntheticMeshy,
  fixNeckWeights:fixNeckWeights,recomputeNormals:recomputeNormals,
  gaitGroundShift:gaitGroundShift,
  hipsRollDeg:hipsRollDeg,stripPrefix:stripPrefix,
  nodePos:nodePos,weightTotals:weightTotals};
})();

