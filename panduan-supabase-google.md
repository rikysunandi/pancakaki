# Panduan penyiapan Supabase dan login Google

Panduan ini menyiapkan database dan login untuk Pancakaki. Semua langkah memakai paket gratis. Dokumentasi yang dirujuk tidak menyebutkan syarat kartu pembayaran. Bila suatu halaman meminta kartu atau menawarkan paket berbayar, jangan lanjutkan.

Langkah diperiksa terhadap dokumentasi resmi pada 28 Desember 2026. Nama menu dapat berubah sewaktu-waktu.

**Urutannya:** Supabase → Google → kembali ke Supabase → berkas `.env.local`.

## Sebelum mulai

Siapkan:

- [ ] Satu akun Google yang emailnya rutin Anda baca. Peringatan jeda dari Supabase akan dikirim ke email akun Supabase Anda.
- [ ] Pengelola kata sandi untuk menyimpan kata sandi database dan Client Secret.
- [ ] Username GitHub Anda. Bila belum punya, langkah yang memerlukannya dapat diisi belakangan.

Ganti dua penanda berikut saat menemukannya di panduan ini:

| Penanda | Isi dengan | Contoh |
|---|---|---|
| `USERNAME` | Username GitHub Anda, huruf kecil | `rikysunandi` |
| `KODE-PROYEK` | Kode proyek Supabase, terlihat di alamat dashboard | `abcdefghijklmnop` |

## Bagian 1. Buat proyek Supabase

