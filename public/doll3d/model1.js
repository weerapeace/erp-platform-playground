// model1.js : the sculpted pink-haired model, one piece (head, hair, body) with bones of her own. Loaded only when she is chosen (S.md='1').
// She follows the page's own skeleton (poses, blinking, mouth, eyes), walks with a walk of her own. Made by C:/erp-local/doll-modelface/web/build.py, do not edit by hand.
window.DOLLMD=P=>{const {T,S,BO,JP,FJ,HAP,V,scene,girl,seat,poses,soft,uSkin,uLip,uBrow,uB3,uIris,uTint,uLidL,uLidR,EYU,uMo,uFa,uHO,uHI,wHj,scF,redraw}=P,VER=1,uLt_={value:new T.Color(1,1,1)};
const api={on:false,bad:false,ready:false},OG=new T.Group();OG.visible=false;OG.name='model1';scene.add(OG);
function inkPicture(){const c=document.createElement('canvas');c.width=1024;c.height=2048;const g=c.getContext('2d');g.fillStyle='#ccc';g.fillRect(0,0,1024,2048);g.scale(1024/740,-2048/1140);g.translate(0,-1140);g.lineCap=g.lineJoin='round';
const q=(x,y)=>[x-10,810-y+280],sh=(x,y)=>[(x-219)*4.53,(5.867-6.02)*1000+(526-y)*4.53],ink=a=>'rgba(0,0,0,'+a+')';let sd=7;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647;
const curve=(l,f)=>{g.beginPath();l=l.map(p=>f(...p));g.moveTo(...l[0]);for(let i=0;i<l.length-1;i++){const a=l[Math.max(0,i-1)],b=l[i],d=l[i+1],e=l[Math.min(l.length-1,i+2)];g.bezierCurveTo(b[0]+(d[0]-a[0])/6,b[1]+(d[1]-a[1])/6,d[0]-(e[0]-b[0])/6,d[1]-(e[1]-b[1])/6,...d)}};
const at=(l,t)=>{t*=l.length-1;const i=Math.min(l.length-2,Math.floor(t)),u=t-i;return l[i].map((v,k)=>v+(l[i+1][k]-v)*u)};
const lo=[[133,192],[185,183],[240,166],[300,152],[360,141],[420,134],[480,130],[530,130],[583,133]],hi=[[118,160],[160,126],[215,106],[280,93],[345,84],[405,82],[460,88],[520,104],[583,132]];
const brow=()=>curve([...lo,...hi.slice(0,-1).reverse(),lo[0]],q),fade=a=>{const w=q(112,0)[0],G=g.createLinearGradient(w,0,w+150,0);G.addColorStop(0,ink(0));G.addColorStop(.35,ink(a*.55));G.addColorStop(1,ink(a));return G};
for(const[k,a]of[[20,.015],[12,.025],[5,.04],[1,.045]]){brow();g.fillStyle=g.strokeStyle=fade(a);g.lineWidth=k;g.fill();g.stroke()}
for(let i=0;i<620;i++){const t=Math.pow(rnd(),.85)*.96,u=rnd()*.95-.05,a=at(lo,t),b=at(hi,t),p=[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u],w=Math.hypot(b[0]-a[0],b[1]-a[1]),an=1.4-1.2*Math.min(1,t*2.1)-.33*t-(u-.4)*.3+(rnd()-.5)*.1,ln=(.55+.5*rnd())*Math.min(46,w*1.1+8)*(1-.3*t)*(1-.55*Math.max(0,u)),e=[p[0]+Math.cos(an)*ln,p[1]-Math.sin(an)*ln*(t>.55?.35:1)],m=[(p[0]+e[0])/2-ln*.04,(p[1]+e[1])/2-ln*.1],s=(.03+.045*rnd())*(1-.72*t);g.beginPath();g.moveTo(...q(...p));g.quadraticCurveTo(...q(...m),...q(...e));g.strokeStyle=i%5<2?'rgba(255,255,255,'+s*.9+')':ink(s);g.lineWidth=1.4+1.8*rnd();g.stroke()}
const li=[[170,368],[181,345],[203,312],[245,269],[298,238],[350,230],[420,237],[470,252],[515,262],[550,259],[575,249],[596,235],[583,262],[562,278],[536,289],[508,293],[486,293],[450,276],[400,264],[350,262],[300,266],[255,290],[220,328],[196,360]];
for(const[k,a]of[[7,.06],[3,.11],[0.6,.24]]){curve([...li,li[0]],q);{const G=g.createLinearGradient(q(170,0)[0],0,q(530,0)[0],0);for(const[t,m]of[[0,.5],[.35,.72],[.94,.74],[1,.97]])G.addColorStop(t,ink(a*m));g.fillStyle=g.strokeStyle=G}g.fill();g.globalAlpha=.7;g.lineWidth=k;g.stroke();g.globalAlpha=1}
const up=[[300,243],[350,232],[420,237],[480,254]],dn=[[300,398],[350,397],[400,385],[440,362],[470,334],[492,306]];
for(let i=0;i<30;i++){const t=i/29,p=at(dn,t),l=(11+9*rnd())*(.55+.6*Math.sin(Math.PI*Math.min(1,t*1.1))),an=1.35-.75*t;g.beginPath();g.moveTo(...q(...p));g.quadraticCurveTo(...q(p[0]+Math.cos(an)*l*.45,p[1]+Math.sin(an)*l*.65),...q(p[0]+Math.cos(an)*l*1.1,p[1]+Math.sin(an)*l));g.strokeStyle=ink(.11);g.lineWidth=1.5;g.stroke()}
const ln=(l,a,w)=>{for(const[k,b]of[[2.2,.25],[1.4,.4],[.8,.7]]){curve(l,sh);g.strokeStyle=ink(a*b);g.lineWidth=w*k;g.stroke()}};ln([[226.5,405.5],[231,403.2],[236,405]],.2,10);ln([[209,447],[219,448],[229,447],[238,448.4],[247,450],[259.5,452]],.36,4.5);
{const soft=(x,y,rx,ry,a)=>{const[u,v]=sh(x,y);g.save();g.translate(u,v);g.scale(rx*4.53,ry*4.53);const G=g.createRadialGradient(0,0,0,0,0,1);G.addColorStop(0,'rgba(255,255,255,'+a+')');G.addColorStop(.5,'rgba(255,255,255,'+a*.55+')');G.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=G;g.fillRect(-1,-1,2,2);g.restore()};soft(219,468,34,9,.5);soft(219,441,42,11,.28)}
for(const k of[14,7,1]){curve([[209,434],[219,434],[230,431],[238,434],[247,441.5],[255,448.5],[260.5,452.5],[247,451.5],[238,450],[229,448.8],[219,449.8],[209,449]],sh);g.fillStyle=g.strokeStyle=ink(.01);g.lineWidth=k;g.fill();g.stroke()}

const c2=document.createElement('canvas');c2.width=1024;c2.height=2048;const g1=c2.getContext('2d');g1.fillStyle='#000';g1.fillRect(0,0,1024,2048);g1.scale(1024/740,-2048/1140);g1.translate(0,-1140);
const cv2=(l)=>{g1.beginPath();l=l.map(p=>sh(...p));g1.moveTo(...l[0]);for(let i=0;i<l.length-1;i++){const a=l[Math.max(0,i-1)],b=l[i],d=l[i+1],e=l[Math.min(l.length-1,i+2)];g1.bezierCurveTo(b[0]+(d[0]-a[0])/6,b[1]+(d[1]-a[1])/6,d[0]-(e[0]-b[0])/6,d[1]-(e[1]-b[1])/6,...d)}};
g1.filter='blur(3px)';g1.fillStyle='#fff';cv2([[205,434],[219,434],[230,431],[238,434],[247,441.5],[255,448.5],[261,452.5],[255,460],[245,466.5],[232,470.5],[219,471.5],[205,471.5],[205,434]]);g1.fill();
const A=g.getImageData(0,0,1024,2048),B=g1.getImageData(0,0,1024,2048);for(let i=0;i<A.data.length;i+=4){A.data[i+1]=B.data[i];A.data[i+2]=0}g.setTransform(1,0,0,1,0,0);g.putImageData(A,0,0);return c}
const unpack=async()=>{const r=await fetch('b/model1.bin?v='+VER);if(!r.ok)throw Error('model1 '+r.status);const b=new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()),n=new DataView(b.buffer).getUint32(0,true),h=JSON.parse(new TextDecoder().decode(b.subarray(4,4+n)));let o=4+n;const D={};
 for(const a of h.a){const N=a.c*a.k;if(a.t==='i'){const u=new Uint32Array(N);let v=0;for(let i=0;i<N;i++){const z=b[o+i]|b[o+N+i]<<8|b[o+2*N+i]<<16|b[o+3*N+i]<<24;v+=z>>>1^-(z&1);u[i]=v}o+=4*N;D[a.n]=new T.BufferAttribute(u,1)}
  else{const f=new Float32Array(N);for(let j=0;j<a.k;j++){let v=0;const s=a.s[j],l=a.lo[j],q=o+a.c;for(let i=0;i<a.c;i++){const z=b[o+i]|b[q+i]<<8;v=v+(z>>>1^-(z&1))&65535;f[i*a.k+j]=v*s+l}o+=2*a.c}D[a.n]=new T.BufferAttribute(f,a.k)}}return[h,D]};
