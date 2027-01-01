"use client";

// ============================================================
// ป๊อป "ดูกฎ" ของชุด ② ลงแพลตฟอร์ม (เจ้าของเลือก 2027-01-01 แบบ A + ข้อ 3-5) — เปิดจากแถบความพร้อมในลิ้นชักงาน
//  • ผลต่อร้าน + หลักฐาน (รหัสที่เจอ/ที่ขาด · เช็กกับร้านล่าสุดเมื่อไร) + ปุ่มดึงข้อมูลร้านใหม่ (/api/product-platforms/shop-check ตัวเดิม อ่านจากร้านอย่างเดียว)
//  • ข้อความกฎ = LISTING_RULES ใน lib/task-listing-check (หน้าตั้งค่า "ความพร้อมสินค้า" ใช้ ListingRuleList ตัวเดียวกัน)
// ============================================================
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { catalogAgeText } from "@/lib/catalog-refresh-plan";
import { READINESS_MODES, type ReadinessMode } from "@/lib/task-readiness";
import { LISTING_RULES, LISTING_RULES_COMMON, type ListingShop, type ListingShopItem } from "@/lib/task-listing-check";

export function ListingRuleList({ mode }: { mode: ReadinessMode | "common" }) {
  const t = useT();
  const rules = mode === "common" ? LISTING_RULES_COMMON : mode === "none" ? [] : LISTING_RULES[mode];
  return <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-slate-600">{rules.map((r) => <li key={r.en}>{t(r.th, r.en)}</li>)}</ul>;
}

const STATE_CLS = { ok: "border-emerald-200 bg-emerald-50 text-emerald-700", missing: "border-rose-200 bg-rose-50 text-rose-700", pending: "border-slate-200 bg-slate-50 text-slate-600", skipped: "border-slate-200 bg-slate-50 text-slate-500" } as const;

export function ListingRulesModal({ mode, shops, parentIds, onReload, onClose }: {
  mode: string; shops: ListingShopItem[]; parentIds: string[];
  /** โหลดผลเช็กใหม่หลังดึงข้อมูลร้าน */
  onReload: () => Promise<void>; onClose: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const [busy, setBusy] = useState<ListingShop | null>(null);
  const m = (READINESS_MODES.find((x) => x.key === mode) ?? READINESS_MODES[0]);
  const refresh = async (it: ListingShopItem) => {
    if (busy) return;
    setBusy(it.shop);
    try {
      let partial = false;
      for (const id of parentIds) {
        const j = await apiFetch("/api/product-platforms/shop-check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_sku_id: id, platform_code: it.shop }) }).then((r) => r.json()) as
          { error?: string | null; refreshed?: { ok: boolean; done: boolean; error: string | null } | null };
        const err = j.error ?? (j.refreshed && !j.refreshed.ok ? j.refreshed.error ?? t("ร้านไม่ตอบ", "The shop didn't respond") : null);
        if (err) throw new Error(err);
        if (j.refreshed && !j.refreshed.done) partial = true;
      }
      await onReload();
      if (partial) toast.warning(t(`ดึงจาก ${it.label} ได้บางส่วน กดอีกครั้งในอีกสักครู่`, `Only part of ${it.label} was fetched. Try again in a moment`));
      else toast.success(t(`ดึงข้อมูล ${it.label} ใหม่แล้ว`, `${it.label} refreshed`));
    } catch (e) { toast.error(t(`ดึงข้อมูล ${it.label} ไม่สำเร็จ: ${(e as Error).message}`, `Couldn't refresh ${it.label}: ${(e as Error).message}`)); }
    finally { setBusy(null); }
  };
  return (
    <ERPModal open onClose={onClose} size="md" defaultExpanded={false} title={t("ลงแพลตฟอร์ม: เช็กอะไรบ้าง", "Listing: what's checked")} description={t(`วิธีเช็ก: ${m.label}`, `Check mode: ${m.label_en}`)}>
      <div className="space-y-4">
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {shops.map((it) => (
            <li key={it.shop} className="px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-16 font-medium text-slate-800">{it.label}</span>
                <span className={`rounded-full border px-2 py-0.5 text-[11px] ${STATE_CLS[it.state]}`}>{t(it.detail, it.detail_en)}</span>
                <span className="ml-auto text-[11px] text-slate-400">{it.freshAt ? t(`เช็กกับร้าน ${catalogAgeText(it.freshAt, Date.now())}`, `Checked ${catalogAgeText(it.freshAt, Date.now())}`) : ""}</span>
                {can("products.platforms.edit") && it.state !== "skipped" && (
                  <button type="button" disabled={!!busy} onClick={() => void refresh(it)} title={t("อ่านข้อมูลจากร้านใหม่ ไม่แก้อะไรบนร้าน", "Reads the shop again; changes nothing there")}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                    <Icon value="i:refresh" /> {busy === it.shop ? t("กำลังดึง…", "Refreshing…") : t("ดึงใหม่", "Refresh")}
                  </button>
                )}
              </div>
              {!!it.foundSkus?.length && <p className="mt-1 text-slate-500">{t("เจอบนร้าน", "Found on the shop")}: {it.foundSkus.join(", ")}</p>}
              {!!it.missingSkus?.length && <p className="mt-1 text-rose-600">{t("ยังไม่เจอ", "Not found")}: {it.missingSkus.join(", ")}</p>}
              {!!it.listingIds?.length && <p className="mt-0.5 text-[11px] text-slate-400">{t("รหัสรายการบนร้าน", "Shop listing ID")}: {it.listingIds.join(", ")}</p>}
            </li>
          ))}
        </ul>
        {mode === "edit_color" && <p className="text-[11px] text-slate-500">{t("ปุ่มดึงใหม่อัปเดตรายการบนร้าน แต่ผลเทียบรูปและรายละเอียดจะมาในรอบคืนนี้", "Refresh updates the shop listing; the image and description comparison runs tonight")}</p>}
        <div>
          <p className="text-sm font-medium text-slate-800">{t(`กฎของงาน${m.label}`, `Rules for ${m.label_en}`)}</p>
          <ListingRuleList mode={m.key} />
          <ListingRuleList mode="common" />
        </div>
      </div>
    </ERPModal>
  );
}
