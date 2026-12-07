/**
 * Vector Editor — ตัวอ่าน/เขียน SVG แบบเบา (ไฟล์ pure ไม่พึ่ง DOM: ใช้ได้ใน Web Worker · เทสต์ใน Node ได้)
 *   อ่านข้อความ SVG → ต้นไม้ { tag, attrs, children } → เขียนกลับเป็นข้อความ
 *   ไม่ได้เป็นตัวอ่าน XML เต็มรูปแบบ — พอสำหรับ SVG จาก MuPDF / Illustrator / Inkscape / CorelDRAW / ลูกค้า
 *   (รองรับ คอมเมนต์ · CDATA · <!DOCTYPE> · <?xml?> · ค่าในเครื่องหมาย ' หรือ ")
 * ใช้ที่: lib/vector-editor/import-svg.ts (ล้าง SVG + ต้นไม้โครงสร้าง) · เทสต์ lib/__tests__/vector-import.test.ts
 */

export type XAttr = [name: string, value: string];
export type XNode =
  | { t: "el"; tag: string; attrs: XAttr[]; children: XNode[] }
  | { t: "text"; raw: string }     // ข้อความ (เก็บแบบเดิมที่ escape แล้ว)
  | { t: "raw"; raw: string };     // คอมเมนต์ / CDATA / doctype — เขียนกลับตามเดิม (คอมเมนต์ถูกตัดตอนล้าง)

export type XEl = Extract<XNode, { t: "el" }>;

const ATTR_RE = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

function parseAttrs(s: string): XAttr[] {
  const out: XAttr[] = [];
  ATTR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR_RE.exec(s))) out.push([m[1], m[2] ?? m[3] ?? m[4] ?? ""]);
  return out;
}

/** ข้อความ SVG → โหนดรากทั้งหมด (ปกติมี <svg> ตัวเดียว + raw ด้านหน้า) */
export function parseXml(src: string): XNode[] {
  const root: XEl = { t: "el", tag: "#root", attrs: [], children: [] };
  const stack: XEl[] = [root];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf("<", i);
    if (lt < 0) { pushText(src.slice(i)); break; }
    if (lt > i) pushText(src.slice(i, lt));
    if (src.startsWith("<!--", lt)) { const e = src.indexOf("-->", lt + 4); const end = e < 0 ? n : e + 3; top().children.push({ t: "raw", raw: src.slice(lt, end) }); i = end; continue; }
    if (src.startsWith("<![CDATA[", lt)) { const e = src.indexOf("]]>", lt + 9); const end = e < 0 ? n : e + 3; top().children.push({ t: "raw", raw: src.slice(lt, end) }); i = end; continue; }
    if (src.startsWith("<!", lt) || src.startsWith("<?", lt)) {
      // doctype อาจมี [ ... ] ซ้อน
      let j = lt + 2, depth = 0;
      for (; j < n; j++) { const c = src[j]; if (c === "[") depth++; else if (c === "]") depth--; else if (c === ">" && depth <= 0) break; }
      top().children.push({ t: "raw", raw: src.slice(lt, j + 1) }); i = j + 1; continue;
    }
    if (src[lt + 1] === "/") {
      const gt = src.indexOf(">", lt);
      const tag = src.slice(lt + 2, gt < 0 ? n : gt).trim();
      // ปิดแท็กที่ตรงกัน (ไฟล์เพี้ยน = ปิดจนเจอ)
      for (let k = stack.length - 1; k > 0; k--) if (stack[k].tag === tag) { stack.length = k; break; }
      i = gt < 0 ? n : gt + 1; continue;
    }
    // แท็กเปิด: หา > ที่ไม่อยู่ในเครื่องหมายคำพูด
    let j = lt + 1, q = "";
    for (; j < n; j++) { const c = src[j]; if (q) { if (c === q) q = ""; } else if (c === '"' || c === "'") q = c; else if (c === ">") break; }
    const inner = src.slice(lt + 1, j);
    const selfClose = inner.endsWith("/");
    const body = selfClose ? inner.slice(0, -1) : inner;
    const sp = body.search(/\s/);
    const tag = sp < 0 ? body : body.slice(0, sp);
    const el: XEl = { t: "el", tag, attrs: sp < 0 ? [] : parseAttrs(body.slice(sp)), children: [] };
    top().children.push(el);
    if (!selfClose) stack.push(el);
    i = j + 1;
  }
  return root.children;

  function top() { return stack[stack.length - 1]; }
  function pushText(s: string) { if (s) top().children.push({ t: "text", raw: s }); }
}

const escAttr = (v: string) => v.replace(/&(?!(?:[a-z]+|#\d+|#x[0-9a-f]+);)/gi, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export function serializeXml(nodes: XNode[]): string {
  let out = "";
  const walk = (x: XNode) => {
    if (x.t !== "el") { out += x.raw; return; }
    out += `<${x.tag}`;
    for (const [k, v] of x.attrs) out += ` ${k}="${escAttr(v)}"`;
    if (!x.children.length) { out += "/>"; return; }
    out += ">";
    x.children.forEach(walk);
    out += `</${x.tag}>`;
  };
  nodes.forEach(walk);
  return out;
}

export const attr = (el: XEl, name: string): string | undefined => el.attrs.find(([k]) => k === name)?.[1];
export function setAttr(el: XEl, name: string, value: string): void {
  const a = el.attrs.find(([k]) => k === name);
  if (a) a[1] = value; else el.attrs.push([name, value]);
}
export function delAttr(el: XEl, name: string): void { el.attrs = el.attrs.filter(([k]) => k !== name); }
/** ชื่อแท็กไม่รวม namespace (svg:path → path) */
export const localTag = (tag: string) => { const i = tag.indexOf(":"); return (i < 0 ? tag : tag.slice(i + 1)).toLowerCase(); };

/** ถอด &amp; &lt; &#3585; ฯลฯ ในข้อความ */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (k === "amp") return "&"; if (k === "lt") return "<"; if (k === "gt") return ">"; if (k === "quot") return '"'; if (k === "apos") return "'";
    const cp = k.startsWith("#x") ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return Number.isFinite(cp) && cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : m;
  });
}
