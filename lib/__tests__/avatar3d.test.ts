import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  A3D_LOOK_ID, activeAvatar3d, decodePiece, encodePiece, itemHash, normalizeShot, pic3dMap, mergeFest, planSync, stableJson,
  type LocalItem, type RemoteItem, type SyncBase, type SyncStep,
} from "@/lib/avatar3d";
import { photoOff, photoOn, type ProfileForPhoto } from "@/lib/avatar3d-photo";

const files = new Map<string, number>(), trashed: string[] = [];
vi.mock("@/lib/r2", () => ({
  r2HeadSize: async (k: string) => files.get(k) ?? null,
  r2MoveToTrash: async (k: string) => { trashed.push(k); files.delete(k); return `trash/${k}`; },
}));
import { chunkKey, cleanItemData, isMissingDb, listItems, putItems } from "@/lib/avatar3d-server";

// ── ฐานข้อมูลปลอม (เฉพาะคำสั่งที่ใช้) ───────────────────────────────────────────
type R = Record<string, unknown>;
function fakeDb(rows: R[] = [], opt: { missing?: boolean; refuse?: string; beforeUpdate?: () => void } = {}) {
  const audit: R[] = [];
  const from = (table: string) => {
    const f: ((r: R) => boolean)[] = []; let op = "select", payload: R | R[] = {}, head = false, one = false;
    const run = () => {
      if (opt.missing) return { data: null, error: { code: "42P01", message: 'relation "public.avatar3d_items" does not exist' }, count: null };
      if (table === "audit_logs") { audit.push(...(Array.isArray(payload) ? payload : [payload])); return { data: null, error: null }; }
      if (op === "insert") {
        const p = payload as R; if (opt.refuse === p.kind) return { data: null, error: { code: "23514", message: "check" } };
        if (rows.some((r) => r.user_id === p.user_id && r.id === p.id)) return { data: null, error: { code: "23505", message: "dup" } };
        rows.push({ name: null, bytes: 0, file_up: null, file_parts: null, deleted_at: null, created_at: "1", ...p }); return { data: null, error: null };
      }
      if (op === "update") opt.beforeUpdate?.();
      const hit = rows.filter((r) => f.every((x) => x(r)));
      if (op === "update") { hit.forEach((r) => Object.assign(r, payload)); return { data: hit.map((r) => ({ rev: r.rev })), error: null }; }
      if (op === "delete") { hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return { data: null, error: null }; }
      const copy = JSON.parse(JSON.stringify(hit)) as R[];
      return { data: head ? null : one ? copy[0] ?? null : copy, error: null, count: hit.length };
    };
    const q: R = {
      select: (_c?: string, o?: { head?: boolean }) => { if (o?.head) head = true; return q; },
      insert: (p: R | R[]) => { op = "insert"; payload = p; return q; }, update: (p: R) => { op = "update"; payload = p; return q; }, delete: () => { op = "delete"; return q; },
      eq: (k: string, v: unknown) => { f.push((r) => r[k] === v); return q; }, is: (k: string, v: unknown) => { f.push((r) => (r[k] ?? null) === v); return q; },
      not: (k: string, _o: string, v: unknown) => { f.push((r) => (r[k] ?? null) !== v); return q; }, gt: (k: string, v: number) => { f.push((r) => Number(r[k]) > v); return q; },
      order: () => q, limit: () => q, maybeSingle: () => { one = true; return q; }, then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
    };
    return q;
  };
  return { admin: { from } as never, rows, audit };
}
const me = { id: "u1", name: "test" };
const slot = (id: string, rev = 0, data: R = { s: { top: 1 } }) => ({ id, kind: "slot", rev, data });