1. Buka <https://supabase.com/dashboard>, lalu daftar atau masuk.
2. Bila diminta membuat organisasi, isi nama bebas dan pilih paket **Free**.
3. Buat proyek baru dengan isian berikut:

   | Isian | Nilai |
   |---|---|
   | Nama proyek | `pancakaki` |
   | Kata sandi database | Buat yang acak, simpan di pengelola kata sandi |
   | Region | **Southeast Asia (Singapore)** |

   Region [tidak dapat diubah](https://supabase.com/docs/guides/platform/regions) setelah proyek dibuat, jadi periksa sekali lagi.
4. Bila ada pilihan untuk mengaktifkan Row Level Security (RLS) otomatis pada tabel baru, aktifkan.
5. Tunggu sampai proyek siap.

Jangan membuat tabel apa pun. Tabel dan aturan aksesnya akan dibuat lewat berkas migrasi.

## Bagian 2. Salin alamat callback

1. Buka [halaman provider Google di Supabase](https://supabase.com/dashboard/project/_/auth/providers?provider=Google) dan pilih proyek `pancakaki`.
2. Salin alamat callback yang tampil. Bentuknya biasanya seperti ini:

   ```text
   https://KODE-PROYEK.supabase.co/auth/v1/callback
   ```

3. Biarkan tab ini terbuka. Anda akan kembali ke sini di Bagian 4.

## Bagian 3. Siapkan login di Google

### 3a. Buat proyek

1. Buka <https://console.cloud.google.com> dengan akun Google Anda.
2. Buat proyek baru bernama `pancakaki`, lalu pastikan proyek itu yang sedang terpilih.

Google mungkin menawarkan uji coba gratis atau penagihan. Abaikan, karena tidak diperlukan untuk panduan ini.

### 3b. Isi identitas aplikasi

Buka [Google Auth Platform](https://console.cloud.google.com/auth/overview). Bila diminta, mulai penyiapannya, lalu isi:

| Isian | Nilai |
|---|---|
| App name | `Pancakaki` |
| User support email | Email Anda |
| Audience / User type | **External** |
| Developer contact information | Email Anda |
| App logo | Kosongkan, karena logo dapat memicu verifikasi |

### 3c. Periksa akses data

Buka **Data Access**. Pastikan hanya tiga scope berikut yang tercantum. Tambahkan `openid` secara manual bila belum ada:

- `openid`
- `.../auth/userinfo.email`
- `.../auth/userinfo.profile`

Jangan menambah scope lain. Scope sensitif memerlukan pemeriksaan Google yang bisa lama.

### 3d. Biarkan berstatus Testing

Di halaman **Audience**, biarkan statusnya **Testing** selama prototipe. Menurut [Google](https://support.google.com/cloud/answer/15549945), aplikasi yang hanya memakai tiga scope tadi tidak perlu mendaftarkan pengguna uji, dan izinnya tidak kedaluwarsa setelah 7 hari. Status ini ditinjau lagi sebelum rilis.

### 3e. Buat Client ID

1. Buka **Clients**, lalu buat client baru.
2. Pilih jenis aplikasi **Web application** dan beri nama `Pancakaki Web`.
3. Di **Authorized JavaScript origins**, tambahkan:

   ```text
   http://localhost:5173
   ```

   ```text
   https://rikysunandi.github.io
   ```

   Tulis tanpa `/pancakaki` dan tanpa garis miring di akhir.
4. Di **Authorized redirect URIs**, tempel alamat callback dari Bagian 2.
5. Klik **Create**.
6. Simpan **Client ID** dan **Client Secret** di pengelola kata sandi.

Bila Google meminta domainnya didaftarkan lebih dulu, tambahkan domain yang disebut dalam pesan itu di **Branding → Authorized domains**.

## Bagian 4. Hubungkan Google ke Supabase

1. Kembali ke tab Supabase dari Bagian 2.
2. Aktifkan provider Google.
3. Tempel Client ID dan Client Secret, lalu simpan.
4. Di daftar provider yang sama, matikan **Email**, karena Pancakaki hanya memakai Google.
5. Buka [URL Configuration](https://supabase.com/dashboard/project/_/auth/url-configuration) dan isi:

   | Isian | Nilai |
   |---|---|
   | Site URL | `https://rikysunandi.github.io/pancakaki/` |
   | Redirect URLs | `http://localhost:5173/pancakaki/` |
   | Redirect URLs | `https://rikysunandi.github.io/pancakaki/` |

   Garis miring di akhir harus ada. Bila username GitHub belum ada, isi Site URL dengan alamat localhost untuk sementara.

## Bagian 5. Simpan alamat dan kunci publik

1. Buka [Settings → API Keys](https://supabase.com/dashboard/project/_/settings/api-keys/) dan salin **publishable key**, yang diawali `sb_publishable_`.
2. Di folder proyek `D:\Development\pancakaki`, buat berkas bernama `.env.local` dengan isi berikut:

   ```text
   VITE_SUPABASE_URL=https://KODE-PROYEK.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

Berkas ini sudah dikecualikan dari Git.

### Mana yang boleh dibagikan?

| Data | Boleh ada di aplikasi web? | Simpan di |
|---|---|---|
| Alamat proyek Supabase | Ya | `.env.local` |
| Publishable key (`sb_publishable_...`) | Ya, selama RLS aktif di semua tabel | `.env.local` |
| Client ID Google | Ya | Dashboard Supabase |
| Client Secret Google | **Tidak** | Dashboard Supabase dan pengelola kata sandi |
| Secret key (`sb_secret_...`) atau `service_role` | **Tidak**, karena melewati semua aturan akses | Tidak perlu disalin |
| Kata sandi database | **Tidak** | Pengelola kata sandi |

Jangan mengirim data bertanda **Tidak** lewat chat, email, atau GitHub. Bila terlanjur bocor, segera ganti dari dashboard asalnya.

## Bagian 6. Pasang tabel database

Berkas SQL ada di folder `supabase/migrations` dan harus dijalankan berurutan, masing-masing satu kali:

| Urutan | Berkas | Isi |
|---|---|---|
| 1 | `20261230000000_pohon_pertama.sql` | Pohon, anggota, dan hubungan |
| 2 | `20261230010000_profil_dan_pemulihan.sql` | Profil lengkap, data pribadi, hapus dan pulihkan, cadangan |
| 3 | `20261230020000_foto.sql` | Bucket foto privat dan aturan aksesnya |

Untuk setiap berkas:

1. Buka berkasnya, lalu salin seluruh isinya.
2. Buka [SQL Editor](https://supabase.com/dashboard/project/_/sql/new) dan pilih proyek `pancakaki`.
3. Tempel, lalu klik **Run**.
4. Hasil yang benar adalah pesan sukses tanpa baris data.

Bila muncul galat, tidak ada yang tersimpan karena seluruh perubahan dalam berkas itu dibatalkan bersama.

## Daftar periksa

- [ ] Proyek Supabase aktif di region Singapore dengan paket Free.
- [ ] Alamat callback di Google sama persis dengan yang ada di Supabase.
- [ ] Provider Google di Supabase sudah aktif dan tersimpan.
- [ ] Redirect URLs memuat alamat localhost dan GitHub Pages.
- [ ] `.env.local` berisi alamat proyek dan publishable key.

Login baru dapat diuji setelah kode login dibuat pada langkah berikutnya.

## Bila ada masalah saat login diuji

| Gejala | Kemungkinan penyebab |
|---|---|
| Google menampilkan `redirect_uri_mismatch` | Alamat callback di **Clients** berbeda, walau hanya satu karakter. Salin ulang dari Supabase |
| Setelah login, Anda dibawa ke alamat yang salah | Alamat tujuan belum terdaftar di Redirect URLs, sehingga Supabase memakai Site URL |
| Pesan bahwa provider belum aktif | Provider Google di Supabase belum diaktifkan atau belum disimpan |
| Layar Google menampilkan alamat `supabase.co`, bukan "Pancakaki" | Wajar. Nama aplikasi baru tampil setelah verifikasi merek oleh Google |
| Perubahan di Google belum berpengaruh | Tunggu beberapa menit, lalu coba lagi |

## Sumber

- [Login dengan Google di Supabase](https://supabase.com/docs/guides/auth/social-login/auth-google)
- [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
- [API keys](https://supabase.com/docs/guides/getting-started/api-keys)
- [Audience](https://support.google.com/cloud/answer/15549945) dan [Branding](https://support.google.com/cloud/answer/15549049) di Google Auth Platform
