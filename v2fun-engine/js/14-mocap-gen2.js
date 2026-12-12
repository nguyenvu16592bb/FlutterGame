
/* ===== Animation MoCap thế hệ mới (mở rộng v12) =====
   Chạy thật trong trình duyệt: đồng bộ/triangulation 2 góc, foot-lock,
   floor contact, đo slide/jitter/xuyên thân, Animation Lab, thư viện
   motion, phân loại/tìm/ghép clip, manifest + nạp kết quả HQ JSON.
   Mô phỏng/procedural: quan sát 2 camera + kênh tay/mặt suy từ mẫu
   144f, 12 clip CMU mẫu dựng sẵn. Cần GPU ngoài: GVHMR/WiLoR/DINOv2/
   SMPL-X HQ — trang chỉ xuất manifest và nạp kết quả JSON. */
(function(){
"use strict";
var UI=window.__convert;
if(!UI||!UI.registerFeature)return;
var $=function(id){return document.getElementById(id)};
var esc=UI.esc,fmt=UI.fmt;
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function lerp(a,b,t){return a+(b-a)*t}
function tick(){return new Promise(function(r){setTimeout(r,10)})}
function f1(v){return (Math.round(v*10)/10).toFixed(1)}
function f2(v){return (Math.round(v*100)/100).toFixed(2)}
function okRow(label,ok,detail){return {ok:!!ok,label:label,detail:detail}}
function infoRow(label,detail){return {ok:null,label:label,detail:detail}}
function tableHTML(rows){
  return "<table class=\"ws-table\">"+rows.map(function(r){
    return "<tr><td>"+esc(r[0])+"</td><td>"+r[1]+"</td></tr>"}).join("")+"</table>"}
function downloadText(name,text){
  var a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([text],{type:"application/json"}));
  a.download=name;document.body.appendChild(a);a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},500)}
async function chunk(ctx,total,fn){
  for(var i=0;i<total;i++){
    if(ctx&&ctx.cancelled())throw {cancelled:true};
    fn(i);
    if(i%20===19){if(ctx)ctx.progress((i+1)/total);await tick()}
  }
  if(ctx)ctx.progress(1);
}
function model(){return window.__v2model?window.__v2model.get():null}
function sampleTrack(){
  return window.__mocap&&window.__mocap.sampleMartialTrack?
    window.__mocap.sampleMartialTrack():null}
function qa(track){
  return window.__v2lab&&window.__v2lab.qaMetrics?
    window.__v2lab.qaMetrics(track):null}
async function waitModel(ctx){
  for(var i=0;i<40&&!model();i++){
    if(ctx&&ctx.cancelled())throw {cancelled:true};
    if(ctx)ctx.progress(i/40,"Chờ Boss1 v1 nạp");
    await new Promise(function(r){setTimeout(r,125)});
  }
  return model();
}
function bossRows(){
  var m=model(),tr=sampleTrack();
  if(!m)return [["Boss1 v1","chưa nạp xong — số đo clip vẫn chạy trên mẫu 144f"],
    ["Mẫu võ thuật",tr?tr.frames.length+" frame · "+tr.fps+" fps · "+f1(tr.dur)+" s":"—"]];
  return [["Model đang nạp",esc(m.name)+" · "+esc(m.format)],
    ["Khớp / tris / đỉnh",fmt(m.jointCount)+" khớp · "+fmt(m.triCount)+" tris · "+fmt(m.vertexCount)+" đỉnh"],
    ["Map Mixamo lõi",(m.mappedCount||0)+"/21 · xương ngón tay "+fmt(m.fingerCount||0)],
    ["Mẫu võ thuật",tr?tr.frames.length+" frame · "+tr.fps+" fps · "+f1(tr.dur)+" s (mô phỏng video 6,04 s của bạn)":"—"]];
}
function renderBoss(){
  var el=$("mcBossInfo");if(el)el.innerHTML=tableHTML(bossRows());
}

/* ---------- FK procedural + đo contact/slide/root ---------- */
var KEYS=["legL","legR","kneeL","kneeR","armL","armR","elbL","elbR",
  "wristL","wristR","ankleL","ankleR","lean","twist","headPitch","headYaw",
  "armOut","armOutL","armOutR","legOutL","legOutR","bob","swayX","rootY","rootZ","crouch","rootYaw"];
function baseParams(){
  return {legL:0,legR:0,kneeL:.1,kneeR:.1,armL:0,armR:0,elbL:.35,elbR:.35,
    wristL:0,wristR:0,ankleL:0,ankleR:0,lean:.05,bob:0,swayX:0,rootY:0,
    rootZ:0,armOut:.22,armOutL:.22,armOutR:.22,legOutL:0,legOutR:0,
    twist:0,headPitch:0,headYaw:0,crouch:0,rootYaw:0};
}
function cloneTrack(tr){
  return {frames:tr.frames.map(function(p){
      var o=baseParams();KEYS.forEach(function(k){
        if(p[k]!==undefined)o[k]=p[k]});return o}),
    fps:tr.fps||24,dur:tr.dur||tr.frames.length/(tr.fps||24)};
}
/* FK tỉ lệ người ~1,75 m: đùi 0,45 · cẳng 0,44 · tay trên 0,31 · cẳng tay 0,29.
   rootZ/swayX tính vào vị trí thế giới để đo slide/root thật. */
function joints(p){
  var pelvisY=.92+(p.bob||0)+(p.rootY||0)-(p.crouch||0)*.25;
  var J={pelvis:[p.swayX||0,pelvisY,p.rootZ||0]};
  var chestY=pelvisY+.42;
  J.chest=[(p.swayX||0)+Math.sin(p.twist||0)*.05,chestY,
    (p.rootZ||0)+Math.sin(p.lean||0)*.42];
  J.neck=[J.chest[0],chestY+.17,J.chest[2]+Math.sin(p.lean||0)*.14];
  J.head=[J.neck[0],J.neck[1]+.17,
    J.neck[2]+Math.sin((p.lean||0)+(p.headPitch||0))*.1];
  function arm(side,swing,elb,out){
    var sh=[J.chest[0]+side*.235,chestY+.13,J.chest[2]-side*Math.sin(p.twist||0)*.2];
    var d=[side*Math.sin(out),-Math.cos(out)*Math.cos(swing),
      Math.cos(out)*Math.sin(swing)];
    var el=[sh[0]+d[0]*.31,sh[1]+d[1]*.31,sh[2]+d[2]*.31];
    var s2=swing+elb;
    var d2=[side*Math.sin(out)*.7,-Math.cos(out)*Math.cos(s2),
      Math.cos(out)*Math.sin(s2)];
    var wr=[el[0]+d2[0]*.29,el[1]+d2[1]*.29,el[2]+d2[2]*.29];
    return [sh,el,wr];
  }
  function leg(side,swing,knee,out){
    var hip=[J.pelvis[0]+side*.11,pelvisY-.03,p.rootZ||0];
    var kn=[hip[0]+side*Math.sin(out)*.45,
      hip[1]-Math.cos(swing)*Math.cos(out)*.45,
      hip[2]+Math.sin(swing)*.45];
    var sa=swing-knee;
    var an=[kn[0]+side*Math.sin(out)*.44*.7,
      kn[1]-Math.cos(sa)*Math.cos(out)*.44,
      kn[2]+Math.sin(sa)*.44];
    return [hip,kn,an];
  }
  var aL=arm(1,p.armL||0,p.elbL||0,p.armOutL===undefined?.22:p.armOutL);
  var aR=arm(-1,p.armR||0,p.elbR||0,p.armOutR===undefined?.22:p.armOutR);
  J.shoulderL=aL[0];J.elbowL=aL[1];J.wristL=aL[2];
  J.shoulderR=aR[0];J.elbowR=aR[1];J.wristR=aR[2];
  var lL=leg(1,p.legL||0,p.kneeL||0,p.legOutL||0);
  var lR=leg(-1,p.legR||0,p.kneeR||0,p.legOutR||0);
  J.hipL=lL[0];J.kneeL=lL[1];J.ankleL=lL[2];
  J.hipR=lR[0];J.kneeR=lR[1];J.ankleR=lR[2];
  if(p.rootYaw){var cy=Math.cos(p.rootYaw),sy=Math.sin(p.rootYaw),
      px=J.pelvis[0],pz=J.pelvis[2];
    Object.keys(J).forEach(function(k){var q=J[k],
      dx=q[0]-px,dz=q[2]-pz;
      J[k]=[px+dx*cy+dz*sy,q[1],pz-dx*sy+dz*cy]});}
  return J;
}
function contactOf(p,J){
  /* cao độ cổ chân đã gồm rootY/bob nên không cổng thêm theo rootY:
     qaFix nâng root chống xuyên sàn, cổng rootY sẽ xóa sạch contact */
  return {L:J.ankleL[1]<.055,R:J.ankleR[1]<.055};
}
function trackMetrics(tr){
  var fr=tr.frames,fps=tr.fps||24,n=fr.length;
  var contactL=0,contactR=0,both=0,none=0,pen=0,minAnkle=1e9;
  var slideSum=0,slideMax=0,slideN=0,rootPath=0;
  var prevJ=null,prevC=null;
  for(var i=0;i<n;i++){
    var J=joints(fr[i]),c=contactOf(fr[i],J);
    if(c.L)contactL++;if(c.R)contactR++;
    if(c.L&&c.R)both++;if(!c.L&&!c.R)none++;
    var aY=Math.min(J.ankleL[1],J.ankleR[1]);
    if(aY<minAnkle)minAnkle=aY;
    if(aY<-.02)pen++;
    if(prevJ){
      rootPath+=Math.hypot((fr[i].rootZ||0)-(fr[i-1].rootZ||0),
        (fr[i].swayX||0)-(fr[i-1].swayX||0));
      [["ankleL","L"],["ankleR","R"]].forEach(function(pair){
        if(c[pair[1]]&&prevC[pair[1]]){
          var sp=Math.hypot(J[pair[0]][0]-prevJ[pair[0]][0],
            J[pair[0]][2]-prevJ[pair[0]][2])*fps*100;
          slideSum+=sp;slideN++;
          if(sp>slideMax)slideMax=sp;
        }});
    }
    prevJ=J;prevC=c;
  }
  var dz=(fr[n-1].rootZ||0)-(fr[0].rootZ||0);
  var dx=(fr[n-1].swayX||0)-(fr[0].swayX||0);
  var net=Math.hypot(dx,dz),dur=tr.dur||n/fps;
  return {frames:n,fps:fps,dur:dur,
    contactL:contactL/n*100,contactR:contactR/n*100,
    both:both/n*100,none:none/n*100,penFrames:pen,
    minAnkleCm:minAnkle*100,
    slideMean:slideN?slideSum/slideN:0,slideMax:slideMax,slideN:slideN,
    rootPath:rootPath,rootNet:net,rootSpeed:dur?net/dur:0,
    rootDirDeg:net<.05?0:Math.atan2(dx,dz)*180/Math.PI};
}
/* Foot-lock: khi chân chạm đất, dịch root ngược chuyển động cổ chân
   để cổ chân đứng yên trong thế giới; không chạm đất thì giữ root gốc. */
