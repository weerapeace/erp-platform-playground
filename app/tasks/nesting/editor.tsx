"use client";

/**
 * หน้าจัดเรียงงานพิมพ์ (1 งาน) — ERP เก็บงาน (/api/nesting-jobs) · ตัวช่วยในเครื่องคำนวณ (lib/nesting-helper)
 *
 * ขั้นตอน: เลือกลายจากคลัง Artwork (ได้ขนาด) → ลากไฟล์ PNG ตัวจริงใส่ทีละลาย → จัดเรียง (ตัวช่วยคิด)
 *        → ลากแก้ตำแหน่งได้ (ตรวจชน/เลยขอบทุกครั้ง) → ดาวน์โหลด PDF/EPS → บันทึกงานลง ERP
 * ย้ายหน้าจอมาจากหน้าเว็บของตัวช่วย (tools/nesting-app/web/static/app.js) ให้ใช้ของกลาง ERP
 */
import { shortcutKey } from "@/lib/shortcut-key";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useT, useLang } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { StandaloneShell } from "@/components/standalone-shell";
import { AssetPicker } from "@/components/asset-picker";
import { SaveBar } from "@/components/save-bar";
import { CopyButton } from "@/components/copy-button";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { usePushToast } from "@/components/toast";
import { ErrorState, LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { HELPER_CLOUD_VERSION, HELPER_FILL_LEVEL_VERSION, HELPER_RESTORE_VERSION, HELPER_ROWS_VERSION, HELPER_SPLIT_VERSION, helperApi, helperDownload, helperLink, versionAtLeast, type SplitResult } from "@/lib/nesting-helper";
import type { AssetDetail, AssetRow, AssetSize } from "@/app/api/assets/shared";
import {
  ROTATE_LOCK_ANGLES, addAssetSize, autoPrintFromDrive, confirmPrintUpload, createNestingJob, getAssetPrints, getAssetSplits, getNestingJob, listPrintTypes,
  openPrintUpload, printDownloadUrl, saveAssetSplit, toMm, updateNestingJob, type CloudPrint,
  type JobDraft, type NestingItem, type NestingJobRow, type NestingLayout, type NestingResult, type NestingStatus, type PrintType, type PublishResult, type SplitParams,
} from "./data";
import { HelperChip, HelperSetupCard, useHelperStatus } from "./helper-status";
import { ItemsPanel, type AssetPreview, type MissWhy } from "./items-panel";
import { DrivePrintPicker, type PrintFile } from "@/components/asset-library/print-file-slot";
import { STATUS_STYLE } from "./list-view";
import { SETTINGS_DEFAULTS, fmt, fmtLen, fmtYards, materialLengthMm, natural, newKey, readSettings, rebalanceFill, sizeOf, yardPrice, yardsOf, type FileInfo, type Settings, type Unit } from "./nest-utils";
import { SettingsPanel, sheetFromPrintType } from "./settings-panel";
import { SheetView, rotated90, type HelperPart, type Placed } from "./sheet-view";
import { PublishModal } from "./publish-modal";
import { SplitModal } from "./split-modal";
import { JobSummary } from "./job-summary";
import { ArtworkBar } from "./artwork-bar";
import {
  attachCard, cardFileName, cardTitle, createArtworkCard, findCardsByPrint, getCard, loadTarget, realSize, renameByCard, rowsWithoutCard,
  saveTarget, targetReady, type ArtworkTarget,
} from "./artwork-card";
import { helperFileUrl } from "@/lib/nesting-helper";
import { Icon } from "@/components/icon";

// การ์ดในคลังไฟล์ (ของกลาง) — โหลดเมื่อกดดูเท่านั้น (คลังไฟล์ตัวใหญ่ ไม่ให้หน้าจัดเรียงช้า)
const AssetDetailPopup = dynamic(() => import("@/components/asset-library").then((m) => m.AssetDetailPopup), { ssr: false });

type Summary = {
  used_length_mm: number; utilization: number; saving: number | null; placed: number; total: number;
  fill_mode: boolean; filled: number; per_part: { exact: number; filled: number }[];
  sheets: { width_mm: number; height_mm: number; used_length_mm: number; pieces: number; utilization: number; header: [string, string] }[];
};
type CheckResult = { close: { sheet: number; a: number; b: number; gap_mm: number }[]; outside: { sheet: number; index: number }[]; summary: Summary };
type HelperJob = {
  id: string; status: "running" | "done" | "error"; message: string; layout_version: number; warnings: string[];
  progress: { seconds: number; time_limit_s: number; generations: number; evaluations: number; best_length_mm: number | null; filled: number; stop_reason: string; stage: string };
  settings: { sheet_width_mm: number; sheet_height_mm: number | null; margin_mm: number; spacing_mm: number; cut_contour: boolean; header: boolean };
  parts?: HelperPart[]; sheets?: Placed[][]; summary?: Summary;
};
type Run = {
  hid: string; job: HelperJob | null; base: Placed[][] | null; edit: Placed[][] | null; summary: Summary | null;
  check: CheckResult | null; version: number; running: boolean; keys: string[]; snap: string; error: string | null;
  restored?: boolean;   // ผลนี้วาดกลับจากที่บันทึกไว้ (ไม่ได้จัดเรียงใหม่)
};

const BG = [["#ffffff", "พื้นขาว", "White background"], ["#1b1b1b", "พื้นดำ", "Black background"], ["#d32f2f", "พื้นแดง", "Red background"], ["#2e7d32", "พื้นเขียว", "Green background"]] as const;

function makeDraft(name: string, status: NestingStatus, printTypeId: string | null, settings: Settings, items: NestingItem[], result: NestingResult | null, layout: NestingLayout | null = null): JobDraft {
  return { name: name.trim(), status, print_type_id: printTypeId, settings: settings as unknown as Record<string, unknown>, items, result, layout };
}

/** ตำแหน่งบนจอ → รูปแบบที่เก็บ (ปัด 0.01 mm) */
const toSaved = (sheets: Placed[][]): Placed[][] =>
  sheets.map((s) => s.map((p) => ({ inst: p.inst, tid: p.tid, rot: round2(p.rot), x: round2(p.x), y: round2(p.y) })));
/** ตำแหน่งเท่าเดิม (คลาดได้ไม่เกิน 0.02 mm — กันงานขึ้น "ยังไม่บันทึก" ทั้งที่ไม่ได้ขยับ หลังวาดกลับ) */
const sameSheets = (a: Placed[][], b: Placed[][]) =>
  a.length === b.length && a.every((s, i) => s.length === b[i].length && s.every((p, j) => {
    const q = b[i][j];
    return p.inst === q.inst && p.tid === q.tid && Math.abs(p.rot - q.rot) < 0.02 && Math.abs(p.x - q.x) < 0.02 && Math.abs(p.y - q.y) < 0.02;
  }));

/** สิ่งที่มีผลกับผลจัดเรียง (เปลี่ยนแล้วผลบนจอ "เก่า") — ไม่รวมข้อความหัวงาน/หน่วยที่แสดง */
function nestSnapshot(settings: Settings, items: NestingItem[]): string {
  const { header_text: _h, unit: _u, yard_round: _y, ...rest } = settings;
  return JSON.stringify({ rest, items: items.map((i) => [i.file?.sha, i.title, i.size, i.qty, i.fill_pct, i.lock ?? null, !!i.rows, i.fill_max ?? null]) });
}

const stem = (name: string) => name.replace(/\.[^.]+$/, "");
const round2 = (n: number) => Math.round(n * 100) / 100;

/** ขนาดลายในงาน → ไซส์ของลายในคลัง (ตรงกับที่เลือกจาก dropdown ได้ป้ายชื่อเดิม) · ไม่ตรง = สร้างจากขนาดจริง (cm) */
function assetSizeOf(it: NestingItem, sizes: AssetSize[]): AssetSize | null {
  const v = it.size.value;
  if ((it.size.mode !== "width" && it.size.mode !== "height") || !v) return null;
  const hit = sizes.find((z) => z.unit !== "px" && Math.abs(toMm((it.size.mode === "width" ? z.w : z.h) ?? -1, z.unit) - v) < 0.05);
  if (hit) return hit;
  return it.size.mode === "width" ? { label: "", w: round2(v / 10), h: null, unit: "cm" } : { label: "", w: null, h: round2(v / 10), unit: "cm" };
}

type Pub = { asset_id: string | null; drive_folder_url: string | null; published_at: string | null };

const DEFAULT_SPLIT: SplitParams = { gap_mm: 3, joins: [] };
/** ขนาดที่จะพิมพ์ ÷ ขนาดจริงของภาพ (ชิ้นที่แยกได้ = ขนาดเท่าเดิมในภาพ) */
const scaleOf = (it: NestingItem, info: FileInfo) => { const sz = sizeOf(it, info); return sz ? sz.w / natural(info).w : 1; };
/** การ์ดชิ้นที่แยกมาจากภาพเดียวกัน (ภาพต้นฉบับ + ชื่องานเดิม) */
const sameSplit = (a: NestingItem, b: NestingItem) =>
  !!a.piece && !!b.piece && a.piece.source.sha === b.piece.source.sha && a.piece.parent.title === b.piece.parent.title;

export function NestingEditor({ id }: { id: string }) {
  const t = useT();
  const { lang } = useLang();
  const { can, user } = useAuth();
  const toast = usePushToast();
  const { status: helper, recheck } = useHelperStatus();
  const ready = helper.state === "ready";
  const canRun = can("nesting.run");
  const canSplit = helper.state === "ready" && versionAtLeast(helper.version, HELPER_SPLIT_VERSION);   // ล็อกลาย + แยกชิ้น (ตัวช่วย v1.3.0+)
  const cloudVer = helper.state === "ready" && versionAtLeast(helper.version, HELPER_CLOUD_VERSION);   // ไฟล์พิมพ์ในคลังกลาง (v1.5.0+)

  // ---------------------------------------------------------------- งาน (เก็บใน ERP)
  const [jobId, setJobId] = useState<string | null>(id === "new" ? null : id);
  const [loading, setLoading] = useState(id !== "new");
  const [loadError, setLoadError] = useState<string>();
  const [name, setName] = useState("");
  const [status, setStatus] = useState<NestingStatus>("draft");
  const [printTypeId, setPrintTypeId] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(SETTINGS_DEFAULTS);
  const [items, setItems] = useState<NestingItem[]>([]);
  const [result, setResult] = useState<NestingResult | null>(null);
  const [layout, setLayout] = useState<NestingLayout | null>(null);   // ตำแหน่งชิ้นงานที่จะบันทึกพร้อมงาน
  const [savedSnap, setSavedSnap] = useState(() => JSON.stringify(makeDraft("", "draft", null, SETTINGS_DEFAULTS, [], null)));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [printTypes, setPrintTypes] = useState<PrintType[]>([]);
  const [pub, setPub] = useState<Pub>({ asset_id: null, drive_folder_url: null, published_at: null });   // ส่งเข้าคลังแล้ว (ไม่นับเป็นการแก้งาน)
  const [publishOpen, setPublishOpen] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [itemsBig, setItemsBig] = useState(false);   // หน้าต่างใหญ่จัดการลาย (ตารางแถวละลาย)
  const nameRef = useRef<HTMLInputElement>(null);

  const draft = useMemo(() => makeDraft(name, status, printTypeId, settings, items, result, layout), [name, status, printTypeId, settings, items, result, layout]);
  const dirty = JSON.stringify(draft) !== savedSnap;

  const applyJob = useCallback((job: NestingJobRow) => {
    const s = readSettings(job.settings);
    let its = job.items;
    if (!s.fill_auto) {   // งานเก่า (ก่อนมีระบบแบ่งที่เหลือ): % ที่ใส่ไว้ = พิมพ์เอง คงไว้ทั้งหมด
      its = its.map((i) => ({ ...i, fill_pin: (i.fill_pct || 0) > 0 }));
      s.fill_auto = true;
    }
    const lay = job.layout ?? null;
    setName(job.name); setStatus(job.status); setPrintTypeId(job.print_type_id); setSettings(s); setItems(its); setResult(job.result); setLayout(lay);
    setSavedSnap(JSON.stringify(makeDraft(job.name, job.status, job.print_type_id, s, its, job.result, lay)));
    setPub({ asset_id: job.asset_id, drive_folder_url: job.drive_folder_url, published_at: job.published_at });
  }, []);

  useEffect(() => { listPrintTypes().then(setPrintTypes).catch(() => setPrintTypes([])); }, []);
  // โหมดเติม: ลายที่ไม่ได้พิมพ์ % เอง แบ่งที่เหลือให้เองทันที (เพิ่ม/ลบ/แยกลาย ก็แบ่งใหม่ให้)
  useEffect(() => { if (settings.fill) setItems((list) => rebalanceFill(list)); }, [items, settings.fill]);
  const load = useCallback(async () => {
    if (id === "new") return;
    setLoading(true); setLoadError(undefined);
    try { applyJob(await getNestingJob(id)); } catch (e) { setLoadError((e as Error).message); } finally { setLoading(false); }
  }, [id, applyJob]);
  useEffect(() => { void load(); }, [load]);

  // ---------------------------------------------------------------- รูปลายจากคลัง + ไฟล์จริงในตัวช่วย
  const [previews, setPreviews] = useState<Record<string, AssetPreview>>({});
  const [infos, setInfos] = useState<Record<string, FileInfo>>({});
  const [missing, setMissing] = useState<Record<string, string>>({});
  const askedAssets = useRef(new Set<string>());
  const askedFiles = useRef(new Set<string>());
  const [busy, setBusy] = useState<string | null>(null);   // ข้อความตอนรอ (อัปไฟล์ / ทำ PDF)
  // ไฟล์พิมพ์ในคลังกลาง (R2): สถานะต่อไฟล์ + ไฟล์ที่จำไว้กับลายในคลัง
  const [cloud, setCloud] = useState<Record<string, "saving" | "saved" | "fetching" | "error">>({});
  const [prints, setPrints] = useState<Record<string, CloudPrint>>({});
  const recovering = useRef(new Map<string, Promise<FileInfo | null>>());
  // ไฟล์ไม่อยู่ในเครื่องเพราะอะไร (ข้อความบนการ์ดลาย): old = มีในคลังแต่ตัวช่วยเก่า · none = ยังไม่มีในคลัง · fail = โหลดจากคลังไม่สำเร็จ
  const [missWhy, setMissWhy] = useState<Record<string, MissWhy>>({});
  const replaced = useRef(new Set<string>());   // ใช้ไฟล์พิมพ์ของลายในคลังแทนไปแล้ว (กันทำซ้ำต่อชิ้น)
  const [drivePick, setDrivePick] = useState<NestingItem | null>(null);

  // ---------------------------------------------------------------- การ์ดในคลัง Artwork ของไฟล์ที่ลากมา (artwork-card.ts)
  const canCard = can("assets.upload");
  const [artTarget, setArtTarget] = useState<ArtworkTarget>(() => loadTarget());
  const changeTarget = (v: ArtworkTarget) => { setArtTarget(v); saveTarget(v); };
  const [cardBusy, setCardBusy] = useState<Record<string, "saving" | "error">>({});   // ตาม sha
  const [manageId, setManageId] = useState<string | null>(null);   // การ์ดที่เปิดหน้ารายละเอียดคลังอยู่
  const rememberCard = (a: AssetRow) => {
    askedAssets.current.add(a.id);
    setPreviews((p) => ({ ...p, [a.id]: { url: a.url, sizes: a.sizes ?? [] } }));
  };
  const clearCardBusy = (sha: string) => setCardBusy((m) => { const x = { ...m }; delete x[sha]; return x; });
  /**
   * ไฟล์พิมพ์นี้ → การ์ดในคลัง: เคยเข้าคลังแล้ว (ตามเนื้อไฟล์) = การ์ดเดิม · ยังไม่มี = สร้างใหม่ (ต้องเลือกแบรนด์+ชนิดก่อน)
   * คืน id การ์ด หรือ null (ไม่มีสิทธิ์ / ยังไม่เลือกแบรนด์ / พลาด — แถวยังใช้งานได้ปกติ กด "เก็บเข้าคลัง" ทีหลังได้)
   */
  const ensureCard = async (sha: string, title: string, preview: () => Promise<File>, info: FileInfo | undefined, quiet = false): Promise<string | null> => {
    if (!canCard || !canRun) return null;
    setCardBusy((m) => ({ ...m, [sha]: "saving" }));
    try {
      let card = (await findCardsByPrint([sha]))[sha];
      if (!card) {
        if (!targetReady(artTarget)) {
          if (!quiet) toast("warning", t("เลือกแบรนด์และชนิด Artwork ที่แถบ “เก็บเข้าคลัง Artwork เป็น” ก่อน แล้วกด “เก็บเข้าคลัง” ที่แถว",
            "Choose a brand and artwork type in the “Save to Artwork as” bar, then press “Save to library” on the row"));
          clearCardBusy(sha);
          return null;
        }
        card = await createArtworkCard(await preview(), { title, target: artTarget, size: realSize(info, t("ขนาดจริง", "Actual size")), actor: user?.email ?? null });
      }
      const id = card.id;
      rememberCard(card);
      setItems((list) => attachCard(list, sha, id));
      clearCardBusy(sha);
      return id;
    } catch (e) {
      setCardBusy((m) => ({ ...m, [sha]: "error" }));
      toast("warning", t(`เก็บ ${title} เข้าคลัง Artwork ไม่สำเร็จ — ยังใช้ในงานนี้ได้ (${(e as Error).message})`, `Couldn't save ${title} to the Artwork library — it still works in this job (${(e as Error).message})`));
      return null;
    }
  };
  /** รูปตัวอย่างจากตัวช่วยในเครื่อง (แถวที่ลากไว้ก่อนมีระบบนี้ — ไม่มีไฟล์ในเบราว์เซอร์แล้ว) */
  const helperPreview = (sha: string, name: string) => async (): Promise<File> => {
    const r = await fetch(helperFileUrl(sha, "view"));
    if (!r.ok) throw new Error(t("อ่านรูปจากตัวช่วยในเครื่องไม่ได้", "Couldn't read the image from the helper"));
    return new File([await r.blob()], `${stem(name)}.png`, { type: "image/png" });
  };
  /** ปุ่ม "เก็บเข้าคลัง" (แถวเดียว = key · ทั้งหมด = null) */
  const keepToLibrary = async (key: string | null) => {
    if (needHelper()) return;
    const groups = rowsWithoutCard(items).filter((g) => !key || g.keys.includes(key))
      .filter((g) => infos[g.sha] && !infos[g.sha].error && !missing[g.sha]);
    if (!groups.length) { toast("warning", t("ไม่มีแถวที่เก็บได้ — ไฟล์ต้องอยู่ในเครื่องนี้", "Nothing to save — the file must be on this computer")); return; }
    let ok = 0;
    for (const g of groups) {
      const id = await ensureCard(g.sha, cardTitle(g.first), helperPreview(g.sha, cardFileName(g.first)), infos[g.sha], ok > 0);
      if (!id) { if (!targetReady(artTarget)) break; continue; }
      ok++;
      void saveToCloud(g.sha, cardFileName(g.first), id);   // ผูกไฟล์พิมพ์กับการ์ด (มีในคลังแล้วไม่ส่งซ้ำ)
    }
    if (ok) toast("success", t(`เก็บเข้าคลัง Artwork แล้ว ${ok} ลาย`, `Saved ${ok} artwork(s) to the library`));
  };
  /** หลังแก้ในหน้ารายละเอียดคลัง → ชื่อ/รูป/ไซส์ในแถวตามการ์ด · การ์ดถูกลบ = แถวเลิกผูก */
  const syncCard = async (assetId: string) => {
    try {
      const a = await getCard(assetId);
      if (a.status === "trashed") { setItems((list) => list.map((x) => (x.asset_id === assetId ? { ...x, asset_id: null } : x))); return; }
      rememberCard(a);
      setItems((list) => renameByCard(list, assetId, a.title));
    } catch { /* อ่านไม่ได้ = คงค่าเดิม */ }
  };

  useEffect(() => {
    for (const it of items) {
      const aid = it.asset_id;
      if (!aid || askedAssets.current.has(aid)) continue;
      askedAssets.current.add(aid);
      apiFetch(`/api/assets/${aid}`).then((r) => r.json()).then((j: { data?: AssetDetail | null }) => {
        if (j.data) setPreviews((p) => ({ ...p, [aid]: { url: j.data!.url, sizes: j.data!.sizes ?? [] } }));
      }).catch(() => { /* ไม่มีสิทธิ์คลัง = ไม่มีรูปตัวอย่าง ไม่เป็นไร */ });
    }
  }, [items]);

  useEffect(() => {
    if (!ready) return;
    for (const it of items) {
      const sha = it.file?.sha;
      if (!sha || askedFiles.current.has(sha)) continue;
      askedFiles.current.add(sha);
      helperApi<FileInfo & { missing?: boolean }>(`/api/files/${sha}`, lang)
        .then(async (info) => {
          if (!info.missing) { setInfos((m) => ({ ...m, [sha]: { ...info, sha } })); return; }
          // ไฟล์อยู่อีกเครื่อง → โหลดจากคลังกลาง (ถ้าเคยบันทึกไว้)
          const got = await recoverFile(it).catch(() => null);
          if (got) return;
          // ลายในคลังมีไฟล์พิมพ์อื่น (อัปที่การ์ดลาย / คัดลอกจาก Drive) → ใช้ไฟล์นั้นแทน
          const src = (it.piece ? it.piece.source : it.file)!;
          const p = it.asset_id ? (await getAssetPrints([it.asset_id]).catch(() => ({} as Record<string, CloudPrint>)))[it.asset_id] : undefined;
          if (p && p.sha !== src.sha && cloudVer) { applyAssetPrint(it, p); return; }
          const inLib = !!p || (!cloudVer && (await printDownloadUrl(src.sha).catch(() => null))?.exists === true);
          setMissWhy((m) => ({ ...m, [sha]: !inLib ? "none" : cloudVer ? "fail" : "old" }));
          setMissing((m) => ({ ...m, [sha]: info.error ?? "missing" }));
        })
        .catch((e) => setMissing((m) => ({ ...m, [sha]: (e as Error).message })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, ready, lang, cloudVer]);

  const [splits, setSplits] = useState<Record<string, SplitParams>>({});
  const askedSplits = useRef(new Set<string>());
  useEffect(() => {
    const ids = [...new Set(items.map((i) => i.asset_id).filter((x): x is string => !!x && !askedSplits.current.has(x)))];
    if (!ids.length) return;
    for (const x of ids) askedSplits.current.add(x);
    getAssetSplits(ids).then((m) => setSplits((cur) => ({ ...cur, ...m }))).catch(() => { /* อ่านไม่ได้ = ไม่แยกอัตโนมัติ */ });
  }, [items]);

  const uploadToHelper = async (files: File[]): Promise<FileInfo[]> => {
    const fd = new FormData();
    for (const f of files) fd.append("files", f, f.name);
    const r = await helperApi<{ files: FileInfo[] }>("/api/files", lang, { method: "POST", body: fd });
    const ok = r.files.filter((f) => f.sha && !f.error);
    for (const f of r.files) if (f.error) toast("error", `${f.name ?? ""}: ${f.error}`);
    setInfos((m) => ({ ...m, ...Object.fromEntries(ok.map((f) => [f.sha, f])) }));
    setMissing((m) => { const n = { ...m }; for (const f of ok) delete n[f.sha]; return n; });
    for (const f of ok) askedFiles.current.add(f.sha);
    return ok;
  };

  const withBusy = async (text: string, fn: () => Promise<void>) => {
    setBusy(text);
    try { await fn(); } catch (e) { toast("error", (e as Error).message); } finally { setBusy(null); }
  };

  const needHelper = () => {
    if (ready) return false;
    toast("error", t("ยังติดต่อตัวช่วยในเครื่องนี้ไม่ได้ — ดูวิธีติดตั้งด้านบน", "The helper on this computer is not reachable — see the setup steps above"));
    return true;
  };

  // ---------------------------------------------------------------- ไฟล์พิมพ์ในคลังกลาง (R2) — ตัวช่วยส่ง/ดึงตรง ไม่ผ่านเซิร์ฟเวอร์ ERP
  /** ไฟล์พิมพ์ → คลังกลาง + จำไว้กับลายในคลัง (เบื้องหลัง · พลาดก็ยังใช้ในเครื่องนี้ได้) */
  const saveToCloud = async (sha: string, name: string, assetId: string | null) => {
    if (!cloudVer || !canRun) return;
    setCloud((m) => ({ ...m, [sha]: "saving" }));
    try {
      const up = await openPrintUpload(sha);
      if (!up.exists && up.put_url) await helperApi(`/api/files/${sha}/cloud-upload`, lang, { method: "POST", body: { url: up.put_url } });
      await confirmPrintUpload(sha, name, assetId);
      if (assetId) setPrints((m) => ({ ...m, [assetId]: { sha, name, size: null } }));
      setCloud((m) => ({ ...m, [sha]: "saved" }));
    } catch (e) {
      setCloud((m) => ({ ...m, [sha]: "error" }));
      toast("warning", t(`บันทึกไฟล์ ${name} เข้าคลังไม่สำเร็จ — ยังใช้ในเครื่องนี้ได้ (${(e as Error).message})`, `Couldn't save ${name} to the library — it still works on this computer (${(e as Error).message})`));
    }
  };
  /** โหลดไฟล์จากคลังกลางมาไว้ในตัวช่วยเครื่องนี้ (ไม่มีในคลัง = null) */
  const fetchFromCloud = async (sha: string, name: string): Promise<FileInfo | null> => {
    if (!cloudVer) return null;
    const d = await printDownloadUrl(sha);
    if (!d.exists || !d.get_url) return null;
    setCloud((m) => ({ ...m, [sha]: "fetching" }));
    try {
      const info = await helperApi<FileInfo>("/api/files/cloud-fetch", lang, { method: "POST", body: { sha, name, url: d.get_url } });
      askedFiles.current.add(sha);
      setInfos((m) => ({ ...m, [sha]: { ...info, sha } }));
      setMissing((m) => { const x = { ...m }; delete x[sha]; return x; });
      setCloud((m) => ({ ...m, [sha]: "saved" }));
      return info;
    } catch (e) {
      setCloud((m) => ({ ...m, [sha]: "error" }));
      throw e;
    }
  };
  /** การ์ดที่ไฟล์ไม่อยู่ในเครื่อง → ดึงจากคลัง · ชิ้นที่แยก = ดึงต้นฉบับแล้วแยกใหม่ตามค่าเดิม (ภาพเดิม+ค่าเดิม = ชิ้นเดิมทุกครั้ง) */
  const recoverFile = (it: NestingItem): Promise<FileInfo | null> => {
    const src = it.piece ? it.piece.source : it.file;
    if (!src) return Promise.resolve(null);
    const run = recovering.current.get(src.sha) ?? (async () => {
      const info = await fetchFromCloud(src.sha, src.name);
      if (!info || !it.piece) return info;
      const res = await helperApi<SplitResult>(`/api/files/${src.sha}/split`, lang, {
        method: "POST", body: { gap_mm: it.piece.gap_mm, joins: it.piece.joins, apply: true, name: src.name },
      });
      const pcs = res.pieces ?? [];
      for (const pc of pcs) askedFiles.current.add(pc.sha);
      setInfos((m) => ({ ...m, ...Object.fromEntries(pcs.map((pc) => [pc.sha, pc as unknown as FileInfo])) }));
      setMissing((m) => { const x = { ...m }; for (const pc of pcs) delete x[pc.sha]; return x; });
      return info;
    })();
    recovering.current.set(src.sha, run);
    return run.then((info) => {
      if (!info || !it.piece) return info;
      return it.file && infos[it.file.sha] ? infos[it.file.sha] : info;
    });
  };

  /** ผลแยกชิ้นจากตัวช่วย → การ์ดชิ้นละใบ (ขนาดเท่าเดิมในภาพ · จำนวน/ล็อกตามการ์ดเดิม) */
  const makePieces = (src: NestingItem, srcInfo: FileInfo, res: SplitResult, params: SplitParams, qtys?: number[], keep?: NestingItem[]): NestingItem[] => {
    const pieces = res.pieces ?? [];
    const s = scaleOf(src, srcInfo);
    const n = pieces.length;
    setInfos((m) => ({ ...m, ...Object.fromEntries(pieces.map((pc) => [pc.sha, pc as unknown as FileInfo])) }));
    setMissing((m) => { const x = { ...m }; for (const pc of pieces) delete x[pc.sha]; return x; });
    for (const pc of pieces) askedFiles.current.add(pc.sha);
    return pieces.map((pc, k): NestingItem => ({
      key: newKey(), asset_id: src.asset_id, title: `${src.title} · ${k + 1}`,
      size: src.size.mode === "natural" ? { mode: "natural", value: null } : { mode: "width", value: round2(pc.w_mm * s) },
      qty: qtys?.[k] ?? src.qty, fill_pct: settings.fill ? round2((src.fill_pct || 0) / n) : 0,
      file: { name: pc.name, sha: pc.sha }, lock: keep ? keep[k]?.lock ?? null : src.lock ?? null,
      piece: { ...params, source: src.file!, index: k, count: n, parent: { title: src.title, size: src.size, qty: src.qty },
        parent_natural_mm: res.natural_mm ?? null },
    }));
  };
  /** การ์ดภาพเดิม (ก่อนแยก) จากการ์ดชิ้นใดชิ้นหนึ่ง */
  const parentOf = (it: NestingItem, group: NestingItem[], file = it.piece!.source): NestingItem => ({
    key: newKey(), asset_id: it.asset_id, title: it.piece!.parent.title, size: it.piece!.parent.size, qty: it.piece!.parent.qty,
    fill_pct: round2(group.reduce((a, x) => a + (x.fill_pct || 0), 0)), file, lock: it.lock ?? null, piece: null,
  });
  const replaceGroup = (group: NestingItem[], next: NestingItem[]) => {
    const keys = new Set(group.map((g) => g.key));
    setItems((list) => list.flatMap((x) => (x.key === group[0].key ? next : keys.has(x.key) ? [] : [x])));
  };
  /** ลายในคลังมีไฟล์พิมพ์ (อัปที่การ์ดลาย / คัดลอกจาก Drive) → ใช้แทนไฟล์ที่ไม่อยู่ในเครื่อง · ชิ้นที่แยก = รวมกลับแล้วแยกใหม่ตามค่าเดิม */
  const applyAssetPrint = (it: NestingItem, p: CloudPrint) => {
    const once = it.piece ? `p:${it.piece.source.sha}` : it.key;
    if (replaced.current.has(once)) return;
    replaced.current.add(once);
    if (it.asset_id) setPrints((m) => ({ ...m, [it.asset_id!]: p }));
    const file = { name: p.name, sha: p.sha };
    if (!it.piece) { setItems((list) => list.map((x) => (x.key === it.key ? { ...x, file } : x))); return; }
    const group = items.filter((x) => sameSplit(x, it));
    const parent = parentOf(it, group, file);
    if (it.asset_id) setSplits((m) => (m[it.asset_id!] ? m : { ...m, [it.asset_id!]: { gap_mm: it.piece!.gap_mm, joins: it.piece!.joins } }));
    autoSplit.current.add(parent.key);
    replaceGroup(group, [parent]);
  };
  /** เลือก PNG จาก Drive ของลาย → คลังคัดลอกให้แล้ว → ใช้กับการ์ดนี้ (ตัวช่วย 1.5+ โหลดลงเครื่องเอง) */
  const onDrivePicked = (it: NestingItem, f: PrintFile) => {
    setDrivePick(null);
    toast("success", t("คัดลอกไฟล์จาก Drive เข้าคลังแล้ว", "Copied the file from Drive into the library"));
    replaced.current.delete(it.piece ? `p:${it.piece.source.sha}` : it.key);
    if (it.file) { const old = it.file.sha; setMissing((m) => { const x = { ...m }; delete x[old]; return x; }); }
    applyAssetPrint(it, { sha: f.sha, name: f.name, size: f.size });
  };

  const attachFile = (key: string, file: File) => {
    if (needHelper()) return;
    void withBusy(t("กำลังอ่านและตรวจไฟล์…", "Reading and checking the file…"), async () => {
      const [info] = await uploadToHelper([file]);
      if (!info) return;
      const it = items.find((x) => x.key === key);
      const nf = { name: file.name, sha: info.sha };
      if (!info.error) void saveToCloud(info.sha, file.name, it?.asset_id ?? null);   // เก็บกับลายในคลัง (แทนที่ไฟล์เดิมของลาย)
      const group = it?.piece ? items.filter((x) => sameSplit(x, it)).sort((a, b) => a.piece!.index - b.piece!.index) : it ? [it] : [];
      const params: SplitParams | undefined = it?.piece ? { gap_mm: it.piece.gap_mm, joins: it.piece.joins } : it?.asset_id ? splits[it.asset_id] : undefined;
      if (it && params && !info.error) {
        // การ์ดชิ้น = ลากไฟล์ต้นฉบับมาใหม่ → แยกใหม่ตามค่าเดิม (ได้ชิ้นเดิมทุกครั้ง) · การ์ดจากคลังที่จำการแยกไว้ = แยกให้เอง
        const src: NestingItem = it.piece ? { ...parentOf(it, group, nf), key: it.key } : { ...it, file: nf, title: it.title || stem(file.name) };
        try {
          if (!canSplit) throw new Error(t("ตัวช่วยต้องเป็น v1.3.0 ขึ้นไป", "The helper must be v1.3.0 or later"));
          const res = await helperApi<SplitResult>(`/api/files/${info.sha}/split`, lang, { method: "POST", body: { ...params, apply: true, name: file.name } });
          const same = it.piece && group.length === (res.pieces?.length ?? 0);
          replaceGroup(group, makePieces(src, info, res, params, same ? group.map((g) => g.qty) : undefined, same ? group : undefined));   // ชิ้นเดิมครบ = คงจำนวน/ล็อกรายชิ้น
          toast("success", it.piece ? t("สร้างชิ้นที่แยกไว้ใหม่จากไฟล์ต้นฉบับแล้ว", "Rebuilt the split pieces from the original file")
            : t(`แยกเป็น ${res.pieces?.length ?? 0} ชิ้นตามที่จำไว้กับลายนี้ — กด “รวมกลับเป็นภาพเดียว” ได้`, `Split into ${res.pieces?.length ?? 0} pieces as remembered for this artwork — you can merge them back`));
          return;
        } catch (e) {
          toast("warning", t(`แยกชิ้นตามที่จำไว้ไม่ได้ — ใช้ทั้งภาพแทน (${(e as Error).message})`, `Couldn't split as remembered — using the whole image (${(e as Error).message})`));
          if (it.piece) { replaceGroup(group, [src]); return; }
        }
      }
      setItems((list) => list.map((x) => (x.key === key ? { ...x, file: nf, title: x.title || stem(file.name) } : x)));
    });
  };

  // ---------------------------------------------------------------- แยกชิ้น (หน้าต่าง) / รวมกลับ
  const [splitKey, setSplitKey] = useState<string | null>(null);
  const splitItem = splitKey ? items.find((x) => x.key === splitKey) ?? null : null;
  const splitInfo = splitItem?.file ? infos[splitItem.file.sha] : undefined;
  const savedSplit = splitItem?.asset_id ? splits[splitItem.asset_id] : undefined;
  const splitInitial = useMemo(() => savedSplit ?? DEFAULT_SPLIT, [savedSplit]);

  const applySplit = async (key: string, res: SplitResult, params: SplitParams, qtys: number[], remember: boolean) => {
    const it = items.find((x) => x.key === key);
    const info = it?.file ? infos[it.file.sha] : undefined;
    if (!it || !info) return;
    const pieces = makePieces(it, info, res, params, qtys);
    replaceGroup([it], pieces);
    setSplitKey(null);
    let saved = false;
    if (remember && it.asset_id) {
      try { await saveAssetSplit(it.asset_id, params); setSplits((m) => ({ ...m, [it.asset_id!]: params })); saved = true; }
      catch (e) { toast("error", t(`แยกแล้ว แต่จำไว้กับลายในคลังไม่ได้: ${(e as Error).message}`, `Split done, but couldn't remember it in the library: ${(e as Error).message}`)); }
    }
    toast("success", saved ? t(`แยกเป็น ${pieces.length} ชิ้นแล้ว · จำไว้กับลายในคลังแล้ว`, `Split into ${pieces.length} pieces · remembered in the library`)
      : t(`แยกเป็น ${pieces.length} ชิ้นแล้ว`, `Split into ${pieces.length} pieces`));
  };
  const forgetSplit = async (assetId: string) => {
    try {
      await saveAssetSplit(assetId, null);
      setSplits((m) => { const x = { ...m }; delete x[assetId]; return x; });
      toast("success", t("เลิกจำการแยกของลายนี้แล้ว", "This artwork's split is no longer remembered"));
    } catch (e) { toast("error", (e as Error).message); }
  };
  const mergeBack = (key: string) => {
    const it = items.find((x) => x.key === key);
    if (!it?.piece) return;
    const group = items.filter((x) => sameSplit(x, it));
    replaceGroup(group, [parentOf(it, group)]);
  };

  const addFiles = (files: File[]) => {
    if (needHelper()) return;
    void withBusy(t(`กำลังอ่านและตรวจ ${files.length} ไฟล์…`, `Reading and checking ${files.length} file(s)…`), async () => {
      const ok = await uploadToHelper(files);
      // เก็บเข้าคลัง Artwork (การ์ด) แล้วผูกไฟล์พิมพ์กับการ์ด · ไม่มีสิทธิ์/ยังไม่เลือกแบรนด์ = เก็บไฟล์พิมพ์อย่างเดียวเหมือนเดิม
      for (const [i, info] of ok.entries()) {
        const nm = info.name ?? "image.png";
        const file = files.find((f) => f.name === nm);
        void (async () => {
          const id = await ensureCard(info.sha, stem(nm), file ? async () => file : helperPreview(info.sha, nm), info, i > 0);
          await saveToCloud(info.sha, nm, id);   // เปิดงานนี้เครื่องอื่นโหลดให้เอง
        })();
      }
      setItems((list) => [...list, ...ok.map((info): NestingItem => ({
        key: newKey(), asset_id: null, title: stem(info.name ?? "image.png"), size: { mode: "natural", value: null },
        qty: 1, fill_pct: 0, file: { name: info.name ?? "image.png", sha: info.sha },
      }))]);
    });
  };

  const [pickerOpen, setPickerOpen] = useState(false);
  const autoSplit = useRef(new Set<string>());   // การ์ดจากคลังที่ได้ไฟล์จากคลัง + จำการแยกไว้ → แยกให้เองเมื่อไฟล์พร้อม
  const addFromLibrary = (assets: AssetRow[]) => {
    setPreviews((p) => ({ ...p, ...Object.fromEntries(assets.map((a) => [a.id, { url: a.url, sizes: a.sizes ?? [] }])) }));
    for (const a of assets) askedAssets.current.add(a.id);
    const added = assets.map((a): NestingItem => {
      const s = (a.sizes ?? []).find((z) => z.unit !== "px" && (z.w || z.h));
      return {
        key: newKey(), asset_id: a.id, title: a.title || stem(a.file_name), qty: 1, fill_pct: 0, file: null,
        size: !s ? { mode: "natural", value: null } : s.w ? { mode: "width", value: toMm(s.w, s.unit) } : { mode: "height", value: toMm(s.h ?? 0, s.unit) },
      };
    });
    setItems((list) => [...list, ...added]);
    const ids = assets.map((a) => a.id);
    Promise.all([getAssetPrints(ids), getAssetSplits(ids)]).then(([pm, sm]) => {
      setPrints((m) => ({ ...m, ...pm }));
      setSplits((m) => ({ ...m, ...sm }));
      for (const id of ids) askedSplits.current.add(id);
      const byKey = new Map(added.filter((x) => x.asset_id && pm[x.asset_id]).map((x) => [x.key, pm[x.asset_id!]]));
      // ลายที่ยังไม่มีไฟล์พิมพ์ → โฟลเดอร์ Drive ของลายมี PNG ชื่อตรงกันไฟล์เดียว = ใส่ให้เอง (หลายไฟล์ = ให้เลือกเองตามเดิม)
      if (canRun) {
        const rest = added.filter((x) => x.asset_id && !pm[x.asset_id]);
        void Promise.all(rest.map(async (x) => {
          const a = assets.find((z) => z.id === x.asset_id);
          const p = await autoPrintFromDrive(x.asset_id!, [a?.title, a?.file_name]);
          return p ? ([x, p] as const) : null;
        })).then((found) => {
          const got = found.filter((g): g is readonly [NestingItem, CloudPrint] => !!g);
          if (!got.length) return;
          const m = new Map(got.map(([x, p]) => [x.key, p]));
          setPrints((cur) => ({ ...cur, ...Object.fromEntries(got.map(([x, p]) => [x.asset_id!, p])) }));
          for (const [x] of got) if (x.asset_id && sm[x.asset_id]) autoSplit.current.add(x.key);
          setItems((list) => list.map((x) => (m.has(x.key) && !x.file ? { ...x, file: { name: m.get(x.key)!.name, sha: m.get(x.key)!.sha } } : x)));
          toast("success", t(`ใส่ไฟล์พิมพ์จากโฟลเดอร์ Drive ของลายให้แล้ว ${got.length} ลาย`, `Attached the print file from the artwork's Drive folder for ${got.length} artwork(s)`));
        });
      }
      if (!byKey.size) return;
      for (const x of added) if (byKey.has(x.key) && x.asset_id && sm[x.asset_id]) autoSplit.current.add(x.key);
      setItems((list) => list.map((x) => (byKey.has(x.key) && !x.file ? { ...x, file: { name: byKey.get(x.key)!.name, sha: byKey.get(x.key)!.sha } } : x)));
      toast("success", t(`ใส่ไฟล์พิมพ์ที่เก็บไว้กับลายให้แล้ว ${byKey.size} ลาย`, `Attached the saved print file for ${byKey.size} artwork(s)`));
    }).catch(() => { /* อ่านไม่ได้ = ลากไฟล์เองตามเดิม */ });
  };
  useEffect(() => {
    for (const k of [...autoSplit.current]) {
      const it = items.find((x) => x.key === k);
      if (!it) { autoSplit.current.delete(k); continue; }
      const info = it.file ? infos[it.file.sha] : undefined;
      if (!info) continue;   // ยังโหลดไฟล์ไม่เสร็จ
      autoSplit.current.delete(k);
      const params = it.asset_id ? splits[it.asset_id] : undefined;
      if (!params || !canSplit || it.piece || info.error) continue;
      void (async () => {
        try {
          const res = await helperApi<SplitResult>(`/api/files/${info.sha}/split`, lang, { method: "POST", body: { ...params, apply: true, name: it.file!.name } });
          replaceGroup([it], makePieces(it, info, res, params));
          toast("success", t(`${it.title}: แยกเป็น ${res.pieces?.length ?? 0} ชิ้นตามที่จำไว้กับลายนี้`, `${it.title}: split into ${res.pieces?.length ?? 0} pieces as remembered`));
        } catch (e) { toast("warning", t(`แยกชิ้นตามที่จำไว้ไม่ได้ (${(e as Error).message})`, `Couldn't split as remembered (${(e as Error).message})`)); }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, infos, splits, canSplit]);

  // ---------------------------------------------------------------- ไซส์ในคลัง: ใช้กับชิ้นที่แยก / บันทึกไซส์ใหม่กลับคลัง
  /** ไซส์ในคลัง (ของภาพเต็ม) → ใช้กับทุกชิ้นของภาพเดียวกัน (ชิ้นได้ขนาดตามสัดส่วนเดิมในภาพ) */
  const applyLibrarySize = (key: string, z: AssetSize) => {
    const it = items.find((x) => x.key === key);
    const pn = it?.piece?.parent_natural_mm;
    if (!it?.piece || !pn) return;
    const k = z.w ? toMm(z.w, z.unit) / pn[0] : toMm(z.h ?? 0, z.unit) / pn[1];
    if (!(k > 0)) return;
    const parentSize = z.w ? { mode: "width" as const, value: toMm(z.w, z.unit) } : { mode: "height" as const, value: toMm(z.h ?? 0, z.unit) };
    setItems((list) => list.map((x) => {
      if (!sameSplit(x, it)) return x;
      const pi = x.file ? infos[x.file.sha] : undefined;
      const size = pi && !pi.error ? { mode: "width" as const, value: round2(natural(pi).w * k) } : x.size;
      return { ...x, size, piece: { ...x.piece!, parent: { ...x.piece!.parent, size: parentSize } } };
    }));
  };
  /** ขนาดที่จะบันทึกเป็นไซส์ในคลัง (cm · ของภาพเต็ม) — ไม่มีลาย/ยังไม่มีขนาด/ชิ้นเก่าที่ไม่รู้ขนาดภาพเต็ม = null */
  const librarySizeOf = (it: NestingItem): { w: number; h: number } | null => {
    const info = it.file ? infos[it.file.sha] : undefined;
    if (!it.asset_id || !info || info.error) return null;
    const sz = sizeOf(it, info);
    if (!sz) return null;
    if (!it.piece) return { w: round2(sz.w / 10), h: round2(sz.h / 10) };
    const pn = it.piece.parent_natural_mm;
    if (!pn) return null;
    const k = sz.w / natural(info).w;
    return { w: round2((pn[0] * k) / 10), h: round2((pn[1] * k) / 10) };
  };
  const [sizeSave, setSizeSave] = useState<{ key: string; w: number; h: number; label: string; saving: boolean } | null>(null);
  const openSaveSize = (key: string) => {
    const it = items.find((x) => x.key === key);
    const v = it ? librarySizeOf(it) : null;
    if (v) setSizeSave({ key, ...v, label: "", saving: false });
  };
  const confirmSaveSize = async () => {
    const it = sizeSave ? items.find((x) => x.key === sizeSave.key) : undefined;
    if (!sizeSave || !it?.asset_id) return;
    setSizeSave({ ...sizeSave, saving: true });
    try {
      const r = await addAssetSize(it.asset_id, { label: sizeSave.label.trim(), w: sizeSave.w, h: sizeSave.h, unit: "cm" });
      setPreviews((m) => ({ ...m, [it.asset_id!]: { url: m[it.asset_id!]?.url ?? null, sizes: r.sizes } }));
      toast("success", r.added ? t("บันทึกไซส์เข้าคลังแล้ว", "Size saved to the library") : t("ไซส์นี้มีในคลังอยู่แล้ว", "This size is already in the library"));
      setSizeSave(null);
    } catch (e) {
      toast("error", (e as Error).message);
      setSizeSave((cur) => (cur ? { ...cur, saving: false } : cur));
    }
  };

  // ---------------------------------------------------------------- จัดเรียง (ตัวช่วยคิด)
  const [run, setRun] = useState<Run | null>(null);
  const runRef = useRef(run);
  runRef.current = run;
  const [sheetIdx, setSheetIdx] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [bg, setBg] = useState("#ffffff");
  const [showSpacing, setShowSpacing] = useState(false);
  const curSnap = nestSnapshot(settings, items);
  const stale = !!run && run.snap !== curSnap;

  const checkTimer = useRef<number | undefined>(undefined);
  const requestCheck = useCallback((delay = 200) => {
    window.clearTimeout(checkTimer.current);
    checkTimer.current = window.setTimeout(async () => {
      const r = runRef.current;
      if (!r?.edit || r.running) return;
      try {
        const c = await helperApi<CheckResult>(`/api/jobs/${r.hid}/check`, lang, { method: "POST", body: { sheets: r.edit } });
        setRun((prev) => (prev && prev.hid === r.hid ? { ...prev, check: c } : prev));
      } catch (e) { toast("error", (e as Error).message); }
    }, delay);
  }, [lang, toast]);

  const validate = (): string | null => {
    if (!items.length) return t("เพิ่มลายก่อน (เลือกจากคลังหรือลากไฟล์ PNG)", "Add artwork first (pick from the library or drop PNG files)");
    if (!(settings.sheet_width_mm > 0)) return t("ใส่ความกว้างแผ่นก่อน", "Enter the sheet width first");
    if (settings.sheet_height_mm != null && !(settings.sheet_height_mm > 0)) return t("ใส่ความยาวแผ่นก่อน", "Enter the sheet length first");
    const rollFill = settings.fill && settings.sheet_height_mm == null;
    if (rollFill && settings.fill_roll === "length" && !(settings.fill_length_mm > 0)) return t("แผ่นม้วน + เติมเต็ม: ใส่ความยาวที่จะเติมก่อน", "Roll + fill: enter the fill length first");
    if (rollFill && settings.fill_roll === "used" && !items.some((it) => it.qty > 0))
      return t("เติมช่องว่างไม่ยืดม้วน: ต้องมีลายที่ใส่จำนวนอย่างน้อย 1 ชิ้น (หรือเลือก “เติมถึงความยาว”)", "Fill gaps without lengthening the roll: at least one artwork needs a quantity of 1 or more (or choose “Fill up to a length”)");
    const rowsVer = helper.state === "ready" && versionAtLeast(helper.version, HELPER_ROWS_VERSION);
    if ((items.some((it) => it.rows) || (rollFill && settings.fill_roll === "used")) && !rowsVer)
      return t(`เรียงเป็นแถวรายลาย / เติมช่องว่างไม่ยืดม้วน ต้องใช้ตัวช่วย v${HELPER_ROWS_VERSION} ขึ้นไป — คลิกขวาไอคอนกรรไกรข้างนาฬิกา → “ตรวจหาเวอร์ชันใหม่”`,
        `Per-artwork rows / filling gaps without lengthening the roll need helper v${HELPER_ROWS_VERSION} or later — right-click the scissors icon next to the clock → “Check for updates”`);
    for (const it of items) {
      const sha = it.file?.sha;
      if (!sha || missing[sha]) return t(`"${it.title}" ยังไม่มีไฟล์พิมพ์ในเครื่องนี้ — ลาก PNG ตัวจริงมาใส่`, `"${it.title}" has no print file on this computer — drop the real PNG on it`);
      if (infos[sha]?.error) return t(`"${it.title}" ใช้ไม่ได้: ${infos[sha].error}`, `"${it.title}" is unusable: ${infos[sha].error}`);
      if (it.size.mode !== "natural" && !(Number(it.size.value) > 0)) return t(`"${it.title}" ยังไม่ได้ใส่ขนาด`, `"${it.title}" has no size yet`);
      if (!settings.fill && it.qty < 1) return t(`"${it.title}" จำนวนต้องอย่างน้อย 1`, `"${it.title}" needs a quantity of at least 1`);
    }
    if (items.some((it) => it.lock) && !canSplit)
      return t(`ล็อกลายต้องใช้ตัวช่วย v${HELPER_SPLIT_VERSION} ขึ้นไป — คลิกขวาไอคอนกรรไกรข้างนาฬิกา → “ตรวจหาเวอร์ชันใหม่”`,
        `Locking needs helper v${HELPER_SPLIT_VERSION} or later — right-click the scissors icon next to the clock → “Check for updates”`);
    if (settings.fill) {
      const total = items.reduce((a, it) => a + (it.fill_pct || 0), 0);
      if (Math.abs(total - 100) > 0.01) return t(`สัดส่วนการเติมของแต่ละลายรวมกันต้องได้ 100% (ตอนนี้ ${Math.round(total * 100) / 100}%) — อยากเติมไม่เต็ม ให้ลด “ปริมาณการเติม” แทน`, `Each artwork's fill share must add up to 100% (now ${Math.round(total * 100) / 100}%) — to fill less, lower “Fill amount” instead`);
      const partial = (settings.fill_level ?? 100) < 100 || items.some((it) => it.fill_max != null);
      if (partial && !(helper.state === "ready" && versionAtLeast(helper.version, HELPER_FILL_LEVEL_VERSION)))
        return t(`ปริมาณการเติม / เติมสูงสุดต่อลาย ต้องใช้ตัวช่วย v${HELPER_FILL_LEVEL_VERSION} ขึ้นไป — คลิกขวาไอคอนกรรไกรข้างนาฬิกา → “ตรวจหาเวอร์ชันใหม่”`,
          `Fill amount / max extras per artwork need helper v${HELPER_FILL_LEVEL_VERSION} or later — right-click the scissors icon next to the clock → “Check for updates”`);
    }
    return null;
  };

  /** ค่าที่ส่งให้ตัวช่วย — ใช้ทั้งจัดเรียงใหม่ และวาดผลที่บันทึกไว้กลับ (ต้องตรงกันทุกตัว) */
  const nestBody = () => ({
      settings: { ...settings, job_name: name.trim(), resample_to_dpi: settings.resample_to_dpi || null,
        fill_length_mm: settings.fill_roll === "used" && settings.sheet_height_mm == null ? null : settings.fill_length_mm },
      items: items.map((it) => ({
        sha: it.file!.sha, name: `${it.title || stem(it.file!.name)}.png`, qty: it.qty,
        size: { mode: it.size.mode, value: it.size.mode === "natural" ? null : it.size.value },
        fill_pct: settings.fill ? it.fill_pct : 0,
        fill_max: settings.fill && it.fill_max != null ? it.fill_max : null,
        lock_box: !!it.lock?.box, rotate: it.lock ? ROTATE_LOCK_ANGLES[it.lock.rotate] : null,
        rows: settings.layout !== "rows" && !!it.rows,   // ไม่ได้ล็อกการหมุน = ตัวช่วยเลือก 0° / 90° ให้เอง
      })),
  });

  const startNest = async () => {
    if (needHelper()) return;
    const err = validate();
    if (err) { toast("error", err); return; }
    const body = nestBody();
    try {
      const { id: hid } = await helperApi<{ id: string }>("/api/nest", lang, { method: "POST", body });
      setRun({ hid, job: null, base: null, edit: null, summary: null, check: null, version: -1, running: true,
        keys: items.map((i) => i.key), snap: curSnap, error: null });
      setSheetIdx(0); setSelected(null);
    } catch (e) { toast("error", (e as Error).message); }
  };

  // เปิดงานที่เคยจัดเรียงแล้ว → วาดผลที่บันทึกไว้กลับเอง (ไม่ต้องกดจัดเรียงใหม่)
  // ทำเมื่อ: ตัวช่วย 1.6.1+ · ค่าตั้ง/ลายตรงกับตอนบันทึก · ไฟล์ลายครบในเครื่อง · ทำครั้งเดียวต่องาน
  const restoreTried = useRef<string | null>(null);
  const canRestore = helper.state === "ready" && versionAtLeast(helper.version, HELPER_RESTORE_VERSION);
  const filesReady = items.length > 0 && items.every((it) => !!it.file && !!infos[it.file.sha] && !infos[it.file.sha].error && !missing[it.file.sha]);
  useEffect(() => {
    if (!canRestore || loading || !jobId || run || !layout || !filesReady) return;
    if (restoreTried.current === jobId || layout.snap !== curSnap) return;
    restoreTried.current = jobId;
    const lay = layout;
    void (async () => {
      try {
        const { id: hid } = await helperApi<{ id: string }>("/api/restore", lang, { method: "POST", body: { ...nestBody(), sheets: lay.sheets } });
        setRun((prev) => prev ?? { hid, job: null, base: null, edit: null, summary: null, check: null, version: -1, running: true,
          keys: lay.keys, snap: lay.snap, error: null, restored: true });
      } catch { /* วาดกลับไม่ได้ = เหมือนงานเก่า กดจัดเรียงใหม่ได้ตามปกติ */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nestBody อ่านจาก settings/items ซึ่งอยู่ใน curSnap แล้ว
  }, [canRestore, loading, jobId, run, layout, filesReady, curSnap, lang]);

  // ผลบนจอล่าสุด (รวมที่ลากแก้เอง) → เก็บไว้บันทึกพร้อมงาน — เฉพาะผลที่ตรงกับค่าตั้งปัจจุบัน
  useEffect(() => {
    if (!run?.edit || run.running || run.error || run.snap !== curSnap) return;
    const sheetsNow = toSaved(run.edit);
    setLayout((prev) => (prev && prev.snap === run.snap && prev.keys.join("\n") === run.keys.join("\n") && sameSheets(prev.sheets, sheetsNow)
      ? prev : { snap: run.snap, keys: run.keys, sheets: sheetsNow }));
  }, [run, curSnap]);

  // รอผลจากตัวช่วย (ถามทุกครึ่งวินาทีระหว่างคิด — ได้ผลรอบแรกเร็ว แล้วดีขึ้นเรื่อย ๆ)
  const runningHid = run?.running ? run.hid : null;
  useEffect(() => {
    if (!runningHid) return;
    let alive = true;
    let timer: number | undefined;
    const tick = async () => {
      const r = runRef.current;
      if (!alive || !r || r.hid !== runningHid) return;
      try {
        const data = await helperApi<HelperJob>(`/api/jobs/${r.hid}?since=${r.version}`, lang);
        if (!alive) return;
        setRun((prev) => {
          if (!prev || prev.hid !== runningHid) return prev;
          const next: Run = { ...prev, job: { ...(prev.job ?? {}), ...data, parts: data.parts ?? prev.job?.parts } as HelperJob, running: data.status === "running" };
          if (data.sheets) {
            next.base = data.sheets;
            next.edit = structuredClone(data.sheets);
            next.summary = data.summary ?? null;
            next.version = data.layout_version;
            next.check = null;
          }
          if (data.status === "error") next.error = data.message;
          return next;
        });
        if (data.status === "running") timer = window.setTimeout(tick, 500);
        else if (data.status === "done") {
          toast("success", r.restored
            ? t("เปิดผลจัดเรียงที่บันทึกไว้แล้ว (ไม่ต้องจัดเรียงใหม่)", "Opened the saved layout (no need to nest again)")
            : t(`จัดเรียงเสร็จ · ${data.progress.stop_reason}`, `Nesting finished · ${data.progress.stop_reason}`));
          requestCheck(0);
        } else if (data.status === "error" && r.restored) {
          // ผลที่บันทึกไว้ใช้ไม่ได้แล้ว → ไม่โชว์ผลเสีย ให้กดจัดเรียงใหม่ตามปกติ
          setRun((prev) => (prev && prev.hid === runningHid ? null : prev));
          toast("warning", data.message || t("เปิดผลที่บันทึกไว้ไม่ได้ — กดจัดเรียงใหม่", "Could not open the saved layout — press Nest again"));
        }
      } catch (e) {
        if (alive) setRun((prev) => (prev ? { ...prev, running: false, error: (e as Error).message } : prev));
      }
    };
    void tick();
    return () => { alive = false; window.clearTimeout(timer); };
  }, [runningHid, lang, t, toast, requestCheck]);

  const summary = run?.check?.summary ?? run?.summary ?? null;
  // ผลล่าสุด → เก็บลงงาน (บันทึกพร้อมงาน) — เฉพาะผลที่ตรงกับค่าตั้งปัจจุบัน
  useEffect(() => {
    if (!summary || stale) return;
    setResult({ used_length_mm: summary.used_length_mm, sheets: summary.sheets.length, placed: summary.placed,
      total: summary.total, utilization: summary.utilization, filled: summary.filled });
  }, [summary, stale]);

  // สรุปเป็นหลา (ร้านพิมพ์คิดเป็นหลา) — ม้วน = ยาวที่ใช้ · แผ่นกำหนด = แผ่น × ยาวแผ่น · ราคา = หลา × ราคาต่อหลาของประเภทแผ่น
  const yardInfo = useMemo(() => {
    if (!summary || stale) return null;
    const n = summary.sheets.length;
    const mm = materialLengthMm(summary.used_length_mm, n, settings.sheet_height_mm);
    const y = yardsOf(mm, settings.yard_round ?? "half");
    const ppy = Number(printTypes.find((p) => p.id === printTypeId)?.price_per_yard) || null;
    const un = settings.unit;   // (ตัวแปร u ประกาศทีหลังในไฟล์ — ใช้ตรงนี้จะพัง)
    const how = settings.sheet_height_mm != null
      ? t(`${n} แผ่น × ${fmtLen(settings.sheet_height_mm, un, lang)} = ${fmtLen(mm, un, lang)}`, `${n} sheet(s) × ${fmtLen(settings.sheet_height_mm, un, lang)} = ${fmtLen(mm, un, lang)}`)
      : t(`ยาวจริง ${fmtLen(mm, un, lang)}`, `Actual length ${fmtLen(mm, un, lang)}`);
    const exact = t(`${fmt(y.exact, 2, lang)} หลา`, `${fmt(y.exact, 2, lang)} yd`);
    const rnd = { none: t("ไม่ปัด", "not rounded"), half: t("ปัดขึ้นทีละครึ่งหลา", "rounded up to ½ yd"), whole: t("ปัดขึ้นเต็มหลา", "rounded up to whole yd") }[settings.yard_round ?? "half"];
    const price = yardPrice(y.billed, ppy);
    const priceTxt = price != null ? ` · ${fmtYards(y.billed, lang)} × ฿${fmt(ppy, 2, lang)}` : "";
    return { billed: y.billed, price, detail: `${how} = ${exact} · ${rnd}${priceTxt}` };
  }, [summary, stale, settings.sheet_height_mm, settings.yard_round, settings.unit, printTypes, printTypeId, lang, t]);

  const sheets = run?.edit ?? null;
  const idx = sheets && sheetIdx < sheets.length ? sheetIdx : 0;
  const parts = run?.job?.parts ?? [];
  const jobSettings = run?.job?.settings;

  const movePiece = (i: number, x: number, y: number) => {
    setRun((prev) => {
      if (!prev?.edit) return prev;
      const edit = prev.edit.map((sh, si) => (si === idx ? sh.map((p, pi) => (pi === i ? { ...p, x, y } : p)) : sh));
      return { ...prev, edit };
    });
    requestCheck();
  };
  const rotateSelected = useCallback(() => {
    const r = runRef.current;
    if (selected == null || !r?.edit || r.running) return;
    const pl = r.edit[idx]?.[selected];
    const part = pl ? r.job?.parts?.[pl.tid] : undefined;
    if (!pl || !part) return;
    const np = rotated90(pl, part);
    setRun((prev) => prev?.edit ? { ...prev, edit: prev.edit.map((sh, si) => (si === idx ? sh.map((p, pi) => (pi === selected ? np : p)) : sh)) } : prev);
    requestCheck();
  }, [selected, idx, requestCheck]);

  // ลูกศรขยับทีละ 0.5 mm (Shift = 5 mm) · R หมุน · Esc ยกเลิกเลือก
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element | null)?.closest?.("input, textarea, select") || selected == null) return;
      const step = e.shiftKey ? 5 : 0.5;
      const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const r = runRef.current;
      if (mv[e.key] && r?.edit && !r.running) {
        e.preventDefault();
        const pl = r.edit[idx]?.[selected];
        if (pl) movePiece(selected, Math.round((pl.x + mv[e.key][0]) * 100) / 100, Math.round((pl.y + mv[e.key][1]) * 100) / 100);
      } else if (shortcutKey(e) === "r") rotateSelected();
      else if (e.key === "Escape") setSelected(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const [confirm, setConfirm] = useState<null | { kind: "reset" } | { kind: "nest" } | { kind: "export"; what: "pdf" | "eps" | "report" | "folder" }>(null);

  /** สรุปก่อนยืนยันจัดเรียง (กดจากหน้าต่างจัดการรูป) */
  const nestConfirmText = () => {
    const pcs = items.reduce((a, i) => a + i.qty, 0);
    const sheet = settings.sheet_height_mm == null
      ? t(`แผ่นม้วนกว้าง ${fmtLen(settings.sheet_width_mm, settings.unit, lang)}`, `roll ${fmtLen(settings.sheet_width_mm, settings.unit, lang)} wide`)
      : t(`แผ่น ${fmtLen(settings.sheet_width_mm, settings.unit, lang)} × ${fmtLen(settings.sheet_height_mm, settings.unit, lang)}`, `sheet ${fmtLen(settings.sheet_width_mm, settings.unit, lang)} × ${fmtLen(settings.sheet_height_mm, settings.unit, lang)}`);
    const what = t(`${items.length} รูป · ${pcs} ชิ้น${settings.fill ? " + เติมที่ว่าง" : ""} · ${sheet}`, `${items.length} images · ${pcs} pcs${settings.fill ? " + fill gaps" : ""} · ${sheet}`);
    return run ? `${what} — ${t("ผลจัดเรียงเดิมบนจอ (รวมที่ลากแก้เอง) จะถูกแทนที่", "the current result on screen (including pieces you moved) will be replaced")}` : what;
  };

  const doExport = async (what: "pdf" | "eps" | "report" | "folder") => {
    const r = runRef.current;
    if (!r?.edit || r.running) return;
    const text = what === "eps" ? t("กำลังสั่ง Illustrator ทำ EPS… (ประมาณ 10–30 วินาที)", "Asking Illustrator to make the EPS… (about 10–30 seconds)")
      : t("กำลังสร้างไฟล์ PDF…", "Creating the PDF…");
    await withBusy(text, async () => {
      await helperApi(`/api/jobs/${r.hid}/export`, lang, { method: "POST",
        body: { sheets: r.edit, eps: what === "eps", job_name: name.trim(), header_text: settings.header_text, lang } });
      if (what === "pdf" || what === "eps") {
        const file = await helperDownload(`/api/jobs/${r.hid}/download?kind=${what}`, lang);
        toast("success", t(`ดาวน์โหลด ${file} แล้ว`, `Downloaded ${file}`));
      } else if (what === "report") window.open(helperLink(`/api/jobs/${r.hid}/report`, lang), "_blank");
      else await helperApi(`/api/jobs/${r.hid}/open-folder`, lang, { method: "POST" });
    });
  };
  const exportFiles = (what: "pdf" | "eps" | "report" | "folder") => {
    const c = runRef.current?.check;
    if (c && (c.close.length || c.outside.length)) setConfirm({ kind: "export", what });
    else void doExport(what);
  };

  // ---------------------------------------------------------------- บันทึกงานลง ERP
  const persist = async (): Promise<string> => {
    const job = jobId ? await updateNestingJob(jobId, draft) : await createNestingJob(draft);
    setSavedSnap(JSON.stringify(draft));
    setSavedAt(new Date());
    if (!jobId) {
      setJobId(job.id);
      window.history.replaceState(null, "", `/tasks/nesting/${job.id}`);  // เปลี่ยน URL โดยไม่โหลดหน้าใหม่ (ผลจัดเรียงบนจอไม่หาย)
    }
    return job.id;
  };
  const save = async () => {
    if (!name.trim()) { setSaveError(t("ใส่ชื่องานก่อนบันทึก", "Enter a job name before saving")); nameRef.current?.focus(); return; }
    setSaving(true); setSaveError(null);
    try {
      await persist();
      toast("success", t("บันทึกงานแล้ว", "Job saved"));
    } catch (e) { setSaveError((e as Error).message); } finally { setSaving(false); }
  };
  /** ก่อนส่งเข้าคลัง: งานต้องอยู่ใน ERP ล่าสุด (ชื่องาน = ชื่อโฟลเดอร์บน Drive) */
  const ensureSaved = async (): Promise<string | null> => {
    if (!name.trim()) {
      toast("error", t("ใส่ชื่องานก่อนส่ง — ชื่องานจะเป็นชื่อโฟลเดอร์บน Drive", "Enter a job name first — it becomes the folder name on Drive"));
      nameRef.current?.focus();
      return null;
    }
    if (jobId && !dirty) return jobId;
    try { return await persist(); } catch (e) { toast("error", (e as Error).message); return null; }
  };
  const discard = () => {
    const d = JSON.parse(savedSnap) as JobDraft;
    setName(d.name); setStatus(d.status); setPrintTypeId(d.print_type_id); setSettings(readSettings(d.settings)); setItems(d.items); setResult(d.result);
    setLayout(d.layout ?? null);
  };

  // ---------------------------------------------------------------- ส่วนแสดงผล
  const u: Unit = settings.unit;
  const patchSettings = (p: Partial<Settings>) => {
    const clean = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) as Partial<Settings>;
    setSettings((s) => ({ ...s, ...clean }));
  };
  const resultByKey = useMemo(() => {
    const out: Record<string, string> = {};
    if (!summary || stale || !run) return out;
    run.keys.forEach((k, i) => {
      const r = summary.per_part?.[i];
      if (!r) return;
      out[k] = summary.fill_mode ? t(`ได้ ${r.exact + r.filled} ชิ้น (เป๊ะ ${r.exact} + เติม ${r.filled})`, `Got ${r.exact + r.filled} pcs (exact ${r.exact} + fill ${r.filled})`)
        : t(`วางแล้ว ${r.exact} ชิ้น`, `Placed ${r.exact} pcs`);
    });
    return out;
  }, [summary, stale, run, t]);

  const buildMeta = () => {
    const sheetsInfo = summary?.sheets ?? [];
    const sizes: AssetSize[] = sheetsInfo.map((sh, i) => ({
      label: sheetsInfo.length > 1 ? `แผ่น ${i + 1}` : "ขนาดแผ่น", w: round2(sh.width_mm / 10), h: round2(sh.height_mm / 10), unit: "cm",
    }));
    const merged = new Map<string, { asset_id: string; title: string; url: string | null; size: AssetSize | null; qty: number }>();
    const add = (it: NestingItem, qty: number) => {
      if (!it.asset_id || qty <= 0) return;
      const size = assetSizeOf(it, previews[it.asset_id]?.sizes ?? []);
      const mk = `${it.asset_id}|${JSON.stringify(size)}`;
      const cur = merged.get(mk);
      if (cur) cur.qty += qty;
      else merged.set(mk, { asset_id: it.asset_id, title: it.title, url: previews[it.asset_id]?.url ?? null, size, qty });
    };
    const sets = new Map<string, { it: NestingItem; qty: number }>();
    (run?.keys ?? []).forEach((k, i) => {
      const it = items.find((x) => x.key === k);
      const r = summary?.per_part?.[i];
      if (!it?.asset_id || !r) return;
      const qty = r.exact + r.filled;
      if (!it.piece) { add(it, qty); return; }
      const sk = `${it.piece.source.sha}|${it.piece.parent.title}`;
      const cur = sets.get(sk);
      sets.set(sk, { it: { ...it, title: it.piece.parent.title, size: it.piece.parent.size }, qty: cur ? Math.min(cur.qty, qty) : qty });
    });
    for (const { it, qty } of sets.values()) add(it, qty);
    return { sizes, print_items: [...merged.values()] };
  };
  const onPublished = (r: PublishResult) => {
    applyJob(r.job);   // หน้าต่างส่งยังเปิดอยู่ — โชว์ลิงก์แชร์ให้คัดลอก (ปิดเองด้วยปุ่ม "เสร็จ")
    toast("success", r.created
      ? t("ส่งเข้าคลังงานพิมพ์แล้ว — สร้างการ์ดใหม่ในคลังไฟล์", "Sent to the print library — a new card was created in the file library")
      : t(`ส่งใหม่แล้ว — อัปเดตการ์ดเดิม${r.replaced ? ` · ย้ายไฟล์เก่า ${r.replaced} ไฟล์ลงถังขยะ Drive` : ""}`,
        `Sent again — the same card was updated${r.replaced ? ` · ${r.replaced} old file(s) moved to the Drive trash` : ""}`));
  };

  const progressText = (() => {
    const p = run?.job?.progress;
    if (!p) return t("กำลังเริ่ม…", "Starting…");
    if (p.stage) return `${p.stage}…`;
    if (p.best_length_mm == null) return t("กำลังเริ่ม…", "Starting…");
    return `${t(`กำลังหาแบบที่ดีกว่า · รุ่นที่ ${p.generations} · ลองแล้ว ${p.evaluations} แบบ`, `Looking for a better layout · generation ${p.generations} · ${p.evaluations} tried`)} · `
      + (p.filled ? t(`ดีสุดตอนนี้เติมได้ ${p.filled} ชิ้น`, `best so far fills ${p.filled} pcs`) : t(`ดีสุดตอนนี้ ${fmtLen(p.best_length_mm, u, lang)}`, `best so far ${fmtLen(p.best_length_mm, u, lang)}`));
  })();

  const check = run?.check;
  const closePairs = (check?.close ?? []).filter((c) => c.sheet === idx).map((c) => ({ a: c.a, b: c.b, gap: fmtLen(c.gap_mm, u, lang) }));
  const outside = new Set((check?.outside ?? []).filter((o) => o.sheet === idx).map((o) => o.index));
  const sheetH = jobSettings ? (jobSettings.sheet_height_mm ?? summary?.sheets[idx]?.height_mm ?? 100) : 100;
  const header = jobSettings?.header && settings.header_text ? summary?.sheets[idx]?.header ?? null : null;
  const done = !!run && !run.running && run.job?.status === "done" && !!sheets;

  if (loading) return <StandaloneShell title={t("จัดเรียงงานพิมพ์", "Print nesting")} icon="i:scissors" accent="violet"><LoadingState /></StandaloneShell>;
  if (loadError) return <StandaloneShell title={t("จัดเรียงงานพิมพ์", "Print nesting")} icon="i:scissors" accent="violet"><ErrorState hint={loadError} onRetry={() => void load()} /></StandaloneShell>;

  return (
    <StandaloneShell title={t("จัดเรียงงานพิมพ์", "Print nesting")} icon="i:scissors" accent="violet">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-6 py-3">
        <Link href="/tasks/nesting" className="text-sm text-slate-500 hover:text-slate-800">← {t("งานจัดเรียงทั้งหมด", "All nesting jobs")}</Link>
        <input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} maxLength={120}
          placeholder={t("ตั้งชื่องาน เช่น Calypso 1 cm", "Job name, e.g. Calypso 1 cm")}
          className="h-9 min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 text-sm font-medium" />
        <select value={status} onChange={(e) => setStatus(e.target.value as NestingStatus)} className="h-9 rounded-lg border border-slate-300 px-2 text-sm">
          {(Object.keys(STATUS_STYLE) as NestingStatus[]).map((k) => <option key={k} value={k}>{lang === "en" ? STATUS_STYLE[k].en : STATUS_STYLE[k].th}</option>)}
        </select>
        <div className="flex overflow-hidden rounded-lg border border-slate-300 text-xs" title={t("หน่วยที่แสดง", "Display unit")}>
          {(["mm", "cm"] as Unit[]).map((x) => (
            <button key={x} type="button" onClick={() => patchSettings({ unit: x })}
              className={`px-2.5 py-1.5 ${u === x ? "bg-violet-100 font-semibold text-violet-700" : "text-slate-600"}`}>{x}</button>
          ))}
        </div>
        {pub.published_at && (
          <span className="inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs text-emerald-700">
            ✓ {t(`ส่งเข้าคลังแล้ว ${new Date(pub.published_at).toLocaleDateString("th-TH")}`, `In the print library since ${new Date(pub.published_at).toLocaleDateString("en-GB")}`)}
            {pub.asset_id && can("assets.view") && (
              <button type="button" onClick={() => setCardOpen(true)} className="font-medium underline">{t("เปิดการ์ด", "Open card")}</button>
            )}
            {pub.drive_folder_url && (
              <>
                <a href={pub.drive_folder_url} target="_blank" rel="noreferrer" className="font-medium underline">Drive ↗</a>
                {/* คัดลอกลิงก์โฟลเดอร์งานบน Drive (ลิงก์แชร์ให้ร้านพิมพ์) — ของกลาง CopyButton */}
                <CopyButton value={pub.drive_folder_url} label={t("คัดลอกลิงก์", "Copy link")}
                  title={t("คัดลอกลิงก์โฟลเดอร์งานบน Drive (ส่งให้ร้านพิมพ์ได้เลย)", "Copy the job's Drive folder link (send it to the print shop)")}
                  className="!py-0.5 !text-[11px]" />
              </>
            )}
          </span>
        )}
        <HelperChip status={helper} />
      </div>

      <div className="flex flex-col gap-4 px-6 py-4 lg:flex-row">
        <aside className="w-full shrink-0 space-y-4 lg:w-[380px]">
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="mb-3 text-sm font-semibold text-slate-800">{t("แผ่นงาน", "Sheet")}</h3>
            <SettingsPanel settings={settings} items={items} onChange={patchSettings} printTypes={printTypes} printTypeId={printTypeId}
              onPrintType={(pt) => { setPrintTypeId(pt?.id ?? null); if (pt) patchSettings(sheetFromPrintType(pt)); }} />
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="mb-3 flex items-start gap-2 text-sm font-semibold text-slate-800">
              <span className="flex-1">{t("ลายที่จะจัด", "Artwork to nest")} <span className="font-normal text-slate-400">
                · {t(`${items.length} ลาย · ${items.reduce((a, i) => a + i.qty, 0)} ชิ้น`, `${items.length} designs · ${items.reduce((a, i) => a + i.qty, 0)} pcs`)}{settings.fill ? t(" + เติม", " + fill") : ""}</span></span>
            </h3>
            <ItemsPanel items={items} infos={infos} missing={missing} previews={previews} settings={settings} resultByKey={resultByKey}
              busy={!!busy} onChange={setItems} onAttach={attachFile} onAddFiles={addFiles} onPickLibrary={() => setPickerOpen(true)}
              canSplit={canSplit} onSplit={setSplitKey} onMergeBack={mergeBack}
              cloud={cloud} onLibrarySize={applyLibrarySize} librarySizeOf={canRun ? librarySizeOf : () => null} onSaveSize={openSaveSize}
              missWhy={missWhy} cloudReady={cloudVer} helperVersion={helper.state === "ready" ? helper.version : null} helperState={helper}
              onDrivePick={canRun ? (key) => setDrivePick(items.find((x) => x.key === key) ?? null) : undefined}
              cardBusy={cardBusy} canCard={canCard && canRun} onKeepCard={(key) => void keepToLibrary(key)} onManageCard={setManageId}
              artworkBar={canCard && canRun ? <ArtworkBar value={artTarget} onChange={changeTarget} /> : null} />
          </section>
          {canRun && (
            <div className="sticky bottom-2 rounded-xl border border-slate-200 bg-white p-3">
              <button type="button" onClick={() => setItemsBig(true)} disabled={!!busy}
                title={t("เปิดหน้าต่างใหญ่ จัดการรูปเป็นตาราง (ค้นหา · ลากสลับลำดับ · แก้ทุกช่อง)", "Open a large window to manage images as a table (search · drag to reorder · edit everything)")}
                className="mb-2 w-full rounded-lg border border-violet-300 bg-violet-50 py-2.5 text-sm font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-60">
                <Icon value="i:photo" className="mr-1" />{t("จัดการรูป", "Manage images")}
              </button>
              <button type="button" onClick={() => void startNest()} disabled={!!run?.running || !!busy}
                className="w-full rounded-lg bg-violet-600 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60">
                {run?.running ? t("กำลังจัดเรียง…", "Nesting…") : run ? t("จัดเรียงใหม่", "Nest again") : t("จัดเรียง", "Nest")}
              </button>
              <div className="mt-1 text-center text-[11px] text-slate-400">
                {settings.layout === "rows" ? t("เรียงเป็นแถว — คำนวณเสร็จทันที", "Rows — calculated instantly")
                  : settings.time_limit_s > 0 ? t(`คิดนานสุด ${settings.time_limit_s} วินาที (ถ้าไม่ดีขึ้นแล้วจะหยุดก่อนเอง)`, `Thinks for up to ${settings.time_limit_s} s (stops early once it stops improving)`)
                    : t("จัดแบบเร็ว (ไม่ค้นหาแบบที่ดีกว่า)", "Quick layout (no search for a better one)")}
              </div>
            </div>
          )}
        </aside>

        <main className="min-w-0 flex-1 space-y-3">
          <HelperSetupCard status={helper} onRecheck={() => void recheck()} />
          {busy && <div className="rounded-lg bg-slate-800 px-4 py-2 text-sm text-white"><Icon value="i:hourglass" className="mr-1" />{busy}</div>}
          {run?.error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{run.error}</div>}
          {stale && <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
            {t("ค่าตั้งหรือไฟล์เปลี่ยนไปหลังจัดเรียง — ผลบนจอยังเป็นของเดิม กด “จัดเรียงใหม่” เพื่ออัปเดต", "Settings or files changed after nesting — the result on screen is still the old one. Press “Nest again” to update")}
          </div>}
          {!stale && !!run?.job?.warnings?.length && (
            <ul className="list-disc rounded-lg border border-amber-200 bg-amber-50 py-2 pl-8 pr-4 text-sm text-amber-800">
              {run.job.warnings.map((w, k) => <li key={k}>{w}</li>)}
            </ul>
          )}

          {yardInfo && (
            <div className="rounded-xl border border-violet-200 bg-violet-50/60 px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <div>
                  <div className="text-xs text-violet-700">{t("ต้องใช้ทั้งหมด", "Total needed")}</div>
                  <div className="text-2xl font-semibold text-violet-900">{fmtYards(yardInfo.billed, lang)}</div>
                </div>
                {yardInfo.price != null && (
                  <div className="text-right">
                    <div className="text-xs text-violet-700">{t("ราคาโดยประมาณ", "Estimated price")}</div>
                    <div className="text-lg font-semibold text-violet-900">฿{fmt(yardInfo.price, yardInfo.price % 1 ? 2 : 0, lang)}</div>
                  </div>
                )}
              </div>
              <div className="mt-1 text-xs text-violet-800/80">{yardInfo.detail}</div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {[
              [t("ยาวที่ใช้", "Length used"), summary ? `${fmtLen(summary.used_length_mm, u, lang)}${summary.sheets.length > 1 ? ` · ${t(`${summary.sheets.length} แผ่น`, `${summary.sheets.length} sheets`)}` : ""}` : "—"],
              [t("ใช้พื้นที่", "Utilization"), summary ? `${fmt(summary.utilization, 1, lang)}%` : "—"],
              summary?.fill_mode ? [t("เติมเพิ่ม", "Filled extra"), t(`${summary.filled} ชิ้น`, `${summary.filled} pcs`)]
                : [t("ประหยัดกว่าเรียงแบบกรอบ", "Saved vs. rectangles"), summary?.saving == null ? "—" : `${fmt(summary.saving, 1, lang)}%`],
              [t("วางแล้ว", "Placed"), summary ? `${summary.placed}/${summary.total}` : "—"],
            ].map(([label, value], k) => (
              <div key={k} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                <div className="text-xs text-slate-500">{label}</div>
                <div className="text-lg font-semibold text-slate-900">{value}</div>
              </div>
            ))}
          </div>

          {summary && !stale && !run?.running && sheets && parts.length > 0 && (
            <JobSummary parts={parts} titles={(run?.keys ?? []).map((k) => items.find((x) => x.key === k)?.title ?? "")}
              perPart={summary.per_part ?? []} sheets={sheets} unit={u} yardsText={yardInfo ? fmtYards(yardInfo.billed, lang) : undefined} />
          )}

          {run?.running && (
            <div className="flex items-center gap-3 rounded-lg border border-violet-200 bg-violet-50 px-4 py-2 text-sm text-violet-800">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-violet-300 border-t-violet-700" />
              <span className="flex-1">{progressText}</span>
              <button type="button" className="underline" onClick={() => void helperApi(`/api/jobs/${run.hid}/stop`, lang, { method: "POST" }).catch(() => {})}>
                {t("พอแล้ว ใช้ผลนี้", "Good enough, use this")}
              </button>
            </div>
          )}

          {sheets && parts.length > 0 && jobSettings ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                {sheets.length > 1 && sheets.map((_, i) => (
                  <button key={i} type="button" onClick={() => { setSheetIdx(i); setSelected(null); }}
                    className={`rounded-lg border px-2.5 py-1 ${i === idx ? "border-violet-400 bg-violet-50 font-semibold text-violet-700" : "border-slate-300"}`}>
                    {t(`แผ่น ${i + 1}`, `Sheet ${i + 1}`)}
                  </button>
                ))}
                <span className="flex-1" />
                {selected != null && done && (
                  <button type="button" onClick={rotateSelected} className="rounded-lg border border-slate-300 px-2.5 py-1">{t("หมุน 90°", "Rotate 90°")}</button>
                )}
                {done && <span className="text-slate-400">{t("ลากชิ้นเพื่อขยับเอง · ลูกศรขยับทีละ 0.5 mm · R หมุน", "Drag pieces to move them · arrow keys move 0.5 mm · R rotates")}</span>}
                <span>{t("พื้น", "Background")}</span>
                {BG.map(([c, th, en]) => (
                  <button key={c} type="button" title={t(th, en)} aria-label={t(th, en)} onClick={() => setBg(c)}
                    className={`h-5 w-5 rounded-full border ${bg === c ? "ring-2 ring-violet-500 ring-offset-1" : "border-slate-300"}`} style={{ background: c }} />
                ))}
                {jobSettings.header && (
                  <label className="flex items-center gap-1" title={t("ติ๊กออก = ซ่อนข้อความหัวงานทั้งบนจอและในไฟล์ (ไม่ต้องจัดเรียงใหม่)", "Untick = hide the header text on screen and in the file (no need to nest again)")}>
                    <input type="checkbox" checked={settings.header_text} onChange={(e) => patchSettings({ header_text: e.target.checked })} />
                    {t("ข้อความหัวงาน", "Header text")}
                  </label>
                )}
                <label className="flex items-center gap-1"><input type="checkbox" checked={showSpacing} onChange={(e) => setShowSpacing(e.target.checked)} />{t("แสดงระยะห่าง", "Show spacing")}</label>
                <button type="button" aria-label={t("ซูมออก", "Zoom out")} onClick={() => setZoom((z) => Math.max(0.3, z / 1.4))} className="h-7 w-7 rounded border border-slate-300">−</button>
                <button type="button" onClick={() => setZoom(1)} className="h-7 rounded border border-slate-300 px-2">{t("พอดี", "Fit")}</button>
                <button type="button" aria-label={t("ซูมเข้า", "Zoom in")} onClick={() => setZoom((z) => Math.min(8, z * 1.4))} className="h-7 w-7 rounded border border-slate-300">+</button>
              </div>
              {summary?.sheets[idx]?.header && (
                <div className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm">
                  <b>{summary.sheets[idx].header[0]}</b><br /><span className="text-slate-600">{summary.sheets[idx].header[1]}</span>
                </div>
              )}
              <SheetView parts={parts} placements={sheets[idx] ?? []} width={jobSettings.sheet_width_mm} height={sheetH}
                roll={jobSettings.sheet_height_mm == null} margin={jobSettings.margin_mm} cutContour={jobSettings.cut_contour}
                header={header} bg={bg} showSpacing={showSpacing} zoom={zoom} running={!!run?.running}
                closePairs={closePairs} outside={outside} selected={selected} onSelect={setSelected} onMove={movePiece}
                rollText={t("ม้วนต่อ — ลากชิ้นลงมาได้ ความยาวแผ่นจะยืดตาม", "Roll continues — drag pieces down here and the sheet gets longer")} />
              {check && (check.close.length > 0 || check.outside.length > 0) && (
                <div className="flex flex-wrap gap-2 text-xs">
                  {check.close.length > 0 && <span className="rounded bg-red-50 px-2 py-1 text-red-700">
                    {t(`ชิดกันเกินระยะ ${check.close.length} คู่ — ใกล้สุด ${fmtLen(Math.min(...check.close.map((c) => c.gap_mm)), u, lang, u === "cm" ? 3 : 2)} (ตั้งไว้ ${fmtLen(jobSettings.spacing_mm, u, lang)})`,
                      `${check.close.length} pair(s) closer than the spacing — closest ${fmtLen(Math.min(...check.close.map((c) => c.gap_mm)), u, lang, u === "cm" ? 3 : 2)} (set to ${fmtLen(jobSettings.spacing_mm, u, lang)})`)}
                  </span>}
                  {check.outside.length > 0 && <span className="rounded bg-amber-50 px-2 py-1 text-amber-700">{t(`เลยขอบแผ่น ${check.outside.length} ชิ้น`, `${check.outside.length} pcs over the sheet edge`)}</span>}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!done || !!busy} onClick={() => exportFiles("pdf")}
                  className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">{t("ดาวน์โหลด PDF", "Download PDF")}</button>
                {canRun && (
                  <button type="button" disabled={!done || !!busy || stale} onClick={() => setPublishOpen(true)}
                    title={stale ? t("ค่าตั้งเปลี่ยนหลังจัดเรียง — จัดเรียงใหม่ก่อนส่ง", "Settings changed after nesting — nest again before sending") : undefined}
                    className="rounded-lg border border-violet-300 bg-violet-50 px-4 py-2 text-sm font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-50">
                    <Icon value="i:package-export" className="mr-1" />{pub.published_at ? t("ส่งเข้าคลังใหม่", "Send to library again") : t("ส่งเข้าคลังงานพิมพ์", "Send to print library")}
                  </button>
                )}
                <button type="button" disabled={!done || !!busy} onClick={() => exportFiles("eps")} className="rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-50">EPS</button>
                <button type="button" disabled={!done || !!busy} onClick={() => exportFiles("report")} className="rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-50">{t("รายงาน", "Report")}</button>
                <button type="button" disabled={!done || !!busy} onClick={() => exportFiles("folder")} className="rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-50">{t("เปิดโฟลเดอร์ไฟล์", "Open output folder")}</button>
                <span className="flex-1" />
                <button type="button" disabled={!done} onClick={() => setConfirm({ kind: "reset" })} className="rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-50">{t("คืนค่าที่ระบบจัด", "Reset to computed layout")}</button>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
              <div className="text-base font-medium text-slate-700">{t("เริ่มจากเพิ่มลายทางซ้าย", "Start by adding artwork on the left")}</div>
              <div className="mt-1 text-sm text-slate-500">{t("เลือกลายจากคลัง หรือลากไฟล์ PNG · ใส่จำนวนและขนาด แล้วกด “จัดเรียง” — ผลจะขึ้นตรงนี้",
                "Pick artwork from the library or drop PNG files · enter quantities and sizes, then press “Nest” — the result appears here")}</div>
            </div>
          )}
          {canRun && (
            <SaveBar dirty={dirty} saving={saving} error={saveError} savedAt={savedAt} onSave={save} onDiscard={jobId ? discard : undefined}
              saveLabel={t("💾 บันทึกงาน", "💾 Save job")}
              note={t("บันทึกค่าตั้ง + รายการลาย + ผลล่าสุด (ไฟล์ PNG อยู่ในเครื่องนี้)", "Saves settings, artwork list and the latest result (PNG files stay on this computer)")} />
          )}
        </main>
      </div>

      {run && sheets && (
        <PublishModal open={publishOpen} onClose={() => setPublishOpen(false)} jobName={name} printTypes={printTypes}
          defaultPrintTypeId={printTypeId} helperVersion={helper.state === "ready" ? helper.version : null} hid={run.hid} sheets={sheets}
          headerText={settings.header_text} publishedAt={pub.published_at} ensureSaved={ensureSaved} buildMeta={buildMeta} onPublished={onPublished}
          warn={check && (check.close.length || check.outside.length)
            ? t("มีชิ้นที่ชิดเกินระยะหรือเลยขอบแผ่น — งานจริงอาจชนกันหรือพิมพ์ตกขอบ", "Some pieces are too close or over the sheet edge — the print may overlap or run off the edge") : null} />
      )}
      {cardOpen && pub.asset_id && <AssetDetailPopup assetId={pub.asset_id} onClose={() => setCardOpen(false)} />}
      <ERPModal open={!!sizeSave} onClose={() => { if (!sizeSave?.saving) setSizeSave(null); }} size="sm"
        title={t("บันทึกเป็นไซส์ในคลัง", "Save as a library size")}
        description={t("ไซส์นี้จะไปอยู่ในลายนี้ที่คลังไฟล์กลาง — งานต่อไปเลือกจาก “ไซส์จากคลัง…” ได้เลย", "This size is added to the artwork in the central library — pick it from “Library size…” next time")}
        footer={<div className="flex justify-end gap-2">
          <button type="button" onClick={() => setSizeSave(null)} disabled={sizeSave?.saving} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => void confirmSaveSize()} disabled={sizeSave?.saving}
            className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-60">
            {sizeSave?.saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึกเข้าคลัง", "Save to library")}
          </button>
        </div>}>
        {sizeSave && (
          <div className="space-y-3 text-sm">
            <label className="block">
              <span className="mb-1 block text-xs text-slate-500">{t("ชื่อไซส์ (เช่น XS, M, 10 cm)", "Size name (e.g. XS, M, 10 cm)")}</span>
              <input autoFocus value={sizeSave.label} maxLength={40} onChange={(e) => setSizeSave({ ...sizeSave, label: e.target.value })}
                onKeyDown={(e) => { if (e.key === "Enter") void confirmSaveSize(); }}
                className="h-9 w-full rounded-lg border border-slate-300 px-3" placeholder="XS" />
            </label>
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
              {t(`กว้าง ${sizeSave.w} × สูง ${sizeSave.h} cm`, `W ${sizeSave.w} × H ${sizeSave.h} cm`)}
              {items.find((x) => x.key === sizeSave.key)?.piece && (
                <div className="mt-1 text-[11px] text-slate-500">{t("ขนาดของภาพเต็ม (ก่อนแยกชิ้น)", "Size of the whole image (before splitting)")}</div>
              )}
            </div>
          </div>
        )}
      </ERPModal>
      <ERPModal open={itemsBig} onClose={() => setItemsBig(false)} size="xl" defaultExpanded
        title={`${t("จัดการรูป", "Manage images")} · ${t(`${items.length} ลาย · ${items.reduce((a, i) => a + i.qty, 0)} ชิ้น`, `${items.length} designs · ${items.reduce((a, i) => a + i.qty, 0)} pcs`)}`}
        description={t("แก้ได้ทุกช่องเหมือนการ์ด · ลาก ⠿ เพื่อสลับลำดับ · ลากไฟล์ PNG มาวางที่แถวเพื่อใส่ไฟล์", "Edit everything as on the cards · drag ⠿ to reorder · drop a PNG on a row to attach it")}
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setItemsBig(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">{t("เสร็จ", "Done")}</button>
            {canRun && (   // ปิดหน้าต่างแล้วจัดเรียงเลย (ผลขึ้นในหน้าหลัก)
              <button type="button" onClick={() => setConfirm({ kind: "nest" })} disabled={!!run?.running || !!busy}
                className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60">
                {run?.running ? t("กำลังจัดเรียง…", "Nesting…") : run ? t("จัดเรียงใหม่", "Nest again") : t("จัดเรียง", "Nest")}
              </button>
            )}
          </div>
        }>
        <ItemsPanel variant="table" items={items} infos={infos} missing={missing} previews={previews} settings={settings} resultByKey={resultByKey}
          busy={!!busy} onChange={setItems} onAttach={attachFile} onAddFiles={addFiles} onPickLibrary={() => setPickerOpen(true)}
          canSplit={canSplit} onSplit={setSplitKey} onMergeBack={mergeBack}
              cloud={cloud} onLibrarySize={applyLibrarySize} librarySizeOf={canRun ? librarySizeOf : () => null} onSaveSize={openSaveSize}
              missWhy={missWhy} cloudReady={cloudVer} helperVersion={helper.state === "ready" ? helper.version : null} helperState={helper}
              onDrivePick={canRun ? (key) => setDrivePick(items.find((x) => x.key === key) ?? null) : undefined}
              cardBusy={cardBusy} canCard={canCard && canRun} onKeepCard={(key) => void keepToLibrary(key)} onManageCard={setManageId}
              artworkBar={canCard && canRun ? <ArtworkBar value={artTarget} onChange={changeTarget} /> : null} />
      </ERPModal>
      {drivePick?.asset_id && (
        <DrivePrintPicker assetId={drivePick.asset_id} title={drivePick.piece?.parent.title || drivePick.title}
          onClose={() => setDrivePick(null)} onPicked={(f) => onDrivePicked(drivePick, f)} />
      )}
      {splitItem && splitInfo && (
        <SplitModal open onClose={() => setSplitKey(null)} item={splitItem} info={splitInfo} scale={scaleOf(splitItem, splitInfo)}
          initial={splitInitial} saved={!!savedSplit} canRemember={!!splitItem.asset_id && canRun} unit={settings.unit}
          onApply={(res, params, qtys, remember) => applySplit(splitItem.key, res, params, qtys, remember)}
          onForget={() => forgetSplit(splitItem.asset_id!)} />
      )}
      {manageId && (   // หน้ารายละเอียดไฟล์ตัวเดียวกับคลังไฟล์กลาง (ของกลาง) — แก้แล้วแถวตาม
        <AssetDetailPopup assetId={manageId} onChanged={() => void syncCard(manageId)}
          onClose={() => { void syncCard(manageId); setManageId(null); }} />
      )}
      <AssetPicker open={pickerOpen} onClose={() => setPickerOpen(false)} multiple typeFilter="image" defaultSource="artwork"
        title={t("เลือกลายจากคลัง Artwork", "Pick artwork from the library")}
        onSelect={(assets) => { addFromLibrary(assets); setPickerOpen(false); }} />
      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        variant={confirm?.kind === "reset" ? "danger" : "default"}
        title={confirm?.kind === "reset" ? t("คืนค่าที่ระบบจัด", "Reset to computed layout")
          : confirm?.kind === "nest" ? (run ? t("จัดเรียงใหม่เลยไหม?", "Nest again now?") : t("เริ่มจัดเรียงเลยไหม?", "Start nesting now?"))
          : t("มีชิ้นที่ชิดเกินหรือเลยขอบ", "Some pieces are too close or over the edge")}
        message={confirm?.kind === "reset"
          ? t("ตำแหน่งที่ลากแก้เองทั้งหมดจะถูกยกเลิก กลับไปใช้ผลที่ระบบจัดให้", "Every piece you moved by hand goes back to the computed layout")
          : confirm?.kind === "nest" ? nestConfirmText()
          : t("ถ้าส่งออกตอนนี้ งานจริงอาจชนกันหรือพิมพ์ตกขอบ ต้องการส่งออกต่อหรือไม่?", "If you export now, pieces may overlap or print off the edge. Export anyway?")}
        confirmText={confirm?.kind === "reset" ? t("คืนค่า", "Reset") : confirm?.kind === "nest" ? (run ? t("จัดเรียงใหม่", "Nest again") : t("จัดเรียง", "Nest")) : t("ส่งออกต่อ", "Export anyway")}
        cancelText={t("ยกเลิก", "Cancel")}
        onConfirm={() => {
          const c = confirm;
          setConfirm(null);
          if (c?.kind === "reset") {
            setRun((prev) => prev?.base ? { ...prev, edit: structuredClone(prev.base), check: null } : prev);
            requestCheck(0);
          } else if (c?.kind === "nest") {   // จากหน้าต่างจัดการรูป: ปิดหน้าต่างแล้วจัดเรียง (ผลขึ้นหน้าหลัก)
            setItemsBig(false);
            void startNest();
          } else if (c?.kind === "export") void doExport(c.what);
        }}
      />
    </StandaloneShell>
  );
}
