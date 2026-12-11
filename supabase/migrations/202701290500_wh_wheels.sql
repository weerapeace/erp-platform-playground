-- ชั้นวาง/ของติดล้อ (2026-12-11) — ลาก/หมุนได้ในหน้าดูผังปกติ
-- wheels: null = ไม่ติดล้อ · {} = ติดล้อ · { ang: องศาเอียง 0-89, home: { x, y, w, d, rot?, ang? } = จุดจอดประจำ }
alter table erp_wh_racks add column if not exists wheels jsonb;
alter table erp_wh_floor_items add column if not exists wheels jsonb;
