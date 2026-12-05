"use client";
// ============================================================
// 🎨 Creative Studio — ปุ่ม "ส่งออก" แบบจำทางที่ใช้ล่าสุด (ติชม UX 2026-12-05 ข้อ 1 + ข้อเสนอ B)
//   ปุ่มหลัก = ทางล่าสุด (เช่น "ส่งออก PNG") กดครั้งเดียวจบ · ลูกศรข้าง ๆ = เมนูเลือกทางอื่น (Popover กลาง)
//   จำต่อคน ตามไปทุกเครื่องด้วย useUserPref("studio_export_last")
// ============================================================
import { Popover } from "@/components/popover";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useUserPref } from "@/lib/use-user-pref";

export type ExportItem = { key: string; label: string; short: string; icon: string; title?: string; disabled?: boolean; onClick: () => void };

export function ExportMenu({ items, block = false }: { items: ExportItem[]; block?: boolean }) {
  const t = useT();
  const keys = items.map((i) => i.key);
  const [last, setLast] = useUserPref<string>("studio_export_last", items[0]?.key ?? "png", (v) => (typeof v === "string" ? v : null));
  const main = items.find((i) => i.key === last) ?? items[0];
  if (!main) return null;
  const run = (i: ExportItem) => { if (i.disabled) return; if (keys.includes(i.key)) setLast(i.key); i.onClick(); };
  const h = block ? "h-10" : "h-8";
  return (
    <div className={`inline-flex ${block ? "w-full" : ""}`}>
      <button type="button" disabled={main.disabled} onClick={() => run(main)} title={main.title}
        className={`inline-flex ${h} min-w-0 flex-1 items-center justify-center gap-1 rounded-l-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-50`}>
        <Icon name="download" /> <span className="truncate">{t("ส่งออก", "Export")} {main.short}</span>
      </button>
      <Popover align="right" panelClassName="w-56 p-1"
        trigger={(toggle, open) => (
          <button type="button" onClick={toggle} aria-expanded={open} aria-label={t("เลือกวิธีส่งออก", "Choose export type")} title={t("เลือกวิธีส่งออก", "Choose export type")}
            className={`inline-flex ${h} w-8 items-center justify-center rounded-r-lg border border-l-0 border-slate-300 bg-white text-slate-600 hover:bg-slate-50`}>
            <Icon name="chevron-down" />
          </button>
        )}>
        {(close) => (
          <div>
            {items.map((i) => (
              <button key={i.key} type="button" disabled={i.disabled} title={i.title} onClick={() => { close(); run(i); }}
                className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-slate-50 disabled:opacity-50 ${i.key === main.key ? "font-medium text-violet-700" : "text-slate-700"}`}>
                <Icon name={i.icon} /> <span className="min-w-0 flex-1 truncate">{i.label}</span>
                {i.key === main.key && <Icon name="check" />}
              </button>
            ))}
          </div>
        )}
      </Popover>
    </div>
  );
}
