"use client";

/**
 * 🎁 ของแถมตามยอด — /master/gift-rules (แอป "ช่องทางขาย" · หมวดงานขายออนไลน์ · ต่อจากโปรโมชันทุกร้าน)
 *   ตั้งขั้นบันได ยอดถึงเท่าไหร่แถมอะไร (เลือกได้ว่านับยอดจากไหน) → หน้าแพ็คโชว์ของแถมตอนสแกน
 *   หน้าตา components/gift-rules · กติกา lib/gift-rules · API /api/gift-rules · คู่มือ docs/gift-rules.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { useT } from "@/components/i18n";
import { GiftRulesView } from "@/components/gift-rules";

export default function GiftRulesPage() {
  const t = useT();
  const canView = usePermission("gift_rules.view");
  if (!canView) return <PlaygroundShell><AccessDenied message={t("หน้านี้สำหรับผู้มีสิทธิ์ดูกติกาของแถม (gift_rules.view)", "This page needs the gift rules view permission (gift_rules.view)")} /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1400px] p-3 sm:p-5">
        <GiftRulesView />
      </div>
    </PlaygroundShell>
  );
}
