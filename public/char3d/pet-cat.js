// สร้างโดย cat-3d/mkpet.cjs — อย่าแก้ตรงนี้
window.petCat=async H=>{const B0=new Uint8Array(H.data),hl=new DataView(H.data).getUint32(0,true),Z=JSON.parse(new TextDecoder().decode(B0.subarray(4,4+hl))),D=Z.j;{const B=B0.subarray(4+hl),N=Z.n[0],X=new ArrayBuffer(Z.n[2]),F=new Float32Array(X),I=new Uint32Array(X);let r=0,e=0;const g=w=>{let v=B[r]|B[N+r]<<8;r++;if(w)v|=B[2*N+e++]<<16;return v&1?-(v+1)/2:v/2};D.parts.forEach((p,k)=>{const o=p.v/4;for(let c=0;c<p.s;c++){let q=0;const S=Z.m[k][c];for(let i=0;i<p.n;i++){q+=g();F[o+i*p.s+c]=q/S}}});D.parts.forEach(p=>{let q=0;const o=p.i/4;for(let i=0;i<p.c;i++){q+=g(1);I[o+i]=q}});for(const k in Z.i){const t=k.split('.'),[ty,a,l]=Z.i[k];D[t[0]][t[1]]=URL.createObjectURL(new Blob([B.subarray(a,a+l)],{type:ty}))}D.BIN=X}
await H.warm?.(Z.w);
const T=THREE,U=1/400,bin=D.BIN,R=H.R;const S=new T.Scene(),C=new T.PerspectiveCamera(10,1,.1,60);
const ST={on:{bow:1,cap:1,top:1,skirt:1,tailbow:1,star:1,cheekstar:1},col:{fur:'#fffdfd',eye:'#ff00f2',rib:'#fb48cf',skirt:'#a8479a',top:'#ffffff'},bg:'#dfe6f2',mood:'normal',pace:1};
// ---- หน้า: ตาและปากตัดจากภาพต้นแบบ (พิกัดภาพต้นแบบ 2000x1397 → หน่วยตัวแมว)
const FW=H.face||2048,FH=Math.round(FW*1263/2048),fc=document.createElement('canvas');fc.width=FW;fc.height=FH;const g=fc.getContext('2d');const FT=new T.CanvasTexture(fc);FT.anisotropy=8;FT.premultiplyAlpha=false;
const X0=-300,X1=300,Y0=130,Y1=500,RG=D.reg; // RG: ox,sx,oy,sy
const P=(pts,close=1)=>{g.beginPath();g.moveTo(...pts[0]);const n=pts.length;for(let i=0;i<(close?n:n-1);i++){const a=pts[(i-1+n)%n],b=pts[i],c=pts[(i+1)%n],d=pts[(i+2)%n],o=!close&&i===0?b:a,e=!close&&i===n-2?c:d,k=b[2]?0:1/6,l=c[2]?0:1/6;g.bezierCurveTo(b[0]+(c[0]-o[0])*k,b[1]+(c[1]-o[1])*k,c[0]-(e[0]-b[0])*l,c[1]-(e[1]-b[1])*l,c[0],c[1])}if(close)g.closePath()};
const el=(x,y,a,b,r=0)=>{g.beginPath();g.ellipse(x,y,a,b,r,0,7);g.fill()};
const mix=(a,b,t)=>{const h=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)),p=h(a),q=h(b);return '#'+p.map((v,i)=>Math.round(v+(q[i]-v)*t).toString(16).padStart(2,'0')).join('')};
const load=u=>new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=j;i.src=u});let EI=null;const EX=D.eye.x,EY=D.eye.y,EW=D.eye.w,EH=D.eye.h,ATX={value:null},RWX={value:null},MKX={value:null},FUX={value:null},SIX={value:null},ABX={value:null},CBX={value:null},FBX={value:null},SBX={value:null};
let IMG=Promise.all([load(D.eye.src),load(D.atlas.src),load(D.atlas.raw),load(D.atlas.mask),load(D.atlas.full),load(D.atlas.sil),load(D.B.atlas),load(D.B.mask),load(D.B.full),load(D.B.sil)]).then(([e,...a])=>{EI=e;[ATX,RWX,MKX,FUX,SIX,ABX,CBX,FBX,SBX].forEach((u,i)=>{const t=new T.Texture(a[i]);t.anisotropy=8;t.needsUpdate=true;u.value=t;t.flipY=false;t.generateMipmaps=true;t.generateMipmaps=i!==2&&i!==4&&i!==6;t.minFilter=i===2||i===4||i===6?T.LinearFilter:T.LinearMipmapLinearFilter});fk=''});
let fk='';function face(bl,gx,gy,mouth,happy,brow){if(!EI)return;UN.uMo.value=1;UN.uEy.value=bl>.02||happy>.5||ST.col.eye!==def0.eye?1:0;const key=[bl.toFixed(2),gx.toFixed(1),gy.toFixed(1),mouth.toFixed(2),happy.toFixed(2),ST.col.eye].join();if(key===fk)return;fk=key;
g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,FW,FH);const k=FW/(X1-X0);g.setTransform(RG.sx*k,0,0,RG.sy*k,(RG.ox-X0)*k,(Y1-RG.oy)*k);g.lineCap=g.lineJoin='round';const dk='#4a1f38',img=(dx=0,dy=0)=>g.drawImage(EI,EX+dx,EY+dy,EW,EH);
for(const s of[1,-1]){g.save();const M=s>0?956:947,mx=x=>M+s*(x-956);const box=()=>{g.beginPath();g.rect(s>0?985:600,700,s>0?330:315,290);g.clip()};box();
 const drop=x=>{const u=(x-1130)/140;return bl*(134-Math.min(1.3,u*u)*46)},lo=[[1000,846],[1020,834],[1052,812],[1092,799],[1140,794],[1188,800],[1222,812],[1290,850]];
 if(happy>.5){g.strokeStyle=dk;g.lineWidth=15;P([[mx(1022),912],[mx(1062),868],[mx(1120),850],[mx(1178),866],[mx(1224),908]],0);g.stroke();g.lineWidth=7;for(const q of[[1200,884,1236,868],[1216,900,1250,894]]){g.beginPath();g.moveTo(mx(q[0]),q[1]);g.lineTo(mx(q[2]),q[3]);g.stroke()}g.restore();continue}
 if(bl>.86){g.fillStyle='#53203e';g.beginPath();g.moveTo(mx(1006),872);g.bezierCurveTo(mx(1050),930,mx(1180),936,mx(1252),862);g.bezierCurveTo(mx(1262),858,mx(1276),852,mx(1284),842);g.bezierCurveTo(mx(1282),866,mx(1270),878,mx(1256),888);g.bezierCurveTo(mx(1270),888,mx(1282),884,mx(1290),878);g.bezierCurveTo(mx(1280),900,mx(1262),908,mx(1240),908);g.bezierCurveTo(mx(1246),914,mx(1256),918,mx(1262),918);g.bezierCurveTo(mx(1240),928,mx(1226),924,mx(1214),922);g.bezierCurveTo(mx(1150),956,mx(1046),946,mx(1006),872);g.fill();g.restore();continue}
 g.save();if(bl>0){g.beginPath();lo.forEach((q,i)=>g[i?'lineTo':'moveTo'](mx(q[0]),q[1]+drop(q[0])));g.lineTo(mx(1290),1010);g.lineTo(mx(1000),1010);g.closePath();g.clip()}
 img();const cx=s>0?1112:799,cy=870,iris=(e=0)=>{g.beginPath();for(let i=0;i<=90;i++){const a=i/90*6.2832,c=Math.cos(a),q=Math.sin(a);g.lineTo(cx+Math.sign(c)*Math.abs(c)**.8*((s>0?97:88)+e),cy+Math.sign(q)*Math.abs(q)**.8*(82+e))}g.closePath()};
 const mv=Math.hypot(gx,gy);if(mv>.4){const sc=[[1021,846],[1017,880],[1023,922],[1040,944],[1084,953],[1140,952],[1188,934],[1211,894],[1221,846],[1216,818],[1186,802],[1130,797],[1066,806]];g.save();P(sc.map(q=>[mx(q[0]),q[1]]));g.clip();iris(5);g.fillStyle='#fdf5fc';g.fill();g.translate(gx,gy);iris();g.clip();img();g.restore()}
 if(ST.col.eye!==def0.eye){g.save();iris(3);g.clip();g.globalCompositeOperation='source-atop';g.save();g.globalCompositeOperation='hue';g.fillStyle=ST.col.eye;g.fillRect(cx-120,cy-110,240,230);g.restore();g.restore()}
 g.restore();
 if(bl>0){const n=26,x0=1000,x1=1290;for(let i=0;i<n;i++){const a=x0+(x1-x0)*i/n,b=x0+(x1-x0)*(i+1)/n,m=(a+b)/2;const L=lo.findIndex(q=>q[0]>m),u=lo[Math.max(0,L-1)],v=lo[L]||u,y=u[1]+(v[1]-u[1])*((m-u[0])/((v[0]-u[0])||1))+9;g.save();g.beginPath();g.rect(Math.min(mx(a),mx(b))-.6,700,Math.abs(mx(b)-mx(a))+1.2,y-700+drop(m));g.clip();img(0,drop(m));g.restore()}}
 g.restore()}
 g.save();g.translate(D.mou[0]+2.5,D.mou[1]-8);g.lineWidth=3;g.strokeStyle='#4a1530';
 if(mouth>.04){const m=mouth,D=7+30*m,hole=()=>{g.beginPath();g.moveTo(-24,4);g.bezierCurveTo(-17,10,-5,9,0,1);g.bezierCurveTo(5,9,17,10,24,4);g.bezierCurveTo(24,12+12*m,13,D,0,D);g.bezierCurveTo(-13,D,-24,12+12*m,-24,4);g.closePath()};
  hole();const q=g.createLinearGradient(0,2,0,D);q.addColorStop(0,'#9c2349');q.addColorStop(1,'#c8436a');g.fillStyle=q;g.fill();
  g.save();g.clip();g.fillStyle='#ff9db6';g.beginPath();g.ellipse(-7,D+2,12,15*m,0,0,7);g.ellipse(7,D+2,12,15*m,0,0,7);g.fill();g.restore();hole();
  g.strokeStyle='#4a1530';g.lineWidth=2.8;g.stroke();g.lineWidth=4;g.beginPath();g.moveTo(-37,-7);g.bezierCurveTo(-33,8,-7,14,0,0);g.bezierCurveTo(7,14,33,8,37,-7);g.moveTo(0,0);g.lineTo(0,-6);g.stroke()}
 else{g.beginPath();g.moveTo(0,-4);g.lineTo(0,1);g.moveTo(-14,7);g.quadraticCurveTo(-6,6,0,0);g.quadraticCurveTo(6,6,14,7);g.stroke();g.fillStyle='#4a1530';el(-14,7,3,2.6);el(14,7,3,2.6)}g.restore();
 FT.needsUpdate=true}
