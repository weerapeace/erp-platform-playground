"use client";
/**
 * สลับรูปในใบงานออกแบบ "รูปงานออกแบบ" ⇄ "รูปใน Comment ลูกค้า" — ใช้ทั้งใบงาน PC (design-sheet-detail) และมือถือ (design-sheet-mobile)
 *
 * วิธีเปิด: คลิกขวารูป / กดค้างบนมือถือ / ปุ่มในหน้าดูรูปใหญ่ (ของกลาง ImageManager itemMenu + components/context-menu)
 *   → ถามก่อนสลับ (ConfirmDialog กลาง) · ไปคอมเมนต์เลือกได้ว่า "สร้างคอมเมนต์ใหม่" หรือ "ใส่ในคอมเมนต์ที่มีอยู่"
 *   → สลับแล้ว toast "ย้อนกลับ" (ของกลาง useToast().undo) · ประวัติลง audit ฝั่ง server
 * ป้าย "จากคอมเมนต์" บนรูปที่สลับมาจากคอมเมนต์ (badge)
 * API: /api/design-sheets/[id]/images/move (ของกลาง lib/design-sheet-image-move)
 */
import { useCallback, useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/date";
import type { ContextMenuItem } from "@/components/context-menu";
import type { ImageMoveUndo } from "@/lib/design-sheet-image-move";

type CommentLite = { id: string; comment_date: string; body: string };
type Pending = { attachmentId: string; name: string; to: "comment" | "gallery"; fromCommentId: string | null };

export function useSheetImageSwap({ sheetId, comments, canEdit, onMoved }: {
  sheetId: string | null | undefined;
  comments: CommentLite[];
  canEdit: boolean;
  /** โหลดรูป/คอมเมนต์ใหม่หลังสลับหรือย้อนกลับ */
  onMoved: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [pending, setPending] = useState<Pending | null>(null);
  const [target, setTarget] = useState<string>("new");   // "new" = สร้างคอมเมนต์ใหม่ · อื่น = comment id
  const [busy, setBusy] = useState(false);
  const [fromComment, setFromComment] = useState<Set<string>>(new Set());

  const loadBadges = useCallback(() => {
    if (!sheetId) { setFromComment(new Set()); return; }
    apiFetch(`/api/design-sheets/${sheetId}/images/move`).then((r) => (r.ok ? r.json() : { from_comment: [] }))
      .then((j: { from_comment?: string[] }) => setFromComment(new Set(j.from_comment ?? []))).catch(() => {});
  }, [sheetId]);
  useEffect(() => { loadBadges(); }, [loadBadges]);

  const ask = (p: Pending) => { setTarget("new"); setPending(p); };

  /** เมนูของรูป 1 ใบ — where = ตอนนี้รูปอยู่ไหน */
  const menuFor = (a: { id: string; file_name?: string | null }, where: "gallery" | "comment", commentId: string | null = null): ContextMenuItem[] => {
    if (!canEdit || !sheetId) return [];
    const name = a.file_name || t("รูปนี้", "this image");
    return where === "gallery"
      ? [{ key: "to-comment", icon: "arrows-exchange", label: t("สลับไปเป็นรูปคอมเมนต์…", "Move to customer comment…"), onSelect: () => ask({ attachmentId: a.id, name, to: "comment", fromCommentId: null }) }]
      : [{ key: "to-gallery", icon: "arrows-exchange", label: t("สลับไปเป็นรูปงานออกแบบ…", "Move to design images…"), onSelect: () => ask({ attachmentId: a.id, name, to: "gallery", fromCommentId: commentId }) }];
  };

  const badge = (attachmentId: string) => (fromComment.has(attachmentId) ? t("จากคอมเมนต์", "From comment") : null);

  const undo = async (token: ImageMoveUndo) => {
    if (!sheetId) return;
    try {
      const r = await apiFetch(`/api/design-sheets/${sheetId}/images/move`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ undo: token }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || t("ย้อนกลับไม่สำเร็จ", "Undo failed"));
      toast.success(t("ย้อนกลับแล้ว — รูปกลับที่เดิม", "Undone — the image is back"));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
    onMoved(); loadBadges();
  };

  const confirm = async () => {
    if (!pending || !sheetId) return;
    setBusy(true);
    try {
      const r = await apiFetch(`/api/design-sheets/${sheetId}/images/move`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attachment_id: pending.attachmentId, to: pending.to, comment_id: pending.to === "comment" && target !== "new" ? target : null }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || t("สลับรูปไม่สำเร็จ", "Couldn't move the image"));
      const token = j.undo as ImageMoveUndo;
      setPending(null);
      toast.undo(pending.to === "comment" ? t("ย้ายไปคอมเมนต์ลูกค้าแล้ว", "Moved to customer comment") : t("ย้ายไปรูปงานออกแบบแล้ว", "Moved to design images"),
        () => undo(token), { ms: 10000, label: t("ย้อนกลับ", "Undo") });
      onMoved(); loadBadges();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("สลับรูปไม่สำเร็จ", "Couldn't move the image")); }
    finally { setBusy(false); }
  };

  const others = comments.filter((c) => c.id !== pending?.fromCommentId);
  const short = (s: string) => { const x = s.replace(/\s+/g, " ").trim(); return x.length > 40 ? `${x.slice(0, 39)}…` : x; };
  const element = (
    <ConfirmDialog open={pending !== null} onClose={() => { if (!busy) setPending(null); }} onConfirm={() => void confirm()} loading={busy}
      title={pending?.to === "comment" ? t("สลับไปเป็นรูปคอมเมนต์ไหม?", "Move to customer comment?") : t("สลับไปเป็นรูปงานออกแบบไหม?", "Move to design images?")}
      confirmText={t("สลับ", "Move")} cancelText={t("ยกเลิก", "Cancel")}
      message={pending && (
        <div className="space-y-2 text-left">
          <p>{pending.to === "comment"
            ? t(`รูป "${pending.name}" จะย้ายไปอยู่ใน Comment ลูกค้า — ย้อนกลับได้`, `"${pending.name}" will move into a customer comment — you can undo`)
            : t(`รูป "${pending.name}" จะย้ายไปแกลเลอรีรูปงานออกแบบ — ย้อนกลับได้`, `"${pending.name}" will move to the design image gallery — you can undo`)}</p>
          {pending.to === "comment" && (
            <div className="space-y-1 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="ds-img-swap-target" checked={target === "new"} onChange={() => setTarget("new")} />
                {t("สร้างคอมเมนต์ใหม่ (วันนี้)", "Create a new comment (today)")}</label>
              {others.slice(-8).reverse().map((c) => (
                <label key={c.id} className="flex items-center gap-2"><input type="radio" name="ds-img-swap-target" checked={target === c.id} onChange={() => setTarget(c.id)} />
                  <span className="truncate">{t("ใส่ในคอมเมนต์", "Add to comment")} {formatDate(c.comment_date)} · {short(c.body)}</span></label>
              ))}
            </div>
          )}
        </div>
      )} />
  );

  return { menuFor, badge, element };
}
