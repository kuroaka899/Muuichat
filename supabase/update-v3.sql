-- ==========================================================
-- Muui Chat v3 — perbaikan "Upload gagal, pastikan bucket chat-files"
-- Jalankan di Supabase Dashboard > SQL Editor > Run.
-- Aman dijalankan berulang kali.
-- Membuat bucket publik "chat-files" + izin upload untuk user yang login.
-- ==========================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('chat-files', 'chat-files', true, 26214400)   -- 25 MB
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = 26214400;

-- Semua orang bisa melihat file (gambar/video/file di chat, foto profil, banner).
DROP POLICY IF EXISTS muui_files_read ON storage.objects;
CREATE POLICY muui_files_read ON storage.objects
  FOR SELECT USING (bucket_id = 'chat-files');

-- User yang login hanya boleh mengunggah ke folder miliknya sendiri (<user-id>/...).
DROP POLICY IF EXISTS muui_files_insert ON storage.objects;
CREATE POLICY muui_files_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-files' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS muui_files_update ON storage.objects;
CREATE POLICY muui_files_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'chat-files' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS muui_files_delete ON storage.objects;
CREATE POLICY muui_files_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'chat-files' AND (storage.foldername(name))[1] = auth.uid()::text);