describe("เทียบเครื่องกับบัญชี", () => {
  const L = (id: string, hash: string, kind: LocalItem["kind"] = "slot"): LocalItem => ({ id, kind, hash });
  const R = (id: string, hash: string, rev: number, deleted = false, kind: LocalItem["kind"] = "slot"): RemoteItem => ({ id, kind, hash, rev, deleted });
  const run = (local: LocalItem[], remote: RemoteItem[], base: SyncBase = {}, gone: string[] = [], lookIsNew = false): SyncStep[] => planSync({ local, remote, base, gone, lookIsNew });
  it("ของในเครื่องที่บัญชียังไม่มี = ส่งขึ้น · ของในบัญชีที่เครื่องไม่มี = ดึงลง", () => {
    expect(run([L("a1a", "x")], [R("b1b", "y", 3)])).toEqual([{ do: "push", id: "a1a", kind: "slot", rev: 0 }, { do: "pull", id: "b1b", kind: "slot" }]);
  });
  it("หายไปจากเครื่องเฉย ๆ (ล้างข้อมูลเบราว์เซอร์) ไม่ใช่การลบ → ดึงกลับ", () => {
    expect(run([], [R("a1a", "x", 2)], { a1a: { rev: 2, h: "x" } })).toEqual([{ do: "pull", id: "a1a", kind: "slot" }]);
  });
  it("กดลบเท่านั้นถึงลบในบัญชี", () => {
    expect(run([], [R("a1a", "x", 2)], { a1a: { rev: 2, h: "x" } }, ["a1a"])).toEqual([{ do: "delete", id: "a1a", kind: "slot", rev: 2 }]);
    expect(run([], [], {}, ["a1a"])).toEqual([{ do: "forget", id: "a1a" }]);
  });
  it("แก้ฝั่งเดียว = ฝั่งนั้นชนะ", () => {
    const base = { a1a: { rev: 2, h: "x" } };
    expect(run([L("a1a", "new")], [R("a1a", "x", 2)], base)).toEqual([{ do: "push", id: "a1a", kind: "slot", rev: 2 }]);
    expect(run([L("a1a", "x")], [R("a1a", "new", 3)], base)).toEqual([{ do: "pull", id: "a1a", kind: "slot" }]);
  });
  it("แก้ทั้งสองฝั่ง = เก็บทั้งสองตัว ไม่ทับเงียบ ๆ", () => {
    expect(run([L("a1a", "mine")], [R("a1a", "theirs", 3)], { a1a: { rev: 2, h: "x" } })).toEqual([{ do: "keepBoth", id: "a1a", kind: "slot", rev: 3 }]);
    expect(run([L("a1a", "mine")], [R("a1a", "theirs", 3)])).toEqual([{ do: "keepBoth", id: "a1a", kind: "slot", rev: 3 }]);
  });
  it("แก้แล้วเหมือนกันพอดี = แค่จำรุ่น", () => {
    expect(run([L("a1a", "z")], [R("a1a", "z", 7)], { a1a: { rev: 2, h: "x" } })).toEqual([{ do: "same", id: "a1a", rev: 7, h: "z" }]);
  });
  it("ถูกลบจากอีกเครื่อง: ไม่ได้แก้ = เอาออก · แก้ค้างไว้ = เก็บของที่แก้", () => {
    const base = { a1a: { rev: 2, h: "x" } };
    expect(run([L("a1a", "x")], [R("a1a", "?", 3, true)], base)).toEqual([{ do: "drop", id: "a1a", kind: "slot" }]);
    expect(run([L("a1a", "edited")], [R("a1a", "?", 3, true)], base)).toEqual([{ do: "push", id: "a1a", kind: "slot", rev: 3 }]);
  });
  it("เปิดเครื่องใหม่ครั้งแรก: ตัวในบัญชีขึ้นจอ · ตัวที่แต่งค้างในเครื่องไม่หาย", () => {
    const r = [R(A3D_LOOK_ID, "acct", 4, false, "look")], l = [L(A3D_LOOK_ID, "local", "look")];
    expect(run(l, r, {}, [], true)).toEqual([{ do: "pull", id: "look", kind: "look" }]);
    expect(run(l, r, {}, [], false)).toEqual([{ do: "swapLook", id: "look" }]);
  });
});

