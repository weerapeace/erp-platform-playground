"use client";

/** ลิงก์เดิมของคลังเทมเพลต (/tasks/studio/ps-templates · ?lettering=<id>) — หน้าเดียวกับ /tasks/studio */
import { StandaloneShell } from "@/components/standalone-shell";
import { TemplatesView } from "./templates-view";

export default function Page() {
  return <StandaloneShell title="Creative Studio" icon="i:palette" accent="violet"><TemplatesView /></StandaloneShell>;
}
