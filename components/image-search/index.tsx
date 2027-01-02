"use client";

/**
 * ImageSearch — ของกลาง "สแกนหาอะไหล่/วัตถุดิบด้วยรูป" (เจ้าของสั่ง 2026-12-03 · แบบ A + ข้อเสนอ 1–5)
 *
 * ถ่ายรูป (มือถือเปิดกล้องหลัง) / วางรูป Ctrl+V / ลากไฟล์ → ระบบโชว์วัตถุดิบที่หน้าตาใกล้ที่สุด 20 อันดับ (รูป · รหัส · ชื่อ · % ความใกล้ · สต็อก)
 *   • ไม่เลือกให้ตัวเดียว — คนกดเลือกเอง (ห่วงต่างขนาด/สีใกล้กัน AI แยกไม่ค่อยได้)
 *   • กรองหมวดก่อนค้น · เปิดจากช่องที่กรองกลุ่มไว้ = เริ่มที่ "ตามช่อง" (เปลี่ยนได้)
 *   • ไม่เจอ → เลือกรหัส → "ใช้รูปนี้เป็นรูปของรหัสนี้" (ครั้งหน้าค้นเจอ · ไม่มีปก = ตั้งเป็นปก) + ปุ่มย้อนกลับ
 *
 * ใช้:
 *   <ImageSearchModal open onClose onPick={(c) => …} allowedGroupCodes={["PART"]} />   ปุ่มกล้องในตัวเลือกวัตถุดิบกลาง (components/material-picker)
 *   <ImageSearchPanel mode="scan" />                                                   หน้าสแกนอะไหล่บนมือถือ (/parts-scan) — โชว์ที่เก็บ ไม่มีปุ่มเลือก
 * API: /api/bom/components/image-search · /api/bom/components/image-photo · ค่าใช้จ่ายลงศูนย์ AI ที่เสียเงิน (ai.image_search)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import type { BomComponent } from "@/app/api/bom/components/route";
import { LiveCameraSearch } from "./live-camera";
import { tr } from "@/lib/lang";

const ComponentPicker = dynamic(() => import("@/components/material-picker").then((m) => m.ComponentPicker), { ssr: false });

export type ImageHit = BomComponent & {
  similarity: number;
  stock_on_hand: number | null;
  locations?: { warehouse: string; location: string | null; qty: number }[];
};

type Group = { id: string; code: string; name: string };
let GROUPS: Group[] | null = null;
async function loadGroups(): Promise<Group[]> {
  if (GROUPS) return GROUPS;
  try {
    const j = await apiFetch("/api/bom/material-groups", { cache: "no-store" }).then((r) => r.json());
    GROUPS = ((j.data ?? []) as Group[]).map((g) => ({ id: g.id, code: g.code, name: g.name }));
  } catch { GROUPS = []; }
  return GROUPS;
}

const thumb = (key: string) => `/api/r2-image?key=${encodeURIComponent(key)}&w=240`;

/** ย่อรูปเป็น JPEG ≤1024px ก่อนส่ง (รูปมือถือ 4–8MB → ~200KB · ส่งเร็ว) */
async function shrink(file: Blob, max = 1024): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    const ctx = c.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? file), "image/jpeg", 0.88));
  } catch { return file; }
}

