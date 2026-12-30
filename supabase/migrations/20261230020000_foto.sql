-- Pancakaki, tahap 1 bagian 3: foto anggota.
-- Jalankan seluruh isi berkas ini sekali di SQL Editor Supabase, setelah berkas profil_dan_pemulihan.
-- Data yang sudah ada tetap tersimpan.

begin;

alter table public.persons add column photo_id uuid;

-- Bucket privat. Setiap foto terdiri dari dua berkas: <pohon>/<foto>.jpg dan <pohon>/<foto>-kecil.jpg.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('foto', 'foto', false, 307200, array['image/jpeg']);

/* Pohon pemilik berkas; null bila namanya tidak mengikuti pola. */
create function private.photo_tree(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(-kecil)?\.jpg$'
    then left(p_name, 36)::uuid end
$$;

/* Masih dipakai anggota, atau milik anggota terhapus yang masih dapat dipulihkan. */
create function private.photo_used(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.persons where tree_id = private.photo_tree(p_name) and photo_id = substr(p_name, 38, 36)::uuid)
    or exists (select 1 from private.trash where tree_id = private.photo_tree(p_name)
      and payload -> 'person' ->> 'photo_id' = substr(p_name, 38, 36) and deleted_at > now() - interval '30 days')
$$;

/* Batas 1.000 foto per pohon menjaga kuota gratis 1 GB. */
create function private.photo_room(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 2000 from storage.objects where bucket_id = 'foto' and name like left(p_name, 36) || '/%'
$$;

-- Tanpa kebijakan update, berkas yang sudah ada tidak dapat ditimpa.
create policy "foto: lihat" on storage.objects for select to authenticated
  using (bucket_id = 'foto' and private.tree_role(private.photo_tree(name)) is not null);
create policy "foto: unggah" on storage.objects for insert to authenticated
  with check (bucket_id = 'foto' and private.tree_role(private.photo_tree(name)) in ('owner', 'editor') and private.photo_room(name));
create policy "foto: hapus" on storage.objects for delete to authenticated
  using (bucket_id = 'foto' and private.tree_role(private.photo_tree(name)) in ('owner', 'editor') and not private.photo_used(name));

/* Memasang foto yang sudah diunggah, atau melepasnya bila p_photo_id null. */
create function public.set_photo(p_person_id uuid, p_photo_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tree uuid;
begin
  select tree_id into v_tree from public.persons where id = p_person_id;
  perform private.require_editor(v_tree);
  if p_photo_id is not null and (
    select count(*) from storage.objects
    where bucket_id = 'foto' and name in (v_tree || '/' || p_photo_id || '.jpg', v_tree || '/' || p_photo_id || '-kecil.jpg')
  ) <> 2 then
    perform private.fail('Foto belum terunggah lengkap. Coba lagi.');
  end if;
  update public.persons set photo_id = p_photo_id, updated_by = auth.uid(), updated_at = now() where id = p_person_id;
end $$;

/* Berkas yang boleh dibuang. Unggahan yang belum berumur satu jam mungkin masih diproses. */
create function public.stale_photos(p_tree_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_editor(p_tree_id);
  return (select coalesce(jsonb_agg(name), '[]') from (
    select name from storage.objects
    where bucket_id = 'foto' and name like p_tree_id || '/%' and created_at < now() - interval '1 hour' and not private.photo_used(name)
    limit 500
  ) as stale);
end $$;

/* Hanya berisi data yang boleh dilihat semua peran. */
create or replace function public.get_tree(p_tree_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'name', t.name, 'role', private.tree_role(t.id),
    'persons', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', p.id, 'fullName', p.full_name, 'nickname', p.nickname, 'gender', p.gender, 'lifeStatus', p.life_status,
        'birthYear', p.birth_year, 'birthApprox', p.birth_approx, 'birthPlace', p.birth_place,
        'deathYear', p.death_year, 'deathDate', p.death_date, 'deathApprox', p.death_approx, 'deathPlace', p.death_place, 'burialPlace', p.burial_place,
        'occupation', p.occupation, 'neverMarried', p.never_married, 'photoId', p.photo_id, 'isPlaceholder', p.is_placeholder, 'version', p.version
      )) order by p.created_at, p.id), '[]') from public.persons p where p.tree_id = t.id),
    'unions', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', u.id, 'partnerIds', jsonb_build_array(u.partner_a, u.partner_b), 'status', u.status
      ) order by u.created_at, u.id), '[]') from public.unions u where u.tree_id = t.id),
    'parentChild', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'parentId', c.parent_id, 'childId', c.child_id, 'type', c.type
      ) order by c.created_at, c.id), '[]') from public.parent_child c where c.tree_id = t.id)
  ) from public.trees t where t.id = p_tree_id
$$;

revoke execute on function private.photo_tree(text), private.photo_used(text), private.photo_room(text) from public, anon, authenticated;
grant execute on function private.photo_tree(text), private.photo_used(text), private.photo_room(text) to authenticated;
revoke execute on function public.set_photo(uuid, uuid), public.stale_photos(uuid) from public, anon, authenticated;
grant execute on function public.set_photo(uuid, uuid), public.stale_photos(uuid) to authenticated;

commit;
