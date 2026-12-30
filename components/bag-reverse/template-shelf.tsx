"use client";
/** คลังแม่แบบกระเป๋า: หมวด + ค้นหา + ใบที่เราเคยแกะเอง · ข้อมูล lib/bag-reverse-templates · รูป public/bag-templates */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { apiFetch } from "@/lib/api";
import { cleanReverse, f1, isReverse, type ReverseState } from "@/lib/bag-reverse";
import { SHAPES } from "@/lib/bag-reverse-kinds";
import { TEMPLATES, TPL_GROUP, findTemplates, makeTemplate, type TplGroup } from "@/lib/bag-reverse-templates";

type Mine = { id: string; pattern_no: string | null; name: string; thumb: string | null };
export const templateImg = (key: string) => `/bag-templates/${key}.webp`;
export function TemplateShelf({ open, onClose, onPick, selfId }: { open: boolean; onClose: () => void; onPick: (src: ReverseState, name: string) => void; /** งานที่เปิดอยู่ ไม่ต้องโชว์ในรายการของเรา */ selfId?: string }) {
  const t = useT(), [tab, setTab] = useState("all"), [q, setQ] = useState(""), [mine, setMine] = useState<Mine[] | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(""), [again, setAgain] = useState(0);
  useEffect(() => { if (!open || tab !== "mine") return; let ok = true; setErr(""); apiFetch("/api/pattern-projects?reverse=1&status=all").then(async (r) => { const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`); if (ok) setMine((j.data as Mine[]).filter((x) => x.id !== selfId)); }).catch((e) => { if (ok) setErr((e as Error).message); }); return () => { ok = false; }; }, [open, tab, selfId, again]);
  const list = tab === "mine" ? [] : findTemplates(q, tab === "all" ? "" : (tab as TplGroup)), own = (mine ?? []).filter((x) => !q.trim() || `${x.name} ${x.pattern_no ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const take = async (x: Mine) => { setBusy(x.id); setErr(""); try { const r = await apiFetch(`/api/pattern-projects/${x.id}`), j = await r.json(), raw = j.data?.template?.reverse; if (!r.ok || !isReverse(raw)) throw new Error(j.error || t("งานนี้เปิดไม่ได้", "This job could not be opened")); onPick(cleanReverse(raw), x.name); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); } };
  const card = "group flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-left hover:border-blue-400 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-60";
  return (
    <ERPModal open={open} onClose={onClose} size="xl" storageKey="bag-template-shelf" title={t("เลือกแม่แบบ", "Pick a template")} description={t("กดใบที่ใกล้ที่สุด แล้วดัดต่อได้ทุกอย่าง", "Tap the closest bag, then reshape anything")}>
      <div className="space-y-3" data-template-shelf>
        <label className="relative block"><span className="sr-only">{t("ค้นหาแม่แบบ", "Search templates")}</span><span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon value="i:search" /></span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหา เช่น คาดเอว โท้ท พาสปอร์ต", "Search, e.g. belt bag, tote, passport")} className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm" /></label>
        <ScrollTabs activeKey={tab} onChange={setTab} items={[{ key: "all", label: t("ทั้งหมด", "All"), count: TEMPLATES.length }, ...(Object.keys(TPL_GROUP) as TplGroup[]).map((g) => ({ key: g, label: t(...TPL_GROUP[g]), count: findTemplates("", g).length })), { key: "mine", label: t("ใบที่เราแกะไว้", "Our own bags") }]} />
        {err && <p role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}{tab === "mine" && !mine && <button type="button" onClick={() => setAgain((n) => n + 1)} className="underline">{t("ลองใหม่", "Try again")}</button>}</p>}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
          {list.map((x) => { const d = SHAPES[x.shape], P = { ...d.P, ...x.P }; return (
            <button key={x.key} type="button" data-template={x.key} className={card} onClick={() => onPick(makeTemplate(x), t(...x.name))}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={templateImg(x.key)} alt="" width={360} height={300} loading="lazy" className="aspect-[6/5] w-full bg-[#f3f1ee] object-cover" />
              <span className="space-y-0.5 p-2"><span className="block text-sm font-medium text-slate-800">{t(...x.name)}</span><span className="block text-xs text-slate-500">{t(...x.how)}</span><span className="block text-xs tabular-nums text-slate-500">{d.sizes.filter((k) => k !== "F").map((k) => f1(P[k])).join(" × ")} {t("ซม.", "cm")}</span></span>
            </button>); })}
          {tab === "mine" && own.map((x) => (
            <button key={x.id} type="button" disabled={!!busy} className={card} onClick={() => void take(x)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {x.thumb && /^(data:image|https?:|\/)/.test(x.thumb) ? <img src={x.thumb} alt="" loading="lazy" className="aspect-[6/5] w-full bg-slate-50 object-contain" /> : <span className="grid aspect-[6/5] w-full place-items-center bg-slate-50 text-3xl text-slate-300"><Icon value="i:shopping-bag" /></span>}
              <span className="space-y-0.5 p-2"><span className="block truncate text-sm font-medium text-slate-800">{x.name || t("ไม่มีชื่อ", "Untitled")}</span><span className="block text-xs text-slate-500">{busy === x.id ? t("กำลังเปิด…", "Opening…") : x.pattern_no}</span></span>
            </button>))}
        </div>
        {tab === "mine" ? !mine ? !err && <p className="py-8 text-center text-sm text-slate-500">{t("กำลังโหลด…", "Loading…")}</p> : !own.length && <p className="py-8 text-center text-sm text-slate-500">{q ? t("ไม่พบ ลองเปลี่ยนคำค้น", "Nothing found, try another word") : t("ยังไม่มีใบอื่นที่แกะไว้ แกะเสร็จแล้วจะมาอยู่ตรงนี้ให้ใช้ต่อ", "No other bags yet. Bags you finish appear here to reuse")}</p>
          : !list.length && <p className="py-8 text-center text-sm text-slate-500">{t("ไม่พบ ลองเปลี่ยนคำค้นหรือหมวด", "Nothing found, try another word or group")}</p>}
      </div>
    </ERPModal>
  );
}
