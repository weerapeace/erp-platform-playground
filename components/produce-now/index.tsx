"use client";

/**
 * ของกลาง — ปุ่ม "สั่งผลิต" + ป๊อปจำนวนแนะนำ (สเปกช่องทางขาย ข้อ 1.1 · เจ้าของเลือก 2026-12-05 แบบ A + ข้อ 1-4, 6)
 *
 *   <ProduceNowButton skuId={…} code="KR45-01" canMake openMos={row.open_mos} onChanged={() => reload()} />
 *
 * ใช้ที่: แดชบอร์ดช่องทางขาย (การ์ดสต๊อกใกล้หมด) · หน้าสินค้าที่ขายได้ (เมนู "…" ของแถว — ข้อ 2.6)
 * พฤติกรรม:
 *   - เห็นเฉพาะแอดมิน (เซิร์ฟเวอร์เช็กซ้ำที่ /api/reorder/produce) · สินค้าที่ไม่ได้ผลิตเอง (canMake=false) = ไม่โชว์อะไร
 *   - มีใบสั่งผลิตที่ยังไม่ปิด = โชว์ป้าย "ผลิตอยู่ MO-…" (กดเปิดใบ) แทนปุ่ม กันกดซ้ำ
 *   - กดปุ่ม → ป๊อป: รหัส/ชื่อ (แก้ไม่ได้) · สต๊อกบนร้าน · ขาย 30 วัน · จำนวนแนะนำ + เหตุผล (แก้ได้) · ตัวคูณเทศกาล · กำหนดเสร็จ · หมายเหตุ
 *   - ยืนยัน = สร้างใบสั่งผลิตจริงทันที (สถานะยืนยันแล้ว) · แจ้งผลมีปุ่ม "ยกเลิกใบ" (ย้อนได้ · จ่ายงานแล้วยกเลิกที่หน้าใบสั่งผลิต)
 * ตัวเลขแนะนำ = lib/reorder (demandRate/fillQty) ตัวเดียวกับหน้าแนะนำสั่ง /master/reorder
 * ของกลางที่ใช้: ERPModal · DateInput · SaveButton · useToast · useAuth · HoverImage · Icon
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { DateInput } from "@/components/date-input";
import { SaveButton } from "@/components/save-button";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { FESTIVAL_MAX, fillQty, type OpenMo, type ProduceInfo } from "@/lib/reorder";

/** ลิงก์เปิดใบสั่งผลิต (กติกาเดียวกับค้นหาทั้งระบบ) */
export const moHref = (id: string) => `/master/work-board?mo=${encodeURIComponent(id)}`;

const num = (n: number) => Math.round(n).toLocaleString("th-TH");
const one = (n: number) => (Math.round(n * 10) / 10).toLocaleString("th-TH");
const addDays = (days: number) => new Date(Date.now() + 7 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);

type Loaded = {
  sku: { id: string; code: string; name: string; image: string | null };
  is_admin: boolean; open_mos: OpenMo[]; info: ProduceInfo | null; shops_text: string | null; mismatch: boolean;
};

export function ProduceNowButton({ skuId, code, canMake = true, openMos, onChanged, size = "sm", className = "" }: {
  skuId: string;
  code: string;
  /** ผลิตเองได้ไหม (จากผลแนะนำสั่ง) — false = ไม่โชว์ปุ่ม */
  canMake?: boolean;
  /** ใบสั่งผลิตที่ยังไม่ปิด (ถ้าหน้าแม่มีอยู่แล้ว) — มี = โชว์ป้าย "ผลิตอยู่" แทนปุ่ม */
  openMos?: OpenMo[] | null;
  /** หลังสร้าง/ยกเลิกใบ — หน้าแม่ควรโหลดรายการใหม่ */
  onChanged?: () => void;
  size?: "sm" | "md";
  className?: string;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<OpenMo | null>(null);
  if (user?.role !== "admin" || !canMake) return null;
  const mos = created ? [created] : openMos ?? [];
  if (mos.length) {
    const m = mos[0];
    return (
      <Link href={moHref(m.id)} title={mos.map((x) => `${x.mo_no} · ${num(x.qty)} ชิ้น`).join("\n")}
        className={`inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700 hover:bg-emerald-100 ${className}`}>
        <Icon value="i:hammer" />ผลิตอยู่ {m.mo_no}{mos.length > 1 ? ` +${mos.length - 1}` : ""}
      </Link>
    );
  }
  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        className={`inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-white text-violet-700 hover:bg-violet-50 ${size === "sm" ? "h-6 px-2 text-[11px]" : "h-8 px-3 text-sm"} ${className}`}>
        <Icon value="i:hammer" />สั่งผลิต
      </button>
      {open && (
        <ProduceNowModal skuId={skuId} code={code} onClose={() => setOpen(false)}
          onCreated={(m) => { setCreated(m); setOpen(false); onChanged?.(); }}
          onCancelled={() => { setCreated(null); onChanged?.(); }} />
      )}
    </>
  );
}