const def0={...ST.col};
// ---- เนื้อวัสดุ
const col=()=>({value:new T.Color()}),UN={uT:{value:0},uL:{value:new T.Vector3()},uFace:{value:FT},uAt:ATX,uRw:RWX,uFu:FUX,uMk:MKX,uAb:ABX,uCb:CBX,uFuB:FBX,uKsB:{value:new T.Vector2()},uKB:{value:new T.Vector2()},uMo:{value:0},uPaw:{value:0},uK:{value:0},uKb:{value:0},uSd:{value:1},uTail:{value:0},uTf:{value:0},cFur:col(),cRib:col(),cSk:col(),cTop:col(),uOw:{value:.0095},uId:{value:0},uDye:{value:new T.Vector4()},uWear:{value:new T.Vector2()},uKs:{value:new T.Vector2()},uDr:{value:1},uSn:{value:0},uCh:{value:(()=>{const n=512,a=new Float32Array(n*32);D.chin.forEach((o,j)=>o.r.forEach((v,i)=>{a[(j*n+i)*4]=v;a[(j*n+i)*4+1]=o.h}));const t=new T.DataTexture(a,n,8,T.RGBAFormat,T.FloatType);t.needsUpdate=true;return t})()},uWi:{value:new T.Vector3(.5,0,0)},uWt2:{value:0},uTw:{value:0},uMg:{value:0},uFd:{value:0},uEy:{value:0}};
const VS=`uniform vec3 uBc;uniform vec2 uBs;uniform float uFw,uK,uKb,uSd,uM,uFv[4],uYw,uBi;uniform mat4 uRig;uniform vec4 uUV[8],uUB[2],uWb;uniform float uFb,uFvB,uYb;uniform vec2 uKsB;varying vec2 vB;
#ifdef MORPH
attribute vec3 mt,mn;
#endif
attribute vec3 mg;uniform float uMg,uWt2;uniform vec3 uWi;attribute vec4 fa,fb,fc,fd;uniform vec4 uWt;uniform vec2 uKs;attribute float ao,wt;attribute vec3 on;uniform float uPaw,uTail,uTf,uT,uOw;varying vec3 vN,vP,vV,vR;varying vec2 vU;varying float vA,vW,vF,vRy;varying vec4 vX,vY;
float FDZ(vec2 q){vec2 a=(q-vec2(-.020,.708))/vec2(.100,q.y>.708?.070:.115),b=(q-vec2(0.,1.20))/vec2(.42,.17),c=(q-vec2(0.,.90))/vec2(.10,.07),e=(q-vec2(0.,.63))/vec2(.30,.085);return .060*exp(-dot(a,a))+.050*exp(-dot(b,b))-.012*exp(-dot(c,c))+.012*exp(-dot(e,e));}
mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}mat3 ry(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);}
void main(){vec3 p=position,n=normal,o=on,m0=vec3(0.);
#ifdef MORPH
m0=mt;p+=mt*uM;n=normalize(mix(n,mn,uM)+1e-5);o=normalize(mix(o,mn,uM)+1e-5);
#endif
vec4 a0=vec4(position+m0*uFv[0],1.),a1=vec4(position+m0*uFv[1],1.),a2=vec4(position+m0*uFv[2],1.),a3=vec4(position+m0*uFv[3],1.);
vX=vec4(dot(uUV[0],a0),dot(uUV[2],a1),dot(uUV[4],a2),dot(uUV[6],a3));vY=vec4(dot(uUV[1],a0),dot(uUV[3],a1),dot(uUV[5],a2),dot(uUV[7],a3));vX+=fa*uKs.x;vY+=fb*uKs.y;float bx=dot(fc,uWb),by=dot(fd,uWb);{vec4 b=vec4(position+m0*uFvB,1.);vB=vec2(dot(uUB[0],b)+bx*uKsB.x,dot(uUB[1],b)+by*uKsB.y);}
#ifdef HEAD
{float z0=p.z,k=smoothstep(.05,.40,z0);p.z+=k*FDZ(p.xy);float h=.004,gx=(FDZ(p.xy+vec2(h,0.))-FDZ(p.xy-vec2(h,0.)))/(2.*h),gy=(FDZ(p.xy+vec2(0.,h))-FDZ(p.xy-vec2(0.,h)))/(2.*h);vec3 gg=vec3(gx,gy,0.)*k;o=normalize(o-gg*max(o.z,0.));{vec2 j=vec2(p.x/.34,(z0-.47)/.20);p.y-=.050*exp(-dot(j,j))*smoothstep(.74,.60,p.y);}}
#endif
#ifdef CEN
p=CEN+(p-CEN)*(SCL);
#endif
p=(uRig*vec4(p,1.)).xyz;n=mat3(uRig)*n;o=mat3(uRig)*o;{p+=vec3(cos(uYb)*bx,-by,-sin(uYb)*bx)*uFb/400.;vec4 q=fa*uWt*(1.-uFb)/400.,q2=fb*(1.-uFb);
#ifdef BB
p+=vec3(cos(uYw),0.,-sin(uYw))*(q.x+q.w)+vec3(-q.z,-dot(q2,uWt)/400.,-q.y);{vec3 bx=mat3(uRig)*vec3(1.,0.,0.),bq=p-uBc;float X=dot(bq,bx),bt=smoothstep(.04,.34,-bq.y),bw=smoothstep(.07,.32,abs(X))*(1.-bt);p+=bx*uBs.x*bt*.16;p.y+=uBs.y*(bt*.07+bw*.11);p+=bx*sign(X)*uBs.y*bt*.05;}
#else
p+=vec3(q.x-q.z,-dot(q2,uWt)/400.,q.w-q.y)*uFw;
#endif
}
vP=p;vRy=position.y*400.;vU=uv;vA=ao;vW=wt;vR=n;
#ifdef TAIL
float t=wt;float k=smoothstep(.45,1.,t);float a=(uTail*.10)*smoothstep(.1,.9,t);p.y+=k*k*uTf*.42;p.xz+=vec2(-.05,.02)*k*uTf;p.x+=a*k;p.y+=max(0.,sin(uT*1.3-t*5.))*.012*k;
#else
if(uPaw!=0.&&wt>0.){vec3 v=vec3(.155,.5,.095);float w=wt*uPaw;mat3 m=ry(w*.62)*rx(-w*1.3);p=m*(p-v)+v;n=m*n;o=m*o;}
#endif
#if MAT==3
{float h=smoothstep(.05,1.,uv.y);h*=h;float a=atan(p.x,p.z+.1);vec3 o2=normalize(vec3(sin(a),.12,cos(a)));float w=sin(uWt2*3.1-a*3.+p.y*4.)*.6+sin(uWt2*4.7+a*5.)*.4;p+=h*(o2*(.016+.028*w)*(.6+.5*length(uWi.xz))+vec3(uWi.x*.026,max(0.,-uWi.y)*.04+.012*w,uWi.z*.026));}
#endif
#ifdef COLLAR
{float h=smoothstep(.35,1.,uv.y);p+=normalize(o+vec3(0.,.4,0.))*h*h*(.016+.022*sin(uWt2*2.9+p.x*9.-p.z*5.))*(.5+.6*length(uWi.xz));}
#endif
#ifdef BLOUSE
{float w=sin(uWt2*2.3+p.x*8.+p.y*11.+p.z*6.);p+=o*(.006+.0085*w)*smoothstep(.62,.40,p.y)*(.6+.5*length(uWi.xz));}
#endif
#ifdef NECK
{float h=smoothstep(.02,.26,NKY-p.y);p+=vec3(uWi.x*.045+.020*sin(uWt2*3.3+p.y*12.),h*max(0.,-uWi.y)*.03,abs(uWi.z)*.010+.008*sin(uWt2*2.7+p.y*14.)+.006)*h*h;}
#endif
p+=mg*uMg;
vec4 q=modelViewMatrix*vec4(p,1.);vN=normalize(normalMatrix*n);
#ifdef FLUFF
vec3 c=normalize(p-vec3(0.,FLUFF,0.));vF=dot(normalize(normalMatrix*c),normalize(-q.xyz));
#else
vF=0.;
#endif
#ifdef OUTL
vec3 e=normalize(normalMatrix*o);
#ifdef CEN
e*=SCL;
#endif
q.xyz+=e*uOw*OUTL;q.xy*=(q.z-OUTZ)/q.z;q.z-=OUTZ;
#endif
float bi=BIAS;
#ifdef BB
bi+=uBi;
#endif
q.xy*=(q.z+bi)/q.z;q.z+=bi;vV=-q.xyz;gl_Position=projectionMatrix*q;}`;
const FS=`precision highp float;uniform vec3 uCl;uniform vec2 uKs;uniform vec3 uL,cFur,cRib,cSk,cTop,uIc;uniform float uPaw,uT,uK,uSd,uId,uDr,uEy,uSn,uFd,uRt;uniform sampler2D uCh;uniform float uBv;uniform vec4 uVw,uHas,uBx[4],uDye,uBb;uniform vec3 uDb;uniform vec4 uSb;uniform float uEB,uHb,uMo;uniform sampler2D uAb,uCb,uFuB;uniform vec2 uKB;varying vec2 vB;uniform sampler2D uFace,uAt,uRw,uMk,uFu;uniform float uNr,uFr;uniform vec4 uSo[4];uniform vec2 uKi;varying vec3 vN,vP,vV,vR;varying vec2 vU;varying float vA,vW,vF,vRy;uniform vec2 uWear;varying vec4 vX,vY;
vec3 dye(vec3 c,vec3 d,vec3 t){float m=max(c.r,max(c.g,c.b)),k=m-min(c.r,min(c.g,c.b)),s=k/max(m,.01);float l=dot(c,vec3(.3,.5,.2))/dot(d,vec3(.3,.5,.2));return mix(c,min(t*l,1.),smoothstep(.12,.4,s));}
vec2 cl(int i){vec4 b=i==0?uBx[0]:i==1?uBx[1]:i==2?uBx[2]:uBx[3];vec2 q=i==0?vec2(vX.x,vY.x):i==1?vec2(vX.y,vY.y):i==2?vec2(vX.z,vY.z):vec2(vX.w,vY.w);return clamp(q,b.xy,b.zw);}
vec3 tx(int i,float x,float y){vec4 b=i==0?uBx[0]:i==1?uBx[1]:i==2?uBx[2]:uBx[3];return texture2D(uAt,clamp(vec2(x,y),b.xy,b.zw)).rgb;}
#if (MAT==0&&!defined(HEAD))||MAT==2||MAT==3||MAT==5
float h2(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
float ln(float d,float w){float a=fwidth(d)+1e-5;return 1.-smoothstep(w-a,w+a,abs(d));}

vec3 clean(vec3 N,vec3 V,float d,vec3 p){float ao=smoothstep(.18,.86,vA),l=d*mix(.52,1.,ao);float s1=smoothstep(.47,.64,l),s2=smoothstep(.24,.42,l);vec3 c;vec3 sh=vec3(.885,.815,.915),dp=vec3(.76,.66,.82);
#if MAT==0
c=cFur;float st=ns(vec2(p.x*.09+p.z*.09,p.y*.022))*.6+ns(vec2(p.x*.2-p.z*.2,p.y*.05))*.4;l+=(st-.5)*.06;s1=smoothstep(.44,.66,l);s2=smoothstep(.20,.42,l);
#ifdef TAIL
c=mix(c,c*vec3(1.,.87,.86),smoothstep(.74,1.,vW)*(.3+.5*smoothstep(.5,-.7,vR.y))+smoothstep(.05,-.9,vR.y)*.25);
#else
c=mix(c,c*vec3(1.,.885,.885),smoothstep(62.,8.,p.y)*.8);
#ifdef LEG
{float ax=abs(p.x+5.);float t=max(ln(ax-38.,.95),ln(ax-62.,.95))*smoothstep(33.,26.,p.y)*step(.35,vR.z);c=mix(c,vec3(.36,.12,.28),t*.7);}
#endif
#endif
c*=mix(dp,mix(sh,vec3(1.),s1),s2);
#elif MAT==2
c=cTop;c*=mix(vec3(.77,.69,.86),mix(vec3(.90,.855,.96),vec3(1.),s1),s2);
#ifdef COLLAR
float v=vU.y;float a=max(ln(v-.70,.012),ln(v-.82,.012));c=mix(c,c*vec3(.95,.92,.99),.35);c=mix(c,vec3(.62,.38,.68)*mix(.8,1.,s1),a);
#endif
#ifdef CUFF
c*=vec3(.98,.965,.995);c=mix(c,vec3(.62,.42,.74),max(ln(p.y-(p.y>0.?52.:0.),.9),ln(p.y-76.,.9)));
#endif
#ifdef PLACKET
float x=vU.x,v=vU.y;float r=ln(fract(v*19.)-.5+.18*sin(x*14.),.05)*step(.24,abs(x));c=mix(c,vec3(.72,.62,.8),r*.6+ln(abs(x)-.24,.02)*.7);vec2 b=vec2(x*32.,(fract(v*7.9+.15)-.5)*21.5);float bd=length(b);c=mix(c,vec3(.5,.28,.52),1.-smoothstep(4.4,5.2,bd));c=mix(c,vec3(1.,.97,1.),1.-smoothstep(3.,3.7,bd));float sk=smoothstep(.605,.615,v);float pf=fract(x*3.2+.5);c=mix(c,cSk*mix(.62,1.08,smoothstep(0.,.5,pf))*mix(.7,1.,s1),sk);c=mix(c,vec3(.3,.08,.24),ln(v-.61,.006));
#endif
#elif MAT==3
float f=fract(vU.x);c=cSk*mix(.62,1.12,smoothstep(.0,.55,f))*mix(1.,.86,smoothstep(.8,1.,f));c=mix(c,cSk*.38,(1.-smoothstep(.0,.05,f))*smoothstep(.05,.2,vU.y));c*=mix(vec3(.62,.55,.7),mix(vec3(.82,.76,.88),vec3(1.),s1),s2);c=mix(c,cSk*.55,1.-smoothstep(.0,.03,abs(vU.y-.93)));
#elif MAT==5
if(uDye.w>.5){c=cRib*mix(vec3(.66),mix(vec3(.85),vec3(1.),s1),s2);}else{c=mix(cRib,vec3(1.,.80,.95),.56);c*=mix(vec3(.72,.42,.68),mix(vec3(.9,.7,.9),vec3(1.),s1),s2);}
#endif
return c;}
#endif
void main(){if(uFd>0.&&uRt>.5&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<uFd)discard;
#ifdef BODY
vec3 b=vP*400.;if(uWear.x>.5){vec2 u=normalize(b.xz-vec2(4.,-52.));if(b.y>48.+pow(max(-u.y,0.),1.4)*56.&&(uWear.y>.5||b.y<136.))discard;}if(uWear.y>.5&&b.y>104.+smoothstep(20.,-150.,b.z)*30.)discard;
#endif
#ifdef LEG
if(uWear.y>.5&&vR.x<9.&&vRy>84.)discard;
#endif
#if MAT!=7&&MAT!=9
// ใกล้มุมของภาพแบบ: ตัดขอบและใช้เส้น/สีจากภาพแบบตรง ๆ
int iv=0;float vm=uVw.x,ih=uHas.x;if(uVw.y>vm){vm=uVw.y;iv=1;ih=uHas.y;}if(uVw.z>vm){vm=uVw.z;iv=2;ih=uHas.z;}if(uVw.w>vm){vm=uVw.w;iv=3;ih=uHas.w;}float sv=smoothstep(.978,.986,vm)*step(.0005,ih)*(1.-uFr);vec2 rq=cl(iv);vec2 bq=clamp(vB,uBb.xy,uBb.zw);float sb=uEB*(1.-uFr);vec4 mb=texture2D(uCb,bq);
#if MAT==3||MAT==2
if(iv==2){vec3 r=vP-uCl;vec3 e=r*((-.42-vP.z)/r.z);rq+=vec2(-e.x*uKs.x,-e.y*uKs.y)*400.;}
#endif
vec4 m4=texture2D(uMk,rq);float mk=uDr>.5?m4.g:m4.r;
float chin=0.;
#ifdef HEAD
float hcn=1.;if(uSn>.5&&uId<.5&&max(sv,sb)>.5){vec4 b=sb>.5?uBb:iv==0?uBx[0]:iv==1?uBx[1]:iv==2?uBx[2]:uBx[3];vec2 h=((sb>.5?bq:rq)-b.xy)/(b.zw-b.xy);vec4 K=texture2D(uCh,vec2(h.x,(sb>.5?uBv+4.5:float(iv)+.5)/8.));float kd=(h.y-K.r)*K.g;if(kd>0.)discard;chin=smoothstep(-7.5,-5.,kd);hcn=mix(smoothstep(.55,.95,sb>.5?mb.b:m4.r),1.,smoothstep(sb>.5?-45.:-25.,sb>.5?-65.:-40.,kd));}
#endif
#ifdef BB
if(uNr<.5)mk=m4.r>.75?1.:m4.r*.33;
#endif
float ca=1.;if(sb>.5&&uId<.5){vec2 fw=fwidth(bq)*uKB;if(max(fw.x,fw.y)>14.)discard;float m=mb.g;
#ifdef BB
if(uNr<.5)m=mb.b;
#endif
ca=clamp((m-.25)/clamp(fwidth(m),.02,.3)+.5,0.,1.);if(ca<.02)discard;}else if(sv>.5&&uId<.5){vec2 fw=fwidth(rq)*uKi;if(max(fw.x,fw.y)>14.)discard;float mq=mk;ca=clamp((mq-.25)/clamp(fwidth(mq),.02,.3)+.5,0.,1.);if(ca<.02)discard;}
#endif
#ifdef NECK
if(uId<.5&&uFr<.5&&(max(uVw.x,max(uVw.y,uVw.w))>.982||sb>.5))discard;
#endif
#ifdef OUTL
if(uId>0.)discard;
#if MAT!=7&&MAT!=9
#ifdef HEAD
if(sv>.5||sb>.5)discard;
#else
if(sv>.5||sb>.5)discard;
#endif
#endif
vec3 oc=vec3(.29,.055,.21);
#ifdef FLUFF
float ft=smoothstep(.10,.5,vF);oc=mix(oc,vec3(.80,.72,.84),ft);if(vF>.7)discard;
#endif
gl_FragColor=vec4(oc,1.);
#else
if(uId>1.5){gl_FragColor=vec4(vP/2.4+vec3(.5,0.,.5),1.);return;}if(uId>0.){gl_FragColor=vec4(uIc,1.);return;}
vec3 N=normalize(vN),V=normalize(vV);if(!gl_FrontFacing)N=-N;float d=dot(N,uL)*.5+.5;vec3 p=vP*400.,c;
#if MAT==7
float q=smoothstep(.15,.95,d);c=mix(vec3(.90,.62,.08),vec3(1.,.93,.30),q);c=mix(c,vec3(1.,1.,.80),smoothstep(.88,.99,d)*.7);c=mix(c,vec3(.55,.28,.10),(vU.x>.9?.6:0.));
#elif MAT==9
c=mix(vec3(1.,.96,.97),vec3(.96,.56,.62),smoothstep(.1,-.45,N.y));
#else
vec3 R=normalize(vR);vec4 nd=max(vec4(R.z,R.x,-R.z,-R.x),0.),v4=uVw*uVw;v4*=v4;vec4 w=nd*nd*(v4+.015)+v4*v4*.02+1e-5;w*=uHas;
#ifdef HEAD
float mz=smoothstep(150.,204.,p.z)*(1.-smoothstep(334.,344.,p.y));w.yw*=mix(vec2(1.),smoothstep(.979,.988,uVw.yw),mz);
#endif
w=w*w;w/=w.x+w.y+w.z+w.w;
c=tx(0,vX.x,vY.x)*w.x+tx(1,vX.y,vY.y)*w.y+tx(2,vX.z,vY.z)*w.z+tx(3,vX.w,vY.w)*w.w;
float ez=0.;
#ifdef HEAD
{float k=uK;vec3 a=vec3(abs(p.x+4.),p.y,p.z),b=mix(vec3(172.,284.,150.),vec3(200.,316.,112.),k);vec3 e=(a-b)/mix(vec3(75.,46.,78.),vec3(90.,58.,82.),k);float s=exp(-dot(e,e)*1.5)*.85;c*=mix(vec3(1.),vec3(1.,.775,.765),s);}
#endif
#ifdef HEAD
if(iv==1||iv==3){vec2 k=vec2((p.z-140.)/72.,(p.y-410.)/86.);ez=1.-smoothstep(.85,1.,dot(k,k));}
#endif
vec3 rc;if(uDr*uNr>.5){vec2 o=iv==0?uSo[0].xy:iv==1?uSo[1].xy:iv==2?uSo[2].xy:uSo[3].xy;vec2 X=rq*uKi+o;rc=texture2D(uFu,(X+vec2(iv==1||iv==3?760.:0.,iv>1?1000.:0.))/vec2(1520.,2000.)).rgb;}else rc=texture2D(uRw,rq).rgb;float cn=1.;
#ifdef HEAD
if(sb>.5)cn=hcn;else rc=mix(texture2D(uRw,rq).rgb,rc,hcn);
#endif
c=mix(c,rc,cn*(1.-ez*uEy)*sv*smoothstep(.7,.92,mk));
#ifdef HEAD
float se=ez*(1.-sv)*(1.-uEy)*smoothstep(.79,.82,uK)*step(.2,R.x*uSd);c=mix(c,rc,se);c=mix(c,max(c,vec3(.945,.915,.955)),smoothstep(312.,284.,p.y));
#endif
#ifdef LEG
if(uPaw>.02&&vW>.6){float k=smoothstep(.02,.2,uPaw);c=mix(c,vec3(1.,.972,.98)*mix(.93,1.,d),k*smoothstep(-.25,-.6,R.y));vec2 q=(p.xz-vec2(42.4,120.8))/vec2(40.3,43.3);float e=1.-smoothstep(.36,.42,length((q-vec2(0.,-.22))*vec2(.82,1.05)));for(int i=0;i<4;i++){float a=(float(i)-1.5)*.62;e=max(e,1.-smoothstep(.135,.175,length(q-vec2(sin(a)*.66,cos(a)*.62-.02))));}c=mix(c,vec3(.985,.60,.72),e*k*smoothstep(-.3,-.6,R.y));}
#endif
#if (MAT==0&&defined(HEAD))||MAT==1||MAT==4||MAT==6||MAT==8
{float wb=max(mb.r,1.-cn)*uHb*(1.-sv)*smoothstep(.16,.5,dot(R,uDb));c=mix(c,texture2D(uAb,bq).rgb,wb);}
float eb=0.;
#ifdef HEAD
{vec2 k=vec2((abs(p.x+4.)-125.)/118.,(p.y-362.)/104.);eb=(1.-smoothstep(.85,1.,dot(k,k)))*uEy;vec2 m=vec2((p.x+4.)/60.,(p.y-272.)/46.);eb=max(eb,(1.-smoothstep(.85,1.,dot(m,m)))*uMo);eb*=step(.0,vR.z);}
#endif
if(sb>.5){vec2 X=vB*uKB+uSb.xy;vec3 q=texture2D(uFuB,(X+uSb.zw)/vec2(1920.,2000.)).rgb;c=mix(c,q,cn*(1.-eb)*smoothstep(.7,.92,mb.g));}
#endif
c=mix(c,vec3(.29,.055,.21),chin);
#if (MAT==0&&!defined(HEAD))||MAT==2||MAT==3||MAT==5
c=mix(clean(N,V,d,p),c,sv);{float wb=mb.r*uHb*(1.-sv)*smoothstep(.16,.5,dot(R,uDb));c=mix(c,texture2D(uAb,bq).rgb,wb);}if(sb>.5){vec2 X=vB*uKB+uSb.xy;c=mix(c,texture2D(uFuB,(X+uSb.zw)/vec2(1920.,2000.)).rgb,smoothstep(.7,.92,mb.g));}if(max(sv,sb)>.5||uHb>.5){
#endif
#if MAT==0||MAT==1
c*=mix(vec3(1.),cFur,uDye.x);
#elif MAT==2
c*=mix(vec3(1.),cTop,uDye.y);
#elif MAT==3
if(uDye.z>.5)c=dye(c,vec3(.659,.278,.604),cSk);
#elif MAT==4||MAT==5||MAT==6
if(uDye.w>.5)c=dye(c,vec3(.984,.282,.812),cRib);
#endif
#if (MAT==0&&!defined(HEAD))||MAT==2||MAT==3||MAT==5
}
#endif
#ifdef HEAD
if(sb<.5){float a=(1.-sv)*smoothstep(.79,.82,uK)*step(0.,p.x*uSd+14.);float tr=max(max(p.y-369.,346.+(258.-p.z)*.55-p.y),(244.-p.z)+(p.y-369.)*-.10);c=mix(c,vec3(.29,.055,.21),a*(1.-smoothstep(1.,2.4,tr)));c=mix(c,vec3(1.,.55,.66),a*(1.-smoothstep(-2.6,-1.4,tr)));float zz=p.z-224.,my=p.y-(315.+zz*zz*(zz<0.?.055:.018));c=mix(c,vec3(.29,.055,.21),a*(1.-smoothstep(1.1,2.1,abs(my)))*step(212.,p.z)*step(p.y,323.));}
float kn=uK*smoothstep(4.,46.,p.x*uSd);float z=p.z,f=z>183.?mix(45.,26.,(z-183.)/17.):z>137.?mix(171.,45.,(z-137.)/46.):z>105.?mix(184.,171.,(z-105.)/32.):mix(214.,184.,(z-78.)/27.);f=mix(f,45.+(186.-z)*1.67,uEy);vec2 sq=vec2(-6.+uSd*f,283.+(p.y-342.)*1.015);vec2 fq=mix(p.xy-vec2(0.,60.*uK),sq,kn);
if(vR.z>-.1-kn*.5&&(sb<.5||eb>.01)){vec2 q=(fq-vec2(-300.,130.))/vec2(600.,370.);if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){vec4 t=texture2D(uFace,q);float f=smoothstep(-.1-kn*.5,.12-kn*.5,vR.z)*(1.-kn*smoothstep(228.,246.,abs(fq.x)))*(1.-smoothstep(.78,.80,uK)*step(abs(fq.x),46.)*step(fq.y,372.))*(1.-kn*(1.-smoothstep(20.,34.,(fq.x+6.)*uSd)));{vec2 k=abs(vec2(abs(fq.x+6.)-122.,fq.y-376.)/vec2(74.,66.));t.rgb*=mix(vec3(1.),cFur,uDye.x*smoothstep(.96,1.06,pow(k.x*k.x*k.x+k.y*k.y*k.y,.3333)));}c=mix(c,t.rgb,t.a*f*(1.-ez*(1.-uEy)*sv)*(1.-smoothstep(.79,.82,uK)*(1.-uEy)*step(20.,fq.x*uSd)*step(fq.y,470.)));}}
#endif
#endif
#if MAT!=7&&MAT!=9
gl_FragColor=vec4(c,ca);
#else
gl_FragColor=vec4(c,1.);
#endif
#endif
}`;
const RVL=new T.Vector3();const MI={fur:0,ear:1,cloth:2,cloth2:2,collar:2,placket:2,skirt:3,ribbon:4,thin:5,crown:6,gold:7,plush:8,whisk:9},OW={fluff:.8,bodyf:.6,tailf:.5,earLf:.6,earRf:.6,neckbow:.6,brim:.8,pom:.8,placket:.4,star:.7,cheekstar:.45,cheekstar2:.45};
const root=new T.Group(),head=new T.Group();S.add(root);const PV=new T.Vector3(0,.58,0);head.position.copy(PV);root.add(head);const G={},PT={},PU={},NM=D.parts.map(p=>p.name);
// กลุ่มลาย + ทรงที่ใช้ในแต่ละมุม [หน้า,ซ้าย,หลัง,ขวา]
const LAY=n=>/^(head|fluff)$/.test(n)?'head':/^ear/.test(n)?'ear':/^(body|leg|bodyf)/.test(n)?'body':/^tail(f|)$/.test(n)?'tail':/^(blouse|sl.|cuffs|collar|placket)$/.test(n)?'top':n==='skirt'?'skirt':n==='crown'?'crown':/^(brim|pom)$/.test(n)?'brim':/^(bow|tailbow|neckbow)$/.test(n)?n:null;
const FV=n=>/^(head|tail|tailf)$/.test(n)?[0,1,1,1]:/^earL/.test(n)?[0,1,0,0]:/^earR/.test(n)?[0,0,0,1]:/^(crown|brim|pom)$/.test(n)?[0,1,0,0]:/^(bow|tailbow)$/.test(n)?[0,0,0,1]:[0,0,0,0];
for(const p of D.parts){const f=new Float32Array(bin,p.v,p.n*p.s),ib=new T.InterleavedBuffer(f,p.s),ge=new T.BufferGeometry(),at=(k,n,o)=>ge.setAttribute(k,new T.InterleavedBufferAttribute(ib,n,o));at('position',3,0);at('normal',3,3);at('uv',2,6);at('ao',1,8);at('wt',1,9);at('on',3,10);if(p.s>13){at('mt',3,13);at('mn',3,16)}ge.setIndex(new T.BufferAttribute(new Uint32Array(bin,p.i,p.c),1));
 if(p.mat==='gold'){const m={},o=new Float32Array(p.n*3),K=i=>[0,1,2].map(j=>f[i*p.s+j].toFixed(4)).join();for(let i=0;i<p.n;i++){const a=m[K(i)]??=[0,0,0];for(let j=0;j<3;j++)a[j]+=f[i*p.s+3+j]}for(let i=0;i<p.n;i++){const a=m[K(i)],l=Math.hypot(...a)||1;for(let j=0;j<3;j++)o[i*3+j]=a[j]/l}ge.setAttribute('on',new T.BufferAttribute(o,3))}
 const df={MAT:MI[p.mat],BIAS:({brim:.05,pom:.07,bow:.05,tailbow:.05,neckbow:.12,star:.13,cheekstar:.06,cheekstar2:.06,blouse:.07,slL:.08,slR:.08,cuffs:.09,collar:.095,placket:.075,skirt:.035}[p.name]||(p.mat==='whisk'?.03:0)).toFixed(3)};if(p.s>13)df.MORPH=1;if(p.grp==='tail'||p.grp==='tailbow')df.TAIL=1;if(p.name==='head')df.HEAD=1;if(p.name==='body')df.BODY=1;if(p.name==='neckbow'){df.NECK=1;df.NKY=D.K.neck[1].toFixed(4)}if(/^(blouse|sl.)$/.test(p.name))df.BLOUSE=1;if(/^(bow|tailbow)$/.test(p.name))df.BB=1;if(/^leg/.test(p.name))df.LEG=1;const C3=i=>'vec3('+D.sc[i].map(v=>(v/400).toFixed(5)).join()+')';if(/^whisk/.test(p.name)){const i=p.name==='whiskR'?2:p.name==='whiskL'?3:-1;df.CEN=i<0?'vec3(0.,.70,.35)':C3(i);df.SCL=i<0?'clamp(1.-uK*2.+uKb*2.,0.,1.)':'clamp(uK*2.-1.-uKb*3.,0.,1.)'}if(/^cheekstar/.test(p.name)){const i=p.name==='cheekstar'?0:1;df.CEN=C3(i);df.SCL=i?'clamp(uK*2.-1.,0.,1.)':'clamp(1.-uK*2.,0.,1.)'}if(p.name==='fluff')df.FLUFF='1.225';if(/^(collar|cuffs|placket)$/.test(p.name))df[p.name==='cuffs'?'CUFF':p.name.toUpperCase()]=1;if(p.name==='bodyf')df.FLUFF='.38';if(p.name==='tailf')df.FLUFF='.2';
 const id=NM.indexOf(p.name)+1,U0=PU[p.name]={...UN,uRt:{value:['head','earL','earR','bow','cap','cheekstar'].includes(p.grp)?0:1},uM:{value:0},uHas:{value:new T.Vector4(1,1,1,1)},uWt:{value:new T.Vector4(1,0,0,0)},uFv:{value:FV(p.name)},uRig:{value:new T.Matrix4()},uVw:{value:new T.Vector4(1,0,0,0)},uUV:{value:[...Array(8)].map(()=>new T.Vector4())},uSo:{value:[...Array(4)].map(()=>new T.Vector4())},uYw:{value:0},uUB:{value:[new T.Vector4(),new T.Vector4()]},uWb:{value:new T.Vector4()},uFb:{value:0},uFvB:{value:0},uYb:{value:0},uBb:{value:new T.Vector4(0,0,1,1)},uDb:{value:new T.Vector3()},uSb:{value:new T.Vector4()},uEB:{value:0},uHb:{value:0},uBv:{value:0},uNr:{value:1},uFr:{value:0},uCl:{value:RVL},uFw:{value:1},uBc:{value:new T.Vector3()},uBs:{value:new T.Vector2()},uBi:{value:0},uKi:{value:new T.Vector2(D.atlas.W/D.atlas.s,D.atlas.H/D.atlas.s)},uBx:{value:[...Array(4)].map(()=>new T.Vector4(0,0,1,1))},uIc:{value:new T.Color(id*8/255,(p.mat==='whisk'||p.mat==='gold'?255:(id*53)%97)/255,.5)}};
 const mk=o=>new T.ShaderMaterial({vertexShader:VS,fragmentShader:FS,uniforms:U0,defines:o?{...df,OUTL:(OW[p.name]||1).toFixed(2),OUTZ:/^(sl|cuffs|collar|placket|leg)/.test(p.name)?'.13':'.011'}:df,extensions:{derivatives:true},alphaToCoverage:!o,side:o?T.BackSide:p.name==='crown'?T.DoubleSide:T.FrontSide});
 const h=['head','earL','earR','bow','cap','cheekstar'].includes(p.grp);let par=h?head:root;if(p.grp==='earL'||p.grp==='earR'){if(!G[p.grp]){const s=p.grp==='earL'?1:-1,q=new T.Group();q.userData.pv=new T.Vector3(s*.49,1.56,-.04);q.position.copy(q.userData.pv).sub(PV);head.add(q);G[p.grp]=q}par=G[p.grp]}
 const off=par.userData.pv||(h?PV:new T.Vector3());const m=new T.Mesh(ge,mk(0));m.position.copy(off).negate();m.frustumCulled=false;par.add(m);PT[p.name]=[m];if(p.mat!=='whisk'){const o=new T.Mesh(ge,mk(1));o.position.copy(m.position);o.frustumCulled=false;par.add(o);PT[p.name].push(o)}}