const load=async()=>{const[h,D]=await unpack(),A=n=>D[n],J=h.rig,n0=h.n0,tl=new T.TextureLoader(),sk0=new T.Color(),F=(b,k)=>new T.BufferAttribute(new Float32Array(b),k),G=new T.BufferGeometry();
for(const[a,f]of[['position','pos'],['normal','nr'],['aInk','at'],['aHr','hd'],['aRs','rest'],['aBl','blink'],['aOp','open'],['aPu','purse'],['aHb','hb'],['aBn','bn'],['aCov','cov'],['ao','ao'],['aBi','cl_i'],['aBw','cl_w']])G.setAttribute(a,A(f));G.setIndex(A('ix'));G.addGroup(0,n0,0);G.addGroup(n0,G.index.count-n0,1);
{const p=G.attributes.position,a=G.attributes.aCov;for(let i=0;i<p.count;i++)a.setX(i,Math.min(a.getX(i),(p.getY(i)-6.405)*5))}
let HRM;const tx=new T.CanvasTexture(inkPicture());tx.colorSpace=T.NoColorSpace;tx.anisotropy=8;
const mt=await tl.loadAsync('b/model1-mk.webp?v='+VER);mt.colorSpace=T.SRGBColorSpace;mt.anisotropy=8;const mg=await tl.loadAsync('b/model1-mg.webp?v='+VER);mg.colorSpace=T.NoColorSpace;mg.anisotropy=8;const MU={value:1};
const XU={uMU:MU,uMt:{value:mt},uMg:{value:mg},uE0:{value:new T.Vector3()},uE1:{value:new T.Vector3()},uOpn:{value:0},uPur:{value:0},uLidL,uLidR};
const mkM=tr=>{const M=soft({free:1},{uSkin,uLip,uBrow,uB3,uIris,uTint,uInk:{value:tx},uLidL,uLidR,uGx:EYU.U.uGx,uGy:EYU.U.uGy},`
 vec3 base=uMU>.5?vec3(.850,.655,.575)*uSkin:vec3(.850,.655,.575)*uSkin,c=base;float tt_=step(vHr.w,-2.5),eye=step(vHr.w*(1.-tt_),-1.5),o=mix(clamp(vAo,0.,1.),max(vAo,.88),vBk),hL=0.;
 vec3 Kl=normalize((vec4(-.42,.55,.72,0.)*viewMatrix).xyz),Fl=normalize((vec4(.60,.05,.80,0.)*viewMatrix).xyz);
 if(eye>.5&&uMU>.5){vec3 e_=normalize(Er);vec2 sh=e_.xy/max(e_.z,.35),p0=vHr.xy,q=p0-vec2(uGx,uGy)/.146-vec2(0.,.085);float r0=length(q)*1.12;
  vec2 qi=q-sh*.13*(1.-smoothstep(.30,.62,r0));float r=length(qi)*1.12;vec2 dr=qi/max(length(qi),1e-3);
  float f1=nz(dr*9.+r*1.3),f2=nz(dr*23.+r*2.6+7.),f3=nz(dr*46.+r*3.+19.);float fb=f1*.45+f2*.35+f3*.30;
  float fl_=smoothstep(.25,.80,fb);vec3 ic=uIris*vec3(1.,1.,1.05)*mix(.62,1.10,fl_);
  ic=mix(ic,vec3(.47,.40,.33)*mix(.72,1.08,fl_),.72*(1.-smoothstep(.17,.36,r+.09*(f1-.5))));                 // warm beige around the pupil
  ic=mix(ic,uIris*vec3(.52,.56,.61)*.80,.85*smoothstep(.33,.53,r+.05*(f2-.5)));                              // soft blue-grey outer part
  ic*=.60+.72*smoothstep(.45,-.42,qi.y+.22*qi.x);
  ic=mix(ic,vec3(.012,.011,.012),1.-smoothstep(.125,.235,r+.02*(f2-.5)));
  vec3 sc=mix(vec3(.72,.665,.655),vec3(.68,.40,.40),smoothstep(.60,1.02,abs(p0.x))*.70);sc*=1.-.25*smoothstep(.45,1.1,length(p0*vec2(.8,1.)));sc*=1.-.22*(1.-smoothstep(.50,.74,r0));
  c=mix(ic,sc,smoothstep(.47,.615,r0));c*=1.-.60*smoothstep(-.06,.40,p0.y+.07*(nz(vec2(p0.x*15.,3.))-.3));
  vec2 g=q-sh*.05;g+=.050*(vec2(nz(g*21.),nz(g*21.+9.))-.5);float w1=1.-smoothstep(.55,1.,length((g-vec2(-.045,.055))/vec2(.046,.052))),w2=1.-smoothstep(.55,1.,length((g-vec2(.105,.075))/vec2(.040,.060)));
  w1*=.72+.28*step(.35,nz(g*38.));w2*=.55+.45*step(.45,nz(g*34.+3.));float sky=smoothstep(.10,.26,g.y)*(1.-smoothstep(.34,.52,length(g)*1.12)),bk=0.;
  for(int i=0;i<9;i++){float fi=float(i);vec2 ctr=vec2(cos(fi*2.4),sin(fi*2.4))*(.16+.030*fi);bk+=(.5+.5*sin(fi*5.1))*(1.-smoothstep(.3,1.,length(g-ctr)/(.012+.010*fract(fi*.37))));}
  hL=.95*w1+.80*w2+.16*sky+.55*bk+.07*exp(-pow((length((g-vec2(.02,.0)))-.30)/.05,2.))*smoothstep(.0,-.25,g.y)
    +.05*(1.-smoothstep(.3,.5,r0))+.42*smoothstep(.50,.85,nz(vec2(p0.x*16.,4.)))*exp(-pow((p0.y+.35+.10*p0.x*p0.x)/.022,2.));}
 else if(eye>.5){vec4 vHr=vHr;vHr.xy-=vec2(uGx,uGy)/.146;float r=length(vHr.xy-vec2(0.,.085))*1.12,ir=1.-smoothstep(.53,.57,r),pu=1.-smoothstep(mix(.13,.13,uMU),mix(.25,.20,uMU),r);c=mix(vec3(.86,.83,.82),vec3(.80,.73,.72),uMU);vec3 ic=uIris*mix(.50,1.55,smoothstep(.45,-.5,vHr.y));ic*=1.-.55*smoothstep(.40,.55,r);ic*=.88+.24*fract(sin(floor(atan(vHr.y-.085,vHr.x)*26.)*12.99)*437.5);ic=mix(ic,vec3(.018,.012,.012),pu);c=mix(c,ic,ir);c*=1.-.45*smoothstep(-.05,.55,vHr.y)-.22*smoothstep(.55,1.15,abs(vHr.x));vec2 hp=vHr.xy-vec2(-.20,.20);hL=.95*(1.-smoothstep(.055,.085,length(hp)));}
 else{vec4 t=texture2D(uInk,vInk.xy);float d=(1.-pow(t.r*1.25,2.2))*vInk.z,v=vInk.y,br=smoothstep(.815,.835,v+.10*max(vInk.x-.55,0.)),ln=smoothstep(.60,.62,v)*(1.-br),lp=t.g*vInk.z;d=clamp(d,-.25,1.);
  c=mix(c,mix(base,vec3(.075,.045,.036)+uB3,.90),smoothstep(.02,.55,d)*br);
  c=mix(c,vec3(.022,.013,.013),smoothstep(.16,.66,d)*ln);
  if(uMU>.5){float ls_=step(3.,vHr.w);d=min(d,.0);c=base;vec4 m_=texture2D(uMt,vMk);c=mix(c,m_.rgb,m_.a*vMf*(1.-ls_)*(1.-.38*vBk));if(ls_>.5)c=mix(vec3(.030,.018,.018),vec3(.060,.030,.026),uMU);}
  else c=mix(c,uLip*.95,lp*.80);c*=1.-vec3(.45,.60,.60)*max(d,0.)*.55*(1.-br)*(1.-ln);c*=1.+.5*max(-d,0.);
  c=mix(c,vec3(.20,.045,.045),smoothstep(.35,.75,vInk.w));c=mix(c,vec3(.026,.015,.014),smoothstep(.1,.6,-vInk.w)*(1.-eye)*(1.-tt_));if(tt_>.5){float k_=vHr.x*5.,e_=abs(fract(k_)-.5)*2.;c=vec3(.90,.86,.80)*(1.-.30*smoothstep(.80,1.,e_))*(1.-.45*smoothstep(.45,1.,abs(vHr.x)))*(.62+.38*smoothstep(0.,.5,vHr.y));if(vHr.y>.95+.05*(1.-pow(e_,4.)))discard;}
  float mr=(vP.y-7.235)/.15,mx=(abs(vP.x)-.37)/.17;c*=mix(vec3(1.),vec3(1.03,.80,.77),.55*exp(-mr*mr-mx*mx)*smoothstep(.1,.3,vP.z));
 }
 if(eye>.5)c=mix(c,vec3(.13,.075,.062),clamp(vHr.z,0.,1.)*.9);
 c*=mix(vec3(1.07,.985,.90),vec3(1.),max(eye,uMU));float hm=0.,hd1=0.,hp=atan(vHr.x,vHr.y),hq=hsF(hp,vHr.z,hd1);{float on_=step(-.28,vHr.w)*step(vHr.w,3.);hm=on_*smoothstep(mix(-.012,-.040,uMU),mix(.03,.045,uMU),vHr.w+mix(.014,.045,uMU)*hq);
  float rr=max(length(vHr.xyz),.15);vec3 sx=dFdx(vWP),sy=dFdy(vWP),r1=cross(sy,N),r2=cross(N,sx);float dt=dot(sx,r1);vec2 dp=vec2(dFdx(hp),dFdy(hp));if(hm>0.&&abs(dp.x)+abs(dp.y)<1.)N=normalize(abs(dt)*N-sign(dt)*hm*.42*hd1*rr*(dp.x*r1+dp.y*r2));
  c=mix(c,vec3(.485,.386,.292)*uTint*(1.06+.55*hq),hm);}
 float nk=dot(N,Kl),w=.35,df=max((nk+w)/(1.+w),0.),fl=max((dot(N,Fl)+.4)/1.4,0.),sky=.5+.5*N.y,fr=1.-max(dot(N,E),0.);
 vec3 A=pow(vec3(mix(o,1.,.25)),vec3(.74,1.0,1.06));
 vec3 L=vec3(1.,.965,.93)*df*.70*mix(vec3(.55,.45,.42),vec3(1.),A)+vec3(.97,.97,1.)*fl*.22*A+vec3(1.,.985,.98)*sky*.34*A;
 L*=mix(vec3(1.),vec3(.80,.66,.60),smoothstep(.35,1.,fr)*(1.-eye));
 if(uMU>.5)L=mix(L,vec3(.90),.22*(1.-hm)*(1.-step(3.,vHr.w)));vec3 glw=vec3(0.);if(uMU>.5&&eye<.5&&vHr.w<3.&&vHr.w>-2.){vec3 g_=texture2D(uMg,vMk).rgb;float lm=g_.r*vMf;c*=mix(vec3(1.),uLt,lm);vec3 Cr=normalize((vec4(1.,0.,0.,0.)*viewMatrix).xyz),Gk=normalize((vec4(-.18,.50,.85,0.)*viewMatrix).xyz),G2=normalize((vec4(.10,-.05,1.,0.)*viewMatrix).xyz);
  vec3 Nl=normalize(N+Cr*(g_.g-.5)*.55);float a1=max(dot(Nl,normalize(Gk+E)),0.),a2=max(dot(Nl,normalize(G2+E)),0.);float cr=.45+.9*smoothstep(.40,.62,g_.g);
  glw+=lm*(1.-smoothstep(.10,.15,vMk.x*.697))*(vec3(1.,.97,.97)*(.0*a1*cr+.07*pow(a1,18.))+vec3(1.,.9,.92)*.06*pow(a2,30.));   // wet lips
  glw+=vec3(1.,.96,.95)*g_.b*.78*vMf*(.45+.55*clamp(N.z,0.,1.));                                                                       // wet rim under the eye
  float ns=exp(-pow(vMk.x*.697/.05,2.)-pow((vMy-7.19)/.06,2.))*vMf;glw+=vec3(1.,.95,.94)*ns*.10*smoothstep(.975,.998,max(dot(N,normalize(Gk+E)),0.));}
  vec3 H=normalize(Kl+E);float nh=max(dot(N,H),0.);outgoingLight=c*L*mix(1.16,1.28,hm)+hm*vec3(1.,.93,.86)*(pow(nh,12.)*.065*(1.+1.2*hq)+pow(nh,40.)*.05)*o+vec3(.05)*pow(nh,24.)*o*(1.-eye)*step(vHr.w,3.)+glw+hL;{float sk_=uMU*(1.-eye)*(1.-hm)*(1.-step(3.,vHr.w))*(1.-tt_),nk_=1.-smoothstep(6.70,7.00,vMy);outgoingLight*=mix(vec3(1.),mix(vec3(1.06,1.055,1.045),vec3(1.06,1.055,1.045),nk_),sk_);}diffuseColor.a=vCov;if(vCov<.01)discard;`,
['attribute vec4 aInk,aHr,aBn;varying float vBk;attribute vec3 aRs,aRf,aBl,aOp,aPu;attribute float aCov,aHb;varying vec4 vInk,vHr;varying float vCov;varying vec2 vMk;varying float vMf,vMy;\n',
`vInk=aInk;vBk=0.;vHr=aHr;vMy=position.y;vMk=vec2(abs(position.x)/.697,(position.y-6.7097)/1.0743);vMf=smoothstep(.0,.16,position.z);vCov=aCov;
if(aHr.w<-2.5){transformed+=wH(aRs)-aRf;transformed.z-=.09*(1.-smoothstep(.02,.12,uOpn));}else if(aHr.w<-1.5){float s_=position.x<0.?-1.:1.;{float k_=clamp(position.x>0.?uLidL:uLidR,0.,1.);transformed.z-=.05*k_+.10*smoothstep(.72,.92,k_);}transformed.z-=0.;transformed+=.5*(wH(vec3(.295*s_,7.535,.60))-uE0*vec3(s_,1.,1.)+wH(vec3(.295*s_,7.345,.60))-uE1*vec3(s_,1.,1.));}
else{transformed+=(wH(aRs)-aRf)*1.;float w_=clamp((position.x>0.?uLidL:uLidR)*1.08,0.,1.);w_=w_*w_*(3.-2.*w_);w_=mix(w_,mix(.06,1.,w_),uMU);transformed+=aBl*w_;vBk=w_*aBn.w;vWN=normalize(mat3(modelMatrix)*mix(normal,aBn.xyz,w_));vRN=mat3(uHI)*vWN;transformed.z+=aHb*4.*w_*(1.-w_);}
transformed+=aOp*uOpn+aPu*uPur;
`]);
{const o=M.onBeforeCompile;M.onBeforeCompile=s=>{o.call(M,s);s.uniforms.uMc={value:new T.Vector4(.1,0,0,0)};Object.assign(s.uniforms,XU,{uLt:uLt_});s.fragmentShader='uniform float uMU;uniform vec3 uLt;uniform sampler2D uMt,uMg;\nfloat nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec4 h=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1.,0.),vec2(127.1,311.7)),dot(i+vec2(0.,1.),vec2(127.1,311.7)),dot(i+vec2(1.,1.),vec2(127.1,311.7))))*43758.5);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}\nfloat hsF(float p,float z,out float d){d=0.;float h=0.;float w=min(fwidth(p),fwidth(p+step(0.,-p)*6.2831853));for(int k=0;k<5;k++){float f=k==0?19.:k==1?43.:k==2?91.:k==3?167.:290.,a=k==0?.06:k==1?.14:k==2?.22:k==3?.24:.2,q=p*f+float(k)*1.7+.5*(.22+float(k)*.1)*sin(z*(1.1+.37*float(k))+float(k)*2.);a*=1.-smoothstep(.5,1.6,w*f);d+=a*cos(q);h+=a*sin(q);}return h;}\n'+s.fragmentShader;s.vertexShader='uniform vec3 uE0,uE1;uniform float uMU,uLidL,uLidR,uOpn,uPur;\n'+s.vertexShader.replace(/\buMo\b/g,'uMc').replace(/uFa\[(30|31)\]/g,'0.')};const k=M.customProgramCacheKey;M.customProgramCacheKey=()=>'clay'+k()}M.transparent=!!tr;return M};
{const WN=(x,y,z)=>{const a=wHj(x,y,z),b=scF(x,y,z,[0,0,0]);return[a[0]-b[0],a[1]-b[1],a[2]-b[2]]},R_=G.attributes.aRs.array,o=new Float32Array(R_.length),mo=uMo.value.clone(),a=uFa.value[30],b=uFa.value[31];uMo.value.set(.1,0,0,0);uFa.value[30]=uFa.value[31]=0;const t=performance.now();for(let i=0;i<o.length;i+=3){const q=WN(R_[i],R_[i+1],R_[i+2]);o[i]=q[0];o[i+1]=q[1];o[i+2]=q[2]}XU.uE0.value.set(...WN(.295,7.535,.60));XU.uE1.value.set(...WN(.295,7.345,.60));uMo.value.copy(mo);uFa.value[30]=a;uFa.value[31]=b;G.setAttribute('aRf',new T.BufferAttribute(o,3))}
const CLM=new T.Mesh(G,[mkM(0),mkM(1)]);CLM.renderOrder=-2;CLM.onAfterRender=()=>uSkin.value.copy(sk0);CLM.onBeforeRender=()=>{sk0.copy(uSkin.value);uSkin.value.setRGB(1.10,1.20,1.30);XU.uOpn.value=Math.max(0,uMo.value.y)*3.4;XU.uPur.value=Math.max(0,Math.min(1,P.ex()[8]))*.55};CLM.frustumCulled=false;{const H=new T.BufferGeometry();H.setAttribute('position',A('h_pos'));H.setAttribute('normal',A('h_nr'));H.setAttribute('aTg',A('h_tg'));H.setAttribute('aAt',A('h_at'));H.setIndex(A('h_ix'));
const M=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{uTint,uBr:{value:new T.Matrix4()}},vertexShader:`uniform mat4 uBr;attribute vec3 aTg;attribute vec4 aAt;varying vec3 vN,vT,vV,vQ;varying vec4 vA;void main(){vA=aAt;vQ=position;vN=normalMatrix*normal;vT=normalMatrix*aTg;float wb=smoothstep(6.62,6.05,position.y);vec3 q=mix(position,(uBr*vec4(position,1.)).xyz,wb);vN=normalMatrix*mix(normal,mat3(uBr)*normal,wb);vT=normalMatrix*mix(aTg,mat3(uBr)*aTg,wb);vec4 m=modelViewMatrix*vec4(q,1.);vV=-m.xyz;gl_Position=projectionMatrix*m;}`,
fragmentShader:`uniform vec3 uTint;varying vec3 vN,vT,vV,vQ;varying vec4 vA;
void main(){vec3 E=normalize(vV),N=normalize(vN),Tn=normalize(vT);if(dot(N,E)<0.)N=-N;vec3 Kl=normalize(.35*(vec4(-.03,.73,.67,0.)*viewMatrix).xyz+.65*vec3(-.03,.73,.67)),Fl=normalize(.3*(vec4(.65,.05,.70,0.)*viewMatrix).xyz+.7*vec3(.65,.05,.70));
 float s=fract(vA.w)*2.,rn=vA.y,ly=vA.z;float k1=sqrt(max(1.-pow(dot(Tn,Kl),2.),0.)),w=max((dot(N,Kl)+.45)/1.45,0.),f=max((dot(N,Fl)+.5)/1.5,0.);
 vec3 b=uTint*HAIRK;b*=vec3(.955,1.015,1.0);b=mix(b*vec3(.94,.90,.915),b*vec3(1.07,1.08,1.07),rn);float fr_=smoothstep(.05,.62,vQ.z)*smoothstep(7.25,7.60,vQ.y);b=mix(b,b*vec3(1.0,1.075,1.01),fr_);{float xs=s*17.+rn*61.,fw=fwidth(xs),sk=(sin(xs*2.1)+sin(xs*4.7+1.3))*.5*(1.-smoothstep(.5,1.6,fw));b*=1.+.07*sk;}b*=mix(.58,1.,smoothstep(0.,.85,ly));b*=mix(vec3(.80,.70,.73),vec3(1.),smoothstep(0.,.055,vA.x+step(vQ.y,7.9)));
 vec3 c=b*(w*(.45+.55*k1)*.66+f*.24+.47+.07*N.y+.13*max(dot(N,normalize((vec4(-.35,.45,-.8,0.)*viewMatrix).xyz)),0.));
 vec3 H1=normalize(Kl+E);vec3 T1=normalize(Tn+N*(.10+.16*(rn-.5))),T2=normalize(Tn-N*(.10+.25*(rn-.5)));float a=sqrt(max(1.-pow(dot(T1,H1),2.),0.)),d=sqrt(max(1.-pow(dot(T2,H1),2.),0.));
 c+=vec3(1.,.94,.92)*pow(a,70.)*.26*w*ly*(.4+rn)+b*pow(d,16.)*.30*w*ly+vec3(1.,.95,.945)*pow(d,11.)*.20*w*ly*(.55+.9*rn);
 float fr=1.-abs(dot(N,E));c=mix(c,b*.95,.55*fr*fr);gl_FragColor=vec4(c,.976);
 #include <colorspace_fragment>
}`.replace('HAIRK','vec3(.465,.415,.308)*1.28')});HRM=new T.Mesh(H,M);}

