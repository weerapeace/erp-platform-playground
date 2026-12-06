// คลังไฟล์: ตัวช่วยแท็ก (เรียง · จัดกลุ่ม · หาแท็กชื่อคล้ายกัน) — ใช้ร่วม แถบแท็ก / ตัวจัดการแท็ก / ตัวเลือกแท็ก
import type { AssetTag, AssetTagGroup } from "@/app/api/assets/tags/route";

export type TagSort = "count" | "az";
export const UNGROUPED_ID = "__ungrouped__";
export const FALLBACK_TAG_COLOR = "#cbd5e1";

export function sortTags(list: AssetTag[], sort: TagSort): AssetTag[] {
  return list.slice().sort((a, b) => (sort === "count" ? b.count - a.count : 0) || a.name.localeCompare(b.name, "th"));
}

/** สีของแท็ก: สีของตัวเอง > สีกลุ่ม > เทาอ่อน */
export function tagColor(tag: AssetTag, groupById: Map<string, AssetTagGroup>): string {
  return tag.color || (tag.group_id ? groupById.get(tag.group_id)?.color : null) || FALLBACK_TAG_COLOR;
}

/** แบ่งแท็กเป็นกลุ่มตามลำดับกลุ่ม (+ "ยังไม่จัดกลุ่ม" ท้ายสุดก่อนกลุ่มระบบ) — ข้ามกลุ่มที่ว่าง */
export function groupTags(list: AssetTag[], groups: AssetTagGroup[]): { group: AssetTagGroup; tags: AssetTag[] }[] {
  const ungrouped: AssetTagGroup = { id: UNGROUPED_ID, name: "ยังไม่จัดกลุ่ม", color: null, sort_order: 85, is_system: false };
  const known = new Set(groups.map((g) => g.id));
  const all = [...groups, ungrouped].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "th"));
  return all
    .map((group) => ({ group, tags: list.filter((t) => (group.id === UNGROUPED_ID ? !t.group_id || !known.has(t.group_id) : t.group_id === group.id)) }))
    .filter((x) => x.tags.length > 0);
}

const norm = (s: string) => s.toLowerCase().replace(/png$/, "").replace(/[\s\-_()（）[\]{}.,/\\]+/g, "").replace(/s$/, "");

/**
 * แท็กที่ชื่อคล้ายกัน (น่าจะเป็นแท็กเดียวกันสะกดต่างกัน) → tagId → เลขกลุ่ม (1, 2, …)
 * เกณฑ์: ชื่อตัดช่องว่าง/ขีด/วงเล็บแล้วเหมือนกัน หรือชื่อหนึ่งอยู่ในอีกชื่อ (ยาว ≥ 4 ตัว) — เป็นแค่ "คำใบ้" ให้คนตัดสินใจ ไม่รวมเอง
 */
export function similarTagGroups(list: AssetTag[]): Map<string, number> {
  const parent = new Map<string, string>();
  const find = (x: string): string => { const p = parent.get(x) ?? x; if (p === x) return x; const r = find(p); parent.set(x, r); return r; };
  const n = list.map((t) => ({ id: t.id, k: norm(t.name) }));
  for (let i = 0; i < n.length; i++)
    for (let j = i + 1; j < n.length; j++) {
      const a = n[i].k, b = n[j].k;
      if (!a || !b) continue;
      const same = a === b || (Math.min(a.length, b.length) >= 4 && (a.includes(b) || b.includes(a)));
      if (same) parent.set(find(n[i].id), find(n[j].id));
    }
  const roots = new Map<string, string[]>();
  for (const t of n) { const r = find(t.id); roots.set(r, [...(roots.get(r) ?? []), t.id]); }
  const out = new Map<string, number>();
  let no = 0;
  for (const ids of roots.values()) if (ids.length > 1) { no++; for (const id of ids) out.set(id, no); }
  return out;
}