const IDM=v=>{UN.uId.value=+v};
// แผ่นอุดรูเล็ก ๆ ระหว่างผิวกับภาพแบบ
const PCH=[...(D.atlas.patch||[]),...(D.B.patch||[])].map(q=>{const bb=q.b!==undefined,TH=bb?[45,-45,135,-135][q.b]*Math.PI/180:0,cc=Math.cos(TH),ss=Math.sin(TH);const A=[],U=[],I=[];for(const c of q.c){const x=(c%1000)*4,y=(c/1000|0)*4,b=A.length/3;for(const[i,j]of[[0,0],[4,0],[4,4],[0,4]]){const X=(x+i-(bb?480:380))/400,Y=(950-y-j)/400,z=(q.z-5)/400;if(bb){A.push(X*cc+z*ss,Y,-X*ss+z*cc);U.push((x+i+(q.b&1)*960)/1920,(y+j+(q.b>>1)*1000)/2000);continue}A.push(...[[X,Y,z],[z,Y,-X],[-X,Y,-z],[-z,Y,X]][q.v]);U.push((x+i+(q.v&1)*760)/1520,(y+j+(q.v>>1)*1000)/2000)}I.push(b,b+2,b+1,b,b+3,b+2)}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(A,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));g.setIndex(I);
 const m=new T.Mesh(g,new T.ShaderMaterial({uniforms:{uFu:bb?FBX:FUX,uSi:bb?SBX:SIX},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform sampler2D uFu,uSi;varying vec2 u;void main(){float a=texture2D(uSi,u).r;a=clamp((a-.4)/max(fwidth(a),.02)+.5,0.,1.);if(a<.02)discard;gl_FragColor=vec4(texture2D(uFu,u).rgb,a);}',extensions:{derivatives:true},alphaToCoverage:true,side:T.DoubleSide}));const par=q.h?head:root;if(q.h)m.position.copy(PV).negate();par.add(m);m.userData.v=q.v;m.userData.nb=q.nb;m.userData.b=q.b;return m});
// ปิดขอบโปร่งที่เกิดจากการเกลี่ยรอยตัด (คูณความทึบต่อจุดย่อย)
{const m=new T.Group();S.add(m)}
let ONLY=null;const vis=()=>{const o=ST.on,V={bow:o.bow,crown:o.cap,brim:o.cap,pom:o.cap,blouse:o.top,slL:o.top,slR:o.top,cuffs:o.top,collar:o.top,placket:o.top,neckbow:o.top,star:o.top&&o.star,skirt:o.skirt,tailbow:o.tailbow,cheekstar:o.cheekstar,cheekstar2:o.cheekstar,earL:!o.cap,bodyf:!o.top};for(const k in V)PT[k].forEach(m=>m.visible=!!V[k]);UN.cFur.value.set(ST.col.fur);UN.cRib.value.set(ST.col.rib);UN.cSk.value.set(ST.col.skirt);UN.cTop.value.set(ST.col.top);UN.uWear.value.set(o.skirt?1:0,o.top?1:0);const e=k=>ST.col[k]===def0[k]?0:1;if(ONLY)for(const k in PT)PT[k].forEach(m=>{m.visible=m.visible&&LAY(k)===ONLY});UN.uDr.value=o.bow&&o.cap&&o.cheekstar?1:0;UN.uDye.value.set(e('fur'),e('top'),e('skirt'),e('rib'))};vis();
// ---- กล้อง
const V={az:0,el:3,h:1.22,y:1.02,taz:0,tel:3,th:1.22};let FOV=10;const cam=(az,el,h,y,a)=>{const cx=MV.cx,cz=MV.cz;h*=MV.zoom;const r=h/Math.tan(FOV/2*Math.PI/180);C.fov=FOV;const zz=0,A=az*Math.PI/180,E=el*Math.PI/180;C.aspect=a;C.position.set(Math.sin(A)*Math.cos(E)*r,y+Math.sin(E)*r,Math.cos(A)*Math.cos(E)*r);C.position.x+=cx;C.position.z+=cz;C.lookAt(cx,y,cz);C.near=Math.max(.2,r-6);C.far=r+7;C.updateProjectionMatrix();C.updateMatrixWorld();UN.uL.value.set(-.42,.62,.66).normalize()};
// ---- ท่า
const E=t=>t<0?0:t>1?1:t*t*(3-2*t),bump=(t,a,b,c,d)=>E((t-a)/(b-a))*(1-E((t-c)/(d-c)));let act=null,at=0,nb=2,bt=-9,db=0,ear=[0,0],net=3,eT=-9,eS=0;const PTR={x:0,y:0,sx:0,sy:0};
const LEN={tilt:2.6,nod:1.8,wave:3,hop:1.7,joy:2.8,swish:2.6};
function pose(t,live){const br=Math.sin(t*1.9);let rx=.012*br,ry=0,rz=.018*Math.sin(t*.7),y=0,sq=1+.007*br,paw=0,tf=0,sw=Math.sin(t*1.1)*.5,bl=0,mo=0,hp=0,bw=0,gx=0,gy=0,e0=0,e1=0;
 if(live){PTR.sx+=((MV.want.endsWith('follow')?MV.lx2||0:PTR.x)-PTR.sx)*.08;PTR.sy+=(PTR.y-PTR.sy)*.08;ry+=PTR.sx*.26;rx-=PTR.sy*.13;gx=PTR.sx*13;gy=-PTR.sy*8;if(t>nb){bt=t;nb=t+2.2+Math.random()*3.4;if(Math.random()<.18)nb=t+.32}const q=(t-bt)/.24;if(q<1)bl=Math.sin(Math.max(0,q)*Math.PI);if(t>net){eT=t;eS=Math.random()<.5?1:0;net=t+3+Math.random()*4}const w=(t-eT)/.45;if(w<1){const z=Math.sin(w*Math.PI*3)*(1-w)*.22;eS?e0=z:e1=z}}
 if(ST.mood==='happy'){hp=1;mo=.8}else if(ST.mood==='open'){mo=1;bw=.4}else if(ST.mood==='sleepy'){bl=Math.max(bl,.5);bw=.35}else if(ST.mood==='closed')bl=1;
 if(act){const a=t-at,L=LEN[act];if(a>L)act=null;else{if(act==='tilt'){const k=bump(a,0,.45,2,2.6);rz+=k*.27;ry+=k*.1;e1+=k*.12;bw=Math.max(bw,k*.5)}if(act==='nod'){rx+=Math.max(0,Math.sin(a*7))*.2*bump(a,0,.15,1.3,1.8);bl=Math.max(bl,bump(a,.1,.3,1.2,1.5))}if(act==='wave'){const k=bump(a,0,.4,2.4,3);paw=k*(1+.13*Math.sin(a*11)*bump(a,.4,.6,2.1,2.4));rz-=k*.1;if(a>.3&&a<2.6){hp=1;mo=.7}}if(act==='hop'||act==='joy'){const f=act==='joy'?2.2:1.9,p=(a*f)%1,n=act==='joy'?5:2;if(a*f<n){y=Math.sin(p*Math.PI)*.17;sq=1+.05*Math.sin(p*Math.PI)-.09*Math.max(0,1-p*7)-.07*Math.max(0,p*8-7)}rz+=act==='joy'?Math.sin(a*f*Math.PI)*.09:0;tf=bump(a,0,.3,L-.5,L)*.6;e0-=y*.7;e1-=y*.7;if(act==='joy'&&a<L-.25){hp=1;mo=1}}if(act==='swish'){tf=bump(a,0,.4,L-.6,L)*(.75+.3*Math.sin(a*8));sw=Math.sin(a*8)*2.2}}}
 UN.uT.value=t;UN.uPaw.value=paw;UN.uTail.value=sw;UN.uTf.value=tf;root.position.y=y;root.scale.set(1/Math.sqrt(sq),sq,1/Math.sqrt(sq));head.rotation.set(rx,ry,rz,'YXZ');G.earR.rotation.z=e0;G.earL.rotation.z=-e1;face(bl,gx,gy,mo,hp,bw)}
// ---- ทรงตามมุมมอง: น้ำหนัก หน้า/ซ้าย/หลัง/ขวา → เปลี่ยนรูป + ย้าย/หันชิ้นเล็กตามแบบ
const EL3=new T.Vector3(),HV=new T.Vector3(),RV=new T.Vector3(),M4=new T.Matrix4(),KP=D.K,v3=a=>new T.Vector3(...a);
const rig=(name,from,poses)=>{ // poses: [[น้ำหนัก, ตำแหน่ง, องศา]]
 let x=0,y=0,z=0,a=0,W=0;for(const[w,p,r]of poses){x+=p[0]*w;y+=p[1]*w;z+=p[2]*w;a+=r*w;W+=w}const m=PU[name].uRig.value;m.makeTranslation(x/W,y/W,z/W);M4.makeRotationY(a/W*Math.PI/180);m.multiply(M4);M4.makeTranslation(-from[0],-from[1],-from[2]);m.multiply(M4)};
const wts=v=>wty(Math.atan2(v.x,v.z)*180/Math.PI);const BA=[45,-45,135,-135],wty=y=>{const a=Math.abs(y),s=E((a-48)/36),b=E((a-104)/40);return{y,s,F:1-s,B:b,L:y>0?s*(1-b):0,R:y<0?s*(1-b):0}};
const SH=(p,x,y,z)=>[p[0]+x/400,p[1]+y/400,p[2]+z/400];
const shape=(h,r,fb=-1)=>{for(const k in PU){const u=PU[k].uM;u.value=/^(head|tail|tailf)$/.test(k)?(k==='head'?h:r).s:/^earL/.test(k)?h.L:/^earR/.test(k)?h.R:/^(crown|brim|pom)$/.test(k)?h.L:k==='bow'?h.R:k==='tailbow'?r.R:0}
 const O=[0,0,0],PA=fb>=0?1:1-E((Math.max(Math.abs(Math.sin(h.y*Math.PI/180)),Math.abs(Math.cos(h.y*Math.PI/180)))-.93)/.045);for(const[k,w,s]of[['earR',h.L,1],['earL',h.R,-1]]){rig(k,O,[[1-w,O,0],[w,[60*s/400,37/400,-226/400],0]]);PU[k].uRig.value.elements[6]=.447*w}for(const k of['crown','brim','pom']){rig(k,O,[[1-h.R,O,0],[h.R,[0,-12/400,54/400],0]]);PU[k].uRig.value.elements[10]=1-.25*h.R}if(!window.NOB){const e=PU.pom.uRig.value.elements,c=[290/400,560/400,-60/400],k=4.4,t=[k,0,0,0,0,k,0,0,0,0,k,0,473/400-c[0]*k,562/400-c[1]*k,3/400-c[2]*k,1];for(let i=0;i<16;i++)e[i]+=(t[i]-e[i])*PA;PU.pom.uM.value*=1-PA}
 // โบว์หันตามกล้อง: ใช้ภาพวาดทีละมุม สลับที่เดียวกับจุดที่ตัวแมวสลับไปใช้ภาพแบบ
const NB=UN.uDr.value>.5||UN.uId.value>0,bb=(k,P,A,w)=>{const y=w.y,b=Math.abs(y),vb=fb>=0?fb:NB&&!window.NOB&&(b>22.5&&b<67.5||b>112.5&&b<157.5)?(b>90?2:0)+(y>0?0:1):-1,v=vb>=0?(vb<2?0:vb===3?3:2):b<79?0:b>126?2:y>0?1:3,s=E((b-40)/30),B=E((b-100)/30),W=[1-s,y>0?s*(1-B):0,B,y<=0?s*(1-B):0],a=[y,y-90,y>0?y-180:y+180,y][v];rig(k,P,A.map((q,i)=>[W[i],q,a]).filter(q=>q[0]>0));const u=PU[k];u.uYw.value=[a,0,0,a][v]*Math.PI/180;u.v=v;u.vb=vb;u.bb=[y,y-90,y>0?y-180:y+180,y+90][v];u.uM.value=0;u.uBi.value=k==='bow'?(v===0?.2*Math.min(1,b/12):vb===3?.02:0):.03;};bb('bow',KP.bowF,[KP.bowF,SH(KP.bowF,0,-30,22),KP.bowF,KP.bowR],h);bb('tailbow',KP.tbF,[KP.tbF,KP.tbF,KP.tbB,KP.tbR],r);for(const k of['bow','tailbow'])PU[k].uM.value=PU[k].v===3?1:0;{const q=r.L*(1-r.L)*4*22;rig('star',KP.star,[[1-r.L,SH(KP.star,q,0,q),0],[r.L,SH(KP.starL,q,0,q),90]])}rig('neckbow',KP.neck,[[r.F+r.B,KP.neck,0],[r.L,KP.neckL,62],[r.R,KP.neckR,-62]])};
const one=k=>({y:[0,90,180,-90][k],s:k?1:0,F:+(k===0),L:+(k===1),B:+(k===2),R:+(k===3)});
// สนามดึงผิวเข้าหาภาพแบบ (gen/flow.json): ต่อกลุ่ม ต่อมุม
const b16=s=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return new Int16Array(u.buffer)};const FL=D.flow||{};for(const g in FL)FL[g]=FL[g].map(f=>f&&{...f,a:b16(f.a)});
const flow=(v,name,rows)=>{const f=FL[LAY(name)]?.[v];const ge=PT[name][0].geometry,po=ge.attributes.position,mt=ge.attributes.mt,n=po.count,fv=FV(name)[v];for(const k of['fa','fb','fc','fd'])if(!ge.attributes[k])ge.setAttribute(k,new T.BufferAttribute(new Float32Array(n*4),4));const A=ge.attributes.fa,B=ge.attributes.fb;if(!f)return;for(let i=0;i<n;i++){let x=po.getX(i),y=po.getY(i),z=po.getZ(i);if(mt&&fv){x+=mt.getX(i)*fv;y+=mt.getY(i)*fv;z+=mt.getZ(i)*fv}const P=rows.map(r=>r[0]*x+r[1]*y+r[2]*z+r[3]),u=Math.max(0,Math.min(f.w-1.001,(380+400*P[0]-f.x)/f.s)),t=Math.max(0,Math.min(f.h-1.001,(950-400*P[1]-f.y)/f.s)),a=u|0,b=t|0,p=u-a,q=t-b,k=(b*f.w+a)*2,W=f.w*2,g=c=>((f.a[k+c]*(1-p)+f.a[k+2+c]*p)*(1-q)+(f.a[k+W+c]*(1-p)+f.a[k+W+2+c]*p)*q)/64;A.array[i*4+v]=g(0);B.array[i*4+v]=g(1)}};
// ตำแหน่งบนแผ่นลาย: คำนวณครั้งเดียวจากท่าพักของแต่ละมุม
const OB=D.B.off||{},FLB=D.B.flow||{};for(const g in FLB)FLB[g]=FLB[g].map(f=>f&&{...f,a:b16(f.a)});const LYB=n=>n==='pom'?'pom':LAY(n);const flowB=(v,name,rows,fv)=>{const g=LYB(name),f=FLB[g]?.[v],o=(OB[name]||OB[g])?.[v]||[0,0],ge=PT[name][0].geometry,po=ge.attributes.position,mt=ge.attributes.mt,n=po.count,A=ge.attributes.fc,B=ge.attributes.fd;for(let i=0;i<n;i++){let x=po.getX(i),y=po.getY(i),z=po.getZ(i);if(mt&&fv){x+=mt.getX(i)*fv;y+=mt.getY(i)*fv;z+=mt.getZ(i)*fv}let a=o[0],b=o[1];if(f){const P=rows.map(r=>r[0]*x+r[1]*y+r[2]*z+r[3]),u=Math.max(0,Math.min(f.w-1.001,(480+400*P[0]+a-f.x)/f.s)),t=Math.max(0,Math.min(f.h-1.001,(950-400*P[1]+b-f.y)/f.s)),i0=u|0,j0=t|0,p=u-i0,q=t-j0,k=(j0*f.w+i0)*2,W=f.w*2,s=c=>((f.a[k+c]*(1-p)+f.a[k+2+c]*p)*(1-q)+(f.a[k+W+c]*(1-p)+f.a[k+W+2+c]*p)*q)/64;a+=s(0);b+=s(1)}A.array[i*4+v]=a;B.array[i*4+v]=b}};
const layB=()=>{const A=D.B;UN.uKsB.value.set(A.s/A.W,A.s/A.H);UN.uKB.value.set(A.W/A.s,A.H/A.s);for(let v=0;v<4;v++){const w=wty(BA[v]),c=Math.cos(BA[v]*Math.PI/180),d=Math.sin(BA[v]*Math.PI/180);shape(w,w,v);for(const k in PU){const u=PU[k],m=u.uRig.value.elements,row=i=>[m[i],m[i+4],m[i+8],m[i+12]],X=row(0),Y=row(1),Z=row(2),H=X.map((q,i)=>q*c-Z[i]*d),fv=u.uM.value;flowB(v,k,[H,Y],fv);const b=A.lay[LYB(k)]?.[v];(u.B??=[])[v]={fv,no:1};if(!b)continue;const kx=400*A.s/A.W,ky=-400*A.s/A.H,e=H.map(q=>q*kx),f=Y.map(q=>q*ky);e[3]+=((480-b.x)*A.s+b.u)/A.W;f[3]+=((950-b.y)*A.s+b.v)/A.H;u.B[v]={e,f,fv,bx:[(b.u+1)/A.W,(b.v+1)/A.H,(b.u+b.w*A.s-1)/A.W,(b.v+b.h*A.s-1)/A.H],so:[b.x-b.u/A.s,b.y-b.v/A.s,(v&1)*960,(v>>1)*1000]}}}};
const layUV=()=>{const A=D.atlas;for(let v=0;v<4;v++){shape(one(v),one(v));for(const k in PU){const u=PU[k],m=u.uRig.value.elements,row=i=>[m[i],m[i+4],m[i+8],m[i+12]],X=row(0),Y=row(1),Z=row(2),H=[X,Z.map(q=>-q),X.map(q=>-q),Z][v];// H = ขวาของภาพ (หน่วย /400)
 flow(v,k,[H,Y]);const L=A.lay[LAY(k)];if(!L)continue;UN.uKs.value.set(A.s/A.W,A.s/A.H);const b=L[v];if(!b||b.no){u.uHas.value.setComponent(v,b?.001:0);if(!b)continue}const kx=400*A.s/A.W,ky=-400*A.s/A.H;const e=H.map(q=>q*kx),f=Y.map(q=>q*ky);e[3]+=((380-b.x)*A.s+b.u)/A.W;f[3]+=((950-b.y)*A.s+b.v)/A.H;u.uUV.value[v*2].set(...e);u.uUV.value[v*2+1].set(...f);u.uSo.value[v].set(b.x-b.u/A.s,b.y-b.v/A.s,0,0);u.uBx.value[v].set((b.u+1)/A.W,(b.v+1)/A.H,(b.u+b.w*A.s-1)/A.W,(b.v+b.h*A.s-1)/A.H)}}};layUV();layB();
const BX=.984,setB=free=>{const dr=(UN.uDr.value>.5||UN.uId.value>0)&&!window.NOB;for(const k in PU){const u=PU[k],rt=PT[k][0].parent===root,V=rt?RV:HV,y=(rt?rY:hY);let i=(V.z>=0?0:2)+(V.x>=0?0:1);if(u.vb>=0)i=u.vb;u.uBv.value=i;const A=BA[i]*Math.PI/180,cs=V.x*Math.sin(A)+V.z*Math.cos(A),b=u.B&&u.B[i],bd=u.bb!==undefined;const on=dr?1:0,ly=on&&!b.no;u.uFb.value=!on?0:bd?(u.vb>=0?1:0):rt&&free?0:E((cs-.945)/.03);u.uEB.value=ly&&(bd?u.vb>=0:cs>BX&&!(rt&&free))?1:0;u.uHb.value=ly&&!bd?1:0;u.uNr.value=bd?(u.vb>=0?(cs>BX?1:0):u.uNr.value):1;const e=[0,0,0,0];e[i]=1;u.uWb.value.set(...e);u.uYb.value=bd?y*Math.PI/180:A;u.uDb.value.set(Math.sin(A),0,Math.cos(A));u.uFvB.value=b.fv;if(!b.no){u.uUB.value[0].set(...b.e);u.uUB.value[1].set(...b.f);u.uFvB.value=b.fv;u.uBb.value.set(...b.bx);u.uSb.value.set(...b.so)}}};let rY=0,hY=0;
const TURN=.62;const ONE=window.ONEp={hm:.5,tm:.5,cm:.3,pom:[318,560,-150,3.8],bow:0};window.ONE??=1;const sideOne=()=>{UN.uSn.value=0;SUV();root.rotation.y=MV.yaw;if(UN.uSt&&head.userData.by!==undefined)head.rotation.y=head.userData.by;root.updateMatrixWorld(true);HV.copy(C.position);head.worldToLocal(HV);RV.copy(C.position);root.worldToLocal(RV);RVL.copy(RV);UN.uSd.value=1;UN.uK.value=0;UN.uKb.value=0;const O=[0,0,0];for(const k in PU){const u=PU[k];u.uRig.value.identity();u.uM.value=k==="head"?ONE.hm:/^tail/.test(k)&&k!=="tailbow"?ONE.tm:/^(crown|brim)$/.test(k)?ONE.cm:0;u.uVw.value.set(.7,.7,.7,.7);u.uWt.value.set(1,0,0,0);u.uFw.value=0;u.uFb.value=0;u.uEB.value=0;u.uHb.value=0;u.uFr.value=1;u.uNr.value=0;u.uYw.value=0;if(u.uBi)u.uBi.value=0;u.v=0;u.vb=-1;u.bb=0;if(ONE.bow&&/bow$/.test(k)&&k!=="neckbow"){u.uVw.value.set(1,0,0,0);u.uFr.value=0;u.uNr.value=1;u.uFw.value=1}}{const e=PU.pom.uRig.value,p=ONE.pom,k=p[3];e.set(k,0,0,p[0]/400-.725*k,0,k,0,p[1]/400-1.4*k,0,0,k,p[2]/400+.15*k,0,0,0,1)}for(const k in PT)if(/^(whisk|star|cheekstar)/.test(k)){const o=/^whisk/.test(k)?0:k==="star"?ST.on.top&&ST.on.star:ST.on.cheekstar;PT[k].forEach(m=>{m.visible=!!o&&!ONLY})}PT.tailf.forEach(m=>{m.visible=false});for(const m of PCH)m.visible=false;TUFT.forEach(m=>m.visible=!ONLY);WSK.visible=!ONLY;TLF.sit.forEach(m=>m.visible=!ONLY);for(const n in NB3){const b=NB3[n],k=PU[n].uBs.value;b.w.visible=PT[n][0].visible&&(!ONLY||ONLY===n);if(n==='tailbow'){b.w.visible=!!ST.on.tailbow&&!ONLY}b.mt.uniforms.uD.value=ST.col.rib===def0.rib?0:1;b.m.rotation.z=k.x*.10;b.m.rotation.x=-k.y*.10}};const sideK=()=>{if(window.ONE)return sideOne();UN.uSn.value=UN.uSt?1:0;SUV();if(!window.NT){const a=Math.atan2(C.position.x-root.position.x,C.position.z-root.position.z)-MV.yaw;root.rotation.y=MV.yaw+(UN.uSt?0:TURN/8*Math.sin(8*a));if(UN.uSt&&head.userData.by!==undefined){const b=a-head.userData.by;head.rotation.y=head.userData.by+TURN/8*Math.sin(8*b)}}root.updateMatrixWorld(true);HV.copy(C.position);head.worldToLocal(HV);RV.copy(C.position);root.worldToLocal(RV);RVL.copy(RV);const h=wts(HV),r=wts(RV);rY=r.y;hY=h.y;UN.uSd.value=h.y<0?-1:1;UN.uK.value=h.s;UN.uKb.value=h.B;shape(h,r);HV.y=0;HV.normalize();RV.y=0;RV.normalize();{const d=Math.abs(C.getWorldDirection(EL3).y),e=1-.05*E((d-.24)/.06);HV.multiplyScalar(e);RV.multiplyScalar(e)}for(const k in PU){const q=PT[k][0].parent===root?RV:HV;PU[k].uVw.value.set(Math.max(q.z,0),Math.max(q.x,0),Math.max(-q.z,0),Math.max(-q.x,0));const w=PT[k][0].parent===root?r:h;PU[k].uWt.value.set(w.F,w.L,w.B,w.R);if(PU[k].bb!==undefined){const u=PU[k],e=[0,0,0,0];e[u.v]=1;u.uWt.value.set(...e);u.uVw.value.set(...e);u.uNr.value=Math.max(Math.abs(q.x),Math.abs(q.z))>.982?1:0}}const std=!!UN.uSt&&!UN.mixd,free=UN.uPaw.value>.02||UN.uTf.value>.02||!UN.uId.value&&(!ST.on.top||!ST.on.skirt||!ST.on.tailbow||!ST.on.star||UN.uDr.value<.5);{const near=UN.uDr.value>.5&&!UN.uId.value;for(const k in PT)if(/^(whisk|star|cheekstar)/.test(k)){const V=PT[k][0].parent===root?RV:HV,n=near&&!(free&&V===RV)&&(Math.max(Math.abs(V.x),Math.abs(V.z))>.982||(window.NOB?0:Math.abs(V.x)+Math.abs(V.z))*.70711>BX),o=/^whisk/.test(k)?1:k==='star'?ST.on.top&&ST.on.star:ST.on.cheekstar;PT[k].forEach(m=>{m.visible=!!o&&!n&&(!ONLY)})}}for(const k in PU){const f=(std||free)&&PT[k][0].parent===root;PU[k].uFr.value=f?1:0;if(PT[k][0].parent===root)PU[k].uFw.value=f?0:E((Math.max(Math.abs(RV.x),Math.abs(RV.z))-.972)/.010);if(f&&PU[k].bb!==undefined){PU[k].uNr.value=0;PU[k].uFr.value=0}}setB(free);{const v=PU.tailf.uFw.value>.5;PT.tailf.forEach(m=>{m.visible=v&&(!ONLY||ONLY==='tail')})}if(!free&&Math.max(Math.abs(RV.x),Math.abs(RV.z))>.975)UN.uTail.value=Math.max(-.12,UN.uTail.value);for(const m of PCH){const V=m.parent===root?RV:HV;if(m.userData.b!==undefined){const A=BA[m.userData.b]*Math.PI/180;m.visible=!window.NP&&!window.NOB&&!((std||free)&&m.parent===root)&&UN.uDr.value>.5&&!UN.uId.value&&V.x*Math.sin(A)+V.z*Math.cos(A)>BX;continue}m.visible=!window.NP&&!((std||free)&&m.parent===root)&&(UN.uDr.value>.5||!!m.userData.nb&&!!ST.on.top)&&!UN.uId.value&&[V.z,V.x,-V.z,-V.x][m.userData.v]>.982}};

// ---- ของที่ปั้นใหม่ให้เป็นชิ้นเดียวทุกมุม: โบว์พองสองด้าน + ขนแหลม
const SWB='uniform vec3 uWi;uniform float uWt2;vec3 swb(vec3 p){float h=smoothstep(.03,.34,-p.y),l=smoothstep(.05,.34,abs(p.x))*(1.-h);p.x+=h*(uWi.x*.034+.022*sin(uWt2*3.+p.y*9.));p.z+=h*(.024*sin(uWt2*3.7+p.x*7.+p.y*8.)+.008)+l*.018*sin(uWt2*2.6+p.x*6.);p.y+=l*(.013*sin(uWt2*2.2+sign(p.x))-uWi.y*.02);return p;}';const NB3={};for(const n of['bow','tailbow']){const d=D.bows[n],hm=Uint8Array.from(atob(d.h),c=>c.charCodeAt(0)),G1=d.gw+1,U=582,ex=n==='bow'?{a:-.32,z:.42,x:405-d.L+300,y:398,th:.105,bend:.55}:{a:-.95,z:-.02,x:608-300+300-d.L+0,y:1152,th:.07,bend:0};
 const kx=n==='bow'?406+300-d.L:170,ky=n==='bow'?398-d.T:153;const cx=(d.L+kx-300-698.5)/U,cy=1.12+(698.5-d.T-ky)/U;const P=[],Q=[],I=[];const sx=1/Math.cos(ex.a);
 for(const f of[1,-1])for(let j=0;j<=d.gh;j++)for(let i=0;i<=d.gw;i++){const h=hm[j*G1+i]/255,x=(i*d.S-kx)/U*sx,y=(ky-j*d.S)/U,z=f*Math.max(0,(h-.38)/.62)*ex.th*(f>0?1:.7)-ex.bend*x*x;P.push(x,y,z);Q.push(i*d.S/d.W,j*d.S/d.H)}
 const o=G1*(d.gh+1);for(let j=0;j<d.gh;j++)for(let i=0;i<d.gw;i++){const a=j*G1+i,b=a+1,c=a+G1,e=c+1;if(!(hm[a]||hm[b]||hm[c]||hm[e]))continue;I.push(a,c,b,b,c,e,a+o,b+o,c+o,b+o,e+o,c+o)}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(Q,2));g.setIndex(I);g.computeVertexNormals();
 const t=new T.Texture();t.flipY=false;t.minFilter=T.LinearMipmapLinearFilter;t.anisotropy=8;IMG=IMG.then(()=>new Promise(r=>{const m=new Image();m.onload=()=>{t.image=m;t.needsUpdate=true;r()};m.src=d.src}));
 const vs='varying vec2 u;varying vec3 n;uniform float uO;'+SWB+'void main(){u=uv;n=normalize(normalMatrix*normal);vec4 q=modelViewMatrix*vec4(swb(position),1.);float b=.06-uO*2.;q.xy*=(q.z+b)/q.z;q.z+=b;gl_Position=projectionMatrix*q;}';
 const mt=new T.ShaderMaterial({uniforms:{uWi:UN.uWi,uWt2:UN.uWt2,uP:{value:t},uL:UN.uL,cR:UN.cRib,uD:{value:0},uO:{value:0},uFd:UN.uFd,uF1:{value:n==='bow'?0:1}},vertexShader:vs,fragmentShader:'uniform sampler2D uP;uniform vec3 uL,cR;uniform float uD,uFd,uF1;varying vec2 u;varying vec3 n;void main(){if(uF1>.5&&uFd>0.&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<uFd)discard;vec4 c=texture2D(uP,u);float a=clamp((c.a-.5)/max(fwidth(c.a),.02)+.5,0.,1.);if(a<.02)discard;if(uD>.5){float m=max(c.r,max(c.g,c.b)),k=m-min(c.r,min(c.g,c.b));float l=dot(c.rgb,vec3(.3,.5,.2))/dot(vec3(.984,.282,.812),vec3(.3,.5,.2));c.rgb=mix(c.rgb,min(cR*l,1.),smoothstep(.12,.4,k/max(m,.01)));}vec3 N=normalize(n);if(!gl_FrontFacing)N=-N;float d=dot(N,uL)*.5+.5;c.rgb*=mix(vec3(.84,.74,.86),vec3(1.),smoothstep(.2,.55,d));gl_FragColor=vec4(c.rgb,a);}',extensions:{derivatives:true},alphaToCoverage:true,side:T.DoubleSide});
 const hu=new T.Mesh(g,new T.ShaderMaterial({uniforms:mt.uniforms,vertexShader:'varying vec2 u;'+SWB+'void main(){u=uv;vec4 q=modelViewMatrix*vec4(swb(position),1.);q.xyz+=normalize(normalMatrix*normal)*.009;float b=.045;q.xy*=(q.z+b)/q.z;q.z+=b;gl_Position=projectionMatrix*q;}',fragmentShader:'uniform sampler2D uP;uniform float uFd,uF1;varying vec2 u;void main(){if(uF1>.5&&uFd>.3||texture2D(uP,u).a<.5)discard;gl_FragColor=vec4(.29,.055,.21,1.);}',side:T.BackSide}));hu.frustumCulled=false;const m=new T.Mesh(g,mt),par=PT[n][0].parent;m.frustumCulled=false;const w=new T.Group();w.position.set(cx,cy,ex.z);if(par===head)w.position.sub(PV);w.rotation.y=ex.a;m.add(hu);w.add(m);par.add(w);NB3[n]={w,m,mt,hu,z:w.position.z,p:w.position.clone(),t:(a=>{let q=0;for(let i=0;i<a.count;i++)q+=a.getX(i);return q/a.count})(PT[n][0].geometry.attributes.wt)};PT[n].forEach(q=>q.material.visible=false)}

// ตัววาดปอยขน: s=1 ติดหางท่านั่ง (ขยับตามหาง) 0 ทั่วไป
const TFV=(o,s)=>'attribute vec3 sk,ac,mg;attribute float w,wt;uniform float uMg;uniform vec3 uWi;uniform float uWt2,uTail,uTf,uT,uGr;varying float f,h,pk;varying vec3 n;void main(){pk='+(s===2?'0.':'smoothstep(.72,.95,wt)')+';vec3 p=position;'+(s===2?'':'p=ac*0.+p;')+(s===1?'p=ac+(p-ac)*uGr;float t=wt,k=smoothstep(.45,1.,t);p.y+=k*k*uTf*.42;p.xz+=vec2(-.05,.02)*k*uTf;p.x+=uTail*.10*smoothstep(.1,.9,t)*k;p.y+=max(0.,sin(uT*1.3-t*5.))*.012*k;p+=mg*uMg;':'')+'float ph=dot(sk,vec3(3.1,2.3,4.7))+position.y*5.;float g=.55+.45*sin(uWt2*2.4+ph)+.25*sin(uWt2*5.3+ph*1.7);vec3 wd=vec3(uWi.x,-uWi.y+.10,uWi.z)*(.034+.052*g);wd-=sk*min(0.,dot(wd,sk))*.8;wd*=(.72+.28*g)/(1.+length(wd)/.042);p+=w*w*(wd+sk*.016*sin(uWt2*3.1+ph*1.3));vec4 q=modelViewMatrix*vec4(p,1.);vec3 s=normalize(normalMatrix*sk);n=s;h=w;f=dot(s,normalize(-q.xyz));'+(s<2?'if(uGr<.08)q=vec4(0.,0.,9.,1.);':'')+(o?'vec3 e=normalize(normalMatrix*normal);q.xyz+=e*.0058;q.xy*=(q.z-.012)/q.z;q.z-=.012;':'')+'gl_Position=projectionMatrix*q;}';
const TFF=o=>o?'varying float f,h;varying vec3 n;void main(){if(f>.50)discard;gl_FragColor=vec4(mix(vec3(.29,.055,.21),vec3(.985,.965,.98),smoothstep(.24,.48,f)),1.);}':'uniform vec3 uL,cF;varying float f,h,pk;varying vec3 n;void main(){if(f>.52&&pk<.9)discard;float d=dot(normalize(n),uL)*.5+.5;float k=1.-smoothstep(.12,.42,f);vec3 c=cF*mix(vec3(.992,.978,.992),mix(vec3(.90,.85,.93),vec3(1.),smoothstep(.15,.55,d))*mix(vec3(1.),vec3(.96,.91,.96),h),k);c*=mix(vec3(1.),vec3(1.,.90,.90),pk*(1.-h*.5));gl_FragColor=vec4(c,1.);}';
// ขนแหลม: ติดกับผิวหัวถาวร เส้นขอบเห็นเฉพาะริมรูปทรง
{const g0=PT.head[0].geometry,po=g0.attributes.position,no=g0.attributes.normal,mt=g0.attributes.mt,mn=g0.attributes.mn,n=po.count,k0=ONE.hm;let sd=7;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647;
 const V=[],P=[],N=[],K=[],W=[],I=[];const a=new T.Vector3(),b=new T.Vector3(),d=new T.Vector3(),e=new T.Vector3(),f=new T.Vector3(),c=new T.Vector3();let y0=9,y1=-9;for(let i=0;i<n;i++){y0=Math.min(y0,po.getY(i));y1=Math.max(y1,po.getY(i))}
 const near=(x,y,z,m)=>V.some(q=>(q.x-x)**2+(q.y-y)**2*.8+(q.z-z)**2<m*m);
 for(let t=0;t<60000&&V.length<330;t++){const i=rnd()*n|0;a.set(po.getX(i)+mt.getX(i)*k0,po.getY(i)+mt.getY(i)*k0,po.getZ(i)+mt.getZ(i)*k0);b.set(no.getX(i),no.getY(i),no.getZ(i)).lerp(e.set(mn.getX(i),mn.getY(i),mn.getZ(i)),k0).normalize();
  if(a.y<.72||a.y>1.20||b.z>.42||b.y<-.34||b.y>.4)continue;if(a.z>.16)continue;if(near(a.x,a.y,a.z,.086))continue;V.push(a.clone());
  const low=1-Math.min(1,(a.y-.66)/.55),L=(.075+.095*rnd()*rnd()+.02*rnd())*(.75+.4*low),w=.036+.015*rnd();
  d.copy(b).multiplyScalar(.26+.24*rnd());d.y-=.80+.30*rnd();d.z-=.04+.22*rnd();d.normalize();e.crossVectors(b,d).normalize();f.crossVectors(d,e).normalize();a.addScaledVector(b,-.026);
  const m=5,o=P.length/3;for(let j=0;j<=m;j++){const u=j/m,ww=w*(1-u)**.9*(1+.35*u);c.copy(a).addScaledVector(d,L*u);c.addScaledVector(b,.22*L*u*u);for(let q=0;q<6;q++){const h=q/6*6.2832,cx=Math.cos(h),cy=Math.sin(h);P.push(c.x+(e.x*cx+f.x*cy*.42)*ww,c.y+(e.y*cx+f.y*cy*.42)*ww,c.z+(e.z*cx+f.z*cy*.42)*ww);N.push(e.x*cx+f.x*cy,e.y*cx+f.y*cy,e.z*cx+f.z*cy);K.push(b.x,b.y,b.z);W.push(u)}}
  for(let j=0;j<m;j++)for(let q=0;q<6;q++){const A=o+j*6+q,B=o+j*6+(q+1)%6;I.push(A,B,A+6,B,B+6,A+6)}}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('sk',new T.Float32BufferAttribute(K,3));g.setAttribute('w',new T.Float32BufferAttribute(W,1));g.setIndex(I);
 const mk=o=>new T.ShaderMaterial({uniforms:{uL:UN.uL,cF:UN.cFur,uWi:UN.uWi,uWt2:UN.uWt2},vertexShader:TFV(o,2),fragmentShader:TFF(o),side:o?T.BackSide:T.FrontSide});
 window.TUFT=[0,1].map(o=>{const m=new T.Mesh(g,mk(o));m.position.copy(PV).negate();m.frustumCulled=false;head.add(m);return m})}
// ===== ตัวท่ายืน 4 ขา: ทุกชิ้นเป็นผิวแยกที่คำนวณรูปใหม่ทุกเฟรมจากโครงกระดูก (สันหลัง ขา 4 ข้างมีข้อ หางหลายข้อ) =====
const LP=(a,b,t)=>a+(b-a)*t,CL=(x,a=0,b=1)=>x<a?a:x>b?b:x,V3=(x,y,z)=>new T.Vector3(x,y,z),FR=x=>x-Math.floor(x);
const SB=new T.Group();root.add(SB);SB.visible=false;const SP={};
const TVS=`attribute vec3 ms;uniform float uMs,uSwN,uWt2,uUl;uniform vec3 uWi;attribute vec3 p0,n0;varying vec3 vP0,vN0;uniform float uO;varying vec3 vN,vV,vP;varying vec2 vU;void main(){vU=uv;vP=position;vP0=p0;vN0=n0;vec3 p=position+ms*uMs+normal*uO*(uUl>0.?smoothstep(.14*uUl,.5*uUl,uv.x):1.);if(uSwN>0.){float h=smoothstep(.02,.26,-position.y);p+=h*h*vec3(uWi.x*.045+.020*sin(uWt2*3.3+position.y*12.),max(0.,-uWi.y)*.03,.010+.008*sin(uWt2*2.7+position.y*14.)+min(0.,uWi.z)*.012);}vN=normalize(normalMatrix*normal);vec4 q=modelViewMatrix*vec4(p,1.);vV=-q.xyz;gl_Position=projectionMatrix*q;}`;
const TFS=`precision highp float;uniform sampler2D uSp,uSm;uniform vec4 uSv;uniform vec3 uTn;uniform float uSo,uG,uDk,uIdS,uFdS;varying vec3 vP0,vN0;vec4 pic(float v){float a=v*.785398;vec3 r=vec3(cos(a),0.,-sin(a)),f=vec3(sin(a),0.,cos(a));vec2 q=vec2(400.+uSv.x*dot(vP0,r),500.-uSv.x*(vP0.y-.98))*.85;vec2 s=(q+vec2(mod(v,4.)*680.,floor(v/4.)*850.))/vec2(2720.,1700.);vec4 m=texture2D(uSm,s);float w=(abs(m.r*255.-uG*16.)<4.?m.g:0.)*smoothstep(.12,.42,dot(normalize(vN0),f));return vec4(texture2D(uSp,s).rgb,w);}uniform vec3 uL,uC,uS,uC2;uniform float uO,uPk;varying vec3 vN,vV,vP;varying vec2 vU;
float ln(float x,float c,float w){return 1.-smoothstep(w*.6,w,abs(x-c));}
void main(){if(uFdS<1.&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=uFdS)discard;if(uIdS>0.){gl_FragColor=vec4(uG*16./255.,0.,.5,1.);return;}if(uO>0.){gl_FragColor=vec4(.29,.055,.21,1.);return;}vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;float d=dot(N,uL)*.5+.5,k=smoothstep(.22,.80,d);vec3 c=mix(uS,uC,k);float f=1.-max(dot(N,normalize(vV)),0.);c=mix(c,uS,smoothstep(.55,1.,f)*.45);
#if K==1
c=mix(c,vec3(1.,.80,.83)*mix(.93,1.,k),uPk*smoothstep(.55,1.,vU.x)*.55);
#elif K==2
float t=vU.x;c=mix(c,vec3(1.,.82,.85)*mix(.93,1.,k),smoothstep(.72,.95,t)*.75);
#elif K==3
float z=vU.y*2.-1.,a=vU.x;c=mix(c,vec3(.60,.42,.72),max(max(ln(a,.80,.022),ln(a,.90,.022))*step(abs(z),.86),max(ln(abs(z),.72,.025),ln(abs(z),.86,.025))*step(a,.90)));
#elif K==10
float a=vU.x;c=mix(c,vec3(.58,.42,.74),max(ln(a,.80,.022),ln(a,.90,.022)));
#elif K==4
float a=vU.x;c=mix(c,vec3(.60,.42,.72),max(ln(a,.35,.10),ln(a,.72,.10))*uPk);
#elif K==5
float w=fract(vU.y*NP);float g=smoothstep(0.,.16,w)*(1.-smoothstep(.80,1.,w));c*=mix(.70,1.,g);c=mix(c,c*1.22+.03,ln(w,.35,.18)*.6);c*=mix(1.,.82,ln(vU.x,.70,.025));if(vU.x>.80)c*=.62;
#elif K==6
vec2 q=vec2(vU.x*SX,vU.y*SY);q.x+=.5*step(1.,mod(q.y,2.));vec2 h=fract(q)-.5;c=mix(c,vec3(1.,.93,.98),(1.-smoothstep(.17,.23,length(h)))*uPk);
#elif K==7
c=mix(vec3(.93,.62,.08),vec3(1.,.90,.28),smoothstep(.3,.8,d));
#elif K==8
{vec3 q=vP;float to=max(ln(q.x,.034,.007),ln(q.x,-.034,.007))*step(.05,q.z)*smoothstep(-.055,-.01,q.y)*(1.-smoothstep(.02,.045,q.y));c=mix(c,vec3(.40,.12,.30),to);c=mix(c,vec3(1.,.83,.86)*mix(.93,1.,k),.35);
float b=-N.y;if(q.y<-.03){vec2 g=vec2(q.x,q.z)/vec2(.10,.12);float e=1.-smoothstep(.34,.42,length((g-vec2(0.,-.2))*vec2(.85,1.05)));for(int i=0;i<4;i++){float a=(float(i)-1.5)*.62;e=max(e,1.-smoothstep(.13,.18,length(g-vec2(sin(a)*.62,cos(a)*.60))));}c=mix(c,vec3(.985,.60,.72),e);}}
#elif K==9
{float a=atan(vP.y,vP.x),r=length(vP.xy);float w=sin(vP.x*70.+vP.y*38.+sin(vP.z*22.)*2.2);c*=mix(.80,1.,smoothstep(-.6,.1,w));}
#endif
if(uSo>.5&&uG>.5){float v=mod(atan(vN0.x,vN0.z)/.785398+8.,8.),i=floor(v),f=smoothstep(.3,.7,v-i);vec4 a=pic(mod(i,8.)),b=pic(mod(i+1.,8.));float wa=a.a*(1.-f),wb=b.a*f,W=wa+wb;vec3 q=(a.rgb*wa+b.rgb*wb)/max(W,1e-4);if(uDk>.5)q=dot(q,vec3(.3,.5,.2))/dot(vec3(uDk>1.5?.659:.984,uDk>1.5?.278:.282,uDk>1.5?.604:.812),vec3(.3,.5,.2))*uTn;else q*=uTn;q*=mix(.90,1.,k);c=mix(c,q,smoothstep(0.,.55,W));}
gl_FragColor=vec4(c,1.);}`;
const COL={fur:[[1,.99,.995],[.85,.79,.89]],top:[[1,1,1],[.82,.77,.90]],lav:[[.905,.875,.985],[.75,.70,.88]],sk:[[.70,.30,.64],[.47,.16,.42]],rib:[[.985,.30,.81],[.80,.13,.60]],thin:[[.99,.58,.86],[.80,.38,.72]]};
const PIC={sp:{value:null},sm:{value:null},v:{value:new T.Vector4(333,0,0,0)},on:{value:0},fd:{value:1},ms:{value:0}};let GID=0;const gid=(g,f)=>{GID=g;const r=f();GID=0;return r};const SU=[],smat=(k,col,o={})=>{const c=COL[col]||[[1,1,1],[.8,.8,.8]];const u={uMs:PIC.ms,uSwN:{value:o.swn||0},uUl:{value:o.ul||0},uWt2:UN.uWt2,uWi:UN.uWi,uL:UN.uL,uC:{value:new T.Color(...c[0])},uS:{value:new T.Color(...c[1])},uC2:{value:new T.Color()},uO:{value:0},uPk:{value:o.pk??1},uSp:PIC.sp,uSm:PIC.sm,uSv:PIC.v,uSo:PIC.on,uFdS:PIC.fd,uIdS:UN.uId,uTn:{value:new T.Color(1,1,1)},uG:{value:GID},uDk:{value:0}};SU.push([u,col]);const mk=w=>new T.ShaderMaterial({vertexShader:TVS,fragmentShader:TFS,uniforms:w?{...u,uO:{value:w}}:u,defines:{K:k,NP:'22.',SX:(o.sx||6).toFixed(1),SY:(o.sy||8).toFixed(1)},side:w?T.BackSide:T.DoubleSide});return[mk(0),mk(o.ow??.0105)]};
const addM=(n,g,mt,par=SB)=>{const a=mt.map(m=>{const q=new T.Mesh(g,m);q.frustumCulled=false;par.add(q);return q});(SP[n]=SP[n]||[]).push(...a);return a};
// ผิวแบบตาราง (u ตามยาว, v รอบวง) อัปเดตตำแหน่ง+ทิศผิวทุกเฟรม
const grid=(n,nu,nv,mt,par,uvf)=>{const N=(nu+1)*(nv+1),P=new Float32Array(N*3),Q=new Float32Array(N*3),W=new Float32Array(N*2),I=[];for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){const k=i*(nv+1)+j,u=uvf?uvf(i/nu,j/nv):[i/nu,j/nv];W[k*2]=u[0];W[k*2+1]=u[1];if(i<nu&&j<nv)I.push(k,k+1,k+nv+1,k+1,k+nv+2,k+nv+1)}const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(P,3));g.setAttribute('normal',new T.BufferAttribute(Q,3));g.setAttribute('uv',new T.BufferAttribute(W,2));g.setIndex(I);addM(n,g,mt,par);const o=V3();let sg=0;
 let E0=0;const FF=f=>{for(let i=0;i<=nu;i++){for(let j=0;j<nv;j++){f(i/nu,j/nv,o);const k=(i*(nv+1)+j)*3;P[k]=o.x;P[k+1]=o.y;P[k+2]=o.z}const a=i*(nv+1)*3,b=a+nv*3;P[b]=P[a];P[b+1]=P[a+1];P[b+2]=P[a+2]}
  const at=(i,j)=>(i*(nv+1)+(j+nv)%nv)*3;for(let i=0;i<=nu;i++){let zx=0,zy=0,zz=0;for(let j=0;j<=nv;j++){const a=at(Math.max(0,i-1),j),b=at(Math.min(nu,i+1),j),c=at(i,j-1),d=at(i,j+1),k=(i*(nv+1)+j)*3;const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],vx=P[d]-P[c],vy=P[d+1]-P[c+1],vz=P[d+2]-P[c+2];let x=vy*uz-vz*uy,y=vz*ux-vx*uz,z=vx*uy-vy*ux,l=Math.hypot(x,y,z);if(l<1e-7){const e=at(i?i-1:1,0),h=at(i,0);let sx=0,sy=0,sz=0;for(let q=0;q<nv;q++){const m=at(i?i-1:1,q);sx+=P[m];sy+=P[m+1];sz+=P[m+2]}x=P[h]-sx/nv;y=P[h+1]-sy/nv;z=P[h+2]-sz/nv;E0=1;l=Math.hypot(x,y,z)||1}const c0=l>=1e-7&&!E0?sg||1:1;E0=0;Q[k]=x/l*c0;Q[k+1]=y/l*c0;Q[k+2]=z/l*c0}}
  if(!sg){let s=0;for(let i=1;i<nu;i++){let mx=0,my=0,mz=0;for(let j=0;j<nv;j++){const k=at(i,j);mx+=P[k]/nv;my+=P[k+1]/nv;mz+=P[k+2]/nv}for(let j=0;j<nv;j++){const k=at(i,j);s+=(P[k]-mx)*Q[k]+(P[k+1]-my)*Q[k+1]+(P[k+2]-mz)*Q[k+2]}}sg=s<0?-1:1;if(sg<0){const a=g.index.array;for(let i=0;i<a.length;i+=3){const t=a[i];a[i]=a[i+1];a[i+1]=t}g.index.needsUpdate=true;return FF(f)}}
  g.attributes.position.needsUpdate=g.attributes.normal.needsUpdate=true};return FF};
