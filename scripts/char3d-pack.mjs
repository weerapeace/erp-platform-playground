/**
 * 🧍 ตัวละคร 3D (/misc/characters) — แยก "หน้าปั้นตัวละคร" ไฟล์เดียว (~70 MB) เป็นชุดสำหรับเว็บ
 *   node scripts/char3d-pack.mjs <หน้า.html> <slug> <โฟลเดอร์เก็บไฟล์ข้อมูล> [โปรแกรมวาด.json หรือ -] [โฟลเดอร์ลุคตั้งต้น <ตัว>.json]
 *   ได้: public/char3d/<slug>/{index.html,app.js} (โค้ด เข้า git) + <โฟลเดอร์>/<slug>-<version>.bin (โมเดล+ลาย ขึ้น R2 ด้วย char3d-upload.mjs)
 *   โมเดลไม่ถูกลดรายละเอียด: แค่จัดเรียงไบต์ใหม่ก่อนบีบ แล้วคลายกลับได้ตรงต้นฉบับทุกไบต์ (สคริปต์นี้ตรวจเองก่อนเขียนไฟล์)
 *   ชุดไฟล์ .bin = gzip( u32 ความยาวหัว + หัว JSON + เนื้อ ) · ตัวคลาย = public/char3d/loader.js · คู่มือ docs/characters-3d.md
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import vm from "node:vm";

const [src, slug, outDir, warmArg, startDir] = process.argv.slice(2), warmFile = warmArg === "-" ? "" : warmArg;
/** ลุคตั้งต้นของแต่ละตัวที่ใช้คลังนี้ร่วมกัน */
const STARTS = startDir ? Object.fromEntries(fs.readdirSync(startDir).filter((f) => f.endsWith(".json")).map((f) => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(startDir, f), "utf8"))])) : undefined;
if (!src || !/^[a-z0-9-]+$/.test(slug ?? "") || !outDir) { console.error("node scripts/char3d-pack.mjs <page.html> <slug> <out dir>"); process.exit(1); }

const html = fs.readFileSync(src, "utf8");
// หน้าปั้นรุ่นแรกไม่มี START (ลุคตั้งต้น = ค่าเดิมทั้งหมด)
const old = !html.includes("<script>const START=");
const a = html.indexOf(old ? "<script>const ICO=" : "<script>const START="), b = html.indexOf("</script><script>", a), c = html.lastIndexOf("</script>");
if (a < 0 || b < 0 || c < b) throw new Error("ไม่ใช่หน้าปั้นตัวละครที่รู้จัก");
let page = html.slice(0, a);
let code = html.slice(b + 17, c).replaceAll("\r\n", "\n").replaceAll("<\\/script", "</script");
/* ---- สัตว์เลี้ยง: ก้อนแรกของโค้ด = ข้อมูล (PETZ) + โปรแกรมของแมว → แยกเป็นไฟล์ของตัวเอง เว็บโหลดเฉพาะตอนผู้ใช้เลือกแมว ---- */
let pet = null;
if (code.startsWith("const PETZ=")) {
  const e = code.indexOf("</script><script>"), m = /^const PETZ="([^"]+)";/.exec(code);
  if (e < 0 || !m) throw new Error("แยกไฟล์แมวไม่ได้");
  pet = { js: code.slice(m[0].length, e).trim() + "\n", bin: Buffer.from(m[1], "base64") };
  new vm.Script(pet.js); code = code.slice(e + 17);
}
const D = vm.runInNewContext(`${html.slice(a + 8, b)};({START:${old ? "{look:{}}" : "START"},ICO,THUMB,BONES,RIG,FACEMAP,TEX,GZ,GZB})`, {});

