"use client";

// ============================================================
// 📸 SAMPLE Images — อัลบั้มรูปตัวอย่างประจำแบรนด์ + ส่งรูปเข้าใบงานใน Design Dashboard (เจ้าของขอ 2026-11-13)
//
// แถบแบรนด์ด้านบน → หน้าแฟ้ม = การ์ดอัลบั้ม ปกรวมรูป (ของกลาง AlbumCover แบบ C) เรียงวันที่ลง (1 แบรนด์ 1 วัน = 1 อัลบั้ม) → กดเปิดอัลบั้ม / ← กลับ
// ลากรูปมาวาง (ทั้งโฟลเดอร์ก็ได้) → ย่อ ≤2400px + JPEG → คลังไฟล์กลาง → เปิดอัลบั้มอยู่ = เข้าอัลบั้มนั้น · หน้าแฟ้ม = อัลบั้มของแบรนด์ + วันนี้ (ไม่มีขั้นรอ)
//   แท็บ "ทุกแบรนด์" = เลือกแบรนด์ที่ปุ่มในกรอบวางรูปก่อนวาง (จำแบรนด์ล่าสุด)
// ไม่มีระบบรอย้ายแล้ว (เจ้าของสั่ง "ไม่ต้องทำเป็นรอ") — รูปอยู่ในอัลบั้มตลอด · ส่งเข้าใบงานแล้วมีป้าย → DS-xxxx
// เลือกรูป → "ส่งไป Design Dashboard" → ตัวเลือกใบงานกลาง (กรองแบรนด์ของอัลบั้มไว้ให้) → ใบงานแนบรูปเดิมจากคลัง (ไม่ก๊อปไฟล์)
// อัลบั้มไม่ระบุแบรนด์ (ลงก่อนมีระบบแบรนด์) → ปุ่ม "ย้ายอัลบั้มเข้าแบรนด์" (ป้าย แนะนำ = แบรนด์ของใบงานที่รูปถูกส่งไป)
// ของกลาง: StandaloneShell · useFileDrop · UploadProgress · BulkActionBar · ConfirmDialog · gallery-columns · DesignSheetPickerModal
// ค้นหา + เรียง (เจ้าของสั่ง 2026-11-15): แถวค้นหาใต้แถบแบรนด์ — หน้าแฟ้มค้นอัลบั้มทุกชั้น · ในอัลบั้มค้นรูป/อัลบั้มย่อย/เลข DS · วิธีเรียงจำรายคน
// หน้าตาแถบแบรนด์/การ์ดอัลบั้ม/เส้นทาง/ช่องรูป = ./parts ใช้ร่วมกับแท็บ "SAMPLE Images" ในตัวเลือกไฟล์กลาง (./picker · AssetPicker) — แก้ที่ parts ทั้งสองที่เปลี่ยนตาม
// ข้อมูล: components/sample-images/api.ts → API กลางเดิม · ตรรกะ: lib/sample-images · doc: docs/sample-images.md
// สิทธิ์: ดู assets.view · ลงรูป assets.upload · ลบ assets.delete · เอากลับ/ย้ายอัลบั้มเข้าแบรนด์ assets.edit · ส่งเข้าใบงาน attachments.upload
// ============================================================

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { usePushToast, useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { Popover } from "@/components/popover";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { getAlbumSettings } from "@/components/asset-library/contents/api";
import { filePathOf, useFileDrop } from "@/components/file-drop";
import { useMarqueeSelect } from "@/lib/use-marquee-select";
import { DropAlbumDialog, commonFolderName, type DropMode, type DropPlan, type DropSplit } from "./drop-album-dialog";
import { folderGroups } from "@/lib/sample-sku-split";
import { LinkProductDialog } from "./link-product-dialog";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { usePhotoCapture } from "@/components/photo-capture";
import { BulkActionBar } from "@/components/bulk-action-bar";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { GALLERY_COL_CHOICES, GalleryColumnsControl, useGalleryColumns } from "@/components/gallery-columns";
import { DesignSheetPickerModal, type PickedDesignSheet } from "@/components/design-sheet-picker";
import { useUserPref } from "@/lib/use-user-pref";
import { useStepHistory } from "@/lib/use-step-history";
import { AlbumCover } from "@/components/album-cover";
import { AlbumDropDialog } from "./album-drop-dialog";
import { SampleTwoPane } from "./two-pane";
import { MassLinkPanel, SkuChipsDialog, PRODUCT_DRAG } from "./mass-link-panel";
import type { SkuPickerItem } from "@/components/marketing-sku-picker-modal";
import { ImageLightbox } from "@/components/image-lightbox";
import { brandCards, brandViewItems, albumMonthKey } from "@/lib/sample-images";
import { SAMPLE_SUB_SORTS, isAutoAlbumName, isSubSort, sortSubAlbums, parentGroupOf, type SampleSubSort } from "@/lib/sample-images";
import { SampleAlbumPickerModal } from "./album-picker";
import type { CustomerLinkTarget } from "./customer-link-dialog";
import type { SkuMatchTarget } from "./sku-match-dialog";
import { SampleSendDialog, type SampleCustomerSave } from "./send-dialog";
import { AttachPreviewButton } from "@/components/file-preview";
import { useMediaQuery } from "@/lib/use-media-query";
import { SAMPLE_ALBUM_SORTS, SAMPLE_NOTE_MAX, SAMPLE_PHOTO_SORTS, SAMPLE_TAB_ALL, SAMPLE_TAB_NONE, albumCardLabel, albumFullName, albumMatches, albumPath, browseAlbums, nextVersionName, productLinkLabel, canMoveAlbum, inBrandTab, isDayAlbum, nextProductName, photoMatches, photosToMove, reorderIds, sortAlbums, sortPhotos, splitSampleFiles, thaiShortDate, type SampleAlbum, type SampleBrand, type SamplePhoto } from "@/lib/sample-images";
import { BrandDot, SampleAlbumCard, SampleAlbumPath, SampleBrandBar, SamplePhotoTile, SampleSearchSort, sampleImgUrl, useSampleSorts } from "./parts";
import { linkAlbumProduct, reorderAlbumsFlat, loadAlbumZipFiles, saveAlbumKeywords, savePhotoKeywords, replaceSamplePhoto, restoreSamplePhotoVersion } from "./api";
import dynamic from "next/dynamic";
import { AssetFileVersions } from "@/components/asset-library/resize-versions";
import type { ImageEditorResult as ImageEditResult } from "@/components/image-editor";
// ตัวแต่งรูป (ครอป · เติมขอบ · ขยับ · ยางลบ) โหลดเมื่อกดแต่งรูปเท่านั้น
// ลิงก์ให้ลูกค้า โหลดเมื่อกดเปิดเท่านั้น
const CustomerLinkDialog = dynamic(() => import("./customer-link-dialog").then((m) => m.CustomerLinkDialog), { ssr: false });
const SampleAlbumNamesDialog = dynamic(() => import("./album-names-dialog").then((m) => m.SampleAlbumNamesDialog), { ssr: false });
const SampleSheetMatchDialog = dynamic(() => import("./sheet-match-dialog").then((m) => m.SampleSheetMatchDialog), { ssr: false });
const SampleSkuMatchDialog = dynamic(() => import("./sku-match-dialog").then((m) => m.SampleSkuMatchDialog), { ssr: false });
const ImageEditor = dynamic(() => import("@/components/image-editor").then((m) => m.ImageEditor), { ssr: false });
import { KeywordChips, PhotoKeywordsDialog } from "./keywords";
import { downloadImagesAsZip } from "@/lib/zip";
import { fetchR2Blob } from "@/lib/r2-image";
import { downloadBlob } from "@/lib/image-clipboard";
import { copyPhotosTo, makeDrivePreviews, replaceDesignPreview, saveSamplesToCustomerFiles, unlinkPhotos, unsaveSamplesFromCustomerFiles } from "./api";
import { createSubAlbum, deleteEmptyAlbum, ensureTodayAlbum, loadSamples, moveAlbumTo, movePhotosTo, moveToSheet, renameAlbum, reorderAlbums, reorderPhotos, restoreSample, saveAlbumNote, setAlbumBrand, trashSample, uploadSample } from "./api";

/** ลากสลับลำดับ: ตำแหน่งที่ชี้บนรูป/การ์ด — ขอบซ้าย 30% = วางก่อน · ขอบขวา 30% = วางหลัง · กลาง = รวม/ย้ายเข้า (แบบเดิม) */
type DropZone = "before" | "after" | "merge";
const zoneOf = (e: React.DragEvent): DropZone => {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const x = (e.clientX - r.left) / Math.max(1, r.width);
  return x < 0.3 ? "before" : x > 0.7 ? "after" : "merge";
};

/** โน้ตของอัลบั้ม (เจ้าของสั่ง 2026-11-16) — พิมพ์แล้วบันทึกเองเมื่อหยุดพิมพ์ / ออกจากช่อง · ไม่มีสิทธิ์แก้ = อ่านอย่างเดียว */
function AlbumNoteBox({ albumId, note, canEdit, label, onSaved }: { albumId: string; note: string | null; canEdit: boolean; label: string; onSaved: (note: string | null) => void }) {
  const t = useT();
  const pushToast = usePushToast();
  const [val, setVal] = useState(note ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const saved = useRef(note ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // เปลี่ยนอัลบั้ม = โหลดโน้ตของอัลบั้มนั้น · โน้ตเปลี่ยนจากที่อื่น (โหลดใหม่) = ใช้ค่าใหม่ — แต่ไม่ทับตอนเพิ่งบันทึกเอง (กันตัวอักษรที่พิมพ์ต่อหาย)
  const shownFor = useRef(albumId);
  useEffect(() => {
    if (shownFor.current !== albumId) { shownFor.current = albumId; setVal(note ?? ""); saved.current = note ?? ""; setState("idle"); return; }
    if ((note ?? "") !== saved.current) { setVal(note ?? ""); saved.current = note ?? ""; }
  }, [albumId, note]);
  const flush = useCallback(async (text: string) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (text.trim() === saved.current.trim()) return;
    setState("saving");
    try { const r = await saveAlbumNote(albumId, text); saved.current = r.note ?? ""; setState("saved"); onSaved(r.note); }
    catch (e) { setState("idle"); pushToast("error", (e as Error).message); }
  }, [albumId, onSaved, pushToast]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  if (!canEdit && !note) return null;
  return (
    <div>
      <div className="mb-1 flex items-center gap-1.5 text-[12px] text-slate-500">
        <Icon value="i:notes" />{t(`โน้ตของ ${label}`, `Note for ${label}`)}
        {canEdit && <span className="text-slate-400">{state === "saving" ? t("· กำลังบันทึก…", "· Saving…") : state === "saved" ? t("· บันทึกแล้ว", "· Saved") : t("· บันทึกเองเมื่อพิมพ์เสร็จ", "· Saves when you stop typing")}</span>}
      </div>
      {canEdit ? (
        <textarea value={val} maxLength={SAMPLE_NOTE_MAX} rows={2}
          onChange={(e) => { const v = e.target.value; setVal(v); setState("idle"); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => void flush(v), 1200); }}
          onBlur={() => void flush(val)}
          placeholder={t("เช่น ส่งมาวันไหน ขาดรูปอะไร สี/ขนาดที่ต้องจำ…", "e.g. what arrived, what's missing, colours/sizes…")}
          className="block min-h-[56px] w-full resize-y rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-[13px] text-amber-950 placeholder:text-amber-900/40 focus:border-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-200" />
      ) : (
        <p className="whitespace-pre-wrap rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-[13px] text-amber-950">{note}</p>
      )}
    </div>
  );
}

/** โหมดหน้า (อยู่ในเมนู ⋯ ตั้งแต่ 2026-12-09 · ไอคอนเส้นแทนอีโมจิ) */
const MODE_ITEMS = [
  { k: "normal", th: "ปกติ", en: "Normal", icon: "i:layout-grid" },
  { k: "reorder", th: "ลากสลับจัดเรียง", en: "Reorder", icon: "i:arrows-sort" },
  { k: "two", th: "จัดเรียง 2 ฝั่ง", en: "Two panes", icon: "i:columns" },
  { k: "mass", th: "ใส่ SKU แบบ Mass", en: "Mass link", icon: "i:link" },
] as const;

/** ลากภายในหน้า (รูป/อัลบั้ม) — ใช้ชนิดข้อมูลของเราเอง ตัวรับไฟล์จากเครื่อง (useFileDrop) จะไม่ยุ่ง */
const DRAG_MIME = "application/x-erp-sample";
type DragItem = { kind: "photos"; ids: string[] } | { kind: "album"; id: string };

/** แท็บแบรนด์: "all" = ทุกแบรนด์ · "none" = ไม่ระบุแบรนด์ · อื่น ๆ = id แบรนด์ */
type BrandTab = string;
const ALL = SAMPLE_TAB_ALL, NONE = SAMPLE_TAB_NONE;
const strPref = (raw: unknown) => (typeof raw === "string" && raw ? raw : null);

const imgUrl = sampleImgUrl;
const inTab = inBrandTab;

export function SampleImagesPage() {
  const t = useT();
  const { can, permsReady, user } = useAuth();
  const pushToast = usePushToast();
  const toast = useToast();
  const actor = user?.name ?? user?.email ?? null;
  const [brands, setBrands] = useState<SampleBrand[]>([]);
  const [albums, setAlbums] = useState<SampleAlbum[] | null>(null);
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [photos, setPhotos] = useState<SamplePhoto[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useUserPref<BrandTab>("sample_images_brand", ALL, strPref);
  const [lastBrand, setLastBrand] = useUserPref<string>("sample_images_last_brand", "", strPref);
  const [trashView, setTrashView] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const dragRef = useRef<DragItem | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);   // ที่ที่กำลังลากผ่าน (ไฮไลต์)
  const [chooser, setChooser] = useState<null | "photos" | "album" | "albums">(null);
  const [selAlbums, setSelAlbums] = useState<Set<string>>(new Set());   // อัลบั้มย่อยที่ลากกรอบเลือก (ย้ายพร้อมกัน)
  // วางรูปตอนเปิดอัลบั้ม → ป๊อปสร้างอัลบั้มย่อยใหม่ (เจ้าของเลือก 2026-11-17) · จำทางที่เลือกล่าสุดรายคน
  const [dropFiles, setDropFiles] = useState<File[] | null>(null);
  const [dropPref, setDropPref] = useUserPref<DropMode>("sample_images_drop_mode", "new", (r) => (r === "new" || r === "here" ? r : null));
  const [dropMode, setDropMode] = useState<DropMode>("new");
  const [lastParent, setLastParent] = useUserPref<string>("sample_images_last_parent", "", strPref);
  // อัลบั้มย่อย: เรียง (จัดเอง / ตาม Parent SKU / ใหม่สุด) · โหมดจัดลำดับ (← →) · โน้ตข้าง ๆ (เจ้าของเลือก 2026-11-17)
  const [subSort, setSubSort] = useUserPref<SampleSubSort>("sample_images_sub_sort", "manual", (r) => (isSubSort(r) ? r : null));
  const [orderMode, setOrderMode] = useState(false);
  const [massMode, setMassMode] = useState(false);          // 🔗 ใส่ SKU แบบ Mass
  const [massOnly, setMassOnly] = useState(false);          // Mass: เฉพาะที่ยังไม่เชื่อม
  const [chipFor, setChipFor] = useState<SampleAlbum | null>(null);   // Mass: ติ๊ก SKU ลูกของอัลบั้มนี้
  const [organize, setOrganize] = useState(false);   // ⇆ จัดเรียง 2 ฝั่ง
  const [savingOrig, setSavingOrig] = useState(false);   // ปุ่ม "ไฟล์ต้นฉบับ" ในป๊อปดูรูป
  const [editing, setEditing] = useState<SamplePhoto | null>(null);   // แต่งรูป (2026-12-10)
  const [editMany, setEditMany] = useState<SamplePhoto[] | null>(null);   // แต่งหลายรูป (ข้อ 3 · 2026-12-17)
  const [verRev, setVerRev] = useState(0);                          // โหลดประวัติไฟล์ใหม่หลังแต่ง/กู้คืน
  const [viewAt, setViewAt] = useState(-1);   // ดูรูปใหญ่ (ImageLightbox) — ลำดับในรายการรูปที่เห็น
  const [paneL, setPaneL] = useState<string | null>(null);
  const [paneR, setPaneR] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [albumDrop, setAlbumDrop] = useState<{ src: SampleAlbum; dst: SampleAlbum } | null>(null);   // ลากอัลบั้มวางบนอัลบั้ม → ถามรวม/ใส่ข้างใน   // หน้าแบรนด์: กรองเดือนที่ลง
  const [dropHost, setDropHost] = useState<SampleAlbum | null>(null);   // อัลบั้มแม่ของป๊อปลงรูป (อัลบั้มที่เปิด / อัลบั้มของวันนี้ตอนลงจากหน้าแบรนด์)
  const [noteOpen, setNoteOpen] = useState(false);
  const isLg = useMediaQuery("(min-width: 1024px)");
  const [, setDropSplit] = useUserPref<DropSplit>("sample_images_drop_split", "one", (r) => (r === "one" || r === "sku" || r === "album" ? r : null));   // แบบแบ่งรูปล่าสุด   // Parent ล่าสุดที่เลือกในป๊อปลงรูป
  // เชื่อมสินค้า (2026-11-17): ป๊อปเชื่อม + รูปที่มีอยู่แล้วของสินค้าที่อัลบั้มเชื่อม (ไว้เทียบ)
  const [linkTarget, setLinkTarget] = useState<SampleAlbum | null>(null);   // หน้าเชื่อมสินค้า (อัลบั้มที่เปิด / การ์ดไหนก็ได้)
  const [linkedImgs, setLinkedImgs] = useState<{ key: string; label: string }[]>([]);   // แผงเลือกอัลบั้มปลายทาง
  const [up, setUp] = useState<UploadProgressState | null>(null);
  const [zipUp, setZipUp] = useState<UploadProgressState | null>(null);   // ดาวน์โหลด .zip (2026-11-25)
  const zipCancel = useRef(false);
  const [kwOpen, setKwOpen] = useState(false);   // ป๊อปคำค้นของรูปที่เลือก
  const cancelRef = useRef(false);
  const [picking, setPicking] = useState(false);
  const [attachingId, setAttachingId] = useState<string | null>(null);   // ไฟล์งานที่กำลังแนบรูปพรีวิว (รอบ 4)
  const [saveCf, setSaveCf] = useUserPref<"1" | "0">("sample_images_save_customer_files", "0", (r) => (r === "1" || r === "0" ? r : null));   // แถวเขียว ติ๊กไว้ไหม (จำรายคน)
  const [sendOpen, setSendOpen] = useState(false);   // หน้าต่าง "ส่งรูป" ปุ่มเดียว (2026-12-09)
  const [askDelete, setAskDelete] = useState(false);
  // ส่งไปอัลบั้มอื่น: คัดลอก / ย้าย — จำค่าที่เลือกล่าสุดรายคน (รอบ 3 ข้อ 4)
  const [sendKind, setSendKind] = useUserPref<"copy" | "move">("sample_images_send_kind", "copy", (r) => (r === "copy" || r === "move" ? r : null));
  const [toBrand, setToBrand] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // Ctrl + ลูกกลิ้งบนกริด = ย่อ/ขยาย (เจ้าของสั่ง 2026-11-15) — รูปในอัลบั้ม และการ์ดอัลบั้มหน้าแฟ้ม (จำแยกกัน รายคน)
  const { cols, setCols, gridStyle, wheelRef, compactAttr, thumbW } = useGalleryColumns("sample-images", 6, "0.75rem");
  const albumGrid = useGalleryColumns("sample-albums", 3, "0.75rem", { options: GALLERY_COL_CHOICES });
  // ค้นหา + เรียง (เจ้าของสั่ง 2026-11-15) — หน้าแฟ้ม = ค้นอัลบั้มทุกชั้น · ในอัลบั้ม = ค้นรูป/อัลบั้มย่อย · วิธีเรียงจำรายคน (ใช้ร่วมกับแท็บในตัวเลือกไฟล์)
  const [query, setQuery] = useState("");
  const { albumSort, setAlbumSort, photoSort, setPhotoSort } = useSampleSorts();
  const searching = !!query.trim();
  const canView = can("assets.view"), canUpload = can("assets.upload"), canDelete = can("assets.delete"), canEdit = can("assets.edit");
  const canMove = can("attachments.upload");   // ส่งเข้าใบงาน = แนบไฟล์ (ด่านเดียวกับใน DB) — ไม่มีสิทธิ์ = ไม่โชว์ปุ่ม
  const brandOf = useCallback((id: string | null | undefined) => (id ? brands.find((b) => b.id === id) ?? null : null), [brands]);

  /** โหลดรายการใหม่ · want = อัลบั้มที่อยากเปิด (null = หน้าแฟ้ม · ไม่ส่ง = อัลบั้มที่เปิดอยู่ ถ้ายังอยู่ในแท็บนี้) */
  const reload = useCallback(async (want?: string | null, forTab: BrandTab = tab) => {
    try {
      setErr(null);
      const first = await loadSamples(null);
      const list = first.albums.filter((a) => inTab(a, forTab));
      const id = want !== undefined ? want : albumId;
      const pickId = id && list.some((a) => a.id === id) ? id : null;
      const d = pickId ? await loadSamples(pickId) : first;
      setBrands(d.brands); setAlbums(d.albums); setAlbumId(pickId); setPhotos(pickId ? d.photos ?? [] : null); setLinkedImgs(pickId ? d.linked_images ?? [] : []);
      setSel(new Set());
    } catch (e) { setErr((e as Error).message); }
  }, [albumId, tab]);
  // 🔗 ลิงก์ให้ลูกค้า (หน้าจิตรกรรมไทย) · เปิดจากกระดิ่ง = /tasks/samples?gallery=<id>
  const [custLink, setCustLink] = useState<CustomerLinkTarget | null>(null);
  const [albumNames, setAlbumNames] = useState<SkuMatchTarget | null>(null);   // พิมพ์ชื่อรุ่นที่ลูกค้าเห็น
  const [sheetMatch, setSheetMatch] = useState<SkuMatchTarget | null>(null);   // จับคู่อัลบั้มกับใบงานออกแบบ
  const [skuMatch, setSkuMatch] = useState<SkuMatchTarget | null>(null);   // จับคู่รูปกับ SKU (ทั้งแบรนด์ / อัลบั้มที่เปิดอยู่)
  // เปิดจากหน้าสินค้า (ส่วน "รูป SAMPLE") → /tasks/samples?album=<id> เปิดอัลบั้มนั้นเลย (ทุกแบรนด์)
  useEffect(() => {
    if (!permsReady || !canView) return;
    const want = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("album") : null;
    void (want ? reload(want, ALL) : reload());
    const gallery = new URLSearchParams(window.location.search).get("gallery");
    if (gallery) setCustLink({ brandId: null, albumIds: [], linkId: gallery });
  /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [permsReady, canView]);

  // ปุ่ม Back (เบราว์เซอร์ · ปุ่มย้อนของเมาส์ · มือถือ) ย้อนทีละก้าว — ของกลาง lib/use-step-history
  // ก้าว = ทั้งหน้าตา: แท็บแบรนด์ · อัลบั้มที่เปิด · โหมดจัดเรียง 2 ฝั่ง + อัลบั้มแต่ละฝั่ง (เจ้าของสั่ง 2026-11-17 "กดย้อนกลับที่เมาส์แล้วย้อนด้วย")
  type View = { album: string | null; tab: string; org: boolean; L: string | null; R: string | null; ord?: boolean; mass?: boolean };
  const snap = (p: Partial<View> = {}): View => ({ album: albumId, tab, org: organize, L: paneL, R: paneR, ord: orderMode, mass: massMode, ...p });
  const stepped = useRef(false);
  const steps = useStepHistory<View>("sample-view", (s) => {
    if (!s) { setOrganize(false); closeAlbum(true); return; }
    if (s.tab !== tab) { setTab(s.tab as BrandTab); setMonth(null); }
    setOrganize(s.org); setPaneL(s.L); setPaneR(s.R); setOrderMode(!!s.ord); setMassMode(!!s.mass);
    if (s.album === albumId) return;            // ป๊อปที่เพิ่งปิดพากลับมาก้าวเดิม — อยู่ที่เดิมแล้ว
    if (s.album) void openAlbum(s.album, true); else closeAlbum(true);
  });
  /** จดก้าว (ครั้งแรกจด "หน้าตาตอนนี้" ไว้ก่อน → Back กลับมาถึงจุดเริ่มได้) */
  const pushStep = (p: Partial<View>) => {
    if (!stepped.current) { steps.replace(snap()); stepped.current = true; }
    steps.push(snap(p));
  };
  const setOrganizeStep = (v: boolean) => setMode(v ? "two" : "normal");
  // แถบโหมดเดียว (เจ้าของเลือก 2026-11-19): ปกติ · ลากสลับจัดเรียง · จัดเรียง 2 ฝั่ง · ใส่ SKU แบบ Mass — เปลี่ยนโหมด = จดก้าว (ปุ่มย้อนของเมาส์ถอยได้)
  type PageMode = "normal" | "reorder" | "two" | "mass";
  const mode: PageMode = organize ? "two" : orderMode ? "reorder" : massMode ? "mass" : "normal";
  const setMode = (m: PageMode) => {
    if (m === mode) return;
    pushStep({ org: m === "two", ord: m === "reorder", mass: m === "mass", L: m === "two" ? albumId : paneL });
    setOrganize(m === "two"); setOrderMode(m === "reorder"); setMassMode(m === "mass"); setSelAlbums(new Set());
    if (m === "two") setPaneL(albumId);
  };
  const setPaneLStep = (id: string | null) => { if (id === paneL) return; pushStep({ L: id }); setPaneL(id); };
  const setPaneRStep = (id: string | null) => { if (id === paneR) return; pushStep({ R: id }); setPaneR(id); };
  /** เปิดอัลบั้ม · fromHistory = มาจากปุ่ม Back (ไม่จดก้าวซ้ำ) */
  const openAlbum = async (id: string, fromHistory = false) => {
    if (!fromHistory && id !== albumId) pushStep({ album: id });
    setAlbumId(id); setPhotos(null); setSel(new Set()); setTrashView(false); setToBrand(false); setChooser(null); setQuery("");
    setLinkedImgs([]);
    try { const d = await loadSamples(id); setAlbums(d.albums); setBrands(d.brands); setPhotos(d.photos ?? []); setLinkedImgs(d.linked_images ?? []); }
    catch (e) { setErr((e as Error).message); }
  };
  /** กลับหน้าแฟ้ม (การ์ดอัลบั้ม) */
  const closeAlbum = (fromHistory = false) => {
    if (!fromHistory && albumId) pushStep({ album: null });
    setAlbumId(null); setPhotos(null); setSel(new Set()); setTrashView(false); setToBrand(false); setChooser(null); setQuery("");
  };
  const switchTab = (next: BrandTab) => {
    if (next !== tab || albumId) pushStep({ tab: next, album: null });
    setTab(next); setMonth(null); closeAlbum(true);
  };

  // ── แบรนด์ที่จะลงรูป: แท็บแบรนด์ = แบรนด์นั้น · ไม่ระบุแบรนด์ = ไม่มี · ทุกแบรนด์ = ปุ่มเลือกในกรอบวางรูป (จำล่าสุด) ──
  const uploadBrandId: string | null = tab === NONE ? null : tab !== ALL ? tab : (brandOf(lastBrand)?.id ?? brands[0]?.id ?? null);

  /** into = ลงอัลบั้มนี้แทนอัลบั้มที่เปิดอยู่ · stayOn = หลังลงเสร็จเปิดอัลบั้มไหน (ไม่ส่ง = อัลบั้มที่ลง) */
  const upload = async (files: File[], into?: { id: string; name: string; brand_id: string | null }, stayOn?: string, quiet?: boolean): Promise<number> => {
    if (!canUpload) { pushToast("error", t("คุณไม่มีสิทธิ์ลงรูป", "You can't upload images")); return 0; }
    if (up) { pushToast("info", t("กำลังลงรูปชุดก่อนอยู่ — รอสักครู่", "Still uploading — please wait")); return 0; }
    const { ok, unsupported, notImage } = splitSampleFiles(files);
    if (unsupported.length) pushToast("warning", t(`ข้าม ${unsupported.length} ไฟล์ (RAW/ไฟล์งาน แปลงเป็น JPEG ในเว็บไม่ได้ — ลง JPG/PNG/HEIC แทน)`, `Skipped ${unsupported.length} RAW/work files`));
    if (notImage.length) pushToast("warning", t(`ข้าม ${notImage.length} ไฟล์ที่ไม่ใช่รูป`, `Skipped ${notImage.length} non-image files`));
    if (!ok.length) return 0;
    // เปิดอัลบั้มอยู่ = เพิ่มเข้าอัลบั้มนั้น (เหมือนวางของลงแฟ้ม · เจ้าของเลือก 2026-11-14) · หน้าแฟ้ม = อัลบั้มของแบรนด์ + วันนี้
    const openNow = into ?? albums?.find((a) => a.id === albumId) ?? null;
    const brandId = openNow ? openNow.brand_id : uploadBrandId;
    cancelRef.current = false;
    let done = 0, dup = 0;
    const fails: string[] = [];
    try {
      setUp({ name: t(`${ok.length} รูป`, `${ok.length} images`), pct: null, label: openNow ? t("กำลังเตรียมลงรูปในอัลบั้มนี้", "Preparing") : t("กำลังเตรียมอัลบั้มของวันนี้", "Preparing today's album") });
      const album = openNow ? { id: openNow.id, name: openNow.name } : await ensureTodayAlbum(brandId);
      if (brandId) setLastBrand(brandId);
      for (let i = 0; i < ok.length; i++) {
        if (cancelRef.current) break;
        const f = ok[i];
        try {
          const r = await uploadSample(f, album.id, brandId, actor, (step, pct) => setUp({ name: f.name, size: f.size, count: { current: i + 1, total: ok.length }, pct: Math.round((i / ok.length) * 100), label: step === "prepare" ? t("กำลังย่อ + แปลงเป็น JPEG", "Resizing to JPEG") : step === "preview" ? t("กำลังทำรูปพรีวิว (ไฟล์งาน)", "Making a preview") : step === "drive" ? t(`กำลังเก็บต้นฉบับใน Google Drive${pct != null ? ` ${pct}%` : ""}`, "Saving the original to Google Drive") : t("กำลังอัปโหลด", "Uploading") }));
          done++; if (r.duplicate) dup++;
        } catch (e) { fails.push(`${f.name}: ${(e as Error).message}`); }
      }
      const nextTab = tab === ALL ? ALL : brandId ?? NONE;
      if (nextTab !== tab) setTab(nextTab);
      setTrashView(false); setQuery("");   // ลงรูปใหม่ = โชว์ทั้งอัลบั้ม (ไม่ให้รูปที่เพิ่งลงโดนคำค้นซ่อน)
      await reload(stayOn ?? album.id, nextTab);
      if (done && !quiet) pushToast("success", t(`ลง ${done} รูปใน ${album.name} แล้ว${dup ? ` (${dup} รูปเคยลงไว้ ใช้รูปเดิม)` : ""}`, `Added ${done} image(s) to ${album.name}`));
      if (fails.length) pushToast("error", t(`ลงไม่สำเร็จ ${fails.length} รูป — ${fails[0]}`, `${fails.length} failed — ${fails[0]}`));
      if (cancelRef.current) pushToast("info", t("หยุดลงรูปแล้ว", "Upload stopped"));
    } catch (e) {
      pushToast("error", (e as Error).message);
    } finally { setUp(null); }
    return done;
  };
  // มือถือ: ถ่ายรูปตัวอย่างเข้าอัลบั้มตรง (ของกลาง photo-capture · ถ่ายต่อเนื่อง · ครอป/ดัดให้ตรง)
  const cap = usePhotoCapture({ onFiles: (fs) => { void upload(fs); } });
  // ชื่ออัลบั้มย่อยตั้งต้น: ในอัลบั้มของวัน = Product ### (นับต่อทั้งแบรนด์) · ในอัลบั้มสินค้า = Version N (2026-11-17)
  // ⚠️ ต้องประกาศก่อน dropName (useMemo เรียกตอน render)
  const subNameFor = (p: SampleAlbum) => (isDayAlbum(p) ? nextProductName(albums ?? [], p.brand_id) : nextVersionName(albums ?? [], p.id));
  // ลงรูปตอนเปิดอัลบั้มอยู่ — 2 โหมด (เจ้าของเลือก 2026-11-17 · จำรายคน pref sample_images_drop_kind):
  //   ลงชุดเดียว (ค่าเริ่ม) = สร้างอัลบั้มย่อยใหม่ (ชื่อโฟลเดอร์ / Product ### / Version N) แล้วลงทันที ไม่มีป๊อป
  //   ลงหลายอัลบั้ม = เปิดหน้าจัดรูป · กด Shift ค้างตอนวาง = ใช้อีกโหมดครั้งเดียว
  // วางบนการ์ดอัลบั้ม (key "card:<id>") = ลงอัลบั้มนั้นตรง ๆ · หน้ารวมอัลบั้ม (ไม่ได้เปิดอัลบั้ม) = ลงอัลบั้มของวันนี้ (แบบเดิม)
  // 2026-12-09 (แบบ Claude Design · เจ้าของเลือกข้อ 1): ไม่มีกล่องเส้นประแล้ว — ทั้งหน้าเป็นที่วาง
  //   หน้ารายการ วางตรงไหนก็ได้ / ช่อง "อัลบั้มใหม่" = อัลบั้มใหม่ (ในอัลบั้มของวันนี้ของแบรนด์)
  //   ในอัลบั้ม วางตรงไหนก็ได้ = เพิ่มเข้าอัลบั้มนั้น · ช่อง "อัลบั้มย่อยใหม่" (key "new") = สร้างอัลบั้มย่อยแล้วลง · Shift ค้าง = หน้าจัดรูปลงหลายอัลบั้ม
  const onDropFiles = (files: File[], key = "main", info?: { shiftKey: boolean }) => {
    if (key.startsWith("card:")) { void dropOnCard(key.slice(5), files); return; }
    const openNow = albums?.find((a) => a.id === albumId) ?? null;
    if (trashView || !canUpload || !splitSampleFiles(files).ok.length) { void upload(files); return; }
    const many = !!info?.shiftKey;
    if (!openNow) { void dropAtBrand(files, many ? "many" : "one"); return; }
    if (many) { setDropHost(openNow); setDropMode("new"); setDropFiles(files); return; }
    if (key === "new") { void quickAlbum(openNow, files); return; }
    void dropHere(openNow, files);
  };
  /** ลงเข้าอัลบั้มที่เปิดอยู่ตรง ๆ + ปุ่มย้อนกลับ (= รูปที่เพิ่งลงไปถังขยะ · รูปที่เคยมีอยู่แล้วไม่แตะ) */
  const dropHere = async (target: SampleAlbum, files: File[]) => {
    const before = new Set((photos ?? []).map((p) => p.id));
    const done = await upload(files, { id: target.id, name: nameOf(target), brand_id: target.brand_id }, target.id, true);
    if (!done) return;
    toast.action(t(`ลง ${done} รูปใน "${nameOf(target)}" แล้ว`, `Added ${done} to "${nameOf(target)}"`), t("ย้อนกลับ", "Undo"),
      () => void act(async () => {
        const d = await loadSamples(target.id);
        const fresh = (d.photos ?? []).filter((p) => !p.trashed && !before.has(p.id)).map((p) => p.id);
        for (const id of fresh) await trashSample(id);
        return t(`ย้อนกลับแล้ว — ${fresh.length} รูปที่เพิ่งลงไปอยู่ถังขยะ (เอากลับได้)`, "Undone");
      }, target.id),
      { ms: 12000 });
  };
  // หน้าแบรนด์ / ทุกแบรนด์: อัลบั้มสินค้าไปอยู่ในอัลบั้มของวันนี้ของแบรนด์ (ซ่อนชั้นวันที่ไว้ · หน้าจอยังอยู่หน้าแบรนด์)
  const dropAtBrand = async (files: File[], kind: "one" | "many") => {
    try {
      const day = await ensureTodayAlbum(uploadBrandId);
      const d = await loadSamples(null);
      const host = d.albums.find((a) => a.id === day.id);
      if (!host) { void upload(files); return; }
      setAlbums(d.albums);
      if (kind === "many") { setDropHost(host); setDropMode("new"); setDropFiles(files); return; }
      await quickAlbum(host, files, "");
    } catch (e) { pushToast("error", (e as Error).message); }
  };
  /** stay = หลังลงเสร็จเปิดอัลบั้มไหน ("" = หน้าแบรนด์ · ไม่ส่ง = อัลบั้มแม่) */
  const quickAlbum = async (parent: SampleAlbum, files: File[], stay?: string) => {
    const stayOn = stay ?? parent.id;
    const name = commonFolderName(splitSampleFiles(files).ok.map(filePathOf)) ?? subNameFor(parent);
    let made: { id: string; name: string };
    try { made = await createSubAlbum(parent.id, name); }
    catch (e) { pushToast("error", t(`สร้างอัลบั้ม "${name}" ไม่สำเร็จ — ${(e as Error).message}`, `Could not create "${name}"`)); return; }
    const done = await upload(files, { id: made.id, name: made.name, brand_id: parent.brand_id }, stayOn, true);
    if (!done) return;
    toast.action(t(`ลง ${done} รูปในอัลบั้มใหม่ "${made.name}" แล้ว`, `Added ${done} to new album "${made.name}"`), t("ย้อนกลับ", "Undo"),
      // ย้อนกลับ = รูปกลับไปอยู่อัลบั้มแม่ + ลบอัลบั้มใหม่ที่ว่างแล้ว
      () => void act(async () => {
        const d = await loadSamples(made.id);
        const ids = (d.photos ?? []).map((p) => p.id);
        if (ids.length) await movePhotosTo(ids, made.id, parent.id);
        await deleteEmptyAlbum(made.id);
        return t(`ย้อนกลับแล้ว — รูปอยู่ใน "${nameOf(parent)}" ตามเดิม`, "Undone");
      }, stayOn),
      { ms: 12000, more: [
        { label: t("เปิดอัลบั้ม", "Open"), onClick: () => void openAlbum(made.id) },
        { label: t("เปลี่ยนชื่อ", "Rename"), onClick: () => void renameById(made.id, made.name, stayOn) },
      ] });
  };
  const renameById = async (id: string, current: string, stayOn: string | null) => {
    const name = await askText({ title: t("เปลี่ยนชื่ออัลบั้ม", "Rename album"), initial: current, required: true, confirmText: t("บันทึก", "Save") });
    if (!name?.trim() || name.trim() === current) return;
    await act(async () => { await renameAlbum(id, name.trim()); return t("เปลี่ยนชื่ออัลบั้มแล้ว", "Album renamed"); }, stayOn);
  };
  const dropOnCard = async (id: string, files: File[]) => {
    const target = albums?.find((a) => a.id === id);
    if (!target || !canUpload) return;
    const done = await upload(files, { id: target.id, name: nameOf(target), brand_id: target.brand_id }, albumId ?? "", true);
    if (done) toast.action(t(`ลง ${done} รูปใน "${nameOf(target)}" แล้ว`, `Added ${done} to "${nameOf(target)}"`), t("เปิดอัลบั้ม", "Open"), () => void openAlbum(target.id), { ms: 8000 });
  };
  // การ์ดอัลบั้ม: รับไฟล์จากเครื่อง (useFileDrop zone "card:<id>") + ลากภายในหน้า (ย้าย/สลับลำดับ) ในตัวเดียว
  type DragH = { onDragOver?: (e: React.DragEvent<HTMLElement>) => void; onDragLeave?: (e: React.DragEvent<HTMLElement>) => void; onDrop?: (e: React.DragEvent<HTMLElement>) => void };
  const withFileDrop = (id: string, inner: DragH = {}) => {
    if (!canUpload || trashView) return inner;
    const z = drop.zone(`card:${id}`);
    return {
      onDragOver: (e: React.DragEvent<HTMLElement>) => { z.onDragOver(e); if (!e.defaultPrevented) inner.onDragOver?.(e); },
      onDragLeave: (e: React.DragEvent<HTMLElement>) => { z.onDragLeave(e); inner.onDragLeave?.(e); },
      onDrop: (e: React.DragEvent<HTMLElement>) => { z.onDrop(e); if (!e.defaultPrevented) inner.onDrop?.(e); },
    };
  };
  const cardDropLabel = (a: SampleAlbum) => (drop.over === `card:${a.id}` ? t("วางลงอัลบั้มนี้", "Drop into this album") : null);
  const dropName = useMemo(() => {
    if (!dropFiles) return "";
    const openNow = dropHost;
    const paths = splitSampleFiles(dropFiles).ok.map(filePathOf);
    // มีโฟลเดอร์ย่อย = แยกหลายอัลบั้มตามโฟลเดอร์ → ชื่อ Product ### นับต่อ (ไม่ใช้ชื่อโฟลเดอร์บนสุด)
    return (folderGroups(paths) ? null : commonFolderName(paths)) ?? (openNow ? subNameFor(openNow) : nextProductName(albums ?? [], null));
  }, [dropFiles, albums, dropHost]);   // eslint-disable-line react-hooks/exhaustive-deps
  // แผนจากป๊อป: ใส่อัลบั้มนี้ / สร้าง 1 อัลบั้มขึ้นไป (แยกตาม SKU) แต่ละอัลบั้มเชื่อม Parent + SKU (เจ้าของเลือก 2026-11-17)
  const confirmDrop = async (plan: DropPlan) => {
    const files = dropFiles; const parent = dropHost ?? albums?.find((a) => a.id === albumId) ?? null;
    setDropFiles(null); setDropHost(null);
    const stay = albumId ? parent?.id ?? "" : "";   // ลงจากหน้าแบรนด์ = อยู่หน้าแบรนด์ต่อ
    if (!files) return;
    setDropPref(plan.mode === "here" ? "here" : "new");
    if (plan.mode === "new") setDropSplit(plan.split);
    if (plan.mode === "here" || !parent) { void upload(files); return; }
    for (const g of plan.groups) {
      if (!g.files.length) continue;
      try {
        if (g.existingId) {
          // ใส่อัลบั้มที่มีอยู่แล้ว — เปลี่ยนชื่อ/สินค้าที่เชื่อม เฉพาะเมื่อผู้ใช้แก้
          const ex = albums?.find((a) => a.id === g.existingId);
          if (g.rename) await renameAlbum(g.existingId, g.name);
          if (g.relink) { await linkAlbumProduct(g.existingId, g.parentCode ? [g.parentCode] : [], g.parentCode ? g.skuCodes : []); if (g.parentCode) setLastParent(g.parentCode); }
          await upload(g.files, { id: g.existingId, name: g.name, brand_id: ex?.brand_id ?? parent.brand_id }, stay);
          continue;
        }
        const made = await createSubAlbum(parent.id, g.name);
        if (g.parentCode) { await linkAlbumProduct(made.id, [g.parentCode], g.skuCodes); setLastParent(g.parentCode); }
        await upload(g.files, { id: made.id, name: made.name, brand_id: parent.brand_id }, stay);   // อยู่ที่อัลบั้มแม่ต่อ — วางชุดถัดไปได้เลย
      } catch (e) { pushToast("error", t(`สร้าง "${g.name}" ไม่สำเร็จ — ${(e as Error).message}`, `Could not create "${g.name}" — ${(e as Error).message}`)); return; }
    }
    // รูปที่ยังไม่จัด (แบบแยกหลายอัลบั้ม) → ลงอัลบั้มที่เปิดอยู่ตรง ๆ
    if (plan.rest?.length) await upload(plan.rest, { id: parent.id, name: parent.name, brand_id: parent.brand_id }, stay);
  };
  const drop = useFileDrop((files, key, info) => onDropFiles(files, key, info), { folders: true, disabled: !canUpload || !!up, onBusy: () => pushToast("info", t("กำลังลงรูปอยู่ — รอสักครู่", "Uploading — please wait")) });
  // สถานะตอนลากไฟล์จากเครื่อง: กรอบม่วงรอบหน้า · แถบ "กำลังลาก N ไฟล์" · ช่องอัลบั้มใหม่โผล่เป็นช่องแรก · การ์ดอื่นจาง
  const dragging = canUpload && !organize && !!drop.over;
  const dragOnCard = dragging && !!drop.over?.startsWith("card:");

  // ── รายการ ──
  const album = albums?.find((a) => a.id === albumId) ?? null;
  const albumBrand = brandOf(album?.brand_id);
  // หน้าแฟ้ม = อัลบั้มชั้นบนสุดของแท็บ · อัลบั้มย่อยโผล่ตอนเปิดอัลบั้มแม่
  // การ์ดหน้าแฟ้ม: ไม่ค้น = ชั้นบนสุดของแท็บ · ค้น = ทุกชั้นที่ตรง (บอกว่าอยู่ในอัลบั้มไหน) — lib/sample-images browseAlbums
  // หน้าแรก = การ์ดแบรนด์ · ในแบรนด์ = อัลบั้มสินค้าเรียงเลย + รูปยังไม่จัด (เจ้าของเลือก 2026-11-17 · แสดงอย่างเดียว ข้อมูลเดิม)
  const bCards = useMemo(() => brandCards(albums ?? [], brands), [albums, brands]);
  const bItemsAll = useMemo(() => brandViewItems(albums ?? [], tab, orderMode ? "manual" : albumSort, null), [albums, tab, albumSort, orderMode]);
  const bItems = useMemo(() => (month ? bItemsAll.filter((i) => albumMonthKey(i.album) === month) : bItemsAll), [bItemsAll, month]);
  const bMonths = useMemo(() => [...new Set(bItemsAll.map((i) => albumMonthKey(i.album)))].sort().reverse(), [bItemsAll]);
  const cards = useMemo(() => browseAlbums(albums ?? [], tab, query, albumSort, (id) => brands.find((b) => b.id === id)?.name ?? null), [albums, tab, query, albumSort, brands]);
  const tree = useMemo(() => (albums ?? []).map((a) => ({ id: a.id, parent_id: a.parent_id })), [albums]);
  const path = useMemo(() => (album ? albumPath(tree, album.id).map((id) => albums!.find((a) => a.id === id)!) : []), [album, tree, albums]);
  const children = useMemo(() => (album ? (albums ?? []).filter((a) => a.parent_id === album.id) : []), [album, albums]);
  // อัลบั้มย่อยในอัลบั้ม = ลำดับจัดเองเสมอ (ยังไม่จัด = ตามลำดับที่สร้าง Product 001, 002…) — เจ้าของสั่ง 2026-11-16 · ตัวเลือกเรียงในหน้านี้เป็นของรูป
  const shownChildren = useMemo(() => sortSubAlbums(children.filter((a) => albumMatches(a, query)), orderMode ? "manual" : subSort), [children, query, subSort, orderMode]);
  const allInView = useMemo(() => (photos ?? []).filter((p) => p.trashed === trashView), [photos, trashView]);
  // รูปที่โชว์ = ตามคำค้น + วิธีเรียง (เลือกทั้งหมด / ลาก / ส่ง ใช้กับรูปที่โชว์อยู่)
  const list = useMemo(() => sortPhotos(allInView.filter((p) => photoMatches(p, query)), photoSort), [allInView, query, photoSort]);
  const trashCount = (photos ?? []).filter((p) => p.trashed).length;
  const selected = list.filter((p) => sel.has(p.id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // โหลดไฟล์ตามที่เก็บไว้ ชื่อเดิม (ไม่แปลงเป็น JPG ใหม่) · ดึงจากตัวเสิร์ฟรูปตรง ไม่ผ่าน Vercel
  const downloadOriginal = async (p: { r2_key: string; file_name: string; original_url?: string | null }) => {
    // ไฟล์งาน (AI/PDF/EPS/PSD) ต้นฉบับอยู่ Google Drive → เปิดหน้า Drive (โหลดไฟล์จริงจากที่นั่น)
    if (p.original_url) { window.open(p.original_url, "_blank", "noopener,noreferrer"); return; }
    if (savingOrig) return;
    setSavingOrig(true);
    try { downloadBlob(await fetchR2Blob(sampleImgUrl(p.r2_key, undefined, (p as { rev?: string }).rev)), p.file_name || "sample.jpg"); }
    catch (e) { pushToast("error", t(`โหลดไฟล์ไม่ได้ — ${(e as Error).message}`, `Download failed — ${(e as Error).message}`)); }
    finally { setSavingOrig(false); }
  };
  // แต่งรูปแล้วบันทึก = แทนที่ไฟล์เดิม (ต้นฉบับเก็บในประวัติ) + แจ้งผลมีปุ่มย้อนกลับ
  const saveEdited = async (p: SamplePhoto, r: ImageEditResult) => {
    const versionId = await replaceSamplePhoto(p.id, r, actor);
    await reload(); setVerRev((v) => v + 1);
    toast.undo(t("บันทึกรูปแล้ว · ต้นฉบับเก็บไว้ในประวัติไฟล์", "Saved · original kept in file history"), async () => {
      if (!versionId) return;
      try { await restoreSamplePhotoVersion(p.id, versionId, actor); await reload(); setVerRev((v) => v + 1); toast.success(t("กลับเป็นรูปก่อนแต่งแล้ว", "Restored the original")); }
      catch (e) { toast.error((e as Error).message); }
    });
  };
  // แต่งหลายรูป: แต่ละรูปแทนที่ไฟล์เดิม (ต้นฉบับเก็บในประวัติไฟล์ = ย้อนได้ทีละรูป) · โหลดรายการใหม่ครั้งเดียวหลังบันทึกชุด
  const manyReload = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveEditedMany = async (p: SamplePhoto, r: ImageEditResult) => {
    await replaceSamplePhoto(p.id, r, actor);
    if (manyReload.current) clearTimeout(manyReload.current);
    manyReload.current = setTimeout(() => { void reload(); setVerRev((v) => v + 1); }, 800);
  };
  const MANY_MAX = 60;
  const openEditMany = () => {
    if (selected.length > MANY_MAX) { toast.info(t(`แต่งพร้อมกันได้ครั้งละ ${MANY_MAX} รูป`, `Up to ${MANY_MAX} photos at a time`)); return; }
    setEditMany(selected);
  };
  const allOn = list.length > 0 && list.every((p) => sel.has(p.id));
  // ลากกรอบจากที่ว่าง = เลือกหลายรูป + การ์ดอัลบั้มย่อย (เจ้าของขอ 2026-11-17 · ของกลาง lib/use-marquee-select) · id = "p:<รูป>" / "a:<อัลบั้ม>"
  const mq = useMarqueeSelect({
    disabled: (!album && !massMode) || organize,
    getSelected: () => [...[...sel].map((id) => `p:${id}`), ...[...selAlbums].map((id) => `a:${id}`)],
    setSelected: (ids) => {
      setSel(new Set(ids.filter((x) => x.startsWith("p:")).map((x) => x.slice(2))));
      setSelAlbums(new Set(trashView ? [] : ids.filter((x) => x.startsWith("a:")).map((x) => x.slice(2))));
    },
  });
  useEffect(() => { setSelAlbums(new Set()); }, [albumId, trashView, albums]);
  const toggleAlbum = (id: string) => setSelAlbums((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selAttr = (id: string) => ({ "data-select-id": id }) as Record<string, string>;
  const moveAlbums = (ids: string[], toParent: SampleAlbum | null) => {
    const bad = ids.filter((id) => !canMoveAlbum(tree, id, toParent?.id ?? null));
    if (bad.length) { pushToast("warning", t("ย้ายอัลบั้มเข้าไปในตัวเอง หรือในอัลบั้มย่อยของตัวเองไม่ได้", "Can't move an album into itself")); return; }
    const was = ids.map((id) => [id, albums?.find((a) => a.id === id)?.parent_id ?? null] as const);
    void act(async () => { for (const id of ids) await moveAlbumTo(id, toParent?.id ?? null); setChooser(null); return t(`ย้าย ${ids.length} อัลบั้ม${toParent ? `ไปไว้ใน "${nameOf(toParent)}"` : "ขึ้นชั้นบนสุด"} แล้ว`, `Moved ${ids.length} album(s)`); }, albumId,
      async () => { for (const [id, p] of was) await moveAlbumTo(id, p); });
  };

  // ── ส่งเข้าใบงาน / ลบ / เอากลับ / ย้ายอัลบั้มเข้าแบรนด์ ──
  const doMove = async (sheet: PickedDesignSheet) => {
    const ids = photosToMove(photos ?? [], sel, sheet.id);
    if (!ids.length) { pushToast("info", t("รูปที่เลือกอยู่ในใบงานนี้แล้ว", "These images are already in that sheet")); setPicking(false); return; }
    try {
      const n = await moveToSheet(sheet.id, ids, actor);
      pushToast("success", t(`ส่ง ${n} รูปไป ${sheet.code} · ${sheet.name} แล้ว`, `Sent ${n} image(s) to ${sheet.code}`));
      setPicking(false);
      await reload();
    } catch (e) { pushToast("error", (e as Error).message); }
  };
  // ── รอบ 4: คลังไฟล์ลูกค้า + รูปพรีวิวไฟล์งาน ──
  const guessCustomer = brandOf(album?.brand_id ?? (tab !== ALL && tab !== NONE ? tab : null))?.default_customer ?? null;
  const saveCustomer = async (ids: string[], save: SampleCustomerSave) => {
    try {
      const r = await saveSamplesToCustomerFiles(ids, save.partnerId, save.itemType);
      toast.action(t(`บันทึก ${r.count} ไฟล์ลงคลังไฟล์ลูกค้า${save.partnerName ? ` (${save.partnerName})` : ""} แล้ว`, `Saved ${r.count} file(s) to customer files`), t("ย้อนกลับ", "Undo"), () => {
        void unsaveSamplesFromCustomerFiles(r.submission_id).then(() => pushToast("success", t("ย้อนกลับแล้ว", "Undone"))).catch((e) => pushToast("error", (e as Error).message));
      }, { ms: 8000 });
    } catch (e) { pushToast("error", (e as Error).message); }
  };
  const attachPreview = async (id: string, img: File) => {
    setAttachingId(id);
    try { await replaceDesignPreview(id, img); pushToast("success", t("แนบรูปพรีวิวแล้ว", "Preview attached")); await reload(); }
    catch (e) { pushToast("error", (e as Error).message); }
    finally { setAttachingId(null); }
  };
  const drivePreviews = async () => {
    if (!album) return;
    try {
      const r = await makeDrivePreviews(album.id);
      pushToast(r.done ? "success" : "info", r.done ? t(`ทำรูปพรีวิวให้ ${r.done} ไฟล์แล้ว${r.left ? ` · เหลือ ${r.left} (กดอีกครั้ง)` : ""}`, `Made ${r.done} preview(s)`) : r.left ? t(`ยังทำไม่ได้ ${r.left} ไฟล์ (Drive ยังไม่มีภาพให้) — กด "แนบรูปพรีวิว" ที่การ์ดแทน`, `${r.left} file(s) still without preview`) : t("ไฟล์ในอัลบั้มนี้มีรูปพรีวิวครบแล้ว", "All files already have previews"));
      if (r.done) await reload();
    } catch (e) { pushToast("error", (e as Error).message); }
  };
  const runEach = async (ids: string[], fn: (id: string) => Promise<void>) => {
    setBusy(true);
    const fails: string[] = [];
    for (const id of ids) { try { await fn(id); } catch (e) { fails.push((e as Error).message); } }
    setBusy(false);
    return fails;
  };
  const doDelete = async () => {
    // รูปที่อยู่หลายอัลบั้ม (คัดลอกไว้) = เอาออกจากอัลบั้มนี้อย่างเดียว อัลบั้มอื่นยังเห็น · อัลบั้มสุดท้ายถึงไปถังขยะ (รอบ 3 ข้อ 2)
    const shared = album ? selected.filter((p) => (p.in_albums?.length ?? 0) > 1).map((p) => p.id) : [];
    if (album && shared.length) {
      const from = album.id;
      try {
        setBusy(true);
        const r = await unlinkPhotos(shared, from);
        if (r.removed.length) toast.action(t(`เอา ${r.removed.length} รูปออกจากอัลบั้มนี้แล้ว (ยังอยู่อัลบั้มอื่น)`, `Removed ${r.removed.length} from this album (still in other albums)`), t("ย้อนกลับ", "Undo"),
          () => void act(async () => { await copyPhotosTo(r.removed, from); return t("เอารูปกลับเข้าอัลบั้มนี้แล้ว", "Restored to this album"); }, from), { ms: 8000 });
      } catch (e) { pushToast("error", (e as Error).message); }
      finally { setBusy(false); }
    }
    const ids = selected.map((p) => p.id).filter((id) => !shared.includes(id));
    const fails = await runEach(ids, trashSample);
    setAskDelete(false);
    if (ids.length - fails.length) pushToast("success", t(`ย้าย ${ids.length - fails.length} รูปไปถังขยะแล้ว — เอากลับได้ที่ถังขยะของอัลบั้มนี้`, `${ids.length - fails.length} moved to trash`));
    if (fails.length) pushToast("error", t(`ลบไม่ได้ ${fails.length} รูป — ${fails[0]}`, `${fails.length} could not be deleted — ${fails[0]}`));
    await reload();
  };
  const doRestore = async () => {
    const ids = selected.map((p) => p.id);
    const fails = await runEach(ids, restoreSample);
    if (ids.length - fails.length) pushToast("success", t(`เอากลับ ${ids.length - fails.length} รูปแล้ว`, `Restored ${ids.length - fails.length}`));
    if (fails.length) pushToast("error", fails[0]);
    await reload();
  };
  // ย้าย/เปลี่ยนแบรนด์ของอัลบั้มชั้นบนสุด (เจ้าของขอ 2026-11-22 "ยังเปลี่ยน Brand ไม่ได้") — อัลบั้มย่อยข้างในย้ายตาม
  //   แบรนด์ปลายทางมีอัลบั้มวันเดียวกันอยู่แล้ว = รวมเข้าด้วยกัน (แยกคืนไม่ได้ → ถามก่อน) · ไม่รวม = กดย้อนกลับได้
  const doSetBrand = async (brandId: string) => {
    if (!album || brandId === album.brand_id) return;
    const from = album.brand_id;
    if (from && !(await askConfirm({ title: t(`เปลี่ยนแบรนด์เป็น ${brandOf(brandId)?.name ?? ""}?`, `Change brand to ${brandOf(brandId)?.name ?? ""}?`),
      message: t("อัลบั้มนี้และอัลบั้มย่อยข้างในจะย้ายไปอยู่แบรนด์ใหม่ทั้งหมด · ถ้าแบรนด์นั้นมีอัลบั้มของวันเดียวกันอยู่แล้ว ระบบจะรวมเข้าด้วยกัน (แยกคืนไม่ได้)", "This album and its sub-albums move to the new brand. If that brand already has a same-day album they will be merged (cannot be split back)."),
      confirmText: t("เปลี่ยนแบรนด์", "Change brand") }))) return;
    setBusy(true);
    try {
      const r = await setAlbumBrand(album.id, brandId);
      const msg = t(`ย้ายอัลบั้มเข้า ${brandOf(brandId)?.name ?? ""} แล้ว${r.merged ? " (รวมกับอัลบั้มวันเดียวกันที่มีอยู่)" : ""}`, "Album moved into the brand");
      if (from && !r.merged) toast.action(msg, t("ย้อนกลับ", "Undo"), () => void (async () => {
        try { const back = await setAlbumBrand(r.id, from); setTab(from); await reload(back.id, from); pushToast("success", t("ย้อนกลับแล้ว", "Undone")); }
        catch (e) { pushToast("error", (e as Error).message); }
      })(), { ms: 10000 });
      else pushToast("success", msg);
      setToBrand(false);
      setTab(brandId);
      await reload(r.id, brandId);
    } catch (e) { pushToast("error", (e as Error).message); }
    finally { setBusy(false); }
  };

  // ── อัลบั้มในอัลบั้ม (เจ้าของสั่ง 2026-11-14): สร้างจากรูปที่เลือก · ย้ายรูป/อัลบั้ม · เปลี่ยนชื่อ · ลบอัลบั้มว่าง ──
  // อัลบั้มของวัน = โชว์เป็นวันที่ · อัลบั้มที่ตั้งชื่อเอง (ชั้นไหนก็ได้ เช่น Louis Batch สร้าง) = ชื่อจริง
  const nameOf = (a: SampleAlbum | null | undefined) => (a ? albumFullName(a, brandOf(a.brand_id)?.name) : "");

  // ── คำค้น (เจ้าของเลือกแบบ C + ข้อ 2-4 · 2026-11-25): อัลบั้ม = asset_collections.keywords · รูป = assets.keywords ──
  //   คำที่เคยใช้ (เด้งให้กด) = คำของอัลบั้มแบรนด์เดียวกัน + รูปในอัลบั้มที่เปิด
  const keywordPool = useMemo(() => [
    ...(albums ?? []).filter((a) => !album || (a.brand_id ?? null) === (album.brand_id ?? null)).map((a) => a.keywords),
    ...(photos ?? []).map((p) => p.keywords),
  ], [albums, album, photos]);
  const saveAlbumKw = async (target: SampleAlbum, next: string[], undoOf?: string[]) => {
    const before = target.keywords ?? [];
    setBusy(true);
    try {
      const r = await saveAlbumKeywords(target.id, next);
      setAlbums((as) => as && as.map((a) => (a.id === target.id ? { ...a, keywords: r.keywords } : a)));
      if (!undoOf) toast.action(t("บันทึกคำค้นแล้ว", "Keywords saved"), t("ย้อนกลับ", "Undo"), () => void saveAlbumKw({ ...target, keywords: r.keywords }, before, r.keywords), { ms: 6000 });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  const applyPhotoKw = (rows: { id: string; keywords: string[] }[]) => {
    const m = new Map(rows.map((r) => [r.id, r.keywords]));
    setPhotos((ps) => ps && ps.map((p) => (m.has(p.id) ? { ...p, keywords: m.get(p.id) } : p)));
  };
  const savePhotoKw = async (targets: SamplePhoto[], edit: { add: string[]; remove: string[] }) => {
    const before = targets.map((p) => ({ id: p.id, keywords: p.keywords ?? [] }));
    setBusy(true);
    try {
      const r = await savePhotoKeywords(targets.map((p) => p.id), edit);
      applyPhotoKw(r.photos);
      setKwOpen(false);
      toast.action(t(`บันทึกคำค้นของ ${targets.length} รูปแล้ว`, `Saved keywords of ${targets.length} photo(s)`), t("ย้อนกลับ", "Undo"), () => void (async () => {
        try {
          // ย้อน = ตั้งคำค้นกลับเป็นชุดเดิมของแต่ละรูป (จับกลุ่มรูปที่ชุดเดิมเหมือนกัน)
          const groups = new Map<string, { set: string[]; ids: string[] }>();
          for (const b of before) { const k = JSON.stringify(b.keywords); const g = groups.get(k) ?? { set: b.keywords, ids: [] }; g.ids.push(b.id); groups.set(k, g); }
          for (const g of groups.values()) applyPhotoKw((await savePhotoKeywords(g.ids, { set: g.set })).photos);
          toast.success(t("ย้อนกลับแล้ว", "Undone"));
        } catch (e) { toast.error((e as Error).message); }
      })(), { ms: 8000 });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  // ── ดาวน์โหลด .zip (ข้อ 1): ไม่เลือก = ทั้งอัลบั้ม รวมอัลบั้มย่อยเป็นโฟลเดอร์ · เลือกไว้ = เฉพาะที่เลือก ──
  //   เบราว์เซอร์โหลดรูปจากตัวเสิร์ฟรูป (erp-img) ตรง แล้วรวมเป็น zip ในเครื่อง — ไม่ผ่าน Vercel (ตัวเสิร์ฟล่ม = fetchR2Blob ลองผ่านแอปเอง)
  const downloadZip = async () => {
    if (!album || zipUp) return;
    try {
      setZipUp({ label: t("กำลังเตรียม .zip", "Preparing .zip"), name: nameOf(album), pct: null });
      const plan = selected.length
        ? { name: nameOf(album), files: selected.map((p) => ({ key: p.r2_key, name: p.file_name || `${p.id}.jpg` })) }
        : await loadAlbumZipFiles(album.id);
      if (!plan.files.length) { toast.error(t("ไม่มีรูปให้ดาวน์โหลด", "No photos to download")); return; }
      if (plan.files.length > 300 && !(await askConfirm({ title: t("รูปเยอะมาก", "Lots of photos"), message: t(`${plan.files.length} รูป อาจใช้เวลานานและกินหน่วยความจำเครื่อง — ดาวน์โหลดต่อไหม?`, `${plan.files.length} photos — this may take a while. Continue?`), confirmText: t("ดาวน์โหลด", "Download") }))) return;
      zipCancel.current = false;
      const zipName = `${plan.name}${selected.length ? t(` (${selected.length} รูป)`, ` (${selected.length} photos)`) : ""}`;
      const n = await downloadImagesAsZip(plan.files.map((f) => ({ url: sampleImgUrl(f.key), name: f.name })), zipName,
        (d, tot) => setZipUp({ label: t("กำลังโหลดรูปลง .zip", "Downloading to .zip"), name: zipName, pct: Math.round((d / Math.max(1, tot)) * 100), count: { current: Math.min(tot, d + 1), total: tot } }),
        { fetchBlob: fetchR2Blob, concurrency: 4, cancelled: () => zipCancel.current });
      if (zipCancel.current) toast.info(t("ยกเลิกดาวน์โหลดแล้ว", "Download cancelled"));
      else if (!n) toast.error(t("โหลดรูปไม่ได้เลย ลองใหม่อีกครั้ง", "Couldn't download any photo"));
      else toast.success(n < plan.files.length ? t(`ดาวน์โหลด ${n} จาก ${plan.files.length} รูป (บางรูปโหลดไม่ได้)`, `${n} of ${plan.files.length} downloaded`) : t(`ดาวน์โหลด ${n} รูปแล้ว`, `${n} photo(s) downloaded`));
    } catch (e) { toast.error((e as Error).message); }
    finally { setZipUp(null); }
  };
  // undo = ทำย้อนได้ → แจ้งเตือนมีปุ่ม "ย้อนกลับ" 8 วิ (เจ้าของขอ 2026-11-17 หลังเผลอลากอัลบั้มผิด)
  const offerProductName = async (a: SampleAlbum, code: string) => {
    let next = "";
    try { next = (await getAlbumSettings(code)).data.next_name ?? ""; } catch { return; }
    if (!next) return;
    const ok = await askConfirm({ title: t("เปลี่ยนชื่ออัลบั้มตามสินค้าไหม?", "Rename the album after the product?"),
      message: t(`"${nameOf(a)}" → "${next}" · เลขท้ายนับต่อจากอัลบั้มเดิมของสินค้านี้ (รวม Contents) · เปลี่ยนกลับได้`, `"${nameOf(a)}" → "${next}" · can be undone`),
      confirmText: t("เปลี่ยนชื่อ", "Rename"), cancelText: t("ไม่เปลี่ยน", "Keep name") });
    if (!ok) return;
    const old = a.name;
    void act(async () => { await renameAlbum(a.id, next); return t(`เปลี่ยนชื่อเป็น ${next} แล้ว`, `Renamed to ${next}`); }, albumId, async () => { await renameAlbum(a.id, old); });
  };
  const act = async (fn: () => Promise<string | null>, stayOn?: string | null, undo?: () => Promise<void>) => {
    setBusy(true);
    try {
      const msg = await fn();
      if (msg && undo) toast.action(msg, t("ย้อนกลับ", "Undo"), () => void act(async () => { await undo(); return t("ย้อนกลับแล้ว", "Undone"); }, stayOn), { ms: 8000 });
      else if (msg) pushToast("success", msg);
      await reload(stayOn);
    }
    catch (e) { pushToast("error", (e as Error).message); }
    finally { setBusy(false); }
  };
  const createSub = async (ids: string[]) => {
    if (!album) return;
    // ชื่อสำเร็จรูป "Product 001" นับต่อจากเลขสูงสุดของแบรนด์นี้ (เจ้าของเลือก 2026-11-16) — แก้ชื่อเองได้
    // ไม่ถามชื่อ — ระบบตั้งชื่อลับให้ (Product ### / Version N · การ์ดโชว์เป็นเลขลำดับ) ตั้งชื่อทีหลังได้จากเมนู ⋮ (เจ้าของเลือก 2026-11-17)
    const name = subNameFor(album);
    await act(async () => { const r = await createSubAlbum(album.id, name, ids, album.id); setChooser(null); return t(`สร้างอัลบั้มใหม่แล้ว${r.moved ? ` · ย้าย ${r.moved} รูปเข้าไป` : ""}`, "Album created"); }, album.id);
  };
  // สร้างอัลบั้มจากรูปที่เลือก "ไว้ข้างนอก" (ระดับเดียวกับอัลบั้มที่เปิด · เจ้าของขอ 2026-11-19) — ย้อนกลับ = รูปกลับมา + ลบอัลบั้มใหม่
  const createOutside = async (ids: string[]) => {
    if (!album || !ids.length) return;
    const host = album.parent_id ? albums?.find((a) => a.id === album.parent_id) ?? null : null;
    const from = album.id;
    let made: { id: string; name: string } | null = null;
    await act(async () => {
      const name = host ? subNameFor(host) : nextProductName(albums ?? [], album.brand_id);
      made = await createSubAlbum(host ? host.id : album.id, name, ids, from);
      if (!host) await moveAlbumTo(made.id, null);   // อัลบั้มที่เปิดอยู่ชั้นบนสุด = อัลบั้มใหม่ไปชั้นบนสุดด้วย
      setSel(new Set());
      return t(`สร้างอัลบั้มใหม่ข้างนอกแล้ว · ย้าย ${ids.length} รูปไป`, `New album created outside with ${ids.length} photo(s)`);
    }, from, async () => {
      if (!made) return;
      await movePhotosTo(ids, made.id, from);
      await deleteEmptyAlbum(made.id);
    });
  };
  const movePhotos = (ids: string[], to: SampleAlbum) => {
    if (!album || !ids.length || to.id === album.id) return;
    const from = album.id;
    void act(async () => { const r = await movePhotosTo(ids, from, to.id); setChooser(null); return t(`ย้าย ${r.moved} รูปไป "${nameOf(to)}" แล้ว`, `Moved ${r.moved} image(s)`); }, from,
      async () => { await movePhotosTo(ids, to.id, from); });
  };
  // คัดลอก = รูปเดียวกันโผล่ในอัลบั้มปลายทางด้วย (ไม่ทำไฟล์ซ้ำ) · ย้อนกลับ = เอาออกเฉพาะรูปที่เพิ่งเพิ่ม
  const copyPhotos = (ids: string[], to: SampleAlbum) => {
    if (!album || !ids.length || to.id === album.id) return;
    let added: string[] = [];
    void act(async () => {
      added = (await copyPhotosTo(ids, to.id)).added;
      setChooser(null);
      return added.length ? t(`คัดลอก ${added.length} รูปไป "${nameOf(to)}" แล้ว`, `Copied ${added.length} image(s) to "${nameOf(to)}"`) : t(`รูปที่เลือกอยู่ใน "${nameOf(to)}" อยู่แล้ว`, `Already in "${nameOf(to)}"`);
    }, album.id, async () => { if (added.length) await unlinkPhotos(added, to.id); });
  };
  const moveAlbum = (id: string, toParent: SampleAlbum | null) => {
    if (!canMoveAlbum(tree, id, toParent?.id ?? null)) { pushToast("warning", t("ย้ายอัลบั้มเข้าไปในตัวเอง หรือในอัลบั้มย่อยของตัวเองไม่ได้", "Can't move an album into itself")); return; }
    const moving = albums?.find((a) => a.id === id);
    const was = moving?.parent_id ?? null;
    void act(async () => { await moveAlbumTo(id, toParent?.id ?? null); setChooser(null); return t(`ย้ายอัลบั้ม "${nameOf(moving)}" ${toParent ? `ไปไว้ใน "${nameOf(toParent)}"` : "ขึ้นชั้นบนสุด"} แล้ว`, "Album moved"); }, albumId,
      async () => { await moveAlbumTo(id, was); });
  };
  // ย้ายออก 1 ชั้น = ไปอยู่ข้าง ๆ อัลบั้มแม่ (ในอัลบั้มชั้นบนของแม่ · แม่อยู่ชั้นบนสุด = ชั้นบนสุด) · ไม่มีแม่ = undefined
  const upTarget = (a: SampleAlbum | null | undefined): SampleAlbum | null | undefined => {
    const p = a?.parent_id ? albums?.find((x) => x.id === a.parent_id) : null;
    if (!p) return undefined;
    return (p.parent_id ? albums?.find((x) => x.id === p.parent_id) : null) ?? null;
  };
  const rename = async () => {
    if (!album) return;
    if (isDayAlbum(album)) {
      // อัลบั้มของวัน: ตั้ง "ชื่อที่โชว์" (ชื่อจริงตามวันที่เก็บไว้ ใช้หาอัลบั้มของวันนี้ตอนลงรูป) · เว้นว่าง = กลับไปโชว์วันที่
      const name = await askText({ title: t("ตั้งชื่ออัลบั้ม", "Name this album"), message: t(`อัลบั้มของวันที่ ${thaiShortDate(new Date(album.created_at))} — วันที่ยังเก็บไว้ · เว้นว่าง = โชว์เป็นวันที่เหมือนเดิม`, "The date is kept · leave empty to show the date"), initial: album.display_name ?? "", required: false, confirmText: t("บันทึก", "Save") });
      if (name === null || name === undefined || name.trim() === (album.display_name ?? "")) return;
      await act(async () => { await renameAlbum(album.id, name.trim()); return name.trim() ? t("ตั้งชื่ออัลบั้มแล้ว", "Album named") : t("กลับไปโชว์เป็นวันที่แล้ว", "Showing the date again"); }, album.id);
      return;
    }
    const name = await askText({ title: t("เปลี่ยนชื่ออัลบั้ม", "Rename album"), initial: album.name, required: true, confirmText: t("บันทึก", "Save") });
    if (!name?.trim() || name.trim() === album.name) return;
    await act(async () => { await renameAlbum(album.id, name.trim()); return t("เปลี่ยนชื่ออัลบั้มแล้ว", "Album renamed"); }, album.id);
  };

  // ── ลากสลับลำดับ (เจ้าของสั่ง 2026-11-16 · จำลำดับต่ออัลบั้ม — เปลี่ยนวิธีเรียงแล้วลำดับที่จัดไว้ไม่หาย) ──
  //   ใช้ได้ตอนไม่ค้นหา · ลากแล้วสลับไปโหมด "จัดเอง" ให้เอง
  const canReorder = canEdit && !trashView && !searching;
  const movePhotoOrder = async (ids: string[], target: string, place: "before" | "after") => {
    if (!album) return;
    const cur = list.map((p) => p.id);
    const order = reorderIds(cur, ids, target, place);
    if (order.join() === cur.join()) return;
    const rank = new Map(order.map((id, i) => [id, i + 1]));
    setPhotos((ps) => ps && ps.map((p) => (rank.has(p.id) ? { ...p, sort_order: rank.get(p.id)! } : p)));
    if (photoSort !== "manual") setPhotoSort("manual");
    try { await reorderPhotos(album.id, order); }
    catch (e) { pushToast("error", (e as Error).message); void reload(album.id); }
  };
  const moveAlbumOrder = async (id: string, target: string, place: "before" | "after") => {
    if (!album) return;
    const cur = shownChildren.map((c) => c.id);
    const order = reorderIds(cur, [id], target, place);
    if (order.join() === cur.join()) return;
    const rank = new Map(order.map((x, i) => [x, i + 1]));
    setAlbums((as) => as && as.map((a) => (rank.has(a.id) ? { ...a, sort_order: rank.get(a.id)! } : a)));
    try { await reorderAlbums(album.id, order); }
    catch (e) { pushToast("error", (e as Error).message); void reload(album.id); }
  };
  const removeEmpty = async () => {
    if (!album || isDayAlbum(album)) return;
    if (!(await askConfirm({ title: t(`ลบอัลบั้ม "${album.name}"?`, `Delete "${album.name}"?`), message: t("อัลบั้มนี้ว่างแล้ว (ไม่มีรูป ไม่มีอัลบั้มย่อย)", "This album is empty"), variant: "danger", confirmText: t("ลบอัลบั้ม", "Delete album") }))) return;
    const parent = album.parent_id;
    await act(async () => { await deleteEmptyAlbum(album.id); return t("ลบอัลบั้มแล้ว", "Album deleted"); }, parent);
  };

  // ── ลากภายในหน้า: รูป → รูป = รวมเป็นอัลบั้มใหม่ · รูป → การ์ดอัลบั้ม/ชื่อในเส้นทาง = ย้ายเข้า · การ์ดอัลบั้ม → การ์ด/เส้นทาง = ย้ายทั้งอัลบั้ม ──
  const dragProps = (item: () => DragItem) => canEdit && !trashView ? {
    draggable: true,
    onDragStart: (e: React.DragEvent) => { dragRef.current = item(); e.dataTransfer.setData(DRAG_MIME, "1"); e.dataTransfer.effectAllowed = "move"; },
    onDragEnd: () => { dragRef.current = null; setOverKey(null); },
  } : {};
  const isOurDrag = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes(DRAG_MIME);
  const dropProps = (key: string, accept: (d: DragItem) => boolean, onDrop: (d: DragItem) => void) => ({
    onDragOver: (e: React.DragEvent) => { const d = dragRef.current; if (!isOurDrag(e) || !d || !accept(d)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "move"; if (overKey !== key) setOverKey(key); },
    onDragLeave: () => setOverKey((k) => (k === key ? null : k)),
    onDrop: (e: React.DragEvent) => { const d = dragRef.current; if (!isOurDrag(e) || !d || !accept(d)) return; e.preventDefault(); e.stopPropagation(); setOverKey(null); dragRef.current = null; onDrop(d); },
  });
  /** ลากรูป: ลากรูปที่เลือกไว้ = ไปทั้งชุด · ลากรูปที่ไม่ได้เลือก = รูปนั้นรูปเดียว */
  const photoDrag = (id: string): DragItem => ({ kind: "photos", ids: sel.has(id) ? [...sel] : [id] });
  /** ปล่อยบนอัลบั้ม: รูป = ย้ายเข้า · อัลบั้ม = ย้ายทั้งอัลบั้มเข้าไป */
  const dropOnAlbum = (target: SampleAlbum) => dropProps(`al:${target.id}`,
    (d) => (d.kind === "photos" ? target.id !== album?.id : canMoveAlbum(tree, d.id, target.id) && albums?.find((a) => a.id === d.id)?.parent_id !== target.id),
    (d) => (d.kind === "photos" ? movePhotos(d.ids, target) : moveAlbum(d.id, target)));

  /** ปล่อยบนการ์ดอัลบั้ม: รูป = ย้ายเข้า · อัลบั้ม = ถามก่อน "รวมเป็นอัลบั้มเดียว / ใส่ไว้ข้างใน" (เจ้าของเลือก 2026-11-17) — ชื่อในเส้นทางยังย้ายเข้าตรง ๆ */
  const dropOnAlbumCard = (target: SampleAlbum) => dropProps(`al:${target.id}`,
    (d) => (d.kind === "photos" ? target.id !== album?.id : canMoveAlbum(tree, d.id, target.id) && albums?.find((a) => a.id === d.id)?.parent_id !== target.id),
    (d) => {
      if (d.kind === "photos") { movePhotos(d.ids, target); return; }
      const src = albums?.find((a) => a.id === d.id);
      if (src) setAlbumDrop({ src, dst: target });
    });
  /** รวมอัลบั้ม: รูป + อัลบั้มย่อยของ src ย้ายเข้า dst · สินค้าที่เชื่อม: ใช้ของ dst (ว่าง = เอาของ src) · ลบ src ที่ว่างแล้ว · ย้อนกลับ = สร้าง src คืน ย้ายของกลับ */
  const mergeAlbums = (src: SampleAlbum, dst: SampleAlbum) => {
    let moved: string[] = [], kids: string[] = [], linked = false, deleted = false;
    void act(async () => {
      const d = await loadSamples(src.id);
      moved = (d.photos ?? []).map((p) => p.id);
      if (moved.length) await movePhotosTo(moved, src.id, dst.id);
      kids = (albums ?? []).filter((a) => a.parent_id === src.id).map((a) => a.id);
      for (const k of kids) await moveAlbumTo(k, dst.id);
      if (!(dst.parent_sku_codes ?? []).length && (src.parent_sku_codes ?? []).length) { await linkAlbumProduct(dst.id, src.parent_sku_codes ?? [], src.sku_codes ?? []); linked = true; }
      try { await deleteEmptyAlbum(src.id); deleted = true; } catch { /* มีรูปในถังขยะ = เก็บอัลบั้มไว้ */ }
      return t(`รวม "${nameOf(src)}" เข้า "${nameOf(dst)}" แล้ว (${moved.length} รูป)${deleted ? "" : " · อัลบั้มเดิมยังมีรูปในถังขยะ เลยเก็บไว้"}`, `Merged into "${nameOf(dst)}"`);
    }, albumId, async () => {
      let back = src.id;
      if (deleted) {
        const made = await createSubAlbum(src.parent_id ?? dst.id, src.name);
        back = made.id;
        if (!src.parent_id) await moveAlbumTo(made.id, null);
        if ((src.parent_sku_codes ?? []).length) await linkAlbumProduct(made.id, src.parent_sku_codes ?? [], src.sku_codes ?? []);
      }
      if (moved.length) await movePhotosTo(moved, dst.id, back);
      for (const k of kids) await moveAlbumTo(k, back);
      if (linked) await linkAlbumProduct(dst.id, [], []);
    });
  };

  // ── 🔗 Mass: เชื่อมหลายอัลบั้มกับสินค้าเดียว (กดสินค้า / ลากสินค้ามาวาง) + ย้อนกลับ ──
  const [productOver, setProductOver] = useState<string | null>(null);
  const massLink = async (ids: string[], code: string) => {
    const before = ids.map((id) => { const a = albums?.find((x) => x.id === id); return { id, p: a?.parent_sku_codes ?? [], s: a?.sku_codes ?? [] }; });
    try {
      const out = new Map<string, { parent_sku_codes: string[]; sku_codes: string[] }>();
      for (const id of ids) out.set(id, await linkAlbumProduct(id, [code], []));
      setAlbums((as) => as && as.map((a) => (out.has(a.id) ? { ...a, ...out.get(a.id)! } : a)));
      setSelAlbums(new Set());
      toast.action(t(`เชื่อม ${ids.length} อัลบั้มกับ ${code} แล้ว`, `Linked ${ids.length} album(s) to ${code}`), t("ย้อนกลับ", "Undo"), () => void (async () => {
        for (const b of before) await linkAlbumProduct(b.id, b.p, b.s);
        setAlbums((as) => as && as.map((a) => { const b = before.find((x) => x.id === a.id); return b ? { ...a, parent_sku_codes: b.p, sku_codes: b.s } : a; }));
        pushToast("success", t("ย้อนกลับแล้ว", "Undone"));
      })(), { ms: 10000 });
    } catch (e) { pushToast("error", (e as Error).message); }
  };
  /** การ์ดอัลบั้มรับการลากสินค้า (โหมด Mass) — รวมกับตัวรับลากอื่นของการ์ด */
  const withProductDrop = (a: SampleAlbum, inner: { onDragOver?: (e: React.DragEvent<HTMLElement>) => void; onDragLeave?: (e: React.DragEvent<HTMLElement>) => void; onDrop?: (e: React.DragEvent<HTMLElement>) => void }) => {
    if (!massMode) return inner;
    const isProd = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes(PRODUCT_DRAG);
    return {
      onDragOver: (e: React.DragEvent<HTMLElement>) => { if (isProd(e)) { e.preventDefault(); e.stopPropagation(); if (productOver !== a.id) setProductOver(a.id); return; } inner.onDragOver?.(e); },
      onDragLeave: (e: React.DragEvent<HTMLElement>) => { setProductOver((x) => (x === a.id ? null : x)); inner.onDragLeave?.(e); },
      onDrop: (e: React.DragEvent<HTMLElement>) => { if (isProd(e)) { e.preventDefault(); e.stopPropagation(); setProductOver(null); const code = e.dataTransfer.getData(PRODUCT_DRAG); if (code) void massLink(selAlbums.has(a.id) ? [...selAlbums] : [a.id], code); return; } inner.onDrop?.(e); },
    };
  };
  // ── ↕ ลากสลับจัดเรียง (หน้าแบรนด์): เลื่อนอัลบั้มก่อน/หลัง แล้วบันทึกลำดับทั้งแบรนด์ ──
  const shiftBrandAlbum = (id: string, d: -1 | 1) => {
    const ids = bItemsAll.flatMap((i) => (i.kind === "album" ? [i.album.id] : []));
    const at = ids.indexOf(id), to = at + d;
    if (at < 0 || to < 0 || to >= ids.length) return;
    const next = [...ids]; [next[at], next[to]] = [next[to], next[at]];
    const pos = new Map(next.map((x, i) => [x, i + 1]));
    setAlbums((as) => as && as.map((a) => (pos.has(a.id) ? { ...a, sort_order: pos.get(a.id)! } : a)));
    void reorderAlbumsFlat(next).catch((e) => { pushToast("error", (e as Error).message); void reload(albumId); });
  };

  /** ปล่อยบนรูป: ขอบซ้าย/ขวา = สลับลำดับ · กลาง = รวมเป็นอัลบั้มใหม่ (แบบเดิม) */
  const photoDrop = (id: string) => {
    const zoneHere = (e: React.DragEvent): DropZone => (canReorder ? zoneOf(e) : "merge");
    const ok = (e: React.DragEvent) => { const d = dragRef.current; return isOurDrag(e) && d?.kind === "photos" && !d.ids.includes(id) ? d : null; };
    return {
      onDragOver: (e: React.DragEvent) => { if (!ok(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "move"; const key = `ph:${id}:${zoneHere(e)}`; if (overKey !== key) setOverKey(key); },
      onDragLeave: () => setOverKey((k) => (k?.startsWith(`ph:${id}:`) ? null : k)),
      onDrop: (e: React.DragEvent) => {
        const d = ok(e); if (!d || d.kind !== "photos") return;
        e.preventDefault(); e.stopPropagation();
        const z = zoneHere(e);
        setOverKey(null); dragRef.current = null;
        if (z === "merge") void createSub([...new Set([...d.ids, id])]);
        else void movePhotoOrder(d.ids, id, z);
      },
    };
  };
  /** ปล่อยบนการ์ดอัลบั้มย่อย: ลากอัลบั้มพี่น้องมาที่ขอบ = สลับลำดับ · กลาง (หรือลากรูปมา) = ย้ายเข้า (แบบเดิม) */
  const subAlbumDrop = (target: SampleAlbum) => {
    const into = dropOnAlbumCard(target);
    const sibling = (d: DragItem | null) => d?.kind === "album" && d.id !== target.id && albums?.find((a) => a.id === d.id)?.parent_id === target.parent_id;
    const zoneHere = (e: React.DragEvent): DropZone => { const d = dragRef.current; return canReorder && (orderMode || subSort === "manual") && sibling(d) ? zoneOf(e) : "merge"; };
    return {
      onDragOver: (e: React.DragEvent) => {
        if (zoneHere(e) === "merge") { setOverKey((k) => (k?.startsWith(`alo:${target.id}:`) ? null : k)); into.onDragOver(e); return; }
        if (!isOurDrag(e)) return;
        e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "move";
        const key = `alo:${target.id}:${zoneOf(e)}`; if (overKey !== key) setOverKey(key);
      },
      onDragLeave: () => { setOverKey((k) => (k?.startsWith(`alo:${target.id}:`) || k === `al:${target.id}` ? null : k)); },
      onDrop: (e: React.DragEvent) => {
        const z = zoneHere(e);
        if (z === "merge") { into.onDrop(e); return; }
        const d = dragRef.current; if (!isOurDrag(e) || !d || d.kind !== "album") return;
        e.preventDefault(); e.stopPropagation(); setOverKey(null); dragRef.current = null;
        void moveAlbumOrder(d.id, target.id, z);
      },
    };
  };

  if (permsReady && !canView) return <EmptyState icon={<Icon value="i:lock" />} title={t("คุณไม่มีสิทธิ์ดูคลังไฟล์", "You can't view the file library")} hint={t("ขอสิทธิ์ \"ดูคลังไฟล์\" จากแอดมิน", "Ask an admin for file library access")} />;

  const dot = (color: string | null | undefined) => <BrandDot color={color} />;
  // ── ตอนลากไฟล์: ข้อความแถบบน + ช่อง "อัลบั้มใหม่" (ช่องแรกของกริด) ──
  const dragBanner = () => {
    const n = drop.count;
    const head = n > 0 ? t(`กำลังลาก ${n} ไฟล์`, `Dragging ${n} file(s)`) : t("กำลังลากไฟล์", "Dragging files");
    const over = drop.over ?? "";
    const target = over.startsWith("card:") ? albums?.find((a) => a.id === over.slice(5)) : null;
    const brandName = brandOf(uploadBrandId)?.name ?? t("ไม่ระบุแบรนด์", "no brand");
    const where = target ? t(`ปล่อย = เพิ่มเข้า "${nameOf(target)}"`, `Drop = add to "${nameOf(target)}"`)
      : trashView ? t(`ปล่อย = ลงใน "${nameOf(album)}"`, `Drop = add to "${nameOf(album)}"`)
      : album ? (over === "new" ? t(`ปล่อย = สร้างอัลบั้มย่อยใหม่ "${subNameFor(album)}"`, `Drop = new sub-album "${subNameFor(album)}"`)
        : t(`ปล่อยตรงไหนก็ได้ = เพิ่มเข้า "${nameOf(album)}" · Shift ค้าง = แบ่งลงหลายอัลบั้ม`, `Drop anywhere = add to "${nameOf(album)}" · hold Shift = split into albums`))
      : t(`ปล่อยตรงไหนก็ได้ = อัลบั้มใหม่ใน ${brandName} · ${thaiShortDate(new Date())} · Shift ค้าง = แบ่งหลายอัลบั้ม`, `Drop anywhere = new album in ${brandName} · today · hold Shift = split`);
    return `${head} · ${where}`;
  };
  // ── ดูรูปใหญ่ (รอบ 2): ส่งรูปที่ดูอยู่รูปเดียว + แผงรายละเอียด ──
  const sendOne = (id: string) => { setSel(new Set([id])); setSelAlbums(new Set()); setViewAt(-1); setSendOpen(true); };
  const photoSide = (p: SamplePhoto) => {
    const row = "space-y-0.5";
    const lbl = "text-[11.5px] text-white/50";
    const d = new Date(p.created_at);
    return (
      <div className="space-y-4">
        <div className="break-all text-[14px] font-medium text-white">{p.file_name}</div>
        <div className={row}>
          <div className={lbl}>{t("ขนาด · วันที่ลง", "Size · added")}</div>
          <div>{p.width && p.height ? `${p.width} × ${p.height} px · ` : ""}{thaiShortDate(d)} {d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</div>
        </div>
        {(() => {
          // อัลบั้มทั้งหมดที่รูปนี้อยู่ (คัดลอกไว้หลายอัลบั้มได้ · รอบ 3) — กดไปอัลบั้มนั้น
          const ids = p.in_albums?.length ? p.in_albums : album ? [album.id] : [];
          if (!ids.length) return null;
          const pathOf = (id: string) => albumPath(tree, id).map((x) => nameOf(albums?.find((a) => a.id === x))).join(" › ");
          return (
            <div className={row}>
              <div className={lbl}>{ids.length > 1 ? t(`อยู่ ${ids.length} อัลบั้ม`, `In ${ids.length} albums`) : t("อัลบั้ม", "Album")}</div>
              <div className="space-y-1">
                {ids.map((id) => id === album?.id
                  ? <div key={id} className="flex items-center gap-1.5"><Icon value="i:folder" />{pathOf(id)} <span className="text-[11px] text-white/50">{t("(อัลบั้มนี้)", "(this album)")}</span></div>
                  : <button key={id} type="button" onClick={() => { setViewAt(-1); void openAlbum(id); }} className="flex w-full items-center gap-1.5 rounded text-left text-violet-200 hover:text-white hover:underline"><Icon value="i:folder" />{pathOf(id)}</button>)}
              </div>
            </div>
          );
        })()}
        <div className={row}>
          <div className={lbl}>{t("ส่งเข้าใบงานแล้ว", "Sent to sheets")}</div>
          {p.moved_to.length ? (
            <div className="flex flex-wrap gap-1">
              {p.moved_to.map((s) => (
                <a key={s.id} href={`/master/design-dashboard?open=${encodeURIComponent(s.id)}`} target="_blank" rel="noopener noreferrer" title={s.name}
                  className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 px-2 py-0.5 text-[12px] text-sky-100 hover:bg-sky-500/35"><Icon value="i:file-text" />{s.code}</a>
              ))}
            </div>
          ) : <div className="text-white/50">{t("ยังไม่ได้ส่ง", "Not sent yet")}</div>}
        </div>
        <div className={row}>
          <div className={lbl}>{t("คำค้น", "Keywords")}</div>
          {/* ชิปคำค้นของกลาง (หน้าตาสว่าง) วางบนการ์ดขาวในแผงมืด · แก้แล้วบันทึกทันที + ย้อนกลับได้ */}
          <div className="rounded-lg bg-white p-2 text-slate-800">
            <KeywordChips value={p.keywords ?? []} canEdit={canEdit && !trashView} busy={busy} pool={keywordPool} compact
              onChange={(next) => { const old = p.keywords ?? []; void savePhotoKw([p], { add: next.filter((k) => !old.includes(k)), remove: old.filter((k) => !next.includes(k)) }); }}
              onPick={(k) => { setViewAt(-1); setQuery(k); }} />
          </div>
        </div>
        {/* ประวัติไฟล์ (ของกลางคลังไฟล์) — มีเมื่อเคยแต่งรูป/แทนที่ · กู้ต้นฉบับกลับได้ · ไม่มีประวัติ = ไม่แสดง */}
        <div className="rounded-lg bg-white px-1 pb-1 text-slate-800 empty:hidden">
          <AssetFileVersions assetId={p.id} reloadKey={verRev} canRestore={canEdit && !trashView} actor={actor} onRestored={async () => { await reload(); setVerRev((v) => v + 1); }} />
        </div>
      </div>
    );
  };
  const newSlot = (key: string) => dragging && !trashView ? (
    <div key="__new" {...drop.zone("new")}
      className={`flex min-h-[120px] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed p-3 text-center text-[13px] transition ${drop.over === "new" ? "border-violet-600 bg-violet-100 text-violet-800" : "border-violet-400 bg-violet-50 text-violet-700"} ${dragOnCard ? "opacity-[.55]" : ""}`}
      data-slot={key}>
      <span className="text-2xl"><Icon value="i:folder-plus" /></span>
      <span className="font-medium">{album ? t("อัลบั้มย่อยใหม่", "New sub-album") : t("อัลบั้มใหม่", "New album")}</span>
      <span className="text-[11.5px] text-violet-600/80">{album ? t(`วางที่นี่ = สร้าง "${subNameFor(album)}"`, `Drop here = "${subNameFor(album)}"`) : t("วางตรงไหนก็ได้", "Drop anywhere")}</span>
    </div>
  ) : null;
  const albumLabel = albumCardLabel;

  return (
    <div {...(organize ? drop.guard : drop.zone("main"))} ref={album ? wheelRef : albumGrid.wheelRef}
      className={`relative space-y-4 rounded-xl px-4 py-5 sm:px-8 ${dragging ? "outline-dashed outline-2 -outline-offset-4 outline-violet-600" : ""}`}>
      {/* แถบ "กำลังลาก N ไฟล์" — ลอยบนสุดของจอ (ไม่ดันเนื้อหา · ไม่บังการวาง) */}
      {dragging && (
        <div className="pointer-events-none fixed left-1/2 top-3 z-[70] flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-[13px] text-white shadow-lg">
          <Icon value="i:upload" />
          <span className="truncate">{dragBanner()}</span>
        </div>
      )}
      {/* หัวจอ (แบบ Claude Design 2026-12-09): ชื่อ · [แบรนด์ที่จะลง] · ถ่ายรูป · เลือกรูป · เมนู ⋯ (โหมด + Design Dashboard) — มือถือไม่มีคำอธิบาย ปุ่มสูง 44px */}
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="flex min-w-0 flex-1 items-center gap-2 text-xl font-bold text-slate-900"><Icon value="i:camera" /> SAMPLE Images</h1>
        {canUpload && (
          <div className="flex items-center gap-2 max-sm:order-last max-sm:w-full">
            <input ref={fileRef} type="file" multiple accept="image/*,.heic,.heif,.pdf,.ai,.eps,.psd" className="hidden" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; void upload(fs); }} />
            {!album && tab === ALL && brands.length > 0 && (
              // แท็บทุกแบรนด์: เลือกแบรนด์ที่จะลงรูป (จำล่าสุด) — เดิมอยู่ในกล่องเส้นประ
              <Popover align="right" panelClassName="w-56 py-1"
                trigger={(toggle) => (
                  <button type="button" onClick={toggle} title={t("ลงรูปเข้าแบรนด์ไหน", "Upload into which brand")}
                    className="inline-flex h-11 min-w-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 sm:h-9 max-sm:max-w-[40%]">
                    {dot(brandOf(uploadBrandId)?.color)}<span className="truncate">{brandOf(uploadBrandId)?.name ?? t("ไม่ระบุแบรนด์", "No brand")}</span><Icon value="i:chevron-down" />
                  </button>
                )}>
                {(close) => (<>
                  <div className="px-3 pb-1 pt-1.5 text-[11.5px] text-slate-400">{t("ลงรูปใหม่เข้าแบรนด์", "Upload new photos into")}</div>
                  {brands.map((b) => (
                    <button key={b.id} type="button" onClick={() => { setLastBrand(b.id); close(); }}
                      className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] hover:bg-violet-50 ${uploadBrandId === b.id ? "font-medium text-violet-800" : "text-slate-700"}`}>
                      {dot(b.color)}<span className="flex-1 truncate">{b.name}</span>{uploadBrandId === b.id && <Icon value="i:check" />}
                    </button>
                  ))}
                </>)}
              </Popover>
            )}
            {cap.touch && <button type="button" onClick={cap.openCamera} disabled={!!up} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-violet-300 bg-white px-4 text-sm font-medium text-violet-700 disabled:opacity-60 sm:h-9 max-sm:flex-1"><Icon name="camera" /> {t("ถ่ายรูป", "Camera")}</button>}
            {cap.ui}
            <button type="button" onClick={() => fileRef.current?.click()} disabled={!!up} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-60 sm:h-9 max-sm:flex-1"><Icon value="i:upload" />{t("เลือกรูป", "Choose images")}</button>
          </div>
        )}
        {/* โหมดที่เปิดอยู่ (ไม่ใช่ปกติ) — โชว์ป้ายพร้อมปุ่มปิด ให้รู้ว่าอยู่โหมดไหน */}
        {mode !== "normal" && (
          <button type="button" onClick={() => setMode("normal")} title={t("กลับโหมดปกติ", "Back to normal")}
            className="inline-flex h-11 items-center gap-1.5 rounded-full bg-violet-100 px-3 text-[12.5px] font-medium text-violet-800 hover:bg-violet-200 sm:h-9">
            <Icon value={MODE_ITEMS.find((m) => m.k === mode)?.icon ?? "i:check"} />{t(MODE_ITEMS.find((m) => m.k === mode)?.th ?? "", MODE_ITEMS.find((m) => m.k === mode)?.en ?? "")}<Icon value="i:x" />
          </button>
        )}
        <Popover align="right" panelClassName="w-60 py-1"
          trigger={(toggle, open) => (
            <button type="button" onClick={toggle} aria-expanded={open} aria-label={t("เมนูเพิ่มเติม", "More")} title={t("เมนูเพิ่มเติม", "More")}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 sm:h-9 sm:w-9"><Icon value="i:dots-vertical" /></button>
          )}>
          {(close) => (<>
            {canEdit && albums && (<>
              <div className="px-3 pb-1 pt-1.5 text-[11.5px] text-slate-400">{t("โหมด", "Mode")}</div>
              {MODE_ITEMS.map((m) => (
                <button key={m.k} type="button" onClick={() => { setMode(m.k); close(); }}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] hover:bg-violet-50 ${mode === m.k ? "font-medium text-violet-800" : "text-slate-700"}`}>
                  <Icon value={m.icon} /><span className="flex-1">{t(m.th, m.en)}</span>{mode === m.k && <Icon value="i:check" />}
                </button>
              ))}
              <div className="my-1 border-t border-slate-100" />
            </>)}
            {album && canEdit && (
              <button type="button" onClick={() => { close(); void drivePreviews(); }}
                title={t("ไฟล์งานในอัลบั้มนี้ที่ยังไม่มีรูปพรีวิว → ใช้ภาพที่ Google Drive ทำให้", "Use Google Drive's preview for design files without one")}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-slate-700 hover:bg-violet-50"><Icon value="i:photo" />{t("ทำพรีวิวให้ไฟล์เก่า", "Make previews for old files")}</button>
            )}
            {albums && (
              <button type="button" onClick={() => { close(); setCustLink({ brandId: album?.brand_id ?? (tab === ALL || tab === NONE ? null : tab), albumIds: [] }); }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-slate-700 hover:bg-violet-50"><Icon value="i:link" />{t("ลิงก์ให้ลูกค้าทั้งหมด", "All customer links")}</button>
            )}
            {albums && (album ? album.brand_id : tab !== ALL && tab !== NONE) && (
              <a href={`/tasks/samples/customer?brand=${album?.brand_id ?? tab}`} onClick={() => close()}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-slate-700 hover:bg-violet-50"><Icon value="i:settings" />{t("ตั้งค่าหน้าลูกค้า", "Customer page settings")}</a>
            )}
            {albums && (album ? album.brand_id : tab !== ALL && tab !== NONE) && (
              <button type="button" onClick={() => { close(); setAlbumNames({ brandId: album?.brand_id ?? tab, albumIds: album ? [album.id] : [] }); }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-slate-700 hover:bg-violet-50"><Icon value="i:pencil" />{t("ชื่อรุ่นที่ลูกค้าเห็น", "Names customers see")}</button>
            )}
            {albums && (album ? album.brand_id : tab !== ALL && tab !== NONE) && (
              <button type="button" onClick={() => { close(); setSkuMatch({ brandId: album?.brand_id ?? tab, albumIds: album ? [album.id] : [] }); }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-slate-700 hover:bg-violet-50"><Icon value="i:check" />{t("จับคู่รูปกับ SKU", "Match photos to SKUs")}</button>
            )}
            {albums && (album ? album.brand_id : tab !== ALL && tab !== NONE) && (
              <button type="button" onClick={() => { close(); setSheetMatch({ brandId: album?.brand_id ?? tab, albumIds: album ? [album.id] : [] }); }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-slate-700 hover:bg-violet-50"><Icon value="i:link" />{t("จับคู่กับใบงานออกแบบ", "Match to design sheets")}</button>
            )}
            <a href="/master/design-dashboard" target="_blank" rel="noopener noreferrer" onClick={() => close()}
              className="flex w-full items-center gap-2 px-3 py-2 text-[13px] text-slate-700 hover:bg-violet-50"><Icon value="i:external-link" />Design Dashboard</a>
          </>)}
        </Popover>
      </div>

      {err ? <ErrorState title={t("โหลดรูปตัวอย่างไม่สำเร็จ", "Could not load sample images")} hint={err} onRetry={() => void reload()} />
        : !albums ? <LoadingState className="py-16 text-sm" />
        : (
          <>
            {/* แถบแบรนด์ (ชิ้นส่วนร่วม ./parts — ใช้ในตัวเลือกไฟล์กลางด้วย) */}
            <SampleBrandBar brands={brands} albums={albums} tab={tab} onTab={switchTab} />

            {organize && (
              <SampleTwoPane left={paneL} right={paneR} onLeft={setPaneLStep} onRight={setPaneRStep} onClose={() => setOrganizeStep(false)} albums={albums} brands={brands} tab={tab} canEdit={canEdit}
                nameOf={(a) => nameOf(a)} onChanged={() => reload(albumId)} onAlbumOnAlbum={(src, dst) => setAlbumDrop({ src, dst })} />
            )}
            <div ref={mq.ref} className={`relative min-w-0 space-y-3 ${organize ? "hidden" : ""}`}>
              {mq.box && <div style={mq.box} className="rounded-sm border border-violet-500 bg-violet-500/10" />}
              {!album && (
                <>
                  <SampleSearchSort query={query} onQuery={setQuery} placeholder={t("ค้นชื่ออัลบั้ม / วันที่ / แบรนด์…", "Search album / date / brand…")}
                    sort={albumSort} onSort={setAlbumSort} options={SAMPLE_ALBUM_SORTS}>
                    <span className="flex-1" />
                    {cards.length > 0 && <GalleryColumnsControl cols={albumGrid.cols} onChange={albumGrid.setCols} options={GALLERY_COL_CHOICES} as="select" wheelHint className="max-sm:hidden" />}
                  </SampleSearchSort>
                  <div className="text-[13px] text-slate-500">
                    <b className="font-semibold text-slate-800">{tab === ALL ? t("อัลบั้มทุกแบรนด์", "All albums") : tab === NONE ? t("อัลบั้มที่ยังไม่ระบุแบรนด์", "Albums without a brand") : t(`อัลบั้มของ ${brandOf(tab)?.name ?? ""}`, `Albums of ${brandOf(tab)?.name ?? ""}`)}</b>
                    {searching ? (cards.length > 0 && <> · {t(`พบ ${cards.length} อัลบั้ม (รวมอัลบั้มย่อย)`, `${cards.length} found (incl. sub-albums)`)}</>) : tab === ALL ? <> · {t(`${bCards.length} แบรนด์`, `${bCards.length} brands`)}</> : <> · {t(`${bItemsAll.filter((x) => x.kind === "album").length} อัลบั้ม`, `${bItemsAll.filter((x) => x.kind === "album").length} albums`)}</>}
                  </div>
                </>
              )}

              {/* ความคืบหน้าลงรูป (กล่องเส้นประเอาออกแล้ว 2026-12-09 — ลากมาวางตรงไหนก็ได้ · ปุ่ม "เลือกรูป" อยู่บนหัว) */}
              {up && <UploadProgress {...up} onCancel={() => { cancelRef.current = true; }} />}

              {album ? (
                <>
                {/* เส้นทาง: ← อัลบั้มทั้งหมด · อัลบั้มของวัน › อัลบั้มย่อย — วางรูป/อัลบั้มบนชื่อ = ย้ายขึ้นไปที่นั่น */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <SampleAlbumPath path={path} brandColor={albumBrand?.color} nameOf={nameOf} onBack={() => closeAlbum()} onOpen={(id) => void openAlbum(id)} crumbExtra={dropOnAlbum} overKey={overKey} />
                  {!album.parent_id && canEdit && brands.length > 0 && (
                    <button type="button" onClick={() => setToBrand((x) => !x)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-violet-200 bg-white px-3 text-[12px] text-violet-700 hover:bg-violet-50"><Icon value="i:arrow-right" />{album.brand_id ? t("เปลี่ยนแบรนด์", "Change brand") : t("ย้ายอัลบั้มเข้าแบรนด์", "Move album into a brand")}</button>
                  )}
                  {isDayAlbum(album) && canEdit && (
                    <button type="button" onClick={() => void rename()} disabled={busy} title={t("ตั้งชื่อให้อัลบั้มของวันนี้ (วันที่ยังเก็บไว้)", "Give this day album a name (date is kept)")} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] text-slate-600 hover:bg-slate-50"><Icon value="i:pencil" />{album.display_name ? t("แก้ชื่อ", "Rename") : t("ตั้งชื่อ", "Name it")}</button>
                  )}
                  {!isDayAlbum(album) && canEdit && (
                    <>
                      <button type="button" onClick={() => void rename()} disabled={busy} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] text-slate-600 hover:bg-slate-50"><Icon value="i:pencil" />{t("เปลี่ยนชื่อ", "Rename")}</button>
                      <button type="button" onClick={() => setChooser((c) => (c === "album" ? null : "album"))} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] text-slate-600 hover:bg-slate-50"><Icon value="i:transfer-out" />{t("ย้ายอัลบั้มนี้", "Move album")}</button>
                      {upTarget(album) !== undefined && (() => { const up = upTarget(album) ?? null; return (
                        <button type="button" disabled={busy} onClick={() => moveAlbum(album.id, up)} title={t("ย้ายอัลบั้มนี้ออกไป 1 ชั้น (กดย้อนกลับได้)", "Move this album up one level (undo available)")}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-violet-200 bg-white px-2.5 text-[12px] text-violet-700 hover:bg-violet-50"><Icon value="i:arrow-back-up" />{t(`ย้ายออกไป ${up ? nameOf(up) : "ชั้นบนสุด"}`, `Move up to ${up ? nameOf(up) : "top level"}`)}</button>
                      ); })()}
                      {album.counts.photos + album.counts.trash === 0 && !children.length && (
                        <button type="button" onClick={() => void removeEmpty()} disabled={busy} className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 text-[12px] text-rose-600 hover:bg-rose-50"><Icon value="i:trash" />{t("ลบอัลบั้ม (ว่าง)", "Delete empty album")}</button>
                      )}
                    </>
                  )}
                  {!trashView && (canEdit || productLinkLabel(album)) && (
                    productLinkLabel(album)
                      ? <button type="button" onClick={() => canEdit && setLinkTarget(album)} title={canEdit ? t("แก้การเชื่อมสินค้า", "Edit product link") : undefined}
                          className="inline-flex h-8 max-w-[16rem] items-center gap-1 truncate rounded-full bg-violet-100 px-3 text-[12px] font-medium text-violet-800 hover:bg-violet-200"><Icon value="i:link" />{productLinkLabel(album)}</button>
                      : <button type="button" onClick={() => setLinkTarget(album)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] text-slate-600 hover:bg-slate-50"><Icon value="i:link" />{t("เชื่อม SKU / Parent", "Link SKU / Parent")}</button>
                  )}
                  {canUpload && !trashView && (
                    <button type="button" onClick={() => void createSub([])} disabled={busy} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] text-slate-600 hover:bg-slate-50"><Icon value="i:folders" />{t("อัลบั้มย่อย", "Sub-album")}</button>
                  )}
                  <span className="flex-1" />
                  {!trashView && canEdit && album.deep.photos > 0 && (
                    <button type="button" onClick={() => setCustLink({ brandId: album.brand_id, albumIds: [album.id] })} title={t("สร้างลิงก์สวย ๆ ให้ลูกค้าดูอัลบั้มนี้ กดหัวใจ/ขอแก้กลับมาได้", "Create a customer page for this album — they can like and request changes")}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-violet-200 bg-white px-3 text-[12px] text-violet-700 hover:bg-violet-50"><Icon value="i:link" />{t("ลิงก์ให้ลูกค้า", "Customer link")}</button>
                  )}
                  {!trashView && (album.deep.photos > 0 || selected.length > 0) && (
                    <button type="button" onClick={() => void downloadZip()} disabled={!!zipUp}
                      title={selected.length ? t("ดาวน์โหลดเฉพาะรูปที่เลือกเป็นไฟล์ .zip", "Download the selected photos as .zip") : t("ดาวน์โหลดทั้งอัลบั้มเป็นไฟล์ .zip (อัลบั้มย่อย = โฟลเดอร์ในไฟล์)", "Download the whole album as .zip (sub-albums = folders)")}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-sky-200 bg-white px-3 text-[12px] text-sky-700 hover:bg-sky-50 disabled:opacity-60">
                      <Icon value="i:download" />{selected.length ? t(`.zip ที่เลือก (${selected.length})`, `.zip selected (${selected.length})`) : t(`.zip ทั้งอัลบั้ม (${album.deep.photos})`, `.zip album (${album.deep.photos})`)}
                    </button>
                  )}
                  {list.length > 0 && (
                    <button type="button" onClick={() => setSel(allOn ? new Set() : new Set(list.map((p) => p.id)))} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-[12px] text-slate-600 hover:bg-slate-50">
                      {allOn ? t("ไม่เลือกทั้งหมด", "Clear all") : t(`เลือกทั้งหมด (${list.length})`, `Select all (${list.length})`)}
                    </button>
                  )}
                  {(trashCount > 0 || trashView) && (
                    <button type="button" onClick={() => { setTrashView((x) => !x); setSel(new Set()); }} className={`inline-flex h-8 items-center gap-1 rounded-lg border px-3 text-[12px] ${trashView ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                      <Icon value={trashView ? "i:arrow-left" : "i:trash"} />{trashView ? t("กลับไปที่รูป", "Back to photos") : t(`ถังขยะ (${trashCount})`, `Trash (${trashCount})`)}
                    </button>
                  )}
                  <GalleryColumnsControl cols={cols} onChange={setCols} as="select" wheelHint />
                </div>

                {zipUp && <UploadProgress {...zipUp} onCancel={() => { zipCancel.current = true; }} />}

                {/* คำค้นของอัลบั้ม (2026-11-25) — กดชิป = ค้นด้วยคำนั้น · พิมพ์แล้วเด้งคำที่เคยใช้ในแบรนด์ */}
                {!trashView && (canEdit || (album.keywords ?? []).length > 0) && (
                  <KeywordChips value={album.keywords ?? []} canEdit={canEdit} busy={busy} pool={keywordPool}
                    onChange={(next) => void saveAlbumKw(album, next)} onPick={(k) => setQuery(k)} />
                )}

                {/* รูปที่มีอยู่แล้วของสินค้าที่เชื่อม — เทียบกับ SAMPLE ได้เลย (ข้อเสนอ 1) */}
                {!trashView && linkedImgs.length > 0 && (
                  <div className="rounded-lg border border-violet-100 bg-violet-50/40 p-2">
                    <div className="mb-1.5 text-[12px] text-violet-800"><Icon value="i:photo" /> {t(`รูปที่มีอยู่แล้วของ ${productLinkLabel(album) ?? ""}`, `Existing photos of ${productLinkLabel(album) ?? ""}`)}</div>
                    <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                      {linkedImgs.map((im) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={im.key} src={imgUrl(im.key, 160)} alt="" title={im.label} loading="lazy" className="h-16 w-16 shrink-0 rounded-md border border-violet-100 bg-white object-cover" />
                      ))}
                    </div>
                  </div>
                )}

                {/* โน้ตของอัลบั้ม — PC กางเลย · มือถือ/จอเล็กเป็นปุ่ม กดแล้วกาง */}
                {!trashView && (canEdit || album.note) && (
                  isLg || noteOpen || album.note
                    ? <AlbumNoteBox key={album.id} albumId={album.id} note={album.note ?? null} canEdit={canEdit} label={nameOf(album)}
                        onSaved={(n) => setAlbums((as) => as && as.map((a) => (a.id === album.id ? { ...a, note: n } : a)))} />
                    : <button type="button" onClick={() => setNoteOpen(true)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/60 px-3 text-[12px] text-amber-900"><Icon value="i:notes" />{t("เขียนโน้ต", "Add a note")}</button>
                )}

                <SampleSearchSort query={query} onQuery={setQuery} placeholder={t("ค้นชื่อรูป / อัลบั้มย่อย / เลขใบงาน DS-…", "Search photo / sub-album / DS-…")}
                  sort={photoSort} onSort={setPhotoSort} options={SAMPLE_PHOTO_SORTS}>
                  {searching && photos && <span className="text-[12px] text-slate-500">{t(`พบ ${list.length} จาก ${allInView.length} รูป`, `${list.length} of ${allInView.length}`)}</span>}
                </SampleSearchSort>

                {toBrand && !album.parent_id && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-violet-100 bg-violet-50/50 p-2 text-[12px]">
                    <span className="text-slate-600">{album.brand_id ? t("ย้ายไปแบรนด์ไหน?", "Move to which brand?") : t("อัลบั้มนี้เป็นของแบรนด์ไหน?", "Which brand is this album?")}</span>
                    {brands.filter((b) => b.id !== album.brand_id).map((b) => (
                      <button key={b.id} type="button" disabled={busy} onClick={() => void doSetBrand(b.id)}
                        className={`relative inline-flex h-8 items-center gap-1 rounded-full border bg-white px-3 text-[12px] hover:border-violet-300 disabled:opacity-60 ${album.suggested_brand_id === b.id ? "border-violet-400 text-violet-800" : "border-slate-200 text-slate-700"}`}>
                        {dot(b.color)}{b.name}{album.suggested_brand_id === b.id && <span className="ml-1 rounded-full bg-violet-600 px-1.5 text-[10px] text-white">{t("แนะนำ", "Suggested")}</span>}
                      </button>
                    ))}
                  </div>
                )}

                {/* แผงเลือกอัลบั้มปลายทาง: ย้ายรูปที่เลือก / ย้ายทั้งอัลบั้มนี้ (ใช้ได้ทุกเครื่อง รวมมือถือที่ลากไม่สะดวก) */}
                {chooser && (() => {
                  const cands = (albums ?? []).filter((a) => a.brand_id === album.brand_id && (chooser === "photos" ? a.id !== album.id : chooser === "albums" ? a.id !== album.id && !selAlbums.has(a.id) && [...selAlbums].every((id) => canMoveAlbum(tree, id, a.id)) : a.id !== album.parent_id && canMoveAlbum(tree, album.id, a.id)));
                  // ไม่พิมพ์ค้น = อัลบั้มย่อยของอัลบั้มนี้ + พี่น้อง ขึ้นก่อน แล้วตามด้วยที่เหลือ
                  const near = new Set([...(albums ?? []).filter((a) => a.parent_id === album.id || (album.parent_id && a.parent_id === album.parent_id) || a.id === album.parent_id).map((a) => a.id)]);
                  const initial = [...cands.filter((a) => near.has(a.id)), ...cands.filter((a) => !near.has(a.id))];
                  const pathOf = (a: SampleAlbum) => albumPath(tree, a.id).map((id) => nameOf(albums?.find((x) => x.id === id))).join(" › ");
                  const pick = (a: SampleAlbum) => (chooser === "photos" ? (sendKind === "copy" ? copyPhotos : movePhotos)(selected.map((p) => p.id), a) : chooser === "albums" ? moveAlbums([...selAlbums], a) : moveAlbum(album.id, a));
                  const btn = "inline-flex h-8 items-center gap-1 rounded-full border px-3 text-[12px] disabled:opacity-60";
                  return (
                    <SampleAlbumPickerModal open onClose={() => setChooser(null)} busy={busy} brandName={albumBrand?.name ?? null}
                      title={chooser === "photos" ? (sendKind === "copy" ? t(`คัดลอก ${selected.length} รูปไปอัลบั้มไหน?`, `Copy ${selected.length} image(s) to which album?`) : t(`ย้าย ${selected.length} รูปไปอัลบั้มไหน?`, `Move ${selected.length} image(s) to which album?`)) : chooser === "albums" ? t(`ย้าย ${selAlbums.size} อัลบั้มไปไว้ที่ไหน?`, `Move ${selAlbums.size} album(s) where?`) : t(`ย้ายอัลบั้ม "${nameOf(album)}" ไปไว้ที่ไหน?`, `Move "${nameOf(album)}" where?`)}
                      description={chooser !== "photos" ? t("กดการ์ดอัลบั้มปลายทาง · ย้ายแล้วกดย้อนกลับได้", "Pick the destination · undo available") : sendKind === "copy" ? t("รูปยังอยู่อัลบั้มนี้ และโผล่ในอัลบั้มปลายทางด้วย (รูปเดียวกัน) · กดย้อนกลับได้", "Stays here and also shows in the destination · undo available") : t("รูปออกจากอัลบั้มนี้ ไปอยู่อัลบั้มปลายทาง · กดย้อนกลับได้", "Leaves this album · undo available")}
                      albums={cands} initial={initial} labelOf={pathOf} onPick={pick}
                      extra={<>
                        {chooser === "photos" && (
                          <div role="radiogroup" aria-label={t("คัดลอกหรือย้าย", "Copy or move")} className="mb-1 grid w-full grid-cols-2 overflow-hidden rounded-lg border border-slate-300">
                            {([["copy", "i:copy", t("คัดลอก", "Copy")], ["move", "i:arrow-right", t("ย้าย", "Move")]] as const).map(([k, ic, label]) => (
                              <button key={k} type="button" role="radio" aria-checked={sendKind === k} onClick={() => setSendKind(k)}
                                className={`inline-flex h-11 items-center justify-center gap-1.5 text-sm sm:h-9 ${sendKind === k ? "bg-violet-600 font-medium text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}><Icon value={ic} />{label}</button>
                            ))}
                          </div>
                        )}
                        {chooser === "albums" && <button type="button" disabled={busy} onClick={() => moveAlbums([...selAlbums], null)} className={`${btn} border-slate-200 bg-white hover:border-violet-300`}><Icon value="i:layout-grid" />{t("ชั้นบนสุด (หน้าแฟ้ม)", "Top level")}</button>}
                        {chooser === "album" && album.parent_id && <button type="button" disabled={busy} onClick={() => moveAlbum(album.id, null)} className={`${btn} border-slate-200 bg-white hover:border-violet-300`}><Icon value="i:layout-grid" />{t("ชั้นบนสุด (หน้าแฟ้ม)", "Top level")}</button>}
                        {chooser === "photos" && canUpload && <button type="button" disabled={busy} onClick={() => void createSub(selected.map((p) => p.id))} className={`${btn} border-dashed border-violet-300 bg-violet-50 text-violet-700`}><Icon value="i:folders" />{t("อัลบั้มใหม่ในอัลบั้มนี้", "New album here")}</button>}
                      </>} />
                  );
                })()}

                {/* อัลบั้มย่อย — กดเปิด · ลากรูป/อัลบั้มมาวาง = ย้ายเข้า · ลากการ์ดไปวางที่อื่น = ย้ายทั้งอัลบั้ม */}
                {shownChildren.length > 0 && !trashView && (
                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[12px]">
                      <span className="font-medium text-slate-400">{t(`อัลบั้มย่อย (${shownChildren.length})`, `Sub-albums (${shownChildren.length})`)}</span>
                      {!orderMode && (
                        <label className="inline-flex items-center gap-1 text-slate-500">{t("เรียง", "Sort")}
                          <select value={subSort} onChange={(e) => setSubSort(e.target.value as SampleSubSort)} className="h-7 rounded-md border border-slate-200 bg-white px-1.5 text-[12px] text-slate-700">
                            {SAMPLE_SUB_SORTS.map((s) => <option key={s.key} value={s.key}>{t(s.th, s.en)}</option>)}
                          </select>
                        </label>
                      )}
                      {canReorder && shownChildren.length > 1 && (
                        <button type="button" onClick={() => setMode(orderMode ? "normal" : "reorder")}
                          className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 ${orderMode ? "border-violet-600 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                          <Icon value={orderMode ? "i:check" : "i:arrows-sort"} />{orderMode ? t("เสร็จ", "Done") : t("โหมดจัดลำดับ", "Reorder")}</button>
                      )}
                      {orderMode && <span className="text-slate-500">{t("ลากการ์ดสลับ หรือกด ← → · บันทึกทันที", "Drag cards or use ← → · saved right away")}</span>}
                    </div>
                    <div className="grid max-sm:!grid-cols-2" style={gridStyle} {...compactAttr}>
                      {newSlot("sub")}
                      {shownChildren.filter((c) => !(massMode && massOnly && (c.parent_sku_codes ?? []).length)).map((c, ci) => (<Fragment key={c.id}>
                        {subSort === "parent" && !orderMode && (ci === 0 || parentGroupOf(shownChildren[ci - 1]) !== parentGroupOf(c)) && (
                          <div className="col-span-full mt-1 border-b border-dashed border-slate-200 pb-0.5 text-[12px] font-semibold text-slate-500">
                            {parentGroupOf(c) || t("ยังไม่เชื่อมสินค้า", "No product linked")} <span className="font-normal text-slate-400">{shownChildren.filter((x) => parentGroupOf(x) === parentGroupOf(c)).length}</span>
                          </div>
                        )}
                        <SampleAlbumCard sub album={c} order={ci + 1} bigOrder={orderMode} onLink={canEdit ? () => setLinkTarget(c) : undefined} onLinkChip={massMode ? () => setChipFor(c) : undefined}
                          onShift={orderMode ? (d) => { const nb = shownChildren[ci + d]; if (nb) void moveAlbumOrder(c.id, nb.id, d < 0 ? "before" : "after"); } : undefined}
                          selected={selAlbums.has(c.id)} onOpen={() => (orderMode ? undefined : massMode || selAlbums.size ? toggleAlbum(c.id) : void openAlbum(c.id))} highlight={overKey === `al:${c.id}` || productOver === c.id} dim={dragOnCard}
                          edge={overKey === `alo:${c.id}:before` ? "before" : overKey === `alo:${c.id}:after` ? "after" : null}
                          dropLabel={cardDropLabel(c)}
                          extra={{ ...dragProps(() => ({ kind: "album", id: c.id })), ...withProductDrop(c, withFileDrop(c.id, subAlbumDrop(c))), ...selAttr(`a:${c.id}`) }}
                          menu={canEdit ? [
                            { label: t(`ย้ายออก 1 ชั้น (ไป ${upTarget(c) ? nameOf(upTarget(c)) : "ชั้นบนสุด"})`, "Move up one level"), icon: "i:arrow-back-up",
                              onClick: () => moveAlbum(c.id, upTarget(c) ?? null) },
                            { label: t("ย้ายไป…", "Move to…"), icon: "i:transfer-out", onClick: () => { setSelAlbums(new Set([c.id])); setChooser("albums"); } },
                            { label: (c.parent_sku_codes ?? []).length ? t("แก้การเชื่อมสินค้า", "Edit product link") : t("เชื่อมสินค้า", "Link product"), icon: "i:link", onClick: () => setLinkTarget(c) },
                            { label: isAutoAlbumName(c.name) ? t("ตั้งชื่อ", "Name it") : t("เปลี่ยนชื่อ", "Rename"), icon: "i:pencil", onClick: () => void renameById(c.id, isAutoAlbumName(c.name) ? "" : c.name, album.id) },
                          ] : undefined} />
                      </Fragment>))}
                    </div>
                  </div>
                )}

                {canEdit && !trashView && list.length > 1 && (
                  <p className="text-[11px] text-slate-400">{canReorder
                    ? t("ลากรูปไปวางที่ขอบซ้าย/ขวาของอีกรูป = สลับลำดับ (รูปแรก = ปก) · วางกลางรูป = รวมเป็นอัลบั้มใหม่ · วางบนการ์ดอัลบั้ม หรือชื่ออัลบั้มด้านบน = ย้ายไปที่นั่น · อัลบั้มย่อยลากที่ขอบการ์ดเพื่อสลับลำดับได้เหมือนกัน", "Drop on the left/right edge of a photo to reorder (first = cover) · drop in the middle to make an album · drop on an album card or the path to move")
                    : t("ลากรูปไปวางบนอีกรูป = รวมเป็นอัลบั้มใหม่ · วางบนการ์ดอัลบั้ม หรือชื่ออัลบั้มด้านบน = ย้ายไปที่นั่น · เลือกหลายรูปแล้วลากไปพร้อมกันได้ (ล้างคำค้นก่อน ถึงจะลากสลับลำดับได้)", "Drop a photo on another photo to make an album · drop on an album card or the path above to move it")}</p>
                )}

                {photos === null ? <LoadingState className="py-12 text-sm" />
                  : !list.length ? ((shownChildren.length && !trashView) ? null : dragging && !trashView ? <div className="grid max-sm:!grid-cols-2" style={gridStyle}>{newSlot("empty")}</div> : searching && allInView.length ? <EmptyState icon={<Icon value="i:search" />} className="p-8" title={t(`ไม่พบ "${query.trim()}"`, `No match for "${query.trim()}"`)} hint={t("ลองคำอื่น หรือกดกากบาทในช่องค้นเพื่อดูทั้งหมด", "Try another word, or clear the search")} /> : <EmptyState icon={<Icon value={trashView ? "i:trash" : "i:photo"} />} className="p-8"
                      title={trashView ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีรูปในอัลบั้มนี้", "No images yet")}
                      hint={trashView ? undefined : t("ลากรูปมาวางตรงไหนก็ได้ หรือกด \"เลือกรูป\"", "Drop images anywhere, or press Choose images")} />)
                  : (
                    <div className="grid" style={gridStyle} {...compactAttr}>
                      {!(shownChildren.length && !trashView) && newSlot("photos")}
                      {list.map((p) => {
                        const on = sel.has(p.id);
                        const zone = overKey?.startsWith(`ph:${p.id}:`) ? (overKey.slice(`ph:${p.id}:`.length) as DropZone) : null;
                        const over = zone === "merge";
                        const idx = list.indexOf(p);
                        return (
                          <SamplePhotoTile key={p.id} photo={p} on={on} onToggle={() => toggle(p.id)} faded={trashView} highlight={over} thumbW={thumbW(480)} onView={() => setViewAt(idx)} onEdit={canEdit && !trashView ? () => setEditing(p) : undefined} onKeyword={(k) => setQuery(k)} clickToView selecting={sel.size > 0}
                            extra={{ ...dragProps(() => photoDrag(p.id)), ...(trashView ? {} : photoDrop(p.id)), ...selAttr(`p:${p.id}`) }}>
                            {over && <span className="pointer-events-none absolute inset-x-1.5 top-1.5 rounded-md bg-emerald-600/90 px-1.5 py-0.5 text-center text-[11px] text-white">{t("ปล่อย = รวมเป็นอัลบั้มใหม่", "Drop to make an album")}</span>}
                            {(zone === "before" || zone === "after") && <span aria-hidden className={`pointer-events-none absolute inset-y-1 z-10 w-1.5 rounded-full bg-violet-500 ${zone === "before" ? "left-0" : "right-0"}`} />}
                            {photoSort === "manual" && !searching && !trashView && <span className="pointer-events-none absolute bottom-[34px] left-1.5 rounded-md bg-white/90 px-1.5 text-[10.5px] font-medium text-slate-600 shadow-sm">{idx === 0 ? t("ปก", "Cover") : idx + 1}</span>}
                            {/* ไฟล์งานที่ทำรูปพรีวิวไม่ได้ → แถบเตือน + ปุ่มแนบรูปพรีวิว (รอบ 4 ข้อ 3 · ของกลาง AttachPreviewButton) */}
                            {p.original_url && p.preview_via === "none" && !trashView && (
                              <div className="flex flex-col items-center gap-1 border-t border-amber-200 bg-amber-50 px-2 py-1.5 text-center text-[11.5px] text-amber-800">
                                <span className="inline-flex items-center gap-1"><Icon value="i:alert-triangle" />{t("สร้างรูปพรีวิวไม่ได้", "Couldn't make a preview")}</span>
                                {canEdit && <AttachPreviewButton busy={attachingId === p.id} onPick={(img) => void attachPreview(p.id, img)} />}
                              </div>
                            )}
                          </SamplePhotoTile>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : !searching && tab === ALL ? (
                /* หน้าแรก: การ์ดแบรนด์ (ไม่มีรูป = ไม่โชว์) */
                !bCards.length ? <EmptyState icon={<Icon value="i:folder" />} className="p-8" title={t("ยังไม่มีรูป", "No photos yet")} hint={canUpload ? t("ลากรูปมาวางตรงไหนก็ได้", "Drop photos anywhere") : undefined} />
                : <div style={albumGrid.gridStyle} {...albumGrid.compactAttr} className="max-sm:!grid-cols-2 max-[419px]:!grid-cols-1">
                  {newSlot("brands")}
                  {bCards.map((b) => (
                    <button key={b.id} type="button" onClick={() => switchTab(b.id)} className="overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:border-violet-300 hover:shadow-md">
                      <AlbumCover keys={b.keys} total={b.photos} />
                      <div className="space-y-1 p-3">
                        <div className="flex items-center gap-1.5 text-[15px] font-semibold text-slate-800">{dot(b.color)}{b.name ?? t("ไม่ระบุแบรนด์", "No brand")}</div>
                        <div className="text-[12px] text-slate-500">{t(`${b.albums} อัลบั้ม · ${b.photos} รูป`, `${b.albums} albums · ${b.photos} photos`)}</div>
                      </div>
                    </button>
                  ))}
                </div>
              ) : !searching ? (
                /* ในแบรนด์: อัลบั้มสินค้าเรียงเลย (ไม่มีชั้นวันที่) · ป้ายวันที่ลง · กรองเดือน · รูปยังไม่จัด (กรอบส้ม) */
                <div className="space-y-3">
                  {bMonths.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[null, ...bMonths].map((m) => (
                        <button key={m ?? "all"} type="button" onClick={() => setMonth(m)}
                          className={`h-7 rounded-full border px-3 text-[12px] ${month === m ? "border-violet-600 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"}`}>
                          {m ? new Date(`${m}-01T00:00:00+07:00`).toLocaleDateString("th-TH", { month: "short", year: "numeric" }) : t("ทั้งหมด", "All")}
                        </button>
                      ))}
                    </div>
                  )}
                  {!bItems.length ? <EmptyState icon={<Icon value="i:folder" />} className="p-8" title={t("ยังไม่มีอัลบั้มในแบรนด์นี้", "No albums in this brand yet")} hint={canUpload ? t("ลากรูปมาวางตรงไหนก็ได้ ระบบสร้างอัลบั้มให้เอง", "Drop photos anywhere — an album is created for you") : undefined} />
                  : (
                    <div style={albumGrid.gridStyle} {...albumGrid.compactAttr} className="max-sm:!grid-cols-2 max-[419px]:!grid-cols-1">
                      {newSlot("brand")}
                      {bItems.filter((it) => !(massMode && (it.kind === "loose" || (massOnly && (it.album.parent_sku_codes ?? []).length)))).map((it, i, arr) => it.kind === "loose" ? (
                        <button key={`l:${it.album.id}`} type="button" onClick={() => void openAlbum(it.album.id)} {...withFileDrop(it.album.id, dropOnAlbumCard(it.album))}
                          className={`relative overflow-hidden rounded-xl border-2 border-dashed bg-white text-left transition hover:shadow-md ${dragOnCard && !cardDropLabel(it.album) ? "opacity-[.55]" : ""} ${overKey === `al:${it.album.id}` || cardDropLabel(it.album) ? (cardDropLabel(it.album) ? "border-violet-600" : "border-emerald-400") : "border-amber-300"}`}>
                          {cardDropLabel(it.album) && <span className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-violet-600/15 p-2"><span className="rounded-full bg-violet-600 px-3 py-1 text-[12.5px] font-medium text-white shadow">{cardDropLabel(it.album)}</span></span>}
                          <AlbumCover keys={it.album.preview_keys} total={it.count} />
                          <div className="space-y-1 p-2.5">
                            <div className="flex items-center gap-1 text-[13px] font-medium text-amber-800"><Icon value="i:photo" />{t("รูปยังไม่จัด", "Unsorted photos")}</div>
                            <div className="text-[11px] text-slate-500">{t(`${it.count} รูป · ลง ${albumCardLabel(it.album)} · กดเพื่อจัด`, `${it.count} photos · ${albumCardLabel(it.album)}`)}</div>
                          </div>
                        </button>
                      ) : (
                        <SampleAlbumCard key={it.album.id} sub album={it.album} order={i + 1 - arr.filter((x) => x.kind === "loose").length} bigOrder={orderMode}
                          onShift={orderMode ? (d) => shiftBrandAlbum(it.album.id, d) : undefined}
                          selected={selAlbums.has(it.album.id)} onLinkChip={massMode ? () => setChipFor(it.album) : undefined}
                          dateTag={it.day ? albumCardLabel(it.day) : thaiShortDate(new Date(it.album.created_at))}
                          onOpen={() => (orderMode ? undefined : massMode ? toggleAlbum(it.album.id) : void openAlbum(it.album.id))} highlight={overKey === `al:${it.album.id}` || productOver === it.album.id} dropLabel={cardDropLabel(it.album)} dim={dragOnCard}
                          onLink={canEdit ? () => setLinkTarget(it.album) : undefined}
                          menu={canEdit ? [
                            { label: (it.album.parent_sku_codes ?? []).length ? t("แก้การเชื่อมสินค้า", "Edit product link") : t("เชื่อมสินค้า", "Link product"), icon: "i:link", onClick: () => setLinkTarget(it.album) },
                            { label: isAutoAlbumName(it.album.name) ? t("ตั้งชื่อ", "Name it") : t("เปลี่ยนชื่อ", "Rename"), icon: "i:pencil", onClick: () => void renameById(it.album.id, isAutoAlbumName(it.album.name) ? "" : it.album.name, null) },
                          ] : undefined}
                          extra={{ ...(orderMode ? {} : dragProps(() => ({ kind: "album", id: it.album.id }))), ...withProductDrop(it.album, withFileDrop(it.album.id, dropOnAlbumCard(it.album))), ...selAttr(`a:${it.album.id}`) }} />
                      ))}
                    </div>
                  )}
                </div>
              ) : !cards.length ? (
                searching ? <EmptyState icon={<Icon value="i:search" />} className="p-8" title={t(`ไม่พบ "${query.trim()}"`, `No match for "${query.trim()}"`)} hint={t("ลองคำอื่น หรือเปลี่ยนแบรนด์ด้านบน", "Try another word or brand")} />
                : <EmptyState icon={<Icon value="i:folder" />} className="p-8" title={t("ยังไม่มีอัลบั้ม", "No albums yet")} hint={canUpload ? t("ลากรูปมาวางตรงไหนก็ได้ ระบบสร้างอัลบั้มของวันนี้ให้เอง", "Drop photos anywhere — today's album is created for you") : undefined} />
              ) : (
                /* หน้าแฟ้ม: การ์ดอัลบั้ม ปกรวมรูปแบบปรับตามจำนวนรูป (ของกลาง AlbumCover — แบบ C ที่เจ้าของเลือก) */
                /* จำนวนการ์ดต่อแถวตามที่เลือก (Ctrl + ลูกกลิ้ง / ▦) · มือถือคงไว้ 1–2 ต่อแถวเหมือนเดิม */
                <div style={albumGrid.gridStyle} {...albumGrid.compactAttr} className="max-sm:!grid-cols-2 max-[419px]:!grid-cols-1">
                  {newSlot("cards")}
                  {cards.map(({ album: a, inside }) => <SampleAlbumCard key={a.id} album={a} brand={brandOf(a.brand_id)} inside={inside} onOpen={() => void openAlbum(a.id)} dropLabel={cardDropLabel(a)} dim={dragOnCard} extra={withFileDrop(a.id)} />)}
                </div>
              )}
            </div>
          </>
        )}

      <BulkActionBar count={massMode ? 0 : selected.length + selAlbums.size}
        unit={selAlbums.size && !selected.length ? t("อัลบั้ม", "albums") : selAlbums.size ? t("รายการ", "items") : t("รูป", "images")}
        onClear={() => { setSel(new Set()); setSelAlbums(new Set()); }}>
        {selAlbums.size > 0 && canEdit && (
          <button type="button" onClick={() => setChooser("albums")} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:transfer-out" />{t(`ย้าย ${selAlbums.size} อัลบั้มไป…`, `Move ${selAlbums.size} album(s)…`)}</button>
        )}
        {selAlbums.size > 0 && !selected.length && canEdit && (
          <button type="button" onClick={() => setCustLink({ brandId: albums?.find((a) => selAlbums.has(a.id))?.brand_id ?? null, albumIds: [...selAlbums] })} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-violet-200 bg-white px-3 text-sm text-violet-700 hover:bg-violet-50"><Icon value="i:link" />{t("ลิงก์ให้ลูกค้า", "Customer link")}</button>
        )}
        {selAlbums.size > 0 && selected.length > 0 && <span className="text-[12px] text-slate-500">{t("เลือกทั้งรูปและอัลบั้ม — ทำกับรูปได้เมื่อเลือกแต่รูป", "Photos and albums selected — photo actions need photos only")}</span>}
        {!trashView && !selAlbums.size && (
          <>
            {album && canUpload && <button type="button" onClick={() => void createSub(selected.map((p) => p.id))} disabled={busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60"><Icon value="i:folders" />{!isDayAlbum(album) ? t("สร้าง Version จากที่เลือก", "New version from selection") : t("สร้างอัลบั้มจากที่เลือก", "New album from selection")}</button>}
            {album && canUpload && !isDayAlbum(album) && <button type="button" onClick={() => void createOutside(selected.map((p) => p.id))} disabled={busy} title={t("สร้างอัลบั้มใหม่ระดับเดียวกับอัลบั้มนี้ แล้วย้ายรูปที่เลือกไปไว้", "New album next to this one with the selected photos")} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60"><Icon value="i:arrow-back-up" />{t("สร้างอัลบั้มไว้ข้างนอก", "New album outside")}</button>}
            {canEdit && selected.length > 1 && <button type="button" onClick={openEditMany} disabled={busy} title={t("แต่งหลายรูปพร้อมกัน · ใช้ค่ากับรูปอื่นได้ · บันทึกทั้งหมดทีเดียว", "Edit several photos · copy settings across · save all at once")} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-violet-200 bg-white px-3 text-sm text-violet-700 hover:bg-violet-50 disabled:opacity-60"><Icon value="i:pencil" />{t(`แต่งรูป (${selected.length})`, `Edit (${selected.length})`)}</button>}
            {canEdit && selected.length > 0 && <button type="button" onClick={() => setKwOpen(true)} disabled={busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 text-sm text-sky-700 hover:bg-sky-50 disabled:opacity-60"><Icon value="i:tag" />{t("คำค้น", "Keywords")}</button>}
            {/* ทางลัด: ใบงานที่มีสินค้าเดียวกับอัลบั้มนี้ (สเปก §11) — ส่งตรงไม่ต้องหาใบงาน */}
            {canMove && album?.sheets?.slice(0, 2).map((s) => (
              <button key={s.id} type="button" disabled={busy} onClick={() => void doMove({ id: s.id, code: s.code, name: s.name, brand_name: null, cover_url: null })} title={t(`ส่งรูปที่เลือกเข้า ${s.code} · ${s.name}`, `Send selected photos to ${s.code}`)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-violet-300 bg-white px-3 text-sm font-medium text-violet-700 hover:bg-violet-50 disabled:opacity-60"><Icon value="i:file-text" />{t(`ส่งเข้า ${s.code}`, `Send to ${s.code}`)}</button>
            ))}
            {(canMove || (album && canEdit)) && selected.length > 0 && <button type="button" onClick={() => setSendOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700"><Icon value="i:send" />{t(`ส่งรูป (${selected.length})`, `Send (${selected.length})`)}</button>}
            {canDelete && <button type="button" onClick={() => setAskDelete(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-sm text-rose-600 hover:bg-rose-50"><Icon value="i:trash" />{t("ลบ (ไปถังขยะ)", "Delete (to trash)")}</button>}
            {!canMove && !canDelete && <span className="text-[12px] text-slate-500">{t("คุณดูได้อย่างเดียว — ส่ง/ลบต้องมีสิทธิ์เพิ่ม", "View only — sending/deleting needs more access")}</span>}
          </>
        )}
        {trashView && canEdit && <button type="button" onClick={() => void doRestore()} disabled={busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60"><Icon value="i:arrow-back-up" />{t("เอากลับ", "Restore")}</button>}
      </BulkActionBar>

      {kwOpen && selected.length > 0 && (
        <PhotoKeywordsDialog open onClose={() => setKwOpen(false)} photos={selected} pool={keywordPool} busy={busy} onSave={(edit) => void savePhotoKw(selected, edit)} />
      )}

      {linkTarget && (
        <LinkProductDialog open albumId={linkTarget.id} albumName={nameOf(linkTarget)} brandId={linkTarget.brand_id} parentCodes={linkTarget.parent_sku_codes ?? []} skuCodes={linkTarget.sku_codes ?? []}
          onClose={() => setLinkTarget(null)}
          onSaved={(r) => {
            const id = linkTarget.id;
            setAlbums((as) => as && as.map((a) => (a.id === id ? { ...a, ...r } : a)));
            pushToast("success", r.parent_sku_codes.length ? t(`เชื่อมกับ ${r.parent_sku_codes.join(", ")} แล้ว — รูปโชว์ที่หน้าสินค้าในส่วน "รูป SAMPLE"`, "Linked") : t("เลิกเชื่อมสินค้าแล้ว", "Unlinked"));
            void reload(albumId);
            // สเปก §11 ข้อ 5: ชื่อที่ระบบตั้ง (Product 027) → เสนอชื่อตามสินค้า "CTL110-1" (ถามก่อน · ย้อนได้) · อัลบั้มของวัน/ชื่อที่ตั้งเองไม่ถาม
            const code = r.parent_sku_codes[0];
            if (code && !isDayAlbum(linkTarget) && isAutoAlbumName(linkTarget.name)) void offerProductName(linkTarget, code);
          }} />
      )}

      <DropAlbumDialog files={dropFiles} inside={dropHost ? nameOf(dropHost) : ""} defaultName={dropName} mode={dropMode} onMode={setDropMode}
        insideId={dropHost?.id ?? null} brandName={brandOf(dropHost?.brand_id)?.name ?? null}
        existing={dropFiles && dropHost ? (albums ?? []).filter((a) => a.id !== dropHost.id && (a.brand_id ?? null) === (dropHost.brand_id ?? null)) : []}
        defaultParentCode={dropHost?.parent_sku_codes?.[0] || lastParent || null} defaultSplit="album"
        onCancel={() => { setDropFiles(null); setDropHost(null); }} onConfirm={(plan) => void confirmDrop(plan)} />

      {/* ดูรูปใหญ่ (ของกลาง ImageLightbox · รอบ 2 2026-12-09): มือถือรูปเลื่อนตามนิ้ว · PC แผงข้างรายละเอียด · ปุ่ม เลือก / ส่งรูปนี้ / ไฟล์ต้นฉบับ */}
      <ImageLightbox index={viewAt} onClose={() => setViewAt(-1)} onIndex={setViewAt} thumbnails swipe="follow"
        images={list.map((p) => ({ url: sampleImgUrl(p.r2_key, undefined, p.rev), thumbUrl: sampleImgUrl(p.r2_key, 240, p.rev), label: p.file_name }))}
        side={(i) => { const p = list[i]; return p ? photoSide(p) : null; }}
        footer={(i) => {
          const p = list[i];
          if (!p) return null;
          const on = sel.has(p.id);
          const pill = "inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-4 text-[13px] sm:h-9";
          return (<>
            <button type="button" onClick={() => toggle(p.id)} className={`${pill} ${on ? "bg-violet-600 text-white hover:bg-violet-700" : "bg-white/15 text-white hover:bg-white/30"}`}>
              <Icon value="i:circle-check" />{on ? t(`เลือกแล้ว (${sel.size})`, `Selected (${sel.size})`) : t("เลือก", "Select")}
            </button>
            {!trashView && canEdit && !p.original_url && (
              <button type="button" onClick={() => { setViewAt(-1); setEditing(p); }} className={`${pill} bg-white/15 text-white hover:bg-white/30`}><Icon value="i:pencil" />{t("แต่งรูป", "Edit")}</button>
            )}
            {!trashView && (canMove || canEdit) && (
              <button type="button" onClick={() => sendOne(p.id)} className={`${pill} bg-violet-600 text-white hover:bg-violet-700`}><Icon value="i:send" />{t("ส่งรูปนี้", "Send this")}</button>
            )}
            <button type="button" onClick={() => void downloadOriginal(p)} disabled={savingOrig} title={t(`โหลดไฟล์ ${p.file_name} ตามที่เก็บไว้ (ไม่แปลงไฟล์)`, `Download ${p.file_name} as stored`)}
              className={`${pill} bg-white/15 text-white hover:bg-white/30 disabled:opacity-50`}>
              <Icon value="i:download" />{savingOrig ? t("กำลังโหลด…", "Downloading…") : t("ต้นฉบับ", "Original")}
            </button>
          </>);
        }} />

      {/* แต่งรูป (ของกลาง ImageEditor · 2026-12-16 · เดิม ImageEditModal): ครอปตามสัดส่วน · ซูมเกินขอบเติมสีพื้น · ลากขยับ/จัดกลาง · ยางลบ → แทนที่ไฟล์ เก็บต้นฉบับ */}
      {editing && (
        <ImageEditor open src={sampleImgUrl(editing.r2_key, undefined, editing.rev)} fileName={editing.file_name} zIndex={10000}
          onClose={() => setEditing(null)} onSave={(r) => saveEdited(editing, r)} />
      )}
      {editMany && editMany.length > 1 && (
        <ImageEditor open src={sampleImgUrl(editMany[0].r2_key, undefined, editMany[0].rev)} zIndex={10000}
          items={editMany.map((p) => ({ id: p.id, src: sampleImgUrl(p.r2_key, undefined, p.rev), fileName: p.file_name, thumb: sampleImgUrl(p.r2_key, 160, p.rev) }))}
          onClose={() => setEditMany(null)}
          onSaveItem={(it, r) => { const p = editMany.find((x) => x.id === it.id); if (!p) throw new Error("photo"); return saveEditedMany(p, r); }} />
      )}

      {/* ส่งรูป ปุ่มเดียว → ตัวเลือกเดิมของปลายทาง */}
      <SampleSendDialog open={sendOpen && selected.length > 0} onClose={() => setSendOpen(false)} photos={selected}
        canDesign={canMove} canAlbum={!!album && canEdit}
        canSave={canEdit} guessCustomer={guessCustomer} saveDefault={saveCf === "1"} onSaveDefault={(on) => setSaveCf(on ? "1" : "0")}
        onPick={(d, save) => {
          setSendOpen(false);
          const ids = selected.map((p) => p.id);
          if (save) void saveCustomer(ids, save);
          if (d === "design") setPicking(true); else if (d === "album") setChooser("photos");
        }} />

      {/* 🔗 ใส่ SKU แบบ Mass: แผงสินค้า + ติ๊ก SKU ลูก */}
      {massMode && !organize && (() => {
        const pool = album ? children : bItemsAll.flatMap((i) => (i.kind === "album" ? [i.album] : []));
        return <MassLinkPanel brandId={album ? album.brand_id : tab === ALL || tab === NONE ? null : tab} selectedCount={selAlbums.size}
          linked={pool.filter((a) => (a.parent_sku_codes ?? []).length).length} total={pool.length}
          onlyUnlinked={massOnly} onOnlyUnlinked={setMassOnly} onClose={() => setMode("normal")}
          onPick={(item) => { if (!selAlbums.size) { pushToast("info", t("เลือกอัลบั้มก่อน แล้วค่อยกดสินค้า", "Select albums first")); return; } void massLink([...selAlbums], item.code); }} />;
      })()}
      <SkuChipsDialog open={!!chipFor} albumName={chipFor ? nameOf(chipFor) : ""} parentCode={chipFor?.parent_sku_codes?.[0] ?? null} skuCodes={chipFor?.sku_codes ?? []}
        onClose={() => setChipFor(null)}
        onSave={async (skus) => { if (!chipFor?.parent_sku_codes?.[0]) return; const id = chipFor.id; const r = await linkAlbumProduct(id, chipFor.parent_sku_codes, skus); setAlbums((as) => as && as.map((a) => (a.id === id ? { ...a, ...r } : a))); pushToast("success", t("บันทึก SKU ลูกแล้ว", "Child SKUs saved")); }} />

      {albumNames && <SampleAlbumNamesDialog target={albumNames} brandName={brandOf(albumNames.brandId)?.name ?? null} canEdit={canEdit} onClose={() => setAlbumNames(null)} />}
      {sheetMatch && <SampleSheetMatchDialog target={sheetMatch} brandName={brandOf(sheetMatch.brandId)?.name ?? null} canEdit={canEdit} onClose={() => setSheetMatch(null)} />}
      {skuMatch && <SampleSkuMatchDialog target={skuMatch} brandName={brandOf(skuMatch.brandId)?.name ?? null} canEdit={canEdit} onClose={() => setSkuMatch(null)} />}
      {custLink && <CustomerLinkDialog target={custLink} onClose={() => setCustLink(null)} albums={albums ?? []} brandName={(id) => brandOf(id)?.name ?? null} nameOf={(a) => nameOf(a)} canEdit={canEdit} />}

      <AlbumDropDialog src={albumDrop?.src ?? null} dst={albumDrop?.dst ?? null} nameOf={(a) => nameOf(a)} onClose={() => setAlbumDrop(null)}
        onMerge={() => { const x = albumDrop; setAlbumDrop(null); if (x) mergeAlbums(x.src, x.dst); }}
        onNest={() => { const x = albumDrop; setAlbumDrop(null); if (x) moveAlbum(x.src.id, x.dst); }} />

      <DesignSheetPickerModal open={picking} onClose={() => setPicking(false)} onConfirm={doMove}
        initialBrand={albumBrand?.name ?? null}
        createNew={canMove && selected.length ? {   // ＋ สร้างใบงานใหม่จากรูปที่เลือก (เจ้าของขอ 2026-11-16) · ชื่อตั้งต้น = ชื่ออัลบั้ม · แบรนด์ = แบรนด์อัลบั้ม
          assetIds: selected.map((p) => p.id), imageUrls: selected.map((p) => imgUrl(p.r2_key, 240)), brandId: albumBrand?.id ?? null,
          name: album ? (isDayAlbum(album) && !album.display_name?.trim() ? album.name : albumCardLabel(album)) : null,
          imagesLabel: t(`รูปจาก SAMPLE Images ${selected.length} รูป — แนบให้ตอนกดบันทึก (รูปแรก = ปก)`, `${selected.length} SAMPLE image(s) — attached when you save (first = cover)`),
          onCreated: async () => { setSel(new Set()); await reload(); },
        } : null}
        title={t(`ส่ง ${selected.length} รูปไปใบงานไหน?`, `Send ${selected.length} image(s) to which sheet?`)}
        confirmText={t(`ส่ง ${selected.length} รูป`, `Send ${selected.length}`)}
        head={(
          <div className="flex gap-1 overflow-x-auto pb-1">
            {selected.slice(0, 12).map((p) => <img key={p.id} src={imgUrl(p.r2_key, 120)} alt="" className="h-11 w-11 shrink-0 rounded-md border border-slate-200 object-cover" />)}
            {selected.length > 12 && <span className="self-center px-1 text-[12px] text-slate-400">+{selected.length - 12}</span>}
          </div>
        )} />

      <ConfirmDialog open={askDelete} onClose={() => setAskDelete(false)} onConfirm={() => void doDelete()} variant="danger" loading={busy}
        title={t(`ลบ ${selected.length} รูป?`, `Delete ${selected.length} image(s)?`)}
        message={(selected.some((p) => (p.in_albums?.length ?? 0) > 1) ? t("รูปที่อยู่หลายอัลบั้ม จะเอาออกจากอัลบั้มนี้อย่างเดียว (อัลบั้มอื่นยังเห็น) · ", "Images in several albums are only removed from this album · ") : "") + t("รูปจะไปอยู่ถังขยะของอัลบั้มนี้ เอากลับได้ภายหลัง · รูปที่อยู่ในใบงานหรือใช้อยู่ที่อื่น ระบบจะไม่ยอมลบ", "Images go to this album's trash and can be restored · images used in sheets or elsewhere can't be deleted")}
        confirmText={t("ลบไปถังขยะ", "Move to trash")} />
    </div>
  );
}
