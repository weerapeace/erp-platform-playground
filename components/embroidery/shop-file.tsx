"use client";
/**
 * 🧵 ไฟล์ปัก — "ไฟล์จากร้าน" (ข้อเสนอ 4 รอบ 3): เก็บ .DST / .PES ที่ร้านตีบล็อกให้ไว้กับงาน · ดูภาพฝีเข็ม · ดาวน์โหลดต้นฉบับ
 *   อัปโหลด/เปลี่ยน/ลบ = บันทึกทันที (ไม่รอ SaveBar) · ลบแล้วย้อนกลับได้จากแจ้งผล · ประวัติลง audit ที่ API
 *   ตรวจไฟล์ในเบราว์เซอร์ก่อนส่ง (readShopFile) แล้ว API ตรวจซ้ำ
 */
import { useMemo, useRef, useState } from "react";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { b64ToBytes, bytesToB64, compareNotes, fillDensity, readShopFile, SHOP_ACCEPT, SHOP_MAX_BYTES, type CompareNote } from "@/lib/embroidery-shop";
import { planQuality, type EmbPlan } from "@/lib/embroidery";
import { API, api, downloadShopFile, fmtNum, thaiDate, type Design } from "./shared";

/** แผนฝีเข็มของไฟล์ร้าน (สำหรับภาพตัวอย่าง) · colorsHint = สีของงาน (ไฟล์ .DST ไม่มีสี) */
export function useShopPlan(d: Design | null, colorsHint: string[] = []) {
  const hint = colorsHint.join(",");
  return useMemo(() => {
    if (!d?.shop_file_b64) return null;
    try { return readShopFile(b64ToBytes(d.shop_file_b64), hint ? hint.split(",") : []).plan; } catch { return null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d?.shop_file_b64, hint]);
}

/** อ่านไฟล์ที่เลือก → { name, b64 } (ตรวจว่าเป็นไฟล์เครื่องปักที่อ่านได้) */
export async function readShopUpload(file: File): Promise<{ name: string; b64: string }> {
  if (file.size > SHOP_MAX_BYTES) throw new Error("ไฟล์ใหญ่เกิน 1.5 MB");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const r = readShopFile(bytes);
  if (r.plan.stitches < 1) throw new Error("ไฟล์นี้ไม่มีฝีเข็ม");
  return { name: file.name, b64: bytesToB64(bytes) };
}

export function ShopFilePanel({ design, canEdit, showing, onShow, onChange, ours, ghost, onGhost, fullFill = false, onFix }: {
  design: Design; canEdit: boolean; showing: boolean; onShow: (v: boolean) => void; onChange: (d: Design) => void;
  /** แผนของเรา → ตารางเทียบกับไฟล์ช่าง (ชุด P) */ ours?: EmbPlan | null;
  /** ซ้อนไฟล์ร้านจาง ๆ บนกระดาน (ชุด S) */ ghost?: boolean; onGhost?: (v: boolean) => void;
  /** เปิดถมแน่นแบบร้านอยู่ไหม · ปุ่มแก้ในรายการ "ต่างตรงไหน" (ไม่ส่ง = ไม่มีปุ่ม) */ fullFill?: boolean; onFix?: (fix: NonNullable<CompareNote["fix"]>) => void;
}) {
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const plan = useShopPlan(design);

  const put = async (shop_file: { name: string; b64: string } | null) => {
    const d = await api<Design>(`${API}/${design.id}`, { method: "PATCH", json: { shop_file } });
    onChange({ ...design, ...d, pieces: design.pieces, settings: design.settings });
    return d;
  };
  const upload = async (file: File) => {
    setBusy(true);
    try {
      const f = await readShopUpload(file);
      const old = design.shop_file_b64 ? { name: design.shop_file_name ?? "", b64: design.shop_file_b64 } : null;
      await put(f);
      onShow(true);
      if (old) toast.undo(`เปลี่ยนไฟล์จากร้านเป็น ${f.name} แล้ว`, async () => { try { await put(old); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); } });
      else toast.success(`เก็บไฟล์จากร้าน ${f.name} แล้ว`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ"); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    const old = design.shop_file_b64 ? { name: design.shop_file_name ?? "", b64: design.shop_file_b64 } : null;
    if (!old) return;
    setBusy(true);
    try {
      await put(null);
      onShow(false);
      toast.undo("ลบไฟล์จากร้านแล้ว", async () => { try { await put(old); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); } });
    } catch (e) { toast.error(e instanceof Error ? e.message : "ลบไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-500"><Icon name="document" /> ไฟล์จากร้าน (ร้านตีบล็อกให้)</div>
      {design.shop_file_b64 ? (
        <>
          <div className="text-sm font-medium text-slate-800 break-all">{design.shop_file_name}</div>
          <div className="text-[11px] text-slate-500">
            .{design.shop_file_kind?.toUpperCase()} · เก็บเมื่อ {thaiDate(design.shop_file_at ?? null)}
            {plan && <> · {fmtNum(plan.stitches)} ฝี · {(plan.width / 10).toFixed(1)} × {(plan.height / 10).toFixed(1)} ซม. · เปลี่ยนสี {plan.colorChanges} ครั้ง</>}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {plan && (
              <button type="button" onClick={() => onShow(!showing)} className={`${btn} ${showing ? "border-indigo-300 bg-indigo-50 text-indigo-700" : ""}`}>
                <Icon name="view" /> {showing ? "กำลังดูไฟล์ร้าน" : "ดูภาพไฟล์ร้าน"}
              </button>
            )}
            {plan && onGhost && (
              <button type="button" onClick={() => onGhost(!ghost)} className={`${btn} ${ghost ? "border-rose-300 bg-rose-50 text-rose-700" : ""}`} title="วางฝีของไฟล์ร้านจาง ๆ ทับงานเรา">
                <Icon value="i:stack-2" size={14} /> {ghost ? "ซ้อนอยู่" : "ซ้อนบนงาน"}
              </button>
            )}
            <button type="button" onClick={() => downloadShopFile(design)} className={btn}><Icon name="download" /> ดาวน์โหลด</button>
            {canEdit && <button type="button" disabled={busy} onClick={() => ref.current?.click()} className={btn}><Icon name="refresh" /> เปลี่ยนไฟล์</button>}
            {canEdit && <button type="button" disabled={busy} onClick={() => void remove()} className={`${btn} text-red-600`}><Icon name="trash" /> ลบ</button>}
          </div>
          {plan && ours && <CompareTable shop={plan} ours={ours} fullFill={fullFill} onFix={onFix} />}
        </>
      ) : (
        <>
          <p className="text-[11px] text-slate-500">ถ้าให้ร้านปักทำไฟล์ (ตีบล็อก) ให้ เก็บไฟล์ .DST / .PES ที่ร้านส่งกลับไว้ที่นี่ — ดูภาพฝีเข็มได้ เทียบกับของเรา และใช้ซ้ำครั้งหน้า</p>
          {canEdit && <button type="button" disabled={busy} onClick={() => ref.current?.click()} className={`${btn} mt-2`}><Icon name="upload" /> {busy ? "กำลังอัปโหลด…" : "อัปโหลดไฟล์จากร้าน"}</button>}
        </>
      )}
      <input ref={ref} type="file" accept={SHOP_ACCEPT} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
    </section>
  );
}

/** ตารางเทียบไฟล์ช่าง vs ของเรา — ตัวเลขที่บอก "แน่น/สวย" ได้จริง */
function CompareTable({ shop, ours, fullFill, onFix }: { shop: EmbPlan; ours: EmbPlan; fullFill: boolean; onFix?: (fix: NonNullable<CompareNote["fix"]>) => void }) {
  const a = useMemo(() => planQuality(shop), [shop]);
  const b = useMemo(() => planQuality(ours), [ours]);
  const da = useMemo(() => fillDensity(shop), [shop]);
  const db = useMemo(() => fillDensity(ours), [ours]);
  const notes = useMemo(() => compareNotes(shop, ours, { fullFill }), [shop, ours, fullFill]);
  const FIX_TH: Record<NonNullable<CompareNote["fix"]>, string> = { full_fill: "เปิดถมแน่นแบบร้าน", optimize: "จัดลำดับลดตัดด้าย", width: "ตั้งขนาดเท่าร้าน" };
  const rows: [string, string, string, boolean][] = [
    ["ฝีเข็ม", fmtNum(shop.stitches), fmtNum(ours.stitches), Math.abs(ours.stitches - shop.stitches) / Math.max(1, shop.stitches) > 0.25],
    ["ตัดด้าย", fmtNum(shop.trims), fmtNum(ours.trims), ours.trims > shop.trims * 1.5 + 5],
    ["ความยาวด้าย", `${a.threadM.toFixed(1)} ม.`, `${b.threadM.toFixed(1)} ม.`, b.threadM < a.threadM * 0.8],
    ["ความแน่นพื้นถม", `${da}`, `${db}`, da > 0 && db < da * 0.8],
    ["ฝีเฉลี่ย", `${a.avg.toFixed(2)} มม.`, `${b.avg.toFixed(2)} มม.`, false],
    ["ฝียาวเกิน 7 มม.", fmtNum(a.long), fmtNum(b.long), b.long > a.long + 5],
    ["ขนาด", `${(shop.width / 10).toFixed(1)}×${(shop.height / 10).toFixed(1)} ซม.`, `${(ours.width / 10).toFixed(1)}×${(ours.height / 10).toFixed(1)} ซม.`, Math.abs(ours.width - shop.width) > 3],
  ];
  return (
    <div className="mt-3 overflow-hidden rounded-lg border border-slate-200">
      <div className="bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600">เทียบกับของเรา</div>
      <table className="w-full text-xs">
        <thead><tr className="text-[11px] text-slate-400"><th className="px-2 py-1 text-left font-normal"></th><th className="px-2 py-1 text-right font-normal">ไฟล์ร้าน</th><th className="px-2 py-1 text-right font-normal">ของเรา</th></tr></thead>
        <tbody>
          {rows.map(([k, x, y, bad]) => (
            <tr key={k} className="border-t border-slate-100">
              <td className="px-2 py-1 text-slate-500">{k}</td>
              <td className="px-2 py-1 text-right tabular-nums text-slate-700">{x}</td>
              <td className={`px-2 py-1 text-right tabular-nums ${bad ? "font-medium text-amber-700" : "text-slate-700"}`}>{y}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="border-t border-slate-100 px-2 py-1.5">
        <div className="mb-1 text-[11px] font-medium text-slate-600">ต่างจากร้านตรงไหน</div>
        {notes.length ? (
          <ul className="space-y-1.5">
            {notes.map((n) => (
              <li key={n.key} className="flex items-start gap-1.5 text-[11px] text-slate-600">
                <Icon value="i:circle-dot" size={12} className="mt-0.5 flex-shrink-0 text-amber-600" />
                <span className="min-w-0 flex-1">{n.text}</span>
                {n.fix && onFix && <button type="button" onClick={() => onFix(n.fix!)} className="flex-shrink-0 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[11px] text-indigo-700 hover:bg-indigo-100">{FIX_TH[n.fix]}</button>}
              </li>
            ))}
          </ul>
        ) : <p className="text-[11px] text-emerald-700">ใกล้เคียงไฟล์ร้านแล้ว</p>}
        <p className="mt-1 text-[10px] text-slate-400">ความแน่น = ด้ายยาวกี่ มม. ต่อพื้นที่ 1 ตร.มม. ตรงพื้นถม · สีส้ม = ต่างจากร้านมาก</p>
      </div>
    </div>
  );
}