HRM.frustumCulled=false;const OBU={uCl:{value:new T.Color('#7d88a3')},uVy_:{value:0}};
const mat=soft({free:1},{uSkin,...OBU},`
 float sd=max(vAt.x,vAt.y),aa=fwidth(sd)+1e-4,cv=smoothstep(-aa,aa,sd),o=clamp(vAt.z,0.,1.);
 vec3 c=vec3(.850,.655,.575)*uSkin;
 {float u=(sd-.050)/.009;vec3 sx=dFdx(vWP),sy=dFdy(vWP),r1=cross(sy,N),r2=cross(N,sx);float dt=dot(sx,r1);vec3 gr=cv*.5*u*exp(-u*u)*(dFdx(sd)*r1+dFdy(sd)*r2);N=normalize(abs(dt)*N-sign(dt)*gr);}
 c=mix(c*mix(1.,.80,exp(-sd*sd/.0006)*(1.-cv)),uCl*(1.-.25*exp(-pow((sd-.050)/.006,2.))),cv);
 vec3 Kl=normalize((vec4(-.42,.55,.72,0.)*viewMatrix).xyz),Fl=normalize((vec4(.60,.05,.80,0.)*viewMatrix).xyz);
 float nk=dot(N,Kl),w=.35,df=max((nk+w)/(1.+w),0.),fl=max((dot(N,Fl)+.4)/1.4,0.),sky=.5+.5*N.y,fr=1.-max(dot(N,E),0.);
 vec3 A=mix(pow(vec3(o),vec3(.85,1.15,1.20)),vec3(o),cv);
 vec3 L=vec3(1.,.965,.93)*df*.70*mix(vec3(.62,.50,.46),vec3(1.),A)+vec3(.97,.97,1.)*fl*.22*A+vec3(1.,.985,.98)*sky*.34*A;
 L*=mix(vec3(1.),vec3(.80,.66,.60),smoothstep(.35,1.,fr)*(1.-cv));float lo_=1.-smoothstep(5.75,6.30,vP.y);L=mix(L,vec3(.90),mix(.22,.06,lo_)*(1.-.5*cv)*mix(.35,1.,o));L=mix(L,L*mix(vec3(.90,.76,.70),vec3(1.),smoothstep(.35,.95,L.g)),lo_*(1.-cv));L*=mix(1.,.95,lo_);
 float nh=max(dot(N,normalize(Kl+E)),0.);
 outgoingLight=c*L*1.16+vec3(.05)*pow(nh,24.)*o*(1.-cv);outgoingLight*=mix(vec3(1.06,1.055,1.045),vec3(1.),cv);`,
['attribute vec4 aAt;varying vec4 vAt;\n','vAt=aAt;']);

