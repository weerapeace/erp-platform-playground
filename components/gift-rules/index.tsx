"use client";

/**
 * 🎁 หน้า "ของแถมตามยอด" — /master/gift-rules (เจ้าของเลือก 2026-12-13 แบบ A + ข้อเสนอ 1-5)
 *   แท็บ กติกา = ListDetailLayout (รายการซ้าย + ตัวแก้ขวา · มือถือ = รายการ → แตะ = ตัวแก้เต็มจอ)
 *   แท็บ รายงาน = ของแถมที่แจกไปจากบันทึกการแพ็ค · แท็บ ตั้งค่า = สต๊อก/ตัดสต๊อก/% ค่าธรรมเนียม
 *   ลบ = ลงถังขยะ (ย้อนกลับได้ในแจ้งผล + กู้จากถังขยะ) · บันทึก/เปิด-ปิด/จัดลำดับ ย้อนกลับได้ · ทุกการแก้ลงประวัติ (audit)
 *   กติกา lib/gift-rules · API /api/gift-rules · หน้าแพ็คโชว์ของแถม components/packing-station · คู่มือ docs/gift-rules.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ListDetailLayout, ldItem } from "@/components/list-detail-layout";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Choice } from "@/components/choice";
import { ToggleSwitch } from "@/components/toggle-switch";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useReportUnsaved } from "@/components/save-bar";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useT, useLang } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { emptyConditions, giftBasisLabel } from "@/lib/gift-rules";
import { RuleEditor } from "./editor";
import { GiftReport } from "./report";
import { GiftSettingsPanel } from "./settings";
import { baht, shortDay, thDay, type ApiRule, type Draft, type GiftMeta } from "./parts";

const NEW_ID = "__new__";
const toDraft = (r: ApiRule): Draft => ({
  id: r.id, name: r.name, name_en: r.name_en, is_active: r.is_active, starts_at: r.starts_at, ends_at: r.ends_at, basis: r.basis, mode: r.mode,
  tiers: r.tiers, conditions: r.conditions, quota: r.quota, out_of_stock: r.out_of_stock, substitutes: r.substitutes, sort: r.sort, note: r.note,
});
const blankDraft = (): Draft => ({
  id: null, name: "", name_en: null, is_active: false, starts_at: null, ends_at: null, basis: "shop", mode: "top",
  tiers: [{ min: 599, items: [], choose_one: false }, { min: 999, items: [], choose_one: false }], conditions: emptyConditions(),
  quota: null, out_of_stock: "lower", substitutes: [], sort: 0, note: null,
});
const post = async (body: Record<string, unknown>) => {
  const r = await apiFetch("/api/gift-rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok && !j.error, ...j } as Record<string, unknown> & { ok: boolean; error?: string };
};

export function GiftRulesView() {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const [tab, setTab] = useState<"rules" | "report" | "settings">("rules");
  const [state, setState] = useState<{ loading: boolean; error: string | null }>({ loading: true, error: null });
  const [rules, setRules] = useState<ApiRule[]>([]);
  const [meta, setMeta] = useState<GiftMeta | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [orig, setOrig] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<{ id: string | null } | null>(null);
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"all" | "on" | "off">("all");
  const [trashOpen, setTrashOpen] = useState(false);
  const dirty = !!draft && JSON.stringify(draft) !== orig;
  useReportUnsaved(dirty);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch("/api/gift-rules");
      const j = await r.json();
      if (!r.ok || j.error) { setState({ loading: false, error: j.error ?? t("โหลดไม่สำเร็จ", "Couldn't load") }); return; }
      setRules(j.rules);
      setMeta({ platforms: j.platforms, brands: j.brands, warehouses: j.warehouses, settings: j.settings, fee_hist: j.fee_hist, can_manage: j.can_manage, can_cost: j.can_cost, trash_count: j.trash_count });
      setState({ loading: false, error: null });
      return j.rules as ApiRule[];
    } catch { setState({ loading: false, error: t("เชื่อมต่อไม่ได้ ลองใหม่", "Connection failed — try again") }); }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  const open = useCallback((id: string | null, list: ApiRule[] = rules) => {
    setActiveId(id);
    if (!id) { setDraft(null); setOrig(""); return; }
    const d = id === NEW_ID ? blankDraft() : (() => { const r = list.find((x) => x.id === id); return r ? toDraft(r) : null; })();
    setDraft(d); setOrig(d && id !== NEW_ID ? JSON.stringify(d) : JSON.stringify(blankDraft()));
  }, [rules]);
  const activate = (id: string | null) => { if (id === activeId) return; if (dirty) setPending({ id }); else open(id); };

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rules.filter((r) => (show === "all" || (show === "on" ? r.is_active : !r.is_active)) && (!s || `${r.name} ${r.name_en ?? ""} ${r.tiers.flatMap((x) => x.items.map((i) => i.code)).join(" ")}`.toLowerCase().includes(s)));
  }, [rules, q, show]);
  const ids = useMemo(() => [...(activeId === NEW_ID ? [NEW_ID] : []), ...filtered.map((r) => r.id)], [filtered, activeId]);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const before = draft.id ? rules.find((r) => r.id === draft.id) : null;
      const res = await post({ action: "save", id: draft.id, rule: draft });
      if (!res.ok) { toast.error(res.error ?? t("บันทึกไม่สำเร็จ", "Couldn't save")); return; }
      const saved = res.rule as ApiRule;
      const list = (await load()) ?? rules;
      open(saved.id, list);
      if (before) toast.action(t("บันทึกแล้ว", "Saved"), t("ย้อนกลับ", "Undo"), async () => {
        const u = await post({ action: "save", id: before.id, rule: toDraft(before) });
        if (!u.ok) { toast.error(u.error ?? t("ย้อนกลับไม่สำเร็จ", "Couldn't undo")); return; }
        const l = (await load()) ?? rules; open(before.id, l); toast.success(t("ย้อนกลับแล้ว", "Reverted"));
      });
      else toast.action(t("สร้างกติกาแล้ว", "Rule created"), t("ย้อนกลับ", "Undo"), async () => {
        const u = await post({ action: "delete", id: saved.id });
        if (!u.ok) { toast.error(u.error ?? t("ย้อนกลับไม่สำเร็จ", "Couldn't undo")); return; }
        const l = (await load()) ?? rules; open(null, l);
      });
    } finally { setSaving(false); }
  };

  const toggle = async (r: ApiRule, on: boolean) => {
    if (dirty && activeId === r.id) { toast.warning(t("บันทึกหรือละทิ้งที่แก้ค้างอยู่ก่อน", "Save or discard your edits first")); return; }
    const res = await post({ action: "toggle", id: r.id, is_active: on });
    if (!res.ok) { toast.error(res.error ?? t("เปลี่ยนสถานะไม่สำเร็จ", "Couldn't change status")); return; }
    const l = (await load()) ?? rules; if (activeId === r.id) open(r.id, l);
    toast.undo(on ? t(`เปิดใช้ "${r.name}" แล้ว`, `"${r.name}" turned on`) : t(`ปิด "${r.name}" แล้ว`, `"${r.name}" turned off`), async () => {
      await post({ action: "toggle", id: r.id, is_active: !on }); const l2 = (await load()) ?? rules; if (activeId === r.id) open(r.id, l2);
    });
  };
  const move = async (r: ApiRule, dir: -1 | 1) => {
    const order = rules.map((x) => x.id);
    const i = order.indexOf(r.id), j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return;
    const next = [...order]; [next[i], next[j]] = [next[j], next[i]];
    const res = await post({ action: "reorder", ids: next });
    if (!res.ok) { toast.error(res.error ?? t("จัดลำดับไม่สำเร็จ", "Couldn't reorder")); return; }
    await load();
    toast.undo(t("ย้ายลำดับแล้ว", "Moved"), async () => { await post({ action: "reorder", ids: order }); await load(); });
  };
  const duplicate = async (r: ApiRule) => {
    const res = await post({ action: "duplicate", id: r.id });
    if (!res.ok) { toast.error(res.error ?? t("ทำสำเนาไม่สำเร็จ", "Couldn't duplicate")); return; }
    const copy = res.rule as ApiRule;
    const l = (await load()) ?? rules; open(copy.id, l);
    toast.undo(t("ทำสำเนาแล้ว (ปิดใช้ไว้ก่อน)", "Duplicated (left off)"), async () => { await post({ action: "delete", id: copy.id }); const l2 = (await load()) ?? rules; open(null, l2); });
  };
  const remove = async (r: ApiRule) => {
    const res = await post({ action: "delete", id: r.id });
    if (!res.ok) { toast.error(res.error ?? t("ลบไม่สำเร็จ", "Couldn't delete")); return; }
    const l = (await load()) ?? rules; open(null, l);
    toast.undo(t(`ย้าย "${r.name}" ไปถังขยะแล้ว`, `"${r.name}" moved to trash`), async () => { await post({ action: "restore", id: r.id }); const l2 = (await load()) ?? rules; open(r.id, l2); });
  };

  if (state.loading && !meta) return <LoadingState rows={5} />;
  if (state.error && !meta) return <ErrorState title={state.error} onRetry={() => { setState({ loading: true, error: null }); void load(); }} />;
  if (!meta) return null;
  const current = activeId && activeId !== NEW_ID ? rules.find((r) => r.id === activeId) ?? null : null;

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่อกติกา / รหัสของแถม", "Search rule / gift code")} className="h-9 min-w-[160px] flex-1 rounded-md border border-slate-300 px-2.5 text-sm" />
      <Choice use="one" value={show} onChange={(k) => setShow(k)} options={[{ key: "all", label: "ทั้งหมด", label_en: "All" }, { key: "on", label: "เปิดอยู่", label_en: "On" }, { key: "off", label: "ปิด", label_en: "Off" }]} />
      {meta.can_manage && <button type="button" onClick={() => activate(NEW_ID)} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-rose-600 px-3 text-[13px] font-semibold text-white hover:bg-rose-700"><Icon name="add" />{t("สร้างกติกา", "New rule")}</button>}
      {meta.trash_count > 0 && <button type="button" onClick={() => setTrashOpen(true)} className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-[12.5px] text-slate-500 hover:bg-slate-100" title={t("ถังขยะ", "Trash")}><Icon name="delete" />{meta.trash_count}</button>}
    </div>
  );

  const list = (
    <div className="space-y-2 p-0.5">
      {activeId === NEW_ID && (
        <div {...ldItem(NEW_ID)} className="rounded-lg border border-rose-400 bg-rose-50/50 p-2.5 ring-1 ring-rose-200">
          <div className="text-[13.5px] font-semibold text-rose-700">{draft?.name || t("กติกาใหม่ (ยังไม่บันทึก)", "New rule (unsaved)")}</div>
        </div>
      )}
      {!filtered.length && activeId !== NEW_ID && (
        <EmptyState icon={<Icon name="gift" size={28} />} title={rules.length ? t("ไม่พบกติกาที่ตรงกับที่ค้น", "No rules match") : t("ยังไม่มีกติกาของแถม", "No gift rules yet")}
          hint={rules.length ? undefined : t("สร้างกติกาแรก เช่น ยอดถึง ฿599 แถมสติกเกอร์ · ฿999 แถมพวงกุญแจ", "Create your first rule, e.g. ฿599 → sticker · ฿999 → keychain")}
          onCreate={meta.can_manage && !rules.length ? () => activate(NEW_ID) : undefined} createLabel={t("สร้างกติกา", "New rule")} />
      )}
      {filtered.map((r, idx) => {
        const active = r.id === activeId;
        const plats = r.conditions.platforms.map((c) => meta.platforms.find((p) => p.code === c)?.name ?? c);
        return (
          <div key={r.id} role="button" tabIndex={0} {...ldItem(r.id)} onClick={() => activate(r.id)} onKeyDown={(e) => { if (e.key === "Enter") activate(r.id); }}
            className={`rounded-lg border bg-white p-2.5 text-left ${active ? "border-rose-400 ring-1 ring-rose-200" : "border-slate-200 hover:border-slate-300"} ${r.is_active ? "" : "opacity-80"}`}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-semibold text-slate-800">{t(r.name, r.name_en || r.name)}</div>
                <div className="mt-0.5 text-[11.5px] text-slate-500">{giftBasisLabel(r.basis, lang)} · {r.mode === "stack" ? t("สะสมทุกขั้น", "stacked") : t("ขั้นสูงสุด", "top tier")}</div>
              </div>
              <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                <ToggleSwitch on={r.is_active} size="sm" disabled={!meta.can_manage} onChange={(v) => void toggle(r, v)} title={r.is_active ? t("เปิดอยู่", "On") : t("ปิดอยู่", "Off")} />
              </div>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {r.tiers.map((x) => <span key={x.min} className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700">{baht(x.min)}+ <span className="text-rose-400">{x.items.length > 1 && x.choose_one ? t("เลือก 1", "pick 1") : x.items.map((i) => i.code).join(", ")}</span></span>)}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400">
              {(r.starts_at || r.ends_at) && <span>{r.starts_at ? shortDay(thDay(r.starts_at), lang) : "…"} – {r.ends_at ? shortDay(thDay(r.ends_at), lang) : "…"}</span>}
              {plats.length > 0 && <span>{plats.join(", ")}</span>}
              {r.quota != null && <span>{t(`สูงสุด ${r.quota} ออเดอร์`, `max ${r.quota} orders`)}</span>}
              {meta.can_manage && filtered.length > 1 && !q && show === "all" && (
                <span className="ml-auto flex gap-0.5" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                  <button type="button" disabled={idx === 0} onClick={() => void move(r, -1)} className="rounded px-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30" title={t("ขึ้น (สำคัญกว่า)", "Up (higher priority)")} aria-label={t("ขึ้น", "Up")}>▲</button>
                  <button type="button" disabled={idx === filtered.length - 1} onClick={() => void move(r, 1)} className="rounded px-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30" title={t("ลง", "Down")} aria-label={t("ลง", "Down")}>▼</button>
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  const detail = draft ? (
    <div className="flex h-full min-h-0 flex-col">
      {current && meta.can_manage && (
        <div className="flex shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-3 py-1.5 text-[12px]">
          <span className="min-w-0 flex-1 truncate text-slate-400">{current.created_by_name ? t(`สร้างโดย ${current.created_by_name}`, `Created by ${current.created_by_name}`) : ""}</span>
          <button type="button" onClick={() => void duplicate(current)} className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-600 hover:bg-slate-100"><Icon name="documents" />{t("ทำสำเนา", "Duplicate")}</button>
          <button type="button" onClick={() => void remove(current)} className="inline-flex items-center gap-1 rounded px-2 py-1 text-rose-600 hover:bg-rose-50"><Icon name="delete" />{t("ลบ", "Delete")}</button>
        </div>
      )}
      <RuleEditor draft={draft} setDraft={setDraft} meta={meta} dirty={dirty} saving={saving} onSave={save} onDiscard={() => { if (activeId === NEW_ID) open(null); else open(activeId); }} />
    </div>
  ) : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Icon name="gift" className="text-rose-500" />{t("ของแถมตามยอด", "Free gifts by spend")}</h1>
          <p className="text-[12.5px] text-slate-500">{t("ตั้งขั้นบันได ยอดถึงเท่าไหร่แถมอะไร — หน้าแพ็คจะโชว์ของแถมทันทีที่สแกนออเดอร์ กันพนักงานลืม", "Set spend tiers and their gifts — the packing station shows them as soon as an order is scanned")}</p>
        </div>
      </div>
      <ScrollTabs activeKey={tab} onChange={(k) => { if (dirty && k !== "rules") { toast.warning(t("บันทึกหรือละทิ้งที่แก้ค้างอยู่ก่อน", "Save or discard your edits first")); return; } setTab(k as typeof tab); }}
        items={[{ key: "rules", label: t("กติกา", "Rules"), icon: "gift" }, { key: "report", label: t("รายงานของแถม", "Gift report"), icon: "chart" }, { key: "settings", label: t("ตั้งค่า", "Settings"), icon: "settings" }]} />
      {tab === "rules" && (
        <ListDetailLayout ids={ids} activeId={activeId} onActivate={activate} storageKey="gift-rules" toolbar={toolbar} list={list} detail={detail}
          mobileTitle={draft ? (draft.name || t("กติกาใหม่", "New rule")) : null}
          emptyDetail={<div className="p-6 text-center text-[13px] text-slate-400">{t("เลือกกติกาทางซ้ายเพื่อดู/แก้", "Pick a rule on the left to view/edit")}</div>} />
      )}
      {tab === "report" && <GiftReport />}
      {tab === "settings" && <GiftSettingsPanel meta={meta} onSaved={(s) => setMeta({ ...meta, settings: s })} />}

      <ConfirmDialog open={!!pending} onClose={() => setPending(null)} onConfirm={() => { const p = pending; setPending(null); if (p) open(p.id); }}
        title={t("ยังไม่ได้บันทึก", "Unsaved changes")} message={t("คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?", "You have unsaved changes. Leave without saving?")}
        confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} cancelText={t("อยู่ต่อ", "Stay")} variant="danger" />
      {trashOpen && <TrashModal onClose={() => setTrashOpen(false)} canManage={meta.can_manage} onChanged={() => void load()} />}
    </div>
  );
}

/** ถังขยะ — กู้คืน / ลบถาวร (ยืนยันพิมพ์คำ) */
function TrashModal({ onClose, canManage, onChanged }: { onClose: () => void; canManage: boolean; onChanged: () => void }) {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState<ApiRule[] | null>(null);
  const [purge, setPurge] = useState<ApiRule | null>(null);
  const load = useCallback(async () => {
    const r = await apiFetch("/api/gift-rules?trash=1");
    const j = await r.json().catch(() => ({}));
    setRows(r.ok && !j.error ? j.rules : []);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const act = async (action: "restore" | "purge", r: ApiRule) => {
    const res = await post({ action, id: r.id });
    if (!res.ok) { toast.error(res.error ?? t("ทำไม่สำเร็จ", "Failed")); return; }
    toast.success(action === "restore" ? t("กู้คืนแล้ว (ปิดใช้ไว้ — เปิดเองเมื่อพร้อม)", "Restored (left off — turn on when ready)") : t("ลบถาวรแล้ว", "Deleted permanently"));
    await load(); onChanged();
  };
  return (
    <ERPModal open onClose={onClose} title={t("ถังขยะ — กติกาของแถม", "Trash — gift rules")} size="md">
      {!rows ? <LoadingState rows={2} /> : !rows.length ? <EmptyState title={t("ถังขยะว่าง", "Trash is empty")} /> : (
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-medium text-slate-800">{t(r.name, r.name_en || r.name)}</div>
                <div className="text-[11.5px] text-slate-400">{r.tiers.map((x) => baht(x.min)).join(" · ")}</div>
              </div>
              {canManage && <button type="button" onClick={() => void act("restore", r)} className="rounded-md border border-slate-300 px-2.5 py-1 text-[12.5px] hover:bg-slate-50">{t("กู้คืน", "Restore")}</button>}
              {canManage && <button type="button" onClick={() => setPurge(r)} className="rounded-md px-2 py-1 text-[12.5px] text-rose-600 hover:bg-rose-50">{t("ลบถาวร", "Delete forever")}</button>}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={!!purge} onClose={() => setPurge(null)} onConfirm={() => { const p = purge; setPurge(null); if (p) void act("purge", p); }} variant="danger"
        title={t("ลบถาวร?", "Delete permanently?")} requireTyped={t("ลบ", "DELETE")} confirmText={t("ลบถาวร", "Delete forever")}
        message={t(`กติกา "${purge?.name ?? ""}" จะหายถาวร กู้คืนไม่ได้ (บันทึกการแพ็คเก่ายังเห็นชื่อกติกาเดิม)`, `Rule "${purge?.name ?? ""}" will be gone for good (old packing records keep its name)`)} />
    </ERPModal>
  );
}