function footLock(tr){
  var out=cloneTrack(tr),fr=out.frames;
  var rel=fr.map(function(p){
    var q={};KEYS.forEach(function(k){q[k]=p[k]});
    q.rootZ=0;q.swayX=0;return joints(q)});
  var contacts=fr.map(function(p,i){return contactOf(p,rel[i])});
  for(var i=1;i<fr.length;i++){
    var planted=[];
    if(contacts[i].L&&contacts[i-1].L)planted.push("ankleL");
    if(contacts[i].R&&contacts[i-1].R)planted.push("ankleR");
    if(planted.length){
      var dx=0,dz=0;
      planted.forEach(function(k){
        dx+=rel[i][k][0]-rel[i-1][k][0];
        dz+=rel[i][k][2]-rel[i-1][k][2]});
      fr[i].swayX=fr[i-1].swayX-dx/planted.length;
      fr[i].rootZ=fr[i-1].rootZ-dz/planted.length;
    }else{
      fr[i].swayX=fr[i-1].swayX+(tr.frames[i].swayX-tr.frames[i-1].swayX);
      fr[i].rootZ=fr[i-1].rootZ+(tr.frames[i].rootZ-tr.frames[i-1].rootZ);
    }
  }
  return out;
}
/* Floor lock: nâng root nơi cổ chân chìm dưới sàn (làm mượt 5 frame). */
function floorLock(tr){
  var out=cloneTrack(tr),fr=out.frames,n=fr.length;
  var lift=new Array(n).fill(0);
  for(var i=0;i<n;i++){
    var J=joints(fr[i]);
    var aY=Math.min(J.ankleL[1],J.ankleR[1]);
    if(aY<0&&(fr[i].rootY||0)<.06)lift[i]=clamp(-aY,0,.14);
  }
  for(var f=0;f<n;f++){
    var s=0,w=0;
    for(var o=-2;o<=2;o++){
      var idx=clamp(f+o,0,n-1),ww=3-Math.abs(o);
      s+=lift[idx]*ww;w+=ww;
    }
    fr[f].rootY=(fr[f].rootY||0)+s/w;
  }
  return out;
}
/* Loop auto-close: blend 0,4 s cuối về frame đầu (góc + bob/sway),
   giữ nguyên root travel để không giết root motion. */
function loopClose(tr){
  var out=cloneTrack(tr),fr=out.frames,n=fr.length;
  var blendN=Math.min(n-1,Math.round((out.fps||24)*.4));
  var keys=KEYS.filter(function(k){return k!=="rootZ"&&k!=="rootY"});
  for(var b=0;b<blendN;b++){
    var idx=n-blendN+b,u=(b+1)/blendN;
    keys.forEach(function(k){
      fr[idx][k]=lerp(fr[idx][k],fr[0][k],u*u)});
  }
  return out;
}
function cleanTrack(tr){
  var t=cloneTrack(tr);
  if(window.__v2lab&&window.__v2lab.qaFix)
    t=window.__v2lab.qaFix(t,"balanced","always");
  t=floorLock(footLock(t));
  t=loopClose(t);
  t.fps=tr.fps||24;t.dur=tr.dur;
  return t;
}
function rangeOf(fr,k){
  var mn=1e9,mx=-1e9;
  fr.forEach(function(p){var v=p[k]||0;
    if(v<mn)mn=v;if(v>mx)mx=v});
  return {min:mn,max:mx,range:mx-mn};
}