const ball=(n,rx,ry,rz,mt,par)=>{const g=new T.SphereGeometry(1,28,20);g.scale(rx,ry,rz);g.computeVertexNormals();const m=addM(n,g,mt,par);return m};
// ---- โครงตัว
const BD={si:0,y:0,pitch:0,roll:0,yaw:0,flex:0,bend:0,ax:0};const tmp=V3(),ea=new T.Euler(0,0,0,'YXZ'),mb=new T.Matrix4();const PC=V3(0,.50,-.10);
const Bt=(x,y,z,o=V3())=>{z=-.1+(z+.1)*(1-.30*BD.si);const q=(z+.1)/.5;x+=BD.bend*q*q*.5;y+=BD.flex*(1-q*q)*.5;if(z<-.1)x+=BD.yaw*(z+.1);o.set(x-PC.x,y-PC.y,z-PC.z).applyEuler(ea).add(PC);o.y+=BD.y;o.z+=.05*BD.si;return o};
const TZ=s=>LP(-.64,.42,s),TE=s=>Math.pow(Math.max(0,1-Math.pow(Math.abs(2*s-1),3)),1/2.1),TRx=s=>(.262-.028*s)*TE(s),TRy=s=>(.232+.012*Math.sin(s*3.14))*TE(s),TY=s=>.505+.02*s;
const onT=(s,th,off,o)=>{const sn=Math.sin(th),cs=Math.cos(th);return Bt(sn*(TRx(s)+off),TY(s)+cs*(TRy(s)+off),TZ(s),o)};
const mFur=()=>smat(1,'fur',{pk:0});
const gBody=gid(4,()=>grid('body',34,32,mFur()));
const gBl=grid('top',26,40,smat(0,'top'));const gCol=grid('top',14,96,smat(10,'lav',{ow:.008}),SB,(u,v)=>[u,v<.5?v*2:2-v*2]),gNk=grid('neck',8,28,smat(1,'fur',{pk:0}));
const NPL=22,gSk=grid('skirt',16,NPL*8,smat(5,'sk'));
// ---- ขา: 0 หน้าซ้าย 1 หน้าขวา 2 หลังซ้าย 3 หลังขวา
const LG=[0,1,2,3].map(i=>{const f=i<2,s=i%2?-1:1,g=new T.Group();SB.add(g);GID=6+i;ball('paw'+i,.108,.074,.128,smat(8,'fur',{ow:.0095}),g);return{f,s,g,home:[s*(f?.135:.155),0,f?.26:-.45],leg:(GID=0,grid('leg'+i,16,22,smat(1,'fur',{ow:.0095,ul:1,pk:.5}))),sl:f?grid('top',16,28,smat(0,'top',{ul:.45})):null,cu:f?grid('top',8,28,smat(4,'lav',{ow:.007})):null,p:V3(),fr:V3(),sw:0,q:0,dur:.2,yaw:0,lift:0}});
// ---- หาง
const NT=10,TL=.112,TP=[...Array(NT)].map(()=>V3()),TR=[...Array(NT)].map(()=>V3());const gTail=gid(10,()=>grid('tail',44,24,smat(2,'fur')));
// ---- โบว์ปั้นจริง
const bow3=(n,sc,col,dots)=>{const g=new T.Group();SB.add(g);const o={sx:4,sy:7,pk:dots?1:0,ow:.008};const tails=[];for(const s of[1,-1]){grid(n,14,18,smat(6,col,o),g)((u,v,q)=>{const a=v*6.2832,w=Math.pow(Math.sin(Math.PI*Math.pow(u,.72)),.8)*(1-.25*(1-u)),x=u*.17;q.set(s*x,(.02+Math.sin(a)*.085*w+x*.18)*1,Math.cos(a)*.042*w).multiplyScalar(sc)});const t=new T.Group();g.add(t);t.userData.s=s;tails.push(t);grid(n,10,14,smat(6,col,{...o,sx:3,sy:4}),t)((u,v,q)=>{const a=v*6.2832,w=(.018+.038*u)*(u>.98?.001/.05:1)*(u<.02?.3:1);q.set(s*(.015+u*.055)+Math.cos(a)*w,-u*.175-(u>.9?Math.abs(Math.cos(a))*.02:0),Math.sin(a)*.010+.018*Math.sin(u*3)).multiplyScalar(sc)})}ball(n,.034*sc,.036*sc,.034*sc,smat(0,col,{ow:.008}),g);g.userData.tails=tails;return g};
const BN=(()=>{const g=new T.Group();SB.add(g);const s=PT.neckbow[0].geometry,q=new T.BufferGeometry(),n=s.attributes.position.count,P=new Float32Array(n*3),N=new Float32Array(n*3);for(let i=0;i<n;i++){P[i*3]=s.attributes.position.getX(i)-KP.neck[0];P[i*3+1]=s.attributes.position.getY(i)-KP.neck[1];P[i*3+2]=s.attributes.position.getZ(i)-KP.neck[2];N[i*3]=s.attributes.on.getX(i);N[i*3+1]=s.attributes.on.getY(i);N[i*3+2]=s.attributes.on.getZ(i)}q.setAttribute('position',new T.BufferAttribute(P,3));q.setAttribute('normal',new T.BufferAttribute(N,3));q.setAttribute('uv',new T.BufferAttribute(new Float32Array(n*2),2));q.setIndex(s.index);q.scale(1.05,.95,1.05);addM('top',q,smat(0,'thin',{ow:.0095,swn:1}),g);g.userData.tails=[];return g})(),BT=(()=>{const g=new T.Group();SB.add(g);const w=NB3.tailbow.w;w.parent.remove(w);w.position.set(0,0,0);w.rotation.set(0,0,0);g.add(w);g.userData.tails=[];return g})();
const starG=(()=>{const s=new T.Shape();for(let i=0;i<10;i++){const a=i*Math.PI/5+Math.PI/2,r=i%2?.028:.058;s[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r)}const g=new T.ExtrudeGeometry(s,{depth:.012,bevelEnabled:true,bevelSize:.006,bevelThickness:.008,bevelSegments:2});g.translate(0,0,-.006);return g})();const ST3=new T.Group();SB.add(ST3);addM('star',starG,smat(7,'gold',{ow:.007}),ST3);
const PF=new T.Group();S.add(PF);{const M1=smat(7,'gold',{ow:.007}),M2=smat(0,'thin',{ow:.007});for(let i=0;i<14;i++){const g=new T.Group();addM('puff',starG,i%2?M1:M2,g);PF.add(g)}}PF.visible=false;
// ---- ของเล่น เงา พื้น
const BL=new T.Group();S.add(BL);{const g=ball('ball',.13,.13,.13,smat(9,'rib',{ow:.010}),BL)}BL.visible=false;
const flat=(r,fs,ord,u={})=>{const m=new T.Mesh(new T.PlaneGeometry(r*2,r*2),new T.ShaderMaterial({uniforms:{uA:{value:1},...u},vertexShader:'varying vec2 u;varying vec2 w;void main(){u=uv*2.-1.;vec4 q=modelMatrix*vec4(position,1.);w=q.xz;gl_Position=projectionMatrix*viewMatrix*q;}',fragmentShader:'precision highp float;varying vec2 u,w;uniform float uA;void main(){'+fs+'}',transparent:true,depthWrite:false,side:T.DoubleSide}));m.rotation.x=-Math.PI/2;m.renderOrder=ord;m.frustumCulled=false;S.add(m);return m};
const SHF='float r=length(u);gl_FragColor=vec4(.36,.18,.40,uA*.30*(1.-smoothstep(.35,1.,r)));';const SD=flat(.62,SHF,201),SD2=flat(.17,SHF,201);SD.scale.set(.62,1.05,1);
const FLR=flat(7,'vec2 q=w/.55;q.x+=.5*mod(floor(q.y),2.);vec2 h=fract(q)-.5;float a=atan(h.y,h.x),r=length(h);float f=1.-smoothstep(.055,.075,r/(1.+.35*cos(a*5.)));gl_FragColor=vec4(vec3(1.,.97,.99),uA*.85*f*(1.-smoothstep(.25,.62,length(u))));',200);FLR.position.y=-.004;
// ===== การเคลื่อนไหว =====
let NAR=false;const MV={want:'sit',st:'sit',tm:0,x:0,z:0,yaw:0,v:0,w:0,ph:0,rb:0,air:0,hy:0,cr:0,k:0,sub:'',sb:0,n:0,bx:.8,bz:.75,bvx:0,bvz:0,bq:0,wig:0,paw:0,t:0,zoom:1,cx:0,cz:0,fl:0,wp:0,sq:1,neck:V3(0,.58,0),pf:9,px:0,pz:0,hv:0,lx:0,ly:0};
const SIT={p:.62,y:.105};const SPR={};const spr=(n,acc,k,c,dt)=>{const s=SPR[n]=SPR[n]||[0,0];s[1]+=(-k*s[0]-c*s[1]-acc)*dt;s[0]=CL(s[0]+s[1]*dt,-1,1);return s[0]};
const HD=(yaw,x,z)=>[MV.x+Math.cos(yaw)*x+Math.sin(yaw)*z,MV.z-Math.sin(yaw)*x+Math.cos(yaw)*z];
const SHZ=.06,HK=l=>l.f?0:E((MV.si-(l.s>0?.36:.04))/.60),HM=l=>{const s=HK(l);return l.f?l.home:[l.home[0]+l.s*.125*s,0,l.home[2]+.52*s]};const plantAll=()=>{for(const l of LG){const h=HM(l),[x,z]=HD(MV.yaw,h[0],h[2]);l.p.set(x,0,z);l.fr.copy(l.p);l.sw=0;l.lift=0}};
const tS=[...Array(NT)].map(()=>V3());const tailRest=()=>{const si=MV.si||0;for(let i=0;i<NT;i++){const q=i/(NT-1),sw=Math.sin(MV.t*(2.2+MV.rb*5)-q*3.2)*(.10+.12*q)*q*(1-.4*MV.rb)*(1+1.6*UN.uTf.value);let z=0,y=0;for(let j=0;j<i;j++){const b=LP(.75+.9*j/(NT-1)*(1.15),.25+.35*j/(NT-1),MV.rb);z-=Math.cos(b)*TL;y+=Math.sin(b)*TL}Bt(sw,.62+y,-.60+z,tS[i])}TR[0].copy(tS[0]);for(let i=1;i<NT;i++){if(!si){TR[i].copy(tS[i]);continue}const ps=1.35+2.75*(i-1)/(NT-2);tmp.copy(tS[i]).sub(tS[i-1]).normalize().multiplyScalar(1-si);tmp.x-=Math.sin(ps)*si*.78;tmp.z-=Math.cos(ps)*si*.78;tmp.y-=1.1*si*CL((TR[i-1].y-.20)*3.2);TR[i].copy(TR[i-1]).add(tmp.setLength(TL));{const m=.12+.07*si*Math.min(1,i/3);if(TR[i].y<m)TR[i].y=m}}if(si)for(let i=1;i<NT;i++){const q=i/(NT-1),k=q*q*si;TR[i].y+=k*(UN.uTf.value*.42+.05*q*(.5+.5*Math.sin(MV.t*1.4)));TR[i].x-=UN.uTail.value*.07*k}};
const toW=(o)=>{const[x,z]=HD(MV.yaw,o.x,o.z);o.x=x;o.z=z;return o},toL=(o)=>{const dx=o.x-MV.x,dz=o.z-MV.z,c=Math.cos(MV.yaw),s=Math.sin(MV.yaw);o.x=c*dx-s*dz;o.z=s*dx+c*dz;return o};
const steer=(tx,tz,dt,mx)=>{let d=Math.atan2(tx-MV.x,tz-MV.z)-MV.yaw;d=Math.atan2(Math.sin(d),Math.cos(d));MV.w+=(CL(d*3,-mx,mx)-MV.w)*Math.min(1,dt*6);return Math.hypot(tx-MV.x,tz-MV.z)};
// ตบบอล: มือกับบอลใช้เส้นเวลาเดียวกัน [เวลา, ข้าง, สูง, ห่างหน้า, น้ำหนัก, เงย, เอียง] (ข้าง/หน้า วัดจากบอล)
const KF=(K,t,o)=>{let i=0;while(i<K.length-2&&t>K[i+1][0])i++;const a=K[i],b=K[i+1],u=E(CL((t-a[0])/(b[0]-a[0])));for(let j=1;j<7;j++)o[j-1]=LP(a[j],b[j],u);return o};
const BA1=.42,BA2=1.06,BAE=1.50,K1=[[0,.21,.10,-.10,0,0,0],[.24,.27,.34,-.06,1,-.75,.25],[.33,.26,.31,-.03,1,-.6,.3],[BA1,.195,.155,-.03,1,-.15,.35],[.56,.10,.150,-.02,1,-.1,.35],[.70,.18,.20,-.10,.8,-.2,.1],[.86,.21,.10,-.16,0,0,0]],K2=[[.56,.21,.10,-.10,0,0,0],[.82,.26,.36,-.07,1,-.85,.2],[.96,.27,.33,-.04,1,-.7,.3],[BA2,.195,.155,-.03,1,-.1,.4],[1.24,-.04,.175,-.01,1,.05,.45],[1.34,-.07,.24,-.02,.9,-.2,.2],[BAE,.15,.10,-.20,0,0,0]];
const BT2=[[0,0,0,0,0,0],[0,0,0,0,0,0]],PSH=.095;
const aim=()=>{const M=MV,c=Math.cos(M.yaw),q=Math.sin(M.yaw);let b=-9,o=null;for(let i=0;i<24;i++){const a=i/24*6.2832+M.n*.4,dx=Math.sin(a)*1.35+(M.ox||0)-M.bx,dz=Math.cos(a)*.62+.38+(M.oz||0)-M.bz,l=Math.hypot(dx,dz);if(l<.75)continue;const x=(c*dx-q*dz)/l,z=(q*dx+c*dz)/l,g=-Math.abs(z-.35)*1.6-Math.max(0,-z)*3+.25*Math.min(l,1.8)+(Math.cos(a)*.35);if(Math.abs(x)>.5&&g>b){b=g;o=[dx,dz,x>0?1:-1]}}return o||[c*.9,-q*.9,1]};
const setSub=s=>{MV.sub=s;MV.sb=0};
function step(dt,act2){const M=MV;M.t+=dt;M.pf+=dt;M.tm+=dt;const ov=M.v,ow=M.w,oy=M.hy;let vd=0,ac=2.6,crT=0,wig=0,paw=0;M.air=0;
 M.body=true;if(M.st==='sit'){M.hy=0;M.sq=1;M.si=1;M.hk=0;M.nd=0;if(M.want!=='sit'){M.st='up';M.tm=0}}
 if(M.st==='up'||M.st==='down'){const up=M.st==='up',T1=1.5,a=CL(M.tm/T1),b=up?a:1-a,q=x=>{x=CL(x);return x*x*x*(x*(x*6-15)+10)};M.hy=0;M.si=1-q((b-.06)/.90);M.hk=q((b-.02)/.92);M.sq=1-.028*Math.sin(q(b/.52)*3.1416)+.022*Math.sin(q((b-.45)/.5)*3.1416);M.nd=.07*Math.sin(q(b/.62)*3.1416)-.05*Math.sin(q((b-.42)/.55)*3.1416);if(M.tm>=T1){M.st=up?'std':'sit';M.sq=1;M.sub='';M.tm=0;M.si=up?0:1;M.nd=0;M.hk=up?1:0}}
 if(M.st==='std'){const run=M.want==='run',lim=1.35;M.hy=0;if(M.want!=='play'){M.sub='';M.pz=0}
  if(M.want==='sit'){if(M.v<.05){let d=(M.face||0)-M.yaw;d=Math.atan2(Math.sin(d),Math.cos(d));if(Math.abs(d)>.12&&M.home){M.w+=(CL(d*4,-2.6,2.6)-M.w)*Math.min(1,dt*8);vd=0}else{M.w=0;M.v=0;M.st='down';M.tm=0;M.k=0}}else M.w*=1-Math.min(1,dt*6)}
  else if(M.want==='stand'){M.w*=1-Math.min(1,dt*6)}
  else if(M.want==='go'){const q=GO(dt);vd=q[0];ac=q[1]}
  else if(M.want==='walk'||run){vd=run?1.95:.62;const a=M.wp*2.4+1.2,R0=run?1.75:1.15;if(steer(Math.sin(a)*R0,Math.cos(a)*R0*.8,dt,run?2.4:1.3)<(run?.55:.35))M.wp++}
  else if(M.want==='follow'||M.want==='rfollow'){const RN=M.want==='rfollow';if(window.FP){const q=FP(M.t);M.fx=q[0];M.fy=q[1];M.fs=1}const a=C.aspect||1,hw=Math.max(V.h,V.h*.86/a)*M.zoom*a*.86,A=V.az*Math.PI/180,X=CL((M.fx||0)*hw/.86,Math.min(0,1.12-hw/.86),Math.max(0,hw/.86-1.12)),D=CL(-((M.fy||0)+.35)*1.7,-1.2,1.2),tx=Math.cos(A)*X+Math.sin(A)*D,tz=-Math.sin(A)*X+Math.cos(A)*D,d=M.fs?Math.hypot(tx-M.x,tz-M.z):0;if(d>.42)M.go=1;if(d<.20)M.go=0;if(M.go){let q=Math.atan2(tx-M.x,tz-M.z)-M.yaw;q=Math.abs(Math.atan2(Math.sin(q),Math.cos(q)));vd=(RN?LP(.75,2.2,E((d-.25)/.75)):LP(.55,.80,E((d-.5)/.8)))*LP(1,RN?.38:.25,E((q-.5)/1.2));if(RN)ac=4.6;steer(tx,tz,dt,RN?4.4:LP(3.4,2.6,E(d/2)))}else{let q=A-M.yaw;q=Math.atan2(Math.sin(q),Math.cos(q));M.w+=((M.v<.25&&Math.abs(q)>.05?CL(q*3.2,-2.4,2.4):0)-M.w)*Math.min(1,dt*7)}M.lx2=M.go||!M.fs?0:CL(((M.fx||0)*hw-(M.x*Math.cos(A)-M.z*Math.sin(A)))*1.6,-1,1)}
  else if(M.want==='play'){M.sb+=dt;const d=Math.hypot(M.bx-M.x,M.bz-M.z);if(!M.sub)setSub('chase');
   if(M.sub==='chase'){/* อ้อมไปอยู่หลังบอล จะได้หันหน้ามาทางคนดูตอนตบ */const px=M.x-M.bx,pz=M.z-M.bz;if(M.sb<=dt*1.5)M.sg=Math.abs(px)>.12?Math.sign(px):(Math.sin(M.yaw)<0?-1:1);const okb=pz<-.34*d||M.sb>4.5;if(okb){vd=d>1?1.9:1.1;steer(M.bx,M.bz,dt,3.6)}else{const fr=pz>-.05&&px*M.sg<.62,tx=M.bx+M.sg*(fr?.95:.55),tz=M.bz-(fr?.05:.80);let q=Math.atan2(tx-M.x,tz-M.z)-M.yaw;q=Math.abs(Math.atan2(Math.sin(q),Math.cos(q)));vd=1.6*LP(1,.35,E((q-.4)/1.2));steer(tx,tz,dt,4.4)}if(okb&&d<1.05&&Math.hypot(M.bvx,M.bvz)<.5)setSub('crouch')}
   if(M.sub==='crouch'){ac=7;crT=1;let q=Math.atan2(M.bx-M.x,M.bz-M.z)-M.yaw;q=Math.atan2(Math.sin(q),Math.cos(q));M.w+=(CL(q*4,-2.5,2.5)-M.w)*Math.min(1,dt*8);wig=E((M.sb-.3)/.2);if(M.sb>1.15&&Math.abs(q)<.25){setSub('jump');M.jd=Math.max(.04,d-.54)}}
   if(M.sub==='jump'){const q=M.sb/.5;M.w=0;M.v=0;vd=0;M.air=1;M.hy=Math.sin(Math.min(1,q)*Math.PI)*.34;const k=M.jd*dt/.5;M.x+=Math.sin(M.yaw)*k;M.z+=Math.cos(M.yaw)*k;if(q>=1){M.hy=0;M.air=0;setSub('bat')}}
   if(M.sub==='bat'){ac=8;M.w=0;M.v=0;const t=M.sb,c=Math.cos(M.yaw),q=Math.sin(M.yaw);if(!M.bt){M.bt=1;M.hit=0;M.bvx=M.bvz=0;M.am=aim();M.b0=toL(V3(M.bx,0,M.bz))}
    const e=M.am[2],B=M.b0,z=B.z;if(!M.hit){const u=CL((t-BA1)/.26),bx=B.x-e*PSH*(1-(1-u)*(1-u)),[X,Z]=HD(M.yaw,bx,z),mx=X-M.bx,mz=Z-M.bz,l=Math.hypot(mx,mz);M.bx=X;M.bz=Z;if(l>1e-5)BL.rotateOnWorldAxis(tmp.set(mz/l,0,-mx/l),l/.13),BL.quaternion.normalize();if(t>=BA2){M.hit=1;M.n++;M.bvx=M.am[0]*2.4;M.bvz=M.am[1]*2.4}}
    // มือแรกแตะเบา ๆ มือหลังปัดจริง · e = ทิศที่บอลจะไป (มือปัดอยู่ฝั่งตรงข้าม)
    const i1=e>0?0:1,i2=1-i1;KF(K1,t,BT2[i1]);KF(K2,t,BT2[i2]);for(const[i,sg,x0]of[[i1,e,B.x],[i2,-e,B.x-e*PSH]]){const o=BT2[i];o[0]=x0+sg*o[0];o[2]=z+o[2]}
    M.bl=(t<.62?-1:1)*(i1?1:-1);if(t>=BAE){M.bt=0;setSub(M.n%2?'chase':'spin')}}
   if(M.sub==='spin'){vd=.75;M.w+=(6.2-M.w)*Math.min(1,dt*7);if(M.sb>2.0)setSub('chase')}}
  M.v+=CL(vd-M.v,-ac*dt*1.4,ac*dt);if(M.v<.01&&vd===0)M.v=0}
 if(M.sub!=='bat'){M.bt=0;M.bl=0;for(const o of BT2)o[3]*=1-Math.min(1,dt*14)}
 if(M.st==='std'){const on=M.want==='play'&&M.sub!=='spin'&&M.sub!=='jump',p=tmp.set(M.bx,0,M.bz);toL(p);const an2=on?CL(Math.atan2(p.x,Math.max(.12,p.z)),-.75,.75):0,k=Math.min(1,dt*9);M.nd+=((on?LP(.17,.03,CL((p.length()-.5)/1.2)):0)-M.nd)*k;M.hl=(M.hl||0)+(an2*.6-(M.hl||0))*k;M.br=(M.br||0)+((M.bl||0)*.055-(M.br||0))*k}else{M.hl=0;M.br=0}
 M.yaw+=M.w*dt;if(M.st==='std'){M.x+=Math.sin(M.yaw)*M.v*dt;M.z+=Math.cos(M.yaw)*M.v*dt}else M.w*=.8;
 M.bx+=M.bvx*dt;M.bz+=M.bvz*dt;const bs=Math.hypot(M.bvx,M.bvz);M.bvx*=1-Math.min(1,dt*2.4);M.bvz*=1-Math.min(1,dt*2.4);if(bs>.01){tmp.set(M.bvz/bs,0,-M.bvx/bs);BL.children.forEach(m=>{});BL.rotateOnWorldAxis(tmp.normalize(),bs*dt/.13);BL.quaternion.normalize()}
 M.cr+=(crT-M.cr)*Math.min(1,dt*9);M.wig+=(wig-M.wig)*Math.min(1,dt*10);M.paw+=(paw-M.paw)*Math.min(1,dt*22);
 M.rb+=(E((M.v-.75)/.8)-M.rb)*Math.min(1,dt*8);const stride=LP(.52,1.18,M.rb)*(M.v<.62&&M.v>0?LP(.55,1,M.v/.62):1),duty=LP(.62,.34,M.rb),SV=Math.max(M.v,Math.abs(M.w)*.30*Math.min(1,M.v*3));M.ph+=SV/stride*dt;
 // โครงลำตัว
 const ph=M.ph*6.2832,mvk=CL(M.v/.4)*(1-M.air),wk=mvk*(1-M.rb),rk=mvk*M.rb;BD.y=wk*.012*Math.cos(ph*2)+rk*.055*(.5-.5*Math.cos(2*(ph-1.4)))-M.cr*.075+M.hy+(1-M.air)*.004*Math.sin(M.t*2)-SIT.y*M.si;BD.si=M.si;BD.pitch=-SIT.p*M.si-rk*.13*Math.cos(ph-1.4)+M.cr*.20+wk*.012*Math.sin(ph*2)+(M.sub==='jump'?-.30*Math.cos(Math.min(1,M.sb/.5)*Math.PI):0);BD.roll=wk*.035*Math.sin(ph)-M.w*.018*M.v+(M.br||0);BD.yaw=wk*.10*Math.sin(ph)+M.wig*.16*Math.sin(M.t*19)-M.w*.03;BD.bend+=(CL(M.w*.055,-.3,.3)-BD.bend)*Math.min(1,dt*8);BD.flex=rk*.075*Math.sin(ph-1.4)+M.cr*-.02;ea.set(BD.pitch,0,BD.roll);
 // เท้า
 const off=[LP(.25,.50,M.rb),LP(.75,.62,M.rb),LP(0,0,M.rb),LP(.5,.12,M.rb)];let sw=LG.some(l=>l.sw===2);LG.forEach((l,i)=>{const H=HM(l),hx=H[0],hz=H[2]+(M.cr&&l.f?.10*M.cr:0);if(M.st!=='std'){const[x,z]=HD(M.yaw,hx,hz);l.p.set(x,Math.sin(HK(l)*3.1416)*.045,z);l.fr.copy(l.p);l.sw=0;return}
  if(M.air){const u=M.sub==='jump'?Math.min(1,M.sb/.5):.5,[x,z]=HD(M.yaw,hx,hz+(l.f?.13:-.13)*(M.sub==='jump'?1:.3)*Math.sin(u*3.14));l.p.set(x,Math.max(0,M.hy-.02),z);l.sw=0;l.fr.copy(l.p);return}
  if(M.v>.06){const p=FR(M.ph+off[i]);if(p<duty){if(l.sw){l.sw=0}l.p.y*=1-Math.min(1,dt*25)}else{if(l.sw!==1){l.sw=1;l.fr.copy(l.p);l.q0=p}const q=CL((p-l.q0)/(1-l.q0)),tr=((1-p)+duty*.5)*stride/SV,yw=M.yaw+M.w*tr,ym=M.yaw+M.w*tr*.5;const fx=Math.sin(ym)*M.v*tr,fz=Math.cos(ym)*M.v*tr,x=M.x+fx+Math.cos(yw)*hx+Math.sin(yw)*hz,z=M.z+fz-Math.sin(yw)*hx+Math.cos(yw)*hz,e=E(q);l.p.set(LP(l.fr.x,x,e),l.fr.y*(1-q)+Math.sin(q*Math.PI)*LP(.075,.13,M.rb),LP(l.fr.z,z,e))}}
  else{const[x,z]=HD(M.yaw,hx,hz);if(l.sw!==2){if(l.sw===1||l.p.y>.004||(!sw&&Math.hypot(l.p.x-x,l.p.z-z)>.055)||Math.hypot(l.p.x-x,l.p.z-z)>.17){l.sw=2;l.q=0;l.fr.copy(l.p);sw=true}}if(l.sw===2){l.q+=dt/.16;const e=E(l.q);l.p.set(LP(l.fr.x,x,e),l.fr.y*(1-Math.min(1,l.q))+Math.sin(CL(l.q)*Math.PI)*.055,LP(l.fr.z,z,e));if(l.q>=1){l.sw=0;l.p.y=0}}}});
 // หาง: ข้อไล่ตามกัน
 tailRest();for(let i=0;i<NT;i++){const g=toW(TR[i]),k=i<1?1:Math.max(Math.min(1,dt*LP(26,7,i/NT)),CL((MV.si||0)*4));if(i<1)TP[i].copy(g);else{TP[i].lerp(g,k);tmp.copy(TP[i]).sub(TP[i-1]).setLength(TL);TP[i].copy(TP[i-1]).add(tmp);if(TP[i].y<.09)TP[i].y=.09}}
 const by=BD.y,ay=((by-(M.lby??by))/dt-(M.lvy||0))/dt;M.lvy=(by-(M.lby??by))/dt;M.lby=by;const af=CL((M.v-ov)/dt,-9,9),aw=CL((M.w-ow)/dt,-30,30);
 spr('up',CL(ay,-25,25)*.6,190,9,dt);spr('fw',af*.8,150,9,dt);spr('sd',aw*.35+M.w*M.v*1.2,150,9,dt);
 const tg=M.want==='sit'&&(M.st==='sit'||Math.hypot(M.x,M.z)<.25)?1:M.want==='stand'?1.12:M.want.endsWith('follow')?(NAR?1.9:1.62):NAR?1.55:1.36;M.zoom+=(tg-M.zoom)*Math.min(1,dt*2.2);const mvn=M.want==='walk'||M.want==='run'||M.want==='play';const fo=M.want.endsWith('follow')?0:1;M.cx+=((mvn&&!NAR?M.x*.85:M.x)*fo-M.cx)*Math.min(1,dt*(NAR?6:4));M.cz+=((mvn&&!NAR?M.z*.6:M.z)*fo-M.cz)*Math.min(1,dt*(NAR?6:4));M.fl+=((M.st==='sit'&&M.want==='sit'?0:1)-M.fl)*Math.min(1,dt*4)}
