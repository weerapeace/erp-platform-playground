"use client";

/**
 * หน้ารีวิวสินค้า (ทุกร้าน) — ตัวหน้า: หัว + การ์ดสถานะร้าน + ดึงรีวิวตอนนี้ + 3 แท็บ (รีวิว · ลูกค้าบ่นอะไร · ตอบอัตโนมัติ)
 * เจ้าของเลือก 2026-12-01 (แบบในตัวอย่าง + ข้อเสนอ 1, 2, 3, 6) · API /api/reviews · กติกา lib/review-center · คู่มือ docs/review-center.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ErrorState, LoadingState } from "@/components/state-views";
import { PlatformIcon } from "@/components/platform-icon";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { isOpenReview, REVIEW_PLATFORMS, type ReviewFilter } from "@/lib/review-center";
import { ReviewList } from "./review-list";
import { IssuesTab } from "./issues-tab";
import { AutoTab } from "./auto-tab";
import { ago, type ReviewData } from "./types";

type Tab = "reviews" | "issues" | "auto";
const TABS: [Tab, string][] = [["reviews", "รีวิว"], ["issues", "ลูกค้าบ่นอะไร"], ["auto", "ตอบอัตโนมัติ"]];

export function ReviewCenter() {
  const toast = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const tab = (TABS.some(([k]) => k === sp.get("tab")) ? sp.get("tab") : "reviews") as Tab;
  const setTab = (t: Tab) => router.replace(t === "reviews" ? "/order-ops/reviews" : `/order-ops/reviews?tab=${t}`, { scroll: false });
  const [data, setData] = useState<ReviewData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [version, setVersion] = useState(0);
  const [jump, setJump] = useState<Partial<ReviewFilter> | undefined>(undefined);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await apiFetch("/api/reviews");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setData(j as ReviewData);
      setVersion((v) => v + 1);
    } catch (e) { setError((e as Error).message || "โหลดรีวิวไม่สำเร็จ"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const sync = async () => {
    setSyncing(true);
    try {
      const r = await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "sync" }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "ดึงไม่สำเร็จ");
      const a = j.auto as { mode: string; drafted: number; sent: number; failed: number } | undefined;
      const extra = a && a.mode !== "off" ? ` · กฎอัตโนมัติ ร่าง ${a.drafted} ส่ง ${a.sent}${a.failed ? ` ไม่ผ่าน ${a.failed}` : ""}` : "";
      if (j.error) toast.error(`ดึงรีวิวได้ไม่ครบ: ${j.error}`); else toast.success(`ดึงรีวิวแล้ว ${j.reviews?.count ?? 0} รายการ${extra}`);
      await load();
    } catch (e) { toast.error((e as Error).message); } finally { setSyncing(false); }
  };

  const cards = useMemo(() => {
    if (!data) return [];
    return REVIEW_PLATFORMS.map((p) => {
      const shops = data.shops.filter((s) => s.platform === p.key && s.connected);
      const n = data.rows.filter((r) => r.platform === p.key).length;
      const open = data.rows.filter((r) => r.platform === p.key && isOpenReview(r)).length;
      const tone = p.read === "api" && shops.length ? "ok" : p.read === "probe" && shops.length ? "warn" : "off";
      const text = p.read === "api" ? (shops.length ? `${n.toLocaleString()} รีวิว · ค้างตอบ ${open}` : "ยังไม่ได้เชื่อมร้าน")
        : p.read === "probe" ? (shops.length ? "ต้องลองสิทธิ์ก่อน" : "ยังไม่ได้เชื่อมร้าน") : "ยังดึงไม่ได้";
      return { p, tone, text, brands: shops.map((s) => data.brands[s.brand_id]).filter(Boolean).join(" · ") };
    });
  }, [data]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">รีวิวสินค้า</h1>
          <p className="text-sm text-slate-500">รีวิวทุกร้านในที่เดียว · ตอบด้วยแม่แบบ/AI · ตอบอัตโนมัติตามกฎ · ดูว่าลูกค้าบ่นอะไรต่อรุ่น</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          {data?.sync?.at && <span>ดึงล่าสุด {ago(data.sync.at)}ที่แล้ว</span>}
          <button type="button" onClick={() => void sync()} disabled={syncing} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <Icon name="refresh" /> {syncing ? "กำลังดึง…" : "ดึงรีวิวตอนนี้"}
          </button>
        </div>
      </div>

      {data && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {cards.map(({ p, tone, text, brands }) => (
            <div key={p.key} title={p.note} className={`rounded-lg border px-3 py-2 ${tone === "ok" ? "border-emerald-200 bg-emerald-50" : tone === "warn" ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-slate-50"}`}>
              <div className="flex items-center gap-1.5 text-xs text-slate-600"><PlatformIcon code={p.platformCode} size={14} /> {p.label}{brands ? ` · ${brands}` : ""}</div>
              <div className={`text-sm ${tone === "ok" ? "text-emerald-800" : tone === "warn" ? "text-amber-800" : "text-slate-500"}`}>{text}</div>
            </div>
          ))}
        </div>
      )}
      {data && <p className="text-xs text-slate-500">ตอบอัตโนมัติ: <b>{data.mode_label}</b>{data.settings.mode === "off" ? " (ค่าเริ่ม — ตั้งที่แท็บ ตอบอัตโนมัติ)" : ""}</p>}

      <ScrollTabs activeKey={tab}>
        {TABS.map(([k, label]) => (
          <button key={k} data-tab-key={k} type="button" onClick={() => setTab(k)}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium ${tab === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{label}</button>
        ))}
      </ScrollTabs>

      {error ? <ErrorState title={error} onRetry={() => void load()} /> : !data ? <LoadingState variant="cards" /> : (
        <>
          {tab === "reviews" && <ReviewList data={data} reload={() => void load()} initial={jump} />}
          {tab === "issues" && <IssuesTab canReply={data.can.reply} canAi={data.can.ai_tags} version={version}
            onShowReviews={(parent, q) => { setJump({ status: "all", parent, q, platform: "", brand: "", star: 0, images: false }); setTab("reviews"); }} />}
          {tab === "auto" && <AutoTab data={data} reload={() => void load()} />}
        </>
      )}
    </div>
  );
}
