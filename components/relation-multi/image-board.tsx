"use client";

/**
 * 🖼 โหมดรูปภาพของตารางลูก (เช่น SKU ลูกในหน้า Parent SKU) — ของกลาง ใช้ใน RelationOne2Many
 *
 * - การ์ดต่อแถวลูก: รหัส + สี + "รูปทั้งหมด" ในแกลเลอรีของตัวนั้น (ไม่ใช่แค่รูปปก) · กดรูป = ดูใหญ่ · กดรหัส = เปิดหน้าตัวนั้น
 * - ลากรูปจากเครื่องลงการ์ด = เพิ่มเข้าแกลเลอรีตัวนั้นทันที (ไม่ต้องกด "แก้ไข") — สิทธิ์ตามที่หน้าส่งมา (canDrop)
 * - โยนหลายรูปที่ช่องบนสุด → จับคู่ตามชื่อไฟล์ (lib/filename-code-match) → ป๊อปให้ตรวจ/แก้คู่ → ยืนยันค่อยอัป
 * - ลากรูปสลับตำแหน่งในการ์ดเดียวกัน (useDragReorder group = id) · รูปแรก = รูปหลัก (รูปปก SKU — trigger erp_sync_cover_from_primary)
 * - ✕ ลบรูป (สิทธิ์ attachments.delete + ยืนยันก่อน · DB เขียน audit · รูปสินค้าเก็บเป็นเวอร์ชัน ย้อนคืนได้ที่ 🕘)
 *   ลบรูปหลัก → รูปถัดไปเป็นรูปหลักแทน · ไม่เหลือรูป → ล้างรูปปกที่ยังชี้รูปที่ลบ
 * อัปผ่านเส้นทางกลางเดิม (/api/attachments → R2 + ทะเบียนรูป · ย่อ 1500px · สูงสุด 9 รูป/ตัว · ตั้งรูปปกถ้ายังว่าง)
 * แก้จากในงาน (โหมดใหม่) → apiFetch แนบเลขงานให้เอง → ขึ้นใน "สิ่งที่แก้ในงานนี้" · รูปที่ลบภายหลังมีเวอร์ชันให้ย้อน
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { useAuth } from "@/components/auth";
import { canDeleteAttachment } from "@/lib/attachment-delete-perm";
import { useDragReorder, moveItem } from "@/components/sortable-list";
import { useCanHover } from "@/lib/use-can-hover";
import { usePhotoCapture } from "@/components/photo-capture";
import { Icon } from "@/components/icon";
import { ImageLightbox, type LightboxImage } from "@/components/image-lightbox";
import { useFileDrop } from "@/components/file-drop";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { downscaleImageWidth } from "@/lib/image-resize";
import { matchFilesToCodes } from "@/lib/filename-code-match";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { useUserPref } from "@/lib/use-user-pref";
import { useCtrlWheel } from "@/components/gallery-columns";
import { splitSize } from "@/lib/parent-stock";

/** ขนาดรูปย่อในการ์ด (px) — ปุ่ม − + / Ctrl+ลูกกลิ้ง · จำต่อคน (เจ้าของขอ 2026-12-06) */
const THUMB_SIZES = [56, 72, 96, 128];

const MAX_PER_RECORD = 9;
type Att = { id: string; file_path: string | null; public_url: string | null; is_primary?: boolean; file_name?: string | null };
type Row = Record<string, unknown>;

const keyFromPublicUrl = (u: string): string | null => { try { return new URLSearchParams((u.split("?")[1]) ?? "").get("key"); } catch { return null; } };
const thumb = (a: Att, w = 160) => (a.file_path ? `/api/r2-image?key=${encodeURIComponent(a.file_path)}&w=${w}` : a.public_url ?? "");