/* ---- โปรแกรมวาดที่หน้าใช้ (ให้เครื่อง Windows เตรียมพร้อมกันตอนเปิดครั้งแรก) ---- */
let warm = null;
if (warmFile) {
  const s = [], at = new Map(), id = (type, t) => { const k = type + t; if (!at.has(k)) { at.set(k, s.length); s.push([type, t]); } return at.get(k); };
  // ไฟล์ = { ตัว: [โปรแกรมที่ใช้ตอนเปิด] } · p ไม่ซ้ำ · by = ตัวไหนใช้ลำดับไหน
  const p = [], seen = new Map(), by = {};
  for (const [who, list] of Object.entries(JSON.parse(fs.readFileSync(warmFile, "utf8")))) by[who] = [...new Set(list.map(([[v, f]]) => { const x = [id(0, v), id(1, f)], k = x.join(); if (!seen.has(k)) { seen.set(k, p.length); p.push(x); } return seen.get(k); }))];
  warm = { p, s, by };
}

/* ---- ข้อมูลหนัก ---- */
const SIZE = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }, NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const body = []; let at = 0;
const push = (buf) => { const r = [at, buf.length]; body.push(buf); at += buf.length; return r; };
function packGlb(b64) {
  const glb = zlib.gunzipSync(Buffer.from(b64, "base64")), jl = glb.readUInt32LE(12), json = glb.subarray(20, 20 + jl), J = JSON.parse(json.toString("utf8"));
  const bin = glb.subarray(20 + jl + 8), out = Buffer.from(bin), acc = [];
  for (const A of J.accessors) {
    const v = J.bufferViews[A.bufferView]; if (v.byteStride) throw new Error("byteStride");
    const st = SIZE[A.componentType] * NUM[A.type], n = A.count, o = (v.byteOffset || 0) + (A.byteOffset || 0);
    acc.push([o, st, n]);
    let p = o; for (let k = 0; k < st; k++) { let pr = 0; for (let i = 0; i < n; i++) { const x = bin[o + i * st + k]; out[p++] = (x - pr) & 255; pr = x; } }
  }
  return { glb, meta: { head: push(Buffer.from(glb.subarray(0, 20 + jl + 8))), bin: push(out), acc } };
}
const model = packGlb(D.GZ), bag = packGlb(D.GZB);
const tex = {};
for (const [k, u] of Object.entries(D.TEX)) { const m = /^data:([^;]+);base64,/.exec(u); tex[k] = [m[1], ...push(Buffer.from(u.slice(m[0].length), "base64"))]; }
const head = Buffer.from(JSON.stringify({ START: D.START, STARTS, ICO: D.ICO, THUMB: D.THUMB, BONES: D.BONES, RIG: D.RIG, FACEMAP: D.FACEMAP, warm, tex, model: model.meta, bag: bag.meta }), "utf8");
const len = Buffer.alloc(4); len.writeUInt32LE(head.length);
const bin = zlib.gzipSync(Buffer.concat([len, head, ...body]), { level: 9 });

