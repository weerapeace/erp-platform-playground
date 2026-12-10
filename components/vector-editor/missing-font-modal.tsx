"use client";
/**
 * Vector Editor — ฟอนต์ในไฟล์ที่ไม่มีในคลังฟอนต์กลาง (20.6)
 *   ต่อฟอนต์ที่หาย เลือกได้ 3 ทาง: แทนด้วยฟอนต์ในคลัง/Google Fonts ไทย · อัปไฟล์ฟอนต์นั้นเข้าคลัง (ติดหมวดได้) · เก็บเป็นเส้นตามไฟล์
 *   บันทึกลง erp_vector_files.font_map (เปิดครั้งหน้าไม่ถามซ้ำ) · ย้อนกลับได้จากแจ้งผลมุมจอ · ทุกการบันทึก audit ที่ API
 *   หมายเหตุ: ภาพตอนนี้ถูกต้องอยู่แล้ว (PDF/AI/EPS ตัวอักษรมาเป็นเส้น) — ฟอนต์แทนใช้ตอนแก้ข้อความ (เซสชัน 3)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { useMemo, useRef, useState } from "react";
import { BottomSheet, ERPModal } from "@/components/modal";
import { FontSelect, type FontOption } from "@/components/font-select";
import { SaveButton } from "@/components/save-button";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { fontStack } from "@/lib/gift-card-design";
import { useLoadBrandFonts } from "@/lib/brand-font-loader";
import { FONT_USES, type BrandFont, type FontUse } from "@/lib/creative-studio-type";
import { GOOGLE_THAI_FONTS } from "@/lib/brand-fonts-catalog";
import type { VFontUse } from "@/lib/vector-editor/import-svg";
import type { VectorFontChoice, VectorFontMap } from "@/lib/vector-editor/shared";
import { ThaiOldFontChip } from "@/app/tasks/studio/font-library";

type Props = {
  open: boolean; onClose: () => void; phone: boolean;
  /** ฟอนต์ทั้งหมดที่ไฟล์ใช้ (ที่ยังไม่มีในคลัง) */
  missing: VFontUse[];
  fontMap: VectorFontMap;
  library: BrandFont[];
  canUpload: boolean;
  onFontAdded: (f: BrandFont) => void;
  /** บันทึก font_map ใหม่ทั้งก้อน (คืน promise ให้รอ) */
  onSave: (next: VectorFontMap) => Promise<void>;
  /** กดที่ชิปในต้นไม้ = เปิดมาที่ฟอนต์ตัวนั้น */
  focusFont?: string | null;
};

type Draft = Record<string, VectorFontChoice | null>;