/* ---------- thư viện motion: 12 clip CMU mẫu procedural ---------- */
function pulse(t,c,w){var d=(t-c)/w;return Math.exp(-d*d)}
function genClip(kind){
  var fps=24,dur=4,n=fps*dur,frames=[];
  if(kind==="martial"){
    var s=sampleTrack();
    if(s)return {frames:cloneTrack(s).frames,fps:s.fps,dur:s.dur};
  }
  for(var i=0;i<n;i++){
    var t=i/fps,p=baseParams(),ph;
    if(kind==="walk"||kind==="sneak"||kind==="run"){
      var run=kind==="run",sneak=kind==="sneak";
      var freq=run?1.5:sneak?.62:.85;
      var amp=run?.95:sneak?.42:.55;
      var speed=run?3.2:sneak?.68:1.35;
      ph=2*Math.PI*freq*t;
      p.legL=amp*Math.sin(ph);p.legR=amp*Math.sin(ph+Math.PI);
      p.kneeL=(sneak?.72:.14)+(run?1.05:.55)*Math.max(0,Math.cos(ph));
      p.kneeR=(sneak?.72:.14)+(run?1.05:.55)*Math.max(0,-Math.cos(ph));
      p.armL=(run?.75:.42)*Math.sin(ph+Math.PI);
      p.armR=(run?.75:.42)*Math.sin(ph);
      p.elbL=p.elbR=run?.95:sneak?.6:.38;
      p.lean=run?.26:sneak?.38:.08;
      p.bob=(sneak?-.09:-.015)+(run?.035:.018)*Math.sin(2*ph);
      p.rootY=run?.07*Math.abs(Math.sin(ph)):0;
      p.rootZ=speed*t;
      p.swayX=(sneak?.22*t:0)+.03*Math.sin(ph);
      p.armOutL=p.armOutR=sneak?.34:.2;p.armOut=(p.armOutL+p.armOutR)/2;
      p.twist=.12*Math.sin(ph);
    }else if(kind==="kickFront"||kind==="kickHigh"){
      var high=kind==="kickHigh";
      p.legL=.24;p.legR=-.3;p.kneeL=.45;p.kneeR=.52;
      p.armL=.9;p.armR=.55;p.elbL=1.5;p.elbR=1.8;p.lean=.13;
      p.bob=-.04+.01*Math.sin(t*5);p.armOutL=p.armOutR=.32;p.armOut=.32;
      [1.0,2.6].forEach(function(c,idx){
        var k=pulse(t,c,.34);
        if((idx===0)!==high){
          p.legR+=k*(high?2.15:1.9);p.kneeR=p.kneeR*(1-k)+k*.1;
          p.ankleR+=k*.85;p.armR-=k*.65;
        }else{
          p.legL+=k*(high?2.15:1.9);p.kneeL=p.kneeL*(1-k)+k*.1;
          p.ankleL+=k*.85;p.armL-=k*.65;
        }
        p.lean+=k*.2;p.twist+=k*(high?.45:.25);
      });
    }else if(kind==="punch"||kind==="combo"){
      var combo=kind==="combo";
      p.legL=.26;p.legR=-.3;p.kneeL=.44;p.kneeR=.5;
      p.armL=.92;p.armR=.6;p.elbL=1.55;p.elbR=1.85;p.lean=.15;
      p.bob=-.04+.008*Math.sin(t*6);p.armOutL=p.armOutR=.3;p.armOut=.3;
      var hits=combo?[.7,1.25,1.8,2.5,3.1]:[1.1,2.7];
      hits.forEach(function(c,idx){
        var u=pulse(t,c,.24);
        if(idx%2===0){
          p.armR+=u*1.3;p.elbR*=(1-u*.93);p.twist+=u*.38;
        }else{
          p.armL+=u*1.3;p.elbL*=(1-u*.93);p.twist-=u*.38;
        }
        p.lean+=u*.14;
      });
    }else if(kind==="jump"||kind==="jumpTurn"){
      p.legL=.2;p.legR=-.22;p.kneeL=.5;p.kneeR=.55;
      p.armL=.5;p.armR=.5;p.elbL=1.2;p.elbR=1.2;p.lean=.12;
      p.bob=-.05;p.armOutL=p.armOutR=.3;p.armOut=.3;
      [1.2,2.9].forEach(function(c){
        var crouch=pulse(t,c-.45,.28),j=pulse(t,c,.4);
        p.kneeL+=crouch*.7+j*1.15;p.kneeR+=crouch*.7+j*.95;
        p.legL+=j*.65;p.legR+=j*.5;p.rootY+=j*.38;
        p.armL+=j*1.25;p.armR+=j*1.1;p.elbL-=j*.8;p.elbR-=j*.8;
        p.ankleL+=j*.6;p.ankleR+=j*.6;
        if(kind==="jumpTurn")p.twist+=j*1.4*Math.sin((t-c)*4);
      });
    }else if(kind==="fallFront"||kind==="fallRoll"){
      var u=clamp((t-.8)/1.4,0,1),e=u*u*(3-2*u);
      p.legL=.18;p.legR=-.2;p.kneeL=.4+e*.9;p.kneeR=.45+e*.8;
      p.armL=.5+e*1.5;p.armR=.5+e*1.4;
      p.elbL=1.1-e*.8;p.elbR=1.1-e*.8;
      p.lean=.1+e*(kind==="fallRoll"?1.15:.95);
      p.bob=-.03-e*.34;p.rootY=-e*.08;
      p.rootZ=e*(kind==="fallRoll"?1.3:.45);
      p.twist=kind==="fallRoll"?e*1.2:0;
      p.crouch=e*.7;p.armOutL=p.armOutR=.42;p.armOut=.42;
      if(t>3.1){var r=clamp((t-3.1)/.8,0,1);
        p.lean=lerp(p.lean,.35,r);p.bob=lerp(p.bob,-.16,r);
        p.crouch=lerp(p.crouch,.3,r)}
    }
    frames.push(p);
  }
  return {frames:frames,fps:fps,dur:dur};
}
var LIB_DEFS=[
  {id:"walk",name:"Đi bộ CMU mẫu",cat:"đi"},
  {id:"sneak",name:"Đi lén chéo CMU mẫu",cat:"đi"},
  {id:"run",name:"Chạy CMU mẫu",cat:"chạy"},
  {id:"kickFront",name:"Đá trước CMU mẫu",cat:"đá"},
  {id:"kickHigh",name:"Đá cao CMU mẫu",cat:"đá"},
  {id:"punch",name:"Đấm thẳng CMU mẫu",cat:"đấm"},
  {id:"combo",name:"Combo đấm CMU mẫu",cat:"đấm"},
  {id:"jump",name:"Nhảy cao CMU mẫu",cat:"nhảy"},
  {id:"jumpTurn",name:"Nhảy xoay CMU mẫu",cat:"nhảy"},
  {id:"fallFront",name:"Ngã trước CMU mẫu",cat:"ngã"},
  {id:"fallRoll",name:"Ngã lăn CMU mẫu",cat:"ngã"},
  {id:"martial",name:"Múa võ 6s/144f (mẫu của bạn)",cat:"múa võ"}
];
var libClips=null,importedClips=[];
function clipFeatures(tr){
  var fr=tr.frames,m=trackMetrics(tr),q=qa(tr);
  var legMax=Math.max(rangeOf(fr,"legL").max,rangeOf(fr,"legR").max);
  var armMax=Math.max(rangeOf(fr,"armL").max,rangeOf(fr,"armR").max);
  return {speed:m.rootSpeed,dirDeg:m.rootDirDeg,net:m.rootNet,
    legMax:legMax,armMax:armMax,
    rootYMax:rangeOf(fr,"rootY").max,rootYMin:rangeOf(fr,"rootY").min,
    leanMax:rangeOf(fr,"lean").max,bobMin:rangeOf(fr,"bob").min,
    contact:Math.min(100,m.contactL+m.contactR-m.both),
    slide:m.slideMean,pen:m.penFrames,
    seam:q?q.seamDeg:0,jitter:q?q.jitterDeg:0,
    armClip:q?q.armClipPct:0,score:q?q.score:0};
}
function classify(f,dur){
  if(f.leanMax>.72&&f.bobMin<-.18)return "ngã";
  if(f.legMax>1.5&&f.armMax>1.35&&dur>=5)return "múa võ";
  if(f.rootYMax>.22)return "nhảy";
  if(f.legMax>1.5)return "đá";
  if(f.armMax>1.25)return "đấm";
  if(f.speed>2.2)return "chạy";
  if(f.speed>.15)return "đi";
  return "đi";
}
function dirLabel(f){
  if(f.speed<.15||f.net<.05)return "taicho";
  return Math.abs(f.dirDeg)<=32?"tien":"cheo";
}
function buildLibrary(){
  if(libClips)return libClips;
  libClips=LIB_DEFS.map(function(d){
    var tr=genClip(d.id),f=clipFeatures(tr);
    return {id:d.id,name:d.name,cat:d.cat,source:"CMU mẫu procedural",
      track:tr,features:f,classified:classify(f,tr.dur),
      dir:dirLabel(f)};
  });
  return libClips;
}
function allClips(){return buildLibrary().concat(importedClips)}
function crossfade(a,b,fadeSec){
  var fps=a.fps||24;
  var fadeN=Math.max(2,Math.round(fadeSec*fps));
  var aN=a.frames.length,bN=b.frames.length;
  var total=aN+bN-fadeN,frames=[];
  var zA=a.frames[aN-1].rootZ||0,xA=a.frames[aN-1].swayX||0;
  for(var i=0;i<total;i++){
    var p=baseParams();
    if(i<aN-fadeN){
      KEYS.forEach(function(k){p[k]=a.frames[i][k]||0});
    }else if(i<aN){
      var u=(i-(aN-fadeN)+1)/(fadeN+1),w=u*u*(3-2*u);
      var pa=a.frames[i],pb=b.frames[i-(aN-fadeN)];
      KEYS.forEach(function(k){
        var bv=pb[k]||0;
        if(k==="rootZ")bv=zA+(bv-(b.frames[0].rootZ||0));
        if(k==="swayX")bv=xA+(bv-(b.frames[0].swayX||0));
        p[k]=lerp(pa[k]||0,bv,w)});
    }else{
      var pb2=b.frames[i-aN+fadeN];
      KEYS.forEach(function(k){
        var bv=pb2[k]||0;
        if(k==="rootZ")bv=zA+(bv-(b.frames[0].rootZ||0));
        if(k==="swayX")bv=xA+(bv-(b.frames[0].swayX||0));
        p[k]=bv});
    }
    frames.push(p);
  }
  return {frames:frames,fps:fps,dur:total/fps};
}

/* ---------- 1 · multi-camera: đồng bộ + triangulation ---------- */
function seeded(seed){
  var a=seed>>>0;
  return function(){
    a|=0;a=a+0x6D2B79F5|0;
    var t=Math.imul(a^a>>>15,1|a);
    t=t+Math.imul(t^t>>>7,61|t)^t;
    return ((t^t>>>14)>>>0)/4294967296;
  };
}
var FUSION_JOINTS=["pelvis","chest","head","wristL","wristR",
  "ankleL","ankleR","kneeL","kneeR","elbowL","elbowR"];
