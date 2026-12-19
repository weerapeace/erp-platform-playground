"use client";

/**
 * แม่แบบพิมพ์ฉลาก — เก็บในระบบ ใช้ร่วมทุกเครื่อง ทั้งทีม (API /api/barcode-templates · กติกา lib/barcode-templates)
 *   const tp = useLabelTemplates();
 *   tp.templates · tp.defaultTpl · await tp.save(name, opts) · await tp.rename(a, b) · await tp.remove(name) (คืนฟังก์ชันย้อนกลับ) · tp.setDefault(name)
 * - เปิดครั้งแรก: แม่แบบที่เคยจำไว้ในเครื่องนี้ (ก่อน 2026-12-19) ย้ายขึ้นระบบให้เอง (เฉพาะชื่อที่ทีมยังไม่มี)
 * - จำสำเนาไว้ในเครื่องด้วย (localStorage เดิม) → ปุ่มพิมพ์ในหน้าอื่นใช้แม่แบบ ⭐ ได้ทันทีตอนกด (ไม่ต้องรอโหลด)
 * - ยังไม่ล็อกอิน / ระบบล่ม → ใช้ที่จำในเครื่องแบบเดิม (ไม่พัง)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { LAYOUT_TEMPLATES_KEY, DEFAULT_TEMPLATE_KEY, type PrintOpts, type SavedTemplate } from "./labels";

type Row = { name: string; opts: PrintOpts };
const readLocal = (): SavedTemplate[] => { try { return JSON.parse(localStorage.getItem(LAYOUT_TEMPLATES_KEY) ?? "[]") as SavedTemplate[]; } catch { return []; } };
const readLocalDefault = () => { try { return localStorage.getItem(DEFAULT_TEMPLATE_KEY); } catch { return null; } };
const cache = (list: SavedTemplate[], def: string | null) => {
  try {
    localStorage.setItem(LAYOUT_TEMPLATES_KEY, JSON.stringify(list));
    if (def) localStorage.setItem(DEFAULT_TEMPLATE_KEY, def); else localStorage.removeItem(DEFAULT_TEMPLATE_KEY);
  } catch { /* ignore */ }
};

async function call(body: Record<string, unknown>) {
  const res = await apiFetch("/api/barcode-templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || `(${res.status})`);
  return j as { templates?: Row[]; default?: string | null };
}

export type LabelTemplatesState = {
  templates: SavedTemplate[];
  defaultTpl: string | null;
  /** false = ยังไม่ได้ต่อระบบ (ใช้ของในเครื่อง) */
  shared: boolean;
  save: (name: string, opts: PrintOpts) => Promise<void>;
  rename: (name: string, to: string) => Promise<void>;
  /** ลบแบบเก็บไว้ · คืนฟังก์ชันย้อนกลับ */
  remove: (name: string) => Promise<() => Promise<void>>;
  setDefault: (name: string | null) => Promise<void>;
};

export function useLabelTemplates(): LabelTemplatesState {
  const [templates, setTemplates] = useState<SavedTemplate[]>([]);
  const [defaultTpl, setDefaultTpl] = useState<string | null>(null);
  const [shared, setShared] = useState(false);
  const defRef = useRef<string | null>(null);
  defRef.current = defaultTpl;

  const apply = useCallback((rows: Row[] | undefined, def: string | null) => {
    const list = (rows ?? []).map((r) => ({ name: r.name, opts: r.opts }));
    setTemplates(list); setDefaultTpl(def); cache(list, def);
  }, []);

  useEffect(() => {
    const local = readLocal(), localDef = readLocalDefault();
    setTemplates(local); setDefaultTpl(localDef);
    let off = false;
    (async () => {
      try {
        const res = await apiFetch("/api/barcode-templates");
        const j = await res.json();
        if (!res.ok || j.error) throw new Error(j.error);
        let rows = (j.templates ?? []) as Row[];
        let def = (j.default as string | null) ?? null;
        // ย้ายแม่แบบในเครื่อง → ระบบ (ครั้งแรก) · แม่แบบเก่าที่มีแค่ layout ไม่ย้าย (ข้อมูลไม่ครบ)
        const toImport = local.filter((t) => t.opts && !rows.some((r) => r.name === t.name)).map((t) => ({ name: t.name, opts: t.opts! }));
        if (toImport.length) { try { rows = (await call({ op: "import", items: toImport })).templates ?? rows; } catch { /* ไม่มีสิทธิ์ย้าย = ใช้ของทีมอย่างเดียว */ } }
        if (!def && localDef && rows.some((r) => r.name === localDef)) { try { def = (await call({ op: "set_default", name: localDef })).default ?? localDef; } catch { /* ignore */ } }
        if (!off) { apply(rows, def); setShared(true); }
      } catch { /* ยังไม่ล็อกอิน/ระบบล่ม → ใช้ของในเครื่อง */ }
    })();
    return () => { off = true; };
  }, [apply]);

  const save = useCallback(async (name: string, opts: PrintOpts) => {
    if (!shared) { const list = [...readLocal().filter((t) => t.name !== name), { name, opts }]; apply(list.map((t) => ({ name: t.name, opts: t.opts! })), defRef.current); return; }
    apply((await call({ op: "save", name, opts })).templates, defRef.current);
  }, [shared, apply]);

  const setDefault = useCallback(async (name: string | null) => {
    setDefaultTpl(name); cache(templates, name);
    if (shared) await call({ op: "set_default", name });
  }, [shared, templates]);

  const rename = useCallback(async (name: string, to: string) => {
    if (!shared) {
      const list = readLocal(); const t = list.find((x) => x.name === name); if (!t) return;
      apply([...list.filter((x) => x.name !== name && x.name !== to), { ...t, name: to }].map((x) => ({ name: x.name, opts: x.opts! })), defRef.current === name ? to : defRef.current); return;
    }
    const rows = (await call({ op: "rename", name, to })).templates;
    const def = defRef.current === name ? to : defRef.current;
    apply(rows, def);
    if (def !== defRef.current) await call({ op: "set_default", name: def }).catch(() => undefined);
  }, [shared, apply]);

  const remove = useCallback(async (name: string) => {
    const wasDefault = defRef.current === name;
    if (!shared) {
      const before = readLocal();
      apply(before.filter((x) => x.name !== name).map((x) => ({ name: x.name, opts: x.opts! })), wasDefault ? null : defRef.current);
      return async () => { apply(before.map((x) => ({ name: x.name, opts: x.opts! })), wasDefault ? name : defRef.current); };
    }
    apply((await call({ op: "delete", name })).templates, wasDefault ? null : defRef.current);
    if (wasDefault) await call({ op: "set_default", name: null }).catch(() => undefined);
    return async () => {
      apply((await call({ op: "restore", name })).templates, wasDefault ? name : defRef.current);
      if (wasDefault) await call({ op: "set_default", name }).catch(() => undefined);
    };
  }, [shared, apply]);

  return { templates, defaultTpl, shared, save, rename, remove, setDefault };
}
