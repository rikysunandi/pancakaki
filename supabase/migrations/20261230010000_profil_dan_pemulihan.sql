-- Pancakaki, tahap 1 bagian 2: profil lengkap, data sensitif, hapus dan pulihkan, ekspor.
-- Jalankan seluruh isi berkas ini sekali di SQL Editor Supabase, setelah berkas pohon_pertama.
-- Data yang sudah ada tetap tersimpan.

begin;

-- Tanggal disimpan sebagai teks 'YYYY', 'YYYY-MM', atau 'YYYY-MM-DD' karena sering tidak lengkap.
alter table public.persons
  add column nickname text check (char_length(nickname) <= 60),
  add column birth_approx boolean not null default false,
  add column birth_place text check (char_length(birth_place) <= 120),
  add column death_date text,
  add column death_approx boolean not null default false,
  add column death_place text check (char_length(death_place) <= 120),
  add column burial_place text check (char_length(burial_place) <= 160),
  add column occupation text check (char_length(occupation) <= 120),
  add column never_married boolean not null default false;
update public.persons set death_date = death_year::text where death_year is not null;

/* Dipisahkan dari persons karena RLS membatasi baris, bukan kolom. Pembaca tidak punya akses. */
create table public.person_private (
  person_id uuid primary key,
  tree_id uuid not null references public.trees on delete cascade,
  birth_date text,
  phone text check (char_length(phone) <= 30),
  email text check (char_length(email) <= 254),
  address text check (char_length(address) <= 300),
  city text check (char_length(city) <= 120),
  notes text check (char_length(notes) <= 2000),
  foreign key (tree_id, person_id) references public.persons (tree_id, id) on delete cascade
);
create index person_private_tree on public.person_private (tree_id);
insert into public.person_private (person_id, tree_id, birth_date) select id, tree_id, birth_year::text from public.persons;

alter table public.person_private enable row level security;
create policy baca on public.person_private for select to authenticated using (private.tree_role(tree_id) in ('owner', 'editor'));
revoke all on public.person_private from public, anon, authenticated;
grant select on public.person_private to authenticated;

/* Data yang dihapus, lengkap dengan hubungannya. Hanya dapat dicapai lewat fungsi. */
create table private.trash (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references public.trees on delete cascade,
  label text not null,
  person_id uuid,
  payload jsonb not null,
  deleted_at timestamptz not null default clock_timestamp()
);
create index trash_tree on private.trash (tree_id, deleted_at);
create index trash_time on private.trash (deleted_at);
create index trash_person on private.trash (person_id);
alter table private.trash enable row level security;
revoke all on private.trash from public, anon, authenticated;

-- Fungsi bantu ------------------------------------------------------------

create function private.clean_text(p jsonb, p_key text, p_max integer, p_label text) returns text
language plpgsql set search_path = '' as $$
declare
  v text := nullif(btrim(p ->> p_key), '');
begin
  if char_length(v) > p_max then perform private.fail(p_label || ' maksimal ' || p_max || ' huruf.'); end if;
  return v;
end $$;

create function private.clean_date(p_value text, p_label text) returns text
language plpgsql set search_path = '' as $$
declare
  v text := nullif(btrim(p_value), '');
  v_date date;
begin
  if v is null then return null; end if;
  if v !~ '^\d{4}(-\d{2}(-\d{2})?)?$' then perform private.fail(p_label || ' tidak dikenali.'); end if;
  begin
    v_date := make_date(left(v, 4)::integer, coalesce(nullif(substr(v, 6, 2), ''), '01')::integer, coalesce(nullif(substr(v, 9, 2), ''), '01')::integer);
  exception when others then
    perform private.fail(p_label || ' tidak ada di kalender.');
  end;
  if v_date < make_date(1000, 1, 1) then perform private.fail(p_label || ' terlalu lama.'); end if;
  -- Kelonggaran sehari untuk perbedaan zona waktu dengan server.
  if v_date > current_date + 1 then perform private.fail(p_label || ' tidak boleh di masa depan.'); end if;
  return v;
end $$;

