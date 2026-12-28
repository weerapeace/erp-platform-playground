// ============================================================
// 🗂 รายการตั้งค่าที่ทั้งทีมใช้ร่วม — กติกา เพิ่ม/แก้/ลบแบบเก็บไว้/กู้คืน/เรียง (pure ไม่แตะฐานข้อมูล)
//   ใช้ที่: lib/ui-config-list-server (บันทึกจริง + audit) · lib/content-trial (โหมดทดลอง จำลองในเครื่อง)
// ============================================================
export type UiListItem = { id: string; name: string; sort_order: number; deleted_at?: string | null; updated_at?: string | null; updated_by?: string | null };

export type UiListRules<T extends UiListItem> = {
  /** คำเรียกในข้อความ error เช่น "ชุด" / "ประเภทงาน" */
  noun: string;
  clean: (raw: unknown) => T | null;
  newId: (input: Record<string, unknown>) => string;
  /** ตรวจเพิ่ม (คืนข้อความ error หรือ null) */
  validate?: (item: T) => string | null;
  /** กลุ่มที่ชื่อห้ามซ้ำกันภายใน (ไม่ระบุ = ห้ามซ้ำทั้งรายการ) */
  scope?: (item: T) => string;
};
export type UiListChange<T> = { ok: true; next: T[]; old: T | null; target: T | null; action: "save" | "remove" | "restore" | "reorder" } | { ok: false; status: number; error: string };

export function applyUiListAction<T extends UiListItem>(before: T[], body: Record<string, unknown>, itemField: string, rules: UiListRules<T>, now: string, by: string | null): UiListChange<T> {
  const fail = (error: string, status = 400): UiListChange<T> => ({ ok: false, status, error });
  const scope = (p: T) => rules.scope?.(p) ?? "";
  const clash = (x: T) => before.some((p) => p.id !== x.id && !p.deleted_at && scope(p) === scope(x) && p.name.trim().toLowerCase() === x.name.trim().toLowerCase());
  const action = String(body.action ?? "");
  if (action === "save") {
    const input = (body[itemField] && typeof body[itemField] === "object" ? body[itemField] : {}) as Record<string, unknown>;
    const id = String(input.id ?? "").trim() || rules.newId(input);
    const old = before.find((p) => p.id === id) ?? null;
    const clean = rules.clean({ ...input, id, sort_order: old?.sort_order ?? (before.length ? Math.max(...before.map((p) => p.sort_order)) + 1 : 0), deleted_at: old?.deleted_at ?? null });
    if (!clean) return fail(`ใส่ชื่อ${rules.noun}ก่อน`);
    const vErr = rules.validate?.(clean);
    if (vErr) return fail(vErr);
    if (clash(clean)) return fail(`มี${rules.noun}ชื่อ "${clean.name}" แล้ว`);
    const target = { ...clean, updated_at: now, updated_by: by };
    return { ok: true, action, old, target, next: old ? before.map((p) => (p.id === id ? target : p)) : [...before, target] };
  }
  if (action === "remove" || action === "restore") {
    const old = before.find((p) => p.id === body.id) ?? null;
    if (!old) return fail(`ไม่พบ${rules.noun}นี้`, 404);
    const target = { ...old, deleted_at: action === "remove" ? now : null, updated_at: now, updated_by: by };
    return { ok: true, action, old, target, next: before.map((p) => (p.id === old.id ? target : p)) };
  }
  if (action === "reorder") {
    const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
    if (!ids.length) return fail("ต้องส่งลำดับมา");
    const rank = new Map(ids.map((id, i) => [id, i]));
    const next = before.map((p) => ({ ...p, sort_order: rank.has(p.id) ? rank.get(p.id)! : ids.length + p.sort_order })).sort((a, b) => a.sort_order - b.sort_order).map((p, i) => ({ ...p, sort_order: i }));
    return { ok: true, action, old: null, target: null, next };
  }
  return fail("action ต้องเป็น save / remove / restore / reorder");
}
