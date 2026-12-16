/** เช็กลิสต์กลาง "งานย้ายของ" ต่อชั้นของผังคลัง (ตัวแนะนำการเก็บ · record_id = id ชั้น) — ลงทะเบียนใน lib/record-tasks-server TARGETS
 *  แยกไฟล์เล็ก ๆ ไว้ให้ฝั่ง server import ได้โดยไม่ลากกติกาผังคลังทั้งก้อนไปด้วย */
export const WH_MOVE_CHECK = { moduleKey: "wh_move", recordType: "wh_floor" } as const;