/* Seluruh isian profil dalam bentuk yang sama dengan masukan aplikasi. */
create function private.person_json(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'fullName', p.full_name, 'nickname', p.nickname, 'gender', p.gender, 'lifeStatus', p.life_status,
    'birthDate', v.birth_date, 'birthApprox', p.birth_approx, 'birthPlace', p.birth_place,
    'deathDate', p.death_date, 'deathApprox', p.death_approx, 'deathPlace', p.death_place, 'burialPlace', p.burial_place,
    'occupation', p.occupation, 'neverMarried', p.never_married,
    'phone', v.phone, 'email', v.email, 'address', v.address, 'city', v.city, 'notes', v.notes
  ) from public.persons p left join public.person_private v on v.person_id = p.id where p.id = p_id
$$;

create function private.save_person(p_id uuid, p jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p ->> 'fullName', '')), '\s+', ' ', 'g');
  v_life text := coalesce(p ->> 'lifeStatus', 'tidak-diketahui');
  v_dead boolean := v_life = 'wafat';
  v_birth text;
  v_death text;
  v_phone text := private.clean_text(p, 'phone', 30, 'Nomor telepon');
  v_email text := private.clean_text(p, 'email', 254, 'Email');
  v_common integer;
begin
  if v_name = '' then perform private.fail('Nama lengkap wajib diisi.'); end if;
  if char_length(v_name) > 120 then perform private.fail('Nama lengkap maksimal 120 huruf.'); end if;
  if v_phone !~ '^[0-9+(). -]+$' then perform private.fail('Nomor telepon hanya boleh berisi angka dan tanda + ( ) - .'); end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then perform private.fail('Alamat email belum lengkap.'); end if;
  -- birthYear dan deathYear masih dikirim oleh versi aplikasi sebelumnya.
  v_birth := private.clean_date(case when p ? 'birthDate' then p ->> 'birthDate' else p ->> 'birthYear' end, 'Tanggal lahir');
  if v_dead then
    v_death := private.clean_date(case when p ? 'deathDate' then p ->> 'deathDate' else p ->> 'deathYear' end, 'Tanggal wafat');
  end if;
  v_common := least(char_length(v_birth), char_length(v_death));
  if left(v_death, v_common) < left(v_birth, v_common) then
    perform private.fail('Tanggal wafat tidak boleh sebelum tanggal lahir.');
  end if;

  update public.persons set
    full_name = v_name,
    nickname = private.clean_text(p, 'nickname', 60, 'Nama panggilan'),
    gender = p ->> 'gender',
    life_status = v_life,
    birth_year = left(v_birth, 4)::smallint,
    birth_approx = v_birth is not null and coalesce((p ->> 'birthApprox')::boolean, false),
    birth_place = private.clean_text(p, 'birthPlace', 120, 'Tempat lahir'),
    death_year = left(v_death, 4)::smallint,
    death_date = v_death,
    death_approx = v_death is not null and coalesce((p ->> 'deathApprox')::boolean, false),
    death_place = case when v_dead then private.clean_text(p, 'deathPlace', 120, 'Tempat wafat') end,
    burial_place = case when v_dead then private.clean_text(p, 'burialPlace', 160, 'Tempat pemakaman') end,
    occupation = private.clean_text(p, 'occupation', 120, 'Pekerjaan'),
    never_married = coalesce((p ->> 'neverMarried')::boolean, false),
    is_placeholder = false, updated_by = auth.uid(), updated_at = now()
  where id = p_id;

  insert into public.person_private (person_id, tree_id, birth_date, phone, email, address, city, notes)
  select p_id, tree_id, v_birth, v_phone, v_email,
    private.clean_text(p, 'address', 300, 'Alamat'), private.clean_text(p, 'city', 120, 'Kota/kabupaten'), private.clean_text(p, 'notes', 2000, 'Catatan')
  from public.persons where id = p_id
  on conflict (person_id) do update set birth_date = excluded.birth_date, phone = excluded.phone, email = excluded.email,
    address = excluded.address, city = excluded.city, notes = excluded.notes;
end $$;

