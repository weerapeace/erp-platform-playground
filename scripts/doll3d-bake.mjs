// คำนวณรูปทรงของตุ๊กตา 3D ไว้ล่วงหน้า -> public/doll3d/b/ (หน้าเว็บเลยไม่ต้องคำนวณเองทุกครั้งที่เปิด)
//
//   npm run doll3d:bake            คำนวณใหม่ทั้งหมด (ราว 15 วินาที ใช้ Chrome ในเครื่อง)
//   npm run doll3d:bake -- --check คำนวณลงโฟลเดอร์ชั่วคราวแล้วบอกว่าของเดิมยังตรงไหม
//
// ต้องรันใหม่ทุกครั้งที่แก้ model.js, part-*.js หรือโค้ดปั้นรูปทรงใน index.html (geo, noseG, calm, easeN, noEar, earG, neckJoin, fcRest, ...)
// ลืมรัน = หน้าเว็บยังโชว์รูปทรงเก่า · เทสต์ lib/__tests__/doll3d-bake.test.ts เตือนให้ · ไม่มีโฟลเดอร์ b/ ก็ยังเปิดได้ แค่ช้าลง (คำนวณเองเหมือนเดิม)
// index.html?raw=1 = เปิดแบบคำนวณเองทั้งหมด
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const RAW = process.env.DOLL3D_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "doll3d"), CHECK = process.argv.includes("--check");
const OUT = CHECK ? fs.mkdtempSync(path.join(os.tmpdir(), "doll3d-b-")) : path.join(RAW, "b");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** ชิ้นที่ปั้นเสร็จมาจาก Blender แล้ว (มีตัวอ่านของตัวเองในหน้า) ไม่ต้องคำนวณ หน้าเว็บโหลดไฟล์ part- ตรง ๆ */
export const READY = ["mbody", "mhair", "mhead", "mknit", "mtee"];
/** ลายเซ็นของต้นฉบับรูปทรง: ไฟล์ดิบ + ช่วงโค้ดที่ปั้นรูปทรง (เทสต์ใช้ตัวเดียวกัน) · [บรรทัดเริ่ม, บรรทัดที่หยุดก่อนถึง] */
const SHAPE = [["const LSRC=", "function ao("], ["const noEar=(g", "const earMt="], ["const sdfMesh=", ""], ["const fitO=", ""], ["let fcP=null;const fcRest=", ""]];
export function shapeSig(dir = RAW) {
  const h = crypto.createHash("sha1"), rd = (f) => fs.readFileSync(path.join(dir, f), "utf8").replace(/\r\n/g, "\n");
  for (const f of ["model.js", ...fs.readdirSync(dir).filter((x) => /^part-.*\.js$/.test(x)).sort()]) h.update(f).update(rd(f));
  const L = rd("index.html").split("\n").map((l) => l.trimStart());
  for (const [a, b] of SHAPE) {
    const i = L.findIndex((l) => l.startsWith(a)), j = b ? L.findIndex((l, k) => k > i && l.startsWith(b)) : i + 1;
    if (i < 0 || j < 0) throw new Error("ไม่พบโค้ดปั้นรูปทรงใน index.html: " + (i < 0 ? a : b));
    h.update(L.slice(i, j).join("\n"));
  }
  return h.digest("hex").slice(0, 12);
}

// ---- ตัวเลขยาว ๆ เป็นข้อความสั้น: เก็บระยะก้าวจากค่าหนึ่งไปค่าถัดไป
const zz=(d,bits)=>{const m=bits===8?255:65535,h=bits===8?128:32768;d&=m;if(d>=h)d-=m+1;return d<0?-2*d-1:2*d};
const enc=(a,st)=>{const wide=a.BYTES_PER_ELEMENT>1,n=a.length/st,lo=new Uint8Array(a.length),hi=wide?new Uint8Array(a.length):null;let o=0;for(let c=0;c<st;c++){let p=0;for(let i=0;i<n;i++){const v=a[i*st+c],z=zz(v-p,wide?16:8);p=v;lo[o]=z&255;if(wide)hi[o]=z>>8;o++}}return Buffer.concat(wide?[lo,hi]:[lo]).toString('base64')};
const f32=b=>{const x=Buffer.from(b,'base64');return new Float32Array(x.buffer.slice(x.byteOffset,x.byteOffset+x.length))},q=(a,C,k)=>C.from(a,v=>Math.round(v*k)),pos=a=>q(a.map((v,i)=>i%3===1?v-4.5:v),Int16Array,32767/5);

