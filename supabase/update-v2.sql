-- ==========================================================
-- Muui Chat v2  —  jalankan di Supabase Dashboard > SQL Editor
-- Aman dijalankan berulang kali. Tidak menghapus data.
-- Isi: nama semua orang terbaca, banner profil, role Admin,
--      mute / banned / kick, dan edit profil grup (Owner & Admin).
-- ==========================================================

-- ---------- 1. Kolom baru ----------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role text DEFAULT 'member';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS banner_url text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS banner_type text;   -- 'image' | 'video'

ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS photo_url text;
ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS banner_url text;
ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS banner_type text;
ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS description text;

-- ---------- 2. Fungsi bantu (role) ----------
CREATE OR REPLACE FUNCTION public.is_owner(uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = uid AND (p.role = 'owner' OR lower(p.username) = 'muui')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_staff(uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = uid AND (p.role IN ('owner','admin') OR lower(p.username) = 'muui')
  );
$$;

-- Owner boleh memoderasi siapa saja (kecuali dirinya sendiri).
-- Admin hanya boleh memoderasi member biasa.
CREATE OR REPLACE FUNCTION public.can_moderate(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL
     AND target <> auth.uid()
     AND (
       public.is_owner(auth.uid())
       OR (public.is_staff(auth.uid()) AND NOT public.is_staff(target))
     );
$$;

-- ---------- 3. Profil bisa dibaca semua orang ----------
-- Inilah yang membuat nama, tag Owner/Admin, dan centang biru
-- tampil di pesan orang lain.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS muui_profiles_read ON public.profiles;
CREATE POLICY muui_profiles_read ON public.profiles
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS muui_profiles_insert_own ON public.profiles;
CREATE POLICY muui_profiles_insert_own ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS muui_profiles_update_own ON public.profiles;
CREATE POLICY muui_profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- Owner boleh mengubah role orang lain (jadikan / copot Admin).
DROP POLICY IF EXISTS muui_profiles_owner_update ON public.profiles;
CREATE POLICY muui_profiles_owner_update ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_owner(auth.uid())) WITH CHECK (public.is_owner(auth.uid()));

-- Penjaga: role & username tidak bisa diubah sembarangan,
-- dan tidak ada yang bisa memakai nama tampilan "Muui" selain Owner.
CREATE OR REPLACE FUNCTION public.muui_protect_profile() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN
      NEW.role := CASE WHEN lower(NEW.username) = 'muui' THEN 'owner' ELSE 'member' END;
    END IF;
  ELSE
    IF auth.uid() IS NOT NULL THEN
      IF NEW.username IS DISTINCT FROM OLD.username THEN
        NEW.username := OLD.username;
      END IF;
      IF NEW.role IS DISTINCT FROM OLD.role AND NOT public.is_owner(auth.uid()) THEN
        NEW.role := OLD.role;
      END IF;
      IF OLD.role = 'owner' THEN
        NEW.role := 'owner';
      END IF;
    END IF;
  END IF;

  IF lower(NEW.username) = 'muui' THEN
    NEW.role := 'owner';
  ELSIF lower(btrim(coalesce(NEW.display_name, ''))) = 'muui' THEN
    NEW.display_name := NEW.username;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS muui_protect_profile ON public.profiles;
CREATE TRIGGER muui_protect_profile
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.muui_protect_profile();

-- ---------- 4. Profil otomatis untuk setiap akun ----------
-- Akun yang profilnya belum terbuat (sehingga muncul sebagai "Anggota")
-- dibuatkan sekarang, dan akun baru otomatis dibuatkan.
DO $$
BEGIN
  INSERT INTO public.profiles (id, username, display_name, role)
  SELECT u.id,
         split_part(u.email, '@', 1),
         split_part(u.email, '@', 1),
         CASE WHEN lower(split_part(u.email, '@', 1)) = 'muui' THEN 'owner' ELSE 'member' END
  FROM auth.users u
  WHERE u.email LIKE '%@muui.chat'
    AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = u.id);
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Backfill profil dilewati: %', SQLERRM;
END $$;

