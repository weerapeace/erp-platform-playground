"use client";

/**
 * ชุดสี (แม่สี → เฉดย่อย) — /admin/color-families
 * แก้แม่สี/เฉดย่อยของตัวเลือกสีกลาง ColorFamilyPicker ต่อชุด (สีอะไหล่ · สีเพ้นท์ขอบ · สีทั่วไป)
 * เพิ่ม/แก้/ลบ/เรียง · ดูตัวอย่างทันที · บันทึกแล้วย้อนกลับได้ · กลับไปค่าเริ่มต้นได้ (ยืนยันก่อน) · audit ที่ API
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { ScrollTabs } from "@/components/scroll-tabs";
import { SaveButton } from "@/components/save-button";
import { ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { ColorInput } from "@/components/color-picker";
import { ColorFamilyPicker, setColorFamiliesCache } from "@/components/color-picker/family-picker";
import { apiFetch } from "@/lib/api";
import { COLOR_FAMILY_SETS, DEFAULT_COLOR_FAMILIES, MAX_FAMILIES, MAX_SHADES, type ColorFamily, type ColorFamilyMap, type ColorFamilySet, type ColorShade } from "@/lib/color-families";

const put = async (set: ColorFamilySet, families: ColorFamily[] | null) => {
  const r = await apiFetch("/api/color-families", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ set, families }) });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
  return j as { data: ColorFamilyMap; custom: ColorFamilySet[] };
};

export default function ColorFamiliesPage() {
  const canView = usePermission("products.view");
  const canEdit = usePermission("app.settings");
  const toast = useToast();
  const [map, setMap] = useState<ColorFamilyMap | null>(null);
  const [custom, setCustom] = useState<ColorFamilySet[]>([]);
  const [set, setSet] = useState<ColorFamilySet>("hardware");
  const [draft, setDraft] = useState<ColorFamily[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | { kind: "reset" } | { kind: "family"; i: number }>(null);
  const [preview, setPreview] = useState<ColorShade | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try { const r = await apiFetch("/api/color-families"); const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ"); setMap(j.data); setCustom(j.custom ?? []); }
    catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (map) setDraft(structuredClone(map[set])); }, [map, set]);

  const dirty = useMemo(() => !!map && JSON.stringify(draft) !== JSON.stringify(map[set]), [map, draft, set]);
  const ro = !canEdit;
  const editFam = (i: number, p: Partial<ColorFamily>) => setDraft((d) => d.map((f, k) => (k === i ? { ...f, ...p } : f)));
  const editShade = (i: number, j: number, p: Partial<ColorShade>) => setDraft((d) => d.map((f, k) => (k === i ? { ...f, shades: f.shades.map((x, m) => (m === j ? { ...x, ...p } : x)) } : f)));
  const move = <T,>(arr: T[], i: number, dir: -1 | 1) => { const n = [...arr]; const j = i + dir; if (j < 0 || j >= n.length) return arr; [n[i], n[j]] = [n[j], n[i]]; return n; };

  const apply = (res: { data: ColorFamilyMap; custom: ColorFamilySet[] }) => { setMap(res.data); setCustom(res.custom); setColorFamiliesCache(res.data); };
  const save = async () => {
    if (!map) return;
    const before = custom.includes(set) ? map[set] : null;
    try {
      apply(await put(set, draft));
      toast.undo("บันทึกชุดสีแล้ว", async () => { try { apply(await put(set, before)); toast.success("ย้อนกลับแล้ว"); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); } }, { ms: 10000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
  };
  const reset = async () => {
    if (!map) return;
    const before = map[set];
    try {
      apply(await put(set, null)); setConfirm(null);
      toast.undo("กลับไปชุดสีเริ่มต้นแล้ว", async () => { try { apply(await put(set, before)); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); } }, { ms: 10000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : "ไม่สำเร็จ"); }
  };

  if (!canView) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;
  const meta = COLOR_FAMILY_SETS.find((x) => x.key === set)!;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[900px] px-4 py-5">
        <div className="mb-3">
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-800"><Icon value="i:palette" /> ชุดสี (แม่สี → เฉดย่อย)</h1>
          <p className="mt-0.5 text-sm text-slate-500">ตัวเลือกสีที่กดแม่สีแล้วกางเฉดย่อย — ใช้ที่แผนวางผ้า (สีอะไหล่ · สีเพ้นท์ขอบ) · แก้ที่นี่แล้วทุกหน้าที่ใช้เปลี่ยนตาม</p>
        </div>
        <ScrollTabs items={COLOR_FAMILY_SETS.map((x) => ({ key: x.key, label: `${x.label}${custom.includes(x.key) ? " •" : ""}` }))} activeKey={set}
          onChange={(k) => { if (dirty && !window.confirm("มีชุดสีที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?")) return; setSet(k as ColorFamilySet); }} />
        {err ? <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{err} <button type="button" className="ml-2 underline" onClick={() => void load()}>ลองใหม่</button></div>
          : !map ? <LoadingState />
          : (
            <div className="mt-3 grid gap-4 md:grid-cols-[1fr_300px]">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{meta.hint} · {custom.includes(set) ? "แก้แล้ว (ไม่ใช่ค่าเริ่มต้น)" : "ค่าเริ่มต้น"}</span>
                  {canEdit && custom.includes(set) && <button type="button" onClick={() => setConfirm({ kind: "reset" })} className="text-indigo-600 hover:underline">กลับไปค่าเริ่มต้น</button>}
                </div>
                {draft.map((fm, i) => (
                  <div key={i} className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <input value={fm.label} disabled={ro} maxLength={40} onChange={(e) => editFam(i, { label: e.target.value })} placeholder="ชื่อแม่สี" className="h-8 min-w-0 flex-1 rounded border border-slate-200 px-2 text-sm font-medium" />
                      {canEdit && <>
                        <button type="button" title="เลื่อนขึ้น" disabled={i === 0} onClick={() => setDraft((d) => move(d, i, -1))} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><Icon value="i:arrow-up" /></button>
                        <button type="button" title="เลื่อนลง" disabled={i === draft.length - 1} onClick={() => setDraft((d) => move(d, i, 1))} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><Icon value="i:arrow-down" /></button>
                        <button type="button" title="ลบแม่สีนี้" onClick={() => setConfirm({ kind: "family", i })} className="rounded p-1 text-rose-500 hover:bg-rose-50"><Icon value="i:trash" /></button>
                      </>}
                    </div>
                    <div className="space-y-1">
                      {fm.shades.map((x, j) => (
                        <div key={j} className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
                          <ColorInput value={x.color} onChange={(v) => { if (/^#[0-9a-f]{6}$/i.test(v)) editShade(i, j, { color: v.toLowerCase() }); }} allowText={false} />
                          <input value={x.th} disabled={ro} maxLength={40} onChange={(e) => editShade(i, j, { th: e.target.value })} placeholder="ชื่อไทย" className="h-8 min-w-0 flex-1 rounded border border-slate-200 px-2 text-xs" />
                          <input value={x.en} disabled={ro} maxLength={40} onChange={(e) => editShade(i, j, { en: e.target.value })} placeholder="English (ส่งให้ AI)" className="h-8 min-w-0 flex-1 rounded border border-slate-200 px-2 text-xs" />
                          {canEdit && <>
                            <button type="button" title="เลื่อนซ้าย" disabled={j === 0} onClick={() => editFam(i, { shades: move(fm.shades, j, -1) })} className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"><Icon value="i:chevron-up" /></button>
                            <button type="button" title="ลบเฉดนี้" disabled={fm.shades.length <= 1} onClick={() => editFam(i, { shades: fm.shades.filter((_, m) => m !== j) })} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500 disabled:opacity-30"><Icon value="i:x" /></button>
                          </>}
                        </div>
                      ))}
                    </div>
                    {canEdit && fm.shades.length < MAX_SHADES && (
                      <button type="button" onClick={() => editFam(i, { shades: [...fm.shades, { color: "#888888", th: "สีใหม่", en: "new color" }] })} className="mt-2 text-xs text-indigo-600 hover:underline">＋ เพิ่มเฉด</button>
                    )}
                  </div>
                ))}
                {canEdit && draft.length < MAX_FAMILIES && (
                  <button type="button" onClick={() => setDraft((d) => [...d, { key: `f${Date.now().toString(36)}`, label: "แม่สีใหม่", shades: [{ color: "#888888", th: "สีใหม่", en: "new color" }] }])}
                    className="w-full rounded-xl border border-dashed border-slate-300 py-2 text-sm text-slate-600 hover:bg-slate-50">＋ เพิ่มแม่สี</button>
                )}
              </div>
              <div className="md:sticky md:top-4 md:self-start">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="mb-2 text-xs font-medium text-slate-600">ตัวอย่าง (ลองกดได้)</div>
                  <ColorFamilyPicker set={set} families={draft.filter((f) => f.label.trim() && f.shades.length)} value={preview} onChange={setPreview} />
                  {canEdit && (
                    <div className="mt-3 flex items-center gap-2">
                      <SaveButton onSave={save} disabled={!dirty} label="บันทึกชุดสี" block />
                      {dirty && <button type="button" onClick={() => setDraft(structuredClone(map[set]))} className="shrink-0 text-xs text-slate-500 hover:underline">ยกเลิก</button>}
                    </div>
                  )}
                  {!canEdit && <p className="mt-2 text-[11px] text-slate-400">ดูได้อย่างเดียว — แก้ชุดสีต้องมีสิทธิ์ตั้งค่าระบบ</p>}
                </div>
              </div>
            </div>
          )}
      </div>
      <ConfirmDialog open={confirm?.kind === "reset"} variant="danger" title="กลับไปชุดสีเริ่มต้น?" message={`ชุด “${meta.label}” จะกลับเป็นค่าเริ่มต้นของระบบ (ย้อนกลับได้ในแจ้งผล 10 วินาที)`}
        confirmText="กลับไปค่าเริ่มต้น" onConfirm={() => void reset()} onClose={() => setConfirm(null)} />
      <ConfirmDialog open={confirm?.kind === "family"} variant="danger" title="ลบแม่สีนี้?"
        message={confirm?.kind === "family" ? `“${draft[confirm.i]?.label ?? ""}” และเฉดย่อย ${draft[confirm.i]?.shades.length ?? 0} สี จะถูกเอาออก (ยังไม่บันทึกจนกด “บันทึกชุดสี”)` : ""}
        confirmText="ลบ" onConfirm={() => { if (confirm?.kind === "family") setDraft((d) => d.filter((_, k) => k !== confirm.i)); setConfirm(null); }} onClose={() => setConfirm(null)} />
    </PlaygroundShell>
  );
}
