"use client";

// ============================================================
// 🖨 ตรวจก่อนพิมพ์ใบสลัก (หลายออเดอร์) — เปิดจากปุ่ม "พิมพ์ใบสลัก" ในแถบเลือกหลายแถว หน้าคำสั่งพิเศษ & การ์ด
// เจ้าของเลือก 2026-12-08 (widget รอบ 2 แบบ B + ข้อ 1-6):
//   ซ้าย = ทุกรายการสลักของออเดอร์ที่เลือก (รวมที่ยังไม่มีคำสั่ง) แก้ชื่อ/รูปแบบ/ตำแหน่งได้หลายรายการพร้อมกัน
//   ขวา = ใบสลักจริงของรายการที่กำลังแก้ (ของกลาง EngraveSheet ตัวเดียวกับหน้าพิมพ์) · มือถือ = ตัวอย่างใต้แต่ละรายการ
//   1 ยังไม่มีคำสั่ง → สร้างให้ตอนบันทึก (เดารูปแบบ/ตำแหน่งจากรหัสสินค้า) · 2 ดึงชื่อจากหมายเหตุลูกค้า (ติดป้ายให้ตรวจ)
//   4 พิมพ์การ์ดของออเดอร์ไปด้วย · 5 แจ้งผลมุมจอมีปุ่มย้อนกลับ (ลบคำสั่งที่เพิ่งสร้างลงถังขยะ + คืนชื่อเดิม)
//   6 ตัวที่เครื่องสลักทำไม่ได้ = แดงทันที และไม่บันทึก/ไม่พิมพ์รายการนั้น
// ไม่มีชื่อ = ไม่สร้างคำสั่ง/ไม่พิมพ์ (ข้ามไป) — ใส่ชื่อทีหลังได้จากหน้ารายการตามเดิม
// ============================================================

import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { EngraveSheet } from "@/components/engrave-sheet";
import { EngraveLookImage, useAttachRealLook, useEngraveLooks } from "@/components/engrave-look";
import { engraveLookReady } from "@/lib/engrave-look";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { useMediaQuery } from "@/lib/use-media-query";
import { extractEngraveText } from "@/lib/gift-card-design";
import { ENGRAVE_MAX_CHARS, ENGRAVE_POSITIONS, ENGRAVE_POSITION_EN, ENGRAVE_TYPES, ENGRAVE_TYPE_EN, guessEngraveFromNote, invalidEngraveChars, splitEngraveChars } from "@/lib/order-ops";

/** ข้อมูลแถวที่หน้ารายการส่งมา (เฉพาะส่วนที่ใช้) */
export type EngravePreviewRow = {
  id: string; order_no: string | null; customer_name: string | null; platform: string | null; note: string | null;
  kind: { engrave: boolean };
  cards: { id: string }[];
  instructions: { id: string; engrave: boolean; engrave_text: string | null; engrave_type: string | null; engrave_position: string | null; sku?: string | null }[];
  engrave: { items: { sku_code: string | null; qty: number; decoded: { type: string | null; position: string | null } | null }[] };
};

type Line = {
  key: string; rowId: string; order_no: string; customer: string; platform: string; sku: string; qty: number; note: string | null;
  insId: string | null;
  text: string; type: string; position: string; font: string | null;
  /** ค่าเดิมของคำสั่งที่มีอยู่ (ไว้ดูว่าแก้ไหม + ย้อนกลับ) */
  orig: { text: string; type: string; position: string } | null;
  /** ที่มาของค่าที่เติมให้ — ป้ายให้คนตรวจ */
  from: string[];
};

const DEFAULT_TYPE = ENGRAVE_TYPES[0];
const DEFAULT_POS = ENGRAVE_POSITIONS[0];

