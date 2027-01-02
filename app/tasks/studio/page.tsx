"use client";

/**
 * 🎨 Creative Studio — /tasks/studio (แอปจัดการงาน)
 *   หน้าแรก = คลังเทมเพลต Photoshop (เจ้าของเลือกแบบ A 2027-01-02) · ?tab=motion|jobs เปิดแท็บนั้น
 *   โปรเจกต์แบนเนอร์เดิมอยู่ที่ ?view=projects (เมนู ⋯) · ลิงก์เดิม ?p=<id> / ?new=1&task= / ?new=1&parent= ยังใช้ได้
 *   สิทธิ์ studio.view / edit / approve / manage · กติกา lib/creative-studio.ts
 */
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { StandaloneShell } from "@/components/standalone-shell";
import { LoadingState } from "@/components/state-views";

const wait = () => <div className="p-4"><LoadingState variant="cards" rows={6} /></div>;
const StudioProjects = dynamic(() => import("./studio-projects").then((m) => m.StudioProjects), { ssr: false, loading: wait });
const TemplatesView = dynamic(() => import("./ps-templates/templates-view").then((m) => m.TemplatesView), { ssr: false, loading: wait });

function Home() {
  const sp = useSearchParams();
  const projects = sp.get("view") === "projects" || !!sp.get("p") || sp.get("new") === "1";
  return projects ? <StudioProjects /> : <TemplatesView />;
}

export default function CreativeStudioPage() {
  return (
    <StandaloneShell title="Creative Studio" icon="i:palette" accent="violet">
      <Suspense fallback={wait()}><Home /></Suspense>
    </StandaloneShell>
  );
}
