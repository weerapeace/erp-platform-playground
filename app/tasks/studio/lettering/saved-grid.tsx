"use client";

/** 🔤 รายการที่เก็บไว้ + ถังขยะ (ใช้ทั้ง 2 แท็บ) — ลบ = เข้าถังขยะ ย้อนได้ · ลบถาวรเฉพาะหัวหน้า */
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ConfirmDialog } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { letteringWords, type Lettering } from "@/lib/studio-lettering";
import { studioWrite } from "../use-studio";
import { LetteringCard } from "./lettering-card";
import { useSafeUndo, type useLetterings } from "./use-letterings";

export type LetteringApi = ReturnType<typeof useLetterings>;
export const urlOf = (x: Lettering) => `/api/studio/letterings/${x.id}`;

export function SavedGrid({ api, rows, trash, activeId, onPick, onGone, empty, badge, actions }: {
  api: LetteringApi; rows: Lettering[]; trash: boolean; activeId: string | null; onPick: (x: Lettering) => void; onGone: (id: string) => void; empty: string; badge?: (x: Lettering) => ReactNode; actions?: (x: Lettering) => ReactNode;
}) {
  const t = useT(), toast = useToast();
  const [hard, setHard] = useState<Lettering | null>(null);
  const undo = useSafeUndo();
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await api.reload(); } catch (e) { toast.error((e as Error).message); } };
  const restore = (x: Lettering) => studioWrite(urlOf(x), "PATCH", { action: "restore" });
  const remove = (x: Lettering) => act(async () => { await studioWrite(urlOf(x), "DELETE"); onGone(x.id); undo(t("ย้ายเข้าถังขยะแล้ว", "Moved to trash"), async () => { await restore(x); await api.reload(); }); });
  if (api.loading) return <LoadingState variant="cards" rows={4} />;
  if (api.error) return <ErrorState title={t("โหลดตัวหนังสือไม่สำเร็จ", "Couldn't load the lettering")} hint={api.error} onRetry={() => void api.reload()} />;
  if (!rows.length) return <EmptyState icon={<Icon name="typography" />} title={trash ? t("ถังขยะว่าง", "Trash is empty") : empty} />;
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {rows.map((x) => (
          <LetteringCard key={x.id} x={x} active={!trash && x.id === activeId} onPick={trash ? undefined : () => onPick(x)} badge={trash ? undefined : badge?.(x)}>
            {trash ? <>
              <button type="button" className="text-violet-700 hover:underline" onClick={() => void act(async () => { await restore(x); toast.success(t("กู้คืนแล้ว", "Restored")); })}>{t("กู้คืน", "Restore")}</button>
              {api.can.manage && <button type="button" className="text-rose-600 hover:underline" onClick={() => setHard(x)}>{t("ลบถาวร", "Delete permanently")}</button>}
            </> : <>
              {actions?.(x)}
              {api.can.edit && <button type="button" className="ml-auto text-rose-600" aria-label={t("ลบ", "Delete")} title={t("ลบ", "Delete")} onClick={() => void remove(x)}><Icon name="trash" /></button>}
            </>}
          </LetteringCard>
        ))}
      </ul>
      <ConfirmDialog open={!!hard} onClose={() => setHard(null)} variant="danger" title={t("ลบตัวหนังสือนี้ถาวร?", "Delete this lettering permanently?")}
        message={t(`"${hard ? letteringWords(hard) : ""}" จะกู้คืนไม่ได้ · งาน Photoshop ที่ส่งไปแล้วไม่กระทบ`, `"${hard ? letteringWords(hard) : ""}" can't be restored. Photoshop jobs already sent are not affected.`)} confirmText={t("ลบถาวร", "Delete permanently")}
        onConfirm={() => { const x = hard; setHard(null); if (x) void act(async () => { await studioWrite(`${urlOf(x)}?hard=1`, "DELETE"); toast.success(t("ลบถาวรแล้ว", "Deleted permanently")); }); }} />
    </>
  );
}
