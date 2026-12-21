-- ==========================================================
-- Muui Chat v4 — Owner khusus pembuat web + "terakhir online"
-- Jalankan SETELAH update-v2.sql, di Supabase > SQL Editor > Run.
-- Aman dijalankan berulang kali.
-- ==========================================================

-- 1. Kolom terakhir online (untuk fitur lihat profil).
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_seen timestamptz;

-- 2. Owner dikunci: hanya akun pembuat web.
--    Ganti 'muui' di bawah kalau username akun pembuat web kamu berbeda.
UPDATE public.profiles SET role = 'owner'  WHERE lower(username) = 'muui';
UPDATE public.profiles SET role = 'member' WHERE role = 'owner' AND lower(username) <> 'muui';

-- 3. Owner sekarang ditentukan oleh kolom role saja (bukan lagi tebakan username).
CREATE OR REPLACE FUNCTION public.is_owner(uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = uid AND p.role = 'owner');
$$;

CREATE OR REPLACE FUNCTION public.is_staff(uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = uid AND p.role IN ('owner','admin'));
$$;

-- 4. Penjaga profil: lewat aplikasi, tidak ada yang bisa menjadi / mengubah Owner.
--    Owner hanya bisa diatur lewat SQL Editor ini.
CREATE OR REPLACE FUNCTION public.muui_protect_profile() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN NEW.role := 'member'; END IF;
  ELSIF auth.uid() IS NOT NULL THEN
    IF NEW.username IS DISTINCT FROM OLD.username THEN NEW.username := OLD.username; END IF;
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      IF OLD.role = 'owner' OR NEW.role = 'owner' OR NOT public.is_owner(auth.uid()) THEN
        NEW.role := OLD.role;
      END IF;
    END IF;
  END IF;
  -- Nama tampilan "Muui" hanya untuk Owner.
  IF NEW.role IS DISTINCT FROM 'owner' AND lower(btrim(coalesce(NEW.display_name, ''))) = 'muui' THEN
    NEW.display_name := NEW.username;
  END IF;
  RETURN NEW;
END $$;

-- Akun baru dari pendaftaran selalu member.
CREATE OR REPLACE FUNCTION public.muui_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    INSERT INTO public.profiles (id, username, display_name, role)
    VALUES (NEW.id, split_part(NEW.email, '@', 1), split_part(NEW.email, '@', 1), 'member')
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END $$;