// ---- วาดรูปทรงตามโครง
const hp0=V3(),kn=V3(),an=V3(),tn=V3(),n1=V3(),n2=V3(),c0=V3(),c1=V3(),XA=V3(1,0,0);
const crv=(P,t,o)=>{const n=P.length-1,x=CL(t)*n,i=Math.min(n-1,Math.floor(x)),f=x-i,a=P[Math.max(0,i-1)],b=P[i],c=P[i+1],d=P[Math.min(n,i+2)],h=(q,w,e,r)=>.5*(2*w+(e-q)*f+(2*q-5*w+4*e-r)*f*f+(3*w-q-3*e+r)*f*f*f);return o.set(h(a.x,b.x,c.x,d.x),h(a.y,b.y,c.y,d.y),h(a.z,b.z,c.z,d.z))};
const tube=(P,rad,t0=0,t1=1,tw=0)=>{let lu=-1;const nn=V3();return(u,v,o)=>{if(u!==lu){lu=u;const t=LP(t0,t1,u);crv(P,t,c0);crv(P,Math.min(1,t+.02),tn);crv(P,Math.max(0,t-.02),c1);tn.sub(c1).normalize();if(tw&&u>0){n1.copy(nn);n1.addScaledVector(tn,-n1.dot(tn)).normalize()}else n1.copy(XA).addScaledVector(tn,-tn.x).normalize();nn.copy(n1);n2.crossVectors(tn,n1)}const a=-v*6.2832,r=rad(LP(t0,t1,u),v,u);o.copy(c0).addScaledVector(n1,Math.cos(a)*r).addScaledVector(n2,Math.sin(a)*r)}};
const RP=(k,t)=>{const n=k.length-1,x=CL(t)*n,i=Math.min(n-1,x|0);return LP(k[i],k[i+1],E(x-i))};
const NK={c:V3(0,.52,.16),a:V3(0,Math.sin(.62),Math.cos(.62)),b:V3(0,Math.cos(.62),-Math.sin(.62))};const surf=(al,ph,off,o=V3())=>{const d=V3().copy(NK.a).multiplyScalar(Math.cos(al)).addScaledVector(NK.b,Math.cos(ph)*Math.sin(al));d.x+=Math.sin(ph)*Math.sin(al);let a=0,b=1;for(let i=0;i<16;i++){const m=(a+b)/2,x=d.x*m,y=NK.c.y+d.y*m,z=NK.c.z+d.z*m,s=(z+.64)/1.06,ok=s>0&&s<1&&(x/(TRx(s)+1e-5))**2+((y-TY(s))/(TRy(s)+1e-5))**2<1;if(ok)a=m;else b=m}return o.copy(NK.c).addScaledVector(d,a+off)};
const CLR={};const colP=(u,v,st)=>{const k=u+'|'+v+st;if(CLR[k])return CLR[k];const top=v<.5,w=top?v*2:2-v*2,ph=(w*2-1)*3.125,c=Math.abs(Math.cos(ph)),q=Math.abs(Math.sin(ph)),bk=Math.min(2.02/Math.max(c,.01),1.22/Math.max(q,.01)),fr=LP(1.22,st?1.16:.86,E((Math.abs(ph)-1.571)/1.4)),a1=Math.abs(ph)<1.571?Math.min(bk,2.16):fr,al=LP(st?.56:.50,a1,u),e=u<.01||u>.99||w<.01||w>.99,lf=Math.pow(1-u,3);const p0=surf(al,ph,0),s0=(p0.z+.64)/1.06,se=(.345-.16*(p0.y-.51)/Math.max(.05,Math.hypot(p0.x,p0.y-.51)))/1.06,fl=.062*E((CL((.985-s0)/(.985-se))/1.10-.35)/.55);const of=(e?.052:top?.064:.040)+.012*u+fl*1.12,p=p0.clone(),ry=surf(al,ph,1).sub(p0).normalize(),nb=V3(p0.x/.26,(p0.y-TY(s0))/.24,0).normalize();p.addScaledVector(ry.lerp(nb,E((.93-s0)/.16)).normalize(),of);p.addScaledVector(NK.a,.075*lf);p.ph=ph;return CLR[k]=p};
const HSIT=V3(0,.60,.06);const RIBS=[surf(.80,3.1416,.075),surf(1.10,3.1416,.085)],STRS=[surf(.98,2.25,.085),surf(1.06,2.12,.105)],RIB=V3(),STR=V3(),NKC=V3(),NKH=V3();
const eI=new T.Matrix4(),fv=V3(),sA=V3();const BLEND=(d,k)=>{const h=1-Math.abs(d)/k;return h>0?h*h*k*.25:0};
const dLeg=(q,ex,only)=>{let m=9;for(const l of LG){if(!l.PP||only&&!l.f)continue;const a=l.HP,b=l.PP[2];sA.copy(b).sub(a);const t=CL(fv.copy(q).sub(a).dot(sA)/sA.lengthSq());fv.addScaledVector(sA,-t);m=Math.min(m,fv.length()-(l.f?LP(.120,.106,t):LP(.172,.150,t))-ex)}return m};
const dBody=(q,ex)=>{fv.copy(q);fv.y-=BD.y;fv.z-=.05*BD.si;fv.sub(PC).applyMatrix4(eI).add(PC);const w=(fv.z+.1)/.5;fv.x-=BD.bend*w*w*.5;fv.y-=BD.flex*(1-w*w)*.5;const z=-.1+(fv.z+.1)/(1-.30*BD.si),s=CL((z+.64)/1.06,.03,.97),rx=TRx(s)+ex,ry=TRy(s)+ex,f=Math.hypot(fv.x/rx,(fv.y-TY(s))/ry);return(f-1)*Math.min(rx,ry)};
// ดันจุดบนผิวออกจากแกนของตัวเอง
const onTb=(s,th,off,o,ex,only)=>{onT(s,th,off,o);const h=BLEND(dLeg(o,ex,only),.17);if(h>0)onT(s,th,off+h,o);return o};
const tubeB=(P,rad,ex,k,t0,t1)=>{const f=tube(P,rad,t0,t1);return(u,v,o)=>{f(u,v,o);if(u<.02||u>.9)return;const h=BLEND(dBody(o,ex),k)*(1-E((u-.55)/.35));if(h>0){fv.copy(o).sub(c0).normalize();o.addScaledVector(fv,h)}}};
const TH=[];function draw(){eI.makeRotationFromEuler(ea).invert();const o=ST.on,M=MV;const jag=(u,v,n,a)=>a*(Math.abs(FR(v*n+u*3)-.5)*2-.5);
 if(o.top){gCol((u,v,q)=>{const p=tmp.copy(colP(u,v,0)).lerp(colP(u,v,1),M.si);p.ph=colP(u,v,0).ph;const w=u*u*Math.max(0,Math.cos(p.ph))*(.012+.024*Math.sin(UN.uWt2.value*2.9+p.ph*3));Bt(p.x,p.y+w,p.z-w*.4,q)})}
 Bt(0,.50,.20,NKC);Bt(0,.645,.40,M.neck);NKH.copy(M.neck).lerp(HSIT,M.si);NKH.y+=.13;NKH.z-=.02;{const PN=[NKC,NKC.clone().lerp(NKH,.33),NKC.clone().lerp(NKH,.66),NKH];gNk(tube(PN,t=>(o.top?.86:1)*LP(.205,.185,t)))}
 const sk=SPR.up?SPR.up[0]:0,sf=SPR.fw?SPR.fw[0]:0,ss=SPR.sd?SPR.sd[0]:0;
 for(let i=0;i<4;i++){const l=LG[i];an.copy(l.p);toL(an);const wv=i===0?UN.uPaw.value:0,bk=i<2&&!wv?BT2[i]:null,kp=wv;if(wv)an.lerp(tmp.set(.37,LP(.42,.50,M.si),LP(.60,.47,M.si)),CL(wv,0,1.2));else if(bk&&bk[3]>.004)an.lerp(tmp.set(bk[0],bk[1]-.07,bk[2]),bk[3]);an.y+=.070;Bt(l.s*(l.f?.125:.140),.43,l.f?.27:-.42,hp0);(l.HP??=V3()).copy(hp0);const la=.215,lb=.215;tmp.copy(an).sub(hp0);let d=tmp.length();if(d>la+lb-.004){an.copy(hp0).addScaledVector(tmp,(la+lb-.004)/d);d=la+lb-.004}tmp.normalize();const a=(la*la-lb*lb+d*d)/(2*d),h=Math.sqrt(Math.max(0,la*la-a*a));n1.set(l.s*.10,0,l.f?-1:1).addScaledVector(tmp,-n1.dot(tmp)).normalize();kn.copy(hp0).addScaledVector(tmp,a).addScaledVector(n1,h*.8);
  const top=hp0.clone();top.y+=l.f?.06:.08;if(!l.f){TH[i-2]={s:l.s,a:hp0.clone(),b:hp0.clone().lerp(kn,1)}}const PP=l.PP=[top,hp0.clone().lerp(kn,.35),kn.clone(),an.clone()];const R1=l.f?[.02,.125,.105,.090,.086]:[.02,.180,.150,.105,.088];l.leg(tubeB(PP,(t,v,u)=>u>.995?.03:RP(R1,t),0,.17,0,1));
  l.g.position.copy(an);l.g.position.y-=0;l.g.translateZ(0);const lift=CL((l.p.y)/.12)*(l.sw===1?1:.5);l.g.rotation.set(kp>.05?-1.35*CL(kp):lift*.75*(FR(M.ph)<2?1:1)*(bk?1-bk[3]:1)+(bk?bk[4]*bk[3]:0),0,bk?l.s*bk[5]*bk[3]:0);l.g.position.z+=.030;
  if(l.f&&o.top){l.sl(tubeB(PP,(t,v,u)=>u>.96?RP(R1,t)-.004:RP(R1,t)+.024+.020*Math.sin(u*3.1)+.004*Math.sin(v*44)*u,.055,.15,0,.80));l.cu(tube(PP,(t,v,u)=>(u<.02||u>.98?-.004:.024)+RP(R1,t),.74,.90))}}
 gBody((u,v,q)=>onTb(u,v*6.2832,0,q,0));if(o.top)gBl((u,v,q)=>{const th=v*6.2832,se=(.345-.16*Math.cos(th))/1.06,s=LP(.985,se,Math.min(1,u*1.10)),h=E((u-.35)/.55);if(u>.93)return onT(se+.01,th,-.01,q);onTb(s,th,.020+.062*h+.004*h*Math.sin(th*9)+h*(.010+.016*Math.sin(UN.uWt2.value*2.7+th*2+u*4)),q,.040,1)});
 if(o.skirt)gSk((u,v,q)=>{const th=v*6.2832,cs=Math.cos(th),sn=Math.sin(th),inn=u>.80,k=inn?1-(u-.80)/.20*.75:u/.80,up=Math.max(0,cs);const zr=-.26-.16*cs,s=(zr+.64)/1.06,x0=sn*(TRx(s)+.022),y0=TY(s)+cs*(TRy(s)+.022);const x2=sn*(.372+.02*up),y2=.262-.02*up,z2=-.36-(.33+.11*cs)*cs,x1=sn*.365,y1=.52+.23*up,z1=LP(-.30,-.80,up*up);const m=1-k,w0=m*m,w1=2*m*k,w2=k*k;let x=x0*w0+x1*w1+x2*w2,y=y0*w0+y1*w1+y2*w2,z=zr*w0+z1*w1+z2*w2;const w=FR(v*NPL),pl=((w<.75?w/.75:(1-w)/.25)*.036-.016)*Math.min(1,k*1.6)-(inn?.022:0);x+=sn*pl;z-=cs*pl;y-=sk*.30*k*k;z+=sf*.25*k*k;x+=ss*.25*k*k;{const W=UN.uWi.value,t=UN.uWt2.value,a=th,kk=k*k,w=Math.sin(t*3.1-a*3)*.6+Math.sin(t*4.7+a*5)*.4,g=.6+.5*Math.hypot(W.x,W.z);x+=kk*(sn*(.016+.030*w)*g+W.x*.028);z+=kk*(-cs*(.016+.030*w)*g+W.z*.026);y+=kk*(.018*w+Math.max(0,-W.y)*.03+.010*g)}Bt(x,y,z,q);q.y=Math.max(q.y,.03+.01*sn);if(k>.05)for(const T of TH){const s=T.s;if(q.x*s<.02)continue;tmp.copy(T.b).sub(T.a);const L2=tmp.lengthSq();n1.copy(q).sub(T.a);const t=CL(n1.dot(tmp)/L2);n1.addScaledVector(tmp,-t);const r=LP(.200,.165,t)+(inn?.012:.026),yz=n1.y*n1.y+n1.z*n1.z;if(yz<r*r){const m=Math.sqrt(r*r-yz)*s,w=E(k*6)*(1-M.si*E((.45-cs)/.7));if(n1.x*s<m*s)q.x+=(m-n1.x)*w}}});
 const L=TP.map(p=>toL(p.clone()));const tr=[.075,.105,.135,.160,.178,.182,.168,.118,.0];TLF.upd(L,t=>RP(tr,t));FUR.upd();gTail(tube(L,(t,v,u)=>RP(tr,t)*(1+jag(u*4,v,7,.02)*E(u*3)),0,1,1));
 BT.visible=!!o.tailbow;{const bt=LP(.50,.70,M.si);crv(L,bt,c0);crv(L,bt+.05,c1);const T0=c1.clone().sub(c0).normalize(),n=V3(0,0,-1).lerp(tmp.set(-.50,.38,.78),M.si);n.addScaledVector(T0,-n.dot(T0)).normalize();const b=M.si*1.5708,Y=T0.clone().multiplyScalar(Math.cos(b)).addScaledVector(V3().crossVectors(n,T0),Math.sin(b)),X=V3().crossVectors(Y,n);mb.makeBasis(X,Y,n);BT.quaternion.setFromRotationMatrix(mb);BT.position.copy(c0).addScaledVector(n,LP(.215,.20,M.si));BT.scale.setScalar(1);BT.children[0].rotation.z=-.28*(1-M.si)}
 BN.visible=ST3.visible=!!o.top;RIB.copy(RIBS[0]).lerp(RIBS[1],M.si);STR.copy(STRS[0]).lerp(STRS[1],M.si);Bt(RIB.x,RIB.y,RIB.z,BN.position);BN.rotation.set(BD.pitch*.35+sk*.8,0,ss*.7);for(const g of[BN,BT])g.userData.tails.forEach(t=>t.rotation.set(sk*1.2+sf*.8,0,t.userData.s*.10+ss*1.1));
 ST3.visible=!!(o.top&&o.star);Bt(STR.x,STR.y,STR.z,ST3.position);ST3.rotation.set(BD.pitch*.4,.62,0);
 SP.body.forEach(m=>m.visible=true);for(const k of['top','skirt'])(SP[k]||[]).forEach(m=>m.visible=!!o[k]);
 for(const[u,k]of SU){const b=COL[k];if(!b||k==='gold')continue;const y=k==='fur'?'fur':k==='top'||k==='lav'?'top':k==='sk'?'skirt':'rib',n=ST.col[y]!==def0[y];if(k==='fur'||k==='top'||k==='lav'){const c=UN[k==='fur'?'cFur':'cTop'].value;u.uTn.value.copy(c);u.uC.value.setRGB(b[0][0]*(n?c.r:1),b[0][1]*(n?c.g:1),b[0][2]*(n?c.b:1));u.uS.value.setRGB(b[1][0]*(n?c.r:1),b[1][1]*(n?c.g:1),b[1][2]*(n?c.b:1))}else if(n){const c=UN[k==='sk'?'cSk':'cRib'].value;u.uDk.value=k==='sk'?2:1;u.uTn.value.copy(c);u.uC.value.copy(c);u.uS.value.copy(c).multiplyScalar(.66)}else{u.uDk.value=0;u.uTn.value.setRGB(1,1,1);u.uC.value.setRGB(...b[0]);u.uS.value.setRGB(...b[1])}}}
