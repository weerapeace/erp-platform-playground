"use client";

// 💰 กำไรของออเดอร์ (ส่วนหนึ่งของ drawer ออเดอร์ตัวกลาง — OrderDetailView)
//   เจ้าของเลือก widget 2026-12-05 (สเปกช่องทางขาย ข้อ 3.4 · ข้อเสนอ 1-4): วงกลมแบ่งยอดขาย 100% = ร้านหัก / ต้นทุน / ค่าแพ็ก / กำไร
//   ขาดทุน = วงแบ่งตามค่าใช้จ่ายทั้งหมด + เส้นแดงรอบนอก "ส่วนที่ขาดทุน" · ยังไม่รู้ = ชิ้นเทาลายเส้น (ไม่เดา)
//   กดชิ้น/คำอธิบายสี = เลื่อนไปการ์ดนั้น · กรอกต้นทุนที่ขาดได้ตรงนี้ (บันทึกเข้าราคาซื้อ SKU + ปุ่มย้อนกลับในแจ้งเตือน)
// ข้อมูล: GET /api/platform-profit/order?id= (สูตรเดียวกับหน้ากำไร) · ต้นทุน/กำไรเห็นเฉพาะสิทธิ์ products.cost.view (server ตัดให้)

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { apiSave } from "@/lib/save-toast";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { MoneyInput } from "@/components/money-input";
import { tr } from "@/lib/lang";
import type { OneOrderProfit, OneOrderLine } from "@/lib/order-profit-one";

type Counted = Extract<OneOrderProfit, { counted: true }>;
const baht = (n: number | null | undefined) => (n == null ? "—" : "฿" + Math.round(Math.abs(n)).toLocaleString("th-TH"));
const pctOf = (v: number, base: number) => (base > 0 ? `${((v / base) * 100).toFixed(v / base < 0.1 ? 1 : 0)}%` : "");
const C = { fee: "#e11d48", cost: "#7c3aed", pack: "#64748b", profit: "#16a34a", loss: "#dc2626", unk: "#cbd5e1" };
type Seg = { key: string; label: string; value: number; color: string; hatch?: boolean; go: "fees" | "cost" | "sum" };

