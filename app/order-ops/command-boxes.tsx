"use client";

// ============================================================
// กล่องตั้งค่าต่อคำสั่งในป๊อปคำสั่งพิเศษ — รอบ 2 (เจ้าของเลือก widget 2026-11-25 ข้อ 1-6)
//   ChoiceBox   ห่อ/การ์ดแทรก/สติกเกอร์: ตัวเลือกแยกกลุ่ม + คงเหลือวัสดุ (ตัวเลือกผูก SKU → สต๊อกกลาง lib/sku-stock)
//   SpecialWrapPanel  ห่อพิเศษ (สินค้ารหัสขึ้นต้นตามที่ตั้ง เช่น GIFT01): รูป + วัสดุ (Set บรรจุภัณฑ์กลางของหน้าแพ็ก) + วิธีห่อ
//   CardBox     การ์ด: ข้อความจากหมายเหตุ + เลือกแม่แบบ (การ์ดธรรมดาเห็นแม่แบบธรรมดา · การ์ดพิเศษเห็นแม่แบบที่ติ๊กพิเศษ)
//               + ตัวอย่างสด ลากข้อความ/เพิ่มข้อความได้ (CardQuickEdit) + "ออกแบบเต็ม" โหลดตัวออกแบบตอนกดเท่านั้น (รอบ 5)
//               → บันทึกคำสั่ง = สร้าง/อัปเดตการ์ดของออเดอร์ (ผ่าน saveCards)
//   PhraseBox   แก้ไซส์เข็มขัด: ข้อความลัด "{n}" ตัวเลข "{u}" หน่วย
//   SwapBox     เปลี่ยนสินค้า: SKU รุ่นเดียวกันก่อน (ตัวเดารหัสเดียวกับหน้าแพ็ก) + เลือก SKU รุ่นอื่น (SkuPicker กลาง)
// ข้อมูล: /api/order-ops?t=ins_context · ?t=stock · /api/order-gift-cards (การ์ด/แม่แบบ)
// 2 ภาษา (2026-12-12): ข้อความหน้าจอ t()/tr() · ชื่อตัวเลือกที่ตั้งเอง = label_en ผ่าน optText/labelText (./shared)
// ============================================================

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { CardPreview, CardQuickEdit, useCardFonts } from "@/components/card-designer/preview";
import { CardTemplatePicker } from "@/components/card-designer/template-picker";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { PHRASE_UNITS, choiceGroups, fillPhrase, phraseNeeds, phrasesOf, type CommandDetail } from "@/lib/order-ops";
import { acceptsMessage, fillTexts, foldLine, groupTemplates, hasOwnContent, hasRole, isFolded, isSpecialTemplate, roleLook, roleTexts, stepRoleScale, suggestMessages, withRoleLook, type CardDoc } from "@/lib/gift-card-design";
import { CardFitNote, fitDoc, useFitTick } from "@/components/card-designer/fit";
import { lockManualSize, messageBaseSize, unlockSize } from "@/lib/gift-card-fit";
import { CardFontBar } from "@/components/card-designer/font-bar";
import { EmbedModal } from "@/components/embed-modal";
import { inputCls, labelText, optText, opsJson, type OptionRow } from "./shared";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { CardPhrasePicker } from "./card-phrase-picker";
import dynamic from "next/dynamic";
// Set บรรจุภัณฑ์ต่อรุ่น (ของกลางหน้าแพ็ก) หนัก — โหลดเฉพาะตอนกด "ตั้งวัสดุ + วิธีห่อ"
// ตัวออกแบบการ์ดเต็ม (ย่อ/หมุน/รูป/สติ๊กเกอร์) หนัก — โหลดเฉพาะตอนกด "ออกแบบเต็ม" (เจ้าของเลือก รอบ 5 ข้อ 2)
const CardDesignerAny = dynamic(() => import("@/components/card-designer").then((m) => m.CardDesignerAny), { ssr: false, loading: () => <p className="py-10 text-center text-sm text-slate-400">{tr("กำลังโหลดตัวออกแบบ…", "Loading the designer…")}</p> });
const ParentPackingTab = dynamic(() => import("@/components/packing-station/packaging").then((m) => m.ParentPackingTab), { ssr: false });

const LOW_STOCK = 5;
const stockText = (n: number | null | undefined) => (n == null ? null : n <= 0 ? { t: tr("หมด", "Out"), c: "text-rose-600" } : n <= LOW_STOCK ? { t: tr(`เหลือ ${n} · ใกล้หมด`, `${n} left · low`), c: "text-rose-600" } : { t: tr(`เหลือ ${n}`, `${n} left`), c: "text-emerald-700" });
/** ชื่อกลุ่มตั้งต้น (เก็บเป็นไทยในฐานข้อมูล) */
const groupText = (g: string) => (g === "แบบ" ? tr("แบบ", "Style") : g);
const optExtra = (o: OptionRow | undefined) => ((o as OptionRow & { extra?: Record<string, string> } | undefined)?.extra ?? {}) as { sku_id?: string; sku_code?: string; template_group?: string };

/** คงเหลือของ SKU วัสดุ (สต๊อกกลาง) */
export function useMaterialStock(skuIds: string[]): Record<string, number> {
  const [m, setM] = useState<Record<string, number>>({});
  const key = [...new Set(skuIds)].sort().join(",");
  useEffect(() => {
    if (!key) return;
    opsJson<{ stock: Record<string, number> }>(`/api/order-ops?t=stock&ids=${key}`).then((r) => setM(r.stock)).catch(() => {});
  }, [key]);
  return m;
}