/** อัปรูปเข้าแกลเลอรีของระเบียนเดียว (ของกลาง — ตารางโหมดแถว + โหมดรูปภาพใช้ตัวเดียวกัน) */
export async function uploadImagesToRecord(opts: {
  entityType: string; moduleKey: string; imageField?: string; row: Row; files: File[]; actor?: string | null;
}): Promise<{ ok: number; firstKey: string | null; errors: string[] }> {
  const rowId = String(opts.row.id);
  let ok = 0; let firstKey: string | null = null; const errors: string[] = [];
  for (const orig of opts.files) {
    try {
      const file = await downscaleImageWidth(orig, 1500);   // ย่อด้านกว้าง ≤ 1500px
      const fd = new FormData();
      fd.append("file", file);
      fd.append("entity_type", opts.entityType);
      fd.append("entity_id", rowId);
      fd.append("attachment_kind", "image_gallery");
      fd.append("image_only", "1");
      fd.append("max_items", String(MAX_PER_RECORD));
      if (opts.actor) fd.append("actor", opts.actor);
      const res = await apiFetch("/api/attachments", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || tr("อัปไม่สำเร็จ", "Upload failed"));
      if (!firstKey) firstKey = keyFromPublicUrl(String(j.public_url ?? "")) ?? ((j.data as { file_path?: string } | null)?.file_path ?? null);
      ok++;
    } catch (e) { errors.push(`${orig.name}: ${e instanceof Error ? e.message : tr("อัปไม่สำเร็จ", "Upload failed")}`); }
  }
  // ตั้งรูปปกให้ตัวนั้น ถ้ายังไม่มีรูปปก (การ์ด/ตารางโชว์รูปทันที)
  if (firstKey && opts.imageField && (opts.row[opts.imageField] == null || opts.row[opts.imageField] === "")) {
    try {
      await apiFetch(`/api/master-v2/${opts.moduleKey}/bulk-update`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ edits: [{ id: rowId, changes: { [opts.imageField]: firstKey } }] }),
      });
    } catch { /* ตั้งรูปปกพลาดไม่เป็นไร รูปยังอยู่ในแกลเลอรี */ }
  }
  return { ok, firstKey, errors };
}

type Pending = { file: File; code: string | null; url: string };

