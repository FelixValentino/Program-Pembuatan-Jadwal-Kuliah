# SIM Akademik — React + Vite + Supabase

Migrasi frontend dari program PHP penyusunan jadwal kuliah. Aplikasi ini menyediakan login, alur kerja berdasarkan peran, impor Excel/CSV, pengisian dosen, konfirmasi BPAP, persetujuan Dekan, pengaturan ruang/hari/jam, pemeriksaan bentrok, dan tampilan jadwal dosen.

## 1. Persiapan lokal

Pastikan Node.js versi LTS terpasang.

```bash
npm install
cp .env.example .env
```

Isi `.env` dengan nilai dari Supabase Dashboard → Project Settings → API:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

Gunakan **anon/publishable key**, bukan `service_role` atau secret key.

Jalankan:

```bash
npm run dev
```

Untuk menguji hasil build:

```bash
npm run build
npm run preview
```

## 2. Setup Supabase

1. Buat project di Supabase.
2. Buka SQL Editor.
3. Jalankan seluruh isi `supabase/schema.sql`.
4. Buka Authentication → Providers, pastikan Email aktif.
5. Buat akun pengguna melalui Authentication → Users (email dan password).
6. Salin UUID tiap akun, lalu tambahkan profilnya ke tabel `profiles` melalui Table Editor atau SQL Editor.

Contoh:

```sql
insert into public.profiles(id, username, nama, role, dosen_id)
values
('UUID-AKUN-REKTOR', 'rektor', 'Rektor', 'rektor', null),
('UUID-AKUN-MKU', 'mku', 'Admin MKU', 'mku', null),
('UUID-AKUN-BPAP', 'bpap', 'Admin BPAP', 'bpap', null),
('UUID-AKUN-KAPRODI', 'kaprodi', 'Kaprodi Informatika', 'kaprodi', null),
('UUID-AKUN-DEKAN', 'dekan', 'Dekan', 'dekan', null);
```

Untuk akun dosen, isi `dosen_id` dengan ID dosen yang sesuai dari tabel `dosen`, misalnya:

```sql
insert into public.profiles(id, username, nama, role, dosen_id)
values ('UUID-AKUN-DOSEN', 'dosen1', 'Prya Artha Widjaya, S.T., MIT', 'dosen', 3);
```

Pembuatan akun dilakukan satu per satu di Supabase Auth agar password ditangani oleh Supabase Authentication. Jangan memasukkan password ke tabel `profiles`.

## 3. Alur penggunaan

- **Rektor:** buat periode dan unggah file Excel/CSV, lalu kirim ke MKU.
- **MKU:** pilih dosen untuk mata kuliah berjenis MKU, simpan, lalu kirim ke BPAP.
- **BPAP:** konfirmasi dan teruskan ke Kaprodi.
- **Kaprodi:** pilih dosen untuk mata kuliah Prodi, lalu kirim ke Dekan.
- **Dekan:** setujui dan teruskan ke BPAP.
- **BPAP:** tentukan hari, jam, dan ruang. Simpan untuk memeriksa bentrok atau terbitkan jadwal.
- **Dosen:** hanya melihat jadwal terbit yang ditugaskan ke akun dosen tersebut.

## 4. Format Excel/CSV

Baris header harus memuat `Nama Mata Kuliah`. Header yang dikenali:

| Kolom | Nama header yang dikenali |
|---|---|
| Kode | KMK, KDM, Kode MK, Kode |
| Nama MK | Nama Mata Kuliah |
| Kelas | Kelas, Kls |
| SKS | SKS |
| Semester | SMT, Semester |
| Kurikulum | Kurikulum |
| Program Studi | Prodi |
| Jumlah mahasiswa | Perkiraan Jumlah Mhs, Jumlah Mhs |
| Angkatan | Angkatan |
| Jenis | Jenis |

Jika kolom Jenis kosong, kode yang diawali `MU` dianggap MKU; selain itu dianggap Prodi.

## 5. Deploy ke Vercel

1. Push folder project ke GitHub.
2. Di Vercel pilih **Add New → Project**, lalu import repository.
3. Framework preset: Vite (biasanya terdeteksi otomatis).
4. Tambahkan Environment Variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Klik Deploy.

Build command: `npm run build`  
Output directory: `dist`

## Catatan penting sebelum dipakai produksi

- SQL RLS adalah baseline awal untuk prototipe dan wajib diuji dengan akun dari setiap peran sebelum digunakan sungguhan. Untuk produksi, pindahkan perpindahan tahap dan validasi bentrok ke PostgreSQL RPC/transaction agar perubahan beberapa baris tidak berjalan setengah jika terjadi error.
- Kebijakan saat ini belum membatasi perubahan kolom secara granular pada baris jadwal; penguatan kebijakan kolom atau RPC terotorisasi disarankan sebelum aplikasi dipakai secara resmi.
- Tanda tangan Dekan pada versi awal ini berupa pencatatan nama dan waktu persetujuan, bukan tanda tangan digital tersertifikasi.
- Validasi bentrok pada UI adalah pemeriksaan awal. Tambahkan validasi server-side/database agar tetap aman saat beberapa pengguna mengubah jadwal bersamaan.
- Buat akun dan profil secara aman. Jangan pernah menaruh Supabase service-role key di frontend atau repository publik.
