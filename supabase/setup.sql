-- Muui Chat: migration tambahan untuk project Supabase yang sudah dibuat.
-- Jalankan di Supabase Dashboard > SQL Editor.
-- Script ini tidak menghapus tabel atau data yang sudah ada.

-- Kolom nama tampilan yang dipakai UI.
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS display_name text;

-- Pastikan kolom room_id tersedia pada pesan lama.
ALTER TABLE public.messages
ADD COLUMN IF NOT EXISTS room_id uuid REFERENCES public.rooms(id);

-- Fitur "Balas pesan" (reply). Pakai text agar cocok dengan tipe id apa pun.
ALTER TABLE public.messages
ADD COLUMN IF NOT EXISTS reply_to text;

-- Ruang grup Muui (aman dijalankan berulang kali).
INSERT INTO public.rooms (id, name, type)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'Muui Group',
  'group'
)
ON CONFLICT (id) DO NOTHING;

-- Tambahkan akun yang sedang login ke grup lewat aplikasi.
-- Jangan masukkan user_id di sini karena tiap akun punya UUID berbeda.

-- Catatan:
-- 1. URL dan publishable key Supabase dipasang di js/app.js.
-- 2. Auth menggunakan username@muui.chat sebagai email internal.
-- 3. Jangan menonaktifkan RLS untuk memperbaiki error.
-- 4. Policy RLS yang sudah dibuat di dashboard tetap dipertahankan.
-- 5. Buat Storage bucket "chat-files" dari Dashboard > Storage sebelum upload file.

-- 6. Indikator "sedang mengetik" dan jumlah online memakai Supabase Realtime
--    Broadcast + Presence. Tidak perlu tabel atau SQL tambahan.
-- 7. Pesan baru tampil langsung lewat Realtime pada tabel messages
--    (Database > Replication: pastikan tabel messages aktif di supabase_realtime).
