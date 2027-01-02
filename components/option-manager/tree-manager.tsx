"use client";

/**
 * OptionTreeManager — ป๊อปจัดการตัวเลือก 2 ชั้น (ประเภท → หมวดย่อย) ของกลางชุดเดียวกับ OptionPicker
 *   ใช้กับ trend_type + trend_theme (หน้าเทรนด์): เพิ่ม · แก้ชื่อไทย/อังกฤษ · ไอคอนประเภท · ลากจัดลำดับ · ลบเข้าถังขยะ/กู้คืน
 *   หมวดย่อยมีช่อง "คำค้น Pinterest" ใต้ชื่อ (หลายคำ · detail.search_terms)
 *   แก้ในช่องแล้วกด Enter หรือคลิกที่อื่น = บันทึก · ทุกอย่างลง audit + กด "ย้อนกลับ" ได้จากแจ้งผล
 *   ลบแล้วรูปไม่หาย: รูปที่ไม่เหลือหมวดจะไปอยู่ "ยังไม่แยกหมวด" · กู้คืน = รูปกลับเข้าหมวดเดิม
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { askConfirm } from "@/components/modal/ask-dialog";
import { DragHandle, moveItem, useDragReorder } from "@/components/sortable-list";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { IconField } from "@/components/icon/icon-field";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { OptionItem, TrendOptionKind } from "@/lib/option-kinds";
import { postOp, reloadOptions, undoOption } from "./index";
import { SearchTermsInput } from "./search-terms-input";

const TYPE: TrendOptionKind = "trend_type", SUB: TrendOptionKind = "trend_theme";
type Run = (kind: TrendOptionKind, body: Record<string, unknown>, msg: string) => Promise<boolean>;

const fetchKind = async (kind: TrendOptionKind, qs: string): Promise<OptionItem[]> => {
  const j = await apiFetch(`/api/options?kind=${kind}&${qs}`).then((r) => r.json());
  if (j.error) throw new Error(j.error);
  return (j.items ?? []) as OptionItem[];
};

export function OptionTreeManager({ open, onClose, canEdit }: { open: boolean; onClose: () => void; canEdit: boolean }) {
  const t = useT();
  const toast = useToast();
  const [live, setLive] = useState<{ types: OptionItem[]; subs: OptionItem[] } | null>(null);
  const [trash, setTrash] = useState<{ kind: TrendOptionKind; item: OptionItem }[]>([]);
  const [tab, setTab] = useState<"active" | "trash">("active");
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [types, subs, dt, ds] = await Promise.all([fetchKind(TYPE, "usage=1"), fetchKind(SUB, "usage=1"), fetchKind(TYPE, "archived=1"), fetchKind(SUB, "archived=1")]);
      setLive({ types, subs });
      setTrash([...dt.map((item) => ({ kind: TYPE, item })), ...ds.map((item) => ({ kind: SUB, item }))]);
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { if (open) void load(); }, [open, load]);

  const refresh = useCallback(() => Promise.all([load(), reloadOptions(TYPE), reloadOptions(SUB)]), [load]);
  const run: Run = async (kind, body, msg) => {
    try {
      const j = await postOp({ kind, ...body });
      await refresh();
      if (j.audit_id) toast.undo(msg, async () => {
        try { await undoOption(String(j.audit_id), kind); await refresh(); toast.success(t("ย้อนแล้ว", "Undone")); }
        catch (e) { toast.error((e as Error).message); }
      }, { ms: 8000 });
      return true;
    } catch (e) { toast.error((e as Error).message); void load(); return false; }
  };

  return (
    <ERPModal open={open} onClose={onClose} size="lg" title={t("จัดการประเภท", "Manage types")}
      description={t("ลากเพื่อจัดลำดับ · ลบแล้วรูปไม่หาย และกู้คืนได้", "Drag to reorder. Deleting never removes images and can be undone")}>
      {err && !live ? <ErrorState hint={err} onRetry={() => void load()} /> : !live ? <LoadingState /> : (
        <div className="space-y-3">
          <Choice use="one" value={tab} onChange={setTab} options={[
            { key: "active", label: "ใช้งาน", label_en: "Active", count: live.types.length },
            { key: "trash", label: "ถังขยะ", label_en: "Trash", count: trash.length },
          ]} />
          {tab === "active" ? (
            <>
              <SortRows kind={TYPE} items={live.types} run={run} group="types" canEdit={canEdit}>
                {(type, handle) => (
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <NameRow kind={TYPE} item={type} run={run} handle={handle} canEdit={canEdit} />
                    <div className="mt-2 space-y-1.5 border-l-2 border-slate-100 pl-3 sm:ml-4">
                      <SortRows kind={SUB} items={live.subs.filter((s) => s.group_id === type.id)} run={run} group={type.id} canEdit={canEdit}>
                        {(sub, h) => <div><NameRow kind={SUB} item={sub} run={run} handle={h} canEdit={canEdit} /><TermsRow item={sub} run={run} canEdit={canEdit} /></div>}
                      </SortRows>
                      {canEdit && <AddRow label={t("เพิ่มหมวดย่อย", "Add subcategory")} onAdd={(name) => run(SUB, { op: "create", name, group_id: type.id }, t(`เพิ่มหมวด "${name}" แล้ว`, `Added "${name}"`))} />}
                    </div>
                  </div>
                )}
              </SortRows>
              {canEdit && <AddRow label={t("เพิ่มประเภท", "Add type")} onAdd={(name) => run(TYPE, { op: "create", name }, t(`เพิ่มประเภท "${name}" แล้ว`, `Added "${name}"`))} />}
            </>
          ) : trash.length === 0 ? <EmptyState icon={<Icon name="trash" />} title={t("ถังขยะว่าง", "Trash is empty")} /> : trash.map(({ kind, item }) => (
            <div key={item.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {t(item.name, item.name_en || item.name)}
                <span className="ml-2 text-xs text-slate-400">{kind === TYPE ? t("ประเภท", "Type") : t(item.group ?? "", item.group_en || item.group || "")}</span>
              </span>
              {canEdit && <button type="button" onClick={() => void run(kind, { op: "restore", id: item.id }, t(`กู้คืน "${item.name}" แล้ว`, `Restored "${item.name}"`))}
                className="h-8 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50">{t("กู้คืน", "Restore")}</button>}
            </div>
          ))}
        </div>
      )}
    </ERPModal>
  );
}

/** ลิสต์ลากจัดลำดับ — เปลี่ยนบนจอทันที แล้วบันทึกครั้งเดียวหลังหยุดลาก */
function SortRows({ kind, items, run, group, canEdit, children }: {
  kind: TrendOptionKind; items: OptionItem[]; run: Run; group: string; canEdit: boolean;
  children: (item: OptionItem, handle: React.ReactNode) => React.ReactNode;
}) {
  const t = useT();
  const [order, setOrder] = useState<string[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const list = useMemo(() => {
    if (!order) return items;
    const at = new Map(order.map((id, i) => [id, i]));
    return [...items].sort((a, b) => (at.get(a.id) ?? 999) - (at.get(b.id) ?? 999));
  }, [items, order]);
  const ids = useRef<string[]>([]);
  ids.current = list.map((x) => x.id);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const { rowProps, handleProps, rowCls } = useDragReorder((from, to) => {
    ids.current = moveItem(ids.current, from, to);
    setOrder(ids.current);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void run(kind, { op: "reorder", ids: ids.current }, t("จัดลำดับแล้ว", "Order saved")).finally(() => setOrder(null));
    }, 500);
  }, { group });
  return <div className="space-y-1.5">{list.map((it, i) => (
    <div key={it.id} {...rowProps(i)} className={`rounded-xl ${rowCls(i)}`}>{children(it, canEdit ? <DragHandle {...handleProps(i)} /> : null)}</div>
  ))}</div>;
}

