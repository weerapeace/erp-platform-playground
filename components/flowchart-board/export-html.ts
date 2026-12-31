// แปลงกระดาน flowchart → HTML ที่ใส่ style ในบรรทัดล้วน (ไม่พึ่ง class/Tailwind)
// เพื่อส่งเข้าตัวแปลงรูปกลาง lib/html-to-png (htmlToPngBlob) → ปุ่ม "บันทึกเป็นรูป"
// สี/รูปทรงอ่านจาก lib/flowchart ชุดเดียวกับบนจอ · เส้นใช้สูตรเดียวกับบนจอ (./edge-path — หักมุม · ตรง · โค้ง)
// ลำดับวาด: กรอบโซน (หลังสุด) → เส้น → กล่อง → ป้ายบนเส้น · ไอคอนไฟล์/ที่เก็บ = SVG ตัวเดียวกับบนจอ

import { tableWidths } from "@/lib/flow-note-table";
import { PROGRAM_ICON } from "@/lib/flow-programs";
import { Position } from "@xyflow/react";
import { flowEdgePath } from "./edge-path";
import { fileTypeSvg } from "@/lib/file-types";
import { storagePlaceOf, storagePlaceSvg } from "@/lib/storage-places";
import { sanitizeRich } from "@/lib/flowchart-rich";
import { AUTO_STATUS_META, autoPickLabel } from "@/lib/flow-automation";
import { flowShapeOf, flowShapeSvg } from "@/lib/flowchart-shapes";
import { themePalette } from "@/lib/flowchart-themes";
import { FALLBACK_ACTION_ICON } from "@/lib/action-kinds";
import { FLOW_STYLE_EDGE, effectiveStyle, flowStyleBoxCss, flowStyleLook, type FlowStyleKey } from "@/lib/flowchart-styles";
import { FILE_SUB_BOX, bentEdgePath, hasFileSubs } from "@/lib/flowchart";
import { erpIconDef } from "@/lib/erp-icons";
import { stillIconValue } from "@/lib/file-kinds";
import { splitIconColor } from "@/lib/icon-registry";
import { bulletMarks, visibleTodos } from "@/lib/flowchart";
import { DEFAULT_TODO_TAGS, type FlowTodoTag, FLOW_PALETTE, todoProgress, edgeShapeOf, flowIconSizes, flowSceneBounds, handlePoint, nodeColor, splitFlowLabel, type FlowScene, type FlowSceneNode } from "@/lib/flowchart";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const SIDE: Record<string, Position> = { t: Position.Top, r: Position.Right, b: Position.Bottom, l: Position.Left };
const FONT = "'Sarabun','Leelawadee UI','Tahoma',sans-serif";

const extRow = (exts: string[] | undefined, size: number) => exts?.length
  ? `<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:2px;line-height:0">${exts.map((e) => fileTypeSvg(e, size)).join("")}</div>`
  : "";

function zoneHtml(n: FlowSceneNode, ox: number, oy: number, theme?: string): string {
  const p = themePalette(theme)[nodeColor(n.type, n.data)];
  const line = n.data.line === "none" ? "none" : `2px ${n.data.line === "solid" ? "solid" : "dashed"} ${n.data.stroke ?? p.stroke}`;
  const x = n.position.x - ox, y = n.position.y - oy;
  const title = esc(splitFlowLabel(n.data.label).title || "โซน");
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:${n.width}px;height:${n.height}px;box-sizing:border-box">`
    + `<div style="position:absolute;inset:0;border-radius:16px;background:${n.data.fill ?? p.fill};opacity:${(n.data.opacity ?? 55) / 100}"></div>`
    + `<div style="position:absolute;inset:0;border-radius:16px;border:${line};opacity:.7"></div>`
    + `<div style="position:absolute;left:8px;top:6px;padding:4px 8px;border-radius:8px;background:rgba(255,255,255,.75);font-size:14px;font-weight:700;color:${p.text};white-space:nowrap">${title}</div>`
    + `</div>`;
}

