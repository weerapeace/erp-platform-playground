"use client";
/**
 * จัดเรียง SKU ลูก + รันรหัสใหม่ (เจ้าของเลือก 2026-12-14 ข้อ 1-4) — ใช้ในตาราง SKU ลูก (RelationOne2Many)
 *   • ลากสลับลำดับ (มือถือใช้ปุ่มขึ้น/ลง) → ลำดับบันทึกที่ skus_v2.sort_order
 *   • SKU ที่ "ใช้แล้ว" (สต๊อก/ออเดอร์/ลงร้าน/ใบซื้อ — /api/skus/usage) ล็อกรหัสเดิม ย้ายตำแหน่งได้ · ตัวอื่นรันเลขที่ว่างต่อ ข้ามเลขที่ล็อก
 *   • รหัสที่ไม่ใช่แบบ <รุ่น>-<เลข> ถือว่าล็อก (ไม่เดาเลขให้)
 *   • บันทึกผ่าน /api/skus/renumber (สิทธิ์ products.edit · audit · BOM เปลี่ยนตามเอง) · ย้อนกลับ = ปุ่มในแจ้งผลมุมจอ
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { HoverPreview } from "@/components/hover-image";

type Row = Record<string, unknown>;
type Item = { id: string; code: string; name: string; img: string | null; locked: boolean; why: string };

// รูปปก (cover) ของ SKU ลูก — ใช้ฟิลด์รูปของตาราง ถ้าไม่ได้ส่งมา ไล่หาช่องรูปที่มีค่า
const IMG_KEYS = ["cover_image_r2_key", "image_key", "cover_url", "image_url", "cover_image", "image", "thumbnail_url", "photo_url"];
const imgUrl = (v: unknown) => {
  const s = v == null ? "" : String(v);
  if (!s) return null;
  return /^(https?:|\/|data:)/.test(s) ? s : `/api/r2-image?key=${encodeURIComponent(s)}`;
};
const sortOrderOf = (r: Row) => {
  const n = Number(r.sort_order);
  return r.sort_order == null || r.sort_order === "" || !Number.isFinite(n) ? Infinity : n;
};

export function ChildReorderModal({ rows, parentId, parentCode, titleField, imageField, nameField = "color_th", onDone, onClose }: {
  rows: Row[]; parentId: string; parentCode: string; titleField: string; imageField?: string; nameField?: string;
  onDone: () => void; onClose: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const prefix = `${parentCode.toUpperCase()}-`;
  // เปิดมา = ลำดับที่จัดไว้ (sort_order) · ตัวที่ยังไม่เคยจัดไปท้าย เรียงตามรหัส — ไม่เรียงแบบอื่นเอง (เจ้าของสั่ง 2026-12-14)
  const start = useMemo<Item[]>(() => [...rows]
    .sort((a, b) => (sortOrderOf(a) - sortOrderOf(b)) || String(a[titleField] ?? "").localeCompare(String(b[titleField] ?? ""), undefined, { numeric: true }))
    .map((r) => {
      const key = imageField && r[imageField] ? imageField : IMG_KEYS.find((k) => r[k] != null && r[k] !== "");
      return {
        id: String(r.id), code: String(r[titleField] ?? ""), name: String(r[nameField] ?? r.color ?? r.name_th ?? ""),
        img: key ? imgUrl(r[key]) : null, locked: true, why: "",
      };
    }), [rows, titleField, nameField, imageField]);
  const [items, setItems] = useState<Item[]>(start);
  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);

  // เช็กทีละตัวว่าใช้แล้วไหม (ครั้งละ 4)
  useEffect(() => {
    let off = false;
    (async () => {
      const res = new Map<string, string>();
      const list = [...start];
      const work = async () => {
        for (;;) {
          const it = list.shift(); if (!it) return;
          const m = /^(.*)-(\d+)$/.exec(it.code.toUpperCase());
          if (!m || `${m[1]}-` !== prefix) { res.set(it.id, tr("รหัสพิเศษ", "Custom code")); continue; }
          try {
            const j = await apiFetch(`/api/skus/usage?id=${encodeURIComponent(it.id)}`).then((r) => r.json());
            const u = j?.data as { used?: boolean; refs?: { label: string }[] } | null;
            res.set(it.id, u?.used ? (u.refs?.map((x) => x.label).slice(0, 2).join(" · ") || tr("มีสต๊อก", "Has stock")) : "");
          } catch { res.set(it.id, tr("เช็กไม่ได้", "Couldn't check")); }
        }
      };
      await Promise.all([work(), work(), work(), work()]);
      if (off) return;
      setItems((p) => p.map((x) => ({ ...x, locked: !!res.get(x.id), why: res.get(x.id) ?? "" })));
      setChecking(false);
    })();
    return () => { off = true; };
  }, [start, prefix]);

  // รหัสใหม่ตามลำดับ — ล็อก = คงเดิม · ที่เหลือรันเลขที่ว่าง ข้ามเลขที่ล็อก
  const width = useMemo(() => Math.max(2, ...start.map((x) => /-(\d+)$/.exec(x.code)?.[1].length ?? 2)), [start]);
  const plan = useMemo(() => {
    const taken = new Set(items.filter((x) => x.locked).map((x) => x.code.toUpperCase()));
    let n = 1;
    return items.map((x) => {
      if (x.locked) return { ...x, next: x.code };
      let c = `${prefix}${String(n).padStart(width, "0")}`;
      while (taken.has(c)) { n++; c = `${prefix}${String(n).padStart(width, "0")}`; }
      n++;
      return { ...x, next: c };
    });
  }, [items, prefix, width]);
  const codeChanges = plan.filter((x) => x.next.toUpperCase() !== x.code.toUpperCase()).length;
  const orderChanged = items.some((x, i) => x.id !== start[i]?.id);
  const dirty = codeChanges > 0 || orderChanged;

  const move = (from: number, to: number) => setItems((p) => {
    if (to < 0 || to >= p.length || from === to) return p;
    const n = [...p]; const [m] = n.splice(from, 1); n.splice(to, 0, m); return n;
  });

  const post = (list: { id: string; code: string }[]) => apiFetch("/api/skus/renumber", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_id: parentId, items: list }),
  }).then(async (r) => ({ ok: r.ok, j: await r.json().catch(() => ({})) }));

  const save = async () => {
    setSaving(true);
    const before = start.map((x) => ({ id: x.id, code: x.code }));
    const { ok, j } = await post(plan.map((x) => ({ id: x.id, code: x.next })));
    setSaving(false);
    if (!ok) { toast.error(String(j?.error ?? tr("บันทึกไม่สำเร็จ", "Couldn't save"))); return; }
    onDone(); onClose();
    toast.undo(tr(`จัดเรียงแล้ว · เปลี่ยนรหัส ${codeChanges} ตัว`, `Reordered · ${codeChanges} code${codeChanges === 1 ? "" : "s"} changed`), async () => {
      const r = await post(before);
      if (!r.ok) toast.error(String(r.j?.error ?? tr("ย้อนกลับไม่สำเร็จ", "Couldn't undo")));
      onDone();
    }, { ms: 10000 });
  };

  return (
    <ERPModal open onClose={onClose} size="md" title={t("จัดเรียง SKU ลูก", "Reorder child SKUs")}
      description={t("ลากสลับลำดับ แล้วรหัสจะรันใหม่ตามลำดับ · ตัวที่ใช้แล้วคงรหัสเดิม", "Drag to reorder; codes are renumbered in order · used SKUs keep their code")}
      hasUnsavedChanges={dirty}
      footer={
        <div className="flex items-center gap-2 w-full flex-wrap">
          <span className="text-[12px] text-slate-500">
            {checking ? t("กำลังเช็กว่าตัวไหนใช้แล้ว…", "Checking which SKUs are in use…")
              : t(`เปลี่ยนรหัส ${codeChanges} ตัว · ล็อก ${items.filter((x) => x.locked).length} ตัว`, `${codeChanges} code changes · ${items.filter((x) => x.locked).length} locked`)}
          </span>
          <span className="flex-1" />
          <button type="button" onClick={() => setItems(start.map((s) => items.find((x) => x.id === s.id) ?? s))} disabled={!orderChanged}
            className="h-9 px-3 text-[13px] rounded-lg text-slate-500 hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1"><Icon name="arrow-back-up" size={13} />{t("คืนลำดับเดิม", "Reset order")}</button>
          <button type="button" onClick={onClose} className="h-9 px-3 text-[13px] rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={checking || saving || !dirty} onClick={() => void save()}
            className="h-9 px-4 text-[13px] rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50">
            {saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึกลำดับ + รหัสใหม่", "Save order and codes")}
          </button>
        </div>
      }>
      <div className="space-y-1.5">
        {plan.map((x, i) => {
          const changed = x.next.toUpperCase() !== x.code.toUpperCase();
          return (
            <div key={x.id} draggable onDragStart={() => setDragId(x.id)} onDragEnd={() => setDragId(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); const from = items.findIndex((y) => y.id === dragId); move(from, i); setDragId(null); }}
              className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border text-[13px] cursor-grab ${dragId === x.id ? "opacity-40" : ""} ${x.locked ? "bg-slate-50 border-slate-200" : "bg-white border-slate-200"}`}>
              <Icon name="grip-vertical" size={14} className="text-slate-300 shrink-0" />
              <span className="w-5 text-[11px] text-slate-400 tabular-nums">{i + 1}</span>
              {x.img ? (
                <HoverPreview url={x.img} previewW={280}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={x.img} alt="" draggable={false} loading="lazy" className="w-10 h-10 rounded-md object-cover border border-slate-200 bg-slate-50 shrink-0" />
                </HoverPreview>
              ) : (
                <span className="w-10 h-10 rounded-md border border-dashed border-slate-200 bg-slate-50 shrink-0 inline-flex items-center justify-center text-slate-300" title={t("ยังไม่มีรูปปก", "No cover image")}>
                  <Icon name="photo" size={14} />
                </span>
              )}
              <span className="flex-1 min-w-0 truncate text-slate-700">
                {x.name || "—"}
                {x.locked && !checking && <span className="ml-1.5 inline-flex items-center gap-0.5 h-5 px-1.5 rounded-full bg-amber-50 border border-amber-200 text-[10.5px] text-amber-800" title={x.why}>
                  <Icon name="lock" size={10} />{t("ใช้แล้ว", "In use")}</span>}
              </span>
              <span className="text-right whitespace-nowrap">
                {changed && <span className="text-[11px] text-slate-400 line-through mr-1">{x.code}</span>}
                <span className={changed ? "text-indigo-700 font-medium" : "text-slate-600"}>{x.next}</span>
              </span>
              <span className="flex flex-col">
                <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0} title={t("ขึ้น", "Move up")}
                  className="h-4 w-5 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon name="chevron-up" size={12} /></button>
                <button type="button" onClick={() => move(i, i + 1)} disabled={i === plan.length - 1} title={t("ลง", "Move down")}
                  className="h-4 w-5 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon name="chevron-down" size={12} /></button>
              </span>
            </div>
          );
        })}
      </div>
    </ERPModal>
  );
}
