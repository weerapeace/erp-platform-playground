"use client";

// ============================================================
// 📸 แคปแชท → คำสั่งพิเศษ — ป๊อปตรวจก่อนบันทึก (เจ้าของเลือกแบบ B + ข้อเสนอ 1-4 · 2026-12-15) · คู่มือ docs/chat-capture.md
// เปิดจาก: แอปปุ่มลัดบนเครื่อง (/order-ops/instructions?capture=<id>) หรือปุ่ม "จากรูปแชท" ในหน้าคำสั่งพิเศษ (วาง/เลือกรูปเอง)
// ใช้ของกลาง: ฟอร์มคำสั่งพิเศษเดิม (InstructionForm · overlay/aside/saveGate) · ERPModal · ImageLightbox · toast.undo
// กติกา: AI อ่าน → เติมฟอร์ม · ชื่อสลักติดธงตัวที่อ่านพลาดง่าย · ต้องติ๊ก "ตรวจตัวสะกดแล้ว" ก่อนบันทึกทุกครั้ง
//        ออเดอร์มีคำสั่งแล้ว = แก้ใบเดิม (ไม่สร้างซ้ำ) · พิมพ์ใบสลักไปแล้ว + ชื่อเปลี่ยน = เตือนแดงให้แจ้งฝ่ายผลิตหยุดก่อน
// ============================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AiPriceTag } from "@/components/ai-price-tag";
import { ERPModal } from "@/components/modal";
import { LoadingState } from "@/components/state-views";
import { ImageLightbox } from "@/components/image-lightbox";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import {
  CAPTURE_MAX_BYTES, CAPTURE_MAX_IMAGES, captureToPrefill, confusableHits, engraveChangeAfterPrint, nameFlag,
  type CaptureName, type CaptureResult,
} from "@/lib/chat-capture";
import { opsJson, type OptionRow } from "./shared";
import { InstructionForm, type Ins, type InsPrefill } from "./instruction-form";

type CapImage = { n: number; mime: string; size: number; at: string };
type Capture = { id: string; status: string; images: CapImage[]; read_images: number; result: CaptureResult | null; error: string | null; order_no: string | null; instruction_ids: string[] };
type Existing = { id: string; sku: string | null; engrave: boolean; engrave_text: string | null; status: string; printed: number; last_printed_at: string | null };
type Loaded = { capture: Capture; order: { id: string; order_no: string } | null; existing: Existing[] };

/** รูปใหญ่เกินที่เว็บรับ → ย่อเป็น JPEG (ข้อความในแชทยังอ่านชัด) */
async function shrinkIfNeeded(file: Blob): Promise<Blob> {
  if (file.size <= CAPTURE_MAX_BYTES * 0.9) return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / bmp.width);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  for (const q of [0.9, 0.8, 0.7]) {
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", q));
    if (b && b.size <= CAPTURE_MAX_BYTES * 0.9) return b;
  }
  throw new Error("รูปใหญ่เกินไป");
}

/** ชื่อสลัก + ไฮไลต์ตัวที่ควรเทียบกับรูป (แดง = AI บอกไม่ชัด · เหลือง = ตัวหน้าตาคล้าย/สระ-วรรณยุกต์) */
function NameMarks({ name }: { name: CaptureName }) {
  const t = useT();
  const hits = new Map(confusableHits(name.text, name.unsure).map((h) => [h.index, h]));
  return (
    <span className="text-lg tracking-wide text-slate-900">
      {[...name.text].map((ch, i) => {
        const h = hits.get(i);
        if (!h || h.reason === "similar" && !name.unsure.length && hits.size > 6) return <span key={i}>{ch}</span>;
        const cls = h.reason === "ai" ? "bg-rose-100 text-rose-800 ring-1 ring-rose-300" : "bg-amber-100 text-amber-900";
        const tip = h.reason === "ai" ? t("AI อ่านตัวนี้ไม่ชัด — เทียบกับรูป", "AI wasn't sure about this one — compare with the picture")
          : t(`ตัวนี้อ่านพลาดง่าย${h.alts ? ` (อาจเป็น ${h.alts})` : ""}`, `Easy to misread${h.alts ? ` (could be ${h.alts})` : ""}`);
        return <span key={i} title={tip} className={`rounded px-px ${cls}`}>{ch}</span>;
      })}
    </span>
  );
}