const BG=new T.BufferGeometry();for(const[a,f]of[['position','o_pos'],['normal','o_nr'],['aAt','o_at'],['aBi','ob_i'],['aBw','ob_w']])BG.setAttribute(a,A(f));BG.setAttribute('ao',new T.BufferAttribute(new Float32Array(BG.attributes.position.count).fill(1),1));BG.setIndex(A('o_ix'));
const OB=new T.Mesh(BG,mat);OB.frustumCulled=false;OB.onBeforeRender=()=>{sk0.copy(uSkin.value);uSkin.value.setRGB(1.10,1.20,1.30)};OB.onAfterRender=()=>uSkin.value.copy(sk0);OG.add(OB,CLM,HRM);
const V3=a=>new T.Vector3(...a),Q=(...a)=>new T.Quaternion(...a),bn=J.bones,NB=bn.length,k=.7243;
J.o.neck=[0,6.25,-.33];J.o.head=[0,6.95,-.22];for(const s of'LR'){J.o['thigh'+s][1]=2.20;J.o['thigh'+s][2]=.08}Object.assign(J.o,J.fo);for(const s of'LR')for(const f of'TIMRP')for(const c of[1,2,3])J.par['fi'+f+c+s]=c>1?'fi'+f+(c-1)+s:'hand'+s;
const uBq={value:Array.from({length:NB*2},()=>new T.Vector4(0,0,0,1))},uPs={value:new T.Matrix3()};
const H=`uniform vec4 uBq[${NB*2}];attribute vec4 aBi,aBw;
void skinQ(inout vec3 p,inout vec3 n){vec4 r0=uBq[int(aBi.x)*2],r=vec4(0.),d=vec4(0.);for(int k=0;k<4;k++){float w=k==0?aBw.x:k==1?aBw.y:k==2?aBw.z:aBw.w;if(w<=0.)continue;int b=int((k==0?aBi.x:k==1?aBi.y:k==2?aBi.z:aBi.w)+.5)*2;vec4 q=uBq[b];if(dot(q,r0)<0.)w=-w;r+=q*w;d+=uBq[b+1]*w;}
 float l=length(r);r/=l;d/=l;p=p+2.*cross(r.xyz,cross(r.xyz,p)+r.w*p)+2.*(r.w*d.xyz-d.w*r.xyz+cross(r.xyz,d.xyz));n=n+2.*cross(r.xyz,cross(r.xyz,n)+r.w*n);}
`;
const hook=(m,tag,clay)=>{const o=m.onBeforeCompile;m.onBeforeCompile=s=>{o.call(m,s);s.uniforms.uBq=uBq;s.vertexShader=H+s.vertexShader.replace('#include <project_vertex>','{vec3 n_=vWN;skinQ(transformed,n_);vWN=normalize(n_);vRN=mat3(uHI)*vWN;}\n#include <project_vertex>')};const c=m.customProgramCacheKey;m.customProgramCacheKey=()=>'mv'+c.call(m);m.needsUpdate=true};