function FeeTag({ src, platform, rate }: { src: string; platform: string; rate: number | null }) {
  const [label, cls, title] =
    src === "real" ? ["จริง", "bg-emerald-50 text-emerald-700", "ตัวเลขจากร้านจริง"]
    : src === "estimate" ? [platform === "lazada" ? "รอตัดรอบ · ประมาณ" : "ประมาณ", "bg-amber-50 text-amber-800", rate != null ? `ประมาณ ${(rate * 100).toFixed(1)}% ของยอด (จาก % จริงของร้านเดียวกัน หรือที่ตั้งไว้ในหน้ากำไร)` : "ประมาณ"]
    : src === "zero" ? ["ไม่มีค่าธรรมเนียม", "bg-slate-100 text-slate-600", "ช่องทางขายตรง"]
    : ["ยังไม่รู้", "bg-slate-100 text-slate-600", platform === "tiktok" ? "TikTok ยังไม่ส่งรายละเอียดการหัก — ต้องเปิดสิทธิ์การเงินในแอป TikTok" : "ยังไม่มีข้อมูลการหักจากร้าน"];
  return <span title={title} className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-normal ${cls}`}>{label}</span>;
}

function Donut({ segs, loss, sales, center, onGo }: { segs: Seg[]; loss: number; sales: number; center: [string, string, string]; onGo: (g: Seg["go"]) => void }) {
  const size = 148, cx = size / 2, r = cx - 16, L = 2 * Math.PI * r;
  const tot = segs.reduce((a, s) => a + s.value, 0) || 1;
  let off = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`สัดส่วนยอดขาย ${center[0]}`} className="shrink-0">
      <defs><pattern id="op-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill={C.unk} /><line x1="0" y1="0" x2="0" y2="6" stroke="#94a3b8" strokeWidth="2" /></pattern></defs>
      <circle cx={cx} cy={cx} r={r} fill="none" stroke="#f1f5f9" strokeWidth="18" />
      {segs.map((s) => {
        const len = (s.value / tot) * L; const o = off; off += len;
        return (
          <circle key={s.key} cx={cx} cy={cx} r={r} fill="none" stroke={s.hatch ? "url(#op-hatch)" : s.color} strokeWidth="18"
            strokeDasharray={`${len} ${L - len}`} strokeDashoffset={-o} transform={`rotate(-90 ${cx} ${cx})`} className="cursor-pointer motion-safe:transition-all" onClick={() => onGo(s.go)}>
            <title>{`${s.label} ${baht(s.value)} · ${pctOf(s.value, sales)}`}</title>
          </circle>
        );
      })}
      {loss > 0 && (() => { const R = r + 13, LL = 2 * Math.PI * R, len = (loss / tot) * LL; return <circle cx={cx} cy={cx} r={R} fill="none" stroke={C.loss} strokeWidth="5" strokeDasharray={`${len} ${LL - len}`} strokeDashoffset={-(LL - len)} transform={`rotate(-90 ${cx} ${cx})`}><title>{`ส่วนที่ขาดทุน ${baht(loss)}`}</title></circle>; })()}
      <text x="50%" y="47%" textAnchor="middle" className={`text-[13px] font-semibold ${center[2]}`} fill="currentColor">{center[0]}</text>
      <text x="50%" y="60%" textAnchor="middle" className="fill-slate-500 text-[11px]">{center[1]}</text>
    </svg>
  );
}

function Card({ id, refs, icon, title, right, flash, children }: { id: string; refs: React.MutableRefObject<Record<string, HTMLElement | null>>; icon: string; title: ReactNode; right?: ReactNode; flash: string | null; children: ReactNode }) {
  return (
    <section ref={(el) => { refs.current[id] = el; }} className={`rounded-xl border bg-white p-4 transition-shadow ${flash === id ? "border-violet-300 ring-2 ring-violet-200" : "border-slate-200"}`}>
      <div className="mb-2 flex items-center justify-between gap-2"><h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Icon value={icon} className="text-slate-400" />{title}</h3>{right}</div>
      {children}
    </section>
  );
}

export function OrderProfitSection({ orderId, platform, reloadKey = 0 }: { orderId: string; platform: string | null; reloadKey?: number }) {
  const { can } = useAuth();
  const toast = useToast();
  const canEditCost = can("products.edit");
  const [d, setD] = useState<OneOrderProfit | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const refs = useRef<Record<string, HTMLElement | null>>({});

  const load = useCallback(async () => {
    try {
      const j = await apiFetch(`/api/platform-profit/order?id=${encodeURIComponent(orderId)}`).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setD(j as OneOrderProfit); setErr(null);
    } catch (e) { setErr((e as Error).message || "โหลดกำไรไม่สำเร็จ"); }
  }, [orderId]);
  useEffect(() => { if (!orderId.startsWith("demo-")) void load(); }, [load, reloadKey, tick]);

  const go = (g: Seg["go"]) => {
    const el = refs.current[g]; if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    setFlash(g); window.setTimeout(() => setFlash((f) => (f === g ? null : f)), 1000);
  };

  const saveCost = async (l: OneOrderLine) => {
    const n = Number(vals[l.id]);
    if (!l.skuId) return;
    if (!Number.isFinite(n) || n <= 0) { toast.error(`ต้นทุนของ ${l.code ?? "สินค้า"} ต้องเป็นตัวเลขมากกว่า 0`); return; }
    setBusy(l.id);
    const res = await apiSave(toast, `/api/master-v2/skus/${encodeURIComponent(l.skuId)}`, { body: { standard_price: n } }, { quiet: true });
    setBusy(null);
    if (!res.ok) { toast.error(`บันทึกต้นทุน ${l.code ?? ""} ไม่สำเร็จ`); return; }
    setVals((v) => { const x = { ...v }; delete x[l.id]; return x; });
    setTick((t) => t + 1);
    const prev = l.standardPrice;
    toast.undo(`บันทึกต้นทุน ${l.code ?? ""} ฿${n.toLocaleString("th-TH")}/ชิ้นแล้ว`, async () => {
      const r = await apiSave(toast, `/api/master-v2/skus/${encodeURIComponent(l.skuId!)}`, { body: { standard_price: prev } }, { quiet: true });
      if (r.ok) toast.success("ย้อนกลับต้นทุนเดิมแล้ว"); else toast.error("ย้อนกลับไม่สำเร็จ");
      setTick((t) => t + 1);
    }, { ms: 10_000 });
  };

  if (orderId.startsWith("demo-")) return null;
  if (err) return <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">{err} <button type="button" onClick={() => void load()} className="ml-1 text-sky-700 hover:underline">ลองใหม่</button></div>;
  // ตอนคำนวณ (~1-2 วิ) บอกเป็นข้อความ — เดิมเป็นแท่งเทาว่าง ๆ ดูเหมือนกล่องว่างเปล่า (สเปก 6 ธ.ค. ภาคผนวกข้อ 1.2)
  if (!d) return <div className="flex h-24 animate-pulse items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500" role="status"><Icon value="i:loader-2" className="animate-spin" />กำลังคำนวณกำไรของออเดอร์นี้…</div>;
  if (!d.counted) return <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500"><Icon value="i:info-circle" className="mr-1" />{d.reason}</p>;

  const { row, cats, lines, restricted } = d as Counted;
  const sales = row.sales;
  const feeKnown = row.dedTotal != null;
  const costKnown = row.cost != null && row.costSrc !== "partial" && row.costSrc !== "none";
  const segs: Seg[] = [];
  segs.push(feeKnown ? { key: "fee", label: "ร้านหัก", value: Math.max(0, row.dedTotal!), color: C.fee, go: "fees" } : { key: "fee", label: "ยังไม่รู้ร้านหัก", value: 0, color: C.unk, hatch: true, go: "fees" });
  if (!restricted) {
    segs.push(costKnown ? { key: "cost", label: "ต้นทุน", value: row.cost!, color: C.cost, go: "cost" } : { key: "cost", label: "ยังไม่รู้ต้นทุน", value: 0, color: C.unk, hatch: true, go: "cost" });
    if ((row.pack ?? 0) > 0) segs.push({ key: "pack", label: "ค่าแพ็ก", value: row.pack!, color: C.pack, go: "cost" });
  }
  // ส่วนที่ยังไม่รู้ = ยอดขายที่เหลือ (ไม่เดากำไร)
  const known = segs.reduce((a, s) => a + s.value, 0);
  const unknownSegs = segs.filter((s) => s.hatch);
  if (unknownSegs.length) { const rest = Math.max(0, sales - known); unknownSegs.forEach((s) => { s.value = rest / unknownSegs.length; }); }
  else if (!restricted && row.profit != null && row.profit > 0) segs.push({ key: "profit", label: "กำไร", value: row.profit, color: C.profit, go: "sum" });
  else if (restricted && feeKnown) segs.push({ key: "payout", label: "เงินเข้าร้าน", value: Math.max(0, sales - row.dedTotal!), color: "#0ea5e9", go: "fees" });
  const loss = !restricted && row.profit != null && row.profit < 0 ? -row.profit : 0;
  const center: [string, string, string] =
    restricted ? [feeKnown ? baht(sales - (row.dedTotal ?? 0)) : "ยอด " + baht(sales), feeKnown ? "เงินเข้าร้าน" : "ยังไม่รู้ร้านหัก", "text-slate-700"]
    : row.profit == null ? ["คิดไม่ได้", "ข้อมูลไม่ครบ", "text-slate-500"]
    : row.profit >= 0 ? [`กำไร ${baht(row.profit)}`, row.margin != null ? `${(row.margin * 100).toFixed(1)}%` : "", "text-emerald-600"]
    : [`ขาดทุน ${baht(row.profit)}`, row.margin != null ? `-${Math.abs(row.margin * 100).toFixed(0)}%` : "", "text-rose-600"];

  const missing = lines.filter((l) => l.unit == null);
  const why: string[] = [];
  if (!restricted) {
    if (!feeKnown) why.push(platform === "tiktok" ? "ยังไม่รู้ร้านหัก (TikTok ยังไม่เปิดสิทธิ์การเงิน)" : "ยังไม่รู้ร้านหัก");
    const unm = lines.filter((l) => !l.skuId); const noCost = lines.filter((l) => l.skuId && l.unit == null);
    if (unm.length) why.push(`ต้นทุนไม่ครบ: ยังไม่จับคู่ ${unm.length} รายการ`);
    if (noCost.length) why.push(`ต้นทุนไม่ครบ: ขาดต้นทุน ${noCost.map((l) => l.code ?? "?").join(", ")}`);
    if (row.reasons.length) why.push(`ขาดทุนเพราะ ${row.reasons.join(" · ")}`);
    lines.filter((l) => l.bomSuspect != null).forEach((l) => why.push(`สูตรผลิต ${l.code} คิดได้ ${baht(l.bomSuspect)} สูงกว่าราคาขาย — ไม่เอามาคิด ควรตรวจสูตร`));
  }
  const srcLabel = (l: OneOrderLine) => l.src === "sku" ? "ราคาซื้อ SKU" : l.src === "parent" ? "ต้นทุนรุ่น" : l.src === "bom" ? "ประมาณจากสูตรผลิต" : l.src === "set" ? "รวมชิ้นในชุด" : l.skuId ? "ไม่มีต้นทุน" : "ยังไม่จับคู่";

  return (
    <div className="space-y-3">
      {/* สรุป: วงกลม + คำอธิบายสี */}
      <section ref={(el) => { refs.current.sum = el; }} className={`flex flex-col items-center gap-4 rounded-xl border bg-white p-4 sm:flex-row ${flash === "sum" ? "border-violet-300 ring-2 ring-violet-200" : "border-slate-200"}`}>
        <Donut segs={segs} loss={loss} sales={sales} center={center} onGo={go} />
        <div className="w-full min-w-0 flex-1 space-y-1">
          <div className="flex justify-between text-sm font-medium text-slate-800"><span>ยอดขาย</span><span className="tabular-nums">{baht(sales)}</span></div>
          {segs.map((s) => (
            <button key={s.key} type="button" onClick={() => go(s.go)} className="flex w-full items-center justify-between gap-2 rounded px-1 py-0.5 text-left text-xs hover:bg-slate-50">
              <span className="flex items-center gap-1.5 text-slate-600"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={s.hatch ? { background: C.unk, outline: "1px dashed #94a3b8" } : { background: s.color }} />{s.label}</span>
              <span className="tabular-nums text-slate-700">{s.hatch ? "?" : `${baht(s.value)} · ${pctOf(s.value, sales)}`}</span>
            </button>
          ))}
          {loss > 0 && <div className="flex justify-between px-1 text-xs text-rose-600"><span className="flex items-center gap-1.5"><span className="inline-block h-1 w-2.5 bg-rose-600" />ส่วนที่ขาดทุน</span><span className="tabular-nums">{baht(loss)}</span></div>}
          {restricted && <p className="px-1 pt-1 text-[11px] text-slate-400"><Icon value="i:lock" className="mr-0.5" />ต้นทุนและกำไรเห็นเฉพาะคนที่มีสิทธิ์ดูต้นทุน</p>}
        </div>
      </section>
      {why.length > 0 && (
        <div className={`rounded-lg px-3 py-2 text-xs ${loss > 0 ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>
          {why.map((w, i) => <div key={i}><Icon value="i:alert-circle" className="mr-1" />{w}</div>)}
        </div>
      )}

      {/* ร้านหัก */}
      <Card id="fees" refs={refs} flash={flash} icon="i:building-store" title={<>ยอดขายและร้านหัก<FeeTag src={row.feeSrc} platform={row.platform} rate={row.feeRate} /></>}>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          <dt className="font-medium text-slate-700">ยอดขาย (มูลค่าสินค้า)</dt><dd className="text-right font-medium tabular-nums">{baht(sales)}</dd>
          {row.ded && row.feeSrc === "real"
            ? cats.filter((c) => Math.abs(row.ded![c.key]) >= 0.01).map((c) => (
              <div key={c.key} className="contents">
                <dt className="flex items-center gap-1.5 pl-3 text-slate-500"><span className="inline-block h-2 w-2 rounded-sm" style={{ background: c.color }} />{c.label}<span className="text-[11px] text-slate-400">{pctOf(Math.abs(row.ded![c.key]), sales)}</span></dt>
                <dd className={`text-right tabular-nums ${row.ded![c.key] < 0 ? "text-emerald-600" : "text-rose-600"}`}>{row.ded![c.key] < 0 ? "+" : "−"}{baht(row.ded![c.key])}</dd>
              </div>))
            : <><dt className="pl-3 text-slate-500">ร้านหัก{row.feeRate != null && row.feeSrc === "estimate" ? ` (ประมาณ ${(row.feeRate * 100).toFixed(1)}%)` : ""}</dt><dd className="text-right tabular-nums text-rose-600">{row.dedTotal == null ? "?" : `−${baht(row.dedTotal)}`}</dd></>}
          {row.dedTotal != null && <><dt className="border-t border-slate-100 pt-1 font-medium text-slate-700">รวมร้านหัก</dt><dd className="border-t border-slate-100 pt-1 text-right font-medium tabular-nums text-rose-600">−{baht(row.dedTotal)}</dd></>}
          {row.payout != null && <><dt className="text-slate-700">เงินเข้าร้าน{row.feeSrc === "real" ? "" : " (ประมาณ)"}</dt><dd className="text-right tabular-nums">{baht(row.payout)}</dd></>}
        </dl>
        {row.feeSrc !== "real" && <p className="mt-2 text-[11px] text-slate-400">{row.dedTotal == null ? "ยังไม่มีข้อมูลการหัก · " : ""}ตั้ง % ประมาณต่อช่องทางได้ที่ <Link href="/master/platform-profit" className="text-sky-700 hover:underline">หน้ากำไร-ขาดทุน › ตั้งค่า</Link></p>}
        {row.feeSrc === "real" && <p className="mt-2 text-[11px] text-slate-400">รายการเงินแต่ละบรรทัดจากร้านดูได้ในการ์ด &quot;การชำระเงิน&quot; ด้านล่าง</p>}
      </Card>

      {/* ต้นทุน + กำไรต่อรายการ */}
      {!restricted && (
        <Card id="cost" refs={refs} flash={flash} icon="i:coin" title="ต้นทุนและกำไรต่อรายการ">
          <div className="divide-y divide-slate-100">
            {lines.map((l) => {
              const lineSales = l.price * l.qty;
              const lineCost = l.unit != null ? l.unit * l.qty : null;
              const lp = lineCost != null ? lineSales - lineCost : null;
              return (
                <div key={l.id} className="flex gap-3 py-2">
                  {l.image ? <HoverImage url={l.image} size={56} previewSize={320} rounded="rounded-lg" fallback="" /> : <span title="สินค้านี้ยังไม่มีรูปในระบบ — เพิ่มรูปที่หน้าสินค้า" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 text-slate-400"><Icon value="i:photo-off" /></span>}
                  <div className="min-w-0 flex-1 text-xs">
                    <div className="truncate text-sm text-slate-800" title={l.name ?? ""}>{l.name ?? "—"}</div>
                    <div className="text-slate-400"><span className="font-mono">{l.code ?? "—"}</span> · ×{l.qty} · {srcLabel(l)}</div>
                    {!l.skuId && <span className="mt-0.5 inline-block rounded bg-amber-50 px-1.5 text-[10px] text-amber-800">ยังไม่จับคู่</span>}
                    {(l.swapFrom || l.swapExtra) && <span className="mt-0.5 inline-block rounded bg-amber-50 px-1.5 text-[10px] text-amber-800"><Icon value="i:refresh" className="mr-0.5" />{l.swapExtra === "sent" ? tr("ส่งตัวใหม่ให้หลังการขาย", "New item sent after sale") : l.swapExtra === "returned" ? tr("ตัวเดิมกลับเข้าสต๊อกแล้ว — หักต้นทุนคืน", "Original back in stock — cost removed") : tr(`ส่งจริงแทน ${l.swapFrom}`, `Shipped instead of ${l.swapFrom}`)}</span>}
                    {l.skuId && l.unit == null && canEditCost && (
                      <div className="mt-1 flex items-center gap-1.5">
                        <MoneyInput value={vals[l.id] ?? ""} onChange={(v) => setVals((m) => ({ ...m, [l.id]: v }))} placeholder="ต้นทุน/ชิ้น"
                          className="h-7 w-24 rounded-lg border border-amber-300 bg-white px-2 text-right text-xs"
                          onKeyDown={(e) => { if (e.key === "Enter" && (vals[l.id] ?? "").trim()) void saveCost(l); }} />
                        <button type="button" disabled={busy === l.id || !(vals[l.id] ?? "").trim()} onClick={() => void saveCost(l)}
                          className="h-7 rounded-lg bg-violet-600 px-2.5 text-xs text-white hover:bg-violet-700 disabled:opacity-40">{busy === l.id ? "กำลังบันทึก…" : "บันทึก"}</button>
                      </div>
                    )}
                    {l.bomSuspect != null && l.parentId && <Link href={`/master/parent-skus?open=${encodeURIComponent(l.parentId)}`} className="mt-0.5 inline-block text-[11px] text-rose-600 hover:underline">ตรวจสูตร →</Link>}
                  </div>
                  <div className="shrink-0 text-right text-xs tabular-nums">
                    <div className="text-sm text-slate-800">{baht(lineSales)}</div>
                    <div className="text-slate-400">ทุน {lineCost == null ? "—" : baht(lineCost)}</div>
                    {lp != null && <div className={lp < 0 ? "text-rose-600" : "text-emerald-600"}>{lp < 0 ? "−" : "+"}{baht(lp)}</div>}
                  </div>
                </div>
              );
            })}
          </div>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-slate-100 pt-2 text-sm">
            <dt className="text-slate-500">ต้นทุนสินค้า{row.costSrc === "estimate" ? " (มีส่วนประมาณ)" : ""}</dt><dd className="text-right tabular-nums">{row.cost == null || !costKnown ? "ไม่ครบ" : baht(row.cost)}</dd>
            <dt className="text-slate-500">ค่าแพ็ก</dt><dd className="text-right tabular-nums">{baht(row.pack ?? 0)}</dd>
            <dt className="border-t border-slate-100 pt-1 font-semibold text-slate-800">ยอดขาย − ร้านหัก − ต้นทุน − ค่าแพ็ก</dt>
            <dd className={`border-t border-slate-100 pt-1 text-right font-semibold tabular-nums ${row.profit == null ? "text-slate-400" : row.profit < 0 ? "text-rose-600" : "text-emerald-600"}`}>{row.profit == null ? "คิดไม่ได้" : `${row.profit < 0 ? "−" : ""}${baht(row.profit)}`}</dd>
          </dl>
          {missing.length > 0 && !canEditCost && <p className="mt-1 text-[11px] text-slate-400">คุณไม่มีสิทธิ์แก้ราคาซื้อ SKU — ขอให้ผู้ดูแลกรอกต้นทุน</p>}
        </Card>
      )}
    </div>
  );
}
