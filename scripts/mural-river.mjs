// แม่น้ำของฉากเปิด Good Goods: ช้างในน้ำแทนควายตัวล่าง · กระเป๋าใหม่ · เก็บเศษแปลกบนเรือ · แยกคนพาย/แขน/ไม้พายไว้ให้ขยับ — ไม่ใช้ AI
//   node scripts/mural-river.mjs <โฟลเดอร์ตรวจงาน> [--write]   แล้วรัน scripts/mural-parts.mjs ต่อเสมอ (ชิ้นตัดจากภาพใหม่)
//   อ่านต้นฉบับจาก git (BASE) ทุกครั้ง รันซ้ำได้ ไม่ซ้อนทับของเดิม → plate.webp, plate-hd.webp, mask.webp, boats.webp (เรือครบ ใช้กับแบบเดิม/ภาพนิ่ง)
//   boats-wave.webp (เรือที่ถอดคนพายท่อนบน แขน ไม้พาย + ชิ้นพวกนั้นต่อท้ายแผ่น) + components/customer-gallery/mural-rowers.json
//   พิกัดเรือ = แผ่นเรือกว้าง 1300 (V) · พิกัดช้าง = ภาพขยาย 5 เท่าของกรอบ 560,560 กว้าง 260
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
const [out, write] = process.argv.slice(2), DIR = "public/customer-gallery/good-goods/", BASE = "a9d250154";
mkdirSync(out, { recursive: true });
const orig = (f) => execFileSync("git", ["show", `${BASE}:${DIR}${f}`], { maxBuffer: 5e7 });
const L = readFileSync("components/customer-gallery/good-goods-logo.ts", "utf8"), E = L.match(/GG_ELEPHANT = "([^"]+)/)[1], WM = L.match(/GG_WORDMARK = "([^"]+)/)[1];
const INK="#2c140a",el=(x,y,w,c="#12304f")=>`<path transform="translate(${x-w/2} ${y-w*.29}) scale(${w/555})" d="${E}" fill="${c}" fill-rule="evenodd"/>`;
const word=(x,y,w,c)=>`<path transform="translate(${x-w/2} ${y}) scale(${w/960})" d="${WM}" fill="${c}" fill-rule="evenodd"/>`;
let uid=0;
// กระเป๋า: x กลาง, y ก้น, w, h, แบบ
function bag(x,y,w,h,kind){const id="b"+uid++,a=w/2,t=a*1.06,T=y-h,body=`M${x-t} ${T}L${x+t} ${T}L${x+a*.95} ${y-8}Q${x+a*.94} ${y} ${x+a*.86} ${y}L${x-a*.86} ${y}Q${x-a*.94} ${y} ${x-a*.95} ${y-8}Z`;
 const hd=(dy,dx,c)=>{const p=`M${x-a*.5+dx} ${T+22}C${x-a*.52+dx} ${T-h*.72+dy} ${x+a*.52+dx} ${T-h*.72+dy} ${x+a*.5+dx} ${T+22}`;return `<path d="${p}" fill="none" stroke="${INK}" stroke-width="17" stroke-linecap="round"/><path d="${p}" fill="none" stroke="${c}" stroke-width="10.5" stroke-linecap="round"/>`};
 let fill="";const n=kind==="check"?9:9,cw=t*2/n;
 if(kind==="check"){const r=Math.round(h/cw);for(let j=0;j<=r;j++)for(let i=0;i<n;i++)fill+=`<rect x="${x-t+i*cw}" y="${T+j*cw}" width="${cw+.4}" height="${cw+.4}" fill="${(i+j)%2?"#12304f":"#fbf1da"}"/>`;for(let i=1;i<n;i++)fill+=`<path d="M${x-t+i*cw} ${T}V${y}" stroke="${INK}" stroke-width="1.3" opacity=".55"/>`;for(let j=1;j<=r;j++)fill+=`<path d="M${x-t} ${T+j*cw}H${x+t}" stroke="${INK}" stroke-width="1.3" opacity=".55"/>`;}
 else for(let i=0;i<n;i++)fill+=`<rect x="${x-t+i*cw}" y="${T}" width="${cw+.4}" height="${h}" fill="${i%2?"#fbf1da":"#12304f"}"/>`;
 const gold="#e2a93b",pw=w*.6,ph=pw*.66,py=T+h*.56;
 return hd(-10,9,"#b97f24")+`<clipPath id="${id}"><path d="${body}"/></clipPath><g clip-path="url(#${id})"><rect x="${x-t}" y="${T}" width="${2*t}" height="${h}" fill="#fbf1da"/>${fill}<path d="M${x+a*.72} ${T}L${x+t+4} ${T}V${y}H${x+a*.66}Z" fill="#2c140a" opacity=".16"/><rect x="${x-t}" y="${y-15}" width="${2*t}" height="16" fill="${gold}"/></g><path d="${body}" fill="none" stroke="${INK}" stroke-width="4.4" stroke-linejoin="round"/><rect x="${x-t-5}" y="${T-8}" width="${2*t+10}" height="21" rx="9" fill="${gold}" stroke="${INK}" stroke-width="4"/><path d="M${x-t+6} ${T-2}H${x+t-10}" stroke="#ffdf93" stroke-width="3" stroke-linecap="round"/>`+hd(0,0,gold)+[-.5,.5].map(k=>`<rect x="${x+a*k-9}" y="${T+12}" width="18" height="24" rx="4" fill="${gold}" stroke="${INK}" stroke-width="3"/>`).join("")+`<rect x="${x-pw/2}" y="${py-ph/2}" width="${pw}" height="${ph}" rx="6" fill="#fffaf0" stroke="${INK}" stroke-width="3.4"/><rect x="${x-pw/2+4.5}" y="${py-ph/2+4.5}" width="${pw-9}" height="${ph-9}" rx="4" fill="none" stroke="${gold}" stroke-width="1.8"/>${el(x,py-ph*.1,pw*.66)}${word(x,py+ph*.2,pw*.6,"#12304f")}`;}