const SITP=['body','legL','legR','bodyf','tail','tailf','blouse','slL','slR','cuffs','collar','placket','neckbow','star','skirt','tailbow'];
// เรียกหลัง pose() ทุกเฟรม: ย้ายทั้งตัว + หัว + สลับตัวนั่ง/ยืน
const swing=(n,pv,rx,rz)=>{for(const m of PT[n]){const b=V3(pv[0],pv[1],pv[2]).sub(PV);m.rotation.set(rx,0,rz);m.position.copy(V3(...pv).negate().applyEuler(m.rotation)).add(b)}};
function place(){puff();const M=MV,si=M.si;if(window.DBG)Object.assign(M,window.DBG);UN.uFd.value=0;UN.mixd=false;UN.uMg.value=0;WND();root.position.x=M.x;root.position.z=M.z;root.rotation.y=M.yaw;SB.visible=true;UN.uSt=true;const sk=SPR.up?SPR.up[0]:0,ss=SPR.sd?SPR.sd[0]:0,sq=M.sq*LP(1,root.scale.y,si);
 root.scale.set(1/Math.sqrt(sq),sq,1/Math.sqrt(sq));draw();head.position.copy(M.neck).lerp(tmp.copy(HSIT).setY(HSIT.y+BD.y+SIT.y),si);head.rotation.x+=(BD.pitch+SIT.p*si)*.45-M.cr*.05+sk*.12+(M.nd||0);head.rotation.y+=CL(M.w*.12,-.4,.4)+(M.hl||0);head.rotation.z+=BD.roll*.5-CL(M.w*.02,-.1,.1);head.userData.by=head.rotation.y;
 TLF.gr2.value=1;const e=CL(sk*1.6,-.35,.35);G.earR.rotation.z+=e;G.earL.rotation.z-=e;swing('bow',[-.44,1.67,.34],0,CL(sk*.9+ss*.5,-.3,.3)+.012*Math.sin(M.t*1.7));swing('pom',[.70,1.44,-.14],CL(sk*1.4,-.35,.35),CL(ss*1.2-sk*.8,-.35,.35)+.02*Math.sin(M.t*1.4));
 for(const[k,f]of[['bow',KP.bowF],['tailbow',KP.tbF]]){PU[k].uBc.value.set(...f).applyMatrix4(PU[k].uRig.value);PU[k].uBs.value.set(CL(ss*1.5+M.rb*.35*Math.sin(M.t*13),-1,1),CL(sk*3,-1,1))}
 SD.position.set(M.x,.02,M.z);SD.rotation.z=M.yaw;SD.scale.set(LP(.55,.92,si),LP(1.15,.82,si),1);SD.material.uniforms.uA.value=1-CL(M.hy*1.6,0,.7);BL.visible=SD2.visible=M.want==='play'&&M.st==='std';BL.position.set(M.bx,.13,M.bz);SD2.position.set(M.bx,.02,M.bz);FLR.material.uniforms.uA.value=M.fl;FLR.visible=false}