export function ChoiceBox({ command, options, detail, onChange }: { command: string; options: OptionRow[]; detail: CommandDetail; onChange: (p: Partial<CommandDetail>) => void }) {
  const t = useT();
  const groups = choiceGroups(options, command, detail.choice ?? {});
  const optOf = (group: string, label: string) => options.find((o) => o.kind === "command_choice" && o.label === label && (String(o.value ?? "").split("|")[1] || "แบบ") === group && String(o.value ?? "").split("|")[0] === command);
  const skuIds = groups.flatMap((g) => g.items.map((it) => optExtra(optOf(g.group, it)).sku_id).filter((x): x is string => !!x));
  const stock = useMaterialStock(skuIds);
  if (!groups.length) return <p className="text-xs text-slate-500">{t("ยังไม่มีตัวเลือกของคำสั่งนี้ — หัวหน้าเพิ่มได้ที่ ตั้งค่า › จัดการคำสั่ง › ตัวเลือก · พิมพ์รายละเอียดด้านล่างได้", "This command has no choices yet — a lead can add them in Settings › Manage commands › Choices · you can type details below")}</p>;
  return (
    <div className="flex flex-wrap gap-3">
      {groups.map((g) => (
        <div key={g.group}>
          <div className="mb-1 text-xs text-slate-500">{groupText(g.group)}</div>
          <div className="flex flex-wrap gap-1">
            {g.items.map((it) => {
              const ex = optExtra(optOf(g.group, it));
              const st = ex.sku_id ? stockText(stock[ex.sku_id] ?? null) : null;
              const on = detail.choice?.[g.group] === it;
              return (
                <button key={it} type="button" onClick={() => onChange({ choice: { ...(detail.choice ?? {}), [g.group]: on ? "" : it } })}
                  className={`flex min-w-[64px] flex-col items-start rounded-md border px-2.5 py-1 text-left text-xs ${on ? "border-sky-400 bg-sky-50 text-sky-700" : "border-slate-200 bg-white text-slate-700"}`}>
                  <span>{optText(optOf(g.group, it), it)}</span>
                  {st ? <span className={`text-[10px] ${st.c}`}>{st.t}</span> : ex.sku_id ? <span className="text-[10px] text-slate-400">…</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

type Special = { parent_id: string; code: string | null; name: string | null; image_key: string | null; items: { sku_code: string | null; qty: number }[]; set_name: string | null; materials: { sku_id: string; code: string | null; name: string | null; image_key: string | null; qty: number; on_hand: number | null }[]; how_to: string | null; flags: string[] };

/** ห่อพิเศษของออเดอร์ (ถ้ามี) — โชว์บนสุดของป๊อป */
export function SpecialWrapPanel({ orderId }: { orderId: string | null }) {
  const t = useT();
  const [list, setList] = useState<Special[]>([]);
  useEffect(() => {
    if (!orderId) { setList([]); return; }
    opsJson<{ special: Special[] }>(`/api/order-ops?t=ins_context&order=${orderId}`).then((r) => setList(r.special ?? [])).catch(() => setList([]));
  }, [orderId]);
  if (!list.length) return null;
  return (
    <div className="space-y-2">
      {list.map((s) => (
        <div key={s.parent_id} className="rounded-lg border border-pink-200 bg-pink-50/50 p-3">
          <div className="mb-2 flex flex-wrap items-center gap-1.5 text-sm font-medium text-pink-800"><Icon name="gift" className="h-4 w-4" /> {t("ห่อพิเศษ", "Special wrap")} {s.code} <span className="text-xs font-normal text-pink-700">{s.items.map((i) => `${i.sku_code}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(" · ")}</span></div>
          <div className="flex gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {s.image_key ? <img src={r2ImageUrl(s.image_key, 200) ?? ""} alt="" className="h-20 w-20 shrink-0 rounded-md object-cover" /> : <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md bg-white text-[11px] text-slate-400">{t("ไม่มีรูป", "No photo")}</div>}
            <div className="min-w-0 flex-1 space-y-1 text-xs">
              {s.materials.length ? (
                <div className="flex flex-wrap gap-1">
                  {s.materials.map((m) => { const st = stockText(m.on_hand); return <span key={m.sku_id} className="rounded-md border border-pink-200 bg-white px-2 py-0.5">{m.name ?? m.code} ×{m.qty}{st && <span className={`ml-1 ${st.c}`}>({st.t})</span>}</span>; })}
                </div>
              ) : <p className="text-amber-700">{t("ยังไม่ได้ตั้งวัสดุที่ใช้ — ตั้งได้ที่ ตั้งค่า › ห่อพิเศษ", "Materials not set yet — set them in Settings › Special wrap")}</p>}
              {s.flags.length > 0 && <div className="flex flex-wrap gap-1">{s.flags.map((f) => <span key={f} className="rounded bg-amber-100 px-1.5 text-[11px] text-amber-800">{f}</span>)}</div>}
              {s.how_to ? <p className="whitespace-pre-line text-slate-700">{t("วิธีห่อ:", "How to wrap:")} {s.how_to}</p> : <p className="text-slate-400">{t("ยังไม่ได้เขียนวิธีห่อ", "No wrapping steps yet")}</p>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function PhraseBox({ command, options, detail, onChange }: { command: string; options: OptionRow[]; detail: CommandDetail; onChange: (p: Partial<CommandDetail>) => void }) {
  const tt = useT();
  const phrases = phrasesOf(options, command);
  const [tpl, setTpl] = useState<string | null>(null);
  const [n, setN] = useState("");
  const [u, setU] = useState<string>(PHRASE_UNITS[0]);
  const pick = (t: string, nn = n, uu = u) => { setTpl(t); onChange({ text: fillPhrase(t, { n: nn, u: uu }) }); };
  const need = tpl ? phraseNeeds(tpl) : { n: false, u: false };
  return (
    <div className="space-y-2">
      {phrases.length > 0 && <div className="flex flex-wrap gap-1">{phrases.map((p) => <button key={p} type="button" onClick={() => pick(p)} className={`rounded-full border px-2.5 py-1 text-xs ${tpl === p ? "border-sky-400 bg-sky-50 text-sky-700" : "border-slate-200 bg-white text-slate-600"}`}>{fillPhrase(p, { n: "", u: "" }).replace(/\bx\b/, "x")}</button>)}</div>}
      {tpl && (need.n || need.u) && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {need.n && <input value={n} onChange={(e) => { setN(e.target.value); pick(tpl, e.target.value, u); }} inputMode="decimal" placeholder={tt("ตัวเลข", "Number")} className="h-8 w-20 rounded-lg border border-slate-300 px-2" autoFocus />}
          {need.u && <div className="flex gap-1">{PHRASE_UNITS.map((x) => <button key={x} type="button" onClick={() => { setU(x); pick(tpl, n, x); }} className={`rounded-md border px-2 py-1 text-xs ${u === x ? "border-sky-400 bg-sky-50 text-sky-700" : "border-slate-200 text-slate-600"}`}>{x}</button>)}</div>}
        </div>
      )}
      <input value={detail.text ?? ""} onChange={(e) => onChange({ text: e.target.value })} placeholder={tt("รายละเอียดคำสั่ง (กดข้อความลัดด้านบน หรือพิมพ์เอง)", "Command details (tap a shortcut above or type)")} className={inputCls} />
      {!phrases.length && <p className="text-[11px] text-slate-400">{tt("ยังไม่มีข้อความลัด — หัวหน้าเพิ่มได้ที่ ตั้งค่า › จัดการคำสั่ง", "No shortcuts yet — a lead can add them in Settings › Manage commands")}</p>}
    </div>
  );
}

type Sib = { id: string; code: string | null; name: string | null; color: string | null; image_key: string | null; on_hand: number | null };
export function SwapBox({ fromSku, detail, onChange }: { fromSku: string; detail: CommandDetail; onChange: (p: Partial<CommandDetail>) => void }) {
  const t = useT();
  const [sibs, setSibs] = useState<Sib[] | null>(null);
  const [other, setOther] = useState(false);
  useEffect(() => {
    if (!fromSku.trim()) { setSibs([]); return; }
    setSibs(null);
    opsJson<{ siblings: Sib[] }>(`/api/order-ops?t=ins_context&sku=${encodeURIComponent(fromSku)}`).then((r) => setSibs(r.siblings ?? [])).catch(() => setSibs([]));
  }, [fromSku]);
  return (
    <div className="space-y-1.5">
      <div className="text-xs text-slate-500">{t("จาก", "From")} <span className="font-mono">{fromSku || "-"}</span> → {t("เปลี่ยนเป็น", "change to")}{detail.sku_code ? <b className="ml-1 font-mono text-sky-700">{detail.sku_code}</b> : null}</div>
      {sibs === null ? <p className="text-xs text-slate-400">{t("กำลังหา SKU ในรุ่นเดียวกัน…", "Finding SKUs of the same model…")}</p> : sibs.length ? (
        <div className="flex flex-wrap gap-1">
          {sibs.map((s) => {
            const st = stockText(s.on_hand); const on = detail.sku_id === s.id;
            return (
              <button key={s.id} type="button" onClick={() => onChange(on ? { sku_id: "", sku_code: "" } : { sku_id: s.id, sku_code: s.code ?? "" })} className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-left text-xs ${on ? "border-sky-400 bg-sky-50" : "border-slate-200 bg-white"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {s.image_key && <img src={r2ImageUrl(s.image_key, 80) ?? ""} alt="" className="h-7 w-7 rounded object-cover" />}
                <span className="flex flex-col"><span className="font-mono">{s.code}</span><span className="text-[10px] text-slate-500">{s.color ?? ""}{st ? <span className={`ml-1 ${st.c}`}>{st.t}</span> : null}</span></span>
              </button>
            );
          })}
        </div>
      ) : <p className="text-xs text-slate-400">{t("ไม่พบรุ่นของ SKU นี้ — เลือก SKU รุ่นอื่นด้านล่าง", "No model found for this SKU — pick another SKU below")}</p>}
      {other || !sibs?.length ? (
        <SkuPicker value={detail.sku_id && !sibs?.some((s) => s.id === detail.sku_id) ? ({ id: detail.sku_id, code: detail.sku_code ?? "", name: detail.sku_code ?? "" } as SkuPickerValue) : null} onChange={(v) => onChange({ sku_id: v?.id ?? "", sku_code: v?.code ?? "" })} placeholder={t("เลือก SKU รุ่นอื่น...", "Pick another SKU...")} />
      ) : <button type="button" onClick={() => setOther(true)} className="inline-flex items-center gap-1 text-xs text-sky-700 hover:underline"><Icon name="search" className="h-3.5 w-3.5" /> {t("เลือก SKU รุ่นอื่น", "Pick another SKU")}</button>}
    </div>
  );
}

type Tpl = { id: string; name: string; doc: CardDoc; builtin: boolean; is_special?: boolean | null; group?: string | null; sort_order?: number; replaces_builtin?: string | null };
/** ที่ป๊อปใช้ตอนบันทึก: การ์ดของคำสั่งนี้ (สร้าง/อัปเดต) */
export type CardDraft = { cardId: string | null; baseDoc: CardDoc | null; templateId: string | null; message: string; /** การ์ดสำเร็จรูป = บันทึกหน้าตาแม่แบบตามเดิม ไม่ต้องมีข้อความ */ ready?: boolean; /** ใส่เนื้อหาเองนอกช่องข้อความลูกค้า (เพิ่มข้อความ/รูป/ถึง/จาก) = ต้องบันทึกแม้ช่องข้อความลูกค้าว่าง */ own?: boolean };

export function CardBox({ command, option, options = [], orderId, index, detail, onChange, draftRef, customerName, savedMessage, onEdited }: {
  command: string; option?: OptionRow; options?: OptionRow[]; orderId: string | null; index: number; detail: CommandDetail; onChange: (p: Partial<CommandDetail>) => void;
  /** ชื่อลูกค้า — เติม {ชื่อลูกค้า} ในข้อความสำเร็จรูป */ customerName?: string | null;
  /** ข้อความที่บันทึกไว้ในคำสั่ง — ยังไม่ได้แก้ = ใช้ข้อความในการ์ดจริง (อาจแก้จากหน้าการ์ดมาแล้ว) */ savedMessage?: string;
  /** หน้าตาการ์ดถูกแก้ในฟอร์ม (ยังไม่บันทึก) → ฟอร์มนับเป็น "ยังไม่บันทึก" */ onEdited?: (edited: boolean) => void;
  draftRef: React.MutableRefObject<Record<string, CardDraft>>;
}) {
  const tt = useT();
  const [aiOpts, setAiOpts] = useState<string[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState<string | null>(null);
  const [tpls, setTpls] = useState<Tpl[]>([]);
  const [card, setCard] = useState<{ id: string; doc: CardDoc; template_id: string | null; printed_at: string | null; hand_written_at: string | null } | null>(null);
  // ใบเก่าไม่ได้จำว่าเป็นการ์ดสำเร็จรูป → ดูจากการ์ดจริง (ไม่มีช่องข้อความลูกค้า = สำเร็จรูป)
  const ready = detail.ready ?? (card ? !acceptsMessage(card.doc) : false);
  const [note, setNote] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  /** หน้าตาที่แก้ในป๊อป (ย้ายข้อความ/เพิ่มข้อความ/ออกแบบเต็ม) — null = ใช้หน้าตาแม่แบบ/การ์ดเดิม */
  const [edited, setEdited] = useState<CardDoc | null>(null);
  const [full, setFull] = useState(false);
  /** หน้าการ์ดที่เปิดเป็นป๊อปอยู่ (id การ์ด) — ปิดแล้วโหลดการ์ดใหม่ */
  const [cardPage, setCardPage] = useState<string | null>(null);
  const fontTick = useFitTick();
  /** ป๊อปเลือกแม่แบบที่เปิดอยู่: false = ใส่ข้อความ · true = การ์ดสำเร็จรูป · null = ปิด */
  const [pickFor, setPickFor] = useState<boolean | null>(null);
  const toast = useToast();
  useCardFonts();
  const special = /พิเศษ/.test(command);
  const groupHint = optExtra(option).template_group;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await apiFetch(orderId ? `/api/order-gift-cards?order=${orderId}` : "/api/order-gift-cards?view=templates");
        const j = await res.json();
        if (!alive) return;
        setTpls((j.templates ?? []) as Tpl[]);
        setNote(j.note ?? null);
        const sib = (j.siblings ?? [])[index] as { id: string } | undefined;
        const cid = detail.card_id || sib?.id;
        if (cid) {
          const c = await apiFetch(`/api/order-gift-cards?id=${cid}`).then((r) => r.json());
          if (alive && c.card) setCard(c.card);
        }
      } catch { /* โหลดไม่ได้ = ใช้ช่องข้อความอย่างเดียว */ }
      finally { if (alive) setLoaded(true); }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, index]);

  // ข้อความเริ่มต้น: ที่เคยกรอก → ในการ์ดเดิม → เดาจากหมายเหตุลูกค้า
  useEffect(() => {
    if (!loaded || detail.message !== undefined) return;
    const m = card ? roleTexts(card.doc).message : suggestMessages(note)[0] ?? "";
    if (m) onChange({ message: m });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // การ์ดธรรมดา = แม่แบบธรรมดาเท่านั้น · การ์ดพิเศษ = แม่แบบที่ติ๊กพิเศษเท่านั้น (ติ๊กที่หน้าแม่แบบ · รอบ 5 ข้อ 3)
  // ใส่ข้อความ = แม่แบบที่มีช่องข้อความลูกค้า · การ์ดสำเร็จรูป = แม่แบบข้อความตายตัว (เจ้าของเลือก AB 2026-11-25)
  const poolFor = (r: boolean) => tpls.filter((t) => isSpecialTemplate(t) === special && acceptsMessage(t.doc) !== r);
  const pool = useMemo(() => poolFor(ready), [tpls, special, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickPool = useMemo(() => (pickFor === null ? [] : poolFor(pickFor)), [tpls, special, pickFor]); // eslint-disable-line react-hooks/exhaustive-deps
  const countFor = useMemo(() => ({ msg: poolFor(false).length, ready: poolFor(true).length }), [tpls, special]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => groupTemplates(pool.filter((t) => !t.builtin), pool.filter((t) => t.builtin)), [pool]);
  const defaultTpl = useMemo(() => {
    const inGroup = groupHint ? groups.find((g) => g.group === groupHint)?.items ?? [] : [];
    return (inGroup.length ? inGroup : groups.flatMap((g) => g.items))[0] ?? null;
  }, [groups, groupHint]);
  const wantId = detail.template_id || card?.template_id || "";
  const tplId = (wantId && pool.some((t) => t.id === wantId) ? wantId : "") || defaultTpl?.id || "";
  const tpl = tpls.find((t) => t.id === tplId) ?? null;
  const message = (card && detail.message !== undefined && detail.message === savedMessage && acceptsMessage(card.doc) ? roleTexts(card.doc).message : detail.message) ?? "";
  // การ์ดเดิมและไม่ได้เปลี่ยนแม่แบบ → ใช้หน้าตาเดิม (แก้ทั้งใบไว้ก็ไม่หาย) · เปลี่ยนแม่แบบ → ใช้แม่แบบใหม่
  const baseDoc = card && (!detail.template_id || detail.template_id === card.template_id) && acceptsMessage(card.doc) !== ready ? card.doc : tpl?.doc ?? null;
  // แม่แบบไม่มีช่องข้อความลูกค้า → เพิ่มช่องให้ครั้งเดียว (กันรหัสชิ้นเปลี่ยนทุกครั้งที่วาด = ลากไม่ได้)
  const base = useMemo(() => { const b0 = edited ?? baseDoc; return b0 && !ready && !hasRole(b0, "message") ? fillTexts(b0, { message: "" }) : b0; }, [edited, baseDoc, ready]);
  // ข้อความยาว = ย่อให้พอดีช่องเอง (แบบ A 2026-12-24) · การ์ดที่บันทึกไว้แล้วและยังไม่ได้แก้อะไร = คงเดิม แค่เตือนถ้าล้น
  const untouched = !!card && !edited && baseDoc === card.doc && roleTexts(card.doc).message === message;
  const working = useMemo(() => {
    if (!base || ready) return base;
    const filled = fillTexts(base, { message });
    return untouched ? filled : fitDoc(filled);
  }, [base, message, ready, untouched, fontTick]); // eslint-disable-line react-hooks/exhaustive-deps
  /** แก้หน้าตาในป๊อป — ปรับขนาดข้อความเอง = ล็อกไว้ ไม่ย่อทับ */
  const edit = (next: CardDoc) => setEdited(working ? lockManualSize(working, next) : next);
  // ชื่อแบบที่โชว์ใต้ปุ่มใหญ่: ยังใช้หน้าตาการ์ดเดิม = ชื่อแม่แบบของการ์ดเดิม (หาไม่เจอ เช่น ถูกลบ = "การ์ดเดิมของออเดอร์นี้")
  const onCardDoc = !!card && !!baseDoc && baseDoc === card.doc;
  const shownTpl = onCardDoc ? tpls.find((t) => t.id === card?.template_id) ?? null : tpl;
  const shownName = shownTpl?.name ?? (onCardDoc ? tt("การ์ดเดิมของออเดอร์นี้", "This order's existing card") : null);
  // เลือกแบบจากป๊อป (ปุ่มใหญ่ "ใส่ข้อความ" / "การ์ดสำเร็จรูป" · "เปลี่ยนแบบ") — คนละชนิดกับตอนนี้ = สลับชนิดไปด้วย
  // เปลี่ยนแล้วย้อนกลับได้จากแจ้งผลมุมจอ (คืนแบบเดิม + หน้าตาที่ลากแก้ไว้)
  const choose = (x: Tpl, r: boolean) => {
    if (r === ready && x.id === shownTpl?.id) return;
    const prev = { ready, template_id: detail.template_id ?? "", edited };
    setEdited(null);
    onChange(r === ready ? { template_id: x.id } : { ready: r, template_id: x.id });
    toast.undo(tt(`เปลี่ยนเป็นแบบ "${x.name}" แล้ว`, `Switched to "${x.name}"`), () => { setEdited(prev.edited); onChange({ ready: prev.ready, template_id: prev.template_id }); }, { label: tt("ย้อนกลับ", "Undo") });
  };
  // ฟอนต์ข้อความลูกค้า (เจ้าของเลือก 2026-12-17): เปลี่ยน = ใส่ลง edited (หน้าตาการ์ดของคำสั่งนี้) · แม่แบบไม่ถูกแก้ · ย้อนกลับได้
  const look = working ? roleLook(working) : null;
  const tplFont = (baseDoc ? roleLook(baseDoc) : null)?.font ?? null;
  const setFont = (f: string) => {
    if (!working || f === look?.font) return;
    const prev = edited;
    setEdited(withRoleLook(working, { font: f }));
    toast.undo(tt("เปลี่ยนฟอนต์ข้อความแล้ว", "Message font changed"), () => setEdited(prev), { label: tt("ย้อนกลับ", "Undo") });
  };
  // % เทียบแม่แบบ คิดจากขนาดที่ใช้จริง (รวมที่ระบบย่อให้) → กด A-/A+ ต่อจากขนาดที่เห็น
  const scale = look ? Math.round((look.size / (messageBaseSize(baseDoc) ?? look.size)) * 100) / 100 : 1;
  const setSize = (dir: 1 | -1) => {
    if (!working) return;
    const next = stepRoleScale(scale, dir);
    if (next !== scale) edit(withRoleLook(working, { scale: next / scale }));
  };
  const fromNote = useMemo(() => suggestMessages(note), [note]);
  const askAi = async () => {
    setAiBusy(true); setAiErr(null);
    try {
      const res = await apiFetch("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "ai", note: note ?? "", message }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || tr("AI ตอบไม่ได้ ลองใหม่อีกครั้ง", "AI couldn't answer. Try again."));
      setAiOpts((j.options ?? []) as string[]);
    } catch (e) { setAiErr((e as Error).message); }
    finally { setAiBusy(false); }
  };
  const chip = (on: boolean) => `rounded-full border px-2.5 py-0.5 text-[11px] ${on ? "border-sky-400 bg-sky-50 font-medium text-sky-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const sug = "rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[11px] text-violet-800 hover:bg-violet-100";

  useEffect(() => {
    draftRef.current[command] = { cardId: card?.id ?? null, baseDoc: working, templateId: tpl && !tpl.builtin ? tpl.id : null, message: ready ? "" : message, ready, own: !ready && !!edited && hasOwnContent(edited, baseDoc) };
  }, [command, card, working, tpl, message, draftRef, ready, edited, baseDoc]);
  const onEditedRef = useRef(onEdited);
  onEditedRef.current = onEdited;
  const isEdited = edited !== null;
  useEffect(() => { onEditedRef.current?.(isEdited); return () => onEditedRef.current?.(false); }, [isEdited]);

  const noPool = loaded && !pool.length;
  return (
    <div className="space-y-2">
      {/* ปุ่มใหญ่ 2 ปุ่ม (เจ้าของเลือก 2026-12-14): กด = เปิดป๊อปเลือกแบบของชนิดนั้น · ชนิดที่ใช้อยู่มีติ๊ก
          ไม่ใช้ Choice เพราะกดแล้วเปิดป๊อป (ไม่ใช่สลับค่า) และลูกศรคีย์บอร์ดของ Choice จะเปิดป๊อปเอง */}
      <div className="grid grid-cols-2 gap-2 sm:mx-auto sm:max-w-md">
        {([[false, tt("ใส่ข้อความ", "Custom message"), tt("พิมพ์ข้อความลูกค้าลงการ์ด", "Print the customer's words"), "a:pencil", countFor.msg],
          [true, tt("การ์ดสำเร็จรูป", "Ready-made card"), tt("ข้อความพิมพ์มาในตัว", "Text already printed"), "a:gift-card", countFor.ready]] as const).map(([r, label, hint, icon, n]) => {
          const on = ready === r;
          return (
            <button key={String(r)} type="button" onClick={() => setPickFor(r)} aria-pressed={on} aria-haspopup="dialog"
              className={`relative flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-2 px-2 py-3 text-center transition focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${on ? "border-sky-500 bg-sky-50 text-sky-800" : "border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50/40"}`}>
              {/* ไอคอนขยับ (เจ้าของเลือก 2026-12-14): โผล่ = เล่น 1 รอบ · ชี้/แตะปุ่ม = เล่นซ้ำ */}
              <Icon value={icon} intro size={24} className={on ? "text-sky-600" : "text-slate-400"} />
              <span className="text-sm font-semibold leading-tight">{label}</span>
              <span className="text-[11px] leading-tight text-slate-500">{hint}{loaded ? tt(` · ${n} แบบ`, ` · ${n} designs`) : ""}</span>
              {on && <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-sky-600 text-white" aria-hidden><Icon value="i:check" size={12} /></span>}
            </button>
          );
        })}
      </div>
      {noPool ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[12px] text-amber-800">
          {ready ? tt(`ยังไม่มีแม่แบบ${special ? "การ์ดพิเศษ" : "การ์ดธรรมดา"}แบบสำเร็จรูป (ข้อความตายตัว) — ออกแบบได้ที่ ตั้งค่า › แม่แบบการ์ด (แม่แบบที่ไม่มีช่อง "ข้อความจากลูกค้า")`, `No ready-made ${special ? "special" : "regular"} card template (fixed text) yet — design one in Settings › Card templates (a template without the "customer message" box)`)
            : tt(`ยังไม่มีแม่แบบ${special ? "การ์ดพิเศษ" : "การ์ดธรรมดา"} — ติ๊ก "การ์ดพิเศษ" ที่หน้าแม่แบบการ์ด (ตั้งค่า › แม่แบบการ์ด) · ตอนนี้พิมพ์ข้อความไว้ก่อนได้`, `No ${special ? "special" : "regular"} card template yet — tick "Special card" on the card template page (Settings › Card templates) · you can type the message for now`)}
        </p>
      ) : shownName && (
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
          <span className="min-w-0 flex-1 truncate text-[12px] text-slate-600" title={shownName}>
            {tt("แบบ:", "Design:")} <b className="font-semibold text-slate-800">{shownName}</b>
            {shownTpl?.group ? <span className="text-slate-400"> · {shownTpl.group === "ไม่มีกลุ่ม" ? tt("ไม่มีกลุ่ม", "No group") : shownTpl.group}</span> : null}
            {working && isFolded(working) ? <span className="text-slate-400">{tt(" · พับ", " · folded")}</span> : null}
          </span>
          <button type="button" onClick={() => setPickFor(ready)} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-sky-200 bg-white px-2.5 text-[12px] font-medium text-sky-700 hover:bg-sky-50"><Icon value="i:repeat" size={13} />{tt("เปลี่ยนแบบ", "Change design")}</button>
        </div>
      )}
      {card && detail.template_id && detail.template_id !== card.template_id && <p className="text-[11px] text-amber-700">{tt("เปลี่ยนแม่แบบ = ใช้หน้าตาแม่แบบใหม่แทนการ์ดเดิม", "New template = its look replaces the old card")}</p>}
      {pickFor !== null && (
        <CardTemplatePicker open onClose={() => setPickFor(null)} templates={pickPool} value={pickFor === ready ? (shownTpl?.id ?? null) : null} message={pickFor ? "" : message}
          onPick={(x) => choose(x, pickFor)}
          title={pickFor ? tt(`เลือกการ์ดสำเร็จรูป — ${labelText(options, "instruction_command", command)}`, `Pick a ready-made card — ${labelText(options, "instruction_command", command)}`)
            : tt(`เลือกแบบการ์ด (ใส่ข้อความ) — ${labelText(options, "instruction_command", command)}`, `Pick a card design (custom message) — ${labelText(options, "instruction_command", command)}`)}
          emptyHint={pickFor ? tt(`ยังไม่มีแม่แบบ${special ? "การ์ดพิเศษ" : "การ์ดธรรมดา"}แบบสำเร็จรูป — ออกแบบได้ที่ ตั้งค่า › แม่แบบการ์ด (แม่แบบที่ไม่มีช่อง "ข้อความจากลูกค้า")`, `No ready-made ${special ? "special" : "regular"} card template yet — design one in Settings › Card templates (a template without the "customer message" box)`)
            : tt(`ยังไม่มีแม่แบบ${special ? "การ์ดพิเศษ" : "การ์ดธรรมดา"}แบบใส่ข้อความ — ออกแบบได้ที่ ตั้งค่า › แม่แบบการ์ด`, `No ${special ? "special" : "regular"} custom-message template yet — design one in Settings › Card templates`)} />
      )}
      {ready ? (working && (
        <div>
          <CardPreview doc={working} maxHeight={200} fold={foldLine(working)} />
          <p className="mt-1 text-center text-[11px] text-slate-500">{tt("การ์ดสำเร็จรูป — ข้อความพิมพ์มาในตัว ไม่ต้องกรอก", "Ready-made card — the text is printed in, nothing to type")}</p>
        </div>
      )) : working ? (
        <CardQuickEdit doc={working} onChange={edit} message={message} onMessage={(v) => onChange({ message: v })} maxHeight={200}
          onFull={() => setFull(true)} onReset={edited ? () => setEdited(null) : undefined} />
      ) : (
        <textarea value={message} onChange={(e) => onChange({ message: e.target.value })} rows={3} placeholder={tt("ข้อความบนการ์ด", "Card message")} className={inputCls} />
      )}
      {!ready && working && <CardFitNote doc={working} onFit={() => setEdited(fitDoc(unlockSize(working)))} />}
      {!ready && working && look && (
        <CardFontBar font={look.font} templateFont={tplFont} text={message} onFont={setFont} scale={scale} onSize={setSize} />
      )}
      {!ready && (
        <div className="space-y-1.5 rounded-md bg-slate-50 p-2">
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[11px] text-slate-500">{tt("จากหมายเหตุ:", "From the note:")}</span>
            {fromNote.length ? fromNote.map((s) => <button key={s} type="button" onClick={() => onChange({ message: s })} className={sug}>{s}</button>)
              : <span className="text-[11px] text-slate-400">{note ? tt("หมายเหตุไม่ได้บอกข้อความ", "The note has no message") : tt("ไม่มีหมายเหตุ", "No note")}</span>}
            <button type="button" onClick={() => void askAi()} disabled={aiBusy} className="ml-auto inline-flex h-6 items-center gap-1 rounded-md border border-violet-200 bg-white px-2 text-[11px] text-violet-700 hover:bg-violet-50 disabled:opacity-60"><Icon name="sparkles" className="h-3.5 w-3.5" />{aiBusy ? tt("AI กำลังคิด…", "AI is thinking…") : tt("ให้ AI คิดให้ 3 แบบ", "Get 3 ideas from AI")}</button>
          </div>
          {aiErr && <p className="text-[11px] text-rose-600">{aiErr}</p>}
          {aiOpts.length > 0 && <div className="flex flex-wrap gap-1">{aiOpts.map((s) => <button key={s} type="button" onClick={() => onChange({ message: s })} className={sug}>{s}</button>)}</div>}
          <CardPhrasePicker options={options} message={message} onMessage={(v) => onChange({ message: v })} customerName={customerName} />
        </div>
      )}
      <p className="text-[11px] text-slate-500">
        {card ? <>{tt("การ์ดของออเดอร์นี้:", "This order's card:")} {card.printed_at ? <span className="text-emerald-700">{tt("พิมพ์แล้ว", "printed")}</span> : card.hand_written_at ? <span className="text-emerald-700">{tt("เขียนมือแล้ว", "handwritten")}</span> : <span className="text-rose-600">{tt("ยังไม่พิมพ์", "not printed")}</span>} · {tt("บันทึกคำสั่ง = อัปเดตการ์ดใบนี้", "saving updates this card")}</> : orderId ? tt("บันทึกคำสั่ง = สร้างการ์ดของออเดอร์นี้ให้เลย (อยู่ใน การ์ดทั้งหมด พิมพ์ได้ทันที)", "Saving creates this order's card (in All cards, ready to print)") : tt("ยังไม่ผูกออเดอร์ — บันทึกแล้วสร้างการ์ดไม่ผูกออเดอร์", "No order linked — saving creates a card without an order")}
        {/* เปิดหน้าการ์ดเป็นป๊อปในหน้านี้ (ไม่เปิดแท็บใหม่ — แอปที่ติดตั้งจะเด้งไป Chrome · เจ้าของแจ้ง 2026-12-17) */}
        {card && <button type="button" onClick={() => setCardPage(card.id)} className="ml-2 text-sky-700 hover:underline">{tt("เปิดหน้าการ์ด", "Open card")}</button>}
      </p>
      {cardPage && (
        <EmbedModal url={`/order-ops/gift-cards/edit?id=${cardPage}`} title={tt("หน้าการ์ด", "Card page")} storageKey="order-card-embed" zClass="z-[260]" portal
          onClose={() => {
            const id = cardPage; setCardPage(null);
            // แก้ในหน้าการ์ดแล้ว = ใช้หน้าตาใหม่จากหน้าการ์ด (สถานะพิมพ์/เขียนมือก็อัปเดต)
            void apiFetch(`/api/order-gift-cards?id=${id}`).then((r) => r.json()).then((c) => {
              if (!c.card) return;
              if (JSON.stringify(c.card.doc) !== JSON.stringify(card?.doc)) setEdited(null);
              setCard(c.card);
            }).catch(() => { /* โหลดไม่ได้ = ใช้ของเดิม */ });
          }} />
      )}
      {full && working && (
        <ERPModal open onClose={() => setFull(false)} title={tt(`ออกแบบการ์ด — ${labelText(options, "instruction_command", command)}`, `Design card — ${labelText(options, "instruction_command", command)}`)} size="xl" storageKey="order-ops-card-full" zIndex={70}
          footer={<div className="flex w-full items-center gap-2"><span className="flex-1 text-[11px] text-slate-500">{tt("แก้แล้วมีผลกับการ์ดของคำสั่งนี้ · บันทึกจริงตอนกด \"บันทึก\" ในป๊อปคำสั่ง", "Changes apply to this command's card · saved when you press \"Save\" in the order popup")}</span><button type="button" onClick={() => setFull(false)} className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700">{tt("เสร็จ", "Done")}</button></div>}>
          <CardDesignerAny value={working} onChange={(d) => { edit(d); const m = roleTexts(d).message; if (m !== message) onChange({ message: m }); }} height={460} />
        </ERPModal>
      )}
    </div>
  );
}

/** ตอนบันทึกคำสั่ง: สร้าง/อัปเดตการ์ดของคำสั่งการ์ดทุกข้อ → คืน card_id ต่อคำสั่ง (ไม่มีเนื้อหาเลย + ไม่มีการ์ดเดิม = ข้าม) */
export async function saveCards(drafts: Record<string, CardDraft>, commands: string[], orderId: string | null, orderNo: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const c of commands) {
    const d = drafts[c];
    if (!d || !d.baseDoc || (!d.message.trim() && !d.cardId && !d.ready && !d.own)) continue;
    const doc = d.ready ? d.baseDoc : fillTexts(d.baseDoc, { message: d.message });
    const res = await apiFetch("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "save_card", id: d.cardId ?? undefined, doc, template_id: d.templateId, ...(d.cardId ? {} : orderId ? { platform_order_id: orderId } : { order_no: orderNo }) }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || tr("บันทึกการ์ดไม่สำเร็จ", "Couldn't save the card"));
    out[c] = String(j.id ?? d.cardId);
  }
  return out;
}

/** ref ของร่างการ์ดในป๊อป */
export const useCardDrafts = () => useRef<Record<string, CardDraft>>({});

/**
 * ตั้งค่า › ห่อพิเศษ — รหัสสินค้าห่อพิเศษ (เช่น GIFT01 · เพิ่มได้) + ต่อรุ่น: รูป · วัสดุที่ใช้ · วิธีห่อ
 *   วัสดุ/ป้าย/วิธีห่อ = ของกลาง ParentPackingTab (Set บรรจุภัณฑ์ของหน้าแพ็ก · โน้ตตอนแพ็ค = วิธีห่อ) ไม่เก็บซ้ำ
 *   ซ่อนรหัส = ไม่นับเป็นห่อพิเศษ (กดเปิดใช้กลับได้ · ไม่ลบจริง)
 */
export function SpecialWrapSettings({ options, onChanged, hideTitle = false }: { options: OptionRow[]; onChanged: () => void; /** อยู่ใน SectionBlock ที่มีหัวข้อแล้ว (หน้าตั้งค่า) */ hideTitle?: boolean }) {
  const t = useT();
  const [code, setCode] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [parents, setParents] = useState<{ id: string; code: string | null; name: string | null; image_key: string | null; has_set: boolean; has_note: boolean }[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const rows = options.filter((o) => o.kind === "special_wrap");
  const key = rows.map((r) => r.label).join(",");
  useEffect(() => {
    if (!key) { setParents([]); return; }
    opsJson<{ parents: typeof parents }>(`/api/order-ops?t=parents&codes=${encodeURIComponent(key)}`).then((r) => setParents(r.parents)).catch(() => {});
  }, [key]);
  const add = async () => {
    const c = code.trim().toUpperCase();
    if (!c) return;
    try { await opsJson("/api/order-ops", { method: "POST", body: JSON.stringify({ t: "options", kind: "special_wrap", label: c, sort_order: rows.length + 1 }) }); setCode(""); setErr(null); onChanged(); }
    catch (e) { setErr((e as Error).message); }
  };
  const toggle = async (o: OptionRow) => {
    try { await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "options", id: o.id, patch: { is_active: !o.is_active } }) }); onChanged(); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <section>
      {!hideTitle && <h2 className="text-base font-semibold text-slate-800">{t("ห่อพิเศษ", "Special wrap")}</h2>}
      <p className="mb-2 text-[12px] text-slate-500">{t("ออเดอร์ที่มีสินค้ารหัสขึ้นต้นตามนี้ = ห่อพิเศษ (ขึ้นในงานพิเศษเอง + ป๊อปโชว์รูป วัสดุที่ใช้ วิธีห่อ) · วัสดุ/วิธีห่อ ตั้งต่อรุ่นด้านล่าง (ใช้ Set บรรจุภัณฑ์เดียวกับหน้าแพ็ก)", "Orders with products whose code starts with these = special wrap (shows in special jobs + the popup shows photo, materials, steps) · set materials/steps per model below (same packaging set as the packing page)")}</p>
      <div className="mb-2 flex gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} placeholder={t("รหัสรุ่น เช่น GIFT01", "Model code, e.g. GIFT01")} className={`${inputCls} max-w-[220px] font-mono`} />
        <button type="button" onClick={() => void add()} className="shrink-0 rounded-lg bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-700">{t("เพิ่มรหัส", "Add code")}</button>
      </div>
      {err && <p className="mb-2 text-xs text-rose-600">{err}</p>}
      <div className="space-y-2">
        {rows.map((o) => {
          const p = parents.find((x) => (x.code ?? "").toUpperCase() === o.label.toUpperCase());
          return (
            <div key={o.id} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex flex-wrap items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p?.image_key ? <img src={r2ImageUrl(p.image_key, 120) ?? ""} alt="" className="h-12 w-12 rounded-md object-cover" /> : <div className="flex h-12 w-12 items-center justify-center rounded-md bg-slate-100 text-[10px] text-slate-400">{t("รูป", "Photo")}</div>}
                <div className="min-w-0 flex-1">
                  <div className={`font-mono text-sm ${o.is_active ? "text-slate-800" : "text-slate-400 line-through"}`}>{o.label}</div>
                  <div className="text-[11px] text-slate-500">{p ? <>{p.name} · {p.has_set ? t("ตั้งวัสดุแล้ว", "materials set") : <span className="text-amber-700">{t("ยังไม่ตั้งวัสดุ", "no materials yet")}</span>} · {p.has_note ? t("มีวิธีห่อ", "has steps") : <span className="text-amber-700">{t("ยังไม่มีวิธีห่อ", "no steps yet")}</span>}</> : <span className="text-amber-700">{t("ไม่พบรุ่นรหัสนี้ใน Parent SKU (ยังจับจากรหัสสินค้าในออเดอร์ได้)", "No Parent SKU with this code (orders still match by product code)")}</span>}</div>
                </div>
                {p && <button type="button" onClick={() => setOpen(open === p.id ? null : p.id)} className="rounded-md border border-slate-200 px-2 py-1 text-xs text-sky-700 hover:bg-slate-50">{open === p.id ? t("ปิด", "Close") : t("ตั้งวัสดุ + วิธีห่อ", "Set materials + steps")}</button>}
                <button type="button" onClick={() => void toggle(o)} className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50">{o.is_active ? t("ซ่อน", "Hide") : t("เปิดใช้", "Show")}</button>
              </div>
              {p && open === p.id && <div className="mt-3 border-t border-slate-100 pt-3"><ParentPackingTab parentId={p.id} /></div>}
            </div>
          );
        })}
        {!rows.length && <p className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">{t("ยังไม่มีรหัสห่อพิเศษ", "No special-wrap codes yet")}</p>}
      </div>
    </section>
  );
}
