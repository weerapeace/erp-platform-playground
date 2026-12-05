"use client";

/**
 * ศูนย์โปรโมชัน — แท็บ "สร้างโปร" (สเปก 4.1 · เจ้าของเลือกแบบ A + ข้อ 1, 2, 3 · 2026-12-05) — เฉพาะแอดมิน
 *   รายการร่าง (ร่าง/ส่งแล้ว/ล้มเหลว/ปิดแล้ว) + ตัวช่วย 5 ขั้น (ชนิด → ร้าน → สินค้า → ส่วนลด → ตรวจกำไรและยืนยัน)
 *   ส่งผ่านระบบได้: Shopee ลดราคาสินค้า/คูปอง · ที่เหลือ = เก็บร่าง + "เปิดใน Seller Center"
 *   ข้อ 1 ตรวจสิทธิ์ก่อนส่ง · ข้อ 2 ปิดโปร/แก้วันจบ · ข้อ 3 เกณฑ์กำไรขั้นต่ำ (ตั้งค่า)
 * API = /api/promotions/drafts (เช็กแอดมินที่เซิร์ฟเวอร์) · กติกา = lib/promo-create
 * ของกลาง: DataTable · Drawer · ConfirmDialog · SkuMultiPickerModal · DateInput · MoneyInput · SaveButton · useToast · Icon · EmptyState
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table";
import { ConfirmDialog, Drawer } from "@/components/modal";
import { SkuMultiPickerModal } from "@/components/sku-multi-picker";
import { DateInput } from "@/components/date-input";
import { MoneyInput } from "@/components/money-input";
import { SaveButton } from "@/components/save-button";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import {
  CREATE_KINDS, CREATE_KIND_HINT, CREATE_KIND_LABEL, CREATE_PLATFORMS_SOON, DRAFT_STATUS_META, PROFIT_FLAG_META, closeActionOf, emptyConfig,
  needsAck, sellerCenterUrl, sendModeOf, withinUndo, type CreateKind, type CreateSettings, type DraftConfig, type PromoDraft, type ProbeVerdict,
} from "@/lib/promo-create";
import type { CreateShop, PreviewResult } from "@/lib/promo-create-server";
import { ShopBadge, fmtDT, fmtRange, money, shortBrand } from "./parts";

type Setup = { drafts: PromoDraft[]; shops: CreateShop[]; settings: CreateSettings; with_cost: boolean };
const PF_LABEL: Record<string, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE SHOPPING", website: "เว็บไซต์" };
const KIND_ICON: Record<CreateKind, string> = { discount: "tag", voucher: "receipt", flash_sale: "fast", bundle: "package", add_on: "gift", shipping: "truck" };
const TONE_CLS = { ok: "bg-emerald-50 text-emerald-700", warn: "bg-amber-50 text-amber-800", bad: "bg-rose-50 text-rose-700", muted: "bg-slate-100 text-slate-600", off: "bg-slate-100 text-slate-400" } as const;
const shopKey = (s: { platform: string; brand_id: string }) => `${s.platform}|${s.brand_id}`;
const bkkParts = (iso: string | null) => { if (!iso) return { ymd: "", hm: "" }; const d = new Date(Date.parse(iso) + 7 * 3600_000).toISOString(); return { ymd: d.slice(0, 10), hm: d.slice(11, 16) }; };
const toIso = (ymd: string, hm: string) => (ymd ? new Date(Date.parse(`${ymd}T${hm || "00:00"}:00+07:00`)).toISOString() : null);

async function post<T>(body: Record<string, unknown>): Promise<T> {
  const r = await apiFetch("/api/promotions/drafts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? "ทำรายการไม่สำเร็จ");
  return j as T;
}

export function PromoCreatePanel({ onSent }: { onSent?: () => void }) {
  const toast = useToast();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [trash, setTrash] = useState(false);
  const [editing, setEditing] = useState<{ draft: PromoDraft | null; copy?: boolean } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await apiFetch(`/api/promotions/drafts${trash ? "?deleted=1" : ""}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "โหลดไม่สำเร็จ");
      setSetup(j as Setup);
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, [trash]);
  useEffect(() => { void load(); }, [load]);

  const replace = (d: PromoDraft) => setSetup((s) => s && { ...s, drafts: s.drafts.some((x) => x.id === d.id) ? s.drafts.map((x) => (x.id === d.id ? d : x)) : [d, ...s.drafts] });
  const open = setup?.drafts.find((d) => d.id === openId) ?? null;

  const cols = useMemo<ColumnDef<PromoDraft>[]>(() => [
    { id: "name", header: "ชื่อโปร", accessorFn: (r) => r.name, cell: ({ row: { original: r } }) => (
      <div className="min-w-[160px]"><div className="font-medium text-slate-800">{r.name}</div><div className="text-xs text-slate-500"><Icon name={KIND_ICON[r.kind]} /> {CREATE_KIND_LABEL[r.kind]}</div></div>
    ) },
    { id: "shops", header: "ร้าน", accessorFn: (r) => r.targets.map((t) => PF_LABEL[t.platform]).join(" "), cell: ({ row: { original: r } }) => (
      <div className="flex min-w-[160px] flex-wrap gap-1">{r.targets.map((t) => (
        <span key={shopKey(t)} className={`rounded px-1.5 py-0.5 text-xs ${t.mode === "seller_center" ? TONE_CLS.warn : t.status === "sent" ? TONE_CLS.ok : t.status === "failed" ? TONE_CLS.bad : t.status === "closed" ? TONE_CLS.off : TONE_CLS.muted}`}>
          {PF_LABEL[t.platform]}{t.brand_name ? ` · ${shortBrand(t.brand_name)}` : ""} · {t.mode === "seller_center" ? "ทำใน Seller Center" : t.status === "sent" ? "ส่งแล้ว" : t.status === "failed" ? "ล้มเหลว" : t.status === "closed" ? "ปิดแล้ว" : "รอส่ง"}
        </span>))}</div>
    ) },
    { id: "period", header: "ช่วงเวลา", accessorFn: (r) => r.start_at ?? "", cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-sm">{r.start_at ? fmtRange(r.start_at, r.end_at) : "ยังไม่ตั้ง"}</span> },
    { id: "status", header: "สถานะ", accessorFn: (r) => r.status, cell: ({ row: { original: r } }) => { const m = DRAFT_STATUS_META[r.status]; return <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${TONE_CLS[m.tone]}`}>{m.label}</span>; } },
    { id: "by", header: "สร้างโดย", accessorFn: (r) => r.created_by_name ?? "", cell: ({ row: { original: r } }) => <span className="text-xs text-slate-500">{r.created_by_name ?? "—"}<br />{fmtDT(r.created_at)}</span> },
  ], []);

  if (err) return <ErrorState title={err} onRetry={() => void load()} />;
  if (!setup) return <LoadingState label="กำลังโหลดร่างโปร…" />;

  if (editing) return (
    <CreateWizard key={editing.draft?.id ?? "new"} initial={editing.draft} copy={!!editing.copy} setup={setup}
      onClose={() => setEditing(null)}
      onSaved={(d) => { replace(d); }}
      onSent={(d) => { replace(d); setEditing(null); setOpenId(d.id); onSent?.(); }} />
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setEditing({ draft: null })} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-800"><Icon name="add" /> สร้างโปรใหม่</button>
        <button type="button" onClick={() => setShowSettings(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50"><Icon name="settings" /> ตั้งค่า</button>
        <label className="ml-auto inline-flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={trash} onChange={(e) => { setSetup(null); setTrash(e.target.checked); }} /> ดูถังขยะ</label>
      </div>
      <p className="text-xs text-slate-500">ส่งขึ้นร้านผ่านระบบได้: Shopee “ลดราคาสินค้า” และ “คูปอง” · ชนิด/ร้านอื่นบันทึกร่างไว้ แล้วกด “เปิดใน Seller Center” ไปทำในร้าน · ขั้นต่ำกำไร {setup.settings.min_margin_pct}%</p>
      {setup.drafts.length ? (
        <DataTable<PromoDraft> tableId={trash ? "promo-drafts-trash" : "promo-drafts"} data={setup.drafts} columns={cols} pageSize={20} onRowClick={(r) => setOpenId(r.id)}
          searchableKeys={["name"]} searchPlaceholder="ค้นชื่อโปร…" exportFilename="promo-drafts" emptyMessage="ไม่มีร่าง"
          cardConfig={{ primary: "name", badges: ["status"], lines: ["shops", "period"] }} />
      ) : <EmptyState title={trash ? "ถังขยะว่าง" : "เริ่มสร้างโปรแรก"} hint={trash ? "ร่างที่ลบจะมาอยู่ที่นี่ กู้คืนได้" : "กด “สร้างโปรใหม่” — บันทึกเป็นร่างก่อน ยังไม่แตะร้านจนกว่าจะกดส่งและยืนยัน"} />}

      {open && <DraftDrawer draft={open} setup={setup} onClose={() => setOpenId(null)} onChanged={(d) => { replace(d); if (d.deleted_at && !trash) { setSetup((s) => s && { ...s, drafts: s.drafts.filter((x) => x.id !== d.id) }); setOpenId(null); } if (!d.deleted_at && trash) { setSetup((s) => s && { ...s, drafts: s.drafts.filter((x) => x.id !== d.id) }); setOpenId(null); } }}
        onEdit={(copy) => { setEditing({ draft: open, copy }); setOpenId(null); }} onSent={onSent} toast={toast} reload={load} />}
      {showSettings && <SettingsDrawer setup={setup} onClose={() => setShowSettings(false)} onSaved={(s, shops) => setSetup((x) => x && { ...x, settings: s, shops })} />}
    </div>
  );
}

// ───────── ตัวช่วย 5 ขั้น ─────────
const STEPS = ["ชนิด", "ร้าน", "สินค้า", "ส่วนลด", "ตรวจและยืนยัน"] as const;
type SkuMeta = { id: string; code: string; name: string | null };

function CreateWizard({ initial, copy, setup, onClose, onSaved, onSent }: {
  initial: PromoDraft | null; copy: boolean; setup: Setup; onClose: () => void; onSaved: (d: PromoDraft) => void; onSent: (d: PromoDraft) => void;
}) {
  const toast = useToast();
  const enabledShops = setup.shops.filter((s) => s.enabled);
  const [step, setStep] = useState(initial ? 3 : 0);
  const [id, setId] = useState<string | null>(initial && !copy ? initial.id : null);
  const [kind, setKind] = useState<CreateKind>(initial?.kind ?? "discount");
  const [name, setName] = useState(initial ? (copy ? `${initial.name} (สำเนา)` : initial.name) : "");
  const [targets, setTargets] = useState<Set<string>>(() => new Set(initial ? initial.targets.map(shopKey) : enabledShops.map(shopKey)));
  const [skus, setSkus] = useState<SkuMeta[]>(() => (initial?.sku_ids ?? []).map((id) => ({ id, code: "…", name: null })));
  const [cfg, setCfg] = useState<DraftConfig>(() => ({ ...emptyConfig(), ...(initial?.config ?? {}) }));
  const s0 = bkkParts(copy ? null : initial?.start_at ?? null), e0 = bkkParts(copy ? null : initial?.end_at ?? null);
  const [sYmd, setSYmd] = useState(s0.ymd); const [sHm, setSHm] = useState(s0.hm || "00:00");
  const [eYmd, setEYmd] = useState(e0.ymd); const [eHm, setEHm] = useState(e0.hm || "23:59");
  const [acks, setAcks] = useState<Set<string>>(() => new Set(copy ? [] : initial?.acks ?? []));
  const [picker, setPicker] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmSend, setConfirmSend] = useState(false);
  const [sending, setSending] = useState(false);
  const [probe, setProbe] = useState<Record<string, { discount: ProbeVerdict; voucher: ProbeVerdict } | "loading">>({});
  const touch = () => setDirty(true);

  const input = useCallback(() => ({
    kind, name, start_at: toIso(sYmd, sHm), end_at: toIso(eYmd, eHm), config: cfg, sku_ids: skus.map((s) => s.id),
    targets: [...targets].map((k) => { const [platform, brand_id] = k.split("|"); return { platform, brand_id }; }), acks: [...acks],
  }), [kind, name, sYmd, sHm, eYmd, eHm, cfg, skus, targets, acks]);

  const runPreview = useCallback(async () => {
    setPreviewing(true);
    try {
      const r = await post<PreviewResult>({ action: "preview", ...input() });
      setPreview(r);
      const meta = new Map(r.lines.map((l) => [l.sku_id, { id: l.sku_id, code: l.code, name: l.name }]));
      setSkus((s) => s.map((x) => meta.get(x.id) ?? x));
    } catch (e) { toast.error(e instanceof Error ? e.message : "ตรวจไม่สำเร็จ"); }
    finally { setPreviewing(false); }
  }, [input, toast]);
  // ร่างเดิม: เติมรหัส/ชื่อสินค้า (โหลดพรีวิวครั้งแรก)
  useEffect(() => { if (initial?.sku_ids.length) void runPreview(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  useEffect(() => { if (step === 4) void runPreview(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [step]);

  const save = async (): Promise<PromoDraft | null> => {
    if (!name.trim()) { toast.error("ตั้งชื่อโปรก่อน (ขั้นส่วนลด)"); setStep(3); return null; }
    try {
      const r = await post<{ draft: PromoDraft }>({ action: "save", id, ...input() });
      setId(r.draft.id); setDirty(false); onSaved(r.draft);
      toast.success("บันทึกร่างแล้ว — ยังไม่ได้ส่งขึ้นร้าน");
      return r.draft;
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); return null; }
  };
  const send = async () => {
    setSending(true);
    try {
      const d = await save(); if (!d) return;
      const r = await post<{ draft: PromoDraft; sent: number; failed: number }>({ action: "send", id: d.id, confirm: true });
      if (r.failed && !r.sent) toast.error(`ส่งไม่สำเร็จ — ${r.draft.targets.find((t) => t.error)?.error ?? "ดูรายละเอียดในร่าง"}`);
      else if (r.failed) toast.warning(`ส่งได้ ${r.sent} ร้าน · ไม่สำเร็จ ${r.failed} ร้าน — ดูรายละเอียดในร่าง`);
      else toast.success(`ส่งขึ้นร้านแล้ว ${r.sent} ร้าน — ปิดโปรได้จากหน้านี้ถ้าส่งพลาด`);
      onSent(r.draft);
    } catch (e) { toast.error(e instanceof Error ? e.message : "ส่งไม่สำเร็จ"); }
    finally { setSending(false); setConfirmSend(false); }
  };
  const runProbe = async (s: CreateShop) => {
    const k = shopKey(s); setProbe((p) => ({ ...p, [k]: "loading" }));
    try { const r = await post<{ discount: ProbeVerdict; voucher: ProbeVerdict }>({ action: "probe", platform: s.platform, brand_id: s.brand_id }); setProbe((p) => ({ ...p, [k]: r })); }
    catch (e) { const v = { ok: null, text: e instanceof Error ? e.message : "ตรวจไม่สำเร็จ" }; setProbe((p) => ({ ...p, [k]: { discount: v, voucher: v } })); }
  };

  const apiTargets = [...targets].filter((k) => sendModeOf(kind, k.split("|")[0]) === "api");
  const unacked = (preview?.lines ?? []).filter((l) => l.found && needsAck(l.flag) && !acks.has(`${l.sku_id}|${l.platform}|${l.brand_id}`));
  const sendBlock = !preview ? "กดตรวจก่อน" : preview.problems.length ? preview.problems[0] : unacked.length ? `ติ๊กรับทราบสินค้าที่กำไรต่ำ/ขาดทุนก่อน (${unacked.length})` : !apiTargets.length ? "ร้าน/ชนิดที่เลือกส่งผ่านระบบไม่ได้ — บันทึกร่างแล้วทำใน Seller Center" : null;
  const setC = <K extends keyof DraftConfig>(k: K, v: DraftConfig[K]) => { setCfg((c) => ({ ...c, [k]: v })); touch(); };
  const numOf = (raw: string) => (raw === "" ? null : Number(raw));

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
        <div className="flex items-center gap-2"><button type="button" onClick={() => (dirty ? setConfirmLeave(true) : onClose())} className="rounded-lg p-1 hover:bg-slate-100" aria-label="กลับ"><Icon name="back" /></button>
          <span className="font-medium">{id ? "แก้ร่างโปร" : "สร้างโปรใหม่"}</span></div>
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{id ? (dirty ? "มีที่ยังไม่บันทึก" : "บันทึกแล้ว") : "ร่างใหม่"}</span>
      </div>
      <div className="flex gap-1 overflow-x-auto border-b border-slate-100 px-3 py-2" role="tablist">
        {STEPS.map((s, i) => (
          <button key={s} type="button" role="tab" aria-selected={step === i} onClick={() => setStep(i)}
            className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs ${step === i ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
            {i + 1} <span className={step === i ? "" : "hidden sm:inline"}>{s}</span>
          </button>
        ))}
      </div>

      <div className="min-h-[260px] p-3">
        {step === 0 && (
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
            {CREATE_KINDS.map((k) => (
              <button key={k} type="button" onClick={() => { setKind(k); touch(); }} aria-pressed={kind === k}
                className={`rounded-lg border p-2.5 text-left ${kind === k ? "border-blue-300 bg-blue-50" : "border-slate-200 hover:bg-slate-50"}`}>
                <div className="text-sm font-medium"><Icon name={KIND_ICON[k]} /> {CREATE_KIND_LABEL[k]}</div>
                <div className="mt-0.5 text-xs text-slate-500">{CREATE_KIND_HINT[k]}</div>
                <div className="mt-1 flex flex-wrap gap-1">{["shopee", "lazada"].map((pf) => (
                  <span key={pf} className={`rounded px-1.5 py-0.5 text-[11px] ${sendModeOf(k, pf) === "api" ? TONE_CLS.ok : TONE_CLS.warn}`}>{PF_LABEL[pf]}: {sendModeOf(k, pf) === "api" ? "ส่งผ่านระบบ" : "เปิด Seller Center"}</span>
                ))}</div>
              </button>
            ))}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-1">
            <p className="mb-2 text-xs text-slate-500">ติ๊กได้หลายร้าน · รายชื่อร้านมาจาก “ตั้งค่า” (เพิ่ม TikTok/LINE ทีหลังได้)</p>
            {setup.shops.map((s) => {
              const k = shopKey(s); const pv = probe[k]; const mode = sendModeOf(kind, s.platform);
              return (
                <div key={k} className={`flex flex-wrap items-center gap-2 border-b border-slate-100 py-2 ${s.enabled ? "" : "opacity-50"}`}>
                  <label className="flex flex-1 items-center gap-2"><input type="checkbox" disabled={!s.enabled} checked={targets.has(k)} onChange={(e) => { setTargets((t) => { const x = new Set(t); if (e.target.checked) x.add(k); else x.delete(k); return x; }); touch(); }} />
                    <ShopBadge platform={s.platform} brand={s.brand_name} /></label>
                  <span className={`rounded px-1.5 py-0.5 text-xs ${!s.enabled ? TONE_CLS.muted : mode === "api" ? TONE_CLS.ok : TONE_CLS.warn}`}>{!s.enabled ? "ปิดในตั้งค่า" : mode === "api" ? "ส่งผ่านระบบ" : "ทำใน Seller Center"}</span>
                  {s.enabled && s.platform === "shopee" && (
                    <button type="button" onClick={() => void runProbe(s)} className="rounded-lg border border-slate-200 px-2 py-0.5 text-xs hover:bg-slate-50">{pv === "loading" ? "กำลังตรวจ…" : "ตรวจสิทธิ์"}</button>
                  )}
                  {pv && pv !== "loading" && (
                    <div className="w-full pl-6 text-xs">
                      {(["discount", "voucher"] as const).map((x) => <div key={x} className={pv[x].ok ? "text-emerald-700" : pv[x].ok === false ? "text-rose-700" : "text-amber-800"}><Icon name={pv[x].ok ? "done" : "warning"} /> {x === "discount" ? "ลดราคาสินค้า" : "คูปอง"}: {pv[x].text}</div>)}
                    </div>
                  )}
                </div>
              );
            })}
            {CREATE_PLATFORMS_SOON.map((pf) => <div key={pf} className="flex items-center gap-2 border-b border-slate-100 py-2 opacity-50"><input type="checkbox" disabled /> <span className="flex-1 text-sm">{PF_LABEL[pf]}</span><span className={`rounded px-1.5 py-0.5 text-xs ${TONE_CLS.muted}`}>เร็ว ๆ นี้</span></div>)}
            {!setup.shops.length && <EmptyState title="ยังไม่มีร้าน Shopee/Lazada ที่เชื่อมไว้" hint="เชื่อมร้านที่ บัญชีแพลตฟอร์ม ก่อน" />}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setPicker(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50"><Icon name="add" /> เลือกสินค้า</button>
              <span className="text-xs text-slate-500">ค้นรหัสรุ่นแล้วติ๊กทั้งกลุ่มได้ · เลือกแล้ว {skus.length} ตัวเลือก{kind === "voucher" ? " · คูปองไม่เลือกสินค้า = ใช้ได้ทั้งร้าน" : ""}</span>
              {skus.length > 0 && <button type="button" onClick={() => { setSkus([]); touch(); }} className="ml-auto text-xs text-slate-500 hover:underline">ล้างทั้งหมด</button>}
            </div>
            {skus.length ? (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {skus.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                    <span className="font-medium">{s.code}</span><span className="flex-1 truncate text-slate-500">{s.name ?? ""}</span>
                    <button type="button" onClick={() => { setSkus((x) => x.filter((y) => y.id !== s.id)); touch(); }} className="rounded p-1 text-slate-400 hover:bg-slate-100" aria-label={`เอา ${s.code} ออก`}><Icon name="cancel" /></button>
                  </li>
                ))}
              </ul>
            ) : <EmptyState title={kind === "voucher" ? "คูปองทั้งร้าน" : "ยังไม่ได้เลือกสินค้า"} hint={kind === "voucher" ? "ไม่เลือกสินค้า = ลูกค้าใช้คูปองกับทุกสินค้าในร้าน" : "กด “เลือกสินค้า” — ระบบหาตัวเลือกบนร้านให้เอง"} />}
            <SkuMultiPickerModal open={picker} onClose={() => setPicker(false)} excludeIds={skus.map((s) => s.id)} salesOnly title="เลือกสินค้าเข้าโปร"
              onConfirm={(list) => { setSkus((x) => [...x, ...list.map((s) => ({ id: s.id, code: s.code, name: s.name }))]); setPicker(false); touch(); }} />
          </div>
        )}

        {step === 3 && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2"><span className="text-xs text-slate-500">ชื่อโปร (ลูกค้าเห็นบางร้าน)</span>
              <input value={name} onChange={(e) => { setName(e.target.value); touch(); }} maxLength={100} placeholder="เช่น 12.12 ลดทั้งร้าน" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label>
            <div><span className="text-xs text-slate-500">ลดแบบ</span>
              <div className="mt-1 inline-flex overflow-hidden rounded-lg border border-slate-200">
                {(["pct", "baht"] as const).map((m) => <button key={m} type="button" aria-pressed={cfg.mode === m} onClick={() => setC("mode", m)} className={`px-3 py-1.5 text-sm ${cfg.mode === m ? "bg-blue-50 text-blue-700" : "hover:bg-slate-50"}`}>{m === "pct" ? "%" : "฿"}</button>)}
              </div></div>
            <label><span className="text-xs text-slate-500">ลดเท่าไหร่ ({cfg.mode === "pct" ? "%" : "บาท"}{kind === "discount" ? " ต่อชิ้น" : ""})</span>
              <MoneyInput value={cfg.value} onChange={(v) => setC("value", numOf(v))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label>
            {(kind === "voucher" || kind === "shipping" || kind === "add_on" || kind === "bundle") && (
              <label><span className="text-xs text-slate-500">ซื้อขั้นต่ำ (บาท)</span><MoneyInput value={cfg.min_spend} onChange={(v) => setC("min_spend", numOf(v))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label>
            )}
            {kind === "voucher" && cfg.mode === "pct" && (
              <label><span className="text-xs text-slate-500">ลดสูงสุด (บาท)</span><MoneyInput value={cfg.max_cap} onChange={(v) => setC("max_cap", numOf(v))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label>
            )}
            {kind === "voucher" && (<>
              <label><span className="text-xs text-slate-500">จำนวนสิทธิ์</span><input type="number" min={1} value={cfg.quota ?? ""} onChange={(e) => setC("quota", numOf(e.target.value))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label>
              <label><span className="text-xs text-slate-500">โค้ดคูปอง (อังกฤษ/ตัวเลข ≤ 5 ตัว)</span><input value={cfg.voucher_code ?? ""} maxLength={5} onChange={(e) => setC("voucher_code", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") || null)} placeholder="เช่น DEC12" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm uppercase" /></label>
            </>)}
            {kind === "discount" && (
              <label><span className="text-xs text-slate-500">จำกัดซื้อต่อคน (ว่าง = ไม่จำกัด)</span><input type="number" min={0} value={cfg.purchase_limit ?? ""} onChange={(e) => setC("purchase_limit", numOf(e.target.value))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label>
            )}
            {(kind === "add_on" || kind === "bundle") && (
              <label className="sm:col-span-2"><span className="text-xs text-slate-500">ของแถม / เงื่อนไข (จดไว้ให้คนทำใน Seller Center)</span><input value={cfg.gift_note ?? ""} onChange={(e) => setC("gift_note", e.target.value || null)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label>
            )}
            <div className="sm:col-span-2"><span className="text-xs text-slate-500">ช่วงเวลา (เวลาไทย)</span>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <DateInput value={sYmd} onChange={(v) => { setSYmd(v); touch(); }} className="w-36" />
                <input type="time" value={sHm} onChange={(e) => { setSHm(e.target.value); touch(); }} className="h-9 rounded-lg border border-slate-200 px-2 text-sm" aria-label="เวลาเริ่ม" />
                <span className="text-sm text-slate-500">ถึง</span>
                <DateInput value={eYmd} onChange={(v) => { setEYmd(v); touch(); }} className="w-36" />
                <input type="time" value={eHm} onChange={(e) => { setEHm(e.target.value); touch(); }} className="h-9 rounded-lg border border-slate-200 px-2 text-sm" aria-label="เวลาจบ" />
              </div>
              {sYmd && eYmd && <div className="mt-1 text-xs text-slate-500">{fmtRange(toIso(sYmd, sHm), toIso(eYmd, eHm))}{apiTargets.length && kind === "discount" ? " · Shopee ลดราคาต้องเริ่มหลังตอนนี้อย่างน้อย 1 ชม." : ""}</div>}
            </div>
            <label className="sm:col-span-2"><span className="text-xs text-slate-500">โน้ต (ไม่ส่งขึ้นร้าน)</span><input value={cfg.note ?? ""} onChange={(e) => setC("note", e.target.value || null)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            {previewing && !preview && <LoadingState label="กำลังตรวจกำไรและโปรซ้อน…" />}
            {preview && (<>
              <div className="flex items-center justify-between gap-2"><span className="text-xs text-slate-500">ตรวจกำไรต่อสินค้า · ค่าธรรมเนียมเป็นตัวประมาณ (ตั้งที่แท็บราคา) · เกณฑ์กำไร {preview.min_margin_pct}%</span>
                <button type="button" onClick={() => void runPreview()} className="text-xs text-blue-700 hover:underline">{previewing ? "กำลังตรวจ…" : "ตรวจใหม่"}</button></div>
              {!preview.with_cost && <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">คุณไม่มีสิทธิ์ดูต้นทุน — ตรวจกำไรไม่ได้ (ดูได้แค่ราคา)</div>}
              {preview.lines.length ? (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[620px] text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-2 py-1.5 text-left">สินค้า</th><th className="px-2 text-left">ร้าน</th><th className="px-2 text-right">ปกติ → โปร</th><th className="px-2 text-right">ค่าธรรมเนียม</th><th className="px-2 text-right">ทุน</th><th className="px-2 text-right">กำไร/ชิ้น</th><th className="px-2" /></tr></thead>
                    <tbody>{preview.lines.map((l) => {
                      const k = `${l.sku_id}|${l.platform}|${l.brand_id}`; const m = PROFIT_FLAG_META[l.flag];
                      const brand = setup.shops.find((s) => s.platform === l.platform && s.brand_id === l.brand_id)?.brand_name;
                      return (
                        <tr key={k} className={`border-t border-slate-100 ${l.found ? "" : "text-slate-400"}`}>
                          <td className="px-2 py-1.5"><div className="font-medium">{l.code}</div><div className="max-w-[220px] truncate text-xs text-slate-500">{l.found ? l.variant_label ?? l.listing_title : "ไม่มีขายในร้านนี้ — ข้าม"}</div></td>
                          <td className="px-2"><ShopBadge platform={l.platform} brand={brand} /></td>
                          <td className="whitespace-nowrap px-2 text-right tabular-nums">{money(l.current_price ?? l.list_price)} → <b className="font-medium">{money(l.pay_price)}</b></td>
                          <td className="px-2 text-right tabular-nums text-slate-500">{l.fee == null && l.pay_price != null ? <span className="text-xs text-amber-700">ยังไม่ตั้ง</span> : money(l.fee)}</td>
                          <td className="px-2 text-right tabular-nums">{money(l.unit_cost)}</td>
                          <td className="px-2 text-right"><span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${TONE_CLS[m.tone]}`}>{l.profit != null ? `${l.profit >= 0 ? "+" : ""}${money(l.profit)}${l.margin != null ? ` (${l.margin}%)` : ""}` : m.label}</span></td>
                          <td className="px-2">{l.found && needsAck(l.flag) && (
                            <label className="inline-flex items-center gap-1 whitespace-nowrap text-xs"><input type="checkbox" checked={acks.has(k)} onChange={(e) => { setAcks((a) => { const x = new Set(a); if (e.target.checked) x.add(k); else x.delete(k); return x; }); touch(); }} /> รับทราบ{l.flag === "loss" ? "ว่าขาดทุน" : ""}</label>
                          )}</td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
              ) : <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{kind === "voucher" ? "คูปองทั้งร้าน — ไม่มีรายการสินค้าให้ตรวจ" : "ยังไม่ได้เลือกสินค้า"}</div>}
              {preview.warnings.length > 0 && (
                <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                  {preview.warnings.slice(0, 12).map((w, i) => <div key={i}><Icon name={w.kind === "seller_center" ? "open" : "warning"} /> {w.text}</div>)}
                  {preview.warnings.length > 12 && <div>…อีก {preview.warnings.length - 12} รายการ</div>}
                </div>
              )}
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">ถ้าขายเท่า 30 วันก่อน (ช่วงโปร {preview.estimate.days} วัน): ~{preview.estimate.units.toLocaleString("th-TH")} ชิ้น · ยอด ~{money(preview.estimate.sales)}{preview.estimate.profit != null ? ` · กำไร ~${money(preview.estimate.profit)}` : ""}</div>
              {preview.problems.length > 0 && <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">{preview.problems.map((p) => <div key={p}>• {p}</div>)}</div>}
            </>)}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-2">
        <button type="button" disabled={step === 0} onClick={() => setStep((s) => s - 1)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40"><Icon name="back" /> ย้อน</button>
        <div className="flex flex-wrap items-center gap-2">
          <SaveButton onSave={async () => { await save(); }} label="บันทึกร่าง" variant="subtle" />
          {step < 4
            ? <button type="button" onClick={() => setStep((s) => s + 1)} className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-800">ถัดไป ›</button>
            : <button type="button" disabled={!!sendBlock || sending} title={sendBlock ?? undefined} onClick={() => setConfirmSend(true)} className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm text-white hover:bg-rose-700 disabled:opacity-40">ส่งขึ้นร้าน…</button>}
        </div>
        {step === 4 && sendBlock && <div className="w-full text-right text-xs text-slate-500">{sendBlock}</div>}
      </div>

      <ConfirmDialog open={confirmSend} onClose={() => setConfirmSend(false)} onConfirm={() => void send()} loading={sending} variant="danger" confirmText="ส่งขึ้นร้านเลย"
        title="ยืนยันส่งโปรขึ้นร้าน"
        message={<div className="space-y-1.5 text-sm">
          <div>“{name}” · {CREATE_KIND_LABEL[kind]} · {fmtRange(toIso(sYmd, sHm), toIso(eYmd, eHm))}</div>
          <div>ส่งผ่านระบบ: {apiTargets.map((k) => { const s = setup.shops.find((x) => shopKey(x) === k); return `${PF_LABEL[s?.platform ?? ""] ?? ""} ${s?.brand_name ? shortBrand(s.brand_name) : ""}`; }).join(", ") || "—"}</div>
          {[...targets].some((k) => sendModeOf(kind, k.split("|")[0]) === "seller_center") && <div className="text-amber-800">ร้านที่เหลือ: เก็บร่างไว้ → กด “เปิดใน Seller Center” ทำเอง</div>}
          <div className="font-medium text-rose-700">ส่งแล้วดึงคืนจากร้านไม่ได้ (ปิดโปรได้ภายหลัง · ลูกค้าที่ซื้อไปแล้วไม่ย้อน)</div>
        </div>} />
      <ConfirmDialog open={confirmLeave} onClose={() => setConfirmLeave(false)} onConfirm={() => { setConfirmLeave(false); onClose(); }} title="ออกโดยไม่บันทึก?" message="คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?" confirmText="ออกโดยไม่บันทึก" cancelText="อยู่ต่อ" variant="danger" />
    </div>
  );
}

// ───────── ลิ้นชักร่าง: ส่ง/ปิด/แก้วันจบ/ลบ ─────────
function DraftDrawer({ draft: d, setup, onClose, onChanged, onEdit, onSent, toast, reload }: {
  draft: PromoDraft; setup: Setup; onClose: () => void; onChanged: (d: PromoDraft) => void; onEdit: (copy: boolean) => void; onSent?: () => void;
  toast: ReturnType<typeof useToast>; reload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [closing, setClosing] = useState<{ platform: string; brand_id: string } | null>(null);
  const [endYmd, setEndYmd] = useState(bkkParts(d.end_at).ymd); const [endHm, setEndHm] = useState(bkkParts(d.end_at).hm || "23:59");
  const [confirmSend, setConfirmSend] = useState(false);
  const sentAny = d.targets.some((t) => t.status === "sent" || t.status === "closed");
  const canSend = !d.deleted_at && d.targets.some((t) => t.mode === "api" && (t.status === "pending" || t.status === "failed"));
  const run = async <T,>(key: string, body: Record<string, unknown>, ok: (r: T) => void) => {
    setBusy(key);
    try { ok(await post<T>(body)); } catch (e) { toast.error(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); } finally { setBusy(null); }
  };
  const act = closeActionOf(d.start_at, d.end_at);
  return (
    <Drawer open onClose={onClose} title={d.name} description={`${CREATE_KIND_LABEL[d.kind]} · ${DRAFT_STATUS_META[d.status].label}`} size="lg" storageKey="promo-draft">
      <div className="space-y-4 text-sm">
        <div className="text-slate-600">{d.start_at ? fmtRange(d.start_at, d.end_at) : "ยังไม่ตั้งช่วงเวลา"} · สินค้า {d.sku_ids.length || (d.kind === "voucher" ? "ทั้งร้าน" : 0)} · ลด {d.config.value ?? "—"}{d.config.mode === "pct" ? "%" : " บาท"}{d.config.voucher_code ? ` · โค้ด ${d.config.voucher_code}` : ""}</div>
        {d.config.note && <div className="rounded-lg bg-slate-50 px-3 py-2 text-slate-600">{d.config.note}</div>}
        {d.config.gift_note && <div className="rounded-lg bg-slate-50 px-3 py-2 text-slate-600">ของแถม/เงื่อนไข: {d.config.gift_note}</div>}

        <section className="space-y-2">
          <h3 className="font-medium text-slate-800">ผลต่อร้าน</h3>
          {d.targets.map((t) => {
            const sc = sellerCenterUrl(t.platform);
            return (
              <div key={shopKey(t)} className="rounded-lg border border-slate-200 p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <ShopBadge platform={t.platform} brand={t.brand_name} />
                  <span className={`rounded px-1.5 py-0.5 text-xs ${t.mode === "seller_center" ? TONE_CLS.warn : t.status === "sent" ? TONE_CLS.ok : t.status === "failed" ? TONE_CLS.bad : t.status === "closed" ? TONE_CLS.off : TONE_CLS.muted}`}>
                    {t.mode === "seller_center" ? "ทำใน Seller Center" : t.status === "sent" ? `ส่งแล้ว ${fmtDT(t.sent_at ?? null)}` : t.status === "failed" ? "ล้มเหลว" : t.status === "closed" ? `ปิดแล้ว ${fmtDT(t.closed_at ?? null)}` : "รอส่ง"}
                  </span>
                  {t.promo_id && <span className="text-xs text-slate-400">เลขโปร {t.promo_id}</span>}
                  <span className="ml-auto flex gap-1.5">
                    {t.status === "sent" && t.mode === "api" && act !== "none" && (
                      <button type="button" onClick={() => setClosing({ platform: t.platform, brand_id: t.brand_id })} className={`rounded-lg border px-2 py-0.5 text-xs ${withinUndo(t.sent_at) ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 hover:bg-slate-50"}`}>
                        {withinUndo(t.sent_at) ? "ย้อน (ปิดโปรนี้)" : "ปิดโปร"}
                      </button>
                    )}
                    {sc && (t.mode === "seller_center" || t.status !== "pending") && <a href={sc} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-200 px-2 py-0.5 text-xs hover:bg-slate-50"><Icon name="open" /> เปิดใน Seller Center</a>}
                  </span>
                </div>
                {t.error && <div className="mt-1 text-xs text-rose-700">เหตุผล: {t.error}</div>}
                {!!t.item_errors?.length && <details className="mt-1 text-xs text-amber-800"><summary>สินค้าที่ร้านไม่รับ {t.item_errors.length} ตัว</summary>{t.item_errors.map((x, i) => <div key={i}>• {x}</div>)}</details>}
              </div>
            );
          })}
        </section>

        {sentAny && !d.deleted_at && act !== "none" && (
          <section className="space-y-1.5">
            <h3 className="font-medium text-slate-800">แก้วันจบ</h3>
            <div className="flex flex-wrap items-center gap-2">
              <DateInput value={endYmd} onChange={setEndYmd} className="w-36" />
              <input type="time" value={endHm} onChange={(e) => setEndHm(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 text-sm" aria-label="เวลาจบ" />
              <button type="button" disabled={busy === "end"} onClick={() => void run<{ draft: PromoDraft; errors: string[] }>("end", { action: "end", id: d.id, end_at: toIso(endYmd, endHm) }, (r) => { onChanged(r.draft); if (r.errors.length) toast.warning(`แก้ได้บางร้าน — ${r.errors.join(" · ")}`); else toast.success("แก้วันจบแล้ว (ในระบบ + บนร้าน)"); })}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50">{busy === "end" ? "กำลังแก้…" : "บันทึกวันจบ"}</button>
            </div>
            <p className="text-xs text-slate-500">Shopee บางกรณีให้เลื่อนวันจบให้เร็วขึ้นเท่านั้น — ถ้าร้านไม่รับ ระบบจะบอกเหตุผล</p>
          </section>
        )}

        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          {canSend && <button type="button" onClick={() => setConfirmSend(true)} className="rounded-lg bg-rose-600 px-3 py-1.5 text-white hover:bg-rose-700">ส่งขึ้นร้าน…</button>}
          {!sentAny && !d.deleted_at && <button type="button" onClick={() => onEdit(false)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 hover:bg-slate-50"><Icon name="edit" /> แก้ไข</button>}
          <button type="button" onClick={() => onEdit(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 hover:bg-slate-50"><Icon name="documents" /> สำเนาเป็นโปรใหม่</button>
          {d.deleted_at
            ? <button type="button" onClick={() => void run<{ draft: PromoDraft }>("restore", { action: "restore", id: d.id }, (r) => { onChanged(r.draft); toast.success("กู้คืนแล้ว"); })} className="rounded-lg border border-slate-200 px-3 py-1.5 hover:bg-slate-50">กู้คืน</button>
            : <button type="button" onClick={() => void run<{ draft: PromoDraft }>("delete", { action: "delete", id: d.id }, (r) => { onChanged(r.draft); toast.undo("ย้ายร่างไปถังขยะแล้ว", () => { void post<{ draft: PromoDraft }>({ action: "restore", id: d.id }).then(() => reload()); }); })} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-rose-700 hover:bg-rose-50"><Icon name="delete" /> ลบ</button>}
        </div>
      </div>

      <ConfirmDialog open={!!closing} onClose={() => setClosing(null)} loading={busy === "close"} variant="danger" confirmText={act === "delete" ? "ลบโปรบนร้าน" : "จบโปรตอนนี้"} title="ปิดโปรบนร้าน?"
        message={act === "delete" ? "โปรนี้ยังไม่เริ่ม — ระบบจะลบโปรนี้ออกจากร้าน" : "โปรนี้กำลังใช้อยู่ — ระบบจะจบโปรทันที ลูกค้าที่ซื้อไปแล้วไม่ย้อน · ทำแล้วเปิดกลับไม่ได้ (สร้างใหม่ได้ด้วยปุ่มสำเนา)"}
        onConfirm={() => closing && void run<{ draft: PromoDraft }>("close", { action: "close", id: d.id, ...closing }, (r) => { onChanged(r.draft); setClosing(null); toast.success("ปิดโปรบนร้านแล้ว"); onSent?.(); })} />
      <ConfirmDialog open={confirmSend} onClose={() => setConfirmSend(false)} loading={busy === "send"} variant="danger" confirmText="ส่งขึ้นร้านเลย" title="ยืนยันส่งโปรขึ้นร้าน"
        message={<div className="space-y-1 text-sm"><div>“{d.name}” · {d.start_at ? fmtRange(d.start_at, d.end_at) : ""}</div><div>ส่งไป: {d.targets.filter((t) => t.mode === "api" && t.status !== "sent" && t.status !== "closed").map((t) => `${PF_LABEL[t.platform]} ${t.brand_name ? shortBrand(t.brand_name) : ""}`).join(", ")}</div><div className="font-medium text-rose-700">ส่งแล้วดึงคืนไม่ได้ (ปิดโปรได้ภายหลัง)</div><div className="text-xs text-slate-500">ระบบตรวจกำไรใหม่ไม่ได้จากหน้านี้ — ถ้าแก้สินค้า/ราคา ให้กด “แก้ไข” แล้วตรวจที่ขั้น 5</div></div>}
        onConfirm={() => void run<{ draft: PromoDraft; sent: number; failed: number }>("send", { action: "send", id: d.id, confirm: true }, (r) => { onChanged(r.draft); setConfirmSend(false); if (r.failed) toast.warning(`ส่งได้ ${r.sent} · ไม่สำเร็จ ${r.failed} ร้าน`); else toast.success(`ส่งขึ้นร้านแล้ว ${r.sent} ร้าน`); onSent?.(); })} />
      {setup.shops.length === 0 && null}
    </Drawer>
  );
}

// ───────── ตั้งค่า: ร้านที่สร้างโปรได้ + เกณฑ์กำไร (ข้อ 3) ─────────
function SettingsDrawer({ setup, onClose, onSaved }: { setup: Setup; onClose: () => void; onSaved: (s: CreateSettings, shops: CreateShop[]) => void }) {
  const toast = useToast();
  const [on, setOn] = useState<Set<string>>(() => new Set(setup.shops.filter((s) => s.enabled).map(shopKey)));
  const [margin, setMargin] = useState(String(setup.settings.min_margin_pct));
  const dirty = margin !== String(setup.settings.min_margin_pct) || setup.shops.some((s) => on.has(shopKey(s)) !== s.enabled);
  const save = async () => {
    const m = Number(margin);
    if (!Number.isFinite(m) || m < 0 || m >= 100) { toast.error("เกณฑ์กำไรต้องเป็น 0-99%"); return; }
    try {
      const before = { settings: setup.settings, shops: setup.shops };
      const r = await post<{ settings: CreateSettings; shops: CreateShop[] }>({ action: "settings", min_margin_pct: m, shops: setup.shops.map((s) => ({ platform: s.platform, brand_id: s.brand_id, enabled: on.has(shopKey(s)) })) });
      onSaved(r.settings, r.shops); onClose();
      toast.undo("บันทึกตั้งค่าแล้ว", () => { void post<{ settings: CreateSettings; shops: CreateShop[] }>({ action: "settings", min_margin_pct: before.settings.min_margin_pct, shops: before.shops.map((s) => ({ platform: s.platform, brand_id: s.brand_id, enabled: s.enabled })) }).then((x) => onSaved(x.settings, x.shops)); });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
  };
  return (
    <Drawer open onClose={onClose} title="ตั้งค่าสร้างโปร" description="ร้านที่สร้างโปรได้ + เกณฑ์กำไรขั้นต่ำ" size="md" storageKey="promo-create-settings" hasUnsavedChanges={dirty}
      footer={<div className="flex justify-end"><SaveButton onSave={save} disabled={!dirty} /></div>}>
      <div className="space-y-4 text-sm">
        <section className="space-y-1">
          <h3 className="font-medium text-slate-800">ร้านที่สร้างโปรได้</h3>
          {setup.shops.map((s) => (
            <label key={shopKey(s)} className="flex items-center gap-2 border-b border-slate-100 py-1.5">
              <input type="checkbox" checked={on.has(shopKey(s))} onChange={(e) => setOn((x) => { const y = new Set(x); if (e.target.checked) y.add(shopKey(s)); else y.delete(shopKey(s)); return y; })} />
              <ShopBadge platform={s.platform} brand={s.brand_name} />
            </label>
          ))}
          {CREATE_PLATFORMS_SOON.map((pf) => <div key={pf} className="flex items-center gap-2 py-1.5 text-slate-400"><input type="checkbox" disabled /> {PF_LABEL[pf]} · เร็ว ๆ นี้</div>)}
          <p className="text-xs text-slate-500">เห็นเฉพาะร้านที่เชื่อมไว้แล้ว · เชื่อมร้านเพิ่มที่ <a href="/admin/platform-accounts" className="underline">บัญชีแพลตฟอร์ม</a></p>
        </section>
        <section className="space-y-1">
          <h3 className="font-medium text-slate-800">เกณฑ์กำไรขั้นต่ำ</h3>
          <div className="flex items-center gap-2"><input type="number" min={0} max={99} step={0.5} value={margin} onChange={(e) => setMargin(e.target.value)} className="h-9 w-24 rounded-lg border border-slate-200 px-2" /> %</div>
          <p className="text-xs text-slate-500">กำไรต่ำกว่านี้ = เตือนเหลืองและต้องติ๊กรับทราบ · ต่ำกว่าทุน = เตือนแดง</p>
        </section>
      </div>
    </Drawer>
  );
}
