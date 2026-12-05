"use client";
/**
 * 🧵 ไฟล์ปัก — แผงตั้งค่าชิ้นที่เลือก (รอบ 4 ข้อ 6-8 · แบบแถบขวาของโปรแกรม Tajima · 2026-12-04 เลือกหลายชิ้นได้)
 *   ชนิดฝี · เก็บขอบ (ตามงาน/ไม่เก็บ/เดินเส้นรอบ/ซิกแซกขอบ + กว้าง) · มุมแถว · ความแน่น · ฝีรองพื้น · เส้นทิศฝีเข็ม · แก้จุดรูปทรง
 *   เลือกหลายชิ้น = ตั้งครั้งเดียวใช้กับทุกชิ้นที่เลือก (ค่าที่ต่างกันโชว์ "หลายค่า") · ลากทิศ/แก้จุด ทำได้ทีละชิ้น
 *   ทุกค่าเก็บใน settings.piece_opts / piece_types (ย้อนกลับได้ด้วยปุ่มย้อนกลับ/Ctrl+Z ของหน้าทำงาน)
 */
import { Icon } from "@/components/icon";
import { APPLIQUE_COVER, AUTO_SATIN_MAX, EDGE_MODES, edgeless, FILL_PATTERNS, STITCH_TYPES, UL_LAYERS, type EdgeMode, type PieceInfo, type PieceOpt, type StitchType, type UlLayer } from "@/lib/embroidery";
import { useState } from "react";
import { fmtNum } from "./shared";
import { ThreadPalette } from "./thread-palette";

export type EditTool = "select" | "dir" | "node" | "knife";
export type SimilarBy = "color" | "type" | "width";
type OptPatch = Partial<Record<keyof PieceOpt, PieceOpt[keyof PieceOpt] | null>>;

/** ค่าเดียวกันทุกชิ้น = ค่านั้น · ต่างกัน = MIXED */
const MIXED = Symbol("mixed");
function common<T>(vals: T[]): T | typeof MIXED { return vals.every((v) => v === vals[0]) ? vals[0] : MIXED; }