function nodeHtml(n: FlowSceneNode, ox: number, oy: number, boardStyle?: FlowStyleKey, theme?: string, todoTags?: FlowTodoTag[]): string {
  const PAL = themePalette(theme);
  const place = n.type === "storage" ? storagePlaceOf(n.data.place) : null;
  const color = place && !n.data.color ? "slate" : nodeColor(n.type, n.data);   // ที่เก็บแบบไอคอน: ชื่อสีเทาเข้มเหมือนกล่องอื่น
  const styleKey = effectiveStyle(n.data.style, boardStyle);
  const look = styleKey === "normal" ? null : flowStyleLook(styleKey, PAL[color], { fill: n.data.fill, stroke: n.data.stroke }, n.type === "todo" || n.type === "bullet" || n.type === "auto");
  const p = look ? { ...PAL[color], fill: look.fill, stroke: look.stroke, text: look.text, sub: look.sub } : PAL[color];
  const x = n.position.x - ox, y = n.position.y - oy, w = n.width, h = n.height;
  const { title, sub } = splitFlowLabel(n.data.label);
  const frameless = n.type === "file" || n.type === "text" || n.type === "icon" || n.type === "appicon" || !!place;
  const fillC = look ? look.fill : n.data.fill ?? p.fill, strokeC = look ? look.stroke : n.data.stroke ?? p.stroke;   // สีพื้น/เส้นกำหนดเอง
  const tAlign = n.data.align ?? (n.type === "note" || n.type === "page" ? "left" : "center");
  const labelHtml = n.data.rich
    ? `<div style="width:100%;text-align:${tAlign};font-size:12px;color:${p.text};word-break:break-word;line-height:1.35">${sanitizeRich(n.data.rich)}</div>`
    : `<div style="width:100%;text-align:${tAlign};white-space:pre-wrap;word-break:break-word;line-height:1.35"><div style="font-size:13px;font-weight:700;color:${p.text}">${esc(title) || "&nbsp;"}</div>${sub ? `<div style="font-size:11px;margin-top:2px;color:${p.sub}">${esc(sub)}</div>` : ""}</div>`;
  const col = (inner: string, gap = 4) => `<div style="display:flex;flex-direction:column;align-items:center;gap:${gap}px;width:100%">${inner}</div>`;
  const icons = flowIconSizes(n);   // ไอคอนโตตามกล่อง — สูตรเดียวกับบนจอ
  const actionAccent = n.data.stroke ?? (look || n.data.color ? p.stroke : splitIconColor(n.data.icon ?? "").color ?? "#f97316");
  let text: string;
  if (n.type === "file" && n.data.fileKind) {
    // ประเภทงาน: รูปนิ่ง = ไอคอนเส้นที่ใกล้เคียง (ผู้เรียกใส่ชื่อ/ไอคอนล่าสุดให้แล้วด้วย applyFileKinds)
    const { value, color: hex } = splitIconColor(stillIconValue(n.data.icon, (k) => !!erpIconDef(k)));
    const d = erpIconDef(value.slice(2))?.d ?? [];
    const svg = (z: number) => `<svg width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="${hex ?? "#475569"}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${d.map((x) => `<path d="${x}"/>`).join("")}</svg>`;
    if (hasFileSubs(n.data)) {
      // ประเภทย่อย: หัว + แถวสูงคงที่ (FILE_SUB_BOX) ให้ตรงกับจุดเริ่มเส้น handlePoint
      const B = FILE_SUB_BOX, ink = n.data.color ? p.text : "#1e293b";
      const clip = "white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
      const rows = n.data.subsFold ? "" : (n.data.subs ?? []).map((r) => {
        const at = storagePlaceOf(r.place);
        return `<div style="display:flex;align-items:center;gap:6px;height:${B.row}px;box-sizing:border-box;border-top:1px solid rgba(0,0,0,.06);padding:0 10px;font-size:12px"><span style="flex:1;min-width:0;${clip}">${esc(r.name)}</span>`
          + (r.exts?.length ? `<span style="display:flex;gap:2px;line-height:0">${r.exts.slice(0, 3).map((e) => fileTypeSvg(e, 18)).join("")}</span>` : "")
          + (at ? `<span style="font-size:11px;opacity:.75;white-space:nowrap">→ ${esc(at.th.split(" / ")[0])}</span>` : "") + `</div>`;
      }).join("");
      text = `<div style="width:100%;text-align:left;color:${ink}"><div style="display:flex;align-items:center;gap:8px;height:${B.head}px;box-sizing:border-box;padding:0 10px;line-height:1.3">${svg(30)}<div style="flex:1;min-width:0"><div style="font-size:13px;font-weight:700;${clip}">${esc(title)}</div>${sub ? `<div style="font-size:12px;opacity:.8;${clip}">${esc(sub)}</div>` : ""}</div><span style="font-size:11px;opacity:.7">${n.data.subs!.length}</span></div>${rows}</div>`;
    } else text = col(`${svg(icons.place)}${labelHtml}${extRow(n.data.exts, icons.ext)}`);
  } else if (n.type === "action") {
    // แคปซูลงาน (ผู้เรียกใส่ชื่อ/ไอคอนล่าสุดให้แล้วด้วย applyActionKinds)
    const { value, color: hex } = splitIconColor(stillIconValue(n.data.icon ?? FALLBACK_ACTION_ICON, (k) => !!erpIconDef(k)));
    const own = n.data.kindLabel && title !== n.data.kindLabel && !sub ? title : sub, name = own && !sub ? n.data.kindLabel! : title;   // ไม่ได้ผ่าน applyActionKinds = ชื่อเองอยู่ใน label
    const ink = look || n.data.color, clip = "white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
    text = `<div style="display:flex;align-items:center;gap:10px;width:100%;min-width:0;text-align:left"><span style="flex:none;width:40px;height:40px;border-radius:50%;background:${actionAccent}22;display:flex;align-items:center;justify-content:center"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${hex ?? actionAccent}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${(erpIconDef(value.slice(2))?.d ?? []).map((x) => `<path d="${x}"/>`).join("")}</svg></span>`
      + `<div style="flex:1;min-width:0;line-height:1.3"><div style="font-size:13px;font-weight:700;color:${ink ? p.text : "#1e293b"};${clip}">${esc(name)}</div>${own ? `<div style="font-size:12px;color:${ink ? p.sub : "#64748b"};${clip}">${esc(own)}</div>` : ""}</div></div>`;
  } else if (n.type === "program") {
    // โปรแกรม: ชื่อ · รุ่น · โน้ต (ผู้เรียกใส่ชื่อล่าสุดให้แล้วด้วย applyPrograms) — ปุ่มเปิด/วิธีใช้ไม่ลงรูป
    const { value, color: hex } = splitIconColor(stillIconValue(n.data.icon ?? PROGRAM_ICON, (k) => !!erpIconDef(k)));
    const own = n.data.kindLabel && title !== n.data.kindLabel && !sub ? title : sub, name = own && !sub ? n.data.kindLabel! : title;
    text = `<div style="display:flex;align-items:center;gap:10px;width:100%;min-width:0;text-align:left"><span style="flex:none;width:36px;height:36px;border-radius:9px;background:${p.stroke}1f;display:flex;align-items:center;justify-content:center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${hex ?? p.stroke}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${(erpIconDef(value.slice(2))?.d ?? []).map((x) => `<path d="${x}"/>`).join("")}</svg></span>`
      + `<div style="flex:1;min-width:0;line-height:1.3"><div style="font-size:13px;font-weight:700;color:${p.text};word-break:break-word">${esc(name)}</div>${own ? `<div style="font-size:11.5px;color:${p.sub};white-space:pre-line;word-break:break-word">${esc(own)}</div>` : ""}</div></div>`;
  } else if (n.type === "file") {
    const exts = n.data.exts?.length ? n.data.exts : [""];
    text = col(`<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:4px;line-height:0">${exts.map((e) => fileTypeSvg(e, icons.file)).join("")}</div>${labelHtml}`, 6);
  } else if (place) {
    text = col(`<div style="line-height:0">${storagePlaceSvg(place.key, icons.place)}</div>${labelHtml}${extRow(n.data.exts, icons.ext)}`);
  } else if (n.type === "storage" && n.data.exts?.length) {
    text = col(`${labelHtml}${extRow(n.data.exts, icons.ext)}`);
  } else if (n.type === "page") {
    // หน้าใน ERP: แอป · ไอคอนเมนู (อีโมจิเท่านั้น — ไอคอนเส้น "i:" วาดในรูปไม่ได้) + ชื่อหน้า · ลิงก์หน้า (คนดูรูปรู้ว่าไปหน้าไหน)
    const icon = n.data.icon && !/^(i|c|img):/.test(n.data.icon) ? `<span style="font-size:15px;line-height:1.25">${esc(n.data.icon)}</span>` : "";
    text = `<div style="display:flex;flex-direction:column;gap:3px;width:100%;min-width:0;text-align:left">`
      + `<div style="font-size:10.5px;font-weight:600;color:${p.sub};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(n.data.appName ? `แอป ${n.data.appName}` : "หน้าใน ERP")}</div>`
      + `<div style="display:flex;gap:6px;align-items:flex-start">${icon}<div style="min-width:0;flex:1">${labelHtml}</div></div>`
      + (n.data.href ? `<div style="font-size:10px;color:${p.sub};font-family:monospace;word-break:break-all">${esc(n.data.href)}</div>` : "")
      + `</div>`;
  } else if (n.type === "folder") {
    text = `<div style="text-align:left;min-width:0"><div style="font-size:13px;font-weight:700;color:${p.text}">${esc(n.data.label || "—")}</div>${n.data.path ? `<div style="font-size:10px;color:${p.sub};word-break:break-all">${esc(n.data.path)}</div>` : ""}</div>`;
  } else if (n.type === "auto") {
    const a = n.data.auto ?? { acts: [], status: "plan" as const };
    const th = (x: string) => x;
    const row = (k: string, bg: string, fg: string, v: string) => v ? `<div style="display:flex;gap:6px;align-items:flex-start;font-size:12px;line-height:1.35;margin-top:4px"><span style="flex:none;width:30px;text-align:center;border-radius:4px;background:${bg};color:${fg};font-size:11px;font-weight:700">${k}</span><span style="color:${p.text};word-break:break-word">${esc(v)}</span></div>` : "";
    text = `<div style="width:100%;text-align:left"><div style="display:flex;justify-content:space-between;gap:6px;font-size:13px;font-weight:700;color:${p.text}"><span>${esc(title) || "&nbsp;"}</span><span style="font-weight:400;font-size:11px;color:${p.sub}">${AUTO_STATUS_META[a.status].th}</span></div>`
      + row("เมื่อ", "#dbeafe", "#1e40af", autoPickLabel(a.when, "when", th))
      + row("ถ้า", "#fef3c7", "#92400e", a.cond ?? "")
      + row("ให้", "#d1fae5", "#065f46", a.acts.map((x) => autoPickLabel(x, "act", th)).join(" + "))
      + `</div>`;
  } else if (n.type === "icon" || n.type === "appicon") {
    // ไอคอน: วาดเส้นจากชุดกลาง (lib/erp-icons) · ไอคอนแอป: รูปโลโก้ในคลัง หรือไอคอนบนพื้นสี
    const room = Math.max(24, Math.min(w - 8, h - (title ? 26 : 8)));
    const { value, color: hex } = splitIconColor(n.data.icon ?? "");
    const tint = hex ?? p.stroke;
    const face = n.type === "appicon" ? "tile" : n.data.face ?? "plain";
    const svg = (sz: number, c: string) => { const def = value.startsWith("i:") ? erpIconDef(value.slice(2)) : value.startsWith("a:") ? erpIconDef(value.slice(2).split("~")[0]) : null; /* รูปนิ่ง: ไอคอนขยับใช้เส้นเดิม */ return def ? `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${def.d.map((d) => `<path d="${d}"/>`).join("")}</svg>` : ""; };
    const glyph = n.type === "appicon" && n.data.img ? `<img src="${esc(n.data.img)}" style="width:100%;height:100%;object-fit:contain"/>` : svg(Math.round(face === "plain" ? room : room * 0.58), face === "tile" ? "#ffffff" : tint);
    const bg = face === "circle" ? `background:${tint}22;border-radius:50%;` : face === "tile" ? `background:${n.type === "appicon" ? (n.data.fill ?? (n.data.img ? "#ffffff" : tint)) : tint};border-radius:${room * 0.24}px;${n.data.img ? "border:1px solid #e2e8f0;padding:8%;box-sizing:border-box;" : ""}` : "";
    text = col(`<div style="width:${room}px;height:${room}px;display:flex;align-items:center;justify-content:center;overflow:hidden;line-height:0;${bg}">${glyph}</div>${title ? `<div style="font-size:12px;font-weight:600;color:${p.text}">${esc(title)}</div>` : ""}`);
  } else if (n.type === "todo" || n.type === "bullet") {
    const bullet = n.type === "bullet";
    const all = n.data.items ?? [];
    const marks = bullet ? bulletMarks(all, !!n.data.num) : [];
    const pr = todoProgress(n.data.items);
    const tagChip = (k?: string) => { const g = k ? (todoTags ?? DEFAULT_TODO_TAGS).find((x) => x.key === k) : null; if (!g) return ""; const c = PAL[g.color]; return `<span style="flex:none;border:1px solid ${c.stroke};background:${c.fill};color:${c.text};border-radius:999px;padding:0 6px;font-size:10px;line-height:16px">${esc(g.label)}</span>`; };
    const rows = visibleTodos(all).filter((i) => i.text.trim()).map((i) => {
      const lv = i.lv ?? 0, idx = all.indexOf(i), struck = i.done && !bullet && !i.desc;
      const mark = i.desc ? `<span style="flex:none;width:12px"></span>`
        : bullet ? `<span style="flex:none;min-width:14px;text-align:center;font-weight:700;color:${strokeC}">${esc(marks[idx])}</span>`
        : `<span style="flex:none;width:${lv ? 10 : 12}px;height:${lv ? 10 : 12}px;margin-top:2px;border:1.5px solid ${strokeC};border-radius:3px;background:${i.done ? strokeC : "#fff"}"></span>`;
      return `<div style="display:flex;gap:6px;align-items:flex-start;font-size:12px;line-height:1.35;margin-top:3px;padding-left:${lv * 16}px">${mark}`
        + `<span style="color:${i.desc || struck ? "#94a3b8" : p.text};${struck ? "text-decoration:line-through;" : ""}${i.desc ? "font-style:italic;" : ""}word-break:break-word;flex:1">${i.rich ? sanitizeRich(i.rich) : esc(i.text)}</span>${bullet || i.desc ? "" : tagChip(i.tag)}</div>`;
    }).join("");
    text = `<div style="width:100%;text-align:left"><div style="display:flex;justify-content:space-between;gap:6px;font-size:13px;font-weight:700;color:${p.text}"><span>${esc(title) || "&nbsp;"}</span>${bullet ? "" : `<span style="font-weight:400;font-size:11px;color:${p.sub}">${pr.done}/${pr.total}</span>`}</div>${rows}</div>`;
  } else if (n.type === "note" && n.data.table) {
    const tb = n.data.table, ws = tableWidths(tb), line = `1px solid ${strokeC}66`;
    text = `<div style="width:100%;text-align:left">${n.data.label.trim() ? `${labelHtml}<div style="height:6px"></div>` : ""}<table style="width:100%;table-layout:fixed;border-collapse:collapse;font-size:12px;line-height:1.375;color:${p.text}"><colgroup>${ws.map((x) => `<col style="width:${x}%"/>`).join("")}</colgroup>${tb.rows.map((r, y) => `<tr>${r.map((c) => `<td style="border:${line};padding:4px 6px;vertical-align:top;white-space:pre-wrap;word-break:break-word;${y === 0 && tb.head ? `font-weight:700;background:${strokeC}22;` : ""}">${esc(c) || "&nbsp;"}</td>`).join("")}</tr>`).join("")}</table></div>`;
  } else {
    text = labelHtml;
  }
  let shape = "";
  let box = frameless ? ""
    : n.type === "action" && !look ? `background:${n.data.fill ?? (n.data.color ? p.fill : "#ffffff")};border:2px solid ${actionAccent};border-radius:999px;`
    : look ? Object.entries(flowStyleBoxCss(look, n.type === "start" || n.type === "action" ? "999px" : n.type === "note" ? "4px" : "10px")).map(([k, v]) => `${k}:${v};`).join("")
    : `background:${fillC};border:2px solid ${strokeC};border-radius:${n.type === "start" ? 999 : n.type === "note" ? 4 : 10}px;`;
  let pad = frameless ? "4px 6px" : n.type === "note" ? "10px 12px" : n.type === "action" ? "4px 16px 4px 8px" : "6px 12px";
  if (n.type === "question") {
    box = ""; pad = `${Math.round(h * 0.18)}px ${Math.round(w * 0.22)}px`;
    shape = `<svg width="${w}" height="${h}" viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;left:0;top:0;overflow:visible"><polygon points="50,1 99,50 50,99 1,50" fill="${fillC}" stroke="${strokeC}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
  } else if (n.type === "shape") {
    box = ""; pad = flowShapeOf(n.data.shape).pad;
    shape = flowShapeSvg(n.data.shape, w, h, fillC, strokeC);
  } else if (n.type === "storage" && !place) {
    box = ""; pad = `${Math.round(h * 0.22)}px ${Math.round(w * 0.1)}px ${Math.round(h * 0.1)}px`;
    shape = `<svg width="${w}" height="${h}" viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;left:0;top:0;overflow:visible"><path d="M1,12 A49,11 0 0,1 99,12 L99,88 A49,11 0 0,1 1,88 Z" fill="${fillC}" stroke="${strokeC}" stroke-width="2" vector-effect="non-scaling-stroke"/><path d="M1,12 A49,11 0 0,0 99,12" fill="none" stroke="${strokeC}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
  }
  const subs = n.type === "file" && hasFileSubs(n.data);
  if (subs) {
    pad = "0";
    const line = n.data.stroke ?? (n.data.color ? p.stroke : splitIconColor(n.data.icon ?? "").color ?? "#94a3b8");
    shape = `<div style="position:absolute;inset:0;box-sizing:border-box;border:1.5px solid ${line};border-radius:12px;background:${n.data.fill ?? (n.data.color ? p.fill : "#ffffff")}"></div>`;
  }
  const align = subs || n.type === "note" || n.type === "todo" || n.type === "auto" ? "flex-start" : "center";
  // สถานะงาน: กรอบประส้ม (กำลังทำ) / เขียว (เสร็จ) รอบกล่อง — ในรูปไม่ขยับ
  const st = n.data.status;
  const frame = st ? `<div style="position:absolute;left:-6px;top:-6px;right:-6px;bottom:-6px;border:2px ${st === "doing" ? "dashed #d97706" : "solid #059669"};border-radius:${n.type === "start" || n.type === "action" ? 999 : 15}px;pointer-events:none"></div><div style="position:absolute;left:4px;top:-18px;background:${st === "doing" ? "#d97706" : "#059669"};color:#fff;border-radius:999px;padding:0 6px;font-size:10px;font-weight:600;line-height:16px;white-space:nowrap">${st === "doing" ? "กำลังทำ" : "เสร็จ"}</div>` : "";
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;box-sizing:border-box;display:flex;align-items:${align};justify-content:center;padding:${pad};${box}${n.data.font || look?.font ? `font-family:'${n.data.font || look?.font}',${FONT};` : ""}">${shape}<div style="position:relative;width:100%;display:flex;justify-content:center">${text}</div>${frame}</div>`;
}