async function fusionTest(ctx){
  var tr=sampleTrack(),fr=tr.frames,n=fr.length;
  var truth=fr.map(joints);
  var rnd=seeded(20271210),noise=.006; /* nhiễu landmark 6 mm */
  var injectedLag=3; /* camera bên chậm 3 frame, phải tự khôi phục */
  var front=[],side=[];
  await chunk(ctx,n,function(i){
    var f={},s={},src=truth[Math.max(0,i-injectedLag)];
    FUSION_JOINTS.forEach(function(k){
      f[k]=[truth[i][k][0]+(rnd()-.5)*2*noise,
            truth[i][k][1]+(rnd()-.5)*2*noise];
      s[k]=[src[k][2]+(rnd()-.5)*2*noise,
            src[k][1]+(rnd()-.5)*2*noise];
    });
    front.push(f);side.push(s);
  });
  /* tương quan chéo tín hiệu pelvis-y để tìm lệch đồng bộ */
  function corr(lag){
    var a=[],b=[];
    for(var i=8;i<n-8;i++){
      a.push(front[i].pelvis[1]);b.push(side[i+lag].pelvis[1])}
    var ma=a.reduce(function(x,y){return x+y},0)/a.length;
    var mb=b.reduce(function(x,y){return x+y},0)/b.length;
    var num=0,da=0,db=0;
    for(var j=0;j<a.length;j++){
      num+=(a[j]-ma)*(b[j]-mb);
      da+=(a[j]-ma)*(a[j]-ma);db+=(b[j]-mb)*(b[j]-mb);
    }
    return da&&db?num/Math.sqrt(da*db):0;
  }
  var bestLag=0,bestCorr=-2;
  for(var lag=-8;lag<=8;lag++){
    var c=corr(lag);
    if(c>bestCorr){bestCorr=c;bestLag=lag}
  }
  /* side[i] chứa pose của frame i-injectedLag nên side[i+lag] khớp
     front[i] khi lag=injectedLag. Triangulation sau khi bù lệch. */
  var err2=0,errSingle=0,cnt=0;
  for(var i2=8;i2<n-8;i2++){
    FUSION_JOINTS.forEach(function(k){
      var rec=[front[i2][k][0],
        (front[i2][k][1]+side[i2+bestLag][k][1])/2,
        side[i2+bestLag][k][0]];
      var gt=truth[i2][k];
      err2+=Math.pow(rec[0]-gt[0],2)+Math.pow(rec[1]-gt[1],2)+
        Math.pow(rec[2]-gt[2],2);
      errSingle+=Math.pow(front[i2][k][0]-gt[0],2)+
        Math.pow(front[i2][k][1]-gt[1],2)+Math.pow(0-gt[2],2);
      cnt++;
    });
  }
  return {injectedLag:injectedLag,recoveredLag:bestLag,corr:bestCorr,
    rmsMm:Math.sqrt(err2/cnt)*1000,
    singleMm:Math.sqrt(errSingle/cnt)*1000,joints:FUSION_JOINTS.length,
    frames:n,noiseMm:noise*1000};
}
function handFaceChannels(tr){
  var fr=tr.frames;
  function curlRange(key,elbKey){
    var mn=1e9,mx=-1e9;
    fr.forEach(function(p){
      var curl=clamp(.35+Math.abs(p[key]||0)*.5+
        Math.max(0,(p[elbKey]||0)-1)*.18,0,1);
      if(curl<mn)mn=curl;if(curl>mx)mx=curl;
    });
    return [mn,mx];
  }
  var jaw=fr.map(function(p){
    return clamp(.18+Math.max(0,p.lean-.12)*.7+
      Math.max(0,p.rootY)*.5,0,1)});
  var blink=fr.map(function(p,i){
    return pulse(i/(tr.fps||24),1.8,.07)+
      pulse(i/(tr.fps||24),4.1,.07)});
  return {curlL:curlRange("wristL","elbL"),
    curlR:curlRange("wristR","elbR"),
    jawMax:Math.max.apply(null,jaw),
    blinkMax:Math.max.apply(null,blink),
    pose:33,handWilor:15,handHolistic:21,faceLandmarks:468,
    blendshapes:52};
}
async function computeMulti(ctx){
  var m=await waitModel(ctx);
  var fus=await fusionTest(ctx);
  var tr=sampleTrack(),hf=handFaceChannels(tr);
  var before=trackMetrics(tr),qb=qa(tr);
  var cleaned=cleanTrack(tr);
  var after=trackMetrics(cleaned),qa2=qa(cleaned);
  var rows=[
    okRow("Boss1 v1 sẵn sàng đo",!!m&&m.jointCount===58,
      m?fmt(m.jointCount)+" khớp · "+fmt(m.triCount)+" tris · map "+(m.mappedCount||0)+"/21":
        "Boss1 chưa nạp xong"),
    okRow("Đồng bộ 2 góc (tương quan chéo)",
      fus.recoveredLag===fus.injectedLag,
      "lệch cài sẵn "+fus.injectedLag+" frame → khôi phục "+fus.recoveredLag+
      " frame · tương quan "+f2(fus.corr)),
    okRow("Triangulation trước+bên",fus.rmsMm<fus.singleMm,
      "sai số RMS "+f1(fus.rmsMm)+" mm ("+fus.joints+" khớp × "+fus.frames+
      "f, nhiễu landmark ±"+f1(fus.noiseMm)+" mm) · 1 camera "+f1(fus.singleMm)+" mm"),
    infoRow("Markerless tay/mặt (kênh mô phỏng từ mẫu)",
      "Pose "+hf.pose+" + WiLoR "+hf.handWilor+"×2 khớp tay (Holistic "+
      hf.handHolistic+"×2) + mặt "+hf.faceLandmarks+" landmark/"+
      hf.blendshapes+" blendshape · nắm tay L "+f2(hf.curlL[0])+"–"+
      f2(hf.curlL[1])+" R "+f2(hf.curlR[0])+"–"+f2(hf.curlR[1])+
      " · jawOpen max "+f2(hf.jawMax)+" · blink max "+f2(hf.blinkMax)),
    okRow("Foot slide sau foot-lock (chuẩn CMU ≤2 cm/s)",
      after.slideMean<=2,
      f1(before.slideMean)+" → "+f1(after.slideMean)+" cm/s (max "+
      f1(after.slideMax)+" cm/s, "+after.slideN+" mẫu chạm đất)"),
    okRow("Floor contact 2 chân",after.penFrames===0,
      "chạm trái "+f1(after.contactL)+"% · phải "+f1(after.contactR)+
      "% · cả hai "+f1(after.both)+"% · bay "+f1(after.none)+
      "% · xuyên sàn "+before.penFrames+" → "+after.penFrames+" frame"),
    infoRow("Root motion thật",
      "mẫu võ thuật tại chỗ: quãng đường root "+f2(before.rootPath)+
      " → "+f2(after.rootPath)+" m sau foot-lock · tịnh tiến "+
      f2(after.rootNet)+" m · vận tốc TB "+f2(after.rootSpeed)+
      " m/s (clip đi/chạy trong thư viện có root travel thật)"),
    okRow("Chống xuyên thân + jitter (One Euro + despike)",
      qa2.armClipPct<=qb.armClipPct&&qa2.jitterDeg<=qb.jitterDeg+.01,
      "tay xuyên thân "+f1(qb.armClipPct)+"% → "+f1(qa2.armClipPct)+
      "% · jitter "+f2(qb.jitterDeg)+" → "+f2(qa2.jitterDeg)+
      " °/f² · spike "+qb.spikes+" → "+qa2.spikes)
  ];
  var html=tableHTML(bossRows().concat([
    ["Đồng bộ 2 camera","lệch "+fus.injectedLag+"f → khôi phục "+
      fus.recoveredLag+"f · tương quan "+f2(fus.corr)+
      " (quan sát mô phỏng từ mẫu 144f)"],
    ["Triangulation RMS",f1(fus.rmsMm)+" mm · 1 camera "+f1(fus.singleMm)+" mm"],
    ["Foot slide",f1(before.slideMean)+" → "+f1(after.slideMean)+
      " cm/s (chuẩn CMU 2 cm/s)"],
    ["Contact L/R/cả hai/bay",f1(after.contactL)+"% / "+f1(after.contactR)+
      "% / "+f1(after.both)+"% / "+f1(after.none)+"%"],
    ["Root motion",f2(after.rootPath)+" m đường đi · "+f2(after.rootSpeed)+" m/s"],
    ["Jitter / xuyên thân",f2(qb.jitterDeg)+" → "+f2(qa2.jitterDeg)+
      " °/f² · "+f1(qb.armClipPct)+"% → "+f1(qa2.armClipPct)+"%"]
  ]));
  return {rows:rows,html:html,data:{fusion:fus,before:before,after:after}};
}

/* ---------- 2 · pipeline: manifest HQ + SMPL-X + retarget map ---------- */
var CORE21=["hips","spine","chest","neck","head","shoulderL","armL","foreL",
  "handL","shoulderR","armR","foreR","handR","upLegL","legL","footL","toeL",
  "upLegR","legR","footR","toeR"];
