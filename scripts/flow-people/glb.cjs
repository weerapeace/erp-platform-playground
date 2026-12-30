/* node glb.cjs <dec.json> <out.glb> — ประกอบ .glb: 1 ชิ้น · สีต่อจุด (ไม่ใช้แสง) · กระดูก + ท่าวน */
const fs=require("fs"),H=JSON.parse(fs.readFileSync(process.argv[2]));
const inv=m=>{const [a,b,c,d,e,f,g,h,i,j,k,l,x,y,z]=[m[0],m[1],m[2],0,m[4],m[5],m[6],0,m[8],m[9],m[10],0,m[12],m[13],m[14]],D=a*(f*k-g*j)-e*(b*k-c*j)+i*(b*g-c*f);
 const r=[(f*k-g*j)/D,-(b*k-c*j)/D,(b*g-c*f)/D,-(e*k-g*i)/D,(a*k-c*i)/D,-(a*g-c*e)/D,(e*j-f*i)/D,-(a*j-b*i)/D,(a*f-b*e)/D];
 return[r[0],r[1],r[2],0,r[3],r[4],r[5],0,r[6],r[7],r[8],0,-(r[0]*x+r[3]*y+r[6]*z),-(r[1]*x+r[4]*y+r[7]*z),-(r[2]*x+r[5]*y+r[8]*z),1]};
const trs=m=>{const s=[0,4,8].map(o=>Math.hypot(m[o],m[o+1],m[o+2])),R=[0,4,8].map((o,i)=>[m[o]/s[i],m[o+1]/s[i],m[o+2]/s[i]]),[[a,b,c],[d,e,f],[g,h,i]]=R,t=a+e+i;let q;
 if(t>0){const S=Math.sqrt(t+1)*2;q=[(f-h)/S,(g-c)/S,(b-d)/S,S/4]}else if(a>e&&a>i){const S=Math.sqrt(1+a-e-i)*2;q=[S/4,(d+b)/S,(g+c)/S,(f-h)/S]}else if(e>i){const S=Math.sqrt(1+e-a-i)*2;q=[(d+b)/S,S/4,(h+f)/S,(g-c)/S]}else{const S=Math.sqrt(1+i-a-e)*2;q=[(g+c)/S,(h+f)/S,S/4,(b-d)/S]}
 return{t:[m[12],m[13],m[14]],q,s}};
// ทิ้งจุดที่ไม่มีสามเหลี่ยมใช้ + รวมจุดที่เหมือนกันทุกอย่าง (บางชุดมีจุดลอยหลายหมื่นจุด)
for(const p of H.parts){const seen=new Map(),o={pos:[],col:[],bi:[],bw:[]};p.idx=p.idx.map(v=>{const c=[p.pos.slice(v*3,v*3+3).map(x=>Math.round(x*2000)/2000),p.col.slice(v*3,v*3+3).map(x=>Math.round(x*255)/255),p.bi.slice(v*4,v*4+4),p.bw.slice(v*4,v*4+4).map(x=>Math.round(x*50)/50)],k=c.join("|");
 let n=seen.get(k);if(n===undefined){n=seen.size;seen.set(k,n);o.pos.push(...p.pos.slice(v*3,v*3+3));o.col.push(...p.col.slice(v*3,v*3+3));o.bi.push(...c[2]);o.bw.push(...p.bw.slice(v*4,v*4+4))}return n});
 const t=[];for(let i=0;i<p.idx.length;i+=3){const[x,y,z]=p.idx.slice(i,i+3);if(x!==y&&y!==z&&x!==z)t.push(x,y,z)}p.idx=t;Object.assign(p,o)}