/** กระดานทั้งหมด → HTML (ขนาดเท่ากรอบที่ครอบทุกกล่อง + ขอบ 40px) */
export function flowSceneToHtml(s: FlowScene): { html: string; width: number; height: number } {
  const b = flowSceneBounds(s, 40);
  const byId = new Map(s.nodes.map((n) => [n.id, n]));
  const paths: string[] = [];
  const es = FLOW_STYLE_EDGE[s.style ?? "normal"];   // เส้นตามสไตล์กระดาน
  const labels: string[] = [];
  for (const e of s.edges) {
    const a = byId.get(e.source), z = byId.get(e.target);
    if (!a || !z) continue;
    const sp = handlePoint(a, e.sourceHandle), tp = handlePoint(z, e.targetHandle ?? "l");
    const [d, lx, ly] = e.bend   // เส้นที่ดัดไว้ = ผ่านจุดดัด (สูตรเดียวกับบนจอ)
      ? bentEdgePath(sp.x - b.x, sp.y - b.y, tp.x - b.x, tp.y - b.y, e.bend, edgeShapeOf(e) === "straight")
      : flowEdgePath(edgeShapeOf(e), {   // แบบลูกศร (หักมุม · ตรง · โค้ง) — สูตรเดียวกับบนจอ
        sourceX: sp.x - b.x, sourceY: sp.y - b.y, sourcePosition: SIDE[sp.side],
        targetX: tp.x - b.x, targetY: tp.y - b.y, targetPosition: SIDE[tp.side],
      });
    paths.push(`<path d="${d}" fill="none" stroke="${e.color ?? es.color}" stroke-width="${es.width}"${es.dash ? ` stroke-dasharray="${es.dash}"` : ""} marker-end="url(#fc-arrow)"/>`);
    if (e.label) labels.push(`<div style="position:absolute;left:${lx}px;top:${ly}px;transform:translate(-50%,-50%);background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:1px 6px;font-size:11px;font-weight:600;color:#475569;white-space:nowrap">${esc(e.label)}</div>`);
  }
  const svg = `<svg width="${b.w}" height="${b.h}" style="position:absolute;left:0;top:0;overflow:visible"><defs><marker id="fc-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#64748b"/></marker></defs>${paths.join("")}</svg>`;
  const zones = s.nodes.filter((n) => n.type === "zone").map((n) => zoneHtml(n, b.x, b.y, s.theme)).join("");
  const nodes = s.nodes.filter((n) => n.type !== "zone").map((n) => nodeHtml(n, b.x, b.y, s.style, s.theme, s.todoTags)).join("");
  const html = `<div style="position:relative;width:${b.w}px;height:${b.h}px;background:#ffffff;font-family:${FONT}">${zones}${svg}${nodes}${labels.join("")}</div>`;
  return { html, width: Math.ceil(b.w), height: Math.ceil(b.h) };
}
