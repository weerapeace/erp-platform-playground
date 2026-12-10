"use client";

/**
 * TagGroupFilter — ของกลาง: ปุ่มกรองแท็ก (Product Family) แบบ popup แบ่งตามกลุ่ม + checkbox หลายอัน
 * - โหลดแท็ก (product_families) + กลุ่ม (product_family_groups) เอง
 * - value = { tagIds: string[], none: boolean }  (none = "ยังไม่มีแท็ก")
 * - ตรรกะ OR (มีอย่างน้อย 1 แท็กที่ติ๊ก) — ผู้บริโภคเป็นคน apply
 * - ➕ เพิ่มแท็กใหม่ได้ในตัว (เลือกกลุ่มเดิม หรือสร้างกลุ่มใหม่ไปพร้อมกัน) — เห็นเฉพาะคนมีสิทธิ์ products.create
 *   เขียนผ่าน API กลาง /api/master-v2/product_families · product_family_groups (มี audit ให้เอง)
 * - 2 ภาษา: ชื่อแท็ก/กลุ่มใช้ name_en เมื่อผู้ใช้เลือกภาษาอังกฤษ (ว่าง = ใช้ชื่อไทย) · ค้นหาได้ทั้งไทย/อังกฤษ
 * ใช้ซ้ำได้ทุกหน้าที่ต้องกรองตามแท็ก
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { isLegacyIconValue } from "@/lib/icon-registry";
import { useAuth, usePermission, type Permission } from "@/components/auth";
import { useT } from "@/components/i18n";

export type TagFilterValue = { tagIds: string[]; none: boolean };
type Tag = { id: string; label: string; labelEn: string; group_id: string | null; flag?: boolean };
type Grp = { id: string; name: string; nameEn: string; parent_group_id: string | null; sort_order: number; color: string | null; icon: string | null };

/** โหมดตั้งค่า default (admin) — toggle boolean flag ต่อแท็ก เป็นค่ากลางของทุกคน */
export type TagManageFlag = { field: string; onLabel: string; offLabel: string; permission: Permission };

