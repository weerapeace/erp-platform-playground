"use client";
// ============================================================
// เช็กลิสต์ในแท็บ "รายละเอียดงาน" ของลิ้นชักงาน (เจ้าของเลือก 2026-11-30 แบบ A: สลับ ข้อความ | เช็กลิสต์)
//  • ตัวเช็กลิสต์ = ของกลาง RecordChecklist (ติ๊ก/แก้/ลบ/ผู้รับผิดชอบ/ลิงก์/แม่แบบ/วางหลายบรรทัด · ลงประวัติทุกข้อ)
//  • ค่าคงที่ชุดเดียว lib/creative-task-checklist · ป้ายบนการ์ดมาจาก API รายการงาน
//  • ข้อมูลข้อความ (description) กับเช็กลิสต์อยู่ทั้งคู่ — สลับแค่ "มุมที่ดู" ไม่ลบอีกฝั่ง
// ============================================================
import { useCallback, useEffect, useState } from "react";
import { RecordChecklist, useRecordTasks } from "@/components/record-tasks";
import { checklistProgress, summarizeTasks, type ChecklistSummary } from "@/lib/record-tasks";
import { CREATIVE_TASK_CHECK } from "@/lib/creative-task-checklist";

export type ChecklistCount = { done: number; total: number };

/** ตัวเลขเช็กลิสต์ของงาน (ไว้โชว์บนแท็บ) · null = ยังโหลดไม่เสร็จ · set = อัปเดตหลังแก้ในเช็กลิสต์ */
export function useTaskChecklistCount(taskId: string) {
  const { items, loaded } = useRecordTasks({ moduleKey: CREATIVE_TASK_CHECK.moduleKey, recordType: CREATIVE_TASK_CHECK.recordType, recordId: taskId });
  const [live, setLive] = useState<ChecklistCount | null>(null);
  useEffect(() => { setLive(null); }, [taskId]);
  const fromLoad = loaded ? (() => { const p = checklistProgress(summarizeTasks(items)); return { done: p.done, total: p.total }; })() : null;
  const set = useCallback((s: ChecklistSummary) => { const p = checklistProgress(s); setLive({ done: p.done, total: p.total }); }, []);
  return [live ?? fromLoad, set] as const;
}

export function TaskDetailsChecklist({ taskId, canEdit, onChange }: { taskId: string; canEdit: boolean; onChange?: (s: ChecklistSummary) => void }) {
  return (
    <RecordChecklist variant="focus" moduleKey={CREATIVE_TASK_CHECK.moduleKey} recordType={CREATIVE_TASK_CHECK.recordType} recordId={taskId}
      canEdit={canEdit} onChange={onChange}
      presetType={CREATIVE_TASK_CHECK.presetType} templateType={CREATIVE_TASK_CHECK.templateType}
      emptyText="ยังไม่มีข้อ — พิมพ์เพิ่ม วางหลายบรรทัด หรือใส่จากแม่แบบ (⋯)"
      placeholder="＋ เพิ่มข้อ… (Enter · วางหลายบรรทัด = หลายข้อ)" />
  );
}