function buildLines(rows: EngravePreviewRow[]): { lines: Line[]; skipped: number } {
  const lines: Line[] = [];
  let skipped = 0;
  for (const r of rows) {
    if (r.id.startsWith("card:")) { skipped++; continue; }
    const base = { rowId: r.id, order_no: r.order_no ?? "", customer: r.customer_name ?? "", platform: r.platform ?? "", note: r.note };
    const engIns = r.instructions.filter((i) => i.engrave);
    if (engIns.length) {
      for (const i of engIns) {
        const o = { text: i.engrave_text ?? "", type: i.engrave_type || DEFAULT_TYPE, position: i.engrave_position || DEFAULT_POS };
        lines.push({ ...base, key: i.id, insId: i.id, sku: i.sku ?? "", qty: 1, ...o, font: null, orig: o, from: [tr("คำสั่งเดิม", "Existing instruction")] });
      }
      continue;
    }
    if (!r.engrave.items.length && !r.kind.engrave) { skipped++; continue; }
    // ยังไม่มีคำสั่ง: 1 สินค้าสลัก = 1 รายการ · ชื่อจากหมายเหตุลูกค้า (ใส่ให้รายการแรกเท่านั้น กันชื่อเดียวไปซ้ำทุกชิ้น)
    const g = guessEngraveFromNote(r.note);
    const noteText = (g.text || extractEngraveText(r.note) || "").trim();
    const items = r.engrave.items.length ? r.engrave.items : [{ sku_code: null, qty: 1, decoded: null }];
    items.forEach((it, idx) => {
      const from: string[] = [];
      const text = idx === 0 ? noteText : "";
      if (text) from.push(tr("ดึงจากหมายเหตุ", "From customer note"));
      const type = it.decoded?.type || g.type || DEFAULT_TYPE;
      const position = it.decoded?.position || g.position || DEFAULT_POS;
      if (it.decoded?.type || it.decoded?.position) from.push(tr("เดาจากรหัสสินค้า", "Guessed from SKU"));
      lines.push({ ...base, key: `${r.id}:${idx}`, insId: null, sku: it.sku_code ?? "", qty: it.qty || 1, text, type, position, font: null, orig: null, from: from.length ? from : [tr("ยังไม่มีคำสั่ง", "No instruction yet")] });
    });
  }
  return { lines, skipped };
}

async function jsonOrThrow<T>(res: Response): Promise<T> {
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(j.error || tr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "Save failed. Please try again.")), { status: res.status, body: j });
  return j;
}