export function MissingFontModal({ open, onClose, phone, missing, fontMap, library, canUpload, onFontAdded, onSave, focusFont }: Props) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>({});
  const [saving, setSaving] = useState(false);
  const [uses, setUses] = useState<FontUse[]>([]);
  const [progress, setProgress] = useState<UploadProgressState | null>(null);
  const opened = useRef(false);
  const fileFor = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  if (open && !opened.current) { opened.current = true; setDraft(Object.fromEntries(missing.map((m) => [m.name, fontMap[m.name] ?? null]))); }
  if (!open && opened.current) opened.current = false;

  const live = library.filter((f) => !f.deleted_at);
  const options: FontOption[] = useMemo(() => [
    ...live.map((f) => ({ value: `upload:${f.id}`, label: f.name, family: fontStack(`upload:${f.id}`), group: "คลังฟอนต์บริษัท", note: [...FONT_USES.filter((u) => f.uses.includes(u.key)).map((u) => u.th), f.thai_no_gpos ? "ไทยเก่า" : ""].filter(Boolean).join(" · ") || undefined })),
    ...GOOGLE_THAI_FONTS.map((g) => ({ value: g.family, label: `${g.family} · ${g.th}`, family: `'${g.family}', sans-serif`, group: "Google Fonts ไทย (ฟรี)" })),
  ], [live]);
  // ตัวอย่างฟอนต์ในรายการ: ดึงไฟล์พร้อมบัตรผ่าน (url ตรง ๆ ได้ 401)
  useLoadBrandFonts(live.map((f) => ({ id: f.id, weight: f.weight, italic: f.italic })));

  const set = (name: string, c: VectorFontChoice | null) => setDraft((d) => ({ ...d, [name]: c }));
  const dirty = missing.some((m) => JSON.stringify(draft[m.name] ?? null) !== JSON.stringify(fontMap[m.name] ?? null));
  const unresolved = missing.filter((m) => !draft[m.name]).length;

  const save = async () => {
    const before = fontMap;
    const next: VectorFontMap = { ...fontMap };
    for (const m of missing) { const c = draft[m.name]; if (c) next[m.name] = c; else delete next[m.name]; }
    setSaving(true);
    try {
      await onSave(next);
      onClose();
      toast.undo("บันทึกการแทนฟอนต์แล้ว", async () => {
        try { await onSave(before); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };

  const upload = async (file: File) => {
    const name = fileFor.current;
    setProgress({ name: file.name, size: file.size, pct: 30, label: "อัปฟอนต์เข้าคลังกลาง" });
    try {
      const fd = new FormData();
      fd.append("file", file); fd.append("from", "vector");
      if (name) fd.append("name", name.slice(0, 60));
      if (uses.length) fd.append("uses", uses.join(","));
      const res = await apiFetch("/api/studio/fonts", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || "อัปฟอนต์ไม่สำเร็จ กรุณาลองใหม่");
      const f = j.data as BrandFont;
      onFontAdded(f);
      if (name) set(name, { action: "substitute", font: `upload:${f.id}` });
      toast.success(`เพิ่มฟอนต์ "${f.name}" เข้าคลังแล้ว${f.thai_no_gpos ? " — ⚠ ฟอนต์ไทยรุ่นเก่า วรรณยุกต์อาจลอย" : ""} (ตั้งสิทธิ์การใช้ที่หน้าคลังฟอนต์)`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setProgress(null); fileFor.current = null; }
  };

  const body = (
    <div className="space-y-3">
      <p className="rounded-md bg-slate-50 px-3 py-2 text-[12px] text-slate-600">
        ภาพที่เห็นตอนนี้ถูกต้องแล้ว (ตัวอักษรในไฟล์มาเป็นเส้น) — เลือกฟอนต์แทนไว้สำหรับตอนแก้ข้อความ · ระบบจำไว้กับไฟล์นี้ เปิดครั้งหน้าไม่ถามซ้ำ
      </p>
      {progress && <UploadProgress {...progress} />}
      <ul className="space-y-2">
        {missing.map((m) => {
          const c = draft[m.name] ?? null;
          const sub = c?.action === "substitute" ? c.font : "";
          const subFont = sub.startsWith("upload:") ? live.find((f) => f.id === sub.slice(7)) : null;
          return (
            <li key={m.name} className={`rounded-lg border p-2.5 ${focusFont === m.name ? "border-amber-400 bg-amber-50/40" : "border-slate-200"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-800">{m.name}</span>
                <span className="text-[11px] text-slate-500">ใช้ {m.count} ตัวอักษร/จุด</span>
                <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] ${c ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>
                  {c ? (c.action === "outline" ? "เก็บเป็นเส้น" : "เลือกฟอนต์แทนแล้ว") : "ยังไม่เลือก"}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <div className="min-w-[220px] flex-1">
                  <FontSelect value={sub} onChange={(v) => set(m.name, v ? { action: "substitute", font: v } : null)} options={options}
                    googleFonts={GOOGLE_THAI_FONTS.map((g) => g.family)} placeholder="เลือกฟอนต์แทน" size="sm" />
                </div>
                <button type="button" onClick={() => set(m.name, c?.action === "outline" ? null : { action: "outline" })}
                  className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[13px] ${c?.action === "outline" ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}>
                  <Icon name="vector-bezier" /> เก็บเป็นเส้น
                </button>
                {canUpload && (
                  <button type="button" disabled={!!progress} onClick={() => { fileFor.current = m.name; fileRef.current?.click(); }}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                    <Icon name="upload" /> อัปฟอนต์นี้
                  </button>
                )}
              </div>
              {subFont && <div className="mt-1"><ThaiOldFontChip font={subFont} /></div>}
            </li>
          );
        })}
      </ul>
      {canUpload && (
        <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-slate-600">
          <span>ฟอนต์ที่อัปจากตรงนี้ ติดหมวด:</span>
          {FONT_USES.map((u) => {
            const on = uses.includes(u.key);
            return (
              <button key={u.key} type="button" aria-pressed={on} onClick={() => setUses(on ? uses.filter((x) => x !== u.key) : [...uses, u.key])}
                className={`h-7 rounded-full border px-2.5 ${on ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 hover:bg-slate-50"}`}>{u.th}</button>
            );
          })}
        </div>
      )}
      <input ref={fileRef} type="file" accept=".ttf,.otf,.woff,.woff2" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
      <div className="flex items-center gap-2 border-t border-slate-100 pt-3">
        <span className="text-[12px] text-slate-500">{unresolved ? `ยังไม่เลือก ${unresolved} ฟอนต์ (ปล่อยไว้ก่อนได้)` : "เลือกครบแล้ว"}</span>
        <div className="ml-auto"><SaveButton onSave={save} saving={saving} disabled={!dirty} /></div>
      </div>
    </div>
  );
  const title = `ฟอนต์ที่ไม่มีในคลัง (${missing.length})`;
  return phone
    ? <BottomSheet open={open} onClose={onClose} title={title}>{body}</BottomSheet>
    : <ERPModal open={open} onClose={onClose} title={title} size="lg" hasUnsavedChanges={dirty} defaultExpanded={false} storageKey="vector-missing-fonts">{body}</ERPModal>;
}