const input = "h-9 min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300 disabled:bg-slate-50";

function NameRow({ kind, item, run, handle, canEdit }: { kind: TrendOptionKind; item: OptionItem; run: Run; handle: React.ReactNode; canEdit: boolean }) {
  const t = useT();
  const [name, setName] = useState(item.name);
  const [en, setEn] = useState(item.name_en ?? "");
  useEffect(() => { setName(item.name); setEn(item.name_en ?? ""); }, [item.name, item.name_en]);
  const commit = async () => {
    const n = name.trim(), e = en.trim();
    if (!n) { setName(item.name); return; }
    if (n === item.name && e === (item.name_en ?? "")) return;
    if (!(await run(kind, { op: "set_detail", id: item.id, name: n, name_en: e }, t(`แก้ชื่อเป็น "${n}" แล้ว`, `Renamed to "${e || n}"`)))) { setName(item.name); setEn(item.name_en ?? ""); }
  };
  const keys = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") e.currentTarget.blur(); };
  const count = item.usage ?? 0;
  const del = async () => {
    if (!(await askConfirm({ variant: "danger", title: t(`ลบ "${item.name}"?`, `Delete "${item.name_en || item.name}"?`), confirmText: t("ลบ", "Delete"),
      message: count ? t(`มีรูปอยู่ ${count} รูป — รูปไม่หาย รูปที่ไม่มีหมวดอื่นจะไปอยู่ "ยังไม่แยกหมวด"`, `${count} image(s) stay safe. Those without another category move to "Uncategorised"`) : t("กู้คืนได้จากถังขยะ", "You can restore it from the trash") }))) return;
    await run(kind, { op: "archive", id: item.id }, t(`ลบ "${item.name}" แล้ว`, `Deleted "${item.name_en || item.name}"`));
  };
  return (
    <div className="flex items-center gap-2">
      {handle}
      {kind === TYPE && <IconField size="sm" value={item.detail?.icon} suggestFrom={item.name_en || item.name} disabled={!canEdit} undo={false} title={t("เลือกไอคอน", "Choose icon")}
        onChange={(icon) => void run(kind, { op: "set_detail", id: item.id, icon }, t("เปลี่ยนไอคอนแล้ว", "Icon changed"))} />}
      <div className="grid min-w-0 flex-1 grid-cols-1 gap-1.5 sm:grid-cols-2">
        <input value={name} disabled={!canEdit} maxLength={80} aria-label={t("ชื่อไทย", "Thai name")} placeholder={t("ชื่อไทย", "Thai name")} onChange={(e) => setName(e.target.value)} onBlur={() => void commit()} onKeyDown={keys}
          className={`${input} ${kind === TYPE ? "font-semibold" : ""}`} />
        <input value={en} disabled={!canEdit} maxLength={80} aria-label={t("ชื่ออังกฤษ", "English name")} placeholder={t("ชื่ออังกฤษ", "English name")} onChange={(e) => setEn(e.target.value)} onBlur={() => void commit()} onKeyDown={keys} className={input} />
      </div>
      <span className="w-12 shrink-0 text-right text-xs text-slate-400">{t(`${count} รูป`, `${count} img`)}</span>
      {canEdit && <button type="button" onClick={() => void del()} aria-label={t(`ลบ ${item.name}`, `Delete ${item.name_en || item.name}`)} title={t("ลบ", "Delete")}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon name="trash" /></button>}
    </div>
  );
}

