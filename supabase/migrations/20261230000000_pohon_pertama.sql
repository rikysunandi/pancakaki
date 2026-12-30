-- Pancakaki, tahap 1 bagian 1: pohon, anggota, dan hubungan keluarga.
-- Jalankan seluruh isi berkas ini sekali di SQL Editor Supabase.
--
-- Tabel hanya dapat dibaca, dan hanya oleh pengguna yang terdaftar di pohonnya (RLS).
-- Semua perubahan lewat fungsi yang memeriksa peran dan keutuhan hubungan.
-- Galat berkode PC001 berisi pesan yang aman ditampilkan kepada pengguna.

begin;

create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.trees (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table public.memberships (
  tree_id uuid not null references public.trees on delete cascade,
  -- "restrict": akun tidak dapat dihapus selama masih menjadi satu-satunya jalan ke sebuah pohon.
  user_id uuid not null references auth.users on delete restrict,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  joined_at timestamptz not null default now(),
  primary key (tree_id, user_id)
);
create unique index satu_pemilik_per_pohon on public.memberships (tree_id) where role = 'owner';
create index memberships_user on public.memberships (user_id);

create table public.persons (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references public.trees on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 120),
  gender text check (gender in ('L', 'P')),
  life_status text not null default 'tidak-diketahui' check (life_status in ('hidup', 'wafat', 'tidak-diketahui')),
  birth_year smallint check (birth_year between 1000 and 2200),
  death_year smallint check (death_year between 1000 and 2200),
  is_placeholder boolean not null default false,
  version integer not null default 1,
  updated_by uuid references auth.users on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now(),
  unique (tree_id, id),
  check (death_year is null or life_status = 'wafat'),
  check (death_year >= birth_year)
);

create table public.unions (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references public.trees on delete cascade,
  partner_a uuid not null,
  partner_b uuid not null,
  status text not null default 'menikah' check (status in ('menikah', 'cerai-hidup', 'cerai-mati', 'tidak-diketahui')),
  created_at timestamptz not null default clock_timestamp(),
  -- Kunci gabungan memastikan kedua orang berasal dari pohon yang sama.
  foreign key (tree_id, partner_a) references public.persons (tree_id, id) on delete cascade,
  foreign key (tree_id, partner_b) references public.persons (tree_id, id) on delete cascade,
  check (partner_a <> partner_b)
);
create unique index pasangan_unik on public.unions (least(partner_a, partner_b), greatest(partner_a, partner_b));
create index unions_tree on public.unions (tree_id);

create table public.parent_child (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references public.trees on delete cascade,
  parent_id uuid not null,
  child_id uuid not null,
  type text not null default 'kandung' check (type in ('kandung', 'angkat', 'tiri', 'tidak-diketahui')),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (tree_id, parent_id) references public.persons (tree_id, id) on delete cascade,
  foreign key (tree_id, child_id) references public.persons (tree_id, id) on delete cascade,
  unique (parent_id, child_id),
  check (parent_id <> child_id)
);
create index parent_child_child on public.parent_child (child_id);
create index parent_child_tree on public.parent_child (tree_id);

-- Hak akses ---------------------------------------------------------------

