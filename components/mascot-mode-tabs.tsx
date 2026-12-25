"use client";
/** 🎀 แถบเลือกวิธีทำตัวละคร: แบบง่าย (ภาพใบเดียว) / แบบเต็มตัว (แยกชิ้น แขนขาหัวผม) — เมนูเดียว 2 หน้า · เห็นเฉพาะแบบที่มีสิทธิ์ */
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { ScrollTabs } from "@/components/scroll-tabs";

const HREF = { simple: "/tasks/mascot-studio", full: "/marketing/puppet" } as const;
export function MascotModeTabs({ mode }: { mode: keyof typeof HREF }) {
  const t = useT(), router = useRouter(), { can } = useAuth();
  if (!can("mascot.view") || !can("tasks.view")) return null;
  return (
    <div>
      <ScrollTabs fill activeKey={mode} onChange={(k) => { if (k !== mode) router.push(HREF[k as keyof typeof HREF]); }} ariaLabel={t("วิธีทำตัวละคร", "How to build it")} items={[{ key: "simple", label: t("แบบง่าย", "Simple"), icon: "sparkles" }, { key: "full", label: t("แบบเต็มตัว", "Full body"), icon: "run" }]} />
      <p className="mt-1.5 text-[13px] text-slate-500">{mode === "simple" ? t("ภาพใบเดียวก็ทำได้ โบกมือ ขยิบตา ส่ายหัว เด้ง · อยากได้กระโดด พับขา พูด ใช้แบบเต็มตัว", "One picture is enough: wave, wink, shake, bounce. For jumping, kicking and talking use Full body") : t("แยกแขน ขา ผม ตา ปาก เป็นชิ้น แล้วกระโดด พับขา เต้น พูด ทำหน้าโกรธได้", "Split arms, legs, hair, eyes and mouth to jump, kick, dance, talk and pull faces")}</p>
    </div>
  );
}