export function EngravePrintPreview({ open, rows, canEdit, onClose, onSaved }: {
  open: boolean; rows: EngravePreviewRow[]; canEdit: boolean;
  onClose: () => void;
  /** บันทึกแล้ว (มีคำสั่งสร้าง/แก้) → หน้ารายการโหลดใหม่ */
  onSaved: () => void;
}) {
  const toast = useToast();
  const t = useT();
  const narrow = useMediaQuery("(max-width: 767px)");
  const [lines, setLines] = useState<Line[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [cur, setCur] = useState(0);
  const [specials, setSpecials] = useState<string[]>([]);
  const [withCards, setWithCards] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const b = buildLines(rows);
    setLines(b.lines); setSkipped(b.skipped); setCur(0); setWithCards(true);
    // ฟอนต์ของคำสั่งที่มีอยู่ (ตัวอย่างต้องตรงกับที่พิมพ์) + ตัวพิเศษที่เครื่องทำได้
    const ids = b.lines.map((l) => l.insId).filter((x): x is string => !!x);
    if (ids.length) {
      apiFetch(`/api/order-ops?t=instructions&ids=${ids.join(",")}&page_size=200`).then((r) => r.json())
        .then((j: { rows?: { id: string; engrave_font: string | null }[] }) => {
          const f = new Map((j.rows ?? []).map((x) => [x.id, x.engrave_font]));
          setLines((ls) => ls.map((l) => (l.insId && f.get(l.insId) ? { ...l, font: f.get(l.insId) ?? null } : l)));
        }).catch(() => {});
    }
    apiFetch("/api/order-ops?t=options").then((r) => r.json())
      .then((j: { options?: { kind: string; label: string; is_active: boolean }[] }) => setSpecials((j.options ?? []).filter((o) => o.kind === "engrave_special" && o.is_active).map((o) => o.label)))
      .catch(() => {});
  }, [open, rows]);

  const status = (l: Line) => {
    const txt = l.text.trim();
    if (!txt) return { ok: false, msg: t("ยังไม่มีชื่อ · ไม่พิมพ์", "No name yet · won't print") };
    const bad = invalidEngraveChars(txt, specials);
    // ธงแดง (ข้อเสนอ 2 · 2026-12-20): ระบบไม่ตัดเอง — ต้องทักลูกค้าก่อน ไม่พิมพ์บรรทัดนี้
    if (bad.length) return { ok: false, msg: t(`รอลูกค้าตอบ · เครื่องสลักทำไม่ได้: ${bad.join(" ")} · ไม่พิมพ์`, `Ask customer · machine can't engrave: ${bad.join(" ")} · won't print`) };
    if (splitEngraveChars(txt).join("").length < txt.length) return { ok: false, msg: t(`ยาวเกิน ${ENGRAVE_MAX_CHARS} ตัว`, `Over ${ENGRAVE_MAX_CHARS} characters`) };
    return { ok: true, msg: "" };
  };
  const ready = lines.filter((l) => status(l).ok);
  const dirty = lines.some((l) => (l.orig ? l.text !== l.orig.text || l.type !== l.orig.type || l.position !== l.orig.position : !!l.text.trim()));
  const cardIds = useMemo(() => {
    const rowIds = new Set(ready.map((l) => l.rowId));
    return rows.filter((r) => rowIds.has(r.id)).flatMap((r) => r.cards.map((c) => c.id));
  }, [ready, rows]);

  const patch = (i: number, p: Partial<Line>) => { setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l))); setCur(i); };

  /** บันทึกรายการที่พร้อม: ใหม่ → สร้างคำสั่ง · เดิมที่แก้ → แก้ · คืน id ที่จะพิมพ์ */
  const save = async (): Promise<string[] | null> => {
    const created: string[] = [];
    const reverted: { id: string; patch: { engrave_text: string; engrave_type: string; engrave_position: string } }[] = [];
    const printIds: string[] = [];
    const errors: string[] = [];
    for (const l of ready) {
      const text = l.text.trim();
      const fields = { engrave: true, engrave_text: text, engrave_type: l.type, engrave_position: l.position };
      try {
        if (l.insId) {
          const changed = !l.orig || text !== l.orig.text || l.type !== l.orig.type || l.position !== l.orig.position;
          if (changed && canEdit) {
            await jsonOrThrow(await apiFetch("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "instructions", id: l.insId, patch: fields }) }));
            if (l.orig) reverted.push({ id: l.insId, patch: { engrave_text: l.orig.text, engrave_type: l.orig.type, engrave_position: l.orig.position } });
          }
          printIds.push(l.insId);
          continue;
        }
        if (!canEdit) continue;
        const body = { t: "instructions", order_no: l.order_no, platform: l.platform, customer_name: l.customer, platform_order_id: l.rowId, sku: l.sku, ...fields, note: l.note ? `ลูกค้าเขียน: ${l.note.slice(0, 480)}` : "" };
        try {
          const j = await jsonOrThrow<{ row: { id: string } }>(await apiFetch("/api/order-ops", { method: "POST", body: JSON.stringify(body) }));
          created.push(j.row.id); printIds.push(j.row.id);
        } catch (e) {
          // ออเดอร์+สินค้านี้มีคำสั่งอยู่แล้ว (เช่นอีกคนเพิ่งสร้าง) → แก้ใบเดิมแทน
          const ex = (e as { body?: { existing_id?: string } }).body?.existing_id;
          if (!ex) throw e;
          await jsonOrThrow(await apiFetch("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "instructions", id: ex, patch: fields }) }));
          printIds.push(ex);
        }
      } catch (e) { errors.push(`${l.order_no}: ${(e as Error).message}`); }
    }
    if (created.length || reverted.length) {
      onSaved();
      toast.undo(t(
        `บันทึกแล้ว${created.length ? ` · สร้างคำสั่งใหม่ ${created.length}` : ""}${reverted.length ? ` · แก้ ${reverted.length}` : ""}`,
        `Saved${created.length ? ` · ${created.length} new instructions` : ""}${reverted.length ? ` · ${reverted.length} edited` : ""}`,
      ), async () => {
        if (created.length) await apiFetch("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "instructions", ids: created }) });
        for (const r of reverted) await apiFetch("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "instructions", id: r.id, patch: r.patch }) });
        onSaved();
      }, { ms: 10000 });
    }
    if (errors.length) { toast.error(t(`บันทึกไม่ได้ ${errors.length} รายการ — ${errors[0]}`, `Couldn't save ${errors.length} items — ${errors[0]}`)); return printIds.length ? printIds : null; }
    return printIds;
  };

  const run = async (print: boolean) => {
    if (!ready.length) { toast.warning(t("ยังไม่มีรายการที่พร้อมพิมพ์ — ใส่ชื่อที่จะสลักก่อน", "Nothing ready to print — enter the name to engrave first")); return; }
    // เปิดหน้าต่างพิมพ์ไว้ก่อนในจังหวะกดปุ่ม (ถ้ารอบันทึกเสร็จค่อยเปิด เบราว์เซอร์จะบล็อก)
    const w = print ? window.open("about:blank", "_blank") : null;
    setBusy(true);
    try {
      const ids = await save();
      if (!ids?.length) { w?.close(); return; }
      if (print) {
        const url = `/print/engrave-sheets?ids=${ids.join(",")}${withCards && cardIds.length ? `&cards=${cardIds.join(",")}` : ""}`;
        if (w) w.location.href = url; else window.open(url, "_blank");
      }
      onClose();
    } finally { setBusy(false); }
  };

  const line = lines[cur] ?? null;
  // 👁 รูปจริงข้างใบ (ตามสวิตช์ "แนบรูปจริง" ของหน้าพิมพ์ · ข้อเสนอ 4 · 2026-12-12)
  const [attach] = useAttachRealLook();
  const { looks } = useEngraveLooks(open && attach && !narrow && line?.sku ? [line.sku] : []);
  const lineLook = line?.sku ? looks[line.sku.trim()] : null;
  const field = "h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm disabled:bg-slate-50";
  const missing = lines.length - ready.length;

  return (
    <ERPModal open={open} onClose={onClose} title={t(`ตรวจก่อนพิมพ์ใบสลัก · ${lines.length} รายการ · พร้อม ${ready.length}`, `Check before printing engrave sheets · ${lines.length} items · ${ready.length} ready`)} size="xl" storageKey="order-ops-engrave-preview"
      hasUnsavedChanges={dirty && !busy} closeOnBackdrop={false}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {cardIds.length > 0 && (
            <label className="mr-auto inline-flex items-center gap-1.5 text-sm text-slate-700"><input type="checkbox" checked={withCards} onChange={(e) => setWithCards(e.target.checked)} /> <Icon value="i:gift-card" /> {t("พิมพ์การ์ดด้วย", "Also print cards")} ({cardIds.length})</label>
          )}
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          {canEdit && <button type="button" disabled={busy} onClick={() => void run(false)} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">{t("บันทึกอย่างเดียว", "Save only")}</button>}
          <button type="button" disabled={busy} onClick={() => void run(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"><Icon value="i:printer" /> {busy ? t("กำลังบันทึก…", "Saving…") : canEdit ? t(`บันทึกแล้วพิมพ์ ${ready.length} ใบ`, `Save & print ${ready.length} sheets`) : t(`พิมพ์ ${ready.length} ใบ`, `Print ${ready.length} sheets`)}</button>
        </div>
      }>
      {!lines.length ? (
        <p className="py-8 text-center text-sm text-slate-500">{t("ออเดอร์ที่เลือกไม่มีงานสลักชื่อ", "The selected orders have no name engraving")}</p>
      ) : (
        <div className="space-y-2">
          {(missing > 0 || skipped > 0) && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
              {missing > 0 && t(`${missing} รายการยังไม่พร้อม (ไม่มีชื่อ / มีตัวที่สลักไม่ได้) — แก้ตรงนี้ได้เลย ไม่งั้นจะข้ามตอนพิมพ์`, `${missing} items not ready (no name / characters that can't be engraved) — fix them here, or they'll be skipped when printing`)}
              {missing > 0 && skipped > 0 && " · "}
              {skipped > 0 && t(`ข้าม ${skipped} แถวที่ไม่มีงานสลัก`, `Skipped ${skipped} rows with no engraving`)}
            </p>
          )}
          {!canEdit && <p className="text-[12px] text-slate-500">{t("คุณไม่มีสิทธิ์แก้คำสั่ง — พิมพ์ได้เฉพาะรายการที่มีคำสั่งและชื่อแล้ว", "You can't edit instructions — only items that already have an instruction and a name can be printed")}</p>}
          <div className={narrow ? "space-y-2" : "grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-3"}>
            <div className="space-y-2">
              {lines.map((l, i) => {
                const st = status(l);
                const on = !narrow && i === cur;
                return (
                  <div key={l.key} onClick={() => setCur(i)} className={`cursor-pointer rounded-lg border bg-white p-2.5 ${on ? "border-sky-400 ring-2 ring-sky-200" : st.ok ? "border-slate-200" : "border-rose-300"}`}>
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[12px]">
                      <span className="font-mono font-medium text-slate-800">{l.order_no}</span>
                      <span className="text-slate-500">{[l.customer, l.sku, l.qty > 1 ? `×${l.qty}` : ""].filter(Boolean).join(" · ")}</span>
                      {l.from.map((f) => <span key={f} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{f}</span>)}
                      {!st.ok && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">{st.msg}</span>}
                    </div>
                    <div className={narrow ? "grid grid-cols-2 gap-1.5" : "grid grid-cols-[1.6fr_1fr_1fr] gap-1.5"}>
                      <input value={l.text} disabled={!canEdit} onFocus={() => setCur(i)} onChange={(e) => patch(i, { text: e.target.value })} placeholder={t("ชื่อที่จะสลัก", "Name to engrave")} aria-label={t(`ชื่อที่จะสลัก ${l.order_no}`, `Name to engrave ${l.order_no}`)} className={`${field} ${narrow ? "col-span-2" : ""} ${!st.ok && l.text ? "border-rose-300" : ""}`} />
                      <select value={l.type} disabled={!canEdit} onFocus={() => setCur(i)} onChange={(e) => patch(i, { type: e.target.value })} aria-label={t("รูปแบบสลัก", "Engrave style")} className={field}>
                        {ENGRAVE_TYPES.map((x) => <option key={x} value={x}>{t(x, ENGRAVE_TYPE_EN[x])}</option>)}
                      </select>
                      <select value={l.position} disabled={!canEdit} onFocus={() => setCur(i)} onChange={(e) => patch(i, { position: e.target.value })} aria-label={t("ตำแหน่งสลัก", "Engrave position")} className={field}>
                        {ENGRAVE_POSITIONS.map((x) => <option key={x} value={x}>{t(x, ENGRAVE_POSITION_EN[x])}</option>)}
                      </select>
                    </div>
                    {narrow && <div className="mt-2 overflow-hidden" style={{ zoom: 0.42 }}><EngraveSheet r={{ order_no: l.order_no, engrave_text: l.text, engrave_type: l.type, engrave_position: l.position, engrave_font: l.font }} specials={specials} /></div>}
                  </div>
                );
              })}
            </div>
            {!narrow && line && (
              <div className="sticky top-0 self-start">
                <p className="mb-1 text-[12px] text-slate-500">{t("ตัวอย่างที่จะพิมพ์", "Print preview")} · {line.order_no}</p>
                <div className={`overflow-hidden rounded-lg border border-slate-200 bg-white p-2 ${status(line).ok ? "" : "opacity-60"}`}>
                  <div style={{ zoom: 0.62 }}><EngraveSheet r={{ order_no: line.order_no, engrave_text: line.text, engrave_type: line.type, engrave_position: line.position, engrave_font: line.font }} specials={specials}
                    aside={lineLook && engraveLookReady(lineLook) ? <EngraveLookImage look={lineLook} text={line.text} type={line.type} position={line.position} font={line.font} className="w-full" bare /> : undefined} /></div>
                </div>
                {!status(line).ok && <p className="mt-1 text-[12px] text-rose-600">{status(line).msg}</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </ERPModal>
  );
}
