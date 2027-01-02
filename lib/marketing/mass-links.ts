/**
 * เชื่อมชิ้นงานข้ามช่องทาง — "ทำชุดเดียว ลงหลายที่" ของแผน Mass (เจ้าของเลือก 2027-01-02 แบบ A + ไอคอนแบบ 1 + ข้อเสนอ 1-3) · docs/marketing-content-plan.md
 *   links = กลุ่มรหัสประเภทชิ้นงานที่เป็นโพสต์เดียวกัน เช่น [["ig_album","fb_album"]] · 1 กลุ่มมีได้ช่องทางละ 1 ประเภท · 1 ประเภทอยู่ได้กลุ่มเดียว
 *   ในกลุ่มใช้จำนวนเดียวกันเสมอ (แก้ที่ไหนเปลี่ยนทั้งกลุ่ม) · นับงานที่ทีมทำ = กลุ่มละ 1 ชิ้น
 *   เชื่อมได้เฉพาะแบบเดียวกัน: รูปเดียว / อัลบั้ม / คลิป / สตอรี่ และช่องทางชนิดเดียวกัน (โซเชียล-โซเชียล · ร้าน-ร้าน)
 * ⚠️ pure ล้วน · import จาก mass-plan ได้เฉพาะ type (กันวงกลม)
 */
import { capsOf } from "@/lib/social-publish/capabilities";
import type { MassFreq } from "@/lib/marketing/mass-plan";
import { activePieces, parseRatio, ratioTokens, type PieceAsk, type PieceKind, type PieceType } from "@/lib/marketing/mass-pieces";

export type PlanPieces = { freq: Record<string, MassFreq>; links: string[][] };
type Ref = Pick<PieceType, "id" | "platform" | "kind">;

const FAMILY: Partial<Record<PieceKind, string>> = { image: "image", album: "album", reel: "clip", video: "clip", story: "story" };
/** ประเภทนี้เป็นโพสต์เดียวกับอีกประเภทได้ไหม */
export const canLink = (a: Ref, b: Ref) => a.platform !== b.platform && !!FAMILY[a.kind] && FAMILY[a.kind] === FAMILY[b.kind] && (capsOf(a.platform)?.kind ?? "social") === (capsOf(b.platform)?.kind ?? "social");
/** กลุ่มของประเภทนี้ (ไม่ได้เชื่อม = ตัวเอง) */
export const linkOf = (links: string[][], id: string) => links.find((g) => g.includes(id)) ?? [id];

/** สัดส่วนที่ใช้ได้ทุกช่องทาง · [] = ไม่มีขนาดร่วม (ต้องทำเพิ่มอีกขนาด) · null = ตั้งขนาดไว้ไม่ครบ 2 ช่องทาง บอกไม่ได้ */
export function commonRatios(pieces: Pick<PieceType, "ratios">[]): string[] | null {
  const sets = pieces.map((p) => ratioTokens(p.ratios)).filter((x) => x.length);
  if (sets.length < 2) return null;
  const same = (a: string, b: string) => { const x = parseRatio(a), y = parseRatio(b); return x != null && y != null && Math.abs(x / y - 1) < 0.01; };
  return sets[0].filter((r) => sets.every((s) => s.some((q) => same(r, q))));
}

/** ตัวเลือก "โพสต์เดียวกันลงที่" ของประเภทนี้ — ช่องทางละ 1: ตัวที่เชื่อมอยู่ก่อน → แบบตรงกัน → ขนาดตรงกัน → ตามลำดับรายการ */
export function linkTargets(types: PieceType[], links: string[][], x: PieceType, platforms: string[]): PieceType[] {
  const group = linkOf(links, x.id);
  const score = (y: PieceType) => (group.includes(y.id) ? 4 : 0) + (y.kind === x.kind ? 1 : 0) + (commonRatios([x, y])?.length === 0 ? 0 : 2);
  return platforms.flatMap((code) => activePieces(types).filter((y) => y.platform === code && canLink(x, y)).sort((a, b) => score(b) - score(a)).slice(0, 1));
}

const drop = (links: string[][], ids: string[]) => links.map((g) => g.filter((id) => !ids.includes(id))).filter((g) => g.length > 1);

