"use client";
// คลังไฟล์: ป๊อปรายละเอียดไฟล์ — ปรับหน้าตาใหม่ 2026-12-15 (แบบที่เจ้าของอนุมัติ)
//   หัว = ชื่อไฟล์ · n / N · ‹ › · ×   |   ซ้าย = รูป (กด = ดูเต็มจอ ImageLightbox)   |   ขวา = การ์ดบน (ชื่อ · ประเภท · ชนิด · ขนาด · สินค้า)
//   + กล่องพับได้ 4 กล่อง (จัดกลุ่ม & ค้นหา · ไฟล์พิมพ์ PNG · ไฟล์ต้นฉบับ · ข้อมูลไฟล์) — พับแล้วโชว์สรุปบรรทัดเดียว · จำว่ากางกล่องไหนรายคน (useSectionLayout)
//   ท้าย = เมนูเครื่องมือ · เปิดใน Vector · ถังขยะ · ยกเลิก · บันทึก (Ctrl+S)
//   ของเดิมทุกปุ่มยังอยู่ครบ (เช็กลิสต์ในโน้ตงาน) — แค่ย้ายที่/พับเก็บ
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { ASSET_TYPE_LABEL, formatBytes } from "@/lib/assets";
import { withImageWidth } from "@/lib/r2-image";
import { type AssetRow, type AssetDetail, type AssetSize, type PrintItem } from "@/app/api/assets/shared";
import { AssetPicker } from "@/components/asset-picker";
import { printPreviewProblem } from "@/lib/print-file-policy";
import { PrintFileSlot, getAssetPrintInfo } from "./print-file-slot";
import { Spinner, LoadingOverlay } from "@/components/spinner";
import { DriveFolderFiles, DriveThumb, type DriveFile } from "@/components/drive-folder-files";
import { DriveUploadBox } from "@/components/drive-upload-box";
import { HelpButton } from "@/components/help-guides";
import { StorageProviderBadge } from "@/components/storage-rules/badge";
import type { AssetCollection } from "@/app/api/assets/collections/route";
import { type LookupItem, isImage, TYPE_ICON, driveFolderNameOf, commonNameSeed, uploadArtworkToDrive, useArtworkPathRule, pathMatchesRule, useDriveFolderMaps, brandFolderPath } from "./asset-shared";
import { useSaveShortcut } from "@/components/save-bar/use-save-shortcut";
import { SplitFamily } from "./split-family";
import { ResizeModal } from "./resize-modal";
import { AssetFileVersions } from "./resize-versions";
import { resizableType } from "@/lib/image-library-resize";
import { useRefresh } from "@/lib/refresh-bus";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { UploadTypeChooser, changeAssetKind, isUploadKind } from "./upload-type-chooser";
import { AssetKindBadges } from "./asset-kind-badges";
import { canSplitAsset } from "./split-actions";
import { OpenWithButtons } from "@/components/open-with";
import { Popover } from "@/components/popover";
import { ImageLightbox } from "@/components/image-lightbox";
import { ToneChip } from "@/components/tone-chip";
import { FileTypeIcon } from "@/components/file-type-icon";
import { FilePreviewBadge } from "@/components/file-preview";
import { CollapsibleSections, useSectionLayout } from "@/components/collapsible-sections";
import type { AssetPrintInfo } from "@/app/api/assets/[id]/print-file/route";
import nextDynamic from "next/dynamic";
// 🎨 เปลี่ยนสี → สำเนาใหม่ · ✏️ วาดบนรูป → สำเนาใหม่ · จัดการชนิด (โหลดตอนกด)
const AssetRecolorModal = nextDynamic(() => import("@/components/asset-recolor").then((m) => m.AssetRecolorModal), { ssr: false });
const ImageMarkupEditorModal = nextDynamic(() => import("@/components/image-markup-editor").then((m) => m.ImageMarkupEditorModal), { ssr: false });
const ManageTypesModal = nextDynamic(() => import("./manage-modals").then((m) => m.ManageTypesModal), { ssr: false });
import { CollectionMultiSelect, ArtTypeMultiSelect, PrintItemsField, SizesEditor, ParentSkuField, TagPickerField, Meta, UsageList } from "./asset-fields";

type Linked = { id: string; title: string; file_name: string; url: string | null };
const SOURCE_EXT = /\.(ai|psd|psb|pdf|eps|svg|cdr|dxf)$/i;
const isFolderUrl = (u: string) => /\/folders\//.test(u);
const LABEL = "w-16 shrink-0 pt-2 text-[13px] text-slate-500";
const LINK_BTN = "inline-flex min-h-9 items-center gap-1 rounded-md px-1.5 text-[13px] text-indigo-600 hover:bg-indigo-50 disabled:opacity-40";
const MENU_ITEM = "flex w-full min-h-10 items-center gap-2 rounded-md px-2.5 text-left text-[14px] text-slate-700 hover:bg-slate-100 disabled:opacity-40";