const test=(mv,T0=12)=>{simTo(mv,0);let mo=0,ms=0,n=0,ex=0,xs=0,sl=0,mn=9;const prev=LG.map(l=>l.p.clone());for(let i=0;i<T0*60;i++){const s0=LG.map(l=>l.sw);const a0=MV.air||MV.st!=='std';step(1/60);if(MV.st!=='std'||a0){LG.forEach((l,j)=>prev[j].copy(l.p));continue}LG.forEach((l,j)=>{if(!l.sw&&!s0[j]&&!MV.air){sl=Math.max(sl,Math.hypot(l.p.x-prev[j].x,l.p.z-prev[j].z));an.copy(l.p);toL(an);an.y+=.07;Bt(l.s*(l.f?.125:.140),.43,l.f?.27:-.42,hp0);const d=an.distanceTo(hp0)-.426;n++;if(d>0){ex++;xs+=d;if(d>mo){mo=d;MV.wh=[MV.sub,+MV.sb.toFixed(2),j,+MV.v.toFixed(2),+MV.w.toFixed(1)]}}}prev[j].copy(l.p)});ms=Math.max(ms,Math.hypot(MV.x,MV.z))}return{mv,slide:+sl.toFixed(4),stretchPct:+(ex/n*100).toFixed(1),stretchMean:+(xs/(ex||1)).toFixed(3),stretchMax:+mo.toFixed(3),reach:+ms.toFixed(2),wh:MV.wh}};
const puff=()=>{const q=MV.pf/.75;PF.visible=q<1;if(q>=1)return;PF.position.set(MV.px,.34+MV.hy*.4,MV.pz);PF.children.forEach((g,i)=>{const a=i/14*6.2832+i,e=1-Math.pow(1-q,3),r=.42+.42*e,h=Math.sin(i*2.4)*.34;g.position.set(Math.cos(a)*r,h+.16*e-.22*q*q,Math.sin(a)*r);g.lookAt(C.position);g.rotateZ(i+q*4);g.scale.setScalar(1.25*Math.sin(Math.min(1,q*1.15+.12)*3.14)+1e-3)})};
let simT=0;const live=t=>{let dt=Math.min(.1,Math.max(0,t-simT));simT=t;const n=Math.max(1,Math.ceil(dt/.0167));for(let i=0;i<n;i++)step(Math.max(1e-4,dt/n));place()};
const simTo=(mv,t,o={})=>{Object.assign(MV,{want:'sit',st:'sit',tm:0,x:0,z:0,yaw:0,v:0,w:0,ph:0,rb:0,body:false,fd:0,si:1,cr:0,wig:0,paw:0,t:0,zoom:1,cx:0,cz:0,fl:0,wp:0,sub:'',n:0,pf:9,bx:.8,bz:.75,bvx:0,bvz:0,bt:0,hl:0,br:0,bl:0,go:0,lby:undefined,hy:0,hit:0,sq:1,mk:0,hk:0,nd:0});for(const k in SPR)SPR[k]=[0,0];BD.si=1;BD.pitch=-SIT.p;BD.y=-SIT.y;BD.roll=BD.yaw=BD.flex=BD.bend=0;ea.set(BD.pitch,0,0);plantAll();tailRest();TR.forEach((r,i)=>TP[i].copy(toW(r.clone())));if(mv){MV.want=mv;for(let i=0;i<t*60;i++)step(1/60)}Object.assign(MV,o);if(!mv)step(1/60);place()};