hook(OB.material);CLM.material.forEach(m=>hook(m));
const uHm={value:new T.Matrix4()},hm=HRM.material;hm.uniforms.uHm=uHm;hm.vertexShader=hm.vertexShader.replace('uniform mat4 uBr;','uniform mat4 uBr,uHm;').replace('vec3 q=mix(position,(uBr*vec4(position,1.)).xyz,wb);','vec3 q=mix((uHm*vec4(position,1.)).xyz,(uBr*vec4(position,1.)).xyz,wb);').replace('mix(normal,mat3(uBr)*normal,wb)','mix(mat3(uHm)*normal,mat3(uBr)*normal,wb)').replace('mix(aTg,mat3(uBr)*aTg,wb)','mix(mat3(uHm)*aTg,mat3(uBr)*aTg,wb)');hm.needsUpdate=true;
const ss_=(a,b,x)=>{x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*(3-2*x)},O={};for(const b in J.o)O[b]=V3(J.o[b]);const dir=(a,b)=>O[b].clone().sub(O[a]).normalize(),jd=(a,b)=>V(...JP[b].slice(0,3)).sub(V(...JP[a].slice(0,3))).normalize(),basis3=(d,x)=>{const a=d.clone().normalize(),b=x.clone().addScaledVector(a,-x.dot(a)).normalize();return new T.Matrix4().makeBasis(a,b,a.clone().cross(b))};
const CF={},HB={};for(const s of'LR'){const g=s==='L'?1:-1;CF['uarm'+s]=Q().setFromUnitVectors(dir('uarm'+s,'larm'+s),jd('ua'+s,'fa'+s));CF['thigh'+s]=Q().setFromUnitVectors(dir('thigh'+s,'shin'+s),jd('ul'+s,'ll'+s));
 CF['thigh'+s]=Q();const d=V3(J.hand[s].d),x=V3(J.hand[s].x),D0=V(.37072*g,-.92848,0),N0=V(-.92680*g,-.37138,0);/* doll: along the hand, towards the palm */const pal=d.clone().cross(x).normalize().multiplyScalar(s==='L'?-1:1);HB[s]=basis3(d,pal).invert();CF['hand'+s]=Q().setFromRotationMatrix(basis3(D0,N0).multiply(HB[s]));for(const f of'TIMRP')for(const c of[1,2,3]){const n='fi'+f+c,a=FJ[f][c-1],b=FJ[f][c],e=HAP(b).map((v,i)=>v-HAP(a)[i]);CF[n+s]=Q().slerp(Q().setFromUnitVectors(V3(J.fd[n+s]).applyQuaternion(CF['hand'+s]).normalize(),V(e[0]*g,e[1],e[2]).normalize()),f==='T'?.35:.75).multiply(CF['hand'+s])}}