/** ตั้งจำนวน — ตัวที่เชื่อมกันเปลี่ยนตามทั้งกลุ่ม · null = ไม่ลง (การเชื่อมยังจำไว้) */
export function setPieceFreq(s: PlanPieces, id: string, f: MassFreq | null): PlanPieces {
  const freq = { ...s.freq };
  for (const x of linkOf(s.links, id)) if (f) freq[x] = f; else delete freq[x];
  return { ...s, freq };
}
/** เชื่อม b เข้ากับ a · a ยังไม่มีกลุ่มแต่ b มี = a เข้ากลุ่มของ b · ช่องทางเดียวกันในกลุ่ม = ตัวใหม่แทนตัวเก่า */
export function linkPiece(s: PlanPieces, types: PieceType[], a: string, b: string): PlanPieces {
  const plat = (id: string) => types.find((x) => x.id === id)?.platform;
  const ga = linkOf(s.links, a), gb = linkOf(s.links, b);
  if (ga.includes(b)) return s;
  const [base, add] = ga.length === 1 && gb.length > 1 ? [gb, a] : [ga, b];
  const group = [...base.filter((id) => plat(id) !== plat(add)), add];
  const f = base.map((id) => s.freq[id]).find(Boolean) ?? s.freq[add] ?? { n: 1, unit: "week" as const };
  return { links: [...drop(s.links, [...base, add]), group], freq: { ...s.freq, ...Object.fromEntries(group.map((id) => [id, f])) } };
}
/** เลิกเชื่อมประเภทนี้ — จำนวนเดิมยังอยู่ แต่กลายเป็นคนละโพสต์ */
export const unlinkPiece = (s: PlanPieces, id: string): PlanPieces => ({ ...s, links: drop(s.links, [id]) });
/** ย้อนเฉพาะสิ่งที่ before → after เปลี่ยน ไม่ทับของที่แก้ทีหลัง (ปุ่มย้อนกลับค้างหลายอัน กดอันไหนก่อนก็ได้) */
export function undoPlan(now: PlanPieces, before: PlanPieces, after: PlanPieces): PlanPieces {
  const sig = (s: PlanPieces, id: string) => JSON.stringify([s.freq[id] ?? null, [...linkOf(s.links, id)].sort()]);
  const ids = [...new Set([before, after].flatMap((s) => [...Object.keys(s.freq), ...s.links.flat()]))].filter((id) => sig(before, id) !== sig(after, id));
  const freq = { ...now.freq };
  for (const id of ids) if (before.freq[id]) freq[id] = before.freq[id]; else delete freq[id];
  return { freq, links: [...drop(now.links, ids), ...before.links.filter((g) => g.some((id) => ids.includes(id)))] };
}
/** ใช้ชุดเดียวกับช่องทาง from: เชื่อมทุกประเภทที่ from ลงอยู่ เข้ากับประเภทที่คู่กันของ to */
export function linkAllFrom(s: PlanPieces, types: PieceType[], from: string, to: string): { next: PlanPieces; linked: number } {
  let next = s, linked = 0;
  const used = new Set<string>();
  for (const x of activePieces(types).filter((y) => y.platform === from && s.freq[y.id])) {
    const y = linkTargets(types.filter((z) => z.platform === from || !used.has(z.id)), next.links, x, [to])[0];
    if (!y) continue;
    used.add(y.id); next = linkPiece(next, types, x.id, y.id); linked++;
  }
  return { next, linked };
}

export type PieceUnit = { id: string; pieces: PieceAsk[] };
/** ชิ้นงานที่ทีมทำจริง: กลุ่มที่เชื่อม = 1 หน่วย · ที่เหลือ = หน่วยละ 1 ประเภท (id = ประเภทแรกของหน่วย) */
export function pieceUnits(asked: PieceAsk[], links: string[][] = []): PieceUnit[] {
  const out: PieceUnit[] = [], seen = new Set<string>();
  for (const x of asked) {
    if (seen.has(x.id)) continue;
    const g = linkOf(links, x.id), pieces = asked.filter((y) => g.includes(y.id));
    pieces.forEach((y) => seen.add(y.id));
    out.push({ id: x.id, pieces });
  }
  return out;
}
/** กลุ่มที่ใช้จริงในแผนนี้ (ตัดประเภทที่ลบ/ไม่ได้ตั้งจำนวน) */
export const activeLinks = (asked: PieceAsk[], links: string[][] = []) => pieceUnits(asked, links).filter((u) => u.pieces.length > 1).map((u) => u.pieces.map((x) => x.id));
