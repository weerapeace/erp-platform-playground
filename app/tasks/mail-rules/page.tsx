"use client";

// 📧→📋 อีเมลเป็นงาน — หน้า /tasks/mail-rules (ทางเข้า: ปุ่ม "อีเมลเป็นงาน" ในป๊อป Workflow ของ /tasks)
// ตัวหน้าอยู่ที่ components/mail-tasks (หน้านี้แค่ห่อด้วย StandaloneShell)
import { StandaloneShell } from "@/components/standalone-shell";
import { MailTasksManager } from "@/components/mail-tasks";
import { useT } from "@/components/i18n";

export default function MailRulesPage() {
  const t = useT();
  return (
    <StandaloneShell title={t("อีเมลเป็นงาน", "Email to task")} icon="i:mail" accent="violet">
      <MailTasksManager />
    </StandaloneShell>
  );
}
