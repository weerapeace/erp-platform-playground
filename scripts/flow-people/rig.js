/* ตัวละคร 3D ขยับได้ → ไฟล์ดิบให้ dec.py/glb.cjs ทำ .glb (วิธีใช้: docs/warehouse-flow.md)
 * ให้การ์ดจอคำนวณสี+ตำแหน่งจริงของทุกจุด (shader ของหน้าตัวละครบิดรูปทรงเอง อ่านจาก CPU ไม่ได้) */
window.rigInit=()=>{const {poses,HS,base}=__x,P2=Math.PI*2;
 window.CLIPS={
  /* ยืนทำงานที่โต๊ะ: มือซ้ายจับชิ้นงาน มือขวาทา/ลูบวน */
  work:{T:4,f:t=>{const p=base(),a=P2*t/4,s=Math.sin(a*2),c=Math.cos(a*2),b=Math.sin(a);p.hp=[0,-.03,-.12];p.hr=[.08+.02*s,0,.02*c];p.sp=[.08+.04*s,.05*c,.02*c];p.ch=[.07,-.05+.10*c,0];p.nk=[.04,0,0];p.hd=[.04-.04*s,-.06+.14*c,.05*b];
   p.L={...p.L,w:[.50,4.62+.01*b,1.45+.10*s],e:[.9,-.5,-.6],d:[-.45,-.12,.88],n:[0,-1,-.1],cu:[.1],fg:HS.soft,f:[.42,.5,.06],fy:[.1]};
   p.R={...p.R,w:[.62+.50*c,4.74-.08*s,1.62+.46*s],e:[.9,-.4,-.7],d:[-.25,-.22,.94],n:[-.1,-1,-.1],cu:[.15],fg:HS.grip,f:[.44,.5,-.04],fy:[.1]};return p}},
  /* นั่งเย็บ: สองมือประคองผ้าดันเข้าเข็ม แล้วดึงกลับ */
  sew:{T:4,f:t=>{const p=poses.sit(0),a=P2*t/4,u=(t/4)%1,k=u<.72?u/.72:1-(u-.72)/.28,z=.5-.5*Math.cos(Math.PI*k),b=Math.sin(a);p.hr=[.10,0,0];p.sp=[.13+.06*z,.02*b,0];p.ch=[.09+.03*z,0,0];p.nk=[.0,0,0];p.hd=[.02+.02*z,.08*b,.04*b];
   for(const s of['L','R'])p[s]={...base()[s],...{f:p[s].f,k:p[s].k,fp:p[s].fp,fy:p[s].fy},on:[0,4.9,1.5,.1,0],to:[0,0],cw:[.62,-.45,.80],w:[.48-.12*z,4.05+.14*Math.sin(Math.PI*k)*(u<.72?0:1),1.0+.78*z],e:[.9,-.5,-.6],d:[-.35,-.10,.93],n:[0,-1,-.05],cu:[.1],fg:HS.soft};return p}}};
 for(const k in CLIPS)poses[k]=()=>CLIPS[k].f(window.RT||0);
 window.rigShot=(look,clip,t,yaw,pit)=>{window.RT=t;return shot({...LOOKS[look],expr:'smile',pose:clip},yaw,pit)}};
