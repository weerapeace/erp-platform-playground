/**
 * ทะเบียนอัลบั้มอัตโนมัติ (lib/asset-auto-groups) — ทุก folder ที่โค้ดส่งให้ตัวอัปโหลด (/api/admin/upload) ต้องมีชื่อในทะเบียน
 * ไม่งั้นไฟล์ใหม่จะไปกองที่กลุ่ม "อื่น ๆ" ในคลังไฟล์กลาง · เพิ่ม folder ใหม่ = เพิ่มใน FOLDER_GROUPS ด้วย
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  FOLDER_GROUPS, USAGE_GROUPS, LIBRARY_FOLDER_LABEL, knownFolders, folderGroupOf, usageGroupOf,
  buildAutoGroups, arrangeGroups, parseGroupPref, DEFAULT_GROUP_PREF,
} from "../asset-auto-groups";

const ROOT = join(__dirname, "..", "..");
// คำว่า folder ที่ไม่ใช่โฟลเดอร์อัปโหลด (เช่น เลขโฟลเดอร์ Drive / ค่าทดสอบ) — ใส่เพิ่มเมื่อเทสต์จับผิดตัว
// promo-video / promo-video-music = ไฟล์ของงานวิดีโอที่ส่ง no_library=1 (ไม่ลงคลังไฟล์กลาง) · ชิ้นที่ AI สร้างใช้ promo-ai (มีชื่อในทะเบียน)
const NOT_UPLOAD = new Set(["xy", "promo-video", "promo-video-music", "puppet"]);   // puppet = รูปแต่ละชั้นของสตูดิโอขยับรูปวาด (no_library=1 เช่นกัน)

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".") || name === "__tests__") continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(p);
  }
  return out;
}

function scanUploadFolders(): Map<string, string> {
  const found = new Map<string, string>();
  const files = ["app", "components", "lib"].flatMap((d) => walk(join(ROOT, d)));
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    const add = (v: string) => { if (!/^\d+$/.test(v) && !NOT_UPLOAD.has(v) && !found.has(v)) found.set(v, f.slice(ROOT.length + 1)); };
    for (const m of src.matchAll(/\bfolder="([a-z0-9_-]+)"/g)) add(m[1]);
    for (const m of src.matchAll(/append\(\s*"folder",\s*"([a-z0-9_-]+)"/g)) add(m[1]);
    if (/upload/i.test(src)) for (const m of src.matchAll(/\bfolder:\s*"([a-z0-9_-]+)"/g)) add(m[1]);
  }
  return found;
}

describe("asset-auto-groups registry", () => {
  it("every upload folder used in code has a name in the registry", () => {
    const known = knownFolders();
    const missing = [...scanUploadFolders()].filter(([f]) => !known.has(f)).map(([f, file]) => `${f} (${file})`);
    expect(missing, `เพิ่มโฟลเดอร์เหล่านี้ใน FOLDER_GROUPS (lib/asset-auto-groups.ts): ${missing.join(", ")}`).toEqual([]);
  });

  it("folder belongs to one group only, keys unique, Thai + English names", () => {
    const seen = new Map<string, string>();
    for (const g of FOLDER_GROUPS) for (const f of g.folders) {
      expect(seen.get(f), `โฟลเดอร์ ${f} อยู่ 2 กลุ่ม`).toBeUndefined();
      seen.set(f, g.key);
    }
    for (const list of [FOLDER_GROUPS, USAGE_GROUPS]) {
      expect(new Set(list.map((g) => g.key)).size).toBe(list.length);
      for (const g of list) { expect(g.th).toBeTruthy(); expect(g.en).toBeTruthy(); expect(g.icon).toMatch(/^i:[a-z0-9-]+(#[0-9a-f]{6})?$/); }
    }
    // แท็กที่มาเดิมทุกตัวต้องมีกลุ่ม
    for (const f of Object.keys(LIBRARY_FOLDER_LABEL)) expect(folderGroupOf(f), f).not.toBeNull();
  });

  it("merges duplicate folders and sends unknown ones to Other", () => {
    expect(folderGroupOf("canvassketch")?.key).toBe("canvas");
    expect(folderGroupOf("canvas-sketch")?.key).toBe("canvas");
    expect(folderGroupOf("parent-skuspng")?.key).toBe("parent");
    expect(usageGroupOf("canvas:creative_board")?.key).toBe("creative");
    const r = buildAutoGroups([
      { kind: "folder", key: "canvassketch", n: 171 }, { kind: "folder", key: "canvas-sketch", n: 4 },
      { kind: "folder", key: "brand-new-folder", n: 3 }, { kind: "usage", key: "store_listing", n: 10 },
      { kind: "unused", key: "", n: 7 },
    ]);
    const canvas = r.folder.find((g) => g.id === "folder:canvas");
    expect(canvas?.n).toBe(175);
    expect(canvas?.folders).toEqual(["canvassketch", "canvas-sketch"]);
    expect(r.folder.at(-1)?.id).toBe("folder:other");
    expect(r.unknownFolders).toEqual([{ folder: "brand-new-folder", n: 3 }]);
    expect(r.usage.at(-1)).toMatchObject({ id: "unused", n: 7 });
  });

  it("arranges by pin → order → default and hides hidden groups", () => {
    const r = buildAutoGroups([{ kind: "folder", key: "storefront-products", n: 100 }, { kind: "folder", key: "skus", n: 50 }, { kind: "folder", key: "promo-covers", n: 10 }]);
    const pref = { ...DEFAULT_GROUP_PREF, pinned: ["folder:promo"], hidden: ["folder:sku"] };
    expect(arrangeGroups(r.folder, pref).map((g) => g.id)).toEqual(["folder:promo", "folder:web-products"]);
    expect(arrangeGroups(r.folder, pref, true).map((g) => g.id)).toEqual(["folder:promo", "folder:web-products", "folder:sku"]);
    expect(parseGroupPref({ hidden: ["a", 1], collapsed: { mine: 1 } })).toEqual({ hidden: ["a"], pinned: [], order: [], collapsed: { folder: false, usage: false, mine: true } });
    expect(parseGroupPref(null)).toBeNull();
  });
});