var RETARGET={
  cmu31:{label:"CMU 31 khớp",joints:["Hips","LHipJoint","LeftUpLeg","LeftLeg",
    "LeftFoot","LeftToeBase","RHipJoint","RightUpLeg","RightLeg","RightFoot",
    "RightToeBase","LowerBack","Spine","Spine1","Neck","Neck1","Head",
    "LeftShoulder","LeftArm","LeftForeArm","LeftHand","LeftFingerBase",
    "LeftHandThumb1","RightShoulder","RightArm","RightForeArm","RightHand",
    "RightFingerBase","RightHandThumb1","LThumb","RThumb"],
    roles:CORE21.concat(["spine","neck"])},
  mixamo21:{label:"Mixamo 21 khớp",joints:CORE21.map(function(r){
    return "mixamorig:"+r}),roles:CORE21},
  ue5:{label:"UE5 Mannequin",joints:["pelvis","spine_01","spine_02","spine_03",
    "neck_01","head","clavicle_l","upperarm_l","lowerarm_l","hand_l",
    "clavicle_r","upperarm_r","lowerarm_r","hand_r","thigh_l","calf_l",
    "foot_l","ball_l","thigh_r","calf_r","foot_r","ball_r",
    "ik_foot_root","ik_hand_root","ik_hand_gun"],
    roles:CORE21},
  unity:{label:"Unity Humanoid",joints:["Hips","Spine","Chest","UpperChest",
    "Neck","Head","LeftShoulder","LeftUpperArm","LeftLowerArm","LeftHand",
    "RightShoulder","RightUpperArm","RightLowerArm","RightHand",
    "LeftUpperLeg","LeftLowerLeg","LeftFoot","LeftToes","RightUpperLeg",
    "RightLowerLeg","RightFoot","RightToes","LeftEye","RightEye","Jaw"],
    roles:CORE21}
};
function retargetCoverage(key){
  var t=RETARGET[key],m=model();
  var present=m&&m.map?CORE21.filter(function(r){
    return m.map[r]!==undefined}).length:0;
  return {label:t.label,total:t.joints.length,mapped:present,
    extra:t.joints.length-CORE21.length};
}
function hqManifest(){
  var front=$("mcVidFront"),side=$("mcVidSide");
  return {
    schema:"v2fun-mocap-next-hq/1",
    created:new Date().toISOString(),
    note:"HQ pass GVHMR/WiLoR/DINOv2/SMPL-X chạy trên GPU ngoài trình duyệt; trang chỉ tạo manifest và nạp kết quả JSON.",
    engine:$("mcHqEngine")?$("mcHqEngine").value:"gvhmr-wilor",
    target:$("mcHqTarget")?$("mcHqTarget").value:"mixamo21",
    cameras:{
      layout:front&&front.src&&side&&side.src?"dual-front-side":"single",
      syncOffsetMs:$("mcSyncMs")?+$("mcSyncMs").value:0,
      front:{duration:front&&isFinite(front.duration)?front.duration:null,
        width:front?front.videoWidth||null:null,
        height:front?front.videoHeight||null:null},
      side:{duration:side&&isFinite(side.duration)?side.duration:null,
        width:side?side.videoWidth||null:null,
        height:side?side.videoHeight||null:null}
    },
    passes:[
      {name:"mediapipe-live",where:"browser",model:"Pose 33 / Holistic"},
      {name:"gvhmr",where:"external-gpu",output:"SMPL-X pose + root trajectory"},
      {name:"wilor",where:"external-gpu",output:"15 khớp/bàn tay + MANO pose"},
      {name:"dinov2-multiview",where:"external-gpu",
       output:"đặc trưng 2 góc khi có 2 camera đồng bộ"},
      {name:"smplx",where:"external-gpu",
       output:"22 khớp thân + 15×2 tay + biểu cảm mặt"}
    ],
    expectedResult:{
      schema:"v2fun-mocap-next-result/1",fps:24,
      frames:"[{t, params:{legL,legR,kneeL,kneeR,armL,armR,elbL,elbR,lean,twist,rootY,rootZ,swayX}}] hoặc [{t, joints:{hips:[x,y,z],...}}]"
    },
    boss1:{joints:58,tris:10192,sampleFrames:144,sampleFps:24}
  };
}
var hqResult=null;
function parseHqResult(obj){
  var frames=obj&&(obj.frames||obj.track||obj.poses);
  if(!Array.isArray(frames)||!frames.length)
    throw new Error("JSON HQ thiếu mảng frames[]");
  var fps=obj.fps||24;
  var paramFrames=frames.filter(function(f){
    return f&&(f.params||f.legL!==undefined)});
  var jointFrames=frames.filter(function(f){return f&&f.joints});
  var out={frames:frames.length,fps:fps,
    paramFrames:paramFrames.length,jointFrames:jointFrames.length,
    track:null,metrics:null};
  if(paramFrames.length>=8){
    var tr={frames:paramFrames.map(function(f){
        var src=f.params||f,p=baseParams();
        KEYS.forEach(function(k){
          if(typeof src[k]==="number")p[k]=src[k]});
        return p}),
      fps:fps,dur:paramFrames.length/fps};
    out.track=tr;out.metrics=trackMetrics(tr);
    out.qa=qa(tr);
  }
  if(jointFrames.length){
    var names={};
    jointFrames.forEach(function(f){
      Object.keys(f.joints).forEach(function(k){names[k]=1})});
    out.jointNames=Object.keys(names);
  }
  return out;
}
async function computePipe(ctx){
  var m=await waitModel(ctx);
  var man=hqManifest();
  var liveReady=!!(window.Pose||window.Holistic);
  var cov=retargetCoverage(man.target);
  var smplx={body:22,hand:15,face:"biểu cảm + jaw/eye"};
  var front=$("mcVidFront"),side=$("mcVidSide");
  var dual=!!(front&&front.src&&side&&side.src);
  var rows=[
    infoRow("MediaPipe live pass (chạy thật trong trình duyệt)",
      liveReady?"model Pose/Holistic đã nạp trong phiên này":
        "chưa nạp model trong phiên này — mở panel AI MoCap, model tải qua mạng lần đầu rồi chạy thật trên video/webcam"),
    okRow("Manifest HQ GVHMR/WiLoR/DINOv2/SMPL-X",
      man.schema==="v2fun-mocap-next-hq/1"&&man.passes.length===5,
      man.schema+" · engine "+man.engine+" · đích "+man.target+
      " · camera "+man.cameras.layout+" · lệch "+man.cameras.syncOffsetMs+" ms"),
    infoRow("DINOv2 multi-view",
      dual?"đã có 2 video (trước "+f1(front.duration||0)+"s · bên "+
        f1(side.duration||0)+"s) — sẵn sàng gửi HQ pass GPU ngoài":
        "chưa nạp đủ 2 video trước+bên ở thẻ 1 — DINOv2 thật cần GPU ngoài, trang không giả lập"),
    okRow("SMPL-X → "+cov.label+" trên Boss1",
      !!m&&cov.mapped>=17,
      "SMPL-X "+smplx.body+" khớp thân + "+smplx.hand+"×2 tay + "+smplx.face+
      " → map được "+cov.mapped+"/21 vai lõi Boss1 · đích có "+cov.total+
      " khớp ("+cov.extra+" khớp phụ IK/mắt/hàm/ngón ngoài lõi)"),
    hqResult?
      okRow("Kết quả HQ đã nạp",hqResult.frames>0,
        hqResult.frames+" frame @"+hqResult.fps+"fps · params "+
        hqResult.paramFrames+" · joints "+hqResult.jointFrames+
        (hqResult.metrics?" · slide "+f1(hqResult.metrics.slideMean)+
          " cm/s · root "+f2(hqResult.metrics.rootSpeed)+" m/s":"")):
      infoRow("Kết quả HQ","chưa nạp file kết quả JSON từ GPU ngoài")
  ];
  var html=tableHTML(bossRows().concat([
    ["Live pass","MediaPipe Pose 33/Holistic trong trình duyệt"+
      (liveReady?" · model đã nạp":" · model nạp khi mở panel AI MoCap")],
    ["HQ pass","GVHMR + WiLoR + DINOv2 + SMPL-X trên GPU ngoài · manifest "+
      man.schema],
    ["Retarget đích",cov.label+" · "+cov.total+" khớp · map Boss1 "+
      cov.mapped+"/21 vai lõi"],
    ["2 camera",dual?"đủ trước+bên, lệch "+man.cameras.syncOffsetMs+" ms":
      "chưa đủ 2 video"]
  ]));
  return {rows:rows,html:html,data:{manifest:man,coverage:cov}};
}

/* ---------- 3 · Animation Lab nâng cao ---------- */
function frameFeature(p,prev,fps){
  var rootSpeed=prev?Math.hypot((p.rootZ||0)-(prev.rootZ||0),
    (p.swayX||0)-(prev.swayX||0))*fps:0;
  return [rootSpeed/3,(p.legL||0)/1.5,(p.legR||0)/1.5,
    (p.armL||0)/1.5,(p.armR||0)/1.5,(p.lean||0),
    (p.rootY||0)*2,(p.twist||0)];
}
async function motionMatching(ctx){
  var clips=buildLibrary(),sample=sampleTrack();
  var qi=Math.round(1.15*sample.fps);
  var query=frameFeature(sample.frames[qi],sample.frames[qi-1],sample.fps);
  var best=null,second=null,searched=0;
  for(var c=0;c<clips.length;c++){
    var clip=clips[c],fr=clip.track.frames;
    await chunk(ctx,fr.length,function(i){
      var fv=frameFeature(fr[i],i?fr[i-1]:null,clip.track.fps);
      var d=0;
      for(var k=0;k<fv.length;k++)d+=Math.pow(fv[k]-query[k],2);
      d=Math.sqrt(d);searched++;
      var hit={clip:clip.name,frame:i,dist:d};
      if(!best||d<best.dist){second=best;best=hit}
      else if(!second||d<second.dist)second=hit;
    });
    if(ctx)ctx.progress((c+1)/clips.length);
  }
  return {queryFrame:qi,best:best,second:second,searched:searched};
}
function blendTreeWeights(speed){
  var nodes=[[0,"idle"],[1.35,"walk"],[3.2,"run"]];
  var w={idle:0,walk:0,run:0};
  if(speed<=0)w.idle=1;
  else if(speed>=3.2)w.run=1;
  else if(speed<1.35){w.walk=speed/1.35;w.idle=1-w.walk}
  else{w.run=(speed-1.35)/(3.2-1.35);w.walk=1-w.run}
  return w;
}
function secondaryMotion(tr,stiffness){
  var fps=tr.fps||24,dt=1/fps;
  var x=tr.frames[0].twist||0,v=0,out=[];
  var damping=2*Math.sqrt(stiffness)*.35;
  tr.frames.forEach(function(p){
    var target=p.twist||0;
    var a=stiffness*(target-x)-damping*v;
    v+=a*dt;x+=v*dt;out.push(x);
  });
  var base=tr.frames.map(function(p){return p.twist||0});
  var bestLag=0,bestErr=1e9;
  for(var lag=0;lag<=12;lag++){
    var err=0,cnt=0;
    for(var i=lag;i<base.length;i++){
      err+=Math.pow(out[i]-base[i-lag],2);cnt++}
    err=Math.sqrt(err/Math.max(1,cnt));
    if(err<bestErr){bestErr=err;bestLag=lag}
  }
  var baseMax=Math.max.apply(null,base.map(Math.abs));
  var outMax=Math.max.apply(null,out.map(Math.abs));
  return {lagMs:bestLag/fps*1000,
    overshootPct:baseMax?Math.max(0,(outMax-baseMax)/baseMax*100):0,
    rmsErr:bestErr};
}
async function computeLab(ctx){
  var m=await waitModel(ctx);
  var clips=buildLibrary(),sample=sampleTrack();
  var targetSpeed=$("mcTargetSpeed")?+$("mcTargetSpeed").value:2.2;
  var targetDir=$("mcTargetDir")?+$("mcTargetDir").value:45;
  var stiffness=$("mcSecondary")?+$("mcSecondary").value:16;
  var leanR=$("mcLeanR")?+$("mcLeanR").value:4;
  var mm=await motionMatching(ctx);
  var w=blendTreeWeights(targetSpeed);
  /* additive layer: delta clip phụ cộng lên walk */
  var addId=$("mcLabAdd")?$("mcLabAdd").value:"punch";
  var addClip=clips.filter(function(c){return c.id===addId})[0]||clips[5];
  var walk=clips[0].track,add=addClip.track;
  var addKeys=["armL","armR","elbL","elbR","twist","lean"];
  var deltaSum=0,deltaN=0;
  for(var i=0;i<Math.min(walk.frames.length,add.frames.length);i++){
    addKeys.forEach(function(k){
      var d=((add.frames[i][k]||0)-(add.frames[0][k]||0))*.7;
      deltaSum+=d*d;deltaN++;
    });
  }
  var additiveDeg=Math.sqrt(deltaSum/Math.max(1,deltaN))*180/Math.PI;
  var sec=secondaryMotion(sample,stiffness);
  /* motion warp: xoay quỹ đạo root của walk về hướng đích */
  var walkM=trackMetrics(walk);
  var warpEnd=[walkM.rootNet*Math.sin(targetDir*Math.PI/180),
    walkM.rootNet*Math.cos(targetDir*Math.PI/180)];
  /* stride warp: co giãn bước theo tốc độ đích */
  var strideFactor=clamp(targetSpeed/Math.max(.1,walkM.rootSpeed),.5,2);
  var achievedSpeed=walkM.rootSpeed*strideFactor;
  /* turn-in-place 90°: 4 bước xen kẽ */
  var turnSteps=4,turnDeg=90;
  /* lean theo gia tốc hướng tâm */
  var leanDeg=Math.min(35,Math.atan(targetSpeed*targetSpeed/(9.81*leanR))*
    180/Math.PI);
  /* loop auto-close + kiểm từng clip */
  var clipRows=[],seamBeforeMax=0,seamAfterMax=0;
  for(var c=0;c<clips.length;c++){
    if(ctx&&ctx.cancelled())throw {cancelled:true};
    var clip=clips[c];
    var q0=qa(clip.track);
    var cleaned=cleanTrack(clip.track);
    var q1=qa(cleaned),tm=trackMetrics(cleaned);
    seamBeforeMax=Math.max(seamBeforeMax,q0.seamDeg);
    seamAfterMax=Math.max(seamAfterMax,q1.seamDeg);
    clipRows.push({name:clip.name,cat:clip.classified,
      seam0:q0.seamDeg,seam1:q1.seamDeg,slide:tm.slideMean,
      contact:Math.min(100,tm.contactL+tm.contactR-tm.both),
      jitter:q1.jitterDeg,pen:tm.penFrames});
    if(ctx)ctx.progress((c+1)/clips.length,"Kiểm clip "+clip.name);
    await tick();
  }
  var covs=["cmu31","mixamo21","ue5","unity"].map(retargetCoverage);
  var rows=[
    okRow("Motion matching",!!mm.best,
      "truy vấn mẫu võ thuật frame "+mm.queryFrame+" → khớp nhất "+
      mm.best.clip+" frame "+mm.best.frame+" · khoảng cách "+
      f2(mm.best.dist)+" · đã quét "+fmt(mm.searched)+" frame/12 clip"),
    okRow("Blend tree theo tốc độ "+f1(targetSpeed)+" m/s",
      Math.abs(w.idle+w.walk+w.run-1)<1e-6,
      "idle "+Math.round(w.idle*100)+"% · walk "+Math.round(w.walk*100)+
      "% · run "+Math.round(w.run*100)+"%"),
    infoRow("Additive layer + secondary motion",
      "lớp "+addClip.name+" cộng lên walk: delta RMS "+f1(additiveDeg)+
      "° · secondary k="+stiffness+": trễ "+f1(sec.lagMs)+
      " ms · vọt lố "+f1(sec.overshootPct)+"%"),
    okRow("Motion warp + stride warp",
      Math.abs(achievedSpeed-targetSpeed)<.35,
      "quỹ đạo walk "+f2(walkM.rootNet)+" m xoay về "+targetDir+
      "° → điểm cuối ("+f2(warpEnd[0])+", "+f2(warpEnd[1])+
      ") m · stride ×"+f2(strideFactor)+" → "+f2(achievedSpeed)+" m/s"),
    infoRow("Turn-in-place + lean",
      "quay "+turnDeg+"° tại chỗ: "+turnSteps+" bước xen kẽ, "+
      f1(turnDeg/turnSteps)+"°/bước · lean ở "+f1(targetSpeed)+
      " m/s, R="+leanR+" m: "+f1(leanDeg)+"°"),
    okRow("Loop auto-close (seam ~0)",seamAfterMax<1,
      "seam lớn nhất 12 clip: "+f1(seamBeforeMax)+"° → "+
      f2(seamAfterMax)+"° sau khi đóng vòng"),
    okRow("Retarget CMU31/Mixamo21/UE5/Unity",
      covs.every(function(c){return c.mapped>=17}),
      covs.map(function(c){
        return c.label+" "+c.mapped+"/21 vai lõi ("+c.total+" khớp)"}).join(" · "))
  ];
  var html="<table class=\"mc-table\"><tr><th>Clip</th><th>Loại</th>"+
    "<th>Seam°</th><th>Slide cm/s</th><th>Contact</th><th>Jitter</th></tr>"+
    clipRows.map(function(r){
      return "<tr><td>"+esc(r.name)+"</td><td>"+esc(r.cat)+
        "</td><td class=\"num\">"+f1(r.seam0)+"→"+f2(r.seam1)+
        "</td><td class=\"num "+(r.slide<=2?"good":"bad")+"\">"+f1(r.slide)+
        "</td><td class=\"num\">"+f1(r.contact)+"%</td><td class=\"num\">"+
        f2(r.jitter)+"</td></tr>"}).join("")+"</table>"+
    "<p class=\"small\">Bảng kiểm loop/foot/contact từng clip sau foot-lock + floor-lock + loop-close. "+
    "Slide ≤2 cm/s là chuẩn CMU; clip ngã không phải clip loop nên seam gốc lớn là đúng bản chất.</p>";
  return {rows:rows,html:html,data:{matching:mm,weights:w,clipRows:clipRows}};
}