CREATE OR REPLACE FUNCTION public.muui_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    INSERT INTO public.profiles (id, username, display_name, role)
    VALUES (
      NEW.id,
      split_part(NEW.email, '@', 1),
      split_part(NEW.email, '@', 1),
      CASE WHEN lower(split_part(NEW.email, '@', 1)) = 'muui' THEN 'owner' ELSE 'member' END
    )
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    NULL; -- jangan gagalkan pendaftaran
  END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS muui_on_auth_user_created ON auth.users;
CREATE TRIGGER muui_on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.muui_new_user();

-- ---------- 5. Mute / Banned / Kick ----------
CREATE TABLE IF NOT EXISTS public.group_restrictions (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  room_id    uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
  kind       text NOT NULL CHECK (kind IN ('mute','ban','kick')),
  until      timestamptz,            -- NULL = tanpa batas waktu
  reason     text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.group_restrictions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS muui_restr_read ON public.group_restrictions;
CREATE POLICY muui_restr_read ON public.group_restrictions
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS muui_restr_insert ON public.group_restrictions;
CREATE POLICY muui_restr_insert ON public.group_restrictions
  FOR INSERT TO authenticated WITH CHECK (public.can_moderate(user_id));

DROP POLICY IF EXISTS muui_restr_update ON public.group_restrictions;
CREATE POLICY muui_restr_update ON public.group_restrictions
  FOR UPDATE TO authenticated
  USING (public.can_moderate(user_id)) WITH CHECK (public.can_moderate(user_id));

-- Staff boleh membuka mute/ban. Orang yang di-kick boleh "Gabung lagi".
DROP POLICY IF EXISTS muui_restr_delete ON public.group_restrictions;
CREATE POLICY muui_restr_delete ON public.group_restrictions
  FOR DELETE TO authenticated
  USING (public.can_moderate(user_id) OR (user_id = auth.uid() AND kind = 'kick'));

CREATE OR REPLACE FUNCTION public.is_blocked(uid uuid, write_only boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_restrictions r
    WHERE r.user_id = uid
      AND (r.until IS NULL OR r.until > now())
      AND (write_only OR r.kind IN ('ban','kick'))
  );
$$;

-- Aturan "restrictive": berlaku di atas policy messages yang sudah ada.
-- Mute = tidak bisa kirim. Ban/Kick = tidak bisa kirim dan tidak bisa baca grup.
DROP POLICY IF EXISTS muui_block_insert ON public.messages;
CREATE POLICY muui_block_insert ON public.messages
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    room_id IS DISTINCT FROM '00000000-0000-0000-0000-000000000001'::uuid
    OR NOT public.is_blocked(auth.uid(), true)
  );

DROP POLICY IF EXISTS muui_block_select ON public.messages;
CREATE POLICY muui_block_select ON public.messages
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    room_id IS DISTINCT FROM '00000000-0000-0000-0000-000000000001'::uuid
    OR NOT public.is_blocked(auth.uid(), false)
  );

-- ---------- 6. Profil grup (Owner & Admin) ----------
DROP POLICY IF EXISTS muui_rooms_read_group ON public.rooms;
CREATE POLICY muui_rooms_read_group ON public.rooms
  FOR SELECT TO authenticated
  USING (id = '00000000-0000-0000-0000-000000000001'::uuid);

DROP POLICY IF EXISTS muui_rooms_staff_update ON public.rooms;
CREATE POLICY muui_rooms_staff_update ON public.rooms
  FOR UPDATE TO authenticated
  USING (id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_staff(auth.uid()))
  WITH CHECK (id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_staff(auth.uid()));

-- ---------- 7. Realtime ----------
DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;          EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;             EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.group_restrictions; EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;

-- Catatan:
-- * Foto profil, banner (foto/video), dan foto grup diunggah ke bucket
--   Storage "chat-files" yang sama dengan kirim gambar/file (tidak perlu policy baru).
-- * Owner = akun dengan username "muui". Owner bisa menjadikan orang lain Admin
--   lewat profil orang tersebut.
