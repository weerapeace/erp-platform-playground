/**
 * ✂️ นำเข้าภาพจำลองแบบเลเยอร์ (ไฟล์ .psd ไฟล์เดียว หรือ PNG หลายไฟล์) — เจ้าของเลือก 2026-12-11
 *   ชื่อเลเยอร์/ชื่อไฟล์ → หน้าที่ (lib/fabric-lay psdRoleOf): photo · piece-<ชื่อชิ้น/ตัวอักษร> · shadow · light · top
 *   ทุกชั้นถูกวางลงแผ่นขนาดเท่ารูป (ตามตำแหน่งเดิมใน PSD) · ย่อด้านยาว ≤ 1600 · บันทึกเป็น PNG (คงพื้นใส)
 *   ตัวอ่าน PSD = ของกลาง components/psd-splitter/read.ts (ag-psd · อ่านในเครื่อง ไม่อัปไฟล์ใหญ่)
 * + ไฟล์ตัวอย่าง .psd ที่ตั้งชื่อชั้นไว้แล้ว (ให้ทำตาม)
 */
import { alphaBounds, fitLong, isPsdFile } from "@/lib/psd-layers";
import { letterOf, matchPsdPiece, psdRoleOf, type LayPiece, type MockLayers, type MockRegion } from "@/lib/fabric-lay";
import { loadAgPsd, openPsd } from "@/components/psd-splitter/read";

const MAX_SIDE = 1600;
type Layer = { name: string; canvas: HTMLCanvasElement };
export type ImportedPiece = { layer: string; piece: string | null; mask: string; quad: MockRegion["quad"] };
export type ImportResult = { photo: string | null; layers: MockLayers; pieces: ImportedPiece[]; skipped: string[]; size: { w: number; h: number } };

function sheet(w: number, h: number): HTMLCanvasElement { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
const png = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("แปลงรูปไม่สำเร็จ"))), "image/png"));

async function fileImage(f: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(f);
  try {
    return await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error(`เปิดรูป ${f.name} ไม่ได้`)); im.src = url; });
  } finally { setTimeout(() => URL.revokeObjectURL(url), 30000); }
}

/** อ่านไฟล์ → ชั้นที่มีชื่อ (ขนาดแผ่นเท่ากันหมด) */
async function readLayers(files: File[]): Promise<{ w: number; h: number; layers: Layer[] }> {
  const psd = files.find(isPsdFile);
  if (psd) {
    const doc = await openPsd(psd);
    const { w, h, k } = fitLong(doc.width, doc.height, MAX_SIDE);
    const out: Layer[] = [];
    const walk = (nodes: typeof doc.nodes) => nodes.forEach((n) => {
      const role = psdRoleOf(n.name).role;
      if (role !== "skip") {
        const r = doc.render(n.id);
        if (r) { const c = sheet(w, h); c.getContext("2d")!.drawImage(r.canvas, r.left * k, r.top * k, r.canvas.width * k, r.canvas.height * k); out.push({ name: n.name, canvas: c }); }
        return;   // กลุ่มที่ตั้งชื่อแล้ว = รวมเป็นชั้นเดียว
      }
      if (n.kind === "group") walk(n.children);
    });
    walk(doc.nodes);
    return { w, h, layers: out };
  }
  const imgs = await Promise.all(files.map(async (f) => ({ name: f.name.replace(/\.[a-z0-9]+$/i, ""), im: await fileImage(f) })));
  if (!imgs.length) throw new Error("ไม่มีไฟล์");
  const base = imgs.find((x) => psdRoleOf(x.name).role === "photo")?.im ?? imgs[0].im;
  const { w, h } = fitLong(base.naturalWidth, base.naturalHeight, MAX_SIDE);
  return { w, h, layers: imgs.map(({ name, im }) => { const c = sheet(w, h); c.getContext("2d")!.drawImage(im, 0, 0, w, h); return { name, canvas: c }; }) };
}