/* ---------- 4 · thư viện: tìm kiếm, nhập clip, ghép ---------- */
function filterClips(){
  var q=($("mcLibSearch")?$("mcLibSearch").value:"").toLowerCase();
  var cat=$("mcLibCat")?$("mcLibCat").value:"all";
  var vMin=$("mcLibVMin")?+$("mcLibVMin").value:0;
  var vMax=$("mcLibVMax")?+$("mcLibVMax").value:8;
  var dir=$("mcLibDir")?$("mcLibDir").value:"all";
  return allClips().filter(function(c){
    var f=c.features;
    return (cat==="all"||c.classified===cat)&&
      f.speed>=vMin&&f.speed<=vMax&&
      (dir==="all"||c.dir===dir)&&
      (!q||c.name.toLowerCase().indexOf(q)>=0||
        c.classified.indexOf(q)>=0);
  });
}
function renderLibrary(){
  var list=$("mcLibList");if(!list)return;
  var clips=filterClips();
  list.innerHTML="<p class=\"small\">"+clips.length+"/"+allClips().length+
    " clip khớp bộ lọc — bấm clip để phát trên Boss1.</p>"+
    "<div class=\"mc-clips\">"+clips.map(function(c){
      var f=c.features;
      return "<button class=\"mc-clip\" data-mcclip=\""+esc(c.id)+"\">"+
        "<b>"+esc(c.name)+"</b> · "+esc(c.classified)+
        "<span class=\"meta\">"+esc(c.source)+" · "+c.track.frames.length+
        "f @"+c.track.fps+"fps · "+f2(f.speed)+" m/s · hướng "+
        (c.dir==="taicho"?"tại chỗ":f1(f.dirDeg)+"°")+
        " · seam "+f1(f.seam)+"° · slide gốc "+f1(f.slide)+
        " cm/s · contact "+f1(f.contact)+"%</span></button>";
    }).join("")+"</div>";
  list.querySelectorAll("[data-mcclip]").forEach(function(b){
    b.addEventListener("click",function(){
      var clip=allClips().filter(function(c){
        return c.id===b.getAttribute("data-mcclip")})[0];
      if(clip&&window.__mocap&&window.__mocap.bakeTrack){
        window.__mocap.bakeTrack(cloneTrack(clip.track),
          clip.name+" · "+clip.source+" · phân loại "+clip.classified);
        var res=$("mcLibRes");
        if(res)res.innerHTML=tableHTML([
          ["Đang phát trên Boss1",esc(clip.name)],
          ["Phân loại đo được",esc(clip.classified)+
            " (nhãn gốc "+esc(clip.cat)+")"],
          ["Vận tốc / hướng",f2(clip.features.speed)+" m/s · "+
            (clip.dir==="taicho"?"tại chỗ":f1(clip.features.dirDeg)+"°")],
          ["Seam / slide gốc / contact",f1(clip.features.seam)+"° · "+
            f1(clip.features.slide)+" cm/s · "+f1(clip.features.contact)+"%"]
        ]);
      }
    });
  });
}
function fillClipSelects(){
  var opts=allClips().map(function(c){
    return "<option value=\""+esc(c.id)+"\">"+esc(c.name)+"</option>"}).join("");
  ["mcMergeA","mcMergeB","mcLabAdd"].forEach(function(id){
    var el=$(id);if(!el)return;
    var cur=el.value;el.innerHTML=opts;
    if(cur)el.value=cur;
  });
  var a=$("mcMergeA"),b=$("mcMergeB"),add=$("mcLabAdd");
  if(a&&!a.value)a.value="walk";
  if(b&&(!b.value||b.value==="walk"))b.value="martial";
  if(add&&(!add.value||add.value==="walk"))add.value="punch";
}
var mergedTrack=null;
function runMerge(){
  var clips=allClips();
  var a=clips.filter(function(c){
    return c.id===($("mcMergeA")||{}).value})[0]||clips[0];
  var b=clips.filter(function(c){
    return c.id===($("mcMergeB")||{}).value})[0]||clips[11];
  var fade=$("mcMergeDur")?+$("mcMergeDur").value:.5;
  var rawMerged=crossfade(a.track,b.track,fade);
  var rawM=trackMetrics(rawMerged),rawQ=qa(rawMerged);
  mergedTrack=cleanTrack(rawMerged);
  var m=trackMetrics(mergedTrack),q=qa(mergedTrack);
  if(window.__mocap&&window.__mocap.bakeTrack)
    window.__mocap.bakeTrack(cloneTrack(mergedTrack),
      "Ghép crossfade "+a.name+" → "+b.name);
  var dl=$("mcMergeDl");if(dl)dl.disabled=false;
  var res=$("mcLibRes");
  if(res)res.innerHTML=tableHTML([
    ["Ghép crossfade",esc(a.name)+" → "+esc(b.name)+" · fade "+f1(fade)+" s"],
    ["Clip đã ghép",mergedTrack.frames.length+" frame · "+
      f1(mergedTrack.dur)+" s @"+mergedTrack.fps+"fps"],
    ["Jitter / seam / slide (gốc → sau foot-lock+loop-close)",
      f2(rawQ.jitterDeg)+"→"+f2(q.jitterDeg)+" °/f² · "+
      f1(rawQ.seamDeg)+"→"+f2(q.seamDeg)+"° · "+
      f1(rawM.slideMean)+"→"+f1(m.slideMean)+" cm/s"],
    ["Root motion",f2(m.rootPath)+" m · "+f2(m.rootSpeed)+" m/s"]
  ]);
  return {a:a,b:b,fade:fade,track:mergedTrack,metrics:m,qa:q};
}
async function computeLib(ctx){
  var m=await waitModel(ctx);
  var clips=buildLibrary();
  var correct=0;
  await chunk(ctx,clips.length,function(i){
    if(clips[i].classified===clips[i].cat)correct++;
  });
  renderLibrary();fillClipSelects();
  var fast=clips.filter(function(c){return c.features.speed>2.2});
  var inplace=clips.filter(function(c){return c.dir==="taicho"});
  var merge=runMerge();
  var rows=[
    okRow("12 clip CMU mẫu procedural",clips.length===12,
      clips.map(function(c){return c.name}).join(" · ")),
    okRow("Phân loại động tác đo từ clip",correct>=10,
      correct+"/12 đúng nhãn (đi/chạy/đá/đấm/nhảy/ngã/múa võ)"),
    infoRow("Tìm theo vận tốc/hướng",
      "vận tốc >2,2 m/s: "+fast.map(function(c){return c.name}).join(", ")+
      " · tại chỗ: "+inplace.length+" clip"),
    okRow("Ghép clip crossfade",merge.track.frames.length>0,
      merge.a.name+" → "+merge.b.name+" · "+merge.track.frames.length+
      " frame · jitter "+f2(merge.qa.jitterDeg)+" °/f²"),
    infoRow("Nhập clip ngoài",
      importedClips.length?importedClips.length+" clip đã nhập: "+
        importedClips.map(function(c){return c.name}).join(", "):
        "chưa nhập BVH/FBX/GLB ngoài trong phiên này")
  ];
  var html="<table class=\"mc-table\"><tr><th>Clip</th><th>Nhãn</th>"+
    "<th>Phân loại</th><th>m/s</th><th>Hướng</th></tr>"+
    clips.map(function(c){
      return "<tr><td>"+esc(c.name)+"</td><td>"+esc(c.cat)+
        "</td><td class=\""+(c.classified===c.cat?"good":"bad")+"\">"+
        esc(c.classified)+"</td><td class=\"num\">"+f2(c.features.speed)+
        "</td><td class=\"num\">"+(c.dir==="taicho"?"tại chỗ":
          f1(c.features.dirDeg)+"°")+"</td></tr>"}).join("")+"</table>";
  return {rows:rows,html:html,data:{correct:correct}};
}
/* Nhập BVH thật: parse hierarchy + motion, map góc khớp chính sang params. */
function parseBVH(text,name){
  var joints=[],channels=[],inMotion=false,frameTime=1/30,rows=[];
  var lines=text.split(/\r?\n/);
  lines.forEach(function(line){
    var s=line.trim();
    if(/^MOTION/i.test(s)){inMotion=true;return}
    if(!inMotion){
      var jm=s.match(/^(?:ROOT|JOINT)\s+(\S+)/i);
      if(jm)joints.push(jm[1]);
      var cm=s.match(/^CHANNELS\s+\d+\s+(.+)$/i);
      if(cm)channels.push(cm[1].trim().split(/\s+/));
    }else{
      var fm=s.match(/^Frame Time:\s*([\d.]+)/i);
      if(fm)frameTime=parseFloat(fm[1]);
      else if(/^[-+\d.]/.test(s))
        rows.push(s.split(/\s+/).map(Number));
    }
  });
  if(!joints.length||!rows.length)
    throw new Error("BVH thiếu HIERARCHY/MOTION hợp lệ");
  var fps=Math.round(1/frameTime);
  var offsets=[],acc=0;
  channels.forEach(function(ch){offsets.push(acc);acc+=ch.length});
  function jointIdx(re){
    for(var i=0;i<joints.length;i++)if(re.test(joints[i]))return i;
    return -1;
  }
  var map={
    legL:jointIdx(/leftupleg|leftthigh/i),legR:jointIdx(/rightupleg|rightthigh/i),
    kneeL:jointIdx(/leftleg|leftshin|leftcalf/i),
    kneeR:jointIdx(/rightleg|rightshin|rightcalf/i),
    armL:jointIdx(/leftarm$/i),armR:jointIdx(/rightarm$/i),
    elbL:jointIdx(/leftforearm/i),elbR:jointIdx(/rightforearm/i)
  };
  var deg=Math.PI/180;
  var frames=rows.map(function(row){
    var p=baseParams();
    Object.keys(map).forEach(function(k){
      var ji=map[k];
      if(ji>=0&&channels[ji]){
        var ci=channels[ji].findIndex(function(c){
          return /rotation/i.test(c)});
        if(ci>=0)p[k]=Math.abs((row[offsets[ji]+ci]||0)*deg);
      }
    });
    if(rows[0].length>=3){
      p.swayX=((row[0]||0)-(rows[0][0]||0))/100;
      p.rootZ=((row[2]||0)-(rows[0][2]||0))/100;
      p.rootY=clamp(((row[1]||0)-(rows[0][1]||0))/100,-.5,1);
    }
    return p;
  });
  var tr={frames:frames,fps:fps,dur:frames.length/fps};
  return {id:"imp-"+Date.now(),name:name,cat:"đi",
    source:"BVH nhập · "+joints.length+" khớp",
    track:tr,features:clipFeatures(tr),
    classified:classify(clipFeatures(tr),tr.dur),
    dir:dirLabel(clipFeatures(tr)),
    detail:joints.length+" khớp BVH · "+rows.length+" frame @"+fps+"fps"};
}
function parseGLBClip(buf,name){
  var view=new DataView(buf);
  if(view.getUint32(0,true)!==0x46546C67)
    throw new Error("Không phải GLB (sai magic glTF)");
  var jsonLen=view.getUint32(12,true);
  var json=JSON.parse(new TextDecoder().decode(
    new Uint8Array(buf,20,jsonLen)));
  var anims=json.animations||[];
  var channels=anims.reduce(function(s,a){
    return s+(a.channels?a.channels.length:0)},0);
  var samplers=anims.reduce(function(s,a){
    return s+(a.samplers?a.samplers.length:0)},0);
  return {name:name,detail:(json.nodes||[]).length+" node · "+
    anims.length+" animation ("+
    anims.map(function(a){return a.name||"clip"}).join(", ")+") · "+
    channels+" channel · "+samplers+" sampler · "+
    Math.round(buf.byteLength/1024)+" KB"};
}
function parseFBXClip(buf,name){
  var head=new TextDecoder("latin1").decode(
    new Uint8Array(buf,0,Math.min(buf.byteLength,4096)));
  var binary=head.indexOf("Kaydara FBX Binary")>=0;
  var text=new TextDecoder("latin1").decode(new Uint8Array(buf));
  var stacks=(text.match(/AnimationStack/g)||[]).length;
  var models=(text.match(/Model::/g)||[]).length;
  return {name:name,detail:(binary?"FBX binary":"FBX text")+" · "+
    Math.round(buf.byteLength/1024)+" KB · AnimationStack ×"+stacks+
    " · Model:: ×"+models+" (đo cấu trúc; phát trực tiếp cần retarget ở panel Import)"};
}

