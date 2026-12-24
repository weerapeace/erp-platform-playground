/** ใบพิมพ์ผัง Workflow (A4 แนวนอน): 1 หน้าต่อชั้นที่มีขั้นตอน + ตารางขั้นตอน — ผังพื้นใช้ตัวเดียวกับใบผังคลัง (floorPlanSvg) */
import { escapeHtml, floorPlanSvg } from "@/lib/warehouse-layout-print";
import type { WhLayoutResponse } from "@/lib/warehouse-layout";
import { machineOf, resolveSteps } from "@/lib/warehouse-flow-station";
import { buildingOf, flowCapacity, flowRoute, stepCenter, stepLoad, stepRate, type FlowDeptLoad, type WhFlow } from "@/lib/warehouse-flow";

const TONE = { bad: "#E24B4A", warn: "#EF9F27", ok: "#1D9E75", none: "#888780" } as const;
const f1 = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 1 });

export function buildFlowPrint(o: { data: WhLayoutResponse; flow: WhFlow; loads: FlowDeptLoad[]; deptName: (id: string) => string; personName?: (id: string) => string; printedAt: string; t: (th: string, en: string) => string }): string {
  const { data, flow, t } = o, steps = resolveSteps(data, flow.steps), route = flowRoute(data, steps), cap = flowCapacity(steps), site = data.sites.find((s) => s.id === flow.site_id);
  const name = t(flow.name, flow.name_en || flow.name) + (flow.kind === "draft" ? ` (${t("ร่าง ยังไม่ใช้จริง", "draft, not live")})` : "");
  const head = (sub: string) => `<div class="hd"><div><div class="t">Workflow: ${escapeHtml(name)}</div><div class="s">${escapeHtml(site?.name ?? "")} · ${escapeHtml(sub)}</div></div><div class="s">${t("พิมพ์", "Printed")} ${escapeHtml(o.printedAt)}</div></div>`;
  const floors = data.floors.filter((f) => route.legs.some((l) => l.segs.some((s) => s.floor_id === f.id)) || steps.some((s) => s.floor_id === f.id));
  const pages = floors.map((f) => {
    const b = buildingOf(data, f.id)!, on = <T extends { floor_id: string }>(l: T[] | undefined) => (l ?? []).filter((x) => x.floor_id === f.id);
    const svg = floorPlanSvg({ building: b, racks: on(data.racks).filter((r) => !r.parked), zones: on(data.zones), parts: on(data.parts), items: on(data.items).filter((x) => !x.parked), boxes: [], stockZones: data.stockZones, zoneColors: data.zoneColors ?? {}, color: false, sizes: false });
    const lines = route.legs.flatMap((l) => l.segs.filter((s) => s.floor_id === f.id).map((s) => `<polyline points="${s.pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ")}" fill="none" stroke="${l.warn.length ? TONE.warn : "#534AB7"}" stroke-width="0.1" stroke-linejoin="round" marker-end="url(#fa)"/>`)).join("");
    const nodes = steps.map((s, i) => ({ s, i })).filter(({ s }) => s.floor_id === f.id).map(({ s, i }) => {
      const c = stepCenter(s), col = TONE[cap.tone[s.id] ?? "none"];
      return `<rect x="${s.pos_x}" y="${s.pos_y}" width="${s.width}" height="${s.depth}" rx="0.08" fill="#fff" fill-opacity="0.85" stroke="${col}" stroke-width="0.08"/><circle cx="${c.x}" cy="${c.y}" r="0.32" fill="${col}"/><text x="${c.x}" y="${c.y + 0.13}" font-size="0.38" font-weight="700" fill="#fff" text-anchor="middle">${i + 1}</text><text x="${c.x}" y="${s.pos_y + s.depth + 0.4}" font-size="0.34" font-weight="600" fill="#2C2C2A" text-anchor="middle" paint-order="stroke" stroke="#fff" stroke-width="0.08">${escapeHtml(t(s.name, s.name_en || s.name))}</text>`;
    }).join("");
    const cross = route.crossings.filter((c) => c.floor_id === f.id).map((c) => `<circle cx="${c.x}" cy="${c.y}" r="0.25" fill="none" stroke="${TONE.bad}" stroke-width="0.08"/>`).join("");
    const overlay = `<defs><marker id="fa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10z" fill="#534AB7"/></marker></defs>${lines}${cross}${nodes}`;
    const at = svg.lastIndexOf("</svg>");
    return `<section class="page">${head(`${b.name} ${t("ชั้น", "Floor")} ${f.name}`)}<div class="plan">${svg.slice(0, at)}${overlay}${svg.slice(at)}</div></section>`;
  }).join("");
  const names = (ids: string[]) => ids.map((x) => o.personName?.(x) ?? "").filter(Boolean).join(", ");
  const rows = steps.map((s, i) => {
    const r = stepRate(s), l = stepLoad(s, o.loads), b = buildingOf(data, s.floor_id), f = data.floors.find((x) => x.id === s.floor_id), out = route.legs.filter((x) => x.from === s.id), no = (id: string) => steps.findIndex((x) => x.id === id) + 1;
    return `<tr><td>${i + 1}</td><td class="l"><b>${escapeHtml(t(s.name, s.name_en || s.name))}</b><div class="s">${escapeHtml(t(machineOf(s).th, machineOf(s).en))}</div></td><td class="l">${escapeHtml(b && f ? `${b.name} · ${f.name}` : "-")}</td><td class="l">${escapeHtml(s.department_ids.map(o.deptName).filter(Boolean).join(", ") || "-")}</td><td>${s.minutes ?? "-"}</td><td class="l">${s.workers}${names(s.employee_ids) ? `<div class="s">${escapeHtml(names(s.employee_ids))}</div>` : ""}</td><td style="color:${TONE[cap.tone[s.id] ?? "none"]}"><b>${r == null ? "-" : f1(r)}</b></td><td>${l ? l.pieces.toLocaleString("th-TH") : "-"}</td><td>${out.map((l) => `${no(l.to)} (${f1(l.meters)})`).join("<br>") || "-"}</td></tr>`;
  }).join("");
  const slow = steps.filter((s) => cap.bottlenecks.includes(s.id)).map((s) => t(s.name, s.name_en || s.name)).join(", ");
  const sum = [cap.rate != null ? `${t("ผลิตได้", "Output")} ${f1(cap.rate)} ${t("ใบ/ชม.", "pcs/h")}` : "", slow ? `${t("คอขวด", "Bottleneck")}: ${slow}` : "", `${t("เดินต่อรอบ", "Walk per round")} ${f1(route.meters)} ${t("ม.", "m")}`, `${t("เส้นทางตัดกัน", "Crossings")} ${route.crossings.length}`, cap.missing.length ? t(`ยังไม่ใส่นาที ${cap.missing.length} ขั้น`, `${cap.missing.length} steps without minutes`) : ""].filter(Boolean).join(" · ");
  const table = `<section class="page">${head(sum)}<table><thead><tr><th>#</th><th>${t("ขั้นตอน", "Step")}</th><th>${t("ที่ตั้ง", "Location")}</th><th>${t("แผนก", "Department")}</th><th>${t("นาที/ใบ", "Min/pc")}</th><th>${t("คน", "People")}</th><th>${t("ใบ/ชม.", "Pcs/h")}</th><th>${t("งานค้าง", "Pending")}</th><th>${t("ไปขั้น (เดิน ม.)", "Next step (walk m)")}</th></tr></thead><tbody>${rows}</tbody></table></section>`;
  const css = `@page{size:A4 landscape;margin:8mm}*{box-sizing:border-box}body{margin:0;font-family:Sarabun,"Noto Sans Thai",system-ui,sans-serif;color:#1A1A18;-webkit-print-color-adjust:exact;print-color-adjust:exact}.doc{width:281mm;margin:0 auto;background:#fff}.page{padding:4mm 2mm}.page+.page{break-before:page}.hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1.5px solid #2C2C2A;padding-bottom:2mm;margin-bottom:3mm}.t{font-size:17px;font-weight:700}.s{font-size:11px;color:#5F5E5A}.plan{height:165mm;display:flex;align-items:center;justify-content:center}.plan svg{width:100%;height:100%}table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:.4px solid #B4B2A9;padding:1.5mm;text-align:center}th{background:#F1EFE8}.l{text-align:left}tr{break-inside:avoid}`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(`Workflow ${name}`)}</title><style>${css}</style></head><body><div class="doc">${pages}${table}</div></body></html>`;
}