create function private.tree_role(p_tree_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select role from public.memberships where tree_id = p_tree_id and user_id = (select auth.uid())
$$;

alter table public.trees enable row level security;
alter table public.memberships enable row level security;
alter table public.persons enable row level security;
alter table public.unions enable row level security;
alter table public.parent_child enable row level security;

create policy baca on public.trees for select to authenticated using (private.tree_role(id) is not null);
create policy baca on public.memberships for select to authenticated using (private.tree_role(tree_id) is not null);
create policy baca on public.persons for select to authenticated using (private.tree_role(tree_id) is not null);
create policy baca on public.unions for select to authenticated using (private.tree_role(tree_id) is not null);
create policy baca on public.parent_child for select to authenticated using (private.tree_role(tree_id) is not null);

revoke all on public.trees, public.memberships, public.persons, public.unions, public.parent_child from public, anon, authenticated;
grant select on public.trees, public.memberships, public.persons, public.unions, public.parent_child to authenticated;

-- Fungsi bantu ------------------------------------------------------------

create function private.fail(p_message text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'PC001', message = p_message;
end $$;

/* Memastikan pemanggil boleh mengubah pohon, lalu mengunci pohonnya sampai transaksi selesai
   agar dua editor tidak membuat hubungan yang saling bertentangan. */
create function private.require_editor(p_tree_id uuid) returns void
language plpgsql set search_path = '' as $$
begin
  if coalesce(private.tree_role(p_tree_id) not in ('owner', 'editor'), true) then
    perform private.fail('Pohon tidak ditemukan atau Anda tidak boleh mengubahnya.');
  end if;
  perform 1 from public.trees where id = p_tree_id for update;
end $$;

create function private.person_fields(
  p jsonb, out full_name text, out gender text, out life_status text, out birth_year smallint, out death_year smallint
) language plpgsql set search_path = '' as $$
declare
  this_year integer := extract(year from now());
begin
  full_name := regexp_replace(btrim(coalesce(p ->> 'fullName', '')), '\s+', ' ', 'g');
  gender := p ->> 'gender';
  life_status := coalesce(p ->> 'lifeStatus', 'tidak-diketahui');
  birth_year := (p ->> 'birthYear')::smallint;
  death_year := case when life_status = 'wafat' then (p ->> 'deathYear')::smallint end;
  if full_name = '' then perform private.fail('Nama lengkap wajib diisi.'); end if;
  if char_length(full_name) > 120 then perform private.fail('Nama lengkap maksimal 120 huruf.'); end if;
  if birth_year not between 1000 and this_year or death_year not between 1000 and this_year then
    perform private.fail('Tahun harus di antara 1000 dan ' || this_year || '.');
  end if;
  if death_year < birth_year then perform private.fail('Tahun wafat tidak boleh sebelum tahun lahir.'); end if;
end $$;

create function private.link_parent(p_tree_id uuid, p_parent_id uuid, p_child_id uuid, p_type text) returns void
language plpgsql set search_path = '' as $$
begin
  if p_parent_id = p_child_id then
    perform private.fail('Seseorang tidak dapat menjadi orang tua bagi dirinya sendiri.');
  end if;
  if exists (select 1 from public.parent_child where parent_id = p_parent_id and child_id = p_child_id) then
    perform private.fail('Hubungan orang tua dan anak ini sudah tercatat.');
  end if;
  if exists (
    with recursive leluhur as (
      select parent_id from public.parent_child where child_id = p_parent_id
      union
      select pc.parent_id from public.parent_child pc join leluhur l on pc.child_id = l.parent_id
    )
    select 1 from leluhur where parent_id = p_child_id
  ) then
    perform private.fail('Hubungan ini membuat seseorang menjadi leluhur bagi dirinya sendiri.');
  end if;
  if p_type = 'kandung'
    and (select count(*) from public.parent_child where child_id = p_child_id and type = 'kandung') >= 2 then
    perform private.fail('Orang tua kandung sudah lengkap dua orang.');
  end if;
  insert into public.parent_child (tree_id, parent_id, child_id, type) values (p_tree_id, p_parent_id, p_child_id, p_type);
end $$;

create function private.link_partner(p_tree_id uuid, p_a uuid, p_b uuid, p_status text) returns void
language plpgsql set search_path = '' as $$
begin
  if p_a = p_b then perform private.fail('Seseorang tidak dapat menjadi pasangan bagi dirinya sendiri.'); end if;
  if exists (
    select 1 from public.unions where least(partner_a, partner_b) = least(p_a, p_b) and greatest(partner_a, partner_b) = greatest(p_a, p_b)
  ) then
    perform private.fail('Kedua orang ini sudah tercatat sebagai pasangan.');
  end if;
  insert into public.unions (tree_id, partner_a, partner_b, status) values (p_tree_id, p_a, p_b, p_status);
end $$;

-- Fungsi yang dipanggil aplikasi --------------------------------------------

create function public.list_trees() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'role', private.tree_role(t.id),
    'personCount', (select count(*) from public.persons p where p.tree_id = t.id and not p.is_placeholder)
  ) order by t.created_at), '[]') from public.trees t
$$;