const st = (d, f, w = 4) => `<path d="${d}" fill="${f}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
const inside = (pol, x, y) => { let c = false; for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) { const [a, b] = pol[i], [p, q] = pol[j]; if (b > y !== q > y && x < ((p - a) * (y - b)) / (q - b) + a) c = !c; } return c; };

// ══ เรือ ══
const V = 1300, SW = 1272, SH = 1695, VH = (V * SH) / SW, F = SW / V;
const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}" viewBox="0 0 ${V} ${VH}">${body}</svg>`);
const raw = await sharp(orig("boats.webp")).ensureAlpha().raw().toBuffer();
const each = (pol, fn) => { const X = pol.map((p) => p[0] * F), Y = pol.map((p) => p[1] * F); for (let y = Math.max(0, Math.floor(Math.min(...Y))); y <= Math.min(SH - 1, Math.max(...Y)); y++) for (let x = Math.max(0, Math.floor(Math.min(...X))); x <= Math.min(SW - 1, Math.max(...X)); x++) if (inside(pol, (x + 0.5) / F, (y + 0.5) / F)) fn(x, y, (y * SW + x) * 4); };
const clear = (pol) => each(pol, (x, y, o) => { raw[o + 3] = 0; });
clear([[470,590],[960,590],[960,856],[800,880],[520,890],[440,886],[455,840],[470,800]]);
// เรือส้ม: ล้างของเหนือกราบเรือ + ไม้พายเดิม (วาดใหม่ทั้งชุด)
clear([[95,180],[630,180],[660,250],[676,262],[930,262],[930,425],[850,425],[790,385],[790,314],[700,337],[562,348],[420,354],[292,345],[180,328],[96,303]]);
clear([[570,100],[636,100],[662,163],[674,205],[676,262],[630,262],[600,200]]);
// เรือกระเป๋า: แขนเดิม
clear([[345,652],[372,640],[470,740],[470,882],[446,882],[400,850],[362,772],[354,762],[358,730],[367,700],[362,668]]);
// เรือใหญ่: แขน ไม้พายเดิม และขอบขาวใต้ท้องเรือ
clear([[456,1338],[500,1310],[535,1180],[575,1180],[562,1262],[552,1300],[530,1336],[556,1338],[500,1366],[436,1398],[432,1384],[446,1366]]);
clear([[262,1600],[340,1606],[430,1606],[540,1590],[660,1554],[800,1520],[890,1482],[985,1424],[1010,1440],[900,1560],[560,1720],[300,1720]]);
const png = (b) => sharp(b, { raw: { width: SW, height: SH, channels: 4 } }).png().toBuffer();
const clean = await png(raw), blank = () => sharp({ create: { width: SW, height: SH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } });
const fruit = (x, y, w, h, c, top) => { const b = y - h * 0.46, g = [], n = 5; for (let i = 1; i < n; i++) g.push(`M${x + (w * i) / n} ${b}L${x + w * 0.06 + (w * 0.88 * i) / n} ${y}`); const a = `M${x + w * 0.24} ${b}C${x + w * 0.2} ${y - h * 1.75} ${x + w * 0.8} ${y - h * 1.75} ${x + w * 0.76} ${b}`, ball = (k, up, r) => `<circle cx="${x + w * k}" cy="${b - h * up}" r="${w * r}" fill="${c}" stroke="${INK}" stroke-width="4"/><path d="M${x + w * (k - r * 0.5)} ${b - h * up - w * r * 0.45}q${w * r * 0.3} -${w * r * 0.22} ${w * r * 0.6} -${w * r * 0.1}" fill="none" stroke="${top}" stroke-width="4" stroke-linecap="round"/>`;
  return ball(0.36, 0.3, 0.15) + ball(0.64, 0.3, 0.15) + ball(0.5, 0.42, 0.15) + ball(0.17, 0.08, 0.15) + ball(0.83, 0.08, 0.15) + ball(0.5, 0.1, 0.17) + `<path d="${a}" fill="none" stroke="${INK}" stroke-width="12"/><path d="${a}" fill="none" stroke="#a9672a" stroke-width="6"/>` + st(`M${x} ${b}H${x + w}L${x + w * 0.94} ${y}H${x + w * 0.06}Z`, "#b9793a") + `<path d="${g.join("")}M${x + w * 0.03} ${(b + y) / 2}H${x + w * 0.97}" fill="none" stroke="#6b3d18" stroke-width="3.4"/>` + st(`M${x - 4} ${b - 6}H${x + w + 4}V${b + 6}H${x - 4}Z`, "#cf8f4a"); };
