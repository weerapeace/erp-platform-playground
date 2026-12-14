"use client";

/**
 * ป๊อป "แปลชื่อสี" ของตาราง SKU ลูก (เจ้าของเลือก 2026-12-14)
 *   เลือกได้ 2 แบบ: ① พจนานุกรมสี (ฟรี ทันที) ② AI รุ่นถูก — แปลเฉพาะคำที่พจนานุกรมไม่มี
 *     (ผ่าน /api/ai/translate โหมดชุด kind=colors → ด่านกลาง aiChat "ai.translate" · ศูนย์ AI เลือกรุ่นได้)
 *   เห็นผลทีละแถวก่อนกดใช้ · แก้คำแปลในช่องได้ · ติ๊ก "เก็บเข้าพจนานุกรม" รายแถว
 *   กดใช้ = บันทึกผ่าน bulk-update กลาง (สิทธิ์ products.edit + audit) · มีปุ่ม "ย้อนกลับ" ในแจ้งผลมุมจอ
 *   ชื่อสีประกอบ "สี/วัสดุ" แยกแปลทีละคำแล้วประกอบกลับ · ไซส์/ตัวย่อ (S, M, 2XL, 01) ไม่แปล
 * พจนานุกรม = ตาราง erp_color_dictionary (/api/color-dictionary) ตัวเดียวกับปุ่ม ⚙
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";

export type DictWord = { id: string; th: string; en: string };
type Dir = "th2en" | "en2th";
type Mode = "dict" | "ai";
type Row = Record<string, unknown>;

const hasThai = (s: string) => /[฀-๿]/.test(s);
const norm = (s: string) => s.trim().toLowerCase();
/** ไซส์/ตัวย่อ/ตัวเลข ไม่ต้องแปล (ชื่อสีของ SKU ไซส์ = "ดำ/หนังเรียบ / L") */
export const isSizeToken = (s: string) => /^[A-Za-z0-9]{1,4}$/.test(s.trim());

