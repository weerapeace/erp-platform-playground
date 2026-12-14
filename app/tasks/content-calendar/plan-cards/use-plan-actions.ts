"use client";
// ============================================================
// 🧭 คำสั่งของการ์ดแผน (ปฏิทินคอนเทนต์) — เปลี่ยนเป็นของจริง · ลบแผน · รับ/ไม่รับข้อเสนอ AI · ทีละใบหรือหลายใบ
// ทุกคำสั่ง: โชว์ผลก่อน (optimistic) → บันทึกผ่าน API กลาง /api/creative-content (audit log อยู่ที่ฝั่งเซิร์ฟเวอร์)
//   → แจ้งผลพร้อมปุ่ม "ย้อนกลับ" (toast.undo กลาง) · พลาด = คืนค่าเดิม
// กติกา: lib/content-plan-cards · เจ้าของเลือก 2026-12-14 ข้อ 8 (ไม่ต้องยืนยัน + ย้อนกลับได้) · B (หลายใบทีเดียว) · C (ข้อเสนอ AI เก็บไว้)
// ============================================================
import { useCallback } from "react";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { updateContent, deleteContent, restoreContent, type ContentItem } from "../../data";
import { makeRealPatch, undoMakeRealPatch, acceptProposalPatch } from "@/lib/content-plan-cards";

type Swr = { data?: ContentItem[] | null; mutate: (v: ContentItem[]) => void; revalidate: (force?: boolean) => Promise<unknown> | void };

/** รันหลายตัวพร้อมกันทีละ 4 (ไม่ยิงถล่ม API) → คืนจำนวนที่สำเร็จ */
async function runAll(ids: string[], fn: (id: string) => Promise<unknown>): Promise<{ ok: string[]; failed: number }> {
  const ok: string[] = []; let failed = 0;
  for (let i = 0; i < ids.length; i += 4) {
    const res = await Promise.allSettled(ids.slice(i, i + 4).map((id) => fn(id).then(() => id)));
    for (const r of res) if (r.status === "fulfilled") ok.push(r.value); else failed++;
  }
  return { ok, failed };
}

export function usePlanActions(swr: Swr) {
  const t = useT();
  const toast = useToast();

  const patchMany = useCallback(async (ids: string[], patch: Record<string, unknown>, done: (n: number) => string, undoPatch?: Record<string, unknown>) => {
    if (!ids.length) return;
    const cur = swr.data ?? [];
    const set = new Set(ids);
    swr.mutate(cur.map((c) => (set.has(c.id) ? { ...c, ...patch } as ContentItem : c)));
    const r = await runAll(ids, (id) => updateContent(id, patch));
    if (!r.ok.length) { swr.mutate(cur); toast.error(t("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't save. Try again.")); void swr.revalidate(true); return; }
    const msg = done(r.ok.length) + (r.failed ? t(` · ไม่สำเร็จ ${r.failed}`, ` · ${r.failed} failed`) : "");
    if (undoPatch) toast.undo(msg, async () => {
      const u = await runAll(r.ok, (id) => updateContent(id, undoPatch));
      if (u.failed) toast.error(t(`ย้อนกลับไม่สำเร็จ ${u.failed} รายการ`, `${u.failed} couldn't be undone`)); else toast.info(t("ย้อนกลับแล้ว", "Undone"));
      void swr.revalidate(true);
    }, { label: t("ย้อนกลับ", "Undo") });
    else toast.success(msg);
    void swr.revalidate(true);
  }, [swr, t, toast]);

  /** เปลี่ยนเป็นของจริง (คลิกเดียว ไม่ต้องยืนยัน) — ข้อมูลทุกช่องติดไปเพราะเป็นแถวเดิม */
  const makeReal = useCallback((ids: string[]) => patchMany(ids, makeRealPatch(),
    (n) => n === 1 ? t("เปลี่ยนเป็นของจริงแล้ว", "Made real") : t(`เปลี่ยนเป็นของจริงแล้ว ${n} รายการ`, `${n} made real`), undoMakeRealPatch()), [patchMany, t]);

  /** รับข้อเสนอ AI → เป็นแผน (asReal = เป็นของจริงเลย) */
  const acceptProposals = useCallback((ids: string[], asReal = false) => patchMany(ids, acceptProposalPatch(asReal),
    (n) => asReal ? t(`รับเป็นของจริงแล้ว ${n} รายการ`, `${n} accepted as real posts`) : t(`รับเป็นแผนแล้ว ${n} รายการ`, `${n} accepted as plans`), { plan_state: "proposal" }), [patchMany, t]);

  /** ลบ (แผน / ไม่รับข้อเสนอ) = ลบแบบเก็บไว้ก่อน (is_active=false) + ย้อนกลับได้ */
  const remove = useCallback(async (ids: string[], kind: "plan" | "proposal" = "plan") => {
    if (!ids.length) return;
    const cur = swr.data ?? [];
    const set = new Set(ids);
    swr.mutate(cur.filter((c) => !set.has(c.id)));
    const r = await runAll(ids, (id) => deleteContent(id));
    if (!r.ok.length) { swr.mutate(cur); toast.error(t("ลบไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't delete. Try again.")); void swr.revalidate(true); return; }
    const msg = kind === "proposal"
      ? t(`ไม่รับข้อเสนอ ${r.ok.length} รายการ`, `${r.ok.length} idea(s) dismissed`)
      : t(`ลบแผนแล้ว ${r.ok.length} รายการ`, `${r.ok.length} plan(s) deleted`);
    toast.undo(msg, async () => {
      const u = await runAll(r.ok, (id) => restoreContent(id));
      if (u.failed) toast.error(t(`กู้คืนไม่สำเร็จ ${u.failed} รายการ`, `${u.failed} couldn't be restored`)); else toast.info(t("กู้คืนแล้ว", "Restored"));
      void swr.revalidate(true);
    }, { label: t("ย้อนกลับ", "Undo") });
    void swr.revalidate(true);
  }, [swr, t, toast]);

  return { makeReal, acceptProposals, remove };
}