// ── รายละเอียดไฟล์ ──
export function DetailModal({ id, actor, collections, artTypes, onClose, onChanged, ids, onNavigate, onSplit }: {
  id: string; actor: string | null; collections: AssetCollection[]; artTypes: LookupItem[]; onClose: () => void; onChanged: () => void;
  ids?: string[]; onNavigate?: (id: string) => void;
  /** ✂️ แยกชิ้นจากไฟล์ออกแบบนี้ (รอบ 5) — ไม่ส่ง = ไม่โชว์ปุ่ม */
  onSplit?: (a: AssetRow) => void;
}) {
  const t = useT();
  const navIdx = ids ? ids.indexOf(id) : -1;
  const prevId = navIdx > 0 ? ids![navIdx - 1] : null;
  const nextId = ids && navIdx >= 0 && navIdx < ids.length - 1 ? ids![navIdx + 1] : null;
  const toast = useToast();
  const { can } = useAuth();
  const [kindOpen, setKindOpen] = useState(false);   // เปลี่ยนประเภทไฟล์ (รูปทั่วไป / Artwork / ไฟล์พิมพ์)
  const [d, setD] = useState<AssetDetail | null>(null);
  const [title, setTitle] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [keywords, setKeywords] = useState("");
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const [colList, setColList] = useState<AssetCollection[]>(collections);   // สำเนา + ต่อท้ายเมื่อสร้างอัลบั้มใหม่ในช่อง
  useEffect(() => { setColList((cur) => { const have = new Set(collections.map((c) => c.id)); return [...collections, ...cur.filter((c) => !have.has(c.id))]; }); }, [collections]);
  const [masterPath, setMasterPath] = useState("");
  const [masterUrl, setMasterUrl] = useState("");
  const [artTypesSel, setArtTypesSel] = useState<string[]>([]);          // ชนิดหลายอัน (m2m)
  const [artTypeList, setArtTypeList] = useState<LookupItem[]>(artTypes);
  const [manageTypes, setManageTypes] = useState(false);
  const [sizes, setSizes] = useState<AssetSize[]>([]);
  const [parentCodes, setParentCodes] = useState<string[]>([]);
  const [rule] = useArtworkPathRule();
  const [saving, setSaving] = useState(false);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [alsoDrive, setAlsoDrive] = useState(false);   // ตอนลบ: ทิ้งโฟลเดอร์ Drive ด้วยไหม
  const [replacing, setReplacing] = useState(false);
  const [zoom, setZoom] = useState(false);   // กดรูป → ดูเต็มจอ (ของกลาง ImageLightbox)
  const replaceRef = useRef<HTMLInputElement>(null);
  const [recolorOpen, setRecolorOpen] = useState(false);
  const [resizeOpen, setResizeOpen] = useState(false);
  const [markupOpen, setMarkupOpen] = useState(false);
  const [versionsKey, setVersionsKey] = useState(0);   // แทนที่/ย่อแล้ว → โหลดประวัติไฟล์ใหม่
  // ย่อไซส์เบื้องหลังเสร็จ → อัปเดตเฉพาะข้อมูลไฟล์ (ไม่ทับช่องที่กำลังพิมพ์ค้าง) + ประวัติไฟล์
  useRefresh(() => {
    setVersionsKey((k) => k + 1);
    apiFetch(`/api/assets/${id}`).then((r) => r.json()).then((j) => {
      const n = j?.data as AssetDetail | undefined; if (!n) return;
      setD((p) => p ? { ...p, file_name: n.file_name, content_type: n.content_type, ext: n.ext, size_bytes: n.size_bytes, width: n.width, height: n.height, url: n.url } : p);
    }).catch(() => {});
  });
  // เพิ่มไฟล์ต้นฉบับขึ้น Drive ย้อนหลัง — สร้างโฟลเดอร์ + ก็อปรูป preview ให้ · ไฟล์ใหญ่ส่งตรงผ่าน DriveUploadBox (ของกลาง)
  const [driveOn, setDriveOn] = useState(false);
  const [brandId, setBrandId] = useState("");
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [driveBusy, setDriveBusy] = useState(false);
  // โหมดปลายทาง Drive: สร้างโฟลเดอร์ใหม่ vs ใช้โฟลเดอร์เดียวกับรูปอื่น (ไม่อยากสร้างหลายโฟลเดอร์)
  const [driveMode, setDriveMode] = useState<"new" | "shared">("new");
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkConfirmSrc, setLinkConfirmSrc] = useState<AssetRow | null>(null);   // รูปต้นทางที่เลือก (รอ confirm)
  const [renameOpen, setRenameOpen] = useState(false);   // เปลี่ยนชื่อโฟลเดอร์ Drive (มีผลกับทุกรูปที่ใช้โฟลเดอร์นี้)
  const [renameName, setRenameName] = useState("");
  const [renameBusy, setRenameBusy] = useState(false);
  const [printItems, setPrintItems] = useState<PrintItem[]>([]);   // Artwork ในแผ่น + จำนวน (source='print')
  const { brandBase, typeSub } = useDriveFolderMaps();
  const [pathAuto, setPathAuto] = useState(true);   // path ต้นฉบับตามโฟลเดอร์อัตโนมัติ (พิมพ์แก้เอง = หยุด)
  // ไฟล์ในโฟลเดอร์ต้นฉบับ (โหลดครั้งเดียว ใช้ทั้งการ์ดไฟล์หลัก + รายการไฟล์) · รูปที่ใช้ต้นฉบับเดียวกัน (master_url เดียวกัน)
  const [folderFiles, setFolderFiles] = useState<DriveFile[]>([]);
  const [folderLoading, setFolderLoading] = useState(false);
  const [folderKey, setFolderKey] = useState(0);
  const [linked, setLinked] = useState<Linked[]>([]);
  const [linkedKey, setLinkedKey] = useState(0);
  const [addLinkOpen, setAddLinkOpen] = useState(false);
  const [printInfo, setPrintInfo] = useState<AssetPrintInfo | null>(null);

  const loadDetail = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/assets/${id}`); const j = await res.json();
      if (j.error) throw new Error(j.error);
      const det = j.data as AssetDetail;
      setD(det); setTitle(det.title); setTags(det.tags ?? []); setCollectionIds(det.collection_ids ?? []);
      setMasterPath(det.master_path ?? ""); setMasterUrl(det.master_url ?? ""); setKeywords(det.keywords ?? "");
      setArtTypesSel(det.artwork_types?.length ? det.artwork_types : (det.artwork_type ? [det.artwork_type] : []));
      setSizes(det.sizes ?? []); setParentCodes(det.parent_sku_codes ?? []); setBrandId(det.brand_id ?? "");
      setPrintItems(det.print_items ?? []);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เปิดไฟล์ไม่สำเร็จ", "Failed to open file")); onClose(); }
  }, [id, toast, onClose]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void loadDetail(); }, [loadDetail]);
  useEffect(() => { apiFetch("/api/drive").then((r) => r.json()).then((j) => setDriveOn(!!j.configured)).catch(() => {}); }, []);
  useEffect(() => { apiFetch("/api/brands").then((r) => r.json()).then((j) => setBrands(((j.data ?? []) as { id: string; name: string; hide_in_artwork?: boolean }[]).filter((b) => !b.hide_in_artwork))).catch(() => {}); }, []);
  // รวมชนิดจาก prop เข้า list (เผื่อ lookup โหลดหลัง mount) โดยไม่ทับตัวที่เพิ่งเพิ่ม inline
  useEffect(() => { setArtTypeList((cur) => { const s = new Set(cur.map((x) => x.name)); return [...cur, ...artTypes.filter((x) => !s.has(x.name))]; }); }, [artTypes]);

  // โฟลเดอร์ที่บันทึกแล้ว (ใช้ค่าใน DB ไม่ใช่ช่องที่กำลังพิมพ์ — กันยิงโหลดทุกตัวอักษร)
  const savedFolder = d?.master_url && isFolderUrl(d.master_url) ? d.master_url : "";
  useEffect(() => {
    if (!savedFolder) { setFolderFiles([]); return; }
    let alive = true; setFolderLoading(true);
    apiFetch(`/api/drive/folder-files?folder=${encodeURIComponent(savedFolder)}`).then((r) => r.json())
      .then((j) => { if (alive) setFolderFiles((j.files ?? []) as DriveFile[]); }).catch(() => { if (alive) setFolderFiles([]); })
      .finally(() => { if (alive) setFolderLoading(false); });
    return () => { alive = false; };
  }, [savedFolder, folderKey]);
  useEffect(() => {
    if (!savedFolder) { setLinked([]); return; }
    let alive = true;
    apiFetch(`/api/assets/drive-folders/link?folder=${encodeURIComponent(savedFolder)}`).then((r) => r.json())
      .then((j) => { if (alive) setLinked((j.data ?? []) as Linked[]); }).catch(() => {});
    return () => { alive = false; };
  }, [savedFolder, linkedKey]);
  // สรุปไฟล์พิมพ์ตอนกล่องยังพับ (เปิดกล่องแล้ว PrintFileSlot อัปเดตให้ทาง onInfo)
  useEffect(() => {
    if (d?.source !== "artwork") { setPrintInfo(null); return; }
    let alive = true;
    getAssetPrintInfo(d.id).then((i) => { if (alive) setPrintInfo(i); }).catch(() => {});
    return () => { alive = false; };
  }, [d?.id, d?.source]);
  const mainSource = useMemo(() => folderFiles.find((f) => SOURCE_EXT.test(f.name)) ?? null, [folderFiles]);

  const reloadTypes = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/lookups?type=artwork_type&_=${Date.now()}`); const j = await r.json();
      setArtTypeList(((j.data ?? []) as { id: string; name: string }[]).map((x) => ({ id: String(x.id), name: x.name })));
    } catch { /* ใช้ลิสต์เดิม */ }
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const res = await apiFetch(`/api/assets/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, tags, collection_ids: collectionIds, master_path: masterPath, master_url: masterUrl, artwork_types: artTypesSel, keywords, sizes, parent_sku_codes: parentCodes, ...(d?.source === "print" ? { print_items: printItems } : {}) }),
      });
      const j = await res.json(); if (j.error) throw new Error(j.error);
      // เอาออกจากอัลบั้ม → แจ้งผลมีปุ่ม "ย้อนกลับ" 5 วิ (ใส่อัลบั้มเดิมคืน · API ลงประวัติทั้งตอนเอาออกและตอนย้อน)
      const removed = (d?.collection_ids ?? []).filter((x) => !collectionIds.includes(x));
      if (removed.length) {
        const names = removed.map((x) => colList.find((c) => c.id === x)?.name ?? "").filter(Boolean);
        const kept = collectionIds;
        toast.undo(`${t("บันทึกแล้ว · เอาออกจากอัลบั้ม", "Saved · removed from")} ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2}` : ""}`, async () => {
          const r2 = await apiFetch(`/api/assets/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ collection_ids: [...new Set([...kept, ...removed])] }) });
          const j2 = await r2.json().catch(() => ({}));
          if (!r2.ok || j2.error) { toast.error(j2.error || t("ย้อนกลับไม่สำเร็จ", "Undo failed")); return; }
          toast.success(t("ใส่กลับเข้าอัลบั้มเดิมแล้ว", "Restored to album")); await loadDetail(); onChanged();
        });
      } else toast.success(t("บันทึกแล้ว", "Saved"));
      await loadDetail(); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setSaving(false); }
  };

  const trash = async () => {
    setConfirmTrash(false);
    try {
      const res = await apiFetch(`/api/assets/${id}${alsoDrive ? "?drive=1" : ""}`, { method: "DELETE" });
      const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error || t("ลบไม่สำเร็จ", "Delete failed"));
      toast.success(j.driveTrashed ? t("ย้ายลงถังขยะ + ทิ้งโฟลเดอร์ Drive แล้ว", "Moved to trash + Drive folder deleted") : t("ย้ายลงถังขยะแล้ว", "Moved to trash"));
      if (alsoDrive && !j.driveTrashed) toast.warning(t("ลบไฟล์ในคลังแล้ว แต่ทิ้งโฟลเดอร์ Drive ไม่สำเร็จ — ลองลบใน Drive เอง", "Deleted from library, but failed to trash the Drive folder — try deleting it in Drive yourself"));
      onChanged(); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Delete failed")); }
  };

  const restore = async () => {
    try {
      const res = await apiFetch(`/api/assets/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restore: true }),
      });
      const j = await res.json(); if (j.error) throw new Error(j.error);
      toast.success(t("กู้คืนแล้ว", "Restored")); onChanged(); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("กู้คืนไม่สำเร็จ", "Restore failed")); }
  };

  const copyLink = () => {
    if (!d) return;
    navigator.clipboard?.writeText(window.location.origin + d.url).then(
      () => toast.success(t("คัดลอกลิงก์แล้ว", "Link copied")), () => toast.error(t("คัดลอกไม่สำเร็จ", "Copy failed")));
  };
  const copyPath = () => {
    if (!masterPath) return;
    navigator.clipboard?.writeText(masterPath).then(
      () => toast.success(t("คัดลอก path แล้ว — เปิด File Explorer แล้ววาง (Ctrl+V) ที่ช่องที่อยู่", "Path copied — open File Explorer and paste (Ctrl+V) into the address bar")),
      () => toast.error(t("คัดลอกไม่สำเร็จ", "Copy failed")));
  };
  // เปิดโฟลเดอร์ผ่าน custom protocol (ต้องติดตั้ง "ตัวเปิดโฟลเดอร์" ครั้งเดียว/เครื่อง) — ถ้ายังไม่ติดตั้งจะไม่เกิดอะไร ใช้ปุ่มคัดลอกแทน
  const openFolder = () => { if (masterPath) window.location.href = "erpfolder:" + encodeURIComponent(masterPath); };

  // แทนที่ไฟล์ — เขียนทับ key เดิม → ทุกที่ที่ใช้รูปนี้เห็นรูปใหม่ทันที
  const doReplace = async (file: File) => {
    // การ์ดงานพิมพ์: แทนที่ได้แค่รูปตัวอย่าง — PDF/EPS/AI ต้องไป Drive (lib/print-file-policy)
    const bad = d?.source === "print" ? printPreviewProblem(file.name, file.type) : null;
    if (bad) { toast.error(t(bad.th, bad.en)); return; }
    setReplacing(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (actor) fd.append("actor", actor);
      if (file.type.startsWith("image/")) {
        const dim = await new Promise<{ w: number; h: number } | null>((res) => {
          const img = new Image(); const u = URL.createObjectURL(file);
          img.onload = () => { res({ w: img.naturalWidth, h: img.naturalHeight }); URL.revokeObjectURL(u); };
          img.onerror = () => { res(null); URL.revokeObjectURL(u); };
          img.src = u;
        });
        if (dim) { fd.append("width", String(dim.w)); fd.append("height", String(dim.h)); }
      }
      const res = await apiFetch(`/api/assets/${id}/replace`, { method: "POST", body: fd });
      const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error || t("แทนที่ไม่สำเร็จ", "Replace failed"));
      // ต้นฉบับเก็บในประวัติไฟล์แล้ว → ปุ่มย้อนกลับในแจ้งผล (ของกลาง toast.undo)
      const vid = j.version_id as string | undefined;
      if (vid) toast.undo(t("แทนที่ไฟล์แล้ว · ต้นฉบับเก็บในประวัติไฟล์", "File replaced · original kept in history"), async () => {
        const r = await apiFetch(`/api/assets/${id}/versions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version_id: vid, actor }) });
        if (r.ok) { toast.success(t("กู้ไฟล์เดิมแล้ว", "Original restored")); await loadDetail(); setVersionsKey((k) => k + 1); onChanged(); }
        else toast.error(t("กู้คืนไม่สำเร็จ", "Restore failed"));
      }, { ms: 10000 });
      else toast.success(t("แทนที่ไฟล์แล้ว", "File replaced"));
      await loadDetail(); setVersionsKey((k) => k + 1); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("แทนที่ไม่สำเร็จ", "Replace failed")); }
    finally { setReplacing(false); }
  };

  // ✏️ วาดบนรูป → บันทึกเป็นสำเนาใหม่ในคลัง (รูปเดิมไม่ถูกแตะ) · ย้อนกลับ = ย้ายสำเนาลงถังขยะ
  const saveMarkup = async (file: File) => {
    if (!d) return;
    const fd = new FormData();
    const name = `${(title.trim() || d.file_name).replace(/\.[^.]+$/, "")} (${t("วาด", "marked")})`;
    fd.append("file", file); fd.append("title", name);
    fd.append("source_asset_id", d.source_asset_id || d.id);
    if (d.width && d.height) { fd.append("width", String(d.width)); fd.append("height", String(d.height)); }
    if (d.collection_ids?.length) fd.append("collection_ids", JSON.stringify(d.collection_ids));
    if (actor) fd.append("actor", actor);
    const res = await apiFetch("/api/assets", { method: "POST", body: fd });
    const j = await res.json().catch(() => ({ error: t("บันทึกไม่สำเร็จ", "Save failed") }));
    if (!res.ok || j.error || !j.data) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
    const copy = j.data as AssetRow;
    toast.undo(`${t("บันทึกรูปที่วาดเป็นสำเนาใหม่แล้ว", "Saved the marked image as a new copy")} “${copy.title}”`, async () => {
      const r = await apiFetch(`/api/assets/${copy.id}`, { method: "DELETE" });
      if (!r.ok) { toast.error(t("ย้อนกลับไม่สำเร็จ", "Undo failed")); return; }
      toast.success(t("ย้ายสำเนาลงถังขยะแล้ว", "Copy moved to trash")); onChanged();
    });
    onChanged();
  };

  // สร้างโฟลเดอร์ Drive + ก็อปรูป preview (จาก R2 ไม่ลบของเดิม) → เก็บลิงก์โฟลเดอร์ทันที (ไฟล์ต้นฉบับอัปผ่านกล่องอัป Drive ข้างล่าง)
  const doDriveUpload = async () => {
    if (!brandId) { toast.error(t("เลือกแบรนด์ก่อน (ไว้จัดโฟลเดอร์)", "Select a brand first (to organize the folder)")); return; }
    if (!d) return;
    setDriveBusy(true);
    try {
      let previewFile: File | null = null;
      if (isImage(d)) {
        try { const r = await apiFetch(d.url); const blob = await r.blob(); previewFile = new File([blob], `${(title.trim() || d.file_name)}.png`, { type: blob.type || "image/png" }); } catch { /* ไม่มี preview ก็ยังสร้างโฟลเดอร์ได้ */ }
      }
      const { folderLink } = await uploadArtworkToDrive({ name: title.trim() || d.file_name, artworkType: artTypesSel[0], brandId, srcFiles: [], previewFile });
      if (folderLink) {
        await afterFolderSet(folderLink);
        toast.success(t("สร้างโฟลเดอร์ + ดึงรูป preview แล้ว", "Folder created + preview pulled"));
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : t("อัป Drive ไม่สำเร็จ", "Drive upload failed")); }
    finally { setDriveBusy(false); }
  };
  // ได้โฟลเดอร์ใหม่ → เก็บลิงก์ + path ต้นฉบับตามโฟลเดอร์ (ถ้ายัง auto) = <ฐานแบรนด์>\<ซับชนิด>\<ชื่องาน>
  const afterFolderSet = async (folderLink: string) => {
    if (!d) return;
    setMasterUrl(folderLink);
    const newPath = pathAuto ? brandFolderPath(title.trim() || d.file_name, brandId, artTypesSel[0], brandBase, typeSub) : "";
    const patch: Record<string, unknown> = { master_url: folderLink };
    if (newPath) { patch.master_path = newPath; setMasterPath(newPath); }
    await apiFetch(`/api/assets/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    setFolderKey((k) => k + 1); await loadDetail(); onChanged();
  };

  // ผูกไฟล์นี้เข้าโฟลเดอร์ Drive เดียวกับรูปที่เลือก (ไม่สร้างโฟลเดอร์ใหม่) + ก็อปรูป preview เข้าไปด้วย
  const linkToSharedFolder = async (src: AssetRow) => {
    if (!d) return;
    if (src.id === id) { toast.error(t("เลือกรูปอื่นที่ไม่ใช่รูปนี้", "Pick a different image, not this one")); return; }
    if (!isFolderUrl(src.master_url ?? "")) { toast.error(`${t("รูป", "Image")} “${src.title || src.file_name}” ${t("ยังไม่มีโฟลเดอร์ Drive — เลือกรูปที่มีโฟลเดอร์แล้ว", "has no Drive folder yet — pick an image that already has a folder")}`); return; }
    setLinkBusy(true);
    try {
      const res = await apiFetch("/api/assets/drive-folders/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, source_id: src.id, follow_path: pathAuto }) });
      const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error || t("ผูกโฟลเดอร์ไม่สำเร็จ", "Failed to link folder"));
      if (j.folderLink) { setMasterUrl(j.folderLink); await loadDetail(); onChanged(); }   // path ตามโฟลเดอร์ (server เซ็ตให้เมื่อ follow_path) → loadDetail สะท้อน
      toast.success(`${t("ผูกโฟลเดอร์เดียวกับ", "Linked to the same folder as")} “${src.title || src.file_name}” ${t("แล้ว", "")}`);
      setLinkPickerOpen(false);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ผูกโฟลเดอร์ไม่สำเร็จ", "Failed to link folder")); }
    finally { setLinkBusy(false); }
  };

  // 🔗 ไฟล์ต้นฉบับ 1 ไฟล์ ↔ หลายรูป (ข้อมูลเดิม: master_url ชี้โฟลเดอร์เดียวกัน · ไม่มีตารางใหม่)
  // เชื่อมรูปอื่นเข้าต้นฉบับนี้ (+ ก็อปรูปตัวอย่างเข้าโฟลเดอร์) · ย้อนกลับ = คืนที่อยู่เดิมของรูปเหล่านั้น
  const linkOthers = async (rows: AssetRow[]) => {
    const others = rows.filter((r) => r.id !== id && !linked.some((l) => l.id === r.id));
    if (!others.length || !savedFolder) return;
    setLinkBusy(true);
    try {
      const res = await apiFetch("/api/assets/drive-folders/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: others.map((r) => r.id), source_id: id, follow_path: true }) });
      const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error || t("เชื่อมรูปไม่สำเร็จ", "Failed to link images"));
      const before = others.map((r) => ({ id: r.id, master_url: r.master_url ?? null, master_path: r.master_path ?? null }));
      setLinkedKey((k) => k + 1); onChanged();
      toast.undo(`${t("เชื่อมกับไฟล์ต้นฉบับนี้แล้ว", "Linked to this source file")} ${others.length} ${t("รูป", "image(s)")}`, async () => {
        for (const b of before) await apiFetch(`/api/assets/${b.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ master_url: b.master_url, master_path: b.master_path }) });
        toast.success(t("คืนค่าเดิมแล้ว", "Reverted")); setLinkedKey((k) => k + 1); onChanged();
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เชื่อมรูปไม่สำเร็จ", "Failed to link images")); }
    finally { setLinkBusy(false); }
  };
  // เอารูปออกจากต้นฉบับนี้ (ล้างลิงก์/path ของรูปนั้น · ไฟล์ใน Drive ไม่ถูกแตะ) · ย้อนกลับได้
  const unlinkOther = async (l: Linked) => {
    try {
      const cur = await apiFetch(`/api/assets/${l.id}`).then((r) => r.json());
      const prev = { master_url: (cur?.data?.master_url as string | null) ?? null, master_path: (cur?.data?.master_path as string | null) ?? null };
      const res = await apiFetch(`/api/assets/${l.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ master_url: null, master_path: null }) });
      const j = await res.json().catch(() => ({})); if (!res.ok || j.error) throw new Error(j.error || t("เอาออกไม่สำเร็จ", "Remove failed"));
      setLinked((cur2) => cur2.filter((x) => x.id !== l.id)); onChanged();
      toast.undo(`${t("เอา", "Removed")} “${l.title}” ${t("ออกจากไฟล์ต้นฉบับแล้ว", "from the source file")}`, async () => {
        const r = await apiFetch(`/api/assets/${l.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(prev) });
        if (!r.ok) { toast.error(t("ย้อนกลับไม่สำเร็จ", "Undo failed")); return; }
        toast.success(t("เชื่อมกลับแล้ว", "Linked back")); setLinkedKey((k) => k + 1); onChanged();
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เอาออกไม่สำเร็จ", "Remove failed")); }
  };

  // เปลี่ยนชื่อโฟลเดอร์ Drive จริง + อัปเดต path ของ "ทุกรูปที่ใช้โฟลเดอร์นี้"
  const doRenameFolder = async () => {
    const nm = renameName.trim();
    if (!nm) { toast.error(t("ใส่ชื่อใหม่ก่อน", "Enter a new name first")); return; }
    setRenameBusy(true);
    try {
      const res = await apiFetch("/api/assets/drive-folders/rename", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folder_url: masterUrl, new_name: nm }) });
      const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error || t("เปลี่ยนชื่อไม่สำเร็จ", "Rename failed"));
      toast.success(`${t("เปลี่ยนชื่อโฟลเดอร์เป็น", "Renamed folder to")} “${nm}” ${t("แล้ว · อัปเดต", "· updated")} ${j.count ?? 1} ${t("รูปที่ใช้โฟลเดอร์นี้", "images using this folder")}`);
      setRenameOpen(false); await loadDetail(); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เปลี่ยนชื่อไม่สำเร็จ", "Rename failed")); }
    finally { setRenameBusy(false); }
  };

  const trashed = d?.status === "trashed";
  useSaveShortcut(save, { enabled: !!d && !trashed && !saving });   // Ctrl+S / ⌘S = บันทึก (ของกลาง · แป้นไทยได้)
  const pathWarn = !trashed && !!masterPath.trim() && !pathMatchesRule(masterPath, rule.base_paths);
  // มีข้อมูลที่ยังไม่ได้บันทึก → ถามก่อนปิด (ป๊อปฟอร์ม §19)
  const dirty = !!d && !trashed && JSON.stringify([title, tags, collectionIds, masterPath, masterUrl, artTypesSel, keywords, sizes, parentCodes, d.source === "print" ? printItems : null])
    !== JSON.stringify([d.title, d.tags ?? [], d.collection_ids ?? [], d.master_path ?? "", d.master_url ?? "", d.artwork_types?.length ? d.artwork_types : (d.artwork_type ? [d.artwork_type] : []), d.keywords ?? "", d.sizes ?? [], d.parent_sku_codes ?? [], d.source === "print" ? (d.print_items ?? []) : null]);

  // กล่องพับได้ — จำรายคนว่ากางกล่องไหน (ของกลาง useSectionLayout → user_ui_prefs)
  const isArtwork = d?.source === "artwork";
  const sectionIds = useMemo(() => ["group", ...(isArtwork ? ["print"] : []), "source", "info"], [isArtwork]);
  const layout = useSectionLayout("asset_detail_modal", sectionIds, { collapsed: COLLAPSED_DEFAULT });

  const fileName = d ? (d.ext && !/\.[a-z0-9]{2,5}$/i.test(d.file_name) ? `${d.file_name}.${d.ext}` : d.file_name) : "";
  const hasDriveLink = /drive\.google\.com/i.test(d?.master_url ?? "");

  const toolsMenu = d && (
    <Popover align="left" panelClassName="w-64 p-1.5"
      trigger={(toggle, open) => (
        <button type="button" onClick={toggle} aria-expanded={open} aria-haspopup="menu"
          className="h-11 sm:h-10 px-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 hover:bg-slate-50">
          <Icon name="tools" size={16} /><span className="hidden sm:inline">{t("เครื่องมือ", "Tools")}</span>
        </button>
      )}>
      {(close) => (
        <div role="menu" className="flex flex-col">
          <a href={d.url} target="_blank" rel="noreferrer" onClick={close} className={MENU_ITEM}><Icon name="download" size={16} />{t("ดาวน์โหลด", "Download")}</a>
          <button type="button" onClick={() => { close(); copyLink(); }} className={MENU_ITEM}><Icon name="link" size={16} />{t("คัดลอกลิงก์", "Copy link")}</button>
          {!trashed && <button type="button" disabled={replacing} onClick={() => { close(); replaceRef.current?.click(); }} className={MENU_ITEM}>
            <Icon name="arrows-exchange" size={16} />{replacing ? t("กำลังแทนที่…", "Replacing…") : t("แทนที่ไฟล์", "Replace file")}</button>}
          {!trashed && resizableType(d) && <button type="button" onClick={() => { close(); setResizeOpen(true); }} className={MENU_ITEM}><Icon name="minimize" size={16} />{t("ย่อไซส์", "Resize")}</button>}
          {!trashed && d.asset_type === "image" && <button type="button" onClick={() => { close(); setRecolorOpen(true); }} className={MENU_ITEM}
            title={d.vector_key ? t("เปลี่ยนทีละสี (มีไฟล์เวกเตอร์)", "Recolor each color (has vector)") : t("เปลี่ยนเป็นสีเดียวทั้งชิ้น", "Tint to one color")}>
            <Icon name="palette" size={16} />{t("เปลี่ยนสี → สำเนาใหม่", "Recolor → new copy")}</button>}
          {!trashed && onSplit && canSplitAsset(d) && <button type="button" onClick={() => { close(); onSplit(d); }} className={MENU_ITEM}
            title={t("แยกชิ้นงานออกจากไฟล์นี้เป็น PNG พื้นใส (ไฟล์ต้นทางไม่ถูกแตะ)", "Split pieces from this file into transparent PNGs (original untouched)")}>
            <Icon name="scissors" size={16} />{d.split_at ? t("แยกชิ้นอีกครั้ง", "Split again") : t("แยกชิ้นเป็น PNG", "Split into PNGs")}</button>}
          {isImage(d) && <a href={`/design/vector/trace?asset=${encodeURIComponent(d.id)}`} target="_blank" rel="noreferrer" onClick={close} className={MENU_ITEM}
            title={t("เปิดหน้าแปลงรูปเป็นเส้น (ทำในเครื่อง ไม่เสียค่าบริการ)", "Open the trace page (runs on your device, free)")}>
            <Icon name="vector-bezier" size={16} />{t("แปลงเป็นเส้นเวกเตอร์", "Trace to vector")}<Icon name="external-link" size={13} className="ml-auto text-slate-400" /></a>}
          {!trashed && isImage(d) && <button type="button" onClick={() => { close(); setMarkupOpen(true); }} className={MENU_ITEM}
            title={t("วาด/เขียนกำกับบนรูป แล้วบันทึกเป็นสำเนาใหม่ (รูปเดิมไม่ถูกแตะ)", "Draw on the image and save as a new copy (original untouched)")}>
            <Icon name="pencil" size={16} />{t("วาดบนรูป → สำเนาใหม่", "Draw on image → new copy")}</button>}
        </div>
      )}
    </Popover>
  );

  return (
    <ERPModal open onClose={onClose} title={d?.file_name ?? t("รายละเอียดไฟล์", "File details")} size="xl" hasUnsavedChanges={dirty && !saving}
      headerActions={onNavigate && ids && navIdx >= 0 ? (
        <div className="flex items-center gap-1.5">
          <span className="hidden sm:inline text-[13px] text-slate-500 tabular-nums">{navIdx + 1} / {ids.length}</span>
          <button type="button" onClick={() => prevId && onNavigate(prevId)} disabled={!prevId} title={t("รูปก่อนหน้า", "Previous image")} aria-label={t("รูปก่อนหน้า", "Previous image")}
            className="h-9 w-9 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-30"><Icon name="chevron-right" size={16} className="rotate-180" /></button>
          <button type="button" onClick={() => nextId && onNavigate(nextId)} disabled={!nextId} title={t("รูปถัดไป", "Next image")} aria-label={t("รูปถัดไป", "Next image")}
            className="h-9 w-9 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-30"><Icon name="chevron-right" size={16} /></button>
        </div>
      ) : undefined}
      footer={
        <div className="flex items-center w-full gap-2">
          {toolsMenu}
          {/* เปิดใน Vector Editor ตามชนิดไฟล์ (ทะเบียน lib/open-with) · ไฟล์ใน Drive ("drive:<id>") = ทำสำเนาฝั่ง Google */}
          {d && !trashed && <OpenWithButtons variant="icon" file={{ name: fileName, size: d.size_bytes }}
            source={d.r2_key.startsWith("drive:") ? { type: "drive", driveFileId: d.r2_key.slice(6) } : { type: "url", url: d.url, key: `r2:${d.r2_key}` }}
            origin={{ label: `คลังไฟล์: ${d.title || d.file_name}`, href: typeof window !== "undefined" ? window.location.pathname + window.location.search : null }} />}
          {trashed
            ? <button onClick={restore} className="h-11 sm:h-10 px-4 text-sm font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 inline-flex items-center gap-1.5"><Icon name="refresh" size={15} />{t("กู้คืน", "Restore")}</button>
            : d && <button onClick={() => { setAlsoDrive(false); setConfirmTrash(true); }} title={t("ย้ายลงถังขยะ (กู้คืนได้ 30 วัน)", "Move to trash (recoverable for 30 days)")} aria-label={t("ลบ", "Delete")}
                className="h-11 w-11 sm:h-10 sm:w-10 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-rose-600 hover:bg-rose-50"><Icon name="trash" size={17} /></button>}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="hidden sm:inline-flex h-10 px-4 items-center text-sm border border-slate-200 rounded-lg bg-white hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          {!trashed && <button onClick={save} disabled={saving || !d} className="h-11 sm:h-10 px-5 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-2">
            {saving && <Spinner size={14} />}{saving ? t("บันทึก…", "Saving…") : t("บันทึก", "Save")}<span className="hidden sm:inline text-[11px] opacity-60">Ctrl+S</span></button>}
          <input ref={replaceRef} type="file" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void doReplace(f); e.currentTarget.value = ""; }} />
        </div>
      }>
      {(driveBusy || linkBusy) && <LoadingOverlay message={linkBusy ? t("กำลังผูกโฟลเดอร์ + ก็อปรูป…", "Linking folder + copying images…") : t("กำลังทำงานกับ Drive… อาจใช้เวลาสักครู่", "Working with Drive… this may take a moment")} />}
      {!d ? (
        <div className="py-12 text-center text-slate-400 text-sm">{t("กำลังโหลด…", "Loading…")}</div>
      ) : (
        <div className="flex flex-col md:flex-row gap-5 md:gap-7">
          {/* ── ซ้าย: รูป ── */}
          <div className="md:w-[340px] md:shrink-0 flex flex-col gap-1.5">
            <div className="aspect-square max-h-[60vh] md:max-h-none w-full rounded-xl flex items-center justify-center overflow-hidden bg-slate-50"
              style={{ backgroundImage: "linear-gradient(45deg,#f1f2f4 25%,transparent 25%,transparent 75%,#f1f2f4 75%),linear-gradient(45deg,#f1f2f4 25%,transparent 25%,transparent 75%,#f1f2f4 75%)", backgroundSize: "20px 20px", backgroundPosition: "0 0,10px 10px" }}>
              {isImage(d) ? (
                <button type="button" onClick={() => setZoom(true)} title={t("กดเพื่อดูรูปใหญ่", "Click to view larger")}
                  className="w-full h-full flex items-center justify-center cursor-zoom-in">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={withImageWidth(d.url, 768) ?? d.url} alt={d.title} className="max-w-full max-h-full object-contain" />
                </button>
              ) : d.asset_type === "video" ? (
                <video src={d.url} controls playsInline preload="metadata" className="max-w-full max-h-full rounded-lg bg-black" />
              ) : <div className="text-center"><div className="text-5xl">{TYPE_ICON[d.asset_type]}</div><p className="text-[11px] text-slate-400 mt-2">{(d.ext ?? "").toUpperCase()}</p></div>}
            </div>
            {isImage(d) && <span className="text-center text-[12px] text-slate-500">{t("กดรูปเพื่อดูใหญ่", "Tap the image to enlarge")}</span>}
          </div>

          {/* ── ขวา: การ์ดบน + กล่องพับได้ ── */}
          <div className="flex-1 min-w-0 flex flex-col gap-3 text-sm">
            <div className="rounded-xl border border-slate-200 p-3.5 sm:p-4 flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span className={`${LABEL} pt-0`}>{t("ชื่อไฟล์", "Name")}</span>
                <input value={title} onChange={(e) => setTitle(e.target.value)} disabled={trashed} aria-label={t("ชื่อไฟล์", "File name")}
                  className="flex-1 min-w-0 h-11 sm:h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50" />
              </div>
              {isUploadKind(d.source) && (
                <div className="flex items-center gap-3">
                  <span className={`${LABEL} pt-0`}>{t("ประเภท", "Kind")}</span>
                  <span className="flex items-center gap-2 flex-wrap text-[12px] text-slate-500">
                    <AssetKindBadges a={d} />
                    {!trashed && can("assets.edit") && (
                      <button type="button" onClick={() => setKindOpen(true)} className={LINK_BTN}><Icon name="arrows-exchange" size={13} />{t("เปลี่ยน", "Change")}</button>
                    )}
                  </span>
                </div>
              )}
              {isArtwork && (
                <div className="flex items-start gap-3">
                  <span className={LABEL}>{t("ชนิด", "Type")}</span>
                  <div className="flex-1 min-w-0 pt-1"><ArtTypeMultiSelect value={artTypesSel} types={artTypeList} onChange={setArtTypesSel}
                    onCreated={(x) => setArtTypeList((c) => [...c, x])} disabled={trashed} onManage={can("assets.edit") ? () => setManageTypes(true) : undefined} /></div>
                </div>
              )}
              {(d.source === "artwork" || d.source === "print") && (
                <>
                  <div className="flex items-start gap-3">
                    <span className={LABEL}>{d.source === "print" ? t("ขนาดแผ่น", "Sheet") : t("ขนาด", "Size")}</span>
                    <div className="flex-1 min-w-0"><SizesEditor aspect value={sizes} onChange={setSizes} disabled={trashed} ratioHint={d.width && d.height ? d.width / d.height : null} /></div>
                  </div>
                  {/* งานพิมพ์: Artwork ในแผ่น + จำนวน (แก้แล้วกด "บันทึก") */}
                  {d.source === "print" && <PrintItemsField value={printItems} onChange={setPrintItems} disabled={trashed} />}
                  <div className="flex items-start gap-3">
                    <span className={LABEL}>{t("สินค้า", "Products")}</span>
                    <div className="flex-1 min-w-0 pt-1.5"><ParentSkuField value={parentCodes} onChange={setParentCodes} disabled={trashed} /></div>
                  </div>
                </>
              )}
            </div>

            <CollapsibleSections layout={layout} toolbar={false} className="!space-y-2.5" sections={[
              {
                id: "group", title: t("จัดกลุ่ม & ค้นหา", "Grouping & search"),
                summary: `${t("อัลบั้ม", "Albums")} ${collectionIds.length} · ${t("แท็ก", "Tags")} ${tags.length} · ${t("คำค้น", "Keywords")} ${keywords.trim() ? keywords.trim().split(/[\s,]+/).length : 0}`,
                children: (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-start gap-3">
                      <span className={LABEL}>{t("อัลบั้ม", "Albums")}</span>
                      {/* ของกลาง: ชิปเฉพาะอัลบั้มที่อยู่ (เกิน 6 ย่อ) + "+ เพิ่มอัลบั้ม" ค้นได้ โชว์เส้นทางแม่ — components/album-picker */}
                      <div className="flex-1 min-w-0 pt-1"><CollectionMultiSelect value={collectionIds} collections={colList} onChange={setCollectionIds} onCreated={(c) => setColList((cur) => [...cur, c])} disabled={trashed} /></div>
                    </div>
                    <div className="flex items-start gap-3">
                      <span className={LABEL}>{t("แท็ก", "Tags")}</span>
                      <div className="flex-1 min-w-0 pt-1.5">{trashed ? <span className="text-[12px] text-slate-400">{tags.join(", ") || "—"}</span> : <TagPickerField value={tags} onChange={setTags} />}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`${LABEL} pt-0`}>{t("คำค้น", "Keywords")}</span>
                      <input value={keywords} onChange={(e) => setKeywords(e.target.value)} disabled={trashed} aria-label={t("คำค้นเพิ่มเติม", "Extra keywords")}
                        placeholder={t("คำค้นเพิ่มเติม เช่น flower ดอกไม้ summer", "Extra keywords e.g. flower summer")}
                        className="flex-1 min-w-0 h-11 sm:h-9 px-3 text-[13px] border border-slate-200 rounded-lg disabled:bg-slate-50" />
                    </div>
                  </div>
                ),
              },
              ...(isArtwork ? [{
                id: "print", title: t("ไฟล์พิมพ์ PNG", "Print PNG"),
                summary: printInfo ? (printInfo.file && printInfo.exists ? printInfo.file.name : t("ยังไม่มี", "None yet")) : "…",
                // ไฟล์พิมพ์ PNG ตัวจริง (ไฟล์เดียวกับที่หน้าจัดเรียงใช้) — ลาก/อัป/ใช้ไฟล์จาก Drive/ดาวน์โหลด อยู่ในตัวเดิม
                children: <PrintFileSlot key={d.id} assetId={d.id} previewUrl={d.url} readOnly={trashed} bare onInfo={setPrintInfo} />,
              }] : []),
              {
                id: "source", title: t("ไฟล์ต้นฉบับ", "Source file"),
                summary: `${mainSource?.name ?? (savedFolder ? driveFolderNameOf({ master_path: d.master_path, title: d.title, file_name: d.file_name }) : (d.master_path ? d.master_path.split(/[\\/]/).pop() : t("ยังไม่มี", "None yet")))}${linked.length > 1 ? ` · ${t("ใช้กับ", "used by")} ${linked.length} ${t("รูป", "images")}` : ""}`,
                children: (
                  <div className="flex flex-col gap-3 text-[13px]">
                    {/* การ์ดไฟล์หลัก: ภาพตัวอย่างจริงที่ Drive ทำให้ (AI/PSD/PDF · ไม่ต้องโหลดไฟล์ทั้งก้อน) · ไม่มี = ไอคอนชนิดไฟล์ */}
                    {(mainSource || masterPath) && (
                      <div className="flex items-center gap-3">
                        {mainSource ? <DriveThumb file={mainSource} size={56} /> : <span className="h-14 w-14 shrink-0 flex items-center justify-center rounded-md bg-slate-50"><FileTypeIcon ext={masterPath} size={40} /></span>}
                        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                          <span className="font-medium text-[14px] text-slate-800 truncate" title={mainSource?.name ?? masterPath}>{mainSource?.name ?? masterPath.split(/[\\/]/).pop()}</span>
                          {mainSource && <FilePreviewBadge name={mainSource.name} size={mainSource.size ?? null} className="self-start" />}
                          {masterPath && <span className="text-[12px] text-slate-500 truncate font-mono" title={masterPath}>{masterPath}</span>}
                        </span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
                      {mainSource && <OpenWithButtons variant="link" file={{ name: mainSource.name, size: mainSource.size ?? null }} source={{ type: "drive", driveFileId: mainSource.shortcutTargetId || mainSource.id }}
                        origin={{ label: `คลังไฟล์: ${d.title || d.file_name}`, href: typeof window !== "undefined" ? window.location.pathname + window.location.search : null }} />}
                      <button type="button" onClick={openFolder} disabled={!masterPath} className={LINK_BTN}><Icon name="folder-open" size={14} />{t("เปิดโฟลเดอร์", "Open folder")}</button>
                      <button type="button" onClick={copyPath} disabled={!masterPath} className={LINK_BTN}><Icon name="copy" size={14} />{t("คัดลอก path", "Copy path")}</button>
                      {masterUrl && <a href={masterUrl} target="_blank" rel="noreferrer" className={LINK_BTN}><Icon name="external-link" size={14} />{t("เปิดต้นฉบับ", "Open source")}</a>}
                      {!trashed && isFolderUrl(masterUrl) && (
                        <button type="button" onClick={() => { setRenameName(driveFolderNameOf({ master_path: masterPath, title: d.title, file_name: d.file_name })); setRenameOpen(true); }} className={LINK_BTN}>
                          <Icon name="pencil" size={14} />{t("เปลี่ยนชื่อโฟลเดอร์", "Rename folder")}</button>
                      )}
                    </div>

                    {/* ที่อยู่ไฟล์ — คลังเก็บแค่ "ที่อยู่/ลิงก์" ไม่ได้เก็บไฟล์ใหญ่ (อยู่ NAS หรือ Drive ก็ได้) */}
                    <div className="flex flex-col gap-1.5">
                      <input value={masterPath} onChange={(e) => { setMasterPath(e.target.value); setPathAuto(false); }} disabled={trashed} aria-label={t("path ไฟล์ต้นฉบับ", "Source file path")}
                        placeholder={t("\\\\nas\\Artwork\\PIX\\PIX32-02_v3.ai  หรือ  Z:\\Artwork\\…", "\\\\nas\\Artwork\\PIX\\PIX32-02_v3.ai  or  Z:\\Artwork\\…")}
                        className={`w-full h-11 sm:h-9 px-2.5 text-[12px] border rounded-lg font-mono disabled:bg-slate-50 ${pathWarn ? "border-amber-300 bg-amber-50/40" : "border-slate-200"}`} />
                      {pathWarn && <p className="text-[11px] text-amber-600">{t("⚠ ไม่ได้อยู่ในโฟลเดอร์มาตรฐาน — ควรเก็บใต้", "⚠ Not under a standard folder — should be stored under")} <b className="font-mono">{rule.base_paths.join(t(" หรือ ", " or "))}</b></p>}
                      <input value={masterUrl} onChange={(e) => setMasterUrl(e.target.value)} disabled={trashed} aria-label={t("ลิงก์ไฟล์ต้นฉบับ", "Source file link")}
                        placeholder={t("ลิงก์ Google Drive / Synology (เปิดได้ทุกที่) — ไม่ใส่ก็ได้", "Google Drive / Synology link (opens anywhere) — optional")}
                        className="w-full h-11 sm:h-9 px-2.5 text-[12px] border border-slate-200 rounded-lg disabled:bg-slate-50" />
                    </div>

                    {/* ไฟล์ต้นฉบับ 1 ไฟล์ ใช้กับหลายรูป (รูปที่ผูกโฟลเดอร์เดียวกัน) */}
                    {savedFolder && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-slate-500 mr-0.5">{t("ใช้กับ", "Used by")} {linked.length} {t("รูป", "images")}</span>
                        {linked.map((l) => (
                          <span key={l.id} className={`relative h-10 w-10 sm:h-9 sm:w-9 rounded-md bg-slate-50 border flex items-center justify-center overflow-hidden ${l.id === id ? "border-indigo-500 ring-1 ring-indigo-500" : "border-slate-200"}`} title={l.title}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {l.url ? <img src={withImageWidth(l.url, 96) ?? l.url} alt={l.title} className="h-full w-full object-contain" /> : <Icon name="photo" size={14} />}
                            {l.id !== id && !trashed && (
                              <button type="button" onClick={() => void unlinkOther(l)} aria-label={`${t("เอาออก", "Remove")} ${l.title}`} title={t("เอารูปนี้ออกจากไฟล์ต้นฉบับ (ย้อนกลับได้)", "Remove this image from the source file (undoable)")}
                                className="absolute -top-0.5 -right-0.5 h-4 w-4 rounded-full bg-slate-500 text-white text-[10px] leading-none flex items-center justify-center hover:bg-rose-500">×</button>
                            )}
                          </span>
                        ))}
                        {!trashed && <button type="button" onClick={() => setAddLinkOpen(true)} disabled={linkBusy} className={LINK_BTN}>{t("+ เชื่อมรูปอื่น", "+ Link another image")}</button>}
                      </div>
                    )}

                    {/* ในโฟลเดอร์นี้มีไฟล์อะไรบ้าง (ของกลาง) — ปุ่มเปิดทีละไฟล์ใน Drive */}
                    {savedFolder && (
                      <div className="border-t border-slate-100 pt-2.5">
                        <div className="flex justify-end -mb-6 relative z-[1]">
                          <button type="button" onClick={() => setFolderKey((k) => k + 1)} disabled={folderLoading} className={`${LINK_BTN} text-[12px]`}><Icon name="refresh" size={13} />{t("รีเฟรช", "Refresh")}</button>
                        </div>
                        <DriveFolderFiles files={folderFiles} loading={folderLoading} title={t("ไฟล์ในโฟลเดอร์", "Files in the folder")} />
                      </div>
                    )}

                    {/* อัปไฟล์ต้นฉบับขึ้น Drive ย้อนหลัง (ลืมใส่ตอนสร้าง) → สร้างโฟลเดอร์ใหม่ หรือ ใช้โฟลเดอร์เดียวกับรูปอื่น */}
                    {driveOn && !trashed && (
                      <div className="border-t border-slate-100 pt-2.5 flex flex-col gap-2">
                        <div className="flex items-center justify-between"><span className="text-slate-500">{t("อัปไฟล์ต้นฉบับขึ้น Drive", "Upload source files to Drive")}</span><HelpButton guideKey="drive-link" /></div>
                        <div className="flex gap-1 p-0.5 bg-slate-100 rounded-lg">
                          <button type="button" onClick={() => setDriveMode("new")}
                            className={`flex-1 min-h-9 text-[12px] font-medium rounded-md transition ${driveMode === "new" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{savedFolder ? t("อัปเข้าโฟลเดอร์นี้", "Upload into this folder") : t("โฟลเดอร์ใหม่", "New folder")}</button>
                          <button type="button" onClick={() => setDriveMode("shared")}
                            className={`flex-1 min-h-9 text-[12px] font-medium rounded-md transition ${driveMode === "shared" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{t("ใช้โฟลเดอร์เดียวกับรูปอื่น", "Use another image's folder")}</button>
                        </div>
                        {driveMode === "new" ? (
                          <>
                            {!savedFolder && (
                              <select value={brandId} onChange={(e) => setBrandId(e.target.value)} aria-label={t("แบรนด์", "Brand")}
                                className={`w-full h-11 sm:h-9 px-2 text-[12px] border rounded-lg bg-white ${brandId ? "border-slate-200" : "border-amber-300"}`}>
                                <option value="">{t("— เลือกแบรนด์ (ไว้จัดโฟลเดอร์) —", "— Select brand (to organize the folder) —")}</option>
                                {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                              </select>
                            )}
                            {/* ของกลาง DriveUploadBox: ลากวาง + แถบ % + ไฟล์ใหญ่ถึง 5GB (ส่งทีละชิ้น) · ยังไม่มีโฟลเดอร์ = สร้างให้ตอนไฟล์แรก + ก็อปรูปตัวอย่าง */}
                            <DriveUploadBox list={null} folderUrl={savedFolder || null} accept=".ai,.psd,.psb,.pdf,.eps,.svg,.cdr,.dxf,.png,.jpg,.jpeg,.tif,.tiff,.zip"
                              hint={t("หรือลาก AI / PSD / PDF มาวาง · ใหญ่ได้ถึง 5GB", "or drag AI / PSD / PDF here · up to 5GB")}
                              startUpload={async (file) => {
                                if (!savedFolder && !brandId) throw new Error(t("เลือกแบรนด์ก่อน (ไว้จัดโฟลเดอร์)", "Select a brand first (to organize the folder)"));
                                const r = await apiFetch(`/api/assets/${id}/drive-session`, { method: "POST", headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ name: file.name, mime: file.type, size: file.size, brand_id: brandId, artwork_type: artTypesSel[0] ?? "", folder_name: title.trim() || d.file_name }) });
                                const j = await r.json().catch(() => ({}));
                                if (!r.ok || j.error || !j.data) throw new Error(j.error || t("เชื่อม Google Drive ไม่สำเร็จ", "Couldn't connect to Google Drive"));
                                return { upload_url: j.data.upload_url as string, folder_url: j.data.folder_url as string };
                              }}
                              onUploaded={async ({ folderUrl }) => { if (!savedFolder) await afterFolderSet(folderUrl); else setFolderKey((k) => k + 1); }} />
                            {!savedFolder && (
                              <button type="button" onClick={doDriveUpload} disabled={driveBusy || !brandId}
                                className="w-full h-11 sm:h-9 text-[13px] font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 inline-flex items-center justify-center gap-2">
                                {driveBusy && <Spinner size={13} />}{driveBusy ? t("กำลังทำ…", "Working…") : t("สร้างโฟลเดอร์ + ดึงรูป", "Create folder + pull preview")}
                              </button>
                            )}
                            {!savedFolder && <p className="text-[11px] text-slate-400">{t("ยังไม่แนบไฟล์ต้นฉบับก็กดได้ — จะสร้างโฟลเดอร์ Drive + ก็อปรูปตัวอย่างเข้าไปให้ แล้วค่อยลากไฟล์ .ai เข้าเองทีหลัง", "You can click even without attaching source files — it will create a Drive folder + copy the preview in, then you can drag the .ai file in later")}</p>}
                          </>
                        ) : (
                          <>
                            <p className="text-[11px] text-slate-400">{t("เลือกรูปที่มีโฟลเดอร์อยู่แล้ว → ผูกรูปนี้เข้าโฟลเดอร์เดียวกัน + ก็อปรูปตัวอย่างของรูปนี้เข้าไปด้วย (ไม่สร้างโฟลเดอร์ใหม่)", "Pick an image that already has a folder → link this image into the same folder + copy this image's preview in (no new folder created)")}</p>
                            <button type="button" onClick={() => setLinkPickerOpen(true)} disabled={linkBusy}
                              className="w-full h-11 sm:h-9 text-[13px] font-medium border border-indigo-200 text-indigo-700 bg-indigo-50 rounded-lg hover:bg-indigo-100 disabled:opacity-50 inline-flex items-center justify-center gap-2">
                              {linkBusy && <Spinner size={13} />}{linkBusy ? t("กำลังผูกโฟลเดอร์…", "Linking folder…") : t("เลือกรูปที่มีโฟลเดอร์แล้ว", "Pick an image that has a folder")}
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ),
              },
              {
                id: "info", title: t("ข้อมูลไฟล์", "File info"),
                summary: `${formatBytes(d.size_bytes)} · R2${hasDriveLink ? " + Drive" : ""} · ${d.usages.length ? `${t("ใช้", "used in")} ${d.usages.length} ${t("ที่", "places")}` : t("ยังไม่ถูกใช้", "not used")}`,
                children: (
                  <div className="text-[13px]">
                    <table className="w-full">
                      <tbody>
                        <Meta label={t("ชนิดไฟล์", "File type")} value={`${ASSET_TYPE_LABEL[d.asset_type]}${d.ext ? ` ${d.ext.toUpperCase()}` : ""}`} />
                        <Meta label={t("ขนาดไฟล์", "File size")} value={formatBytes(d.size_bytes)} />
                        {/* ที่เก็บ (ป้ายกลาง) — ตัวไฟล์/รูปตัวอย่างในคลังอยู่ R2 · ต้นฉบับอยู่ Drive ถ้าผูกโฟลเดอร์ไว้ */}
                        <Meta label={t("ที่เก็บ", "Stored in")} value={
                          <span className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                            <StorageProviderBadge provider="r2" title={t("ไฟล์ในคลัง / รูปตัวอย่าง", "Library file / preview")} />
                            {hasDriveLink && <StorageProviderBadge provider="drive" href={d.master_url} title={t("ไฟล์ต้นฉบับบน Google Drive", "Source files on Google Drive")} />}
                          </span>
                        } />
                        {d.width && d.height ? <Meta label={t("ความละเอียด", "Resolution")} value={`${d.width} × ${d.height}`} /> : null}
                        <Meta label={t("ผู้อัป", "Uploaded by")} value={d.uploaded_by ?? "—"} />
                        <Meta label={t("วันที่อัป", "Uploaded at")} value={new Date(d.created_at).toLocaleString(t("th-TH", "en-GB"))} />
                        {!d.usages.length && <Meta label={t("ใช้ที่", "Used in")} value={<ToneChip tone="success">{t("ยังไม่ถูกใช้ — ลบได้", "Not used — can be deleted")}</ToneChip>} />}
                      </tbody>
                    </table>
                    {d.usages.length > 0 && <UsageList usages={d.usages} />}
                    {/* ✂️ PNG ที่แยกจากไฟล์ออกแบบ: มาจากไฟล์ไหน + ชิ้นพี่น้อง */}
                    <SplitFamily asset={d} onOpen={onNavigate} onChanged={onChanged} />
                    {/* 🕘 ประวัติไฟล์: ต้นฉบับที่ถูกแทนที่/ย่อไซส์ → กู้คืนได้ (resize-versions) */}
                    <AssetFileVersions assetId={d.id} reloadKey={versionsKey} canRestore={!trashed} actor={actor} onRestored={async () => { await loadDetail(); onChanged(); }} />
                  </div>
                ),
              },
            ]} />
          </div>
        </div>
      )}

      {kindOpen && d && (
        <UploadTypeChooser mode="change" count={1} menuGuess={isUploadKind(d.source) ? d.source : "upload"} onClose={() => setKindOpen(false)}
          onPick={(k) => { setKindOpen(false); void changeAssetKind([d], k, { toast, t, onDone: async () => { await loadDetail(); onChanged(); } }); }} />
      )}
      {manageTypes && <ManageTypesModal types={artTypeList} onClose={() => setManageTypes(false)} onChanged={() => void reloadTypes()} />}
      {resizeOpen && d && <ResizeModal assets={[d]} actor={actor} onClose={() => setResizeOpen(false)} />}
      {recolorOpen && d && <AssetRecolorModal asset={d} actor={actor} onClose={() => setRecolorOpen(false)} onSaved={() => onChanged()} />}
      {markupOpen && d && <ImageMarkupEditorModal sourceUrl={d.url} fileName={d.file_name} actor={actor ?? undefined} onClose={() => setMarkupOpen(false)} onExport={saveMarkup} />}
      {zoom && d && isImage(d) && <ImageLightbox images={[{ url: d.url, label: d.title || d.file_name }]} index={0} onIndex={() => {}} onClose={() => setZoom(false)} />}

      <ConfirmDialog open={confirmTrash} onClose={() => setConfirmTrash(false)} onConfirm={trash}
        title={t("ย้ายไฟล์ลงถังขยะ?", "Move file to trash?")} confirmText={t("ย้ายลงถังขยะ", "Move to trash")} variant="danger"
        message={
          <div>
            <p>{t("ไฟล์นี้จะถูกย้ายลงถังขยะ — กู้คืนได้ภายใน 30 วัน", "This file will be moved to trash — recoverable within 30 days")}</p>
            {isFolderUrl(masterUrl) && (
              <label className="flex items-start gap-2 mt-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 cursor-pointer">
                <input type="checkbox" checked={alsoDrive} onChange={(e) => setAlsoDrive(e.target.checked)} className="mt-0.5 shrink-0" />
                <span className="text-[12px] text-rose-700">
                  <b>{t("ลบโฟลเดอร์ใน Google Drive ด้วย", "Also delete the folder in Google Drive")}</b>
                  <span className="block text-[11px] text-rose-600 mt-0.5">{t("โฟลเดอร์ + ไฟล์ต้นฉบับข้างในจะถูกย้ายไป “ถังขยะของ Drive” (ยังกู้คืนได้ในถังขยะ Drive ~30 วัน)", "The folder + source files inside will be moved to “Drive trash” (still recoverable in Drive trash for ~30 days)")}</span>
                  {linked.length > 1 && <span className="block text-[11px] text-rose-700 font-medium mt-1">{t(`⚠ โฟลเดอร์นี้ใช้กับอีก ${linked.length - 1} รูป`, `⚠ This folder is also used by ${linked.length - 1} other image(s)`)}</span>}
                </span>
              </label>
            )}
          </div>
        } />

      {/* เลือกรูปต้นทางเพื่อผูกโฟลเดอร์เดียวกัน (โหมด ใช้โฟลเดอร์เดียวกับรูปอื่น) */}
      <AssetPicker open={linkPickerOpen} onClose={() => setLinkPickerOpen(false)} typeFilter="image" defaultSource={d?.source === "print" ? "print" : "artwork"} requireDriveFolder
        defaultSearch={commonNameSeed([d?.title ?? title])}
        title={d?.source === "print" ? t("เลือกงานพิมพ์ที่มีโฟลเดอร์ Drive แล้ว", "Select a print job that already has a Drive folder") : t("เลือกรูปที่มีโฟลเดอร์ Drive แล้ว", "Select an image that already has a Drive folder")} contextLabel={t("ผูกโฟลเดอร์เดียวกับงานนี้", "Link to the same folder as this item")}
        onSelect={(assets) => { const s = assets[0]; if (s) { setLinkPickerOpen(false); setLinkConfirmSrc(s); } }} />
      {/* + เชื่อมรูปอื่น เข้าไฟล์ต้นฉบับนี้ (เลือกได้หลายรูป) */}
      <AssetPicker open={addLinkOpen} onClose={() => setAddLinkOpen(false)} multiple typeFilter="image" defaultSource={d?.source === "print" ? "print" : "artwork"}
        defaultSearch={commonNameSeed([d?.title ?? title])}
        title={t("เลือกรูปที่ใช้ไฟล์ต้นฉบับเดียวกัน", "Select images that use the same source file")} contextLabel={t("เชื่อมกับไฟล์ต้นฉบับนี้", "Link to this source file")}
        onSelect={(assets) => { setAddLinkOpen(false); void linkOthers(assets); }} />
      {/* เปลี่ยนชื่อโฟลเดอร์ Drive — มีผลกับทุกรูปที่ใช้โฟลเดอร์นี้ */}
      <ConfirmDialog open={renameOpen} onClose={() => setRenameOpen(false)} onConfirm={doRenameFolder}
        title={t("เปลี่ยนชื่อโฟลเดอร์ต้นฉบับ", "Rename source folder")} confirmText={renameBusy ? t("กำลังเปลี่ยน…", "Renaming…") : t("เปลี่ยนชื่อ", "Rename")} loading={renameBusy}
        message={
          <div>
            <p className="mb-2">{t("เปลี่ยนชื่อโฟลเดอร์ใน Google Drive จริง — และอัปเดต path ให้", "Rename the actual folder in Google Drive — and update the path for")}<b>{t("ทุกรูปที่ใช้โฟลเดอร์นี้", "all images using this folder")}</b>{t("ด้วย", " too")}</p>
            <input value={renameName} onChange={(e) => setRenameName(e.target.value)} autoFocus
              onKeyDown={(e) => { if (e.key === "Enter" && !renameBusy) void doRenameFolder(); }}
              placeholder={t("ชื่อโฟลเดอร์ใหม่", "New folder name")}
              className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            <p className="text-[11px] text-slate-400 mt-1.5">{t("ไฟล์ข้างในไม่ถูกแตะ · ชื่อรูปในคลังไม่เปลี่ยน (เปลี่ยนแค่ชื่อโฟลเดอร์)", "Files inside are untouched · image names in the library don't change (only the folder name changes)")}</p>
          </div>
        } />

      {/* ยืนยันก่อนผูก — โชว์ชื่อโฟลเดอร์ปลายทาง */}
      <ConfirmDialog open={!!linkConfirmSrc} onClose={() => setLinkConfirmSrc(null)}
        onConfirm={() => { const s = linkConfirmSrc; setLinkConfirmSrc(null); if (s) void linkToSharedFolder(s); }}
        title={t("ผูกเข้าโฟลเดอร์นี้?", "Link into this folder?")} confirmText={t("ผูกโฟลเดอร์", "Link folder")}
        message={linkConfirmSrc ? `${t("จะผูกรูปนี้เข้าโฟลเดอร์", "Will link this image into folder")} “${driveFolderNameOf(linkConfirmSrc)}” (${t("เดียวกับ", "same as")} “${linkConfirmSrc.title || linkConfirmSrc.file_name}”) + ${t("ก็อปรูปตัวอย่างเข้าไปด้วย", "and copy the preview in too")}` : ""} />
    </ERPModal>
  );
}

const COLLAPSED_DEFAULT = ["source", "info"];
