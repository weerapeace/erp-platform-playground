"use client";
/**
 * Vector Editor — แผงคุณสมบัติ แบ่งหมวดแบบ Illustrator (อ่านหมวดจากทะเบียนกลาง lib/vector-editor/registry PROP_SECTIONS)
 *   ตำแหน่งและขนาด · จัดชิด · ลักษณะ · ตัวอักษร/ย่อหน้า · Pathfinder · ชุดสี/spot · วัดงาน
 *   หมวดที่ยังไม่ถึงเซสชัน = พับไว้ + ป้าย "มาในเซสชัน X" · หมวดที่ใช้ได้ตอนนี้ (เซสชัน 2) = ดูค่าอย่างเดียว
 *   เซสชันถัดไป: สลับ enabled ในทะเบียน แล้วเติมเนื้อหาในหมวดนั้นที่ไฟล์นี้ (ช่องพิมพ์มม. ใช้ MoneyInput/ช่องตัวเลขกลาง + CommandHistory)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx (แผงคุณสมบัติ PC · แท็บข้อมูลบนมือถือ)
 */
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { boxEmpty, type Box } from "@/lib/vector-editor/geometry";
import { PROP_SECTIONS, soonLabel, type PropSectionId } from "@/lib/vector-editor/registry";
import type { SceneItem, SceneNode, VectorScene } from "@/lib/vector-editor/scene";
import { NODE_TYPE_TH, SpotChip } from "./structure-tree";
import { fmtMm } from "./vector-canvas";

type Props = { scene: VectorScene | null; selection: string[]; missingFonts: Set<string> };

const colorOf = (p: SceneItem["fill"]) => (p && p.kind === "color" ? p.v : p ? "ไล่สี" : null);

