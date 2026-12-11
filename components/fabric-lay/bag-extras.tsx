"use client";
/**
 * ✂️ ของเสริมกระเป๋า 1 ใบในแผนวาง (เจ้าของขอ 2026-11-30 · ชิ้นสีพื้น รอบ 2: แบบ A + ข้อ 1–8)
 *   BagStyleModal  = ป๊อปตั้งผ้า/สีพื้น/วัตถุดิบของแต่ละชิ้น + สีอะไหล่ เฉพาะใบนี้ (ค่าเริ่มมาจากแบบตัด · "ตามแบบตัด" = ล้างค่าเฉพาะใบ)
 *   BagColorSummary = แถบสี + ชื่อสีของชิ้นสีพื้นและอะไหล่ (แผง ChatGPT — บอกว่าส่งสีอะไรให้ AI)
 *   GptResults     = ช่องเก็บรูปที่ GPT สร้าง (วาง Ctrl+V · ลากไฟล์ · เลือกไฟล์ — useFileDrop ของกลาง) · ดาว = รูปหลัก · ลบ (ย้อนกลับได้ผ่านประวัติของแผน)
 */
import { useT } from "@/components/i18n";
import { useRef } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useFileDrop } from "@/components/file-drop";
import { MAX_RESULTS, fillOf, hardwareOf, newId, type LayBag, type LayFill, type LayGroup, type LayHardware, type LayPiece, type LayResult } from "@/lib/fabric-lay";
import { ColorInput } from "@/components/color-picker";
import { FillEditor, HardwareEditor, useColorNames } from "./fill-editor";
import { imgUrl } from "./shared";