const MV=api.mv={arm:{L:0,R:0},seat:0,R:{},o:{}};const twist=(q,u)=>{const p=u.x*q.x+u.y*q.y+u.z*q.z;const t=Q(u.x*p,u.y*p,u.z*p,q.w);return t.length()<1e-5?Q():t.normalize()};
const gi=Q(),W={};function wq_(n){return gi.clone().multiply(BO[n].getWorldQuaternion(Q()))}
const cyc=(K,x)=>{const n=K.length;let i=n-1;for(let j=0;j<n;j++)if(x>=K[j][0])i=j;const g=j=>{const q=Math.floor(j/n);return[K[j-q*n][0]+q,K[j-q*n][1]]},[a,b,c,d]=[g(i-1),g(i),g(i+1),g(i+2)],u=(x-b[0])/(c[0]-b[0]),h=c[0]-b[0],m0=(c[1]-a[1])/(c[0]-a[0])*h,m1=(d[1]-b[1])/(d[0]-b[0])*h,u2=u*u,u3=u2*u;return(2*u3-3*u2+1)*b[1]+(u3-2*u2+u)*m0+(3*u2-2*u3)*c[1]+(u3-u2)*m1};
const PIT=[[0,-.30],[.09,0],[.20,0],[.33,.02],[.46,.18],[.60,.62],[.69,.60],[.82,.08],[.93,-.26]],WK={T:1.18,a:2.0,hip:7.63,amp:.035};
{const pw=poses.walk;poses.walk=t=>{const p=pw(t);if(!api.on)return p;const i=poses.idle(t);return{...p,L:{...p.L,fg:i.L.fg,to:i.L.to},R:{...p.R,fg:i.R.fg,to:i.R.to}}}}
const walkTo=(R,o,w,chain,swing)=>{const P_=((P.lastT()/WK.T)%1+1)%1,c1=Math.cos(2*Math.PI*P_),s1=Math.sin(2*Math.PI*P_),N={};const E=(x,y,z)=>Q().setFromEuler(new T.Euler(x,y,z,'YXZ')),B=(n,q)=>R[n].slerp(q,w);
 const yw=-.10*c1,li=-.055*s1;B('pelvis',E(.03,yw,li));B('spine',E(-.02,yw*.3,li*.2));B('chest',E(-.05,.085*c1,.020*s1));B('neck',E(.03,.02*c1,0));B('head',E(.0,0,.012*s1));
 const po=V(.17*s1,0,0).multiplyScalar(w);chain(po);
 const hm_=(o.thighL.y+o.thighR.y)/2,lo=hm_-(WK.hip-WK.amp*Math.cos(4*Math.PI*P_));
 for(const s of'LR'){const g=s==='L'?1:-1,ph=(P_+(s==='L'?0:.5))%1,th=cyc(PIT,ph),a=WK.a;let z,y=0;if(ph<.6)z=a*(1-ph/.3);else{const u=(ph-.6)/.4,m=-a/.3*.4,u2=u*u,u3=u2*u;z=(2*u3-3*u2+1)*-a+(u3-2*u2+u)*m+(3*u2-2*u3)*a+(u3-u2)*m;y=.26*Math.sin(Math.PI*u)**2}
  const qf=E(th,g*.10,0),pv=V(0,-.49,th>0?1.30:-.29),F=pv.clone().applyQuaternion(E(0,g*.10,0)).sub(pv.clone().applyQuaternion(qf)).add(V(g*.30,lo+.49+y,z-.72));
  const A=o['thigh'+s],l1=O['shin'+s].distanceTo(O['thigh'+s]),l2=O['foot'+s].distanceTo(O['shin'+s]),d=F.clone().sub(A),D=Math.min(d.length(),(l1+l2)*.9985);d.normalize();const x=(l1*l1-l2*l2+D*D)/(2*D),h=Math.sqrt(Math.max(0,l1*l1-x*x)),p=V(g*.10,0,1);p.addScaledVector(d,-p.dot(d)).normalize();
  const u=d.clone().multiplyScalar(x).addScaledVector(p,h).normalize(),f=d.clone().multiplyScalar(D).addScaledVector(u,-l1).normalize(),t0=dir('thigh'+s,'shin'+s),c0=dir('shin'+s,'foot'+s),R0=Q().setFromUnitVectors(t0,u),R1=swing(R0,f,J.ax['knee'+s],c0,1,u);N['thigh'+s]=R1;N['thigh'+s+'T']=R0.clone().slerp(R1,.5);N['shin'+s]=Q().setFromUnitVectors(c0.clone().applyQuaternion(R1),f).multiply(R1);N['foot'+s]=qf;
  const sw=-g*c1,an=.04+.29*sw,bn_=.20+.17*Math.max(0,sw+.3),ud=V(g*.19,-Math.cos(an),Math.sin(an)).normalize(),fd=V(g*.07,-Math.cos(an+bn_),Math.sin(an+bn_)).normalize(),hd=V(-g*.02,-Math.cos(an+bn_*.9),Math.sin(an+bn_*.9)).normalize(),u0=dir('uarm'+s,'larm'+s),f0=dir('larm'+s,'hand'+s);
  const A0=Q().setFromUnitVectors(u0,ud),A1=swing(A0,fd,J.ax['elb'+s],f0,1,ud),Rf=Q().setFromUnitVectors(f0.clone().applyQuaternion(A1),fd).multiply(A1),Rh=Q().setFromRotationMatrix(basis3(hd,V(-g,0,-.30)).multiply(HB[s])),tw=twist(Rf.clone().invert().multiply(Rh),f0);N['uarm'+s]=A1;N['uarm'+s+'T']=A0.clone().slerp(A1,.35);N['larm'+s]=Rf;N['larm'+s+'T']=Rf.clone().multiply(Q().slerp(tw,.85));N['clav'+s]=R.chest.clone().multiply(E(0,-g*.05*sw,-g*.10));
  const hi=R['hand'+s].clone().invert();for(const n in R)if(n.startsWith('fi')&&n.endsWith(s))N[n]=Rh.clone().multiply(hi.clone().multiply(R[n]));N['hand'+s]=Rh;
  const fv=(n)=>V3(J.fd[n]).normalize().applyQuaternion(N[n]),mid=fv('fiM1'+s);for(const q of'IRP'){const v=fv('fi'+q+'1'+s),t=Q().slerp(Q().setFromUnitVectors(v,mid),q==='I'?.55:.6);for(const c of[1,2,3])N['fi'+q+c+s].premultiply(t)}}
 for(const n in N)B(n,N[n]);chain(po);return lo};