/* แผ่นดูท่า */
window.rigSheet=(L,w=200,h=333)=>{const C=[CAP.W,CAP.H];CAP.W=w;CAP.H=h;const n=Math.ceil(L.length/2),b=document.getElementById('rs')||document.createElement('canvas');b.id='rs';b.width=w*n;b.height=h*2;const g=b.getContext('2d');g.fillStyle='#bcd';g.fillRect(0,0,b.width,b.height);L.forEach((a,i)=>g.drawImage(rigShot('jean',...a).k,(i%n)*w,(i/n|0)*h));b.style.cssText='position:fixed;left:0;top:0;z-index:99999;width:'+b.width+'px;max-width:none;height:'+b.height+'px';document.body.append(b);[CAP.W,CAP.H]=C};
/* ใส่ชุดแล้วรอชิ้นส่วน/ลายโหลดครบ */
window.rigWear=async k=>{for(let i=0;i<2;i++){rigShot(k,'work',0,0,.1);await new Promise(r=>setTimeout(r,500));for(let j=0;j<80&&(DOLLA.busy()||!DOLLA.dressed());j++)await new Promise(r=>setTimeout(r,150));await __ready()}};
window.peopleSheet=async(ks,w=150,h=250)=>{ks=ks.length?ks:Object.keys(LOOKS);const C=[CAP.W,CAP.H],b=document.createElement('canvas');b.width=w*ks.length;b.height=h*4;const g=b.getContext('2d');g.fillStyle='#bcd';g.fillRect(0,0,b.width,b.height);let i=0;for(const k of ks){await rigWear(k);CAP.W=w;CAP.H=h;[['work',0,.5],['work',1,-1.2],['sew',0,.5],['sew',1,-1.4]].forEach((a,j)=>g.drawImage(rigShot(k,...a,.2).k,i*w,j*h));[CAP.W,CAP.H]=C;i++}return b.toDataURL('image/png')};
/* แถบหน้าตาทุกตัว (ช่องละ w×h ยืนหน้าตรงเอียงนิด) → people-faces.webp */
window.peopleFaces=async(ks,w=96,h=160)=>{const C=[CAP.W,CAP.H],b=document.createElement('canvas');b.width=w*ks.length;b.height=h;const g=b.getContext('2d');g.imageSmoothingQuality='high';let i=0;for(const k of ks){await rigWear(k);CAP.W=w*3;CAP.H=h*3;g.drawImage(rigShot(k,'idle',.3,.35,.08).k,i++*w,0,w,h);[CAP.W,CAP.H]=C}return b.toDataURL('image/webp',.9)};
window.rigWarm=async()=>{capInit();rigInit();rigShot('jean','work',0,0,.1);await new Promise(r=>setTimeout(r,2500));await __ready()};
/* อบ 1 ตัว 1 ท่า → <look>-<clip>.bin (json + ข้อมูลดิบ): จุด/สี/น้ำหนักกระดูก ณ เวลา 0 + ท่าทั้งรอบของทุกกระดูก */
window.rigBake=async(look,clip,N=32)=>{const T=THREE,{R,girl,scene}=__x,tt=CLIPS[clip].T;
 rigShot(look,clip,0,0,.05);girl.updateMatrixWorld(true);
 const M=[];girl.traverseVisible(o=>{if(o.isMesh)M.push(o)});let sk;for(const o of M)if(o.isSkinnedMesh)sk??=o.skeleton;const bones=sk.bones;
 const vis=[];scene.traverse(o=>{if((o.isMesh||o.isLine||o.isPoints)&&o.visible)vis.push(o)});
 const mode=window.ZM??={value:0},W=1024,rt=new T.WebGLRenderTarget(W,W,{type:T.FloatType,minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:false});
 const cam=new T.PerspectiveCamera(20,1,.1,100);cam.position.set(0,6,16);cam.lookAt(0,5,0);cam.updateMatrixWorld();
 const parts=[],chunks=[];let off=0;const put=a=>{const o=off;const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);chunks.push(u);off+=u.length;return[o,a.length]};
 for(const o of M){const g0=o.geometry,m0=o.material,n=g0.attributes.position.count,g=new T.BufferGeometry();
  if(n>W*W)throw Error('too many');
  for(const k in g0.attributes){const a=g0.attributes[k],s=a.itemSize,A=a.array,out=new A.constructor(n*3*s);for(let i=0;i<n;i++)for(let c=0;c<3;c++)for(let j=0;j<s;j++)out[(i*3+c)*s+j]=a.isInterleavedBufferAttribute?a.getComponent(i,j):A[i*s+j];g.setAttribute(k,new T.BufferAttribute(out,s,a.normalized))}
  const gr=new Float32Array(n*6),h=.6/W;for(let i=0;i<n;i++){const x=((i%W)+.5)/W*2-1,y=((i/W|0)+.5)/W*2-1;gr.set([x-h,y-h,x+3*h,y-h,x-h,y+3*h],i*6)}g.setAttribute('aGrid',new T.BufferAttribute(gr,2));
  const ob=m0.onBeforeCompile,ck=m0.customProgramCacheKey,keep=[m0.blending,m0.depthTest,m0.depthWrite];
  m0.onBeforeCompile=function(s,r){ob.call(this,s,r);s.uniforms.uZbake=mode;const e=(c,t)=>{const i=c.lastIndexOf('}');return c.slice(0,i)+t+'}'};
   s.vertexShader='attribute vec2 aGrid;\n'+e(s.vertexShader,'gl_Position=vec4(aGrid,0.,1.);');s.fragmentShader='uniform float uZbake;\n'+e(s.fragmentShader,'if(uZbake>.5)gl_FragColor=vec4(vWP,1.);')};
  m0.customProgramCacheKey=function(){return'bk'+ck.call(this)};m0.blending=T.NoBlending;m0.depthTest=m0.depthWrite=false;m0.needsUpdate=true;
  const fc=o.frustumCulled;o.frustumCulled=false;o.geometry=g;for(const v of vis)if(v!==o)v.layers.disable(0);
  const rd=()=>{R.setRenderTarget(rt);R.setClearColor(0,0);R.clear();R.render(scene,cam);const b=new Float32Array(W*W*4);R.readRenderTargetPixels(rt,0,0,W,W,b);return b.slice(0,n*4)};
  const bg=scene.background;scene.background=null;mode.value=1;const pos=rd();mode.value=0;const col=rd();scene.background=bg;R.setRenderTarget(null);
  for(const v of vis)v.layers.enable(0);o.geometry=g0;o.frustumCulled=fc;m0.onBeforeCompile=ob;m0.customProgramCacheKey=ck;[m0.blending,m0.depthTest,m0.depthWrite]=keep;m0.needsUpdate=true;
  const si=new Uint16Array(n*4),sw=new Float32Array(n*4);
  if(o.isSkinnedMesh){const a=g0.attributes.skinIndex,b=g0.attributes.skinWeight;for(let i=0;i<n;i++)for(let j=0;j<4;j++){si[i*4+j]=a.getComponent(i,j);sw[i*4+j]=b.getComponent(i,j)}}
  else{let q=o.parent;while(q&&!bones.includes(q))q=q.parent;const bi=bones.indexOf(q);for(let i=0;i<n;i++){si[i*4]=bi;sw[i*4]=1}}
  const idx=g0.index?new Uint32Array(g0.index.array):Uint32Array.from({length:n},(_,i)=>i),dr=g0.drawRange,ix=dr.count<idx.length?idx.slice(dr.start,dr.start+dr.count):idx;
  let ok=0;for(let i=0;i<n;i++)if(pos[i*4+3]>.5)ok++;
  parts.push({n,ok,side:m0.side,tr:m0.transparent,pos:put(pos),col:put(col),si:put(si),sw:put(sw),idx:put(ix)})}
 /* ท่าทั้งรอบ: เมทริกซ์โลกของกระดูก (หางม้าเป็นสปริง → เดินให้เข้าที่ก่อนเก็บ) */
 const par=bones.map(b=>bones.indexOf(b.parent)),bind=bones.map(b=>b.matrixWorld.toArray()),fr=[];
 for(let i=0;i<N;i++){window.RT=i/N*tt;rigShot(look,clip,RT,0,.05);girl.updateMatrixWorld(true);fr.push(bones.map(b=>b.matrixWorld.toArray()))}
 const head=new TextEncoder().encode(JSON.stringify({look,clip,T:tt,N,par,bind,frames:fr,parts})),L=new Uint32Array([head.length]);
 while(0);const blob=new Blob([L,head,...chunks]);await fetch('/save?n='+look+'-'+clip+'.bin',{method:'POST',body:blob});
 const tex=await rigTex(look,clip,parts.map(p=>{const u=new Uint8Array(off);let z=0;for(const c of chunks){u.set(c,z);z+=c.length}return{pos:new Float32Array(u.buffer,p.pos[0],p.pos[1]),idx:new Uint32Array(u.buffer,p.idx[0],p.idx[1])}}));
 return{tex,mb:+(blob.size/1e6).toFixed(1),parts:parts.map(p=>[p.n,p.ok,p.side,p.tr].join())}};