-- Fungsi yang dipanggil aplikasi --------------------------------------------

/* Hanya berisi data yang boleh dilihat semua peran. */
create or replace function public.get_tree(p_tree_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'name', t.name, 'role', private.tree_role(t.id),
    'persons', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', p.id, 'fullName', p.full_name, 'nickname', p.nickname, 'gender', p.gender, 'lifeStatus', p.life_status,
        'birthYear', p.birth_year, 'birthApprox', p.birth_approx, 'birthPlace', p.birth_place,
        'deathYear', p.death_year, 'deathDate', p.death_date, 'deathApprox', p.death_approx, 'deathPlace', p.death_place, 'burialPlace', p.burial_place,
        'occupation', p.occupation, 'neverMarried', p.never_married, 'isPlaceholder', p.is_placeholder, 'version', p.version
      )) order by p.created_at, p.id), '[]') from public.persons p where p.tree_id = t.id),
    'unions', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', u.id, 'partnerIds', jsonb_build_array(u.partner_a, u.partner_b), 'status', u.status
      ) order by u.created_at, u.id), '[]') from public.unions u where u.tree_id = t.id),
    'parentChild', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'parentId', c.parent_id, 'childId', c.child_id, 'type', c.type
      ) order by c.created_at, c.id), '[]') from public.parent_child c where c.tree_id = t.id)
  ) from public.trees t where t.id = p_tree_id
$$;

/* Data sensitif satu orang. Tanpa p_reveal hasilnya selalu tersamar, juga bagi pemilik.
   Data utuh hanya diberikan kepada pemilik dan editor. */
