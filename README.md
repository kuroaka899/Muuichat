# Muui Chat — White Glass Edition

Website chat berbasis HTML, CSS, JavaScript (tanpa framework), dan Supabase.

## Tampilan & fitur
- Tema **Putih Glass Aesthetic**: latar mesh pastel bergerak, kartu & bubble kaca bening.
- **Navbar bawah** melayang (Pesan · Story · Kontak · Profil) dengan indikator geser.
- Chat rapi: bubble berkelompok, pemisah tanggal, balas pesan (tombol balas, atau geser ke kanan di HP), salin, kirim gambar/file, emoji, tombol "ke pesan terbaru".
- **Animasi mengetik + nama yang mengetik** (real-time), jumlah online, badge pesan belum dibaca (99+).
- Foto grup: `assets/group.jpg` (ganti file ini kalau mau foto lain).
- Badge nama: **MEMBER**, **ADMIN**, dan **OWNER**. Akun dengan username `muui` otomatis tampil sebagai **Muui + centang biru + OWNER** (animasi berkilau).
- Responsif: HP = satu layar penuh, laptop = dua panel.

## Update v2
- **Nama asli semua orang** tampil di pesan (tidak ada lagi tulisan "Anggota"), lengkap dengan tag Owner/Admin dan centang biru Owner.
- **Ketuk foto siapa saja** (di chat, kontak, story, daftar anggota grup) untuk membuka profilnya: banner, foto, nama, bio, tombol kirim pesan.
- **Foto profil sendiri**: Profil > Edit profil > Ganti foto (geser untuk atur posisi, dipotong persegi).
- **Banner profil foto atau video**, rasio **16:9** (foto bisa digeser untuk atur posisi; video maksimal 20 MB).
- **Owner & Admin** bisa **Mute** (10 menit / 1 jam / 1 hari / permanen), **Kick**, **Banned**, dan **mengubah profil grup** (nama, deskripsi, foto, banner foto/video). Buka Info grup > Edit profil grup.
  - Owner bisa menjadikan orang lain **Admin** lewat profil orang itu. Admin hanya bisa memoderasi member biasa, tidak bisa memoderasi Owner atau Admin lain.
  - Mute: masih bisa baca, tidak bisa kirim. Banned: tidak bisa baca dan kirim. Kick: dikeluarkan, tapi bisa tekan **Gabung lagi**.
  - Aturan ini dijaga di database (RLS), bukan hanya di tampilan.

- **Lihat profil orang (stalk)**: ketuk foto/nama untuk melihat banner, bio, status/terakhir online, role, tanggal bergabung, jumlah pesan, media yang dikirim di grup, dan story aktif. Di HP tampil layar penuh.

## Deploy
1. Upload seluruh isi folder ini ke GitHub.
2. Import repository ke Vercel.
3. Framework Preset: Other. Build Command dan Output Directory dikosongkan.
4. Deploy.

## Catatan penting
- Login memakai username yang diubah menjadi email internal `username@muui.chat`, bukan nomor HP.
- Daftar dengan username **muui** untuk mendapat tag Owner.
- Supabase URL dan publishable key ada di `js/app.js`.
- Supabase Auth > Providers > Email aktif. Untuk daftar langsung tanpa konfirmasi email, matikan Confirm email.
- Storage: bucket `chat-files` dibuat otomatis oleh `supabase/update-v3.sql`.
- **Cara cepat: tempel seluruh isi `supabase/semua.sql` di SQL Editor lalu Run sekali** (isinya setup + v2 + v3 + v4).
- **Jalankan `supabase/update-v4.sql`** (setelah v2): Owner dikunci hanya untuk akun pembuat web (username `muui`, bisa diganti di file SQL), tidak ada yang bisa menjadi Owner lewat aplikasi. Juga menambah kolom `last_seen` untuk "terakhir online".
- **Nama masih "Pengguna"?** Jalankan `supabase/fix-nama.sql` dulu (kecil, aman, tidak ikut gagal kalau bagian lain error), lalu muat ulang website.
- **Cara cepat:** tempel seluruh isi `supabase/semua.sql` (gabungan setup + v2 + v3 + v4) ke Supabase > SQL Editor > New query, lalu Run sekali.
- **WAJIB jalankan `supabase/update-v2.sql`** (Supabase > SQL Editor > Run) agar nama orang lain terbaca, banner, role Admin, mute/banned/kick, dan edit profil grup berfungsi. Tanpa ini nama orang lain tetap tampil sebagai "Pengguna".
- **Jalankan `supabase/update-v3.sql`** untuk membuat bucket `chat-files` (publik) beserta izin upload. Ini memperbaiki error "Upload gagal, pastikan bucket chat-files sudah dibuat" untuk foto, file, foto profil, dan banner.
- **Jalankan `supabase/setup.sql`** (aman, memakai `IF NOT EXISTS`) agar kolom `display_name` dan `reply_to` (fitur balas) tersedia.
- Fitur grup dan chat pribadi membutuhkan policy RLS yang sesuai. Jangan matikan RLS sembarangan.