/** นำเข้า → อัปทุกชั้น → คืนผลให้ตัวตั้งภาพจำลองจับคู่ (ชิ้นที่จับคู่ไม่ได้ piece = null ให้ผู้ใช้เลือก) */
export async function importMockLayers(files: File[], pieces: LayPiece[], upload: (f: File) => Promise<string | null>): Promise<ImportResult> {
  const { w, h, layers } = await readLayers(files);
  const put = async (l: Layer) => { const k = await upload(new File([await png(l.canvas)], `${l.name.replace(/[^\w฀-๿-]+/g, "-") || "layer"}.png`, { type: "image/png" })); if (!k) throw new Error(`อัปชั้น ${l.name} ไม่สำเร็จ`); return k; };
  const res: ImportResult = { photo: null, layers: {}, pieces: [], skipped: [], size: { w, h } };
  for (const l of layers) {
    const { role, rest } = psdRoleOf(l.name);
    if (role === "skip") { res.skipped.push(l.name); continue; }
    if (role === "piece") {
      const d = l.canvas.getContext("2d")!.getImageData(0, 0, w, h).data;
      const b = alphaBounds(d, w, h);
      if (!b) { res.skipped.push(l.name); continue; }
      const x0 = b.x / w, y0 = b.y / h, x1 = (b.x + b.w) / w, y1 = (b.y + b.h) / h;
      const r4 = (v: number) => Math.round(v * 10000) / 10000;
      res.pieces.push({ layer: rest || l.name, piece: matchPsdPiece(rest, pieces), mask: await put(l), quad: [x0, y0, x1, y0, x1, y1, x0, y1].map(r4) as MockRegion["quad"] });
      continue;
    }
    const key = await put(l);
    if (role === "photo") res.photo = key; else res.layers[role] = key;
  }
  if (!res.photo && !res.pieces.length && !res.layers.shadow && !res.layers.light && !res.layers.top)
    throw new Error("ไม่พบเลเยอร์ที่ตั้งชื่อตามแบบ (photo · piece-ชื่อชิ้น · shadow · light · top) — ดูไฟล์ตัวอย่าง");
  return res;
}

/** ไฟล์ตัวอย่าง .psd — ชั้นตั้งชื่อไว้แล้ว ใช้ชื่อชิ้นจริงของแบบตัดนี้ (สูงสุด 3 ชิ้น) */
export async function downloadSamplePsd(pieces: LayPiece[], fileName = "mockup-template.psd") {
  const ag = (await loadAgPsd()) as unknown as { writePsd: (psd: unknown) => ArrayBuffer };
  const W = 1600, H = 1200;
  const draw = (fn: (c: CanvasRenderingContext2D) => void) => { const cv = sheet(W, H); fn(cv.getContext("2d")!); return cv; };
  const photo = draw((c) => { c.fillStyle = "#f1f1ee"; c.fillRect(0, 0, W, H); c.fillStyle = "#d9d3c7"; c.fillRect(420, 300, 760, 760); c.fillStyle = "#555"; c.font = "36px sans-serif"; c.fillText("photo = รูปกระเป๋าจริง (วางรูปถ่ายแทนชั้นนี้)", 80, 90); });
  const names = (pieces.length ? pieces.slice(0, 3) : [{ name: "หน้า" } as LayPiece]).map((p, i) => ({ label: p.name || letterOf(i), i }));
  const boxes = [[460, 340, 680, 680], [300, 360, 150, 660], [1150, 360, 150, 660]];
  const pieceLayers = names.map(({ label, i }) => ({ name: `piece-${label}`, canvas: draw((c) => { const [x, y, w, h] = boxes[i]; c.fillStyle = ["#6366f1", "#ec4899", "#10b981"][i]; c.beginPath(); c.roundRect(x, y, w, h, 40); c.fill(); }) }));
  const shadow = draw((c) => { const g = c.createLinearGradient(420, 0, 1180, 0); g.addColorStop(0, "rgba(0,0,0,0.45)"); g.addColorStop(0.3, "rgba(0,0,0,0)"); g.addColorStop(0.75, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.5)"); c.fillStyle = g; c.fillRect(300, 300, 1000, 760); });
  const light = draw((c) => { c.fillStyle = "rgba(255,255,255,0.25)"; c.fillRect(560, 340, 140, 680); });
  const top = draw((c) => { c.strokeStyle = "#6b4a2e"; c.lineWidth = 26; c.lineCap = "round"; c.beginPath(); c.moveTo(600, 340); c.bezierCurveTo(600, 80, 1000, 80, 1000, 340); c.stroke(); });
  const buf = ag.writePsd({
    width: W, height: H,
    children: [
      { name: "photo", canvas: photo },
      ...pieceLayers,
      { name: "shadow", canvas: shadow, blendMode: "multiply" },
      { name: "light", canvas: light, blendMode: "screen" },
      { name: "top", canvas: top },
    ],
  });
  const url = URL.createObjectURL(new Blob([buf], { type: "image/vnd.adobe.photoshop" }));
  const a = document.createElement("a"); a.href = url; a.download = fileName; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
