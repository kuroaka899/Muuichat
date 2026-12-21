-- ==========================================================
-- MuuiChat — FIX NAMA (jalankan ini DULU, cuma 1x)
-- Supabase > SQL Editor > New query > tempel semua > Run
-- Hasil akhir: tabel daftar semua akun (username, nama, role).
-- Setiap bagian punya pengaman, jadi tidak membatalkan bagian lain.
-- ==========================================================

-- 1. Kolom yang dibutuhkan
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role text DEFAULT 'member';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio text;

-- 2. INTI MASALAH: semua akun yang login boleh MEMBACA profil semua orang
DROP POLICY IF EXISTS muui_profiles_read ON public.profiles;
CREATE POLICY muui_profiles_read ON public.profiles
  FOR SELECT TO authenticated USING (true);

-- 3. Buatkan profil untuk akun yang belum punya
DO $$ BEGIN
  INSERT INTO public.profiles (id, username, display_name, role)
  SELECT u.id, split_part(u.email, '@', 1), split_part(u.email, '@', 1), 'member'
  FROM auth.users u
  WHERE u.email LIKE '%@muui.chat'
    AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = u.id);
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'langkah 3 dilewati: %', SQLERRM; END $$;

-- 4. Isi nama yang kosong dengan username
DO $$ BEGIN
  UPDATE public.profiles SET display_name = username
  WHERE display_name IS NULL OR btrim(display_name) = '';
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'langkah 4 dilewati: %', SQLERRM; END $$;

-- 5. Role kosong jadi member
DO $$ BEGIN
  UPDATE public.profiles SET role = 'member' WHERE role IS NULL OR btrim(role) = '';
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'langkah 5 dilewati: %', SQLERRM; END $$;

-- 6. Owner = akun muui (ganti 'muui' kalau username kamu berbeda)
DO $$ BEGIN
  UPDATE public.profiles SET role = 'owner', display_name = 'Muui' WHERE lower(username) = 'muui';
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'langkah 6 dilewati: %', SQLERRM; END $$;

-- 7. HASIL: daftar semua akun. Harus ada muui = owner, sisanya member.
SELECT username, display_name, role FROM public.profiles ORDER BY role, username;