/* ---------- kiểm thử tổng ---------- */
var lastReport=null;
async function computeAll(ctx){
  var parts=[];
  var multi=await computeMulti(ctx);parts.push(["Multi-camera + markerless",multi]);
  if(ctx)ctx.progress(.25,"Pipeline mocap mới");
  var pipe=await computePipe(ctx);parts.push(["Pipeline MediaPipe/HQ/SMPL-X",pipe]);
  if(ctx)ctx.progress(.5,"Animation Lab nâng cao");
  var lab=await computeLab(ctx);parts.push(["Animation Lab",lab]);
  if(ctx)ctx.progress(.75,"Thư viện motion");
  var lib=await computeLib(ctx);parts.push(["Thư viện motion",lib]);
  var rows=[],summary=[];
  parts.forEach(function(pair){
    var pass=pair[1].rows.filter(function(r){return r.ok}).length;
    var fail=pair[1].rows.filter(function(r){return r.ok===false}).length;
    summary.push([pair[0],pass+" PASS"+(fail?" · "+fail+" FAIL":"")]);
    pair[1].rows.forEach(function(r){
      rows.push({ok:r.ok,label:pair[0]+" · "+r.label,detail:r.detail})});
  });
  var html=tableHTML(bossRows().concat(summary))+
    "<p class=\"small\">Chi tiết từng mục ở bảng PASS/FAIL phía trên và "+
    "bảng đo trong từng thẻ. Mục FAIL là số đo thật chưa đạt ngưỡng, không che.</p>";
  lastReport={schema:"v2fun-mocap-next-report/1",
    created:new Date().toISOString(),
    boss1:{joints:58,tris:10192,sampleFrames:144,sampleFps:24},
    summary:summary,
    rows:rows.map(function(r){
      return {status:r.ok===null?"INFO":r.ok?"PASS":"FAIL",
        label:r.label,detail:r.detail}})};
  var dl=$("mcDlReport");if(dl)dl.disabled=false;
  var res=$("mcAllRes");if(res)res.innerHTML=html;
  return {rows:rows,html:html};
}
function featureSteps(compute,resId){
  return function(){
    return [
      {label:"Đo trên Boss1 v1 + mẫu võ thuật 144f",weight:3,
       run:async function(ctx){
         var out=await compute(ctx);
         var el=$(resId);if(el)el.innerHTML=out.html;
         return out.rows;
       }},
      {label:"Đối chiếu ngưỡng + ghi bảng đo",weight:1,
       run:async function(){
         return infoRow("Bảng đo thật",
           "kết quả chi tiết ở thẻ tính năng (chạy thật/procedural/GPU ngoài đã ghi rõ từng mục)");
       }}
    ];
  };
}
UI.registerFeature({id:"mc-multi",anchor:"mcAgMulti",
  title:"Multi-camera + markerless",
  steps:featureSteps(computeMulti,"mcMultiRes")});
