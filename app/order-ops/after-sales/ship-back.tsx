"use client";
// ============================================================
// 📮 กล่องเขียวใส่เลขพัสดุ + หน้าต่างส่งหลายงาน — ชุดเดียว ใช้ทั้งงานซ่อมและงานส่งของเพิ่ม (รวมแท็บ 2026-12-25)
// กติกา: ต้องมีเลขพัสดุ หรือเลือก ลูกค้ามารับเอง/แมสเซนเจอร์ ก่อนเป็น "ส่งคืนลูกค้าแล้ว" (lib/order-ops repairShipError · บังคับซ้ำที่ API)
// ของกลาง: ScanInput (ยิง/กล้อง/พิมพ์) · Choice · ERPModal
// ============================================================
import { useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ScanInput } from "@/components/scan-input";
import { Choice } from "@/components/choice";
import { DateInput } from "@/components/date-input";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { canShipFromTab } from "@/lib/after-sales-tab";
import { FOLLOWUP_KIND } from "@/lib/order-followup";
import { cleanTrackingNo, hasShipProof, REPAIR_SHIP_METHODS, repairShipError, trackingNoError, type RepairShipMethod } from "@/lib/order-ops";
import { bkkToday } from "@/lib/packing-remote";
import { Field, opsJson } from "../shared";
import { moveFollowup } from "./followup-api";

export type ShipValue = { reship_tracking_no: string; ship_back_method: string };
export type ShipRow = { id: string; kind: string; case_no?: string | null; order_no: string | null; sku: string | null; customer_name: string | null; status: string; reship_tracking_no: string | null; ship_back_method: string | null; return_date?: string | null };

/** ช่องเลขพัสดุ + ทางเลือกไม่มีเลข · เตือนเลขผิดรูปแบบ/ซ้ำงานอื่น */
export function ShipBackFields({ value, onChange, caseId, onCommit, otherCodes }: {
  value: ShipValue; onChange: (v: ShipValue) => void; caseId?: string | null;
  /** ยิง/กด Enter ใส่เลขเสร็จ (ใช้เลื่อนไปงานถัดไป) */
  onCommit?: () => void;
  /** เลขของงานอื่นในหน้าต่างเดียวกัน (เตือนซ้ำ) */
  otherCodes?: string[];
}) {
  const t = useT();
  const code = cleanTrackingNo(value.reship_tracking_no);
  const [done, setDone] = useState(!!code);          // ใส่เลขเสร็จแล้ว → โชว์เลขแทนช่องยิง
  const doneRef = useRef(done);
  const mark = (v: boolean) => { doneRef.current = v; setDone(v); };
  const [dup, setDup] = useState<string[]>([]);
  const bad = trackingNoError(code);
  const badForm = !!bad;
  useEffect(() => {
    setDup([]);
    if (!code || badForm) return;
    let live = true;
    const timer = setTimeout(() => {
      const p = new URLSearchParams({ t: "cases", tracking: code });
      if (caseId) p.set("exclude", caseId);
      opsJson<{ orders: string[] }>(`/api/order-ops?${p}`).then((r) => { if (live) setDup(r.orders); }).catch(() => {});
    }, 400);
    return () => { live = false; clearTimeout(timer); };
  }, [code, badForm, caseId]);
  const sameHere = !!code && (otherCodes ?? []).includes(code);

  return (
    <div className="space-y-2">
      <Choice<"parcel" | RepairShipMethod> use="one" collapseAt={false} collapseAtMobile={false}
        options={[{ key: "parcel", label: "ส่งพัสดุ", label_en: "Parcel" }, ...REPAIR_SHIP_METHODS]}
        value={(value.ship_back_method || "parcel") as "parcel" | RepairShipMethod}
        onChange={(k) => { if (k === (value.ship_back_method || "parcel")) return; mark(false); onChange({ reship_tracking_no: "", ship_back_method: k === "parcel" ? "" : k }); }} />
      {!value.ship_back_method && (done && code ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-base font-semibold text-slate-900">{code}</span>
          <button type="button" onClick={() => { mark(false); onChange({ reship_tracking_no: "", ship_back_method: "" }); }} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700">{t("เปลี่ยนเลข", "Change")}</button>
        </div>
      ) : (
        <div className="max-w-sm">
          <ScanInput compact autoFocus={false} placeholder={t("ยิงบาร์โค้ด หรือพิมพ์เลขพัสดุ", "Scan or type the tracking number")}
            onTextChange={(v) => { if (!doneRef.current) onChange({ reship_tracking_no: v, ship_back_method: "" }); }}
            onScan={(v) => {
              const c = cleanTrackingNo(v) ?? "";
              mark(!trackingNoError(c));
              onChange({ reship_tracking_no: c, ship_back_method: "" });
              if (!trackingNoError(c)) onCommit?.();
            }} />
        </div>
      ))}
      {bad && !value.ship_back_method && <p className="text-xs text-rose-600">{t(bad.th, bad.en)}</p>}
      {!bad && (sameHere || dup.length > 0) && (
        <p className="flex items-center gap-1 text-xs text-amber-700"><Icon name="warning" className="h-3.5 w-3.5" />
          {sameHere ? t("เลขนี้ซ้ำกับอีกงานในหน้าต่างนี้ — ยังส่งได้ถ้ารวมกล่อง", "Same number as another job here. Fine if they share a parcel.")
            : t(`เลขนี้ใช้กับงานอื่นแล้ว (${dup.join(", ")}) — ยังส่งได้ถ้ารวมกล่อง`, `Already used on another job (${dup.join(", ")}). Fine if they share a parcel.`)}
        </p>
      )}
    </div>
  );
}