## Update v2.3 — perbaikan nama dan Owner

1. Buka Supabase Dashboard → SQL Editor.
2. Jalankan seluruh isi `supabase/fix-nama-v5.sql`.
3. Pastikan hasil verifikasi menampilkan username `muui` dengan role `owner`.
4. Deploy ulang folder project ini ke Vercel (termasuk `js/app.js`).

Setelah itu setiap pesan grup menampilkan nama profil dan label role. Ketuk nama/foto profil untuk membuka kartu profil; badge Owner emas tampil untuk semua anggota, bukan hanya pemilik akun. Pastikan akun pemilik memang terdaftar memakai username `muui`.


## Update v2.4 — perbaikan "Profil belum bisa dibaca"

Jika website menampilkan pesan "Profil belum bisa dibaca" atau "Nama belum tersedia":

1. Buka Supabase Dashboard → SQL Editor → New query.
2. Buka `supabase/fix-nama-v6.sql`, salin seluruh isinya, lalu tekan Run.
3. Pastikan hasil query menampilkan akun-akun dengan username masing-masing dan `muui` memiliki role `owner`.
4. Deploy ulang seluruh folder project v2.4 ke Vercel.
5. Di browser HP, muat ulang website. Jika masih memakai tampilan lama, tutup tab lalu buka kembali.

Perbaikan v2.4 juga menampilkan error Supabase yang sebenarnya jika akses tabel `profiles` gagal, agar masalah izin tidak lagi disamarkan sebagai nama yang hilang.


## Update v2.5 — super smooth + animasi Owner

**Performa (tidak patah-patah)**
- `backdrop-filter` blur hanya di navbar, header chat, dan kolom ketik. Kartu, bubble, dialog, dan toast tidak lagi memakai blur.
- Latar blob tanpa `filter: blur`, hanya bergerak di desktop.
- Animasi yang berat (box-shadow, background-position, filter) diganti atau dihapus. Sisanya hanya `transform` dan `opacity`.
- Pesan baru di chat tidak lagi membangun ulang semua bubble (render incremental + cache). Dari ±70 ms menjadi ±2 ms.
- Daftar pesan, kartu, dan scroll di-throttle. Animasi kartu hanya sekali saat tab dibuka.
- Scroll halus: mouse wheel di PC memakai easing (trackpad dan layar sentuh tetap native).
- Script dimuat `defer` supaya halaman tampil lebih cepat.

**Responsif**: HP kecil (≤380px), HP landscape, tablet (600–899px), laptop, dan layar lebar. Layar login tidak terpotong di HP pendek.

**Animasi Owner** (`js/owner-fx.js`): saat profil akun Owner dibuka, muncul pusaran gagak di bawah bulan purnama yang berubah merah, sinar emas, ledakan cahaya, lalu profil terbuka. Ketuk layar untuk melewati. Otomatis mati jika perangkat memakai "kurangi gerakan". Foto profil Owner juga punya aura emas-merah yang terus menyala.
