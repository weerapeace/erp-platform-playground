"use client";

/**
 * แท็บ "ชุดพร้อมเบิก" ในหน้าจ่ายงานเหมา — เจ้าของเลือก 2026-12-13 (แบบ A + ข้อเสนอ 1 แบ่งชุดอัตโนมัติ · 4 ป้าย QR ตัวใหญ่)
 *   สร้าง: เลือกใบสั่งผลิต → ติ๊กงาน (จากสูตรผลิต / งานอื่น) → จำนวนรวม + ชิ้นต่อชุด → แบ่งเป็นหลายชุด (PWB-0001…) → พิมพ์ป้าย QR แปะกองงาน
 *   พนักงานสแกนป้ายที่จุดจ่ายงาน (/station) แล้วแตะบัตร = เบิกเลย → แถวรอหัวหน้ายืนยัน (แท็บ "รอยืนยัน") · หัวหน้าปัดตก = ชุดกลับมารอเบิกเอง
 *   แก้จำนวน/หมายเหตุ ได้เฉพาะชุดที่ยังรอเบิก · ลบ = ถังขยะ (ย้อนกลับได้) · ติ๊กหลายชุด = ของกลาง select-mode
 * API: /api/mo/piecework/bundles · ตรรกะ: lib/piecework-bundle · พิมพ์: lib/piecework-labels (หน้าพิมพ์ป้ายกลาง)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Choice } from "@/components/choice";
import { MoMultiPickerModal } from "@/components/mo-picker";
import { QtyStepper } from "@/components/qty-stepper";
import { SaveButton } from "@/components/save-button";
import { ScanInput } from "@/components/scan-input";
import { ToneChip } from "@/components/tone-chip";
import { HoverImage } from "@/components/hover-image";
import { SelectModeBar, useSelectMode } from "@/components/select-mode";
import { apiFetch } from "@/lib/api";
import { parseScanned } from "@/lib/scan-code";
import { openPieceworkLabels } from "@/lib/piecework-labels";
import { pwJobKey } from "@/lib/piecework-dispatch";
import { pwBundleJobsLabel, pwSplitBundles, PW_BUNDLE_MAX_COUNT, PW_BUNDLE_STATE_LABEL, type PwBundle, type PwBundleJob, type PwBundleState } from "@/lib/piecework-bundle";
import type { PwJob, PwMoInfo } from "@/app/api/mo/piecework/batch/route";

type Filter = PwBundleState | "all" | "trash";
const PER_KEY = "erp-pwb-per";
const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH", { maximumFractionDigits: 2 });
const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm disabled:opacity-50";

export function PwBundles({ canEdit, jobs }: { canEdit: boolean; jobs: PwJob[] }) {
  const t = useT();
  const toast = useToast();
  // ── รายการชุด
  const [filter, setFilter] = useState<Filter>("open");
  const [list, setList] = useState<PwBundle[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<{ id: string; qty: number; note: string } | null>(null);
  const load = useCallback(() => {
    setErr(null);
    apiFetch(`/api/mo/piecework/bundles${filter === "trash" ? "?trash=1" : ""}`).then((r) => r.json())
      .then((j) => { if (j.error) setErr(j.error); setList(Array.isArray(j.data) ? j.data : []); })
      .catch(() => { setErr(t("โหลดชุดงานไม่สำเร็จ", "Couldn't load bundles")); setList([]); });
  }, [filter, t]);
  useEffect(() => { setList(null); setSel(new Set()); load(); }, [load]);

  // ── สร้างชุดใหม่
  const [pickOpen, setPickOpen] = useState(false);
  const [mo, setMo] = useState<PwMoInfo | null>(null);
  const [moLoading, setMoLoading] = useState(false);
  const [bomKeys, setBomKeys] = useState<string[]>([]);
  const [otherIds, setOtherIds] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [per, setPer] = useState<number>(() => { try { return Number(localStorage.getItem(PER_KEY)) || 50; } catch { return 50; } });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const openMo = useCallback(async (moNo: string) => {
    setMoLoading(true);
    try {
      const j = await apiFetch(`/api/mo/piecework/batch?mo_nos=${encodeURIComponent(moNo)}`).then((r) => r.json());
      const info = (Array.isArray(j.data) ? j.data : [])[0] as PwMoInfo | undefined;
      if (!info) { toast.error(t("ไม่พบใบสั่งผลิตนี้", "Production order not found")); return; }
      setMo(info); setTotal(info.qty); setOtherIds([]); setNote("");
      const keys = info.tmpl.map((x) => pwJobKey(x.job_id, x.job_name));
      setBomKeys(keys.length === 1 ? keys : []);
    } catch { toast.error(t("โหลดใบสั่งผลิตไม่สำเร็จ", "Couldn't load the order")); }
    finally { setMoLoading(false); }
  }, [toast, t]);
  const onScanMo = (raw: string) => {
    const p = parseScanned(raw);
    const code = p.kind === "mo" && !p.byId ? p.code.toUpperCase() : /^MO-/i.test(raw.trim()) ? raw.trim().toUpperCase() : null;
    if (!code) { toast.error(t("รหัสนี้ไม่ใช่ใบสั่งผลิต", "That code isn't a production order")); return; }
    void openMo(code);
  };
  const jobName = (j: { name: string; name_en?: string | null }) => t(j.name, j.name_en || j.name);
  const bomOptions = useMemo(() => (mo?.tmpl ?? []).map((x) => {
    const j = x.job_id ? jobs.find((jj) => jj.id === x.job_id) : undefined;
    return { key: pwJobKey(x.job_id, x.job_name), label: x.job_name, label_en: j?.name_en ?? null, icon: j?.icon ?? null };
  }), [mo, jobs]);
  const otherOptions = useMemo(() => {
    const inBom = new Set((mo?.tmpl ?? []).map((x) => x.job_id).filter(Boolean));
    return jobs.filter((j) => !inBom.has(j.id)).map((j) => ({ key: j.id, label: j.name, label_en: j.name_en ?? null, icon: j.icon ?? null }));
  }, [mo, jobs]);
  const pickedJobs: PwBundleJob[] = useMemo(() => [
    ...(mo?.tmpl ?? []).filter((x) => bomKeys.includes(pwJobKey(x.job_id, x.job_name))).map((x) => ({ job_id: x.job_id, job_name: x.job_name })),
    ...jobs.filter((j) => otherIds.includes(j.id)).map((j) => ({ job_id: j.id, job_name: j.name })),
  ], [mo, bomKeys, otherIds, jobs]);
  const parts = pwSplitBundles(total, per);
  const moBundles = useMemo(() => (mo && list ? list.filter((b) => b.mo_no === mo.mo_no) : []), [mo, list]);

  const labelOf = (b: PwBundle) => ({ code: b.code, name: t(`${fmt(b.qty)} ชิ้น · ชุด ${b.seq}/${b.total}`, `${fmt(b.qty)} pcs · ${b.seq}/${b.total}`),
    sub: [b.product_name || b.product_sku, pwBundleJobsLabel(b.jobs), b.mo_no].filter(Boolean).join(" · "), image: b.image_url, icon: "i:package" });
  const print = (bs: PwBundle[]) => { if (!openPieceworkLabels(bs.map(labelOf), { qr: true })) toast.error(t("ยังไม่มีชุดให้พิมพ์", "Nothing to print")); };

  const create = async (andPrint: boolean) => {
    if (!mo) return;
    if (!pickedJobs.length) { toast.error(t("ติ๊กงานก่อน", "Pick a job first")); return; }
    if (!parts.length) { toast.error(total > 0 ? t(`แบ่งได้สูงสุด ${PW_BUNDLE_MAX_COUNT} ชุดต่อครั้ง`, `Max ${PW_BUNDLE_MAX_COUNT} bundles at a time`) : t("ใส่จำนวนชิ้นก่อน", "Enter a quantity")); return; }
    setBusy(true);
    try {
      const j = await apiFetch("/api/mo/piecework/bundles", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", mo_no: mo.mo_no, jobs: pickedJobs, total_qty: total, per_bundle: per, note }) }).then((r) => r.json());
      if (j.error) { toast.error(j.error); return; }
      const made = (j.data ?? []) as PwBundle[];
      try { localStorage.setItem(PER_KEY, String(per)); } catch { /* ignore */ }
      toast.undo(t(`สร้าง ${made.length} ชุดแล้ว (${made[0]?.code ?? ""}…)`, `Created ${made.length} bundles`), async () => {
        await apiFetch("/api/mo/piecework/bundles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", ids: made.map((b) => b.id) }) });
        load();
      });
      if (andPrint) print(made);
      setBomKeys(bomOptions.length === 1 ? bomKeys : []); setOtherIds([]); setNote("");
      if (filter !== "open" && filter !== "all") setFilter("open"); else load();
    } catch { toast.error(t("สร้างชุดงานไม่สำเร็จ", "Couldn't create bundles")); }
    finally { setBusy(false); }
  };

  const post = async (body: Record<string, unknown>) => apiFetch("/api/mo/piecework/bundles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
  const trash = async (ids: string[], restore = false) => {
    const j = await post({ action: restore ? "restore" : "delete", ids });
    if (j.error) { toast.error(j.error); return; }
    const ok = (j.data?.ok ?? []) as string[];
    setSel(new Set()); load();
    if (!ok.length) return;
    const skip = (j.data?.skip ?? []) as string[];
    const msg = restore ? t(`กู้คืน ${ok.length} ชุดแล้ว`, `Restored ${ok.length}`) : t(`ย้าย ${ok.length} ชุดลงถังขยะ${skip.length ? ` · ข้าม ${skip.length} ชุดที่มีคนเบิกแล้ว` : ""}`, `Moved ${ok.length} to trash${skip.length ? ` · skipped ${skip.length} claimed` : ""}`);
    toast.undo(msg, async () => { await post({ action: restore ? "delete" : "restore", ids: ok }); load(); });
  };
  const saveEdit = async () => {
    if (!edit) return;
    const j = await post({ action: "update", id: edit.id, qty: edit.qty, note: edit.note });
    if (j.error) { toast.error(j.error); return; }
    const before = j.before as { qty: number; note: string | null } | undefined;
    setEdit(null); load();
    toast.undo(t("บันทึกแล้ว", "Saved"), async () => { if (before) { await post({ action: "update", id: edit.id, qty: before.qty, note: before.note ?? "" }); load(); } });
  };

  // ── ตัวกรอง + จัดกลุ่ม (ชุดที่สร้างพร้อมกัน = กลุ่มเดียว)
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (list ?? []).filter((b) => (filter === "all" || filter === "trash" || b.state === filter)
      && (!s || [b.code, b.mo_no, b.product_name, b.product_sku, pwBundleJobsLabel(b.jobs), b.claimed_name].some((v) => String(v ?? "").toLowerCase().includes(s))));
  }, [list, filter, q]);
  const groups = useMemo(() => {
    const m = new Map<string, PwBundle[]>();
    for (const b of shown) { if (!m.has(b.group_id)) m.set(b.group_id, []); m.get(b.group_id)!.push(b); }
    return [...m.values()].map((bs) => bs.sort((a, b) => a.seq - b.seq));
  }, [shown]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const b of list ?? []) c[b.state] = (c[b.state] ?? 0) + 1;
    return c;
  }, [list]);
  const order = useMemo(() => shown.map((b) => b.id), [shown]);
  const sm = useSelectMode({ order, selected: sel, onChange: setSel });
  const picked = shown.filter((b) => sel.has(b.id));

  const filterOptions: { key: Filter; label: string; label_en: string }[] = [
    { key: "open", label: `${PW_BUNDLE_STATE_LABEL.open.th}${filter !== "trash" && counts.open ? ` ${counts.open}` : ""}`, label_en: `${PW_BUNDLE_STATE_LABEL.open.en}${filter !== "trash" && counts.open ? ` ${counts.open}` : ""}` },
    { key: "awaiting", label: PW_BUNDLE_STATE_LABEL.awaiting.th, label_en: PW_BUNDLE_STATE_LABEL.awaiting.en },
    { key: "working", label: PW_BUNDLE_STATE_LABEL.working.th, label_en: PW_BUNDLE_STATE_LABEL.working.en },
    { key: "done", label: PW_BUNDLE_STATE_LABEL.done.th, label_en: PW_BUNDLE_STATE_LABEL.done.en },
    { key: "all", label: "ทั้งหมด", label_en: "All" },
    { key: "trash", label: "ถังขยะ", label_en: "Trash" },
  ];

  return (
    <div className="space-y-3">
      {/* ── สร้างชุดใหม่ */}
      {canEdit && (
        <section className="rounded-2xl border border-violet-200 bg-violet-50/40 p-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-800"><Icon value="i:qrcode" /> {t("ทำชุดงานพร้อมเบิก", "Make ready-to-claim bundles")}</h3>
            <span className="text-xs text-slate-500">{t("พิมพ์ป้าย QR แปะกองงาน → พนักงานสแกนป้าย แล้วแตะบัตร = เบิกเลย (รอหัวหน้ายืนยัน)", "Print QR labels for each pile → staff scan + tap card to claim (leader confirms)")}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-[14rem] flex-1"><ScanInput compact scanGun onScan={onScanMo} placeholder={t("ยิง/พิมพ์เลขใบสั่งผลิต", "Scan or type an order no.")} /></div>
            <button type="button" onClick={() => setPickOpen(true)} className={`${btn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}><Icon value="i:search" /> {t("เลือกใบสั่งผลิต", "Pick order")}</button>
          </div>
          {moLoading && <div className="text-sm text-slate-500">{t("กำลังโหลด…", "Loading…")}</div>}
          {mo && !moLoading && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center gap-3">
                {mo.image_url ? <HoverImage url={mo.image_url} size={48} rounded="rounded-lg" /> : <div className="grid h-12 w-12 place-items-center rounded-lg bg-slate-100"><Icon value="i:package" /></div>}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-800">{mo.product_name || mo.product_sku || mo.mo_no}</div>
                  <div className="text-xs text-slate-500">{mo.mo_no} · {t(`สั่ง ${fmt(mo.qty)} ชิ้น`, `${fmt(mo.qty)} pcs ordered`)}{moBundles.length ? t(` · มีชุดแล้ว ${moBundles.length} ชุด`, ` · ${moBundles.length} bundles already`) : ""}</div>
                </div>
                <button type="button" onClick={() => setMo(null)} className="text-slate-400 hover:text-slate-600" title={t("ล้าง", "Clear")}><Icon value="i:x" /></button>
              </div>
              {bomOptions.length > 0
                ? <Choice use="few" collapseAt={false} label={t("งานในสูตรผลิต", "Jobs in the recipe")} note={t("ติ๊กได้หลายงาน = เบิกทีเดียวได้ทุกงาน", "Pick several = one claim covers all")} options={bomOptions} values={bomKeys} onChange={setBomKeys} />
                : <div className="text-xs text-amber-700">{t("สูตรผลิตนี้ยังไม่มีงานเหมา — เลือกจากงานอื่นด้านล่าง", "This recipe has no piecework jobs — pick from other jobs below")}</div>}
              <Choice use="many" label={t("งานอื่น (ไม่อยู่ในสูตร)", "Other jobs")} note={t("ไม่มีราคาในสูตร = ไปรอใส่ราคา", "No recipe rate = goes to 'awaiting rate'")} options={otherOptions} values={otherIds} onChange={setOtherIds} placeholder={t("ค้นงาน…", "Search jobs…")} />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[auto_auto_1fr] sm:items-end">
                <label className="block text-xs text-slate-600">{t("จำนวนรวม (ชิ้น)", "Total pieces")}<QtyStepper value={total} onChange={setTotal} min={0} className="mt-1" ariaLabel={t("จำนวนรวม", "Total")} /></label>
                <label className="block text-xs text-slate-600">{t("ชิ้นต่อชุด", "Pieces per bundle")}<QtyStepper value={per} onChange={setPer} min={0} className="mt-1" ariaLabel={t("ชิ้นต่อชุด", "Per bundle")} /></label>
                <div className="text-sm">
                  {parts.length
                    ? <span className="text-slate-700">= <b>{t(`${parts.length} ชุด`, `${parts.length} bundles`)}</b> <span className="text-slate-500">({parts.slice(0, 8).map(fmt).join(" · ")}{parts.length > 8 ? " …" : ""})</span></span>
                    : <span className="text-rose-600">{total > 0 ? t(`แบ่งได้สูงสุด ${PW_BUNDLE_MAX_COUNT} ชุด — เพิ่มชิ้นต่อชุด`, `Max ${PW_BUNDLE_MAX_COUNT} bundles — raise pieces per bundle`) : t("ใส่จำนวนชิ้น", "Enter a quantity")}</span>}
                  {mo.qty > 0 && total > mo.qty && <div className="text-xs text-amber-700">{t("มากกว่าจำนวนที่สั่ง", "More than the ordered quantity")}</div>}
                </div>
              </div>
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t("หมายเหตุบนชุด (ไม่บังคับ)", "Note (optional)")} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" disabled={busy} onClick={() => void create(false)} className={`${btn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>{t("สร้างอย่างเดียว", "Create only")}</button>
                <SaveButton onSave={() => create(true)} saving={busy} label={t("สร้าง + พิมพ์ป้าย QR", "Create + print QR labels")} />
              </div>
            </div>
          )}
        </section>
      )}

      {/* ── รายการชุด */}
      <div className="flex flex-wrap items-center gap-2">
        <Choice use="one" options={filterOptions} value={filter} onChange={(k) => setFilter(k)} collapseAt={false} collapseAtMobile={false} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้น รหัสชุด / ใบสั่งผลิต / สินค้า / คนเบิก", "Search bundle / order / product / claimer")} className="h-9 min-w-[12rem] flex-1 rounded-lg border border-slate-200 px-3 text-sm" />
      </div>
      {sm.mode && (
        <div className="space-y-2">
          <SelectModeBar count={sel.size} total={shown.length} onAll={() => setSel(new Set(order))} onClear={() => setSel(new Set())} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => print(picked)} className={`${btn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}><Icon value="i:printer" /> {t(`พิมพ์ป้าย ${picked.length} ชุด`, `Print ${picked.length} labels`)}</button>
            {canEdit && filter !== "trash" && <button type="button" onClick={() => void trash(picked.map((b) => b.id))} className={`${btn} border-rose-200 bg-white text-rose-600 hover:bg-rose-50`}><Icon value="i:trash" /> {t("ย้ายลงถังขยะ", "Move to trash")}</button>}
            {canEdit && filter === "trash" && <button type="button" onClick={() => void trash(picked.map((b) => b.id), true)} className={`${btn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}><Icon value="i:arrow-back-up" /> {t("กู้คืน", "Restore")}</button>}
          </div>
        </div>
      )}
      {err && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{err} <button type="button" onClick={load} className="ml-2 underline">{t("ลองใหม่", "Retry")}</button></div>}
      {list === null && <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />)}</div>}
      {list !== null && !groups.length && !err && (
        <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
          {filter === "trash" ? t("ถังขยะว่าง", "Trash is empty") : filter === "open" ? t("ยังไม่มีชุดรอเบิก — เลือกใบสั่งผลิตด้านบนเพื่อทำชุดใหม่", "No bundles waiting — pick an order above to make some") : t("ไม่มีชุดในหมวดนี้", "No bundles here")}
        </div>
      )}
      <div className="space-y-2">
        {groups.map((bs) => {
          const h = bs[0];
          return (
            <div key={h.group_id} className="rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2">
                {h.image_url ? <HoverImage url={h.image_url} size={36} rounded="rounded-md" /> : <div className="grid h-9 w-9 place-items-center rounded-md bg-slate-100"><Icon value="i:package" /></div>}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-800">{h.product_name || h.product_sku || h.mo_no} <span className="text-slate-400">· {h.mo_no}</span></div>
                  <div className="truncate text-xs text-slate-500">{pwBundleJobsLabel(h.jobs)}{h.note ? ` · ${h.note}` : ""}</div>
                </div>
                <button type="button" onClick={() => print(bs)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50"><Icon value="i:printer" /> {t(`พิมพ์ ${bs.length} ป้าย`, `Print ${bs.length}`)}</button>
              </div>
              <ul className="divide-y divide-slate-100">
                {bs.map((b) => {
                  const st = PW_BUNDLE_STATE_LABEL[b.state];
                  const editing = edit?.id === b.id;
                  return (
                    <li key={b.id} {...sm.pressProps(b.id)} onClick={(e) => { if (sm.mode) sm.pick(b.id, e); }}
                      className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-sm ${sel.has(b.id) ? "bg-blue-50" : ""}`}>
                      <input type="checkbox" checked={sel.has(b.id)} onChange={() => {}} onClick={(e) => { e.stopPropagation(); sm.pick(b.id, e); }} aria-label={b.code} className="h-4 w-4" />
                      <span className="font-mono text-xs font-semibold text-slate-700">{b.code}</span>
                      <span className="text-xs text-slate-500">{t(`ชุด ${b.seq}/${b.total}`, `${b.seq}/${b.total}`)}</span>
                      {editing ? (
                        <span className="flex flex-1 flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          <QtyStepper value={edit.qty} onChange={(v) => setEdit({ ...edit, qty: v })} min={0} ariaLabel={t("จำนวนชิ้น", "Pieces")} />
                          <input value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} maxLength={200} placeholder={t("หมายเหตุ", "Note")} className="h-8 min-w-[8rem] flex-1 rounded-md border border-slate-200 px-2 text-sm" />
                          <SaveButton size="sm" onSave={saveEdit} disabled={!(edit.qty > 0)} />
                          <button type="button" onClick={() => setEdit(null)} className="h-8 rounded-md border border-slate-200 px-2.5 text-xs text-slate-600">{t("ยกเลิก", "Cancel")}</button>
                        </span>
                      ) : (
                        <>
                          <span className="font-semibold tabular-nums text-slate-800">{t(`${fmt(b.qty)} ชิ้น`, `${fmt(b.qty)} pcs`)}</span>
                          <ToneChip tone={b.deleted_at ? "neutral" : st.tone}>{b.deleted_at ? t("ในถังขยะ", "In trash") : t(st.th, st.en)}</ToneChip>
                          {b.claimed_name && <span className="min-w-0 truncate text-xs text-slate-500"><Icon value="i:user" /> {b.claimed_name}{b.claimed_leader_name ? t(` (หัวหน้า ${b.claimed_leader_name} เบิกแทน)`, ` (by leader ${b.claimed_leader_name})`) : ""}{b.claimed_at ? ` · ${new Date(b.claimed_at).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}</span>}
                          <span className="ml-auto flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <button type="button" onClick={() => print([b])} title={t("พิมพ์ป้าย", "Print label")} className="grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><Icon value="i:printer" /></button>
                            {canEdit && !b.deleted_at && b.state === "open" && <button type="button" onClick={() => setEdit({ id: b.id, qty: b.qty, note: b.note ?? "" })} title={t("แก้จำนวน/หมายเหตุ", "Edit")} className="grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><Icon value="i:pencil" /></button>}
                            {canEdit && !b.deleted_at && b.state === "open" && <button type="button" onClick={() => void trash([b.id])} title={t("ย้ายลงถังขยะ", "Move to trash")} className="grid h-8 w-8 place-items-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon value="i:trash" /></button>}
                            {canEdit && b.deleted_at && <button type="button" onClick={() => void trash([b.id], true)} title={t("กู้คืน", "Restore")} className="grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><Icon value="i:arrow-back-up" /></button>}
                          </span>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      <MoMultiPickerModal open={pickOpen} onClose={() => setPickOpen(false)} single scope="open" title={t("เลือกใบสั่งผลิต", "Pick a production order")}
        onConfirm={(rows) => { setPickOpen(false); if (rows[0]) void openMo(rows[0].mo_no); }} />
    </div>
  );
}