/** แปล 1 ค่าด้วยพจนานุกรม (แยกคำด้วย "/") — คืนผลรายคำ + คำที่ยังไม่มี */
/** ผลแปลสีจาก AI → ตัดจุดท้าย · ตัดคำ "color/colour/สี" ที่ AI เติมมา · แปลเป็นไทยแต่ได้อังกฤษกลับมา = ทิ้ง (ให้พิมพ์เอง) */
export function cleanColorOut(raw: string, dir: Dir): string {
  let v = raw.trim().replace(/[.。]+$/, "").replace(/^["']|["']$/g, "").trim();
  if (dir === "th2en") v = v.replace(/\s*\b(colou?r)\b\s*/gi, " ").replace(/\s+/g, " ").trim();
  else { v = v.replace(/^สี\s*/, "").trim(); if (!hasThai(v)) return ""; }
  return v;
}

export function translateByDict(raw: string, dir: Dir, dict: DictWord[]) {
  const parts = raw.split("/").map((p) => p.trim()).filter(Boolean);
  const out: string[] = []; const missing: string[] = [];
  for (const p of parts) {
    if (isSizeToken(p)) { out.push(p); continue; }
    const hit = dir === "th2en" ? dict.find((d) => norm(d.th) === norm(p)) : dict.find((d) => norm(d.en) === norm(p));
    if (hit) out.push(dir === "th2en" ? hit.en : hit.th);
    else { out.push(""); missing.push(p); }
  }
  return { parts, out, missing };
}

type Item = {
  id: string; code: string; src: string; cur: string;
  parts: string[]; fromDict: string[];   // ผลจากพจนานุกรมรายคำ ("" = ไม่มี)
  value: string; edited: boolean; save: boolean;
};

export function ColorTranslateModal({ rows, titleField, moduleKey, dict, onApplied, onDictChanged, onOpenDict, onClose }: {
  rows: Row[];
  titleField: string;
  moduleKey: string;
  dict: DictWord[];
  onApplied: () => void;
  onDictChanged: () => void;
  onOpenDict: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [dir, setDir] = useState<Dir>("th2en");
  const [mode, setMode] = useState<Mode>("dict");
  const [includeFilled, setIncludeFilled] = useState(false);
  const [ai, setAi] = useState<Record<string, string>>({});   // คำ (norm) → คำแปลจาก AI
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [saving, setSaving] = useState(false);

  const srcKey = dir === "th2en" ? "color_th" : "color";
  const dstKey = dir === "th2en" ? "color" : "color_th";

  // แถวที่ต้องแปล: ปลายทางว่าง หรือยังเป็นภาษาผิด · ติ๊ก "แปลทับทั้งหมด" = ทุกแถวที่มีต้นทาง
  const targets = useMemo(() => rows.filter((r) => {
    if (!String(r[srcKey] ?? "").trim()) return false;
    const cur = String(r[dstKey] ?? "").trim();
    if (includeFilled || !cur) return true;
    return dir === "th2en" ? hasThai(cur) : !hasThai(cur);
  }), [rows, srcKey, dstKey, dir, includeFilled]);
  const filledCount = useMemo(() => rows.filter((r) => String(r[srcKey] ?? "").trim()).length - targets.length, [rows, srcKey, targets]);

  // คำที่พจนานุกรมไม่มี (ไม่ซ้ำ) — ใช้ถาม AI รวดเดียว
  const missingWords = useMemo(() => {
    const set = new Map<string, string>();
    for (const r of targets) for (const w of translateByDict(String(r[srcKey] ?? ""), dir, dict).missing) set.set(norm(w), w);
    return [...set.values()];
  }, [targets, srcKey, dir, dict]);

  // สร้างรายการพรีวิวใหม่เมื่อทิศ/แถว/พจนานุกรม/ผล AI เปลี่ยน (คงค่าที่ผู้ใช้แก้เองไว้)
  useEffect(() => {
    setItems((prev) => {
      const old = new Map(prev.map((p) => [p.id, p]));
      return targets.map((r) => {
        const id = String(r.id);
        const src = String(r[srcKey] ?? "").trim();
        const { parts, out } = translateByDict(src, dir, dict);
        const filled = parts.map((p, i) => out[i] || (mode === "ai" ? ai[norm(p)] ?? "" : ""));
        const auto = filled.every(Boolean) ? filled.join("/") : "";
        const o = old.get(id);
        const keep = o && o.edited && o.src === src;
        return {
          id, code: String(r[titleField] ?? id), src, cur: String(r[dstKey] ?? "").trim(), parts, fromDict: out,
          value: keep ? o!.value : auto, edited: !!keep, save: o ? o.save : true,
        };
      });
    });
  }, [targets, dict, ai, mode, dir, srcKey, dstKey, titleField]);

  // เลือกแบบ AI → ถามคำที่ขาดรวดเดียว (ไม่ถามซ้ำคำที่ได้แล้ว)
  useEffect(() => {
    if (mode !== "ai") return;
    const need = missingWords.filter((w) => !(norm(w) in ai));
    if (!need.length) return;
    let alive = true;
    setAiBusy(true); setAiErr("");
    apiFetch("/api/ai/translate", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ place: "fields", texts: need.map((w) => w.slice(0, 100)), to: dir === "th2en" ? "en" : "th", kind: "colors" }),
    }).then((r) => r.json()).then((j) => {
      if (!alive) return;
      const list = (j?.data?.translated_list ?? []) as unknown[];
      if (j?.error || !list.length) { setAiErr(String(j?.error ?? tr("AI แปลไม่สำเร็จ", "AI couldn't translate"))); return; }
      setAi((p) => { const n = { ...p }; need.forEach((w, i) => { const v = cleanColorOut(String(list[i] ?? ""), dir); if (v) n[norm(w)] = v; }); return n; });
    }).catch(() => { if (alive) setAiErr(tr("เชื่อมต่อ AI ไม่ได้", "Couldn't reach AI")); })
      .finally(() => { if (alive) setAiBusy(false); });
    return () => { alive = false; };
  }, [mode, missingWords, dir]);   // eslint-disable-line react-hooks/exhaustive-deps

  const usesNewWords = (it: Item) => it.edited || it.fromDict.some((x) => !x);
  const ready = items.filter((it) => it.value.trim() && it.value.trim() !== it.cur);
  const notReady = items.filter((it) => !it.value.trim()).length;

  /** คำใหม่ที่จะเก็บเข้าพจนานุกรม — จากแถวที่ติ๊ก · เฉพาะคำที่พจนานุกรมยังไม่มี หรือผู้ใช้แก้เอง */
  const newPairs = () => {
    const out = new Map<string, { th: string; en: string }>();
    for (const it of ready) {
      if (!it.save || !usesNewWords(it)) continue;
      const vs = it.value.split("/").map((x) => x.trim());
      if (vs.length !== it.parts.length) continue;   // จำนวนคำไม่ตรง = จับคู่ไม่ได้ ข้าม
      it.parts.forEach((p, i) => {
        const v = vs[i];
        if (!v || isSizeToken(p) || (it.fromDict[i] && it.fromDict[i] === v)) return;
        const pair = dir === "th2en" ? { th: p, en: v } : { th: v, en: p };
        if (pair.th && pair.en) out.set(norm(pair.th), pair);
      });
    }
    return [...out.values()];
  };

  const apply = async () => {
    if (!ready.length) return;
    setSaving(true);
    const before = ready.map((it) => ({ id: it.id, changes: { [dstKey]: it.cur || null } }));
    try {
      const res = await apiFetch(`/api/master-v2/${moduleKey}/bulk-update`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ edits: ready.map((it) => ({ id: it.id, changes: { [dstKey]: it.value.trim() } })) }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) { toast.error(tr("บันทึกไม่สำเร็จ: ", "Save failed: ") + (j.error ?? `HTTP ${res.status}`)); return; }
      // เก็บคำใหม่เข้าพจนานุกรม (คำไหนชนของเดิม = ข้าม)
      let saved = 0;
      for (const p of newPairs()) {
        const r = await apiFetch("/api/color-dictionary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) }).then((x) => x.json()).catch(() => ({ error: "x" }));
        if (!r.error) saved++;
      }
      if (saved) onDictChanged();
      onApplied();
      onClose();
      toast.undo(
        tr(`แปลสีแล้ว ${ready.length} แถว${saved ? ` · เก็บคำใหม่ ${saved} คำ` : ""}`, `Translated ${ready.length} rows${saved ? ` · saved ${saved} new words` : ""}`),
        async () => {
          const r = await apiFetch(`/api/master-v2/${moduleKey}/bulk-update`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ edits: before }) }).then((x) => x.json()).catch(() => ({ error: "network" }));
          if (r.error) toast.error(tr("ย้อนกลับไม่สำเร็จ: ", "Undo failed: ") + r.error);
          else { toast.success(tr("ย้อนกลับชื่อสีแล้ว", "Color names restored")); onApplied(); }
        },
        { label: tr("ย้อนกลับ", "Undo"), ms: 10000 },
      );
    } catch (e) { toast.error(tr("บันทึกไม่สำเร็จ: ", "Save failed: ") + (e instanceof Error ? e.message : "network")); }
    finally { setSaving(false); }
  };

  const setItem = (id: string, patch: Partial<Item>) => setItems((p) => p.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const modeCard = (m: Mode, icon: string, title: string, sub: string) => (
    <button type="button" onClick={() => setMode(m)}
      className={`flex-1 min-w-[150px] text-left rounded-lg px-3 py-2 border ${mode === m ? "border-violet-500 ring-1 ring-violet-500 bg-violet-50/60" : "border-slate-200 hover:bg-slate-50"}`}>
      <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-800"><Icon name={icon} size={14} />{title}</span>
      <span className="block text-[11px] text-slate-500 mt-0.5">{sub}</span>
    </button>
  );

  return (
    <ERPModal open onClose={onClose} size="lg" title={t("แปลชื่อสี", "Translate colors")}
      description={t("ดูผลทีละแถวก่อนกดใช้ · แก้คำแปลในช่องได้", "Check each row before applying · you can edit any translation")}
      hasUnsavedChanges={items.some((x) => x.edited)}
      footer={
        <div className="flex items-center gap-2 w-full flex-wrap">
          <button type="button" onClick={onOpenDict} className="h-8 px-2 text-[12px] text-violet-700 hover:bg-violet-50 rounded-md inline-flex items-center gap-1">
            <Icon name="settings" size={13} />{t("จัดการพจนานุกรม", "Manage dictionary")}
          </button>
          <div className="flex-1" />
          <button type="button" onClick={onClose} className="h-8 px-3 text-sm text-slate-600 hover:bg-slate-100 rounded-md">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => void apply()} disabled={saving || !ready.length}
            className="h-8 px-4 text-sm font-medium text-white bg-violet-600 rounded-md hover:bg-violet-700 disabled:opacity-40">
            {saving ? t("กำลังบันทึก…", "Saving…") : t(`ใช้ ${ready.length} แถว`, `Apply ${ready.length} rows`)}
          </button>
        </div>
      }>
      <div className="space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-md border border-slate-200 overflow-hidden">
            {(["th2en", "en2th"] as Dir[]).map((d) => (
              <button key={d} type="button" onClick={() => setDir(d)}
                className={`h-7 px-2.5 text-[12px] font-medium ${d === "en2th" ? "border-l border-slate-200" : ""} ${dir === d ? "bg-violet-50 text-violet-700" : "text-slate-500 hover:bg-slate-50"}`}>
                {d === "th2en" ? t("ไทย → อังกฤษ", "Thai → English") : t("อังกฤษ → ไทย", "English → Thai")}
              </button>
            ))}
          </div>
          {filledCount > 0 && (
            <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-600">
              <input type="checkbox" checked={includeFilled} onChange={(e) => setIncludeFilled(e.target.checked)} />
              {t(`แปลทับแถวที่มีชื่อสีแล้วด้วย (${filledCount})`, `Also overwrite rows that already have a name (${filledCount})`)}
            </label>
          )}
        </div>
        <div className="flex gap-2 flex-wrap">
          {modeCard("dict", "bookmark", t("พจนานุกรม", "Dictionary"), t(`ฟรี · ทันที · ${dict.length} คำ`, `Free · instant · ${dict.length} words`))}
          {modeCard("ai", "ai", t("AI รุ่นถูก", "Low-cost AI"), t(`แปลคำที่พจนานุกรมไม่มี (${missingWords.length} คำ)`, `Translates words not in the dictionary (${missingWords.length})`))}
        </div>
        {mode === "ai" && aiBusy && <p className="text-[12px] text-violet-700">{t("AI กำลังแปล…", "AI is translating…")}</p>}
        {mode === "ai" && aiErr && <p className="text-[12px] text-rose-600">{aiErr}</p>}
        {mode === "dict" && notReady > 0 && (
          <p className="text-[12px] text-amber-700">{t(`${notReady} แถวมีคำที่พจนานุกรมไม่มี — พิมพ์เองในช่อง หรือเลือก "AI รุ่นถูก"`, `${notReady} rows have words not in the dictionary — type them in or choose "Low-cost AI"`)}</p>
        )}

        {items.length === 0 ? (
          <p className="text-[13px] text-slate-500 py-6 text-center">{t("ทุกแถวมีชื่อสีถูกภาษาแล้ว — ติ๊ก \"แปลทับ\" ถ้าต้องการแปลใหม่", "Every row already has a name in this language — tick \"overwrite\" to translate again")}</p>
        ) : (
          <div className="overflow-x-auto border border-slate-100 rounded-lg">
            <table className="w-full text-[12.5px]">
              <thead className="bg-slate-50 text-[11px] text-slate-500">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">{t("รหัส", "Code")}</th>
                  <th className="px-2 py-1.5 text-left font-medium">{dir === "th2en" ? "Color Th" : "Color"}</th>
                  <th className="px-2 py-1.5 text-left font-medium">{t("คำแปลใหม่", "New translation")}</th>
                  <th className="px-2 py-1.5 text-center font-medium whitespace-nowrap">
                    {(() => {
                      const able = items.filter((it) => usesNewWords(it) && it.value.trim());
                      const all = able.length > 0 && able.every((it) => it.save);
                      return (
                        <label className="inline-flex items-center gap-1 cursor-pointer" title={all ? t("ไม่เลือกทั้งหมด", "Unselect all") : t("เลือกทั้งหมด", "Select all")}>
                          <input type="checkbox" checked={all} disabled={!able.length}
                            ref={(el) => { if (el) el.indeterminate = !all && able.some((it) => it.save); }}
                            onChange={() => { const ids = new Set(able.map((it) => it.id)); setItems((p) => p.map((it) => ids.has(it.id) ? { ...it, save: !all } : it)); }} />
                          {t("เก็บเข้าพจนานุกรม", "Save to dictionary")}
                        </label>
                      );
                    })()}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((it) => (
                  <tr key={it.id}>
                    <td className="px-2 py-1 whitespace-nowrap text-slate-600">{it.code}</td>
                    <td className="px-2 py-1 text-slate-700">
                      {it.src}
                      {it.cur && <span className="block text-[10.5px] text-slate-400">{t("เดิม: ", "Was: ")}{it.cur}</span>}
                    </td>
                    <td className="px-2 py-1 min-w-[160px]">
                      <input value={it.value} onChange={(e) => setItem(it.id, { value: e.target.value, edited: true })}
                        placeholder={t("พิมพ์คำแปล", "Type a translation")}
                        className={`w-full h-7 px-1.5 text-[12.5px] border rounded ${it.value.trim() ? "border-slate-200" : "border-amber-300 bg-amber-50/50"}`} />
                    </td>
                    <td className="px-2 py-1 text-center">
                      {usesNewWords(it) && it.value.trim()
                        ? <input type="checkbox" checked={it.save} onChange={(e) => setItem(it.id, { save: e.target.checked })} />
                        : <span className="text-[11px] text-slate-400">{t("มีแล้ว", "Already in")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </ERPModal>
  );
}
