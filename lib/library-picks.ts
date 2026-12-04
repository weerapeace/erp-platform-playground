/** แยกรูปที่เลือกจากคลัง: รูปใหม่ (ลำดับตามที่กด) / รูปที่อยู่ในช่องแล้ว (ข้าม) — ใช้ใน ImageAttach / ImageAttachKeys */
export function splitLibraryPicks<T extends { r2_key: string }>(picked: T[], existing: string[]): { fresh: T[]; skipped: number } {
  const have = new Set(existing);
  const fresh: T[] = [];
  for (const a of picked) { if (!a.r2_key || have.has(a.r2_key)) continue; have.add(a.r2_key); fresh.push(a); }
  return { fresh, skipped: picked.length - fresh.length };
}
