# Sistem Rekapitulasi Nominal — BJN TIMUR

Aplikasi web penginputan data nominal tingkat **Kelompok (29 akun)** dengan penjumlahan otomatis dan pemantauan real-time untuk tingkat **Desa (4 akun)** dan **Daerah (BJN TIMUR)**.

## Pilihan Cara Mengonlinekan dari GitHub

### Opsi 1: Hosting Full-Stack Real-Time Antar-Perangkat (Direkomendasikan)
Karena 29 Kelompok, 4 Desa, dan Admin Daerah mengakses dari HP/laptop yang berbeda dan membutuhkan sinkronisasi data real-time ke satu database pusat, deploy repositori GitHub ini ke layanan Node.js gratis/cloud seperti **Render**, **Railway**, **Koyeb**, atau **Cloud Run** (sudah tersedia `render.yaml` dan `Dockerfile`).

1. Upload proyek ini ke repositori GitHub Anda:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: Sistem Rekapitulasi BJN TIMUR"
   git branch -M main
   git remote add origin https://github.com/<USERNAME>/<NAMA-REPO>.git
   git push -u origin main
   ```
2. Di **Render** (atau **Railway** / **Koyeb**), pilih **New Web Service / Blueprint** lalu hubungkan ke repositori GitHub Anda:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Environment Variables** (opsional):
     - `NODE_ENV=production`
     - `SESSION_SECRET=<string-acak-minimal-32-karakter>`
     - `DAERAH_ADMIN_PASSCODE=<kata-sandi-admin-daerah>` (jika tidak diisi, Anda bisa membuatnya langsung lewat form Aktivasi Awal saat pertama kali membuka web)
     - `DATA_DIR=/data` (jika memasang persistent disk agar database SQLite tidak terhapus saat deploy ulang)

---

### Opsi 2: Deploy Otomatis ke GitHub Pages (`username.github.io`)
Repositori ini sudah dilengkapi workflow **`.github/workflows/deploy.yml`** untuk build & deploy otomatis ke GitHub Pages setiap kali Anda `git push` ke branch `main`.

1. Push repositori ke GitHub (langkah sama seperti di atas).
2. Buka **Settings → Pages** di repositori GitHub Anda, lalu pada bagian **Build and deployment → Source**, pilih **GitHub Actions**.
3. Setiap kali push ke `main`, GitHub Actions akan otomatis membangun `dist/` dan menerbitkan website ke `https://<USERNAME>.github.io/<NAMA-REPO>/`.

#### Menghubungkan GitHub Pages ke Backend Pusat (Agar Sinkron Antar-Perangkat)
Jika Anda ingin tampilan di **GitHub Pages** terhubung ke server backend (misal yang dideploy di Render/Railway/Cloud Run pada Opsi 1):
1. Pada server backend, isi environment variable:
   `CORS_ORIGIN=https://<USERNAME>.github.io`
2. Pada repositori GitHub, buka **Settings → Secrets and variables → Actions → Variables**, lalu tambahkan variable baru:
   - Name: `VITE_API_URL`
   - Value: `https://<alamat-backend-anda>` (tanpa garis miring di akhir)
3. Jalankan ulang workflow **Deploy to GitHub Pages** di tab **Actions**.

> **Catatan Mode Statis:** Jika GitHub Pages dibuka tanpa `VITE_API_URL`, aplikasi otomatis berjalan pada **Mode GitHub Pages Statis** menggunakan penyimpanan browser (`IndexedDB`) dan sinkronisasi antar-tab (`BroadcastChannel`). Untuk sinkronisasi lintas perangkat (HP kelompok ke laptop admin), gunakan Opsi 1 atau hubungkan `VITE_API_URL`.

## Menjalankan Secara Lokal
```bash
npm install
npm run dev
```
Aplikasi berjalan di `http://localhost:3000`.
