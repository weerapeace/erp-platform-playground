-- แอปอ้างอิงถ่ายงาน (/tasks/shoot) — คลิป/รูปจากกระดานแคมเปญจัดเป็นอัลบัมตามกรอบ
-- 1) ติ๊ก "ถ่ายแล้ว" ต่อชิ้นบนกระดาน (ทั้งทีมเห็นร่วมกัน · ยกเลิก = ลบแถว + audit log)
-- 2) ซ่อนอัลบัมที่ไม่ใช้ถ่าย ต่อแคมเปญ (เก็บชื่ออัลบัมแบบ normalize)
-- additive ล้วน · อ่าน/เขียนผ่าน API (service role) เท่านั้น → เปิด RLS ไม่มี policy

create table if not exists erp_campaign_shoot_marks (
  campaign_id  uuid not null references erp_creative_campaigns(id) on delete cascade,
  item_key     text not null,              -- id ของชิ้นบนกระดาน (element id ของ Excalidraw)
  done_by      uuid,
  done_by_name text,
  done_at      timestamptz not null default now(),
  primary key (campaign_id, item_key)
);
alter table erp_campaign_shoot_marks enable row level security;
revoke all on erp_campaign_shoot_marks from anon, authenticated;

alter table erp_creative_campaigns add column if not exists shoot_hidden_albums text[] not null default '{}';