/** ป๊อปสั่งผลิต (ใช้ตรงได้ถ้าหน้าแม่มีปุ่มของตัวเอง เช่น เมนู "…") */
export function ProduceNowModal({ skuId, code, onClose, onCreated, onCancelled }: {
  skuId: string; code: string; onClose: () => void;
  onCreated?: (mo: OpenMo) => void;
  /** กด "ยกเลิกใบ" ในแจ้งผลสำเร็จ */
  onCancelled?: () => void;
}) {
  const toast = useToast();
  const [d, setD] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [qty, setQty] = useState("");
  const [festival, setFestival] = useState("1");
  const [due, setDue] = useState("");
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const [dup, setDup] = useState<OpenMo[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    apiFetch(`/api/reorder/produce?sku_id=${encodeURIComponent(skuId)}`).then((r) => r.json()).then((j: Loaded & { error?: string | null }) => {
      if (!alive) return;
      if (j.error) { setFailed(j.error); return; }
      setD(j);
      if (j.info?.suggest != null) setQty(String(j.info.suggest));
      setDue(addDays(j.info?.lead ?? 14));
      if (j.open_mos?.length) setDup(j.open_mos);
    }).catch(() => { if (alive) setFailed("โหลดข้อมูลไม่สำเร็จ"); });
    return () => { alive = false; };
  }, [skuId]);

  const info = d?.info ?? null;
  const fNum = Math.min(FESTIVAL_MAX, Math.max(0.1, Number(festival) || 1));
  // ตัวคูณเทศกาลเปลี่ยน → คิดจำนวนแนะนำใหม่ (สูตรเดียวกับเซิร์ฟเวอร์) · ถ้ายังไม่ได้แก้จำนวนเอง ใส่ให้ใหม่
  const suggest = useMemo(() => (info && !info.demand.lowData
    ? fillQty({ perDay: info.perDay, festival: fNum, lead: info.lead, cover: info.cover, available: info.available, incoming: info.incoming, moq: info.moq })
    : null), [info, fNum]);
  useEffect(() => { if (!touched && suggest != null) setQty(String(suggest)); }, [suggest, touched]);

  const qtyNum = Math.round(Number(qty));
  const dirty = touched || note.trim() !== "" || festival !== "1";

  const cancelMo = useCallback(async (m: OpenMo) => {
    const j = await apiFetch(`/api/reorder/produce?id=${encodeURIComponent(m.id)}`, { method: "DELETE" }).then((r) => r.json()).catch(() => ({ error: "ยกเลิกไม่สำเร็จ" }));
    if (j.error) { toast.error(j.error); return; }
    toast.success(`ยกเลิก ${m.mo_no} แล้ว`);
    onCancelled?.();
  }, [toast, onCancelled]);

  const submit = useCallback(async (force = false) => {
    setErr(null);
    if (!(qtyNum >= 1)) { setErr("ใส่จำนวนที่สั่งผลิต (1 ขึ้นไป)"); return; }
    const res = await apiFetch("/api/reorder/produce", { method: "POST", body: JSON.stringify({ sku_id: skuId, qty: qtyNum, due_date: due || null, note: note.trim() || null, festival: fNum, force }) });
    const j = await res.json().catch(() => ({ error: "สร้างใบสั่งผลิตไม่สำเร็จ" })) as { id?: string; mo_no?: string; error?: string | null; duplicate?: boolean; open_mos?: OpenMo[] };
    if (j.duplicate && j.open_mos) { setDup(j.open_mos); return; }
    if (!res.ok || !j.id) { setErr(j.error ?? "สร้างใบสั่งผลิตไม่สำเร็จ"); return; }
    const mo: OpenMo = { id: j.id, mo_no: j.mo_no ?? "", status: "confirmed", qty: qtyNum };
    toast.action(`สร้าง ${mo.mo_no} แล้ว (${num(qtyNum)} ชิ้น)`, "ยกเลิกใบ", () => void cancelMo(mo), { ms: 15000 });
    onCreated?.(mo);
  }, [qtyNum, skuId, due, note, fNum, toast, cancelMo, onCreated]);

  return (
    <ERPModal open onClose={onClose} size="sm" hasUnsavedChanges={dirty} title={`สั่งผลิต · ${d?.sku.code ?? code}`}
      footer={
        <div className="flex items-center gap-2">
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm">ยกเลิก</button>
          {dup?.length
            ? <SaveButton onSave={() => submit(true)} disabled={!d} label="สร้างอีกใบ" variant="primary" shortcut={false} />
            : <SaveButton onSave={() => submit(false)} disabled={!d} label="ยืนยันสั่งผลิต" />}
        </div>}>
      {failed ? <p className="py-6 text-center text-sm text-rose-600">{failed}</p> : !d ? <p className="py-6 text-center text-sm text-slate-400">กำลังโหลด…</p> : (
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-3">
            {d.sku.image ? <HoverImage url={d.sku.image} size={44} previewSize={260} alt={d.sku.code} rounded="rounded-lg" fallback="" /> : <span className="h-11 w-11 shrink-0 rounded-lg bg-slate-100" />}
            <div className="min-w-0"><div className="font-mono text-slate-800">{d.sku.code}</div><div className="truncate text-xs text-slate-500">{d.sku.name}</div></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-slate-50 px-3 py-2" title={d.shops_text ?? undefined}>
              <div className="text-[11px] text-slate-500">สต๊อกบนร้าน (หักรอส่ง){d.mismatch ? " · ร้านไม่ตรงกัน" : ""}</div>
              <div className="font-medium tabular-nums">{info?.available == null ? "ไม่รู้" : num(info.available)}</div>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <div className="text-[11px] text-slate-500">ขาย {info?.windowDays ?? 30} วัน</div>
              <div className="font-medium tabular-nums">{num(info?.sold ?? 0)} ชิ้น{info ? <span className="ml-1 text-[11px] font-normal text-slate-500">(~{one(info.perDay)}/วัน)</span> : null}</div>
            </div>
          </div>
          {dup?.length ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              มีใบสั่งผลิตที่ยังไม่ปิดอยู่แล้ว: {dup.map((m, i) => <span key={m.id}>{i ? " · " : ""}<Link href={moHref(m.id)} className="font-medium underline">{m.mo_no}</Link> ({num(m.qty)} ชิ้น)</span>)}
              <div className="mt-0.5">ถ้าจะสั่งเพิ่มจริง กด &quot;สร้างอีกใบ&quot;</div>
            </div>
          ) : null}
          <div className="rounded-lg bg-violet-50 px-3 py-2 text-xs leading-relaxed text-violet-900">
            {suggest == null ? <b className="font-medium">ข้อมูลน้อย แนะนำไม่ได้</b> : <>แนะนำสั่ง <b className="text-sm font-semibold">{num(suggest)} ชิ้น</b></>}
            <div>{info?.reason ?? "ยังไม่มียอดขายใน 30 วัน — แนะนำไม่ได้"}</div>
            {info && info.demand.inStockDays == null && <div className="text-violet-700/80">ยังไม่หักวันที่ของหมด (เริ่มเก็บประวัติสต๊อกรายวันแล้ว ครบ 7 วันจะหักให้เอง)</div>}
            {info && info.demand.outDays != null && info.demand.outDays > 0 && <div className="text-violet-700/80">หักวันที่ของหมด {info.demand.outDays} วันแล้ว (นับเฉพาะวันที่มีของ)</div>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block"><span className="text-[11px] text-slate-500">จำนวนที่สั่งผลิต</span>
              <input inputMode="numeric" value={qty} onChange={(e) => { setTouched(true); setQty(e.target.value.replace(/[^\d]/g, "")); setErr(null); }}
                className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2 tabular-nums" />
            </label>
            <label className="block"><span className="text-[11px] text-slate-500">ตัวคูณเทศกาล (เช่น 12.12 = 1.5)</span>
              <input inputMode="decimal" value={festival} onChange={(e) => setFestival(e.target.value.replace(/[^\d.]/g, ""))}
                className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2 tabular-nums" />
            </label>
            <label className="block"><span className="text-[11px] text-slate-500">กำหนดเสร็จ</span>
              <DateInput value={due} onChange={setDue} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2" />
            </label>
            <label className="block"><span className="text-[11px] text-slate-500">หมายเหตุ</span>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ไม่บังคับ" maxLength={500}
                className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2" />
            </label>
          </div>
          {err && <p className="text-xs text-rose-600">{err}</p>}
          <p className="text-[11px] text-slate-400">ยืนยันแล้วสร้างใบสั่งผลิตในเมนูผลิตทันที (สถานะยืนยันแล้ว) · ยกเลิกใบได้จากแจ้งผลมุมจอ หรือหน้าใบสั่งผลิต</p>
        </div>
      )}
    </ERPModal>
  );
}