export function PropSections({ scene, selection, missingFonts }: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries(PROP_SECTIONS.map((s) => [s.id, s.enabled])));
  if (!scene) return <p className="px-3 py-1 text-[12px] text-[#8A8984]">รอเปิดไฟล์…</p>;
  const box: Box | null = selection.length ? scene.boxOfMany(selection) : null;
  const hasSel = !!box && !boxEmpty(box);
  const node: SceneNode | null = selection.length === 1 ? scene.node(selection[0]) : null;
  const mm = scene.mmPerUnit;

  // นับชิ้น/จุดของที่เลือก (ไม่ได้เลือก = ทั้งหน้า)
  const stats = (() => {
    const ranges = (selection.length ? selection : [scene.root.vid]).map((v) => scene.node(v)).filter((n): n is SceneNode => !!n);
    let items = 0, points = 0;
    const spots = new Set<string>(), colors = new Set<string>();
    for (const n of ranges) for (let i = n.start; i < n.end; i++) {
      const it = scene.items[i]; items++; points += it.nodes;
      const f = colorOf(it.fill), s = colorOf(it.stroke);
      if (f && f !== "ไล่สี") colors.add(f.toLowerCase()); if (s && s !== "ไล่สี") colors.add(s.toLowerCase());
    }
    const walk = (n: SceneNode) => { if (n.spot) spots.add(n.spot); n.children.forEach(walk); };
    ranges.forEach(walk);
    return { items, points, spots: [...spots], colors: colors.size };
  })();

  const body: Record<PropSectionId, ReactNode> = {
    transform: !hasSel ? <Empty /> : (
      <>
        <div className="mb-2 flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-medium text-[#1C1C1B]">{node ? node.name : `เลือก ${selection.length.toLocaleString()} ชิ้น`}</span>
          {node && <span className="shrink-0 text-[#8A8984]">{NODE_TYPE_TH[node.type]}</span>}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {([["X", (box![0] - scene.page[0]) * mm], ["Y", (box![1] - scene.page[1]) * mm], ["W", (box![2] - box![0]) * mm], ["H", (box![3] - box![1]) * mm]] as const).map(([k, v]) => (
            <Field key={k} k={k} v={fmtMm(v)} unit="มม." />
          ))}
          <Field k="↻" v="—" unit="องศา" soon="3a" />
        </div>
      </>
    ),
    align: null,
    appearance: !node ? (hasSel ? <p className="text-[#8A8984]">เลือกชิ้นเดียวเพื่อดูสี</p> : <Empty />) : (() => {
      const it = node.end > node.start ? scene.items[node.start] : null;
      const fill = it ? colorOf(it.fill) : null, stroke = it ? colorOf(it.stroke) : null;
      return (
        <div className="grid grid-cols-2 gap-1.5">
          {([["พื้น", fill], ["เส้น", stroke]] as const).map(([k, c]) => (
            <div key={k} className="flex h-7 items-center gap-1.5 rounded-md border border-[#E6E5E1] px-2">
              <span className="h-4 w-4 shrink-0 rounded border border-[#CFCEC8]" style={{ background: c && c !== "ไล่สี" ? c : c ? "linear-gradient(90deg,#999,#eee)" : "repeating-linear-gradient(45deg,#fff 0 3px,#e5e5e5 3px 6px)" }} />
              <span className="text-[#8A8984]">{k}</span><span className="ml-auto truncate text-[11px]">{c ?? "ไม่มี"}</span>
            </div>
          ))}
          {it && it.sw > 0 && stroke && <Field k="หนา" v={fmtMm(it.sw * mm)} unit="มม." />}
          {it && <Field k="ทึบ" v={`${Math.round(it.alpha * 100)}`} unit="%" />}
          {node.font && <div className="col-span-2 text-[#6B6B66]">ฟอนต์ {node.font}{missingFonts.has(node.font) ? " (หาย)" : ""}</div>}
        </div>
      );
    })(),
    character: null,
    pathfinder: null,
    swatches: null,
    measure: (
      <div className="space-y-1">
        <Row k={selection.length ? "ชิ้นที่เลือก" : "ทั้งหน้า"} v={`${stats.items.toLocaleString()} ชิ้น · ${stats.points.toLocaleString()} จุด`} />
        <Row k="สีที่ใช้" v={`${stats.colors} สี`} />
        {stats.spots.length > 0 && <div className="flex flex-wrap items-center gap-1"><span className="w-20 text-[#8A8984]">สี spot</span>{stats.spots.map((s) => <SpotChip key={s} name={s} />)}</div>}
        <Row k="ความยาวเส้นรวม" v={soonLabel("7")} muted />
        <Row k="พื้นที่งาน" v={soonLabel("7")} muted />
      </div>
    ),
  };

  return (
    <div className="text-[12px]">
      {PROP_SECTIONS.map((s) => {
        const isOpen = open[s.id] && s.enabled;
        return (
          <section key={s.id} className="border-t border-[#F1F0EC] first:border-t-0">
            <button type="button" disabled={!s.enabled} onClick={() => setOpen((o) => ({ ...o, [s.id]: !o[s.id] }))} aria-expanded={isOpen}
              className={`flex h-8 w-full items-center gap-1.5 px-3 text-left ${s.enabled ? "text-[#1C1C1B] hover:bg-[#FAFAF8]" : "cursor-default text-[#B5B4AE]"}`}
              title={s.enabled ? s.note : soonLabel(s.session)}>
              <span className="text-[10px] text-[#A8A7A1]"><Icon name={isOpen ? "chevron-down" : "chevron-right"} /></span>
              <span className="flex-1 font-medium">{s.title}</span>
              {!s.enabled ? <span className="rounded bg-[#F1F0EC] px-1.5 py-0.5 text-[10px] text-[#8A8984]">{soonLabel(s.session)}</span>
                : s.readOnly ? <span className="text-[10px] text-[#A8A7A1]">ดูอย่างเดียว</span> : null}
            </button>
            {isOpen && <div className="px-3 pb-2.5">{body[s.id]}{s.readOnly && s.note && <p className="mt-1.5 text-[10px] text-[#A8A7A1]">{s.note}</p>}</div>}
          </section>
        );
      })}
    </div>
  );
}

function Empty() { return <p className="text-[#8A8984]">คลิกชิ้นบนผ้าใบหรือในแผงเลเยอร์เพื่อดูค่า</p>; }
function Field({ k, v, unit, soon }: { k: string; v: string; unit: string; soon?: string }) {
  return (
    <div className={`flex h-7 items-center gap-1.5 rounded-md border border-[#E6E5E1] px-2 ${soon ? "bg-[#F6F6F4] text-[#B5B4AE]" : "bg-[#FAFAF8]"}`} title={soon ? `แก้ได้ในเซสชัน ${soon}` : undefined}>
      <span className="w-6 text-[#8A8984]">{k}</span><span className="flex-1 text-right tabular-nums">{v}</span><span className="text-[#A8A7A1]">{unit}</span>
    </div>
  );
}
function Row({ k, v, muted }: { k: string; v: string; muted?: boolean }) {
  return <div className="flex items-center gap-2"><span className="w-24 shrink-0 text-[#8A8984]">{k}</span><span className={`tabular-nums ${muted ? "text-[#B5B4AE]" : ""}`}>{v}</span></div>;
}