create function public.get_tree(p_tree_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'name', t.name, 'role', private.tree_role(t.id),
    'persons', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', p.id, 'fullName', p.full_name, 'gender', p.gender, 'lifeStatus', p.life_status,
        'birthYear', p.birth_year, 'deathYear', p.death_year, 'isPlaceholder', p.is_placeholder, 'version', p.version
      )) order by p.created_at, p.id), '[]') from public.persons p where p.tree_id = t.id),
    'unions', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', u.id, 'partnerIds', jsonb_build_array(u.partner_a, u.partner_b), 'status', u.status
      ) order by u.created_at, u.id), '[]') from public.unions u where u.tree_id = t.id),
    'parentChild', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'parentId', c.parent_id, 'childId', c.child_id, 'type', c.type
      ) order by c.created_at, c.id), '[]') from public.parent_child c where c.tree_id = t.id)
  ) from public.trees t where t.id = p_tree_id
$$;

create function public.create_tree(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if v_user is null then perform private.fail('Silakan masuk terlebih dahulu.'); end if;
  if char_length(v_name) not between 1 and 80 then perform private.fail('Nama pohon harus 1 sampai 80 huruf.'); end if;
  -- Siapa pun dapat masuk dengan akun Google, jadi kuota gratis perlu dijaga.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));
  if (select count(*) from public.memberships where user_id = v_user and role = 'owner') >= 5 then
    perform private.fail('Satu akun dapat memiliki paling banyak 5 pohon.');
  end if;
  insert into public.trees (name) values (v_name) returning id into v_id;
  insert into public.memberships (tree_id, user_id, role) values (v_id, v_user, 'owner');
  return v_id;
end $$;

/* Menambah orang baru (p_person) atau menghubungkan orang yang sudah ada (p_existing_id).
   Tanpa p_anchor_id, orang baru dicatat tanpa hubungan. */
create function public.add_person(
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
  f record;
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
    f := private.person_fields(p_person);
    -- Orang tua baru mengisi "Belum diketahui" yang sudah ada, bukan menambah orang ketiga.
    if p_relation = 'orang-tua' and p_parent_type = 'kandung' then
      select p.id into v_id from public.parent_child pc join public.persons p on p.id = pc.parent_id
      where pc.child_id = p_anchor_id and pc.type = 'kandung' and p.is_placeholder limit 1;
    end if;
    if v_id is not null then
      update public.persons set full_name = f.full_name, gender = f.gender, life_status = f.life_status,
        birth_year = f.birth_year, death_year = f.death_year, is_placeholder = false,
        version = version + 1, updated_by = auth.uid(), updated_at = now()
      where id = v_id;
      return v_id;
    end if;
    if (select count(*) from public.persons where tree_id = p_tree_id) >= 2000 then
      perform private.fail('Satu pohon dapat memuat paling banyak 2.000 anggota.');
    end if;
    insert into public.persons (tree_id, full_name, gender, life_status, birth_year, death_year, updated_by)
    values (p_tree_id, f.full_name, f.gender, f.life_status, f.birth_year, f.death_year, auth.uid())
    returning id into v_id;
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

create function public.update_person(p_person_id uuid, p_version integer, p_person jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  f record;
  v_tree uuid;
begin
  select tree_id into v_tree from public.persons where id = p_person_id;
  perform private.require_editor(v_tree);
  f := private.person_fields(p_person);
  update public.persons set full_name = f.full_name, gender = f.gender, life_status = f.life_status,
    birth_year = f.birth_year, death_year = f.death_year, is_placeholder = false,
    version = version + 1, updated_by = auth.uid(), updated_at = now()
  where id = p_person_id and version = p_version;
  if not found then
    perform private.fail('Data ini baru saja diubah orang lain. Tutup formulir untuk melihat isi terbarunya.');
  end if;
end $$;

/* Dipanggil terjadwal agar proyek gratis tidak dijeda. Tidak membaca data keluarga. */
create function public.ping() returns integer
language sql stable set search_path = '' as $$ select 1 $$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.tree_role(uuid) to authenticated;
revoke execute on function
  public.list_trees(), public.get_tree(uuid), public.create_tree(text),
  public.add_person(uuid, jsonb, uuid, uuid, text, uuid, text, text),
  public.update_person(uuid, integer, jsonb), public.ping()
from public, anon, authenticated;
grant execute on function
  public.list_trees(), public.get_tree(uuid), public.create_tree(text),
  public.add_person(uuid, jsonb, uuid, uuid, text, uuid, text, text),
  public.update_person(uuid, integer, jsonb)
to authenticated;
grant execute on function public.ping() to anon, authenticated;

commit;
