window.capInit=()=>{const {DEF,PRE,scene,R,girl,seat}=__x,T=THREE;
 window.CAP={W:160,H:320,top:10.2,pit:[0.22,0.62,1.02]};
 window.shot=(o,yaw,pit)=>{if(o)window.CUR=o;scene.background=new T.Color('#d6d5d6');__view(Object.assign({},window.CUR),yaw,pit,1,0,.3);const n=CAP;scene.background=null;R.setClearColor(0,0);
  for(const c of scene.children)if(c!==girl&&!c.isLight&&(c.isMesh||c===seat))c.visible=false;
  const d=60,cy=4.45,h=n.top,c2=new T.OrthographicCamera(-h*n.W/n.H/2,h*n.W/n.H/2,h/2,-h/2,.1,200);
  c2.position.set(-Math.sin(yaw)*Math.cos(pit)*d,cy+Math.sin(pit)*d,Math.cos(yaw)*Math.cos(pit)*d);c2.lookAt(0,cy,0);c2.updateMatrixWorld();
  R.setPixelRatio(1);R.setSize(n.W*2,n.H*2,false);R.render(scene,c2);scene.background=new T.Color('#d6d5d6');/* หน้า doll3d แต่งตัวต่อเองตอนชิ้นส่วนโหลดเสร็จ ต้องมีสีพื้นเสมอ */
  const k=document.createElement('canvas');k.width=n.W;k.height=n.H;const x=k.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(R.domElement,0,0,n.W,n.H);
  const f=new T.Vector3(0,0,0).project(c2);return{k,foot:(1-f.y)/2}};
 window.LOOKS={soft:{...DEF,pose:'idle',expr:'smile'},jean:{...DEF,...PRE.jean,pose:'idle'},office:{...DEF,...PRE.office,bag:'none',shoe:'ballet',pose:'idle'},cafe:{...DEF,...PRE.cafe,bag:'none',pose:'idle'},camp:{...DEF,...PRE.camp,pose:'idle',expr:'smile'},cool:{...DEF,...PRE.cool,bot:'jeans',shoe:'sneak',pose:'idle'},
  /* ผู้ชาย (2026-12-30) */ hood:{...DEF,...PRE.man1,pose:'idle'},shirt:{...DEF,...PRE.man3,bot:'trouser',bc:'#3b4252',pose:'idle'},tee:{...DEF,...PRE.man4,bot:'jeans',bc:'#4a5f7c',pose:'idle'},clean:{...DEF,...PRE.man14,shoe:'chk',sc:'#eef0f2',pose:'idle',expr:'smile'}};
 window.sheetTest=()=>{const b=document.createElement('canvas');b.width=960;b.height=640;const g=b.getContext('2d');g.fillStyle='#ccffee';g.fillRect(0,0,960,640);let i=0;const feet=[];
  for(const k in LOOKS){const r=shot(LOOKS[k],.4,CAP.pit[1]);g.drawImage(r.k,i*160,0);feet.push(+r.foot.toFixed(3));g.drawImage(shot(LOOKS[k],2.6,CAP.pit[0]).k,i*160,320);i++}
  b.style.cssText='position:fixed;left:0;top:0;z-index:99';document.body.append(b);return feet};
 window.warm=async()=>{for(const k in LOOKS){shot(LOOKS[k],0,.2);await new Promise(r=>setTimeout(r,700));await __ready()}};
 window.sheet=async(name,yaws=12)=>{const n=CAP,b=document.createElement('canvas');b.width=n.W*yaws;b.height=n.H*n.pit.length;const g=b.getContext('2d'),foot=[];
  n.pit.forEach((p,r)=>{for(let c=0;c<yaws;c++){const s=shot(LOOKS[name],c*2*Math.PI/yaws,p);g.drawImage(s.k,c*n.W,r*n.H);foot[r]=s.foot}});
  const bl=await new Promise(z=>b.toBlob(z,'image/webp',.82));await fetch('/save?n='+name+'.webp',{method:'POST',body:bl});return{kb:Math.round(bl.size/1024),foot}}};