describe("ลายนิ้วมือของค่า", () => {
  it("สลับลำดับช่อง/เปลี่ยนแท็บ/รูปปุ่มเล็ก ไม่นับว่าแก้", () => {
    expect(stableJson({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(stableJson({ a: [2, { c: 2, d: 1 }], b: 1 }));
    expect(itemHash("slot", { s: { top: 1, tab: "hair" }, img: "a" })).toBe(itemHash("slot", { img: "b", s: { tab: "face", top: 1 } }));
    expect(itemHash("slot", { s: { top: 1 } })).not.toBe(itemHash("slot", { s: { top: 2 } }));
    expect(itemHash("logo", { img: "a" })).not.toBe(itemHash("logo", { img: "b" }));
  });
});

describe("ไฟล์ของชิ้นที่นำเข้า", () => {
  it("เข้ารหัสแล้วอ่านกลับได้ครบ (ตัวเลข · ภาพ · ชั้นซ้อน)", async () => {
    const rec = { id: "1234567", tex: { z: Uint8Array.from([1, 2, 3]) }, at: { position: { r: Float32Array.from([1.5, -2]) }, ix: Uint32Array.from([7, 70000]) }, ref: new Blob([Uint8Array.from([9, 8])], { type: "image/png" }), n: 5, s: "ก", no: undefined };
    const back = decodePiece(await encodePiece(rec)) as typeof rec;
    expect([...back.tex.z]).toEqual([1, 2, 3]);
    expect([...back.at.position.r]).toEqual([1.5, -2]);
    expect([...back.at.ix]).toEqual([7, 70000]);
    expect(back.ref.type).toBe("image/png");
    expect([...new Uint8Array(await back.ref.arrayBuffer())]).toEqual([9, 8]);
    expect(back.n).toBe(5); expect(back.s).toBe("ก");
  });
  it("ไฟล์เพี้ยน/ตำแหน่งเกิน/ชนิดแปลก = ไม่รับ", async () => {
    const good = await encodePiece({ a: Uint8Array.from([1, 2, 3, 4]) });
    expect(() => decodePiece(good.slice(0, good.length - 2))).toThrow();
    expect(() => decodePiece(new Uint8Array(20))).toThrow();
    const mk = (o: unknown) => { const h = new TextEncoder().encode(JSON.stringify(o)), u = new Uint8Array(8 + h.length + 4); new DataView(u.buffer).setUint32(0, 0x33444131, true); new DataView(u.buffer).setUint32(4, h.length, true); u.set(h, 8); return u; };
    expect(() => decodePiece(mk({ a: { $a: "constructor", o: 0, n: 4 } }))).toThrow();
    expect(() => decodePiece(mk({ a: { $a: "f32", o: 0, n: 3 } }))).toThrow();
    expect(() => decodePiece(mk({ a: { $a: "u8", o: -1, n: 3 } }))).toThrow();
    expect(({} as R).x).toBeUndefined();
    decodePiece(new Uint8Array(mk(JSON.parse('{"__proto__":{"x":1}}'))));
    expect(({} as R).x).toBeUndefined();
  });
});

describe("รูปโปรไฟล์ 3D", () => {
  const K = (n: string) => `avatars/3d-${n.repeat(12)}-p.webp`;
  const next = { ...normalizeShot({ crop: "half", yaw: 0.2, zoom: 1.1, bg: "#AABBCC" }), photo_key: K("a"), half_key: K("b"), face_key: K("c"), sig: "s1", follow: true };
  const prof = (o: Partial<ProfileForPhoto> = {}): ProfileForPhoto => ({ avatar_url: "avatars/old.webp", avatar_config: null, avatar_season_photo: null, avatar_3d: null, ...o });
  it("เปิดแล้วปิด = กลับรูปเดิม และจิบิกลับมาเป็นรูปเหมือนเดิม", () => {
    const p0 = prof({ avatar_config: { g: "f", use_as_photo: true } }), on = photoOn(p0, next, 1000).patch, p1 = { ...p0, ...on } as ProfileForPhoto;
    expect(p1.avatar_url).toBe(K("a")); expect(p1.avatar_config).toEqual({ g: "f", use_as_photo: false });
    const act = activeAvatar3d(p1.avatar_3d, p1.avatar_url)!; expect(act.bg).toBe("#aabbcc");
    const p2 = { ...p1, ...photoOff(p1, act) } as ProfileForPhoto;
    expect(p2.avatar_url).toBe("avatars/old.webp"); expect(p2.avatar_config).toEqual({ g: "f", use_as_photo: true });
    expect(activeAvatar3d(p2.avatar_3d, p2.avatar_url)).toBeNull();
  });
  it("ตอนใส่ชุดเทศกาลอยู่ จำรูปปกติ ไม่ใช่รูปเทศกาล", () => {
    const p0 = prof({ avatar_url: "avatars/xmas.webp", avatar_season_photo: { key: "avatars/xmas.webp", normal: "avatars/me.webp" }, avatar_config: { use_as_photo: true } });
    const p = photoOn(p0, next, 0).patch;
    expect((p.avatar_3d as R).prev_photo).toBe("avatars/me.webp"); expect(p.avatar_season_photo).toBeNull();
  });
  it("ถ่ายใหม่ระหว่างใช้อยู่: รูปเดิมที่จำไว้ไม่เปลี่ยน · รูปเก่าทิ้งหลัง 1 วัน", () => {
    const p0 = prof(), p1 = { ...p0, ...photoOn(p0, next, 0).patch } as ProfileForPhoto;
    const n2 = { ...next, photo_key: K("d"), half_key: K("e"), face_key: K("f"), sig: "s2" }, r2 = photoOn(p1, n2, 1000), p2 = { ...p1, ...r2.patch } as ProfileForPhoto;
    expect((p2.avatar_3d as R).prev_photo).toBe("avatars/old.webp"); expect(r2.trash).toEqual([]);
    const r3 = photoOn(p2, { ...n2, photo_key: K("g"), half_key: K("h"), face_key: K("j") }, 3 * 86_400_000);
    expect(r3.trash.sort()).toEqual([K("b"), K("c")].sort());
  });
  it("เปลี่ยนรูปจากที่อื่น = เลิกใช้รูป 3D เองทุกที่", () => {
    const p1 = { ...prof(), ...photoOn(prof(), next, 0).patch };
    expect(pic3dMap([{ id: "u", employee_id: "e", avatar_url: p1.avatar_url, avatar_3d: p1.avatar_3d }]).get("e")?.half).toBe(K("b"));
    expect(pic3dMap([{ id: "u", employee_id: "e", avatar_url: "avatars/new.jpg", avatar_3d: p1.avatar_3d }]).size).toBe(0);
    expect(activeAvatar3d({ ...(p1.avatar_3d as R), half_key: "https://x/y.png" }, p1.avatar_url as string)).toBeNull();
  });
});

describe("บันทึกลงบัญชี", () => {
  beforeEach(() => { files.clear(); trashed.length = 0; });
  it("ยังไม่มีตาราง = บอก off ไม่พัง", async () => {
    const d = fakeDb([], { missing: true });
    expect(await listItems(d.admin, "u1")).toEqual({ off: true });
    expect((await putItems(d.admin, me, [slot("a1a")]))[0]).toMatchObject({ code: "off" });
    expect(isMissingDb({ code: "PGRST204", message: "x" })).toBe(true); expect(isMissingDb({ code: "23505", message: "x" })).toBe(false);
  });
  it("สร้าง → แก้ → รุ่นไม่ตรงได้ค่าปัจจุบันกลับมา ไม่ทับ", async () => {
    const d = fakeDb();
    expect(await putItems(d.admin, me, [slot("a1a")])).toEqual([{ id: "a1a", rev: 1 }]);
    expect(await putItems(d.admin, me, [slot("a1a", 1, { s: { top: 2 } })])).toEqual([{ id: "a1a", rev: 2 }]);
    const r = await putItems(d.admin, me, [slot("a1a", 1, { s: { top: 9 } })]);
    expect(r[0]).toMatchObject({ id: "a1a", conflict: { rev: 2, data: { s: { top: 2 } } } });
    expect(d.rows[0].data).toEqual({ s: { top: 2 } });
    expect(d.audit.map((a) => a.action)).toEqual(["create", "update"]);
  });
  it("สองเครื่องกดพร้อมกันพอดี: คนหลังได้ conflict", async () => {
    const rows: R[] = [{ user_id: "u1", id: "a1a", kind: "slot", name: null, data: { s: { top: 1 } }, rev: 1, bytes: 0, file_up: null, file_parts: null, deleted_at: null, updated_at: "2026-01-01" }];
    const d = fakeDb(rows, { beforeUpdate: () => { rows[0].rev = 2; rows[0].data = { s: { top: 5 } }; } });
    expect((await putItems(d.admin, me, [slot("a1a", 1, { s: { top: 9 } })]))[0]).toMatchObject({ conflict: { rev: 2 } });
    expect(rows[0].data).toEqual({ s: { top: 5 } });
  });
  it("เห็นและแก้ได้เฉพาะของตัวเอง", async () => {
    const d = fakeDb([{ user_id: "u2", id: "a1a", kind: "slot", name: "ของคนอื่น", data: { s: { top: 1 } }, rev: 4, bytes: 0, file_up: null, file_parts: null, deleted_at: null, updated_at: "2026-01-01" }]);
    expect(await putItems(d.admin, me, [slot("a1a")])).toEqual([{ id: "a1a", rev: 1 }]);
    expect(d.rows.find((r) => r.user_id === "u2")?.rev).toBe(4);
    const l = await listItems(d.admin, "u1"); expect("items" in l && l.items.length).toBe(1);
  });
  it("ลบ = ถังขยะ เอาคืนได้ · เกิน 30 วันลบจริงพร้อมไฟล์", async () => {
    const d = fakeDb(); await putItems(d.admin, me, [slot("a1a")]);
    expect((await putItems(d.admin, me, [{ id: "a1a", kind: "slot", rev: 1, deleted: true }]))[0]).toEqual({ id: "a1a", rev: 2 });
    expect(d.rows[0].deleted_at).toBeTruthy();
    expect((await putItems(d.admin, me, [{ id: "a1a", kind: "slot", rev: 2, deleted: false }]))[0]).toEqual({ id: "a1a", rev: 3 });
    expect(d.rows[0].deleted_at).toBeNull(); expect(d.audit.map((a) => a.action)).toEqual(["create", "delete", "restore"]);
    Object.assign(d.rows[0], { deleted_at: "2020-01-01T00:00:00Z", file_up: "abcabcabcabc", file_parts: 1 });
    await listItems(d.admin, "u1"); expect(d.rows.length).toBe(0); expect(trashed).toEqual([chunkKey("u1", "abcabcabcabc", 0)]);
  });
  it("ไฟล์: ต้องมาครบ · ไม่เกิน 10 MB ต่อชิ้น · ไม่เกิน 100 MB ต่อคน (วัดขนาดจริง)", async () => {
    const MB = 1024 * 1024, d = fakeDb(), piece = (id: string, up: string, parts: number, rev = 0) => ({ id, kind: "piece", rev, data: { c: { name: "x" } }, file: { up, parts, bytes: 1 } });
    expect((await putItems(d.admin, me, [piece("p11", "aaaaaaaaaaaa", 1)]))[0]).toMatchObject({ code: "file" });
    for (let i = 0; i < 4; i++) files.set(chunkKey("u1", "aaaaaaaaaaaa", i), 3 * MB);
    expect((await putItems(d.admin, me, [piece("p11", "aaaaaaaaaaaa", 4)]))[0]).toMatchObject({ code: "big" });
    files.set(chunkKey("u1", "bbbbbbbbbbbb", 0), 3 * MB);
    expect((await putItems(d.admin, me, [piece("p11", "bbbbbbbbbbbb", 1)]))[0]).toEqual({ id: "p11", rev: 1 });
    expect(d.rows[0].bytes).toBe(3 * MB);
    d.rows.push({ user_id: "u1", id: "big", kind: "piece", data: {}, rev: 1, bytes: 96 * MB, deleted_at: null });
    files.set(chunkKey("u1", "cccccccccccc", 0), 2 * MB);
    expect((await putItems(d.admin, me, [piece("p22", "cccccccccccc", 1)]))[0]).toMatchObject({ code: "quota" });
    // เปลี่ยนไฟล์ของชิ้นเดิม: ไฟล์เก่าไปถังขยะ และไม่นับซ้ำ
    files.set(chunkKey("u1", "dddddddddddd", 0), 3 * MB);
    expect((await putItems(d.admin, me, [piece("p11", "dddddddddddd", 1, 1)]))[0]).toEqual({ id: "p11", rev: 2 });
    expect(trashed).toContain(chunkKey("u1", "bbbbbbbbbbbb", 0));
  });
  it("ค่าที่ส่งมา = ของนอก: รูปปลอม ใหญ่เกิน รหัสแปลก ไม่รับ", async () => {
    expect(cleanItemData("slot", { s: { a: 1 }, img: "javascript:alert(1)" })).toEqual({ s: { a: 1 } });
    expect(typeof cleanItemData("logo", { img: "https://x/y.png" })).toBe("string");
    expect(typeof cleanItemData("slot", { s: "x".repeat(500_000) })).toBe("string");
    const d = fakeDb(), bad = await putItems(d.admin, me, [{ ...slot("../x") }, { ...slot("a1a"), kind: "zzz" }, { ...slot("look") }, null]);
    expect(bad.every((b) => "error" in b)).toBe(true); expect(d.rows.length).toBe(0);
  });
  it("ท่ามือของฉัน: เก็บได้ · ฐานข้อมูลยังไม่รู้จักชนิดนี้ = ปฏิเสธเฉพาะชิ้นนั้น ชิ้นอื่นเก็บต่อ (ห้ามเป็น db เพราะหน้าจอจะลองซ้ำทั้งชุด)", async () => {
    const hand = { id: "h11", kind: "hand", rev: 0, name: "สู้ ๆ", data: { n: "สู้ ๆ", v: [1] } }, ok = fakeDb();
    expect((await putItems(ok.admin, me, [hand]))[0]).toEqual({ id: "h11", rev: 1 });
    const d = fakeDb([], { refuse: "hand" }), r = await putItems(d.admin, me, [hand, slot("s11")]);
    expect(r[0]).toMatchObject({ id: "h11", code: "bad" }); expect(r[1]).toEqual({ id: "s11", rev: 1 });
    expect(d.rows.map((x) => x.kind)).toEqual(["slot"]);
  });
  it("เทศกาล: เก็บได้ · แก้ชนกันจากสองเครื่อง = รวมรายการ ลบต้องลบทั้งคู่", async () => {
    const d = fakeDb();
    expect((await putItems(d.admin, me, [{ id: "fest-xm", kind: "fest", rev: 0, name: "คริสต์มาส", data: { a: ["top:xmPina"] } }]))[0]).toEqual({ id: "fest-xm", rev: 1 });
    expect(mergeFest({ n: "ก", a: ["top:a", "top:b"] }, { n: "ข", a: ["top:b", "bot:c"], h: 5 })).toEqual({ n: "ก", a: ["top:a", "top:b", "bot:c"] });
    expect(mergeFest({ n: "ก" }, { a: ["top:b"] })).toEqual({ n: "ก", a: ["top:b"] });
    expect(mergeFest({ h: 1 }, { h: 2 })).toEqual({ h: 1 });
  });
  it("หน้าของฉัน (ปั้นเอง): เก็บได้พร้อมชื่อ", async () => {
    const d = fakeDb();
    expect((await putItems(d.admin, me, [{ id: "face1", kind: "face", rev: 0, name: "แก้มป่อง", data: { g: "f", nm: "แก้มป่อง", m: { f5: 0.2, kF: "~100~1~0.1000~AAAA~" } } }]))[0]).toEqual({ id: "face1", rev: 1 });
    expect(d.rows[0]).toMatchObject({ kind: "face", name: "แก้มป่อง" });
  });
  it("ตัวที่แต่งอยู่: จดประวัติไม่ถี่กว่า 10 นาที", async () => {
    const d = fakeDb(), look = (rev: number, top: number) => ({ id: "look", kind: "look", rev, data: { top } });
    await putItems(d.admin, me, [look(0, 1)]); await putItems(d.admin, me, [look(1, 2)]);
    expect(d.audit.length).toBe(1);
    d.rows[0].updated_at = "2026-01-01T00:00:00Z"; await putItems(d.admin, me, [look(2, 3)]);
    expect(d.audit.length).toBe(2);
  });
});