export function ChatCaptureReview({ captureId, options, onOptionsChanged, canEdit, canDelete, onClose, onDone }: {
  /** null = เปิดจากปุ่มในหน้า (ยังไม่มีรูป ให้วาง/เลือกรูป) */
  captureId: string | null;
  options: OptionRow[]; onOptionsChanged?: () => void;
  canEdit: boolean; canDelete: boolean;
  onClose: () => void;
  /** บันทึกเป็นคำสั่งพิเศษแล้ว */
  onDone: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [id, setId] = useState<string | null>(captureId);
  const [data, setData] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(!!captureId);
  const [reading, setReading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [urls, setUrls] = useState<Record<number, string>>({});
  const [zoom, setZoom] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [existingRow, setExistingRow] = useState<Ins | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [newImages, setNewImages] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const readOnce = useRef<string | null>(null);

  const cap = data?.capture ?? null;
  const result = cap?.result ?? null;

  const load = useCallback(async (cid: string) => {
    const j = await opsJson<Loaded>(`/api/order-ops/chat-capture?id=${cid}`);
    setData(j);
    return j;
  }, []);

  const read = useCallback(async (cid: string) => {
    setReading(true); setErr(null);
    try {
      const j = await opsJson<Loaded>("/api/order-ops/chat-capture?action=read", { method: "POST", body: JSON.stringify({ id: cid }) });
      setData(j); setChecked(false); setNewImages(0); setFormKey((k) => k + 1);
    } catch (e) { setErr((e as Error).message); await load(cid).catch(() => {}); }
    finally { setReading(false); }
  }, [load]);

  // เปิดมา: โหลดชุด → ยังไม่อ่าน/มีรูปใหม่ = ให้ AI อ่านเลย (ครั้งเดียวต่อชุด)
  useEffect(() => {
    if (!id) return;
    let alive = true;
    (async () => {
      try {
        const j = await load(id);
        if (!alive) return;
        const c = j.capture;
        if (c.status !== "saved" && c.status !== "discarded" && c.images.length > c.read_images && readOnce.current !== id) { readOnce.current = id; void read(id); }
      } catch (e) { if (alive) setErr((e as Error).message); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [id, load, read]);

  // แอปปุ่มลัดเพิ่มรูปลงชุดเดิม → เห็นรูปใหม่ (ไม่อ่านใหม่เอง กันค่าที่กำลังแก้หาย)
  useEffect(() => {
    if (!id || cap?.status === "saved") return;
    const h = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const j = await opsJson<Loaded>(`/api/order-ops/chat-capture?id=${id}`);
        setData((d) => (d && j.capture.images.length !== d.capture.images.length ? { ...d, capture: { ...d.capture, images: j.capture.images } } : d));
        setNewImages(Math.max(0, j.capture.images.length - j.capture.read_images));
      } catch { /* เงียบ */ }
    }, 5000);
    return () => window.clearInterval(h);
  }, [id, cap?.status]);

  // รูป: โหลดผ่านด่านสิทธิ์ (รูปแชทมีข้อมูลลูกค้า) → blob url
  useEffect(() => {
    if (!id || !cap) return;
    let alive = true;
    const made: string[] = [];
    (async () => {
      for (const im of cap.images) {
        if (urls[im.n] && im.n < cap.images.length) continue;
        try {
          const r = await apiFetch(`/api/order-ops/chat-capture?id=${id}&img=${im.n}`);
          if (!r.ok) continue;
          const u = URL.createObjectURL(await r.blob());
          made.push(u);
          if (alive) setUrls((x) => ({ ...x, [im.n]: u }));
        } catch { /* โหลดไม่ได้ = ช่องว่าง */ }
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, cap?.images.length]);
  useEffect(() => () => { Object.values(urls).forEach((u) => URL.revokeObjectURL(u)); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // คำสั่งเดิมของออเดอร์นี้ → เปิดแก้ใบเดิม (สเปก: เปลี่ยนหลังบันทึก = อัปเดตใบเดิม ไม่สร้างซ้ำ)
  const existing = data?.existing ?? [];
  const target = useMemo(() => {
    if (!existing.length) return null;
    const want = result?.names[0]?.item?.toLowerCase();
    return existing.find((e) => want && e.sku && want.includes(e.sku.toLowerCase())) ?? existing.find((e) => e.engrave) ?? existing[0];
  }, [existing, result]);
  const [targetId, setTargetId] = useState<string | null>(null);
  const useId = targetId ?? target?.id ?? null;
  useEffect(() => {
    if (!useId) { setExistingRow(null); return; }
    let alive = true;
    void opsJson<{ row: Ins }>(`/api/order-ops?t=instructions&id=${useId}`).then((j) => { if (alive) { setExistingRow(j.row); setFormKey((k) => k + 1); } }).catch(() => { if (alive) setExistingRow(null); });
    return () => { alive = false; };
  }, [useId]);
  const exInfo = existing.find((e) => e.id === useId) ?? null;

  // ── ส่งรูป (วาง Ctrl+V / เลือกไฟล์ / มือถือเลือกจากอัลบั้ม) ──
  const upload = async (files: Blob[]) => {
    if (!canEdit || !files.length) return;
    const room = CAPTURE_MAX_IMAGES - (cap?.images.length ?? 0);
    if (room <= 0) { toast.warning(t(`ใส่ได้สูงสุด ${CAPTURE_MAX_IMAGES} รูปต่อชุด`, `Up to ${CAPTURE_MAX_IMAGES} pictures per set`)); return; }
    setUploading(true); setErr(null);
    let cid = id;
    try {
      for (const f of files.slice(0, room)) {
        const body = await shrinkIfNeeded(f);
        const r = await apiFetch(`/api/order-ops/chat-capture?source=paste${cid ? `&capture=${cid}` : ""}`, { method: "POST", headers: { "Content-Type": body.type || "image/png" }, body });
        const j = await r.json().catch(() => ({})) as { id?: string; error?: string };
        if (!r.ok || !j.id) throw new Error(j.error || t("ส่งรูปไม่สำเร็จ", "Couldn't send the picture"));
        cid = j.id;
      }
      if (cid) { setId(cid); readOnce.current = cid; await load(cid); await read(cid); }
    } catch (e) { setErr((e as Error).message); }
    finally { setUploading(false); }
  };
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const imgs = [...(e.clipboardData?.items ?? [])].filter((i) => i.type.startsWith("image/")).map((i) => i.getAsFile()).filter((x): x is File => !!x);
      if (!imgs.length) return;
      // วางในช่องพิมพ์ของฟอร์ม = ไม่ยุ่ง (ยกเว้นเป็นรูป)
      e.preventDefault();
      void upload(imgs);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  const removeImage = async (n: number) => {
    if (!id) return;
    try {
      const j = await opsJson<{ removed: unknown }>("/api/order-ops/chat-capture", { method: "PATCH", body: JSON.stringify({ id, action: "remove_image", n }) });
      setUrls({}); await load(id);
      toast.undo(t("เอารูปออกแล้ว", "Picture removed"), async () => {
        await opsJson("/api/order-ops/chat-capture", { method: "PATCH", body: JSON.stringify({ id, action: "restore_image", key: j.removed, n }) });
        setUrls({}); await load(id);
      });
    } catch (e) { toast.error((e as Error).message); }
  };

  const discard = async () => {
    if (!id) { onClose(); return; }
    try {
      await opsJson("/api/order-ops/chat-capture", { method: "PATCH", body: JSON.stringify({ id, action: "discard" }) });
      toast.undo(t("ทิ้งชุดรูปแชทแล้ว", "Chat pictures discarded"), async () => { await opsJson("/api/order-ops/chat-capture", { method: "PATCH", body: JSON.stringify({ id, action: "restore" }) }); });
      onClose();
    } catch (e) { toast.error((e as Error).message); }
  };

  const prefill: InsPrefill | null = useMemo(() => (result ? (captureToPrefill(result) as InsPrefill) : null), [result]);
  const names = result?.names ?? [];
  const nameChangedAfterPrint = !!exInfo && engraveChangeAfterPrint({ engrave_text: exInfo.engrave_text, printed: exInfo.printed > 0 }, names[0]?.text);
  const gate = !checked ? t("ติ๊ก \"ตรวจกับรูปแล้ว\" ก่อนบันทึก — สลักผิดชื่อแก้ไม่ได้", "Tick \"Checked against the picture\" before saving — a wrong engraving can't be undone") : null;

  const imagesStrip = (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {(cap?.images ?? []).map((im) => (
        <div key={im.n} className="group relative shrink-0">
          <button type="button" onClick={() => setZoom(im.n)} className="block h-24 w-20 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 sm:h-32 sm:w-28" title={t("ดูรูปเต็ม", "View full picture")}>
            {urls[im.n] ? <img src={urls[im.n]} alt={t(`รูปแชท ${im.n + 1}`, `Chat picture ${im.n + 1}`)} className="h-full w-full object-cover object-top" /> : <span className="flex h-full items-center justify-center text-xs text-slate-400">…</span>}
          </button>
          <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[10px] text-white">{im.n + 1}</span>
          {canEdit && cap?.status !== "saved" && (
            <button type="button" onClick={() => void removeImage(im.n)} aria-label={t("เอารูปนี้ออก", "Remove this picture")} className="absolute right-1 top-1 rounded-full bg-white/90 p-0.5 text-slate-600 shadow hover:text-rose-600"><Icon value="i:x" className="h-3.5 w-3.5" /></button>
          )}
        </div>
      ))}
      {canEdit && cap?.status !== "saved" && (cap?.images.length ?? 0) < CAPTURE_MAX_IMAGES && (
        <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
          className="flex h-24 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 text-xs text-slate-500 hover:border-sky-400 hover:text-sky-700 sm:h-32 sm:w-28">
          <Icon value={"i:photo"} className="h-5 w-5" />
          <span className="px-1 text-center">{uploading ? t("กำลังส่ง…", "Sending…") : t("เพิ่มรูป / Ctrl+V", "Add / Ctrl+V")}</span>
        </button>
      )}
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; void upload(fs); }} />
    </div>
  );

  const panel = (
    <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/50 p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-700">
        <Icon value="i:camera" /> {t(`จากรูปแชท · ${cap?.images.length ?? 0} รูป`, `From chat pictures · ${cap?.images.length ?? 0}`)}
        <span className="flex-1" />
        {newImages > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{t(`มีรูปใหม่ ${newImages} รูป`, `${newImages} new picture(s)`)}</span>}
        {canEdit && id && (cap?.images.length ?? 0) > 0 && <AiPriceTag k="ai.chat_capture" />}
        {canEdit && id && (cap?.images.length ?? 0) > 0 && (
          <button type="button" onClick={() => void read(id)} disabled={reading} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-50" title={t("ให้ AI อ่านทุกรูปใหม่ — ค่าที่แก้ในฟอร์มจะถูกแทนที่", "Have AI read all pictures again — edits in the form will be replaced")}>
            <Icon value="i:refresh" className="h-3.5 w-3.5" /> {reading ? t("กำลังอ่าน…", "Reading…") : t("อ่านใหม่", "Read again")}
          </button>
        )}
      </div>
      {imagesStrip}
      {reading && <div className="flex items-center gap-2 text-sm text-slate-600"><Icon value="i:refresh" className="h-4 w-4 animate-spin" /> {t("AI กำลังอ่านแชท…", "AI is reading the chat…")}</div>}
      {err && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</div>}
      {result && !reading && (
        <>
          {names.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs text-slate-500">{t("ชื่อที่จะสลัก (อ่านจากรูป)", "Name to engrave (read from the picture)")}</div>
              {names.map((n, i) => {
                const flag = nameFlag(n);
                return (
                  <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-2 py-1.5">
                    <NameMarks name={n} />
                    {flag === "ai" && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] text-rose-700">{t("AI อ่านไม่มั่นใจ", "AI unsure")}</span>}
                    {flag === "similar" && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800">{t("มีตัวที่อ่านพลาดง่าย", "Has easy-to-misread letters")}</span>}
                    {n.item && <span className="text-xs text-slate-500">{n.item}</span>}
                    {i > 0 && <span className="text-[11px] text-slate-500">{t("(ชื่อเพิ่ม — ใส่ในชิ้นถัดไปของออเดอร์)", "(extra name — add it to the next item)")}</span>}
                  </div>
                );
              })}
            </div>
          )}
          {result.changes.length > 0 && (
            <div className="rounded-lg bg-white px-2 py-1.5 text-xs text-slate-600">
              <div className="mb-0.5 font-medium text-slate-700"><Icon value="i:history" className="mr-1 inline h-3.5 w-3.5" />{t("ลูกค้าเปลี่ยนใจ (ใช้ค่าล่าสุด)", "Customer changed their mind (using the latest)")}</div>
              {result.changes.map((c, i) => <div key={i}>{c.what}: <s className="text-slate-400">{c.from || "-"}</s> → <b className="text-slate-800">{c.to || "-"}</b>{c.times > 1 ? t(` · เปลี่ยน ${c.times} ครั้ง`, ` · changed ${c.times} times`) : ""}</div>)}
            </div>
          )}
          {result.unsure.length > 0 && (
            <ul className="list-inside list-disc rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
              {result.unsure.map((u, i) => <li key={i}>{u}</li>)}
            </ul>
          )}
          {!result.order_no && <div className="rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-900">{t("ไม่เห็นเลขออเดอร์ในรูป — กรอกเลข หรือกด \"เลือก\" ข้างช่องออเดอร์", "No order number in the picture — type it or press \"Pick\" next to the order field")}</div>}
          {existing.length > 0 && (
            <div className="rounded-lg bg-white px-2 py-1.5 text-xs text-slate-600">
              {t("ออเดอร์นี้มีคำสั่งพิเศษแล้ว — จะแก้ใบเดิม ไม่สร้างใบใหม่", "This order already has a special order — this updates it, no new one")}
              {existing.length > 1 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {existing.map((e) => <button key={e.id} type="button" onClick={() => setTargetId(e.id)} className={`rounded-full border px-2 py-0.5 ${e.id === useId ? "border-sky-500 bg-sky-50 text-sky-700" : "border-slate-200"}`}>{e.sku || t("ไม่ระบุสินค้า", "No product")}{e.engrave_text ? ` · ${e.engrave_text}` : ""}</button>)}
                </div>
              )}
            </div>
          )}
          {exInfo && exInfo.printed > 0 && (
            <div className={`rounded-lg px-3 py-2 text-sm ${nameChangedAfterPrint ? "bg-rose-600 text-white" : "bg-rose-50 text-rose-700"}`}>
              <Icon value="i:alert-triangle" className="mr-1 inline h-4 w-4" />
              {nameChangedAfterPrint
                ? t(`พิมพ์ใบสลักชื่อ "${exInfo.engrave_text ?? ""}" ไปแล้ว ${exInfo.printed} ครั้ง — แจ้งฝ่ายผลิตให้หยุดก่อน แล้วพิมพ์ใบใหม่`, `The engrave sheet for "${exInfo.engrave_text ?? ""}" was already printed ${exInfo.printed}× — tell production to stop first, then print a new sheet`)
                : t(`ใบสลักของคำสั่งนี้พิมพ์ไปแล้ว ${exInfo.printed} ครั้ง`, `This job's engrave sheet was already printed ${exInfo.printed}×`)}
            </div>
          )}
          {canEdit && (
            <label className={`flex items-center gap-2 rounded-lg px-2 py-2 text-sm ${checked ? "bg-emerald-50 text-emerald-800" : "bg-white text-slate-700 ring-1 ring-amber-300"}`}>
              <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="h-4 w-4" />
              {t("ตรวจชื่อ/ข้อความกับรูปแชทแล้ว ถูกทุกตัว", "Checked the name/message against the chat picture — every letter is right")}
            </label>
          )}
          {cap?.status === "saved" && <div className="rounded-lg bg-emerald-50 px-2 py-1.5 text-xs text-emerald-800">{t("ชุดนี้บันทึกเป็นคำสั่งพิเศษแล้ว — แก้แล้วกดบันทึกได้อีก (อัปเดตใบเดิม)", "This set was already saved — you can edit and save again (updates the same job)")}</div>}
        </>
      )}
    </div>
  );

  const lightbox = zoom !== null && (
    <ImageLightbox images={(cap?.images ?? []).map((im) => ({ url: urls[im.n] ?? "", label: t(`รูปแชท ${im.n + 1}`, `Chat picture ${im.n + 1}`) }))} index={zoom} onIndex={setZoom} onClose={() => setZoom(null)} thumbnails />
  );

  // ยังไม่มีผลอ่าน (ยังไม่มีรูป / กำลังอ่าน / อ่านพลาด) → ป๊อปเล็กโชว์รูป + ปุ่มเพิ่มรูป · มีผล → ฟอร์มคำสั่งพิเศษพร้อมแผงนี้
  if (loading || !result || reading) {
    return (
      <ERPModal open onClose={onClose} title={t("คำสั่งพิเศษจากรูปแชท", "Special order from chat pictures")} size="md" storageKey="order-ops-chat-capture"
        footer={<div className="flex w-full items-center gap-2">
          {id && canDelete && <button type="button" onClick={() => void discard()} className="rounded-lg border border-rose-200 px-3 py-2 text-sm text-rose-600 hover:bg-rose-50">{t("ทิ้งชุดนี้", "Discard")}</button>}
          <span className="flex-1" />
          {err && id && !reading && <button type="button" onClick={() => setData((d) => d && { ...d, capture: { ...d.capture, result: { order_no: null, platform: null, customer_name: null, names: [], commands: [], changes: [], unsure: [], summary: "" } } })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">{t("กรอกเองโดยดูรูป", "Fill in myself")}</button>}
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">{t("ปิด", "Close")}</button>
        </div>}>
        {loading ? <LoadingState /> : (
          <div className="space-y-3">
            {!id && (
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
                {t("แคปหน้าจอแชท (Win+Shift+S) แล้วกด Ctrl+V ที่นี่ · มือถือกด \"เพิ่มรูป\" เลือกจากอัลบั้ม · แชทยาวใส่ได้หลายรูป", "Snip the chat (Win+Shift+S) then press Ctrl+V here · on a phone tap \"Add\" to pick from photos · long chats can have several pictures")}
                <a href="/downloads/chat-capture.zip" download className="mt-1 flex items-center gap-1 text-sky-700 hover:underline">
                  <Icon value="i:camera" className="h-4 w-4" /> {t("ดาวน์โหลดแอปปุ่มลัด \"แคปแชท ERP\" (Windows · กด Ctrl+Shift+X แคปแล้วเด้งมาหน้านี้เอง)", "Download the \"Chat Capture\" hotkey app (Windows · press Ctrl+Shift+X and it opens here)")}
                </a>
              </div>
            )}
            {panel}
          </div>
        )}
        {lightbox}
      </ERPModal>
    );
  }

  // มีคำสั่งเดิม แต่ยังโหลดใบเดิมไม่เสร็จ = รอ (กันสร้างใบซ้ำ)
  if (useId && !existingRow) return <ERPModal open onClose={onClose} title={t("คำสั่งพิเศษจากรูปแชท", "Special order from chat pictures")} size="md"><LoadingState /></ERPModal>;

  return (
    <>
      <InstructionForm key={`${formKey}-${existingRow?.id ?? "new"}`} row={existingRow} prefill={existingRow ? null : prefill} overlay={existingRow ? prefill : null}
        options={options} onOptionsChanged={onOptionsChanged} readOnly={!canEdit} canDelete={canDelete}
        aside={panel} saveGate={gate}
        onSavedIds={(ids) => { if (id) void opsJson("/api/order-ops/chat-capture", { method: "PATCH", body: JSON.stringify({ id, action: "saved", instruction_ids: ids }) }).catch(() => {}); }}
        onClose={onClose} onSaved={onDone}
        onOpenExisting={(eid) => setTargetId(eid)} />
      {lightbox}
    </>
  );
}
