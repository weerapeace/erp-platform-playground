"use client";
/** เลือกไฟล์รูปวาด → แยกชั้น (PSD ใหญ่ถอดทีละชั้นในเครื่อง ไม่อัปขึ้นเว็บ) · ไฟล์ที่ซ่อนชุดแยกชั้นไว้ในกลุ่ม = ให้เลือกชุด */
import { useEffect, useRef, useState } from "react";
import { FileDropHint, useFileDrop } from "@/components/file-drop";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { imagesToLayers, isDrawing, psdToLayers, readPsdHead, type PsdHead } from "@/lib/puppet2d/images";
import { countSets, suggestSet, type PieceSet } from "@/lib/puppet2d/psd-pieces";
import { isPsdFile } from "@/lib/psd-layers";
import { btnLine, btnMain, card } from "./ui";

export type Imported = { name: string; w: number; h: number; got: Awaited<ReturnType<typeof imagesToLayers>>["got"] };

export function ImportModal({ initial, title, onClose, onDone }: { initial?: File[]; title: string; onClose: () => void; onDone: (r: Imported) => void }) {
  const t = useT();
  const inp = useRef<HTMLInputElement>(null);
  const [head, setHead] = useState<PsdHead | null>(null), [set, setSet] = useState<PieceSet>("visible");
  const [busy, setBusy] = useState<string | null>(null), [pct, setPct] = useState(0), [err, setErr] = useState<string | null>(null);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const finish = async (name: string, job: () => Promise<{ w: number; h: number; got: Imported["got"] }>) => {
    setBusy(t("กำลังแยกชั้น…", "Splitting layers…")); setPct(0); setErr(null);
    try {
      const r = await job(); if (!alive.current) return;
      if (!r.got.length) { setErr(t("ไม่พบชั้นที่มีรูปในไฟล์นี้", "No layers with artwork in this file")); return; }
      onDone({ name, ...r });
    } catch (e) { if (alive.current) setErr(`${t("แยกชั้นไม่สำเร็จ", "Couldn't split the layers")}: ${(e as Error).message}`); } finally { if (alive.current) setBusy(null); }
  };
  const pick = async (files: File[]) => {
    const fs = files.filter(isDrawing); setErr(null); setHead(null);
    if (!fs.length) { setErr(t("รับไฟล์ PSD, PNG, WebP หรือ JPG", "Use PSD, PNG, WebP or JPG files")); return; }
    const psd = fs.find((f) => isPsdFile(f));
    if (!psd) { await finish(fs[0].name.replace(/\.[^.]+$/, ""), () => imagesToLayers(fs)); return; }
    setBusy(t("กำลังเปิดไฟล์ PSD…", "Opening the PSD…"));
    try {
      const h = await readPsdHead(psd); if (!alive.current) return;
      const n = countSets(h.pieces), s = suggestSet(h.pieces); setSet(s); setBusy(null);
      if (n.visible && n.hidden) setHead(h);   // มี 2 ชุด → ให้เลือก
      else await finish(h.name, () => psdToLayers(h, s, (p) => alive.current && setPct(p)));
    } catch (e) { if (alive.current) { setErr((e as Error).message); setBusy(null); } }
  };
  const first = useRef(initial);
  useEffect(() => { const f = first.current; first.current = undefined; if (f?.length) void pick(f); /* ครั้งเดียวตอนเปิด */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const drop = useFileDrop((f) => void pick(f), { disabled: !!busy });
  const n = head ? countSets(head.pieces) : null;

  return (
    <ERPModal open onClose={onClose} title={title} size="md" closeOnBackdrop={!busy}
      footer={<><button className={btnLine} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>{head && <button className={btnMain} disabled={!!busy} onClick={() => void finish(head.name, () => psdToLayers(head, set, (p) => alive.current && setPct(p)))}>{t("แยกชั้น", "Split layers")}</button>}</>}>
      <div className="space-y-3 text-[13px] text-[var(--ui-text)]">
        {!head && !busy && (
          <div {...drop.zone("psd")} className="relative">
            <button type="button" onClick={() => inp.current?.click()} className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-[var(--ui-border-strong)] px-4 py-10 hover:bg-[var(--ui-hover)]">
              <Icon name="upload" size={28} /><b>{t("ลากไฟล์ PSD มาวาง หรือกดเลือกไฟล์", "Drop a PSD here or choose a file")}</b>
              <span className="text-[12px] text-[var(--ui-text-3)]">{t("ใช้ PNG พื้นใสหลายไฟล์แทนก็ได้ (ไฟล์ละชั้น) · ไฟล์ไม่ถูกส่งขึ้นเว็บ", "Several transparent PNGs work too, one per layer. Files stay on this device.")}</span>
            </button>
            <FileDropHint show={drop.over === "psd"} label={t("วางไฟล์", "Drop the file")} />
          </div>
        )}
        <input ref={inp} type="file" multiple accept=".psd,image/png,image/webp,image/jpeg" className="hidden" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) void pick(f); }} />
        {busy && <div className="py-8 text-center" role="status"><div className="mb-2">{busy} {pct > 0 && `${Math.round(pct * 100)}%`}</div><div className="mx-auto h-2 max-w-xs overflow-hidden rounded bg-[var(--ui-raised)]"><div className="h-full bg-[var(--ui-accent)]" style={{ width: `${Math.round(pct * 100)}%` }} /></div></div>}
        {head && n && !busy && (
          <fieldset className="space-y-2">
            <legend className="mb-2">{t("ไฟล์นี้มีชั้น 2 ชุด จะใช้ชุดไหน", "This file has two sets of layers. Which one?")}</legend>
            {([["hidden", n.hidden, t("ชุดที่ซ่อนอยู่ในกลุ่ม", "Hidden inside a group"), t("แยกเป็นชิ้น เหมาะกับการขยับ", "Separate pieces, best for moving")], ["visible", n.visible, t("ชุดที่มองเห็นอยู่", "Currently visible"), n.visible <= 2 ? t("ภาพรวมเป็นแผ่นเดียว ต้องตัดชิ้นเอง", "A flattened picture. You would have to cut it.") : t("ตามที่เห็นใน Photoshop", "As shown in Photoshop")]] as const).map(([k, c, a, b]) => (
              <label key={k} className={`${card} flex cursor-pointer items-center gap-3 p-3 ${set === k ? "outline outline-2 outline-[var(--ui-accent)]" : ""}`}><input type="radio" name="psd-set" checked={set === k} onChange={() => setSet(k)} /><span><b>{a} · {c} {t("ชั้น", "layers")}</b><br /><span className="text-[12px] text-[var(--ui-text-3)]">{b}</span></span></label>
            ))}
          </fieldset>
        )}
        {err && <div role="alert" className="rounded-lg bg-[var(--ui-danger-bg)] p-3 text-[var(--ui-text)]">{err}</div>}
      </div>
    </ERPModal>
  );
}
