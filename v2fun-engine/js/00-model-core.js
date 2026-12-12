
/* ===== V2FUN Model Core: GLB/glTF + FBX import/export, skinning, retarget ===== */
var MC=(function(){
"use strict";
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
/* ---- mat4 column-major ---- */
function mIdent(){return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]}
function mMul(a,b){var o=new Array(16);
  for(var c=0;c<4;c++)for(var r=0;r<4;r++)
    o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
  return o}
function mInvert(m){
  var a=[],i,j,k;
  for(i=0;i<4;i++){a.push([m[i],m[4+i],m[8+i],m[12+i],
    i===0?1:0,i===1?1:0,i===2?1:0,i===3?1:0]);}
  for(i=0;i<4;i++){
    var piv=i,best=Math.abs(a[i][i]);
    for(j=i+1;j<4;j++)if(Math.abs(a[j][i])>best){best=Math.abs(a[j][i]);piv=j}
    if(best<1e-12)return mIdent();
    if(piv!==i){var tmp=a[i];a[i]=a[piv];a[piv]=tmp}
    var d=a[i][i];
    for(j=0;j<8;j++)a[i][j]/=d;
    for(k=0;k<4;k++){if(k===i)continue;var f=a[k][i];
      if(f)for(j=0;j<8;j++)a[k][j]-=f*a[i][j];}
  }
  var o=new Array(16);
  for(i=0;i<4;i++)for(j=0;j<4;j++)o[j*4+i]=a[i][4+j];
  return o}
function mTrans(t){var m=mIdent();m[12]=t[0];m[13]=t[1];m[14]=t[2];return m}
function mPoint(m,p){return [
  m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12],
  m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13],
  m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]]}
function mDir(m,p){return [
  m[0]*p[0]+m[4]*p[1]+m[8]*p[2],
  m[1]*p[0]+m[5]*p[1]+m[9]*p[2],
  m[2]*p[0]+m[6]*p[1]+m[10]*p[2]]}
function mIsIdent(m,eps){eps=eps||1e-6;var I=mIdent();
  for(var i=0;i<16;i++)if(Math.abs(m[i]-I[i])>eps)return false;return true}
function mScaleTrans(m,k){var o=m.slice();o[12]*=k;o[13]*=k;o[14]*=k;return o}
/* ---- quaternion [x,y,z,w] ---- */
function qNorm(q){var l=Math.hypot(q[0],q[1],q[2],q[3])||1;
  return [q[0]/l,q[1]/l,q[2]/l,q[3]/l]}
function qMul(a,b){return [
  a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
  a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
  a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
  a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]]}
function qAxis(ax,ang){var s=Math.sin(ang/2);
  return [ax[0]*s,ax[1]*s,ax[2]*s,Math.cos(ang/2)]}
function qMat(q){q=qNorm(q);var x=q[0],y=q[1],z=q[2],w=q[3];
  return [1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w),0,
          2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w),0,
          2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y),0, 0,0,0,1]}
function qFromMat(m){
  var sx=Math.hypot(m[0],m[1],m[2])||1,sy=Math.hypot(m[4],m[5],m[6])||1,
      sz=Math.hypot(m[8],m[9],m[10])||1;
  var r00=m[0]/sx,r10=m[1]/sx,r20=m[2]/sx,
      r01=m[4]/sy,r11=m[5]/sy,r21=m[6]/sy,
      r02=m[8]/sz,r12=m[9]/sz,r22=m[10]/sz;
  var tr=r00+r11+r22,q;
  if(tr>0){var s=Math.sqrt(tr+1)*2;
    q=[(r21-r12)/s,(r02-r20)/s,(r10-r01)/s,s/4];}
  else if(r00>r11&&r00>r22){var s1=Math.sqrt(1+r00-r11-r22)*2;
    q=[s1/4,(r01+r10)/s1,(r02+r20)/s1,(r21-r12)/s1];}
  else if(r11>r22){var s2=Math.sqrt(1+r11-r00-r22)*2;
    q=[(r01+r10)/s2,s2/4,(r12+r21)/s2,(r02-r20)/s2];}
  else{var s3=Math.sqrt(1+r22-r00-r11)*2;
    q=[(r02+r20)/s3,(r12+r21)/s3,s3/4,(r10-r01)/s3];}
  return qNorm(q)}
function mCompose(t,q,s){var m=qMat(q);
  m[0]*=s[0];m[1]*=s[0];m[2]*=s[0];
  m[4]*=s[1];m[5]*=s[1];m[6]*=s[1];
  m[8]*=s[2];m[9]*=s[2];m[10]*=s[2];
  m[12]=t[0];m[13]=t[1];m[14]=t[2];return m}
function mDecompose(m){
  var s=[Math.hypot(m[0],m[1],m[2]),Math.hypot(m[4],m[5],m[6]),
         Math.hypot(m[8],m[9],m[10])];
  var det=m[0]*(m[5]*m[10]-m[6]*m[9])-m[4]*(m[1]*m[10]-m[2]*m[9])+
          m[8]*(m[1]*m[6]-m[2]*m[5]);
  if(det<0)s[0]=-s[0];
  return {t:[m[12],m[13],m[14]],q:qFromMat(m),s:s}}
/* Euler XYZ: R = Rz * Ry * Rx (FBX RotationOrder 0 convention).
   Verified against cluster TransformLink of Meshy->Mixamo FBX
   (Boss2/soi_boss): this order reproduces every bone world
   transform exactly; Rx*Ry*Rz mangled the whole skeleton. */
function qEulerXYZ(x,y,z){
  return qMul(qAxis([0,0,1],z),qMul(qAxis([0,1,0],y),qAxis([1,0,0],x)))}
function qToEulerXYZ(q){
  var m=qMat(q);
  /* R=Rz*Ry*Rx: m[2]=-sin(y), m[6]=sin(x)cos(y), m[10]=cos(x)cos(y),
     m[1]=sin(z)cos(y), m[0]=cos(z)cos(y) */
  var y=Math.asin(clamp(-m[2],-1,1));
  var x,z;
  if(Math.abs(Math.cos(y))>1e-6){
    x=Math.atan2(m[6],m[10]);z=Math.atan2(m[1],m[0]);
  }else{x=Math.atan2(-m[9],m[5]);z=0}
  return [x,y,z]}
function qEulerOrder(x,y,z,order){
  var seq={0:"XYZ",1:"XZY",2:"YXZ",3:"YZX",4:"ZXY",5:"ZYX"}[order]||"XYZ";
  var vals={X:x,Y:y,Z:z},axes={X:[1,0,0],Y:[0,1,0],Z:[0,0,1]};
  /* FBX order "XYZ" composes as Rz*Ry*Rx: last axis outermost */
  var q=qAxis(axes[seq[2]],vals[seq[2]]);
  q=qMul(q,qAxis(axes[seq[1]],vals[seq[1]]));
  q=qMul(q,qAxis(axes[seq[0]],vals[seq[0]]));
  return q}
/* ---- bone name mapping (Mixamo core 21) ---- */
function normName(n){return String(n||"").toLowerCase()
  .replace(/^mixamorig[:_]?/,"").replace(/[^a-z0-9]/g,"")}
var CORE=[
 ["hips",["hips","pelvis","root"]],
 ["spine",["spine","spine0","spine01","lowerback"]],
 ["chest",["chest","spine3","spine03","spine2","spine02","spine1","upperchest","torso"]],
 ["neck",["neck","neck01","neck1"]],
 ["head",["head"]],
 ["shoulderL",["leftshoulder","lshoulder","shoulderl","claviclel","leftclavicle","clavicle_l"]],
 ["armL",["leftarm","larm","arml","leftupperarm","upperarml","upperarm_l"]],
 ["foreL",["leftforearm","lforearm","forearml","leftlowerarm","lowerarml","lowerarm_l"]],
 ["handL",["lefthand","lhand","handl","leftwrist","hand_l"]],
 ["shoulderR",["rightshoulder","rshoulder","shoulderr","clavicler","rightclavicle","clavicle_r"]],
 ["armR",["rightarm","rarm","armr","rightupperarm","upperarmr","upperarm_r"]],
 ["foreR",["rightforearm","rforearm","forearmr","rightlowerarm","lowerarmr","lowerarm_r"]],
 ["handR",["righthand","rhand","handr","rightwrist","hand_r"]],
 ["upLegL",["leftupleg","lupleg","uplegl","leftupperleg","leftthigh","thighl","thigh_l"]],
 ["legL",["leftleg","lleg","legl","leftlowerleg","leftshin","leftcalf","calfl","calf_l"]],
 ["footL",["leftfoot","lfoot","footl","leftankle","foot_l"]],
 ["toeL",["lefttoebase","lefttoe","ltoe","toel","lefttoes","ball_l"]],
 ["upLegR",["rightupleg","rupleg","uplegr","rightupperleg","rightthigh","thighr","thigh_r"]],
 ["legR",["rightleg","rleg","legr","rightlowerleg","rightshin","rightcalf","calfr","calf_r"]],
 ["footR",["rightfoot","rfoot","footr","rightankle","foot_r"]],
 ["toeR",["righttoebase","righttoe","rtoe","toer","righttoes","ball_r"]]];
function mapBones(nodes){
  var byNorm={};
  nodes.forEach(function(n,i){var k=normName(n.name);
    if(k&&byNorm[k]===undefined)byNorm[k]=i});
  var map={},used={};
  CORE.forEach(function(role){
    for(var a=0;a<role[1].length;a++){
      var idx=byNorm[role[1][a]];
      if(idx!==undefined&&!used[idx]){map[role[0]]=idx;used[idx]=1;break}}});
  return map}

/* Geometry/topology bone identification for Meshy Smart Rig files
   whose joints are named Bone_000..Bone_044 under SmartRigArmature
   (name mapping finds 0/21). Roles are inferred from the joint tree:
   hips = largest subtree root, spine = branch reaching highest,
   legs = branches reaching the floor, arms = wide branches off the
   upper spine, neck/head = remaining centre branch. */
function mapBonesGeometry(m){
  var roles={};
  if(!m.jointNodes||m.jointNodes.length<10)return roles;
  var jointSet={};m.jointNodes.forEach(function(i){jointSet[i]=1});
  var pos={};m.jointNodes.forEach(function(i){
    var w=m.restWorld[i];pos[i]=[w[12],w[13],w[14]]});
  var H=m.bounds?m.bounds.size[1]:1;if(!(H>0.1))H=1;
  var minY=m.bounds?m.bounds.min[1]:0;
  function kids(i){return m.nodes[i].children.filter(function(c){
    return jointSet[c]})}
  var cache={};
  function subtree(i){
    if(cache[i])return cache[i];
    var s={size:1,minY:pos[i][1],maxY:pos[i][1],
      maxAbsX:Math.abs(pos[i][0]),sumX:pos[i][0]};
    cache[i]=s;
    kids(i).forEach(function(c){var cs=subtree(c);
      s.size+=cs.size;s.sumX+=cs.sumX;
      s.minY=Math.min(s.minY,cs.minY);
      s.maxY=Math.max(s.maxY,cs.maxY);
      s.maxAbsX=Math.max(s.maxAbsX,cs.maxAbsX)});
    return s}
  var roots=m.jointNodes.filter(function(i){
    var par=m.nodes[i].parent;return par===undefined||par<0||!jointSet[par]});
  if(!roots.length)return roles;
  var hips=roots.sort(function(a,b){
    return subtree(b).size-subtree(a).size})[0];
  /* Meshy Smart Rig: root Bone_000 -> single pelvis hub Bone_001
     that actually branches into legs + spine; descend to the hub */
  var hubGuard=0;
  while(kids(hips).length===1&&hubGuard++<4)hips=kids(hips)[0];
  roles.hips=hips;
  var spineRoot=null,bestTop=-1;
  kids(hips).forEach(function(c){
    var t=subtree(c).maxY;
    if(t>bestTop&&t>pos[hips][1]+0.15*H){bestTop=t;spineRoot=c}});
  function mainChild(i){
    var k=kids(i);if(!k.length)return -1;
    return k.sort(function(a,b){
      return subtree(b).size-subtree(a).size})[0]}
  function chainFrom(root,stopBranch){
    var chain=[root],cur=root,guard=0;
    while(guard++<12){
      var k=kids(cur);if(!k.length)break;
      if(stopBranch&&k.length>=3)break;
      var nxt=mainChild(cur);if(nxt<0)break;
      chain.push(nxt);cur=nxt}
    return chain}
  function legRoots(parent,depth){
    var out=[];
    kids(parent).forEach(function(c){
      if(c===spineRoot)return;
      var st=subtree(c);
      if(st.minY>minY+0.1*H)return;
      if(Math.abs(pos[c][0])<0.02*H&&depth<3){
        var inner=legRoots(c,depth+1);
        if(inner.length>=2){out=out.concat(inner);return}}
      out.push(c)});
    return out}
  legRoots(hips,0).forEach(function(root){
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
  if(spineRoot!==null){
    var spineNodes=[],cur=spineRoot,guard=0,armBranches=[],
        centerBranch=null;
    while(cur>=0&&guard++<10){
      spineNodes.push(cur);
      var k=kids(cur);
      armBranches=k.filter(function(c){
        /* exclude leg branches: they reach the floor */
        return subtree(c).maxAbsX>0.16*H&&
          Math.abs(pos[c][0])>0.012*H&&
          subtree(c).minY>minY+0.25*H});
      var center=k.filter(function(c){
        return armBranches.indexOf(c)<0});
      if(armBranches.length){
        centerBranch=center.length?center.sort(function(a,b){
          return subtree(b).maxY-subtree(a).maxY})[0]:null;
        break}
      if(!center.length){centerBranch=null;break}
      if(center.length===1){cur=center[0];continue}
      centerBranch=center.sort(function(a,b){
        return subtree(b).maxY-subtree(a).maxY})[0];
      break}
    if(spineNodes[0]!==undefined)roles.spine=spineNodes[0];
    if(spineNodes.length>1)
      roles.chest=spineNodes[spineNodes.length-1];
    if(centerBranch!==null&&centerBranch!==undefined){
      var headChain=chainFrom(centerBranch,false);
      if(headChain.length>=3){
        roles.neck=headChain[0];
        /* last node is usually a head-top leaf; skull base is before it */
        roles.head=headChain[headChain.length-2];
      }else if(headChain.length===2){
        roles.neck=headChain[0];roles.head=headChain[1];
      }else if(headChain.length===1)roles.head=headChain[0]}
    armBranches.forEach(function(root){
      var side=pos[root][0]>=0?"L":"R";
      var chain=chainFrom(root,true),idx=0;
      if(chain.length>=4&&Math.abs(pos[root][0])<0.09*H){
        roles["shoulder"+side]=chain[0];idx=1}
      if(chain[idx]!==undefined)roles["arm"+side]=chain[idx];
      if(chain[idx+1]!==undefined)roles["fore"+side]=chain[idx+1];
      if(chain[idx+2]!==undefined)roles["hand"+side]=chain[idx+2]});
  }
  return roles}
/* ---- model finalization / analysis ---- */
function finishModel(m){
  m.nodes.forEach(function(n,i){n.index=i;
    n.t=n.t||[0,0,0];n.q=qNorm(n.q||[0,0,0,1]);n.s=n.s||[1,1,1];
    n.children=n.children||[]});
  m.nodes.forEach(function(n){n.children.forEach(function(c){
    if(m.nodes[c])m.nodes[c].parent=n.index})});
  m.roots=m.nodes.filter(function(n){
    return n.parent===undefined||n.parent<0}).map(function(n){return n.index});
  /* topo order */
  m.order=[];var seen={};
  function visit(i){if(seen[i]||!m.nodes[i])return;seen[i]=1;
    var p=m.nodes[i].parent;
    if(p!==undefined&&p>=0)visit(p);m.order.push(i)}
  m.nodes.forEach(function(n){visit(n.index)});
  m.restLocal=m.nodes.map(function(n){return mCompose(n.t,n.q,n.s)});
  m.restWorld=new Array(m.nodes.length);
  m.order.forEach(function(i){var p=m.nodes[i].parent;
    m.restWorld[i]=(p!==undefined&&p>=0)?
      mMul(m.restWorld[p],m.restLocal[i]):m.restLocal[i].slice()});
  if(!m.normals||!m.normals.length)m.normals=computeNormals(m);
  if(!m.uvs||!m.uvs.length)m.uvs=new Float32Array(m.positions.length/3*2);
  m.map=mapBones(m.nodes);
  m.mappedCount=Object.keys(m.map).length;
  m.mapMethod=m.mappedCount?"tên xương":"";
  m.bounds=boundsOf(m.positions);
  if(m.hasSkin&&m.mappedCount<17&&m.jointNodes&&m.jointNodes.length>=10){
    var geoMap=mapBonesGeometry(m),usedGeo={};
    Object.keys(m.map).forEach(function(r){usedGeo[m.map[r]]=1});
    Object.keys(geoMap).forEach(function(r){
      if(m.map[r]===undefined&&!usedGeo[geoMap[r]]){
        m.map[r]=geoMap[r];usedGeo[geoMap[r]]=1}});
    var afterGeo=Object.keys(m.map).length;
    if(afterGeo>m.mappedCount){
      m.mappedCount=afterGeo;
      m.mapMethod=(m.mapMethod?m.mapMethod+" + ":"")+
        "hình học/topology (Bone_000)";}
  }
  /* body classification: quadruped = horizontal spine (hips->chest
     runs along Z/X, not up), mesh-only = no skin at all */
  m.bodyType=!m.hasSkin?"mesh-only":"humanoid";
  if(m.hasSkin&&m.map.hips!==undefined&&m.map.chest!==undefined){
    var hw=m.restWorld[m.map.hips],cw=m.restWorld[m.map.chest];
    var dx=cw[12]-hw[12],dy=cw[13]-hw[13],dz=cw[14]-hw[14];
    var horiz=Math.hypot(dx,dz);
    var tailish=m.nodes.some(function(n){
      return /tail|snout|jaw|mane/i.test(n.name)});
    if(horiz>0.25&&horiz>2.2*Math.abs(dy))
      m.bodyType="quadruped";
    else if(tailish&&m.bounds.size[2]>m.bounds.size[1]*1.15&&
            horiz>0.18&&horiz>1.2*Math.abs(dy))
      m.bodyType="quadruped";
  }
  m.vertexCount=m.positions.length/3;
  m.triCount=m.indices.length/3;
  m.jointCount=m.jointNodes?m.jointNodes.length:0;
  /* weights validation */
  var maxErr=0,zeroW=0,nan=0,i;
  for(i=0;i<m.vertexCount;i++){
    var s=m.weights[i*4]+m.weights[i*4+1]+m.weights[i*4+2]+m.weights[i*4+3];
    if(Math.abs(s-1)>maxErr)maxErr=Math.abs(s-1);
    if(s<0.001)zeroW++;
    if(!isFinite(m.positions[i*3]+m.positions[i*3+1]+m.positions[i*3+2]))nan++;
  }
  m.weightMaxErr=maxErr;m.zeroWeightVerts=zeroW;m.nanVerts=nan;
  m.fingerCount=m.nodes.filter(function(n){
    return /hand(thumb|index|middle|ring|pinky)/i.test(normName(n.name))}).length;
  m.extraBones=m.nodes.filter(function(n){
    return /skirt|hair|tail|cloth|ribbon/i.test(n.name)}).map(function(n){return n.name});
  return m}
function boundsOf(pos){
  var mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
  for(var i=0;i<pos.length;i+=3)for(var a=0;a<3;a++){
    var v=pos[i+a];if(v<mn[a])mn[a]=v;if(v>mx[a])mx[a]=v}
  return {min:mn,max:mx,size:[mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]]}}
function computeNormals(m){
  var n=new Float32Array(m.positions.length),p=m.positions,idx=m.indices;
  for(var i=0;i<idx.length;i+=3){
    var a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3;
    var ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2];
    var vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
    var nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    [a,b,c].forEach(function(o){n[o]+=nx;n[o+1]+=ny;n[o+2]+=nz});}
  for(var j=0;j<n.length;j+=3){
    var l=Math.hypot(n[j],n[j+1],n[j+2])||1;
    n[j]/=l;n[j+1]/=l;n[j+2]/=l}
  return n}