/** คำค้น Pinterest ใต้ชื่อหมวด — เพิ่ม/ลบหลายคำติดกัน = บันทึกครั้งเดียวหลังหยุด (ปิดป๊อปก่อนก็ยังบันทึก) */
function TermsRow({ item, run, canEdit }: { item: OptionItem; run: Run; canEdit: boolean }) {
  const t = useT();
  const saved = item.detail?.search_terms;
  const [terms, setTerms] = useState<string[]>(saved ?? []);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useRef<(() => void) | null>(null);
  useEffect(() => { if (!timer.current) setTerms(saved ?? []); }, [saved]);
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); flush.current?.(); } }, []);
  const change = (next: string[]) => {
    setTerms(next);
    if (timer.current) clearTimeout(timer.current);
    flush.current = () => {
      timer.current = null;
      void run(SUB, { op: "set_detail", id: item.id, search_terms: next }, t(`บันทึกคำค้นของ "${item.name}" แล้ว`, `Saved search terms for "${item.name_en || item.name}"`));
    };
    timer.current = setTimeout(() => flush.current?.(), 700);
  };
  if (!canEdit && !terms.length) return null;
  return <div className="mt-1.5 sm:pl-7"><SearchTermsInput value={terms} onChange={change} disabled={!canEdit} /></div>;
}

function AddRow({ label, onAdd }: { label: string; onAdd: (name: string) => Promise<boolean> }) {
  const t = useT();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    if (await onAdd(name.trim())) setName("");
    setBusy(false);
  };
  return (
    <div className="flex items-center gap-2">
      <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void add(); } }} placeholder={label} aria-label={label} className={`${input} flex-1 border-dashed`} />
      <button type="button" disabled={busy || !name.trim()} onClick={() => void add()} aria-label={label} className="h-9 shrink-0 rounded-lg border border-violet-200 px-3 text-sm text-violet-700 hover:bg-violet-50 disabled:opacity-40"><Icon name="add" /> {t("เพิ่ม", "Add")}</button>
    </div>
  );
}
