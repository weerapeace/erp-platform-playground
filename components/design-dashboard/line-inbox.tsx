"use client";

/**
 * กล่อง "งานจากไลน์" บน Design Dashboard — ปุ่ม (ป้ายจำนวน) + ลิ้นชักรายการร่าง
 *
 * ร่างมาจากกลุ่มไลน์ "ส่งงานออกแบบ" (บอทรับ + AI เดาชื่อ/แบรนด์/วันส่ง · server: lib/design-line-inbox)
 *   รอเปิดใบงาน → กด "เปิดใบงาน" = ฟอร์มสร้างใบงานเดิม กรอกให้แล้ว (หน้าแม่เปิด DesignSheetsDetail createMode + prefill)
 *   ไม่ใช่งาน   → กู้คืนได้ · เปิดใบงานแล้ว → กดเปิดดูใบงาน
 * มี "วางเอง" (ข้อความ + รูป) เป็นทางสำรองตอนไลน์มีปัญหา · แอดมินเลือกกลุ่มไลน์ที่ Design Dashboard › ตั้งค่า › กลุ่มไลน์ส่งงาน (LineInboxGroupSettings · ของกลาง LineGroupSetup)
 * "รวมกับงาน…" = รูปที่ส่งช้าเกิน 5 นาที / คนอื่นส่งช่วย → ย้ายไปร่างอื่น หรือแนบเข้าใบงานที่มีแล้ว (ใบงานจากรายการบนบอร์ด)
 * ไฟล์งาน (AI/PDF/PSD…) ที่ส่งเป็น "ไฟล์" ในกลุ่ม = ชิปไฟล์ในแถว (ไอคอนชนิดไฟล์/พรีวิว · ชื่อ · ขนาด) + เมนู ⋯ ต่อไฟล์
 *   ไฟล์ใหญ่เกินที่ไลน์ส่ง → ลากวางในกล่องท้ายลิ้นชัก (ของกลาง DriveUploadBox) = ร่างใหม่ · หรือ "แนบไฟล์งาน…" เข้าร่างเดิม
 * API: /api/design-sheets/line-inbox · เปิดใบงานจริง = POST /api/design-sheets + line_inbox_id
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ConfirmDialog, Drawer, ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { LineGroupSetup } from "@/components/line-group-setup";
import { LineConsole } from "@/components/line-console";
import { FileTypeIcon } from "@/components/file-type-icon";
import { DriveUploadBox } from "@/components/drive-upload-box";
import {
  LINE_INBOX_TAB_LABEL, fileSizeLabel, type LineInboxFile, type AttachImageDest, type AttachToSheetOptions, type AttachUndoToken,
  type LineInboxItem, type LineInboxTab, type MergeSheetOption, type LineFileLink,
} from "@/lib/design-line-inbox-shared";
import { DateInput } from "@/components/date-input";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import dynamic from "next/dynamic";
import { DesignSheetPickerModal } from "@/components/design-sheet-picker";
import { LINE_INBOX_API } from "./line-inbox-button";
import { patternStatus } from "@/lib/pattern-tickets";
import type { TicketRow, TicketType } from "@/app/design/pattern-tickets/types";
// ป๊อปเปิดตั๋วงานช่างตัวจริง (โหลดเมื่อกด "ส่งให้งานช่าง…" เท่านั้น)
const CreateTicketModal = dynamic(() => import("@/app/design/pattern-tickets/create-modal").then((m) => m.CreateTicketModal), { ssr: false });

// ปุ่ม + ตัวนับอยู่ไฟล์เบา ./line-inbox-button (หน้าแม่โหลดลิ้นชักนี้ตอนกดเปิด) · ส่งต่อชื่อเดิมไว้
export { LineInboxButton, useLineInboxCount } from "./line-inbox-button";
const API = LINE_INBOX_API;
const TABS: LineInboxTab[] = ["pending", "rejected", "converted"];

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const shortDate = (d: string | null) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" }) : null;

export function LineInboxDrawer({ open, onClose, canEdit, sheets, onConvert, onOpenSheet, onChanged, mergeItemId }: {
  open: boolean; onClose: () => void; canEdit: boolean;
  /** ไม่ใช้แล้ว (ตั้งค่ากลุ่มไลน์ย้ายไปเมนูตั้งค่า) — คงไว้ไม่ให้หน้าแม่พัง */
  isAdmin?: boolean;
  /** ใบงานบนบอร์ด (ใหม่สุดก่อน) — ให้เลือกตอน "รวมกับงาน…" แนบรูปเข้าใบที่มีแล้ว */
  sheets: MergeSheetOption[];
  /** กด "เปิดใบงาน" — หน้าแม่เปิดฟอร์มสร้างใบงาน (กรอกจากร่าง) */
  onConvert: (item: LineInboxItem) => void;
  onOpenSheet: (sheetId: string) => void;
  /** จำนวนในกล่องเปลี่ยน (ตีตก/กู้คืน/วางเอง) — ให้หน้าแม่โหลดป้ายใหม่ */
  onChanged: () => void;
  /** เปิดมาจากป๊อปเตือน "รวมกับงานที่มีอยู่แล้ว" → เปิดป๊อปรวมงานของร่างนี้ทันทีที่โหลดเสร็จ */
  mergeItemId?: string | null;
}) {
  const t = useT();
  const toast = useToast();
  const [tab, setTab] = useState<LineInboxTab>("pending");
  const [items, setItems] = useState<LineInboxItem[]>([]);
  const [counts, setCounts] = useState<Record<LineInboxTab, number>>({ pending: 0, rejected: 0, converted: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [mergeFrom, setMergeFrom] = useState<LineInboxItem | null>(null);
  /** "ไม่ใช่งาน" ต้องยืนยันก่อน (กันเผลอกด · เจ้าของสั่ง 2026-12-13) */
  const [confirmReject, setConfirmReject] = useState<LineInboxItem | null>(null);
  const mergeOpened = useRef<string | null>(null);
  const [attachTo, setAttachTo] = useState<LineInboxItem | null>(null);
  /** ไฟล์ที่กำลังส่งเข้าใบงาน / ตั๋วงานช่าง */
  const [sendSheet, setSendSheet] = useState<{ it: LineInboxItem; f: LineInboxFile } | null>(null);
  const [sendTicket, setSendTicket] = useState<{ it: LineInboxItem; f: LineInboxFile } | null>(null);
  // 🖱️ คลิกขวา/กดค้างที่รายการ = คำสั่งเดียวกับปุ่มในแถว (ของกลาง components/context-menu)
  const ctx = useContextMenu();
  const rowMenu = (it: LineInboxItem): ContextMenuItem[] => {
    const m: ContextMenuItem[] = [];
    if (it.sheet?.id) m.push({ key: "view", icon: "external-link", label: t("เปิดดูใบงาน", "View sheet"), shortcut: "Enter", onSelect: () => onOpenSheet(it.sheet!.id) });
    if (!canEdit || busyId === it.id) return m;
    if (it.status === "pending") {
      m.push({ key: "convert", icon: "plus", label: t("เปิดใบงาน", "Open sheet"), shortcut: "Enter", onSelect: () => onConvert(it) });
      m.push({ key: "merge", icon: "link", label: t("รวมกับงาน…", "Merge…"), shortcut: "M", onSelect: () => setMergeFrom(it) });
      m.push({ key: "attach-file", icon: "upload", label: t("แนบไฟล์งาน…", "Attach work files…"), shortcut: "F", onSelect: () => setAttachTo(it) });
      if (it.ai_error) m.push({ key: "reread", icon: "sparkles", label: t("AI อ่านใหม่", "Re-read"), shortcut: "R", onSelect: () => void act(it, "reread") });
      m.push({ key: "reject", icon: "ban", label: t("ไม่ใช่งาน", "Not a job"), shortcut: "X", danger: true, onSelect: () => setConfirmReject(it) });
    }
    if (it.status === "rejected") m.push({ key: "restore", icon: "arrow-back-up", label: t("กู้คืน", "Restore"), shortcut: "U", onSelect: () => void act(it, "restore") });
    return m;
  };

  /** เมนู ⋯ ของไฟล์ 1 ไฟล์ (กด ⋯ / คลิกขวา / กดค้างที่ชิป) */
  const fileMenu = (it: LineInboxItem, f: LineInboxFile): ContextMenuItem[] => {
    const m: ContextMenuItem[] = [
      { key: "drive", icon: "external-link", label: t("เปิดใน Drive", "Open in Drive"), onSelect: () => { window.open(f.drive_url, "_blank", "noopener"); } },
      { key: "download", icon: "download", label: t("ดาวน์โหลด", "Download"), onSelect: () => { window.open(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(f.drive_file_id)}`, "_blank", "noopener"); } },
    ];
    // ไฟล์เดียวส่งเข้าหลายที่ได้ (ทางลัด Drive ชี้ไฟล์เดิม ไม่ก๊อปซ้ำ) — ส่งแล้วยังส่งที่อื่นต่อได้
    if (canEdit) {
      m.push({ key: "to-sheet", icon: "file-text", label: t("บันทึกเข้าใบงาน…", "Save to design sheet…"), onSelect: () => setSendSheet({ it, f }) });
      m.push({ key: "to-ticket", icon: "send", label: t("ส่งให้งานช่าง…", "Send to pattern maker…"), onSelect: () => setSendTicket({ it, f }) });
    }
    if (canEdit && it.status === "pending" && busyId !== it.id) {
      m.push({ key: "remove", icon: "trash", label: t("เอาไฟล์ออกจากงานนี้", "Remove from this job"), danger: true, onSelect: () => void removeFile(it, f) });
    }
    return m;
  };
  const openFileMenu = (e: ReactMouseEvent, it: LineInboxItem, f: LineInboxFile) => {
    e.preventDefault(); e.stopPropagation();
    ctx.open(e, fileMenu(it, f), { title: f.name });
  };
  const fileAct = async (it: LineInboxItem, f: LineInboxFile, action: "file_remove" | "file_restore") => {
    const r = await apiFetch(API, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: it.id, action, asset_id: f.asset_id }) });
    const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || t("ทำรายการไม่สำเร็จ", "Action failed"));
  };
  /** ส่งไฟล์ 1 ไฟล์เข้าใบงาน / ตั๋ว → คืน link (ใช้ย้อนกลับ) */
  const sendFile = async (it: LineInboxItem, f: LineInboxFile, target: "sheet" | "ticket", targetId: string): Promise<LineFileLink> => {
    const r = await apiFetch(API, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: it.id, action: "file_send", asset_id: f.asset_id, target, target_id: targetId }) });
    const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || t("ส่งไฟล์ไม่สำเร็จ", "Could not send the file"));
    return j.link as LineFileLink;
  };
  const unsendFile = async (it: LineInboxItem, link: LineFileLink) => {
    try {
      const r = await apiFetch(API, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: it.id, action: "file_unsend", link }) });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || t("ย้อนกลับไม่สำเร็จ", "Undo failed"));
      toast.success(t("ย้อนกลับแล้ว — เอาไฟล์ออกจากปลายทางแล้ว", "Undone — file removed from the target"));
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
  };
  /** ส่งแล้ว: แจ้งผล + ปุ่มย้อนกลับ */
  const sentToast = (it: LineInboxItem, f: LineInboxFile, link: LineFileLink) => {
    const where = link.kind === "design_sheet" ? t(`ใบงาน ${link.label}`, `sheet ${link.label}`) : t(`ตั๋วงานช่าง ${link.label}`, `ticket ${link.label}`);
    toast.action(t(`ใส่ ${f.name} เข้า${where}แล้ว (ทางลัดชี้ไฟล์เดิม)`, `Added ${f.name} to ${where} (shortcut to the same file)`),
      t("ย้อนกลับ", "Undo"), () => { void unsendFile(it, link); }, { ms: 10000 });
  };
  /** เอาไฟล์ออก (ไฟล์ใน Drive ไม่ถูกลบ) + ปุ่มย้อนกลับในแจ้งผล */
  const removeFile = async (it: LineInboxItem, f: LineInboxFile) => {
    setBusyId(it.id);
    try {
      await fileAct(it, f, "file_remove");
      toast.action(t(`เอา ${f.name} ออกจากงานแล้ว (ไฟล์ใน Drive ยังอยู่)`, `Removed ${f.name} (still in Drive)`), t("ย้อนกลับ", "Undo"), () => {
        void fileAct(it, f, "file_restore").then(() => { toast.success(t("คืนไฟล์แล้ว", "File restored")); void load(); })
          .catch((e) => toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")));
      }, { ms: 10000 });
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ทำรายการไม่สำเร็จ", "Action failed")); }
    finally { setBusyId(null); }
  };

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const r = await apiFetch(`${API}?tab=${tab}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดไม่สำเร็จ", "Load failed"));
      setItems((j.items ?? []) as LineInboxItem[]);
      if (j.counts) setCounts(j.counts);
    } catch (e) { setError(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Load failed")); }
    finally { setLoading(false); }
  }, [tab, t]);
  useEffect(() => { if (open) void load(); }, [open, load]);
  useEffect(() => {
    if (!open || !mergeItemId || mergeOpened.current === mergeItemId) return;
    const it = items.find((x) => x.id === mergeItemId && x.status === "pending");
    if (it) { mergeOpened.current = mergeItemId; setMergeFrom(it); }
  }, [open, mergeItemId, items]);

  const act = async (item: LineInboxItem, action: "reject" | "restore" | "reread") => {
    setBusyId(item.id);
    try {
      const r = await apiFetch(API, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id, action }) });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || t("ทำรายการไม่สำเร็จ", "Action failed"));
      if (action === "reject") {
        setConfirmReject(null);
        toast.action(t("ย้ายไป \"ไม่ใช่งาน\" แล้ว — กู้คืนได้", "Moved to \"Not a job\" — can be restored"), t("ย้อนกลับ", "Undo"), () => { void act(item, "restore"); }, { ms: 10000 });
      }
      if (action === "restore") toast.success(t("กู้คืนเข้ากล่องแล้ว", "Restored to the inbox"));
      if (action === "reread") j.ai_error ? toast.error(String(j.ai_error)) : toast.success(t("AI อ่านใหม่แล้ว", "AI re-read done"));
      await load(); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ทำรายการไม่สำเร็จ", "Action failed")); }
    finally { setBusyId(null); }
  };

  /** รวมร่าง mergeFrom เข้าร่างอื่น / ใบงานที่มีแล้ว — คืน true = สำเร็จ (ปิดป๊อป) */
  const merge = async (target: { inboxId?: string; sheetId?: string; options?: AttachToSheetOptions }): Promise<boolean> => {
    if (!mergeFrom) return false;
    const fromId = mergeFrom.id;
    setBusyId(fromId);
    try {
      const r = await apiFetch(API, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: fromId, action: "merge", target_inbox_id: target.inboxId, target_sheet_id: target.sheetId, options: target.options }),
      });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || t("รวมงานไม่สำเร็จ", "Merge failed"));
      if (target.sheetId && j.undo) {
        // แจ้งผลบอกว่าอะไรไปลงตรงไหน + ปุ่ม "ย้อนกลับ" (เอารูป/คอมเมนต์/วันที่ที่เพิ่งใส่ออก)
        const parts: string[] = [];
        if (j.images) parts.push(t(`รูป ${j.images} รูป → ไฟล์แนบ`, `${j.images} image(s) → attachments`));
        if (j.files) parts.push(t(`ไฟล์งาน ${j.files} ไฟล์ → Drive ใบงาน`, `${j.files} file(s) → sheet Drive`));
        if (j.comment) parts.push(j.comment_images ? t(`Comment ลูกค้า + รูป ${j.comment_images}`, `customer comment + ${j.comment_images} image(s)`) : t("Comment ลูกค้า", "customer comment"));
        for (const f of (j.dates ?? []) as string[]) parts.push(f === "deadline" ? t("วันส่งงาน", "due date") : t("วันนัด", "appointment"));
        const undoToken = j.undo as AttachUndoToken;
        toast.action(t(`ใส่ใบงาน ${j.target_label} แล้ว: ${parts.join(" · ") || "-"}`, `Added to ${j.target_label}: ${parts.join(" · ") || "-"}`),
          t("ย้อนกลับ", "Undo"), () => { void undoAttach(undoToken); }, { ms: 10000 });
      } else {
        toast.success(target.sheetId
          ? t(`แนบรูป ${j.images} รูปเข้าใบงาน ${j.target_label} แล้ว`, `Attached ${j.images} image(s) to ${j.target_label}`)
          : t(`รวมเข้ากับ "${j.target_label}" แล้ว`, `Merged into "${j.target_label}"`));
      }
      setMergeFrom(null);
      await load(); onChanged();
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : t("รวมงานไม่สำเร็จ", "Merge failed")); return false; }
    finally { setBusyId(null); }
  };

  /** ย้อนกลับการแนบเข้าใบงาน — ร่างกลับไป "รอเปิดใบงาน" */
  const undoAttach = async (undo: AttachUndoToken) => {
    try {
      const r = await apiFetch(API, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: undo.inbox_id, action: "undo_attach", undo }),
      });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || t("ย้อนกลับไม่สำเร็จ", "Undo failed"));
      toast.success(t("ย้อนกลับแล้ว — งานกลับไปรอเปิดใบงาน", "Undone — the draft is back in the inbox"));
      await load(); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
  };

  return (
    <>
      <Drawer open={open} onClose={onClose} size="lg" storageKey="design-line-inbox"
        title={t("งานจากไลน์", "Jobs from LINE")}
        description={t("ข้อความ + รูป + ไฟล์งานที่ส่งในกลุ่มไลน์ส่งงานออกแบบ — ตรวจแล้วกดเปิดใบงาน", "Messages, images + work files sent in the design LINE group — review, then open a design sheet")}
        headerActions={() => (
          <button type="button" onClick={() => void load()} title={t("รีเฟรช", "Refresh")} aria-label={t("รีเฟรช", "Refresh")}
            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"><Icon name="refresh" /></button>
        )}>
        <div className="space-y-3">

          <div className="flex gap-1.5">
            {TABS.map((k) => (
              <button key={k} type="button" onClick={() => setTab(k)}
                className={`h-8 rounded-full border px-3 text-xs font-medium ${tab === k ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                {t(LINE_INBOX_TAB_LABEL[k], k === "pending" ? "Waiting" : k === "rejected" ? "Not a job" : "Opened")}
                <span className="ml-1 opacity-70">{counts[k]}</span>
              </button>
            ))}
          </div>
          {tab !== "pending" && <p className="text-[11px] text-slate-400">{t("แสดง 30 วันล่าสุด", "Last 30 days")}</p>}

          {loading && items.length === 0 ? <LoadingState />
            : error ? <ErrorState hint={error} onRetry={() => void load()} />
            : items.length === 0 ? (
              <EmptyState icon={<Icon name="chat" />}
                title={tab === "pending" ? t("ยังไม่มีงานรอเปิดใบงาน", "No jobs waiting") : t("ไม่มีรายการ", "Nothing here")}
                hint={tab === "pending" ? t("ส่งข้อความ + รูปในกลุ่มไลน์ส่งงานออกแบบ แล้วงานจะโผล่ที่นี่", "Send a message + images in the design LINE group and it shows up here") : undefined} />
            ) : (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                {items.map((it) => (
                  <InboxRow key={it.id} it={it} canEdit={canEdit} busy={busyId === it.id}
                    expanded={!!expanded[it.id]} onToggle={() => setExpanded((m) => ({ ...m, [it.id]: !m[it.id] }))}
                    onConvert={() => onConvert(it)} onAct={(a) => (a === "reject" ? setConfirmReject(it) : void act(it, a))} onMerge={() => setMergeFrom(it)} onOpenSheet={onOpenSheet}
                    onFileMenu={(e, f) => openFileMenu(e, it, f)}
                    menuProps={ctx.bind(() => rowMenu(it), { title: it.name ?? undefined })} />
                ))}
              </ul>
            )}

          {canEdit && tab === "pending" && (
            <LineFileDrop inboxId={null} onDone={() => { void load(); onChanged(); }}
              hint={t("ไฟล์งานใหญ่ / ไลน์ส่งไม่ได้ — ลากมาวาง = งานใหม่ (ไฟล์ละไม่เกิน 5GB)", "Big work files the LINE group can't take — drop here = new job (up to 5GB each)")} />
          )}
          {canEdit && tab === "pending" && <ManualDraft onDone={() => { void load(); onChanged(); }} />}
        </div>
      </Drawer>
      {mergeFrom && (
        <MergeDialog from={mergeFrom} drafts={items.filter((x) => x.status === "pending" && x.id !== mergeFrom.id)} sheets={sheets}
          busy={busyId === mergeFrom.id} onClose={() => setMergeFrom(null)} onMerge={merge} />
      )}
      <ConfirmDialog open={!!confirmReject} onClose={() => setConfirmReject(null)} variant="danger" loading={!!confirmReject && busyId === confirmReject.id}
        onConfirm={() => { if (confirmReject) void act(confirmReject, "reject"); }}
        title={t("ไม่ใช่งาน / ไม่ต้องเพิ่ม?", "Not a job / skip it?")}
        message={t(`"${confirmReject?.name || confirmReject?.text?.slice(0, 40) || "งานนี้"}" จะไม่ต้องเปิดใบงาน — ย้ายไปแท็บ "ไม่ใช่งาน" (กู้คืนได้ภายหลัง)`, `"${confirmReject?.name || confirmReject?.text?.slice(0, 40) || "This job"}" won't need a sheet — it moves to "Not a job" (can be restored later)`)}
        confirmText={t("ยืนยัน ไม่ใช่งาน", "Yes, not a job")} />
      {attachTo && (
        <ERPModal open onClose={() => setAttachTo(null)} size="md" storageKey="design-line-inbox-attach"
          title={t("แนบไฟล์งาน", "Attach work files")}
          description={t(`เข้างาน "${attachTo.name ?? "ร่างนี้"}" · ต้นฉบับเก็บใน Google Drive`, `Into "${attachTo.name ?? "this draft"}" · originals kept in Google Drive`)}>
          <LineFileDrop inboxId={attachTo.id} onDone={() => { setAttachTo(null); void load(); }} />
        </ERPModal>
      )}
      {sendSheet && (
        <DesignSheetPickerModal open onClose={() => setSendSheet(null)}
          title={t("บันทึกไฟล์เข้าใบงาน", "Save file to design sheet")} confirmText={t("ใส่เข้าใบงานนี้", "Add to this sheet")}
          initialBrand={sendSheet.it.brand_name}
          head={<FileHead f={sendSheet.f} note={t("ไฟล์เข้าโฟลเดอร์ Drive ของใบงาน (ทางลัดชี้ไฟล์เดิม ไม่ก๊อปซ้ำ)", "Goes into the sheet's Drive folder (shortcut, no copy)")} />}
          onConfirm={async (s) => {
            const { it, f } = sendSheet;
            try { const link = await sendFile(it, f, "sheet", s.id); setSendSheet(null); sentToast(it, f, link); void load(); }
            catch (e) { toast.error(e instanceof Error ? e.message : t("ส่งไฟล์ไม่สำเร็จ", "Could not send the file")); }
          }} />
      )}
      {sendTicket && (
        <TicketSendDialog it={sendTicket.it} f={sendTicket.f} onClose={() => setSendTicket(null)}
          onSend={async (ticketId) => { const { it, f } = sendTicket; const link = await sendFile(it, f, "ticket", ticketId); sentToast(it, f, link); void load(); }} />
      )}
      {ctx.element}
    </>
  );
}

function InboxRow({ it, canEdit, busy, expanded, onToggle, onConvert, onAct, onMerge, onOpenSheet, onFileMenu, menuProps }: {
  it: LineInboxItem; canEdit: boolean; busy: boolean; expanded: boolean; onToggle: () => void;
  onConvert: () => void; onAct: (a: "reject" | "restore" | "reread") => void; onMerge: () => void; onOpenSheet: (id: string) => void;
  onFileMenu: (e: ReactMouseEvent, f: LineInboxFile) => void;
  /** คลิกขวา/กดค้าง = เมนูคำสั่ง (ctx.bind ของเมนูคลิกขวากลาง) */
  menuProps?: ReturnType<ReturnType<typeof useContextMenu>["bind"]>;
}) {
  const t = useT();
  const deadline = shortDate(it.deadline);
  const longText = (it.text ?? "").length > 90 || (it.text ?? "").includes("\n");
  return (
    <li className="px-3 py-2.5" {...menuProps}>
      <div className="flex gap-3">
        <div className="flex shrink-0 gap-1">
          {it.images.length === 0
            ? it.files[0]
              ? <span className="flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50"><FileTypeIcon ext={it.files[0].ext || it.files[0].name} size={26} /></span>
              : <span className="flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-300"><Icon name="image" size={20} /></span>
            : it.images.slice(0, 2).map((u) => <HoverImage key={u} url={u} size={48} previewSize={360} rounded="rounded-lg" />)}
          {it.images.length > 2 && <span className="self-end text-[11px] text-slate-400">+{it.images.length - 2}</span>}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium text-slate-800">{it.name ?? t("(ยังไม่มีชื่องาน)", "(No job name yet)")}</span>
            {it.source === "manual" && <span className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-500">{t("วางเอง", "Manual")}</span>}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
            <span>{it.brand_name ?? t("ไม่ระบุแบรนด์", "No brand")}</span>
            <span>·</span>
            <span>{deadline ? `${t("ส่ง", "Due")} ${deadline}` : t("ไม่มีวันส่ง", "No due date")}</span>
            {it.appointment && <><span>·</span><span>{t("นัด", "Appt")} {shortDate(it.appointment)}</span></>}
            <span>·</span>
            <span>{it.images.length} {t("รูป", "img")}{it.files.length > 0 && ` · ${it.files.length} ${t("ไฟล์", "file(s)")}`}</span>
            <span>·</span>
            <span>{it.sender_name ?? t("ไม่ทราบชื่อ", "Unknown")} {when(it.last_message_at)}</span>
          </div>
          {it.text && (
            <p className={`mt-1 whitespace-pre-line text-xs text-slate-600 ${expanded ? "" : "line-clamp-2"}`}>{it.text}</p>
          )}
          {it.text && longText && (
            <button type="button" onClick={onToggle} className="text-[11px] text-slate-400 underline">{expanded ? t("ย่อ", "Less") : t("ดูข้อความทั้งหมด", "Show all")}</button>
          )}
          {it.files.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {it.files.map((f) => <FileChip key={f.asset_id} f={f} onMenu={(e) => onFileMenu(e, f)} />)}
            </div>
          )}
          {it.ai_error && (
            <p className="mt-1 text-[11px] text-rose-600"><Icon name="ai" /> {t("AI อ่านไม่สำเร็จ", "AI read failed")}: {it.ai_error}</p>
          )}
          {it.dups.map((d, i) => (
            <p key={i} className="mt-1 text-[11px] text-amber-700">
              <Icon name="warning" /> {t("อาจซ้ำ", "Possible duplicate")}: {d.sheet_id
                ? <button type="button" className="underline" onClick={() => onOpenSheet(d.sheet_id as string)}>{d.label}</button>
                : d.label}
            </p>
          ))}
          {it.status === "converted" && (
            <p className="mt-1 text-xs text-emerald-700">
              <Icon name="done" /> {t("เปิดใบงานแล้ว", "Opened as")} {it.sheet
                ? <button type="button" className="font-medium underline" onClick={() => onOpenSheet(it.sheet!.id)}>{it.sheet.code ?? t("ใบงาน", "sheet")}</button>
                : null}
              {it.converted_by_name ? ` · ${it.converted_by_name}` : ""} {when(it.converted_at)}
            </p>
          )}
          {it.status === "rejected" && (
            <p className="mt-1 text-xs text-slate-500">
              {t("ไม่ใช่งาน", "Not a job")} · {it.rejected_by === "AI" ? t("AI ย้ายให้ (ข้อความคุยเล่น)", "moved by AI (chit-chat)") : it.rejected_by}
              {it.reject_reason && it.rejected_by !== "AI" ? ` · ${it.reject_reason}` : ""} {when(it.rejected_at)}
            </p>
          )}
        </div>
      </div>
      {canEdit && it.status !== "converted" && (
        <div className="mt-2 flex flex-wrap justify-end gap-1.5">
          {it.status === "pending" && (
            <>
              {it.ai_error && (
                <button type="button" disabled={busy} onClick={() => onAct("reread")}
                  className="h-8 rounded-md border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon name="ai" /> {t("AI อ่านใหม่", "Re-read")}</button>
              )}
              <button type="button" disabled={busy} onClick={() => onAct("reject")}
                className="h-8 rounded-md border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50">{t("ไม่ใช่งาน", "Not a job")}</button>
              <button type="button" disabled={busy} onClick={onMerge}
                title={t("รูปส่งช้าเกิน 5 นาที / คนอื่นส่งช่วย — ย้ายไปรวมกับงานอื่นหรือแนบเข้าใบงานที่มีแล้ว", "Images sent late / by someone else — merge into another job or an existing sheet")}
                className="h-8 rounded-md border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon name="link" /> {t("รวมกับงาน…", "Merge…")}</button>
              <button type="button" disabled={busy} onClick={onConvert}
                className="h-8 rounded-md bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"><Icon name="add" /> {t("เปิดใบงาน", "Open sheet")}</button>
            </>
          )}
          {it.status === "rejected" && (
            <button type="button" disabled={busy} onClick={() => onAct("restore")}
              className="h-8 rounded-md border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon name="back" /> {t("กู้คืน", "Restore")}</button>
          )}
        </div>
      )}
    </li>
  );
}

/** ชิปไฟล์งาน: พรีวิว (ถ้ามี) หรือไอคอนชนิดไฟล์ · ชื่อ · ขนาด · ส่งไปที่ไหนแล้ว · ⋯ เมนู (คลิกขวา/กดค้างก็เปิดเมนูเดียวกัน) */
function FileChip({ f, onMenu }: { f: LineInboxFile; onMenu: (e: ReactMouseEvent) => void }) {
  const t = useT();
  return (
    <span onContextMenu={onMenu} title={f.name}
      className="inline-flex max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 py-1 pl-1 pr-0.5 sm:max-w-[18rem]">
      {f.preview_url
        ? <HoverImage url={f.preview_url} size={32} previewSize={360} rounded="rounded-md" />
        : <span className="flex h-8 w-8 shrink-0 items-center justify-center"><FileTypeIcon ext={f.ext || f.name} size={22} /></span>}
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-xs font-medium text-slate-700">{f.name}</span>
        <span className="block truncate text-[10.5px] text-slate-500">
          {[(f.ext ?? "").toUpperCase(), fileSizeLabel(f.size)].filter(Boolean).join(" · ")}
          {f.sent_to.length > 0 && <span className="ml-1 text-emerald-700">· {t("ส่งแล้ว", "sent")}: {f.sent_to.map((x) => x.label).join(", ")}</span>}
        </span>
      </span>
      <button type="button" onClick={onMenu} aria-label={t("เมนูไฟล์", "File menu")}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-white sm:h-7 sm:w-7"><Icon name="dots-vertical" /></button>
    </span>
  );
}

/**
 * ลากไฟล์งานวาง / กดแนบ → ต้นฉบับขึ้น Google Drive (ของกลาง DriveUploadBox) → ลงคลัง + เข้าร่าง
 *   inboxId = เข้าร่างนี้ · null = ไฟล์ชุดเดียวกัน (วางทีเดียว) เปิดเป็นร่างใหม่ 1 ร่าง
 */
function LineFileDrop({ inboxId, onDone, hint }: { inboxId: string | null; onDone: () => void; hint?: string }) {
  const target = useRef<string | null>(inboxId);
  const post = async (body: Record<string, unknown>) => {
    const r = await apiFetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  };
  return (
    <DriveUploadBox list={null} hint={hint}
      startUpload={async (file) => (await post({ step: "file_start", name: file.name, mime: file.type, size: file.size })).data}
      onFileUploaded={async ({ file, driveFileId }) => {
        const j = await post({ step: "file_finish", drive_file_id: driveFileId, name: file.name, mime: file.type, size: file.size, inbox_id: target.current });
        target.current = j.inbox_id ?? target.current;
      }}
      onUploaded={() => { target.current = inboxId; onDone(); }} />
  );
}

type MergePick = { kind: "draft"; item: LineInboxItem } | { kind: "sheet"; sheet: MergeSheetOption };

/**
 * "รวมกับงาน…" — เลือกปลายทาง: ร่างอื่นที่รอเปิดใบงาน หรือใบงานที่มีแล้ว (ใบงานบนบอร์ด ค้นด้วยเลข DS/ชื่อ/แบรนด์)
 * งานที่ระบบเดาว่าซ้ำ (รูปเดียวกัน / ชื่อคล้าย) ขึ้นก่อนพร้อมป้าย "แนะนำ"
 */
function MergeDialog({ from, drafts, sheets, busy, onClose, onMerge }: {
  from: LineInboxItem; drafts: LineInboxItem[]; sheets: MergeSheetOption[]; busy: boolean;
  onClose: () => void; onMerge: (target: { inboxId?: string; sheetId?: string; options?: AttachToSheetOptions }) => Promise<boolean>;
}) {
  const t = useT();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<MergePick | null>(null);
  const [dest, setDest] = useState<DestState>(() => initialDest(from));
  const query = q.trim().toLowerCase();
  const sugSheets = useMemo(() => new Set(from.dups.map((d) => d.sheet_id).filter(Boolean) as string[]), [from]);
  const sugDrafts = useMemo(() => new Set(from.dups.map((d) => d.inbox_id).filter(Boolean) as string[]), [from]);

  const draftList = useMemo(() => {
    const m = drafts.filter((d) => !query || [d.name, d.text, d.sender_name, d.brand_name].some((v) => (v ?? "").toLowerCase().includes(query)));
    return [...m.filter((d) => sugDrafts.has(d.id)), ...m.filter((d) => !sugDrafts.has(d.id))];
  }, [drafts, query, sugDrafts]);
  const sheetList = useMemo(() => {
    const m = sheets.filter((s) => !query || `${s.code} ${s.name} ${s.brand_name ?? ""}`.toLowerCase().includes(query));
    return [...m.filter((s) => sugSheets.has(s.id)), ...m.filter((s) => !sugSheets.has(s.id))].slice(0, query ? 30 : 12);
  }, [sheets, query, sugSheets]);

  const n = from.images.length;
  const nf = from.files.length;
  const summary = !pick ? null
    : pick.kind === "draft"
      ? t(`ย้ายรูป ${n} รูป${nf ? ` + ไฟล์งาน ${nf} ไฟล์` : ""}${from.text ? " + ข้อความ" : ""} ไปต่อท้าย "${pick.item.name ?? "ร่างที่เลือก"}" · งานนี้จะหายจากกล่อง (มีประวัติเก็บไว้)`,
        `Move ${n} image(s)${from.text ? " + text" : ""} into "${pick.item.name ?? "selected draft"}" · this draft leaves the inbox (kept in history)`)
      : sheetSummary(dest, pick.sheet.code, t);

  const confirm = () => {
    if (!pick) { toast.error(t("เลือกงานที่จะรวมก่อน", "Pick a job to merge into")); return; }
    if (pick.kind === "draft") { void onMerge({ inboxId: pick.item.id }); return; }
    const options = destToOptions(dest);
    if (n === 0 && !options.comment_text && !options.deadline && !options.appointment_date && !options.file_ids?.length) {
      toast.error(t("ยังไม่ได้เลือกว่าจะใส่อะไรเข้าใบงาน — ติ๊กข้อความ ไฟล์ หรือวันที่อย่างน้อย 1 อย่าง", "Nothing selected — tick the text, a file or a date"));
      return;
    }
    void onMerge({ sheetId: pick.sheet.id, options });
  };

  const rowCls = (on: boolean) =>
    `flex w-full items-center gap-2.5 px-3 py-2 text-left ${on ? "bg-emerald-50 ring-1 ring-inset ring-emerald-300" : "hover:bg-slate-50"}`;
  const sugTag = <span className="rounded bg-amber-100 px-1.5 text-[10px] font-medium text-amber-800">{t("แนะนำ", "Suggested")}</span>;

  return (
    <ERPModal open onClose={onClose} size={pick?.kind === "sheet" ? "lg" : "md"} defaultExpanded={false} storageKey="design-line-inbox-merge"
      title={t("รวมกับงาน…", "Merge into…")}
      description={t(`"${from.name ?? "ร่างนี้"}" · ${n} รูป — เลือกงานที่จะรวมด้วย`, `"${from.name ?? "This draft"}" · ${n} image(s) — pick where it belongs`)}
      footer={(
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          {summary && <p className="mr-auto min-w-0 flex-1 text-xs text-slate-600">{summary}</p>}
          <button type="button" onClick={onClose} className="h-9 rounded-md border border-slate-200 px-3 text-sm text-slate-600">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={busy} onClick={confirm}
            className="h-9 rounded-md bg-slate-900 px-4 text-sm font-medium text-white disabled:opacity-50">
            {busy ? t("กำลังรวม…", "Merging…") : pick?.kind === "sheet" ? t("แนบเข้าใบงาน", "Attach to sheet") : t("รวมงาน", "Merge")}
          </button>
        </div>
      )}>
      <div className="space-y-3">
        {pick?.kind === "sheet" && (
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <span className="min-w-0 flex-1 truncate text-sm"><span className="font-medium">{pick.sheet.code}</span> {pick.sheet.name}</span>
            <button type="button" onClick={() => setPick(null)} className="shrink-0 text-xs text-slate-500 underline">{t("เปลี่ยนใบงาน", "Change")}</button>
          </div>
        )}
        {pick?.kind === "sheet" && <SheetDestination from={from} sheet={pick.sheet} value={dest} onChange={setDest} />}
        {pick?.kind !== "sheet" && (<>
        <div className="relative">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" /></span>
          <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus
            placeholder={t("ค้นเลข DS / ชื่องาน / แบรนด์ / คนส่ง", "Search DS no. / name / brand / sender")}
            className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-3 text-sm" />
        </div>

        <section>
          <p className="mb-1 text-xs font-medium text-slate-500">{t("ร่างอื่นที่รอเปิดใบงาน", "Other drafts waiting")}</p>
          {draftList.length === 0
            ? <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-400">{t("ไม่มีร่างอื่นในกล่อง", "No other drafts")}</p>
            : (
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
                {draftList.map((d) => (
                  <li key={d.id}>
                    <button type="button" className={rowCls(pick?.kind === "draft" && pick.item.id === d.id)} onClick={() => setPick({ kind: "draft", item: d })}>
                      {d.images[0]
                        ? <HoverImage url={d.images[0]} size={36} previewSize={280} rounded="rounded-md" />
                        : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-300"><Icon name="image" /></span>}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm text-slate-800"><span className="truncate">{d.name ?? t("(ยังไม่มีชื่องาน)", "(No name yet)")}</span>{sugDrafts.has(d.id) && sugTag}</span>
                        <span className="block truncate text-[11px] text-slate-500">{d.images.length} {t("รูป", "img")} · {d.sender_name ?? t("ไม่ทราบชื่อ", "Unknown")} {when(d.last_message_at)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </section>

        <section>
          <p className="mb-1 text-xs font-medium text-slate-500">{t("ใบงานที่มีแล้ว (แนบรูปเข้าใบ)", "Existing sheets (attach images)")}</p>
          {sheetList.length === 0
            ? <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-400">{t("ไม่พบใบงาน ลองค้นด้วยเลข DS", "No sheets found — try a DS number")}</p>
            : (
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
                {sheetList.map((s) => (
                  <li key={s.id}>
                    <button type="button" className={rowCls(false)} onClick={() => setPick({ kind: "sheet", sheet: s })}>
                      {s.cover_url
                        ? <HoverImage url={s.cover_url} size={36} previewSize={280} rounded="rounded-md" />
                        : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-300"><Icon name="image" /></span>}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm text-slate-800">
                          <span className="shrink-0 font-medium">{s.code}</span><span className="truncate">{s.name}</span>{sugSheets.has(s.id) && sugTag}
                        </span>
                        <span className="block truncate text-[11px] text-slate-500">{s.brand_name ?? t("ไม่ระบุแบรนด์", "No brand")}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          {!query && sheets.length > sheetList.length && (
            <p className="mt-1 text-[11px] text-slate-400">{t("แสดงใบที่แก้ล่าสุด — พิมพ์ค้นเพื่อหาใบอื่น", "Showing recently updated — type to search others")}</p>
          )}
        </section>
        </>)}
      </div>
    </ERPModal>
  );
}

/** สรุปท้ายป๊อป: อะไรจะไปลงตรงไหน */
function sheetSummary(d: DestState, code: string, t: (th: string, en: string) => string): string {
  const o = destToOptions(d);
  const att = o.image_dest.filter((x) => x === "attach").length;
  const com = o.image_dest.length - att;
  const parts: string[] = [];
  if (att) parts.push(t(`รูป ${att} → ไฟล์แนบ`, `${att} img → files`));
  if (o.comment_text || com) parts.push(com ? t(`Comment ลูกค้า + รูป ${com}`, `comment + ${com} img`) : t("Comment ลูกค้า", "comment"));
  if (o.file_ids?.length) parts.push(t(`ไฟล์งาน ${o.file_ids.length} → Drive ใบงาน`, `${o.file_ids.length} file(s) → sheet Drive`));
  if (o.deadline) parts.push(`Deadline ${shortDate(o.deadline)}`);
  if (o.appointment_date) parts.push(t(`วันนัด ${shortDate(o.appointment_date)}`, `appt ${shortDate(o.appointment_date)}`));
  return t(`ใส่ใบงาน ${code}: ${parts.join(" · ") || "ยังไม่ได้เลือก"} · ย้อนกลับได้จากแจ้งผล`, `Into ${code}: ${parts.join(" · ") || "nothing yet"} · undo from the notice`);
}

/** ใช้ทั้งปุ่มเลือกปลายทางรายรูปและปุ่ม "ทั้งหมด" */
function DestToggle({ value, onChange, small = false }: { value: AttachImageDest | "mixed"; onChange: (v: AttachImageDest) => void; small?: boolean }) {
  const t = useT();
  const btn = (k: AttachImageDest, label: string) => (
    <button type="button" onClick={() => onChange(k)} aria-pressed={value === k}
      className={`${small ? "h-6 px-1.5 text-[10px]" : "h-7 px-2.5 text-xs"} rounded-md font-medium ${value === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-white"}`}>
      {label}
    </button>
  );
  return (
    <span className="inline-flex gap-0.5 rounded-lg bg-slate-100 p-0.5">
      {btn("attach", small ? t("ไฟล์แนบ", "Files") : t("ไฟล์แนบ / รูปภาพงานออกแบบ", "Attachments / design images"))}
      {btn("comment", small ? "Comment" : t("รูปใน Comment ลูกค้า", "Customer comment image"))}
    </span>
  );
}

/**
 * ส่วน "ใส่อะไรลงตรงไหน" ตอนเลือกใบงานที่มีแล้ว — รูปรายรูป · ข้อความเป็น Comment ลูกค้า · Deadline / วันนัด
 * วันที่: ติ๊กไว้ให้ถ้า AI เจอวัน · ใบงานมีวันอยู่แล้วโชว์ค่าเดิม + เตือน "จะถูกทับ"
 */
function SheetDestination({ from, sheet, value, onChange }: {
  from: LineInboxItem; sheet: MergeSheetOption; value: DestState; onChange: (v: DestState) => void;
}) {
  const t = useT();
  const [old, setOld] = useState<{ deadline: string | null; appointment_date: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    setOld(null);
    apiFetch(`${API}?sheet_dates=${sheet.id}`).then((r) => r.json()).then((j) => {
      if (alive && !j?.error) setOld({ deadline: j.deadline ?? null, appointment_date: j.appointment_date ?? null });
    }).catch(() => { /* ไม่รู้ค่าเดิมก็ยังเลือกได้ */ });
    return () => { alive = false; };
  }, [sheet.id]);

  const n = from.images.length;
  const allDest: AttachImageDest | "mixed" = value.dest.every((d) => d === "attach") ? "attach" : value.dest.every((d) => d === "comment") ? "comment" : "mixed";
  const set = (patch: Partial<DestState>) => onChange({ ...value, ...patch });
  const dateRow = (key: "deadline" | "appointment", label: string, oldVal: string | null | undefined) => {
    const on = key === "deadline" ? value.useDeadline : value.useAppointment;
    const v = key === "deadline" ? value.deadline : value.appointment;
    const willOverwrite = on && !!v && !!oldVal && oldVal !== v;
    return (
      <div className="rounded-lg border border-slate-200 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-[9rem] flex-1 items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={on}
              onChange={(e) => set(key === "deadline" ? { useDeadline: e.target.checked } : { useAppointment: e.target.checked })} />
            {label}
          </label>
          <DateInput value={v} disabled={!on} quick={false} className="w-36"
            onChange={(iso) => set(key === "deadline" ? { deadline: iso, useDeadline: !!iso || value.useDeadline } : { appointment: iso, useAppointment: !!iso || value.useAppointment })} />
        </div>
        <p className="mt-1 text-[11px] text-slate-500">
          {t("ในใบงานตอนนี้", "Sheet now")}: {old === null ? "…" : shortDate(oldVal ?? null) ?? t("ยังไม่มี", "empty")}
          {willOverwrite && <span className="ml-1.5 font-medium text-amber-700"><Icon name="warning" /> {t("จะถูกทับ", "will be replaced")}</span>}
        </p>
      </div>
    );
  };

  return (
    <section className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
      <p className="text-xs font-semibold text-emerald-800">{t(`ใส่อะไรลงใบงาน ${sheet.code} ตรงไหน`, `What goes where in ${sheet.code}`)}</p>

      {n > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">{t(`รูป ${n} รูป`, `${n} image(s)`)}</span>
            <DestToggle value={allDest} onChange={(d) => set({ dest: value.dest.map(() => d) })} />
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {from.images.map((u, i) => (
              <div key={u} className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 bg-white p-1.5">
                <HoverImage url={u} size={64} previewSize={360} rounded="rounded-md" />
                <DestToggle small value={value.dest[i] ?? "attach"} onChange={(d) => set({ dest: value.dest.map((x, k) => (k === i ? d : x)) })} />
              </div>
            ))}
          </div>
        </div>
      )}

      {from.files.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-600">{t(`ไฟล์งาน ${from.files.length} ไฟล์ → โฟลเดอร์ Drive ของใบงาน`, `${from.files.length} work file(s) → the sheet's Drive folder`)}</p>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white">
            {from.files.map((f) => (
              <li key={f.asset_id}>
                <label className="flex items-center gap-2 px-3 py-1.5 text-sm">
                  <input type="checkbox" checked={value.files.includes(f.asset_id)}
                    onChange={(e) => set({ files: e.target.checked ? [...value.files, f.asset_id] : value.files.filter((x) => x !== f.asset_id) })} />
                  <FileTypeIcon ext={f.ext ?? ""} size={18} />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="shrink-0 text-[11px] text-slate-400">{fileSizeLabel(f.size)}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-1.5">
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={value.useComment} onChange={(e) => set({ useComment: e.target.checked })} />
          {t("ใส่ข้อความเป็น Comment ลูกค้า", "Add the text as a customer comment")}
        </label>
        {value.useComment && (
          <textarea value={value.comment} onChange={(e) => set({ comment: e.target.value })} rows={3}
            placeholder={t("ข้อความที่จะใส่ใน Comment ลูกค้า", "Text for the customer comment")}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" />
        )}
        {!value.useComment && value.dest.includes("comment") && (
          <p className="text-[11px] text-slate-500">{t("มีรูปไป Comment — ระบบใส่ข้อความ \"รูปจากไลน์\" ให้", "Images go to a comment — it will say \"รูปจากไลน์\"")}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-slate-600">
          {t("วันที่", "Dates")}
          {(from.deadline || from.appointment) && <span className="ml-1 font-normal text-slate-400">· <Icon name="ai" /> {t("AI อ่านจากข้อความ", "read by AI from the text")}</span>}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {dateRow("deadline", t("วันส่งงาน / วันนัด", "Due / appointment date"), old?.deadline)}
        </div>
      </div>
    </section>
  );
}

type DestState = {
  dest: AttachImageDest[];
  /** asset_id ของไฟล์งานที่จะส่งเข้า Drive ใบงาน */
  files: string[];
  useComment: boolean; comment: string;
  useDeadline: boolean; deadline: string;
  useAppointment: boolean; appointment: string;
};
const initialDest = (from: LineInboxItem): DestState => ({
  dest: from.images.map(() => "attach"),
  files: from.files.map((f) => f.asset_id),
  useComment: !!from.text, comment: from.text ?? "",
  useDeadline: !!from.deadline, deadline: from.deadline ?? "",
  useAppointment: !!from.appointment, appointment: from.appointment ?? "",
});
const destToOptions = (d: DestState): AttachToSheetOptions => ({
  image_dest: d.dest,
  file_ids: d.files,
  comment_text: d.useComment ? d.comment.trim() || null : null,
  deadline: d.useDeadline && d.deadline ? d.deadline : null,
  appointment_date: d.useAppointment && d.appointment ? d.appointment : null,
});


/** วางเอง (สำรองตอนไลน์มีปัญหา / ทดสอบ): ข้อความ + รูป (เลือก/ลาก/Ctrl+V) → AI อ่าน → เข้ากล่อง */
function ManualDraft({ onDone }: { onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<{ file: File; url: string }[]>([]);
  const [sending, setSending] = useState(false);

  const addFiles = (list: FileList | File[]) => {
    const imgs = Array.from(list).filter((f) => /^image\/(jpeg|png|webp|gif)$/.test(f.type));
    if (imgs.length < Array.from(list).length) toast.error(t("รับเฉพาะรูป jpg/png/webp", "Images only (jpg/png/webp)"));
    setFiles((cur) => [...cur, ...imgs.map((f) => ({ file: f, url: URL.createObjectURL(f) }))].slice(0, 6));
  };
  const onPaste = (e: ClipboardEvent) => {
    const imgs = Array.from(e.clipboardData.files ?? []);
    if (imgs.length) { e.preventDefault(); addFiles(imgs); }
  };
  const reset = () => { files.forEach((f) => URL.revokeObjectURL(f.url)); setFiles([]); setText(""); };

  const send = async () => {
    if (!text.trim() && files.length === 0) { toast.error(t("ใส่ข้อความหรือรูปอย่างน้อย 1 อย่าง", "Add text or at least one image")); return; }
    const big = files.find((f) => f.file.size > 4 * 1024 * 1024);
    if (big) { toast.error(t(`"${big.file.name}" ใหญ่เกิน 4MB`, `"${big.file.name}" is over 4MB`)); return; }
    setSending(true);
    try {
      const fd = new FormData();
      fd.append("text", text);
      files.forEach((f) => fd.append("images", f.file));
      const r = await apiFetch(API, { method: "POST", body: fd });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      toast.success(t("เพิ่มเข้ากล่องแล้ว", "Added to the inbox"));
      reset(); setOpen(false); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setSending(false); }
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs text-slate-500 underline">
        {t("วางข้อความ/รูปเอง (สำรองตอนไลน์มีปัญหา)", "Paste text/images manually (backup)")}
      </button>
    );
  }
  return (
    <div className="space-y-2 rounded-xl border border-dashed border-slate-300 p-3"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); }}>
      <p className="text-xs font-medium text-slate-600">{t("วางเอง — ข้อความสั่งงาน + รูป (ลาก/วาง/Ctrl+V ได้)", "Manual — job text + images (drag/drop/Ctrl+V)")}</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} onPaste={onPaste} rows={3}
        placeholder={t("เช่น งานใหม่ กระเป๋าผ้าลายแมว Pixie Dustie ส่งลูกค้าดู 15 พ.ย.", "e.g. New job: cat-print tote, Pixie Dustie, show customer Nov 15")}
        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
      <div className="flex flex-wrap items-center gap-1.5">
        {files.map((f, i) => (
          <span key={f.url} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.url} alt="" className="h-12 w-12 rounded-lg border border-slate-200 object-cover" />
            <button type="button" aria-label={t("เอาออก", "Remove")} onClick={() => setFiles((cur) => cur.filter((_, k) => k !== i))}
              className="absolute -right-1 -top-1 h-5 w-5 rounded-full border border-slate-200 bg-white text-[10px] text-rose-600">✕</button>
          </span>
        ))}
        <label className="inline-flex h-12 cursor-pointer items-center rounded-lg border border-slate-200 px-3 text-xs text-slate-500 hover:bg-slate-50">
          <Icon name="image" /> <span className="ml-1">{t("เลือกรูป", "Pick images")}</span>
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="hidden"
            onChange={(e) => { if (e.target.files?.length) { addFiles(e.target.files); e.target.value = ""; } }} />
        </label>
      </div>
      <div className="flex justify-end gap-1.5">
        <button type="button" onClick={() => { reset(); setOpen(false); }} className="h-8 rounded-md border border-slate-200 px-3 text-xs text-slate-600">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" disabled={sending} onClick={() => void send()}
          className="h-8 rounded-md bg-slate-900 px-3 text-xs font-medium text-white disabled:opacity-50">{sending ? t("กำลังให้ AI อ่าน…", "AI reading…") : t("เพิ่มเข้ากล่อง", "Add to inbox")}</button>
      </div>
    </div>
  );
}

/** หัวป๊อปส่งไฟล์: ไอคอน + ชื่อ + ขนาด */
function FileHead({ f, note }: { f: LineInboxFile; note?: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      {f.preview_url ? <HoverImage url={f.preview_url} size={36} previewSize={320} rounded="rounded-md" /> : <FileTypeIcon ext={f.ext ?? ""} size={28} />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-800">{f.name}</span>
        <span className="block truncate text-[11px] text-slate-500">{fileSizeLabel(f.size)}{note ? ` · ${note}` : ""}</span>
      </span>
    </div>
  );
}

/**
 * "ส่งให้งานช่าง…" — เปิดตั๋วใหม่ (ป๊อปเปิดตั๋วตัวจริง เติมชื่องาน + ใบงาน + แนบไฟล์ให้) หรือใส่ตั๋วที่เปิดอยู่
 * ไฟล์เข้าโฟลเดอร์ Drive ของตั๋วเป็นทางลัดชี้ไฟล์เดิม
 */
function TicketSendDialog({ it, f, onClose, onSend }: {
  it: LineInboxItem; f: LineInboxFile; onClose: () => void; onSend: (ticketId: string) => Promise<void>;
}) {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState<TicketRow[] | null>(null);
  const [types, setTypes] = useState<TicketType[]>([]);
  const [canCreate, setCanCreate] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    let alive = true;
    apiFetch("/api/pattern-tickets?view=open").then((r) => r.json()).then((j) => {
      if (!alive) return;
      if (j?.error) { setErr(String(j.error)); return; }
      setRows((j.data ?? []) as TicketRow[]); setTypes((j.types ?? []) as TicketType[]); setCanCreate(!!j.me?.can_create);
    }).catch(() => { if (alive) setErr(t("โหลดตั๋วงานช่างไม่สำเร็จ", "Could not load tickets")); });
    return () => { alive = false; };
  }, [t]);
  const query = q.trim().toLowerCase();
  const list = (rows ?? []).filter((r) => !query || `${r.ticket_no ?? ""} ${r.title} ${r.sku_code ?? ""} ${r.assignee_name ?? ""}`.toLowerCase().includes(query)).slice(0, 40);
  const sheetIds = [it.sheet?.id, ...f.sent_to.filter((x) => x.kind === "design_sheet").map((x) => x.id)].filter((x): x is string => !!x);
  const pick = async (id: string) => {
    setBusy(id);
    try { await onSend(id); onClose(); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("ส่งไฟล์ไม่สำเร็จ", "Could not send the file")); }
    finally { setBusy(null); }
  };

  if (creating) {
    return (
      <CreateTicketModal types={types} initialTitle={it.name ?? ""} initialSheetIds={[...new Set(sheetIds)]}
        linkedFiles={[{ name: f.name, size: f.size }]}
        afterCreate={async (id) => { await onSend(id); }}
        onClose={() => setCreating(false)} onCreated={() => { onClose(); }} />
    );
  }
  return (
    <ERPModal open onClose={onClose} size="md" storageKey="design-line-inbox-ticket"
      title={t("ส่งให้งานช่าง", "Send to pattern maker")}
      description={t("เปิดตั๋วใหม่ หรือใส่ไฟล์เข้าตั๋วที่เปิดอยู่ · ไฟล์เป็นทางลัดชี้ไฟล์เดิม", "Open a new ticket or add to an open one · the file is a shortcut, not a copy")}>
      <div className="space-y-3">
        <FileHead f={f} />
        {canCreate && (
          <button type="button" onClick={() => setCreating(true)} disabled={!rows}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-emerald-300 bg-emerald-50 px-3 py-2.5 text-sm font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50">
            <Icon name="plus" /> {t("เปิดตั๋วใหม่พร้อมไฟล์นี้", "New ticket with this file")}
          </button>
        )}
        <div className="relative">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" /></span>
          <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus
            placeholder={t("ค้นเลขตั๋ว / ชื่องาน / SKU / ช่าง", "Search ticket no. / title / SKU / maker")}
            className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-3 text-sm" />
        </div>
        {err ? <ErrorState hint={err} />
          : !rows ? <LoadingState />
          : list.length === 0 ? <EmptyState title={t("ไม่มีตั๋วที่เปิดอยู่", "No open tickets")} hint={canCreate ? t("กด \"เปิดตั๋วใหม่\" ด้านบน", "Use \"New ticket\" above") : undefined} />
          : (
            <ul className="max-h-[50vh] divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">
              {list.map((r) => {
                const st = patternStatus(r.status);
                const sent = f.sent_to.some((x) => x.kind === "pattern_ticket" && x.id === r.id);
                return (
                  <li key={r.id}>
                    <button type="button" disabled={!!busy || sent} onClick={() => void pick(r.id)}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-slate-50 disabled:opacity-60">
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm text-slate-800">
                          {r.ticket_no && <span className="shrink-0 font-medium">{r.ticket_no}</span>}<span className="truncate">{r.title}</span>
                        </span>
                        <span className="block truncate text-[11px] text-slate-500">{r.assignee_name ?? t("ยังไม่มีช่าง", "Unassigned")}{r.sku_code ? ` · ${r.sku_code}` : ""}</span>
                      </span>
                      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${st.cls}`}>{t(st.th, st.en)}</span>
                      {sent ? <span className="shrink-0 text-[11px] text-emerald-700">{t("ส่งแล้ว", "Sent")}</span>
                        : busy === r.id ? <span className="shrink-0 text-[11px] text-slate-400">…</span> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
      </div>
    </ERPModal>
  );
}

/**
 * ⚙️ ตั้งค่ากลุ่มไลน์ส่งงานออกแบบ (แอดมิน) — เปิดจาก Design Dashboard › ตั้งค่า (ย้ายออกจากลิ้นชัก 2026-12-10)
 * ของกลาง LineGroupSetup + LineConsole (ดูกลุ่มทั้งหมดของบอท)
 */
export function LineInboxGroupSettings({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged?: () => void }) {
  const t = useT();
  const [setupKey, setSetupKey] = useState(0);
  const [consoleOpen, setConsoleOpen] = useState(false);
  return (
    <>
      <ERPModal open={open} onClose={onClose} size="md" storageKey="design-line-inbox-setup"
        title={t("กลุ่มไลน์ส่งงานออกแบบ", "Design jobs LINE group")}
        description={t("เลือกกลุ่มที่บอทรับงาน — ข้อความ รูป และไฟล์ในกลุ่มนี้เข้า \"งานจากไลน์\"", "Pick the group the bot reads — its messages, images and files land in \"Jobs from LINE\"")}>
        <LineGroupSetup slot="design_intake" setupUrl={`${API}?setup=1`} reloadKey={setupKey}
          onOpenConsole={() => setConsoleOpen(true)} onChanged={onChanged}
          text={{
            purpose: t("ส่งงานออกแบบ", "Send design jobs"),
            readyNote: t("ส่งข้อความ + รูป + ไฟล์งาน (AI/PDF/PSD…) กี่ชิ้นก็ได้ในกลุ่มนี้ ของคนเดิมภายใน 5 นาทีรวมเป็นงานเดียว บอทตอบครั้งเดียวหลังรูปครบ (ไม่เสียโควตา) · ส่งงานถัดไปทันที พิมพ์ \"งานใหม่\" นำหน้า · ข้อความคุยเล่นบอทเงียบและย้ายไป \"ไม่ใช่งาน\" ให้เอง",
              "Send text, images and work files (AI/PDF/PSD…) in this group. Messages from the same person within 5 minutes become one job; the bot replies once when all images are in (no quota used) · To start the next job right away, type \"งานใหม่\" first · Chit-chat gets no reply and is moved to \"Not a job\" automatically"),
            pickHint: t("แนะนำกลุ่มที่ใช้ส่งงานออกแบบอย่างเดียว — ทุกข้อความและรูปในกลุ่มที่เลือกจะเข้ากล่องนี้", "Use a group only for sending design jobs — every message and image in the chosen group goes to this inbox"),
            busyWarn: t("กลุ่มนี้ใช้กับระบบอื่นอยู่ — ข้อความ/รูปเรื่องอื่นจะเข้ากล่องงานออกแบบด้วย", "This group is used by another system — unrelated messages/images will also land in the design inbox"),
          }} />
      </ERPModal>
      {consoleOpen && <LineConsole open={consoleOpen} onClose={() => { setConsoleOpen(false); setSetupKey((k) => k + 1); }} />}
    </>
  );
}