/* สีจริงของผิว: สามเหลี่ยมละช่อง (ขนาดตามพื้นที่) บนแผ่น 4096² → <look>-<clip>.tex (json ตำแหน่งช่อง + rgba) · เรียกหลัง rigBake ในท่าเดียวกัน */
window.rigTex=async(look,clip,parts,DEN=170)=>{const T=THREE,{R,girl,scene}=__x,W=parts.reduce((s,p)=>s+p.idx.length/3,0)>6e5?8192:4096;/* ผมเส้นเยอะ = แผ่นใหญ่ขึ้น ไม่งั้นเสื้อเหลือช่องละจุด */rigShot(look,clip,0,0,.05);girl.updateMatrixWorld(true);
 const M=[];girl.traverseVisible(o=>{if(o.isMesh)M.push(o)});const vis=[];scene.traverse(o=>{if((o.isMesh||o.isLine||o.isPoints)&&o.visible)vis.push(o)});
 const cells=[];parts.forEach((p,pi)=>{const n=p.idx.length/3;for(let i=0;i<n;i++){let e=0;for(let c=0;c<3;c++){const a=p.idx[i*3+c]*4,b=p.idx[i*3+(c+1)%3]*4;e=Math.max(e,Math.hypot(p.pos[a]-p.pos[b],p.pos[a+1]-p.pos[b+1],p.pos[a+2]-p.pos[b+2]))}
  for(let c=0;c<3;c++){const v=p.idx[i*3+c]*4;if(!(p.pos[v+3]>.5)||p.sk?.(v/4))e=0}const y=p.pos[p.idx[i*3]*4+1];cells.push([Math.min(256,Math.max(4,Math.ceil((e||0)*DEN*(y>6.6?2.2:1))+3)),pi,i])}});
 let k=1,at;for(;;){const s=cells.map(c=>[Math.max(4,Math.round(c[0]*k)),c]).sort((a,b)=>b[0]-a[0]);let x=0,y=0,h=0;at=parts.map(p=>new Uint16Array(p.idx.length));let ok=true;for(const[z,c]of s){if(x+z>W){x=0;y+=h;h=0}if(!h)h=z;if(y+z>W){ok=false;break}at[c[1]].set([x,y,z],c[2]*3);x+=z}if(ok)break;k*=.92}
 const rt=new T.WebGLRenderTarget(W,W,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:false});rt.texture.encoding=T.sRGBEncoding;
 const cam=new T.PerspectiveCamera(20,1,.1,100);cam.position.set(0,6,16);cam.lookAt(0,5,0);cam.updateMatrixWorld();
 /* ถ่าย 2 ด้าน: ไฟ+แสงขอบหมุนตามกล้อง ถ่ายด้านเดียว = หลังซีดเป็นสีแสงขอบ → ด้านหลังใช้ภาพจากกล้องหลัง ผสมตามทิศของสามเหลี่ยม */
 const ac=R.autoClear,shots=[];for(const back of[0,1]){if(back){rigShot(look,clip,0,Math.PI,.05);girl.updateMatrixWorld(true);cam.position.z=-16;cam.lookAt(0,5,0);cam.updateMatrixWorld()}
 const bg=scene.background;scene.background=null;R.setRenderTarget(rt);R.setClearColor(0,0);R.clear();R.autoClear=false;
 M.forEach((o,pi)=>{const p=parts[pi],g0=o.geometry,m0=o.material,m=p.idx.length,g=new T.BufferGeometry();
  for(const q in g0.attributes){const a=g0.attributes[q],s=a.itemSize,A=a.isInterleavedBufferAttribute?Float32Array:a.array.constructor,out=new A(m*s);for(let i=0;i<m;i++)for(let j=0;j<s;j++)out[i*s+j]=a.isInterleavedBufferAttribute?a.getComponent(p.idx[i],j):a.array[p.idx[i]*s+j];g.setAttribute(q,new T.BufferAttribute(out,s,a.normalized))}
  const gr=new Float32Array(m*2);for(let i=0;i<m/3;i++){const[x,y,z]=at[pi].subarray(i*3,i*3+3),f=v=>v/W*2-1;gr.set([f(x+.5),f(y+.5),f(x+z-1.5),f(y+.5),f(x+.5),f(y+z-1.5)],i*6)}g.setAttribute('aGrid',new T.BufferAttribute(gr,2));
  const ob=m0.onBeforeCompile,ck=m0.customProgramCacheKey,keep=[m0.blending,m0.depthTest,m0.depthWrite,m0.side,m0.transparent];
  m0.onBeforeCompile=function(s,r){ob.call(this,s,r);const e=(c,t)=>{const i=c.lastIndexOf('}');return c.slice(0,i)+t+'}'};s.vertexShader='attribute vec2 aGrid;\n'+e(s.vertexShader,'gl_Position=vec4(aGrid,0.,1.);')};
  m0.customProgramCacheKey=function(){return'tx'+ck.call(this)};m0.blending=T.NoBlending;m0.depthTest=m0.depthWrite=false;m0.needsUpdate=true;
  const fc=o.frustumCulled;o.frustumCulled=false;o.geometry=g;for(const v of vis)if(v!==o)v.layers.disable(0);
  R.render(scene,cam);for(const v of vis)v.layers.enable(0);o.geometry=g0;o.frustumCulled=fc;m0.onBeforeCompile=ob;m0.customProgramCacheKey=ck;[m0.blending,m0.depthTest,m0.depthWrite,m0.side,m0.transparent]=keep;m0.needsUpdate=true});
 const px=new Uint8Array(W*W*4);R.readRenderTargetPixels(rt,0,0,W,W,px);R.setRenderTarget(null);R.autoClear=ac;scene.background=bg;shots.push(px)}rt.dispose();
 const[b,b2]=shots;parts.forEach((p,pi)=>{for(let i=0;i<p.idx.length/3;i++){const[A,B,C]=[0,1,2].map(c=>p.idx[i*3+c]*4),q=p.pos,u=[0,1,2].map(j=>q[B+j]-q[A+j]),v=[0,1,2].map(j=>q[C+j]-q[A+j]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n)||1;let w=Math.min(1,Math.max(0,(.12-n[2]/l)/.5));w=w*w*(3-2*w);if(!(w>0))continue;
  const[x,y,z]=at[pi].subarray(i*3,i*3+3);for(let Y=y;Y<y+z;Y++)for(let X=x;X<x+z;X++){const o=(Y*W+X)*4;for(let c=0;c<4;c++)b[o+c]=b[o+c]*(1-w)+b2[o+c]*w}}});
 const head=new TextEncoder().encode(JSON.stringify({W,n:at.map(a=>a.length)}));await fetch('/save?n='+look+'-'+clip+'.tex',{method:'POST',body:new Blob([new Uint32Array([head.length]),head,...at,b])});return{cells:cells.length,k:+k.toFixed(2)}};
