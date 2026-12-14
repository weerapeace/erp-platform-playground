"use client";

// ============================================================
// TaskDetailDrawer (ของกลางในโมดูล) — งานเต็ม: สถานะ/คืบหน้า/ข้อมูล/subtask/คอมเมนต์/ไฟล์/เปลี่ยนสถานะ
// ใช้ที่: หน้า /tasks และ drawer การ์ดงานบน Campaign Canvas
// ============================================================

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ERPInput, ERPSelect } from "@/components/form";
import { UserPicker, ParentSkuPicker } from "@/components/pickers";
import type { UserPickerValue } from "@/components/pickers";
import { MultiUserPicker } from "./multi-user-picker";
import { ImageAttach, uploadResizedImage } from "@/components/image-attach";
import { RichTextEditor } from "@/components/rich-text";
import dynamic from "next/dynamic";
// drawer สินค้ากลาง — กด Parent SKU แล้วเปิดดูได้ · dynamic กัน import วน
const MasterRecordDrawer = dynamic(() => import("@/components/master-crud").then((m) => m.MasterRecordDrawer), { ssr: false });
// ปุ่ม "ดูรูป" — รูปทั้งหมดของงานแบ่งกลุ่ม (ดูอย่างเดียว) · โหลดเฉพาะตอนกด
const TaskImagesViewer = dynamic(() => import("./task-images-viewer").then((m) => m.TaskImagesViewer), { ssr: false });
// ปุ่ม "ตรวจเร็ว" — แผงตรวจสินค้า (Description/สี/ราคา/รูป + ตัวเช็ก) + อนุมัติ/ตีกลับ · โหลดเฉพาะตอนกด
const TaskQuickCheck = dynamic(() => import("./task-quick-check").then((m) => m.TaskQuickCheck), { ssr: false });
import { Icon } from "@/components/icon";
import { ImageInput } from "@/components/image-input";
import { ConfirmDialog, DrawerShell } from "@/components/modal";
import { PublishModal } from "./publish-modal";
import { TeamFill } from "./team-picker";
import { useDrawerResize } from "@/lib/use-drawer-resize";
import { useMediaQuery } from "@/lib/use-media-query";
import { useDrawerTheme, DrawerThemeButton, drawerZoom, isHidden, densityPad, densityGap, drawerBgStyle, subCardBgStyle, orderedKeys, accentCss, btnBg, progressBg, dividerColorOf } from "./drawer-theme";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { SubtaskManager } from "./subtask-manager";
import { TaskDirectPanel, isTaskDirectPanelOn } from "./direct-edit-panel";
import { useProductModeCfg } from "./product-edit-mode";
import { TaskParentBox } from "./task-parent-box";
import { FileHistoryBox } from "./file-history-view";
import { WorkJobLinkBox } from "./work-job-link-box";
import { StudioLinkBox } from "./studio-link-box";
import { AssigneeAvatar, AssigneeChip } from "./assignee-avatar";
import { taskTypeLabel, useCreativeOptions } from "./use-options";
import { PlatformChip } from "./platform-chip";
import { TaskPlatformListing, usePlatformListedStatus } from "./task-platform-listing";
import { TaskReadinessBar } from "./task-readiness-bar";
import { waitingListing, WAIT_LISTING_LABEL } from "@/lib/task-review-flow";
import type { FieldFocusTarget } from "@/lib/field-focus";
import { TaskPhotoShots } from "./task-photo-shots";

import { TaskBriefPane, taskBriefUrl, useTaskBriefCounts } from "./task-reference-board";
import { useUserPref } from "@/lib/use-user-pref";
import { TaskDetailsChecklist, useTaskChecklistCount } from "./task-details-checklist";
import Link from "next/link";
import { copyText } from "@/components/copy-button";
import { Popover } from "@/components/popover";
import { sanitizeRichHtml } from "@/lib/sanitize-html";
import { TaskContentTab } from "./task-content-tab";
import { HoverImage } from "@/components/hover-image";
import { InfoHint } from "@/components/info-hint";
import { DriveFolderModal } from "./drive-folder-modal";
import { runBgJob } from "@/lib/bg-jobs";
import { r2ImageUrl } from "@/lib/r2-image";
import { statusMeta, transitionsFrom, isTerminal, useCreativeStatuses } from "./use-statuses";
import { applyTaskTransition } from "./task-actions";
import { StatusBadge, PriorityBadge } from "./task-badges";
import { askConfirm } from "@/components/modal/ask-dialog";
import { type PushToast } from "@/components/toast";
import { BrandSelect } from "@/components/brand-select";
import { PlanLinkedBadge } from "@/components/team-plan/linked-badge";
import {
  PRIORITY_META, APPROVAL_META, ASSET_META, isOverdue, priorityLabel, approvalLabel, assetLabel,
  getTask, updateTask, claimTask, addComment, updateComment, deleteComment, addAttachment, deleteAttachment, syncTaskDrive,
  type TaskDetail, type CreativeTask, type CreativePriority, type Campaign, type BrandOption, type SubtaskAssignee,
} from "./data";

type ToastFn = PushToast;   // ชนิดกลาง (components/toast)
const priorityOptions = () => (Object.keys(PRIORITY_META) as CreativePriority[]).map((k) => ({ value: k, label: priorityLabel(k) }));
// ผู้รับผิดชอบ (หลายคน) จัดการแยกที่ MultiAssigneeField ในโหมดดู — ฟอร์มแก้ไขเต็มไม่มี assignee แล้ว (กันรีเซ็ตหลายคน)
type EditForm = { task_type: string; priority: CreativePriority; brand_id: string; due_date: string; platforms: string[] };

// ป้ายสถานะ/ความสำคัญ ย้ายไป ./task-badges (ไฟล์เล็ก) — re-export ไว้ให้ที่ import เดิมยังใช้ได้
export { StatusBadge, PriorityBadge };

// QuickField — คลิกที่ค่า → แก้ตรงนั้นทันที (เซฟอัตโนมัติ) · ไม่ active = แสดงค่าอ่านอย่างเดียว + ✎ ตอน hover
function QuickField({ label, value, dot, highlight, active, onOpen, onClose, editor }: {
  label: string; value: string | null | undefined; dot?: string | null; highlight?: boolean;
  active: boolean; onOpen: () => void; onClose: () => void; editor: ReactNode;
}) {
  const t = useT();
  if (active) {
    return (
      <div className="min-w-0">
        <p className="text-xs text-slate-400 mb-0.5">{label}</p>
        <div className="flex items-start gap-1">
          <div className="flex-1 min-w-0">{editor}</div>
          <button type="button" onClick={onClose} title={t("ปิด", "Close")} className="text-slate-300 hover:text-slate-600 text-xs shrink-0 mt-2">✕</button>
        </div>
      </div>
    );
  }
  // แบบกะทัดรัด (เจ้าของเลือก 2026-11-21): หัวข้อซ้าย · ค่าขวา บรรทัดเดียว
  return (
    <button type="button" onClick={onOpen} title={t("คลิกเพื่อแก้", "Click to edit")} className="w-full min-w-0 text-left group rounded-md -mx-1 px-1 py-1 hover:bg-violet-50/60 transition-colors flex items-baseline gap-2">
      <p className="w-[76px] shrink-0 text-[11px] text-slate-400 truncate">{label}</p>
      <p className={`min-w-0 flex-1 text-sm font-medium flex items-center gap-1.5 ${highlight ? "text-red-600" : "text-slate-800"}`}>
        {dot && value && <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: dot || "#cbd5e1" }} />}
        {highlight && "⚠ "}<span className="truncate">{value || "—"}</span>
        <span className="text-[10px] text-violet-400 opacity-0 group-hover:opacity-100 shrink-0">✎</span>
      </p>
    </button>
  );
}

// ผู้รับผิดชอบงานหลัก "หลายคน" (m2m) = ตั้งเอง ∪ คนเริ่มงานย่อย · คลิกเพื่อแก้ (เฉพาะ ผจก./คนสร้างงาน)
function MultiAssigneeField({ list, canEdit, onSave }: { list: SubtaskAssignee[]; canEdit: boolean; onSave: (ids: string[]) => void }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState<UserPickerValue | null>(null);
  const ids = list.map((a) => a.id);
  return (
    <div className={`min-w-0 ${editing ? "" : "flex items-center gap-2"}`}>
      <p className={editing ? "text-xs text-slate-400 mb-0.5" : "w-[76px] shrink-0 text-[11px] text-slate-400"}>{t("ผู้รับผิดชอบ", "Assignees")}</p>
      {!editing ? (
        <button type="button" onClick={() => canEdit && setEditing(true)} title={canEdit ? t("คลิกเพื่อแก้", "Click to edit") : undefined}
          className={`min-w-0 flex-1 text-left group rounded-md -mx-1 px-1 py-0.5 ${canEdit ? "hover:bg-violet-50/60" : "cursor-default"} transition-colors`}>
          {list.length ? (
            <span className="flex flex-wrap items-center gap-1">{list.map((a) => <AssigneeChip key={a.id} a={a} />)}
              {canEdit && <span className="text-[10px] text-violet-400 opacity-0 group-hover:opacity-100">✎</span>}</span>
          ) : <span className="text-sm text-slate-300">— {canEdit && <span className="text-[10px] text-violet-400">✎</span>}</span>}
        </button>
      ) : (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {list.map((a) => (
              <span key={a.id} className="inline-flex items-center gap-1 text-xs rounded-full pl-0.5 pr-1.5 py-0.5" style={{ background: (a.color || "#8b5cf6") + "1f" }}>
                <AssigneeAvatar a={a} size={18} /><span className="text-slate-700">{a.label}</span>
                <button onClick={() => onSave(ids.filter((x) => x !== a.id))} className="text-slate-400 hover:text-red-500">✕</button>
              </span>
            ))}
            {list.length === 0 && <span className="text-xs text-slate-400">{t("ยังไม่มี", "None")}</span>}
          </div>
          <div className="flex items-center gap-1.5">
            <div className="flex-1 min-w-0"><UserPicker value={adding} onChange={(v) => { if (v && !ids.includes(v.id)) onSave([...ids, v.id]); setAdding(null); }} disableCreate /></div>
            <TeamFill onPick={(members) => { const fresh = members.map((m) => m.id).filter((mid) => !ids.includes(mid)); if (fresh.length) onSave([...ids, ...fresh]); }} />
          </div>
          <button onClick={() => setEditing(false)} className="text-[11px] text-slate-500 hover:underline">{t("เสร็จ", "Done")}</button>
        </div>
      )}
    </div>
  );
}

const NO_PARENTS: { id: string; code: string | null; name?: string | null }[] = [];
const DESC_TABS = ["text", "board", "shots", "notes", "refs"] as const;
type DescTab = (typeof DESC_TABS)[number];

