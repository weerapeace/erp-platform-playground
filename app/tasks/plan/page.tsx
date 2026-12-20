"use client";

// หน้า /tasks/plan — 📋 แผนงานทีม (Todo ตามความด่วน + ตาราง 4 ช่อง + ปฏิทิน) · เนื้อหาจริงที่ components/team-plan
// ?item=<id> เปิดป๊อปงานนั้น · ?view=system[&dept=qc] เปิดแท็บผังวางแผนระบบ · ?view=calendar เปิดมุมมองปฏิทินก่อน (ปฏิทินรวมฝังแบบนี้ + embed=1 = ไม่มีหัวหน้า)
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { tr } from "@/lib/lang";
import { StandaloneShell } from "@/components/standalone-shell";
import { TeamPlanBoard, type PlanView } from "@/components/team-plan";

const VIEW_PARAM: PlanView[] = ["priority", "matrix", "calendar", "board", "system"];

function PlanPageInner() {
  const sp = useSearchParams();
  const v = sp.get("view") as PlanView | null;
  const embedded = sp.get("embed") === "1";
  return (
    <StandaloneShell title="แผนงาน" icon="i:clipboard-list" accent="violet">
      <div className="px-4 py-4 sm:px-8"><TeamPlanBoard title={embedded ? undefined : tr("แผนงาน", "Team plan")} initialItemId={sp.get("item")} initialView={v && VIEW_PARAM.includes(v) ? v : null} /></div>
    </StandaloneShell>
  );
}

export default function TeamPlanPage() {
  return <Suspense fallback={null}><PlanPageInner /></Suspense>;
}
