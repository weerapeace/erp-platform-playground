-- สตูดิโอวิดีโอโปรโมท ระยะ 3-6
--  album_id = อัลบั้มคอนเทนต์ที่ผูกไว้ (ส่งออกแล้วเข้าอัลบั้มนี้อัตโนมัติ · id = asset_collections.id ของอัลบั้ม Contents)
--  caption  = แคปชันที่ AI/ผู้ใช้เขียน (ใช้ตอนสร้างโพสต์)
--  ค่าตั้งอื่น (หลายขนาด · เพลง · ชุดเทศกาล · ท่าเคลื่อนไหว) อยู่ใน options / scenes (jsonb เดิม)
ALTER TABLE erp_promo_video_projects ADD COLUMN IF NOT EXISTS album_id uuid NULL REFERENCES asset_collections(id) ON DELETE SET NULL;
ALTER TABLE erp_promo_video_projects ADD COLUMN IF NOT EXISTS caption text NULL;

-- คลังท่าเคลื่อนไหวที่ผู้ใช้บันทึกเอง (ท่าตั้งต้นอยู่ในโค้ด lib/promo-video/motions.ts)
CREATE TABLE IF NOT EXISTS erp_promo_video_motions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  name_en text NULL,
  base text NOT NULL,                       -- ท่าตั้งต้นที่ปรับต่อ (pop / bounce / fade / rise / zoom / spin / drop / swing)
  params jsonb NOT NULL DEFAULT '{}'::jsonb, -- { speed, overshoot, dir }
  sort_order int NOT NULL DEFAULT 0,
  created_by uuid NULL, created_by_name text NULL,
  updated_by uuid NULL, updated_by_name text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL, deleted_by uuid NULL, deleted_by_name text NULL
);
ALTER TABLE erp_promo_video_motions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON erp_promo_video_motions FROM anon, authenticated;