/* ---- GLB / glTF import ---- */
function b64ToBytes(s){var bin=atob(s),o=new Uint8Array(bin.length);
  for(var i=0;i<bin.length;i++)o[i]=bin.charCodeAt(i);return o}
function dataUriBytes(uri){
  var comma=uri.indexOf(",");if(comma<0)return null;
  var meta=uri.slice(0,comma),data=uri.slice(comma+1);
  if(/;base64/i.test(meta))return b64ToBytes(data);
  return new TextEncoder().encode(decodeURIComponent(data))}
var COMP={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,
  5125:Uint32Array,5126:Float32Array};
var COMP_SIZE={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
var TYPE_N={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
function readAccessor(gltf,buffers,idx){
  var acc=gltf.accessors[idx],bv=gltf.bufferViews[acc.bufferView];
  var buf=buffers[bv.buffer||0];
  var n=TYPE_N[acc.type],Ctor=COMP[acc.componentType];
  var stride=bv.byteStride||(COMP_SIZE[acc.componentType]*n);
  var base=(bv.byteOffset||0)+(acc.byteOffset||0);
  var out=new Float64Array(acc.count*n);
  var view=new DataView(buf.buffer,buf.byteOffset,buf.byteLength);
  for(var i=0;i<acc.count;i++)for(var c=0;c<n;c++){
    var off=base+i*stride+c*COMP_SIZE[acc.componentType],v;
    switch(acc.componentType){
      case 5120:v=view.getInt8(off);break;
      case 5121:v=view.getUint8(off);break;
      case 5122:v=view.getInt16(off,true);break;
      case 5123:v=view.getUint16(off,true);break;
      case 5125:v=view.getUint32(off,true);break;
      default:v=view.getFloat32(off,true);}
    if(acc.normalized){
      if(acc.componentType===5121)v/=255;
      else if(acc.componentType===5123)v/=65535;
      else if(acc.componentType===5120)v=Math.max(v/127,-1);
      else if(acc.componentType===5122)v=Math.max(v/32767,-1);}
    out[i*n+c]=v;}
  return out}
function parseGLTFData(gltf,buffers,name,byteLength,srcGLB){
  var nodes=(gltf.nodes||[]).map(function(n,i){
    var t=n.translation||[0,0,0],q=n.rotation||[0,0,0,1],s=n.scale||[1,1,1];
    if(n.matrix){var d=mDecompose(n.matrix);t=d.t;q=d.q;s=d.s}
    return {name:n.name||("Node_"+i),parent:-1,children:(n.children||[]).slice(),
      t:t.slice(),q:q.slice(),s:s.slice(),mesh:n.mesh,skin:n.skin}});
  var model={name:name.replace(/\.(glb|gltf)$/i,""),format:srcGLB?"GLB":"glTF",
    byteLength:byteLength,nodes:nodes,animations:[],warnings:[],
    materialCount:(gltf.materials||[]).length,
    textureCount:(gltf.textures||[]).length,
    imageCount:(gltf.images||[]).length,srcGLB:srcGLB||null,
    baseColor:[1,1,1,1],alphaMode:"OPAQUE",doubleSided:false,uvOrigin:"top"};
  /* rest world for mesh-node bake */
  nodes.forEach(function(n){n.children.forEach(function(c){
    if(nodes[c])nodes[c].parent=nodes.indexOf(n)})});
  var restW=new Array(nodes.length);
  function worldOf(i){if(restW[i])return restW[i];
    var local=mCompose(nodes[i].t,nodes[i].q,nodes[i].s),p=nodes[i].parent;
    restW[i]=(p>=0)?mMul(worldOf(p),local):local;return restW[i]}
  nodes.forEach(function(n,i){worldOf(i)});
  var pos=[],nor=[],uv=[],jnt=[],wgt=[],idx=[];
  var jointNodes=[],jointSlot={},ibm=[];
  function slotFor(nodeIdx,ibmMat){
    if(jointSlot[nodeIdx]!==undefined)return jointSlot[nodeIdx];
    var s=jointNodes.length;jointSlot[nodeIdx]=s;
    jointNodes.push(nodeIdx);ibm.push(ibmMat||mIdent());return s}
  var meshNodeIndex=-1,primMaterial=null,hasSkin=false;
  nodes.forEach(function(node,ni){
    if(node.mesh===undefined||!gltf.meshes[node.mesh])return;
    if(meshNodeIndex<0)meshNodeIndex=ni;
    var mesh=gltf.meshes[node.mesh];
    var skin=(node.skin!==undefined&&gltf.skins)?gltf.skins[node.skin]:null;
    var skinJoints=skin?skin.joints:[];
    var skinIBM=null;
    if(skin&&skin.inverseBindMatrices!==undefined){
      var raw=readAccessor(gltf,buffers,skin.inverseBindMatrices);
      skinIBM=skinJoints.map(function(_,j){
        return Array.prototype.slice.call(raw,j*16,j*16+16)});}
    var meshWorld=restW[ni],bake=!mIsIdent(meshWorld,1e-7);
    var meshWorldInv=bake?mInvert(meshWorld):null;
    if(skin)hasSkin=true;
    mesh.primitives.forEach(function(prim){
      if(primMaterial===null&&prim.material!==undefined)primMaterial=prim.material;
      var at=prim.attributes;
      var P=readAccessor(gltf,buffers,at.POSITION);
      var N=at.NORMAL!==undefined?readAccessor(gltf,buffers,at.NORMAL):null;
      var UV=at.TEXCOORD_0!==undefined?readAccessor(gltf,buffers,at.TEXCOORD_0):null;
      var J=at.JOINTS_0!==undefined?readAccessor(gltf,buffers,at.JOINTS_0):null;
      var W=at.WEIGHTS_0!==undefined?readAccessor(gltf,buffers,at.WEIGHTS_0):null;
      var count=P.length/3,base=pos.length/3;
      var slotMap=skinJoints.map(function(jn,j){
        var m=skinIBM?skinIBM[j]:mInvert(restW[jn]);
        if(bake)m=mMul(m,meshWorldInv);
        return slotFor(jn,m)});
      var staticSlot=skin?null:slotFor(ni,mIdent());
      for(var i=0;i<count;i++){
        var p=[P[i*3],P[i*3+1],P[i*3+2]];
        if(bake)p=mPoint(meshWorld,p);
        pos.push(p[0],p[1],p[2]);
        if(N){var nv=[N[i*3],N[i*3+1],N[i*3+2]];
          if(bake){nv=mDir(meshWorld,nv);
            var l=Math.hypot(nv[0],nv[1],nv[2])||1;nv=[nv[0]/l,nv[1]/l,nv[2]/l]}
          nor.push(nv[0],nv[1],nv[2]);}
        uv.push(UV?UV[i*2]:0,UV?UV[i*2+1]:0);
        if(J&&W&&skin){
          for(var k=0;k<4;k++){
            jnt.push(slotMap[Math.min(J[i*4+k]|0,slotMap.length-1)]||0);
            wgt.push(W[i*4+k]);}
        }else{jnt.push(staticSlot,0,0,0);wgt.push(1,0,0,0);}
      }
      if(prim.indices!==undefined){
        var I=readAccessor(gltf,buffers,prim.indices);
        for(var j=0;j<I.length;j++)idx.push(base+(I[j]|0));
      }else for(var j2=0;j2<count;j2++)idx.push(base+j2);
    });
  });
  if(!pos.length)throw new Error("File không có mesh nào đọc được");
  model.positions=new Float32Array(pos);
  model.normals=nor.length===pos.length?new Float32Array(nor):null;
  model.uvs=new Float32Array(uv);
  model.indices=new Uint32Array(idx);
  model.joints=new Uint16Array(jnt);
  model.weights=new Float32Array(wgt);
  model.jointNodes=jointNodes;model.ibm=ibm;
  model.hasSkin=hasSkin;model.meshNodeIndex=meshNodeIndex;
  model.meshName=meshNodeIndex>=0?nodes[meshNodeIndex].name:"Mesh";
  /* material + base color texture */
  if(primMaterial!==null&&gltf.materials&&gltf.materials[primMaterial]){
    var mat=gltf.materials[primMaterial];
    model.alphaMode=mat.alphaMode||"OPAQUE";
    model.doubleSided=!!mat.doubleSided;
    var pbr=mat.pbrMetallicRoughness||{};
    if(pbr.baseColorFactor)model.baseColor=pbr.baseColorFactor.slice();
    if(pbr.baseColorTexture&&gltf.textures){
      var tex=gltf.textures[pbr.baseColorTexture.index];
      var img=gltf.images&&gltf.images[tex.source];
      if(img){
        if(img.bufferView!==undefined){
          var bv=gltf.bufferViews[img.bufferView];
          var buf=buffers[bv.buffer||0];
          model.texture={bytes:buf.subarray(bv.byteOffset||0,
            (bv.byteOffset||0)+bv.byteLength),
            mime:img.mimeType||"image/png",flipY:false};
        }else if(img.uri&&img.uri.indexOf("data:")===0){
          model.texture={bytes:dataUriBytes(img.uri),
            mime:(img.uri.match(/^data:([^;,]+)/)||[])[1]||"image/png",
            flipY:false};
        }
      }
    }
  }
  /* animations */
  (gltf.animations||[]).forEach(function(an,ai){
    var tracks={},dur=0;
    (an.channels||[]).forEach(function(ch){
      var sampler=an.samplers[ch.sampler];
      var times=readAccessor(gltf,buffers,sampler.input);
      var vals=readAccessor(gltf,buffers,sampler.output);
      var path=ch.target.path,node=ch.target.node;
      if(times.length)dur=Math.max(dur,times[times.length-1]);
      tracks[node]=tracks[node]||{};
      tracks[node][path]={times:Array.prototype.slice.call(times),
        values:Array.prototype.slice.call(vals),
        interp:sampler.interpolation||"LINEAR"};
    });
    model.animations.push({name:an.name||("Animation_"+(ai+1)),
      duration:dur,tracks:tracks});
  });
  return finishModel(model)}
function parseGLB(buf,name){
  var dv=new DataView(buf);
  if(dv.getUint32(0,true)!==0x46546C67)throw new Error("Không phải file GLB (sai magic glTF)");
  var version=dv.getUint32(4,true);
  if(version!==2)throw new Error("GLB version "+version+" chưa hỗ trợ (cần 2.0)");
  var off=12,json=null,bin=null;
  while(off+8<=buf.byteLength){
    var len=dv.getUint32(off,true),type=dv.getUint32(off+4,true);
    var chunk=new Uint8Array(buf,off+8,len);
    if(type===0x4E4F534A)json=JSON.parse(new TextDecoder().decode(chunk));
    else if(type===0x004E4942)bin=chunk;
    off+=8+len;
  }
  if(!json)throw new Error("GLB thiếu chunk JSON");
  var buffers=(json.buffers||[]).map(function(b,i){
    if(b.uri&&b.uri.indexOf("data:")===0)return dataUriBytes(b.uri);
    if(i===0&&bin)return bin;
    throw new Error("GLB tham chiếu buffer ngoài: "+(b.uri||i))});
  if(!buffers.length&&bin)buffers=[bin];
  return parseGLTFData(json,buffers,name,buf.byteLength,
    {json:json,bin:bin||new Uint8Array(0)})}
function parseGLTFText(text,name){
  var json=JSON.parse(text);
  var buffers=(json.buffers||[]).map(function(b){
    if(b.uri&&b.uri.indexOf("data:")===0)return dataUriBytes(b.uri);
    throw new Error("File .gltf tham chiếu buffer ngoài ("+(b.uri||"?")+
      ") — hãy dùng .glb đóng gói sẵn")});
  return parseGLTFData(json,buffers,name,text.length,null)}
/* ---- retarget procedural clip params onto real rig ---- */
/* Rest-pose leg alignment. Clip params express legOut as an absolute
   angle from vertical, but poseDeltas applies rotations relative to
   the bind pose. Rigs like Boss1 are bound with thighs already
   splayed ~14deg, shins ~5deg and toes turned out ~27deg, so without
   compensation every clip kept that splay. Compensating ALL of it
   (legOut=0, ankles exactly hip-width 0.22m) was tried and regressed:
   Boss1's armored legs are ~0.29m wide, so at 0deg the inner leg
   mesh crosses the midline, feet touch and the legs look glued
   together / interpenetrate while walking. So compensate only the
   EXCESS splay: keep a natural stance of half the bind splay
   (Boss1: 14deg -> ~7deg, ankles ~0.36m apart, inner mesh gap
   ~1.4cm, min leg-to-leg mesh distance ~1.8cm in Walk/Run) as a
   floor under legOut, and leave ~6deg of toe-out. An intentional
   side kick (legOut above the floor) still opens wider. */
function legAlign(model){
  if(model._legAlign)return model._legAlign;
  if(model.bodyType==="quadruped"||model.bodyType==="mesh-only"){
    model._legAlign={L:{side:1,thighOut:0,shinOut:0,kneeOut:0,
      toeYaw:0,stanceOut:0,lift:0},
      R:{side:-1,thighOut:0,shinOut:0,kneeOut:0,toeYaw:0,
      stanceOut:0,lift:0},lift:0};
    return model._legAlign}
  var out={L:{side:1,thighOut:0,shinOut:0,kneeOut:0,toeYaw:0,
              stanceOut:0,lift:0},
           R:{side:-1,thighOut:0,shinOut:0,kneeOut:0,toeYaw:0,
              stanceOut:0,lift:0},
           lift:0};
  function pos(role){var i=model.map[role];
    if(i===undefined||!model.restWorld[i])return null;
    var w=model.restWorld[i];return [w[12],w[13],w[14]]}
  var hips=pos("hips"),lifts=[];
  ["L","R"].forEach(function(s){
    var a=out[s],hip=pos("upLeg"+s),knee=pos("leg"+s),
        ank=pos("foot"+s),toe=pos("toe"+s);
    if(!hip||!knee||!ank)return;
    var rel=hip[0]-(hips?hips[0]:0);
    a.side=rel>0.01?1:(rel<-0.01?-1:(s==="L"?1:-1));
    function seg(p,q){var dx=q[0]-p[0],dy=q[1]-p[1],dz=q[2]-p[2];
      var len=Math.hypot(dx,dy,dz)||1e-6;
      return {dx:dx,dy:dy,dz:dz,len:len,
        out:dy<0?Math.atan2(a.side*dx,-dy):0,down:-dy/len,
        frontal:Math.hypot(dx,dy)}}
    var th=seg(hip,knee),sh=seg(knee,ank);
    /* only straighten a standing bind pose; a seated/quadruped rest
       pose (thigh not pointing down) is left exactly as authored */
    if(th.down>0.55&&Math.abs(th.out)<0.65)a.thighOut=th.out;
    if(sh.down>0.55&&Math.abs(sh.out)<0.65)a.shinOut=sh.out;
    else a.shinOut=a.thighOut;
    a.kneeOut=a.thighOut-a.shinOut;
    /* natural stance floor: keep half the bind splay (capped ~7deg)
       so bulky legs keep a real gap instead of gluing together */
    a.stanceOut=a.thighOut>0?
      Math.min(0.122,a.thighOut*0.5):0;
    if(toe&&toe[2]-ank[2]>0.02){
      /* residual toe-out after the thigh+knee frontal correction
         (net Z rotation = -shinOut); correct it but leave ~6deg
         of natural toe-out instead of forcing feet dead forward */
      var vx=toe[0]-ank[0],vy=toe[1]-ank[1],vz=toe[2]-ank[2];
      var phi=a.side*(a.stanceOut-a.shinOut),
          c=Math.cos(phi),sn=Math.sin(phi);
      var rx=vx*c-vy*sn;
      var yaw=Math.atan2(a.side*rx,vz);
      if(Math.abs(yaw)<0.75)
        a.toeYaw=yaw>0.10?yaw-0.10:yaw;
    }
    /* partly straightening lengthens the leg's vertical reach;
       lift the hips by that gain so feet stay on the ground.
       Residual segment angle after correction = stanceOut. */
    function gain(s){
      return s.frontal*Math.cos(a.stanceOut)-Math.abs(s.dy)}
    a.lift=Math.max(0,(a.thighOut?gain(th):0)+
      (a.shinOut?gain(sh):0));
    lifts.push(a.lift);
  });
  if(lifts.length)
    /* +5mm: rotating the turned-out foot forward drops the sole
       ~5mm on Boss1 (measured skin minY), compensate it too */
    out.lift=Math.max(0,Math.min(0.05,
      lifts.reduce(function(x,y){return x+y},0)/lifts.length+
      ((out.L.toeYaw||out.R.toeYaw)?0.005:0)));
  model._legAlign=out;
  return out}
/* ---- bind-aware arm axes (armAlign) ----
   poseDeltas used to rotate arm swing + elbow flexion about the FIXED
   world X axis, with a hard-coded bind angle of 0.52 rad calibrated
   on Boss1. That axis is parallel to a straight T-pose arm (upper arm
   + forearm both ~ +/-X, wrist lever vs X = 0.000 m), so the
   rotations were pure roll and the arms stayed frozen in T-pose
   (measured on charchinhnam/charchinhnu: Run wrist-Z range 0.09 m,
   elbow 153-156 deg, upper arm stuck at 69-75 deg from vertical).
   Boss1 only worked because its bind is an A-pose (upper arm 35 deg
   from vertical, wrist lever vs X = 0.465 m), so the same X rotations
   swung its hanging forearm (Run wrist-Z 0.45 m, elbow 86 deg).
   Legs already had this fix (legAlign measures the bind splay per
   model); arms never did.
   armAlign measures each model's rest arm directions (world) once and
   caches them on the model, like _legAlign. Swing/flex axes are the
   axis perpendicular to the arm AFTER the out-rotation, with the sign
   chosen so a positive angle always moves the wrist forward (+Z).
   armOut is absolute too: outDelta = P.armOut - bindOut, so the
   T-pose clip (armOut 1.52) really shows a T-pose on any bind
   (was 147 deg from vertical on T-pose models, now 87 deg).
   Verified headless on Boss1 + charchinhnam + charchinhnu:
   Boss1 Run wrist-Z 0.45 -> 0.46 m, elbow 86 -> 84-86 deg;
   nam Run wrist-Z 0.09 -> 0.31 m, elbow 153-156 -> 103 deg. */
function armAlign(model){
  if(model._armAlign)return model._armAlign;
  function cross(a,b){return [a[1]*b[2]-a[2]*b[1],
    a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
  function norm3(v){var l=Math.hypot(v[0],v[1],v[2])||1;
    return [v[0]/l,v[1]/l,v[2]/l]}
  function sub3(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]}
  function jpos(role){var i=model.map[role];
    if(i===undefined||!model.restWorld[i])return null;
    var w=model.restWorld[i];return [w[12],w[13],w[14]]}
  function jdir(rA,rB){var a=jpos(rA),b=jpos(rB);
    if(!a||!b)return null;return norm3(sub3(b,a))}
  var out={};
  ["L","R"].forEach(function(s){
    var sh=jpos("arm"+s),el=jpos("fore"+s),wr=jpos("hand"+s);
    var u=jdir("arm"+s,"fore"+s),f=jdir("fore"+s,"hand"+s);
    var side={u:u||[s==="L"?1:-1,0,0],f:f||[0,-1,0],bindOut:0.96,
      leverSwing:(sh&&wr)?sub3(wr,sh):[0.3,0,0],
      leverFlex:(el&&wr)?sub3(wr,el):[0.25,0,0]};
    if(u)side.bindOut=Math.acos(clamp(-u[1],-1,1));
    out[s]=side});
  model._armAlign=out;return out}
function armAxisFrom(dir,lever){
  function cross(a,b){return [a[1]*b[2]-a[2]*b[1],
    a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
  function norm3(v){var l=Math.hypot(v[0],v[1],v[2])||1;
    return [v[0]/l,v[1]/l,v[2]/l]}
  if(!dir||!lever)return [1,0,0];
  var a=cross(dir,[0,0,1]);
  if(Math.hypot(a[0],a[1],a[2])<0.1)a=[1,0,0];else a=norm3(a);
  var v=cross(a,lever);
  if(v[2]<0)a=[-a[0],-a[1],-a[2]];
  return a}
function rotZ(v,a){var c=Math.cos(a),s=Math.sin(a);
  return [v[0]*c-v[1]*s,v[0]*s+v[1]*c,v[2]]}
function poseDeltas(model,P){
  /* quadruped / mesh-only: keep the authored rest pose, humanoid
     clip deltas would fold the horizontal spine and front legs */
  if(model.bodyType==="quadruped"||model.bodyType==="mesh-only")
    return {};
  var map=model.map,d={};
  function add(role,axis,ang){
    var idx=map[role];if(idx===undefined||!ang)return;
    d[idx]=d[idx]||[];d[idx].push([axis,ang]);}
  var lean=P.lean||0,twist=P.twist||0;
  add("hips",[1,0,0],lean*0.35);add("hips",[0,1,0],-twist*0.6); /* pelvis yaw: left hip forward when left leg forward; chest counter-rotates +twist below */
  add("spine",[1,0,0],lean*0.35);
  add("chest",[1,0,0],lean*0.3);add("chest",[0,1,0],twist*0.4);
  add("neck",[1,0,0],(P.headPitch||0)*0.4-lean*0.1);
  add("head",[1,0,0],(P.headPitch||0)*0.6);
  add("head",[0,1,0],P.headYaw||0);
  /* armOut is absolute from vertical, so subtract the bind angle
     measured by armAlign (Boss1 A-pose 35 deg, T-pose models 90 deg)
     instead of the old Boss1-only constant 0.52 */
  var aa=armAlign(model);
  var outL=(P.armOutL===undefined?(P.armOut===undefined?0.16:P.armOut):P.armOutL)-aa.L.bindOut;
  var outR=(P.armOutR===undefined?(P.armOut===undefined?0.16:P.armOut):P.armOutR)-aa.R.bindOut;
  /* bind-aware arm axes: swing/flex about the axis perpendicular to
     the arm after the out-rotation (see armAlign above); +angle
     always moves the wrist forward, so the old minus signs flip */
  var swL=armAxisFrom(rotZ(aa.L.u,outL),rotZ(aa.L.leverSwing,outL));
  var flL=armAxisFrom(rotZ(aa.L.f,outL),rotZ(aa.L.leverFlex,outL));
  var swR=armAxisFrom(rotZ(aa.R.u,-outR),rotZ(aa.R.leverSwing,-outR));
  var flR=armAxisFrom(rotZ(aa.R.f,-outR),rotZ(aa.R.leverFlex,-outR));
  /* arms: raise/lower sideways (Z) first, then swing fwd/back */
  add("armL",[0,0,1],outL);add("armL",swL,(P.armL||0));
  add("armR",[0,0,1],-outR);add("armR",swR,(P.armR||0));
  /* legs: legOut is absolute from vertical, so subtract the bind
     splay measured by legAlign (Boss1 thigh 14deg), but never go
     below the natural stance floor (Boss1 ~7deg): legOut=0 stands
     with a real gap between the legs instead of dạng thừa ra 2 bên
     or dính liền vào nhau, and legs cannot cross the midline */
  var la=legAlign(model);
  var legOutL=Math.max(P.legOutL||0,la.L.stanceOut||0);
  var legOutR=Math.max(P.legOutR||0,la.R.stanceOut||0);
  add("upLegL",[0,0,1],la.L.side*(legOutL-la.L.thighOut));
  add("upLegR",[0,0,1],la.R.side*(legOutR-la.R.thighOut));
  add("foreL",flL,(P.elbL||0));
  add("foreR",flR,(P.elbR||0));
  add("handL",flL,(P.elbL||0)*0.12+(P.wristL||0));
  add("handR",flR,(P.elbR||0)*0.12+(P.wristR||0));
  add("upLegL",[1,0,0],-(P.legL||0));
  add("upLegR",[1,0,0],-(P.legR||0));
  /* shin frontal correction first (Z), then knee flexion (X), so the
     shin also ends vertical and flexion stays in the sagittal plane */
  add("legL",[0,0,1],la.L.side*la.L.kneeOut);
  add("legR",[0,0,1],la.R.side*la.R.kneeOut);
  add("legL",[1,0,0],P.kneeL||0);
  add("legR",[1,0,0],P.kneeR||0);
  /* toe-out correction about the shin axis (not world Y, which turned
     toes inward while the leg swung forward), then ankle pitch */
  function shinAxis(side,swing,knee,out){
    var sa=swing-knee;
    var v=[side*Math.sin(out)*0.7,-Math.cos(sa)*Math.cos(out),
      Math.sin(sa)*Math.cos(out)];
    var l=Math.hypot(v[0],v[1],v[2])||1;
    return [v[0]/l,v[1]/l,v[2]/l]}
  add("footL",shinAxis(la.L.side,P.legL||0,P.kneeL||0,legOutL),
    la.L.side*la.L.toeYaw);
  add("footR",shinAxis(la.R.side,P.legR||0,P.kneeR||0,legOutR),
    la.R.side*la.R.toeYaw);
  add("footL",[1,0,0],-((P.kneeL||0)-(P.legL||0))*0.55+(P.ankleL||0)*0.85);
  add("footR",[1,0,0],-((P.kneeR||0)-(P.legR||0))*0.55+(P.ankleR||0)*0.85);
  return d}
function computePose(model,P,needLocals){
  var deltas=poseDeltas(model,P||{});
  var hipsIdx=model.map.hips;
  var offset=[(P&&P.swayX)||0,Math.max(-0.015,((P&&P.bob)||0)+((P&&P.rootY)||0))+legAlign(model).lift,(P&&P.rootZ)||0]; /* ground clamp + straight-leg lift */
  var world=new Array(model.nodes.length);
  model.order.forEach(function(i){
    var node=model.nodes[i],p=node.parent;
    var base=(p!==undefined&&p>=0)?
      mMul(world[p],model.restLocal[i]):model.restLocal[i].slice();
    if(i===hipsIdx&&(offset[0]||offset[1]||offset[2]))
      base=mMul(mTrans(offset),base);
    var list=deltas[i];
    if(list&&list.length){
      /* apply world-axis rotations about the joint position,
         in listed order: Delta = R_last * ... * R_first */
      var R=mIdent();
      list.forEach(function(da){
        R=mMul(qMat(qAxis(da[0],da[1])),R);});
      var pos=[base[12],base[13],base[14]];
      var D=mMul(mTrans(pos),mMul(R,mTrans([-pos[0],-pos[1],-pos[2]])));
      base=mMul(D,base);
    }
    world[i]=base;
  });
  /* root yaw channel: rotate the whole posed character about the
     hips vertical axis, so a 360deg spin in the video really turns
     the character (limb deltas above are world-axis rotations, so
     yawing only the hips bone would leave swings in the old frame).
     rootYaw=0 faces +Z (toward camera); +rootYaw turns toward +X. */
  var rootYaw=(P&&P.rootYaw)||0;
  if(rootYaw&&hipsIdx!==undefined&&world[hipsIdx]){
    var hp=[world[hipsIdx][12],0,world[hipsIdx][14]];
    var RD=mMul(mTrans(hp),mMul(qMat(qAxis([0,1,0],rootYaw)),
      mTrans([-hp[0],0,-hp[2]])));
    world=world.map(function(w){return mMul(RD,w)});}
  /* floor lock: if the lowest ankle sinks below its rest height
     (mocap stance sank the mesh 3.6cm), lift the whole pose so the
     sole stays on the ground; airborne rootY poses are untouched */
  if(model.bodyType==="humanoid"&&((P&&P.rootY)||0)<0.06&&
     model.map.footL!==undefined&&
     model.map.footR!==undefined){
    var restFootY=Math.min(model.restWorld[model.map.footL][13],
      model.restWorld[model.map.footR][13]);
    var lowFootY=Math.min(world[model.map.footL][13],
      world[model.map.footR][13]);
    var floorLift=Math.min(0.08,(restFootY-0.005)-lowFootY);
    if(floorLift>0.002)
      world.forEach(function(w){w[13]+=floorLift});
  }
  var locals=null;
  if(needLocals){
    locals=model.nodes.map(function(node,i){
      var p=node.parent;
      var local=(p!==undefined&&p>=0)?
        mMul(mInvert(world[p]),world[i]):world[i];
      return mDecompose(local);});
  }
  return {world:world,locals:locals}}
function interpTrack(track,t,nComp){
  var times=track.times,vals=track.values;
  if(!times.length)return null;
  if(t<=times[0])return vals.slice(0,nComp);
  var last=times.length-1;
  if(t>=times[last])return vals.slice(last*nComp,last*nComp+nComp);
  var lo=0,hi=last;
  while(hi-lo>1){var mid=(lo+hi)>>1;if(times[mid]<=t)lo=mid;else hi=mid}
  var span=times[hi]-times[lo]||1,u=(t-times[lo])/span,out=[];
  if(track.interp==="STEP")u=0;
  for(var c=0;c<nComp;c++){
    var a=vals[lo*nComp+c],b=vals[hi*nComp+c];
    out.push(a+(b-a)*u);}
  if(nComp===4){ /* quaternion nlerp with sign fix */
    var dot=0;for(var k=0;k<4;k++)dot+=vals[lo*4+k]*vals[hi*4+k];
    if(dot<0){out=[];
      for(var k2=0;k2<4;k2++)
        out.push(vals[lo*4+k2]+(-vals[hi*4+k2]-vals[lo*4+k2])*u);}
    out=qNorm(out);}
  return out}
function poseFromAnimation(model,anim,t,needLocals){
  var localMats=model.nodes.map(function(n,i){return model.restLocal[i]});
  var locals=model.nodes.map(function(n){
    return {t:n.t.slice(),q:n.q.slice(),s:n.s.slice()}});
  Object.keys(anim.tracks).forEach(function(key){
    var i=+key,tr=anim.tracks[key],node=model.nodes[i];
    if(!node)return;
    var tt=tr.translation?interpTrack(tr.translation,t,3):null;
    var rr=tr.rotation?interpTrack(tr.rotation,t,4):null;
    var ss=tr.scale?interpTrack(tr.scale,t,3):null;
    if(tt)locals[i].t=tt;
    if(rr)locals[i].q=qNorm(rr);
    if(ss)locals[i].s=ss;
    localMats[i]=mCompose(locals[i].t,locals[i].q,locals[i].s);
  });
  var world=new Array(model.nodes.length);
  model.order.forEach(function(i){
    var p=model.nodes[i].parent;
    world[i]=(p!==undefined&&p>=0)?mMul(world[p],localMats[i]):localMats[i];});
  return {world:world,locals:needLocals?locals:null}}
function skinMatrices(model,world){
  return model.jointNodes.map(function(nodeIdx,j){
    return mMul(world[nodeIdx],model.ibm[j])})}
function skinPositions(model,world,outPos,outNor){
  var mats=skinMatrices(model,world);
  var pos=model.positions,nor=model.normals,
      jnt=model.joints,wgt=model.weights,n=model.vertexCount;
  for(var i=0;i<n;i++){
    var x=pos[i*3],y=pos[i*3+1],z=pos[i*3+2];
    var nx=nor?nor[i*3]:0,ny=nor?nor[i*3+1]:1,nz=nor?nor[i*3+2]:0;
    var ox=0,oy=0,oz=0,onx=0,ony=0,onz=0;
    for(var k=0;k<4;k++){
      var w=wgt[i*4+k];if(!w)continue;
      var m=mats[jnt[i*4+k]];if(!m)continue;
      ox+=w*(m[0]*x+m[4]*y+m[8]*z+m[12]);
      oy+=w*(m[1]*x+m[5]*y+m[9]*z+m[13]);
      oz+=w*(m[2]*x+m[6]*y+m[10]*z+m[14]);
      onx+=w*(m[0]*nx+m[4]*ny+m[8]*nz);
      ony+=w*(m[1]*nx+m[5]*ny+m[9]*nz);
      onz+=w*(m[2]*nx+m[6]*ny+m[10]*nz);
    }
    outPos[i*3]=ox;outPos[i*3+1]=oy;outPos[i*3+2]=oz;
    if(outNor){
      var l=Math.hypot(onx,ony,onz)||1;
      outNor[i*3]=onx/l;outNor[i*3+1]=ony/l;outNor[i*3+2]=onz/l;}
  }
  return outPos}
/* Real mesh clearance between the two legs in a pose: minimum
   vertex distance between left-leg and right-leg dominated verts
   (subsampled), inner x-gap below the hips, ankle/knee separation.
   Joint angles alone hid the glued-legs regression (0deg stance,
   ankles hip-width, armored leg mesh crossing the midline), so
   tests and the weakness panel measure the mesh itself. */
function legClearance(model,world){
  if(!model._legVerts){
    var sets={L:{},R:{}};
    ["upLeg","leg","foot","toe"].forEach(function(r){
      ["L","R"].forEach(function(s){
        var node=model.map[r+s];
        if(node!==undefined)
          sets[s][model.jointNodes.indexOf(node)]=1;});});
    var lists={L:[],R:[]};
    for(var i=0;i<model.vertexCount;i++){
      var dom=-1,bw=0;
      for(var k=0;k<4;k++)
        if(model.weights[i*4+k]>bw){
          bw=model.weights[i*4+k];dom=model.joints[i*4+k];}
      if(bw<0.5)continue;
      if(sets.L[dom])lists.L.push(i);
      else if(sets.R[dom])lists.R.push(i);}
    ["L","R"].forEach(function(s){
      var stride=Math.max(1,Math.floor(lists[s].length/240));
      lists[s]=lists[s].filter(function(_,idx){
        return idx%stride===0});});
    model._legVerts=lists;}
  var mats=skinMatrices(model,world);
  function skinPt(i){
    var x=model.positions[i*3],y=model.positions[i*3+1],
        z=model.positions[i*3+2],ox=0,oy=0,oz=0;
    for(var k=0;k<4;k++){
      var w=model.weights[i*4+k];if(!w)continue;
      var mm=mats[model.joints[i*4+k]];if(!mm)continue;
      ox+=w*(mm[0]*x+mm[4]*y+mm[8]*z+mm[12]);
      oy+=w*(mm[1]*x+mm[5]*y+mm[9]*z+mm[13]);
      oz+=w*(mm[2]*x+mm[6]*y+mm[10]*z+mm[14]);}
    return [ox,oy,oz]}
  var L=model._legVerts.L.map(skinPt),
      R=model._legVerts.R.map(skinPt);
  var minD2=1e18;
  for(var a=0;a<L.length;a++)for(var b=0;b<R.length;b++){
    var dx=L[a][0]-R[b][0];
    if(dx>0.2||dx<-0.2)continue;
    var dy=L[a][1]-R[b][1];
    if(dy>0.2||dy<-0.2)continue;
    var dz=L[a][2]-R[b][2],d2=dx*dx+dy*dy+dz*dz;
    if(d2<minD2)minD2=d2;}
  var hipsY=model.map.hips!==undefined?
    world[model.map.hips][13]:1e9;
  var lMin=1e9,rMax=-1e9;
  L.forEach(function(p){
    if(p[1]<hipsY+0.05)lMin=Math.min(lMin,p[0])});
  R.forEach(function(p){
    if(p[1]<hipsY+0.05)rMax=Math.max(rMax,p[0])});
  function sep(roleL,roleR){
    if(model.map[roleL]===undefined||
       model.map[roleR]===undefined)return 0;
    return Math.abs(world[model.map[roleL]][12]-
      world[model.map[roleR]][12])}
  return {minDist:Math.sqrt(minD2),
    innerGap:(lMin<1e8&&rMax>-1e8)?lMin-rMax:0,
    ankleSep:sep("footL","footR"),
    kneeSep:sep("legL","legR"),
    hipSep:sep("upLegL","upLegR")}}
function sampleTracks(model,poseFn,dur,fps){
  var frames=Math.max(2,Math.round(dur*fps)+1),times=[];
  var perNode=model.nodes.map(function(){return {t:[],q:[]}});
  for(var f=0;f<frames;f++){
    var t=Math.min(dur,f/fps);times.push(t);
    var pose=poseFn(t,true);
    pose.locals.forEach(function(loc,i){
      perNode[i].t.push(loc.t);perNode[i].q.push(qNorm(loc.q));});
  }
  var tracks=[];
  perNode.forEach(function(pn,i){
    var maxT=0,maxQ=0;
    for(var f=1;f<frames;f++){
      for(var a=0;a<3;a++)
        maxT=Math.max(maxT,Math.abs(pn.t[f][a]-pn.t[0][a]));
      var dot=Math.abs(pn.q[f][0]*pn.q[0][0]+pn.q[f][1]*pn.q[0][1]+
        pn.q[f][2]*pn.q[0][2]+pn.q[f][3]*pn.q[0][3]);
      maxQ=Math.max(maxQ,1-Math.min(1,dot));
    }
    if(maxT>1e-5||maxQ>1e-6){
      /* quaternion continuity */
      for(var f2=1;f2<frames;f2++){
        var d=pn.q[f2][0]*pn.q[f2-1][0]+pn.q[f2][1]*pn.q[f2-1][1]+
              pn.q[f2][2]*pn.q[f2-1][2]+pn.q[f2][3]*pn.q[f2-1][3];
        if(d<0)pn.q[f2]=pn.q[f2].map(function(v){return -v});}
      tracks.push({node:i,translations:pn.t,rotations:pn.q,
        moves:maxT>1e-5});
    }
  });
  return {times:times,tracks:tracks,frames:frames}}
function analyzeClip(model,poseFn,dur){
  var samples=25,minY=1e9,maxY=-1e9,nan=0;
  var watch={};["handL","handR","footL","footR","head"].forEach(function(r){
    if(model.map[r]!==undefined)watch[r]=[]});
  var stride=Math.max(1,Math.floor(model.vertexCount/2500));
  var out=new Float32Array(model.positions.length);
  for(var s=0;s<samples;s++){
    var t=dur*s/(samples-1);
    var pose=poseFn(t,false);
    skinPositions(model,pose.world,out,null);
    for(var i=0;i<model.vertexCount;i+=stride){
      var y=out[i*3+1];
      if(!isFinite(y))nan++;
      else{if(y<minY)minY=y;if(y>maxY)maxY=y}}
    Object.keys(watch).forEach(function(r){
      var w=pose.world[model.map[r]];
      watch[r].push([w[12],w[13],w[14]]);});
  }
  var ranges={};
  Object.keys(watch).forEach(function(r){
    var pts=watch[r],mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
    pts.forEach(function(p){for(var a=0;a<3;a++){
      mn[a]=Math.min(mn[a],p[a]);mx[a]=Math.max(mx[a],p[a])}});
    ranges[r]=Math.hypot(mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]);});
  return {minY:minY,maxY:maxY,nan:nan,ranges:ranges,samples:samples}}
/* ---- GLB export ---- */
function pad4(n){return (4-(n%4))%4}
function buildGLB(json,bin){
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
function exportGLBAugment(model,sampled,clipName){
  var json=JSON.parse(JSON.stringify(model.srcGLB.json));
  var bin=model.srcGLB.bin;
  var chunks=[bin],offset=bin.length;
  json.bufferViews=json.bufferViews||[];
  json.accessors=json.accessors||[];
  function addAccessor(floats,type,minMax){
    var pad=pad4(offset);
    if(pad){chunks.push(new Uint8Array(pad));offset+=pad}
    var arr=new Float32Array(floats);
    var bytes=new Uint8Array(arr.buffer);
    var viewIdx=json.bufferViews.length;
    json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});
    chunks.push(bytes);offset+=bytes.length;
    var acc={bufferView:viewIdx,componentType:5126,
      count:floats.length/TYPE_N[type],type:type};
    if(minMax){acc.min=minMax[0];acc.max=minMax[1]}
    json.accessors.push(acc);
    return json.accessors.length-1}
  var timeAcc=addAccessor(sampled.times,"SCALAR",
    [[0],[sampled.times[sampled.times.length-1]]]);
  var samplers=[],channels=[];
  sampled.tracks.forEach(function(tr){
    var rotFlat=[];
    tr.rotations.forEach(function(q){rotFlat.push(q[0],q[1],q[2],q[3])});
    var rotAcc=addAccessor(rotFlat,"VEC4");
    samplers.push({input:timeAcc,output:rotAcc,interpolation:"LINEAR"});
    channels.push({sampler:samplers.length-1,
      target:{node:tr.node,path:"rotation"}});
    if(tr.moves){
      var tFlat=[];
      tr.translations.forEach(function(t){tFlat.push(t[0],t[1],t[2])});
      var tAcc=addAccessor(tFlat,"VEC3");
      samplers.push({input:timeAcc,output:tAcc,interpolation:"LINEAR"});
      channels.push({sampler:samplers.length-1,
        target:{node:tr.node,path:"translation"}});
    }
  });
  json.animations=json.animations||[];
  json.animations.push({name:clipName,samplers:samplers,channels:channels});
  json.buffers=json.buffers||[{byteLength:0}];
  json.buffers[0].byteLength=offset;
  delete json.buffers[0].uri;
  json.asset=json.asset||{version:"2.0"};
  json.asset.generator="V2FUN Engine v2027 (mesh/texture/skin preserved + baked clip)";
  var binOut=new Uint8Array(offset),pos=0;
  chunks.forEach(function(c){binOut.set(c,pos);pos+=c.length});
  return buildGLB(json,binOut)}
function exportGLBGeneric(model,sampled,clipName){
  var chunks=[],offset=0,views=[],accessors=[];
  function addData(bytes,target){
    var pad=pad4(offset);
    if(pad){chunks.push(new Uint8Array(pad));offset+=pad}
    var view={buffer:0,byteOffset:offset,byteLength:bytes.length};
    if(target)view.target=target;
    views.push(view);chunks.push(bytes);offset+=bytes.length;
    return views.length-1}
  function addAccessor(typed,type,compType,target,minMax,normalized){
    var bytes=new Uint8Array(typed.buffer,typed.byteOffset,typed.byteLength);
    var view=addData(bytes,target);
    var acc={bufferView:view,componentType:compType,
      count:typed.length/TYPE_N[type],type:type};
    if(minMax){acc.min=minMax[0];acc.max=minMax[1]}
    if(normalized)acc.normalized=true;
    accessors.push(acc);return accessors.length-1}
  var b=model.bounds;
  var posAcc=addAccessor(model.positions,"VEC3",5126,34962,[b.min,b.max]);
  var norAcc=addAccessor(model.normals,"VEC3",5126,34962);
  var uvAcc=addAccessor(model.uvs,"VEC2",5126,34962);
  var useShort=model.jointCount>255;
  var jointArr=useShort?model.joints:new Uint8Array(model.joints);
  var jntAcc=addAccessor(jointArr,"VEC4",useShort?5123:5121,34962);
  var wgtAcc=addAccessor(model.weights,"VEC4",5126,34962);
  var idx32=model.vertexCount>65535;
  var idxArr=idx32?model.indices:new Uint16Array(model.indices);
  var idxAcc=addAccessor(idxArr,"SCALAR",idx32?5125:5123,34963);
  var ibmFlat=new Float32Array(model.jointCount*16);
  model.ibm.forEach(function(m,j){ibmFlat.set(m,j*16)});
  var ibmAcc=addAccessor(ibmFlat,"MAT4",5126);
  var images=[],textures=[],samplers=[{magFilter:9729,minFilter:9987,
    wrapS:10497,wrapT:10497}];
  var material={name:"Material_0",doubleSided:true,
    pbrMetallicRoughness:{baseColorFactor:model.baseColor,
      metallicFactor:0,roughnessFactor:0.85}};
  if(model.texture&&model.texture.bytes&&model.texture.bytes.length){
    var imgView=addData(model.texture.bytes);
    images.push({bufferView:imgView,mimeType:model.texture.mime||"image/png",
      name:"BaseColor"});
    textures.push({source:0,sampler:0});
    material.pbrMetallicRoughness.baseColorTexture={index:0};
  }
  if(model.alphaMode&&model.alphaMode!=="OPAQUE")
    material.alphaMode=model.alphaMode;
  var timeAcc=addAccessor(new Float32Array(sampled.times),"SCALAR",5126,
    null,[[0],[sampled.times[sampled.times.length-1]]]);
  var animSamplers=[],channels=[];
  sampled.tracks.forEach(function(tr){
    var rot=new Float32Array(tr.rotations.length*4);
    tr.rotations.forEach(function(q,i){rot.set(q,i*4)});
    var rotAcc=addAccessor(rot,"VEC4",5126);
    animSamplers.push({input:timeAcc,output:rotAcc,interpolation:"LINEAR"});
    channels.push({sampler:animSamplers.length-1,
      target:{node:tr.node,path:"rotation"}});
    if(tr.moves){
      var tt=new Float32Array(tr.translations.length*3);
      tr.translations.forEach(function(t,i){tt.set(t,i*3)});
      var tAcc=addAccessor(tt,"VEC3",5126);
      animSamplers.push({input:timeAcc,output:tAcc,interpolation:"LINEAR"});
      channels.push({sampler:animSamplers.length-1,
        target:{node:tr.node,path:"translation"}});
    }
  });
  var nodes=model.nodes.map(function(n,i){
    var bakedStatic=!model.hasSkin&&i===model.meshNodeIndex;
    var node={name:n.name,
      translation:bakedStatic?[0,0,0]:n.t,
      rotation:bakedStatic?[0,0,0,1]:n.q,
      scale:bakedStatic?[1,1,1]:n.s};
    if(n.children.length)node.children=n.children.slice();
    if(i===model.meshNodeIndex){node.mesh=0;if(model.hasSkin)node.skin=0}
    return node});
  if(model.meshNodeIndex<0){
    nodes.push({name:model.meshName||"Mesh",mesh:0,
      skin:model.hasSkin?0:undefined});
    model.roots=model.roots.concat([nodes.length-1]);}
  var json={asset:{version:"2.0",generator:"V2FUN Engine v2027"},
    scene:0,scenes:[{name:"Scene",nodes:model.roots.slice()}],
    nodes:nodes,
    meshes:[{name:model.meshName||"Mesh",primitives:[{
      attributes:{POSITION:posAcc,NORMAL:norAcc,TEXCOORD_0:uvAcc,
        JOINTS_0:jntAcc,WEIGHTS_0:wgtAcc},
      indices:idxAcc,material:0}]}],
    materials:[material],
    skins:model.hasSkin?[{name:"Skin",joints:model.jointNodes.slice(),
      inverseBindMatrices:ibmAcc,
      skeleton:model.jointNodes.length?model.jointNodes[0]:undefined}]:undefined,
    animations:[{name:clipName,samplers:animSamplers,channels:channels}],
    buffers:[{byteLength:offset}],bufferViews:views,accessors:accessors};
  if(images.length){json.images=images;json.textures=textures;
    json.samplers=samplers}
  var bin=new Uint8Array(offset),pos2=0;
  chunks.forEach(function(c){bin.set(c,pos2);pos2+=c.length});
  json.buffers[0].byteLength=offset;
  return buildGLB(json,bin)}
function exportGLB(model,poseFn,dur,fps,clipName){
  var sampled=sampleTracks(model,poseFn,dur,fps||30);
  var bytes=model.srcGLB?
    exportGLBAugment(model,sampled,clipName):
    exportGLBGeneric(model,sampled,clipName);
  return {bytes:bytes,channels:sampled.tracks.length,frames:sampled.frames}}
/* ---- FBX import (binary 7.x + ASCII) ---- */
function fbxPropSize(type){
  return {Y:2,C:1,I:4,F:4,D:8,L:8}[type]||0}
async function inflateZlib(bytes){
  if(typeof DecompressionStream==="undefined")
    throw new Error("Trình duyệt không hỗ trợ giải nén FBX (DecompressionStream)");
  var ds=new DecompressionStream("deflate");
  var stream=new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer())}
async function parseFBXBinary(buf){
  var dv=new DataView(buf);
  var header=new TextDecoder().decode(new Uint8Array(buf,0,21));
  if(header.indexOf("Kaydara FBX Binary")!==0)
    throw new Error("Không phải FBX binary");
  var version=dv.getUint32(23,true);
  var wide=version>=7500;
  var compressed=[];
  function readNode(off){
    var end,numProps,propLen,nameLen,head;
    if(wide){
      end=Number(dv.getBigUint64(off,true));
      numProps=Number(dv.getBigUint64(off+8,true));
      propLen=Number(dv.getBigUint64(off+16,true));
      nameLen=dv.getUint8(off+24);head=25;
    }else{
      end=dv.getUint32(off,true);
      numProps=dv.getUint32(off+4,true);
      propLen=dv.getUint32(off+8,true);
      nameLen=dv.getUint8(off+12);head=13;
    }
    if(end===0)return null;
    var name=new TextDecoder().decode(
      new Uint8Array(buf,off+head,nameLen));
    var p=off+head+nameLen,props=[];
    for(var i=0;i<numProps;i++){
      var type=String.fromCharCode(dv.getUint8(p));p++;
      if(type==="S"||type==="R"){
        var len=dv.getUint32(p,true);p+=4;
        var raw=new Uint8Array(buf,p,len);p+=len;
        props.push(type==="S"?new TextDecoder().decode(raw):raw.slice());
      }else if("fdl ib".indexOf(type)>=0&&type!==" "){
        var aLen=dv.getUint32(p,true),enc=dv.getUint32(p+4,true),
            cLen=dv.getUint32(p+8,true);p+=12;
        var rawBytes=new Uint8Array(buf,p,cLen);p+=cLen;
        var itemSize={f:4,d:8,l:8,i:4,b:1}[type];
        var holder={type:type,length:aLen,bytes:rawBytes.slice(),
          encoding:enc,itemSize:itemSize};
        if(enc===1)compressed.push(holder);
        props.push(holder);
      }else{
        var sz=fbxPropSize(type),v;
        if(type==="Y")v=dv.getInt16(p,true);
        else if(type==="C")v=dv.getUint8(p)!==0;
        else if(type==="I")v=dv.getInt32(p,true);
        else if(type==="F")v=dv.getFloat32(p,true);
        else if(type==="D")v=dv.getFloat64(p,true);
        else if(type==="L")v=Number(dv.getBigInt64(p,true));
        else throw new Error("FBX property type lạ: "+type);
        p+=sz;props.push(v);
      }
    }
    var children=[];
    var sentinel=wide?25:13;
    while(p+sentinel<=end){
      var child=readNode(p);
      if(!child){p+=sentinel;break}
      children.push(child);p=child._end;
    }
    return {name:name,props:props,children:children,_end:end};
  }
  var roots=[],off=27,sentinel=wide?25:13;
  while(off+sentinel<=buf.byteLength){
    var node=readNode(off);
    if(!node)break;
    roots.push(node);off=node._end;
  }
  for(var ci=0;ci<compressed.length;ci++){
    var h=compressed[ci];
    h.bytes=await inflateZlib(h.bytes);h.encoding=0;
  }
  /* materialize typed arrays */
  function convert(node){
    node.props=node.props.map(function(pr){
      if(pr&&typeof pr==="object"&&pr.type&&pr.bytes){
        var b=pr.bytes;
        var copy=new Uint8Array(b.length);copy.set(b);
        if(pr.type==="f")return new Float32Array(copy.buffer,0,pr.length);
        if(pr.type==="d")return new Float64Array(copy.buffer,0,pr.length);
        if(pr.type==="i")return new Int32Array(copy.buffer,0,pr.length);
        if(pr.type==="b")return copy;
        if(pr.type==="l"){
          var out=new Float64Array(pr.length);
          var dv2=new DataView(copy.buffer);
          for(var i=0;i<pr.length;i++)
            out[i]=Number(dv2.getBigInt64(i*8,true));
          return out;}
      }
      return pr});
    node.children.forEach(convert);
  }
  roots.forEach(convert);
  return {roots:roots,version:version}}
function parseFBXAscii(text){
  var pos=0,len=text.length;
  function skipSpace(){
    for(;;){
      while(pos<len&&/\s/.test(text[pos]))pos++;
      if(text[pos]===";"){while(pos<len&&text[pos]!=="\n")pos++;}
      else break;}}
  function parseValue(){
    skipSpace();
    if(text[pos]==='"'){
      pos++;var s="";
      while(pos<len&&text[pos]!=='"'){s+=text[pos];pos++}
      pos++;return s;}
    if(text[pos]==="*"){
      pos++;var n="";
      while(pos<len&&/[0-9]/.test(text[pos])){n+=text[pos];pos++}
      skipSpace();
      var arr=[];
      if(text[pos]==="{"){
        pos++;
        var inner=parseNodes(true);
        inner.forEach(function(nd){
          if(nd.name==="a")arr=nd.props;});
        skipSpace();
        if(text[pos]==="}")pos++;
      }
      return arr;}
    var tok="";
    while(pos<len&&!/[\s,{}:]/.test(text[pos])){tok+=text[pos];pos++}
    var num=Number(tok);
    return isNaN(num)?tok:num;}
  function parseNodes(inBrace){
    var nodes=[];
    for(;;){
      skipSpace();
      if(pos>=len)break;
      if(inBrace&&text[pos]==="}")break;
      var name="";
      while(pos<len&&!/[\s:]/.test(text[pos])){name+=text[pos];pos++}
      skipSpace();
      if(text[pos]!==":"){if(pos<len)pos++;continue}
      pos++;
      var props=[];
      skipSpace();
      if(text[pos]!=="{"&&text[pos]!=="}"){
        for(;;){
          props.push(parseValue());
          skipSpace();
          if(text[pos]===","){pos++;continue}
          break;}}
      skipSpace();
      var children=[];
      if(text[pos]==="{"){
        pos++;children=parseNodes(true);
        skipSpace();if(text[pos]==="}")pos++;}
      nodes.push({name:name,props:props,children:children});
    }
    return nodes}
  return {roots:parseNodes(false),version:0}}
function fbxChild(node,name){
  if(!node)return null;
  for(var i=0;i<node.children.length;i++)
    if(node.children[i].name===name)return node.children[i];
  return null}
function fbxChildren(node,name){
  return node?node.children.filter(function(c){return c.name===name}):[]}
function fbxProps70(node){
  var out={},p70=fbxChild(node,"Properties70");
  if(!p70)return out;
  fbxChildren(p70,"P").forEach(function(p){
    out[p.props[0]]=p.props.slice(4);});
  return out}
function fbxName(raw){
  var s=String(raw||"");
  var sep=s.indexOf("\x00\x01");
  if(sep>=0)s=s.slice(0,sep);
  var dd=s.indexOf("::");
  if(dd>=0)s=s.slice(dd+2);
  return s}
function toNumArray(v){
  if(!v)return [];
  if(Array.isArray(v))return v.map(Number);
  return Array.prototype.slice.call(v)}
async function parseFBX(buf,name){
  var bytes=new Uint8Array(buf);
  var head=new TextDecoder().decode(bytes.subarray(0,64));
  var parsed;
  if(head.indexOf("Kaydara FBX Binary")===0)parsed=await parseFBXBinary(buf);
  else{
    var text=new TextDecoder().decode(bytes);
    if(text.indexOf("FBXHeaderExtension")<0&&text.indexOf("Objects:")<0)
      throw new Error("Không nhận diện được file FBX");
    parsed=parseFBXAscii(text);
  }
  var roots=parsed.roots;
  function rootNode(n){for(var i=0;i<roots.length;i++)
    if(roots[i].name===n)return roots[i];return null}
  var gs=rootNode("GlobalSettings");
  var gsProps=gs?fbxProps70(gs):{};
  var unitScale=((gsProps.UnitScaleFactor||[1])[0]||1)/100;
  var upAxis=(gsProps.UpAxis||[1])[0];
  var objectsNode=rootNode("Objects");
  if(!objectsNode)throw new Error("FBX thiếu Objects");
  var byId={},objects=[];
  objectsNode.children.forEach(function(o){
    var id=o.props[0];
    if(typeof id==="number"){byId[id]=o;objects.push(o)}});
  var conns=[];
  var connNode=rootNode("Connections");
  if(connNode)fbxChildren(connNode,"C").forEach(function(c){
    conns.push({type:c.props[0],child:c.props[1],
      parent:c.props[2],prop:c.props[3]});});
  function parentsOf(childId){
    return conns.filter(function(c){return c.child===childId})}
  function childrenOf(parentId){
    return conns.filter(function(c){return c.parent===parentId})}
  /* coordinate conversion for Z-up files */
  var C=null;
  if(upAxis===2){
    /* (x,y,z) -> (x,z,-y) */
    C=[1,0,0,0, 0,0,-1,0, 0,1,0,0, 0,0,0,1];}
  function convPoint(p){
    var q=[p[0]*unitScale,p[1]*unitScale,p[2]*unitScale];
    return C?mPoint(C,q):q}
  function convDir(p){return C?mDir(C,p):p.slice()}
  function convLocal(t,q,s){
    var m=mCompose([t[0]*unitScale,t[1]*unitScale,t[2]*unitScale],q,s);
    if(C)m=mMul(C,mMul(m,mInvert(C)));
    return mDecompose(m)}
  function convWorldMat(arr){
    var m=Array.prototype.slice.call(arr,0,16);
    m=mScaleTrans(m,unitScale);
    if(C)m=mMul(C,mMul(m,mInvert(C)));
    return m}
  /* models -> internal nodes */
  var modelObjs=objects.filter(function(o){return o.name==="Model"});
  var nodeIndexById={},nodes=[];
  modelObjs.forEach(function(o){
    var props=fbxProps70(o);
    var t=(props["Lcl Translation"]||[0,0,0]).slice(0,3);
    var r=(props["Lcl Rotation"]||[0,0,0]).slice(0,3);
    var s=(props["Lcl Scaling"]||[1,1,1]).slice(0,3);
    var pre=(props.PreRotation||[0,0,0]).slice(0,3);
    var post=(props.PostRotation||[0,0,0]).slice(0,3);
    var order=(props.RotationOrder||[0])[0]|0;
    var deg=Math.PI/180;
    var q=qMul(qEulerOrder(pre[0]*deg,pre[1]*deg,pre[2]*deg,order),
      qMul(qEulerOrder(r[0]*deg,r[1]*deg,r[2]*deg,order),
           qEulerOrder(post[0]*deg,post[1]*deg,post[2]*deg,order)));
    var local=convLocal(t,q,s);
    nodeIndexById[o.props[0]]=nodes.length;
    nodes.push({name:fbxName(o.props[1])||("Model_"+nodes.length),
      parent:-1,children:[],t:local.t,q:local.q,s:local.s,
      fbxId:o.props[0],fbxType:o.props[2]||"",
      _props:props,_order:order,_pre:pre,_post:post,
      _geoT:(props.GeometricTranslation||[0,0,0]).slice(0,3),
      _geoR:(props.GeometricRotation||[0,0,0]).slice(0,3),
      _geoS:(props.GeometricScaling||[1,1,1]).slice(0,3)});
  });
  conns.forEach(function(c){
    if(nodeIndexById[c.child]!==undefined&&
       nodeIndexById[c.parent]!==undefined){
      var ci=nodeIndexById[c.child],pi=nodeIndexById[c.parent];
      nodes[ci].parent=pi;
      if(nodes[pi].children.indexOf(ci)<0)nodes[pi].children.push(ci);}
  });
  /* geometries + skins, merged */
  var pos=[],nor=[],uv=[],idx=[];
  var influences=[]; /* per merged vertex: [[jointSlot,weight],...] */
  var jointNodes=[],jointSlot={},ibm=[];
  function slotForNode(nodeIdx,ibmMat){
    if(jointSlot[nodeIdx]!==undefined){
      if(ibmMat&&mIsIdent(ibm[jointSlot[nodeIdx]]))
        ibm[jointSlot[nodeIdx]]=ibmMat;
      return jointSlot[nodeIdx];}
    var s=jointNodes.length;jointSlot[nodeIdx]=s;
    jointNodes.push(nodeIdx);ibm.push(ibmMat||mIdent());return s}
  var meshNodeIndex=-1,hasSkin=false,materialObj=null;
  /* node world transforms (for baking static, skin-less geometry:
     Tencent-style FBX stores part meshes at scale 100 with metre
     vertices, so raw positions are ~1cm until baked) */
  var nodeWorld=new Array(nodes.length);
  (function(){
    var done={};
    function worldOf(i){
      if(done[i])return nodeWorld[i];
      done[i]=1;
      var local=mCompose(nodes[i].t,nodes[i].q,nodes[i].s);
      var par=nodes[i].parent;
      nodeWorld[i]=(par!==undefined&&par>=0)?
        mMul(worldOf(par),local):local;
      return nodeWorld[i]}
    nodes.forEach(function(n,i){worldOf(i)});
  })();
  var geoObjs=objects.filter(function(o){return o.name==="Geometry"});
  if(!geoObjs.length)throw new Error("FBX không có Geometry");
  geoObjs.forEach(function(geo){
    var verts=toNumArray((fbxChild(geo,"Vertices")||{}).props&&
      fbxChild(geo,"Vertices").props[0]);
    var polyIdx=toNumArray(fbxChild(geo,"PolygonVertexIndex")&&
      fbxChild(geo,"PolygonVertexIndex").props[0]);
    if(!verts.length||!polyIdx.length)return;
    /* mesh model connected from geometry */
    var meshConn=parentsOf(geo.props[0]).filter(function(c){
      return byId[c.parent]&&byId[c.parent].name==="Model"})[0];
    var meshNode=meshConn?nodes[nodeIndexById[meshConn.parent]]:null;
    if(meshNode&&meshNodeIndex<0)
      meshNodeIndex=nodeIndexById[meshConn.parent];
    if(meshNode&&!materialObj){
      var matConn=childrenOf(meshConn.parent).filter(function(c){
        return byId[c.child]&&byId[c.child].name==="Material"})[0];
      if(matConn)materialObj=byId[matConn.child];}
    /* geometric transform bake */
    var geoMat=mIdent(),geoInv=null;
    if(meshNode){
      var deg=Math.PI/180;
      var gq=qEulerXYZ(meshNode._geoR[0]*deg,meshNode._geoR[1]*deg,
        meshNode._geoR[2]*deg);
      var gl=convLocal(meshNode._geoT,gq,meshNode._geoS);
      geoMat=mCompose(gl.t,gl.q,gl.s);
      if(!mIsIdent(geoMat,1e-9))geoInv=mInvert(geoMat);
    }
    /* layer elements */
    function layerData(kind,dataName,indexName){
      var layer=fbxChild(geo,kind);
      if(!layer)return null;
      var mapping=(fbxChild(layer,"MappingInformationType")||{}).props;
      var ref=(fbxChild(layer,"ReferenceInformationType")||{}).props;
      return {data:toNumArray(fbxChild(layer,dataName)&&
          fbxChild(layer,dataName).props[0]),
        index:indexName?toNumArray(fbxChild(layer,indexName)&&
          fbxChild(layer,indexName).props[0]):null,
        mapping:mapping?mapping[0]:"ByVertice",
        ref:ref?ref[0]:"Direct"}}
    var nLayer=layerData("LayerElementNormal","Normals","NormalsIndex");
    var uvLayer=layerData("LayerElementUV","UV","UVIndex");
    /* skin clusters for this geometry */
    var vertInfl={};
    var skinConns=childrenOf(geo.props[0]).filter(function(c){
      var o=byId[c.child];
      return o&&o.name==="Deformer"&&o.props[2]==="Skin"});
    skinConns.forEach(function(sc){
      hasSkin=true;
      childrenOf(sc.child).forEach(function(cc){
        var cluster=byId[cc.child];
        if(!cluster||cluster.name!=="Deformer"||
           cluster.props[2]!=="Cluster")return;
        var boneConn=childrenOf(cluster.props[0]).filter(function(c){
          return byId[c.child]&&byId[c.child].name==="Model"})[0];
        if(!boneConn)return;
        var boneNodeIdx=nodeIndexById[boneConn.child];
        if(boneNodeIdx===undefined)return;
        var linkNode=fbxChild(cluster,"TransformLink");
        var ibmMat=null;
        /* TransformLink carries a single 16-element array prop;
           reading props.length>=16 never matched, so every FBX
           skin silently got identity inverse-bind matrices and
           the mesh tore apart as soon as it was posed */
        var linkArr=linkNode?(linkNode.props.length>=16?
          linkNode.props:linkNode.props[0]):null;
        if(linkArr&&linkArr.length>=16)
          ibmMat=mInvert(convWorldMat(linkArr));
        if(ibmMat&&geoInv)ibmMat=mMul(ibmMat,geoInv);
        var slot=slotForNode(boneNodeIdx,ibmMat);
        var indexes=toNumArray(fbxChild(cluster,"Indexes")&&
          fbxChild(cluster,"Indexes").props[0]);
        var weights=toNumArray(fbxChild(cluster,"Weights")&&
          fbxChild(cluster,"Weights").props[0]);
        indexes.forEach(function(vi,k){
          vertInfl[vi]=vertInfl[vi]||[];
          vertInfl[vi].push([slot,weights[k]||0]);});
      });
    });
    var staticSlot=null,staticWorld=null;
    if(!skinConns.length&&meshNode){
      staticWorld=nodeWorld[nodeIndexById[meshConn.parent]];
      staticSlot=slotForNode(nodeIndexById[meshConn.parent],
        mInvert(staticWorld));}
    /* triangulate with corner dedupe */
    var cornerMap={},baseCount=pos.length/3,cornerCount=0;
    var poly=[],cornerNo=0;
    function emitCorner(vi,corner){
      var nIdx=-1,uvIdx=-1;
      if(nLayer){
        if(nLayer.mapping==="ByPolygonVertex")
          nIdx=nLayer.ref==="IndexToDirect"&&nLayer.index?
            nLayer.index[corner]:corner;
        else nIdx=nLayer.ref==="IndexToDirect"&&nLayer.index?
          nLayer.index[vi]:vi;}
      if(uvLayer){
        if(uvLayer.mapping==="ByPolygonVertex")
          uvIdx=uvLayer.ref==="IndexToDirect"&&uvLayer.index?
            uvLayer.index[corner]:corner;
        else uvIdx=uvLayer.ref==="IndexToDirect"&&uvLayer.index?
          uvLayer.index[vi]:vi;}
      var key=vi+"_"+nIdx+"_"+uvIdx;
      if(cornerMap[key]!==undefined)return cornerMap[key];
      var p=convPoint([verts[vi*3],verts[vi*3+1],verts[vi*3+2]]);
      if(geoInv)p=mPoint(geoMat,p);
      if(staticWorld)p=mPoint(staticWorld,p);
      pos.push(p[0],p[1],p[2]);
      if(nLayer&&nIdx>=0){
        var nv=convDir([nLayer.data[nIdx*3],nLayer.data[nIdx*3+1],
          nLayer.data[nIdx*3+2]]);
        if(geoInv)nv=mDir(geoMat,nv);
        if(staticWorld)nv=mDir(staticWorld,nv);
        var l=Math.hypot(nv[0],nv[1],nv[2])||1;
        nor.push(nv[0]/l,nv[1]/l,nv[2]/l);
      }else nor.push(0,1,0);
      if(uvLayer&&uvIdx>=0)
        uv.push(uvLayer.data[uvIdx*2]||0,uvLayer.data[uvIdx*2+1]||0);
      else uv.push(0,0);
      influences.push(vertInfl[vi]||
        (staticSlot!==null?[[staticSlot,1]]:[]));
      var newIdx=baseCount+(cornerCount++);
      cornerMap[key]=newIdx;
      return newIdx}
    for(var pi=0;pi<polyIdx.length;pi++){
      var raw=polyIdx[pi],vi2=raw<0?(raw^-1):raw;
      poly.push(emitCorner(vi2,cornerNo));cornerNo++;
      if(raw<0){
        for(var ti=1;ti+1<poly.length;ti++)
          idx.push(poly[0],poly[ti],poly[ti+1]);
        poly=[];}
    }
  });
  if(!pos.length)throw new Error("FBX geometry rỗng");
  var jnt=new Uint16Array(pos.length/3*4),wgt=new Float32Array(pos.length/3*4);
  influences.forEach(function(list,i){
    var sorted=list.slice().sort(function(a,b){return b[1]-a[1]}).slice(0,4);
    var sum=sorted.reduce(function(s,e){return s+e[1]},0);
    if(!sorted.length||sum<=0){
      jnt[i*4]=0;wgt[i*4]=1;return}
    sorted.forEach(function(e,k){
      jnt[i*4+k]=e[0];wgt[i*4+k]=e[1]/sum;});});
  /* material + texture */
  var baseColor=[1,1,1,1],texture=null;
  if(materialObj){
    var mp=fbxProps70(materialObj);
    var dc=mp.DiffuseColor||mp.Diffuse;
    if(dc&&dc.length>=3)baseColor=[dc[0],dc[1],dc[2],1];
    var texConn=childrenOf(materialObj.props[0]).filter(function(c){
      return byId[c.child]&&byId[c.child].name==="Texture"})[0];
    var texObj=texConn?byId[texConn.child]:null;
    if(texObj){
      var vidConn=childrenOf(texObj.props[0]).filter(function(c){
        return byId[c.child]&&byId[c.child].name==="Video"})[0];
      var vidObj=vidConn?byId[vidConn.child]:null;
      if(vidObj){
        var content=fbxChild(vidObj,"Content");
        var fileNode=fbxChild(vidObj,"RelativeFilename")||
          fbxChild(vidObj,"Filename");
        var fname=fileNode?String(fileNode.props[0]||""):"";
        if(content&&content.props[0]&&content.props[0].length){
          var ext=(fname.split(".").pop()||"png").toLowerCase();
          texture={bytes:content.props[0],
            mime:ext==="jpg"||ext==="jpeg"?"image/jpeg":"image/png",
            flipY:true};}}}}
  /* animation curves -> baked tracks */
  var animations=[];
  var stacks=objects.filter(function(o){return o.name==="AnimationStack"});
  stacks.forEach(function(stack){
    var layerIds=childrenOf(stack.props[0]).filter(function(c){
      return byId[c.child]&&byId[c.child].name==="AnimationLayer"})
      .map(function(c){return c.child});
    var curveNodes=[];
    layerIds.forEach(function(lid){
      childrenOf(lid).forEach(function(c){
        if(byId[c.child]&&byId[c.child].name==="AnimationCurveNode")
          curveNodes.push(byId[c.child]);});});
    /* collect per model property component curves */
    var perModel={},maxTime=0;
    curveNodes.forEach(function(cn){
      var target=parentsOf(cn.props[0]).filter(function(c){
        return c.type==="OP"&&byId[c.parent]&&
          byId[c.parent].name==="Model"})[0];
      if(!target)return;
      var nodeIdx=nodeIndexById[target.parent];
      if(nodeIdx===undefined)return;
      var prop=target.prop;
      perModel[nodeIdx]=perModel[nodeIdx]||{};
      perModel[nodeIdx][prop]=perModel[nodeIdx][prop]||{};
      childrenOf(cn.props[0]).forEach(function(c){
        var curve=byId[c.child];
        if(!curve||curve.name!=="AnimationCurve")return;
        var comp=String(c.prop||"").replace("d|","");
        var times=toNumArray(fbxChild(curve,"KeyTime")&&
          fbxChild(curve,"KeyTime").props[0])
          .map(function(v){return v/46186158000});
        var values=toNumArray(fbxChild(curve,"KeyValueFloat")&&
          fbxChild(curve,"KeyValueFloat").props[0]);
        if(times.length)maxTime=Math.max(maxTime,times[times.length-1]);
        perModel[nodeIdx][prop][comp]={times:times,values:values,
          interp:"LINEAR"};});
    });
    if(!Object.keys(perModel).length||maxTime<=0)return;
    var fps=30,frames=Math.max(2,Math.round(maxTime*fps)+1);
    var tracks={};
    Object.keys(perModel).forEach(function(key){
      var nodeIdx=+key,node=nodes[nodeIdx],props=perModel[key];
      var tArr=[],qArr=[],sArr=[],timesArr=[];
      var restT=node._props["Lcl Translation"]||[0,0,0];
      var restR=node._props["Lcl Rotation"]||[0,0,0];
      var restS=node._props["Lcl Scaling"]||[1,1,1];
      function compVal(group,comp,rest,t){
        if(!group||!group[comp])return rest;
        var tr=group[comp];
        var v=interpTrack({times:tr.times,values:tr.values,
          interp:"LINEAR"},t,1);
        return v?v[0]:rest}
      for(var f=0;f<frames;f++){
        var t=Math.min(maxTime,f/fps);timesArr.push(t);
        var tv=["X","Y","Z"].map(function(c,i){
          return compVal(props["Lcl Translation"],c,restT[i]||0,t)});
        var rv=["X","Y","Z"].map(function(c,i){
          return compVal(props["Lcl Rotation"],c,restR[i]||0,t)});
        var sv=["X","Y","Z"].map(function(c,i){
          return compVal(props["Lcl Scaling"],c,restS[i]===undefined?1:restS[i],t)});
        var deg=Math.PI/180;
        var q=qMul(qEulerOrder(node._pre[0]*deg,node._pre[1]*deg,
            node._pre[2]*deg,node._order),
          qMul(qEulerOrder(rv[0]*deg,rv[1]*deg,rv[2]*deg,node._order),
            qEulerOrder(node._post[0]*deg,node._post[1]*deg,
              node._post[2]*deg,node._order)));
        var local=convLocal(tv,q,sv);
        tArr.push(local.t[0],local.t[1],local.t[2]);
        qArr.push(local.q[0],local.q[1],local.q[2],local.q[3]);
        sArr.push(local.s[0],local.s[1],local.s[2]);
      }
      tracks[nodeIdx]={
        translation:{times:timesArr,values:tArr,interp:"LINEAR"},
        rotation:{times:timesArr,values:qArr,interp:"LINEAR"},
        scale:{times:timesArr,values:sArr,interp:"LINEAR"}};
    });
    animations.push({name:fbxName(stack.props[1])||"Animation",
      duration:maxTime,tracks:tracks});
  });
  var model={name:name.replace(/\.fbx$/i,""),format:"FBX",
    byteLength:buf.byteLength,nodes:nodes,
    positions:new Float32Array(pos),
    normals:new Float32Array(nor),uvs:new Float32Array(uv),
    indices:new Uint32Array(idx),joints:jnt,weights:wgt,
    jointNodes:jointNodes,ibm:ibm,hasSkin:hasSkin,
    meshNodeIndex:meshNodeIndex,
    meshName:meshNodeIndex>=0?nodes[meshNodeIndex].name:"Mesh",
    animations:animations,texture:texture,baseColor:baseColor,
    alphaMode:"OPAQUE",doubleSided:true,uvOrigin:"bottom",
    materialCount:objects.filter(function(o){return o.name==="Material"}).length,
    textureCount:objects.filter(function(o){return o.name==="Texture"}).length,
    imageCount:objects.filter(function(o){return o.name==="Video"}).length,
    srcGLB:null,warnings:[],fbxVersion:parsed.version};
  nodes.forEach(function(n){delete n._props;delete n._pre;delete n._post;
    delete n._geoT;delete n._geoR;delete n._geoS;delete n._order});
  return finishModel(model)}
/* ---- FBX binary export (7.4, cm, Y-up) ---- */
function fbxNode(name,props,children){
  return {name:name,props:props||[],children:children||[]}}
function P(name,type,label,flags,values){
  return fbxNode("P",[S(name),S(type),S(label||""),S(flags||"")]
    .concat(values||[]))}
function S(v){return {t:"S",v:String(v)}}
function I(v){return {t:"I",v:v|0}}
function L(v){return {t:"L",v:Math.round(v)}}
function D(v){return {t:"D",v:+v}}
function F(v){return {t:"F",v:+v}}
function R(bytes){return {t:"R",v:bytes}}
function ARR(type,values){return {t:type,v:values}}
function props70(list){return fbxNode("Properties70",[],list)}
function exportFBX(model,poseFn,dur,fps,clipName,version){
  fps=fps||30;version=version===7300?7300:7400;
  var sampled=sampleTracks(model,poseFn,dur,fps);
  var nextId=1000000;
  function alloc(){return nextId+=137}
  var geoId=alloc(),matId=alloc(),skinId=model.hasSkin?alloc():0;
  var texId=model.texture?alloc():0,vidId=model.texture?alloc():0;
  var poseId=alloc(),stackId=alloc(),layerId=alloc();
  var modelIds=model.nodes.map(function(){return alloc()});
  var attrIds=model.nodes.map(function(){return alloc()});
  var clusterIds=model.jointNodes.map(function(){return alloc()});
  var jointSet={};
  model.jointNodes.forEach(function(n){jointSet[n]=1});
  var connections=[];
  function connOO(child,parent){connections.push(
    fbxNode("C",[S("OO"),L(child),L(parent)]))}
  function connOP(child,parent,prop){connections.push(
    fbxNode("C",[S("OP"),L(child),L(parent),S(prop)]))}
  var objects=[];
  /* geometry */
  var verts=new Float64Array(model.vertexCount*3);
  for(var i=0;i<model.vertexCount*3;i++)verts[i]=model.positions[i]*100;
  var poly=new Int32Array(model.indices.length);
  for(var t=0;t<model.indices.length;t+=3){
    poly[t]=model.indices[t];poly[t+1]=model.indices[t+1];
    poly[t+2]=model.indices[t+2]^-1;}
  var cornerNormals=new Float64Array(model.normals.length);
  for(var c=0;c<model.normals.length;c++)cornerNormals[c]=model.normals[c];
  var uvOut=new Float64Array(model.uvs.length);
  for(var u=0;u<model.vertexCount;u++){
    uvOut[u*2]=model.uvs[u*2];
    uvOut[u*2+1]=model.uvOrigin==="top"?1-model.uvs[u*2+1]:model.uvs[u*2+1];}
  objects.push(fbxNode("Geometry",
    [L(geoId),S("Geometry::"+(model.meshName||"Mesh")),S("Mesh")],[
    props70([P("Color","ColorRGB","Color","",[D(0.8),D(0.8),D(0.8)])]),
    fbxNode("Vertices",[ARR("d",verts)]),
    fbxNode("PolygonVertexIndex",[ARR("i",poly)]),
    fbxNode("GeometryVersion",[I(124)]),
    fbxNode("LayerElementNormal",[I(0)],[
      fbxNode("Version",[I(101)]),
      fbxNode("Name",[S("")]),
      fbxNode("MappingInformationType",[S("ByVertice")]),
      fbxNode("ReferenceInformationType",[S("Direct")]),
      fbxNode("Normals",[ARR("d",cornerNormals)])]),
    fbxNode("LayerElementUV",[I(0)],[
      fbxNode("Version",[I(101)]),
      fbxNode("Name",[S("UVSet")]),
      fbxNode("MappingInformationType",[S("ByVertice")]),
      fbxNode("ReferenceInformationType",[S("Direct")]),
      fbxNode("UV",[ARR("d",uvOut)])]),
    fbxNode("LayerElementMaterial",[I(0)],[
      fbxNode("Version",[I(101)]),
      fbxNode("Name",[S("")]),
      fbxNode("MappingInformationType",[S("AllSame")]),
      fbxNode("ReferenceInformationType",[S("IndexToDirect")]),
      fbxNode("Materials",[ARR("i",new Int32Array([0]))])]),
    fbxNode("Layer",[I(0)],[
      fbxNode("Version",[I(100)]),
      fbxNode("LayerElement",[],[
        fbxNode("Type",[S("LayerElementNormal")]),
        fbxNode("TypedIndex",[I(0)])]),
      fbxNode("LayerElement",[],[
        fbxNode("Type",[S("LayerElementMaterial")]),
        fbxNode("TypedIndex",[I(0)])]),
      fbxNode("LayerElement",[],[
        fbxNode("Type",[S("LayerElementUV")]),
        fbxNode("TypedIndex",[I(0)])])])
  ]));
  /* material + texture */
  var bc=model.baseColor||[1,1,1,1];
  objects.push(fbxNode("Material",
    [L(matId),S("Material::Material_0"),S("")],[
    fbxNode("Version",[I(102)]),
    fbxNode("ShadingModel",[S("phong")]),
    fbxNode("MultiLayer",[I(0)]),
    props70([
      P("ShadingModel","KString","","",[S("phong")]),
      P("MultiLayer","bool","","",[I(0)]),
      P("DiffuseColor","Color","","A",[D(bc[0]),D(bc[1]),D(bc[2])]),
      P("DiffuseFactor","double","Number","A",[D(1)]),
      P("AmbientColor","Color","","A",[D(0.2),D(0.2),D(0.2)]),
      P("SpecularColor","Color","","A",[D(0.2),D(0.2),D(0.2)]),
      P("ShininessExponent","double","Number","A",[D(20)]),
      P("Opacity","double","Number","A",[D(bc[3]===undefined?1:bc[3])])
    ])]));
  var texFileName="";
  if(model.texture&&model.texture.bytes&&model.texture.bytes.length){
    texFileName="texture."+
      (model.texture.mime==="image/jpeg"?"jpg":"png");
    objects.push(fbxNode("Video",
      [L(vidId),S("Video::"+texFileName),S("Clip")],[
      fbxNode("Type",[S("Clip")]),
      props70([P("Path","KString","XRefUrl","",[S(texFileName)])]),
      fbxNode("UseMipMap",[I(0)]),
      fbxNode("Filename",[S(texFileName)]),
      fbxNode("RelativeFilename",[S(texFileName)]),
      fbxNode("Content",[R(model.texture.bytes)])]));
    objects.push(fbxNode("Texture",
      [L(texId),S("Texture::"+texFileName),S("")],[
      fbxNode("Type",[S("TextureVideoClip")]),
      fbxNode("Version",[I(202)]),
      fbxNode("TextureName",[S("Texture::"+texFileName)]),
      props70([
        P("CurrentTextureBlendMode","enum","","",[I(1)]),
        P("UVSet","KString","","",[S("UVSet")]),
        P("UseMaterial","bool","","",[I(1)])]),
      fbxNode("Media",[S("Video::"+texFileName)]),
      fbxNode("FileName",[S(texFileName)]),
      fbxNode("RelativeFilename",[S(texFileName)]),
      fbxNode("ModelUVTranslation",[D(0),D(0)]),
      fbxNode("ModelUVScaling",[D(1),D(1)]),
      fbxNode("Texture_Alpha_Source",[S("None")]),
      fbxNode("Cropping",[I(0),I(0),I(0),I(0)])]));
    connOO(vidId,texId);
    connOP(texId,matId,"DiffuseColor");
  }
  /* models */
  var meshNodeIdx=model.meshNodeIndex;
  model.nodes.forEach(function(n,i){
    var isJoint=!!jointSet[i];
    var type=i===meshNodeIdx?"Mesh":(isJoint?"LimbNode":"Null");
    var bakedStatic=!model.hasSkin&&i===meshNodeIdx;
    var eul=qToEulerXYZ(bakedStatic?[0,0,0,1]:n.q),deg=180/Math.PI;
    var plist=[
      P("InheritType","enum","","",[I(1)]),
      P("ScalingMax","Vector3D","Vector","",[D(0),D(0),D(0)]),
      P("DefaultAttributeIndex","int","Integer","",[I(0)]),
      P("Lcl Translation","Lcl Translation","","A",
        bakedStatic?[D(0),D(0),D(0)]:
        [D(n.t[0]*100),D(n.t[1]*100),D(n.t[2]*100)]),
      P("Lcl Rotation","Lcl Rotation","","A",
        [D(eul[0]*deg),D(eul[1]*deg),D(eul[2]*deg)]),
      P("Lcl Scaling","Lcl Scaling","","A",
        bakedStatic?[D(1),D(1),D(1)]:
        [D(n.s[0]),D(n.s[1]),D(n.s[2])]),
      P("Visibility","Visibility","","A",[D(1)])];
    objects.push(fbxNode("Model",
      [L(modelIds[i]),S("Model::"+n.name),S(type)],[props70(plist)]));
    if(isJoint){
      objects.push(fbxNode("NodeAttribute",
        [L(attrIds[i]),S("NodeAttribute::"),S("LimbNode")],[
        props70([P("Size","double","Number","",[D(10)])]),
        fbxNode("TypeFlags",[S("Skeleton")])]));
      connOO(attrIds[i],modelIds[i]);
    }
    var p=n.parent;
    connOO(modelIds[i],(p!==undefined&&p>=0)?modelIds[p]:0);
  });
  if(meshNodeIdx<0){
    var extraId=alloc();
    objects.push(fbxNode("Model",
      [L(extraId),S("Model::"+(model.meshName||"Mesh")),S("Mesh")],[
      props70([
        P("Lcl Translation","Lcl Translation","","A",[D(0),D(0),D(0)]),
        P("Lcl Rotation","Lcl Rotation","","A",[D(0),D(0),D(0)]),
        P("Lcl Scaling","Lcl Scaling","","A",[D(1),D(1),D(1)])])]));
    connOO(extraId,0);
    meshNodeIdx=-2;model._fbxMeshId=extraId;
  }
  var meshModelId=meshNodeIdx>=0?modelIds[meshNodeIdx]:model._fbxMeshId;
  connOO(geoId,meshModelId);
  connOO(matId,meshModelId);
  /* bind pose */
  var poseNodes=[];
  var poseNodeIdx=model.jointNodes.slice();
  if(meshNodeIdx>=0&&poseNodeIdx.indexOf(meshNodeIdx)<0)
    poseNodeIdx.push(meshNodeIdx);
  poseNodeIdx.forEach(function(ni){
    var m=mScaleTrans(model.restWorld[ni],100);
    poseNodes.push(fbxNode("PoseNode",[],[
      fbxNode("Node",[L(modelIds[ni])]),
      fbxNode("Matrix",[ARR("d",new Float64Array(m))])]));
  });
  objects.push(fbxNode("Pose",
    [L(poseId),S("Pose::BindPose"),S("BindPose")],
    [fbxNode("Type",[S("BindPose")]),
     fbxNode("Version",[I(100)]),
     fbxNode("NbPoseNodes",[I(poseNodes.length)])].concat(poseNodes)));
  /* skin + clusters */
  if(model.hasSkin){
    objects.push(fbxNode("Deformer",
      [L(skinId),S("Deformer::Skin"),S("Skin")],[
      props70([
        P("Link_DeformAcuracy","double","Number","",[D(50)]),
        P("SkinningType","enum","","",[I(0)])])]));
    connOO(skinId,geoId);
    var meshWorldCm=meshNodeIdx>=0?
      mScaleTrans(model.restWorld[meshNodeIdx],100):mIdent();
    model.jointNodes.forEach(function(nodeIdx,j){
      var indexes=[],weights=[];
      for(var v=0;v<model.vertexCount;v++){
        for(var k=0;k<4;k++){
          if(model.joints[v*4+k]===j&&model.weights[v*4+k]>0.0001){
            indexes.push(v);weights.push(model.weights[v*4+k]);}}}
      var link=mScaleTrans(model.restWorld[nodeIdx],100);
      objects.push(fbxNode("Deformer",
        [L(clusterIds[j]),
         S("SubDeformer::"+model.nodes[nodeIdx].name),S("Cluster")],[
        props70([
          P("Mode","enum","","",[I(0)]),
          P("UserData","KString","","",[S("")])]),
        fbxNode("Indexes",[ARR("i",new Int32Array(indexes))]),
        fbxNode("Weights",[ARR("d",new Float64Array(weights))]),
        fbxNode("Transform",
          [ARR("d",new Float64Array(meshWorldCm))]),
        fbxNode("TransformLink",
          [ARR("d",new Float64Array(link))])]));
      connOO(clusterIds[j],skinId);
      connOO(modelIds[nodeIdx],clusterIds[j]);
    });
  }
  /* animation */
  var durTicks=Math.round(dur*46186158000);
  objects.push(fbxNode("AnimationStack",
    [L(stackId),S("AnimStack::"+clipName),S("")],[
    props70([
      P("LocalStart","KTime","Time","",[L(0)]),
      P("LocalStop","KTime","Time","",[L(durTicks)]),
      P("ReferenceStart","KTime","Time","",[L(0)]),
      P("ReferenceStop","KTime","Time","",[L(durTicks)])])]));
  objects.push(fbxNode("AnimationLayer",
    [L(layerId),S("AnimLayer::BaseLayer"),S("")],[
    props70([P("Weight","Number","","A",[D(100)])])]));
  connOO(layerId,stackId);
  var curveNodeCount=0,curveCount=0;
  var keyTimes=new Float64Array(sampled.times.map(function(t){
    return Math.round(t*46186158000)}));
  function addCurveNode(nodeIdx,propName,compValues,defaults){
    var cnId=alloc();curveNodeCount++;
    var plist=["X","Y","Z"].map(function(c,i){
      return P("d|"+c,"Number","","A",[D(defaults[i])])});
    objects.push(fbxNode("AnimationCurveNode",
      [L(cnId),S("AnimCurveNode::"+propName),S("")],[props70(plist)]));
    connOO(cnId,layerId);
    connOP(cnId,modelIds[nodeIdx],propName);
    ["X","Y","Z"].forEach(function(c,ci){
      var curveId=alloc();curveCount++;
      var vals=new Float32Array(compValues.map(function(v){return v[ci]}));
      var flags=new Int32Array(sampled.frames).fill(4);
      objects.push(fbxNode("AnimationCurve",
        [L(curveId),S("AnimCurve::"),S("")],[
        fbxNode("Default",[D(defaults[ci])]),
        fbxNode("KeyVer",[I(4008)]),
        fbxNode("KeyTime",[ARR("l",keyTimes)]),
        fbxNode("KeyValueFloat",[ARR("f",vals)]),
        fbxNode("KeyAttrFlags",[ARR("i",flags)]),
        fbxNode("KeyAttrDataFloat",
          [ARR("f",new Float32Array([0,0,0,0]))]),
        fbxNode("KeyAttrRefCount",
          [ARR("i",new Int32Array([sampled.frames]))])]));
      connOP(curveId,cnId,"d|"+c);
    });
  }
  var deg2=180/Math.PI;
  sampled.tracks.forEach(function(tr){
    var eulers=tr.rotations.map(function(q){
      var e=qToEulerXYZ(q);
      return [e[0]*deg2,e[1]*deg2,e[2]*deg2]});
    /* unwrap euler continuity per component */
    for(var f=1;f<eulers.length;f++)for(var a=0;a<3;a++){
      while(eulers[f][a]-eulers[f-1][a]>180)eulers[f][a]-=360;
      while(eulers[f][a]-eulers[f-1][a]<-180)eulers[f][a]+=360;}
    addCurveNode(tr.node,"Lcl Rotation",eulers,eulers[0]);
    if(tr.moves){
      var trans=tr.translations.map(function(t){
        return [t[0]*100,t[1]*100,t[2]*100]});
      addCurveNode(tr.node,"Lcl Translation",trans,trans[0]);
    }
  });
  /* definitions */
  var limbCount=model.jointNodes.length;
  function defType(name,count){
    return fbxNode("ObjectType",[S(name)],[fbxNode("Count",[I(count)])])}
  var definitions=fbxNode("Definitions",[],[
    fbxNode("Version",[I(100)]),
    fbxNode("Count",[I(objects.length+1)]),
    defType("GlobalSettings",1),
    defType("Geometry",1),
    defType("Material",1),
    defType("Model",model.nodes.length+(meshNodeIdx===-2?1:0)),
    defType("NodeAttribute",limbCount),
    defType("Pose",1),
    defType("Deformer",model.hasSkin?1+limbCount:0),
    defType("Texture",model.texture?1:0),
    defType("Video",model.texture?1:0),
    defType("AnimationStack",1),
    defType("AnimationLayer",1),
    defType("AnimationCurveNode",curveNodeCount),
    defType("AnimationCurve",curveCount)
  ]);
  var now=new Date();
  var header=fbxNode("FBXHeaderExtension",[],[
    fbxNode("FBXHeaderVersion",[I(1003)]),
    fbxNode("FBXVersion",[I(version)]),
    fbxNode("EncryptionType",[I(0)]),
    fbxNode("CreationTimeStamp",[],[
      fbxNode("Version",[I(1000)]),
      fbxNode("Year",[I(now.getFullYear())]),
      fbxNode("Month",[I(now.getMonth()+1)]),
      fbxNode("Day",[I(now.getDate())]),
      fbxNode("Hour",[I(now.getHours())]),
      fbxNode("Minute",[I(now.getMinutes())]),
      fbxNode("Second",[I(now.getSeconds())]),
      fbxNode("Millisecond",[I(now.getMilliseconds())])]),
    fbxNode("Creator",[S("V2FUN Engine v2027")]),
    fbxNode("SceneInfo",
      [S("SceneInfo::GlobalInfo"),S("UserData")],[
      fbxNode("Type",[S("UserData")]),
      fbxNode("Version",[I(100)]),
      fbxNode("MetaData",[],[
        fbxNode("Version",[I(100)]),
        fbxNode("Title",[S(model.name||"")]),
        fbxNode("Subject",[S(clipName)]),
        fbxNode("Author",[S("V2FUN Engine v2027")]),
        fbxNode("Keywords",[S("rig animation mocap")]),
        fbxNode("Revision",[S("")]),
        fbxNode("Comment",[S("")])]),
      props70([
        P("DocumentUrl","KString","Url","",[S("")]),
        P("SrcDocumentUrl","KString","Url","",[S("")]),
        P("Original","Compound","","",[]),
        P("LastSaved","Compound","","",[])])])
  ]);
  var globalSettings=fbxNode("GlobalSettings",[],[
    fbxNode("Version",[I(1000)]),
    props70([
      P("UpAxis","int","Integer","",[I(1)]),
      P("UpAxisSign","int","Integer","",[I(1)]),
      P("FrontAxis","int","Integer","",[I(2)]),
      P("FrontAxisSign","int","Integer","",[I(1)]),
      P("CoordAxis","int","Integer","",[I(0)]),
      P("CoordAxisSign","int","Integer","",[I(1)]),
      P("OriginalUpAxis","int","Integer","",[I(1)]),
      P("OriginalUpAxisSign","int","Integer","",[I(1)]),
      P("UnitScaleFactor","double","Number","",[D(1)]),
      P("OriginalUnitScaleFactor","double","Number","",[D(1)]),
      P("AmbientColor","ColorRGB","Color","",[D(0),D(0),D(0)]),
      P("DefaultCamera","KString","","",[S("Producer Perspective")]),
      P("TimeMode","enum","","",[I(6)]),
      P("TimeProtocol","enum","","",[I(2)]),
      P("SnapOnFrameMode","enum","","",[I(0)]),
      P("TimeSpanStart","KTime","Time","",[L(0)]),
      P("TimeSpanStop","KTime","Time","",[L(durTicks)]),
      P("CustomFrameRate","double","Number","",[D(fps)])
    ])]);
  var docId=alloc();
  var documents=fbxNode("Documents",[],[
    fbxNode("Count",[I(1)]),
    fbxNode("Document",[L(docId),S("Scene"),S("Scene")],[
      props70([
        P("SourceObject","object","","",[]),
        P("ActiveAnimStackName","KString","","",[S(clipName)])]),
      fbxNode("RootNode",[L(0)])])]);
  var takes=fbxNode("Takes",[],[
    fbxNode("Current",[S(clipName)]),
    fbxNode("Take",[S(clipName)],[
      fbxNode("FileName",[S(clipName+".tak")]),
      fbxNode("LocalTime",[L(0),L(durTicks)]),
      fbxNode("ReferenceTime",[L(0),L(durTicks)])])]);
  var roots=[header,
    fbxNode("FileId",[R(new Uint8Array([
      0x28,0xb3,0x2a,0xeb,0xb6,0x24,0xcc,0xc2,
      0xbf,0xc8,0xb0,0x2a,0xa9,0x2b,0xfc,0xf1]))]),
    fbxNode("CreationTime",[S(now.toISOString())]),
    fbxNode("Creator",[S("V2FUN Engine v2027")]),
    globalSettings,documents,
    fbxNode("References",[]),
    definitions,
    fbxNode("Objects",[],objects),
    fbxNode("Connections",[],connections),
    takes];
  var bytes=writeFBXBinary(roots,version);
  return {bytes:bytes,channels:sampled.tracks.length,
    frames:sampled.frames,curves:curveCount,version:version}}
function fbxPropBytes(pr){
  var enc=new TextEncoder();
  switch(pr.t){
    case "S":return 1+4+enc.encode(pr.v).length;
    case "R":return 1+4+pr.v.length;
    case "I":return 5;
    case "L":return 9;
    case "D":return 9;
    case "F":return 5;
    case "f":case "i":return 1+12+pr.v.length*4;
    case "d":case "l":return 1+12+pr.v.length*8;
    default:throw new Error("FBX prop type "+pr.t)}}
function fbxNodeSize(node){
  var enc=new TextEncoder();
  var size=13+enc.encode(node.name).length;
  node.props.forEach(function(pr){size+=fbxPropBytes(pr)});
  if(node.children.length){
    node.children.forEach(function(c){size+=fbxNodeSize(c)});
    size+=13;}
  return size}
function writeFBXBinary(roots,version){
  var enc=new TextEncoder();
  var headerText="Kaydara FBX Binary  \x00\x1a\x00";
  var total=27;
  roots.forEach(function(r){total+=fbxNodeSize(r)});
  total+=13; /* top sentinel */
  var footerLen=16+4+120+16;
  var out=new Uint8Array(total+footerLen);
  var dv=new DataView(out.buffer);
  out.set(enc.encode(headerText),0);
  dv.setUint32(23,version,true);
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
    else if(pr.t==="L"){dv.setBigInt64(off,BigInt(pr.v),true);off+=8}
    else if(pr.t==="D"){dv.setFloat64(off,pr.v,true);off+=8}
    else if(pr.t==="F"){dv.setFloat32(off,pr.v,true);off+=4}
    else{
      var arr=pr.v;
      var itemSize=(pr.t==="d"||pr.t==="l")?8:4;
      dv.setUint32(off,arr.length,true);
      dv.setUint32(off+4,0,true);
      dv.setUint32(off+8,arr.length*itemSize,true);
      off+=12;
      for(var i=0;i<arr.length;i++){
        if(pr.t==="f")dv.setFloat32(off,arr[i],true);
        else if(pr.t==="d")dv.setFloat64(off,arr[i],true);
        else if(pr.t==="i")dv.setInt32(off,arr[i],true);
        else if(pr.t==="l")
          dv.setBigInt64(off,BigInt(Math.round(arr[i])),true);
        off+=itemSize;}
    }
  }
  function writeNode(node){
    var start=off,size=fbxNodeSize(node);
    var nameBytes=enc.encode(node.name);
    var propLen=0;
    node.props.forEach(function(pr){propLen+=fbxPropBytes(pr)});
    dv.setUint32(off,start+size,true);
    dv.setUint32(off+4,node.props.length,true);
    dv.setUint32(off+8,propLen,true);
    out[off+12]=nameBytes.length;
    off+=13;
    out.set(nameBytes,off);off+=nameBytes.length;
    node.props.forEach(writeProp);
    node.children.forEach(writeNode);
    if(node.children.length)off+=13; /* sentinel zeros */
  }
  roots.forEach(writeNode);
  off+=13;
  var magic1=[0xfa,0xbc,0xab,0x09,0xd0,0xc8,0xd4,0x66,
              0xb1,0x76,0xfb,0x83,0x1c,0xf7,0x26,0x7e];
  var magic2=[0xf8,0x5a,0x8c,0x6a,0xde,0xf5,0xd9,0x7e,
              0xec,0xe9,0x0c,0xe3,0x75,0x8f,0x29,0x0b];
  out.set(magic1,off);off+=16;
  dv.setUint32(off,version,true);off+=4;
  off+=120;
  out.set(magic2,off);off+=16;
  return out.subarray(0,off)}
return {
  parseGLB:parseGLB,parseGLTFText:parseGLTFText,parseFBX:parseFBX,
  computePose:computePose,poseFromAnimation:poseFromAnimation,
  legAlign:legAlign,armAlign:armAlign,legClearance:legClearance,
  skinPositions:skinPositions,sampleTracks:sampleTracks,
  analyzeClip:analyzeClip,exportGLB:exportGLB,exportFBX:exportFBX,
  mapBones:mapBones,normName:normName,CORE:CORE,
  _math:{qEulerXYZ:qEulerXYZ,qToEulerXYZ:qToEulerXYZ,qMul:qMul,
    mMul:mMul,mInvert:mInvert,mCompose:mCompose,mDecompose:mDecompose,
    qFromMat:qFromMat}
};
})();
