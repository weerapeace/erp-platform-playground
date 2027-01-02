// ============================================================
// กติกาของป๊อปสร้างคอนเทนต์ป๊อปเดียว (pure) — เก็บเป็นแผน / สร้างของจริง (เจ้าของเลือก 2027-01-02)
// หน้าจอ: app/tasks/content/content-create-modal
// ============================================================

/** ช่องทางของชุด/ที่เลือกไว้ → ตัดตัวที่แบรนด์ตั้งไว้ว่าไม่ลง · ไม่เหลือเลย = ใช้ช่องทางของแบรนด์ · แบรนด์ยังไม่ตั้ง = ไม่ยุ่ง */
export function fitBrandPlatforms(list: string[], allow: string[] | null | undefined): string[] {
  if (!Array.isArray(allow)) return list;
  const kept = list.filter((p) => allow.includes(p));
  return kept.length ? kept : [...allow];
}

export type MissingForReal = "media" | "platforms" | "post_types" | "brand" | "date";
/** ถ้าจะสร้างเป็นของจริง ยังขาดอะไร (เตือนอย่างเดียว ไม่ห้าม) */
export function missingForReal(f: { mediaCount: number; platforms: string[]; post_types: string[]; brand_id: string; date: string }): MissingForReal[] {
  return [
    ...(f.mediaCount ? [] : ["media" as const]), ...(f.platforms.length ? [] : ["platforms" as const]), ...(f.post_types.length ? [] : ["post_types" as const]),
    ...(f.brand_id ? [] : ["brand" as const]), ...(f.date ? [] : ["date" as const]),
  ];
}

/** ส่งเฉพาะช่องที่เปลี่ยน (แก้แผนเดิม) */
export function changedFields(now: Record<string, unknown>, before: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v ?? null) !== JSON.stringify(before[k] ?? null)));
}
