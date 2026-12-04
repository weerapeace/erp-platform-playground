"use client";

// ============================================================
// 🎨 Creative Studio ที่ผูกกับงานนี้ — กล่องเล็กในลิ้นชักงาน (ข้อเสนอ 1 · 2026-12-04)
//   โชว์โปรเจกต์ที่ผูกใบงานนี้ + ปุ่ม "สร้างแบนเนอร์ใน Studio" (เปิด /tasks/studio?new=1&task=<id> เติมชื่อ/แบรนด์ให้)
//   ไม่มีสิทธิ์ studio.view = ไม่โชว์อะไร · ข้อมูล GET /api/studio?task=<id>
// ============================================================

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { statusInfo, type StudioListRow } from "@/lib/creative-studio";

export function StudioLinkBox({ taskId }: { taskId: string }) {
  const { can, permsReady } = useAuth();
  const allowed = permsReady && can("studio.view");
  const [rows, setRows] = useState<StudioListRow[] | null>(null);
  const [canEdit, setCanEdit] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    let alive = true;
    setRows(null);
    apiFetch(`/api/studio?task=${encodeURIComponent(taskId)}`)
      .then((r) => r.json())
      .then((j) => { if (alive && Array.isArray(j?.data)) { setRows(j.data); setCanEdit(!!j.can?.edit); } })
      .catch(() => { /* โหลดไม่ได้ = ไม่โชว์กล่อง (งานยังใช้ได้ปกติ) */ });
    return () => { alive = false; };
  }, [taskId, allowed]);

  if (!allowed || rows === null || (!rows.length && !canEdit)) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
        <Icon name="palette" /> <span className="flex-1">Creative Studio</span>
        {canEdit && (
          <Link href={`/tasks/studio?new=1&task=${taskId}`} className="inline-flex items-center gap-1 text-violet-600 hover:underline">
            <Icon name="plus" /> สร้างแบนเนอร์ใน Studio
          </Link>
        )}
      </div>
      {rows.length > 0 && (
        <ul className="mt-1.5 space-y-1">
          {rows.map((r) => {
            const st = statusInfo(r.status);
            return (
              <li key={r.id} className="flex items-center gap-2 text-sm">
                <Link href={`/tasks/studio?p=${r.id}`} className="min-w-0 flex-1 truncate text-slate-700 hover:text-violet-700">{r.name}</Link>
                <ToneChip tone={st.tone} size="sm">{st.th}</ToneChip>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