/** แถวรูปของ SKU เดียว — กด = ดูใหญ่ · ลาก = สลับตำแหน่ง (เฉพาะในการ์ดนี้) · ✕ = ลบ · รูปแรก = รูปหลัก */
function ThumbStrip({ group, list, canEdit, canDelete, onView, onReorder, onDelete, px = 56 }: {
  group: string; list: Att[]; canEdit: boolean; canDelete: boolean; px?: number;
  onView: (i: number) => void; onReorder: (from: number, to: number) => void; onDelete: (a: Att) => void;
}) {
  const t = useT();
  const { rowProps, handleProps, rowCls } = useDragReorder(onReorder, { group });
  const canHover = useCanHover();
  // ปุ่มลบ: จอที่มีเมาส์โชว์ตอนชี้ · จอสัมผัสโชว์ตลอด (ไม่มี hover)
  const btnVis = canHover ? "opacity-0 group-hover/thumb:opacity-100 focus:opacity-100" : "";
  return (
    <>
      {list.map((a, i) => (
        <div key={a.id} {...(canEdit ? rowProps(i) : {})} style={{ width: px, height: px }} className={`group/thumb relative rounded ${canEdit ? rowCls(i) : ""}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumb(a, px > 72 ? 320 : 160)} alt="" draggable={false} {...(canEdit ? handleProps(i) : {})} style={{ width: px, height: px }}
            onClick={() => onView(i)} title={canEdit ? t("กด = ดูใหญ่ · ลาก = สลับตำแหน่ง (รูปแรก = รูปหลัก)", "Click = view large · Drag = reorder (first image = main image)") : t("กดเพื่อดูใหญ่", "Click to view large")}
            className={`rounded object-cover border ${canEdit ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"} ${a.is_primary ? "border-amber-300" : "border-slate-200"}`} />
          {a.is_primary && <span className="pointer-events-none absolute bottom-0.5 left-0.5 rounded bg-amber-400/90 px-1 text-[8px] font-semibold leading-tight text-white">{t("หลัก", "Main")}</span>}
          {canDelete && (
            <button type="button" onClick={(e) => { e.stopPropagation(); onDelete(a); }} title={t("ลบรูปนี้", "Delete this image")}
              className={`absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-white/95 text-[11px] leading-none text-rose-600 shadow hover:bg-rose-50 ${btnVis}`}>✕</button>
          )}
        </div>
      ))}
    </>
  );
}

export function ChildImageBoard({ rows, titleField, subtitle, entityType, moduleKey, imageField, canDrop, actor, onOpen, onChanged, onRouteFiles }: {
  rows: Row[]; titleField: string; subtitle?: (r: Row) => string | null;
  entityType: string; moduleKey: string; imageField?: string;
  /** ลากรูปเข้าได้ไหม (สิทธิ์แก้) */
  canDrop: boolean; actor?: string | null;
  onOpen: (id: string) => void;
  /** อัปเสร็จ → ให้ตารางโหลดแถวใหม่ (รูปปกเปลี่ยน) */
  onChanged: () => void;
  /** 📂 มี = ช่องโยนหลายรูปรับทั้งโฟลเดอร์ แล้วส่งต่อให้หน้าต่าง "จัดรูปหลายโฟลเดอร์" (SKU ลูกของ Parent) · files null = เปิดหน้าต่างเปล่า */
  onRouteFiles?: (files: File[] | null) => void;
}) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const canDelete = canDrop && canDeleteAttachment(can, entityType);   // ลบรูป = ลบไฟล์ / ลบรูปสินค้า (DB ตรวจซ้ำ — lib/attachment-delete-perm)
  const [delAsk, setDelAsk] = useState<{ row: Row; att: Att } | null>(null);
  const [delBusy, setDelBusy] = useState(false);
  const [imgs, setImgs] = useState<Record<string, Att[]> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [lb, setLb] = useState<{ images: LightboxImage[]; index: number }>({ images: [], index: -1 });
  const [pending, setPending] = useState<Pending[] | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const ids = useMemo(() => rows.map((r) => String(r.id)), [rows]);
  const codeOf = (r: Row) => String(r[titleField] ?? r.code ?? r.id);
  const rowByCode = useMemo(() => new Map(rows.map((r) => [codeOf(r), r])), [rows]);   // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    if (!ids.length) { setImgs({}); return; }
    setError(null);
    try {
      const out: Record<string, Att[]> = {};
      for (let i = 0; i < ids.length; i += 150) {
        const r = await apiFetch(`/api/attachments?entity_type=${encodeURIComponent(entityType)}&entity_ids=${ids.slice(i, i + 150).join(",")}`);
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.error) throw new Error(j.error || tr("โหลดรูปไม่สำเร็จ", "Failed to load images"));
        Object.assign(out, j.by_entity ?? {});
      }
      setImgs(out);
    } catch (e) { setError(e instanceof Error ? e.message : tr("โหลดรูปไม่สำเร็จ", "Failed to load images")); }
  }, [ids, entityType]);
  useEffect(() => { void load(); }, [load]);

  const uploadTo = async (row: Row, files: File[]) => {
    const id = String(row.id);
    const room = MAX_PER_RECORD - (imgs?.[id]?.length ?? 0);
    if (room <= 0) { toast.error(tr(`${codeOf(row)} มีรูปครบ ${MAX_PER_RECORD} รูปแล้ว — ลบรูปที่ไม่ใช้ก่อน`, `${codeOf(row)} already has ${MAX_PER_RECORD} images — delete unused ones first`)); return; }
    const use = files.slice(0, room);
    if (files.length > room) toast.warning(tr(`${codeOf(row)} ใส่ได้อีก ${room} รูป — ข้าม ${files.length - room} รูป`, `${codeOf(row)} has room for ${room} more — skipping ${files.length - room}`));
    setBusyId(id);
    const res = await uploadImagesToRecord({ entityType, moduleKey, imageField, row, files: use, actor });
    setBusyId(null);
    if (res.errors.length) toast.error(res.errors.slice(0, 3).join(" · "));
    if (res.ok) { toast.success(tr(`เพิ่มรูปให้ ${codeOf(row)} ${res.ok} รูป`, `Added ${res.ok} images to ${codeOf(row)}`)); await load(); onChanged(); }
  };

  // ตั้งรูปหลัก = รูปแรก (รูปปก SKU เปลี่ยนตาม — trigger ใน DB)
  const makePrimary = async (attId: string) => {
    const r = await apiFetch(`/api/attachments/${attId}`, { method: "PATCH" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || tr("ตั้งรูปหลักไม่สำเร็จ", "Failed to set main image"));
  };

  // ลากสลับตำแหน่ง: โชว์ทันที → บันทึกลำดับ · รูปที่ย้ายไปช่องแรก = รูปหลักใหม่
  const reorder = async (row: Row, from: number, to: number) => {
    const id = String(row.id);
    const cur = imgs?.[id] ?? [];
    const next = moveItem(cur, from, to);
    if (next === cur) return;
    const newFirst = next[0];
    setImgs((m) => ({ ...(m ?? {}), [id]: next.map((a) => ({ ...a, is_primary: a.id === newFirst.id })) }));
    setBusyId(id);
    try {
      const r = await apiFetch("/api/attachments/reorder", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity_type: entityType, entity_id: id, ordered_ids: next.map((a) => a.id) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || tr("บันทึกลำดับรูปไม่สำเร็จ", "Failed to save image order"));
      if (!cur[0] || cur[0].id !== newFirst.id || !newFirst.is_primary) {
        await makePrimary(newFirst.id);
        toast.success(tr(`${codeOf(row)}: ตั้งรูปหลักใหม่แล้ว (รูปแรก)`, `${codeOf(row)}: new main image set (first image)`));
        onChanged();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("บันทึกลำดับรูปไม่สำเร็จ", "Failed to save image order"));
      await load();
    } finally { setBusyId(null); }
  };

  const confirmDelete = async () => {
    if (!delAsk) return;
    const { row, att } = delAsk;
    const id = String(row.id);
    setDelBusy(true);
    try {
      const r = await apiFetch(`/api/attachments/${att.id}?actor=${encodeURIComponent(actor ?? "")}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || tr("ลบรูปไม่สำเร็จ", "Failed to delete image"));
      const rest = (imgs?.[id] ?? []).filter((x) => x.id !== att.id);
      const wasCover = !!att.is_primary || (!!imageField && !!att.file_path && row[imageField] === att.file_path);
      if (wasCover && rest.length) {
        await makePrimary(rest[0].id).catch(() => {});   // รูปถัดไปเป็นรูปหลัก/รูปปกแทน
      } else if (wasCover && imageField) {
        // ไม่เหลือรูปแล้ว → ล้างรูปปกที่ยังชี้รูปที่ลบ
        await apiFetch(`/api/master-v2/${moduleKey}/bulk-update`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ edits: [{ id, changes: { [imageField]: null } }] }),
        }).catch(() => {});
      }
      toast.success(tr(`ลบรูปของ ${codeOf(row)} แล้ว`, `Deleted image of ${codeOf(row)}`) + (j.kept_as_version ? tr(" — ย้อนคืนได้ที่ 🕘 ประวัติในหน้า SKU", " — restore it from 🕘 History on the SKU page") : ""));
      setDelAsk(null);
      await load(); onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("ลบรูปไม่สำเร็จ", "Failed to delete image"));
    } finally { setDelBusy(false); }
  };

  // มือถือ: ปุ่มถ่ายรูปต่อแถว (ของกลาง photo-capture) — จำแถวที่กดไว้ แล้วอัปเข้าแถวนั้น
  const camRow = useRef<Row | null>(null);
  const cap = usePhotoCapture({ onFiles: (fs) => { const r = camRow.current; if (r && fs.length) void uploadTo(r, fs); } });

  const openBulk = (files: File[]) => {
    const matched = matchFilesToCodes(files, rows.map(codeOf));
    setPending(matched.map((m) => ({ file: m.file, code: m.code, url: URL.createObjectURL(m.file) })));
  };
  const closeBulk = () => { pending?.forEach((p) => URL.revokeObjectURL(p.url)); setPending(null); };
  const confirmBulk = async () => {
    if (!pending) return;
    const groups = new Map<string, File[]>();
    for (const p of pending) if (p.code) groups.set(p.code, [...(groups.get(p.code) ?? []), p.file]);
    if (!groups.size) { toast.error(tr("ยังไม่ได้เลือก SKU ให้รูปไหนเลย", "No SKU selected for any image")); return; }
    setBulkBusy(true);
    let total = 0; const errs: string[] = [];
    for (const [code, files] of groups) {
      const row = rowByCode.get(code); if (!row) continue;
      const room = MAX_PER_RECORD - (imgs?.[String(row.id)]?.length ?? 0);
      if (room <= 0) { errs.push(tr(`${code}: รูปครบ ${MAX_PER_RECORD} แล้ว`, `${code}: already has ${MAX_PER_RECORD} images`)); continue; }
      if (files.length > room) errs.push(tr(`${code}: ใส่ได้อีก ${room} รูป ข้าม ${files.length - room}`, `${code}: room for ${room} more, skipped ${files.length - room}`));
      setBusyId(String(row.id));
      const res = await uploadImagesToRecord({ entityType, moduleKey, imageField, row, files: files.slice(0, room), actor });
      total += res.ok; errs.push(...res.errors);
    }
    setBusyId(null); setBulkBusy(false);
    closeBulk();
    if (errs.length) toast.warning(errs.slice(0, 4).join(" · "));
    if (total) { toast.success(tr(`เพิ่มรูปแล้ว ${total} รูป ใน ${groups.size} SKU`, `Added ${total} images to ${groups.size} SKUs`)); await load(); onChanged(); }
  };

  const drop = useFileDrop((files, key) => {
    if (key === "__bulk") { if (onRouteFiles) onRouteFiles(files); else openBulk(files); return; }
    const row = rows.find((r) => String(r.id) === key);
    if (row) void uploadTo(row, files);
  }, { accept: "image/", folders: !!onRouteFiles, disabled: !canDrop || !!busyId || bulkBusy, onReject: () => toast.error(tr("ลากได้เฉพาะไฟล์รูป", "Only image files can be dropped")), onBusy: () => toast.info(tr("กำลังอัปรูปอยู่ รอสักครู่", "Uploading images — please wait")) });

  const matchedCount = pending?.filter((p) => p.code).length ?? 0;

  // ── ขนาดรูป (ข้อ 4) ──
  const [px, setPx] = useUserPref<number>("child_image_board_px", 56, (v) => (typeof v === "number" && THUMB_SIZES.includes(v) ? v : null));
  const stepPx = (dir: 1 | -1) => { const i = THUMB_SIZES.indexOf(px); const n = THUMB_SIZES[Math.min(THUMB_SIZES.length - 1, Math.max(0, (i < 0 ? 0 : i) + dir))]; if (n !== px) setPx(n); };
  const wheelRef = useCtrlWheel((dir) => stepPx(dir === 1 ? -1 : 1));

  // ── จัดกลุ่มตามสี (ข้อ 1): MGN191-01 + 01S/01M/01L → การ์ดเดียว · ไซซ์ไม่ต้องใส่รูป (ใช้รูปตามสี) ──
  //   ไม่มีรหัสสีหลัก (มีแต่ไซซ์) = การ์ดแยกตามเดิม · ตารางลูกอื่นที่ไม่มีไซซ์ = หน้าตาเหมือนเดิม
  const groups = useMemo(() => {
    const sizesOf = new Map<string, Row[]>();
    for (const r of rows) { const s = splitSize(codeOf(r)); if (s && rowByCode.has(s.base)) (sizesOf.get(s.base) ?? sizesOf.set(s.base, []).get(s.base)!).push(r); }
    const out: { head: Row; sizes: Row[] }[] = [];
    for (const r of rows) {
      const s = splitSize(codeOf(r));
      if (s && rowByCode.has(s.base)) continue;
      out.push({ head: r, sizes: sizesOf.get(codeOf(r)) ?? [] });
    }
    return out;
  }, [rows, rowByCode]);   // eslint-disable-line react-hooks/exhaustive-deps
  const sizeTotal = groups.reduce((a, g) => a + g.sizes.length, 0);
  const hasImg = (r: Row) => (imgs?.[String(r.id)]?.length ?? 0) > 0;
  const colorsWithImg = groups.filter((g) => hasImg(g.head)).length;
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [openSizes, setOpenSizes] = useState<Set<string>>(new Set());   // ไซซ์ที่กางดู/ใส่รูปเฉพาะ (ข้อ 3)
  const toggleSize = (id: string) => setOpenSizes((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const shownGroups = onlyMissing ? groups.filter((g) => !hasImg(g.head)) : groups;

  /** การ์ดรูปของ 1 ระเบียน · inSize = การ์ดไซซ์ที่กางอยู่ใต้สี (ไม่มีรูป = "ใช้รูปตามสี" ไม่ใช่สีแดง) */
  const renderCard = (r: Row, opt: { inSize?: boolean; footer?: ReactNode } = {}) => {
    const id = String(r.id);
    const list = imgs?.[id] ?? [];
    const sub = subtitle?.(r);
    const over = drop.over === id;
    const tile = { width: px, height: px };
    return (
      <div key={id} {...(canDrop ? drop.zone(id) : {})}
        className={`rounded-lg border p-2 ${over ? "border-violet-400 bg-violet-50 ring-1 ring-violet-300" : opt.inSize ? "border-slate-200 bg-slate-50/60" : !list.length && imgs !== null ? "border-rose-200 bg-rose-50/20" : "border-slate-200 bg-white"}`}>
        <div className="flex items-center gap-1.5 mb-1.5 min-w-0">
          <button type="button" onClick={() => onOpen(id)} title={t("เปิดหน้า SKU นี้ (ตั้งรูปหลัก/ลบ/เรียงรูป)", "Open this SKU page (set main image / delete / reorder)")} className="font-mono text-xs font-medium text-slate-700 hover:text-violet-700 hover:underline truncate">{codeOf(r)}</button>
          {sub && <span className="text-[11px] text-slate-400 truncate">· {sub}</span>}
          <span className={`ml-auto shrink-0 text-[10px] ${list.length || opt.inSize ? "text-slate-400" : "text-rose-500"}`}>
            {busyId === id ? t("กำลังอัป…", "Uploading…") : imgs === null ? "…" : list.length ? t(`${list.length}/${MAX_PER_RECORD} รูป`, `${list.length}/${MAX_PER_RECORD} images`) : opt.inSize ? t("ใช้รูปตามสี", "Uses colour images") : t("ยังไม่มีรูป", "No images yet")}
          </span>
          {opt.inSize && <button type="button" onClick={() => toggleSize(id)} className="shrink-0 text-[11px] text-slate-400 hover:text-slate-600" aria-label={t("พับ", "Collapse")}>✕</button>}
        </div>
        {imgs === null ? (
          <div className="h-14 rounded bg-slate-100 animate-pulse" />
        ) : (
          <div className="flex flex-wrap gap-1">
            <ThumbStrip group={id} list={list} px={px} canEdit={canDrop && busyId !== id} canDelete={canDelete && busyId !== id}
              onView={(i) => setLb({ images: list.map((x) => ({ url: thumb(x, 1600), label: `${codeOf(r)}${x.is_primary ? t(" · รูปหลัก", " · main image") : ""}` })), index: i })}
              onReorder={(from, to) => void reorder(r, from, to)}
              onDelete={(a) => setDelAsk({ row: r, att: a })} />
            {canDrop && list.length < MAX_PER_RECORD && (
              <label style={tile} className={`rounded border border-dashed flex items-center justify-center text-[10px] text-center leading-tight cursor-pointer whitespace-pre-line ${over ? "border-violet-400 text-violet-600" : !list.length && !opt.inSize ? "border-rose-300 text-rose-500 hover:bg-rose-50" : "border-slate-300 text-slate-400 hover:bg-slate-50"}`}>
                {busyId === id ? <span className="w-4 h-4 border-2 border-slate-300 border-t-violet-600 rounded-full animate-spin" /> : list.length ? "＋" : t("ลากรูป\nมาวาง", "Drop\nimages")}
                <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) void uploadTo(r, fs); }} />
              </label>
            )}
            {canDrop && cap.touch && list.length < MAX_PER_RECORD && busyId !== id && (
              <button type="button" style={tile} onClick={() => { camRow.current = r; cap.openCamera(); }}
                className="rounded border border-dashed border-blue-300 bg-blue-50/60 text-[10px] leading-tight text-blue-700"><Icon name="camera" /><br />{t("ถ่ายรูป", "Camera")}</button>
            )}
          </div>
        )}
        {opt.footer}
      </div>
    );
  };

  return (
    <div {...drop.guard} className="space-y-2">
      {canDrop && (
        <div {...drop.zone("__bulk")} onClick={() => (onRouteFiles ? onRouteFiles(null) : fileInput.current?.click())} role="button" tabIndex={0}
          className={`rounded-lg border-2 border-dashed px-3 py-2 text-xs cursor-pointer ${drop.over === "__bulk" ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
          {onRouteFiles ? (
            <>
              {t("📂 โยนหลายโฟลเดอร์/หลายรูปตรงนี้ (หรือกดเพื่อเลือก) — ชื่อโฟลเดอร์ = รหัส SKU ลูก เช่น ", "📂 Drop multiple folders/images here (or click to choose) — folder name = child SKU code, e.g. ")}
              <span className="font-mono">{rows[0] ? `${codeOf(rows[0])}/` : "BCG11-01/"}</span>
              {t(" → เลือกได้ว่ารูปไหนลงปก · SKU ลูก · แกลเลอรี Parent · Hero · Description", " → choose which images go to cover · child SKU · Parent gallery · Hero · Description")}
            </>
          ) : (
            <>
              {t("📥 โยนหลายรูปพร้อมกันตรงนี้ (หรือกดเลือกไฟล์) — ระบบจับคู่ตามชื่อไฟล์ เช่น ", "📥 Drop many images at once here (or click to choose files) — matched by file name, e.g. ")}
              <span className="font-mono">{rows[0] ? `${codeOf(rows[0])}_1.jpg` : "MGN194-01_1.jpg"}</span>
              {t(" → ให้ตรวจก่อนยืนยัน", " → review before confirming")}
            </>
          )}
          <input ref={fileInput} type="file" accept="image/*" multiple className="hidden"
            onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) openBulk(fs); }} />
        </div>
      )}
      {error ? (
        <div className="flex items-center justify-between gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
          <span>⚠ {error}</span>
          <button type="button" onClick={() => void load()} className="shrink-0 h-7 px-2 rounded border border-red-200 bg-white">{t("ลองใหม่", "Retry")}</button>
        </div>
      ) : (
        <>
        {/* แถบสรุป (ข้อ 2) + ขนาดรูป (ข้อ 4) */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]" data-child-image-summary>
          {imgs !== null && (
            <>
              <span>{sizeTotal ? t("สีที่มีรูป", "Colours with images") : t("มีรูปแล้ว", "With images")} <b className="text-emerald-700">{colorsWithImg}/{groups.length}</b></span>
              {groups.length - colorsWithImg > 0 && <span className="text-rose-600">{t(`ขาดรูป ${groups.length - colorsWithImg}`, `${groups.length - colorsWithImg} missing`)}</span>}
              {sizeTotal > 0 && <span className="text-slate-400">{t(`· ${sizeTotal} ไซซ์ใช้รูปตามสี (ไม่ต้องใส่)`, `· ${sizeTotal} sizes use their colour's images`)}</span>}
            </>
          )}
          <span className="ml-auto inline-flex items-center gap-1.5">
            {imgs !== null && groups.length - colorsWithImg > 0 && (
              <button type="button" onClick={() => setOnlyMissing((v) => !v)}
                className={`h-7 px-2.5 rounded-full border text-[11.5px] ${onlyMissing ? "border-orange-300 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{t("เฉพาะที่ขาดรูป", "Missing only")}</button>
            )}
            <span className="inline-flex items-center overflow-hidden rounded-lg border border-slate-200" title={t("ขนาดรูป (Ctrl+ลูกกลิ้งบนกล่องได้)", "Image size (Ctrl+scroll on the board)")}>
              <button type="button" onClick={() => stepPx(-1)} disabled={px === THUMB_SIZES[0]} className="h-7 w-7 text-slate-500 hover:bg-slate-50 disabled:opacity-40" aria-label={t("รูปเล็กลง", "Smaller")}>−</button>
              <span className="px-1 text-[11px] text-slate-500 tabular-nums">{px}</span>
              <button type="button" onClick={() => stepPx(1)} disabled={px === THUMB_SIZES[THUMB_SIZES.length - 1]} className="h-7 w-7 text-slate-500 hover:bg-slate-50 disabled:opacity-40" aria-label={t("รูปใหญ่ขึ้น", "Larger")}>＋</button>
            </span>
          </span>
        </div>
        <div ref={wheelRef} className={`grid grid-cols-1 gap-2 ${px >= 96 ? "lg:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3"}`}>
          {shownGroups.map((g) => {
            if (!g.sizes.length) return renderCard(g.head);
            const opened = g.sizes.filter((s) => openSizes.has(String(s.id)));
            const footer = (
              <>
                {/* ไซซ์ = ชิปเล็ก ใช้รูปตามสี · ไซซ์ที่มีรูปของตัวเอง = ชิปเขียว (ข้อ 1 + 3) */}
                <div className="mt-2 pt-2 border-t border-dashed border-slate-200 flex flex-wrap items-center gap-1.5 text-[11.5px]" data-size-chips>
                  <span className="text-slate-400">{t("ไซซ์ใช้รูปตามสีนี้:", "Sizes use this colour's images:")}</span>
                  {g.sizes.map((s) => {
                    const sid = String(s.id);
                    const n = imgs?.[sid]?.length ?? 0;
                    const label = splitSize(codeOf(s))?.size ?? codeOf(s);
                    return (
                      <button key={sid} type="button" onClick={() => toggleSize(sid)} title={n ? t(`มีรูปเฉพาะไซซ์ ${n} รูป — กดดู/แก้`, `${n} size-specific images — click to view`) : t("กดเพื่อใส่รูปเฉพาะไซซ์นี้", "Click to add size-specific images")}
                        className={`rounded-full border px-2 py-0.5 font-mono ${openSizes.has(sid) ? "ring-1 ring-violet-300" : ""} ${n ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                        {label}{n ? ` · ${n}` : ""}
                      </button>
                    );
                  })}
                  {canDrop && (
                    <button type="button" onClick={() => setOpenSizes((p) => { const nx = new Set(p); const all = g.sizes.every((s) => nx.has(String(s.id))); g.sizes.forEach((s) => (all ? nx.delete(String(s.id)) : nx.add(String(s.id)))); return nx; })}
                      className="ml-auto text-[11.5px] text-orange-600 hover:underline">
                      {g.sizes.every((s) => openSizes.has(String(s.id))) ? t("พับไซซ์", "Hide sizes") : t("＋ ใส่รูปเฉพาะไซซ์", "＋ Size-specific images")}
                    </button>
                  )}
                </div>
                {opened.length > 0 && <div className="mt-2 grid grid-cols-1 gap-1.5">{opened.map((s) => renderCard(s, { inSize: true }))}</div>}
              </>
            );
            return renderCard(g.head, { footer });
          })}
          {onlyMissing && !shownGroups.length && <p className="text-[12px] text-slate-400 px-1 py-2">{t("ทุกสีมีรูปแล้ว", "Every colour has images")}</p>}
        </div>
        </>
      )}
      <p className="text-[10px] text-slate-400">
        {t("💡 กดรูป = ดูใหญ่", "💡 Click image = view large")}
        {canDrop ? t(" · ลากรูป = สลับตำแหน่ง (รูปแรก = รูปหลัก/รูปปก)", " · Drag image = reorder (first image = main image/cover)") : ""}
        {canDelete ? t(" · ✕ = ลบรูป", " · ✕ = delete image") : ""}
        {t(` · กดรหัส = เปิดหน้า SKU · ย่อรูป 1500px อัตโนมัติ · สูงสุด ${MAX_PER_RECORD} รูปต่อ SKU`, ` · Click code = open SKU page · auto-resized to 1500px · max ${MAX_PER_RECORD} images per SKU`)}
      </p>

      <ConfirmDialog open={!!delAsk} onClose={() => { if (!delBusy) setDelAsk(null); }} onConfirm={() => void confirmDelete()} loading={delBusy}
        variant="danger" title={t("ลบรูปนี้?", "Delete this image?")} confirmText={t("ลบรูป", "Delete image")}
        message={delAsk ? (
          <span className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumb(delAsk.att, 160)} alt="" className="h-16 w-16 shrink-0 rounded object-cover border border-slate-200" />
            <span>
              {t("ลบรูปนี้ออกจาก ", "Remove this image from ")}
              <b className="font-mono">{codeOf(delAsk.row)}</b>
              {delAsk.att.is_primary ? t(" (รูปหลัก — รูปถัดไปจะเป็นรูปหลักแทน)", " (main image — the next image becomes the main image)") : ""}
              {t(" · ย้อนคืนได้ที่ 🕘 ประวัติในหน้า SKU", " · restore from 🕘 History on the SKU page")}
            </span>
          </span>
        ) : ""} />

      {cap.ui}
      <ImageLightbox images={lb.images} index={lb.index} onClose={() => setLb((s) => ({ ...s, index: -1 }))} onIndex={(i) => setLb((s) => ({ ...s, index: i }))} />

      {pending && (
        <ERPModal open onClose={() => { if (!bulkBusy) closeBulk(); }} title={t("จับคู่รูปกับ SKU", "Match images to SKUs")} size="lg" defaultExpanded={false}
          footer={<>
            <button type="button" onClick={closeBulk} disabled={bulkBusy} className="h-9 px-4 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={() => void confirmBulk()} disabled={bulkBusy || matchedCount === 0} className="h-9 px-4 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50">{bulkBusy ? t("กำลังอัป…", "Uploading…") : t(`✅ อัป ${matchedCount} รูป`, `✅ Upload ${matchedCount} images`)}</button>
          </>}>
          <div className="space-y-2">
            <p className="text-sm text-slate-600">{t(`จับคู่ได้ ${matchedCount}/${pending.length} รูป — ตรวจ/เปลี่ยน SKU ได้ก่อนยืนยัน · รูปที่ "ข้าม" จะไม่ถูกอัป`, `Matched ${matchedCount}/${pending.length} images — review/change SKUs before confirming · images set to "Skip" won't be uploaded`)}</p>
            <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {pending.map((p, i) => (
                <li key={p.url} className="flex items-center gap-2 px-2 py-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" className="h-10 w-10 rounded object-cover border border-slate-200" />
                  <span className="min-w-0 flex-1 truncate text-xs text-slate-600" title={p.file.name}>{p.file.name}</span>
                  <select value={p.code ?? ""} onChange={(e) => setPending((s) => s && s.map((x, j) => (j === i ? { ...x, code: e.target.value || null } : x)))}
                    className={`h-8 rounded-md border px-2 text-xs ${p.code ? "border-slate-200" : "border-amber-300 bg-amber-50 text-amber-800"}`}>
                    <option value="">{t("— ข้าม (ไม่อัป) —", "— Skip (don't upload) —")}</option>
                    {rows.map((r) => <option key={String(r.id)} value={codeOf(r)}>{codeOf(r)}{subtitle?.(r) ? ` · ${subtitle(r)}` : ""}</option>)}
                  </select>
                </li>
              ))}
            </ul>
          </div>
        </ERPModal>
      )}
    </div>
  );
}
