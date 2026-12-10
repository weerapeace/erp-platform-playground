"use client";

/**
 * 📜 ประวัติการเรียกเครื่องมือของ AI ภายนอก — แท็บ "ประวัติการเรียก" หน้า /admin/mcp (สิทธิ์ ai_connect.manage)
 *   • ทุกครั้งที่ ChatGPT / แอป Claude / Claude Code / Codex เรียกเครื่องมือ ERP ผ่านประตู /api/mcp
 *     แสดง: เวลา · คน · แอป (ป้ายสี CLIENT_TONE) · เครื่องมือ · สินค้า/เป้าหมาย · ผล (สำเร็จ / ถูกปฏิเสธ / ผิดพลาด)
 *   • กรอง: แอป · คน · เครื่องมือ · ผล (เช่น "เฉพาะที่ถูกปฏิเสธ") · ช่วงวันที่ (ค่าเริ่ม 7 วันล่าสุด)
 *   • กดแถว = กางดูรายละเอียด (ชื่อการเชื่อมต่อ · ระดับ · ค่าที่ส่งมาแบบย่อ)
 *   • แบ่งหน้าฝั่งเซิร์ฟเวอร์ (Pager) · มือถือเป็นการ์ด (MiniTable layout="cards")
 *   • อ่านอย่างเดียว ไม่มีปุ่มลบ (ประวัติ = หลักฐาน)
 * API: GET /api/ai-connect/calls · เอกสาร docs/ai-connect.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { Pager } from "@/components/pager";
import { DateRangeInput } from "@/components/date-input/range";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ToneChip } from "@/components/tone-chip";
import { useMediaQuery } from "@/lib/use-media-query";
import { rangePresets } from "@/lib/date-range";
import type { Tone } from "@/lib/tone";
import { AI_CONNECT_CLIENTS, AI_CONNECT_MODES, type AiConnectClient } from "@/lib/ai-connect";
import { CLIENT_TONE } from "./claude-connections";

type CallResult = "ok" | "blocked" | "error";
type CallRow = {
  id: string; at: string; user_id: string | null; user_name: string;
  client: AiConnectClient; token: string | null; tool: string; tool_label: string;
  target: string | null; args: Record<string, unknown>; mode: string | null; access: string | null; result: CallResult;
};
type Data = { rows: CallRow[]; total: number; people: { id: string; name: string }[]; tools: { name: string; label: string }[] };

const RESULT: Record<CallResult, { label: string; tone: Tone }> = {
  ok: { label: "สำเร็จ", tone: "success" },
  blocked: { label: "ถูกปฏิเสธ", tone: "danger" },
  error: { label: "ผิดพลาด", tone: "warning" },
};
const ACCESS_LABEL: Record<string, string> = { read: "อ่าน", draft: "ร่าง", write: "แก้ข้อมูลจริง" };
const clientLabel = (c: AiConnectClient) => AI_CONNECT_CLIENTS.find((x) => x.key === c)?.label ?? "แอปภายนอก";
const modeLabel = (m: string | null) => (m ? AI_CONNECT_MODES.find((x) => x.key === m)?.th ?? m : "—");

const fmt = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
const sel = "h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700 min-w-0";

export function AiConnectCallLogPanel() {
  const phone = useMediaQuery("(max-width: 767px)");
  const week = useMemo(() => rangePresets().find((p) => p.key === "7d")!.range, []);
  const [client, setClient] = useState("");
  const [user, setUser] = useState("");
  const [tool, setTool] = useState("");
  const [result, setResult] = useState<"all" | CallResult>("all");
  const [range, setRange] = useState<{ from: string; to: string }>(week);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(50);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true); setFailed(null);
    const qs = new URLSearchParams({ page: String(page), size: String(size), result });
    if (client) qs.set("client", client);
    if (user) qs.set("user", user);
    if (tool) qs.set("tool", tool);
    if (range.from) qs.set("from", range.from);
    if (range.to) qs.set("to", range.to);
    try {
      const r = await apiFetch(`/api/ai-connect/calls?${qs}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "โหลดประวัติไม่สำเร็จ");
      setData(j.data as Data);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "โหลดประวัติไม่สำเร็จ");
    } finally { setLoading(false); }
  }, [page, size, result, client, user, tool, range.from, range.to]);
  useEffect(() => { void load(); }, [load]);

  /** เปลี่ยนตัวกรอง = กลับหน้าแรก */
  const filt = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };
  const filtered = !!(client || user || tool || result !== "all" || range.from !== week.from || range.to !== week.to);
  const clearFilters = () => { setClient(""); setUser(""); setTool(""); setResult("all"); setRange(week); setPage(0); };
  const toggle = (id: string) => setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const appChip = (r: CallRow) => <ToneChip tone={CLIENT_TONE[r.client] ?? "neutral"} size="xs">{clientLabel(r.client)}</ToneChip>;
  const resultChip = (r: CallRow) => <ToneChip tone={RESULT[r.result].tone} size="xs" dot>{RESULT[r.result].label}</ToneChip>;
  const toolCell = (r: CallRow) => (
    <div className="min-w-0">
      <div className="truncate text-[13px] text-slate-700" title={r.tool_label}>{r.tool_label}</div>
      <div className="truncate font-mono text-[11px] text-slate-400">{r.tool}</div>
    </div>
  );

  const columns: MiniColumn<CallRow>[] = [
    { key: "at", header: "เวลา", width: "8.5rem", cell: (r) => <span className="tabular-nums text-[12px] text-slate-600">{fmt(r.at)}</span> },
    { key: "user", header: "คน", width: "minmax(7rem,1fr)", cell: (r) => <span className="truncate text-[13px]">{r.user_name}</span> },
    { key: "app", header: "แอป", width: "7.5rem", cell: appChip },
    { key: "tool", header: "เครื่องมือ", width: "minmax(10rem,2fr)", cell: toolCell },
    { key: "target", header: "สินค้า / เป้าหมาย", width: "minmax(7rem,1.2fr)", cell: (r) => <span className="truncate font-mono text-[12px] text-slate-600" title={r.target ?? ""}>{r.target ?? "—"}</span> },
    { key: "result", header: "ผล", width: "6.5rem", cell: resultChip },
  ];

  const detail = (r: CallRow) => {
    const args = Object.entries(r.args);
    return (
      <div className="space-y-1.5 rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <span>การเชื่อมต่อ: <b className="font-medium text-slate-700">{r.token ?? "—"}</b></span>
          <span>ระดับของคนนี้: <b className="font-medium text-slate-700">{modeLabel(r.mode)}</b></span>
          {r.access && <span>เครื่องมือประเภท: <b className="font-medium text-slate-700">{ACCESS_LABEL[r.access] ?? r.access}</b></span>}
        </div>
        {r.result === "blocked" && <div className="text-rose-600">ถูกปฏิเสธเพราะระดับของแอปนี้ไม่อนุญาตเครื่องมือนี้ (ตั้งได้ที่แท็บตั้งค่าแอป)</div>}
        {r.result === "error" && <div className="text-amber-700">เครื่องมือตอบกลับว่าทำไม่สำเร็จ (เช่น หาไม่เจอ · ไม่มีสิทธิ์ · ข้อมูลไม่ครบ)</div>}
        {args.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {args.map(([k, v]) => (
              <span key={k} className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px]">
                {k}: {typeof v === "object" ? JSON.stringify(v) : String(v)}
              </span>
            ))}
          </div>
        ) : <div className="text-slate-400">ไม่มีค่าที่ส่งมา</div>}
      </div>
    );
  };

  const card = (r: CallRow) => (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">{appChip(r)}<span className="truncate text-[13px] font-medium text-slate-700">{r.user_name}</span></div>
        {resultChip(r)}
      </div>
      {toolCell(r)}
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="truncate font-mono">{r.target ?? ""}</span>
        <span className="shrink-0 tabular-nums">{fmt(r.at)}</span>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="text-[13px] text-slate-500">ทุกครั้งที่แอป AI เรียกเครื่องมือ ERP จะถูกบันทึกไว้ที่นี่ · กดแถวเพื่อดูรายละเอียด · ประวัติเป็นหลักฐาน ลบไม่ได้</div>

      <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
        <select aria-label="แอป" className={sel} value={client} onChange={(e) => filt(setClient)(e.target.value)}>
          <option value="">ทุกแอป</option>
          {AI_CONNECT_CLIENTS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <select aria-label="คน" className={sel} value={user} onChange={(e) => filt(setUser)(e.target.value)}>
          <option value="">ทุกคน</option>
          {(data?.people ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select aria-label="เครื่องมือ" className={`${sel} md:max-w-[16rem]`} value={tool} onChange={(e) => filt(setTool)(e.target.value)}>
          <option value="">ทุกเครื่องมือ</option>
          {(data?.tools ?? []).map((t) => <option key={t.name} value={t.name}>{t.label} ({t.name})</option>)}
        </select>
        <select aria-label="ผล" className={sel} value={result} onChange={(e) => filt(setResult)(e.target.value as "all" | CallResult)}>
          <option value="all">ทุกผล</option>
          <option value="blocked">เฉพาะที่ถูกปฏิเสธ</option>
          <option value="error">เฉพาะที่ผิดพลาด</option>
          <option value="ok">เฉพาะที่สำเร็จ</option>
        </select>
        <div className="col-span-2 md:col-span-1">
          <DateRangeInput value={range} onChange={(r) => filt(setRange)({ from: r.from ?? "", to: r.to ?? "" })} placeholder="ทุกช่วงเวลา" />
        </div>
        {filtered && <button type="button" onClick={clearFilters} className="col-span-2 h-9 rounded-lg px-2 text-sm text-slate-500 hover:bg-slate-100 md:col-span-1">ล้างตัวกรอง</button>}
      </div>

      {failed && !data ? (
        <ErrorState hint={failed} onRetry={() => void load()} retrying={loading} />
      ) : !data ? (
        <LoadingState variant={phone ? "cards" : "table"} rows={6} />
      ) : data.rows.length === 0 ? (
        <EmptyState icon="📜" title="ไม่พบประวัติการเรียก" hint={filtered ? "ลองเปลี่ยนตัวกรองหรือช่วงวันที่" : "ยังไม่มีแอป AI เรียกเครื่องมือในช่วงนี้"} onClearFilters={filtered ? clearFilters : undefined} />
      ) : (
        <div className={loading ? "opacity-60 transition-opacity" : ""}>
          {failed && <div className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{failed} · <button type="button" className="underline" onClick={() => void load()}>ลองใหม่</button></div>}
          <MiniTable
            rows={data.rows} columns={columns} rowKey={(r) => r.id}
            hideSearch hideToolbar dense zebra
            layout={phone ? "cards" : "table"} renderCard={card}
            onRowClick={(r) => toggle(r.id)}
            expandedKeys={expanded} renderExpanded={detail}
          />
        </div>
      )}

      {data && data.total > 0 && (
        <Pager page={page} pageSize={size} total={data.total} onPage={setPage} loading={loading}
          onPageSize={(s) => { setSize(s); setPage(0); }} pageSizes={[25, 50, 100]} unitLabel="ครั้ง" />
      )}
    </div>
  );
}