const mvPose=()=>{girl.updateMatrixWorld(true);girl.getWorldQuaternion(gi).invert();const R=MV.R;R.pelvis=wq_('hips');R.spine=wq_('spine');R.chest=wq_('chest');R.neck=wq_('neck');R.head=wq_('head');
 const ci=R.chest.clone().invert(),pi=R.pelvis.clone().invert();
 for(const s of'LR'){const g=s==='L'?1:-1;
  let Ru=wq_('ua'+s).multiply(CF['uarm'+s]);const u0=dir('uarm'+s,'larm'+s),f0=dir('larm'+s,'hand'+s);let u=u0.clone().applyQuaternion(Ru);const fj=jd('fa'+s,'ha'+s).applyQuaternion(wq_('fa'+s));
  const o_=(MV.arm[s]||0)*g;if(o_){const a=V(0,0,1).applyQuaternion(R.chest),qo=Q().setFromAxisAngle(a,o_);Ru.premultiply(qo);u.applyQuaternion(qo);fj.applyQuaternion(Q().setFromAxisAngle(a,o_*(MV.fo??.4)))}
  const up=u.clone().applyQuaternion(ci),el=Math.asin(Math.max(-1,Math.min(1,up.y)));R['clav'+s]=R.chest.clone().multiply(Q().setFromAxisAngle(V(0,0,1),g*.34*ss_(-1.1,1.2,el)*1.0)).multiply(Q().setFromAxisAngle(V(0,1,0),-g*.25*Math.max(0,up.z)*ss_(-1.3,0,el)));
  const swing=MV.sw_=(Ru0,f,ax0,f00,w,u_)=>{const u1=u_||u,h=u1.clone().cross(f),sn=h.length();if(sn<.03)return Ru0;h.normalize();const a=V3(ax0).applyQuaternion(Ru0);a.addScaledVector(u1,-a.dot(u1)).normalize();let t=Math.atan2(a.clone().cross(h).dot(u1),a.dot(h));t*=ss_(.10,.55,sn)*w;return Ru0.clone().premultiply(Q().setFromAxisAngle(u1,t))};
  const Ru1=swing(Ru,fj,J.ax['elb'+s],f0,1);R['uarm'+s]=Ru1;R['uarm'+s+'T']=Ru.clone().slerp(Ru1,.35);
  const fl=f0.clone().applyQuaternion(Ru1),Rf=Q().setFromUnitVectors(fl,fj).multiply(Ru1),Rh=wq_('ha'+s).multiply(CF['hand'+s]);
  const rel=Rf.clone().invert().multiply(Rh),tw=twist(rel,f0);R['larm'+s]=Rf;R['larm'+s+'T']=Rf.clone().multiply(Q().slerp(tw,.85));R['hand'+s]=Rh;for(const f of'TIMRP')for(const c of[1,2,3]){const n='fi'+f+c+s;R[n]=wq_(n).multiply(CF[n])}
  let Rt=wq_('ul'+s).multiply(CF['thigh'+s]);const t0=dir('thigh'+s,'shin'+s),c0=dir('shin'+s,'foot'+s);u=t0.clone().applyQuaternion(Rt);const cj=c0.clone().applyQuaternion(wq_('ll'+s));
  {const rl=Rt.clone().invert().multiply(wq_('ll'+s)),a=2*Math.acos(Math.min(1,Math.abs(rl.w))),e=1-ss_(.15,.95,a);if(e>0){const m=Q().slerp(rl,.5*e);Rt.multiply(m);u.copy(t0).applyQuaternion(Rt);cj.copy(c0).applyQuaternion(Rt.clone().multiply(Q().slerp(m.clone().invert().multiply(rl).multiply(m.clone().invert()),1)).multiply(Q()))}}const Rt1=swing(Rt,cj,J.ax['knee'+s],c0,1);R['thigh'+s]=Rt1;R['thigh'+s+'T']=Rt.clone().slerp(Rt1,.5);
  R['shin'+s]=Q().setFromUnitVectors(c0.clone().applyQuaternion(Rt1),cj).multiply(Rt1);R['foot'+s]=wq_('ft'+s)}
 const o=MV.o,chain=po=>{o.pelvis=O.pelvis.clone();if(po)o.pelvis.add(po);for(const b of bn){const p=J.par[b];if(p)o[b]=O[b].clone().sub(O[p]).applyQuaternion(R[p]).add(o[p])}};chain();
 const reach=(s,W,pole,w=1)=>{if(w<=0)return;W=o['hand'+s].clone().lerp(W,w);const A=o['uarm'+s],l1=O['uarm'+s].distanceTo(O['larm'+s]),l2=O['larm'+s].distanceTo(O['hand'+s]),d=W.clone().sub(A),D=Math.min(d.length(),(l1+l2)*.998);d.normalize();const x=(l1*l1-l2*l2+D*D)/(2*D),h=Math.sqrt(Math.max(0,l1*l1-x*x)),p=pole.clone().addScaledVector(d,-pole.dot(d)).normalize(),E=A.clone().addScaledVector(d,x).addScaledVector(p,h),W1=A.clone().addScaledVector(d,D);
  const q1=Q().setFromUnitVectors(o['larm'+s].clone().sub(A).normalize(),E.clone().sub(A).normalize());for(const n of['uarm','uarmT'])R[n.replace('uarm','uarm'+s)].premultiply(q1);const q2=Q().setFromUnitVectors(o['hand'+s].clone().sub(o['larm'+s]).normalize(),W1.clone().sub(E).normalize());R['larm'+s].premultiply(q2);R['larm'+s+'T'].premultiply(q2);chain()};
 const turnHand=(s,q)=>{for(const n in R)if(n==='hand'+s||n.startsWith('fi')&&n.endsWith(s))R[n].premultiply(q)};
 const st_=P.cur()?.seat?.[0]||0;if(st_>.02&&S.pose==='sit'){// both hands rest on the knees, fingers forward
  const mir=q=>Q(q.x,-q.y,-q.z,q.w);turnHand('L',Q().slerp(Q().setFromAxisAngle(V(0,1,0),.85),st_));for(const n of['hand','fiT1','fiT2','fiT3','fiI1','fiI2','fiI3','fiM1','fiM2','fiM3','fiR1','fiR2','fiR3','fiP1','fiP2','fiP3'])R[n+'R'].slerp(mir(R[n+'L']),st_);
  for(const s of'LR'){const g=s==='L'?1:-1,ax=o['shin'+s].clone().sub(o['thigh'+s]).normalize(),up=V(0,1,0).addScaledVector(ax,-ax.y).normalize();reach(s,o['shin'+s].clone().addScaledVector(up,.60).addScaledVector(ax,-.95).add(V(.12*g,0,0)),V(g,-.15,-.9),st_)}}
 if(seat.visible){const top=(Math.min(o.thighL.y,o.thighR.y)-1.27-(MV.lo_||0))*k;seat.scale.y=Math.max(.5,top/1.93);seat.position.z=.25;seat.updateMatrixWorld(true)}
 const low=s=>{let y=9e9;J.foot['LR'.indexOf(s)].forEach(p=>{y=Math.min(y,V3(p).sub(O['foot'+s]).applyQuaternion(R['foot'+s]).add(o['foot'+s]).y)});return y};
 const la=low('L'),lb=low('R'),d_=Math.abs(la-lb),sit_=P.cur()?.seat?.[0]||0,lo0=Math.min(la,lb)+(sit_>.5?0:.62*d_*(1-ss_(.45,1.3,d_))),now_=performance.now()/1000,wk_=S.pose==='walk'&&!P.free()?1:0;MV.wk=MV.still||MV.dt||MV.wk==null?wk_:MV.wk+(wk_-MV.wk)*Math.min(1,(now_-MV.wt)*7);MV.wt=now_;let lo=lo0;
 if(sit_<.5)for(const[s,y]of[['L',la],['R',lb]])if(y<lo-.002){const A=o['thigh'+s],E0=o['shin'+s],F0=o['foot'+s],W1=F0.clone().add(V(0,lo-y,0)),l1=E0.distanceTo(A),l2=F0.distanceTo(E0),d=W1.clone().sub(A),D=Math.min(d.length(),(l1+l2)*.9995);d.normalize();const x=(l1*l1-l2*l2+D*D)/(2*D),h=Math.sqrt(Math.max(0,l1*l1-x*x)),p=V3(J.ax['knee'+s]).applyQuaternion(R['thigh'+s]).cross(d).negate();p.addScaledVector(d,-p.dot(d)).normalize();if(p.z<0&&R.pelvis)p.negate();
  const E=A.clone().addScaledVector(d,x).addScaledVector(p,h),q1=Q().setFromUnitVectors(E0.clone().sub(A).normalize(),E.clone().sub(A).normalize());R['thigh'+s].premultiply(q1);R['thigh'+s+'T'].premultiply(q1);R['shin'+s].premultiply(Q().setFromUnitVectors(F0.clone().sub(E0).normalize(),W1.clone().sub(E).normalize()))}
 if(sit_<.5)chain();
 if(MV.wk>.002){const l=walkTo(R,o,MV.wk,chain,MV.sw_);lo+=(l-lo)*MV.wk}
 if(MV.look){const[y,x]=MV.look,q=w=>Q().setFromEuler(new T.Euler(x*w,y*w,0,'YXZ')),c=R.chest,ci=c.clone().invert();R.neck=c.clone().multiply(q(.38)).multiply(ci.clone().multiply(R.neck));R.head=c.clone().multiply(q(1)).multiply(ci.clone().multiply(R.head));chain(MV.wk>.002?o.pelvis.clone().sub(O.pelvis):null)}
 bn.forEach((b,i)=>{const c=b.endsWith('T')&&!J.o[b]?b.slice(0,-1):b,r=R[b],t=o[c].clone().sub(O[c].clone().applyQuaternion(r));uBq.value[i*2].set(r.x,r.y,r.z,r.w);const d=Q(t.x*.5,t.y*.5,t.z*.5,0).multiply(r);uBq.value[i*2+1].set(d.x,d.y,d.z,d.w)});
 OG.quaternion.copy(girl.getWorldQuaternion(Q()));OG.scale.setScalar(k);OG.position.set(0,-lo*k+(MV.dy||0),0);OG.updateMatrixWorld(true);MV.lo=MV.lo_=lo;MV.hipY=(o.pelvis.y-lo)*k;
 const M=(b,out)=>out.compose(o[b].clone().sub(O[b].clone().applyQuaternion(R[b])),R[b],V(1,1,1));M('head',uHm.value);const B=M('chest',hm.uniforms.uBr.value);
 {// the twist hangs: it follows a lean of the body a little, lags behind quick moves, and never goes into the chest
  const n_=performance.now()/1000,dt=MV.dt?(MV.fr!==MV.fd?MV.dt:0):Math.min(.05,Math.max(0,n_-(MV.tm||n_)));MV.tm=n_;MV.fd=MV.fr;const dn=V(0,-1,0).applyQuaternion(R.chest.clone().invert()),hx=o.chest.x+R.chest.y*1.2,G=MV.sp||=[0,0,0,0,hx,o.chest.z],vx=dt>.004?(hx-G[4])/dt:0,vz=dt>.004?(o.chest.z-G[5])/dt:0;if(dt>0||MV.still){G[4]=hx;G[5]=o.chest.z}
  const tx=Math.max(-.30,Math.min(.30,Math.atan2(dn.x,-dn.y)*.55-vx*.10)),tz=Math.max(-.02,Math.min(.45,Math.atan2(dn.z,-dn.y)*.6-vz*.06));if(dt>0&&!MV.still){G[2]+=((tx-G[0])*70-G[2]*9)*dt;G[3]+=((tz-G[1])*70-G[3]*9)*dt;G[0]+=G[2]*dt;G[1]=Math.max(-.03,G[1]+G[3]*dt)}else if(!MV.dt||MV.still){G[0]=tx;G[1]=tz;G[2]=G[3]=0}MV.swing=[G[0],-G[1]]}const sw=MV.swing;if(sw){const c=V(-.55,6.35,-.05),q=Q().setFromEuler(new T.Euler(sw[1],0,sw[0]));B.multiply(new T.Matrix4().makeTranslation(c.x,c.y,c.z)).multiply(new T.Matrix4().makeRotationFromQuaternion(q)).multiply(new T.Matrix4().makeTranslation(-c.x,-c.y,-c.z))}
 const hw=OG.matrixWorld.clone().multiply(uHm.value);const hp=V(),hr=Q(),hs=V();hw.decompose(hp,hr,hs);uHO.value.compose(hp,hr,V(1,1,1));uHI.value.copy(uHO.value).invert();};