export function TagGroupFilter({ value, onChange, label, showNone = true, manageFlag, onManaged }: {
  value: TagFilterValue; onChange: (v: TagFilterValue) => void; label?: string;
  /** แสดงปุ่ม "ยังไม่มีแท็ก" หรือไม่ (โหมดซ่อน/โชว์เฉพาะ/เลือกแท็ก ไม่ต้องใช้) */
  showNone?: boolean;
  /** เปิดโหมด ⚙ ให้ admin ตั้ง flag ต่อแท็ก (เช่น hide_in_purchasing) เป็น default ทุกคน */
  manageFlag?: TagManageFlag;
  /** เรียกหลัง admin เปลี่ยน flag → ให้ผู้บริโภครีโหลด */
  onManaged?: () => void;
}) {
  const { user } = useAuth();
  const t = useT();
  const tagName = (x: Tag) => t(x.label, x.labelEn || x.label);
  const grpName = (g: Grp) => t(g.name, g.nameEn || g.name);
  const canManage = usePermission(manageFlag?.permission ?? ("__none__" as Permission));
  const canCreate = usePermission("products.create");   // เพิ่มแท็ก/กลุ่มใหม่ได้ไหม
  const [open, setOpen] = useState(false);
  const [tags, setTags] = useState<Tag[]>([]);
  const [groups, setGroups] = useState<Grp[]>([]);
  const [q, setQ] = useState("");
  const [manage, setManage] = useState(false);   // โหมดตั้งค่า default
  const [savingId, setSavingId] = useState<string | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const flagField = manageFlag?.field;

  // ── ฟอร์ม "เพิ่มแท็กใหม่" ──
  const [adding, setAdding] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [newGroup, setNewGroup] = useState("");        // "" = ไม่มีกลุ่ม · "__new__" = สร้างกลุ่มใหม่
  const [newGrpName, setNewGrpName] = useState("");
  const [newGrpParent, setNewGrpParent] = useState("");
  const [creating, setCreating] = useState(false);
  const [addErr, setAddErr] = useState<string | null>(null);

  const loadTags = useCallback(() => {
    apiFetch(`/api/master-v2/product_families?limit=500`).then((r) => r.json())
      .then((j) => setTags(((j.data ?? []) as Record<string, unknown>[]).map((t) => ({ id: String(t.id), label: String(t.name ?? t.id), labelEn: String(t.name_en ?? "").trim(), group_id: t.group_id ? String(t.group_id) : null, flag: flagField ? t[flagField] === true : false }))))
      .catch(() => {});
  }, [flagField]);
  const loadGroups = useCallback(() => {
    apiFetch(`/api/master-v2/product_family_groups?limit=500`).then((r) => r.json())
      .then((j) => setGroups(((j.data ?? []) as Record<string, unknown>[]).map((g) => ({
        id: String(g.id), name: String(g.name ?? ""), nameEn: String(g.name_en ?? "").trim(), parent_group_id: g.parent_group_id ? String(g.parent_group_id) : null,
        sort_order: Number(g.sort_order ?? 100), color: g.color ? String(g.color) : null, icon: g.icon ? String(g.icon) : null,
      })))).catch(() => {});
  }, []);

  useEffect(() => { loadTags(); loadGroups(); }, [loadTags, loadGroups]);

  const count = value.tagIds.length + (value.none ? 1 : 0);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const byOrder = (a: Grp, b: Grp) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "th");
  const ql = q.trim().toLowerCase();
  const matchTag = (x: Tag) => !ql || x.label.toLowerCase().includes(ql) || x.labelEn.toLowerCase().includes(ql);
  const tops = useMemo(() => groups.filter((g) => !g.parent_group_id).sort(byOrder), [groups]);
  const subsOf = (id: string) => groups.filter((g) => g.parent_group_id === id).sort(byOrder);
  const tagsOf = (gid: string) => tags.filter((x) => x.group_id === gid && matchTag(x));
  const ungrouped = tags.filter((x) => (!x.group_id || !groupById.has(x.group_id)) && matchTag(x));

  const toggleTag = (id: string) => onChange({ ...value, tagIds: value.tagIds.includes(id) ? value.tagIds.filter((x) => x !== id) : [...value.tagIds, id] });
  // เลือก/ยกเลิก "ทั้งกลุ่ม" (ทุกแท็กในกลุ่ม/กลุ่มย่อยพร้อมกัน)
  const toggleGroup = (ids: string[]) => {
    const allOn = ids.length > 0 && ids.every((id) => value.tagIds.includes(id));
    const set = new Set(value.tagIds);
    ids.forEach((id) => (allOn ? set.delete(id) : set.add(id)));
    onChange({ ...value, tagIds: [...set] });
  };
  // checkbox หัวกลุ่ม (กดเลือกทั้งกลุ่ม)
  const GroupCheck = (ids: string[]) => {
    if (manage || ids.length === 0) return null;
    const on = ids.every((id) => value.tagIds.includes(id));
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); toggleGroup(ids); }} title={t("เลือกทั้งกลุ่ม", "Select whole group")}
        className={`inline-flex items-center justify-center w-4 h-4 rounded border text-[10px] shrink-0 ${on ? "bg-blue-600 border-blue-600 text-white" : "border-slate-300 text-transparent hover:border-blue-400"}`}>✓</button>
    );
  };
  const clearAll = () => onChange({ tagIds: [], none: false });

  // รายชื่อกลุ่มแบบเรียงชั้น (กลุ่มหลัก → กลุ่มย่อย) สำหรับ dropdown เลือกกลุ่ม
  const groupOptions = useMemo(() => {
    const out: { id: string; label: string }[] = [];
    for (const g of groups.filter((x) => !x.parent_group_id).sort(byOrder)) {
      out.push({ id: g.id, label: `${g.icon && isLegacyIconValue(g.icon) ? g.icon + " " : ""}${grpName(g)}` });
      for (const s of groups.filter((x) => x.parent_group_id === g.id).sort(byOrder)) {
        out.push({ id: s.id, label: `　↳ ${s.icon && isLegacyIconValue(s.icon) ? s.icon + " " : ""}${grpName(s)}` });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, t]);

  const resetAddForm = () => { setAdding(false); setNewTag(""); setNewGroup(""); setNewGrpName(""); setNewGrpParent(""); setAddErr(null); };

  // สร้างแท็กใหม่ (+ สร้างกลุ่มใหม่ไปพร้อมกันได้) ผ่าน API กลาง master-v2 → มี audit ให้เอง
  const createTag = async () => {
    const name = newTag.trim();
    if (!name) { setAddErr(t("ใส่ชื่อแท็กก่อน", "Enter a tag name first")); return; }
    if (tags.some((x) => x.label.trim().toLowerCase() === name.toLowerCase())) { setAddErr(t("มีแท็กชื่อนี้อยู่แล้ว", "A tag with this name already exists")); return; }
    setCreating(true); setAddErr(null);
    try {
      // 1) กลุ่มใหม่ (ถ้าเลือกไว้)
      let groupId: string | null = newGroup === "__new__" ? null : (newGroup || null);
      if (newGroup === "__new__") {
        const gName = newGrpName.trim();
        if (!gName) throw new Error(t("ใส่ชื่อกลุ่มใหม่ด้วย", "Enter the new group name too"));
        const res = await apiFetch(`/api/master-v2/product_family_groups`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: gName, parent_group_id: newGrpParent || undefined, actor: user?.name }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || j.error) throw new Error(j.error ?? t(`สร้างกลุ่มไม่สำเร็จ (HTTP ${res.status})`, `Could not create group (HTTP ${res.status})`));
        groupId = String((j.data as Record<string, unknown>).id);
      }

      // 2) แท็กใหม่
      const res2 = await apiFetch(`/api/master-v2/product_families`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, group_id: groupId ?? undefined, actor: user?.name }),
      });
      const j2 = await res2.json().catch(() => ({}));
      if (!res2.ok || j2.error) throw new Error(j2.error ?? t(`สร้างแท็กไม่สำเร็จ (HTTP ${res2.status})`, `Could not create tag (HTTP ${res2.status})`));
      const newId = String((j2.data as Record<string, unknown>).id);

      loadTags(); loadGroups();
      onChange({ ...value, tagIds: [...value.tagIds, newId] });   // ติ๊กแท็กที่เพิ่งสร้างให้เลย
      resetAddForm();
    } catch (e) { setAddErr(e instanceof Error ? e.message : t("สร้างไม่สำเร็จ", "Create failed")); }
    finally { setCreating(false); }
  };

  // โหมดตั้งค่า: toggle flag ต่อแท็ก (เก็บลง product_families → default ของทุกคน) ผ่าน API กลาง (audit)
  const toggleFlag = async (t: Tag) => {
    if (!flagField) return;
    const next = !t.flag;
    setSavingId(t.id);
    try {
      const res = await apiFetch(`/api/master-v2/product_families/${t.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [flagField]: next, actor: user?.name }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
      setTags((arr) => arr.map((x) => x.id === t.id ? { ...x, flag: next } : x));
      onManaged?.();
    } catch { /* เงียบ — ป้ายไม่เปลี่ยนถ้าพลาด */ }
    finally { setSavingId(null); }
  };

  const TagRow = (tg: Tag) => {
    // โหมดตั้งค่า default (admin): กดเพื่อ toggle flag ทุกคน
    if (manage && manageFlag) {
      const hidden = !!tg.flag;
      return (
        <button key={tg.id} type="button" disabled={savingId === tg.id} onClick={() => void toggleFlag(tg)}
          className={`flex items-center gap-2 w-full px-2 py-1.5 text-sm text-left rounded hover:bg-slate-50 disabled:opacity-50 ${hidden ? "bg-rose-50/60" : ""}`}>
          <span className="flex-1 truncate">{tagName(tg)}</span>
          <span className={`text-[11px] px-1.5 py-0.5 rounded border shrink-0 ${hidden ? "bg-rose-100 text-rose-700 border-rose-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"}`}>
            {savingId === tg.id ? "…" : hidden ? manageFlag.onLabel : manageFlag.offLabel}
          </span>
        </button>
      );
    }
    const on = value.tagIds.includes(tg.id);
    return (
      <button key={tg.id} type="button" onClick={() => toggleTag(tg.id)}
        className={`flex items-center gap-2 w-full px-2 py-1.5 text-sm text-left rounded hover:bg-slate-50 ${on ? "bg-blue-50/60" : ""}`}>
        <span className={`inline-flex items-center justify-center w-4 h-4 rounded border text-[10px] ${on ? "bg-blue-600 border-blue-600 text-white" : "border-slate-300 text-transparent"}`}>✓</span>
        <span className="flex-1 truncate">{tagName(tg)}</span>
      </button>
    );
  };

  return (
    <>
      <button ref={btnRef} type="button" onClick={() => setOpen(true)}
        className={`h-7 px-2.5 text-xs rounded border inline-flex items-center gap-1 ${count > 0 ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
        <Icon value="i:filter#0891b2" />{label ?? t("กรองแท็ก", "Filter tags")}{count > 0 ? ` (${count})` : ""}
      </button>
      {open && createPortal(
        // 📱 มือถือ (จอ < 640px) = แผ่นเลื่อนขึ้นจากล่าง เต็มความกว้าง (เจ้าของเลือก 2026-11-22) · จอใหญ่ = ป๊อปกลางจอเหมือนเดิม
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/30 p-4 max-sm:items-end max-sm:p-0" onClick={() => setOpen(false)}>
          <div className="bg-white rounded-xl shadow-2xl w-[440px] max-w-[94vw] max-h-[82vh] flex flex-col max-sm:w-full max-sm:max-w-full max-sm:max-h-[85dvh] max-sm:rounded-b-none max-sm:rounded-t-2xl max-sm:pb-[env(safe-area-inset-bottom)]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
              <h3 className="font-semibold text-slate-800">{manage ? <><Icon value="i:settings#64748b" className="mr-1" />{t("ตั้งค่าเริ่มต้น (ทุกคน)", "Defaults (everyone)")}</> : t("กรองตามแท็ก", "Filter by tag")}</h3>
              <div className="flex items-center gap-2">
                {manageFlag && canManage && (
                  <button type="button" onClick={() => setManage((m) => !m)}
                    title={t("ตั้งค่าเริ่มต้นของทุกคน", "Set defaults for everyone")}
                    className={`h-7 px-2 text-xs rounded border ${manage ? "bg-blue-600 text-white border-blue-600" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}><Icon value="i:settings" /></button>
                )}
                <button type="button" onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-700 text-lg">✕</button>
              </div>
            </div>
            <div className="px-3 pt-3">
              <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder={t("ค้นหาแท็ก… (ไทย/อังกฤษ)", "Search tags… (Thai/English)")} className="w-full h-9 px-3 text-sm border border-slate-200 rounded-md" />
            </div>

            {/* ➕ เพิ่มแท็กใหม่ (+ สร้างกลุ่มใหม่ได้พร้อมกัน) */}
            {!manage && canCreate && (
              <div className="px-3 pt-2">
                {!adding ? (
                  <button type="button" onClick={() => setAdding(true)}
                    className="w-full h-8 text-[13px] rounded-md border border-dashed border-slate-300 text-slate-500 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/40">
                    <Icon value="i:plus#2563eb" className="mr-1" />{t("เพิ่มแท็กใหม่", "Add new tag")}
                  </button>
                ) : (
                  <div className="border border-blue-200 bg-blue-50/40 rounded-lg p-2.5 space-y-2">
                    <input value={newTag} onChange={(e) => { setNewTag(e.target.value); setAddErr(null); }} autoFocus
                      placeholder={t("ชื่อแท็กใหม่ เช่น กระดาษฉากหลัง", "New tag name, e.g. Backdrop paper")}
                      onKeyDown={(e) => { if (e.key === "Enter") void createTag(); }}
                      className="w-full h-9 px-3 text-sm border border-slate-200 rounded-md bg-white" />

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">{t("อยู่กลุ่มไหน", "Which group")}</label>
                      <select value={newGroup} onChange={(e) => { setNewGroup(e.target.value); setAddErr(null); }}
                        className="w-full h-9 px-2 text-sm border border-slate-200 rounded-md bg-white">
                        <option value="">{t("— ไม่มีกลุ่ม —", "— No group —")}</option>
                        {groupOptions.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                        <option value="__new__">{t("+ สร้างกลุ่มใหม่…", "+ New group…")}</option>
                      </select>
                    </div>

                    {newGroup === "__new__" && (
                      <div className="space-y-2 pl-2 border-l-2 border-blue-200">
                        <input value={newGrpName} onChange={(e) => { setNewGrpName(e.target.value); setAddErr(null); }}
                          placeholder={t("ชื่อกลุ่มใหม่ เช่น อุปกรณ์ถ่ายภาพ", "New group name, e.g. Photo gear")}
                          className="w-full h-9 px-3 text-sm border border-slate-200 rounded-md bg-white" />
                        <select value={newGrpParent} onChange={(e) => setNewGrpParent(e.target.value)}
                          className="w-full h-9 px-2 text-sm border border-slate-200 rounded-md bg-white">
                          <option value="">{t("— เป็นกลุ่มหลัก —", "— Top-level group —")}</option>
                          {groupOptions.map((g) => <option key={g.id} value={g.id}>{t("อยู่ใต้", "Under")} {g.label}</option>)}
                        </select>
                      </div>
                    )}

                    {addErr && <p className="text-[12px] text-rose-600">{addErr}</p>}

                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => void createTag()} disabled={creating}
                        className="h-8 px-3 text-[13px] bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
                        {creating ? t("กำลังสร้าง…", "Creating…") : t("สร้างแท็ก", "Create tag")}
                      </button>
                      <button type="button" onClick={resetAddForm} disabled={creating}
                        className="h-8 px-3 text-[13px] text-slate-500 hover:text-slate-700">{t("ยกเลิก", "Cancel")}</button>
                    </div>
                  </div>
                )}
              </div>
            )}
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {manage && manageFlag && (
                <div className="text-[11px] text-slate-500 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  {t("กดแท็กเพื่อสลับ — มีผลกับ", "Click a tag to toggle — applies to ")}<b>{t("ทุกคน", "everyone")}</b> ({manageFlag.onLabel} {t("= ซ่อนสินค้าในแท็กนี้จากหน้าขอซื้อ", "= hide products with this tag from purchasing")})
                </div>
              )}
              {showNone && !manage && (
                <button type="button" onClick={() => onChange({ ...value, none: !value.none })}
                  className={`flex items-center gap-2 w-full px-2 py-1.5 text-sm text-left rounded border ${value.none ? "bg-amber-50 border-amber-200 text-amber-700" : "border-slate-200 hover:bg-slate-50"}`}>
                  <span className={`inline-flex items-center justify-center w-4 h-4 rounded border text-[10px] ${value.none ? "bg-amber-500 border-amber-500 text-white" : "border-slate-300 text-transparent"}`}>✓</span>
                  {t("ยังไม่มีแท็ก", "No tag yet")}
                </button>
              )}
              {tops.map((g) => {
                const direct = tagsOf(g.id);
                const subs = subsOf(g.id).map((s) => ({ s, t: tagsOf(s.id) }));
                if (direct.length === 0 && subs.every((x) => x.t.length === 0)) return null;
                const allIds = [...direct.map((x) => x.id), ...subs.flatMap((x) => x.t.map((y) => y.id))];
                return (
                  <div key={g.id} className="border border-slate-100 rounded-lg">
                    <div className="px-2 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center gap-1.5 text-sm font-medium text-slate-700">
                      {GroupCheck(allIds)}
                      {g.color && <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: g.color }} />}{g.icon && <span className="inline-flex"><Icon value={g.icon} /></span>}{grpName(g)}
                      {!manage && <span className="ml-auto text-[10px] text-slate-400 font-normal">{t("เลือกทั้งกลุ่ม", "Select group")}</span>}
                    </div>
                    <div className="p-1">
                      {direct.map(TagRow)}
                      {subs.filter((x) => x.t.length > 0).map(({ s, t: st }) => (
                        <div key={s.id} className="mt-1">
                          <div className="px-2 py-0.5 text-xs font-medium text-slate-500 flex items-center gap-1.5">
                            {GroupCheck(st.map((x) => x.id))}↳ {s.icon && <Icon value={s.icon} className="mr-1" />}{grpName(s)}
                          </div>
                          {st.map(TagRow)}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
              {ungrouped.length > 0 && (
                <div className="border border-slate-100 rounded-lg">
                  <div className="px-2 py-1.5 bg-slate-50 border-b border-slate-100 text-sm font-medium text-slate-500">{t("ไม่มีกลุ่ม", "No group")}</div>
                  <div className="p-1">{ungrouped.map(TagRow)}</div>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between px-3 py-3 border-t border-slate-100">
              {manage
                ? <span className="text-xs text-slate-400">{t("บันทึกอัตโนมัติเมื่อกด", "Saved automatically on click")}</span>
                : <button type="button" onClick={clearAll} className="h-9 px-3 text-sm text-slate-500 hover:text-red-500">{t("ล้างตัวกรอง", "Clear filters")}</button>}
              <button type="button" onClick={() => setOpen(false)} className="h-9 px-4 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700">{t("เสร็จ", "Done")}{!manage && count > 0 ? ` (${count})` : ""}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