const NBD=V3();window.__t0=performance.now();// ===== เชื่อมตัวนั่งกับตัวยืนให้เป็นผิวเดียว + ลม + หนวด =====
// ---- ลม
const WND=dt=>{const t=MV.t,g=.55+.28*Math.sin(t*.83)+.22*Math.sin(t*1.9+1.3)+.30*Math.pow(Math.max(0,Math.sin(t*.47+.6)),6),c=Math.cos(MV.yaw),s=Math.sin(MV.yaw),wx=.95*g,wz=-.30*g;const lx=c*wx-s*wz,lz=s*wx+c*wz-MV.v*1.05,sk=SPR.up?SPR.up[0]:0,ss=SPR.sd?SPR.sd[0]:0,sf=SPR.fw?SPR.fw[0]:0;UN.uWi.value.set(CL(lx+ss*3,-2.4,2.4),CL(-sk*3-root.position.y*5,-1.6,1.6),CL(lz+sf*2,-2.4,2.4));UN.uWt2.value=t};
// ---- หนวดปั้นใหม่: โคนเรียว ปลายงอน เด้งได้
const WSK=(()=>{const h=PT.head[0].geometry.attributes,N=h.position.count,G2=[];const surf=(x,y)=>{let b=1e9,r=0;for(let i=0;i<N;i++){const X=h.position.getX(i)+h.mt.getX(i)*ONE.hm,Y=h.position.getY(i)+h.mt.getY(i)*ONE.hm,Z=h.position.getZ(i)+h.mt.getZ(i)*ONE.hm;if(Z<.05)continue;const d=(X-x)**2+(Y-y)**2;if(d<b){b=d;r=i}}const g=k=>[h.position,h.normal][k];const m=ONE.hm;return{p:V3(x,y,h.position.getZ(r)+h.mt.getZ(r)*m),n:V3(h.normal.getX(r)*(1-m)+h.mn.getX(r)*m,h.normal.getY(r)*(1-m)+h.mn.getY(r)*m,h.normal.getZ(r)*(1-m)+h.mn.getZ(r)*m).normalize()}};
 const P=[],Q=[],W=[],I=[],H=[];for(const s of[1,-1])[[.375,.722,.33,.34,.20],[.395,.678,.39,.05,.17],[.375,.634,.32,-.24,.17]].forEach(([x,y,L,up,cu],j)=>{const a=surf(s*x,y),t=V3(s,0,0).addScaledVector(a.n,-a.n.x*s).normalize(),d=t.clone().addScaledVector(a.n,.24);d.y+=up;d.z-=.42;d.normalize();const m=14,o=P.length/3,c=V3(),e=V3(0,1,0).addScaledVector(d,-d.y).normalize(),f=V3().crossVectors(d,e);for(let i=0;i<=m;i++){const u=i/m,r=.0112*Math.pow(1-u,.7)*(.45+.55*Math.min(1,u*5))+.0006;c.copy(a.p).addScaledVector(d,L*u);c.y+=L*(cu*2.2*u*u-cu*1.1*u);for(let q=0;q<7;q++){const an=q/7*6.2832;P.push(c.x+(e.x*Math.cos(an)+f.x*Math.sin(an))*r,c.y+(e.y*Math.cos(an)+f.y*Math.sin(an))*r,c.z+(e.z*Math.cos(an)+f.z*Math.sin(an))*r);W.push(u);H.push(s*(j+1))}}for(let i=0;i<m;i++)for(let q=0;q<7;q++){const A=o+i*7+q,B=o+i*7+(q+1)%7;I.push(A,B,A+7,B,B+7,A+7)}});
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('w',new T.Float32BufferAttribute(W,1));g.setAttribute('h',new T.Float32BufferAttribute(H,1));g.setIndex(I);const mt=new T.ShaderMaterial({uniforms:{uWi:UN.uWi,uWt2:UN.uWt2,uTw:UN.uTw},vertexShader:'attribute float w,h;uniform vec3 uWi;uniform float uWt2,uTw;varying float u;void main(){u=w;vec3 p=position;float a=abs(h),s=sign(h),k=w*w;p.y+=k*(.012*sin(uWt2*2.1+a*1.3+s)+uTw*.045*sin(uWt2*24.+a)-uWi.y*.03);p.x+=k*uWi.x*.012;p.z+=k*(uWi.z*.020+.008*sin(uWt2*1.7+a*2.));gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',fragmentShader:'varying float u;void main(){gl_FragColor=vec4(mix(vec3(.84,.41,.60),vec3(.95,.57,.75),smoothstep(.0,.9,u)),1.);}',side:T.DoubleSide});const m=new T.Mesh(g,mt);m.position.copy(PV).negate();m.frustumCulled=false;head.add(m);
 // จมูกปั้นนูน เห็นได้จากด้านข้าง
 {const q=surf(-.022,.786),ng=new T.SphereGeometry(1,20,14),pp=ng.attributes.position;for(let i=0;i<pp.count;i++){const y=pp.getY(i);pp.setX(i,pp.getX(i)*(1+.32*y))}for(const o of[0,1]){const k=o?.0052:0,b=new T.Mesh(ng,new T.ShaderMaterial({vertexShader:'varying vec3 n;void main(){n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:o?'void main(){gl_FragColor=vec4(.29,.055,.21,1.);}':'varying vec3 n;void main(){vec3 m=normalize(n);float h=smoothstep(.90,.96,dot(m,normalize(vec3(-.25,.55,.8))));gl_FragColor=vec4(mix(mix(vec3(.90,.40,.63),vec3(1.,.56,.75),smoothstep(-.3,.4,m.y)),vec3(1.,.90,.95),h),1.);}',side:o?T.BackSide:T.FrontSide}));b.scale.set(.0245+k,.0165+k,.017+k);b.position.set(-.022,.787,q.p.z+.026).sub(PV);b.frustumCulled=false;head.add(b);m.userData['n'+o]=b}}
 return m})();
// ---- ขนหาง (นั่ง: ติดผิวหาง / ยืน: คำนวณตามหาง)
const TLF=(()=>{const po=PT.tail[0].geometry.attributes,n=po.position.count,k=ONE.tm,X=i=>V3(po.position.getX(i)+po.mt.getX(i)*k,po.position.getY(i)+po.mt.getY(i)*k,po.position.getZ(i)+po.mt.getZ(i)*k),NB=24,cs=[...Array(NB+1)].map(()=>[V3(),0]);for(let i=0;i<n;i++){const b=cs[Math.round(po.wt.getX(i)*NB)];b[0].add(X(i));b[1]++}cs.forEach(c=>c[1]&&c[0].multiplyScalar(1/c[1]));const ok=cs.filter(c=>c[1]);
 let sd=11;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647,V=[],P=[],Nn=[],K=[],W=[],TT=[],A=[],I=[];for(let t=0;t<40000&&V.length<150;t++){const i=rnd()*n|0,w=po.wt.getX(i);if(w<.2||w>.88)continue;const a=X(i);if(a.y<.10||V.some(q=>q.distanceToSquared(a)<.0036))continue;const b=V3(po.normal.getX(i)*(1-k)+po.mn.getX(i)*k,po.normal.getY(i)*(1-k)+po.mn.getY(i)*k,po.normal.getZ(i)*(1-k)+po.mn.getZ(i)*k).normalize();if(b.y<-.35)continue;const j=Math.min(ok.length-2,Math.max(0,Math.round(w*(ok.length-1)))),dr=ok[j+1][0].clone().sub(ok[Math.max(0,j-1)][0]).normalize();V.push(a.clone());const d=dr.multiplyScalar(.95).addScaledVector(b,.16+.14*rnd()).normalize(),e=V3().crossVectors(b,d).normalize(),f=V3().crossVectors(d,e).normalize(),L=.13+.05*rnd(),ww=.062+.018*rnd(),o=P.length/3;const a0=a.clone();a.addScaledVector(b,-.030);for(let j=0;j<=4;j++){const u=j/4,r=ww*(1-u)**.9*(1+.35*u);const c=a.clone().addScaledVector(d,L*u);for(let q=0;q<6;q++){const h=q/6*6.2832,x=Math.cos(h),y=Math.sin(h);P.push(c.x+(e.x*x+f.x*y*.42)*r,c.y+(e.y*x+f.y*y*.42)*r,c.z+(e.z*x+f.z*y*.42)*r);Nn.push(e.x*x+f.x*y,e.y*x+f.y*y,e.z*x+f.z*y);K.push(b.x,b.y,b.z);W.push(u);TT.push(w);A.push(a0.x,a0.y,a0.z)}}for(let j=0;j<4;j++)for(let q=0;q<6;q++){const Z=o+j*6+q,B=o+j*6+(q+1)%6;I.push(Z,B,Z+6,B,B+6,Z+6)}}
 const mkG=()=>{const g=new T.BufferGeometry();for(const[n,a,s]of[['position',P,3],['normal',Nn,3],['sk',K,3],['w',W,1],['wt',TT,1],['ac',A,3]])g.setAttribute(n,new T.Float32BufferAttribute(a.slice(),s));g.setIndex(I);return g};const gs=mkG(),gt=mkG(),gr={value:1},gr2={value:0};
 const mk=(o,st)=>new T.ShaderMaterial({uniforms:{uL:UN.uL,cF:UN.cFur,uWi:UN.uWi,uWt2:UN.uWt2,uTail:UN.uTail,uTf:UN.uTf,uT:UN.uT,uMg:UN.uMg,uGr:st?gr2:gr},vertexShader:TFV(o,st?0:1),fragmentShader:TFF(o),side:o?T.BackSide:T.FrontSide});
 const mm=(g,st,par)=>[0,1].map(o=>{const m=new T.Mesh(g,mk(o,st));m.frustumCulled=false;par.add(m);return m});const sit=mm(gs,0,root),std=mm(gt,1,SB);
 // ยืน: ตำแหน่ง (t,มุม) ต่อปอย
 const NF=V.length,rs=[...Array(NF)].map((_,i)=>({t:i>NF-15?.74+.10*((i*5)%7)/6:.10+.74*(i+.5)/(NF-14),e:i>NF-15,a:i*2.39996,j:(((i*7)%11)/10-.5)*.5,L:.105+.05*((i*7)%5)/5,w:.030+.012*((i*3)%4)/4}));
 {const w=gt.attributes.wt.array;rs.forEach((r,i)=>w.fill(r.e?1:r.t,i*30,i*30+30))}
 const upd=(L,rad)=>{const p=gt.attributes.position.array,nn=gt.attributes.normal.array,sk=gt.attributes.sk.array;let k=0;const T2=V3(),a=V3(),b=V3(),x=V3(),y=V3(),d=V3(),e=V3(),f=V3();for(const r of rs){crv(L,r.t,a);crv(L,Math.min(1,r.t+.03),T2);crv(L,r.t-.03,b);T2.sub(b).normalize();x.set(1,0,0).addScaledVector(T2,-T2.x);if(x.lengthSq()<.05)x.set(0,0,1).addScaledVector(T2,-T2.z);x.normalize();y.crossVectors(T2,x);b.copy(x).multiplyScalar(Math.cos(r.a)).addScaledVector(y,Math.sin(r.a));a.addScaledVector(b,r.e?rad(r.t)*.60:rad(r.t)-.034);d.copy(T2).multiplyScalar(.95).addScaledVector(b,r.e?-.26:.15).normalize();e.crossVectors(b,d).normalize();if(!r.e)d.addScaledVector(e,r.j).normalize();e.crossVectors(b,d).normalize();f.crossVectors(d,e);for(let j=0;j<=4;j++){const u=j/4,es=r.e?1-E((MV.si||0)*1.3-.2):1,R0=es*(r.e?.080:r.w)*(1-u)**(r.e?.75:.9)*(1+.35*u);for(let q=0;q<6;q++,k+=3){const h=q/6*6.2832,c=Math.cos(h),s=Math.sin(h);p[k]=a.x+d.x*(r.e?.30*es:r.L)*u+(e.x*c+f.x*s*.42)*R0;p[k+1]=a.y+d.y*(r.e?.30*es:r.L)*u+(e.y*c+f.y*s*.42)*R0;p[k+2]=a.z+d.z*(r.e?.30*es:r.L)*u+(e.z*c+f.z*s*.42)*R0;nn[k]=e.x*c+f.x*s;nn[k+1]=e.y*c+f.y*s;nn[k+2]=e.z*c+f.z*s;sk[k]=b.x;sk[k+1]=b.y;sk[k+2]=b.z}}}gt.attributes.position.needsUpdate=gt.attributes.normal.needsUpdate=gt.attributes.sk.needsUpdate=true};
 return{sit,std,gr,gr2,upd}})();
// ---- ร่างเดียวทุกท่า: ชิ้นท่านั่งแบบเก่าไม่วาดแล้ว
for(const n of SITP)for(const m of PT[n])m.layers.set(1);for(const m of TLF.sit)m.layers.set(1);
const XF=()=>R.render(S,C);
// ---- ขนฟูทั้งตัว (เห็นตอนไม่ใส่เสื้อ/กระโปรง): แผงอก หลัง สะโพก โคนขา
const FUR=(()=>{const it=[];let sd=23;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647,g0=V3(),EPS=.01,PR=[.15,.82,1,.74,.38,0];
 const nrm=(al,ph)=>{const a=surf(al-.03,ph,0),b=surf(al+.03,ph,0),c=surf(al,ph-.05,0),d=surf(al,ph+.05,0);const n=V3().crossVectors(b.sub(a),d.sub(c)).normalize();if(n.dot(surf(al,ph,0).sub(NK.c))<0)n.negate();return n};
 // แผงคอ: 3 ชั้นซ้อน
 [[1.02,38,.16,.044],[.87,36,.16,.044],[.72,32,.16,.044],[.55,27,.16,.044],[.36,18,.15,.044]].forEach(([al,n,L,w],r)=>{for(let i=0;i<n;i++){const ph=((i+.5*(r&1)+.25*(rnd()-.5))/n*2-1)*3.1416,front=E((Math.abs(ph)-1.1)/1.2),p=surf(al,ph,-.022),nn=nrm(al,ph),q=surf(al+.25,ph,0).sub(surf(al,ph,0)).normalize();it.push({p,n:nn,d:q.multiplyScalar(1).addScaledVector(nn,.24+.10*rnd()).normalize(),L:L*(.72+.45*front+.18*rnd()),w:w*(.85+.25*rnd()),s:(p.z+.64)/1.06,c:Math.cos(Math.atan2(p.x,p.y-.51))})}});
 // ลำตัว
 const V=[];for(let t=0;t<20000&&V.length<190;t++){const s=.13+.65*rnd(),th=(rnd()*2-1)*2.2,c=Math.cos(th),sn=Math.sin(th),p=V3(sn*(TRx(s)-.026),TY(s)+c*(TRy(s)-.026),TZ(s));if(V.some(q=>q.distanceToSquared(p)<.0048))continue;V.push(p);const n=V3(sn,c,s<.2?-(.2-s)*5:0).normalize(),d=V3(0,-.30*Math.abs(sn),-1).addScaledVector(n,.16+.12*rnd());d.addScaledVector(n,-Math.max(0,d.dot(n)-.3)).normalize();it.push({p,n,d,L:.115+.05*rnd(),w:.031+.010*rnd(),s,c})}
 // โคนขา
 for(let i=0;i<4;i++){const f=i<2,n=f?52:58;for(let j=0;j<n;j++)it.push({leg:i,t:f?.20+.66*(j+.5)/n:.14+.72*(j+.5)/n,v:FR(j*.382+(i%2)*.31),L:(.088+.035*rnd())*(1-.35*E((j/n-.7)/.3)),w:.034+.009*rnd()})}
 for(let q=0;q<4;q++)for(let i=0;i<16;i++)it.push({nk:.24+.19*q,ph:((i+.5*(q&1)+.2*rnd())/15.5*2-1)*2.1,L:.13+.04*rnd(),w:.036+.010*rnd()});
 it.forEach(r=>r.j=(rnd()-.5)*.55);const NS=5,NR=6,NV=NS*NR;const N=it.length,g=new T.BufferGeometry(),P=new Float32Array(N*NV*3),Q=new Float32Array(N*NV*3),K=new Float32Array(N*NV*3),W=new Float32Array(N*NV),I=[];for(let i=0;i<N;i++)for(let j=0;j<NR;j++)for(let q=0;q<NS;q++){const k=i*NV+j*NS+q;W[k]=j/(NR-1);if(j<NR-1){const B=i*NV+j*NS+(q+1)%NS;I.push(k,B,k+NS,B,B+NS,k+NS)}}
 for(const[n,a,s]of[['position',P,3],['normal',Q,3],['sk',K,3],['w',W,1],['wt',new Float32Array(N*NV),1]])g.setAttribute(n,new T.BufferAttribute(a,s));g.setIndex(I);
 const mk=o=>new T.ShaderMaterial({uniforms:{uL:UN.uL,cF:UN.cFur,uWi:UN.uWi,uWt2:UN.uWt2,uGr:{value:1}},vertexShader:TFV(o,0),fragmentShader:o?'uniform vec3 cF;varying float f,h;void main(){float k=smoothstep(.14,.36,f);gl_FragColor=vec4(mix(vec3(.29,.055,.21),cF*vec3(.89,.835,.92),k),1.);}':'uniform vec3 uL,cF;varying float f,h;varying vec3 n;void main(){float d=dot(normalize(n),uL)*.5+.5;vec3 c=cF*mix(vec3(.93,.89,.95),vec3(1.,.988,.995),smoothstep(.18,.62,d));c*=mix(vec3(.965,.94,.97),vec3(1.),smoothstep(.0,.35,h));gl_FragColor=vec4(c,1.);}',side:o?T.BackSide:T.FrontSide});
 const ms=[0,1].map(o=>{const m=new T.Mesh(g,mk(o));m.frustumCulled=false;SB.add(m);return m});
 const a=V3(),b=V3(),d=V3(),e=V3(),f=V3();
 return{ms,upd(){const o=ST.on;ms.forEach(m=>m.visible=!ONLY);if(!ms[0].visible)return;let k=0;for(const r of it){let hide;if(r.nk!==undefined){hide=o.top;if(!hide){d.copy(NKH).sub(NKC).normalize();e.set(1,0,0).addScaledVector(d,-d.x).normalize();f.crossVectors(e,d);if(f.z<0)f.negate();b.copy(f).multiplyScalar(Math.cos(r.ph)).addScaledVector(e,Math.sin(r.ph));a.copy(NKC).lerp(NKH,r.nk).addScaledVector(b,.182);d.negate().addScaledVector(b,.16);d.y-=.2;d.normalize()}}else if(r.leg!==undefined){const l=LG[r.leg];hide=l.f?o.top:o.skirt&&r.t<.46;if(!hide){tube(l.PP,()=>l.f?.112:LP(.160,.105,E((r.t-.2)/.5)))(r.t,r.v,a);b.copy(a).sub(c0).normalize();a.addScaledVector(b,-.009);d.copy(tn).addScaledVector(b,.22).normalize()}}else{const hem=.345-.155*r.c;hide=r.s>hem?o.top:o.skirt;if(!hide){Bt(r.p.x,r.p.y,r.p.z,a);Bt(r.p.x+r.n.x*EPS,r.p.y+r.n.y*EPS,r.p.z+r.n.z*EPS,b).sub(a).normalize();Bt(r.p.x+r.d.x*EPS,r.p.y+r.d.y*EPS,r.p.z+r.d.z*EPS,d).sub(a).normalize();d.y-=.22;d.normalize()}}
  if(hide){P.fill(-99,k,k+NV*3);k+=NV*3;continue}if(r.leg===undefined&&r.nk===undefined){const h=BLEND(dLeg(a,0,0),.17);if(h>0)a.addScaledVector(b,h)}e.crossVectors(b,d).normalize();d.addScaledVector(e,r.j).normalize();e.crossVectors(b,d).normalize();f.crossVectors(d,e);for(let j=0;j<NR;j++){const u=j/(NR-1),R0=r.w*1.12*PR[j];for(let q=0;q<NS;q++,k+=3){const h=q/NS*6.2832,c=Math.cos(h),s=Math.sin(h);P[k]=a.x+d.x*r.L*u+(e.x*c+f.x*s*.42)*R0;P[k+1]=Math.max(.012,a.y+d.y*r.L*u-.05*r.L*u*u+(e.y*c+f.y*s*.42)*R0);P[k+2]=a.z+d.z*r.L*u+(e.z*c+f.z*s*.42)*R0;Q[k]=e.x*c+f.x*s;Q[k+1]=e.y*c+f.y*s;Q[k+2]=e.z*c+f.z*s;K[k]=b.x;K[k+1]=b.y;K[k+2]=b.z}}}
  g.attributes.position.needsUpdate=g.attributes.normal.needsUpdate=g.attributes.sk.needsUpdate=true}}})();

// จำรูปทรงท่ายืนนิ่ง (ท่าเดียวกับรูปแบบ) ไว้เป็นตำแหน่งลาย
const REST=()=>{simTo('stand',4);PIC.v.value.x=1000/(2*1.34*MV.zoom);root.updateMatrixWorld(true);const I=new T.Matrix4().copy(root.matrixWorld).invert(),M=new T.Matrix4(),N3=new T.Matrix3(),v=V3();SB.traverse(m=>{if(!m.isMesh||!m.material.uniforms.uG)return;const g=m.geometry;if(g.attributes.p0)return;M.multiplyMatrices(I,m.matrixWorld);N3.getNormalMatrix(M);const p=g.attributes.position,n=g.attributes.normal,A=new Float32Array(p.count*3),B=new Float32Array(p.count*3);for(let i=0;i<p.count;i++){v.set(p.getX(i),p.getY(i),p.getZ(i)).applyMatrix4(M).toArray(A,i*3);v.set(n.getX(i),n.getY(i),n.getZ(i)).applyMatrix3(N3).normalize().toArray(B,i*3)}g.setAttribute('p0',new T.BufferAttribute(A,3));g.setAttribute('n0',new T.BufferAttribute(B,3))});simTo(null,0)};REST();
if(D.S)Promise.all([load(D.S.pic),load(D.S.mask)]).then(([a,b])=>{const mk=(i,n)=>{const t=new T.Texture(i);t.flipY=false;t.needsUpdate=true;t.generateMipmaps=false;t.magFilter=n?T.NearestFilter:T.LinearFilter;t.minFilter=n?T.NearestFilter:T.LinearFilter;t.anisotropy=n?1:8;return t};PIC.sp.value=mk(a);PIC.sm.value=mk(b,1);PIC.on.value=1});
const SUV=()=>{if(!UN.uSt)return;const a=Math.atan2(C.position.x-root.position.x,C.position.z-root.position.z)-MV.yaw;{const b=Math.atan2(Math.sin(a),Math.cos(a)),m=Math.abs(b);BN.rotation.y=0}PIC.v.value.y=((a/(Math.PI/4))%8+8)%8};
// ===== แมวสัตว์เลี้ยงในหน้าตัวละคร: วาดด้วยจอเดียวกับตัวละคร (ความลึกเดียวกัน บังกันได้) + สมองเดินเอง =====
UN.uL.value.set(-.42,.62,.66).normalize();
let TM=0,s=.23,Rc=.16,mode='run',st='loop',tm=0,len=9,dir=1,joy=0,side=1,nx=5,free=0,az=0,hp=0;const rnd=(a,b)=>a+Math.random()*(b-a),GT={x:0,z:0,k:0,lp:0};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),RM=()=>Rc/s+.62,RO=()=>Math.max(Rc/s+1.12,.50/s);// ใกล้ตัวได้สุด · วงที่วิ่ง (หน่วยแมว)
// ทางเดิน: อ้อมตัวละครเสมอ
function GO(dt){const run=GT.k,f=Math.atan2(MV.x,MV.z),q0=Math.hypot(MV.x,MV.z);let tx=GT.x,tz=GT.z;
 if(GT.lp){const r=RO(),a=f+dir*(run?.62:.45);steer(Math.sin(a)*r,Math.cos(a)*r,dt,run?3.4:2.2);return[(run?2.35:.74)*LP(1,.45,E((Math.abs(MV.w)-1.4)/1.8)),run?3.4:2.4]}
 const d=Math.hypot(tx-MV.x,tz-MV.z);if(d>.42)MV.go=1;if(d<.18)MV.go=0;
 if(!MV.go){const q=wrap(az-MV.yaw);MV.w+=((MV.v<.25&&Math.abs(q)>.05?CL(q*3.2,-2.4,2.4):0)-MV.w)*Math.min(1,dt*7);return[0,2.6]}
 {const dx=tx-MV.x,dz=tz-MV.z,u=CL(-(MV.x*dx+MV.z*dz)/(d*d||1)),m=Math.hypot(MV.x+dx*u,MV.z+dz*u),R0=RM();if(q0<R0*.92){tx=Math.sin(f)*R0*1.6;tz=Math.cos(f)*R0*1.6}else if(m<R0&&u>0){const g=wrap(Math.atan2(tx,tz)-f),a=f+Math.sign(g||1)*.62;tx=Math.sin(a)*RO();tz=Math.cos(a)*RO()}}
 const q=Math.abs(wrap(Math.atan2(tx-MV.x,tz-MV.z)-MV.yaw)),l=Math.hypot(tx-GT.x,tz-GT.z)>.01?9:d;steer(tx,tz,dt,run?4.4:2.8);return[(run?LP(.75,2.35,E((l-.25)/.75)):LP(.55,.80,E((l-.5)/.8)))*LP(1,run?.38:.25,E((q-.5)/1.2)),run?4.6:2.6]}
const want=w=>{if(MV.want!==w){MV.want=w;MV.home=1;if(w==='go')MV.go=1}},spot=(r,a)=>{GT.lp=0;GT.x=Math.sin(a)*r;GT.z=Math.cos(a)*r},next=(a,b)=>{st=a;tm=0;len=b};
const act1=()=>{act=['tilt','nod','swish','wave'][Math.random()*4|0];at=TM;nx=rnd(5,9)};
const brain=dt=>{tm+=dt;nx-=dt;MV.face=az;
 if(joy>0){joy-=dt;if(MV.st==='std')want('stand');return}
 if(mode==='sit'){if(st!=='side'){next('side',0);spot(RO()+.05,az+(wrap(Math.atan2(MV.x,MV.z)-az)<0?-1:1)*.95);GT.k=0;want('go')}if(MV.want==='go'&&!MV.go&&MV.v<.05||MV.want==='stand')want('sit');if(MV.st==='sit'&&nx<0&&!act)act1();return}
 if(mode==='fol'||mode==='rfol'){GT.lp=0;GT.k=mode==='rfol'?1:0;if(st!=='fol'){next('fol',0);GT.x=MV.x;GT.z=MV.z}const d=Math.hypot(GT.x-MV.x,GT.z-MV.z);if(MV.want!=='sit'){want('go');free=MV.go||MV.v>.05?0:free+dt;if(free>5)want('sit')}else if(d>.6){free=0;want('go')}else if(MV.st==='sit'&&nx<0&&!act)act1();return}
 GT.k=mode==='run'?1:0;
 if(st===''||st==='loop'||st==='side'||st==='fol'){if(st!=='loop')next('loop',rnd(10,15));GT.lp=1;want('go');if(tm>len){side=dir;hp=hp?0:1;next(hp?'toplay':'torest',12)}return}
 if(st==='torest'||st==='toplay'){/* วนต่อจนถึงด้านหน้าฝั่งที่เห็นชัด แล้วค่อยแวะ */const g=wrap(Math.atan2(MV.x,MV.z)-az)*dir;if(GT.lp&&g>-1.35&&g<-.55){spot(RO()+(st==='toplay'?.85:.10),az-dir*(st==='toplay'?.95:.80))}if(!GT.lp&&!MV.go&&MV.v<.05||tm>20){if(st==='toplay'){MV.ox=MV.x;MV.oz=MV.z-.2;MV.bx=MV.x+Math.sin(MV.yaw)*1.0;MV.bz=MV.z+Math.cos(MV.yaw)*1.0;MV.bvx=MV.bvz=0;MV.sub='';MV.n=0;want('play');next('play',rnd(9,12))}else{want('sit');next('rest',rnd(6,9))}}return}
 if(st==='play'){if(tm>len&&(MV.sub==='spin'||MV.sub==='chase')){dir=-dir;next('loop',rnd(10,15))}return}
 if(st==='rest'){if(MV.st==='sit'&&nx<0&&!act)act1();if(tm>len&&!act){if(Math.random()<.5)dir=-dir;next('loop',rnd(10,15))}}};
const put=()=>{simTo(null,0);const r=RO(),a=az-.9;MV.x=Math.sin(a)*r;MV.z=Math.cos(a)*r;MV.yaw=az;plantAll();tailRest();TR.forEach((q,i)=>TP[i].copy(toW(q.clone())));place()};
await IMG;/* แสงเดียวกับตัวละคร: คูณสีไฟตอนวาดลงจอเท่านั้น */const uLC={value:new T.Vector3(1,1,1)};let nLC=0;S.traverse(o=>{const m=o.material;if(!m||!m.isShaderMaterial||m.userData.lc)return;m.userData.lc=1;const f=m.fragmentShader.replace(/void\s+main\s*\(\s*\)/,"void petM0()");if(f===m.fragmentShader)throw Error("lc");m.uniforms.uLC=uLC;m.fragmentShader=f+"\nuniform vec3 uLC;void main(){petM0();gl_FragColor.rgb*=uLC;}";m.needsUpdate=true;nLC++});let on1=0;const kq=new T.Matrix4();
return{ST,MV,GT,
 /** ค่าจากลุค: {on:{…},col:{…},size,mode} */
 set(o){Object.assign(ST.on,o.on);Object.assign(ST.col,o.col);vis();if(o.size!==s){const k=s/o.size;s=o.size;if(on1){MV.x*=k;MV.z*=k;plantAll();TR.forEach((q,i)=>TP[i].copy(toW(q.clone())))}}if(o.mode!==mode){mode=o.mode;st=st==='fol'||st==='side'?'':st;if(mode!=='sit'&&mode[0]!=='f'&&mode!=='rfol'&&st!=='loop')next('loop',rnd(10,15))}if(!on1){on1=1;put()}},
 tick(dt,o){/* อัดคลิปหมุน: กล้องหมุนเร็วเท่าแมววิ่ง ถ้าไปทางเดียวกันจะดูเหมือนวิ่งอยู่กับที่ → วิ่งสวน */if(o.rec&&dt>0&&wrap(o.az-az)/dt*dir>.4)dir=-dir;az=o.az;Rc+=(o.rc-Rc)*Math.min(1,dt*3);if(MV.st==='sit'&&mode[0]!=='f'&&mode!=='rfol'&&joy<=0&&Math.hypot(MV.x,MV.z)<RM()*.9&&st!=='loop'){st=''}TM+=dt;brain(dt);pose(TM,1);live(TM)},
 to(x,z){let X=x/s,Z=z/s,r=Math.hypot(X,Z),m=RM()+.12;if(r<m){const k=m/(r||1);X*=k;Z*=k}if(r>3.6/s){X*=3.6/s/r;Z*=3.6/s/r}GT.x=X;GT.z=Z},
 tap(){joy=2.8;act='joy';at=TM},
 /** ลำแสงจากกล้องโดนแมวไหม → ระยะ หรือ null */
 hit(o,d){let b=null;for(const[y,r]of[[1.18,.62],[.45,.55]]){const cx=MV.x*s-o.x,cy=(y+MV.hy)*s-o.y,cz=MV.z*s-o.z,t=cx*d.x+cy*d.y+cz*d.z,q=cx*cx+cy*cy+cz*cz-t*t;if(t>0&&q<r*r*s*s&&(b===null||t<b))b=t}return b},
 now:()=>({x:MV.x*s,z:MV.z*s,v:MV.v,st,want:MV.want,p:MV.st,rm:RM()*s,ro:RO()*s,sub:MV.sub,dir}),
 slide(T0){let sl=0,mn=9,pr=LG.map(l=>l.p.clone());for(let i=0;i<T0*60;i++){const w=LG.map(l=>l.sw),a=MV.air||MV.st!=='std';TM+=1/60;brain(1/60);step(1/60);if(!a&&MV.st==='std'&&!MV.air)LG.forEach((l,j)=>{if(!l.sw&&!w[j])sl=Math.max(sl,Math.hypot(l.p.x-pr[j].x,l.p.z-pr[j].z))});LG.forEach((l,j)=>pr[j].copy(l.p));mn=Math.min(mn,Math.hypot(MV.x,MV.z)-Rc/s)}simT=TM;place();return[sl,mn*s]},
 draw(c,l){C.position.copy(c.position).divideScalar(s);C.quaternion.copy(c.quaternion);C.projectionMatrix.copy(c.projectionMatrix).multiply(kq.makeScale(s,s,s));C.projectionMatrixInverse.copy(C.projectionMatrix).invert();C.updateMatrixWorld(true);sideK();const a=R.autoClear;R.autoClear=false;if(l)uLC.value.copy(l);H.render(S,C);uLC.value.set(1,1,1);R.autoClear=a}}

};
