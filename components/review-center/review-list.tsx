"use client";

/**
 * แท็บ "รีวิว" — ตัวกรอง (ยังไม่ตอบ / ให้แค่ดาว / 1–3 ดาว / มีร่าง / ตอบแล้ว · ร้าน · แบรนด์ · ดาว · รุ่น · มีรูป · ค้น) + รายการการ์ด + แผงตอบ
 * เลย์เอาต์ = ของกลาง ListDetailLayout (เจ้าของเลือก 2026-12-06 สเปก 6 ธ.ค. ส่วน 4 ข้อ 1 + ข้อเสนอ 2, 4, 5):
 *   PC = ตัวกรองล็อกบน · รายการซ้ายเลื่อนเอง · แผงขวาล็อกติดจอ ช่องตอบติดล่าง · ↑↓ เลื่อนรีวิว · ลากเส้นแบ่งปรับกว้าง
 *   มือถือ = รายการเต็มหน้า → แตะ = รายละเอียดเต็มจอ มีปุ่มกลับ
 *   ร่างที่พิมพ์ค้าง เก็บต่อรีวิว (ในหน้านี้ ยังไม่บันทึกจนกด เก็บร่าง)
 * ติ๊กหลายอัน (ของกลาง select-mode) → ตอบพร้อมกันด้วยแม่แบบเดียว / ส่งร่างที่ติ๊ก (ข้อเสนอ 6 รอบแรก) · หน้ายืนยันรวมก่อนส่ง
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { EmptyState } from "@/components/state-views";
import { PlatformIcon } from "@/components/platform-icon";
import { SearchableSelect } from "@/components/searchable-select";
import { SelectModeBar, useSelectMode } from "@/components/select-mode";
import { ListDetailLayout, ldItem } from "@/components/list-detail-layout";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { useMediaQuery } from "@/lib/use-media-query";
import { quickRepliesFor } from "@/lib/chat/rules";
import {
  BULK_REPLY_MAX, canReplyOn, EMPTY_FILTER, matchReview, renderReviewReply, replyProblem, replySourceLabel, reviewPlatformInfo,
  REVIEW_PLATFORMS, STATUS_FILTERS, statusCounts, type ReviewFilter,
} from "@/lib/review-center";
import { ReplyPanel } from "./reply-panel";
import { ago, stars, type ReviewData, type ReviewRow } from "./types";

const PAGE = 60;

export function ReviewList({ data, reload, initial }: { data: ReviewData; reload: () => void; initial?: Partial<ReviewFilter> }) {
  const toast = useToast();
  const wide = useMediaQuery("(min-width: 1024px)");
  const [f, setF] = useState<ReviewFilter>({ ...EMPTY_FILTER, ...initial });
  useEffect(() => { if (initial) setF((p) => ({ ...p, ...initial })); }, [initial]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});   // ร่างที่พิมพ์ค้างต่อรีวิว (ยังไม่เก็บ)

  const counts = useMemo(() => statusCounts(data.rows.filter((r) => matchReview(r, { ...f, status: "all" }))), [data.rows, f]);
  const rows = useMemo(() => data.rows.filter((r) => matchReview(r, f)), [data.rows, f]);
  const shown = rows.slice(0, limit);
  const keys = useMemo(() => shown.map((r) => r.id), [shown]);
  const allIds = useMemo(() => rows.map((r) => r.id), [rows]);
  const sm = useSelectMode({ order: keys, selected, onChange: setSelected, enabled: data.can.reply });
  useEffect(() => { if (!openId && wide && shown[0]) setOpenId(shown[0].id); }, [wide, shown, openId]);
  const open = data.rows.find((r) => r.id === openId) ?? null;
  const brandIds = Object.keys(data.brands).filter((id) => data.rows.some((r) => r.brand_id === id));
  // ตัวเลือกรุ่น = เฉพาะรุ่นที่มีรีวิว + จำนวน (ข้อเสนอ 4 · พิมพ์ค้นได้ แทนรายการยาว 200+)
  const parentOptions = useMemo(() => {
    const m = new Map<string, { code: string; n: number }>();
    for (const r of data.rows) if (r.parent_id && r.parent_code) {
      const cur = m.get(r.parent_id);
      m.set(r.parent_id, { code: r.parent_code, n: (cur?.n ?? 0) + 1 });
    }
    const list = [...m.entries()].sort((a, b) => a[1].code.localeCompare(b[1].code))
      .map(([id, v]) => ({ value: id, label: v.code, sub: `${v.n} รีวิว` }));
    return [{ value: "", label: "ทุกรุ่น" }, ...list];
  }, [data.rows]);
  const set = (p: Partial<ReviewFilter>) => { setF((x) => ({ ...x, ...p })); setLimit(PAGE); };
  const selRows = data.rows.filter((r) => selected.has(r.id));

  // เลือกรีวิว (คลิก / ↑↓) — เลื่อนเกินที่โหลดไว้ = โหลดเพิ่มให้เอง
  const activate = useCallback((id: string | null) => {
    if (id) {
      const i = allIds.indexOf(id);
      if (i >= limit) setLimit(i + PAGE);
    }
    setOpenId(id);
  }, [allIds, limit]);
  const setDraft = useCallback((id: string, text: string | null) => {
    setDrafts((d) => {
      if (text == null) { if (!(id in d)) return d; const n = { ...d }; delete n[id]; return n; }
      return { ...d, [id]: text };
    });
  }, []);

  const toolbar = (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {STATUS_FILTERS.map((s) => (
          <button key={s.key} type="button" onClick={() => set({ status: s.key })}
            title={s.key === "stars" ? "ยังไม่ตอบ แต่ลูกค้าให้แค่ดาว ไม่มีข้อความ — ไม่นับใน ยังไม่ตอบ" : undefined}
            className={`rounded-full border px-3 py-1 text-xs ${f.status === s.key ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
            {s.label} <span className="opacity-70">{counts[s.key].toLocaleString()}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5 text-xs">
        <select value={f.platform} onChange={(e) => set({ platform: e.target.value })} className="h-8 rounded-md border border-slate-200 px-2">
          <option value="">ทุกร้าน</option>{REVIEW_PLATFORMS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
        {brandIds.length > 1 && (
          <select value={f.brand} onChange={(e) => set({ brand: e.target.value })} className="h-8 rounded-md border border-slate-200 px-2">
            <option value="">ทุกแบรนด์</option>{brandIds.map((id) => <option key={id} value={id}>{data.brands[id]}</option>)}
          </select>
        )}
        <select value={f.star} onChange={(e) => set({ star: Number(e.target.value) })} className="h-8 rounded-md border border-slate-200 px-2">
          <option value={0}>ทุกดาว</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ดาว</option>)}
        </select>
        <div className="w-44 [&_button]:h-8 [&_button]:text-xs">
          <SearchableSelect value={f.parent} options={parentOptions} onChange={(v) => set({ parent: v })} placeholder="ทุกรุ่น" />
        </div>
        <label className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2"><input type="checkbox" checked={f.images} onChange={(e) => set({ images: e.target.checked })} /> มีรูป</label>
        <input value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="ค้นข้อความ / รุ่น / เลขออเดอร์" className="h-8 min-w-[10rem] flex-1 rounded-md border border-slate-200 px-2" />
      </div>
      {sm.mode && (
        <div className="space-y-1.5">
          <SelectModeBar count={selected.size} total={rows.length} onAll={() => setSelected(new Set(rows.slice(0, BULK_REPLY_MAX).map((r) => r.id)))} onClear={() => setSelected(new Set())} />
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button type="button" onClick={() => setBulkOpen(true)} className="inline-flex h-8 items-center gap-1 rounded-md bg-slate-900 px-3 text-white hover:bg-slate-700"><Icon name="chat" /> ตอบ {selected.size} รีวิวพร้อมกัน…</button>
            {selected.size > BULK_REPLY_MAX && <span className="text-rose-600">ตอบได้ครั้งละไม่เกิน {BULK_REPLY_MAX}</span>}
          </div>
        </div>
      )}
    </div>
  );

  const list = (
    <div className="space-y-2">
      {shown.length === 0 && <EmptyState title={f.status === "open" ? "ไม่มีรีวิวค้างตอบ" : "ไม่พบรีวิว"} hint="ลองเปลี่ยนตัวกรอง หรือกด ดึงรีวิวตอนนี้" onClearFilters={() => set({ ...EMPTY_FILTER, status: "all" })} />}
      {shown.map((r) => <Card key={r.id} r={r} brand={r.brand_id ? data.brands[r.brand_id] : ""} active={r.id === openId && wide} checked={selected.has(r.id)}
        typing={!!(drafts[r.id] ?? "").trim()}
        selectable={data.can.reply && canReplyOn(r.platform) && !r.reply}
        onOpen={(e) => (sm.mode ? sm.pick(r.id, e) : activate(r.id))} onTick={(e) => { e.stopPropagation(); sm.pick(r.id, e); }} press={sm.pressProps(r.id)} />)}
      {rows.length > limit && <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="w-full rounded-md border border-slate-200 py-2 text-xs text-slate-600 hover:bg-slate-50">ดูเพิ่ม ({(rows.length - limit).toLocaleString()} รีวิว)</button>}
    </div>
  );

  return (
    <>
      <ListDetailLayout ids={allIds} activeId={open ? openId : null} onActivate={activate} storageKey="order-ops-reviews" keyboard={!bulkOpen}
        toolbar={toolbar} list={list} emptyDetail="เลือกรีวิวทางซ้ายเพื่อดู/ตอบ"
        mobileTitle={open ? <span className="text-amber-500">{stars(open.rating)}</span> : null}
        detail={open ? <ReplyPanel row={open} data={data} onChanged={reload} draft={drafts[open.id]} onDraft={(t) => setDraft(open.id, t)} /> : null} />
      <BulkReply open={bulkOpen} onClose={() => setBulkOpen(false)} rows={selRows} data={data} onDone={() => { setSelected(new Set()); reload(); }} toastErr={toast.error} />
    </>
  );
}

function Card({ r, brand, active, checked, typing, selectable, onOpen, onTick, press }: {
  r: ReviewRow; brand: string; active: boolean; checked: boolean; typing: boolean; selectable: boolean;
  onOpen: (e: React.MouseEvent) => void; onTick: (e: React.MouseEvent) => void; press: Record<string, unknown>;
}) {
  const info = reviewPlatformInfo(r.platform);
  const state = r.reply ? { t: `ตอบแล้ว · ${replySourceLabel(r.reply_source)}`, c: "bg-emerald-50 text-emerald-700" }
    : (r.draft_reply ?? "").trim() ? { t: r.draft_rule ? "ร่างจากกฎ รอส่ง" : "มีร่าง รอส่ง", c: "bg-amber-50 text-amber-800" }
    : r.hidden ? { t: "ซ่อนอยู่", c: "bg-slate-100 text-slate-500" }
    : { t: "ยังไม่ตอบ", c: "bg-rose-50 text-rose-700" };
  return (
    <div role="button" tabIndex={0} onClick={onOpen} {...press} {...ldItem(r.id)}
      className={`flex gap-2 rounded-lg border bg-white p-2.5 text-left ${active ? "border-blue-400 ring-1 ring-blue-200" : checked ? "border-blue-300 bg-blue-50/40" : "border-slate-200 hover:border-slate-300"}`}>
      {selectable && <input type="checkbox" checked={checked} onClick={onTick} onChange={() => {}} className="mt-1 shrink-0" aria-label="เลือกรีวิวนี้" />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm tracking-wider text-amber-500">{stars(r.rating)}</span>
          <span className={`rounded px-1.5 py-0.5 text-[11px] ${state.c}`}>{state.t}</span>
          {typing && !r.reply && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] text-blue-700" title="พิมพ์คำตอบค้างไว้ ยังไม่ได้เก็บร่าง">พิมพ์ค้าง</span>}
          {r.reply_error && !r.reply && <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] text-rose-700">ส่งไม่ผ่าน</span>}
          <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-slate-400"><PlatformIcon code={info?.platformCode ?? r.platform} size={12} />{brand ? `${brand} · ` : ""}{ago(r.created_at_shop)}</span>
        </div>
        <p className="mt-1 line-clamp-2 text-sm text-slate-800">{(r.comment ?? "").trim() || <span className="text-slate-400">(ให้แค่ดาว)</span>}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
          <span>{r.parent_code || "ยังไม่จับคู่รุ่น"}</span>
          {r.product && <span className="max-w-[14rem] truncate">· {r.product}</span>}
          {r.images.length > 0 && <span>· <Icon name="image" /> {r.images.length}</span>}
          {(r.ai_tags ?? []).slice(0, 2).map((t) => <span key={t} className="rounded bg-rose-50 px-1 text-rose-700">{t}</span>)}
        </div>
      </div>
    </div>
  );
}

/** ตอบหลายรีวิวพร้อมกัน (ข้อเสนอ 6) — แม่แบบเดียว หรือ "ใช้ร่างของแต่ละอัน" · ยืนยันรวมก่อนส่ง */
function BulkReply({ open, onClose, rows, data, onDone, toastErr }: {
  open: boolean; onClose: () => void; rows: ReviewRow[]; data: ReviewData; onDone: () => void; toastErr: (m: string) => void;
}) {
  const toast = useToast();
  const sendable = rows.filter((r) => !r.reply && canReplyOn(r.platform));
  const [tpl, setTpl] = useState<string>("__draft");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: number; failed: { id: string; error: string | null }[] } | null>(null);
  useEffect(() => { if (open) { setResult(null); setTpl(sendable.some((r) => (r.draft_reply ?? "").trim()) ? "__draft" : data.templates[0]?.id ?? "__draft"); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = sendable.map((r) => {
    const body = tpl === "__draft" ? (r.draft_reply ?? "") : quickRepliesFor(data.templates, r.brand_id).find((q) => q.id === tpl)?.body ?? data.templates.find((q) => q.id === tpl)?.body ?? "";
    const text = tpl === "__draft" ? body.trim() : renderReviewReply(body, { brand: r.brand_id ? data.brands[r.brand_id] : null, product: r.product, sku: r.parent_code }, reviewPlatformInfo(r.platform)?.maxReply ?? 500);
    return { r, text, problem: replyProblem(text, r.platform) };
  });
  const ready = items.filter((x) => !x.problem).slice(0, BULK_REPLY_MAX);
  const send = async () => {
    setBusy(true);
    try {
      const res = await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "reply", items: ready.map((x) => ({ id: x.r.id, text: x.text, source: "bulk" })) }) });
      const j = await res.json();
      const list = (j.results ?? []) as { id: string; ok: boolean; error: string | null }[];
      setResult({ ok: list.filter((x) => x.ok).length, failed: list.filter((x) => !x.ok) });
      if (list.some((x) => x.ok)) toast.success(`ตอบแล้ว ${list.filter((x) => x.ok).length} รีวิว`);
      setConfirm(false);
      onDone();
    } catch (e) { toastErr((e as Error).message || "ส่งไม่สำเร็จ"); setConfirm(false); } finally { setBusy(false); }
  };

  return (
    <>
      <ERPModal open={open} onClose={onClose} title={`ตอบ ${sendable.length} รีวิวพร้อมกัน`} size="lg" storageKey="review-bulk"
        footer={result ? <div className="flex justify-end"><button type="button" onClick={onClose} className="h-9 rounded-md bg-slate-900 px-4 text-sm text-white">ปิด</button></div> : (
          <div className="flex items-center justify-end gap-2">
            <span className="mr-auto text-xs text-slate-500">พร้อมส่ง {ready.length} · ข้าม {items.length - ready.length}</span>
            <button type="button" onClick={onClose} className="h-9 rounded-md border border-slate-200 px-3 text-sm">ยกเลิก</button>
            <button type="button" onClick={() => setConfirm(true)} disabled={!ready.length} className="h-9 rounded-md bg-slate-900 px-4 text-sm text-white disabled:opacity-40">ส่ง {ready.length} รีวิว…</button>
          </div>
        )}>
        {result ? (
          <div className="space-y-2 text-sm">
            <p className="text-emerald-700">ส่งสำเร็จ {result.ok} รีวิว</p>
            {result.failed.length > 0 && <div className="rounded-md bg-rose-50 p-2 text-xs text-rose-700"><p className="font-medium">ไม่ผ่าน {result.failed.length} รีวิว (ร่างยังอยู่ แก้แล้วส่งใหม่ได้)</p>{result.failed.slice(0, 10).map((x) => <p key={x.id}>· {x.error}</p>)}</div>}
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <label className="block text-xs text-slate-500">ตอบด้วย
              <select value={tpl} onChange={(e) => setTpl(e.target.value)} className="mt-1 block h-9 w-full rounded-md border border-slate-200 px-2 text-sm text-slate-800">
                <option value="__draft">ร่างของแต่ละรีวิว (ร่างจากกฎ/ที่เก็บไว้)</option>
                {data.templates.map((q) => <option key={q.id} value={q.id}>แม่แบบ: {q.label || q.body.slice(0, 30)}</option>)}
              </select>
            </label>
            <div className="max-h-[50vh] space-y-1.5 overflow-auto">
              {items.map((x) => (
                <div key={x.r.id} className={`rounded-md border p-2 text-xs ${x.problem ? "border-rose-200 bg-rose-50/40" : "border-slate-200"}`}>
                  <div className="text-slate-500"><span className="text-amber-500">{stars(x.r.rating)}</span> {(x.r.comment ?? "").slice(0, 60) || "(ให้แค่ดาว)"}</div>
                  <div className="mt-1 whitespace-pre-wrap text-slate-800">{x.text || <span className="text-slate-400">(ว่าง)</span>}</div>
                  {x.problem && <div className="mt-1 text-rose-600">ข้าม: {x.problem}</div>}
                </div>
              ))}
              {rows.length > sendable.length && <p className="text-xs text-slate-400">ไม่นับ {rows.length - sendable.length} รีวิวที่ตอบแล้ว/ร้านที่ยังตอบจากระบบไม่ได้</p>}
            </div>
          </div>
        )}
      </ERPModal>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => void send()} loading={busy} confirmText={`ยืนยันส่ง ${ready.length} รีวิว`} cancelText="กลับไปดู"
        title="ยืนยันตอบหลายรีวิวบนร้าน?" message={`ส่งคำตอบขึ้นร้านจริง ${ready.length} รีวิว · ลูกค้าเห็นทันที · Shopee ให้ตอบได้ครั้งเดียว แก้หรือลบภายหลังไม่ได้`}
        requireTyped={ready.length >= 20 ? "ยืนยัน" : undefined} />
    </>
  );
}