/* ---- โค้ดหน้า: ต่อกับหน้า ERP แทนที่เก็บในเบราว์เซอร์ ---- */
const cut = code.indexOf("\n(async()=>{const ungz="), start = code.indexOf("BAGG=await ungz(GZB);", cut), end = code.lastIndexOf("})()");
if (cut < 0 || start < 0) throw new Error("หาโค้ดหลักไม่เจอ");
const lib = code.slice(0, cut);
let app = code.slice(start + 21, end);
const swap = (re, to, name) => { const n = [...app.matchAll(new RegExp(re.source, "g"))].length; if (n !== 1) throw new Error(`${name}: เจอ ${n} จุด`); app = app.replace(re, () => to); };
swap(/try\{localStorage\.setItem\(K\+'-last',JSON\.stringify\(SHV\)\)\}catch\{\}/, "__H.changed(clean(SHV))", "autosave");
swap(old ? /try\{const o=JSON\.parse\(localStorage\.getItem\(K\+'-last'\).{0,20}?;Object\.assign\(SHV,cleanV\(o\)\)\}catch\{\}/ : /try\{const sg=JSON\.stringify\(START\.look\).{0,600}?Object\.assign\(SHV,cleanV\(o\)\)\}catch\{\}/,
  "Object.assign(SHV,cleanV(__H.look||START.look));window.char3d={get:()=>clean(SHV),thumb:small,put:v=>put(cleanV(v)),start:()=>clean(cleanV(START.look)),mark:()=>{BASE={...SHV}},say};", "start look");
if (!app.includes("window.char3dShot")) throw new Error("photo: หาห้องถ่ายไม่เจอ");
swap(/\(function f\(\)\{requestAnimationFrame\(f\);/, "(function f(){requestAnimationFrame(f);if(window.char3dSkip?.(!!goal||!!SEQ||Math.abs(SPX)>.004||Math.abs(SPV)>.03))return;", "loop");
swap(/\$\('#shsv'\)\.onclick=add;/, "$('#shsv').onclick=()=>__H.save();", "save");
swap(/\$\('#lbb'\)\.onclick=\(\)=>\{saved\(\);/, "$('#lbb').onclick=()=>{", "library");
if (/localStorage\.setItem\(K\+/.test(app)) throw new Error("ยังมีที่เก็บในเบราว์เซอร์เหลืออยู่");
app = `// สร้างโดย scripts/char3d-pack.mjs จากโฟลเดอร์ตัวละคร — อย่าแก้ตรงนี้\nwindow.char3dApp=async(__H,__D)=>{const {START,ICO,THUMB,BONES,RIG,FACEMAP,TEX,GLB,BAGG}=__D;${app}};\n`;
new vm.Script(app);

const lb = '<b>ตัวละครของฉัน</b>', ti = /title="ตัวละครของฉัน" aria-label="ตัวละครของฉัน">(<svg.*?<\/svg>)<span>ตัวละครของฉัน<\/span>/;
if (!page.includes(lb) || !ti.test(page)) throw new Error("หาปุ่มคลังไม่เจอ");
page = page.replace(lb, "<b>รหัสตัวละคร</b>").replace(ti, (_, s) => `title="รหัสตัวละคร" aria-label="รหัสตัวละคร">${s}<span>รหัส</span>`).replace('<details class="df">', '<details class="df" open>');

const version = crypto.createHash("sha256").update(bin).digest("hex").slice(0, 12), dir = path.join("public/char3d", slug);
fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync("public/char3d/three.js", lib);
fs.writeFileSync(path.join(dir, "app.js"), app);
const tag = crypto.createHash("sha256").update(app + lib).digest("hex").slice(0, 8);
if (pet) page = page.replace(/<html([^>]*)>/, (_, x) => `<html${x} data-pet="${crypto.createHash("sha256").update(pet.js).digest("hex").slice(0, 8)}">`);
fs.writeFileSync(path.join(dir, "index.html"), `${page}<link rel="stylesheet" href="../web.css"><script src="../three.js?v=${tag}"></script><script src="./app.js?v=${tag}"></script><script src="../loader.js"></script><script src="../lang.js"></script></body></html>\n`);
fs.writeFileSync(path.join(outDir, `${slug}-${version}.bin`), bin);
if (pet) {
  pet.version = crypto.createHash("sha256").update(pet.bin).digest("hex").slice(0, 12);
  fs.writeFileSync("public/char3d/pet-cat.js", pet.js);
  fs.writeFileSync(path.join(outDir, `pet-cat-${pet.version}.bin`), pet.bin);
}

/* ---- ตรวจ: คลายด้วยตัวจริงที่เว็บใช้ แล้วต้องตรงต้นฉบับทุกไบต์ ---- */
const box = { window: {}, TextDecoder, Uint8Array, DataView, JSON, URL: { createObjectURL: () => "blob:x" }, Blob, console };
box.window.window = box.window; box.self = box.window;
vm.runInNewContext(fs.readFileSync("public/char3d/loader.js", "utf8"), box);
const raw = zlib.gunzipSync(bin), U = box.window.char3dUnpack(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
for (const [n, got, want] of [["model", U.GLB, model.glb], ["bag", U.BAGG, bag.glb]]) if (!Buffer.from(got).equals(want)) throw new Error(`${n}: คลายแล้วไม่ตรงต้นฉบับ`);
console.log(JSON.stringify({ slug, name: D.START.name, version, bytes: bin.length, model: model.glb.length, textures: Object.keys(tex).length, same: true, pet: pet && { version: pet.version, bytes: pet.bin.length } }));