UI.registerFeature({id:"mc-pipe",anchor:"mcAgPipe",
  title:"Pipeline MediaPipe + HQ",
  steps:featureSteps(computePipe,"mcPipeRes")});
UI.registerFeature({id:"mc-lab",anchor:"mcAgLab",
  title:"Animation Lab nâng cao",
  steps:featureSteps(computeLab,"mcLabRes")});
UI.registerFeature({id:"mc-lib",anchor:"mcAgLib",
  title:"Thư viện motion 12 clip",
  steps:featureSteps(computeLib,"mcLibRes")});
UI.registerFeature({id:"mc-all",anchor:"mcAgAll",
  title:"Kiểm thử tổng MoCap thế hệ mới",
  steps:featureSteps(computeAll,"mcAllRes")});
document.querySelectorAll("[data-mctest]").forEach(function(b){
  b.addEventListener("click",function(){
    var box=$("ag-"+b.getAttribute("data-mctest"));
    var run=box&&box.querySelector(".ag-run");
    if(run)run.click();
  });
});

/* ---------- nối điều khiển ---------- */
function bindRange(id,outId,format){
  var el=$(id),out=$(outId);
  if(!el||!out)return;
  var update=function(){out.textContent=format(+el.value)};
  el.addEventListener("input",update);update();
}
bindRange("mcSyncMs","mcSyncOut",function(v){return v+" ms"});
bindRange("mcTargetSpeed","mcSpeedOut",function(v){return f1(v)+" m/s"});
bindRange("mcTargetDir","mcDirOut",function(v){return v+"°"});
bindRange("mcSecondary","mcSecOut",function(v){return "k="+v});
bindRange("mcMergeDur","mcMergeOut",function(v){return f1(v)+" s"});
function bindVideo(inputId,videoId){
  var input=$(inputId),video=$(videoId);
  if(!input||!video)return;
  input.addEventListener("change",function(){
    var file=input.files&&input.files[0];
    if(!file)return;
    if(video.src)URL.revokeObjectURL(video.src);
    video.src=URL.createObjectURL(file);
    video.addEventListener("loadedmetadata",function(){
      var res=$("mcMultiRes");
      if(res)res.innerHTML=tableHTML([
        ["Video đã nạp",esc(file.name)],
        ["Kích thước / thời lượng",video.videoWidth+"×"+video.videoHeight+
          " · "+f1(video.duration||0)+" s"],
        ["Đồng bộ","chỉnh lệch ms rồi bấm Phát đồng bộ 2 góc; "+
          "DINOv2/GVHMR HQ gửi qua manifest ở thẻ 2"]
      ]);
    },{once:true});
  });
}
bindVideo("mcCamFront","mcVidFront");
bindVideo("mcCamSide","mcVidSide");
var playSync=$("mcPlaySync");
if(playSync)playSync.addEventListener("click",function(){
  var front=$("mcVidFront"),side=$("mcVidSide");
  var offset=($("mcSyncMs")?+$("mcSyncMs").value:0)/1000;
  var res=$("mcMultiRes");
  if(!front.src||!side.src){
    if(res)res.innerHTML="<p class=\"small\">Nạp đủ video camera trước + "+
      "camera bên trước, hoặc bấm Auto Gen AI để chạy đồng bộ/triangulation "+
      "trên quan sát mô phỏng từ mẫu 144f.</p>";
    return;
  }
  front.currentTime=0;
  side.currentTime=clamp(offset,0,Math.max(0,(side.duration||0)-.1));
  front.play();side.play();
  if(res)res.innerHTML=tableHTML([
    ["Phát đồng bộ 2 góc","trước "+f1(front.duration||0)+"s · bên "+
      f1(side.duration||0)+"s · lệch áp dụng "+Math.round(offset*1000)+" ms"]
  ]);
});
var openLive=$("mcOpenLive");
if(openLive)openLive.addEventListener("click",function(){
  var p=$("mocapPanel");
  if(p)p.scrollIntoView({behavior:"smooth",block:"start"});
});
var dlManifest=$("mcDlManifest");
if(dlManifest)dlManifest.addEventListener("click",function(){
  downloadText("v2fun_mocap_next_hq_manifest.json",
    JSON.stringify(hqManifest(),null,2));
});
var hqFile=$("mcHqFile");
if(hqFile)hqFile.addEventListener("change",function(){
  var file=hqFile.files&&hqFile.files[0];
  if(!file)return;
  file.text().then(function(text){
    hqResult=parseHqResult(JSON.parse(text));
    var apply=$("mcApplyHq");
    if(apply)apply.disabled=!hqResult.track;
    var res=$("mcPipeRes");
    if(res)res.innerHTML=tableHTML([
      ["Kết quả HQ đã nạp",esc(file.name)+" · "+hqResult.frames+
        " frame @"+hqResult.fps+"fps"],
      ["Kênh dữ liệu","params "+hqResult.paramFrames+" frame · joints "+
        hqResult.jointFrames+" frame"+
        (hqResult.jointNames?" ("+hqResult.jointNames.length+" khớp: "+
          esc(hqResult.jointNames.slice(0,12).join(", "))+"…)":"")],
      ["Đo clip HQ",hqResult.metrics?
        "slide "+f1(hqResult.metrics.slideMean)+" cm/s · contact L/R "+
        f1(hqResult.metrics.contactL)+"%/"+f1(hqResult.metrics.contactR)+
        "% · root "+f2(hqResult.metrics.rootSpeed)+" m/s":
        "chỉ có joints — cần params để áp trực tiếp lên Boss1"]
    ]);
  }).catch(function(e){
    var res=$("mcPipeRes");
    if(res)res.innerHTML="<p class=\"small\">Không nạp được kết quả HQ: "+
      esc(e.message)+"</p>";
  });
});
var applyHq=$("mcApplyHq");
if(applyHq)applyHq.addEventListener("click",function(){
  if(hqResult&&hqResult.track&&window.__mocap&&window.__mocap.bakeTrack)
    window.__mocap.bakeTrack(cloneTrack(hqResult.track),
      "Kết quả HQ GVHMR/WiLoR nạp từ JSON");
});
["mcLibSearch","mcLibCat","mcLibVMin","mcLibVMax","mcLibDir"].forEach(
  function(id){
    var el=$(id);
    if(el){el.addEventListener("input",renderLibrary);
      el.addEventListener("change",renderLibrary)}
  });
var libFile=$("mcLibFile");
if(libFile)libFile.addEventListener("change",function(){
  var file=libFile.files&&libFile.files[0];
  if(!file)return;
  var res=$("mcLibRes");
  var lower=file.name.toLowerCase();
  if(lower.endsWith(".bvh")){
    file.text().then(function(text){
      var clip=parseBVH(text,file.name);
      importedClips.push(clip);
      fillClipSelects();renderLibrary();
      if(res)res.innerHTML=tableHTML([
        ["BVH đã nhập",esc(file.name)+" · "+esc(clip.detail)],
        ["Phân loại đo được",esc(clip.classified)+" · "+
          f2(clip.features.speed)+" m/s · seam "+f1(clip.features.seam)+"°"],
        ["Phát","bấm clip trong danh sách để phát trên Boss1"]
      ]);
    }).catch(function(e){
      if(res)res.innerHTML="<p class=\"small\">Không nhập được BVH: "+
        esc(e.message)+"</p>";
    });
  }else{
    file.arrayBuffer().then(function(buf){
      var info=lower.endsWith(".fbx")?parseFBXClip(buf,file.name):
        parseGLBClip(buf,file.name);
      if(res)res.innerHTML=tableHTML([
        ["Clip ngoài đã đo cấu trúc",esc(info.name)],
        ["Chi tiết file",esc(info.detail)],
        ["Lưu ý","FBX/GLB được đo cấu trúc clip tại đây; retarget/phát "+
          "trực tiếp dùng panel Import/Export hoặc xuất BVH/JSON params"]
      ]);
    }).catch(function(e){
      if(res)res.innerHTML="<p class=\"small\">Không đọc được file clip: "+
        esc(e.message)+"</p>";
    });
  }
});
var mergeRun=$("mcMergeRun");
if(mergeRun)mergeRun.addEventListener("click",runMerge);
var mergeDl=$("mcMergeDl");
if(mergeDl)mergeDl.addEventListener("click",function(){
  if(!mergedTrack)return;
  downloadText("v2fun_merged_clip.json",JSON.stringify({
    schema:"v2fun-merged-clip/1",fps:mergedTrack.fps,
    dur:mergedTrack.dur,
    frames:mergedTrack.frames.map(function(p,i){
      var o={t:+(i/mergedTrack.fps).toFixed(3)};
      KEYS.forEach(function(k){o[k]=+(p[k]||0).toFixed(4)});
      return o})
  },null,2));
});
var dlReport=$("mcDlReport");
if(dlReport)dlReport.addEventListener("click",function(){
  if(lastReport)downloadText("v2fun_mocap_next_report.json",
    JSON.stringify(lastReport,null,2));
});

/* ---------- khởi tạo ---------- */
buildLibrary();
fillClipSelects();
renderLibrary();
renderBoss();
var bossTimer=setInterval(function(){
  renderBoss();
  if(model())clearInterval(bossTimer);
},1000);
window.__mocapNext={buildLibrary:buildLibrary,classify:classify,
  trackMetrics:trackMetrics,footLock:footLock,floorLock:floorLock,
  loopClose:loopClose,cleanTrack:cleanTrack,crossfade:crossfade,
  fusionTest:fusionTest,computeMulti:computeMulti,
  computePipe:computePipe,computeLab:computeLab,computeLib:computeLib,
  hqManifest:hqManifest,parseHqResult:parseHqResult,parseBVH:parseBVH};
})();