export function TaskDetailDrawer({ taskId, brands = [], campaigns = [], onClose, onChanged, onMove, onDelete, pushToast }: {
  taskId: string; brands?: BrandOption[]; campaigns?: Campaign[];
  onClose: () => void; onChanged: () => Promise<void> | void;
  onMove: (t: CreativeTask, toKey: string) => Promise<void>;
  onDelete: (id: string) => void;
  pushToast: ToastFn;
}) {
  const { taskTypes, platforms: platformOpts } = useCreativeOptions();
  const { user, can } = useAuth();
  const { statuses: allStatuses } = useCreativeStatuses();   // รายการสถานะทั้งหมด (สำหรับ admin ตั้งอิสระ)
  const t = useT();
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [busy, setBusy] = useState(false);
  // 🏬 ผลลงร้านสด จากแถบความพร้อม → ป้าย "รอลงสินค้า" ข้างสถานะ (undefined = ยังไม่โหลด ใช้ค่าที่จดไว้ในงาน)
  const [listingLive, setListingLive] = useState<{ done: number; total: number } | null | undefined>(undefined);
  useEffect(() => { setListingLive(undefined); }, [taskId]);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveModalOpen, setDriveModalOpen] = useState(false);   // popup ยืนยันก่อนสร้างโฟลเดอร์ (เฟส B)
  const [commentText, setCommentText] = useState("");
  const [mentionUsers, setMentionUsers] = useState<UserPickerValue[]>([]);   // แจ้งเตือนถึงใครบ้างเมื่อส่งคอมเมนต์
  const [mentionAdding, setMentionAdding] = useState<UserPickerValue | null>(null);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkDel, setLinkDel] = useState<{ id: string; name: string } | null>(null);   // ลิงก์แนบที่กำลังจะลบ (ถามยืนยันก่อน)
  const [cmtEdit, setCmtEdit] = useState<{ id: string; body: string } | null>(null);   // คอมเมนต์ที่กำลังแก้
  const [cmtDelAsk, setCmtDelAsk] = useState<string | null>(null);                      // คอมเมนต์ที่ถามยืนยันลบ
  const [cmtBusy, setCmtBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [ef, setEf] = useState<EditForm | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);   // ยืนยันก่อนลบงาน
  const [publishToKey, setPublishToKey] = useState<string | null>(null);   // เปิด PublishModal เมื่อกด "เผยแพร่"
  const [qf, setQf] = useState<string | null>(null); // ฟิลด์ที่กำลัง quick edit
  const [descEdit, setDescEdit] = useState<string | null>(null); // null=ไม่แก้ · string=กำลังแก้รายละเอียด
  const [openParentId, setOpenParentId] = useState<string | null>(null); // เปิด drawer Parent SKU
  const [parentFocus, setParentFocus] = useState<FieldFocusTarget | null>(null); // 🎯 กดข้อที่ขาด → พาไปช่องนั้น (lib/field-focus)
  const openParentAt = (pid: string, target?: FieldFocusTarget) => { setParentFocus(target ?? null); setOpenParentId(pid); };
  const [imagesOpen, setImagesOpen] = useState(false); // ป๊อปดูรูปอย่างเดียว (แบ่งกลุ่ม Parent/SKU/Description/คอนเทนต์)
  const [quickOpen, setQuickOpen] = useState(false);   // แผงตรวจสินค้าเร็ว (ดูอย่างเดียว + อนุมัติ/ตีกลับ)
  // แท็บเนื้องาน: รายละเอียดงาน · กระดานบรีฟ · รูปที่ต้องถ่าย · โน้ตอ้างอิง · Reference (เจ้าของสั่ง 2026-11-30 รวมเป็นแถวเดียว · จำแท็บล่าสุดต่อคน)
  const [descTabRaw, setDescTab] = useUserPref<DescTab>("task_drawer_tab", "text", (r) => (typeof r === "string" && (DESC_TABS as readonly string[]).includes(r) ? r as DescTab : null));
  const [shotSum, setShotSum] = useState<{ done: number; total: number } | null>(null);
  // รายละเอียดงาน: สลับ ข้อความ | เช็กลิสต์ (เจ้าของเลือก 2026-11-30 แบบ A) · ยังไม่กดเลือก: มีเช็กลิสต์แต่ไม่มีข้อความ → เปิดที่เช็กลิสต์
  const [checkCount, setCheckSummary] = useTaskChecklistCount(taskId);
  const [detModePick, setDetMode] = useState<"text" | "list" | null>(null);
  useEffect(() => { setDetMode(null); }, [taskId]);
  const [briefCounts, setBriefCounts] = useTaskBriefCounts(taskId, detail?.reference_images?.length ?? 0);
  const onRefCount = useCallback((done: number, total: number) => setBriefCounts((v) => ({ items: v?.items ?? 0, refs: { done, total } })), [setBriefCounts]);
  const [filesOpen, setFilesOpen] = useState<boolean | null>(null);
  const pfStatus = usePlatformListedStatus(detail?.parent_skus ?? NO_PARENTS); // สถานะลงร้าน — ใช้ร่วมแถบ Platform + ความพร้อม // กล่องไฟล์/Drive (null = ตามว่ามีไฟล์ไหม)
  const productModeCfg = useProductModeCfg();   // โหมดแก้ที่สินค้า (กล่อง "สินค้า" ไม่ซ้ำปุ่มดูรูป)
  const [refEdit, setRefEdit] = useState(false);  // เปิดตัวแก้โน้ตอ้างอิง (ใต้รายละเอียดงาน — แท็บอ้างอิงเลิกใช้ 2026-11-21 · กระดาน = กระดานบรีฟ)
  const [refHtml, setRefHtml] = useState("");     // เนื้อหาแท็บอ้างอิง (rich text)
  const [refSaving, setRefSaving] = useState(false);
  const [coverEdit, setCoverEdit] = useState(false); // เปิดช่องตั้งรูปปก
  const [submitNudge, setSubmitNudge] = useState(false); // เด้งเตือนเล็ก ๆ หลังแนบงาน (งานไม่มีงานย่อย) ให้ส่งงานเลย
  const { width: drawerW, startResize } = useDrawerResize("taskDrawerWidth", 900); // ลากปรับความกว้าง (ของกลาง) · กว้างพอโชว์ 2 คอลัมน์
  const { theme: dth, update: dthUpdate } = useDrawerTheme("task");   // ธีม drawer (ต่อคน)
  // ลำดับเริ่มต้นตามที่เจ้าของจัด 2026-11-21 — ซ้าย: รายละเอียด > กระดานบรีฟ > งานย่อย > ความคิดเห็น · ขวา: … > ไฟล์/Drive
  // (ลำดับรวมเป็นชุดเดียว แต่ละคอลัมน์เรียงเฉพาะส่วนของตัวเองด้วย CSS order · ผู้ใช้จัด/ซ่อนเองได้ที่ 🎨)
  const DRAWER_SECTIONS = [
    { key: "desc", label: t("รายละเอียด / โน้ต (ซ้าย)", "Details / notes (left)") }, { key: "board", label: t("กระดานบรีฟ (ซ้าย)", "Brief board (left)") },
    { key: "subtasks", label: t("สินค้าที่เกี่ยวข้อง / งานย่อยเดิม (ซ้าย)", "Related products / old subtasks (left)") }, { key: "comments", label: t("ความคิดเห็น (ซ้าย)", "Comments (left)") },
    { key: "cover", label: t("รูปปก", "Cover") }, { key: "due_date", label: t("กำหนดส่ง", "Due date") },
    { key: "brand", label: t("แบรนด์", "Brand") }, { key: "platform", label: "Platform" },
    { key: "task_type", label: t("ประเภทงาน", "Task type") }, { key: "assignee", label: t("ผู้รับผิดชอบ", "Assignee") },
    { key: "reviewer", label: t("ผู้ตรวจ", "Reviewer") }, { key: "assigned_by", label: t("ผู้มอบหมาย", "Assigned by") },
    { key: "campaign", label: t("แคมเปญ", "Campaign") }, { key: "parent", label: "Parent SKU" },
    { key: "files", label: t("ไฟล์ / Drive", "Files / Drive") },
  ];
  const tSecOrder = orderedKeys(dth, DRAWER_SECTIONS.map((s) => s.key));
  const tOrderOf = (k: string) => tSecOrder.indexOf(k);   // ลำดับส่วนคอลัมน์ขวา (CSS order) ตามที่ผู้ใช้จัด
  const wideScreen = useMediaQuery("(min-width: 860px)");   // จอกว้างพอ (แท็บเล็ตแนวนอน/เดสก์ท็อป)
  const twoCol = drawerW >= 820 && wideScreen;   // กว้างพอ → ซ้าย/ขวาเรียงข้างกัน · มือถือ/แท็บเล็ตแคบ → เรียงบน-ล่าง

  const load = useCallback(async () => {
    setSubmitNudge(false);   // เคลียร์เด้งเตือนทุกครั้งที่โหลดใหม่ (เปลี่ยนงาน/รีเฟรช/หลังส่งงาน)
    try { setDetail(await getTask(taskId)); }
    catch (e) { pushToast("error", `${t("โหลดรายละเอียดไม่สำเร็จ", "Failed to load details")}: ${(e as Error).message}`); }
  }, [taskId, pushToast]);
  useEffect(() => { load(); }, [load]);
  // sync เนื้อหาอ้างอิงตอนเปลี่ยนงาน (ไม่ override ระหว่างพิมพ์)
  useEffect(() => { setRefHtml(detail?.reference_html ?? ""); }, [detail?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const saveRef = async () => { if (!detail) return; setRefSaving(true); try { await updateTask(detail.id, { reference_html: refHtml }); pushToast("success", t("บันทึกอ้างอิงแล้ว", "Reference saved")); setRefEdit(false); await load(); } catch (e) { pushToast("error", (e as Error).message); } finally { setRefSaving(false); } };

  const refresh = async () => { await load(); await onChanged(); };
  // คัดลอกลิงก์งาน = ลิงก์เต็มในระบบ /tasks?task=<id> (หน้างานเปิดลิ้นชักนี้ให้เอง) — เจ้าของขอ 2026-11-21
  const copyTaskLink = async () => {
    if (!detail) return;
    const url = `${window.location.origin}/tasks?task=${encodeURIComponent(detail.id)}`;
    if (await copyText(url)) pushToast("success", t(`คัดลอกลิงก์งาน ${detail.title} แล้ว`, `Copied link to ${detail.title}`));
    else pushToast("error", t("คัดลอกไม่สำเร็จ — ลองใหม่", "Copy failed — try again"));
  };
  const startEdit = () => {
    const d = detail; if (!d) return;
    setEf({ task_type: d.task_type ?? "", priority: d.priority, brand_id: d.brand_id ?? "", due_date: d.due_date ?? "", platforms: d.platforms ?? [] });
    setEditing(true);
  };
  const saveEdit = async () => {
    if (!ef || !detail) return; setBusy(true);
    try {
      await updateTask(detail.id, { task_type: ef.task_type || null, priority: ef.priority, brand_id: ef.brand_id || null, due_date: ef.due_date || null, platforms: ef.platforms });
      setEditing(false); await refresh(); pushToast("success", t("บันทึกแล้ว", "Saved"));
    } catch (e) { pushToast("error", (e as Error).message); } finally { setBusy(false); }
  };

  if (!detail) {
    return (
      <>
        <DrawerShell onClose={onClose} width={drawerW} className="items-center justify-center"><span className="text-slate-400">{t("กำลังโหลด...", "Loading...")}</span></DrawerShell>
      </>
    );
  }
  const d = detail;
  const directOn = isTaskDirectPanelOn(productModeCfg, d);
  const isClosed = isTerminal(d.status);
  // ปุ่ม อนุมัติ/ไม่ผ่าน/ให้แก้ = ตัดสินผลงาน → โชว์เฉพาะผู้มีสิทธิ์ "อนุมัติงาน" (server เช็กซ้ำอีกชั้น)
  const canApproveTask = can("tasks.approve" as Parameters<typeof can>[0]);
  const actions = transitionsFrom(d.status).filter((a) => canApproveTask || !["approve", "reject", "revise"].includes(a.kind));
  // ปุ่ม "ส่งงาน" = การเปลี่ยนสถานะไปข้างหน้า (ไม่ใช่ อนุมัติ/ตีกลับ/บล็อก) — ใช้กับเด้งเตือนหลังแนบงาน
  const forwardAction = actions.find((a) => !["approve", "reject", "revise", "block"].includes(a.kind));
  // สิทธิ์งานย่อย: ผจก./admin = จัดการได้หมด · ผู้ตรวจ = อนุมัติได้ · คนสร้างงาน = แก้ผู้รับผิดชอบได้
  const isManager = user?.role === "admin" || user?.role === "manager";
  const isAdmin = user?.role === "admin";   // ย้อน/ตั้งสถานะอิสระได้เฉพาะ admin
  // + สิทธิ์ "อนุมัติงานย่อย" ที่ติ๊กให้ในหน้าตั้งค่า (เดิมดูแค่ตำแหน่ง → ติ๊กให้แล้วปุ่มก็ไม่ขึ้น ทั้งที่ server ยอม)
  const canApproveSub = isManager || can("task_subtask.approve" as Parameters<typeof can>[0]) || (!!user?.id && (user.id === d.reviewer_id || (d.reviewers ?? []).some((r) => r.id === user.id)));
  const canManageAssignees = isManager || (!!user?.id && user.id === d.created_by);

  const handleMove = async (toKey: string) => { setBusy(true); await onMove(d, toKey); await refresh(); setBusy(false); };
  // เตือน/ห้าม ก่อนเข้าสถานะ (ความพร้อมสินค้า · คอนเทนต์) ย้ายไปของกลาง applyTaskTransition → status-gate-check (2026-11-22)
  //   ตั้งต่อสถานะได้ที่ /tasks/settings?tab=status — ลิ้นชัก/บอร์ด/กระดาน ใช้กฎเดียวกัน
  // admin: บังคับตั้งสถานะใดก็ได้ (force ข้ามกฎ workflow) — บันทึก audit ฝั่ง server
  // ผ่านของกลาง applyTaskTransition → ถ้ายังมีงานย่อยค้างตอนปิดงาน จะถามก่อน (ไม่ปล่อยงานย่อยค้างในคิวตรวจ)
  const handleForceStatus = async (toKey: string) => { setBusy(true); try { if (await applyTaskTransition(d, toKey, { pushToast, force: true })) await refresh(); } finally { setBusy(false); } };
  // แก้/ลบคอมเมนต์ — แก้ได้เฉพาะของตัวเอง · ลบได้ของตัวเอง (แอดมิน/ผู้จัดการลบของคนอื่นได้)
  const saveCommentEdit = async () => {
    if (!cmtEdit || !cmtEdit.body.trim()) return;
    setCmtBusy(true);
    try { await updateComment(d.id, cmtEdit.id, cmtEdit.body.trim()); setCmtEdit(null); await load(); }
    catch (e) { pushToast("error", (e as Error).message); } finally { setCmtBusy(false); }
  };
  const removeComment = async (commentId: string) => {
    setCmtBusy(true);
    try { await deleteComment(d.id, commentId); setCmtDelAsk(null); await load(); }
    catch (e) { pushToast("error", (e as Error).message); } finally { setCmtBusy(false); }
  };
  const sendComment = async () => { if (!commentText.trim()) return; try { await addComment(d.id, commentText.trim(), mentionUsers.map((u) => u.id)); setCommentText(""); setMentionUsers([]); await load(); } catch (e) { pushToast("error", (e as Error).message); } };
  const addLink = async () => { if (!linkUrl.trim()) return; try { await addAttachment(d.id, { kind: "drive_link", label: linkLabel.trim() || undefined, url: linkUrl.trim() }); setLinkLabel(""); setLinkUrl(""); await load(); if ((detail?.subtasks?.length ?? 0) === 0) setSubmitNudge(true); } catch (e) { pushToast("error", (e as Error).message); } };

  const brandSel = brands.find((b) => b.id === d.brand_id);
  const brandColor = brandSel?.color ?? d.brand_color;
  const brandLogo = brandSel?.logo_url ?? null;   // R2 key ของโลโก้แบรนด์ (โชว์ผ่าน /api/r2-image)
  const campaignName = campaigns.find((c) => c.id === d.campaign_id)?.name ?? d.campaign_label;
  // quick edit: เซฟทันที (keepOpen=true สำหรับ multi เช่น Parent SKU ที่เพิ่ม/ลบหลายรอบ)
  const saveQuick = async (patch: Record<string, unknown>, keepOpen = false) => {
    setBusy(true);
    try { await updateTask(d.id, patch); await refresh(); if (!keepOpen) setQf(null); pushToast("success", t("บันทึกแล้ว", "Saved")); }
    catch (e) { pushToast("error", (e as Error).message); }
    finally { setBusy(false); }
  };
  const parentList = d.parent_skus ?? [];
  // แท็บที่จำไว้แต่งานนี้ไม่มี (ไม่ผูก Parent / ซ่อนกระดาน) → กลับไปรายละเอียดงาน
  const descTab: DescTab = (descTabRaw === "shots" && !parentList.length) || ((descTabRaw === "board" || descTabRaw === "refs") && isHidden(dth, "board")) ? "text" : descTabRaw;
  const detMode = detModePick ?? (checkCount && checkCount.total > 0 && !(d.description ?? "").trim() ? "list" : "text");
  // รูปปก: Parent SKU มาก่อน (ถ้ามีรูป ใช้ทับรูปที่อัปเอง) · ไม่มีค่อยใช้รูปที่อัปเอง
  const parentImg = parentList.find((p) => p.image_key)?.image_key ?? null;
  const coverKey = parentImg || d.cover_image_r2_key;
  const coverFromParent = !!parentImg;
  const hasSubtasks = (d.subtasks?.length ?? 0) > 0;
  const fileCount = d.attachments.length + (d.drive_folder_url ? 1 : 0) + (d.final_asset_url ? 1 : 0) + (d.published_url ? 1 : 0);
  const filesOpenEff = filesOpen ?? fileCount > 0;   // ยังไม่มีไฟล์ = พับไว้

  return (
    <>
      {/* โครง drawer กลาง (พื้นหลัง/Esc ปิด/ขึ้นบนสุด) — หัว/เนื้อหาออกแบบเองข้างใน */}
      <DrawerShell onClose={onClose} width={drawerW}>
        {/* แถบสีหลัก (ธีม) */}
        <div className="h-1 shrink-0" style={{ background: accentCss(dth) }} />
        {/* ที่จับลากปรับความกว้าง (ขอบซ้าย) */}
        <div onMouseDown={startResize} title={t("ลากเพื่อปรับความกว้าง", "Drag to resize")} className="absolute left-0 top-0 h-full w-1.5 cursor-ew-resize hover:bg-violet-400/40 active:bg-violet-400/60 z-[60]" />
        {/* header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="min-w-0 flex-1 mr-2">
            <input defaultValue={d.title} title={t("คลิกเพื่อแก้ชื่องาน", "Click to edit task name")}
              onBlur={async (e) => { const v = e.target.value.trim(); if (v && v !== d.title) { try { await updateTask(d.id, { title: v }); await refresh(); } catch (err) { pushToast("error", (err as Error).message); } } }}
              className="text-base font-semibold text-slate-900 w-full bg-transparent border-b border-transparent hover:border-slate-200 focus:border-violet-400 focus:outline-none" />
            <span className="font-mono text-xs text-slate-500">{d.task_no}</span>
            {d.created_by_label && <span className="text-xs text-slate-400 ml-2">· {t("สร้างโดย", "by")} {d.created_by_label}</span>}
            {/* 🔗 งานนี้อยู่ในแผนงานทีมกี่งาน (ผูกจากกระดานแผนงาน) — ไม่มี = ไม่โชว์ */}
            <span className="ml-2 inline-flex align-middle"><PlanLinkedBadge kind="task" id={d.id} className="inline-flex h-6 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100" /></span>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={copyTaskLink} title={t("คัดลอกลิงก์เปิดงานนี้", "Copy link to this task")} className="h-8 px-2 text-xs text-slate-600 hover:bg-slate-100 rounded-md inline-flex items-center gap-1"><Icon name="link" /><span className="hidden sm:inline">{t("ลิงก์", "Link")}</span></button>
            {/* มีสินค้าผูกงาน → ปุ่ม ตรวจเร็ว/ดูรูป อยู่ในกล่อง "สินค้า" แล้ว (ไม่ซ้ำ · 2026-11-22) */}
            {parentList.length === 0 && <button onClick={() => setImagesOpen(true)} title={t("ดูรูปทั้งหมดของงาน (ดูอย่างเดียว)", "View all task images (read-only)")} className="h-8 px-2 text-xs text-slate-600 hover:bg-slate-100 rounded-md inline-flex items-center gap-1"><Icon name="image" />{t("ดูรูป", "Images")}</button>}
            <DrawerThemeButton theme={dth} update={dthUpdate} sections={DRAWER_SECTIONS} />
            {/* admin: ย้อน/ตั้งสถานะอิสระ (เห็นเฉพาะ admin) — อยู่ในเมนู ⋯ */}
            {isAdmin && (
              <Popover align="right" panelClassName="w-72 p-3"
                trigger={(toggle) => <button type="button" onClick={toggle} title={t("เมนูแอดมิน", "Admin menu")} aria-label={t("เมนูแอดมิน", "Admin menu")} className="h-8 w-8 flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100">⋯</button>}>
                {(close) => (
                  <div className="space-y-1.5">
                    <p className="text-xs text-amber-700">🔧 admin · {t("ย้อน/ตั้งสถานะ", "Set status")}</p>
                    <select value={d.status} disabled={busy} onChange={async (e) => { const to = e.target.value; if (to && to !== d.status && (await askConfirm({ title: `${t("เปลี่ยนสถานะเป็น", "Set status to")} "${statusMeta(to).label}"?`, variant: "danger" }))) { close(); handleForceStatus(to); } }} className="w-full h-8 px-2 text-xs border border-amber-200 rounded-lg bg-white">
                      {allStatuses.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                    </select>
                    <p className="text-[11px] text-amber-600">{t("บังคับเปลี่ยน ข้ามกฎ workflow · บันทึกประวัติ", "Force change, bypasses workflow · audited")}</p>
                  </div>
                )}
              </Popover>
            )}
            {!editing && <button onClick={startEdit} className="h-8 px-2 text-xs text-violet-700 hover:bg-violet-50 rounded-md">✏️ {t("แก้ไข", "Edit")}</button>}
            <button onClick={() => setConfirmDel(true)} className="h-8 px-2 text-xs text-red-500 hover:bg-red-50 rounded-md">{t("ลบ", "Delete")}</button>
            <button onClick={onClose} className="h-8 w-8 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100">✕</button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto" style={{ ...drawerBgStyle(dth), zoom: drawerZoom(dth.size) }}>
          {/* บนสุด: สถานะ + ความคืบหน้า (รูปปกย้ายไปคอลัมน์ขวา) */}
          <div className="p-5 pb-4 space-y-4">
            {/* status row */}
            <div className="flex items-center gap-2 flex-wrap">
              <StatusBadge status={d.status} />
              {(() => { const w = waitingListing(listingLive === undefined ? d : { ...d, listing_done: listingLive?.done ?? null, listing_total: listingLive?.total ?? null }); return w ? (
                <span title={t("รายละเอียดครบแล้ว — ลงร้านให้ครบก่อนส่งตรวจ", "Details done — finish listing before review")} className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border border-amber-200 bg-amber-50 text-amber-800">{t(WAIT_LISTING_LABEL.th, WAIT_LISTING_LABEL.en)} {w.done}/{w.total}</span>
              ) : null; })()}
              <PriorityBadge priority={d.priority} />
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${APPROVAL_META[d.approval_status].cls}`}>{t("อนุมัติ", "Approval")}: {approvalLabel(d.approval_status)}</span>
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${ASSET_META[d.asset_status].cls}`}>{assetLabel(d.asset_status)}</span>
            </div>
            {/* ความคืบหน้า = ความพร้อมสินค้า (แถบเดียว · เจ้าของสั่ง 2026-11-22) · ไม่มีสินค้า = % ตามสถานะ */}
            <div>
              {parentList.length > 0 ? (
                <TaskReadinessBar taskId={d.id} taskType={d.task_type} platforms={d.platforms ?? []} parentKey={parentList.map((x) => x.id).join(",")}
                  status={pfStatus} onOpenParent={openParentAt} accent={dth.accent} persist onSaved={() => void onChanged()}
                  taskStatus={d.status} revisionNote={d.status === "revision" ? d.blocker_reason : null} brandId={d.brand_id}
                  onListing={setListingLive}
                  onPickSkus={async (ids) => {
                    // เลือก SKU จากแถบความพร้อม → รวมกับ SKU เดิมของงาน (ไม่ทับของเดิม) · ลงประวัติที่ตัวบันทึกงานกลาง
                    try { await updateTask(d.id, { sku_ids: [...new Set([...(d.skus ?? []).map((x) => x.id), ...ids])] }); await refresh(); return true; }
                    catch { return false; }
                  }}
                  onSubmit={async (steps) => {
                    // 📤 ส่งงาน = ขั้นส่งตรวจเดิม (ผ่านด่านเงื่อนไขเดิม) · เริ่มจากยังไม่เริ่ม = เริ่มงานก่อนแล้วส่งตรวจ
                    setBusy(true);
                    try {
                      let cur = d;
                      for (const st of steps) { if (!(await applyTaskTransition(cur, st, { pushToast }))) return false; cur = { ...cur, status: st as typeof cur.status }; }
                      pushToast("success", t("ส่งงานแล้ว — รอหัวหน้าอนุมัติ", "Submitted — waiting for approval"));
                      await refresh(); return true;
                    } finally { setBusy(false); }
                  }} />
              ) : (<>
                <div className="flex justify-between text-xs text-slate-400 mb-1"><span>{t("ความคืบหน้า (ตามสถานะ)", "Progress (by status)")}</span><span>{d.progress_percent}%</span></div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><div className="h-full" style={{ width: `${d.progress_percent}%`, background: progressBg(dth) }} /></div>
              </>)}
              {d.blocker_status === "blocked" && d.blocker_reason && <p className="text-xs text-red-600 mt-1">⚠ {t("ติดปัญหา", "Blocked")}: {d.blocker_reason}</p>}
            </div>
          </div>

          {/* แท็บ งาน/คอนเทนต์ เลิกใช้ 2026-11-22 (เจ้าของเลือก) — รายการคอนเทนต์อยู่ในกล่องบนแล้ว (เพิ่ม/จากบรีฟ/แนบที่มี/เปลี่ยนสถานะ/เปิดดู) */}
          {/* 2 คอลัมน์: ซ้าย (เนื้องาน ~2/3) · ขวา (ข้อมูล ~1/3) — เรียงข้างกันเมื่อ drawer กว้างพอ */}
          <>
          {/* แถบบนสุด 2 ช่อง: สินค้า | รายการคอนเทนต์ (เจ้าของเลือก 2026-11-22) — จอแคบเรียงบน-ล่าง */}
          <div className={`grid gap-3 px-5 pt-3 pb-1 border-t border-slate-100 ${twoCol ? "grid-cols-2" : "grid-cols-1"}`} style={{ borderColor: dividerColorOf(dth) }}>
            <div className="min-w-0 flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-2.5">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-slate-400">{t("สินค้า", "Product")}</span>
                {/* ตรวจเร็ว (+ ดูรูป เมื่อไม่มีแผงแก้สินค้า ซึ่งมีปุ่มดูรูปในตัว) — ย้ายมาจากหัวลิ้นชัก */}
                {parentList.length > 0 && (
                  <span className="ml-auto inline-flex items-center gap-1">
                    {!directOn && <button type="button" onClick={() => setImagesOpen(true)} className="h-6 px-2 rounded-md border border-slate-200 text-[11px] text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1"><Icon name="image" />{t("ดูรูป", "Images")}</button>}
                    <button type="button" onClick={() => setQuickOpen(true)} title={t("ตรวจสินค้าเร็ว: Description · สี · ราคา · รูป (ดูอย่างเดียว)", "Quick product check: description, colors, prices, images (read-only)")} className="h-6 px-2 rounded-md border border-slate-200 text-[11px] text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1"><Icon name="inspect" />{t("ตรวจเร็ว", "Quick check")}</button>
                  </span>
                )}
              </div>
              {/* 🔁 แก้ที่สินค้าจากหน้างาน (สรุปสิ่งที่แก้ทั้งงาน · ส่งตรวจใช้สถานะงานปกติ) */}
              <TaskDirectPanel task={d} pushToast={pushToast} compact
                canEdit={!isClosed && (canApproveSub || (!!user?.id && (user.id === d.created_by || user.id === d.assignee_id || (d.assignees ?? []).some((a) => a.id === user.id))))}
                canUndo={!isClosed && (canApproveSub || (!!user?.id && (user.id === d.assignee_id || (d.assignees ?? []).some((a) => a.id === user.id))))}
                onAddParent={async (p) => { await updateTask(d.id, { parent_sku_ids: [...(d.parent_skus ?? []).map((x) => x.id), p.id] }); await refresh(); }}
                // 🙋 งานยังไม่มีผู้รับผิดชอบเลย → ปุ่มแก้กลายเป็น "รับงาน + แก้ที่สินค้า" (เจ้าของเลือก 2026-11-11)
                onClaim={!isClosed && !!user?.id && !d.assignee_id && (d.assignees ?? []).length === 0
                  ? async () => { await claimTask(d.id); await refresh(); } : undefined} />
              {/* 📦 Parent SKU — ยังไม่มี = แนะนำจาก SKU ลูก / เลือก / สร้างใหม่ แล้วผูกเข้างาน */}
              <TaskParentBox task={d} pushToast={pushToast} onOpen={setOpenParentId} slim
                canEdit={!isClosed && can("tasks.edit" as Parameters<typeof can>[0])}
                onSetParents={async (ids) => { await updateTask(d.id, { parent_sku_ids: ids }); await refresh(); }} />
            </div>
            <div className="min-w-0">
              <TaskContentTab compact taskId={d.id} brandId={d.brand_id} brands={brands} pushToast={pushToast} taskTitle={d.title} taskParent={d.parent_skus?.[0] ?? null} onChanged={() => void refresh()} />
            </div>
          </div>
          <div className={`flex ${twoCol ? (dth.swap ? "flex-row-reverse" : "flex-row") : "flex-col"} items-stretch`}>
            {/* ===== ซ้าย: รายละเอียดงาน + งานย่อย + ไฟล์ ===== */}
            <div className={`flex-1 min-w-0 w-full flex flex-col ${densityPad(dth.density)} ${densityGap(dth.density)}`}>
              {/* แท็บเนื้องานแถวเดียว (เจ้าของสั่ง 2026-11-30): รายละเอียดงาน · กระดานบรีฟ · รูปที่ต้องถ่าย · โน้ตอ้างอิง · Reference
                  ตัวเลขบนแท็บ · ไม่ผูก Parent = ไม่มีแท็บรูปที่ต้องถ่าย · มือถือเลื่อนแนวนอน · เปิดเต็มจอขวาสุด (กระดาน/Reference) · จำแท็บล่าสุดต่อคน */}
              {(() => {
                const boardOn = !isHidden(dth, "board");
                const tabs: { k: DescTab; label: string; badge?: ReactNode }[] = [
                  { k: "text", label: t("รายละเอียดงาน", "Details"), badge: checkCount && checkCount.total > 0 ? `${checkCount.done}/${checkCount.total}` : null },
                  ...(boardOn ? [{ k: "board" as const, label: t("กระดานบรีฟ", "Brief board"), badge: briefCounts && briefCounts.items === 0 ? t("ว่าง", "empty") : null }] : []),
                  ...(parentList.length > 0 ? [{ k: "shots" as const, label: t("รูปที่ต้องถ่าย", "Shots to take"), badge: shotSum ? `${shotSum.done}/${shotSum.total}` : null }] : []),
                  { k: "notes", label: t("โน้ตอ้างอิง", "Reference notes"), badge: (d.reference_html ?? "").trim() ? <span className="inline-block h-1.5 w-1.5 rounded-full bg-violet-500 align-middle" /> : null },
                  ...(boardOn ? [{ k: "refs" as const, label: "Reference", badge: briefCounts ? (briefCounts.refs.total ? `${briefCounts.refs.done}/${briefCounts.refs.total}` : t("ไม่มี", "none")) : null }] : []),
                ];
                return (
                  <div style={{ order: tOrderOf("desc") }} className="flex items-end gap-0.5 border-b border-slate-200 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {tabs.map(({ k, label, badge }) => (
                      <button key={k} type="button" onClick={() => setDescTab(k)}
                        className={`shrink-0 whitespace-nowrap -mb-px border-b-2 px-3 py-1.5 text-xs ${descTab === k ? "border-violet-600 font-semibold text-violet-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
                        {label}
                        {badge != null && badge !== "" && (typeof badge === "string"
                          ? <span className={`ml-1 rounded-full px-1.5 py-px text-[10px] ${(k === "shots" && shotSum && shotSum.total > 0 && shotSum.done >= shotSum.total) || (k === "text" && checkCount && checkCount.total > 0 && checkCount.done >= checkCount.total) ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{badge}</span>
                          : <span className="ml-1">{badge}</span>)}
                      </button>
                    ))}
                    {(descTab === "board" || descTab === "refs") && (
                      <Link href={taskBriefUrl(d.id)} target="_blank" className="ml-auto mb-1 shrink-0 inline-flex items-center h-7 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-50">
                        ⛶ {t("เปิดเต็มจอ", "Open full screen")}
                      </Link>
                    )}
                  </div>
                );
              })()}
              <div style={{ order: tOrderOf("desc") }} className="space-y-1.5">
              {/* รูปที่ต้องถ่าย — อยู่ในหน้าเสมอ (ซ่อนเมื่อไม่ได้เปิดแท็บ) เพื่อให้ตัวเลขบนแท็บขึ้นทันที */}
              {parentList.length > 0 && <div className={descTab === "shots" ? "" : "hidden"}><TaskPhotoShots taskId={d.id} parentKey={parentList.map((x) => x.id).join(",")} onSummary={setShotSum} /></div>}
              {(descTab === "board" || descTab === "refs") && (
                /* กระดานบรีฟ — แทนช่องแนบรูปบรีฟเดิม (2026-11-21) · รูปบรีฟเดิม (reference_images) ย้ายขึ้นกระดานเองตอนเปิดครั้งแรก ไม่ลบของเดิม */
                <TaskBriefPane key={`${d.id}:${descTab}`} taskId={d.id} view={descTab} brandId={d.brand_id} taskTitle={d.title} onRefCount={onRefCount}
                  seedImageUrls={(d.reference_images ?? []).map((k) => r2ImageUrl(k)).filter((u): u is string => !!u)} />
              )}
              {descTab === "text" && (<>
              {/* สลับ ข้อความ | เช็กลิสต์ — ข้อมูลทั้งสองฝั่งเก็บไว้ครบ สลับแค่มุมที่ดู */}
              <div className="flex items-center gap-2">
                <span className="flex-1 text-xs text-slate-400">{t("รายละเอียดงาน", "Description")}</span>
                <span className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px]">
                  {(["text", "list"] as const).map((m) => (
                    <button key={m} type="button" onClick={() => setDetMode(m)} aria-pressed={detMode === m}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${detMode === m ? "bg-white font-medium text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
                      {m === "text" ? t("ข้อความ", "Text") : <><Icon value="i:list-check" />{t("เช็กลิสต์", "Checklist")}</>}
                    </button>
                  ))}
                </span>
              </div>
              {detMode === "list" && <TaskDetailsChecklist taskId={d.id} canEdit={!isClosed && can("tasks.edit" as Parameters<typeof can>[0])} onChange={setCheckSummary} />}
              {/* รายละเอียดงาน — คลิกเพื่อแก้ได้ (เซฟทันที) */}
              {detMode === "list" ? null : descEdit === null ? (
                <button type="button" onClick={() => setDescEdit(d.description ?? "")}
                  className="w-full text-left bg-slate-50 rounded-lg p-3 text-sm hover:bg-slate-100 transition-colors group">
                  <span className="float-right text-xs opacity-0 group-hover:opacity-100 text-slate-300">✎</span>
                  {d.description
                    ? <span className="text-slate-600 whitespace-pre-wrap">{d.description}</span>
                    : <span className="text-slate-400 italic">{t("เพิ่มรายละเอียด...", "Add description...")}</span>}
                </button>
              ) : (
                <div className="bg-white rounded-lg p-3 border border-violet-200">
                  <textarea value={descEdit} onChange={(e) => setDescEdit(e.target.value)} rows={3} autoFocus
                    className="w-full text-sm border border-slate-200 rounded p-2 resize-none focus:outline-none focus:ring-2 focus:ring-violet-200" />
                  <div className="flex justify-end gap-2 mt-2">
                    <button type="button" onClick={() => setDescEdit(null)} className="text-xs text-slate-500 hover:underline">{t("ยกเลิก", "Cancel")}</button>
                    <button type="button" disabled={busy} onClick={async () => { const v = (descEdit ?? "").trim(); await saveQuick({ description: v || null }); setDescEdit(null); }}
                      className="text-xs font-medium text-white bg-violet-600 rounded px-2.5 py-1 hover:bg-violet-700 disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
                  </div>
                </div>
              )}
              </>)}
              {descTab === "notes" && (<>
              {/* โน้ตอ้างอิง (reference_html) — ย้ายมาจากแท็บอ้างอิงที่เลิกใช้ (เจ้าของเลือก 2026-11-21) · มีโน้ต = โชว์ (คลิกแก้) · ไม่มี = ปุ่มเพิ่มเล็ก ๆ */}
              {refEdit ? (
                <div className="bg-white rounded-lg p-3 border border-violet-200 space-y-2">
                  <p className="text-xs text-slate-400">📝 {t("โน้ตอ้างอิง — หัวข้อ/ลิสต์/ลิงก์/รูป (วาง Ctrl+V)", "Reference notes — headings, lists, links, images (paste Ctrl+V)")}</p>
                  <RichTextEditor value={refHtml} onChange={setRefHtml} minHeight={180}
                    placeholder={t("พิมพ์ข้อมูลอ้างอิง…", "Type reference notes…")}
                    onUploadImage={async (f) => { const r = await uploadResizedImage(f, { folder: "creative-tasks", max: 1600 }); return r2ImageUrl(r.r2_key) ?? ""; }} />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => { setRefHtml(d.reference_html ?? ""); setRefEdit(false); }} className="text-xs text-slate-500 hover:underline">{t("ยกเลิก", "Cancel")}</button>
                    <button type="button" onClick={saveRef} disabled={refSaving} className="text-xs font-medium text-white bg-violet-600 rounded px-2.5 py-1 hover:bg-violet-700 disabled:opacity-50">{refSaving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
                  </div>
                </div>
              ) : (d.reference_html ?? "").trim() ? (
                <div role="button" tabIndex={0} onClick={() => setRefEdit(true)} onKeyDown={(e) => { if (e.key === "Enter") setRefEdit(true); }}
                  className="w-full text-left bg-slate-50 rounded-lg p-3 text-sm hover:bg-slate-100 transition-colors group cursor-pointer">
                  <p className="text-xs text-slate-400 mb-1">📝 {t("โน้ตอ้างอิง", "Reference notes")} <span className="opacity-0 group-hover:opacity-100 text-slate-300">✎</span></p>
                  <div className="prose prose-sm max-w-none text-slate-600 [&_img]:max-h-48" dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(d.reference_html) }} />
                </div>
              ) : (
                <button type="button" onClick={() => setRefEdit(true)} className="text-xs text-slate-400 hover:text-violet-700">+ {t("โน้ตอ้างอิง", "Reference notes")}</button>
              )}
              </>)}
              </div>


              {/* งานย่อย + สินค้าที่ผูก (จัดลำดับเป็นชุดเดียว) */}
              <div style={{ order: tOrderOf("subtasks") }} className={`flex flex-col ${densityGap(dth.density)}`}>
              {/* 🛠 งานชุดรุ่นที่ผูกกับงานนี้ (หน้า SKU การตลาด) — ไม่ผูก = ไม่โชว์ */}
              <WorkJobLinkBox taskId={d.id} />
              {/* 🎨 โปรเจกต์ Creative Studio ที่ผูกงานนี้ + ปุ่มสร้าง — ไม่มีสิทธิ์ studio.view = ไม่โชว์ */}
              <StudioLinkBox taskId={d.id} />

              {/* งานย่อย — เลิกใช้แล้ว (เจ้าของสั่ง 2026-11-22) · เหลือแถบพับ "งานย่อยเดิม" เฉพาะงานที่มีของเดิม (ข้อมูลไม่หาย จัดการต่อได้) */}
              {(d.subtasks?.length ?? 0) > 0 && (
                <details className="rounded-lg border border-dashed border-slate-300 bg-slate-50/60">
                  <summary className="cursor-pointer select-none px-3 py-2 text-xs text-slate-500">
                    {t("งานย่อยเดิม", "Old subtasks")} {d.subtasks!.length} {t("รายการ", "items")}
                    {(() => { const open = d.subtasks!.filter((s) => !["approved", "done", "canceled", "cancelled"].includes(String(s.status))).length; return open ? <span className="ml-1 text-amber-600">· {t(`ค้าง ${open}`, `${open} open`)}</span> : null; })()}
                    <span className="ml-1 text-slate-400">— {t("เลิกใช้แล้ว ใช้รายการคอนเทนต์ด้านบนแทน", "retired, use the content list above")}</span>
                  </summary>
                  <div className="px-2 pb-2">
                    <SubtaskManager taskId={d.id} brandId={d.brand_id} subCardStyle={subCardBgStyle(dth)} pushToast={pushToast} canApprove={canApproveSub} canManageAssignees={canManageAssignees}
                      taskType={d.task_type} taskCreatedAt={d.created_at} parents={d.parent_skus ?? []} skus={d.skus ?? []}
                      onAddParent={async (p) => { await updateTask(d.id, { parent_sku_ids: [...(d.parent_skus ?? []).map((x) => x.id), p.id] }); await refresh(); }} />
                  </div>
                </details>
              )}

              {/* สินค้าที่เกี่ยวข้อง (SKU m2m) */}
              {(() => {
                const list = (d.skus && d.skus.length) ? d.skus : (d.sku_code ? [{ id: "_", code: d.sku_code, name: d.sku_name || d.product_name, color: d.sku_color, price: d.sku_price, image_key: d.sku_image_key }] : []);
                return list.length > 0 ? (
                  <div className="bg-slate-50 rounded-lg p-3 text-sm">
                    <p className="text-xs text-slate-400 mb-1.5">{t("สินค้าที่เกี่ยวข้อง", "Related Products")} ({list.length})</p>
                    <div className="space-y-1.5">
                      {list.map((s, i) => (
                        <div key={s.id || i} className="flex items-center gap-2 flex-wrap">
                          <HoverImage url={r2ImageUrl(s.image_key)} size={36} rounded="rounded-md" />
                          {s.code && <span className="font-mono text-xs bg-white border border-slate-200 px-1.5 py-0.5 rounded">{s.code}</span>}
                          <span className="text-slate-700">{s.name}</span>
                          {s.color && <span className="text-xs text-slate-400">{t("สี", "Color")}: {s.color}</span>}
                          {s.price != null && <span className="text-xs text-slate-400">{Number(s.price).toLocaleString()}฿</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null;
              })()}
              </div>

              {/* ความคิดเห็น — ย้ายเข้าคอลัมน์ซ้ายตามที่เจ้าของจัด 2026-11-21 */}
              {!isHidden(dth, "comments") && (<div style={{ order: tOrderOf("comments") }}>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">{t("ความคิดเห็น", "Comments")} ({d.comments.length})</p>
            <div className="space-y-2 mb-3">
              {d.comments.map((c) => {
                const mine = !!user?.id && c.author_id === user.id;
                return (
                  <div key={c.id} className="bg-white border border-slate-100 rounded-lg px-3 py-2">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-xs font-medium text-slate-700">{c.author_name || t("ผู้ใช้", "User")}</span><span className="text-xs text-slate-400">{c.created_at.slice(0, 16).replace("T", " ")}</span>
                      {cmtEdit?.id !== c.id && (mine || isManager) && (
                        <span className="ml-auto flex items-center gap-1.5 text-xs">
                          {cmtDelAsk === c.id ? (
                            <>
                              <button onClick={() => void removeComment(c.id)} disabled={cmtBusy} className="h-6 px-2 rounded bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50">{t("ยืนยันลบ", "Delete")}</button>
                              <button onClick={() => setCmtDelAsk(null)} disabled={cmtBusy} className="h-6 px-2 rounded border border-slate-200 text-slate-500">{t("ไม่ลบ", "Cancel")}</button>
                            </>
                          ) : (
                            <>
                              {mine && <button onClick={() => { setCmtDelAsk(null); setCmtEdit({ id: c.id, body: c.body }); }} title={t("แก้ไข", "Edit")} className="text-slate-300 hover:text-blue-600">✏️</button>}
                              <button onClick={() => setCmtDelAsk(c.id)} title={t("ลบ", "Delete")} className="text-slate-300 hover:text-rose-600">🗑</button>
                            </>
                          )}
                        </span>
                      )}
                    </div>
                    {cmtEdit?.id === c.id ? (
                      <div className="space-y-1.5">
                        <textarea value={cmtEdit.body} autoFocus rows={2} onChange={(e) => setCmtEdit({ ...cmtEdit, body: e.target.value })}
                          onKeyDown={(e) => { if (e.key === "Escape") setCmtEdit(null); }}
                          className="w-full px-2 py-1.5 text-sm border border-blue-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400" />
                        <div className="flex justify-end gap-1.5">
                          <button onClick={() => setCmtEdit(null)} disabled={cmtBusy} className="h-7 px-2.5 text-xs border border-slate-200 rounded-lg text-slate-600">{t("ยกเลิก", "Cancel")}</button>
                          <button onClick={() => void saveCommentEdit()} disabled={cmtBusy || !cmtEdit.body.trim()} className="h-7 px-2.5 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40">{t("บันทึก", "Save")}</button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-slate-600 whitespace-pre-wrap">{c.body}</p>
                    )}
                  </div>
                );
              })}
              {d.comments.length === 0 && <p className="text-sm text-slate-400 italic">{t("ยังไม่มีความคิดเห็น", "No comments yet")}</p>}
            </div>
            <div className="flex gap-2">
              <ERPInput value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder={t("เขียนความคิดเห็น...", "Write a comment...")} />
              <button onClick={sendComment} style={{ background: btnBg(dth) }} className="h-9 px-4 text-sm font-medium text-white rounded-lg shrink-0">{t("ส่ง", "Send")}</button>
            </div>
            {/* แจ้งเตือนถึง (@mention) — คนที่เลือกจะได้แจ้งเตือนเมื่อส่งคอมเมนต์ */}
            <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
              <span className="text-[11px] text-slate-400">🔔 {t("แจ้งถึง", "Notify")}:</span>
              {mentionUsers.map((u) => (
                <span key={u.id} className="inline-flex items-center gap-1 text-[11px] bg-violet-50 text-violet-700 border border-violet-200 rounded-full pl-2 pr-1 py-0.5">{u.name}
                  <button onClick={() => setMentionUsers((xs) => xs.filter((x) => x.id !== u.id))} className="text-violet-300 hover:text-red-500">✕</button></span>
              ))}
              <div className="w-40"><UserPicker value={mentionAdding} onChange={(v) => { if (v && !mentionUsers.some((x) => x.id === v.id)) setMentionUsers((xs) => [...xs, v]); setMentionAdding(null); }} disableCreate /></div>
            </div>
              </div>)}
            </div>

            {/* ===== ขวา: ข้อมูลงาน + ความคิดเห็น ===== */}
            <div className={`${twoCol ? "w-[340px] border-l" : "w-full border-t"} shrink-0 flex flex-col ${densityPad(dth.density)} gap-1.5 bg-slate-50/40 border-slate-100`} style={{ borderColor: dividerColorOf(dth) }}>
              {/* รูปปก (เล็ก) — โชว์ทั้งโหมดดู/แก้ */}
              {!isHidden(dth, "cover") && (
              <div style={{ order: tOrderOf("cover") }}>
                {coverKey ? (
                  <div className="relative rounded-lg overflow-hidden border border-slate-200">
                    <img src={`/api/r2-image?key=${encodeURIComponent(coverKey)}&w=480`} alt="" onClick={() => setImagesOpen(true)} title={t("กดดูรูปทั้งหมด", "View all images")} className="w-full h-32 object-contain bg-white cursor-zoom-in" />
                    {coverFromParent && <span className="absolute top-1.5 left-1.5 text-[9px] bg-black/55 text-white px-1 py-0.5 rounded">{t("รูปจาก Parent SKU", "From Parent SKU")}</span>}
                    <button type="button" onClick={() => setCoverEdit((v) => !v)} title={t("เปลี่ยนรูปปก", "Change cover")} className="absolute top-1.5 right-1.5 text-[10px] bg-white/90 hover:bg-white text-slate-700 border border-slate-200 rounded px-1.5 py-0.5">✎</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setCoverEdit(true)} className="w-full h-16 rounded-lg border-2 border-dashed border-slate-200 text-xs text-slate-400 hover:border-violet-300 hover:text-violet-500 transition-colors">🖼️ {t("เพิ่มรูปปก", "Add cover")}</button>
                )}
                {coverEdit && (
                  <div className="mt-2 rounded-lg border border-violet-200 bg-violet-50/30 p-2 space-y-2">
                    <p className="text-[10px] text-slate-500">{t("รูปปกสำรอง — ถ้า Parent SKU มีรูป จะใช้รูป Parent SKU แทน", "Fallback cover — Parent SKU image takes priority")}</p>
                    <ImageInput value={d.cover_image_r2_key ?? null} onChange={(k) => saveQuick({ cover_image_r2_key: k })} folder="creative-tasks" />
                    <div className="flex justify-end"><button type="button" onClick={() => setCoverEdit(false)} className="text-[11px] text-slate-500 hover:underline">{t("เสร็จ", "Done")}</button></div>
                  </div>
                )}
              </div>
              )}
              {editing && ef ? (
                <div className="border border-violet-200 rounded-lg p-3 bg-violet-50/30 space-y-3" style={{ order: 1 }}>
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className="text-xs text-slate-400">{t("ประเภทงาน", "Task Type")}</label><ERPSelect value={ef.task_type} options={taskTypes} onChange={(e) => setEf({ ...ef, task_type: e.target.value })} /></div>
                    <div><label className="text-xs text-slate-400">{t("ความสำคัญ", "Priority")}</label><ERPSelect value={ef.priority} options={priorityOptions()} onChange={(e) => setEf({ ...ef, priority: e.target.value as CreativePriority })} /></div>
                    <div><label className="text-xs text-slate-400">{t("แบรนด์", "Brand")}</label><BrandSelect brands={brands} value={ef.brand_id} onChange={(v) => setEf({ ...ef, brand_id: v })} emptyLabel={t("— ไม่ระบุ —", "— None —")} /></div>
                    <div><label className="text-xs text-slate-400">{t("กำหนดส่ง", "Due Date")}</label><ERPInput type="date" value={ef.due_date} onChange={(e) => setEf({ ...ef, due_date: e.target.value })} /></div>
                    <div className="col-span-2 text-[11px] text-slate-400">{t("ผู้รับผิดชอบ / ผู้ตรวจ (หลายคน) แก้ที่ช่องในโหมดดู", "Edit assignees / reviewers (multiple) in view mode")}</div>
                  </div>
                  <div><label className="text-xs text-slate-400">{t("แพลตฟอร์ม", "Platform")}</label>
                    <div className="flex flex-wrap gap-1.5 mt-1">{platformOpts.map((p) => {
                      const on = ef.platforms.includes(p.value);
                      const img = p.icon_key ? r2ImageUrl(p.icon_key, 32) : null;
                      const hex = p.color && /^#[0-9a-fA-F]{6}$/.test(p.color) ? p.color : null;
                      const offStyle = !on && hex ? { backgroundColor: `${hex}1a`, color: hex, borderColor: `${hex}55` } : undefined;
                      const cls = on ? "bg-violet-600 text-white border-violet-600" : hex ? "" : "bg-white text-slate-600 border-slate-200";
                      return <button key={p.value} type="button" onClick={() => setEf({ ...ef, platforms: on ? ef.platforms.filter((x) => x !== p.value) : [...ef.platforms, p.value] })} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border ${cls}`} style={offStyle}>
                        {img ? <img src={img} alt="" className="h-3.5 w-3.5 rounded-sm object-contain" /> : p.icon ? <span className="leading-none">{p.icon}</span> : null}
                        {p.label}
                      </button>;
                    })}</div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button onClick={() => setEditing(false)} className="h-8 px-3 text-sm text-slate-600 border border-slate-200 rounded-lg">{t("ยกเลิก", "Cancel")}</button>
                    <button onClick={saveEdit} disabled={busy} style={{ background: btnBg(dth) }} className="h-8 px-4 text-sm text-white rounded-lg disabled:opacity-50">{busy ? "..." : t("บันทึก", "Save")}</button>
                  </div>
                </div>
              ) : (
                <>
                  {/* กำหนดส่ง — เด่น (ซ่อนถ้าไม่มี · กดแก้/เพิ่มได้) */}
                  {!isHidden(dth, "due_date") && (<div style={{ order: tOrderOf("due_date") }}>
                  {qf === "due_date" ? (
                    <div><p className="text-xs text-slate-400 mb-0.5">{t("กำหนดส่ง", "Due date")}</p>
                      <div className="flex items-start gap-1"><div className="flex-1"><ERPInput type="date" defaultValue={d.due_date ?? ""} onChange={(e) => saveQuick({ due_date: e.target.value || null })} /></div>
                        <button type="button" onClick={() => setQf(null)} className="text-slate-300 hover:text-slate-600 text-xs mt-2 shrink-0">✕</button></div>
                    </div>
                  ) : d.due_date ? (
                    <button type="button" onClick={() => setQf("due_date")} className={`w-full text-left rounded-md -mx-1 px-1 py-1 flex items-baseline gap-2 transition-colors ${isOverdue(d) ? "bg-red-50 hover:bg-red-100" : "hover:bg-violet-50/60"}`}>
                      <p className="w-[76px] shrink-0 text-[11px] text-slate-400">{t("กำหนดส่ง", "Due date")}</p>
                      <p className={`text-sm font-bold ${isOverdue(d) ? "text-red-600" : "text-slate-800"}`}>{isOverdue(d) && "⚠ "}{d.due_date}</p>
                    </button>
                  ) : (
                    <button type="button" onClick={() => setQf("due_date")} className="text-xs text-slate-400 hover:text-violet-600">＋ {t("เพิ่มกำหนดส่ง", "Add due date")}</button>
                  )}
                  </div>)}

                  {/* แบรนด์ — โลโก้เด่น */}
                  {!isHidden(dth, "brand") && (<div style={{ order: tOrderOf("brand") }}>{qf === "brand" ? (
                    <div><p className="text-xs text-slate-400 mb-0.5">{t("แบรนด์", "Brand")}</p>
                      <div className="flex items-start gap-1"><div className="flex-1"><BrandSelect brands={brands} value={d.brand_id} onChange={(v) => saveQuick({ brand_id: v || null })} emptyLabel={t("— ไม่ระบุ —", "— None —")} /></div>
                        <button type="button" onClick={() => setQf(null)} className="text-slate-300 hover:text-slate-600 text-xs mt-2 shrink-0">✕</button></div>
                    </div>
                  ) : d.brand_id ? (
                    <button type="button" onClick={() => setQf("brand")} className="w-full flex items-center gap-2 rounded-md -mx-1 px-1 py-1 hover:bg-violet-50/60">
                      <p className="w-[76px] shrink-0 text-left text-[11px] text-slate-400">{t("แบรนด์", "Brand")}</p>
                      {brandLogo
                        ? <img src={`/api/r2-image?key=${encodeURIComponent(brandLogo)}&w=64`} alt="" className="h-6 w-6 rounded object-contain bg-white border border-slate-100 shrink-0" />
                        : <span className="h-6 w-6 rounded flex items-center justify-center text-white text-[11px] font-bold shrink-0" style={{ background: brandColor || "#cbd5e1" }}>{(d.brand_label || "?").slice(0, 1)}</span>}
                      <span className="min-w-0 text-sm font-semibold text-slate-800 truncate">{d.brand_label}</span>
                    </button>
                  ) : (
                    <button type="button" onClick={() => setQf("brand")} className="text-xs text-slate-400 hover:text-violet-600">＋ {t("เลือกแบรนด์", "Set brand")}</button>
                  )}</div>)}

                  {/* แพลตฟอร์มที่ลง */}
                  {!isHidden(dth, "platform") && d.platforms && d.platforms.length > 0 && (
                    <div style={{ order: tOrderOf("platform") }}><p className="text-[11px] text-slate-400 mb-1">Platform</p>
                      <TaskPlatformListing platforms={d.platforms} parents={parentList} brandId={d.brand_id} compact status={pfStatus} />
                    </div>
                  )}


                  {/* ข้อมูลอื่น — แต่ละช่องเป็นส่วนเดี่ยว ซ่อน/จัดลำดับได้ (↑↓ ที่ 🎨) */}
                  {!isHidden(dth, "task_type") && (<div style={{ order: tOrderOf("task_type") }} className="pt-2 border-t border-slate-100">
                    <QuickField label={t("ประเภทงาน", "Task Type")} value={d.task_type ? taskTypeLabel(d.task_type) : null}
                      active={qf === "task_type"} onOpen={() => setQf("task_type")} onClose={() => setQf(null)}
                      editor={<ERPSelect value={d.task_type ?? ""} options={[{ value: "", label: t("— ไม่ระบุ —", "— None —") }, ...taskTypes]} onChange={(e) => saveQuick({ task_type: e.target.value || null })} />} />
                  </div>)}
                  {!isHidden(dth, "assignee") && (<div style={{ order: tOrderOf("assignee") }}><MultiAssigneeField list={d.assignees ?? []} canEdit={canManageAssignees}
                    onSave={(ids) => saveQuick({ assignee_ids: ids }, true)} /></div>)}
                  {!isHidden(dth, "reviewer") && (<div style={{ order: tOrderOf("reviewer") }}><QuickField label={t("ผู้ตรวจ/อนุมัติ", "Reviewer / Approver")} value={(d.reviewers ?? []).length ? (d.reviewers ?? []).map((r) => r.label).filter(Boolean).join(", ") : (d.reviewer_label || d.approver_label)}
                    active={qf === "reviewer"} onOpen={() => setQf("reviewer")} onClose={() => setQf(null)}
                    editor={<MultiUserPicker value={(d.reviewers ?? []).map((r) => ({ id: r.id, name: r.label } as UserPickerValue))} onChange={(v) => saveQuick({ reviewer_ids: v.map((x) => x.id) }, true)} disableCreate />} /></div>)}
                  {!isHidden(dth, "assigned_by") && (<div style={{ order: tOrderOf("assigned_by") }}><QuickField label={t("ผู้มอบหมาย", "Assigned by")} value={d.assigned_by_label}
                    active={qf === "assigned_by"} onOpen={() => setQf("assigned_by")} onClose={() => setQf(null)}
                    editor={<UserPicker value={d.assigned_by_id ? ({ id: d.assigned_by_id, name: d.assigned_by_label ?? "" } as UserPickerValue) : null} onChange={(v) => saveQuick({ assigned_by_id: v?.id ?? null })} disableCreate />} /></div>)}
                  {!isHidden(dth, "campaign") && (<div style={{ order: tOrderOf("campaign") }}><QuickField label={campaigns.find((c) => c.id === d.campaign_id)?.kind === "plan" ? t("มาจากแผน", "From plan") : t("แคมเปญ", "Campaign")} value={campaignName}
                    active={qf === "campaign"} onOpen={() => setQf("campaign")} onClose={() => setQf(null)}
                    editor={<ERPSelect value={d.campaign_id ?? ""} options={[{ value: "", label: t("— ไม่ระบุ —", "— None —") }, ...campaigns.map((c) => ({ value: c.id, label: c.name }))]} onChange={(e) => saveQuick({ campaign_id: e.target.value || null })} />} /></div>)}
                  {/* มีสินค้าแล้ว = อยู่ในกล่อง "สินค้า" ด้านบน (ไม่ซ้ำ) · ยังไม่มี = เพิ่มจากตรงนี้ได้ */}
                  {!isHidden(dth, "parent") && parentList.length === 0 && (<div style={{ order: tOrderOf("parent") }}><QuickField label="Parent SKU" value={parentList.length ? parentList.map((p) => p.code).filter(Boolean).join(", ") : (d.parent_sku_code || null)}
                    active={qf === "parent_sku"} onOpen={() => setQf("parent_sku")} onClose={() => setQf(null)}
                    editor={
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap gap-1">
                          {parentList.map((p) => <span key={p.id} className="inline-flex items-center gap-1 text-xs bg-slate-100 rounded-full pl-2 pr-1 py-0.5"><button type="button" onClick={() => setOpenParentId(p.id)} title={t("เปิดดูสินค้า", "Open product")} className="hover:text-violet-700 hover:underline">{p.code || p.name}</button><button type="button" onClick={() => saveQuick({ parent_sku_ids: parentList.filter((x) => x.id !== p.id).map((x) => x.id) }, true)} className="text-slate-400 hover:text-red-500">✕</button></span>)}
                          {parentList.length === 0 && <span className="text-xs text-slate-400">{t("ยังไม่มี", "None")}</span>}
                        </div>
                        <ParentSkuPicker value={null} onChange={(v) => { if (v && !parentList.some((p) => p.id === v.id)) saveQuick({ parent_sku_ids: [...parentList.map((p) => p.id), v.id] }, true); }} />
                      </div>
                    } /></div>)}
                </>
              )}

              {/* ไฟล์ / Drive — ย้ายมาคอลัมน์ขวา · ยังไม่มีไฟล์ = พับไว้ (เจ้าของสั่ง 2026-11-21) */}
              {!isHidden(dth, "files") && (<div style={{ order: tOrderOf("files") }} className="rounded-lg border border-slate-200 bg-white">
                <button type="button" onClick={() => setFilesOpen(!filesOpenEff)} className="w-full flex items-center gap-1.5 px-2.5 py-2 text-left text-xs text-slate-600 hover:bg-slate-50 rounded-lg">
                  <span className="text-slate-400">{filesOpenEff ? "▾" : "▸"}</span>
                  <span className="font-medium">{t("ไฟล์ / Drive", "Files / Drive")}</span>
                  <span className="text-[11px] text-slate-400">{fileCount > 0 ? `(${fileCount})` : t("— ยังไม่มี", "— none yet")}</span>
                </button>
                {filesOpenEff && (<div className="px-2.5 pb-2.5 space-y-3">
              {/* สร้างโฟลเดอร์ Google Drive + อัปไฟล์แนบขึ้น Drive (ถ้ายังไม่มีโฟลเดอร์) */}
              {!d.drive_folder_url && (
                <div className="inline-flex items-center gap-1.5">
                  <button disabled={driveBusy} onClick={() => setDriveModalOpen(true)}
                    className="text-xs px-2.5 py-1 rounded-lg border border-dashed border-slate-300 text-slate-500 hover:text-violet-700 hover:border-violet-300 hover:bg-violet-50 disabled:opacity-50">
                    {driveBusy ? t("กำลังทำ...", "Working...") : `📁 ${t("สร้างโฟลเดอร์ + อัปไฟล์ขึ้น Drive", "Create Drive folder + upload files")}`}
                  </button>
                  <InfoHint label={t("ปุ่มนี้ทำอะไร", "What this button does")}>
                    <b className="text-slate-800">📁 {t("ปุ่มนี้ทำอะไร", "What this button does")}</b>
                    <ul className="mt-1 list-disc pl-4 space-y-0.5">
                      <li>{t('สร้างโฟลเดอร์ใน Google Drive (Shared Drive) ชื่อ "เลขงาน + ชื่องาน" เช่น ', 'Creates a Google Drive folder (Shared Drive) named "task no. + title", e.g. ')}<span className="text-slate-500">{d.task_no ?? "CT-…"} {d.title}</span></li>
                      <li>{t("อัปไฟล์แนบทั้งหมดของงานนี้ขึ้นโฟลเดอร์นั้นให้อัตโนมัติ", "Uploads all of this task's attached files into that folder automatically")}</li>
                      <li>{t("มีโฟลเดอร์อยู่แล้วจะไม่สร้างซ้ำ · ไฟล์ที่อัปแล้วจะไม่อัปซ้ำ (กดซ้ำได้ปลอดภัย)", "Won't create a duplicate folder · won't re-upload files already uploaded (safe to re-run)")}</li>
                      <li>{t('เสร็จแล้วเปิดโฟลเดอร์ให้ทันที และปุ่มจะเปลี่ยนเป็น "โฟลเดอร์ Drive" + "ซิงค์ไฟล์"', 'Opens the folder when done; the button then becomes "Drive Folder" + "Sync files"')}</li>
                    </ul>
                    <div className="mt-1.5 text-[10px] text-slate-400">{t("ต้องตั้งค่า Google Drive ในระบบก่อน (ผู้ดูแล) · บันทึกประวัติทุกครั้ง", "Requires Google Drive to be configured (admin) · every run is logged")}</div>
                  </InfoHint>
                </div>
              )}
              {driveModalOpen && (
                <DriveFolderModal taskId={d.id} onClose={() => setDriveModalOpen(false)}
                  pushToast={pushToast}
                  onStart={(opts, folderLabel) => {
                    // ปิด popup แล้วไปทำที่เบื้องหลัง — โชว์ชิปงานมุมจอ (ผู้ใช้ทำอย่างอื่นต่อได้)
                    runBgJob(
                      folderLabel,
                      () => syncTaskDrive(d.id, opts),
                      {
                        hint: t("กำลังสร้างโฟลเดอร์ + อัปไฟล์ขึ้น Drive…", "Creating folder + uploading to Drive…"),
                        onError: (e) => pushToast("error", e.message),
                        onDone: (r) => {
                          pushToast("success", t(`สร้างโฟลเดอร์ + อัป ${r.uploaded} ไฟล์ขึ้น Drive แล้ว${r.archived ? ` · เก็บเวอร์ชันเก่า ${r.archived} ไฟล์ (Ver.)` : ""}`, `Folder created + ${r.uploaded} file(s) uploaded${r.archived ? ` · ${r.archived} old archived (Ver.)` : ""}`));
                          void load();   // รีเฟรช drawer ให้ขึ้นลิงก์โฟลเดอร์ (ถ้ายังเปิดอยู่)
                          return { detail: t(`อัป ${r.uploaded} รูป${r.archived ? ` · เก็บเก่า ${r.archived}` : ""}`, `${r.uploaded} files${r.archived ? ` · ${r.archived} archived` : ""}`), href: r.url ?? undefined };
                        },
                      },
                    );
                  }} />
              )}

              {/* ลิงก์ผลงาน */}
              {(d.drive_folder_url || d.final_asset_url || d.published_url) && (
                <div className="flex flex-wrap gap-2">
                  {d.drive_folder_url && <a href={d.drive_folder_url} target="_blank" rel="noopener noreferrer" className="text-xs px-2.5 py-1 rounded-lg border border-slate-200 text-violet-700 hover:bg-violet-50">📁 {t("โฟลเดอร์ Drive", "Drive Folder")}</a>}
                  {d.drive_folder_url && <button disabled={driveBusy}
                    onClick={async () => { setDriveBusy(true); try { const r = await syncTaskDrive(d.id); pushToast("success", t(`ซิงค์แล้ว — อัปเพิ่ม ${r.uploaded} ไฟล์${r.archived ? ` · เก็บเวอร์ชันเก่า ${r.archived}` : ""}`, `Synced — ${r.uploaded} new${r.archived ? ` · ${r.archived} archived` : ""}`)); await load(); } catch (e) { pushToast("error", (e as Error).message); } finally { setDriveBusy(false); } }}
                    className="text-xs px-2.5 py-1 rounded-lg border border-slate-200 text-slate-500 hover:text-violet-700 hover:bg-violet-50 disabled:opacity-50" title={t("อัปไฟล์ที่ยังไม่ขึ้น Drive · ถ้าโฟลเดอร์ถูกลบไปแล้ว จะสร้างใหม่ให้อัตโนมัติ", "Upload files not yet on Drive · recreates the folder automatically if it was deleted")}>{driveBusy ? "..." : `🔄 ${t("ซิงค์/สร้างใหม่", "Sync/Recreate")}`}</button>}
                  {d.final_asset_url && <a href={d.final_asset_url} target="_blank" rel="noopener noreferrer" className="text-xs px-2.5 py-1 rounded-lg border border-slate-200 text-violet-700 hover:bg-violet-50">🖼 {t("ไฟล์จริง", "Final Asset")}</a>}
                  {d.published_url && <a href={d.published_url} target="_blank" rel="noopener noreferrer" className="text-xs px-2.5 py-1 rounded-lg border border-slate-200 text-violet-700 hover:bg-violet-50">🔗 {t("ลิงก์ที่เผยแพร่", "Published Link")}</a>}
                </div>
              )}

              {/* รูปแนบ + ลิงก์แนบ ระดับงาน — ซ่อนเมื่อมีงานย่อย (ไฟล์/งานไปอยู่ที่งานย่อยแทน) */}
              {!hasSubtasks && (<>
              {/* เด้งเตือนเล็ก ๆ (ไม่ใช่ popup) หลังแนบงาน → ถามว่าส่งงานเลยไหม */}
              {submitNudge && forwardAction && (
                <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-sm text-amber-800">
                  <span className="flex-1">📤 {t("แนบงานแล้ว — ", "Work attached — ")}{forwardAction.label}{t("เลยไหม?", " now?")}</span>
                  <button disabled={busy} onClick={async () => { setSubmitNudge(false); await handleMove(forwardAction.to_key); }} className="h-7 px-3 text-xs font-medium text-white bg-amber-500 rounded-md hover:bg-amber-600 disabled:opacity-50 shrink-0">{forwardAction.label}</button>
                  <button onClick={() => setSubmitNudge(false)} className="h-7 px-2 text-xs text-amber-700 hover:underline shrink-0">{t("ไว้ก่อน", "Later")}</button>
                </div>
              )}
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">{t("รูปแนบ", "Images")}</p>
                <ImageAttach
                  images={d.attachments.filter((a) => a.kind === "image" && a.r2_key).map((a) => ({ id: a.id, r2_key: a.r2_key, file_name: a.file_name }))}
                  onAttach={async (r) => { await addAttachment(d.id, { kind: "image", ...r }); await load(); if (!hasSubtasks) setSubmitNudge(true); }}
                  onDelete={async (aid) => { await deleteAttachment(d.id, aid); await load(); }}
                  pushToast={pushToast} libraryKey="creative-task-images"
                  contextLabel={d.task_no ? `${d.task_no} ${d.title}` : d.title}
                  usage={{ module: "creative_task", recordId: d.id, recordLabel: d.task_no || d.title, field: "images" }} />
              </div>

              {/* ลิงก์แนบ */}
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">{t("ลิงก์แนบ", "Attachments")} ({d.attachments.filter((a) => a.kind !== "image").length})</p>
                <div className="space-y-1.5 mb-2">
                  {d.attachments.filter((a) => a.kind !== "image").map((a) => (
                    <div key={a.id} className="flex items-center gap-1 border border-slate-200 rounded-lg pr-1 hover:bg-violet-50">
                      <a href={a.url ?? "#"} target="_blank" rel="noopener noreferrer" className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2 text-sm text-violet-700">
                        🔗 <span className="truncate">{a.label || a.url}</span>
                      </a>
                      <button type="button" onClick={() => setLinkDel({ id: a.id, name: a.label || a.url || "" })}
                        title={t("ลบลิงก์นี้", "Remove this link")} aria-label={t("ลบลิงก์นี้", "Remove this link")}
                        className="shrink-0 w-7 h-7 rounded text-slate-300 hover:text-red-600 hover:bg-red-50">✕</button>
                    </div>
                  ))}
                  {d.attachments.filter((a) => a.kind !== "image").length === 0 && <p className="text-sm text-slate-400 italic">{t("ยังไม่มีลิงก์แนบ", "No attachments yet")}</p>}
                </div>
                <div className="flex flex-col gap-2">
                  <ERPInput value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} placeholder={t("ชื่อ (ไม่บังคับ)", "Label (optional)")} />
                  <ERPInput value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder={t("วางลิงก์ Drive/URL", "Paste Drive/URL link")} />
                  <button onClick={addLink} className="h-9 px-3 text-sm font-medium text-violet-700 border border-violet-200 rounded-lg hover:bg-violet-50 shrink-0">{t("แนบ", "Attach")}</button>
                </div>
              </div>
              </>)}
                </div>)}
              </div>)}
            </div>
          </div>

          {/* ประวัติไฟล์ของรุ่นนี้ (ตัวแยกไฟล์ ERP ลงรูป/ย้ายอะไรไปไหน) — เฉพาะงานที่ผูก Parent SKU */}
          {parentList.length > 0 && (
            <div className="border-t border-slate-100 px-5 py-4" style={{ borderColor: dividerColorOf(dth) }}>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">{t("ประวัติไฟล์ของรุ่นนี้", "File history for this model")}</p>
              <FileHistoryBox parents={parentList} />
            </div>
          )}

          </>

        </div>

        {/* footer actions — งานที่มีงานย่อย: คนทั่วไปเห็นสถานะอ่านอย่างเดียว (สถานะมาจากงานย่อย) · แอดมิน/ผจก.ยังกดได้
            (แอดมิน ย้อน/ตั้งสถานะ ย้ายไปเมนู ⋯ ที่หัวลิ้นชัก 2026-11-21) */}
        <div className="border-t border-slate-200 px-6 py-4 shrink-0 flex items-center gap-2 flex-wrap">
          {/* คัดลอกลิงก์งาน — ไอคอนเล็ก (หัวลิ้นชักมีปุ่มลิงก์อยู่แล้ว) */}
          <button type="button" onClick={copyTaskLink} title={t("คัดลอกลิงก์เปิดงานนี้", "Copy link to this task")} aria-label={t("คัดลอกลิงก์", "Copy link")} className="h-9 w-9 text-violet-700 border border-violet-200 rounded-lg hover:bg-violet-50 inline-flex items-center justify-center shrink-0"><Icon name="link" /></button>
          {hasSubtasks && !isManager ? (
            <div className="w-full flex items-center justify-center gap-2 flex-wrap">
              <span className="text-sm text-slate-400">{t("สถานะ", "Status")}:</span>
              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${statusMeta(d.status).cls}`}><span className={`h-1.5 w-1.5 rounded-full ${statusMeta(d.status).dot}`} />{statusMeta(d.status).label}</span>
              <span className="text-xs text-slate-400">— {t("สถานะมาจากงานย่อย (ดูอย่างเดียว)", "driven by subtasks (view only)")}</span>
            </div>
          ) : actions.length === 0 ? (
            <p className="text-sm text-slate-400 text-center w-full">{isClosed ? `${t("งานปิดแล้ว", "Task closed")} (${statusMeta(d.status).label})` : t("ไม่มีการกระทำ", "No actions available")} — {t("ดูได้อย่างเดียว", "Read only")}</p>
          ) : actions.map((a, i) => {
            const isPrimary = !["approve", "reject", "revise", "block"].includes(a.kind) && i === 0;
            const cls = a.kind === "approve" ? "bg-emerald-600 text-white hover:bg-emerald-700"
              : a.kind === "reject" ? "text-red-600 border border-red-200 hover:bg-red-50"
              : a.kind === "revise" ? "text-orange-700 border border-orange-200 hover:bg-orange-50"
              : a.kind === "block" ? "text-red-600 border border-red-200 hover:bg-red-50"
              : isPrimary ? "flex-1 text-white" : "text-slate-600 border border-slate-200 hover:bg-slate-50";
            return <button key={a.to_key} disabled={busy} onClick={async () => { if (a.to_key === "published") setPublishToKey(a.to_key); else handleMove(a.to_key); }} style={isPrimary ? { background: btnBg(dth) } : undefined} className={`h-9 px-4 text-sm font-medium rounded-lg disabled:opacity-50 ${cls}`}>{a.label}</button>;
          })}
        </div>
      </DrawerShell>
      {quickOpen && (() => {
        // ปุ่มอนุมัติ/ตีกลับในแผง = ชุดเดียวกับปุ่มท้ายลิ้นชัก (สิทธิ์ tasks.approve + เส้นทางสถานะ · งานที่สถานะมาจากงานย่อย คนทั่วไปไม่มีปุ่ม)
        const quickActions = hasSubtasks && !isManager ? [] : actions;
        return <TaskQuickCheck task={d} pushToast={pushToast}
          approveTo={quickActions.find((a) => a.kind === "approve")?.to_key ?? null}
          reviseTo={quickActions.find((a) => a.kind === "revise")?.to_key ?? null}
          onClose={() => setQuickOpen(false)} onDone={refresh}
          onViewImages={() => setImagesOpen(true)} onOpenParent={(pid) => setOpenParentId(pid)} />;
      })()}
      {imagesOpen && <TaskImagesViewer taskId={d.id} title={d.title} onClose={() => setImagesOpen(false)} />}
      {openParentId && <MasterRecordDrawer moduleKey="parent-skus-v2" apiPath="parent-skus" recordId={openParentId} focusTarget={parentFocus}
        startInEdit={!!parentFocus?.field && can("products.edit")} onClose={() => { setOpenParentId(null); setParentFocus(null); }} onChanged={() => { void load(); }} />}
      <ConfirmDialog open={!!linkDel} onClose={() => setLinkDel(null)} variant="danger"
        onConfirm={async () => { const x = linkDel; setLinkDel(null); if (!x) return; try { await deleteAttachment(d.id, x.id); await load(); pushToast("success", t("ลบลิงก์แล้ว", "Link removed")); } catch (e) { pushToast("error", (e as Error).message); } }}
        title={t("ลบลิงก์แนบนี้?", "Remove this link?")} message={t(`ลิงก์ "${linkDel?.name ?? ""}" จะถูกเอาออกจากงานนี้ (ไฟล์ปลายทางไม่ถูกลบ)`, `"${linkDel?.name ?? ""}" will be removed from this task (the file itself is not deleted).`)}
        confirmText={t("ลบลิงก์", "Remove")} cancelText={t("ไม่ลบ", "Keep")} />
      <ConfirmDialog open={confirmDel} onClose={() => setConfirmDel(false)} onConfirm={() => { setConfirmDel(false); onDelete(d.id); }} variant="danger" title={t("ลบงานนี้?", "Delete this task?")} message={t(`ลบงาน "${d.title}" — รวมงานย่อย/คอนเทนต์ที่ผูกอยู่ และกู้คืนไม่ได้`, `Delete "${d.title}" including its subtasks/content. This cannot be undone.`)} confirmText={t("ลบ", "Delete")} cancelText={t("ยกเลิก", "Cancel")} />
      {publishToKey && <PublishModal taskId={d.id} parents={parentList} parentFallback={d.parent_sku_code} taskPlatforms={d.platforms ?? []} onClose={() => setPublishToKey(null)} onConfirm={async () => { const to = publishToKey; setPublishToKey(null); if (to) await handleMove(to); }} pushToast={pushToast} />}
    </>
  );
}