OB.renderOrder=-3;

// her head, and her joints, where the page asks for them
const PG={head:'head',neck:'neck',chest:'chest',spine:'spine',hips:'pelvis'};for(const s of'LR')Object.assign(PG,{['ua'+s]:'uarm'+s,['fa'+s]:'larm'+s,['ha'+s]:'hand'+s,['ul'+s]:'thigh'+s,['ll'+s]:'shin'+s,['ft'+s]:'foot'+s});
api.headPt=v=>{mvPose();return v.applyMatrix4(uHm.value).applyMatrix4(OG.matrixWorld)};api.joint=n=>PG[n]&&MV.o[PG[n]]?MV.o[PG[n]].clone().applyMatrix4(OG.matrixWorld):null;api.pose=mvPose;api.tint=()=>{OBU.uCl.value.set(P.cloth());const a=new T.Color(P.lip()),b=new T.Color('#dd8490');uLt_.value.setRGB(...['r','g','b'].map(q=>Math.min(1.5,(a[q]+.01)/(b[q]+.01))))};api.ready=true};
// while she is shown nothing of the page's own doll is drawn: its layers are switched off, and back on afterwards
const ms=new Map(),hide=()=>girl.traverse(m=>{if((m.isMesh||m.isLine||m.isPoints)&&m.layers.mask){ms.set(m,m.layers.mask);m.layers.mask=0}}),show=()=>{for(const[m,l]of ms)if(!m.layers.mask)m.layers.mask=l;ms.clear()},s0=[seat.scale.y,seat.position.z];
const fr=scene.onBeforeRender;scene.onBeforeRender=function(...a){fr?.apply(this,a);if(api.on){hide();api.pose()}};
let job=0;api.fit=w=>{if(w&&!api.ready){if(!api.bad)job||=load().catch(e=>{console.warn('model1',e);api.bad=true;job=0;P.fail?.()}).then(()=>{api.fit(P.want());redraw()});w=false}if(w&&api.tint)api.tint();if(w===api.on)return;api.on=OG.visible=w;if(!w){show();seat.scale.y=s0[0];seat.position.z=s0[1]}else if(api.mv)api.mv.wk=null};
return api};
