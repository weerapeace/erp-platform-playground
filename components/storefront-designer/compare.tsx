"use client";
/**
 * 🏪 ดูเทียบ 2 เวอร์ชันหน้าร้านข้างกัน (เปิดจากรายการเวอร์ชัน) — สลับร้านพร้อมกันทั้งสองฝั่ง
 * บอกจำนวนบล็อกที่ต่างกัน (เพิ่ม/หาย ตามชนิดบล็อก) · ดูอย่างเดียว ไม่แก้ข้อมูล
 * ของกลาง: ERPModal · BlockPreview · PlatformIcon · LoadingState
 */
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { LoadingState } from "@/components/state-views";
import { STOREFRONT_PLATFORMS, PLATFORM_LABEL, blockDef, storefrontStatusLabel, type StorefrontPlatform } from "@/lib/storefront-blocks";
import { BlockPreview } from "./block-preview";
import { getStorefront, storefrontName, type StorefrontDesign } from "./api";

export function StorefrontCompare({ ids, onClose }: { ids: [string, string]; onClose: () => void }) {
  const t = useT();
  const [platform, setPlatform] = useState<StorefrontPlatform>("shopee");
  const [data, setData] = useState<(StorefrontDesign | null)[]>([null, null]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    Promise.all(ids.map((id) => getStorefront(id).then((r) => r.data)))
      .then((d) => { if (alive) setData(d); })
      .catch((e) => { if (alive) setErr((e as Error).message); });
    return () => { alive = false; };
  }, [ids]);

  // สรุปความต่าง: นับชนิดบล็อกแต่ละฝั่ง
  const diff = useMemo(() => {
    const [a, b] = data;
    if (!a || !b) return null;
    const count = (d: StorefrontDesign) => d.blocks.reduce((m, x) => m.set(x.kind, (m.get(x.kind) ?? 0) + 1), new Map<string, number>());
    const ca = count(a), cb = count(b);
    const kinds = [...new Set([...ca.keys(), ...cb.keys()])];
    return kinds.map((k) => ({ kind: k, a: ca.get(k) ?? 0, b: cb.get(k) ?? 0 })).filter((x) => x.a !== x.b);
  }, [data]);

  return (
    <ERPModal open onClose={onClose} size="xl" storageKey="storefront-compare" title={t("ดูเทียบ 2 เวอร์ชัน", "Compare 2 versions")}
      description={t("ดูอย่างเดียว — สลับร้านด้านบน ทั้งสองฝั่งเปลี่ยนตาม", "View only — switching the shop changes both sides")}>
      <div className="mb-3 flex flex-wrap items-center justify-center gap-1">
        {STOREFRONT_PLATFORMS.map((p) => (
          <button key={p} type="button" onClick={() => setPlatform(p)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium ${platform === p ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600"}`}>
            <PlatformIcon code={p} size={16} title={false} />{PLATFORM_LABEL[p]}
          </button>
        ))}
      </div>
      {err ? <p className="py-6 text-center text-sm text-red-600">{err}</p> : !data[0] || !data[1] ? <LoadingState className="py-10" /> : (<>
        {diff && (
          <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            {!diff.length ? t("ชนิดบล็อกเหมือนกันทั้งสองเวอร์ชัน (รูป/ข้อความอาจต่าง)", "Same block types in both (images/text may differ)") : (<>
              <Icon value="i:info-circle" className="mr-1" />{t("ต่างกัน:", "Differences:")}{" "}
              {diff.map((d) => `${t(blockDef(d.kind)?.th ?? d.kind, blockDef(d.kind)?.en ?? d.kind)} ${d.a}→${d.b}`).join(" · ")}
            </>)}
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          {data.map((d) => d && (
            <div key={d.id} className="min-w-0">
              <div className="mb-1.5 text-center">
                <div className="text-sm font-semibold text-slate-800">{storefrontName(t, d)}</div>
                <div className="text-[11px] text-slate-500">{d.design_date} · {storefrontStatusLabel(d.status)} · {d.blocks.length} {t("บล็อก", "blocks")}</div>
              </div>
              <div className="mx-auto max-w-[380px] rounded-[1.4rem] border-[5px] border-slate-800 bg-slate-100">
                <div className="space-y-2 p-2">
                  {!d.blocks.length && <p className="py-10 text-center text-xs text-slate-400">{t("ไม่มีบล็อก", "No blocks")}</p>}
                  {d.blocks.map((b) => <BlockPreview key={b.id} block={b} platform={platform} campaignEnd={d.campaign_end} />)}
                </div>
              </div>
            </div>
          ))}
        </div>
      </>)}
    </ERPModal>
  );
}