const daisy = (x, y) => `<circle cx="${x}" cy="${y}" r="6.5" fill="#fdf3dc"/><circle cx="${x}" cy="${y}" r="2.4" fill="#e2a93b"/>`;
const under = st("M128 330Q118 250 160 236Q152 222 168 214Q184 206 196 220Q212 214 214 230Q212 236 206 238Q244 256 234 350Z", "#b4483a") + `<path d="M160 236Q182 248 206 238M182 246Q176 280 182 330M160 240Q140 270 146 320M204 242Q220 270 214 336" fill="none" stroke="#6d2318" stroke-width="3"/>`
  + fruit(272, 356, 130, 106, "#fbbd1c", "#ffe58a") + fruit(418, 360, 138, 112, "#ee8422", "#ffbe72")
  + st("M668 250Q604 276 568 356L790 350Q786 294 752 250Z", "#0d2b50") + [622, 660, 698, 736].map((x, i) => daisy(x, 316 - i * 3)).join("") + bag(822, 900, 166, 150, "stripe") + bag(612, 908, 192, 176, "check");
const over = `<path d="M96 303Q180 332 292 345Q420 354 562 347Q700 337 804 306" fill="none" stroke="${INK}" stroke-width="4.5"/><path d="M768 319L802 306Q850 300 893 284Q890 312 850 344Q815 370 768 384Z" fill="#d08b42"/><path d="M757 387Q816 370 850 344Q890 312 893 284Q850 300 800 307" fill="none" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><path d="M764 349Q800 342 838 326M764 372Q790 366 818 352" fill="none" stroke="#4a2410" stroke-width="4" stroke-linecap="round"/>`
  // ตัวคนเรือส้ม: ลบเงาไม้พายบนเสื้อและหน้า
  + `<path d="M671 172L690 178L735 214L748 238L744 252Q706 258 679 252Q682 220 672 196Z" fill="#f0ebdf"/><path d="M666 163Q680 210 677 256" fill="none" stroke="${INK}" stroke-width="5"/><path d="M696 158V214" stroke="${INK}" stroke-width="3.6"/><path d="M672 98L686 96V138L675 139Z" fill="#c0854f"/><path d="M671 100V142" stroke="${INK}" stroke-width="4.6"/><path d="M674 101h10" stroke="${INK}" stroke-width="3.4"/><circle cx="681" cy="107" r="3" fill="${INK}"/><path d="M758 204Q736 204 716 212L712 230Q734 236 752 230" fill="#f0ebdf" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`
  + `<path d="M340 655Q328 676 340 700L356 734Q360 720 366 700Q368 676 348 655Z" fill="#fff1d0"/><path d="M343 650Q371 668 366 700Q354 728 354 764" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`
  + st("M352 768Q366 790 392 830Q412 860 444 885L352 884L330 800Z", "#0a2b50") + `<path d="M330 768L350 770L372 806L420 879L330 868Z" fill="#0a2b50"/>` + daisy(362, 838) + `<path d="M340 878Q640 903 800 882Q900 871 962 855" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>`
  // เรือใหญ่: ขอบเรือ เข่า และท้องเรือตรงที่ไม้พายเดิมพาด
  + `<path d="M440 1412L517 1374V1452L505 1464Q490 1441 470 1440H452Z" fill="#8f5c3c"/>` + st("M434 1398L556 1340L560 1354L440 1413Z", "#dcb27c", 4)
  + `<path d="M430 1444H480L506 1464V1492L476 1518L430 1522Z" fill="#263d55"/><path d="M424 1441H478Q508 1450 506 1478Q500 1508 466 1516" fill="none" stroke="${INK}" stroke-width="4.4"/><path d="M428 1526Q480 1522 520 1513V1530Q480 1539 428 1543Z" fill="#dcb070"/><path d="M428 1525Q480 1522 530 1510M428 1543Q490 1539 545 1527" fill="none" stroke="${INK}" stroke-width="4.4"/>`
  + `<defs><linearGradient id="hull" gradientUnits="userSpaceOnUse" x1="425" x2="560" y1="0" y2="0"><stop stop-color="#905933"/><stop offset="1" stop-color="#a56c3f"/></linearGradient></defs><path d="M428 1546Q490 1542 530 1532V1556Q490 1566 428 1569Z" fill="url(#hull)"/><path d="M262 1572Q440 1578 600 1541Q760 1502 960 1413L990 1422Q890 1486 800 1522Q660 1556 540 1592Q400 1630 262 1604Z" fill="url(#hull)"/><path d="M990 1422Q890 1486 800 1522Q660 1556 540 1592Q400 1630 262 1606" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M262 1571Q440 1577 600 1541Q760 1502 960 1412" fill="none" stroke="#4a2410" stroke-width="4.4"/><path d="M341 1240L362 1238V1258L344 1259Z" fill="#2a1712"/><path d="M452 1345Q446 1364 433 1383" fill="none" stroke="${INK}" stroke-width="4.6" stroke-linecap="round"/>`;
