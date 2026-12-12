"use client";
/**
 * 🌐 ผังอินเทอร์เน็ต — แคนวาส (React Flow / @xyflow/react ตัวเดียวกับกระดาน flowchart กลาง)
 *   กรอบตึก (ลากย้าย = อุปกรณ์ในตึกย้ายตาม · ย่อขยายได้) · กล่องอุปกรณ์ (ลากย้าย · ลากจุดล่างไปกล่องอื่น = ต่อสาย)
 *   แอนิเมชัน: จุดสัญญาณวิ่งตามสาย · ไฟสถานะกะพริบ · ป้ายช่องสวิตช์เต็มเต้นแดง · เส้นทางถึงอินเทอร์เน็ตสว่าง
 *   ลูกกลิ้ง = เลื่อนหน้าเว็บ · Ctrl + ลูกกลิ้ง / บีบนิ้ว = ซูม · ลากพื้นที่ว่าง = เลื่อนผัง (กติกา board-kit)
 *   รอบ 2: แถบชั้นในกรอบตึก (ลากเส้นแบ่งปรับความสูง) · ป้ายไวไฟบนกล่อง · สายไฟ/USB ของ UPS · ป้ายสายขึ้นชั้น
 */
import "@xyflow/react/dist/style.css";
import "./network-map.css";
import { createContext, memo, useContext, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import {
  ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Controls, MiniMap, Handle, Position, NodeResizer, BaseEdge, EdgeLabelRenderer,
  applyNodeChanges, getSmoothStepPath, useReactFlow, ConnectionMode,
  type Node, type Edge, type NodeChange, type NodeProps, type EdgeProps, type Connection,
} from "@xyflow/react";
import { Icon } from "@/components/icon";
import {
  NET_NAS_COLOR, NET_STATUS_META, NET_FLOOR_TOP, deviceSize, floorBands, floorHeights, floorLabel, isLive, isRiser, isSmallDevice, linkColor, liveLinks, meshColor, portsUsed, usedCableLegend, supportsWifi, typeOf,
  type NetDevice, type NetScene,
} from "@/lib/network-map";

export const NM_TYPE_MIME = "application/x-network-map-type";

/** ids = สายที่เลือกพร้อมกันหลายเส้น (กด Shift/Ctrl แล้วคลิกสาย) — id = เส้นแรก */
export type NmSelection = { kind: "device" | "link" | "building"; id: string; ids?: string[] } | null;

type Actions = {
  editable: boolean;
  onResizeBuilding: (id: string, box: { x: number; y: number; w: number; h: number }) => void;
  onResizeFloor: (buildingId: string, index: number, h: number) => void;
  onGestureStart: () => void;
  t: (th: string, en: string) => string;
};
const ActionsCtx = createContext<Actions>({ editable: false, onResizeBuilding: () => {}, onResizeFloor: () => {}, onGestureStart: () => {}, t: (th) => th });

type DeviceData = {
  d: NetDevice; icon: string; typeLabel: string; border: string; used: number; total: number; floorName: string; wifi: boolean;
  dim: boolean; onPath: boolean; selected: boolean; anim: boolean; dark: boolean;
};
type BandView = { id: string; name: string; top: number; h: number; count: number; dim: boolean };
type BuildingData = { name: string; dim: boolean; selected: boolean; dark: boolean; count: number; bands: BandView[] };
type LinkData = { color: string; kind: "lan" | "wifi" | "power" | "usb"; riser: boolean; dim: boolean; onPath: boolean; selected: boolean; anim: boolean; speed: number };

const DeviceNode = memo(function DeviceNode({ data }: NodeProps<Node<DeviceData>>) {
  const { t, editable } = useContext(ActionsCtx);
  const { d, icon, border, used, total, dim, onPath, selected, anim, dark, floorName, wifi } = data;
  const small = isSmallDevice(d);
  const status = d.status ?? "active";
  const full = total > 0 && used >= total;
  const near = total > 0 && used === total - 1;
  const name = t(d.name, d.name_en || d.name);
  const sub = [d.mesh ? t(`ชุด ${d.mesh}`, `Set ${d.mesh}`) : "", floorName].filter(Boolean).join(" · ");
  const { w, h } = deviceSize(d);
  return (
    <div
      title={`${name}${d.note ? `\n${d.note}` : ""}`}
      className={`relative flex rounded-lg border-2 shadow-sm transition-opacity ${small ? "flex-col items-center justify-center gap-0.5 px-1" : "items-center gap-2 px-2.5"} ${dark ? "bg-[#1c2326] text-slate-100" : "bg-white text-slate-800"} ${selected ? "ring-2 ring-blue-500 ring-offset-1" : ""} ${onPath && !selected ? "nm-onpath" : ""}`}
      style={{ width: w, height: h, borderColor: border, borderStyle: status === "spare" ? "dashed" : "solid", opacity: dim ? 0.18 : 1 }}
    >
      <Handle type="target" position={Position.Top} isConnectable={editable} className="!h-2 !w-2 !border-white !bg-slate-400" />
      <span className="shrink-0" style={{ color: dark ? "#e6ecee" : "#1d2528" }}><Icon value={icon} size={small ? 22 : 22} animate={anim ? "loop" : undefined} /></span>
      {small ? (
        <span className="max-w-full truncate text-[10.5px] font-semibold leading-tight">{name}</span>
      ) : (
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[12.5px] font-semibold">{name}</span>
          {sub ? <span className={`block truncate text-[10.5px] ${dark ? "text-slate-400" : "text-slate-500"}`}>{sub}</span> : null}
        </span>
      )}
      {d.type !== "internet" ? (
        <span
          className={`absolute right-1 top-1 h-2 w-2 rounded-full ${status === "active" ? "nm-led" : status === "broken" ? "nm-led-broken" : ""}`}
          style={{ background: NET_STATUS_META[status].color }}
          title={t(NET_STATUS_META[status].label, NET_STATUS_META[status].label_en)}
        />
      ) : null}
      {wifi ? (
        <span className="absolute -left-2 -top-2 flex h-4 w-4 items-center justify-center rounded-full bg-sky-100 text-sky-700 shadow-sm ring-1 ring-white" title={t("รองรับไวไฟ", "Wi-Fi capable")}>
          <Icon value="i:wifi" size={11} />
        </span>
      ) : null}
      {total > 0 ? (
        <span
          className={`absolute -bottom-2.5 -right-2 rounded-full px-1.5 text-[10px] font-semibold leading-4 shadow-sm ${full ? "nm-port-full bg-red-600 text-white" : near ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}
          title={t(`ใช้ ${used} จาก ${total} ช่อง`, `${used} of ${total} ports used`)}
        >{used}/{total}</span>
      ) : null}
      <Handle type="source" position={Position.Bottom} isConnectable={editable} className="!h-2 !w-2 !border-white !bg-blue-500" />
    </div>
  );
});

/** เส้นแบ่งชั้น — ลากขึ้นลง = ปรับความสูงชั้นบน (กรอบตึกยืด/หดตาม) */
function FloorDivider({ bid, index, top, h, dark }: { bid: string; index: number; top: number; h: number; dark: boolean }) {
  const { editable, onResizeFloor, onGestureStart, t } = useContext(ActionsCtx);
  const rf = useReactFlow();
  const [dy, setDy] = useState(0);
  const onDown = (e: ReactPointerEvent) => {
    if (!editable || e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    const y0 = e.clientY, zoom = rf.getZoom();
    let cur = 0;
    onGestureStart();
    const move = (ev: PointerEvent) => { cur = Math.max(70 - h, (ev.clientY - y0) / zoom); setDy(cur); };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); setDy(0); if (Math.abs(cur) >= 2) onResizeFloor(bid, index, h + cur); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  return (
    <div className={`nodrag nopan absolute inset-x-1 z-[2] ${editable ? "cursor-ns-resize" : ""}`} style={{ top: top + dy - 5, height: 10 }} onPointerDown={onDown}
      title={editable ? t("ลากขึ้นลงเพื่อปรับความสูงชั้น", "Drag up or down to resize the floor") : undefined}>
      <div className={`mt-[4px] border-t-2 border-dashed ${dy ? "border-blue-500" : dark ? "border-slate-600" : "border-slate-300"} ${editable ? "hover:border-blue-400" : ""}`} />
    </div>
  );
}

const BuildingNode = memo(function BuildingNode({ id, data }: NodeProps<Node<BuildingData>>) {
  const { editable, onResizeBuilding, onGestureStart, t } = useContext(ActionsCtx);
  const bid = id.slice(2);   // node id = "b:<id ตึก>"
  return (
    <div className={`relative h-full w-full rounded-xl border-2 border-dashed transition-opacity ${data.selected ? "border-blue-400" : data.dark ? "border-slate-600" : "border-slate-300"} ${data.dark ? "bg-white/[0.02]" : "bg-slate-50/60"}`} style={{ opacity: data.dim ? 0.25 : 1 }}>
      {editable && data.selected ? (
        <NodeResizer minWidth={160} minHeight={160} color="#3b82f6" handleStyle={{ width: 11, height: 11, borderRadius: 3 }}
          onResizeStart={() => onGestureStart()}
          onResizeEnd={(_, p) => onResizeBuilding(bid, { x: p.x, y: p.y, w: p.width, h: p.height })} />
      ) : null}
      {data.bands.length > 1 ? data.bands.map((band, i) => (
        <div key={band.id}>
          {i > 0 ? <FloorDivider bid={bid} index={i - 1} top={band.top} h={data.bands[i - 1].h} dark={data.dark} /> : null}
          <div className={`pointer-events-none absolute right-2 z-[1] rounded px-1.5 text-[11px] ${data.dark ? "bg-[#1c2326] text-slate-300" : "bg-white/80 text-slate-500"}`}
            style={{ top: (i ? band.top : NET_FLOOR_TOP) + 4, opacity: band.dim ? 0.35 : 1 }}>
            {band.name} · {t(`${band.count} ชิ้น`, `${band.count}`)}
          </div>
          {band.dim ? <div className={`pointer-events-none absolute inset-x-0 ${data.dark ? "bg-black/30" : "bg-white/55"}`} style={{ top: band.top, height: band.h + (i ? 0 : NET_FLOOR_TOP) }} /> : null}
        </div>
      )) : null}
      <div className={`flex items-center gap-1.5 px-3 pt-2 text-[14px] font-bold ${data.dark ? "text-slate-200" : "text-slate-700"}`}>
        <Icon value="i:building" size={16} /> {data.name}
        <span className={`text-[11px] font-normal ${data.dark ? "text-slate-400" : "text-slate-400"}`}>{t(`${data.count} อุปกรณ์`, `${data.count} devices`)}</span>
      </div>
    </div>
  );
});

function LinkEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<Edge<LinkData>>) {
  const { t } = useContext(ActionsCtx);
  const [path, lx, ly] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 8, offset: 14 });
  const dt = data as LinkData;
  const power = dt.kind === "power" || dt.kind === "usb";
  const w = dt.onPath ? 4 : dt.selected ? 3.5 : power ? 2.2 : 2.5;
  const dur = dt.onPath ? 1.1 : dt.speed;
  const badge = dt.kind === "wifi" ? "i:wifi" : dt.kind === "power" ? "i:bolt" : dt.kind === "usb" ? "i:usb" : null;
  return (
    <g style={{ opacity: dt.dim ? 0.12 : 1 }}>
      <BaseEdge id={id} path={path} interactionWidth={18}
        style={{ stroke: dt.selected ? "#2563eb" : dt.color, strokeWidth: w, strokeDasharray: dt.kind === "wifi" ? "6 5" : power ? "1 5" : undefined, strokeLinecap: power ? "round" : undefined }} />
      {(badge || dt.riser) && !dt.dim ? (
        <EdgeLabelRenderer>
          <div className="nodrag nopan pointer-events-none absolute flex items-center gap-1" style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}>
            {badge ? (
              <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-white shadow-sm ring-1" style={{ color: dt.color, boxShadow: `0 0 0 1px ${dt.color}55` }}
                title={dt.kind === "wifi" ? t("ไร้สาย", "Wireless") : dt.kind === "power" ? t("สายไฟ", "Power") : "USB"}>
                <Icon value={badge} size={12} />
              </span>
            ) : null}
            {dt.riser ? <span className="rounded bg-violet-50 px-1 text-[10px] font-medium leading-4 text-violet-700 ring-1 ring-violet-200">{t("↕ ขึ้นชั้น", "↕ riser")}</span> : null}
          </div>
        </EdgeLabelRenderer>
      ) : null}
      {dt.anim && !dt.dim && !power ? (
        <>
          <circle className="nm-dot" r={dt.onPath ? 4.2 : 3.2} fill={dt.onPath ? "#f59e0b" : dt.color}>
            <animateMotion dur={`${dur}s`} repeatCount="indefinite" path={path} />
          </circle>
          <circle className="nm-dot" r={dt.onPath ? 4.2 : 3.2} fill={dt.onPath ? "#f59e0b" : dt.color} opacity={0.55}>
            <animateMotion dur={`${dur}s`} begin={`${dur / 2}s`} repeatCount="indefinite" path={path} />
          </circle>
        </>
      ) : null}
    </g>
  );
}

const nodeTypes = { nmDevice: DeviceNode, nmBuilding: BuildingNode };
const edgeTypes = { nmLink: LinkEdge };

export type MapCanvasProps = {
  scene: NetScene;
  t: (th: string, en: string) => string;
  dark: boolean;
  anim: boolean;
  editable: boolean;
  building: string | null;            // กรองตึก (null = ทุกตึก)
  floor: string | null;               // กรองชั้น (ในตึกที่กรอง)
  selected: NmSelection;
  path: { devices: string[]; links: string[] } | null;
  height: number | string;
  onSelect: (s: NmSelection) => void;
  onGestureStart: () => void;         // เริ่มลาก/ย่อขยาย → เก็บจุดย้อนกลับ
  onMoveDevices: (moves: { id: string; x: number; y: number }[]) => void;
  onMoveBuilding: (id: string, x: number, y: number, deviceMoves: { id: string; x: number; y: number }[]) => void;
  onResizeBuilding: (id: string, box: { x: number; y: number; w: number; h: number }) => void;
  onResizeFloor: (buildingId: string, index: number, h: number) => void;
  onConnect: (from: string, to: string) => void;
  onDropType: (typeKey: string, x: number, y: number) => void;
  focusKey: number;                   // เปลี่ยนค่า = ซูมให้พอดี (ตึกที่กรอง/ทั้งผัง)
};

function MapInner(p: MapCanvasProps) {
  const rf = useReactFlow();
  const onPathDev = useMemo(() => new Set(p.path?.devices ?? []), [p.path]);
  const onPathLink = useMemo(() => new Set(p.path?.links ?? []), [p.path]);
  const hasPath = !!p.path && p.path.devices.length > 1;

  const derived = useMemo<Node[]>(() => {
    const out: Node[] = [];
    for (const b of p.scene.buildings) {
      if (!isLive(b)) continue;
      const hs = floorHeights(b);
      const bands: BandView[] = floorBands(b).map((band, i) => ({
        id: band.id, name: p.t(band.floor.name, band.floor.name_en || band.floor.name),
        top: i === 0 ? 0 : band.top - b.y, h: hs[i],
        count: p.scene.devices.filter((d) => isLive(d) && d.building === b.id && d.floor === band.id).length,
        dim: p.building === b.id && !!p.floor && p.floor !== band.id,
      }));
      out.push({
        id: `b:${b.id}`, type: "nmBuilding", position: { x: b.x, y: b.y }, zIndex: -1,
        style: { width: b.w, height: b.h }, width: b.w, height: b.h,
        draggable: p.editable, selectable: true, connectable: false,
        data: {
          name: p.t(b.name, b.name_en || b.name), dim: !!p.building && p.building !== b.id,
          selected: p.selected?.kind === "building" && p.selected.id === b.id, dark: p.dark,
          count: p.scene.devices.filter((d) => isLive(d) && d.building === b.id).length, bands,
        } satisfies BuildingData,
      });
    }
    for (const d of p.scene.devices) {
      if (!isLive(d)) continue;
      const ty = typeOf(p.scene, d.type);
      const { w, h } = deviceSize(d);
      const border = d.type === "nas" ? NET_NAS_COLOR : meshColor(p.scene, d.mesh) ?? (p.dark ? "#5f6f74" : "#9aa7ab");
      const dim = (!!p.building && p.building !== d.building) || (!!p.building && !!p.floor && d.floor !== p.floor) || (hasPath && !onPathDev.has(d.id));
      out.push({
        id: d.id, type: "nmDevice", position: { x: d.x, y: d.y }, width: w, height: h, zIndex: 1,
        draggable: p.editable, connectable: p.editable,
        data: {
          d, icon: ty.icon, typeLabel: p.t(ty.label, ty.label_en || ty.label), border,
          used: d.ports ? portsUsed(p.scene, d.id) : 0, total: d.ports ?? 0,
          floorName: floorLabel(p.scene, d, p.t), wifi: supportsWifi(p.scene, d),
          dim, onPath: hasPath && onPathDev.has(d.id), selected: p.selected?.kind === "device" && p.selected.id === d.id,
          anim: p.anim, dark: p.dark,
        } satisfies DeviceData,
      });
    }
    return out;
  }, [p.scene, p.building, p.floor, p.selected, p.dark, p.anim, p.editable, p.t, hasPath, onPathDev]);

  const edges = useMemo<Edge[]>(() => {
    const byId = new Map(p.scene.devices.map((d) => [d.id, d]));
    return liveLinks(p.scene).map((l, i) => {
      const a = byId.get(l.from) as NetDevice, b = byId.get(l.to) as NetDevice;
      const color = linkColor(p.scene, l);
      const offFloor = !!p.building && !!p.floor && a.floor !== p.floor && b.floor !== p.floor;
      const dim = (!!p.building && a.building !== p.building && b.building !== p.building) || offFloor || (hasPath && !onPathLink.has(l.id));
      return {
        id: l.id, source: l.from, target: l.to, type: "nmLink", zIndex: 0,
        data: {
          color, kind: l.kind ?? "lan", riser: isRiser(p.scene, l), dim, onPath: hasPath && onPathLink.has(l.id),
          selected: p.selected?.kind === "link" && (p.selected.id === l.id || !!p.selected.ids?.includes(l.id)), anim: p.anim, speed: 1.6 + (i % 5) * 0.35,
        } satisfies LinkData,
      };
    });
  }, [p.scene, p.building, p.floor, p.selected, p.anim, hasPath, onPathLink]);

  // เก็บขนาดที่ React Flow วัดไว้ ไม่ให้หายตอนข้อมูลเปลี่ยน
  const [nodes, setNodes] = useState<Node[]>(derived);
  useEffect(() => {
    setNodes((prev) => {
      const m = new Map(prev.map((n) => [n.id, n]));
      return derived.map((n) => { const o = m.get(n.id); return o?.measured ? { ...n, measured: o.measured } : n; });
    });
  }, [derived]);
  const onNodesChange = (changes: NodeChange[]) =>
    setNodes((ns) => applyNodeChanges(changes.filter((c) => c.type === "position" || c.type === "dimensions"), ns));

  // ลากกรอบตึก = อุปกรณ์ในตึกเลื่อนตาม (เห็นทันทีระหว่างลาก)
  const drag = useRef<{ id: string; x: number; y: number; devs: { id: string; x: number; y: number }[] } | null>(null);
  const onNodeDragStart = (_: unknown, n: Node) => {
    p.onGestureStart();
    if (n.type === "nmBuilding") {
      const bid = n.id.slice(2);
      drag.current = { id: n.id, x: n.position.x, y: n.position.y, devs: p.scene.devices.filter((d) => isLive(d) && d.building === bid).map((d) => ({ id: d.id, x: d.x, y: d.y })) };
    } else drag.current = null;
  };
  const onNodeDrag = (_: unknown, n: Node) => {
    const g = drag.current;
    if (!g || n.id !== g.id) return;
    const dx = n.position.x - g.x, dy = n.position.y - g.y;
    const map = new Map(g.devs.map((d) => [d.id, d]));
    setNodes((ns) => ns.map((x) => { const s = map.get(x.id); return s ? { ...x, position: { x: s.x + dx, y: s.y + dy } } : x; }));
  };
  const onNodeDragStop = (_: unknown, n: Node, dragged: Node[]) => {
    const g = drag.current;
    if (g && n.id === g.id) {
      const dx = Math.round(n.position.x - g.x), dy = Math.round(n.position.y - g.y);
      p.onMoveBuilding(n.id.slice(2), Math.round(n.position.x), Math.round(n.position.y), g.devs.map((d) => ({ id: d.id, x: d.x + dx, y: d.y + dy })));
      drag.current = null;
      return;
    }
    const moves = (dragged.length ? dragged : [n]).filter((x) => x.type === "nmDevice").map((x) => ({ id: x.id, x: Math.round(x.position.x), y: Math.round(x.position.y) }));
    if (moves.length) p.onMoveDevices(moves);
  };

  // ซูมให้พอดีตึกที่กรอง / ทั้งผัง
  useEffect(() => {
    if (!p.focusKey) return;
    const b = p.building ? p.scene.buildings.find((x) => x.id === p.building) : null;
    const band = b && p.floor ? floorBands(b).find((x) => x.id === p.floor) : null;
    if (b && band) void rf.fitBounds({ x: b.x, y: band.top, width: b.w, height: band.bottom - band.top }, { padding: 0.1, duration: 400 });
    else if (b) void rf.fitBounds({ x: b.x, y: b.y, width: b.w, height: b.h }, { padding: 0.08, duration: 400 });
    else void rf.fitView({ padding: 0.06, duration: 400 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.focusKey]);

  const onDrop = (e: DragEvent) => {
    const k = e.dataTransfer.getData(NM_TYPE_MIME);
    if (!k || !p.editable) return;
    e.preventDefault();
    const pos = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    p.onDropType(k, Math.round(pos.x - 40), Math.round(pos.y - 20));
  };

  /** ปุ่มกลางเมาส์ (กดลูกกลิ้ง) = เลื่อนผัง — กันเบราว์เซอร์เลื่อนหน้าเว็บเอง (autoscroll) และใช้ได้แม้กดบนกรอบตึก */
  const onMiddleDown = (e: ReactMouseEvent) => {
    if (e.button !== 1) return;
    e.preventDefault(); e.stopPropagation();
    let lx = e.clientX, ly = e.clientY;
    const move = (ev: MouseEvent) => {
      const v = rf.getViewport();
      void rf.setViewport({ x: v.x + ev.clientX - lx, y: v.y + ev.clientY - ly, zoom: v.zoom });
      lx = ev.clientX; ly = ev.clientY;
    };
    const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); document.body.style.cursor = ""; };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
    document.body.style.cursor = "grabbing";
  };

  const legend = useMemo(() => usedCableLegend(p.scene), [p.scene]);
  return (
    <div style={{ height: p.height }} className="relative w-full" onMouseDownCapture={onMiddleDown} onAuxClick={(e) => { if (e.button === 1) e.preventDefault(); }} onDragOver={(e) => { if (p.editable && e.dataTransfer.types.includes(NM_TYPE_MIME)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }} onDrop={onDrop}>
      <ReactFlow
        nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStart={onNodeDragStart} onNodeDrag={onNodeDrag} onNodeDragStop={onNodeDragStop}
        onNodeClick={(_, n) => p.onSelect(n.type === "nmBuilding" ? { kind: "building", id: n.id.slice(2) } : { kind: "device", id: n.id })}
        onEdgeClick={(ev, e) => {
          const cur = p.selected;
          if ((ev.shiftKey || ev.ctrlKey || ev.metaKey) && cur?.kind === "link") {
            const ids = cur.ids?.length ? cur.ids : [cur.id];
            const next = ids.includes(e.id) ? ids.filter((x) => x !== e.id) : [...ids, e.id];
            p.onSelect(next.length ? { kind: "link", id: next[0], ids: next.length > 1 ? next : undefined } : null);
          } else p.onSelect({ kind: "link", id: e.id });
        }}
        onPaneClick={() => p.onSelect(null)}
        onConnect={(c: Connection) => { if (c.source && c.target && c.source !== c.target) p.onConnect(c.source, c.target); }}
        connectionMode={ConnectionMode.Loose}
        nodesDraggable={p.editable} nodesConnectable={p.editable} elementsSelectable
        deleteKeyCode={null} selectionKeyCode={null} multiSelectionKeyCode={null}
        zoomOnScroll={false} panOnScroll={false} preventScrolling={false} zoomOnPinch zoomOnDoubleClick={false}
        minZoom={0.2} maxZoom={2.5} fitView fitViewOptions={{ padding: 0.06 }}
        snapToGrid snapGrid={[2, 2]}
        proOptions={{ hideAttribution: true }}
        colorMode={p.dark ? "dark" : "light"}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1.2} color={p.dark ? "#2f3a3d" : "#d5dcdd"} />
        <Controls showInteractive={false} position="bottom-right" />
        <MiniMap pannable zoomable position="bottom-left" className="hidden md:block"
          nodeColor={(n) => (n.type === "nmBuilding" ? (p.dark ? "#1f2a2d" : "#eef2f3") : ((n.data as DeviceData).border))}
          nodeStrokeWidth={2} maskColor={p.dark ? "rgba(0,0,0,.5)" : "rgba(240,244,245,.6)"} />
      </ReactFlow>
      {legend.length ? (
        <div className={`pointer-events-none absolute right-2 top-2 z-10 max-w-[45%] rounded-md border px-2 py-1.5 text-[11.5px] shadow-sm ${p.dark ? "border-slate-700 bg-slate-900/90 text-slate-200" : "border-slate-200 bg-white/90 text-slate-700"}`}>
          {legend.map((c) => (
            <div key={c.color} className="flex items-center gap-1.5 truncate">
              <span className="inline-block h-[3px] w-5 shrink-0 rounded" style={{ background: c.color }} />{p.t(c.label, c.label_en || c.label)}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function MapCanvas(props: MapCanvasProps) {
  const ctx = useMemo<Actions>(() => ({ editable: props.editable, onResizeBuilding: props.onResizeBuilding, onResizeFloor: props.onResizeFloor, onGestureStart: props.onGestureStart, t: props.t }),
    [props.editable, props.onResizeBuilding, props.onResizeFloor, props.onGestureStart, props.t]);
  return (
    <ActionsCtx.Provider value={ctx}>
      <ReactFlowProvider>
        <MapInner {...props} />
      </ReactFlowProvider>
    </ActionsCtx.Provider>
  );
}
