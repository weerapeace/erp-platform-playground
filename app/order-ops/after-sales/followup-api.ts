import type { FollowupRow } from "@/lib/order-followup-server";
import { opsJson } from "../shared";
import type { ShipValue } from "./ship-back";

/** เปลี่ยนสถานะงานส่งของเพิ่ม 1 งาน (ship = เลขพัสดุ/วิธีส่ง · ไม่ส่ง = ใช้ค่าเดิมของงาน) */
export const moveFollowup = (id: string, status: string, ship?: ShipValue) =>
  opsJson<{ row: FollowupRow; prev?: string }>("/api/order-ops/followups", { method: "POST", body: JSON.stringify({ action: "move", id, status, ...(ship ? { tracking_no: ship.reship_tracking_no, ship_back_method: ship.ship_back_method } : {}) }) });
