-- ============================================================================
--  සී/ස පඬුවස්නුවර නව විවිධ සේවා සමූපකාර සමිතිය (Panduwasnuwara New MPCS)
--  එකම SQL file එක — Schema + Data + Image Storage ඔක්කොම මෙතන ඇතුළත්.
--
--  භාවිතය: Supabase Dashboard > SQL Editor > New query > මේ file එකේ මුළු
--  අන්තර්ගතයම copy කර paste කර "Run" කරන්න. නැවත run කිරීම ආරක්ෂිතයි.
--  (පැරණි site එකේ දත්ත මෙතන නැත — Panduwasnuwara දත්ත පමණයි.)
-- ============================================================================

create extension if not exists "pgcrypto" with schema extensions;

do $$ begin
  create type user_role as enum ('member', 'admin', 'superadmin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type app_status as enum ('pending', 'approved', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type msg_status as enum ('unread', 'read', 'replied');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 1. profiles — website accounts (NIC-based login)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  nic text unique not null,
  phone text default '',
  auth_email text default '',
  password_display text default '',     -- admin view එකේ "current password" පෙන්වීමට (base64)
  role user_role not null default 'member',
  status text not null default 'active',
  joined_date timestamptz not null default now(),
  is_root_admin boolean not null default false  -- මුල සිටම සිටි original superadmin (protected)
);

-- ✅ user requirement: NIC වලින් login — anon ලඟට nic→email lookup පමණයි (password නෑ)
drop view if exists public.login_lookup;

-- role/status protection
create or replace function public.protect_role_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.role is distinct from old.role or new.status is distinct from old.status) then
    if auth.uid() is not null and not exists (
      select 1 from public.profiles where id = auth.uid() and role in ('admin','superadmin')
    ) then
      raise exception 'Only administrators can change role or status';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_protect_role on public.profiles;
create trigger trg_protect_role before update on public.profiles
  for each row execute function public.protect_role_change();

-- ✅ NIC → login email lookup (SECURITY DEFINER)
--    Backup restore එකකින් හෝ admin එකෙන් NIC edit කිරීමෙන් auth email එක
--    වෙනස් වුණත් NIC එකෙන්ම login වෙන්න පුළුවන් වෙන්න. රහස් email එකක් කවදාවත්
--    return කරන්නේ නෑ — @members.mpcs.lk ලෙස හදපු synthetic email එක විතරයි.
create or replace function public.login_email_for_nic(p_nic text)
returns text
language sql stable security definer set search_path = public
as $$
  select p.auth_email
  from public.profiles p
  where upper(regexp_replace(coalesce(p.nic, ''), '[[:space:]-]', '', 'g')) =
        upper(regexp_replace(coalesce(p_nic, ''), '[[:space:]-]', '', 'g'))
    and coalesce(p.auth_email, '') ilike '%@members.mpcs.lk'
  limit 1
$$;