create function public.get_sensitive(p_person_id uuid, p_reveal boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.person_private;
  v_role text;
  v_life text;
  v_digits text;
begin
  select private.tree_role(tree_id), life_status into v_role, v_life from public.persons where id = p_person_id;
  if v_role is null or (p_reveal and v_role not in ('owner', 'editor')) then
    perform private.fail('Data ini tidak ditemukan atau Anda tidak boleh membukanya.');
  end if;
  select * into v from public.person_private where person_id = p_person_id;
  if p_reveal then
    return jsonb_build_object('birthDate', v.birth_date, 'phone', v.phone, 'email', v.email, 'address', v.address, 'city', v.city, 'notes', v.notes);
  end if;
  v_digits := regexp_replace(v.phone, '\D', '', 'g');
  return jsonb_build_object(
    'birthDate', case when v_life = 'wafat' then v.birth_date else left(v.birth_date, 4) end,
    'phone', case when v.phone is null then null when char_length(v_digits) < 8 then '••••••••' else '••••••••' || right(v_digits, 4) end,
    'email', left(v.email, 1) || '••••@••••',
    'address', case when v.address is not null then 'Disembunyikan' end,
    'city', v.city,
    'notes', case when v.notes is not null then 'Disembunyikan' end
  );
end $$;

create or replace function public.add_person(
  p_tree_id uuid,
  p_person jsonb default null,
  p_existing_id uuid default null,
  p_anchor_id uuid default null,
  p_relation text default null,
  p_other_parent_id uuid default null,
  p_parent_type text default 'kandung',
  p_union_status text default 'menikah'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_other uuid;
  v_link record;
begin
  perform private.require_editor(p_tree_id);
  if exists (
    select 1 from unnest(array[p_existing_id, p_anchor_id, p_other_parent_id]) as x (id)
    where x.id is not null and not exists (select 1 from public.persons p where p.id = x.id and p.tree_id = p_tree_id)
  ) then
    perform private.fail('Anggota yang dipilih tidak ada lagi di pohon ini.');
  end if;
  if p_anchor_id is not null and coalesce(p_relation not in ('orang-tua', 'pasangan', 'anak', 'saudara'), true) then
    perform private.fail('Jenis hubungan tidak dikenal.');
  end if;
  if p_anchor_id is null and p_existing_id is not null then
    perform private.fail('Pilih anggota yang akan dihubungkan.');
  end if;

  if p_existing_id is not null then
    v_id := p_existing_id;
  else
    -- Orang tua baru mengisi "Belum diketahui" yang sudah ada, bukan menambah orang ketiga.
    if p_relation = 'orang-tua' and p_parent_type = 'kandung' then
      select p.id into v_id from public.parent_child pc join public.persons p on p.id = pc.parent_id
      where pc.child_id = p_anchor_id and pc.type = 'kandung' and p.is_placeholder limit 1;
    end if;
    if v_id is not null then
      perform private.save_person(v_id, p_person);
      update public.persons set version = version + 1 where id = v_id;
      return v_id;
    end if;
    if (select count(*) from public.persons where tree_id = p_tree_id) >= 2000 then
      perform private.fail('Satu pohon dapat memuat paling banyak 2.000 anggota.');
    end if;
    insert into public.persons (tree_id, full_name) values (p_tree_id, 'Belum diketahui') returning id into v_id;
    perform private.save_person(v_id, p_person);
  end if;

  if p_relation = 'pasangan' then
    perform private.link_partner(p_tree_id, p_anchor_id, v_id, p_union_status);

  elsif p_relation = 'orang-tua' then
    select parent_id into v_other from public.parent_child
    where child_id = p_anchor_id and type = 'kandung' and parent_id <> v_id limit 1;
    perform private.link_parent(p_tree_id, v_id, p_anchor_id, p_parent_type);
    -- Dua orang tua kandung digambar sebagai pasangan; statusnya dapat dilengkapi kemudian.
    if p_parent_type = 'kandung' and v_other is not null and not exists (
      select 1 from public.unions
      where least(partner_a, partner_b) = least(v_other, v_id) and greatest(partner_a, partner_b) = greatest(v_other, v_id)
    ) then
      perform private.link_partner(p_tree_id, v_other, v_id, 'tidak-diketahui');
    end if;

  elsif p_relation = 'anak' then
    perform private.link_parent(p_tree_id, p_anchor_id, v_id, p_parent_type);
    if p_other_parent_id is not null then
      perform private.link_parent(p_tree_id, p_other_parent_id, v_id, p_parent_type);
    end if;

  elsif p_relation = 'saudara' then
    if v_id = p_anchor_id then perform private.fail('Seseorang tidak dapat menjadi saudara bagi dirinya sendiri.'); end if;
    if not exists (select 1 from public.parent_child where child_id = p_anchor_id) then
      insert into public.persons (tree_id, full_name, is_placeholder, updated_by)
      values (p_tree_id, 'Belum diketahui', true, auth.uid()) returning id into v_other;
      perform private.link_parent(p_tree_id, v_other, p_anchor_id, 'kandung');
    end if;
    for v_link in
      select parent_id, type from public.parent_child
      where child_id = p_anchor_id and parent_id not in (select parent_id from public.parent_child where child_id = v_id)
    loop
      perform private.link_parent(p_tree_id, v_link.parent_id, v_id, v_link.type);
      v_other := v_link.parent_id;
    end loop;
    if v_other is null then perform private.fail('Keduanya sudah tercatat sebagai saudara.'); end if;
  end if;
  return v_id;
end $$;

/* Isian yang tidak dikirim tidak berubah; isian bernilai null dikosongkan. */
create or replace function public.update_person(p_person_id uuid, p_version integer, p_person jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tree uuid;
  v_current jsonb;
begin
  select tree_id into v_tree from public.persons where id = p_person_id;
  perform private.require_editor(v_tree);
  update public.persons set version = version + 1 where id = p_person_id and version = p_version;
  if not found then
    perform private.fail('Data ini baru saja diubah orang lain. Tutup formulir untuk melihat isi terbarunya.');
  end if;
  v_current := private.person_json(p_person_id);
  if p_person ? 'birthYear' and not p_person ? 'birthDate' then v_current := v_current - 'birthDate'; end if;
  if p_person ? 'deathYear' and not p_person ? 'deathDate' then v_current := v_current - 'deathDate'; end if;
  perform private.save_person(p_person_id, v_current || coalesce(p_person, '{}'));
end $$;

/* Mengubah status pernikahan atau jenis hubungan orang tua dan anak. */
create function public.update_link(p_link_id uuid, p_value text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_union public.unions;
  v_parent public.parent_child;
begin
  select * into v_union from public.unions where id = p_link_id;
  select * into v_parent from public.parent_child where id = p_link_id;
  perform private.require_editor(coalesce(v_union.tree_id, v_parent.tree_id));
  if v_union.id is not null then
    if coalesce(p_value not in ('menikah', 'cerai-hidup', 'cerai-mati', 'tidak-diketahui'), true) then perform private.fail('Status tidak dikenal.'); end if;
    update public.unions set status = p_value where id = p_link_id;
  else
    if coalesce(p_value not in ('kandung', 'angkat', 'tiri', 'tidak-diketahui'), true) then perform private.fail('Status tidak dikenal.'); end if;
    if p_value = 'kandung' and (
      select count(*) from public.parent_child where child_id = v_parent.child_id and type = 'kandung' and id <> p_link_id
    ) >= 2 then
      perform private.fail('Orang tua kandung sudah lengkap dua orang.');
    end if;
    update public.parent_child set type = p_value where id = p_link_id;
  end if;
end $$;

create function public.delete_person(p_person_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.persons;
  v_trash uuid;
begin
  select * into v from public.persons where id = p_person_id;
  perform private.require_editor(v.tree_id);
  insert into private.trash (tree_id, label, person_id, payload) values (v.tree_id, v.full_name, v.id, jsonb_build_object(
    'person', to_jsonb(v),
    'private', (select to_jsonb(x) from public.person_private x where person_id = v.id),
    'unions', (select coalesce(jsonb_agg(to_jsonb(u)), '[]') from public.unions u where v.id in (partner_a, partner_b)),
    'parentChild', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.parent_child c where v.id in (parent_id, child_id))
  )) returning id into v_trash;
  delete from public.persons where id = v.id;
  return v_trash;
end $$;

create function public.delete_link(p_link_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_union public.unions;
  v_parent public.parent_child;
  v_tree uuid;
  v_trash uuid;
  v_a text;
  v_b text;
begin
  select * into v_union from public.unions where id = p_link_id;
  select * into v_parent from public.parent_child where id = p_link_id;
  v_tree := coalesce(v_union.tree_id, v_parent.tree_id);
  perform private.require_editor(v_tree);
  select full_name into v_a from public.persons where id = coalesce(v_union.partner_a, v_parent.parent_id);
  select full_name into v_b from public.persons where id = coalesce(v_union.partner_b, v_parent.child_id);
  insert into private.trash (tree_id, label, payload) values (
    v_tree,
    case when v_union.id is not null then 'Pasangan: ' || v_a || ' dan ' || v_b else 'Orang tua dan anak: ' || v_a || ' dan ' || v_b end,
    jsonb_build_object(
      'unions', case when v_union.id is null then '[]' else jsonb_build_array(to_jsonb(v_union)) end,
      'parentChild', case when v_parent.id is null then '[]' else jsonb_build_array(to_jsonb(v_parent)) end)
  ) returning id into v_trash;
  delete from public.unions where id = p_link_id;
  delete from public.parent_child where id = p_link_id;
  return v_trash;
end $$;

create function public.list_trash(p_tree_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_editor(p_tree_id);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label, 'isPerson', person_id is not null, 'deletedAt', deleted_at) order by deleted_at desc), '[]')
    from private.trash where tree_id = p_tree_id and deleted_at > now() - interval '30 days');
end $$;

/* Mengembalikan data terhapus. Hubungan yang tidak lagi sah dilewati dan jumlahnya dilaporkan. */
create function public.restore_trash(p_trash_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t private.trash;
  v_link jsonb;
  v_kind text;
  v_a uuid;
  v_b uuid;
  v_missing uuid;
  v_skipped integer := 0;
begin
  select * into t from private.trash where id = p_trash_id and deleted_at > now() - interval '30 days';
  perform private.require_editor(t.tree_id);
  -- Dibaca ulang setelah pohon terkunci, karena isinya bisa baru saja dipulihkan orang lain.
  delete from private.trash where id = p_trash_id returning * into t;
  if t.id is null then perform private.fail('Data ini sudah dipulihkan.'); end if;
  if t.person_id is not null then
    if (select count(*) from public.persons where tree_id = t.tree_id) >= 2000 then
      perform private.fail('Satu pohon dapat memuat paling banyak 2.000 anggota.');
    end if;
    insert into public.persons select * from jsonb_populate_record(null::public.persons, t.payload -> 'person' || jsonb_build_object('updated_by', auth.uid()));
    if jsonb_typeof(t.payload -> 'private') = 'object' then
      insert into public.person_private select * from jsonb_populate_record(null::public.person_private, t.payload -> 'private');
    end if;
  end if;

  foreach v_kind in array array['unions', 'parentChild'] loop
    for v_link in select value from jsonb_array_elements(t.payload -> v_kind) loop
      v_a := (v_link ->> case when v_kind = 'unions' then 'partner_a' else 'parent_id' end)::uuid;
      v_b := (v_link ->> case when v_kind = 'unions' then 'partner_b' else 'child_id' end)::uuid;
      select x.id into v_missing from unnest(array[v_a, v_b]) as x (id)
      where not exists (select 1 from public.persons p where p.id = x.id) limit 1;
      if v_missing is not null then
        -- Kerabatnya juga sedang terhapus: titipkan hubungan ini agar kembali bersama orang itu.
        update private.trash set payload = jsonb_set(payload, array[v_kind], payload -> v_kind || v_link)
        where person_id = v_missing and tree_id = t.tree_id;
        if not found then v_skipped := v_skipped + 1; end if;
      else
        begin
          if v_kind = 'unions' then
            perform private.link_partner(t.tree_id, v_a, v_b, v_link ->> 'status');
          else
            perform private.link_parent(t.tree_id, v_a, v_b, v_link ->> 'type');
          end if;
        exception when sqlstate 'PC001' then
          v_skipped := v_skipped + 1;
        end;
      end if;
    end loop;
  end loop;
  return jsonb_build_object('personId', t.person_id, 'skipped', v_skipped);
end $$;

/* Seluruh isi pohon, termasuk data sensitif, untuk cadangan. */
create function public.export_tree(p_tree_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_editor(p_tree_id);
  return (select jsonb_build_object(
    'format', 'pancakaki', 'schemaVersion', 1, 'exportedAt', now(), 'name', t.name,
    'persons', (select coalesce(jsonb_agg(jsonb_strip_nulls(private.person_json(p.id)) || jsonb_build_object('id', p.id, 'isPlaceholder', p.is_placeholder) order by p.created_at, p.id), '[]')
      from public.persons p where p.tree_id = t.id),
    'unions', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'partnerIds', jsonb_build_array(u.partner_a, u.partner_b), 'status', u.status) order by u.created_at, u.id), '[]')
      from public.unions u where u.tree_id = t.id),
    'parentChild', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'parentId', c.parent_id, 'childId', c.child_id, 'type', c.type) order by c.created_at, c.id), '[]')
      from public.parent_child c where c.tree_id = t.id)
  ) from public.trees t where t.id = p_tree_id);
end $$;

/* Dipanggil terjadwal: menjaga proyek tetap aktif dan membuang data terhapus yang lewat 30 hari. */
create or replace function public.ping() returns integer
language sql volatile security definer set search_path = '' as $$
  delete from private.trash where deleted_at <= now() - interval '30 days';
  select 1
$$;

drop function private.person_fields(jsonb);

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.tree_role(uuid) to authenticated;
revoke execute on function
  public.get_sensitive(uuid, boolean), public.update_link(uuid, text), public.delete_person(uuid), public.delete_link(uuid),
  public.list_trash(uuid), public.restore_trash(uuid), public.export_tree(uuid)
from public, anon, authenticated;
grant execute on function
  public.get_sensitive(uuid, boolean), public.update_link(uuid, text), public.delete_person(uuid), public.delete_link(uuid),
  public.list_trash(uuid), public.restore_trash(uuid), public.export_tree(uuid)
to authenticated;

commit;
