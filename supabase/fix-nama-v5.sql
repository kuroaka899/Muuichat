-- MuuiChat v2.3 — FIX NAMA + OWNER GLOBAL
-- Jalankan sekali di Supabase Dashboard > SQL Editor > New query > Run.
-- Tidak menghapus pesan, akun, room, atau file.
-- Username pemilik website harus "muui" (sesuai konfigurasi js/app.js).

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS role text DEFAULT 'member',
  ADD COLUMN IF NOT EXISTS avatar text,
  ADD COLUMN IF NOT EXISTS bio text,
  ADD COLUMN IF NOT EXISTS banner_url text,
  ADD COLUMN IF NOT EXISTS banner_type text,
  ADD COLUMN IF NOT EXISTS last_seen timestamptz;

-- Semua pengguna yang sudah login boleh membaca profil semua anggota.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.profiles TO authenticated;

DROP POLICY IF EXISTS muui_profiles_read ON public.profiles;
CREATE POLICY muui_profiles_read
  ON public.profiles FOR SELECT TO authenticated USING (true);

-- Pengguna hanya boleh mengubah profil sendiri; Owner boleh mengatur role Admin.
DROP POLICY IF EXISTS muui_profiles_update_own ON public.profiles;
CREATE POLICY muui_profiles_update_own
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS muui_profiles_owner_update ON public.profiles;
CREATE POLICY muui_profiles_owner_update
  ON public.profiles FOR UPDATE TO authenticated
  USING (public.is_owner(auth.uid()))
  WITH CHECK (public.is_owner(auth.uid()));

-- Pulihkan profil akun lama dari Auth agar chat tidak menampilkan "Anggota/Pengguna".
INSERT INTO public.profiles (id, username, display_name, role)
SELECT
  u.id,
  lower(split_part(u.email, '@', 1)),
  CASE WHEN lower(split_part(u.email, '@', 1)) = 'muui'
       THEN 'Muui' ELSE split_part(u.email, '@', 1) END,
  CASE WHEN lower(split_part(u.email, '@', 1)) = 'muui'
       THEN 'owner' ELSE 'member' END
FROM auth.users u
WHERE u.email LIKE '%@muui.chat'
ON CONFLICT (id) DO UPDATE SET
  username = COALESCE(NULLIF(public.profiles.username, ''), EXCLUDED.username),
  display_name = COALESCE(
    NULLIF(btrim(public.profiles.display_name), ''),
    EXCLUDED.display_name,
    public.profiles.username
  );

-- Paksa akun pembuat website menjadi satu-satunya Owner.
UPDATE public.profiles
SET role = 'member'
WHERE role = 'owner' AND lower(username) <> 'muui';

UPDATE public.profiles
SET role = 'owner', display_name = 'Muui'
WHERE lower(username) = 'muui';

-- Pastikan akun baru otomatis mendapat profil dengan nama username.
CREATE OR REPLACE FUNCTION public.muui_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, username, display_name, role)
  VALUES (
    NEW.id,
    lower(split_part(NEW.email, '@', 1)),
    CASE WHEN lower(split_part(NEW.email, '@', 1)) = 'muui'
         THEN 'Muui' ELSE split_part(NEW.email, '@', 1) END,
    CASE WHEN lower(split_part(NEW.email, '@', 1)) = 'muui'
         THEN 'owner' ELSE 'member' END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS muui_on_auth_user_created ON auth.users;
CREATE TRIGGER muui_on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.muui_new_user();

-- Verifikasi: akun muui harus Owner, akun lain tampil dengan username masing-masing.
SELECT username, display_name, role
FROM public.profiles
ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, username;
