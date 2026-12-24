// ตัดชิ้นที่ขยับได้ (แขน หัว หู หาง ใบตอง ใบไม้) จากภาพฉากเปิด Good Goods + เติมพื้นหลังใต้ชิ้นนั้น — ไม่ใช้ AI
//   node scripts/mural-parts.mjs <โฟลเดอร์ตรวจงาน> [--write]
//   อ่าน plate.webp → เขียน parts.webp (แผ่นรวมชิ้น) · components/customer-gallery/mural-parts.json · เรือกับคนพายอยู่ใน scripts/mural-river.mjs
//   พิกัดทั้งหมด = ภาพ 1125×2000 (ไฟล์จริง 2 เท่า) · เปลี่ยน plate.webp ต้องตั้งพิกัดใหม่แล้วรันซ้ำ
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";
const [out, write] = process.argv.slice(2), DIR = "public/customer-gallery/good-goods/", W = 2250, H = 4000, K = 2;
mkdirSync(out, { recursive: true });
// id: [จุดหมุน, รูปหลายเหลี่ยม, แบบแยกพื้นหลัง, มุมสุดทาง (ไว้ตรวจภาพ), ขอบที่ติดตัว (ไม่ลบพื้น)]
/** ช้างในน้ำ: จุดบนช้างต้นฉบับ (กรอบ 560,560 กว้าง 260) → ตำแหน่งที่วางในภาพ (EX, EY, EW ของ mural-river.mjs) */
const BEAST = (x, y) => [795 + ((x - 560) * 275) / 260, 1118 + ((y - 560) * 275) / 260];
const P = {
  tail: [[597, 654], [[592,655],[588,675],[582,688],[573,695],[573,712],[584,709],[591,693],[598,676],[601,657]], "ground", 22, [8]],
  ear: [[714, 614], [[683,627],[689,641],[699,653],[708,657],[715.5,647],[718,635],[715,623],[709,617],[700,611],[692,614]], "all", 0, []],
  trunk: [[760, 684], [[749,683],[748.5,697],[751,713],[738,712],[738,727],[754,735],[768,729],[773,709],[773,685],[766,685]], "ground", -7, [8, 9]],
  blueArm: [[857, 754], [[853.5,752],[858,768],[862,787],[868,792],[872,785],[868,768],[860.5,750]], "ground", -100, [6]],
  weaveBoy: [[962, 825], [[958,827],[960,813],[966,811],[969,792],[983,789],[994,794],[993,813],[979,820],[972,830]], "all", -7, []],
  potA: [[1040, 770], [[1043.5,764],[1043,778],[1025,789],[1021,782],[1036,774]], "all", 9, []],
  potB: [[1081, 787], [[1085.5,784],[1084,792],[1062,802],[1055,797],[1074,790]], "all", 8, []],
  monk1: [[653, 967], [[648,944],[643.5,951],[644.5,964],[655,970.5],[663,969],[666,958],[663,947],[655,943.5]], "water", 9, [2, 3]],
  monk2: [[702, 944], [[699,923],[693.5,930],[694.5,944],[705,948.5],[713.5,946],[715,935],[712,924],[704,922]], "water", 9, [2, 3]],
  monk3: [[750, 926], [[745,906.5],[741,913.5],[742.5,924],[752,930],[760,929],[762.5,917],[760,908],[751,904]], "water", 9, [2, 3]],
  monk4: [[801, 912], [[798,891],[793.5,897],[794.5,909],[803,916],[811.5,915],[814.5,902],[812,891],[804,889.5]], "water", 9, [2, 3]],
  waiMan: [[868, 945], [[848.5,922],[851,934],[854.5,943],[862,949.5],[870,941],[874.5,930],[873,920],[864,915.5],[854,916.5]], "all", -7, []],
  waiWoman: [[934, 932], [[915.8,910],[918.5,922],[924.5,931],[930,934.8],[938,926],[945,918],[944,909],[935,903],[922,903.5]], "all", -6, []],
  sewA: [[262, 1014], [[257.5,1015.5],[265,1021],[277,1016.5],[292.5,1008],[293,999],[283,999],[275,1005],[265,1009]], "all", -8, []],
  sewB: [[323, 991], [[319,993],[329,996.5],[348,992],[353.5,986],[348,981.5],[338,982.7],[326.7,986]], "all", -8, []],
  teachArm: [[434, 991], [[438.5,986],[439.6,996.5],[418.6,996.5],[404.6,992],[411.5,987],[430,986.7]], "all", 12, []],
  nodB: [[342, 958], [[336,932],[331.5,942.4],[335,955.4],[345.5,964],[354.7,955.4],[358,941],[351.4,933],[343,930.8]], "wall", 5, [2, 3]],
  nodC: [[416, 958], [[398.7,939],[399,950.7],[411.5,964.6],[422,955.4],[425.5,940],[424,929.5],[414,926.8],[405.6,929.6]], "wall", -5, [2, 3]],
  nodA: [[279, 977], [[265.5,968],[271,978],[286.6,985.4],[294.6,973],[296,961],[286.6,952],[277,948.5],[269,952]], "wall", 5, [1, 2]],
  waveMan: [[145.5, 1130], [[141.5,1124],[140.5,1144],[148,1159],[156.5,1171],[161.5,1184],[170.5,1183],[170.5,1168],[161.5,1159.2],[154.5,1146.5],[148.6,1129]], "ground", -95, [0, 9]],
  talkMan: [[81.5, 1131], [[78.5,1125],[77.2,1144],[81,1159.7],[86.5,1172.6],[87,1185],[97,1185],[97,1170],[91,1159.2],[86.5,1146.5],[83.8,1130.4]], "ground", -40, [0, 9]],
  handMan: [[248, 1168], [[243.5,1165],[243.7,1174],[256.3,1184],[267,1194.5],[280,1195],[280.4,1189],[270.4,1182],[259,1174],[251.6,1165]], "ground", -35, [0, 8]],
  basket: [[298, 1185], [[284,1193],[289,1183.5],[307.7,1183.5],[311,1197],[319,1200],[317.7,1238],[302.6,1243],[282,1240.4],[277.6,1202.4]], "all", 6, [1]],
  liftArm: [[523, 1106], [[519.6,1101],[521,1112.5],[531,1110],[538.7,1102],[545.8,1095],[549,1092],[562.5,1089],[562.5,1081.6],[554.4,1074.8],[545,1076.7],[539,1081.4],[534.6,1089]], "all", -16, [0]],
  kidBasket: [[430.6, 1228], [[429,1224.4],[433,1234.3],[418.7,1243.7],[419,1249.6],[429,1254.5],[411.5,1289.5],[382,1282],[380,1248],[394,1242.5],[399,1229],[408,1227.6],[415,1234]], "all", 6, [0]],
  pierArm: [[814.5, 1613], [[817.7,1606],[819.5,1618],[805,1627],[794.7,1639.9],[792.4,1645],[783,1644.4],[784,1637.9],[795,1623],[804,1610.4]], "water", 90, [0]],
  kidArm: [[929, 1876], [[925.5,1872],[928.6,1880],[945.6,1865],[956.5,1853.6],[955.9,1845],[951.4,1840.8],[943.6,1847.5],[944.7,1854.4],[936.7,1863]], "all", -16, [0]],
  stirA: [[295, 452], [[290,448],[298,459.2],[315,467.9],[320.6,474.6],[319,462.3],[308.4,456],[301.6,449]], "all", 8, [0, 6]],
  stirB: [[376, 450], [[379.5,446],[381,459.2],[368,474.6],[360.8,472],[363,463.5],[371.5,447]], "all", -8, [0, 5]],
  dogTail: [[234, 470], [[229.5,455],[231,453.5],[237.5,461],[237.5,471],[231,470.5],[233,464]], "ground", 22, [3]],
  pickA: [[563, 499], [[559.5,493],[560.5,503.5],[569.2,500.2],[574,488.6],[579.2,472.9],[580.5,463],[575,461],[569.4,466.6],[570.4,476],[566.4,485]], "all", 8, []],
  pickB: [[694, 478], [[697,472],[697,482.5],[678.7,475.2],[666.4,468.5],[665,461.5],[670.9,460],[680.5,467.4]], "all", 8, []],
  f1: [[1117, 1636], [[1057.5,1532],[1058,1542.5],[1062,1557.5],[1069,1563],[1075,1573],[1079.6,1585],[1086.5,1593],[1098,1609],[1116,1639],[1119,1628],[1109.6,1602],[1100,1567],[1085,1549],[1070,1537.5]], "leaf", 4, []],
  f2: [[1112, 1637], [[1036,1571],[1035.8,1580],[1044,1589.7],[1056,1591],[1062.5,1599],[1075.5,1608],[1086.5,1616],[1110.5,1639],[1113,1635],[1099.5,1609],[1082,1588.2],[1067.5,1576],[1048,1571]], "leaf", 4, []],
  f3: [[1113, 1646], [[1006,1605.6],[1019,1616],[1048,1620.6],[1063,1624.4],[1077,1630],[1085,1628],[1114,1648.5],[1110.2,1637],[1087,1615.2],[1067,1603],[1048,1598],[1028.6,1598]], "leaf", 4, []],
  f4: [[1113, 1652], [[1015.5,1664],[1028.6,1664],[1041.5,1659],[1058,1651],[1073,1649.5],[1086,1645.6],[1100,1641],[1114,1654],[1109.2,1643.2],[1096.5,1634],[1081.6,1628.7],[1062,1628.7],[1043,1634],[1022.7,1649]], "leaf", -4, []],
  g1: [[268, 686], [[214,639],[220,650],[220.7,655],[237.2,664.5],[249,674.4],[258,672.5],[268.6,685.3],[268,674],[257.7,659.5],[246.2,647],[234,640.4],[223,638]], "leaf", 4, []],
  g2: [[269, 676], [[236.7,626.7],[240,640],[246.5,649.2],[257,660.5],[268.6,675],[270.5,667],[265,651],[258,639.2],[248,630.7]], "leaf", 4, []],
  g3: [[271, 678], [[301.6,615.9],[295,617.6],[282.8,627.2],[272,641.6],[268,655.7],[268,663.7],[270.9,675],[279,672.5],[288,662],[296,649.5],[300,636]], "leaf", 4, []],
  g4: [[273, 690], [[346.7,663],[335,657],[321,654.7],[304.6,658],[291,667.2],[279.5,676.6],[273.4,690],[282,683],[296,684],[303.5,679.6],[317.7,674],[337.5,672.7]], "leaf", 4, []],
  g5: [[270, 697], [[201,693.4],[207,697],[220.6,694.5],[239,690],[249,686],[260.6,685],[271,699],[265,684],[254,676],[237.7,672.8],[223,676],[209.5,683.2]], "leaf", -4, []],
  // คนด้านบน (เจ้าของขอ 2026-12-24): คนเทกาแฟ · เด็กถือตะกร้า · คนสะพายเป้ · คนตักกระสอบ 2 คน
  pourArm: [[108, 428], [[95,426],[103,428.5],[113,426],[121.5,429.5],[114,441],[101,450.5],[94.5,450.5],[87,456],[72,458],[69.5,452],[74,445],[83,442],[91,433]], "all", 6, [0, 1, 2]],
  boyHead: [[175, 456], [[165.5,440],[168,436],[176,435.5],[182.5,440],[183.5,447],[181,453],[178,457.5],[171,456.5],[167,450]], "all", 6, [6]],
  packHead: [[242, 356], [[234.5,341],[239,337.5],[247,337.5],[251.5,343],[251.5,349],[247.5,355.5],[239,357.5],[235,351]], "all", 6, [5]],
  scoopArm: [[412, 347], [[413,343],[424,343],[427.5,346],[425,350.5],[414,351.5],[411,349]], "all", -16, []],
  scoopHead: [[405, 327], [[398.5,316],[403,311.5],[410,311.5],[414.5,318],[413.5,326],[409,330],[404,328.5],[399.5,325]], "all", 6, [5, 6]],
  holdArm: [[479, 333], [[460,345.5],[461.5,341],[473,332.5],[480,330.5],[481.5,335],[474,341.5],[464,347]], "all", 9, [3]],
  holdHead: [[472, 315], [[460.5,305],[466,300.5],[476.5,299.5],[476.5,312],[472,316.5],[467,318.5],[460.5,312]], "all", 6, [3, 4]],
  // ช้างในน้ำ (วาดโดย mural-river.mjs จากช้างตัวบน ย่อ 0.9615)
  ear2: [BEAST(714, 614), [[683,627],[689,641],[699,653],[708,657],[715.5,647],[718,635],[715,623],[709,617],[700,611],[692,614]].map((p) => BEAST(...p)), "all", 0, []],
  lotus: [[916, 1457], [[882,1424],[913,1424],[944,1424],[944,1447.5],[944,1471],[913,1471],[882,1471],[882,1447.5]], "flower", 0, []],
  lotus1: [[882.7, 1409], [[859,1379],[885.25,1379],[911.5,1379],[911.5,1400],[911.5,1421],[885.25,1421],[859,1421],[859,1400]], "flower", 0, []],
  lotus3: [[200, 1940], [[157,1896],[199.5,1896],[242,1896],[242,1927],[242,1958],[199.5,1958],[157,1958],[157,1927]], "flower", 0, []],
  lotus4: [[258, 1333], [[237.5,1301],[259.75,1301],[282,1301],[282,1320.5],[282,1340],[259.75,1340],[237.5,1340],[237.5,1320.5]], "ground", 0, []],
  bud1: [[45, 1853], [[29.5,1811],[45.25,1811],[61,1811],[61,1833.5],[61,1856],[45.25,1856],[29.5,1856],[29.5,1833.5]], "flower", 0, []],
  bud2: [[381, 1913], [[364,1882],[380,1882],[396,1882],[396,1899],[396,1916],[380,1916],[364,1916],[364,1899]], "flower", 0, []],
  bud3: [[1007, 1345], [[997,1318],[1007,1318],[1017,1318],[1017,1332.75],[1017,1347.5],[1007,1347.5],[997,1347.5],[997,1332.75]], "flower", 0, []],
  bud4: [[1062, 1329], [[1043,1301],[1059.5,1301],[1076,1301],[1076,1316.25],[1076,1331.5],[1059.5,1331.5],[1043,1331.5],[1043,1316.25]], "flower", 0, []],
  p1: [[1097, 487], [[1036,397.5],[1036.3,408],[1041,418],[1046.5,422],[1049,430],[1056,436],[1060,442],[1068,453],[1077,461],[1088,464],[1095,478],[1097.5,488],[1097,470],[1092.5,456],[1084,440],[1073.5,425],[1060,411],[1046,401]], "all", 3, []],
  p2: [[1096, 494], [[998,472.5],[1010,461],[1024,456],[1040,454.5],[1056,457],[1072,464],[1085,476],[1097,494],[1086,480.5],[1079,475],[1072,479.8],[1058,476.6],[1040,473.6]], "all", 3, []],
};
const raw = async (f) => sharp(f).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { data: src } = await raw(DIR + "plate.webp");
const lum = (d, i) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
const poly = async (pts, x, y, w, h, k, grow = 0) => (await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><polygon points="${pts.map(([a, b]) => `${a * k - x},${b * k - y}`).join(" ")}" fill="#fff" stroke="#fff" stroke-width="${grow}" stroke-linejoin="round"/></svg>`)).ensureAlpha().raw().toBuffer()).filter((_, i) => i % 4 === 3);
const isBlue = (r, g, b) => b > r + 18 && b >= g - 2;
const isGreen = (r, g, b) => g >= r - 16 && g > b + 14;
const sprites = [], patches = [], holes = [];
async function cut(id, [pivot, pts, kind, , joints], d = src, DW = W, DH = H, k = K) {
  const xs = pts.map((p) => p[0] * k), ys = pts.map((p) => p[1] * k), pad = 14;
  const x = Math.max(0, Math.floor(Math.min(...xs)) - pad), y = Math.max(0, Math.floor(Math.min(...ys)) - pad), w = Math.min(DW, Math.ceil(Math.max(...xs)) + pad) - x, h = Math.min(DH, Math.ceil(Math.max(...ys)) + pad) - y;
  const a = await poly(pts, x, y, w, h, k), at = (i) => ((y + (i / w | 0)) * DW + x + (i % w)) * 4;
  if (kind !== "all") {
    // ลบพื้นหลัง: ไหลเข้ามาจากขอบนอก หยุดที่เส้นหมึก · ไม่เริ่มจากขอบที่ติดตัว
    const near = new Uint8Array(w * h), q = [];
    pts.forEach((p, n) => { if (joints.includes(n)) return; const e = pts[(n + 1) % pts.length], L = Math.ceil(Math.hypot(e[0] - p[0], e[1] - p[1]) * k * 2); for (let s = 0; s <= L; s++) { const X = Math.round((p[0] + ((e[0] - p[0]) * s) / L) * k - x), Y = Math.round((p[1] + ((e[1] - p[1]) * s) / L) * k - y); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const i = (Y + dy) * w + X + dx; if (X + dx >= 0 && X + dx < w && Y + dy >= 0 && Y + dy < h && !near[i]) { near[i] = 1; q.push(i); } } } });
    const bgc = (i) => { const o = at(i), r = d[o], g = d[o + 1], b = d[o + 2]; if (d[o + 3] < 128) return true; if (kind === "leaf") return !isGreen(r, g, b) && !(r > 200 && b > 150) && lum(d, o) > 48 || isBlue(r, g, b); if (kind === "water" || kind === "flower") return isBlue(r, g, b) || (lum(d, o) > 80 && r < 200 && kind === "water" && isGreen(r, g, b)) || (kind === "flower" && isGreen(r, g, b) && r < 190); return lum(d, o) > 92 && r < 243; };
    const seen = new Uint8Array(w * h), st = q.filter(bgc); st.forEach((i) => (seen[i] = 1));
    while (st.length) { const i = st.pop(), X = i % w; for (const j of [X ? i - 1 : -1, X < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && bgc(j)) { seen[j] = 1; st.push(j); } }
    for (let i = 0; i < w * h; i++) if (seen[i]) a[i] = 0;
    // เก็บเฉพาะก้อนใหญ่สุด (เศษเส้นรอบ ๆ ทิ้ง)
    const lab = new Int32Array(w * h); let best = 0, bn = 0, n = 0;
    for (let i = 0; i < w * h; i++) if (a[i] > 60 && !lab[i]) { n++; let c = 0; const s = [i]; lab[i] = n; while (s.length) { const p = s.pop(), X = p % w; c++; for (const j of [X ? p - 1 : -1, X < w - 1 ? p + 1 : -1, p - w, p + w]) if (j >= 0 && j < w * h && a[j] > 60 && !lab[j]) { lab[j] = n; s.push(j); } } if (c > best) { best = c; bn = n; } }
    for (let i = 0; i < w * h; i++) if (a[i] > 60 && lab[i] !== bn) a[i] = 0;
  }
  const px = Buffer.alloc(w * h * 4); for (let i = 0; i < w * h; i++) { const o = at(i); px[i * 4] = d[o]; px[i * 4 + 1] = d[o + 1]; px[i * 4 + 2] = d[o + 2]; px[i * 4 + 3] = Math.round((a[i] * d[o + 3]) / 255); }
  return { id, x, y, w, h, px, pivot, a };
}
/** เติมพื้นใต้ชิ้น: ส่วนที่เป็นน้ำ คัดลอกลายคลื่นข้าง ๆ ที่ต่อกันสนิท · ส่วนอื่นเกลี่ยสีจากขอบ (flat = สีล้วน) */
const FLAT = { ear: [175, 150, 121], ear2: [175, 150, 121] };
/** ขอบลำตัวหลังแขนที่ยกสูง: ซ้ายของเส้น = ลำตัว · ขวา = พื้นหลัง (ไม่เกลี่ยสีข้ามกัน ไม่งั้นเป็นรอยเปื้อน) แล้วลากเส้นหมึกทับ */
const BODY = {
  waveMan: [[139.5, 1121], [143.5, 1126], [144, 1131], [142.6, 1141], [141.4, 1151], [142.4, 1157], [145, 1163]],
  talkMan: [[76.5, 1121.5], [79.6, 1126.5], [80.3, 1131], [79.2, 1142], [77.8, 1153], [79, 1161]],
  handMan: [[251, 1161], [244, 1165.5], [244.2, 1172], [246, 1181]],
  pierArm: [[818, 1604.5], [814.2, 1609], [812.6, 1616], [811.6, 1624], [811.4, 1632]], // คนนี้หันอีกทาง: ลำตัวอยู่ขวา
  blueArm: [[859, 751.5], [856.5, 752.5], [857.8, 760], [857, 766], [855.5, 772], [855.2, 780]],
};
function fill(s) {
  const line = BODY[s.id]?.map(([a, b]) => [a * K - s.x, b * K - s.y]), poly = line && [...line, ...[line.at(-1)[1], line[0][1]].map((b) => [s.id === "pierArm" ? 999 : -99, b])];
  const inBody = (X, Y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [p, q] = poly[j]; if (b > Y !== q > Y && X < ((p - a) * (Y - b)) / (q - b) + a) c = !c; } return c; };
  const side = Uint8Array.from({ length: s.w * s.h }, (_, i) => (line && inBody((i % s.w) + 0.5, (i / s.w | 0) + 0.5) ? 1 : 0));
  const land = s.kind === "ground" || ["liftArm", "kidArm", "basket", "kidBasket"].includes(s.id), g = land ? 5 : 3, { x, y, w, h } = s, N = w * h, hole = new Uint8Array(N), S = (X, Y) => (Y * W + X) * 4;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (s.a[j * w + i] > 0) for (let b = -g; b <= g; b++) for (let c = -g; c <= g; c++) if (b * b + c * c <= g * g && i + c >= 0 && i + c < w && j + b >= 0 && j + b < h) hole[(j + b) * w + i + c] = 1;
  if (s.id === "pierArm") for (let i = 0; i < N; i++) { const X = i % w, Y = i / w | 0; if (!side[i] && X > 40 && Y > 24 && Y < 56) hole[i] = 1; } // ช่องดำใต้รักแร้เดิม
  const px = Buffer.alloc(N * 4), f = new Float32Array(N * 3), wet = new Uint8Array(N), ok = new Uint8Array(N), inside = [], ring = [];
  for (let i = 0; i < N; i++) { const X = i % w, Y = i / w | 0, o = S(x + X, y + Y); if (hole[i]) { inside.push(i); continue; } const blue = isBlue(src[o], src[o + 1], src[o + 2]); if (lum(src, o) > (land ? 118 : 58) || (blue && !land)) { ok[i] = 1; wet[i] = blue ? 1 : 0; for (let z = 0; z < 3; z++) f[i * 3 + z] = src[o + z]; } if (blue && s.kind !== "ground" && s.kind !== "all") ring.push([X, Y]); }
  const nb = (i, all) => [i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w].filter((j) => j >= 0 && j < N && (all || side[j] === side[i]));
  // ไหลเข้าจากขอบ: สี + ป้ายว่าใต้ชิ้นตรงนี้เป็นน้ำไหม
  let todo = inside.slice(); while (todo.length) { const next = [], done = []; for (const i of todo) { const k = nb(i).filter((j) => ok[j]); if (!k.length) { next.push(i); continue; } done.push([i, [0, 1, 2].map((z) => k.reduce((q, j) => q + f[j * 3 + z], 0) / k.length), k.filter((j) => wet[j]).length * 2 >= k.length ? 1 : 0]); } if (!done.length) break; for (const [i, c, b] of done) { ok[i] = 1; wet[i] = b; f.set(c, i * 3); } todo = next; }
  const dry = inside.filter((i) => !wet[i]); for (let n = 0; n < 120; n++) for (const i of dry) { const k = nb(i).filter((j) => ok[j] && !wet[j]); if (k.length) for (let z = 0; z < 3; z++) f[i * 3 + z] = k.reduce((q, j) => q + f[j * 3 + z], 0) / k.length; }
  if (s.id === "pierArm") for (const i of inside) wet[i] = side[i] ? 0 : 1;
  for (const i of inside) for (let z = 0; z < 3; z++) px[i * 4 + z] = FLAT[s.id]?.[z] ?? f[i * 3 + z];
  if (FLAT[s.id]) wet.fill(0);
  const pool = inside.filter((i) => wet[i]); let err = 0;
  if (pool.length > 60 && ring.length > 80) {
    const smp = ring.filter((_, i) => i % Math.max(1, Math.floor(ring.length / 320)) === 0), chk = pool.filter((_, i) => i % 29 === 0).map((i) => [i % w, i / w | 0]);
    let best = 1e9, bo = [0, 0];
    const tryAt = (dx, dy) => { if ((Math.abs(dx) < 24 && Math.abs(dy) < 24) || x + dx < 0 || y + dy < 0 || x + w + dx > W || y + h + dy > H) return; let e = 0; for (let n = 0; n < smp.length && e < best; n++) { const [i, j] = smp[n], p = S(x + i, y + j), q = p + (dy * W + dx) * 4; e += Math.min(160, Math.abs(src[p] - src[q]) + Math.abs(src[p + 1] - src[q + 1]) + Math.abs(src[p + 2] - src[q + 2])); } if (e >= best) return; let bad = 0; for (const [i, j] of chk) { const u = i + dx, v = j + dy, q = S(x + u, y + v); if (!isBlue(src[q], src[q + 1], src[q + 2]) || (u >= 0 && v >= 0 && u < w && v < h && hole[v * w + u])) bad++; } if (bad <= chk.length * 0.03) { best = e; bo = [dx, dy]; } };
    for (let dy = -420; dy <= 420; dy += 2) for (let dx = -520; dx <= 520; dx += 2) tryAt(dx, dy);
    const [a, b] = bo; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) tryAt(a + dx, b + dy);
    err = best / smp.length; if (best < 1e9) for (const i of pool) { const q = S(x + (i % w) + bo[0], y + (i / w | 0) + bo[1]); for (let z = 0; z < 3; z++) px[i * 4 + z] = src[q + z]; }
  }
  if (line) for (const i of inside) { const X = (i % w) + 0.5, Y = (i / w | 0) + 0.5; let d = 99; for (let n = 1; n < line.length; n++) { const [a, b] = line[n - 1], [p, q] = line[n], t = Math.min(1, Math.max(0, ((X - a) * (p - a) + (Y - b) * (q - b)) / ((p - a) ** 2 + (q - b) ** 2))); d = Math.min(d, Math.hypot(X - a - t * (p - a), Y - b - t * (q - b))); } const k = Math.min(1, Math.max(0, 1.5 - d)); for (let z = 0; z < 3; z++) px[i * 4 + z] += ([58, 31, 20][z] - px[i * 4 + z]) * k; }
  for (const i of inside) px[i * 4 + 3] = nb(i, true).every((j) => hole[j]) ? 255 : 130; // ขอบนุ่ม 1 พิกเซล
  return { id: s.id, x, y, w, h, px, err, water: pool.length };
}
for (const [id, def] of Object.entries(P)) { const s = await cut(id, def); s.kind = def[2]; const f = fill(s); if (f.water) console.log(id, "น้ำ", f.water, f.err.toFixed(1)); sprites.push(s); patches.push(f); holes.push(s); }

// ── ใบไม้ทีละใบ: พื้นที่เขียวที่มีเส้นหมึกล้อมรอบ แยกตรงคอด (watershed ระยะจากเส้น) ──
const taken = new Uint8Array(W * H); for (const s of sprites) for (let i = 0; i < s.w * s.h; i++) if (s.a[i]) taken[(s.y + (i / s.w | 0)) * W + s.x + (i % s.w)] = 1;
const TREES = [[0, 560, 245, 830], [390, 715, 565, 900], [925, 1335, 1125, 1525], [380, 410, 740, 545]];
const NOT_LEAF = [[130, 690, 200, 714], [925, 1335, 1000, 1400], [925, 1395, 1018, 1442], [1068, 1335, 1125, 1360], [0, 1240, 95, 1330]];
const leaves = [];
for (const [ax, ay, bx, by] of TREES) {
  const x = ax * K, y = ay * K, w = (bx - ax) * K, h = (by - ay) * K, g = new Uint8Array(w * h), dist = new Float32Array(w * h).fill(1e6);
  for (let i = 0; i < w * h; i++) { const p = (y + (i / w | 0)) * W + x + (i % w), o = p * 4, r = src[o], G = src[o + 1], b = src[o + 2]; g[i] = !taken[p] && lum(src, o) > 72 && isGreen(r, G, b) && r < 215 ? 1 : 0; if (!g[i]) dist[i] = 0; }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const p = j * w + i; if (i) dist[p] = Math.min(dist[p], dist[p - 1] + 1); if (j) { dist[p] = Math.min(dist[p], dist[p - w] + 1, (i ? dist[p - w - 1] : 1e6) + 1.4, (i < w - 1 ? dist[p - w + 1] : 1e6) + 1.4); } }
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { const p = j * w + i; if (i < w - 1) dist[p] = Math.min(dist[p], dist[p + 1] + 1); if (j < h - 1) { dist[p] = Math.min(dist[p], dist[p + w] + 1, (i ? dist[p + w - 1] : 1e6) + 1.4, (i < w - 1 ? dist[p + w + 1] : 1e6) + 1.4); } }
  const order = []; for (let i = 0; i < w * h; i++) if (g[i]) order.push(i); order.sort((a, b) => dist[b] - dist[a]);
  const par = new Int32Array(w * h).fill(-1), peak = new Float32Array(w * h), find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  for (const p of order) { const i = p % w, roots = new Set(); for (const j of [i ? p - 1 : -1, i < w - 1 ? p + 1 : -1, p - w, p + w]) if (j >= 0 && j < w * h && par[j] >= 0) roots.add(find(j)); par[p] = p; peak[p] = dist[p]; let main = -1; for (const r of roots) if (main < 0 || peak[r] > peak[main]) main = r; if (main >= 0) { par[p] = main; for (const r of roots) if (r !== main && peak[r] - dist[p] < Math.max(1.2, peak[r] * 0.22)) par[r] = main; } }
  const cells = new Map(); for (const p of order) { const r = find(p); let c = cells.get(r); if (!c) cells.set(r, (c = [])); c.push(p); }
  for (const [r, c] of cells) {
    if (c.length < 90 || c.length > 1700) continue;
    // ขอบส่วนใหญ่ต้องเป็นเส้นหมึก/พื้นอื่น ไม่ใช่เนื้อใบติดกัน
    let edge = 0, ink = 0, sx = 0, sy = 0; for (const p of c) { sx += p % w; sy += p / w | 0; for (const j of [p - 1, p + 1, p - w, p + w]) if (j < 0 || j >= w * h || !g[j]) { edge++; ink++; } else if (find(j) !== r) edge++; }
    if (ink / edge < 0.74 || NOT_LEAF.some(([a, b, c2, d2]) => (x + sx / c.length) / K > a && (x + sx / c.length) / K < c2 && (y + sy / c.length) / K > b && (y + sy / c.length) / K < d2)) continue;
    const cx = sx / c.length, cy = sy / c.length; let xx = 0, xy = 0, yy = 0; for (const p of c) { const u = p % w - cx, v = (p / w | 0) - cy; xx += u * u; xy += u * v; yy += v * v; }
    const th = 0.5 * Math.atan2(2 * xy, xx - yy), la = Math.sqrt((xx * Math.cos(th) ** 2 + yy * Math.sin(th) ** 2 + 2 * xy * Math.sin(th) * Math.cos(th)) / c.length) * 2;
    leaves.push({ x, y, w, c, cx: x + cx, cy: y + cy, th, la, g });
  }
}
// โคนใบ = ปลายด้านที่ใกล้ใบอื่น ๆ มากกว่า (กลางช่อ)
for (const l of leaves) {
  const nb = leaves.map((m) => [Math.hypot(m.cx - l.cx, m.cy - l.cy), m]).sort((a, b) => a[0] - b[0]).slice(1, 9), mx = nb.reduce((s, [, m]) => s + m.cx, 0) / nb.length, my = nb.reduce((s, [, m]) => s + m.cy, 0) / nb.length;
  const s = Math.cos(l.th) * (mx - l.cx) + Math.sin(l.th) * (my - l.cy) > 0 ? 1 : -1; l.pivot = [(l.cx + Math.cos(l.th) * l.la * s) / K, (l.cy + Math.sin(l.th) * l.la * s) / K];
}
console.log("ใบไม้", leaves.length);
leaves.forEach((l, n) => {
  let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; for (const p of l.c) { const X = l.x + p % l.w, Y = l.y + (p / l.w | 0); x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
  x0 -= 4; y0 -= 4; x1 += 4; y1 += 4; const w = x1 - x0 + 1, h = y1 - y0 + 1, a = new Uint8Array(w * h);
  for (const p of l.c) { const X = l.x + p % l.w - x0, Y = l.y + (p / l.w | 0) - y0; for (let b = -3; b <= 3; b++) for (let c = -3; c <= 3; c++) { const q = b * b + c * c; if (q <= 9) { const i = (Y + b) * w + X + c, wx = x0 + X + c, wy = y0 + Y + b; if (wx < 0 || wx >= W || wy < 0 || wy >= H) continue; const o = (wy * W + wx) * 4; if (q === 0 || lum(src, o) < 72) a[i] = Math.max(a[i], q <= 4 ? 255 : 120); } } }
  const px = Buffer.alloc(w * h * 4), bk = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) { const wx = x0 + (i % w), wy = y0 + (i / w | 0); if (wx < 0 || wx >= W || wy < 0 || wy >= H) continue; const o = (wy * W + wx) * 4; px.set([src[o], src[o + 1], src[o + 2], a[i]], i * 4); bk.set([50, 57, 33, a[i]], i * 4); }
  sprites.push({ id: "leaf", x: x0, y: y0, w, h, px, a, pivot: l.pivot, len: l.la / K }); if (n >= 0) patches.push({ id: "leaf", x: x0, y: y0, w, h, px: bk });
});

// ── จัดลงแผ่นเดียว ──
const all = [...patches.map((p) => ({ ...p, k: "p" })), ...sprites.map((p) => ({ ...p, k: "s" }))].sort((a, b) => b.h - a.h);
const AW = 2048; let X = 1, Y = 1, row = 0; for (const p of all) { if (X + p.w + 1 > AW) { X = 1; Y += row + 2; row = 0; } p.u = X; p.v = Y; X += p.w + 2; row = Math.max(row, p.h); }
const AH = Math.ceil((Y + row + 1) / 4) * 4, atlas = Buffer.alloc(AW * AH * 4); for (const p of all) for (let j = 0; j < p.h; j++) p.px.copy(atlas, ((p.v + j) * AW + p.u) * 4, j * p.w * 4, (j + 1) * p.w * 4);
const webp = await sharp(atlas, { raw: { width: AW, height: AH, channels: 4 } }).webp({ quality: 88, alphaQuality: 92 }).toBuffer();
const r1 = (n) => Math.round(n * 10) / 10, names = [...new Set(all.map((p) => p.id))];
const row2 = (p) => [names.indexOf(p.id), r1(p.x / K), r1(p.y / K), p.u, p.v, p.w, p.h, ...(p.pivot ? p.pivot.map(r1) : [])];
// ── ต้นไม้ที่วาดเป็นพุ่มทึบ (ไม่มีใบให้ตัด): โรยใบจากต้นอื่นที่สีใกล้กันลงไป ให้มีใบพลิ้ว ──
const CANOPY = [[872, 60, 1125, 260, 70], [0, 60, 175, 165, 34], [935, 1470, 1050, 1525, 14]], extra = [];
{
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mean = (d, w, x, y, R) => { const c = [0, 0, 0]; let n = 0; for (let b = -R; b <= R; b += 2) for (let a = -R; a <= R; a += 2) { const o = ((y + b) * w + x + a) * 4; if (d[o] === undefined || !isGreen(d[o], d[o + 1], d[o + 2]) || lum(d, o) < 55 || d[o] > 190) return null; for (let z = 0; z < 3; z++) c[z] += d[o + z]; n++; } return c.map((v) => v / n); };
  const pool = all.filter((p) => p.k === "s" && p.id === "leaf" && p.w < 64 && p.h < 64 && p.w * p.h > 700).map((p) => { const c = [0, 0, 0]; let n = 0; for (let i = 0; i < p.w * p.h; i++) if (p.a[i] > 200 && lum(p.px, i * 4) > 72) { n++; for (let z = 0; z < 3; z++) c[z] += p.px[i * 4 + z]; } return { p, c: c.map((v) => v / n) }; });
  for (const [ax, ay, bx, by, want] of CANOPY) { const got = []; for (let tries = 0; tries < 6000 && got.length < want; tries++) { const x = Math.round((ax + rnd() * (bx - ax)) * K), y = Math.round((ay + rnd() * (by - ay)) * K); if (x < 12 || x > W - 12 || got.some(([a, b]) => Math.hypot(a - x, b - y) < 24)) continue; const m = mean(src, W, x, y, 8); if (!m) continue; got.push([x, y]); const near = pool.map((q) => [Math.hypot(...q.c.map((v, z) => v - m[z])), q.p]).sort((a, b) => a[0] - b[0]).slice(0, 12), { x: px, y: py, u, v, w, h, pivot } = near[Math.floor(rnd() * near.length)][1]; extra.push([names.indexOf("leaf"), r1(x / K - (pivot[0] - px / K)), r1(y / K - (pivot[1] - py / K)), u, v, w, h, r1(x / K), r1(y / K), Math.round((rnd() - 0.5) * 140)]); } }
  console.log("โรยใบเพิ่ม", extra.length);
}
const json = JSON.stringify({ size: [AW, AH], names, under: all.filter((p) => p.k === "p").map(row2), pieces: all.filter((p) => p.k === "s").sort((a, b) => (a.id === "leaf") - (b.id === "leaf")).map(row2), extra });
console.log("แผ่น", AW, AH, (webp.length / 1024).toFixed(0) + "KB", "json", (json.length / 1024).toFixed(0) + "KB");
writeFileSync(`${out}/parts.webp`, webp);
if (write) { writeFileSync(DIR + "parts.webp", webp); writeFileSync("components/customer-gallery/mural-parts.json", json); }

// ── ภาพตรวจ: เดิม | พื้นหลังล้วน | ชิ้นหมุนสุดทาง ──
const tiles = []; let ty = 0, tx = 0, th = 0;
for (const s of sprites.filter((q) => q.id !== "leaf")) {
  const def = P[s.id], m = 46, x = Math.max(0, s.x - m), y = Math.max(0, s.y - m), w = Math.min(W - x, s.w + m * 2), h = Math.min(H - y, s.h + m * 2), base = await sharp(src, { raw: { width: W, height: H, channels: 4 } }).extract({ left: x, top: y, width: w, height: h }).png().toBuffer();
  const p = patches.find((q) => q.id === s.id), pp = await sharp(p.px, { raw: { width: p.w, height: p.h, channels: 4 } }).png().toBuffer(), under = await sharp(base).composite([{ input: pp, left: s.x - x, top: s.y - y }]).png().toBuffer();
  const sp = (await sharp(s.px, { raw: { width: s.w, height: s.h, channels: 4 } }).png().toBuffer()).toString("base64"), svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}"><image x="${s.x - x}" y="${s.y - y}" width="${s.w}" height="${s.h}" xlink:href="data:image/png;base64,${sp}" transform="rotate(${def[3]} ${s.pivot[0] * K - x} ${s.pivot[1] * K - y})"/></svg>`;
  const turned = await sharp(under).composite([{ input: Buffer.from(svg) }]).png().toBuffer(), T = 230, one = await Promise.all([base, under, turned].map((b) => sharp(b).resize(T, T, { fit: "contain", background: "#fff" }).png().toBuffer()));
  const lb = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="90" height="18"><rect width="90" height="18" fill="#fff"/><text x="2" y="14" font-size="14">${s.id}</text></svg>`);
  tiles.push(...one.map((b, i) => ({ input: b, left: tx + i * T, top: ty })), { input: lb, left: tx, top: ty }); th = T; tx += T * 3 + 10; if (tx > 700) { tx = 0; ty += T + 6; }
}
const page = 6 * (230 + 6); for (let n = 0; n * page < ty + th; n++) await sharp({ create: { width: 1390, height: page, channels: 3, background: "#fff" } }).composite(tiles.filter((t) => t.top >= n * page && t.top < (n + 1) * page).map((t) => ({ ...t, top: t.top - n * page }))).png().toFile(`${out}/check${n}.png`);
// ใบไม้ทั้งต้นหมุนพร้อมกัน ±
const comps = []; for (const [i, s] of sprites.entries()) if (s.id === "leaf") { const p = patches[i]; comps.push({ input: await sharp(p.px, { raw: { width: p.w, height: p.h, channels: 4 } }).png().toBuffer(), left: s.x < 0 ? 0 : s.x, top: s.y }); }
const col = Buffer.from(src); for (const s of sprites) if (s.id === "leaf") { const c = [60 + (s.x * 67) % 190, 60 + (s.y * 131) % 190, 60 + (s.x * 197) % 190]; for (let i = 0; i < s.w * s.h; i++) if (s.a[i] > 200) { const X = s.x + i % s.w, Y = s.y + (i / s.w | 0); if (X >= 0 && X < W && Y < H) { const o = (Y * W + X) * 4; col[o] = c[0]; col[o + 1] = c[1]; col[o + 2] = c[2]; } } }
await sharp({ create: { width: 1500, height: 1200, channels: 3, background: "#fff" } }).composite(await Promise.all([[0, 0, 0], [2, 600, 0], [3, 0, 600]].map(async ([t, l, top]) => { const [a, b, c, d] = TREES[t]; return { input: await sharp(col, { raw: { width: W, height: H, channels: 4 } }).extract({ left: a * K, top: b * K, width: (c - a) * K, height: (d - b) * K }).resize(590, 590, { fit: "inside" }).png().toBuffer(), left: l, top }; }))).png().toFile(`${out}/leaves.png`);