grant execute on function public.login_email_for_nic(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. business_units + children
-- ---------------------------------------------------------------------------
create table if not exists public.business_units (
  slug text primary key,
  "order" int not null default 0,
  name_en text not null,
  name_si text default '',
  category_en text default '',
  category_si text default '',
  tagline_en text default '',
  tagline_si text default '',
  desc_en text default '',
  desc_si text default '',
  logo text default '',
  cover text,
  is_new boolean default false,
  active boolean default true,
  special text default 'default'       -- default | rural-bank | consumer | fuel-station
);

create table if not exists public.business_services (
  id uuid primary key default gen_random_uuid(),
  business_slug text not null references public.business_units (slug) on delete cascade,
  "order" int not null default 0,
  title_en text not null,
  title_si text default '',
  desc_en text default '',
  desc_si text default '',
  features_en text[] default '{}',
  features_si text[] default '{}',
  active boolean default true
);

create table if not exists public.business_contacts (
  id uuid primary key default gen_random_uuid(),
  business_slug text not null references public.business_units (slug) on delete cascade,
  role_en text default '',
  role_si text default '',
  name text default '',
  location text default '',
  phone text default '',
  note_en text default '',
  note_si text default ''
);

create table if not exists public.business_branches (
  id uuid primary key default gen_random_uuid(),
  business_slug text not null references public.business_units (slug) on delete cascade,
  name text default '',
  manager text default '',
  location text default '',
  phone text default ''
);

-- ---------------------------------------------------------------------------
-- 3. board_members
-- ---------------------------------------------------------------------------
create table if not exists public.board_members (
  id uuid primary key default gen_random_uuid(),
  "order" int not null default 0,
  category text not null default 'director',   -- chairman | vice-chairman | director | officer
  name_en text not null,
  name_si text default '',
  position_en text default '',
  position_si text default '',
  qualification text default '',
  phone text default '',
  email text default '',
  address text default '',
  photo text
);

-- ---------------------------------------------------------------------------
-- 4. news
-- ---------------------------------------------------------------------------
create table if not exists public.news (
  id text primary key,
  category text not null default 'notice',      -- vacancy | notice | tender | general
  badge_text text,
  title_en text default '',
  title_si text default '',
  desc_en text default '',
  desc_si text default '',
  date date default current_date,
  image text default '',
  pinned boolean default false,
  published boolean default true
);

-- ---------------------------------------------------------------------------
-- 5. gallery
-- ---------------------------------------------------------------------------
create table if not exists public.gallery_items (
  id text primary key,
  title text default '',
  description text default '',
  aspect text default '4:3',
  image text default '',
  likes int not null default 0,
  views int not null default 0
);

create table if not exists public.gallery_comments (
  id uuid primary key default gen_random_uuid(),
  item_id text references public.gallery_items (id) on delete cascade,
  -- Reply එකක් නම් top-level comment එකේ id එක (එක මට්ටමේ threads විතරයි)
  parent_id uuid references public.gallery_comments (id) on delete cascade,
  author text default '',
  text text default '',
  likes int not null default 0,
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------------
-- 6. messages (business send-inquiry + contact form) — Reply පහසුකම එක්ක
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  name text default '',
  phone text default '',
  email text default '',
  department text default 'General Society Inquiries',
  subject text,
  message text default '',
  status msg_status default 'unread',
  reply text,
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------------
-- 7. membership_applications (rubber-stamp form upload)
-- ---------------------------------------------------------------------------
create table if not exists public.membership_applications (
  id uuid primary key default gen_random_uuid(),
  app_no text unique default ('APP-' || to_char(now(), 'YYYYMMDD') || '-' || lpad((floor(random()*9999))::text, 4, '0')),
  name_si text default '',
  name_en text default '',
  address text default '',
  postal_address text default '',
  nic text default '',
  phone text default '',
  email text,
  certified_form_url text,
  status app_status default 'pending',
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------------
-- 8. member_rows / voter_rows / data_files (Excel/CSV import)
--    Columns: Member Number, NIC, FULL NAME, ADDRESS, POSTAL ADDRESS, GENDER
-- ---------------------------------------------------------------------------
create table if not exists public.member_rows (
  id uuid primary key default gen_random_uuid(),
  member_no text default '',
  nic text default '',
  full_name text default '',
  address text default '',
  postal_address text default '',
  gender text default '',
  file_name text default ''
);

create table if not exists public.voter_rows (
  id uuid primary key default gen_random_uuid(),
  voter_no text default '',
  nic text default '',
  full_name text default '',
  address text default '',
  postal_address text default '',
  gender text default '',
  file_name text default ''
);

create table if not exists public.data_files (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  rows bigint default 0,
  kind text not null default 'member'      -- member | voter
);

-- PRIVATE REGISTER ORIGINALS — idempotent upgrade for byte-exact workbook recovery.
alter table public.data_files add column if not exists original_file_url text;
alter table public.data_files add column if not exists original_file_name text;
alter table public.data_files add column if not exists original_file_size bigint;
alter table public.data_files add column if not exists original_sha256 text;

create table if not exists public.data_imports (
  id uuid primary key default gen_random_uuid(),
  kind text default 'member',
  mode text default 'append',
  files text default '',
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------------
-- 9. fuel_prices (admin එකෙන් හැමදාම update)
-- ---------------------------------------------------------------------------
create table if not exists public.fuel_prices (
  type text primary key,                   -- petrol92 | super_diesel | kerosene
  price numeric not null default 0,
  updated_at timestamptz default now()
);

-- ---------------------------------------------------------------------------
-- 10. system_settings (WhatsApp number / emails / years / counters)
-- ---------------------------------------------------------------------------
create table if not exists public.system_settings (
  key text primary key,
  value text not null default ''
);

-- ---------------------------------------------------------------------------
-- 11. RLS
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists sections text default '';
alter table public.profiles add column if not exists is_root_admin boolean not null default false;

alter table public.profiles enable row level security;
alter table public.business_units enable row level security;
alter table public.business_services enable row level security;
alter table public.business_contacts enable row level security;
alter table public.business_branches enable row level security;
alter table public.board_members enable row level security;
alter table public.news enable row level security;
alter table public.gallery_items enable row level security;
alter table public.gallery_comments enable row level security;
alter table public.messages enable row level security;
alter table public.membership_applications enable row level security;
alter table public.member_rows enable row level security;
alter table public.voter_rows enable row level security;
alter table public.data_files enable row level security;
alter table public.data_imports enable row level security;
alter table public.fuel_prices enable row level security;
alter table public.system_settings enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'superadmin')
  );
$$;

-- Superadmin දැයි බලන helper එක (original + අලුතින් එකතු වූ superadmin ලා දෙන්නම)
create or replace function public.is_superadmin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'superadmin'
  );
$$;

-- 🔐 Original (root) Super Admin — මුල සිටම සිටි superadmin.
-- අලුතින් එකතු වූ superadmin ලාටවත් වෙනත් admin කෙනෙක්ගේ password/role/sections
-- වෙනස් කරන්නවත් ගිණුම මකන්නවත් බෑ; ඒවා root ට විතරයි. Member ගිණුම් ඕන admin කෙනෙක්ට.
create or replace function public.root_admin_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id
  from public.profiles
  where role = 'superadmin'
  order by
    is_root_admin desc,
    (upper(coalesce(nic, '')) = 'SUPERADMIN') desc,
    (lower(coalesce(auth_email, '')) in ('superadmin@members.mpcs.lk', 'superadmin@mpcs.lk')) desc,
    joined_date asc nulls last,
    id asc
  limit 1;
$$;

create or replace function public.is_root_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and auth.uid() = public.root_admin_id();
$$;

-- Root ලකුණ දාන්න පුළුවන් එක ගිණුමකට විතරයි
create unique index if not exists profiles_one_root_admin_idx
  on public.profiles (is_root_admin) where is_root_admin;

-- Sensitive profile protection (password / role / status / sections / root flag)
create or replace function public.protect_role_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  actor_id uuid := auth.uid();
  rid uuid := public.root_admin_id();
begin
  if actor_id is null then
    return new; -- SQL Editor / service-role (server) — restore & admin reset API
  end if;

  if actor_id = old.id then
    if new.role is distinct from old.role
       or new.status is distinct from old.status
       or new.sections is distinct from old.sections
       or new.is_root_admin is distinct from old.is_root_admin then
      raise exception 'You cannot change your own role, status, sections or root-admin flag';
    end if;
    return new;
  end if;

  if not public.is_admin() then
    raise exception 'Only administrators can update other accounts';
  end if;

  if new.is_root_admin is distinct from old.is_root_admin and actor_id is distinct from rid then
    raise exception 'Only the original superadmin can change the root-admin flag';
  end if;

  if old.id = rid and (
       new.role is distinct from old.role
       or new.status is distinct from old.status
       or new.is_root_admin is distinct from old.is_root_admin
     ) then
    raise exception 'The original superadmin role is protected';
  end if;

  if old.role in ('admin', 'superadmin') and actor_id is distinct from rid and (
       new.password_display is distinct from old.password_display
       or new.role is distinct from old.role
       or new.status is distinct from old.status
       or new.sections is distinct from old.sections
       or new.is_root_admin is distinct from old.is_root_admin
     ) then
    raise exception 'Only the original superadmin can change another administrator password, role or sections';
  end if;

  if (new.role is distinct from old.role or new.status is distinct from old.status)
     and (old.role in ('admin', 'superadmin') or new.role in ('admin', 'superadmin'))
     and actor_id is distinct from rid then
    raise exception 'Only the original superadmin can grant or remove administrator roles';
  end if;

  return new;
end $$;

drop trigger if exists trg_protect_role on public.profiles;
create trigger trg_protect_role before update on public.profiles
  for each row execute function public.protect_role_change();

create or replace function public.protect_profile_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  actor_id uuid := auth.uid();
  rid uuid := public.root_admin_id();
begin
  if actor_id is null then
    return new; -- SQL Editor / service-role restore
  end if;
  if new.is_root_admin and actor_id is distinct from rid then
    raise exception 'Only the original superadmin can set the root-admin flag';
  end if;
  if actor_id = new.id then
    if new.role in ('admin', 'superadmin') and not public.is_admin() then
      raise exception 'You cannot create your own administrator account';
    end if;
    return new;
  end if;
  if not public.is_admin() then
    raise exception 'Only administrators can create other accounts';
  end if;
  return new;
end $$;

drop trigger if exists trg_protect_profile_insert on public.profiles;
create trigger trg_protect_profile_insert before insert on public.profiles
  for each row execute function public.protect_profile_insert();

-- profiles: own + admins
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select
  using (auth.uid() = id or public.is_admin());
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert
  with check (auth.uid() = id or public.is_admin());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update
  using (auth.uid() = id or public.is_admin());
-- Delete: member ගිණුම් ඕන admin කෙනෙක්ට; admin/superadmin ගිණුම් root ට විතරයි; root ගේ එක කාටවත් බෑ
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete
  using (
    public.is_admin()
    and id <> auth.uid()
    and id is distinct from public.root_admin_id()
    and (role = 'member' or auth.uid() = public.root_admin_id())
  );

-- ගිණුමක් profile + login (auth.users) දෙකම මකන RPC එක — root නීතිය මෙතැනත් බලයි
create or replace function public.delete_admin(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  actor_id uuid := auth.uid();
  rid uuid := public.root_admin_id();
  target_role user_role;
begin
  if actor_id is null then
    raise exception 'Not signed in';
  end if;
  if not public.is_admin() then
    raise exception 'Only administrators can delete accounts';
  end if;
  if uid = actor_id then
    raise exception 'You cannot delete your own account';
  end if;
  select role into target_role from public.profiles where id = uid;
  if target_role is null then
    raise exception 'Account not found';
  end if;
  if uid = rid then
    raise exception 'The original superadmin account cannot be deleted';
  end if;
  if target_role in ('admin', 'superadmin') and actor_id is distinct from rid then
    raise exception 'Only the original superadmin can delete an administrator account';
  end if;
  delete from public.profiles where id = uid;
  delete from auth.users where id = uid;
end $$;

revoke all on function public.delete_admin(uuid) from public;
grant execute on function public.delete_admin(uuid) to authenticated;

-- public read (active businesses etc.), admin write
do $$
declare t text;
begin
  foreach t in array array['business_units','business_services','business_contacts','business_branches',
                          'board_members','news','gallery_items','gallery_comments',
                          'member_rows','voter_rows','data_files','fuel_prices','system_settings'] loop
    execute format('drop policy if exists %I_pub_read on public.%I', t, t);
    execute format('create policy %I_pub_read on public.%I for select using (true)', t, t);
    execute format('drop policy if exists %I_admin_write on public.%I', t, t);
    execute format('create policy %I_admin_write on public.%I for all using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

-- messages: ඕන කෙනෙකුට යවන්න පුළුවන්; බලන්න/reply කරන්න admin පමණයි
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert with check (true);
drop policy if exists messages_admin on public.messages;
create policy messages_admin on public.messages for all using (public.is_admin()) with check (public.is_admin());

-- applications: ඕන කෙනෙකුට අයදුම් කරන්න පුළුවන්; admin approve/reject/edit.
-- Delete කරන්න පුළුවන් superadmin ලාට විතරයි — section access ලැබුණු සාමාන්‍ය admin ලාට බෑ.
drop policy if exists apps_insert on public.membership_applications;
create policy apps_insert on public.membership_applications for insert with check (true);
drop policy if exists apps_admin on public.membership_applications;
drop policy if exists apps_admin_read on public.membership_applications;
create policy apps_admin_read on public.membership_applications for select using (public.is_admin());
drop policy if exists apps_admin_update on public.membership_applications;
create policy apps_admin_update on public.membership_applications for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists apps_superadmin_delete on public.membership_applications;
create policy apps_superadmin_delete on public.membership_applications for delete using (public.is_superadmin());

-- data_imports: admin පමණයි
drop policy if exists imports_admin on public.data_imports;
create policy imports_admin on public.data_imports for all using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- 12. homepage live counters (optional refresh trigger placeholder)
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists trg_fuel_touch on public.fuel_prices;
create trigger trg_fuel_touch before update on public.fuel_prices
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 13. Image storage (hero backgrounds සහ site images upload කිරීමට)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('site-images', 'site-images', true)
on conflict (id) do nothing;

drop policy if exists "public read site-images" on storage.objects;
create policy "public read site-images" on storage.objects
  for select using (bucket_id = 'site-images');

drop policy if exists "admin upload site-images" on storage.objects;
create policy "admin upload site-images" on storage.objects
  for insert with check (bucket_id = 'site-images' and public.is_admin());

drop policy if exists "admin update site-images" on storage.objects;
create policy "admin update site-images" on storage.objects
  for update using (bucket_id = 'site-images' and public.is_admin());

drop policy if exists "admin delete site-images" on storage.objects;
create policy "admin delete site-images" on storage.objects
  for delete using (bucket_id = 'site-images' and public.is_admin());

-- Private workbook storage: no public or ordinary member access.
insert into storage.buckets(id,name,public) values ('register-originals','register-originals',false)
on conflict(id) do update set public=false;
drop policy if exists "admin read register-originals" on storage.objects;
create policy "admin read register-originals" on storage.objects for select to authenticated
using(bucket_id='register-originals' and public.is_admin());
drop policy if exists "admin insert register-originals" on storage.objects;
create policy "admin insert register-originals" on storage.objects for insert to authenticated
with check(bucket_id='register-originals' and public.is_admin());
drop policy if exists "admin update register-originals" on storage.objects;
create policy "admin update register-originals" on storage.objects for update to authenticated
using(bucket_id='register-originals' and public.is_admin())
with check(bucket_id='register-originals' and public.is_admin());
drop policy if exists "admin delete register-originals" on storage.objects;
create policy "admin delete register-originals" on storage.objects for delete to authenticated
using(bucket_id='register-originals' and public.is_admin());

-- ---------------------------------------------------------------------------
-- system settings
-- ---------------------------------------------------------------------------
insert into public.system_settings (key, value) values
  ('whatsapp_number', '94742352670'),
  ('years_of_service', '50'),
  ('contact_email_1', 'itk200712@gmail.com'),
  ('contact_email_2', ''),
  ('members_total', '52964'),
  ('voters_total', '2359'),
  ('members_files_count', '52'),
  ('voters_files_count', '1'),
  ('org_name_si', 'සී/ස පඬුවස්නුවර නව විවිධ සේවා සමූපකාර සමිතිය'),
  ('org_name_en', 'Panduwasnuwara New Multi Purpose Co-Operative Society LTD'),
  ('hero_images', '["/images/hero/hero-1.jpg","/images/hero/hero-2.jpg","/images/hero/hero-3.jpg","/images/hero/hero-4.jpg","/images/hero/hero-5.jpg"]')
on conflict (key) do update set value = excluded.value;

-- ---------------------------------------------------------------------------
-- fuel prices
-- ---------------------------------------------------------------------------
-- 🔒 idempotent seed — කලින් rows තියෙනවා නම් ආයේ insert කරන්නේ නෑ (duplicate / delete කරපු දේ ආපහු ඒම නවත්වයි)
do $$
begin
  if not exists (select 1 from public.fuel_prices) then
  insert into public.fuel_prices (type, price) values
    ('petrol92', 414),
    ('super_diesel', 528),
    ('kerosene', 285)
  on conflict (type) do update set price = excluded.price;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- business units (14)
-- ---------------------------------------------------------------------------
-- 🔒 idempotent seed — කලින් rows තියෙනවා නම් ආයේ insert කරන්නේ නෑ (duplicate / delete කරපු දේ ආපහු ඒම නවත්වයි)
do $$
begin
  if not exists (select 1 from public.business_units) then
  insert into public.business_units (slug, "order", name_en, name_si, category_en, category_si, tagline_en, tagline_si, desc_en, desc_si, logo, cover, is_new, active, special) values
  ('ristbury-tiara', 1, 'Ristbury Tiara Agency', 'රිස්බරි ටියාරා නියෝජිතායතනය', 'Commercial Distribution', 'වාණිජ බෙදාහැරීම්', 'Official Ristbury Tiara distribution', 'රිස්බරි ටියාරා නිල බෙදාහැරීම් සේවාව', 'Official agency for Ristbury and Tiara confectionery products — fresh stock supply for retail shops and special events.', 'රිස්බරි සහ ටියාරා රසකැවිලි නිෂ්පාදන සඳහා නිල නියෝජිතායතනය — සිල්ලර කඩ සහ විශේෂ අවස්ථා සඳහා නැවුම් තොග සැපයුමක් සපයයි.', '/images/sections/ristbury-tiara.png', null, true, true, 'default'),
  ('coop-city', 2, 'Co-op City Supermarket', 'කෝ-ඔප් සිටි සුපිරි වෙළඳසැල', 'Retail & Consumer', 'සිල්ලර හා පාරිභෝගික', '', '', '', '', '/images/sections/coop-city.png', null, false, true, 'default'),
  ('transport', 3, 'Transport & Distribution Division', 'ප්‍රවාහන හා බෙදාහැරීම් අංශය', 'Community Welfare', 'ප්‍රජා සුභසාධන', '', '', '', '', '/images/sections/transport.png', null, false, true, 'default'),
  ('fertilizer', 4, 'Agricultural Fertilizer Depot', 'කෘෂි පොහොර ගබඩාව', 'Business Division', 'ව්‍යාපාර අංශය', '', '', '', '', '/images/sections/fertilizer.png', null, true, false, 'default'),
  ('insurance', 5, 'Co-op Insurance Agency', 'සමූපකාර රක්ෂණ නියෝජිතායතනය', 'Business Division', 'ව්‍යාපාර අංශය', '', '', '', '', '/images/sections/insurance.png', null, true, true, 'default'),
  ('rural-bank', 6, 'Rural Bank', 'ග්‍රාමීය බැංකුව', 'Banking & Finance', 'බැංකු කටයුතු හා මූල්‍ය', 'Trusted savings & fast loans for our community', 'අපේ ප්‍රජාවට විශ්වාසනීය ඉතුරුම් සහ වේගවත් ණය', 'The Rural Bank is the heart of our society — safe, member-focused banking right in your village. Deposit with confidence and grow with us.', 'අපේ සමිතියේ හදවත වන්නේ ග්‍රාමීය බැංකුවයි — ඔබේ ගමේදීම ආරක්ෂිත, සාමාජික කේන්ද්‍රීය බැංකු සේවාවක්.', '/images/sections/rural-bank.png', null, false, true, 'rural-bank'),
  ('consumer', 7, 'Consumer Section', 'පාරිභෝගික අංශය', 'Retail & Consumer', 'සිල්ලර හා පාරිභෝගික', 'Quality goods at fair prices for members', 'සාමාජිකයින් සඳහා සාධාරණ මිල ගණන්වලට ගුණාත්මක භාණ්ඩ', 'From rice and dhal to soaps and stationery — the Consumer Section supplies quality essential goods at fair prices.', 'බත් සහ පරිප්පු සිට සබන් සහ ලිපි ද්‍රව්‍ය දක්වා — පාරිභෝගික අංශය සාධාරණ මිල ගණන්වලට ගුණාත්මක අත්‍යවශ්‍ය භාණ්ඩ සපයයි.', '/images/sections/consumer.png', null, false, true, 'consumer'),
  ('maliban-biscuits', 8, 'Maliban Biscuits Agency', 'මාලිබන් බිස්කට් නියෝජිතායතනය', 'Commercial Distribution', 'වාණිජ බෙදාහැරීම්', 'Authorized Maliban biscuits distribution', 'බලයලත් මාලිබන් බිස්කට් බෙදාහැරීම', 'Official agency for Maliban biscuits — supplying shops, retailers, and wholesalers at competitive agency rates.', 'මාලිබන් බිස්කට් සඳහා නිල නියෝජිතායතනය — කඩ, සිල්ලර වෙළෙන්දන් සහ තොග වෙළෙන්දන් තරඟකාරී නියෝජිත ගාස්තුවලට සපයයි.', '/images/sections/maliban-biscuits.png', null, false, true, 'default'),
  ('maliban-kiri', 9, 'Maliban Milk Agency', 'මාලිබන් කිරි නියෝජිතායතනය', 'Commercial Distribution', 'වාණිජ බෙදාහැරීම්', 'Trusted Maliban milk powder distribution', 'විශ්වාසනීය මාලිබන් කිරි පිටි බෙදාහැරීම', 'Official distributor for Maliban milk powder products — from daily milk powder to infant milk formulas.', 'මාලිබන් කිරි පිටි නිෂ්පාදන සඳහා නිල බෙදාහරින්නා — දෛනික කිරි පිටි සිට ළදරු කිරි මිශ්‍රණ දක්වා.', '/images/sections/maliban-kiri.png', null, false, true, 'default'),
  ('natures-secrets', 10, 'Nature''s Secrets Agency', 'නේචර්ස් සීක්‍රට්ස් නියෝජිතායතනය', 'Commercial Distribution', 'වාණිජ බෙදාහැරීම්', 'Herbal beauty products agency', 'ශාකසාර සුන්දරත්ව නිෂ්පාදන නියෝජිතායතනය', 'Official agency for Nature''s Secrets herbal beauty products — supplying Aloe Vera, White Sandalwood, and herbal care ranges.', 'නේචර්ස් සීක්‍රට්ස් ශාකසාර සුන්දරත්ව නිෂ්පාදන සඳහා නිල නියෝජිතායතනය.', '/images/sections/natures-secrets.png', null, false, true, 'default'),
  ('hemas', 11, 'Hemas Agency', 'හෙමාස් නියෝජිතායතනය', 'Commercial Distribution', 'වාණිජ බෙදාහැරීම්', 'Trusted Hemas brands distribution', 'විශ්වාසනීය හෙමාස් වෙළඳ නාම බෙදාහැරීම', 'Hemas products agency — supplying Baby Cheramy baby care, Kumarika hair care, personal care, and household items.', 'හෙමාස් නිෂ්පාදන නියෝජිතායතනය — බේබි චෙරමි ළදරු රැකවරණ, කුමාරිකා කෙස් රැකවරණ සහ නිවාස භාණ්ඩ සපයයි.', '/images/sections/hemas.png', null, false, true, 'default'),
  ('fuel-station', 12, 'Fuel Station', 'ඉන්ධන පිරවුම්හල', 'Energy & Fuel', 'බලශක්ති හා ඉන්ධන', 'Our newest venture — open daily from 6.00 AM', 'අපේ නවතම ව්‍යාපාරය — හැමදාම පෙ.ව 6.00 සිට විවෘතයි', 'Full service fuel filling station providing petrol and diesel; priority lines and fuel pass facilities for society members. Includes air, water, and convenience shop.', 'පෙට්‍රල් සහ ඩීසල් සපයන සම්පූර්ණ සේවා ඉන්ධන පිරවුම්හලක්.', '/images/sections/fuel-station.png', null, true, true, 'fuel-station'),
  ('funeral', 13, 'Funeral Services Section', 'අන්තිම කටයුතු සේවා අංශය', 'Community Welfare', 'ප්‍රජා සුභසාධන', 'Compassionate & affordable funeral care services', 'කරුණාවන්ත හා දැරිය හැකි අන්තිම කටයුතු රැකවරණ සේවා', 'Co-operative funeral care section providing financial assistance and compassionate funeral services for member families.', 'සමූපකාර අන්තිම කටයුතු රැකවරණ අංශයකි.', '/images/sections/funeral.png', null, false, true, 'default'),
  ('gold-loan-service', 14, 'Gold Loan Service', 'රත්‍රන් ණය සේවාව', 'Finance & Loan', 'මූල්‍ය හා ණය', 'Reliable gold loan service for members', 'සාමාජිකයින් සඳහා විශ්වාසනීය රත්‍රන් ණය සේවාව', 'Affordable and reliable gold loan service with transparent valuations and flexible repayment options.', 'විනිවිද පෙනෙන ඇගයීම් සහ නම්‍යශීලී ගෙවීම් විකල්ප සහිත දැරිය හැකි හා විශ්වාසනීය රත්‍රන් ණය සේවාවකි.', '/images/sections/gold-loan.png', null, false, true, 'default')
  on conflict (slug) do nothing;
  end if;
end $$;

-- business contacts
-- ✅ idempotent seed: demo rows දෙපාරක් insert නොවන ලෙස unique indexes
create unique index if not exists business_contacts_uniq on public.business_contacts (business_slug, role_en, name);
create unique index if not exists business_services_uniq on public.business_services (business_slug, "order");
create unique index if not exists business_branches_uniq on public.business_branches (business_slug, name);
create unique index if not exists board_members_email_uniq on public.board_members (lower(email)) where email <> '';

-- 🔒 idempotent seed — කලින් rows තියෙනවා නම් ආයේ insert කරන්නේ නෑ (duplicate / delete කරපු දේ ආපහු ඒම නවත්වයි)
do $$
begin
  if not exists (select 1 from public.business_contacts) then
  insert into public.business_contacts (business_slug, role_en, role_si, name, location, phone, note_en, note_si) values
  ('ristbury-tiara', 'Contact Manager', 'සම්බන්ධතා කළමනාකරු', 'ඩී. ඇම්. රණසිංහ (Manager)', 'ජයන්තිපුර මාවත, බණ්ඩාරගම පාර, හෙට්ටිපොල', '037 229 1018', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('coop-city', 'Contact Manager', 'සම්බන්ධතා කළමනාකරු', 'ආර්. ජී. ද සිල්වා (Manager)', 'කුරුණෑගල පාර, හෙට්ටිපොල', '037 229 1017', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('transport', 'Contact Manager', 'සම්බන්ධතා කළමනාකරු', 'එම්. ජී. සෙනවිරත්න (Manager)', 'සමූපකාර මාවත, පඬුවස්නුවර', '037 229 1018', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('fertilizer', 'Contact Manager', 'සම්බන්ධතා කළමනාකරු', 'ඇම්. ඩී. බණ්ඩාරසිංහ (Manager)', 'හෙට්ටිපොල', '037 229 1019', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('insurance', 'Contact Manager', 'සම්බන්ධතා කළමනාකරු', 'එම්. ජී. පෙරේරා (Manager)', 'සමූපකාර මාවත, පඬුවස්නුවර', '037 229 1021', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('rural-bank', 'Contact Manager', 'සම්බන්ධතා කළමනාකරු', 'ආර්. එම්. පෙරේරා (Manager)', 'සමූපකාර මාවත, හෙට්ටිපොල, පඬුවස්නුවර', '037 229 1012', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('consumer', 'Sales Development Manager', 'විකුණුම් සංවර්ධන කළමනාකරු', 'එච්. බී. රණසිංහ (Manager)', 'කුරුණෑගල පාර, හෙට්ටිපොල', '037 229 1013', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('consumer', 'Store Manager', 'ගබඩා කළමනාකරු', 'ජේ. අමිල ද සිල්වා (Manager)', 'කුරුණෑගල පාර, හෙට්ටිපොල', '070 526 8848', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('maliban-biscuits', 'Contact Manager', 'සම්බන්ධතා කළමනාකරු', 'ආර්. ජී. ප්‍රේමරත්න (Manager)', 'බුලත්කුඹුර මංසන්ධිය, හෙට්ටිපොල', '037 229 1014', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('maliban-kiri', 'Contact Manager', 'සම්බන්ධතා කළමනාකරු', 'එම්. ජී. ජයසිංහ (Manager)', 'බුලත්කුඹුර මංසන්ධිය, හෙට්ටිපොල', '037 229 1015', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('natures-secrets', 'Contact Manager', 'සම්බන්ධතා කළමනාකරු', 'ආර්. ජී. ප්‍රේමරත්න (Manager)', 'බුලත්කුඹුර මංසන්ධිය, හෙට්ටිපොල', '037 229 1016', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('hemas', 'Contact Manager', 'සම්බන්ධතා කළමනාකරු', 'ඩී. ජී. කුමාර (Manager)', 'බුලත්කුඹුර මංසන්ධිය, හෙට්ටිපොල', '037 229 1017', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('fuel-station', 'Contact Manager', 'සම්බන්ධතා කළමනාකරු', 'ඩී. ජී. කුමාර (Manager)', 'කුරුණෑගල පාර, හෙට්ටිපොල', '037 229 1019', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('funeral', 'Contact Manager', 'සම්බන්ධතා කළමනාකරු', 'ආර්. ජී. සිසිර කුමාර (Manager)', 'සමූපකාර මාවත, පඬුවස්නුවර', '037 229 1020', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු'),
  ('gold-loan-service', 'Contact Manager', 'සම්බන්ධතා කළමනාකරු', 'කළමනාකරු (Manager)', 'සමූපකාර මාවත, පඬුවස්නුවර', '037 229 1012', 'Department Operations', 'දෙපාර්තමේන්තු කටයුතු')
  on conflict (business_slug, role_en, name) do nothing;
  end if;
end $$;

-- consumer regional branch
-- 🔒 idempotent seed — කලින් rows තියෙනවා නම් ආයේ insert කරන්නේ නෑ (duplicate / delete කරපු දේ ආපහු ඒම නවත්වයි)
do $$
begin
  if not exists (select 1 from public.business_branches) then
  insert into public.business_branches (business_slug, name, manager, location, phone) values
  ('consumer', 'Mandapola', 'Wasantha Kumara', 'Mandapola', '037 229 2045')
  on conflict (business_slug, name) do nothing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- business services (50) — key units full detail, others default template
-- ---------------------------------------------------------------------------
-- 🔒 idempotent seed — කලින් rows තියෙනවා නම් ආයේ insert කරන්නේ නෑ (duplicate / delete කරපු දේ ආපහු ඒම නවත්වයි)
do $$
begin
  if not exists (select 1 from public.business_services) then
  insert into public.business_services (business_slug, "order", title_en, title_si, desc_en, desc_si, features_en, features_si, active) values
  ('ristbury-tiara', 1, 'Wholesale Supply', 'තොග සැපයුම', 'Premier service offered by Ristbury Tiara Agency.', 'රිස්බරි ටියාරා නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('ristbury-tiara', 2, 'Retail Distribution', 'සිල්ලර බෙදාහැරීම', 'Premier service offered by Ristbury Tiara Agency.', 'රිස්බරි ටියාරා නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('ristbury-tiara', 3, 'Bulk Event Orders', 'විශාල උත්සව ඇණවුම්', 'Premier service offered by Ristbury Tiara Agency.', 'රිස්බරි ටියාරා නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('ristbury-tiara', 4, 'Credit Facilities', 'ණය පහසුකම්', 'Premier service offered by Ristbury Tiara Agency.', 'රිස්බරි ටියාරා නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('ristbury-tiara', 5, 'Timely Delivery', 'නියමිත වේලාවට බෙදාහැරීම', 'Premier service offered by Ristbury Tiara Agency.', 'රිස්බරි ටියාරා නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('rural-bank', 1, 'Savings Accounts', 'ඉතුරුම් ගිණුම්', 'Flexible regular savings accounts with competitive interest rates and seamless withdrawals for daily needs.', 'තරඟකාරී පොලි අනුපාත සහ දෛනික අවශ්‍යතා සඳහා පහසු මුදල් ගැනීම් සහිත නම්‍යශීලී ඉතුරුම් ගිණුම්.', array['Instant account opening','High annual interest','Passbook facilities'], array['ක්ෂණික ගිණුම් විවෘත කිරීම','ඉහළ වාර්ෂික පොලිය','පාස්බුක් පහසුකම්'], true),
  ('rural-bank', 2, 'Fixed Deposits', 'ස්ථිර තැන්පතු (නියමිත තැන්පතු)', 'Guaranteed high-yield investment options with flexible tenure terms ranging from 3 months to 5 years.', 'මාස 3 සිට අවුරුදු 5 දක්වා නම්‍යශීලී කාල සීමා සහිත සහතික කළ ඉහළ ආදායම් ආයෝජන විකල්ප.', array['Higher interest for seniors','Monthly/maturity payout','100% security guarantee'], array['වැඩිහිටියන්ට ඉහළ පොලිය','මාසික/කල්පිරීම් ගෙවීම්','100% ආරක්ෂක සහතිකය'], true),
  ('rural-bank', 3, 'Daily Loan Schemes', 'දෛනික ණය යෝජනා', 'Accessible working capital loans for self-employed individuals, retail vendors, and small agricultural enterprises.', 'ස්වයං රැකියාකරුවන්, සිල්ලර වෙළෙන්දන් සහ කුඩා කෘෂි ව්‍යාපාර සඳහා ප්‍රවේශ විය හැකි ක්‍රියාකාරී ප්‍රාග්ධන ණය.', array['Fast approval within 24h','Minimal documentation','Flexible daily repayments'], array['පැය 24ක් ඇතුළත වේගවත් අනුමැතිය','අවම ලේඛන','නම්‍යශීලී දෛනික ගෙවීම්'], true),
  ('rural-bank', 4, 'Gold Pawning & Jewellery Loans', 'රන් උකස් සහ ආභරණ ණය', 'Confidential and highly secure gold pawning facilities with maximum valuation and lowest approved interest rates.', 'උපරිම ඇගයීම් සහ අඩුම අනුමත පොලි අනුපාත සහිත රහස්‍ය හා අතිශය ආරක්ෂිත රන් උකස් පහසුකම්.', array['Highest advance per sovereign','Vault security guarantee','Part payment options'], array['සොවරින් එකකට උපරිම අත්තිකාරම','තැන්පතු ආරක්ෂක සහතිකය','කොටස් ගෙවීම් විකල්ප'], true),
  ('rural-bank', 5, 'Children''s Savings Schemes', 'ළමා ඉතුරුම් යෝජනා', 'Dedicated savings plans to build a bright future for children with bonus interest and educational rewards.', 'බෝනස් පොලිය සහ අධ්‍යාපන ත්‍යාග සහිතව ළමයින් සඳහා දීප්තිමත් අනාගතයක් ගොඩනැගීමට කැපවූ ඉතුරුම් සැලසුම්.', array['Attractive annual gifts','Educational grant bonuses','Parental standing orders'], array['ආකර්ෂණීය වාර්ෂික තෑගි','අධ්‍යාපන අනුදැනුම් බෝනස්','දෙමාපිය ස්ථිර නියෝග'], true),
  ('rural-bank', 6, 'Loan Repayment Orders & Transfers', 'ණය ගෙවීම් නියෝග හා මාරු', 'Automated inter-branch transfers, standing orders, and institutional payroll deductions for smooth loan servicing.', 'සුමට ණය සේවාකරණය සඳහා ස්වයංක්‍රීය අතරමැදි ශාඛා මාරු, ස්ථිර නියෝග සහ ආයතනික වැටුප් කප්පාදු.', array['Network-wide inter-branch access','Zero hidden service fees','SMS payment updates'], array['ජාලය පුරා අතරමැදි ශාඛා ප්‍රවේශය','සැඟවුණු සේවා ගාස්තු නැත','SMS ගෙවීම් යාවත්කාලීන'], true),
  ('consumer', 1, 'Wholesale & Retail Sales', 'තොග හා සිල්ලර විකුණුම්', 'Premier service offered by Consumer Section.', 'පාරිභෝගික අංශය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('consumer', 2, 'Member Discount Schemes', 'සාමාජික වට්ටම් යෝජනා', 'Premier service offered by Consumer Section.', 'පාරිභෝගික අංශය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('consumer', 3, 'Festive Season Promotions', 'මංගල්‍ය කාල ප්‍රවර්ධන', 'Premier service offered by Consumer Section.', 'පාරිභෝගික අංශය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('consumer', 4, 'Bulk Orders for Events', 'උත්සව සඳහා තොග ඇණවුම්', 'Premier service offered by Consumer Section.', 'පාරිභෝගික අංශය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('consumer', 5, 'Home Delivery Service', 'නිවසට බෙදාහැරීම් සේවාව', 'Premier service offered by Consumer Section.', 'පාරිභෝගික අංශය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('consumer', 6, 'Fair-priced Essential Goods', 'සාධාරණ මිලෙන් අත්‍යවශ්‍ය භාණ්ඩ', 'Premier service offered by Consumer Section.', 'පාරිභෝගික අංශය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('fuel-station', 1, 'Petrol 92 / 95', 'පෙට්‍රල් 92 / 95', 'Premier service offered by Fuel Station.', 'ඉන්ධන පිරවුම්හල විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('fuel-station', 2, 'Auto Diesel & Super Diesel', 'ඔටෝ ඩීසල් සහ සුපර් ඩීසල්', 'Premier service offered by Fuel Station.', 'ඉන්ධන පිරවුම්හල විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('fuel-station', 3, 'Fuel Pass Scheme for Members', 'සාමාජිකයින් සඳහා ඉන්ධන පාස් යෝජනා', 'Premier service offered by Fuel Station.', 'ඉන්ධන පිරවුම්හල විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('fuel-station', 4, 'Priority Queue for Members', 'සාමාජිකයින් සඳහා ප්‍රමුඛතා පෝලිම', 'Premier service offered by Fuel Station.', 'ඉන්ධන පිරවුම්හල විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('fuel-station', 5, 'Air & Water Services', 'වාතය සහ ජල සේවා', 'Premier service offered by Fuel Station.', 'ඉන්ධන පිරවුම්හල විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('hemas', 1, 'Baby Care Products (Baby Cheramy)', 'ළදරු රැකවරණ නිෂ්පාදන (බේබි චෙරමි)', 'Premier service offered by Hemas Agency.', 'හෙමාස් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('hemas', 2, 'Personal Care', 'පුද්ගලික රැකවරණ', 'Premier service offered by Hemas Agency.', 'හෙමාස් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('hemas', 3, 'Hair Care (Kumarika)', 'කෙස් රැකවරණ (කුමාරිකා)', 'Premier service offered by Hemas Agency.', 'හෙමාස් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('hemas', 4, 'Household Items', 'නිවාස භාණ්ඩ', 'Premier service offered by Hemas Agency.', 'හෙමාස් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('hemas', 5, 'Wholesale Supply', 'තොග සැපයුම', 'Premier service offered by Hemas Agency.', 'හෙමාස් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('hemas', 6, 'Member Special Offers', 'සාමාජික විශේෂ දීමනා', 'Premier service offered by Hemas Agency.', 'හෙමාස් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('maliban-biscuits', 1, 'Wholesale Supply', 'තොග සැපයුම', 'Premier service offered by Maliban Biscuits Agency.', 'මාලිබන් බිස්කට් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('maliban-biscuits', 2, 'Retail Distribution', 'සිල්ලර බෙදාහැරීම', 'Premier service offered by Maliban Biscuits Agency.', 'මාලිබන් බිස්කට් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('maliban-biscuits', 3, 'Fresh Stock Delivery', 'නැවුම් තොග බෙදාහැරීම', 'Premier service offered by Maliban Biscuits Agency.', 'මාලිබන් බිස්කට් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('maliban-biscuits', 4, 'Bulk Event Orders', 'විශාල උත්සව ඇණවුම්', 'Premier service offered by Maliban Biscuits Agency.', 'මාලිබන් බිස්කට් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('maliban-biscuits', 5, 'Credit Facilities', 'ණය පහසුකම්', 'Premier service offered by Maliban Biscuits Agency.', 'මාලිබන් බිස්කට් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('maliban-biscuits', 6, 'Promotional Schemes', 'ප්‍රවර්ධන යෝජනා', 'Premier service offered by Maliban Biscuits Agency.', 'මාලිබන් බිස්කට් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('maliban-kiri', 1, 'Wholesale Supply', 'තොග සැපයුම', 'Premier service offered by Maliban Milk Agency.', 'මාලිබන් කිරි නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('maliban-kiri', 2, 'Retail Distribution', 'සිල්ලර බෙදාහැරීම', 'Premier service offered by Maliban Milk Agency.', 'මාලිබන් කිරි නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('maliban-kiri', 3, 'Infant Formula Supply', 'ළදරු කිරි මිශ්‍රණ සැපයුම', 'Premier service offered by Maliban Milk Agency.', 'මාලිබන් කිරි නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('maliban-kiri', 4, 'Bulk Event Orders', 'විශාල උත්සව ඇණවුම්', 'Premier service offered by Maliban Milk Agency.', 'මාලිබන් කිරි නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('maliban-kiri', 5, 'Credit Facilities', 'ණය පහසුකම්', 'Premier service offered by Maliban Milk Agency.', 'මාලිබන් කිරි නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('maliban-kiri', 6, 'Regular Delivery Schedules', 'නිතිපතා බෙදාහැරීම් කාලසටහන්', 'Premier service offered by Maliban Milk Agency.', 'මාලිබන් කිරි නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('natures-secrets', 1, 'Wholesale Supply', 'තොග සැපයුම', 'Premier service offered by Nature''s Secrets Agency.', 'නේචර්ස් සීක්‍රට්ස් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('natures-secrets', 2, 'Retail Distribution', 'සිල්ලර බෙදාහැරීම', 'Premier service offered by Nature''s Secrets Agency.', 'නේචර්ස් සීක්‍රට්ස් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('natures-secrets', 3, 'Aloe Vera Range', 'ඇලෝවෙරා පෙළ', 'Premier service offered by Nature''s Secrets Agency.', 'නේචර්ස් සීක්‍රට්ස් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('natures-secrets', 4, 'White Sandalwood Range', 'සුදු හඳුන් පෙළ', 'Premier service offered by Nature''s Secrets Agency.', 'නේචර්ස් සීක්‍රට්ස් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('natures-secrets', 5, 'Herbal Care Products', 'ශාකසාර රැකවරණ නිෂ්පාදන', 'Premier service offered by Nature''s Secrets Agency.', 'නේචර්ස් සීක්‍රට්ස් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('natures-secrets', 6, 'Member Special Offers', 'සාමාජික විශේෂ දීමනා', 'Premier service offered by Nature''s Secrets Agency.', 'නේචර්ස් සීක්‍රට්ස් නියෝජිතායතනය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('funeral', 1, 'Funeral Financial Assistance', 'අන්තිම කටයුතු මූල්‍ය සහාය', 'Premier service offered by Funeral Services Section.', 'අන්තිම කටයුතු සේවා අංශය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('funeral', 2, 'Coffin & Logistics Support', 'දේහ පෙට්ටි හා ලොජිස්ටික් සහාය', 'Premier service offered by Funeral Services Section.', 'අන්තිම කටයුතු සේවා අංශය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('funeral', 3, 'Member Family Guidance', 'සාමාජික පවුල් මඟපෙන්වීම', 'Premier service offered by Funeral Services Section.', 'අන්තිම කටයුතු සේවා අංශය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('funeral', 4, 'Compassionate Home Visits', 'කරුණාවන්ත නිවාස සංචාර', 'Premier service offered by Funeral Services Section.', 'අන්තිම කටයුතු සේවා අංශය විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('gold-loan-service', 1, 'Gold Valuation', 'රත්‍රන් ඇගයීම', 'Premier service offered by Gold Loan Service.', 'රත්‍රන් ණය සේවාව විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('gold-loan-service', 2, 'Instant Loan Approval', 'ක්ෂණික ණය අනුමැතිය', 'Premier service offered by Gold Loan Service.', 'රත්‍රන් ණය සේවාව විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('gold-loan-service', 3, 'Flexible Repayment Plans', 'නම්‍යශීලී ගෙවීම් සැලසුම්', 'Premier service offered by Gold Loan Service.', 'රත්‍රන් ණය සේවාව විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true),
  ('gold-loan-service', 4, 'Secure Jewellery Storage', 'ආරක්ෂිත ආභරණ ගබඩා කිරීම', 'Premier service offered by Gold Loan Service.', 'රත්‍රන් ණය සේවාව විසින් සපයනු ලබන ප්‍රමුඛ සේවාවකි.', array['Trusted quality','Member privileges','Certified standard'], array['විශ්වාසනීය ගුණාත්මකභාවය','සාමාජික වරප්‍රසාද','සහතික කළ ප්‍රමිතිය'], true)
  on conflict (business_slug, "order") do nothing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- board members (9)
-- ---------------------------------------------------------------------------
-- 🔒 idempotent seed — කලින් rows තියෙනවා නම් ආයේ insert කරන්නේ නෑ (duplicate / delete කරපු දේ ආපහු ඒම නවත්වයි)
do $$
begin
  if not exists (select 1 from public.board_members) then
  insert into public.board_members ("order", category, name_en, name_si, position_en, position_si, qualification, phone, email, address, photo) values
  (1, 'chairman', 'Emal Priyantha Herath', 'එමාල් ප්‍රියන්ත හේරත්', 'Chairman', 'සභාපති', 'B.Com. (Hons) — University of Kelaniya', '071 229 1011', 'member1@mpcs.lk', 'කුරුණෑගල පාර, හෙට්ටිපොල, ශ්‍රී ලංකා', null),
  (2, 'vice-chairman', 'Malith Priyankara Edirisinghe', 'මලිත් ප්‍රියංකාර එදිරිසිංහ', 'Vice Chairman', 'උප සභාපති', 'B.Sc. Business Administration — USJP', '072 229 1012', 'member2@mpcs.lk', 'කුරුණෑගල පාර, හෙට්ටිපොල, ශ්‍රී ලංකා', null),
  (3, 'director', 'Palitha Priyadarshana Perera', 'පලිත ප්‍රියදර්ශන පෙරේරා', 'Director', 'අධ්‍යක්ෂ', 'Dip. in Co-operative Management', '073 229 1013', 'member3@mpcs.lk', 'කුරුණෑගල පාර, හෙට්ටිපොල, ශ්‍රී ලංකා', null),
  (4, 'director', 'Lakmal Sanjeewa Premathilake', 'ලක්මාල් සංජීව ප්‍රේමතිලක', 'Director', 'අධ්‍යක්ෂ', 'B.A. (Hons) Economics — University of Peradeniya', '074 229 1014', 'member4@mpcs.lk', 'කුරුණෑගල පාර, හෙට්ටිපොල, ශ්‍රී ලංකා', null),
  (5, 'director', 'S.H.M. Bandarasekera', 'එස්.එච්.එම්. බණ්ඩාරසේකර', 'Director', 'අධ්‍යක්ෂ', 'MBA — PIM, USJP', '075 229 1015', 'member5@mpcs.lk', 'කුරුණෑගල පාර, හෙට්ටිපොල, ශ්‍රී ලංකා', null),
  (6, 'director', 'S. Ranjith Dharmasiri', 'එස්. රංජිත් ධර්මසිරි', 'Director', 'අධ්‍යක්ෂ', 'Higher Dip. in Accountancy (AAT)', '076 229 1016', 'member6@mpcs.lk', 'කුරුණෑගල පාර, හෙට්ටිපොල, ශ්‍රී ලංකා', null),
  (7, 'director', 'R.M. Chaminda Sandaruwan Rathnayake', 'ආර්.එම්. චමින්ද සන්දරුවන් රත්නායක', 'Director', 'අධ්‍යක්ෂ', 'B.Sc. Agriculture — Wayamba University', '077 229 1017', 'member7@mpcs.lk', 'කුරුණෑගල පාර, හෙට්ටිපොල, ශ්‍රී ලංකා', null),
  (8, 'officer', 'M.P.N.I. Gunathilake', 'එම්.පී.එන්.අයි. ගුණතිලක', 'Regional Co-op Officer', 'කලාපීය සමූපකාර නිලධාරී', 'Dip. in Public Administration', '078 229 1018', 'member8@mpcs.lk', 'කුරුණෑගල පාර, හෙට්ටිපොල, ශ්‍රී ලංකා', null),
  (9, 'officer', 'D.K.P.P.D. Dikwella', 'ඩී.කේ.පී.පී.ඩී. දික්වැල්ල', 'General Manager', 'සාමාන්‍ය කළමනාකරු', 'M.Sc. Management — University of Colombo', '079 229 1019', 'member9@mpcs.lk', 'කුරුණෑගල පාර, හෙට්ටිපොල, ශ්‍රී ලංකා', null)
  on conflict (lower(email)) where email <> '' do nothing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- news (3)
-- ---------------------------------------------------------------------------
-- 📰 news — demo/seed news ඉවත් කළා (site එකේ පරණ news ආයේ එන්නේ නෑ).
--    Admin → News එකෙන් අලුත් news එකතු කරන්න.

-- ---------------------------------------------------------------------------
-- gallery
-- ---------------------------------------------------------------------------
-- 🔒 idempotent seed — කලින් rows තියෙනවා නම් ආයේ insert කරන්නේ නෑ (duplicate / delete කරපු දේ ආපහු ඒම නවත්වයි)
do $$
begin
  if not exists (select 1 from public.gallery_items) then
  insert into public.gallery_items (id, title, description, aspect, image, likes) values
  ('gal-pirith', 'An all-night Pirith chanting ceremony', 'සමිතියේ වාර්ෂික සර්ව රාත්‍රී පිරිත් පිංකම — සාමාජිකයින් සහ පවුල් එක්ව සහභාගී වූ අවස්ථාව.', '4:3', '/images/gallery/pirith.jpg', 1),
  ('gal-agm', '48th Annual General Meeting', '48 වන වාර්ෂික මහා සභා රැස්වීම — MPCS ප්‍රධාන ශ්‍රවණාගාරය, හෙට්ටිපොල.', '16:9', '/images/gallery/agm.jpg', 3),
  ('gal-hq', 'Main Headquarters', 'සී/ස පඬුවස්නුවර නව විවිධ සේවා සමූපකාර සමිතියේ ප්‍රධාන කාර්යාලය, හෙට්ටිපොල.', '3:2', '/images/gallery/headquarters.jpg', 2)
  on conflict (id) do nothing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- data files (member Excel groups + voter file)
-- ---------------------------------------------------------------------------
-- 🔒 idempotent seed — කලින් rows තියෙනවා නම් ආයේ insert කරන්නේ නෑ (duplicate / delete කරපු දේ ආපහු ඒම නවත්වයි)
do $$
begin
  if not exists (select 1 from public.data_files) then
  insert into public.data_files (file_name, rows, kind) values
  ('Hettipola.xlsx', 3600, 'member'),
  ('Panduwasnuwara.xlsx', 2363, 'member'),
  ('Diyulwawa.xlsx', 2166, 'member'),
  ('Barampola.xlsx', 2073, 'member'),
  ('Kanogama.xlsx', 2001, 'member'),
  ('Madulla.xlsx', 1989, 'member'),
  ('Panduwasnuwara.xls', 2359, 'voter')
  on conflict do nothing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- sample member / voter rows (screenshots වලින් — real data Admin → Data එකෙන් upload කරන්න)
-- ---------------------------------------------------------------------------
-- 🔒 idempotent seed — කලින් rows තියෙනවා නම් ආයේ insert කරන්නේ නෑ (duplicate / delete කරපු දේ ආපහු ඒම නවත්වයි)
do $$
begin
  if not exists (select 1 from public.member_rows) then
  insert into public.member_rows (member_no, nic, full_name, address, postal_address, gender, file_name) values
  ('41/01','0000000000','මුදිත ලියනආරච්චි','බෝගමුවාගොඩ','බෝගමුවාගොඩ','කාන්තා','Panduwasnuwara.xlsx'),
  ('41/02','0000000000','නි. සේ. සිසිර','හෙට්ටිපොල','හෙට්ටිපොල','පිරිමි','Panduwasnuwara.xlsx'),
  ('41/03','0000000000','ඩී. එම්. ඩී. සිල්වා බණ්ඩාර','ගිරිඋල්ල','ගිරිඋල්ල','පිරිමි','Panduwasnuwara.xlsx'),
  ('41/04','430500139v','චන්ද්‍රසේන ගුණසේන','පල්ලේනුවර','පල්ලේනුවර','පිරිමි','Hettipola.xlsx'),
  ('41/209','0000000000','කේ. එම්. පෙරේරා','පන්නිල්ගොඩ','පන්නිල්ගොඩ','කාන්තා','Hettipola.xlsx'),
  ('41/210','0000000000','මුදිත ලියනආරච්චි','අඹන්කුඹුර','අඹන්කුඹුර','කාන්තා','Hettipola.xlsx'),
  ('41/211','312490072v','චන්ද්‍රසේන ජයසිංහ මුදියන්සේලා ගුණසිංහ','ගිරිඋල්ල','ගිරිඋල්ල','පිරිමි','Diyulwawa.xlsx'),
  ('41/212','0000000000','නි. කේ. පී. රණසිංහ දිසානායක','බෝගමුවාගොඩ','බෝගමුවාගොඩ','පිරිමි','Diyulwawa.xlsx'),
  ('41/213','600164589v','චන්ද්‍රසේන ජයසිංහ මුදියන්සේලා ජයසූරිය','හෙට්ටිපොල','හෙට්ටිපොල','පිරිමි','Barampola.xlsx'),
  ('41/214','0000000000','නි. කේ. පී. ආර්. මුණසිංහ','පල්ලේනුවර','පල්ලේනුවර','පිරිමි','Barampola.xlsx'),
  ('41/215','0000000000','ජෝතිපාල ලියනආරච්චි','පන්නිල්ගොඩ','පන්නිල්ගොඩ','කාන්තා','Kanogama.xlsx'),
  ('41/216','0000000000','ඩී. කේ. පී. ආර්. ජයසිංහ','අඹන්කුඹුර','අඹන්කුඹුර','පිරිමි','Kanogama.xlsx');
  end if;
end $$;

-- 🔒 idempotent seed — කලින් rows තියෙනවා නම් ආයේ insert කරන්නේ නෑ (duplicate / delete කරපු දේ ආපහු ඒම නවත්වයි)
do $$
begin
  if not exists (select 1 from public.voter_rows) then
  insert into public.voter_rows (voter_no, nic, full_name, address, postal_address, gender, file_name) values
  ('01/01','0000000000','ඩබ්.බී. රණසිංහ','ගිරිඋල්ල','ගිරිඋල්ල','පිරිමි','Panduwasnuwara.xls'),
  ('01/03','0000000000','කේ. එම්. අබ්දුල්','පල්ලේනුවර','පල්ලේනුවර','පිරිමි','Panduwasnuwara.xls'),
  ('01/05','0000000000','අනු. අබේරත්න','පන්නිල්ගොඩ','පන්නිල්ගොඩ','කාන්තා','Panduwasnuwara.xls'),
  ('01/06','0000000000','ලී. පී. ප්‍රේමසිරි','අඹන්කුඹුර','අඹන්කුඹුර','පිරිමි','Panduwasnuwara.xls'),
  ('01/07','0000000000','ආර්. පී. සේනා','මැදබුලත්වැව','මැදබුලත්වැව','පිරිමි','Panduwasnuwara.xls'),
  ('01/08','0000000000','ඇම්. ඇම්. සිසිර කුමාර ලියනආරච්චි','කුඹුක්කුඹුර, වීරබුලත්වැව','වීරබුලත්වැව','පිරිමි','Panduwasnuwara.xls'),
  ('01/09','0000000000','ඇම්. ඇම්. ඇම්. ජයන්ති බණ්ඩාර.','වීරබුලත්වැව','වීරබුලත්වැව','කාන්තා','Panduwasnuwara.xls'),
  ('01/10','0000000000','ඇම්. ඇම්. උපුල් කුමාරි','වීරබුලත්වැව','වීරබුලත්වැව','කාන්තා','Panduwasnuwara.xls'),
  ('01/11','0000000000','ඇම්. ඇම්. ඇම්. ඇම්. ඇම්. බණ්ඩාර','වීරබුලත්වැව','වීරබුලත්වැව','පිරිමි','Panduwasnuwara.xls'),
  ('01/12','0000000000','ඇම්. ඇම්. තිලක්','වීරබුලත්වැව','වීරබුලත්වැව','පිරිමි','Panduwasnuwara.xls'),
  ('01/13','0000000000','ඇම්. ඇම්. චන්ද්‍රා බණ්ඩාර','ගිරිඋල්ල','ගිරිඋල්ල','කාන්තා','Panduwasnuwara.xls'),
  ('01/14','0000000000','ජී. ඇම්. උපුල් කුමාර','ගිරිඋල්ල','ගිරිඋල්ල','පිරිමි','Panduwasnuwara.xls');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Superadmin account (NIC: SUPERADMIN / password: Admin@123)
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change,
  email_change_token_current, email_change_token_new,
  phone, phone_change, phone_change_token, reauthentication_token,
  is_super_admin, is_anonymous,
  raw_app_meta_data, raw_user_meta_data
)
select
  '00000000-0000-0000-0000-000000000000',
  gen_random_uuid(),
  'authenticated',
  'authenticated',
  'superadmin@members.mpcs.lk',
  extensions.crypt('Admin@123', extensions.gen_salt('bf')),
  now(), now(), now(),
  '', '', '',
  '', '',
  '', '', '', '',
  false, false,
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Super Administrator","nic":"SUPERADMIN"}'
where not exists (select 1 from auth.users where email = 'superadmin@members.mpcs.lk');

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
  format('{"sub":"%s","email":"%s"}', u.id, u.email)::jsonb,
  now(), now(), now()
from auth.users u
where u.email = 'superadmin@members.mpcs.lk'
  and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email');

insert into public.profiles (id, full_name, nic, phone, auth_email, password_display, role, status, joined_date, is_root_admin)
select u.id, 'Super Administrator', 'SUPERADMIN', '0372291012', 'superadmin@members.mpcs.lk',
  encode('Admin@123'::bytea, 'base64'), 'superadmin', 'active', '2026-10-05', true
from auth.users u
where u.email = 'superadmin@members.mpcs.lk'
  and not exists (select 1 from public.profiles p where p.nic = 'SUPERADMIN');

-- පරණ DB වලට: root ලකුණ කාටවත් නැත්නම් මුල්ම superadmin ට දානවා (එක් වතාවයි)
with chosen as (
  select id
  from public.profiles
  where role = 'superadmin'
  order by
    (upper(coalesce(nic, '')) = 'SUPERADMIN') desc,
    (lower(coalesce(auth_email, '')) in ('superadmin@members.mpcs.lk', 'superadmin@mpcs.lk')) desc,
    joined_date asc nulls last,
    id asc
  limit 1
)
update public.profiles p
set is_root_admin = true
from chosen
where p.id = chosen.id
  and not exists (select 1 from public.profiles where is_root_admin);

-- ============================================================================
-- F28 — සමිතියේ ගිනුම් (Profit & Loss) — selected members ට පමනක්
-- ============================================================================
create table if not exists public.f28_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique,
  nic text default '',
  full_name text default '',
  status text not null default 'active',
  created_at timestamptz default now()
);
create table if not exists public.f28_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text default '',
  file_url text default '',
  created_at timestamptz default now()
);
alter table public.f28_members enable row level security;
alter table public.f28_items enable row level security;
drop policy if exists "f28_members_all" on public.f28_members;
create policy "f28_members_all" on public.f28_members for all to authenticated using (true) with check (true);
drop policy if exists "f28_items_all" on public.f28_items;
create policy "f28_items_all" on public.f28_items for all to authenticated using (true) with check (true);

-- ===========================================================================
-- 12b. Download With Special — තෝරාගත් users ලට පමණක් (F28 වගේම)
--      · user කෙනෙකුට තමන්ගේ row එක විතරයි කියවන්න පුළුවන්
--      · add / enable / disable / delete කරන්නේ admin ලට විතරයි
-- ===========================================================================
create table if not exists public.special_download_access (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique,
  nic text default '',
  full_name text default '',
  status text not null default 'active',
  created_at timestamptz default now()
);
alter table public.special_download_access enable row level security;
-- තමන්ගේ row එක (sign in වූ user) කියවන්න පමණයි
drop policy if exists "special_dl_read_own" on public.special_download_access;
create policy "special_dl_read_own" on public.special_download_access
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
-- ලිවීම admin ලට පමණයි
drop policy if exists "special_dl_admin_write" on public.special_download_access;
create policy "special_dl_admin_write" on public.special_download_access
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create index if not exists special_dl_user_idx on public.special_download_access (user_id);

-- ===========================================================================
-- 13. Backup & Restore (superadmin only) — secrets + images + download/upload history
-- ===========================================================================
create table if not exists public.backup_secrets (
  key text primary key,
  value text not null default ''
);
create table if not exists public.site_images_backup (
  path text primary key,
  data_base64 text default '',
  content_type text default ''
);
-- Backup download/import කළේ කවුද, කවදාද, වෙලාව කීයද කියා site එකේම රැඳෙන ඉතිහාසය
create table if not exists public.backup_history (
  id uuid primary key default gen_random_uuid(),
  action text not null default 'download', -- download | safety_download | import | scheduled
  actor_id uuid,
  actor_name text default '',
  actor_email text default '',
  actor_role text default '',
  file_name text default '',
  file_size bigint,
  encrypted boolean not null default false,
  tables_count int,
  rows_count bigint,
  status text not null default 'success',
  detail text default '',
  created_at timestamptz default now()
);
alter table public.backup_secrets enable row level security;
alter table public.site_images_backup enable row level security;
alter table public.backup_history enable row level security;
drop policy if exists backup_secrets_super on public.backup_secrets;
create policy backup_secrets_super on public.backup_secrets for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'superadmin'))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'superadmin'));
drop policy if exists site_images_backup_super on public.site_images_backup;
create policy site_images_backup_super on public.site_images_backup for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'superadmin'))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'superadmin'));
drop policy if exists backup_history_super on public.backup_history;
create policy backup_history_super on public.backup_history for all
  using (public.is_superadmin())
  with check (public.is_superadmin());
insert into public.backup_secrets (key, value) values
  ('backup_download_password','MPCS@Backup#2026'),
  ('backup_import_password','MPCS@Restore#2026'),
  ('backup_encryption_password','MPCS@Encrypt#2026'),
  ('gemini_api_key','')
on conflict (key) do nothing;

-- ===========================================================================
-- 14. Fuel Station live stock (F28 members ලට පමණි) + call number setting
-- ===========================================================================
create table if not exists public.fuel_stock (
  id uuid primary key default gen_random_uuid(),
  fuel_type text not null default 'petrol92',
  amount numeric not null default 0,
  note text default '',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.fuel_stock enable row level security;
drop policy if exists fuel_stock_select on public.fuel_stock;
create policy fuel_stock_select on public.fuel_stock for select
  using (public.is_admin() or exists (select 1 from public.f28_members where user_id = auth.uid() and status = 'active'));
drop policy if exists fuel_stock_write on public.fuel_stock;
create policy fuel_stock_write on public.fuel_stock for all using (public.is_admin()) with check (public.is_admin());
insert into public.system_settings (key, value) values ('fuel_contact_phone', '') on conflict (key) do nothing;

-- ===========================================================================
-- 15. Admin Activities — See Log (සියලුම admin ක්‍රියා සටහන්)
-- ===========================================================================
create table if not exists public.admin_activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor text default '',
  actor_role text default '',
  action text not null,
  detail text default '',
  created_at timestamptz default now()
);
alter table public.admin_activity_logs enable row level security;
-- public.is_superadmin() helper එක ඉහළ RLS අංශයේ අර්ථ දක්වා ඇත

drop policy if exists activity_admin_read on public.admin_activity_logs;
create policy activity_admin_read on public.admin_activity_logs for select using (public.is_admin());
drop policy if exists activity_insert on public.admin_activity_logs;
create policy activity_insert on public.admin_activity_logs for insert with check (public.is_admin());
drop policy if exists activity_admin_write on public.admin_activity_logs;
drop policy if exists activity_admin_update on public.admin_activity_logs;
create policy activity_admin_update on public.admin_activity_logs for update using (public.is_admin()) with check (public.is_admin());
-- Log මකන්න පුළුවන් superadmin ලාට විතරයි — සාමාන්‍ය admin ලාට බෑ
drop policy if exists activity_superadmin_delete on public.admin_activity_logs;
create policy activity_superadmin_delete on public.admin_activity_logs for delete using (public.is_superadmin());

-- ===========================================================================
-- 16. Application photo upload (public apply form) — anon storage insert
-- ===========================================================================
drop policy if exists "site_images_anon_upload" on storage.objects;
create policy "site_images_anon_upload" on storage.objects for insert
  with check (bucket_id = 'site-images');


-- ---------------------------------------------------------------------------
-- 17. GALLERY SOCIAL — photo Views + comment Replies + comment/reply Likes
--     • Comment/Reply ලියන්න: signed-in members ලට (කලින් විදිහටම)
--     • Like (photo/comment/reply) + View count: හැමෝටම (වරකට ±1 විතරයි)
--     • කැමති ගාණක් Likes/Views එකතු කරන්න (boost): SUPERADMIN ලට විතරයි
--       — ඒක RPC functions දෙකෙන් DB එක ඇතුළෙදිම is_superadmin() බලලා කරනවා
-- ⚠ දැනට තියෙන live project එකක නම් මේ §17 block එක SQL Editor එකේ run කරන්න
-- ---------------------------------------------------------------------------
alter table public.gallery_items add column if not exists views int not null default 0;
alter table public.gallery_comments
  add column if not exists parent_id uuid references public.gallery_comments (id) on delete cascade;
alter table public.gallery_comments add column if not exists likes int not null default 0;
update public.gallery_items set likes = coalesce(likes, 0), views = coalesce(views, 0);
update public.gallery_comments set likes = coalesce(likes, 0);
alter table public.gallery_items alter column likes set not null;
alter table public.gallery_items alter column views set not null;
alter table public.gallery_comments alter column likes set not null;
create index if not exists gallery_comments_parent_idx on public.gallery_comments (parent_id);
create index if not exists gallery_comments_item_created_idx on public.gallery_comments (item_id, created_at);

-- Comment/Reply ලියන්න signed-in අයට විතරයි (author නම profile එකෙන් එන නිසා)
drop policy if exists "gallery_comments_member_insert" on public.gallery_comments;
create policy "gallery_comments_member_insert" on public.gallery_comments for insert
  with check (auth.role() = 'authenticated');

-- කලින් තිබුණු "authenticated කෙනෙකුට gallery_items ඕන column එකක් update කරන්න"
-- පුළුවන් broad policy එක අයින් කරනවා — likes/views දැන් යන්නේ ආරක්ෂිත RPC එකෙන්
drop policy if exists "gallery_items_member_like" on public.gallery_items;

-- Reply එකක් වෙන photo එකක comment එකට යාම වලක්වයි; reply එකකට reply දැම්මොත්
-- එම thread එකේම top-level comment එකට අමුණයි (එක මට්ටමේ threads විතරයි)
create or replace function public.gallery_comment_parent_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  p record;
begin
  if new.parent_id is null then
    return new;
  end if;
  select item_id, parent_id into p from public.gallery_comments where id = new.parent_id;
  if not found then
    raise exception 'parent comment not found';
  end if;
  if p.item_id is distinct from new.item_id then
    raise exception 'reply must belong to the same gallery item';
  end if;
  if p.parent_id is not null then
    new.parent_id := p.parent_id;
  end if;
  return new;
end;
$$;
drop trigger if exists gallery_comment_parent_guard_trg on public.gallery_comments;
create trigger gallery_comment_parent_guard_trg
  before insert or update of parent_id, item_id on public.gallery_comments
  for each row execute function public.gallery_comment_parent_guard();

-- 📸 Photo likes/views වෙනස් කරන එකම ආරක්ෂිත දොරටුව:
-- සාමාන්‍ය අය: like ±1, view +1 විතරයි · Superadmin: ±100000 දක්වා (custom boost)
create or replace function public.gallery_bump_photo(
  p_item_id text,
  p_likes_delta int default 0,
  p_views_delta int default 0
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_likes int;
  v_views int;
begin
  p_likes_delta := coalesce(p_likes_delta, 0);
  p_views_delta := coalesce(p_views_delta, 0);
  if public.is_superadmin() then
    if p_likes_delta < -100000 or p_likes_delta > 100000
       or p_views_delta < -100000 or p_views_delta > 100000 then
      raise exception 'boost amount out of range';
    end if;
  else
    if p_likes_delta not in (-1, 0, 1) or p_views_delta not in (0, 1) then
      raise exception 'only superadmins can add custom like/view amounts';
    end if;
  end if;

  update public.gallery_items
     set likes = greatest(0, likes + p_likes_delta),
         views = greatest(0, views + p_views_delta)
   where id = p_item_id
  returning likes, views into v_likes, v_views;
  if not found then
    raise exception 'gallery item not found';
  end if;
  return jsonb_build_object('likes', v_likes, 'views', v_views);
end;
$$;
revoke all on function public.gallery_bump_photo(text, int, int) from public;
grant execute on function public.gallery_bump_photo(text, int, int) to anon, authenticated;

-- 💬 Comment/Reply likes: සාමාන්‍ය අය ±1 විතරයි · Superadmin කැමති ගාණක්
create or replace function public.gallery_bump_comment_likes(
  p_comment_id uuid,
  p_delta int
) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_likes int;
begin
  p_delta := coalesce(p_delta, 0);
  if public.is_superadmin() then
    if p_delta < -100000 or p_delta > 100000 then
      raise exception 'boost amount out of range';
    end if;
  else
    if p_delta not in (-1, 0, 1) then
      raise exception 'only superadmins can add custom like amounts';
    end if;
  end if;

  update public.gallery_comments
     set likes = greatest(0, likes + p_delta)
   where id = p_comment_id
  returning likes into v_likes;
  if not found then
    raise exception 'comment not found';
  end if;
  return v_likes;
end;
$$;
revoke all on function public.gallery_bump_comment_likes(uuid, int) from public;
grant execute on function public.gallery_bump_comment_likes(uuid, int) to anon, authenticated;


-- ---------------------------------------------------------------------------
-- §18. PROFILE AVATAR (user profile picture — header ball එකේ පේනවා)
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists avatar_url text not null default '';


-- ============================================================================
-- (⑲) STORAGE HARDENING — anon upload block
-- Supabase Dashboard → SQL Editor → මේ සම්පූර්ණ block එක Run කරන්න
-- ============================================================================
-- ප්‍රශ්නය: site-images bucket එකට anon key (public JS bundle එකේ තියෙන) එකෙන්
--          upload කරන්න පුළුවන් වුණා. (delete/update block වෙලා තිබුණා ✔)
-- විසඳුම: කියවීම public, ලිවීම login වූ admin ට විතරයි.
-- ============================================================================

-- 1) site-images bucket එකට අදාළ පරණ policies සියල්ල ඉවත් කිරීම
do $$
declare p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename  = 'objects'
      and (coalesce(qual, '') like '%site-images%'
        or coalesce(with_check, '') like '%site-images%')
  loop
    execute format('drop policy if exists %I on storage.objects', p.policyname);
  end loop;
end $$;

-- 2) පින්තුර කියවීම — සියල්ලන්ට (public website එකට ඕන)
drop policy if exists "site_images_public_read" on storage.objects;
create policy "site_images_public_read"
  on storage.objects for select
  using (bucket_id = 'site-images');

-- 3) Upload — login වූ පරිශීලකයාට විතරයි (anon key එකෙන් බැහැ)
drop policy if exists "site_images_auth_insert" on storage.objects;
create policy "site_images_auth_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'site-images');

-- 4) Update (replace)
drop policy if exists "site_images_auth_update" on storage.objects;
create policy "site_images_auth_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'site-images')
  with check (bucket_id = 'site-images');

-- 5) Delete — login වූ පරිශීලකයාට විතරයි
drop policy if exists "site_images_auth_delete" on storage.objects;
create policy "site_images_auth_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'site-images');

-- ============================================================================
-- පරීක්ෂාව (Run කරලා බලන්න):
--   select policyname, cmd, roles::text
--   from pg_policies
--   where schemaname='storage' and tablename='objects'
--     and (coalesce(qual,'') like '%site-images%' or coalesce(with_check,'') like '%site-images%');
-- ============================================================================

-- ---------------------------------------------------------------------------
-- §20. LIVE CHAT (⑳) — usage log + chat contact email setting
-- ---------------------------------------------------------------------------
create table if not exists public.live_chat_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null default 'open',   -- open | search | member_no | managers | office | mphone | contact | message
  query text default '',
  matched int default 0,
  session_id text default '',
  created_at timestamptz default now()
);
create index if not exists live_chat_events_created_idx on public.live_chat_events (created_at desc);

alter table public.live_chat_events enable row level security;

-- visitor ලාට log කරන්න විතරයි (insert)
drop policy if exists live_chat_events_insert on public.live_chat_events;
create policy live_chat_events_insert on public.live_chat_events for insert with check (true);

-- කියවන්න admin ට විතරයි
drop policy if exists live_chat_events_admin_read on public.live_chat_events;
create policy live_chat_events_admin_read on public.live_chat_events for select using (public.is_admin());

-- Live Chat contact requests යන email ලිපිනය (හිස් = contact_email_1)
insert into public.system_settings (key, value) values ('live_chat_email', '') on conflict (key) do nothing;

-- ✅ ㉕ Central email routing — Admin → Emails (කාරනාව අනුව ලිපින 1–4)
--    membership · inquiry · livechat · message · business   (හිස් නම් පරණ contact_email_1 / live_chat_email fallback)
insert into public.system_settings (key, value) values
('mail_route_membership_1', ''),
('mail_route_membership_2', ''),
('mail_route_inquiry_1', ''),
('mail_route_inquiry_2', ''),
('mail_route_livechat_1', ''),
('mail_route_livechat_2', ''),
('mail_route_message_1', ''),
('mail_route_message_2', ''),
('mail_route_business_1', ''),
('mail_route_business_2', '')
on conflict (key) do nothing;

-- ✅ Chat bot identity (Baymax) — admin → Live Chat → Chat bot card එකෙන් වෙනස් කරන්න
-- ✨ Gemini AI: enable/model එක මෙහි (public), API key එක උඩ backup_secrets (superadmin-only) එකේ
insert into public.system_settings (key, value) values
('chat_bot_name', 'Baymax'),
('chat_bot_avatar', ''),
('chat_ai_enabled', '0'),
('chat_ai_model', 'gemini-3.8-flash')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- §21. LIVE CHAT 2-WAY — visitor klaw  admin real conversation
-- ---------------------------------------------------------------------------
create table if not exists public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  session_key text unique not null,
  visitor_name text default '',
  visitor_phone text default '',
  status text not null default 'open',            -- open | joined | closed
  agent_id uuid,
  agent_name text default '',
  last_message text default '',
  last_at timestamptz default now(),
  unread_admin int not null default 0,
  unread_visitor int not null default 0,
  page text default '',
  created_at timestamptz default now()
);
create index if not exists chat_sessions_last_idx on public.chat_sessions (last_at desc, created_at desc);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_key text not null,
  sender text not null default 'visitor',          -- visitor | agent | system
  sender_name text default '',
  body text not null default '',
  seen boolean not null default false,
  created_at timestamptz default now()
);
create index if not exists chat_messages_session_idx on public.chat_messages (session_key, created_at);

alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;

-- admin ta siyalla (read / update / delete)
drop policy if exists chat_sessions_admin on public.chat_sessions;
create policy chat_sessions_admin on public.chat_sessions for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists chat_messages_admin on public.chat_messages;
create policy chat_messages_admin on public.chat_messages for all using (public.is_admin()) with check (public.is_admin());

-- visitors: table access nodirectly - only via the functions below
-- (session_key is an unguessable UUID)

create or replace function public.chat_start(p_session text)
returns void language sql security definer set search_path = public as $$
  insert into public.chat_sessions (session_key) values (p_session)
  on conflict (session_key) do nothing;
$$;
grant execute on function public.chat_start(text) to anon, authenticated;

create or replace function public.chat_send(p_session text, p_body text, p_name text default '')
returns void language sql security definer set search_path = public as $$
  insert into public.chat_messages (session_key, sender, sender_name, body)
  values (p_session, 'visitor', coalesce(nullif(p_name, ''), 'Visitor'), left(p_body, 4000));

  update public.chat_sessions
     set visitor_name = coalesce(nullif(p_name, ''), visitor_name),
         last_message = left(p_body, 160),
         last_at     = now(),
         unread_admin = unread_admin + 1,
         status = case when status = 'closed' then 'open' else status end
   where session_key = p_session;
$$;
grant execute on function public.chat_send(text, text, text) to anon, authenticated;

create or replace function public.chat_sync(p_session text, p_after timestamptz default '1970-01-01')
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'status', coalesce((select status from public.chat_sessions where session_key = p_session), 'open'),
    'agent',  coalesce((select agent_name from public.chat_sessions where session_key = p_session), ''),
    'messages', coalesce((
      select jsonb_agg(to_jsonb(m) order by m.created_at)
      from (
        select id, sender, sender_name, body, created_at
          from public.chat_messages
         where session_key = p_session and created_at > p_after
         order by created_at
         limit 200
      ) m
    ), '[]'::jsonb)
  );
$$;
grant execute on function public.chat_sync(text, timestamptz) to anon, authenticated;

-- PostgREST schema cache reload (new tables/functions එකපාරටම හඳුනාගන්න)
-- ---------------------------------------------------------------------------
-- 📊 register_counts() — site එකේ පෙන්වන "ඇත්ත" ගණන
--    · තීරු 6ම (අංකය · NIC · නම · ලිපිනය · තැපැල් ලිපිනය · ස්ත්‍රී/පුරුෂ) පිරුණු පේළි පමණයි
--    · එකම පුද්ගලයා දෙපාරක් තිබුණත් එක වරක් විතරයි (DISTINCT)
--    · site එකේ හැම තැනකම (home / members / voters / admin) මේකෙන් ගණන් ගනී
-- ---------------------------------------------------------------------------
create or replace function public.register_counts()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with m as (
    select distinct
      btrim(member_no)              as no_,
      btrim(nic)                    as nic_,
      lower(btrim(full_name))       as name_,
      btrim(address)                as addr_,
      btrim(postal_address)         as post_,
      lower(btrim(gender))          as gen_
    from public.member_rows
    where nullif(btrim(member_no), '')      is not null
      and nullif(btrim(nic), '')            is not null
      and nullif(btrim(full_name), '')      is not null
      and nullif(btrim(address), '')        is not null
      and nullif(btrim(postal_address), '') is not null
      and nullif(btrim(gender), '')         is not null
  ), v as (
    select distinct
      btrim(voter_no)               as no_,
      btrim(nic)                    as nic_,
      lower(btrim(full_name))       as name_,
      btrim(address)                as addr_,
      btrim(postal_address)         as post_,
      lower(btrim(gender))          as gen_
    from public.voter_rows
    where nullif(btrim(voter_no), '')       is not null
      and nullif(btrim(nic), '')            is not null
      and nullif(btrim(full_name), '')      is not null
      and nullif(btrim(address), '')        is not null
      and nullif(btrim(postal_address), '') is not null
      and nullif(btrim(gender), '')         is not null
  )
  select jsonb_build_object(
    'members', (select count(*) from m),
    'voters',  (select count(*) from v),
    'member_rows_raw', (select count(*) from public.member_rows),
    'voter_rows_raw',  (select count(*) from public.voter_rows)
  );
$$;

grant execute on function public.register_counts() to anon, authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- §22. LIVE CHAT — typing indicators (visitor <-> admin)
-- ---------------------------------------------------------------------------
alter table public.chat_sessions add column if not exists visitor_typing_at timestamptz;
alter table public.chat_sessions add column if not exists agent_typing_at timestamptz;

create or replace function public.chat_typing(p_session text)
returns void language sql security definer set search_path = public as $$
  update public.chat_sessions set visitor_typing_at = now() where session_key = p_session;
$$;
grant execute on function public.chat_typing(text) to anon, authenticated;

-- chat_sync v2 — typing + status + agent
create or replace function public.chat_sync(p_session text, p_after timestamptz default '1970-01-01')
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'status', coalesce((select status from public.chat_sessions where session_key = p_session), 'open'),
    'agent',  coalesce((select agent_name from public.chat_sessions where session_key = p_session), ''),
    'typing', coalesce((select (agent_typing_at is not null and agent_typing_at > now() - interval '5 seconds')
                          from public.chat_sessions where session_key = p_session), false),
    'messages', coalesce((
      select jsonb_agg(to_jsonb(m) order by m.created_at)
      from (
        select id, sender, sender_name, body, created_at
          from public.chat_messages
         where session_key = p_session and created_at > p_after
         order by created_at
         limit 200
      ) m
    ), '[]'::jsonb)
  );
$$;
grant execute on function public.chat_sync(text, timestamptz) to anon, authenticated;

notify pgrst, 'reload schema';
-- chat_close — visitor chat එක අවසන් කරනවා (history admin ට ඉතුරු වේ)
create or replace function public.chat_close(p_session text, p_note text default 'Chat ended')
returns void language sql security definer set search_path = public as $$
  update public.chat_sessions
     set status = 'closed', last_at = now(), unread_visitor = 0
   where session_key = p_session;

  insert into public.chat_messages (session_key, sender, sender_name, body)
  values (p_session, 'system', 'Visitor', left(coalesce(p_note, 'Chat ended'), 200));
$$;
grant execute on function public.chat_close(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- §26. LIVE CHAT v2 — callback request → session · identify · delete chat
-- ---------------------------------------------------------------------------
-- New officer requests use Sri Lanka time at the database boundary. Existing joined conversations continue.
create or replace function public.live_officer_service_open(p_at timestamptz default now()) returns boolean
language sql stable set search_path='' as $$
 select extract(isodow from p_at at time zone 'Asia/Colombo') between 1 and 6
 and (p_at at time zone 'Asia/Colombo')::time >= time '08:30'
 and (p_at at time zone 'Asia/Colombo')::time < case when extract(isodow from p_at at time zone 'Asia/Colombo')=6 then time '13:30' else time '17:30' end;
$$;
revoke all on function public.live_officer_service_open(timestamptz) from public;
grant execute on function public.live_officer_service_open(timestamptz) to anon,authenticated,service_role;
create or replace function public.chat_identify(
  p_session text, p_name text default '', p_phone text default '', p_note text default ''
)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.live_officer_service_open(clock_timestamp()) then raise exception 'live_chat_closed' using errcode='42501';end if;
  insert into public.chat_sessions (session_key, visitor_name, visitor_phone, last_message, last_at)
  values (p_session, coalesce(p_name, ''), coalesce(p_phone, ''), left(coalesce(p_note, ''), 160), now())
  on conflict (session_key) do update
     set visitor_name  = coalesce(nullif(excluded.visitor_name, ''), chat_sessions.visitor_name),
         visitor_phone = coalesce(nullif(excluded.visitor_phone, ''), chat_sessions.visitor_phone),
         last_message  = coalesce(nullif(excluded.last_message, ''), chat_sessions.last_message),
         last_at       = now(),
         unread_admin  = chat_sessions.unread_admin + 1,
         status        = case when chat_sessions.status = 'closed' then 'open' else chat_sessions.status end;

  if coalesce(p_note, '') <> '' then
    insert into public.chat_messages (session_key, sender, sender_name, body)
    values (p_session, 'system', coalesce(nullif(p_name, ''), 'Visitor'), left(p_note, 500));
  end if;
end $$;
grant execute on function public.chat_identify(text, text, text, text) to anon, authenticated;

create or replace function public.chat_delete(p_session text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;
  delete from public.chat_messages where session_key = p_session;
  delete from public.chat_sessions where session_key = p_session;
end $$;
grant execute on function public.chat_delete(text) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- §23. NOTIFICATION EMAILS (⑳) — applications/inquiries යන email ලැයිස්තුව
-- ---------------------------------------------------------------------------
create table if not exists public.notify_emails (
  id uuid primary key default gen_random_uuid(),
  label text not null default '',
  email text not null,
  active boolean not null default true,
  verification text not null default 'pending',   -- pending | activated | failed
  verified_at timestamptz,
  created_at timestamptz default now()
);
create unique index if not exists notify_emails_email_uidx on public.notify_emails (lower(email));

alter table public.notify_emails enable row level security;

-- browser (anon) ට කියවන්න පුළුවන් — form submit වෙද්දී ලැයිස්තුව ඕන නිසා
drop policy if exists notify_emails_read on public.notify_emails;
create policy notify_emails_read on public.notify_emails for select using (true);

-- ලියන්න admin ට විතරයි
drop policy if exists notify_emails_admin on public.notify_emails;
create policy notify_emails_admin on public.notify_emails for all using (public.is_admin()) with check (public.is_admin());

notify pgrst, 'reload schema';

-- SMTP-only mail migration: retire obsolete provider preferences/access keys.
-- SMTP credentials, mail-route recipients and all unrelated backup secrets are preserved.
delete from public.backup_secrets
where key like 'silentforms%' or key = 'mail_provider';


-- GAZETTE LIBRARY MIGRATION START
-- Gazette library: ONE idempotent update for an existing site. Run as DB owner.
-- No existing member/voter/news/gallery records are modified.
begin;
create or replace function public.can_manage_gazettes()
returns boolean language sql stable security definer set search_path='' as $permission$
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='active' and
 (p.role='superadmin' or (p.role='admin' and (coalesce(btrim(p.sections),'')='' or 'gazettes'=any(string_to_array(replace(p.sections,' ',''),','))))));
$permission$;
revoke all on function public.can_manage_gazettes() from public;
grant execute on function public.can_manage_gazettes() to anon,authenticated,service_role;
-- Browser backup import is superadmin-only; ordinary management still uses the validated server API.
create or replace function public.can_restore_gazettes()
returns boolean language sql stable security definer set search_path='' as $restore_permission$
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='active' and p.role='superadmin');
$restore_permission$;
revoke all on function public.can_restore_gazettes() from public;
grant execute on function public.can_restore_gazettes() to authenticated,service_role;
create table if not exists public.gazettes (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 180),
  description text not null default '' check (char_length(description) <= 2000),
  issue_date date not null default current_date,
  language text not null default 'si' check (language in ('si','ta','en','multi')),
  storage_path text not null unique,
  file_url text not null,
  file_name text not null,
  file_size bigint not null check (file_size > 0 and file_size <= 26214400),
  published boolean not null default false,
  views bigint not null default 0 check (views >= 0),
  downloads bigint not null default 0 check (downloads >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.gazette_events (
  id text primary key,
  gazette_id uuid not null references public.gazettes(id) on delete cascade,
  kind text not null check (kind in ('view','download')),
  day date not null,
  created_at timestamptz not null default now()
);
create index if not exists gazettes_published_date_idx on public.gazettes(published,issue_date desc,created_at desc);
create index if not exists gazette_events_day_idx on public.gazette_events(day,gazette_id);
alter table public.gazettes enable row level security;
alter table public.gazette_events enable row level security;
revoke all on public.gazettes, public.gazette_events from anon, authenticated;
grant select on public.gazettes to anon, authenticated;
grant select on public.gazette_events to authenticated;
grant insert,update,delete on public.gazettes,public.gazette_events to authenticated;
grant all on public.gazettes, public.gazette_events to service_role;
drop policy if exists gazettes_read on public.gazettes;
create policy gazettes_read on public.gazettes for select using (published or public.can_manage_gazettes());
drop policy if exists gazette_events_admin_read on public.gazette_events;
create policy gazette_events_admin_read on public.gazette_events for select to authenticated using (public.can_manage_gazettes());

drop policy if exists gazettes_super_restore on public.gazettes;
create policy gazettes_super_restore on public.gazettes for all to authenticated
using (public.can_restore_gazettes()) with check (public.can_restore_gazettes());
drop policy if exists gazette_events_super_restore on public.gazette_events;
create policy gazette_events_super_restore on public.gazette_events for all to authenticated
using (public.can_restore_gazettes()) with check (public.can_restore_gazettes());

-- Private originals: anonymous users must use the published-only, same-origin PDF route.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('gazettes','gazettes',false,26214400,array['application/pdf'])
on conflict (id) do update set public=false,file_size_limit=26214400,allowed_mime_types=array['application/pdf'];
drop policy if exists gazettes_storage_read on storage.objects;
create policy gazettes_storage_read on storage.objects for select to authenticated
using (bucket_id='gazettes' and public.can_manage_gazettes());
drop policy if exists gazettes_storage_insert on storage.objects;
create policy gazettes_storage_insert on storage.objects for insert to authenticated
with check (bucket_id='gazettes' and public.can_manage_gazettes() and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$');
-- SDK upsert during restore needs UPDATE as well as INSERT/SELECT for an existing PDF.
-- Ordinary admins still cannot overwrite an existing stored original directly.
drop policy if exists gazettes_storage_super_restore_update on storage.objects;
create policy gazettes_storage_super_restore_update on storage.objects for update to authenticated
using (bucket_id='gazettes' and public.can_restore_gazettes())
with check (bucket_id='gazettes' and public.can_restore_gazettes() and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$');
-- Admins may clean up their own failed/unreferenced uploads, not active PDFs.
drop policy if exists gazettes_storage_orphan_delete on storage.objects;
create policy gazettes_storage_orphan_delete on storage.objects for delete to authenticated
using (bucket_id='gazettes' and public.can_manage_gazettes() and owner_id=auth.uid()::text
 and not exists (select 1 from public.gazettes g where g.storage_path=name));

-- Atomic dedupe per browser session / document / action / UTC day.
-- Only the trusted server invokes this: no IP, email or raw browser identifier is stored.
create or replace function public.record_gazette_usage(p_gazette_id uuid,p_kind text,p_visitor_hash text)
returns boolean language plpgsql security definer set search_path='' as $usage$
declare d date := (clock_timestamp() at time zone 'UTC')::date; n integer;
begin
 if p_kind is null or p_visitor_hash is null or p_kind not in ('view','download') or p_visitor_hash !~ '^[a-f0-9]{64}$' then raise exception 'invalid_usage_event'; end if;
 if not exists(select 1 from public.gazettes where id=p_gazette_id and published) then return false; end if;
 insert into public.gazette_events(id,gazette_id,kind,day)
 values(p_gazette_id::text||':'||p_kind||':'||d::text||':'||p_visitor_hash,p_gazette_id,p_kind,d)
 on conflict(id) do nothing;
 get diagnostics n = row_count;
 if n=1 then
  update public.gazettes set views=views+case when p_kind='view' then 1 else 0 end,
    downloads=downloads+case when p_kind='download' then 1 else 0 end where id=p_gazette_id;
 end if;
 return n=1;
end;
$usage$;
revoke all on function public.record_gazette_usage(uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_gazette_usage(uuid,text,text) to service_role;

create or replace function public.gazette_usage_summary()
returns jsonb language plpgsql stable security definer set search_path='' as $summary$
begin
 if not (coalesce(auth.role()='service_role',false) or public.can_manage_gazettes()) then raise exception 'admin_required' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(t order by t.day) from (
  select day,count(*) filter(where kind='view') as views,count(*) filter(where kind='download') as downloads
  from public.gazette_events where day >= ((now() at time zone 'UTC')::date-29)
  group by day
 ) t),'[]'::jsonb);
end;
$summary$;
revoke all on function public.gazette_usage_summary() from public,anon;
grant execute on function public.gazette_usage_summary() to authenticated,service_role;
insert into public.system_settings(key,value) values ('gazette_schema_version','2')
on conflict(key) do update set value=excluded.value;
-- Gazette access v3: owner-run; preserves existing publications/accounts.
alter table public.gazettes add column if not exists download_enabled boolean not null default true;
alter table public.profiles add column if not exists notification_email text;
create table if not exists public.gazette_access_requests (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  request_id uuid not null unique default gen_random_uuid(),
  email text not null check (char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  status text not null default 'pending' check (status in ('pending','approved','revoked')),
  requested_at timestamptz not null default now(),
  available_at timestamptz not null default (now()+interval '60 seconds'),
  approved_at timestamptz,
  revoked_at timestamptz,
  check (available_at >= requested_at + interval '60 seconds')
);
create table if not exists public.gazette_access_mail (
  id text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid not null,
  event text not null check (event in ('requested','approved')),
  audience text not null check (audience in ('user','admin')),
  email text not null,
  recipients text[] not null default '{}',
  accepted text[] not null default '{}',
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  cancelled_at timestamptz,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  lease_id uuid,
  lease_until timestamptz,
  last_error text not null default ''
);
create index if not exists gazette_access_due_idx on public.gazette_access_requests(status,available_at);
create index if not exists gazette_mail_due_idx on public.gazette_access_mail(next_attempt_at) where sent_at is null;
alter table public.gazette_access_requests enable row level security;
alter table public.gazette_access_mail enable row level security;
revoke all on public.gazette_access_requests,public.gazette_access_mail from anon,authenticated;
grant select,insert,update,delete on public.gazette_access_requests,public.gazette_access_mail to authenticated;
grant all on public.gazette_access_requests,public.gazette_access_mail to service_role;
drop policy if exists gazette_requests_self on public.gazette_access_requests;
create policy gazette_requests_self on public.gazette_access_requests for select to authenticated using (user_id=auth.uid() or public.can_manage_gazettes());
drop policy if exists gazette_requests_restore on public.gazette_access_requests;
create policy gazette_requests_restore on public.gazette_access_requests for all to authenticated using (public.can_restore_gazettes()) with check(public.can_restore_gazettes());
drop policy if exists gazette_mail_restore on public.gazette_access_mail;
create policy gazette_mail_restore on public.gazette_access_mail for all to authenticated using(public.can_restore_gazettes()) with check(public.can_restore_gazettes());
insert into public.system_settings(key,value) values('gazette_access_required','1') on conflict(key) do nothing;

create or replace function public.gazette_gate_enabled() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select value<>'0' from public.system_settings where key='gazette_access_required'),true);
$$;
create or replace function public.has_gazette_access() returns boolean language sql stable security definer set search_path='' as $$
 select not public.gazette_gate_enabled() or public.can_manage_gazettes() or exists(
 select 1 from public.gazette_access_requests r join public.profiles p on p.id=r.user_id
 where r.user_id=auth.uid() and p.status='active' and (r.status='approved' or (r.status='pending' and r.available_at<=now())));
$$;
revoke all on function public.gazette_gate_enabled(),public.has_gazette_access() from public;
grant execute on function public.gazette_gate_enabled(),public.has_gazette_access() to anon,authenticated,service_role;
drop policy if exists gazettes_read on public.gazettes;
create policy gazettes_read on public.gazettes for select using ((published and public.has_gazette_access()) or public.can_manage_gazettes());

-- Only RPC flows enqueue mail. Importing request/outbox rows NEVER enqueues mail.
create or replace function public.enqueue_gazette_mail(r public.gazette_access_requests,e text) returns void language sql security definer set search_path='' as $$
 insert into public.gazette_access_mail(id,user_id,request_id,event,audience,email)
 select r.request_id::text||':'||e||':'||audience,r.user_id,r.request_id,e,audience,r.email
 from (values('user'),('admin')) a(audience) on conflict(id) do nothing;
$$;
revoke all on function public.enqueue_gazette_mail(public.gazette_access_requests,text) from public,anon,authenticated;
create or replace function public.approve_due_gazette_requests(p_user uuid default null) returns integer language plpgsql security definer set search_path='' as $$
declare r public.gazette_access_requests; n integer:=0;
begin
 for r in update public.gazette_access_requests set status='approved',approved_at=now()
 where status='pending' and available_at<=now() and (p_user is null or user_id=p_user) and exists(select 1 from public.profiles p where p.id=user_id and p.status='active') returning * loop
  perform public.enqueue_gazette_mail(r,'approved');n:=n+1;
 end loop;return n;
end;
$$;
revoke all on function public.approve_due_gazette_requests(uuid) from public,anon,authenticated;
grant execute on function public.approve_due_gazette_requests(uuid) to service_role;
create or replace function public.gazette_access_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();r public.gazette_access_requests;active boolean:=false;mail text;n integer:=0;
begin
 if u is not null then
  select status='active',notification_email into active,mail from public.profiles where id=u;
  if coalesce(active,false) then n:=public.approve_due_gazette_requests(u);if n>0 then begin perform public.dispatch_gazette_access_worker();exception when others then null;end;end if;end if;
  select * into r from public.gazette_access_requests where user_id=u;
 end if;
 return jsonb_build_object('required',public.gazette_gate_enabled(),'authenticated',u is not null,'active',coalesce(active,false),
 'allowed',public.has_gazette_access(),'status',coalesce(r.status,'none'),'available_at',r.available_at,'approved_at',r.approved_at,
 'email',coalesce(r.email,mail,''),'server_now',clock_timestamp());
end;
$$;
revoke all on function public.gazette_access_state() from public;
grant execute on function public.gazette_access_state() to anon,authenticated,service_role;
create or replace function public.request_gazette_access(p_email text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();r public.gazette_access_requests;addr text:=lower(btrim(p_email));n integer;
begin
 if u is null or not exists(select 1 from public.profiles where id=u and status='active') then raise exception 'Active sign-in required' using errcode='42501';end if;
 if not public.gazette_gate_enabled() then return public.gazette_access_state();end if;
 if addr is null or char_length(addr)>254 or addr !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or addr ~ '@members[.]mpcs[.]lk$' then raise exception 'Enter a real notification email';end if;
 insert into public.gazette_access_requests(user_id,email) values(u,addr) on conflict(user_id) do nothing;get diagnostics n=row_count;
 select * into r from public.gazette_access_requests where user_id=u for update;
 if r.status='revoked' then raise exception 'Access revoked. Contact the administrator.' using errcode='42501';end if;
 -- First/duplicate requests use the same immutable request ID and deadline.
 perform public.enqueue_gazette_mail(r,'requested');
 if n=1 then begin perform public.dispatch_gazette_access_worker();exception when others then null;end;end if;
 return public.gazette_access_state();
end;
$$;
revoke all on function public.request_gazette_access(text) from public,anon;
grant execute on function public.request_gazette_access(text) to authenticated;

-- Atomic administrator revoke/restore; restores always start a new 60-second request.
create or replace function public.manage_gazette_access(p_user uuid,p_restore boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare r public.gazette_access_requests;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'server_required' using errcode='42501';end if;
 select * into r from public.gazette_access_requests where user_id=p_user for update;
 if not found then return false;end if;
 update public.gazette_access_mail set cancelled_at=now(),lease_id=null,lease_until=null where user_id=p_user and sent_at is null;
 if p_restore then
  update public.gazette_access_requests set status='pending',request_id=gen_random_uuid(),requested_at=now(),available_at=now()+interval '60 seconds',approved_at=null,revoked_at=null where user_id=p_user returning * into r;
  perform public.enqueue_gazette_mail(r,'requested');
  begin perform public.dispatch_gazette_access_worker();exception when others then null;end;
 else
  update public.gazette_access_requests set status='revoked',revoked_at=now() where user_id=p_user;
 end if;return true;
end;
$$;
revoke all on function public.manage_gazette_access(uuid,boolean) from public,anon,authenticated;
grant execute on function public.manage_gazette_access(uuid,boolean) to service_role;

create or replace function public.claim_gazette_access_mail(p_limit integer default 8,p_user uuid default null) returns setof public.gazette_access_mail language plpgsql security definer set search_path='' as $$
begin
 perform public.approve_due_gazette_requests(p_user);
 return query with candidates as (
 select id from public.gazette_access_mail where sent_at is null and cancelled_at is null and next_attempt_at<=now() and (lease_until is null or lease_until<now())
 and (p_user is null or user_id=p_user) and exists(select 1 from public.gazette_access_requests r where r.user_id=gazette_access_mail.user_id and r.request_id=gazette_access_mail.request_id and r.status<>'revoked') order by created_at,id for update skip locked limit least(greatest(p_limit,1),20)
 ) update public.gazette_access_mail m set lease_id=gen_random_uuid(),lease_until=now()+interval '6 minutes',attempts=attempts+1
 from candidates c where m.id=c.id returning m.*;
end;
$$;
create or replace function public.finish_gazette_access_mail(p_id text,p_lease uuid,p_sent boolean,p_error text default '') returns boolean language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 update public.gazette_access_mail set sent_at=case when p_sent then now() else null end,
 last_error=case when p_sent then '' else left(p_error,300) end,next_attempt_at=now()+interval '1 minute',lease_id=null,lease_until=null
 where id=p_id and lease_id=p_lease and sent_at is null;get diagnostics n=row_count;return n=1;
end;
$$;
revoke all on function public.claim_gazette_access_mail(integer,uuid),public.finish_gazette_access_mail(text,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.claim_gazette_access_mail(integer,uuid),public.finish_gazette_access_mail(text,uuid,boolean,text) to service_role;
create or replace function public.gazette_access_ready() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from information_schema.columns where table_schema='public' and table_name='gazettes' and column_name='download_enabled')
 and to_regclass('public.gazette_access_requests') is not null and to_regclass('public.gazette_access_mail') is not null;
$$;
revoke all on function public.gazette_access_ready() from public;
grant execute on function public.gazette_access_ready() to anon,authenticated,service_role;
-- Durable worker: own minute timer, independent of browser/backup intervals.
create or replace function public.dispatch_gazette_access_worker() returns bigint language plpgsql security definer set search_path='' as $$
declare secret text; request_id bigint;
begin
 perform public.approve_due_gazette_requests(null);
 if not exists(select 1 from public.gazette_access_mail where sent_at is null and cancelled_at is null and next_attempt_at<=now() and (lease_until is null or lease_until<now())) then return null;end if;
 select btrim(value) into secret from public.backup_secrets where key='backup_cron_secret';
 if coalesce(secret,'')='' then return null;end if;
 select net.http_post(url:='https://website-blond-eta-94.vercel.app/api/gazettes/access/worker',
 headers:=jsonb_build_object('Content-Type','application/json','x-backup-secret',secret),body:='{}'::jsonb,timeout_milliseconds:=55000) into request_id;
 return request_id;
end;
$$;
revoke all on function public.dispatch_gazette_access_worker() from public,anon,authenticated,service_role;
do $schedule$
begin
 if exists(select 1 from pg_available_extensions where name='pg_cron') then execute 'create extension if not exists pg_cron';end if;
 if exists(select 1 from pg_available_extensions where name='pg_net') then execute 'create extension if not exists pg_net';end if;
 if exists(select 1 from pg_extension where extname='pg_cron') then
  perform cron.schedule('mpcs-gazette-access-worker','* * * * *','select public.dispatch_gazette_access_worker();');
 end if;
end;
$schedule$;
create or replace function public.gazette_access_worker_status() returns jsonb language plpgsql security definer set search_path='' as $$
declare active boolean:=false;
begin
 if to_regclass('cron.job') is not null then execute 'select exists(select 1 from cron.job where jobname=''mpcs-gazette-access-worker'' and active and schedule=''* * * * *'')' into active;end if;
 return jsonb_build_object('installed',active,'httpInstalled',exists(select 1 from pg_extension where extname='pg_net'),
 'secretConfigured',exists(select 1 from public.backup_secrets where key='backup_cron_secret' and length(btrim(value))>=32),
 'pendingMail',(select count(*) from public.gazette_access_mail where sent_at is null and cancelled_at is null));
end;
$$;
revoke all on function public.gazette_access_worker_status() from public,anon,authenticated;
grant execute on function public.gazette_access_worker_status() to service_role;
insert into public.system_settings(key,value) values('gazette_schema_version','3') on conflict(key) do update set value=excluded.value;

notify pgrst,'reload schema';
commit;

-- GAZETTE LIBRARY MIGRATION END

-- MEMBER REGISTRATION AREAS MIGRATION START
alter table public.profiles add column if not exists notification_email text;
-- Owner-run, idempotent update. Existing accounts remain unchanged (area NULL).
begin;
alter table public.profiles add column if not exists area text;
create or replace function public.valid_registration_area(value text)
returns boolean language sql immutable set search_path='' as $areas$
 select coalesce(value = any(array[
  'පඬුවස්නුවර',
  'හෙට්ටිපොල',
  'කුරු/කඩවලගෙදර',
  'බණ්ඩාරකොස්වත්ත',
  'මිදියාල',
  'දිවුල්වැව',
  'මදුල්ල',
  'ටැකෑව',
  'මඩඉන',
  'අකුරණ',
  'මගුලාගම මැදගම',
  'මණ්ඩාපොල',
  'රඹෑව',
  'මොරගනෙ',
  'කනෝගම',
  'තිස්සව',
  'දුනුපොත',
  'මාවීහේන',
  'හිත්තරපොල',
  'දෙමටව',
  'කිරිමැටියාව',
  'හංවැල්ල',
  'විජය උදාගම',
  'ගල්ලැහැපිටිය',
  'අඩුක්කනෙ',
  'කන්දෙ මැදගම',
  'රත්මල්ල',
  'මූණමල්දෙනිය',
  'මඩිගෙ මිදියාල',
  'මොරගොල්ල',
  'මගුලාගම',
  'ගොමුගොමුව',
  'ඇපළදෙණිය',
  'කුලි/කඩවලගෙදර',
  'නින්දවෙල',
  'මල්වානෙගෙදර',
  'කඹුරාපොල',
  'බෝධිමුල්ල',
  'බරම්පොල',
  'දහනැක්ගෙදර',
  'වීදියාවෙල',
  'ඉහල පිහිඹිය',
  'බණ්ඩාර දම්පිටිය',
  'පහල පිහිඹිය',
  'කරඳව',
  'උඩගම',
  'කටගමුව',
  'මලගනේ කුරුඳුකුඹුර',
  'කෝන්වැව',
  'කහටවිල',
  'දොරබාවිල',
  'දෙමළදොර'
 ]::text[]),false);
$areas$;
revoke all on function public.valid_registration_area(text) from public;
grant execute on function public.valid_registration_area(text) to anon,authenticated,service_role;
do $constraint$ begin
 if not exists(select 1 from pg_constraint where conrelid='public.profiles'::regclass and conname='profiles_area_allowed') then
  alter table public.profiles add constraint profiles_area_allowed check (area is null or public.valid_registration_area(area));
 end if;
end $constraint$;
create index if not exists profiles_area_id_idx on public.profiles(area,id);

-- Only new public registrations require a real notification email. Do not add
-- NOT NULL to profiles: legacy accounts and administrator backup restores may
-- legitimately have NULL and must not be deleted or locked out.
create or replace function public.valid_registration_email(value text)
returns boolean language sql immutable set search_path='' as $email$
 select coalesce(char_length(btrim(value)) between 3 and 254
  and btrim(value) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  and lower(btrim(value)) !~ '@members[.]mpcs[.]lk$',false);
$email$;
revoke all on function public.valid_registration_email(text) from public;
grant execute on function public.valid_registration_email(text) to anon,authenticated,service_role;

-- The trusted Auth INSERT transaction writes the selected area even when email
-- confirmation is enabled and the browser has no session yet. Never trust a role
-- supplied in user metadata; never store passwords in auth user metadata.
create or replace function public.capture_member_registration()
returns trigger language plpgsql security definer set search_path='' as $capture$
declare meta jsonb := coalesce(new.raw_user_meta_data,'{}'::jsonb); n text;
begin
 -- Admin-created logins and legacy SQL backup reconstruction have no marker.
 if meta->>'registration_source' is distinct from 'public-member-v2' then return new; end if;
 if not public.valid_registration_area(meta->>'area') then raise exception 'Select a valid registration area'; end if;
 n := upper(btrim(coalesce(meta->>'nic','')));
 if n !~ '^([0-9]{12}|[0-9]{9}V)$' then raise exception 'Invalid registration NIC'; end if;
 if lower(coalesce(new.email,'')) <> lower(n)||'@members.mpcs.lk' then raise exception 'Registration NIC/email mismatch'; end if;
 if char_length(btrim(coalesce(meta->>'full_name',''))) not between 1 and 180 then raise exception 'Invalid registration name'; end if;
 if coalesce(meta->>'phone','') !~ '^(0[0-9]{9}|[+]94[0-9]{9}|94[0-9]{9})$' then raise exception 'Invalid registration phone'; end if;
 if not public.valid_registration_email(meta->>'notification_email') then raise exception 'A valid registration email is required'; end if;
 insert into public.profiles(id,full_name,nic,phone,auth_email,role,status,area,notification_email)
 values(new.id,btrim(meta->>'full_name'),n,meta->>'phone',new.email,'member','active',meta->>'area',nullif(lower(btrim(meta->>'notification_email')),''));
 return new;
end;
$capture$;
revoke all on function public.capture_member_registration() from public,anon,authenticated;
drop trigger if exists trg_capture_member_registration on auth.users;
create trigger trg_capture_member_registration after insert on auth.users
for each row execute function public.capture_member_registration();

-- A member cannot bypass the form by inserting a profile without an area, or
-- clear an already selected area. Existing NULL rows and owner/service restores
-- are preserved. Existing role/root-admin protection and RLS remain in force.
create or replace function public.check_member_profile_area()
returns trigger language plpgsql set search_path='' as $profile_area$
begin
 if auth.uid() = new.id and not public.is_admin() then
  if tg_op='INSERT' then
   if not public.valid_registration_area(new.area) then raise exception 'Select a valid registration area'; end if;
   if not public.valid_registration_email(new.notification_email) then raise exception 'A valid registration email is required'; end if;
  elsif new.area is distinct from old.area and not public.valid_registration_area(new.area) then
   raise exception 'Select a valid registration area';
  end if;
  if tg_op='UPDATE' then
   if new.notification_email is distinct from old.notification_email and not public.valid_registration_email(new.notification_email) then
    raise exception 'A valid registration email is required';
   end if;
  end if;
 end if;
 return new;
end;
$profile_area$;
revoke all on function public.check_member_profile_area() from public,anon,authenticated;
drop trigger if exists trg_check_member_profile_area on public.profiles;
create trigger trg_check_member_profile_area before insert or update on public.profiles
for each row execute function public.check_member_profile_area();

-- Public readiness reveals no accounts/counts. Block the UI before auth creation
-- on a target where the migration has not yet been installed.
create or replace function public.member_registration_ready()
returns boolean language sql stable set search_path='' as $ready$ select true; $ready$;
revoke all on function public.member_registration_ready() from public;
grant execute on function public.member_registration_ready() to anon,authenticated,service_role;
create or replace function public.member_notification_email_ready() returns boolean language sql stable set search_path='' as $$ select true; $$;
revoke all on function public.member_notification_email_ready() from public;
grant execute on function public.member_notification_email_ready() to anon,authenticated,service_role;
-- Distinct from the email-column readiness RPC used by legacy restores.
-- A previous optional-email schema must fail signup preflight, not create an
-- account before the mandatory database guard is installed.
create or replace function public.member_registration_email_required_ready()
returns boolean language sql stable set search_path='' as $$ select true; $$;
revoke all on function public.member_registration_email_required_ready() from public;
grant execute on function public.member_registration_email_required_ready() to anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
-- MEMBER REGISTRATION AREAS MIGRATION END


-- PASSWORD PRIVACY HARDENING START
-- Owner-run, idempotent. This removes only reversible profile copies, never
-- auth.users/encrypted_password or accounts. Old ZIPs cannot reintroduce copies.
begin;
create or replace function public.discard_profile_password_copy()
returns trigger language plpgsql set search_path = '' as $$
begin
 new.password_display := '';
 return new;
end;
$$;
revoke all on function public.discard_profile_password_copy() from public;
drop trigger if exists a_discard_profile_password_copy on public.profiles;
create trigger a_discard_profile_password_copy before insert or update on public.profiles
for each row execute function public.discard_profile_password_copy();
update public.profiles set password_display='' where password_display is distinct from '';
notify pgrst,'reload schema';
commit;
-- PASSWORD PRIVACY HARDENING END


-- ENCRYPTED AUTH RECOVERY SETUP START
-- Owner-run installer. Does not change any account or password.
begin;
create or replace function public.backup_auth_hash_page(page_offset integer default 0, page_size integer default 500)
returns table(id uuid,email text,password_hash text,email_confirmed boolean,mfa_enabled boolean,banned_until timestamptz)
language sql stable security definer set search_path='' as $$
 select p.id,u.email::text,u.encrypted_password::text,(u.email_confirmed_at is not null),
 exists(select 1 from auth.mfa_factors f where f.user_id=u.id and f.status='verified'),u.banned_until
 from public.profiles p left join auth.users u on u.id=p.id
 order by p.id limit greatest(1,least(page_size,1000)) offset greatest(page_offset,0);
$$;
revoke all on function public.backup_auth_hash_page(integer,integer) from public,anon,authenticated;
grant execute on function public.backup_auth_hash_page(integer,integer) to service_role;
notify pgrst,'reload schema';
commit;
-- ENCRYPTED AUTH RECOVERY SETUP END

-- BOT USAGE AND API OBSERVABILITY START
-- Owner reviewed installer. Stores operational metadata only, never chat text/API keys.
begin;
create table if not exists public.bot_usage_sessions (
 id uuid primary key,
 first_seen timestamptz not null default now(),
 last_seen timestamptz not null default now(),
 active_until timestamptz not null default now()
);
create table if not exists public.bot_usage_events (
 id uuid primary key,
 session_id uuid,
 language text not null check(language in ('si','en')),
 created_at timestamptz not null default now()
);
create table if not exists public.bot_api_attempts (
 id uuid primary key,
 request_id uuid not null,
 key_slot text not null check(key_slot in ('key1','key2','key3','key4','key5','environment')),
 model text not null check(length(model)<=80),
 status integer not null check(status between 0 and 599),
 elapsed_ms integer not null check(elapsed_ms>=0),
 prompt_tokens bigint check(prompt_tokens>=0),
 output_tokens bigint check(output_tokens>=0),
 outcome text not null check(outcome in ('accepted','rejected','empty','timeout','network')),
 created_at timestamptz not null default now()
);
create index if not exists bot_usage_sessions_live_idx on public.bot_usage_sessions(active_until);
create index if not exists bot_usage_events_time_idx on public.bot_usage_events(created_at);
create index if not exists bot_api_attempts_time_idx on public.bot_api_attempts(created_at,key_slot);
create or replace function public.can_view_bot_usage() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='active' and (p.role='superadmin' or (p.role='admin' and (coalesce(trim(p.sections),'')='' or 'botusage'=any(string_to_array(replace(p.sections,' ',''),','))))));
$$;
revoke all on function public.can_view_bot_usage() from public;
grant execute on function public.can_view_bot_usage() to authenticated,service_role;
alter table public.bot_usage_sessions enable row level security;
alter table public.bot_usage_events enable row level security;
alter table public.bot_api_attempts enable row level security;
drop policy if exists bot_usage_sessions_admin_read on public.bot_usage_sessions;
create policy bot_usage_sessions_admin_read on public.bot_usage_sessions for select to authenticated using(public.can_view_bot_usage());
drop policy if exists bot_usage_events_admin_read on public.bot_usage_events;
create policy bot_usage_events_admin_read on public.bot_usage_events for select to authenticated using(public.can_view_bot_usage());
drop policy if exists bot_api_attempts_admin_read on public.bot_api_attempts;
create policy bot_api_attempts_admin_read on public.bot_api_attempts for select to authenticated using(public.can_view_bot_usage());
revoke all on public.bot_usage_sessions,public.bot_usage_events,public.bot_api_attempts from anon,authenticated;
grant select on public.bot_usage_sessions,public.bot_usage_events,public.bot_api_attempts to authenticated;
grant all on public.bot_usage_sessions,public.bot_usage_events,public.bot_api_attempts to service_role;
grant insert,update on public.bot_usage_sessions to authenticated;
drop policy if exists bot_usage_sessions_root_restore on public.bot_usage_sessions;
create policy bot_usage_sessions_root_restore on public.bot_usage_sessions for all to authenticated using(public.is_superadmin() and public.can_view_bot_usage()) with check(public.is_superadmin() and public.can_view_bot_usage());
grant insert,update on public.bot_usage_events to authenticated;
drop policy if exists bot_usage_events_root_restore on public.bot_usage_events;
create policy bot_usage_events_root_restore on public.bot_usage_events for all to authenticated using(public.is_superadmin() and public.can_view_bot_usage()) with check(public.is_superadmin() and public.can_view_bot_usage());
grant insert,update on public.bot_api_attempts to authenticated;
drop policy if exists bot_api_attempts_root_restore on public.bot_api_attempts;
create policy bot_api_attempts_root_restore on public.bot_api_attempts for all to authenticated using(public.is_superadmin() and public.can_view_bot_usage()) with check(public.is_superadmin() and public.can_view_bot_usage());
insert into public.system_settings(key,value) values('bot_usage_schema_version','1') on conflict(key) do nothing;
create or replace function public.bot_usage_summary() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
 'serverNow',statement_timestamp(),
 'activeWindowSeconds',75,
 'activeSessions',(select count(*) from public.bot_usage_sessions where active_until>statement_timestamp() and last_seen>statement_timestamp()-interval '75 seconds'),
 'questions24h',(select count(*) from public.bot_usage_events where created_at>=statement_timestamp()-interval '24 hours'),
 'visitors24h',(select count(*) from public.bot_usage_sessions where last_seen>=statement_timestamp()-interval '24 hours'),
 'apiRequests24h',(select count(distinct request_id) from public.bot_api_attempts where created_at>=statement_timestamp()-interval '24 hours'),
 'keys',(select jsonb_agg(jsonb_build_object('slot',k,'attempts',s.attempts,'accepted',s.accepted,'limited',s.limited,'promptTokens',s.pt,'outputTokens',s.ot,'reportedTokenAttempts',s.reported,'lastStatus',(select a.status from public.bot_api_attempts a where a.key_slot=k order by a.created_at desc,a.id desc limit 1),'lastAt',(select max(a.created_at) from public.bot_api_attempts a where a.key_slot=k))) from unnest(array['key1','key2','key3','key4','key5','environment']) k cross join lateral (select count(*) attempts,count(*) filter(where outcome='accepted') accepted,count(*) filter(where status=429) limited,coalesce(sum(prompt_tokens),0) pt,coalesce(sum(output_tokens),0) ot,count(*) filter(where prompt_tokens is not null or output_tokens is not null) reported from public.bot_api_attempts a where a.key_slot=k and a.created_at>=statement_timestamp()-interval '24 hours') s),
 'daily',(select coalesce(jsonb_agg(jsonb_build_object('day',d.bucket_day,'questions',d.n) order by d.bucket_day),'[]'::jsonb) from (select (created_at at time zone 'Asia/Colombo')::date as bucket_day,count(*) n from public.bot_usage_events where created_at>=statement_timestamp()-interval '7 days' group by 1) d)
 );
$$;
revoke all on function public.bot_usage_summary() from public,anon,authenticated;
grant execute on function public.bot_usage_summary() to service_role;
notify pgrst,'reload schema';
commit;
-- BOT USAGE AND API OBSERVABILITY END

-- ADMIN SIDEBAR NOTIFICATIONS START
-- Owner-run, non-destructive. Badges count outstanding work; opening a page never clears it.
begin;
alter table public.gallery_comments add column if not exists reviewed_at timestamptz;
create index if not exists gallery_comments_unreviewed_idx on public.gallery_comments(created_at desc) where reviewed_at is null;
create or replace function public.admin_notification_section_allowed(p_section text)
returns boolean language sql stable security definer set search_path='' as $$
 select p_section=any(array['messages','applications','livechat','gallery','gazettes']) and exists(
  select 1 from public.profiles p where p.id=auth.uid() and p.status='active' and
  (p.role='superadmin' or (p.role='admin' and (coalesce(trim(p.sections),'')='' or p_section=any(string_to_array(replace(p.sections,' ',''),','))))));
$$;
revoke all on function public.admin_notification_section_allowed(text) from public;
grant execute on function public.admin_notification_section_allowed(text) to authenticated,service_role;
-- Realtime publishes count-change signals only, never message text or private records.
create table if not exists public.admin_sidebar_signals (
 section text primary key check(section in ('messages','applications','livechat','gallery','gazettes')),
 revision bigint not null default 0,
 updated_at timestamptz not null default now()
);
alter table public.admin_sidebar_signals enable row level security;
revoke all on public.admin_sidebar_signals from anon,authenticated;
grant select,insert,update,delete on public.admin_sidebar_signals to authenticated;
grant all on public.admin_sidebar_signals to service_role;
drop policy if exists admin_sidebar_signals_read on public.admin_sidebar_signals;
create policy admin_sidebar_signals_read on public.admin_sidebar_signals for select to authenticated using(public.admin_notification_section_allowed(section));
drop policy if exists admin_sidebar_signals_restore on public.admin_sidebar_signals;
create policy admin_sidebar_signals_restore on public.admin_sidebar_signals for all to authenticated
 using(public.is_superadmin() and public.admin_notification_section_allowed(section))
 with check(public.is_superadmin() and public.admin_notification_section_allowed(section));
create or replace function public.signal_admin_pending_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare target text;
begin
 target:=case tg_table_name when 'messages' then 'messages' when 'membership_applications' then 'applications' when 'chat_sessions' then 'livechat' when 'gallery_comments' then 'gallery' when 'gazette_access_requests' then 'gazettes' end;
 if target is not null then
  insert into public.admin_sidebar_signals(section,revision,updated_at) values(target,1,statement_timestamp())
  on conflict(section) do update set revision=public.admin_sidebar_signals.revision+1,updated_at=excluded.updated_at;
  if target='messages' then
   insert into public.admin_sidebar_signals(section,revision,updated_at) values('livechat',1,statement_timestamp())
   on conflict(section) do update set revision=public.admin_sidebar_signals.revision+1,updated_at=excluded.updated_at;
  end if;
 end if;
 return null;
end;
$$;
revoke all on function public.signal_admin_pending_change() from public;
do $$ declare tab text;begin
 foreach tab in array array['messages','membership_applications','chat_sessions','gallery_comments','gazette_access_requests'] loop
  execute format('drop trigger if exists admin_pending_change_signal on public.%I',tab);
  execute format('create trigger admin_pending_change_signal after insert or update or delete on public.%I for each statement execute function public.signal_admin_pending_change()',tab);
 end loop;
 if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables)
  and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='admin_sidebar_signals') then
  alter publication supabase_realtime add table public.admin_sidebar_signals;
 end if;
end $$;
create or replace function public.guard_gallery_review_state()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (tg_op='INSERT' and new.reviewed_at is not null) or (tg_op='UPDATE' and new.reviewed_at is distinct from old.reviewed_at) then
  if coalesce(auth.role(),'')<>'service_role' and not public.admin_notification_section_allowed('gallery') then
   raise insufficient_privilege using message='Gallery review requires an active gallery administrator';
  end if;
 end if;
 return new;
end;
$$;
revoke all on function public.guard_gallery_review_state() from public;
drop trigger if exists gallery_review_state_guard on public.gallery_comments;
create trigger gallery_review_state_guard before insert or update of reviewed_at on public.gallery_comments for each row execute function public.guard_gallery_review_state();
create or replace function public.admin_review_gallery_comment(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.admin_notification_section_allowed('gallery') then raise insufficient_privilege using message='Access denied';end if;
 update public.gallery_comments set reviewed_at=statement_timestamp() where id=p_id and reviewed_at is null;
 return found;
end;
$$;
revoke all on function public.admin_review_gallery_comment(uuid) from public,anon;
grant execute on function public.admin_review_gallery_comment(uuid) to authenticated;
create or replace function public.admin_sidebar_notifications()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare sections jsonb:='{}'::jsonb; total bigint; latest timestamptz; more bigint; other_latest timestamptz;
begin
 if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='active' and p.role in ('admin','superadmin')) then
  raise insufficient_privilege using message='Access denied';
 end if;
 if public.admin_notification_section_allowed('messages') then
  select count(*),max(created_at) into total,latest from public.messages where status='unread';
  sections:=sections||jsonb_build_object('messages',jsonb_build_object('count',total,'latestAt',latest));
 end if;
 if public.admin_notification_section_allowed('applications') then
  select count(*),max(created_at) into total,latest from public.membership_applications where status='pending';
  sections:=sections||jsonb_build_object('applications',jsonb_build_object('count',total,'latestAt',latest));
 end if;
 if public.admin_notification_section_allowed('livechat') then
  select coalesce(sum(greatest(unread_admin,0)),0),max(last_at) into total,latest from public.chat_sessions where status<>'closed' and unread_admin>0;
  select count(*),max(created_at) into more,other_latest from public.messages where status='unread' and department in ('Live Chat','Live Chat Contact');
  sections:=sections||jsonb_build_object('livechat',jsonb_build_object('count',total+more,'latestAt',greatest(latest,other_latest)));
 end if;
 if public.admin_notification_section_allowed('gallery') then
  select count(*),max(created_at) into total,latest from public.gallery_comments where reviewed_at is null;
  sections:=sections||jsonb_build_object('gallery',jsonb_build_object('count',total,'latestAt',latest));
 end if;
 if public.admin_notification_section_allowed('gazettes') then
  select count(*),max(requested_at) into total,latest from public.gazette_access_requests where status='pending';
  sections:=sections||jsonb_build_object('gazettes',jsonb_build_object('count',total,'latestAt',latest));
 end if;
 return jsonb_build_object('serverNow',statement_timestamp(),'sections',sections);
end;
$$;
revoke all on function public.admin_sidebar_notifications() from public,anon;
grant execute on function public.admin_sidebar_notifications() to authenticated;
notify pgrst,'reload schema';
commit;
-- ADMIN SIDEBAR NOTIFICATIONS END

-- ADMIN CHANGE AUDIT START
-- Transactional statement audit: safe metadata only, no row/form/credential values.
begin;
create or replace function public.record_admin_activity(p_action text,p_metadata jsonb default '{}'::jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare who public.profiles%rowtype; meta jsonb; item text;
begin
 select * into who from public.profiles where id=auth.uid() and status='active' and role in ('admin','superadmin');
 if not found then raise insufficient_privilege using message='Active administrator required';end if;
 if p_action is null or p_action !~ '^[A-Z][A-Z0-9_]{0,63}$' or jsonb_typeof(p_metadata) is distinct from 'object' then raise exception 'Invalid audit metadata';end if;
 meta:=jsonb_build_object('source','workflow','status',case when p_metadata->>'status' in ('success','failed','partial','started','cancelled') then p_metadata->>'status' else 'success' end,'actor_id',who.id);
 foreach item in array array['tables','rows','issues','files'] loop
  if (p_metadata->>item) ~ '^[0-9]{1,15}$' then meta:=meta||jsonb_build_object(item,(p_metadata->>item)::bigint);end if;
 end loop;
 insert into public.admin_activity_logs(actor,actor_role,action,detail) values(coalesce(nullif(who.full_name,''),who.id::text),who.role,p_action,meta::text);
 return true;
end;
$$;
revoke all on function public.record_admin_activity(text,jsonb) from public,anon;
grant execute on function public.record_admin_activity(text,jsonb) to authenticated;
create or replace function public.audit_admin_statement()
returns trigger language plpgsql security definer set search_path='' as $$
declare who public.profiles%rowtype; affected bigint; meta jsonb; worker boolean:=false;
begin
 select * into who from public.profiles where id=auth.uid() and status='active' and role in ('admin','superadmin');
 if not found then
  worker:=coalesce(auth.role(),'')='service_role';
  if not worker then return null;end if;
 end if;
 if tg_op='DELETE' then select count(*) into affected from audit_old_rows;
 else select count(*) into affected from audit_new_rows;end if;
 if affected=0 then return null;end if;
 meta:=jsonb_build_object('source','database','table',tg_table_schema||'.'||tg_table_name,'operation',tg_op,'rows',affected,'status','success');
 if not worker then meta:=meta||jsonb_build_object('actor_id',who.id);end if;
 insert into public.admin_activity_logs(actor,actor_role,action,detail)
 values(case when worker then 'Server worker' else coalesce(nullif(who.full_name,''),who.id::text) end,case when worker then 'service_role' else who.role::text end,'DB_'||tg_op,meta::text);
 return null;
end;
$$;
revoke all on function public.audit_admin_statement() from public;
-- Each bulk statement creates one entry, not one entry per imported member row.
do $$ declare tab text;begin
 foreach tab in array array['profiles','business_units','business_services','business_contacts','business_branches','board_members','news','gallery_items','gallery_comments','messages','membership_applications','member_rows','voter_rows','data_files','data_imports','fuel_prices','system_settings','f28_members','f28_items','special_download_access','backup_secrets','site_images_backup','backup_history','fuel_stock','chat_sessions','chat_messages','notify_emails','gazettes','gazette_access_requests','gazette_access_mail'] loop
  if to_regclass('public.'||tab) is null then continue;end if;
  execute format('drop trigger if exists admin_audit_insert on public.%I',tab);
  execute format('drop trigger if exists admin_audit_update on public.%I',tab);
  execute format('drop trigger if exists admin_audit_delete on public.%I',tab);
  execute format('create trigger admin_audit_insert after insert on public.%I referencing new table as audit_new_rows for each statement execute function public.audit_admin_statement()',tab);
  execute format('create trigger admin_audit_update after update on public.%I referencing old table as audit_old_rows new table as audit_new_rows for each statement execute function public.audit_admin_statement()',tab);
  execute format('create trigger admin_audit_delete after delete on public.%I referencing old table as audit_old_rows for each statement execute function public.audit_admin_statement()',tab);
 end loop;
 if to_regclass('storage.objects') is not null then
  drop trigger if exists admin_audit_insert on storage.objects;
  drop trigger if exists admin_audit_update on storage.objects;
  drop trigger if exists admin_audit_delete on storage.objects;
  create trigger admin_audit_insert after insert on storage.objects referencing new table as audit_new_rows for each statement execute function public.audit_admin_statement();
  create trigger admin_audit_update after update on storage.objects referencing old table as audit_old_rows new table as audit_new_rows for each statement execute function public.audit_admin_statement();
  create trigger admin_audit_delete after delete on storage.objects referencing old table as audit_old_rows for each statement execute function public.audit_admin_statement();
 end if;
end $$;
-- Trusted counts for UI readiness, never profile or record contents.
create or replace function public.admin_activity_audit_status()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and status='active' and role in ('admin','superadmin')) then raise insufficient_privilege using message='Access denied';end if;
 return jsonb_build_object('version',1,'statementTriggers',(select count(*) from pg_trigger where tgname in ('admin_audit_insert','admin_audit_update','admin_audit_delete') and not tgisinternal));
end;
$$;
revoke all on function public.admin_activity_audit_status() from public,anon;
grant execute on function public.admin_activity_audit_status() to authenticated;
-- Remove the legacy broad write policy even when installing this block alone.
drop policy if exists activity_admin_write on public.admin_activity_logs;
-- Only trusted root restore may insert archived history directly; other admins use the verified RPC.
drop policy if exists activity_insert on public.admin_activity_logs;
create policy activity_insert on public.admin_activity_logs for insert to authenticated
 with check(exists(select 1 from public.profiles where id=auth.uid() and role='superadmin' and status='active'));
-- App audit history merges during restore; only active superadmins can update old entries.
drop policy if exists activity_admin_update on public.admin_activity_logs;
create policy activity_admin_update on public.admin_activity_logs for update to authenticated
 using(exists(select 1 from public.profiles where id=auth.uid() and role='superadmin' and status='active'))
 with check(exists(select 1 from public.profiles where id=auth.uid() and role='superadmin' and status='active'));
notify pgrst,'reload schema';
commit;
-- ADMIN CHANGE AUDIT END

-- ABSOLUTE MEMBER SESSION POLICY START
-- Owner-run, idempotent. No user/session/password rows are modified.
-- ALSO REQUIRED: enable public.member_access_token_hook in Auth > Hooks > Custom Access Token.
-- Never automatically execute this installer from an uploaded backup.
begin;
create or replace function public.member_session_is_active()
returns boolean language plpgsql stable security definer set search_path='' as $window$
declare
  uid uuid := auth.uid();
  claims jsonb := coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb;
  sid uuid;
  started timestamptz;
  member_role text;
begin
  if uid is null then return false; end if;
  select role::text into member_role from public.profiles where id=uid;
  if member_role in ('admin','superadmin') then return true; end if;
  if member_role is distinct from 'member' then return false; end if;
  begin sid := (claims->>'session_id')::uuid; exception when invalid_text_representation then return false; end;
  if sid is null then return false; end if;
  select created_at into started from auth.sessions where id=sid and user_id=uid;
  return coalesce(started <= statement_timestamp() and statement_timestamp() < started + interval '6 hours',false);
exception when undefined_table then return false;
end $window$;
revoke all on function public.member_session_is_active() from public;
grant execute on function public.member_session_is_active() to anon,authenticated,service_role;

-- Runs before ALL PostgREST operations, including SECURITY DEFINER RPCs that bypass RLS.
create or replace function public.enforce_member_session_window()
returns void language plpgsql stable security definer set search_path='' as $request$
declare claims jsonb := coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb;
begin
  if claims->>'role'='authenticated' and not public.member_session_is_active() then
    raise sqlstate 'PT401' using message='Member session expired. Sign in again.';
  end if;
end $request$;
revoke all on function public.enforce_member_session_window() from public;
grant execute on function public.enforce_member_session_window() to anon,authenticated,service_role;

-- Access-token hook caps issuer-signed member exp at the original Auth session start + 6h.
-- session_id is issued by Auth and stable across refresh. JWT iat is NEVER used as login age.
create or replace function public.member_access_token_hook(event jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $hook$
declare claims jsonb := event->'claims'; uid uuid; sid uuid; started timestamptz; deadline bigint; member_role text;
begin
  uid := (event->>'user_id')::uuid;
  if uid is null or (claims->>'sub')::uuid is distinct from uid then raise exception 'Invalid Auth hook identity'; end if;
  select role::text into member_role from public.profiles where id=uid;
  if member_role in ('admin','superadmin') then
    claims := claims - 'mpcs_member_expires_at';
    return jsonb_set(event,'{claims}',claims);
  end if;
  sid := (claims->>'session_id')::uuid;
  select created_at into started from auth.sessions where id=sid and user_id=uid;
  if started is null or started > statement_timestamp() then raise exception 'Auth session unavailable'; end if;
  deadline := floor(extract(epoch from started + interval '6 hours'))::bigint;
  if floor(extract(epoch from statement_timestamp()))::bigint >= deadline then raise exception 'Member session expired. Sign in again.'; end if;
  claims := jsonb_set(claims,'{exp}',to_jsonb(least((claims->>'exp')::bigint,deadline)));
  claims := jsonb_set(claims,'{mpcs_member_expires_at}',to_jsonb(deadline));
  return jsonb_set(event,'{claims}',claims);
end $hook$;
revoke all on function public.member_access_token_hook(jsonb) from public,anon,authenticated,service_role;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.member_access_token_hook(jsonb) to supabase_auth_admin;

-- AND/RESTRICTIVE policies cannot be bypassed by an existing permissive OR policy.
-- They cover private Storage and Realtime Postgres Changes reads as well as direct table REST.
do $policies$
declare obj record;
begin
  for obj in select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where c.relkind in ('r','p') and c.relrowsecurity and
      (n.nspname='public' or (n.nspname='storage' and c.relname='objects'))
  loop
    execute format('drop policy if exists mpcs_absolute_member_window on %I.%I',obj.nspname,obj.relname);
    execute format('create policy mpcs_absolute_member_window on %I.%I as restrictive for all to authenticated using ((select public.member_session_is_active())) with check ((select public.member_session_is_active()))',obj.nspname,obj.relname);
  end loop;
end $policies$;

-- Do not silently replace a provider/owner's existing pre-request security hook.
-- Compose the two hooks manually before installing if this raises a conflict.
do $install$
declare existing text;
begin
  if exists(select 1 from pg_roles where rolname='authenticator') then
    select substring(config from length('pgrst.db_pre_request=')+1) into existing
      from pg_db_role_setting s cross join lateral unnest(s.setconfig) config
      where s.setrole=(select oid from pg_roles where rolname='authenticator') and config like 'pgrst.db_pre_request=%'
      and config not in ('pgrst.db_pre_request=','pgrst.db_pre_request=public.enforce_member_session_window') limit 1;
    if existing is not null then raise exception 'Existing PostgREST pre-request hook found. Owner must compose it with public.enforce_member_session_window before installation.'; end if;
    alter role authenticator set pgrst.db_pre_request='public.enforce_member_session_window';
  end if;
end $install$;
notify pgrst,'reload config';
notify pgrst,'reload schema';
commit;
-- ABSOLUTE MEMBER SESSION POLICY END

-- BACKUP FILE STATUS HISTORY START
-- Private per-operation inventories; no file contents, credentials or raw URLs.
begin;
create table if not exists public.backup_file_runs (
  id uuid primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  actor_id uuid,
  actor text not null,
  action text not null check(action in ('download','import','scheduled','preview')),
  backup_name text not null,
  phase text not null check(phase in ('reading','ready','exported','restoring','success','partial','failed','cancelled')),
  revision bigint not null default 1,
  files jsonb not null default '[]'::jsonb
);
create index if not exists backup_file_runs_created_idx on public.backup_file_runs(created_at desc,id);
alter table public.backup_file_runs enable row level security;
drop policy if exists backup_file_runs_root on public.backup_file_runs;
-- Root-only direct writes also support merging trusted archive history on disaster recovery.
create policy backup_file_runs_root on public.backup_file_runs for all to authenticated
 using(exists(select 1 from public.profiles where id=auth.uid() and role='superadmin' and status='active'))
 with check(exists(select 1 from public.profiles where id=auth.uid() and role='superadmin' and status='active'));
grant select,insert,update,delete on public.backup_file_runs to authenticated,service_role;
create or replace function public.save_backup_file_run(p_id uuid,p_action text,p_name text,p_phase text,p_revision bigint,p_files jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare who public.profiles%rowtype; worker boolean:=coalesce(auth.role(),'')='service_role'; clean jsonb; entry jsonb;
begin
 if not worker then
  select * into who from public.profiles where id=auth.uid() and role='superadmin' and status='active';
  if not found then raise insufficient_privilege using message='Active superadmin required';end if;
 end if;
 if p_id is null or p_action not in ('download','import','scheduled','preview') or p_action is null or p_phase is null or p_phase not in ('reading','ready','exported','restoring','success','partial','failed','cancelled') or p_revision is null or p_revision<1 or p_revision>9007199254740991 or p_name is null or length(p_name)>1024 or jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files)>30000 or octet_length(p_files::text)>16000000 then raise exception 'Invalid backup status metadata';end if;
 clean:='[]'::jsonb;
 -- Reject invalid entries rather than silently storing incomplete success inventories.
 for entry in select value from jsonb_array_elements(p_files) loop
  if jsonb_typeof(entry) is distinct from 'object' or jsonb_typeof(entry->'id') is distinct from 'string' or jsonb_typeof(entry->'name') is distinct from 'string' or jsonb_typeof(entry->'path') is distinct from 'string' or (entry ? 'mediaPath' and (jsonb_typeof(entry->'mediaPath') is distinct from 'string' or length(entry->>'mediaPath')>4096)) or coalesce(entry->>'id','')='' or length(entry->>'id')>4096 or coalesce(entry->>'name','')='' or length(entry->>'name')>2048 or coalesce(entry->>'path','')='' or length(entry->>'path')>4096 or entry->>'kind' is null or entry->>'kind' not in ('media','database','reference') or entry->>'state' is null or entry->>'state' not in ('ready','restoring','restored','failed','skipped','reference','partial') then raise exception 'Invalid backup file status';end if;
  if entry ? 'expected' then
   if jsonb_typeof(entry->'expected') is distinct from 'object' or coalesce(entry->'expected'->>'sha256','') !~ '^[a-f0-9]{64}$' or coalesce(entry->'expected'->>'bytes','') !~ '^[0-9]{1,9}$' then raise exception 'Invalid backup checksum evidence';end if;
   if (entry->'expected'->>'bytes')::bigint>268435456 then raise exception 'Backup checksum size exceeds limit';end if;
  end if;
 end loop;
 if (select count(distinct value->>'id') from jsonb_array_elements(p_files))<>jsonb_array_length(p_files) then raise exception 'Duplicate file status identity';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',value->>'id','name',value->>'name','path',value->>'path','kind',value->>'kind','state',value->>'state')||case when value ? 'mediaPath' then jsonb_build_object('mediaPath',value->>'mediaPath') else '{}'::jsonb end||case when value ? 'expected' then jsonb_build_object('expected',jsonb_build_object('bytes',(value->'expected'->>'bytes')::bigint,'sha256',value->'expected'->>'sha256')) else '{}'::jsonb end),'[]'::jsonb) into clean from jsonb_array_elements(p_files);
 insert into public.backup_file_runs(id,actor_id,actor,action,backup_name,phase,revision,files)
 values(p_id,case when worker then null else who.id end,case when worker then 'Server worker' else coalesce(nullif(who.full_name,''),who.id::text) end,p_action,p_name,p_phase,p_revision,clean)
 on conflict(id) do update set backup_name=excluded.backup_name,phase=excluded.phase,revision=excluded.revision,files=excluded.files,updated_at=clock_timestamp()
 where public.backup_file_runs.actor_id is not distinct from excluded.actor_id and public.backup_file_runs.action=excluded.action and public.backup_file_runs.revision<excluded.revision;
 if not found then
  return exists(select 1 from public.backup_file_runs where id=p_id and actor_id is not distinct from (case when worker then null else who.id end) and action=p_action and revision>=p_revision);
 end if;
 return true;
end;
$$;
revoke all on function public.save_backup_file_run(uuid,text,text,text,bigint,jsonb) from public,anon;
grant execute on function public.save_backup_file_run(uuid,text,text,text,bigint,jsonb) to authenticated,service_role;
-- Metadata-only keyset pages: no arbitrary latest-100 ceiling and no file JSON in date lists.
create or replace function public.list_backup_file_runs(p_before timestamptz default null,p_before_id uuid default null)
returns table(id uuid,created_at timestamptz,updated_at timestamptz,actor text,action text,backup_name text,phase text)
language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where profiles.id=auth.uid() and role='superadmin' and status='active') then raise insufficient_privilege using message='Active superadmin required';end if;
 if (p_before is null)<>(p_before_id is null) then raise exception 'Incomplete history cursor';end if;
 return query select r.id,r.created_at,r.updated_at,r.actor,r.action,r.backup_name,r.phase from public.backup_file_runs r
 where p_before is null or (r.created_at,r.id)<(p_before,p_before_id)
 order by r.created_at desc,r.id desc limit 250;
end;
$$;
revoke all on function public.list_backup_file_runs(timestamptz,uuid) from public,anon;
grant execute on function public.list_backup_file_runs(timestamptz,uuid) to authenticated;
-- Marker distinguishes not-yet-installed from permission/partial-schema failures during backup.
insert into public.system_settings(key,value) values('backup_file_status_version','2') on conflict(key) do update set value=excluded.value;
notify pgrst,'reload schema';
commit;
-- BACKUP FILE STATUS HISTORY END
