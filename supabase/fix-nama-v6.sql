-- MuuiChat v2.4 — perbaikan akses baca profil dan pemulihan nama akun
-- Jalankan satu kali di Supabase Dashboard > SQL Editor > New query > Run.
-- Aman dijalankan ulang; tidak menghapus akun, pesan, room, atau file.

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS role text DEFAULT 'member',
  ADD COLUMN IF NOT EXISTS avatar text,
  ADD COLUMN IF NOT EXISTS bio text,
  ADD COLUMN IF NOT EXISTS banner_url text,
  ADD COLUMN IF NOT EXISTS banner_type text,
  ADD COLUMN IF NOT EXISTS last_seen timestamptz;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Pastikan setiap pengguna yang sudah login dapat membaca nama dan role anggota.
DROP POLICY IF EXISTS muui_profiles_read ON public.profiles;
CREATE POLICY muui_profiles_read
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (true);

-- Pengguna hanya boleh membuat/mengubah profil miliknya sendiri.
DROP POLICY IF EXISTS muui_profiles_insert_own ON public.profiles;
CREATE POLICY muui_profiles_insert_own
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS muui_profiles_update_own ON public.profiles;
CREATE POLICY muui_profiles_update_own
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Pulihkan profil yang belum terbentuk dari akun Supabase Auth.
INSERT INTO public.profiles (id, username, display_name, role)
SELECT
  u.id,
  lower(split_part(u.email, '@', 1)),
  CASE WHEN lower(split_part(u.email, '@', 1)) = 'muui'
       THEN 'Muui' ELSE split_part(u.email, '@', 1) END,
  CASE WHEN lower(split_part(u.email, '@', 1)) = 'muui'
       THEN 'owner' ELSE 'member' END
FROM auth.users AS u
WHERE u.email ILIKE '%@muui.chat'
ON CONFLICT (id) DO UPDATE
SET
  username = COALESCE(NULLIF(btrim(public.profiles.username), ''),
                      EXCLUDED.username),
  display_name = CASE
    WHEN lower(COALESCE(public.profiles.username, EXCLUDED.username)) = 'muui'
      THEN 'Muui'
    ELSE COALESCE(NULLIF(btrim(public.profiles.display_name), ''),
                  EXCLUDED.display_name,
                  public.profiles.username)
  END,
  role = CASE
    WHEN lower(COALESCE(public.profiles.username, EXCLUDED.username)) = 'muui'
      THEN 'owner'
    WHEN public.profiles.role IS NULL OR btrim(public.profiles.role) = ''
      THEN 'member'
    ELSE public.profiles.role
  END;

-- Kunci Owner hanya untuk username muui.
UPDATE public.profiles
SET role = 'member'
WHERE role = 'owner' AND lower(username) <> 'muui';

UPDATE public.profiles
SET role = 'owner', display_name = 'Muui'
WHERE lower(username) = 'muui';

-- Profil akun baru otomatis dibuat saat mendaftar.
CREATE OR REPLACE FUNCTION public.muui_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uname text;
BEGIN
  uname := lower(split_part(COALESCE(NEW.email, ''), '@', 1));
  INSERT INTO public.profiles (id, username, display_name, role)
  VALUES (
    NEW.id,
    uname,
    CASE WHEN uname = 'muui' THEN 'Muui' ELSE uname END,
    CASE WHEN uname = 'muui' THEN 'owner' ELSE 'member' END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS muui_on_auth_user_created ON auth.users;
CREATE TRIGGER muui_on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.muui_new_user();

COMMIT;

-- Hasil yang diharapkan: setiap akun @muui.chat muncul dengan username,
-- dan akun muui memiliki role owner.
SELECT id, username, display_name, role
FROM public.profiles
ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, username;