export function PiecePanel({ infos, opts, typeSets, canEdit, tool, setTool, onType, onOpt, onReset, onClose, sameCount, onColor, onSimilar, onMerge }: {
  infos: PieceInfo[]; opts: PieceOpt[]; typeSets: (StitchType | undefined)[]; canEdit: boolean;
  /** จำนวนชิ้นที่ใช้สีเดียวกับชิ้นแรก · onColor(สีใหม่, ชื่อด้าย, เปลี่ยนทั้งกลุ่มสี) */ sameCount: number; onColor: (hex: string, label: string | null, all: boolean) => void;
  tool: EditTool; setTool: (t: EditTool) => void;
  onType: (t: StitchType | null) => void; onOpt: (patch: OptPatch) => void; onReset: () => void; onClose: () => void;
  /** เลือกชิ้นที่คล้ายชิ้นแรก (สีเดียวกัน / ชนิดฝีเดียวกัน / กว้างพอ ๆ กัน) */ onSimilar: (by: SimilarBy) => void;
  /** ชิ้นที่ตัดมา (มีดตัดชิ้น) — รวมกลับเป็นชิ้นเดิม · ไม่ส่ง = ไม่ใช่ชิ้นที่ตัดมา */ onMerge?: () => void;
}) {
  const chip = (on: boolean) => `rounded-lg border px-2.5 py-1 text-xs ${on ? "border-indigo-400 bg-white font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const info = infos[0];
  const many = infos.length > 1;
  const [allSame, setAllSame] = useState(false);
  const typeSet = common(typeSets);
  const rType = common(infos.map((i) => i.type));
  const edge = common(opts.map((o) => o.edge));
  const edgeMm = common(opts.map((o) => o.edge_mm));
  const angle = common(opts.map((o) => o.angle));
  const spacing = common(opts.map((o) => o.spacing));
  const underlay = common(opts.map((o) => o.underlay));
  const ulKey = common(opts.map((o) => (o.ul ? o.ul.join(",") : "")));
  const ul: UlLayer[] | null = ulKey === MIXED || ulKey === "" ? null : (ulKey.split(",") as UlLayer[]);
  const keepUnder = common(opts.map((o) => !!o.keep_under));
  const pattern = common(opts.map((o) => o.pattern ?? ""));
  const anyFill = infos.some((i) => i.type === "fill");
  const toggleUl = (l: UlLayer) => { const cur = ul ?? []; const next = cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l]; onOpt({ ul: next.length ? next : null }); };
  const noEdge = infos.every((i) => edgeless(i.type));
  const allSatin = infos.every((i) => i.type === "satin");
  const anyFillLike = infos.some((i) => i.type === "fill" || i.type === "satin");
  const lines = !many ? opts[0]?.lines?.length ?? 0 : 0;
  const custom = typeSets.some(Boolean) || opts.some((o) => Object.keys(o).length > 0);
  const thinFill = infos.filter((i) => i.type === "fill" && i.width < AUTO_SATIN_MAX);
  const stitches = infos.reduce((n, i) => n + i.stitches, 0);
  const num = (v: number | undefined | typeof MIXED) => (v === MIXED || v == null ? "" : v);
  const ph = (v: unknown, dflt: string) => (v === MIXED ? "หลายค่า" : dflt);

  return (
    <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {!many && <span className="h-4 w-4 rounded border border-black/10" style={{ background: info.color }} />}
        <b className="font-medium text-slate-800">{many ? `เลือก ${infos.length} ชิ้น` : info.name}</b>
        <span className="text-xs text-slate-500">{many ? "ตั้งครั้งเดียว ใช้กับทุกชิ้นที่เลือก" : `กว้างเฉลี่ย ${info.width.toFixed(1)} มม.`} · {fmtNum(stitches)} ฝี</span>
        <button type="button" onClick={onClose} className="ml-auto text-xs text-slate-500 hover:text-slate-800">ปิด ×</button>
      </div>
      {!many && info.warn && <div className={`mt-1 ${info.level === "danger" ? "text-red-700" : "text-amber-800"}`}>{info.warn}</div>}
      {canEdit && thinFill.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 px-2 py-1.5 text-amber-900">
          <Icon name="warning" /> {many ? `${thinFill.length} ชิ้นแคบ` : "ชิ้นนี้แคบ"} (ต่ำกว่า {AUTO_SATIN_MAX} มม.) แต่เป็นถมเต็ม — ซิกแซกขอบจะเนียนกว่า
          <button type="button" onClick={() => onType("satin")} className="rounded border border-amber-300 bg-white px-1.5 py-0.5 hover:bg-amber-100">เปลี่ยนเป็นซิกแซก</button>
        </div>
      )}

      {canEdit && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
          เลือกชิ้นคล้ายกัน:
          <button type="button" onClick={() => onSimilar("color")} className={chip(false)}>สีเดียวกัน</button>
          <button type="button" onClick={() => onSimilar("type")} className={chip(false)}>ชนิดฝีเดียวกัน</button>
          <button type="button" onClick={() => onSimilar("width")} className={chip(false)}>กว้างพอ ๆ กัน</button>
        </div>
      )}

      <div className="mt-2 font-medium text-slate-600">สีด้าย</div>
      <div className="mt-1 rounded-lg bg-white/70 p-2">
        <ThreadPalette value={many ? "" : info.color} disabled={!canEdit} onPick={(h, label) => onColor(h, label, !many && allSame)} />
        {!many && sameCount > 1 && (
          <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-600">
            <input type="checkbox" checked={allSame} disabled={!canEdit} onChange={(e) => setAllSame(e.target.checked)} /> เปลี่ยนทุกชิ้นที่สีเดียวกัน ({sameCount} ชิ้น)
          </label>
        )}
      </div>

      <div className="mt-2 font-medium text-slate-600">ชนิดฝี</div>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {STITCH_TYPES.filter((t) => t.key !== "auto").map((t) => (
          <button key={t.key} type="button" disabled={!canEdit} title={t.hint} onClick={() => onType(t.key)} className={chip(typeSet === t.key)}>{t.th}</button>
        ))}
        <button type="button" disabled={!canEdit} onClick={() => onType(null)} className={chip(typeSet === undefined)}>
          ตามสี{typeSet === undefined && rType !== MIXED ? ` (${STITCH_TYPES.find((t) => t.key === rType)?.th})` : ""}
        </button>
      </div>

      {!noEdge && (
        <>
          <div className="mt-2 font-medium text-slate-600">เก็บขอบ {allSatin && <span className="font-normal text-slate-400">(ซิกแซกขอบเรียบในตัว · เลือกเก็บ = เดินเส้นรอบ)</span>}</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <button type="button" disabled={!canEdit} onClick={() => onOpt({ edge: null, edge_mm: null })} className={chip(edge === undefined)} title="ชิ้นกว้าง = ซิกแซกขอบ · ชิ้นแคบ = เดินเส้นรอบ (ตามค่าขอบของทั้งงาน)">
              ตามงาน{edge === undefined && !many ? ` (${info.edged ? "เก็บ" : "ไม่เก็บ"})` : ""}
            </button>
            {EDGE_MODES.filter((m) => !(allSatin && m.key === "satin")).map((m) => (
              <button key={m.key} type="button" disabled={!canEdit} title={m.hint} onClick={() => onOpt({ edge: m.key as EdgeMode })} className={chip(edge === m.key)}>{m.th}</button>
            ))}
          </div>
          {edge === "satin" && (
            <label className="mt-1.5 flex items-center gap-2 text-slate-600">
              ความกว้างขอบ
              <input type="range" min={0.3} max={4} step={0.1} disabled={!canEdit} value={edgeMm === MIXED || edgeMm == null ? 1.2 : edgeMm}
                onChange={(e) => onOpt({ edge_mm: Number(e.target.value) })} className="min-w-0 flex-1" />
              <b className="w-14 text-right tabular-nums">{edgeMm === MIXED ? "หลายค่า" : `${(edgeMm ?? 1.2).toFixed(1)} มม.`}</b>
            </label>
          )}
        </>
      )}

      {infos.every((i) => i.type === "applique") && (
        <div className="mt-2 rounded-md bg-white/70 p-2 text-slate-600">
          <div>ผ้าติด: เดินเส้นวางผ้า → <b>เครื่องหยุด</b> ให้วางผ้าที่ตัดตามแพตเทิร์น (ในใบสั่งปัก ขนาดจริง) → ปักยึด → ซิกแซกปิดขอบ</div>
          <label className="mt-1.5 flex items-center gap-2">
            ซิกแซกปิดขอบกว้าง
            <input type="range" min={1.5} max={4} step={0.1} disabled={!canEdit} value={edgeMm === MIXED || edgeMm == null ? APPLIQUE_COVER : edgeMm}
              onChange={(e) => onOpt({ edge_mm: Number(e.target.value) })} className="min-w-0 flex-1" />
            <b className="w-14 text-right tabular-nums">{edgeMm === MIXED ? "หลายค่า" : `${(edgeMm ?? APPLIQUE_COVER).toFixed(1)} มม.`}</b>
          </label>
          <div className="mt-1 text-[11px] text-slate-400">สีผ้าที่จะติด = สีของชิ้นนี้ (เปลี่ยนได้ที่ "สีด้าย" ด้านบน) · ด้ายซิกแซกใช้สีเดียวกัน</div>
        </div>
      )}

      {anyFillLike && (
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <label className="space-y-0.5">
            <span className="block text-slate-600">{rType === "satin" ? "มุมฝี (ซิกแซกทิศเดียว)" : "มุมแถวถม"}</span>
            <span className="flex items-center gap-1">
              <input type="number" min={0} max={179} disabled={!canEdit} placeholder={ph(angle, "อัตโนมัติ")} value={num(angle)}
                onChange={(e) => onOpt({ angle: e.target.value === "" ? null : Number(e.target.value) })} className="h-8 w-full rounded border border-slate-200 bg-white px-1.5" />°
            </span>
          </label>
          <label className="space-y-0.5">
            <span className="block text-slate-600">ความแน่น (มม.)</span>
            <input type="number" min={0.2} max={2} step={0.05} disabled={!canEdit} placeholder={ph(spacing, "ตามงาน")} value={num(spacing)}
              onChange={(e) => onOpt({ spacing: e.target.value === "" ? null : Number(e.target.value) })} className="h-8 w-full rounded border border-slate-200 bg-white px-1.5" />
          </label>
          <label className="space-y-0.5">
            <span className="block text-slate-600">ฝีรองพื้น</span>
            <select disabled={!canEdit} value={underlay === MIXED ? "mixed" : underlay == null ? "" : underlay ? "on" : "off"} onChange={(e) => onOpt({ underlay: e.target.value === "" ? null : e.target.value === "on" })}
              className="h-8 w-full rounded border border-slate-200 bg-white px-1">
              {underlay === MIXED && <option value="mixed" disabled>หลายค่า</option>}
              <option value="">ตามงาน</option><option value="on">ใส่</option><option value="off">ไม่ใส่</option>
            </select>
          </label>
        </div>
      )}
      {anyFillLike && underlay !== false && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
          ชั้นรองพื้น:
          <button type="button" disabled={!canEdit} onClick={() => onOpt({ ul: null })} className={chip(ulKey === "")}>ตามงาน</button>
          {UL_LAYERS.map((l) => (
            <button key={l.key} type="button" disabled={!canEdit} title={l.hint} onClick={() => toggleUl(l.key)} className={chip(!!ul?.includes(l.key))}>{l.th}</button>
          ))}
          {ulKey === MIXED && <span className="text-slate-400">หลายค่า</span>}
        </div>
      )}
      {anyFill && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
          ลายถม:
          <button type="button" disabled={!canEdit} onClick={() => onOpt({ pattern: null })} className={chip(pattern === "")}>ตามงาน</button>
          {FILL_PATTERNS.map((p) => (
            <button key={p.key} type="button" disabled={!canEdit} title={p.hint} onClick={() => onOpt({ pattern: p.key })} className={chip(pattern === p.key)}>{p.th}</button>
          ))}
          {pattern === MIXED && <span className="text-slate-400">หลายค่า</span>}
          {lines >= 2 && <span className="w-full text-slate-400">ชิ้นนี้ลากเส้นทิศแล้ว — ลายถมไม่มีผล</span>}
        </div>
      )}
      {anyFill && (
        <label className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-600">
          <input type="checkbox" disabled={!canEdit} checked={keepUnder === true} ref={(el) => { if (el) el.indeterminate = keepUnder === MIXED; }}
            onChange={(e) => onOpt({ keep_under: e.target.checked ? true : null })} />
          ปักเต็มชิ้นแม้ถูกสีอื่นทับ <span className="text-slate-400">(ไม่เว้นช่องใต้สีที่ทับ)</span>
        </label>
      )}

      {canEdit && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {!many && info.type !== "skip" && !edgeless(info.type) && (
            <button type="button" onClick={() => setTool(tool === "dir" ? "select" : "dir")} className={chip(tool === "dir")}>
              <Icon name="edit" /> {tool === "dir" ? "กำลังลากทิศฝี (กดอีกครั้ง = เสร็จ)" : "ลากเส้นทิศฝีเข็ม"}
            </button>
          )}
          {lines > 0 && <button type="button" onClick={() => onOpt({ lines: null })} className={chip(false)}>ล้างเส้นทิศ ({lines})</button>}
          {!many && info.type !== "skip" && (
            <button type="button" onClick={() => setTool(tool === "node" ? "select" : "node")} className={chip(tool === "node")}>
              <Icon name="design" /> {tool === "node" ? "กำลังแก้จุด (กดอีกครั้ง = เสร็จ)" : "แก้จุดรูปทรง"}
            </button>
          )}
          {!many && info.type !== "skip" && (
            <button type="button" onClick={() => setTool(tool === "knife" ? "select" : "knife")} className={chip(tool === "knife")}>
              <Icon value="i:scissors" /> {tool === "knife" ? "กำลังตัดชิ้น (กดอีกครั้ง = เลิก)" : "ตัดชิ้น"}
            </button>
          )}
          {!many && onMerge && <button type="button" onClick={onMerge} className={chip(false)}><Icon value="i:link" /> รวมกลับเป็นชิ้นเดิม</button>}
          {many && <span className="text-[11px] text-slate-400">ลากทิศฝี/แก้จุด/ตัด ทำได้ทีละชิ้น</span>}
          {custom && <button type="button" onClick={onReset} className="ml-auto text-slate-500 underline">{many ? "ล้างค่าทุกชิ้นที่เลือก" : "ล้างค่าชิ้นนี้"}</button>}
        </div>
      )}
      {tool === "dir" && <p className="mt-1.5 text-[11px] text-indigo-700">ลากเส้นบนชิ้นนี้ตามทิศที่อยากให้ฝีเข็มวาง · ลากหลายเส้นได้ ฝีจะค่อย ๆ หมุนตามเส้นที่ใกล้ที่สุด</p>}
      {!many && (info.mergedInto || (info.mergedCount ?? 0) > 1) && <p className="mt-1.5 text-[11px] text-indigo-700">ปักรวมเป็นผืนเดียวกับชิ้นสีเดียวกันที่ติดกัน{info.mergedCount ? ` (${info.mergedCount} ชิ้น)` : ""} · ตั้งชนิดฝี/มุม/ลากทิศให้ชิ้นนี้ = แยกออกมาปักเอง</p>}
      {tool === "knife" && <p className="mt-1.5 text-[11px] text-rose-700">ลากเส้นผ่านชิ้นนี้ตรงที่อยากแยก (เส้นยาวต่อไปทั้งแนว) → ได้ 2 ชิ้น ตั้งชนิดฝี/ทิศแยกกันได้ · ย้อนกลับได้ (Ctrl+Z) หรือกด "รวมกลับเป็นชิ้นเดิม"</p>}
      {tool === "node" && <p className="mt-1.5 text-[11px] text-indigo-700">ลากจุดสีขาวที่ขอบชิ้นเพื่อแก้รูปทรง (เช่น ทำเส้นให้หนาขึ้น) · ปล่อยเมาส์แล้วระบบคำนวณฝีใหม่</p>}
    </div>
  );
}