const pctTone = (p: number) => (p >= 85 ? "bg-emerald-50 text-emerald-700" : p >= 70 ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-700");

export function ImageSearchPanel({ active = true, mode = "pick", onPick, allowedGroupCodes }: {
  active?: boolean;
  /** pick = กดการ์ดแล้วเลือก (ตัวเลือกวัตถุดิบ) · scan = กดแล้วดูที่เก็บ/สต็อก (หน้าสแกนอะไหล่) */
  mode?: "pick" | "scan";
  onPick?: (c: BomComponent) => void;
  allowedGroupCodes?: string[];
}) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<{ ready: boolean; indexed: number } | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const hasSlot = !!allowedGroupCodes?.length;
  const [chip, setChip] = useState<string>(hasSlot ? "_slot" : "");   // "_slot" = ตามช่อง · "" = ทั้งหมด · อื่น ๆ = code
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [hits, setHits] = useState<ImageHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);   // scan: การ์ดที่กางดูที่เก็บ
  const [tag, setTag] = useState<BomComponent | null>(null);   // ไม่เจอ → รหัสที่จะผูกรูป
  const [saving, setSaving] = useState(false);
  const [drag, setDrag] = useState(false);
  // กล้องสด (ค่าเริ่มเมื่อเครื่องเปิดกล้องในเว็บได้) · เปิดไม่ได้ = กลับไปโหมดถ่าย/อัปโหลด
  const [live, setLive] = useState(() => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia);
  const chipRef = useRef(chip); chipRef.current = chip;

  useEffect(() => {
    if (!active) return;
    void loadGroups().then(setGroups);
    apiFetch("/api/bom/components/image-search", { cache: "no-store" }).then((r) => r.json()).then((j) => setStatus({ ready: !!j.ready, indexed: Number(j.indexed) || 0 })).catch(() => setStatus({ ready: false, indexed: 0 }));
  }, [active]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const codesFor = useCallback((c: string) => (c === "_slot" ? allowedGroupCodes ?? [] : c ? [c] : []), [allowedGroupCodes]);

  const search = useCallback(async (img: Blob, c: string, keep = false) => {
    setBusy(true); setErr(null); setOpen(null);
    if (!keep) setHits(null);   // กล้องสด: คงผลเดิมไว้ระหว่างค้นภาพใหม่ (ไม่กระพริบ)
    try {
      const fd = new FormData();
      fd.append("image", img, "photo.jpg");
      fd.append("groups", codesFor(c).join(","));
      fd.append("limit", "20");
      if (mode === "scan") fd.append("detail", "1");
      // ค้นหา = อ่านอย่างเดียว → ไม่ใช้ apiFetch (POST ผ่าน apiFetch ถูกนับว่า "มีการแก้" แล้วหน้าแม่รีเฟรชตอนปิดป๊อป)
      const token = (await supabaseBrowser.auth.getSession()).data.session?.access_token;
      const res = await fetch("/api/bom/components/image-search", { method: "POST", body: fd, headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(j.error || tr("ค้นหาไม่สำเร็จ", "Search failed")); if (j.ready === false) setStatus((s) => (s ? { ...s, ready: false } : s)); return false; }
      setHits((j.data ?? []) as ImageHit[]); return true;
    } catch { setErr(tr("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", "Could not connect. Please try again")); return false; }
    finally { setBusy(false); }
  }, [codesFor, mode]);

  const takeFile = useCallback(async (f: Blob | null | undefined) => {
    if (!f || !f.type.startsWith("image/")) { if (f) toast.error(tr("รองรับเฉพาะไฟล์รูป", "Image files only")); return; }
    const small = await shrink(f);
    setPhoto(small); setTag(null);
    setPreview((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(small); });
    void search(small, chip);
  }, [chip, search, toast]);

  // วางรูป Ctrl+V (เช่น รูปจาก LINE/Taobao) ระหว่างเปิดอยู่
  useEffect(() => {
    if (!active) return;
    const onPaste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"));
      if (!item) return;
      e.preventDefault();
      void takeFile(item.getAsFile());
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [active, takeFile]);

  const changeChip = (c: string) => { setChip(c); if (photo) void search(photo, c, live); };

  // ภาพนิ่งจากกล้องสด — อยู่ในหน่วยความจำเท่านั้น (ใช้ผูกรูปได้ถ้าคนกด "ใช้รูปนี้…" เอง)
  const onLiveFrame = useCallback(async (b: Blob) => {
    setPhoto(b); setTag(null);
    return search(b, chipRef.current, true);
  }, [search]);

  const tagPhoto = async () => {
    if (!photo || !tag) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("sku_id", tag.id); fd.append("image", photo, "photo.jpg");
      const res = await apiFetch("/api/bom/components/image-photo", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(j.error || tr("บันทึกรูปไม่สำเร็จ", "Could not save the image")); return; }
      const id = String(j.id);
      toast.undo(tr(`ผูกรูปกับ ${tag.code} แล้ว${j.set_cover ? " · ตั้งเป็นรูปปกด้วย" : ""} — ครั้งหน้าค้นเจอ`, `Image linked to ${tag.code}${j.set_cover ? " · also set as the cover" : ""} — it will be found next time`), async () => {
        const r = await apiFetch(`/api/bom/components/image-photo?id=${id}`, { method: "DELETE" });
        if (r.ok) toast.success(tr("ย้อนกลับแล้ว", "Undone")); else toast.error(tr("ย้อนกลับไม่สำเร็จ", "Could not undo"));
      }, { ms: 10000 });
      if (mode === "pick" && onPick) onPick(tag);
      setTag(null);
    } finally { setSaving(false); }
  };

  const chips: { key: string; label: string }[] = [
    ...(hasSlot ? [{ key: "_slot", label: tr("ตามช่อง", "This slot") }] : []),
    ...groups.filter((g) => ["อะไหล่", "ซิป", "หนัง", "ผ้า", "PU", "สาย/เทป"].includes(g.name)).map((g) => ({ key: g.code, label: g.name })),
    { key: "", label: tr("ทุกหมวด", "All categories") },
  ];

  const notReady = status && !status.ready;

  return (
    <div className="space-y-3">
      {notReady && (
        <div className="px-3 py-2 text-[12px] rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex gap-2">
          <Icon name="alert-triangle" size={16} />
          <span>{tr("ระบบค้นด้วยรูปยังไม่พร้อม — ผู้ดูแลต้องตั้งรหัส Gemini (GEMINI_API_KEY) หรือเปิดฟีเจอร์ในศูนย์ AI ที่เสียเงิน · ระหว่างนี้ค้นด้วยการพิมพ์รหัสได้ตามปกติ", "Image search is not ready — an admin must add the Gemini key (GEMINI_API_KEY) or turn it on in the paid AI centre · you can still search by typing a code")}</span>
        </div>
      )}
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={(e) => { void takeFile(e.target.files?.[0]); e.target.value = ""; }} />

      <div className="flex gap-1 text-[12px]">
        {([[true, "camera", tr("กล้องสด", "Live camera")], [false, "upload", tr("ถ่าย/อัปโหลดรูป", "Take/upload photo")]] as const).map(([v, ic, lb]) => (
          <button key={lb} type="button" onClick={() => setLive(v)} aria-pressed={live === v}
            className={`h-8 px-3 rounded-full border inline-flex items-center gap-1 ${live === v ? "bg-blue-50 border-blue-300 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
            <Icon name={ic} size={14} /> {lb}
          </button>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        {/* ซ้าย: กล้องสด หรือ รูปที่ถ่าย + ตัวกรอง */}
        <div className={`${live ? "sm:w-[56%]" : "sm:w-44"} shrink-0 space-y-2`}>
          {live && <LiveCameraSearch active={active && live} busy={busy} onFrame={onLiveFrame}
            onUnavailable={(m) => { toast.error(m); setLive(false); }} />}
          {!live && <><div onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); void takeFile(e.dataTransfer.files?.[0]); }}
            className={`relative h-36 sm:h-40 rounded-lg border-2 border-dashed flex items-center justify-center cursor-pointer overflow-hidden ${drag ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-slate-50 hover:border-slate-300"}`}>
            {preview
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={preview} alt={tr("รูปที่ถ่าย", "Your photo")} className="w-full h-full object-contain" />
              : <div className="text-center text-slate-400 text-[12px] px-2 leading-relaxed">
                  <Icon name="camera" size={30} className="mx-auto mb-1" />
                  {tr("แตะเพื่อถ่ายรูป", "Tap to take a photo")}<br /><span className="hidden sm:inline">{tr("หรือลากรูปมาวาง / กด Ctrl+V", "or drop an image / press Ctrl+V")}</span>
                </div>}
          </div>
          {preview && (
            <button type="button" onClick={() => fileRef.current?.click()} className="w-full h-8 text-xs border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center justify-center gap-1">
              <Icon name="refresh" size={14} /> {tr("ถ่ายใหม่", "Retake")}
            </button>
          )}</>}
          <div>
            <div className="text-[11px] text-slate-500 mb-1">{tr("กรองหมวดก่อนค้น", "Filter by category first")}</div>
            <div className="flex flex-wrap gap-1">
              {chips.map((c) => (
                <button key={c.key || "_all"} type="button" onClick={() => changeChip(c.key)}
                  className={`h-7 px-2.5 text-[12px] rounded-full border ${chip === c.key ? "bg-blue-50 border-blue-300 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{c.label}</button>
              ))}
            </div>
          </div>
          {status && status.ready && <div className="text-[11px] text-slate-400">{tr("ค้นได้จากรูปในคลัง", "Searchable library images:")} {status.indexed.toLocaleString()} {tr("รูป", "Photo")}</div>}
        </div>

        {/* ขวา: ผลค้นหา */}
        <div className="flex-1 min-w-0">
          {!photo && !busy && <div className="h-full min-h-[8rem] flex items-center justify-center text-sm text-slate-400 text-center px-4">{live ? tr("ส่องอะไหล่ให้อยู่ในกรอบเขียว ถือนิ่ง ๆ แล้วระบบจะโชว์ตัวที่หน้าตาใกล้ที่สุดเอง", "Keep the part inside the green frame and hold still — the closest matches appear by themselves") : tr("ถ่ายรูปอะไหล่ในมือ แล้วระบบจะโชว์ตัวที่หน้าตาใกล้ที่สุดให้เลือก", "Take a photo of the part in your hand and pick from the closest matches")}</div>}
          {busy && !hits && <div className="py-10 text-center text-sm text-slate-400">{tr("กำลังหาตัวที่หน้าตาใกล้ที่สุด…", "Finding the closest matches…")}</div>}
          {err && <div className="px-3 py-2 text-[12px] rounded-lg bg-red-50 text-red-700">{err}</div>}
          {hits && (!busy || live) && (
            <>
              <div className="text-[12px] text-slate-500 mb-1.5">{hits.length ? tr(`คล้ายที่สุด ${hits.length} อันดับ · ${mode === "pick" ? "กดเพื่อเลือก" : "กดเพื่อดูที่เก็บ"}`, `Top ${hits.length} matches · ${mode === "pick" ? "press to select" : "press to see where it is kept"}`) : tr("ยังไม่พบตัวที่หน้าตาใกล้ — ลองเปลี่ยนหมวด หรือผูกรูปกับรหัสด้านล่าง", "No close match yet — try another category, or link the photo to a code below")}</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[46vh] overflow-y-auto pr-1">
                {hits.map((h) => (
                  <button key={h.id} type="button"
                    onClick={() => (mode === "pick" ? onPick?.(h) : setOpen(open === h.id ? null : h.id))}
                    className={`text-left border rounded-lg p-1.5 bg-white hover:border-blue-300 hover:bg-blue-50/40 ${open === h.id ? "border-blue-400" : "border-slate-200"}`}>
                    <div className="h-20 rounded bg-slate-50 overflow-hidden flex items-center justify-center">
                      {h.image_key
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={thumb(h.image_key)} alt="" loading="lazy" className="w-full h-full object-contain" />
                        : <Icon name="photo" size={22} className="text-slate-300" />}
                    </div>
                    <div className="flex items-center justify-between gap-1 mt-1">
                      <code className="text-[10px] text-slate-500 truncate">{h.code}</code>
                      <span className={`text-[10px] px-1.5 rounded shrink-0 ${pctTone(h.similarity)}`}>{h.similarity}%</span>
                    </div>
                    <div className="text-[11px] text-slate-700 leading-tight line-clamp-2">{h.name}</div>
                    <div className={`text-[10px] ${h.stock_on_hand === 0 ? "text-red-600" : "text-slate-400"}`}>
                      {h.stock_on_hand == null ? tr("ยังไม่มีข้อมูลสต็อก", "No stock data yet") : tr(`สต็อก ${h.stock_on_hand.toLocaleString()}${h.uom_name ? ` ${h.uom_name}` : ""}`, `Stock ${h.stock_on_hand.toLocaleString()}${h.uom_name ? ` ${h.uom_name}` : ""}`)}
                    </div>
                    {mode === "scan" && open === h.id && (
                      <div className="mt-1 pt-1 border-t border-slate-100 space-y-0.5">
                        {(h.locations ?? []).length === 0 && <div className="text-[10px] text-slate-400">{tr("ไม่มีของในคลัง", "None in stock")}</div>}
                        {(h.locations ?? []).map((l, i) => (
                          <div key={i} className="text-[10px] text-slate-600 flex items-center gap-1"><Icon name="map-pin" size={11} />{l.warehouse}{l.location ? ` · ${l.location}` : ""} <span className="ml-auto">{l.qty.toLocaleString()}</span></div>
                        ))}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </>
          )}

          {/* ไม่เจอตัวที่ใช่ → ผูกรูปนี้กับรหัส (ครั้งหน้าค้นเจอ) */}
          {photo && (!busy || live) && (
            <div className="mt-3 p-2.5 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
              <div className="text-[12px] text-amber-800">{tr("ไม่เจอตัวที่ใช่? เลือกรหัสที่ถูก แล้วกด “ใช้รูปนี้เป็นรูปของรหัสนี้” — ครั้งหน้าค้นเจอ", "Not there? Pick the right code and press “Use this photo for this code” — it will be found next time")}</div>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1 min-w-0 bg-white rounded-lg">
                  <ComponentPicker sku={tag?.code ?? ""} name={tag?.name ?? ""} imageKey={tag?.image_key} placeholder={tr("— พิมพ์หารหัส/ชื่อ —", "— type a code/name —")} onPick={setTag} />
                </div>
                <button type="button" disabled={!tag || saving} onClick={() => void tagPhoto()}
                  className="h-9 px-3 text-sm font-medium rounded-lg bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50 shrink-0">
                  {saving ? tr("กำลังบันทึก…", "Saving…") : tr("ใช้รูปนี้เป็นรูปของรหัสนี้", "Use this photo for this code")}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ImageSearchModal({ open, onClose, onPick, allowedGroupCodes, zIndex, hint }: {
  open: boolean; onClose: () => void; onPick: (c: BomComponent) => void; allowedGroupCodes?: string[];
  /** เปิดจากในป๊อปอื่น/ดรอปดาวน์ลอย (เช่น SkuPicker) ให้อยู่ชั้นบน */
  zIndex?: number;
  /** บรรทัดบอกเพิ่มใต้หัวป๊อป */
  hint?: string;
}) {
  return (
    <ERPModal open={open} onClose={onClose} size="xl" title={tr("ค้นด้วยกล้อง / รูป", "Search by camera / photo")} zIndex={zIndex} description={hint}
      footer={<button onClick={onClose} className="h-9 px-4 text-sm border border-slate-200 rounded-lg ml-auto">{tr("ปิด", "Close")}</button>}>
      {open && <ImageSearchPanel active={open} mode="pick" allowedGroupCodes={allowedGroupCodes} onPick={(c) => { onPick(c); onClose(); }} />}
    </ERPModal>
  );
}