// ---- เว็บจิ๋วในเครื่อง + Chrome ของตัวเอง (โปรไฟล์ชั่วคราว)
const TYPE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json" };
const serve = () => new Promise((ok) => {
  const s = http.createServer((q, r) => {
    const p = decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, ""), f = path.join(p.startsWith("b/") ? path.dirname(OUT + "/x") : RAW, p.startsWith("b/") ? p.slice(2) : p);
    if (p.includes("..") || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "content-type": TYPE[path.extname(f)] ?? "application/octet-stream", "cache-control": "no-store" }); fs.createReadStream(f).pipe(r);
  });
  s.listen(0, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() }));
});
const chromeExe = () => {
  const c = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"].find((p) => p && fs.existsSync(p));
  if (!c) throw new Error("ไม่พบ Chrome ในเครื่อง (ตั้ง CHROME_PATH ได้)");
  return c;
};
async function chrome() {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "doll3d-chrome-"));
  const c = spawn(chromeExe(), ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${prof}`, "--no-first-run", "--no-default-browser-check", "--enable-gpu", "--ignore-gpu-blocklist", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
  const pf = path.join(prof, "DevToolsActivePort");
  for (let i = 0; i < 100 && !fs.existsSync(pf); i++) await sleep(100);
  await sleep(100);
  const [port, wsPath] = fs.readFileSync(pf, "utf8").trim().split("\n");
  const link = async (url) => {
    const ws = new WebSocket(url), wait = new Map(); let n = 0;
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    ws.onmessage = (e) => { const m = JSON.parse(e.data), w = m.id && wait.get(m.id); if (!w) return; wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); };
    return (method, params = {}) => new Promise((ok, no) => { const id = ++n; wait.set(id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
  };
  const top = await link(`ws://127.0.0.1:${port}${wsPath}`);
  return {
    async open(url, { w, h }) {
      const { browserContextId } = await top("Target.createBrowserContext"), { targetId } = await top("Target.createTarget", { url: "about:blank", browserContextId });
      const send = await link(`ws://127.0.0.1:${port}/devtools/page/${targetId}`);
      await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      const ev = async (x) => { const r = await send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
      if (url !== "about:blank") await send("Page.navigate", { url });
      return { send, ev };
    },
    async close() { await top("Browser.close").catch(() => {}); for (let i = 0; i < 20; i++) { await sleep(150); try { fs.rmSync(prof, { recursive: true, force: true }); return; } catch { /* Chrome ยังปิดไม่เสร็จ */ } } },
  };
}

async function main() {
const S_ = await serve(), C_ = await chrome(), URL_ = S_.url, open = C_.open; fs.mkdirSync(OUT, { recursive: true });
try {
const p=await open(URL_+'index.html?raw=1&v='+Date.now(),{w:700,h:500,wait:false});for(let i=0;i<200;i++){await sleep(150);if(await p.ev('!!(window.DOLLA&&DOLLA.ready)').catch(()=>0))break}
await p.ev(`window.B6=a=>{const u=new Uint8Array(Float32Array.from(a).buffer);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};window.B=DOLLX.bake;window.BG=g=>{const o={};for(const k in g.attributes)if(/^(position|normal|ao|aG|xU|skinIndex|skinWeight)$/.test(k))o[k]=B6(g.attributes[k].array);o.ix=B6(g.index.array);if(g.userData.K)o.K=B6(g.userData.K);return o};1`);
const T0=Date.now(),lg=x=>process.env.LOG&&console.log(Date.now()-T0,x);lg("open");const big=async x=>{const n=await p.ev(`(async()=>{window.OUT=await ${x};return OUT.length})()`),L=[];for(let i=0;i<n;i+=4e5)L.push(await p.ev(`OUT.slice(${i},${i+4e5})`));return JSON.parse(L.join(''))};const g=n=>big(`(async()=>{const f='${n}';if(!B.D.m[f]){if(!(window.PART||{})[f])await new Promise((r,j)=>{const e=document.createElement('script');e.src='part-'+f+'.js';e.onload=r;e.onerror=j;document.head.append(e)});B.D.m[f]=PART[f]}return JSON.stringify(BG(B.geo(f)))})()`);
const piece=(o,skin)=>{const m={z:1,p:enc(pos(f32(o.position)),3),a:enc(q(f32(o.ao),Uint8Array,1),1),i:enc(q(f32(o.ix),Uint16Array,1),3),k:enc(q(f32(o.skinIndex),Uint8Array,1),4),w:enc(q(f32(o.skinWeight),Uint8Array,1),4)};if(skin)m.N=enc(q(f32(o.normal),Int16Array,511),3);else m.n=enc(q(f32(o.normal),Int8Array,1),3);if(o.aG){const a=f32(o.aG),M=a.reduce((x,v)=>Math.max(x,Math.abs(v)),1e-6);m.gs=+(M/32767).toPrecision(9);m.g=enc(q(a,Int16Array,1/m.gs),1)}if(o.xU){m.u=enc(q(f32(o.xU),Int16Array,32767/4),2);m.e=enc(q(f32(o.K),Uint8Array,1),1)}return m};
const D={m:{}};Object.assign(D,JSON.parse(await p.ev(`JSON.stringify(Object.fromEntries(Object.entries(B.D).filter(([k])=>k!=='m'&&k!=='HPz'&&k!=='HPc')))`)));for(const n of['head','body','legs']){D.m[n]=piece(await g(n),1);lg(n)}
const parts={},OBJ={},put=(f,o)=>{OBJ[f]=o;const t='window.PART=window.PART||{};Object.assign(window.PART,'+JSON.stringify(o)+');\n';parts[f]=1;fs.writeFileSync(path.join(OUT,f+'.js'),t)};
const st=['tank','pants','shoe','cuff','coat'],L=[...st,...fs.readdirSync(RAW).filter(f=>/^part-.*\.js$/.test(f)).map(f=>f.slice(5,-3)).filter(f=>!READY.includes(f))];for(const f of L){const o={[f]:piece(await g(f))};if(f==='shoe')o.bow=piece(await g('bow'));put(f,o);lg(f)}
const r=v=>Math.round(v*1e5)/1e5,BK=await big(`(()=>{const R=B.R,h=B.geo('head').attributes,H=B.noEar(B.geo('head')).attributes,a=h.position.array,b=H.position.array,n=h.normal.array,m=H.normal.array,A=h.ao.array,C=H.ao.array,ix=[],P=[],N=[];for(let i=0;i<a.length;i+=3)if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2]||n[i]!==m[i]||n[i+1]!==m[i+1]||n[i+2]!==m[i+2]||A[i/3]!==C[i/3]){ix.push(i/3);P.push(b[i],b[i+1],b[i+2]);N.push(m[i],m[i+1],m[i+2])}const E=['0','1'].map(k=>{const g=B.earG(k)[0];return{p:B6(g.attributes.aE.array),n:B6(g.attributes.normal.array),a:B6(g.attributes.ao.array),i:B6(g.index.array)}});return JSON.stringify({L:R.L,A:R.A,T:R.T,C:[...R.C],F:R.F,H:{i:B6(ix),p:B6(P),n:B6(N)},E})})()`);
const out={parts,L:BK.L.map(a=>a.map(r)),A:BK.A.map(a=>a.map(r)),T:BK.T.map(a=>a.map(r)),C:BK.C.map(r),F:BK.F,H:{i:enc(q(f32(BK.H.i),Uint16Array,1),1),p:enc(pos(f32(BK.H.p)),3),n:enc(q(f32(BK.H.n),Int8Array,1),3)},E:BK.E.map(e=>({p:enc(q(f32(e.p),Int16Array,32767/1.2),3),n:enc(q(f32(e.n),Int16Array,511),3),a:enc(q(f32(e.a),Uint8Array,255),1),i:enc(q(f32(e.i),Uint16Array,1),3)}))};
fs.writeFileSync(path.join(OUT,'core.js'),'window.DOLL='+JSON.stringify(D)+';\nwindow.BK='+JSON.stringify(out)+';\n');
// second look, on the finished shapes themselves: how the close tops are drawn in
{const p=await open(URL_+'index.html?v='+Date.now(),{w:700,h:500,wait:false});for(let i=0;i<200;i++){await sleep(150);if(await p.ev('!!(window.DOLLA&&DOLLA.ready)').catch(()=>0))break}
for(const f of['tee','crop','knit']){const o=JSON.parse(await p.ev(`(async()=>{const f='${f}',B=DOLLX.bake;if(!B.D.m[f]){if(!(window.PART||{})[f])await new Promise((r,j)=>{const e=document.createElement('script');e.src='b/'+f+'.js';e.onload=r;e.onerror=j;document.head.append(e)});B.D.m[f]=PART[f]}return JSON.stringify([...B.fit(f)].map(v=>Math.round(v*1e6)))})()`)),M=o.reduce((a,v)=>Math.max(a,Math.abs(v)),1);const m=OBJ[f][f];m.ok=+(M/1e6/32767).toPrecision(9);m.o=enc(Int16Array.from(o,v=>Math.round(v/1e6/m.ok)),6);put(f,OBJ[f]);lg('fit '+f+' '+o.length/6)}}
// the picture for the very first visit: the character everybody starts with, in the view the page opens with (computer, phone)
for(const [w,h,file] of [[1560,720,'start.webp'],[899,844,'start-p.webp']]){const p=await open('about:blank',{w,h});await p.send('Page.enable');await p.send('Page.addScriptToEvaluateOnNewDocument',{source:"if(!sessionStorage.k){sessionStorage.k=1;localStorage.clear()}"});await p.send('Page.navigate',{url:URL_+'index.html?v='+Date.now()});for(let i=0;i<200;i++){await sleep(150);if(await p.ev('!!(window.DOLLA&&DOLLA.ready&&!DOLLA.busy()&&DOLLA.dressed())').catch(()=>0))break}
await sleep(700);let o=null;for(let i=0;i<40&&!o;i++){o=await p.ev("(DOLLX.shNow(),localStorage.getItem('doll-shot'))");await sleep(150)}o=JSON.parse(o);fs.writeFileSync(path.join(OUT,file),Buffer.from(o.u.split(',')[1],'base64'));console.log(file,o.u.length/1366|0,'K, edge',o.c);await p.ev("localStorage.removeItem('doll-shot')")}
const z=zlib,br=f=>z.brotliCompressSync(fs.readFileSync(path.join(OUT,f)),{params:{[z.constants.BROTLI_PARAM_QUALITY]:4}}).length/1e3|0;console.log('core',fs.statSync(path.join(OUT,'core.js')).size/1e3|0,'K, sent',br('core.js'),'K | parts',L.map(f=>f+' '+br(f+'.js')).join(' '),'| ear-less points',f32(BK.H.i).length);
} finally { S_.close(); await C_.close(); }
fs.writeFileSync(path.join(OUT, "sig.txt"), shapeSig() + "\n");
if (CHECK) {
  const D = path.join(RAW, "b"), bad = fs.readdirSync(OUT).filter((f) => !/^start/.test(f) && (!fs.existsSync(path.join(D, f)) || fs.readFileSync(path.join(D, f), "utf8").trim() !== fs.readFileSync(path.join(OUT, f), "utf8").trim()));
  fs.rmSync(OUT, { recursive: true, force: true }); console.log(bad.length ? "ไม่ตรงกับต้นฉบับแล้ว ต้องรัน npm run doll3d:bake · " + bad.join(" ") : "รูปทรงที่คำนวณไว้ยังตรงกับต้นฉบับ"); if (bad.length) process.exitCode = 1;
}
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error("คำนวณไม่สำเร็จ", String(e?.stack || e).slice(0, 800)); process.exitCode = 1; });
