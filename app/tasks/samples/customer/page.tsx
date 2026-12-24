"use client";
// ตั้งค่าหน้าลูกค้า (เห็นเฉพาะทีมงาน) — /tasks/samples/customer?brand=<id> · เปิดจากหน้า SAMPLE Images
// ตัวหน้าอยู่ที่ components/sample-images/customer-settings
import { StandaloneShell } from "@/components/standalone-shell";
import { CustomerSettingsPage } from "@/components/sample-images/customer-settings/page";

export default function Page() {
  return <StandaloneShell title="SAMPLE Images" icon="i:camera" accent="violet"><CustomerSettingsPage /></StandaloneShell>;
}
