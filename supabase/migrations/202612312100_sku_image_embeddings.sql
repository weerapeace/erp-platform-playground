-- สแกนหาอะไหล่ด้วยรูป (เจ้าของอนุญาต 2026-12-03)
-- เก็บ "ลายนิ้วมือรูป" (image embedding 768 ตัวเลข จาก Gemini Embedding 2) ของรูปวัตถุดิบ/อะไหล่
--   แยกตารางเอง ไม่แตะ skus_v2 → เปลี่ยนบริการ/สร้างใหม่ได้ · ลบตารางทิ้งได้โดยไม่กระทบข้อมูลสินค้า
--   1 SKU มีได้หลายรูป: source 'cover' = รูปปก · 'scan' = รูปที่คนถ่ายตอนค้นแล้วกด "ใช้รูปนี้เป็นรูปของรหัสนี้"
--   ลบแบบเก็บไว้ก่อน (deleted_at) → ย้อนกลับได้

create extension if not exists vector with schema extensions;

create table if not exists public.sku_image_embeddings (
  id          uuid primary key default gen_random_uuid(),
  sku_id      uuid not null references public.skus_v2(id) on delete cascade,
  image_key   text not null,
  source      text not null default 'cover' check (source in ('cover', 'scan')),
  model       text not null,
  embedding   extensions.vector(768) not null,
  set_cover   boolean not null default false,   -- รูป scan นี้ถูกตั้งเป็นรูปปกด้วย (ย้อนกลับ = คืนปกว่าง)
  created_by  uuid,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  unique (sku_id, image_key, model)
);

create index if not exists sku_image_embeddings_sku_idx on public.sku_image_embeddings (sku_id);
create index if not exists sku_image_embeddings_hnsw on public.sku_image_embeddings
  using hnsw (embedding extensions.vector_cosine_ops);

alter table public.sku_image_embeddings enable row level security;
revoke all on public.sku_image_embeddings from anon, authenticated;

-- ค้นหาตัวที่ใกล้ที่สุด (เรียกจากเซิร์ฟเวอร์ด้วย service role เท่านั้น — API ตรวจสิทธิ์ก่อน)
--   group_ids ว่าง = ทุกหมวด · คืน 1 แถวต่อ SKU (รูปที่ใกล้ที่สุดของ SKU นั้น)
create or replace function public.match_sku_images(
  query extensions.vector(768), p_model text, group_ids uuid[] default null, match_count int default 20
) returns table (sku_id uuid, image_key text, source text, similarity double precision)
language sql stable
set search_path = public, extensions
as $$
  with near as (
    select e.sku_id, e.image_key, e.source, 1 - (e.embedding <=> query) as similarity
    from public.sku_image_embeddings e
    join public.skus_v2 s on s.id = e.sku_id
    where e.model = p_model and e.deleted_at is null and coalesce(s.is_active, true)
      and (group_ids is null or cardinality(group_ids) = 0 or s.material_group_id = any(group_ids))
    order by e.embedding <=> query
    limit greatest(match_count, 1) * 4
  )
  select distinct on (n.sku_id) n.sku_id, n.image_key, n.source, n.similarity
  from near n
  order by n.sku_id, n.similarity desc
$$;

revoke all on function public.match_sku_images(extensions.vector, text, uuid[], int) from public, anon, authenticated;
grant execute on function public.match_sku_images(extensions.vector, text, uuid[], int) to service_role;