const used=[...new Set(H.parts.flatMap(p=>p.bi.filter((_,i)=>p.bw[i]>0)))].sort((a,b)=>a-b),J=new Map(used.map((b,i)=>[b,i]));
let nv=0;const pos=[],col=[],bi=[],bw=[],idx=[];
for(const p of H.parts){for(const v of p.idx)idx.push(v+nv);const n=p.pos.length/3;for(let i=0;i<n;i++){col.push(...[0,1,2].map(j=>Math.round(p.col[i*3+j]*65535)),65535)}for(const x of p.pos)pos.push(x);p.bi.forEach((b,i)=>{bi.push(p.bw[i]>0?J.get(b):0)});for(let i=0;i<n;i++){const w=[0,1,2,3].map(j=>Math.round(p.bw[i*4+j]*255));w[0]+=255-w.reduce((a,b)=>a+b);bw.push(...w)}nv+=n}
const chunks=[],views=[],acc=[];let off=0;
const add=(arr,comp,type,count,x={},target)=>{const b=Buffer.from(arr.buffer);while(off%4){chunks.push(Buffer.alloc(1));off++}views.push({buffer:0,byteOffset:off,byteLength:b.length,...(target?{target}:{})});chunks.push(b);off+=b.length;acc.push({bufferView:views.length-1,componentType:comp,count,type,...x});return acc.length-1};
const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];pos.forEach((v,i)=>{lo[i%3]=Math.min(lo[i%3],v);hi[i%3]=Math.max(hi[i%3],v)});const f=Math.fround;
const at={POSITION:add(new Float32Array(pos),5126,"VEC3",nv,{min:lo.map(f),max:hi.map(f)},34962),COLOR_0:add(new Uint16Array(col),5123,"VEC4",nv,{normalized:true},34962),JOINTS_0:add(new Uint8Array(bi),5121,"VEC4",nv,{},34962),WEIGHTS_0:add(new Uint8Array(bw),5121,"VEC4",nv,{normalized:true},34962)};
const ii=add(new (nv>65535?Uint32Array:Uint16Array)(idx),nv>65535?5125:5123,"SCALAR",idx.length,{},34963);
const ibm=add(new Float32Array(used.flatMap(b=>inv(H.bind[b]))),5126,"MAT4",used.length);
const N=H.N,time=add(new Float32Array(N+1).map((_,i)=>i/N*H.T),5126,"SCALAR",N+1,{min:[0],max:[H.T]}),ch=[],sm=[];let sv=0;
const nodes=used.map((b,i)=>{const o=trs(H.bind[b]),T=[],Q=[];let l=null;for(let k=0;k<=N;k++){const w=trs(H.frames[k%N][b]);sv=Math.max(sv,...w.s.map((v,j)=>Math.abs(v-o.s[j])));if(l&&w.q.reduce((a,v,j)=>a+v*l[j],0)<0)w.q=w.q.map(v=>-v);l=w.q;T.push(...w.t);Q.push(...w.q)}
 for(const[p,a,t]of[["translation",T,"VEC3"],["rotation",Q,"VEC4"]]){sm.push({input:time,output:add(new Float32Array(a),5126,t,N+1)});ch.push({sampler:sm.length-1,target:{node:i,path:p}})}
 return{name:"b"+b,translation:o.t,rotation:o.q,scale:o.s}});
const g={asset:{version:"2.0",generator:"flow-people"},extensionsUsed:["KHR_materials_unlit"],scene:0,scenes:[{nodes:[...used.keys(),used.length]}],nodes:[...nodes,{name:"body",mesh:0,skin:0}],meshes:[{primitives:[{attributes:at,indices:ii,material:0}]}],materials:[{doubleSided:true,pbrMetallicRoughness:{},extensions:{KHR_materials_unlit:{}}}],skins:[{joints:[...used.keys()],inverseBindMatrices:ibm}],animations:[{name:H.clip,channels:ch,samplers:sm}],accessors:acc,bufferViews:views,buffers:[{byteLength:0}]};
while(off%4){chunks.push(Buffer.alloc(1));off++}g.buffers[0].byteLength=off;let js=Buffer.from(JSON.stringify(g));while(js.length%4)js=Buffer.concat([js,Buffer.from(" ")]);
const h=(...v)=>{const b=Buffer.alloc(v.length*4);v.forEach((x,i)=>b.writeUInt32LE(x,i*4));return b};
fs.writeFileSync(process.argv[3],Buffer.concat([h(0x46546C67,2,28+js.length+off,js.length,0x4E4F534A),js,h(off,0x004E4942),...chunks]));
console.log(process.argv[3],"kb",Math.round((28+js.length+off)/1024),"verts",nv,"tris",idx.length/3,"joints",used.length,"box",lo.map(v=>+v.toFixed(2)),hi.map(v=>+v.toFixed(2)),"scale drift",sv.toFixed(3));