export function BagStyleModal({ bag, pieces, defaults, groups, open, ro, onClose, onChange, onEyedrop, noMaterial }: {
  /** โหมดลูกค้า: ไม่มีช่องเลือกวัตถุดิบ (คลังวัตถุดิบของบริษัท) */ noMaterial?: boolean;
  bag: LayBag | null; pieces: LayPiece[]; defaults: { hardware?: LayHardware | null } | null | undefined; groups: LayGroup[]; open: boolean; ro: boolean;
  onClose: () => void; onChange: (patch: Partial<LayBag>) => void; onEyedrop: (pieceId: string) => void;
}) {
  const { name, swatches } = useColorNames();
  const t = useT();
  if (!bag) return null;
  /** เปลี่ยนสีทั้งกลุ่มเฉพาะใบนี้ (ข้อ 2) */
  const setGroup = (key: string, color: string | null) => {
    const gs = { ...(bag.groups ?? {}) };
    if (color) { const n = name(color); gs[key] = { ...(gs[key] ?? {}), color, th: n.th || undefined, en: n.en || undefined }; } else delete gs[key];
    onChange({ groups: Object.keys(gs).length ? gs : undefined });
  };
  const setFill = (pid: string, f: LayFill | null) => {
    const fills = { ...(bag.fills ?? {}) };
    if (f) fills[pid] = f; else delete fills[pid];
    onChange({ fills: Object.keys(fills).length ? fills : undefined });
  };
  const hw = hardwareOf(bag, defaults);
  return (
    <ERPModal open={open} onClose={onClose} title={`${t("ผ้า · สี · อะไหล่", "Fabric · colour · hardware")} — ${bag.label}`} size="lg" defaultExpanded={noMaterial ? false : undefined}
      description={t("ค่าเริ่มมาจากแบบตัด · เปลี่ยนที่นี่ = เฉพาะใบนี้ · ชิ้นสีพื้นไม่ต้องวางบนผ้า", "Defaults come from the pattern · changes here apply to this bag only · plain-colour pieces aren't placed on the fabric")}
      footer={<div className="flex w-full justify-end"><button type="button" onClick={onClose} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700">{t("เสร็จ", "Done")}</button></div>}>
      <div className="space-y-3 text-sm">
        {groups.length > 0 && (
          <div>
            <div className="mb-1 text-xs font-medium text-slate-600">{t("กลุ่มวัสดุ — เปลี่ยนสีทั้งกลุ่มเฉพาะใบนี้", "Material groups — recolour a whole group for this bag")}</div>
            <div className="space-y-1">
              {groups.map((g) => {
                const ov = bag.groups?.[g.key], v = ov ?? g;
                const n = pieces.filter((p) => { const f = bag.fills?.[p.id] ?? p.fill; return f?.kind === "group" && f.group === g.key; }).length;
                return (
                  <div key={g.key} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 px-2 py-1 text-xs">
                    <span className={ro ? "pointer-events-none" : ""}><ColorInput value={v.color} onChange={(c) => /^#[0-9a-f]{6}$/i.test(c) && setGroup(g.key, c.toLowerCase())} swatches={swatches} allowText={false} /></span>
                    <b>{g.name}</b><span className="text-slate-500">{t("สี", "colour ")}{v.th ?? ""}{v.material ? ` · ${v.material.name}` : ""} · {n} {t("ชิ้น", "pcs")}</span>
                    {ov ? (!ro && <button type="button" onClick={() => setGroup(g.key, null)} className="text-[11px] text-indigo-600 hover:underline">{t("กลับไปตามแบบตัด", "Back to pattern default")}</button>) : <span className="text-[11px] text-slate-400">{t("ตามแบบตัด", "Pattern default")}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {pieces.map((p) => {
            const own = bag.fills?.[p.id];
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-2 px-2 py-1.5">
                <span className="w-28 shrink-0 truncate text-xs font-medium" title={p.name}>{p.name}{p.count > 1 ? ` ×${p.count}` : ""}</span>
                <FillEditor value={(() => { const raw = own ?? p.fill; return raw?.kind === "group" ? fillOf(bag, p, groups) : raw ?? { kind: "fabric" as const }; })()} groups={groups} ro={ro} compact inherited={!own} onChange={(f) => setFill(p.id, f)} onEyedrop={() => onEyedrop(p.id)} noMaterial={noMaterial} />
                {own && !ro && <button type="button" onClick={() => setFill(p.id, null)} className="text-[11px] text-indigo-600 hover:underline">{t("กลับไปตามแบบตัด", "Back to pattern default")}</button>}
              </div>
            );
          })}
        </div>
        <div>
          <div className="mb-1 text-xs font-medium text-slate-600">{t("สีอะไหล่ (หัวซิป · ห่วง · ตัวล็อก)", "Hardware colour (zip pulls · rings · clasps)")}</div>
          <HardwareEditor value={hw} ro={ro} inherited={!bag.hardware} onChange={(h) => onChange({ hardware: h ?? undefined })} />
          {bag.hardware && !ro && <button type="button" onClick={() => onChange({ hardware: undefined })} className="mt-1 text-[11px] text-indigo-600 hover:underline">{t("กลับไปตามแบบตัด", "Back to pattern default")}</button>}
          <div className="mb-1 mt-3 text-xs font-medium text-slate-600">{t("สีเพ้นท์ขอบ (ทาขอบหนัง / ขอบชิ้น)", "Edge paint colour")}</div>
          <HardwareEditor value={bag.edge ?? null} ro={ro} set="edge" fallbackEn="edge paint" onChange={(h) => onChange({ edge: h ?? undefined })} />
        </div>
      </div>
    </ERPModal>
  );
}

/** แถบสีที่ส่งให้ AI (ชิ้นสีพื้น + อะไหล่) */
export function BagColorSummary({ bag, pieces, defaults, groups, letters }: { bag: LayBag; pieces: LayPiece[]; defaults: { hardware?: LayHardware | null } | null | undefined; groups: LayGroup[]; letters: Map<string, string> }) {
  const all = pieces.map((p) => ({ p, f: fillOf(bag, p, groups) })).filter((x): x is { p: LayPiece; f: Extract<LayFill, { kind: "plain" }> } => x.f.kind === "plain");
  // ข้อ 1: กลุ่มเดียวกัน (หรือสี+วัตถุดิบเดียวกัน) รวมเป็นบรรทัดเดียว
  const plain: { p: LayPiece; f: Extract<LayFill, { kind: "plain" }>; names: string[]; letters: string[] }[] = [];
  for (const x of all) {
    const k = x.f.group ?? `${x.f.color}|${x.f.material?.id ?? ""}`;
    const hit = plain.find((y) => (y.f.group ?? `${y.f.color}|${y.f.material?.id ?? ""}`) === k);
    if (hit) { hit.names.push(x.p.name); hit.letters.push(letters.get(x.p.id) ?? ""); } else plain.push({ ...x, names: [x.p.name], letters: [letters.get(x.p.id) ?? ""] });
  }
  const hw = hardwareOf(bag, defaults);
  const edge = bag.edge ?? null;
  if (!plain.length && !hw && !edge) return null;
  return (
    <div className="space-y-0.5 pl-4 text-[11px] text-slate-600">
      {plain.map(({ p, f, names, letters: ls }) => (
        <div key={p.id} className="flex items-center gap-1.5">
          <span className="h-3 w-3 shrink-0 rounded-full border border-slate-300" style={{ background: f.color }} />
          <b className="text-indigo-700">{ls.filter(Boolean).join(",")}</b> {f.group ? `${groups.find((g) => g.key === f.group)?.name ?? ""} · ` : ""}{names.join(", ")} · สี{f.th ?? ""} <span className="text-slate-400">({f.en ?? ""} {f.color})</span>{f.material ? ` · ${f.material.name}` : ""}
        </div>
      ))}
      {hw && (
        <div className="flex items-center gap-1.5">
          <span className="h-3 w-3 shrink-0 rounded-full border border-slate-300" style={{ background: hw.color }} />
          <b>อะไหล่</b> {hw.th} <span className="text-slate-400">({hw.en})</span>
        </div>
      )}
      {edge && (
        <div className="flex items-center gap-1.5">
          <span className="h-3 w-3 shrink-0 rounded-full border border-slate-300" style={{ background: edge.color }} />
          <b>สีเพ้นท์ขอบ</b> {edge.th} <span className="text-slate-400">({edge.en} {edge.color})</span>
        </div>
      )}
    </div>
  );
}

/** รูปที่ GPT สร้าง: วาง/ลาก/เลือกไฟล์ · ดาว = รูปหลัก · × ลบ */
export function GptResults({ bag, editable, upload, onChange, compact }: { bag: LayBag; editable: boolean; upload: (f: File) => Promise<string | null>; onChange: (r: LayResult[] | undefined, msg?: string) => void;
  /** แบบแถวเดียวในแถบล่างของกระดานวาง (ช่อง + · "วาง Ctrl+V") */ compact?: boolean }) {
  const t = useT();
  const list = bag.results ?? [];
  const fileRef = useRef<HTMLInputElement>(null);
  const add = async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith("image/")).slice(0, Math.max(0, MAX_RESULTS - list.length));
    if (!imgs.length) return;
    const next = [...list];
    for (const f of imgs) { const k = await upload(f); if (k) next.push({ key: newId("r"), image: k, at: new Date().toISOString(), ...(next.length ? {} : { star: true }) }); }
    onChange(next, t(`เพิ่มรูปจาก GPT ${next.length - list.length} รูปแล้ว (กดบันทึกแผน)`, `Added ${next.length - list.length} GPT image(s) — save the plan`));
  };
  const drop = useFileDrop((fs) => void add(fs), { accept: "image/", disabled: !editable || list.length >= MAX_RESULTS, folders: false });
  return (
    <div {...drop.zone(`gpt-${bag.key}`)} className={compact ? `flex min-w-0 flex-1 items-center gap-2 rounded-md ${drop.over === `gpt-${bag.key}` ? "bg-indigo-50 ring-2 ring-indigo-300" : ""}` : `ml-4 rounded-lg border border-dashed p-1.5 ${drop.over === `gpt-${bag.key}` ? "border-indigo-400 bg-indigo-50" : "border-slate-200"}`}>
      {!compact && <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500"><span>{t("รูปที่ GPT สร้าง", "GPT images")} {list.length ? `(${list.length})` : ""}</span>{editable && <span>{t("วาง Ctrl+V · ลากมาวาง", "Paste Ctrl+V · drag & drop")}</span>}</div>}
      <div className={compact ? "flex items-center gap-1.5 overflow-x-auto" : "flex flex-wrap gap-1.5"}>
        {list.map((r) => (
          <div key={r.key} className={`group relative ${compact ? "h-11 w-14 shrink-0" : "h-14 w-14"} overflow-hidden rounded-md border border-slate-200 bg-slate-50`}>
            <a href={imgUrl(r.image) ?? "#"} target="_blank" rel="noreferrer" title={t("ดูรูปใหญ่", "View large")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imgUrl(r.image, 160) ?? ""} alt={t("รูปจาก GPT", "GPT image")} className="h-full w-full object-cover" />
            </a>
            {editable && <>
              <button type="button" onClick={() => onChange(list.map((x) => ({ ...x, star: x.key === r.key ? true : undefined })))} title={t("ตั้งเป็นรูปที่ชอบ (รูปหลัก)", "Mark as favourite (main image)")}
                className={`absolute left-0.5 top-0.5 h-5 w-5 rounded bg-white/90 text-[11px] ${r.star ? "text-amber-500" : "text-slate-400 opacity-0 group-hover:opacity-100"}`}><Icon name="star" /></button>
              <button type="button" onClick={() => onChange(list.filter((x) => x.key !== r.key).length ? list.filter((x) => x.key !== r.key) : undefined, t("ลบรูปแล้ว", "Image removed"))} aria-label={t("ลบรูปนี้", "Delete this image")}
                className="absolute right-0.5 top-0.5 h-5 w-5 rounded bg-white/90 text-[11px] text-rose-500 opacity-0 group-hover:opacity-100">×</button>
            </>}
            {!editable && r.star && <span className="absolute left-0.5 top-0.5 text-[11px] text-amber-500"><Icon name="star" /></span>}
          </div>
        ))}
        {editable && list.length < MAX_RESULTS && (
          <button type="button" onClick={() => fileRef.current?.click()} className={`flex ${compact ? "h-11 w-14 shrink-0" : "h-14 w-14"} items-center justify-center rounded-md border border-dashed border-slate-300 text-slate-400 hover:bg-slate-50`} aria-label={t("เพิ่มรูปจาก GPT", "Add GPT image")}><Icon name="plus" /></button>
        )}
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; void add(fs); }} />
      </div>
      {compact && editable && <span className="flex-1 whitespace-nowrap text-[11px] text-slate-400">{t("วาง Ctrl+V", "Paste Ctrl+V")}</span>}
    </div>
  );
}