const full = await blank().composite([{ input: svg(under) }, { input: clean }, { input: svg(over) }]).raw().toBuffer();
// คนพาย: ท่อนบนโยกรอบสะโพก · ไม้พายหมุนรอบมือล่าง · แขนยืดหาไม้พาย (S = ไหล่ H = มือ)
const paddle = (x1, y1, x2, y2, w) => { const d = Math.hypot(x2 - x1, y2 - y1); return `<g transform="translate(${x1} ${y1}) rotate(${(Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI})"><rect x="-6" y="-5" width="${d * 0.76}" height="10" rx="5" fill="#b9773a" stroke="${INK}" stroke-width="3.8"/><path d="M${d * 0.72} -6Q${d * 0.8} -${w} ${d * 0.95} -${w * 0.9}Q${d} -${w * 0.5} ${d} 0Q${d} ${w * 0.5} ${d * 0.95} ${w * 0.9}Q${d * 0.8} ${w} ${d * 0.72} 6Z" fill="#cf8a45" stroke="${INK}" stroke-width="3.8"/><path d="M${d * 0.78} 0H${d * 0.94}" stroke="#8a5225" stroke-width="2.4" stroke-linecap="round"/></g>`; };
const fist = (x, y, c, r = 12) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${INK}" stroke-width="3.6"/><path d="M${x - r * 0.4} ${y - r * 0.3}h${r * 0.9}M${x - r * 0.4} ${y + r * 0.25}h${r * 0.9}" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`;
const limb = (S, H, bend, w, c) => { const m = [(S[0] + H[0]) / 2 + bend[0], (S[1] + H[1]) / 2 + bend[1]], p = `M${S}Q${m} ${H}`; return `<path d="${p}" fill="none" stroke="${INK}" stroke-width="${w + 7}" stroke-linecap="round"/><path d="${p}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`; };
const R = [
  { hip: [708, 262], cut: 262, torso: [[640,45],[762,45],[774,200],[756,238],[752,262],[670,262],[672,202],[662,166],[666,140],[666,122],[640,98]], pivot: [706, 224], paddle: paddle(584, 116, 910, 414, 21) + fist(706, 224, "#c0854f"), top: [610, 140], arms: [{ S: [674, 184], H: [610, 140], art: limb([674, 184], [624, 160], [2, 14], 20, "#f0ebdf") + fist(610, 142, "#c0854f") }], hat: [697, 46], wave: -118, tip: [900, 405] },
  { hip: [308, 770], cut: 770, torso: [[225,505],[410,505],[410,590],[366,606],[348,646],[372,664],[371,702],[360,732],[357,770],[250,770],[252,690],[268,650],[290,640],[280,606],[225,600]], pivot: [405, 850], paddle: paddle(453, 735, 326, 1040, 17) + fist(405, 850, "#fff1d6", 11), top: [431, 788], arms: [{ S: [362, 792], H: [405, 850], low: 1, art: limb([362, 792], [398, 842], [-3, 6], 14, "#fff1d6") }, { S: [345, 672], H: [431, 788], art: limb([345, 672], [424, 780], [16, -10], 25, "#fff1d6") + fist(431, 788, "#fff1d6", 13) }], hat: [318, 512], wave: -62, tip: [330, 1025] },
  { hip: [330, 1418], cut: 1418, torso: [[270,1120],[475,1120],[475,1200],[430,1238],[424,1285],[460,1342],[436,1388],[404,1374],[398,1400],[398,1418],[262,1418],[260,1330],[300,1262],[270,1244]], pivot: [474, 1476], paddle: paddle(557, 1186, 410, 1702, 27), top: [529, 1284], arms: [{ S: [446, 1366], H: [529, 1284], art: limb([446, 1366], [520, 1294], [10, 12], 25, "#e6a873") + fist(529, 1284, "#e6a873", 14) }], hat: [375, 1128], wave: -72, tip: [416, 1680] },
];
const sprites = [], wave = Buffer.from(full);
/** เศษเล็ก ๆ ที่เหลือลอยอยู่หลังตัดคนออก */
const dust = (d) => { const lab = new Uint8Array(SW * SH); for (let s = 0; s < SW * SH; s++) if (d[s * 4 + 3] && !lab[s]) { const k = [s], all = []; lab[s] = 1; while (k.length) { const i = k.pop(); all.push(i); for (const j of [i - 1, i + 1, i - SW, i + SW]) if (j >= 0 && j < SW * SH && d[j * 4 + 3] && !lab[j]) { lab[j] = 1; k.push(j); } } if (all.length < 900) for (const i of all) d[i * 4 + 3] = 0; } };
const trim = async (buf, tag) => { let x0 = SW, y0 = SH, x1 = 0, y1 = 0; for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) if (buf[(y * SW + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const w = x1 - x0 + 1, h = y1 - y0 + 1; sprites.push({ tag, x: x0, y: y0, w, h, png: await sharp(buf, { raw: { width: SW, height: SH, channels: 4 } }).extract({ left: x0, top: y0, width: w, height: h }).png().toBuffer() }); return sprites.length - 1; };
const u = (p) => p.map((v) => Math.round(((v * F) / 3) * 10) / 10), art = (s) => blank().composite([{ input: svg(s) }]).raw().toBuffer(), rows = [];
for (const r of R) {
  const t = Buffer.alloc(raw.length);
  each(r.torso, (x, y, o) => { full.copy(t, o, o, o + 4); if (y / F < r.cut - 9) wave[o + 3] = 0; });
  dust(t);
  rows.push({ hip: u(r.hip), torso: await trim(t), pivot: u(r.pivot), top: u(r.top), tip: u(r.tip), hat: u(r.hat), wave: r.wave, paddle: await trim(await art(r.paddle)), arms: await Promise.all(r.arms.map(async (a) => ({ S: u(a.S), H: u(a.H), low: a.low, art: a.art }))) });
}
for (const r of rows) for (const a of r.arms) { a.i = await trim(await art(a.art)); delete a.art; }
dust(wave);
// แผ่นครบ (แบบเดิม/ภาพนิ่ง)
const whole = await sharp(await png(full)).composite([{ input: svg(R.map((r) => r.arms.filter((a) => a.low).map((a) => a.art).join("") + r.paddle + r.arms.filter((a) => !a.low).map((a) => a.art).join("")).join("")) }]).png().toBuffer();
const boats = await sharp(whole).webp({ quality: 90, alphaQuality: 95 }).toBuffer();
let X = 2, Y = SH + 2, rh = 0; for (const s of sprites) { if (X + s.w + 2 > SW) { X = 2; Y += rh + 3; rh = 0; } s.u = X; s.v = Y; X += s.w + 3; rh = Math.max(rh, s.h); }
const TH = Math.ceil((Y + rh + 2) / 4) * 4;
const waveOut = await sharp({ create: { width: SW, height: TH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: await png(wave), left: 0, top: 0 }, ...sprites.map((s) => ({ input: s.png, left: s.u, top: s.v }))]).webp({ quality: 90, alphaQuality: 95 }).toBuffer();
const rowers = JSON.stringify({ size: [SW, TH], sprites: sprites.map((s) => [s.x, s.y, s.u, s.v, s.w, s.h]), rowers: rows });

// ══ ช้างในน้ำ ══
const ew = 1300, eh = 1100, hd = orig("plate-hd.webp"), eb = await sharp(hd).extract({ left: 1680, top: 1680, width: 780, height: 660 }).resize(ew, eh, { kernel: "lanczos3" }).ensureAlpha().raw().toBuffer();
const pol = [[60,770],[150,560],[150,380],[230,280],[330,200],[480,175],[640,185],[760,195],[850,160],[940,172],[972,215],[992,280],[1050,380],[1062,500],[1056,520],[1170,540],[1140,625],[1052,628],[960,610],[935,590],[900,560],[830,530],[820,680],[60,780]];
const N = ew * eh, gone = new Uint8Array(N), q = [], tan = (i) => { const r = eb[i * 4], g = eb[i * 4 + 1], b = eb[i * 4 + 2]; return (r - b > 62 && r > 172) || (r + g + b > 640 && r - b > 70); };
for (let i = 0; i < N; i++) if (!inside(pol, i % ew, (i / ew) | 0)) { gone[i] = 1; q.push(i); }
while (q.length) { const i = q.pop(); for (const j of [i - 1, i + 1, i - ew, i + ew]) if (j >= 0 && j < N && !gone[j] && tan(j)) { gone[j] = 1; q.push(j); } }
const line = (x) => 650 + Math.sin(x / 70) * 5;
for (let i = 0; i < N; i++) eb[i * 4 + 3] = gone[i] || (i / ew | 0) > line(i % ew) ? 0 : 255;
// ตัดเศษเล็กที่หลุดจากตัว
{ const lab = new Int32Array(N); let bn = 0, best = 0, n = 0; for (let s = 0; s < N; s++) if (eb[s * 4 + 3] && !lab[s]) { n++; let c = 0; const k = [s]; lab[s] = n; while (k.length) { const i = k.pop(); c++; for (const j of [i - 1, i + 1, i - ew, i + ew]) if (j >= 0 && j < N && eb[j * 4 + 3] && !lab[j]) { lab[j] = n; k.push(j); } } if (c > best) { best = c; bn = n; } } for (let i = 0; i < N; i++) if (lab[i] !== bn) eb[i * 4 + 3] = 0; }
const body = await sharp(eb, { raw: { width: ew, height: eh, channels: 4 } }).blur(0.6).png().toBuffer();
const gold = "#e2a93b", esvg = (s) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${ew}" height="${eh}">${s}</svg>`);
const howdah=`<g>${st("M352 196Q480 172 612 188L606 150Q480 134 360 158Z","#8d2f27",5)}${st("M345 160Q480 128 622 150L632 122Q480 100 336 134Z","#e2a93b",5)}${[356,420,484,548,610].map((x,i)=>`<path d="M${x} ${138-(i==2?14:i%2?10:4)}V62" stroke="${INK}" stroke-width="12"/><path d="M${x} ${138-(i==2?14:i%2?10:4)}V62" stroke="#e2a93b" stroke-width="6"/>`).join("")}${st("M340 74Q484 40 628 70L624 52Q484 22 344 56Z","#e2a93b",5)}</g>`;
const cloth=big=>{const d=big?"M318 214Q470 178 640 196Q640 400 622 590L276 590Q286 380 318 214Z":"M348 212Q480 185 625 195Q606 340 610 508L310 508Q320 340 348 212Z",i=big?"M336 232Q470 198 620 213Q620 400 604 570L296 570Q304 390 336 232Z":"M364 232Q480 205 604 214Q590 340 592 490L328 490Q336 350 364 232Z";const cx=big?462:466,cy=big?370:335,w=big?250:196;
 return st(d,"#e2a93b",6)+`<path d="${i}" fill="#12304f"/>`+Array.from({length:big?22:19},(_,k)=>`<path d="M${(big?284:318)+k*(big?15.6:15.6)} ${big?592:510}v26" stroke="#e2a93b" stroke-width="8" stroke-linecap="round"/><path d="M${(big?284:318)+k*15.6} ${big?592:510}v26" stroke="${INK}" stroke-width="1.6"/>`).join("")+`<g transform="translate(${cx-w/2} ${cy-w*.36}) scale(${w/555})"><path d="${E.slice(0,E.indexOf("z")+1)}" fill="#fdf0cf" stroke="#fdf0cf" stroke-width="16"/><path d="${E}" fill="#12304f" fill-rule="evenodd"/></g>${word(cx,cy+w*.3,w*1.05,"#f3cf7a")}`};
const crown=st("M768 205Q790 160 860 158Q950 160 978 262Q880 262 768 205Z","#12304f",5)+`<path d="M766 208Q880 266 980 264" fill="none" stroke="${INK}" stroke-width="16"/><path d="M766 208Q880 266 980 264" fill="none" stroke="#e2a93b" stroke-width="9"/>`+[800,840,880,920,958].map((x,i)=>`<path d="M${x} ${[232,246,257,265,270][i]}v20" stroke="#e2a93b" stroke-width="7" stroke-linecap="round"/>`).join("")+`<circle cx="868" cy="206" r="13" fill="#e2a93b" stroke="${INK}" stroke-width="4"/>`;
// งวงชูขึ้นพ่นน้ำ (วาดใหม่ — งวงเดิมห้อยลงใต้ผิวน้ำ)
const TR = "M968 470Q1000 640 1100 610Q1190 575 1172 452Q1166 400 1188 372L1148 350Q1112 392 1118 458Q1124 540 1082 540Q1062 536 1056 440Z";
const trunk = `<path d="${TR}" fill="#ae9677"/><path d="M1052 440Q1062 536 1082 540Q1124 540 1118 458Q1112 392 1148 350L1188 372Q1166 400 1172 452Q1190 575 1100 610Q1030 628 990 590" fill="none" stroke="${INK}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/><path d="M1052 596l14 -26M1092 598l0 -28M1132 580l-14 -22M1156 540l-24 -10M1166 494l-28 0M1162 446l-28 4" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`;
const ell = (await sharp(body).toBuffer());
const beast = await sharp({ create: { width: ew, height: eh, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: ell }, { input: esvg(cloth(1) + howdah + crown + `<path d="M118 652Q300 640 470 658T836 652" fill="none" stroke="#8fb9d6" stroke-width="10" stroke-linecap="round"/><path d="M96 676Q300 662 500 682T860 674" fill="none" stroke="#d5e6f0" stroke-width="5" stroke-linecap="round"/><path d="M200 700Q420 690 700 704" fill="none" stroke="#5f93b8" stroke-width="5" stroke-linecap="round"/>` + trunk + `<path d="M930 516Q1000 590 1132 588Q1150 606 1120 616Q990 634 920 560Z" fill="#fffaf0" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>`) }]).png().toBuffer();
// ช้างอยู่แทนเรือผลไม้ด้านขวา (เจ้าของสั่ง 2026-12-24 ให้เห็นตั้งแต่ป้ายเปิด) · ตรงควายตัวล่างเดิมเติมเป็นน้ำ เรือผลไม้ย้ายไปจอดแถวนั้น · ย้ายช้าง = แก้ BEAST ใน mural-parts.mjs และ RIVER/TRUNK/SPRAY_LAND ใน mural-motion.ts ให้ตรงกัน
const EX = 795, EY = 1118, EW = 275;
// ══ ภาพใหญ่ + แผ่นน้ำ ══
const HOLE = [[592,1806],[640,1806],[650,1820],[708,1816],[800,1822],[832,1850],[836,1888],[806,1902],[690,1910],[650,1898],[592,1896]];
const blue = (r, g, b) => b > r + 18 && b >= g - 2;
let shift = null;
async function plate(file, k) {
  const W = 1125 * k, H = 2000 * k, d = await sharp(file, { limitInputPixels: false }).removeAlpha().raw().toBuffer(), at = (x, y) => (y * W + x) * 3;
  const x0 = 586 * k, y0 = 1800 * k, x1 = 842 * k, y1 = 1916 * k, hole = [], ring = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { if (inside(HOLE, x / k, y / k)) hole.push([x, y]); else if (k === 2 && (x + y * 3) % 11 === 0 && blue(d[at(x, y)], d[at(x, y) + 1], d[at(x, y) + 2])) ring.push([x, y]); }
  if (!shift) { let best = 1e9; const t = (dx, dy) => { let e = 0; for (const [x, y] of ring) { const a = at(x, y), b = at(x + dx, y + dy); e += Math.min(160, Math.abs(d[a] - d[b]) + Math.abs(d[a + 1] - d[b + 1]) + Math.abs(d[a + 2] - d[b + 2])); if (e >= best) return; } for (let i = 0; i < hole.length; i += 97) { const b = at(hole[i][0] + dx, hole[i][1] + dy); if (!blue(d[b], d[b + 1], d[b + 2])) return; } best = e; shift = [dx, dy]; }; for (let dy = -640; dy <= -200; dy += 2) for (let dx = -760; dx <= 160; dx += 2) t(dx, dy); console.log("ลายน้ำ", shift, (best / ring.length).toFixed(1)); }
  const [dx, dy] = shift.map((v) => (v * k) / 2), copy = Buffer.from(d); for (const [x, y] of hole) copy.copy(d, at(x, y), at(x + dx, y + dy), at(x + dx, y + dy) + 3);
  const el = await sharp(beast).resize(Math.round(EW * k)).png().toBuffer();
  const buf = (x, y, z, s) => `<g transform="translate(${x} ${y}) scale(${z})">${s}</g>`;
  const fix = buf(550, 1690, 320 / 1300, st("M532 128Q532 104 506 80Q550 78 556 128Z", "#d9c6a3", 5) + `<path d="M524 98l22 -6M530 112l22 -4" stroke="${INK}" stroke-width="3"/><path d="M84 266Q200 292 380 326Q470 338 532 320" fill="none" stroke="#8fb9d6" stroke-width="9" stroke-linecap="round"/>`)
    + buf(320, 1200, 410 / 1300, `<path d="M852 442Q1000 458 1200 432" fill="none" stroke="#8fb9d6" stroke-width="7" stroke-linecap="round"/>`) + buf(560, 560, 0.2, crown);
  return { W, H, k, hole, dx, dy, buf: await sharp(d, { raw: { width: W, height: H, channels: 3 }, limitInputPixels: false }).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 1125 2000">${fix}</svg>`) }, { input: el, left: EX * k, top: EY * k }]).removeAlpha().raw().toBuffer() };
}
const p2 = await plate(orig("plate.webp"), 2), p3 = await plate(hd, 3), img = (p) => sharp(p.buf, { raw: { width: p.W, height: p.H, channels: 3 }, limitInputPixels: false });
const m = await sharp(orig("mask.webp")).removeAlpha().raw().toBuffer(), small = await sharp(await img(p2).png({ compressionLevel: 1 }).toBuffer()).resize(1125).png().toBuffer(), g = await sharp(small).greyscale().raw().toBuffer(), wide = await sharp(small).greyscale().blur(3.2).raw().toBuffer(), ea = await sharp(beast).resize(EW).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const wet = new Set(p2.hole.map(([x, y]) => (y >> 1) * 1125 + (x >> 1)));
for (const [ya, yb, xa, xb] of [[1768, 1925, 580, 880], [EY - 8, EY + 170, EX - 8, EX + EW + 8]]) for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { const i = y * 1125 + x, a = x >= EX && x < EX + EW && y >= EY && y - EY < ea.info.height ? ea.data[((y - EY) * EW + x - EX) * 4 + 3] : 0; if (a > 100) m[i * 3] = 0; else if (wet.has(i)) m[i * 3] = 255; const d = m[i * 3] > 128 ? g[i] - wide[i] : wide[i] - g[i]; m[i * 3 + 1] = Math.round(255 * (1 - Math.min(1, Math.max(0, (d - 4) / 26)))); }
const files = { "plate.webp": await img(p2).webp({ quality: 86, effort: 5 }).toBuffer(), "plate-hd.webp": await img(p3).webp({ quality: 82, effort: 5 }).toBuffer(), "mask.webp": await sharp(m, { raw: { width: 1125, height: 2000, channels: 3 } }).webp({ quality: 90, effort: 5 }).toBuffer(), "boats.webp": boats, "boats-wave.webp": waveOut };
for (const [f, b] of Object.entries(files)) { console.log(f, orig(f).length >> 10, "→", b.length >> 10, "KB"); writeFileSync(`${out}/${f}`, b); if (write) writeFileSync(DIR + f, b); }
if (write) writeFileSync("components/customer-gallery/mural-rowers.json", rowers);
await img(p3).extract({ left: 765 * 3, top: 1080 * 3, width: 350 * 3, height: 220 * 3 }).png().toFile(`${out}/check-elephant.png`);
await img(p3).extract({ left: 500 * 3, top: 1690 * 3, width: 400 * 3, height: 270 * 3 }).png().toFile(`${out}/check-water.png`);
await Promise.all([["check-boats.png", whole], ["check-wave.png", waveOut]].map(([f, b]) => sharp(b).flatten({ background: "#9ec3dc" }).png().toFile(`${out}/${f}`)));