/** หน้าต่างส่งคืนลูกค้า 1 งาน (ปุ่มลัดมือถือ) หรือหลายงาน (ติ๊กจากตาราง) — ใส่เลขทีละงานแล้วกดครั้งเดียว */
export function ShipBackModal({ rows, onClose, onDone }: { rows: ShipRow[]; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const ready = rows.filter((r) => canShipFromTab(r.kind, r.status));
  const skipped = rows.length - ready.length;
  const [vals, setVals] = useState<Record<string, ShipValue & { return_date: string }>>(() => Object.fromEntries(ready.map((r) => [r.id, { reship_tracking_no: r.reship_tracking_no ?? "", ship_back_method: r.ship_back_method ?? "", return_date: r.return_date || bkkToday() }])));
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const focusFrom = (i: number) => setTimeout(() => {
    for (let n = i; n < ready.length; n++) {
      const el = box.current?.querySelector<HTMLInputElement>(`[data-ship-idx="${n}"] input`);
      if (el) { el.focus(); return; }
    }
  }, 60);
  // PC: เปิดมาพร้อมยิงงานแรกเลย · มือถือไม่โฟกัส (กันคีย์บอร์ดเด้ง)
  useEffect(() => { if (window.matchMedia("(pointer: fine)").matches) focusFrom(0); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const okOf = (r: ShipRow) => hasShipProof(vals[r.id]) && !trackingNoError(vals[r.id].reship_tracking_no);
  const missing = ready.filter((r) => !okOf(r)).length;
  const patchApi = (body: Record<string, unknown>) => opsJson<{ updated: number; results: { id: string; ok: boolean; error?: string; error_en?: string }[] }>("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "cases", ...body }) });

  const submit = async () => {
    const err = ready.map((r) => repairShipError(r, { ...vals[r.id], status: "shipped_back" })).find(Boolean);
    if (err) { toast.error(t(err.th, err.en)); return; }
    setSaving(true);
    try {
      const repairs = ready.filter((x) => x.kind !== FOLLOWUP_KIND);
      const results: { id: string; ok: boolean; error?: string; error_en?: string }[] = repairs.length ? (await patchApi({ ids: repairs.map((x) => x.id), patch: { status: "shipped_back" }, per_id: vals })).results : [];
      for (const f of ready.filter((x) => x.kind === FOLLOWUP_KIND)) {
        results.push(await moveFollowup(f.id, "shipped", vals[f.id]).then(() => ({ id: f.id, ok: true }), (e: Error) => ({ id: f.id, ok: false, error: e.message })));
      }
      const failed = results.filter((x) => !x.ok);
      const okIds = new Set(results.filter((x) => x.ok).map((x) => x.id));
      if (failed.length) toast.error(t(`ไม่สำเร็จ ${failed.length} งาน: ${failed[0].error ?? ""}`, `${failed.length} failed: ${failed[0].error_en ?? failed[0].error ?? ""}`));
      if (okIds.size) toast.undo(t(`ส่งแล้ว ${okIds.size} งาน`, `${okIds.size} shipped`), async () => {
        for (const p of ready.filter((x) => okIds.has(x.id))) {
          await (p.kind === FOLLOWUP_KIND ? moveFollowup(p.id, p.status, { reship_tracking_no: p.reship_tracking_no ?? "", ship_back_method: p.ship_back_method ?? "" }) as Promise<unknown> : patchApi({ id: p.id, patch: { status: p.status, reship_tracking_no: p.reship_tracking_no, ship_back_method: p.ship_back_method, return_date: p.return_date ?? null } })).catch((e) => toast.error((e as Error).message));
        }
        onDone();
      });
      onDone();
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <ERPModal open onClose={onClose} size="lg" defaultExpanded={false} storageKey="order-ops-ship-back" hasUnsavedChanges={touched}
      title={t(`ใส่เลขพัสดุ ${ready.length} งาน`, `Ship ${ready.length} job${ready.length === 1 ? "" : "s"}`)}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">{missing ? t(`ยังไม่มีเลขพัสดุ ${missing} งาน`, `${missing} still need a tracking number`) : t("ครบทุกงานแล้ว", "All set")}</span>
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => void submit()} disabled={saving || !ready.length || missing > 0} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? t("กำลังบันทึก…", "Saving…") : t("ส่งแล้ว", "Mark shipped")}</button>
        </div>
      }>
      <div ref={box} className="space-y-3">
        {skipped > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{t(`ข้าม ${skipped} งานที่ส่ง/ยกเลิกไปแล้ว หรือยังไม่เข้าคิวแพ็ก`, `Skipping ${skipped} already shipped, cancelled, or not in the packing queue`)}</p>}
        {ready.map((r, i) => (
          <div key={r.id} data-ship-idx={i} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
            <div className="mb-2 flex flex-wrap items-baseline gap-x-2 text-xs text-slate-600"><span className="font-mono text-sm font-medium text-slate-900">{r.case_no ?? r.order_no}</span><span>{[r.case_no ? r.order_no : null, r.sku, r.customer_name].filter(Boolean).join(" · ")}</span></div>
            <ShipBackFields value={vals[r.id]} caseId={r.id} onCommit={() => focusFrom(i + 1)}
              otherCodes={ready.filter((x) => x.id !== r.id).map((x) => cleanTrackingNo(vals[x.id].reship_tracking_no)).filter((x): x is string => !!x)}
              onChange={(v) => { setTouched(true); setVals((m) => ({ ...m, [r.id]: { ...m[r.id], ...v } })); }} />
            {r.kind !== FOLLOWUP_KIND && <div className="mt-2 max-w-[12rem]"><Field label={t("วันที่ส่งกลับ", "Ship-back date")}><DateInput value={vals[r.id].return_date} onChange={(d) => { setTouched(true); setVals((m) => ({ ...m, [r.id]: { ...m[r.id], return_date: d } })); }} /></Field></div>}
          </div>
        ))}
      </div>
    </ERPModal>
  );
}
