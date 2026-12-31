/**
 * กล่อง "โปรแกรม" บนกระดาน flowchart (pure · เจ้าของเลือกแบบ A การ์ดมีปุ่ม 2026-12-31)
 *   เลือกจากโปรแกรมที่มีในระบบ (ตาราง erp_programs · หน้า /admin/downloads) หรือพิมพ์ชื่อเอง
 *   ชื่อที่พิมพ์เอง = จำไว้ในชุดกลาง KIND_SETS.program (ชื่อ + ไอคอน · แก้/ลบ/กู้คืนได้ที่หน้าตั้งค่าเดียวกับกล่องงาน)
 *   กล่องเก็บ data.prog = id โปรแกรม / key ชื่อที่จำไว้ / PROG_TYPED + สำเนาชื่อ (kindLabel) · label = โน้ตใต้ชื่อ (เท่ากับชื่อ = ไม่มีโน้ต)
 */
import { fileKindName, fileKindOwnName, newFileKindKey, type FileKind } from "./file-kinds";
import { isSysProgram, type FlowNodeData, type FlowScene } from "./flowchart";
import type { Program } from "./programs";

export type FlowProgram = Pick<Program, "id" | "kind" | "name" | "name_en" | "url" | "nas_path" | "platform" | "version" | "howto" | "howto_en" | "howto_url">;
export const PROGRAM_ICON = "i:device-desktop";
/** พิมพ์ชื่อเองแต่ไม่ได้จำไว้ในรายการ (ไม่มีสิทธิ์แก้ชุดกลาง) */
export const PROG_TYPED = "typed";

type T = (th: string, en: string) => string;
export const programName = (p: Pick<FlowProgram, "name" | "name_en">, t: T) => t(p.name, p.name_en || p.name);
export const programVersion = (p: Pick<FlowProgram, "platform" | "version">) => [p.platform, p.version && `v${p.version}`].filter(Boolean).join(" ");

export type ProgramChoice = { key: string; name: string; icon: string };
export const programChoice = (p: FlowProgram): ProgramChoice => ({ key: p.id, name: p.name, icon: PROGRAM_ICON });
export const programData = (c: ProgramChoice, own = ""): Pick<FlowNodeData, "label" | "prog" | "kindLabel" | "icon"> =>
  ({ prog: c.key, kindLabel: c.name, label: own.trim() || c.name, icon: c.icon });

/** สิ่งที่กล่องควรแสดงตอนนี้ · gone = เคยเป็นโปรแกรมในระบบแต่ถูกลบ/ซ่อนแล้ว (ใช้ชื่อที่จำไว้ ไม่มีปุ่ม) */
export function programView(d: FlowNodeData, programs: FlowProgram[] | null, names: FileKind[] | null, t: T): { title: string; own: string; icon: string; sub: string; program: FlowProgram | null; gone: boolean } {
  const sys = isSysProgram(d.prog), program = sys ? programs?.find((p) => p.id === d.prog) ?? null : null;
  const k = sys || !d.prog ? undefined : names?.find((x) => x.key === d.prog);
  const gone = sys && !!programs && !program;
  return {
    title: program ? programName(program, t) : k ? fileKindName(k, t) : d.kindLabel || d.label,
    own: fileKindOwnName(d), icon: k?.icon ?? d.icon ?? PROGRAM_ICON, program, gone,
    sub: program ? programVersion(program) : gone ? t("ไม่อยู่ในรายการโปรแกรมแล้ว", "No longer in the program list") : sys || !d.prog ? "" : t("โปรแกรมภายนอก", "External program"),
  };
}

/** ใส่ชื่อ/รุ่นล่าสุดลงทั้งกระดาน — ใช้ตอนบันทึกเป็นรูป / พิมพ์ (ไม่บันทึกกลับ) */
export function applyPrograms(s: FlowScene, programs: FlowProgram[] | null, names: FileKind[] | null, t: T): FlowScene {
  if (!s.nodes.some((n) => n.type === "program")) return s;
  return { ...s, nodes: s.nodes.map((n) => {
    if (n.type !== "program") return n;
    const v = programView(n.data, programs, names, t);
    return { ...n, data: { ...n.data, label: [v.title, v.sub, v.own].filter(Boolean).join("\n"), kindLabel: v.title, icon: v.icon, rich: undefined } };
  }) };
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** หาโปรแกรมในระบบที่ชื่อตรงกับที่พิมพ์ (กันจำซ้ำ) */
export const findProgram = (programs: FlowProgram[], name: string) => programs.find((p) => same(p.name, name) || (!!p.name_en && same(p.name_en, name))) ?? null;
/** จำชื่อที่พิมพ์: มีอยู่แล้ว = ใช้ตัวเดิม (อยู่ถังขยะ = กู้คืน) · ใหม่ = ต่อท้ายก่อนถังขยะ · changed = ต้องบันทึกชุด */
export function rememberProgramName(kinds: FileKind[], name: string): { kinds: FileKind[]; kind: FileKind; changed: boolean } {
  const n = name.replace(/\s+/g, " ").trim();
  const hit = kinds.find((k) => !k.hidden && (same(k.name, n) || (!!k.name_en && same(k.name_en, n)))) ?? kinds.find((k) => k.hidden && same(k.name, n));
  if (hit && !hit.hidden) return { kinds, kind: hit, changed: false };
  if (hit) { const { hidden: _hidden, ...kind } = hit; return { kinds: kinds.map((k) => (k.key === hit.key ? kind : k)), kind, changed: true }; }
  const kind: FileKind = { key: newFileKindKey("p"), name: n, name_en: "", icon: PROGRAM_ICON, exts: [], place: "", subs: [] };
  return { kinds: [...kinds.filter((k) => !k.hidden), kind, ...kinds.filter((k) => k.hidden)], kind, changed: true };
}
