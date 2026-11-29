# Revisi Dhitya Chapter 18: Halaman Pemilik `/dashboard`, Optimasi Performa & Framing HP

Pembaruan ini memisahkan seluruh fitur pemilik ke alamat khusus **`/dashboard`** agar tampilan tamu 100% bersih, memperbaiki komposisi kamera 3D di layar ponsel agar kue dan seluruh balon terlihat utuh, memangkas beban grafis 3D secara drastis agar berjalan ringan tanpa patah-patah, membatasi tampilan meja menjadi maksimal **20 kado 3D terbaru**, serta melengkapi fitur **hapus kado langsung dengan PIN**.

---

## Keputusan & Konfirmasi Pengguna

> [!IMPORTANT]
> Seluruh arahan dan pilihan dari sesi tanya-jawab telah dikunci dalam rencana revisi ini.

- **Akses Pemilik Terpisah (`/dashboard`)**: Tombol *Dashboard*, *Studio Lagu*, dan *Ganti Lagu* dihilangkan total dari halaman utama tamu. Pemilik mengakses seluruh pengelolaan langsung lewat URL `/dashboard`.
- **PIN Satu Kali Buat & Terkunci Permanen**: Pada kunjungan pertama ke `/dashboard`, Dhitya mengatur PIN rahasia sendiri. Begitu PIN tersimpan di server, halaman pendaftaran PIN langsung tertutup permanen sehingga orang lain tidak dapat membuat ulang atau mengganti PIN.
- **Batas 20 Kado 3D di Panggung**: Meja kue menampilkan maksimal **20 kado 3D terbaru** dalam dua cincin rapi agar HP tetap ringan, sementara seluruh ucapan lain tetap tersimpan lengkap di Dinding Ucapan dan Dashboard.
- **Hapus Kado Langsung dengan PIN + Opsi Hapus Permanen Google**: Tombol hapus kado di `/dashboard` langsung bekerja hanya dengan PIN pemilik (langsung hilang dari panggung 3D, Dinding Ucapan, dan statistik semua pengunjung), disertai opsi tautkan akun Google pemilik apabila ingin menghapus dokumen secara permanen di Firebase Firestore.

---

## 1. Gambaran Umum Perubahan

- **Tampilan Tamu Bersih Total**: Pengunjung di halaman utama (`/`) hanya melihat panggung 3D, narator chibi interaktif, Dinding Ucapan, tombol Kirim Ucapan, serta kontrol hiburan (*Tiup Lilin, Kembang Api, Putar Lagu, Reset Kamera, Mode Bersih*).
- **Ruang Pemilik Khusus (`/dashboard`)**: Halaman penuh layar khusus Dhitya dengan gerbang PIN rahasia untuk melihat statistik kumulatif, mencari/mengekspor/menghapus riwayat kado, mengaktifkan notifikasi browser, dan mengganti lagu ulang tahun (unggah MP3 atau tempel tautan audio).
- **Lancar & Proporsional di Ponsel**: Framing kamera adaptif untuk layar vertikal (*portrait*) dan optimasi besar-besaran pada *draw calls*, material, dan bayangan 3D agar mulus bahkan di HP kelas menengah.

---

## 2. Pengalaman Pengguna & Perbaikan Visual

### Framing Mobile & Tata Letak Responsif

- **Kamera Adaptif Rasio Layar**: Saat dibuka di HP berorientasi vertikal (*portrait*), jarak kamera otomatis mundur secara halus dan titik pandang sedikit disesuaikan sehingga **kue 3 tingkat, keenam balon pastel di kiri-kanan, dan lingkaran kado 3D** seluruhnya masuk dalam layar tanpa ada yang terpotong.
- **Proporsi HUD Mobile**: Tajuk atas dan narator chibi diberi ukuran lebih ringkas pada layar kecil agar panggung 3D di bagian tengah selalu lapang dan nyaman diputar dengan satu jari.
- **Batas 20 Kado 3D (2 Cincin Rapi)**:
  - Cincin dalam memuat 8 kado (radius `3.45`) dan cincin luar memuat 12 kado (radius `4.75`) untuk total **20 kado 3D terbaru** yang tampil bersamaan.
  - Jika ucapan ke-21 dan seterusnya masuk, panggung otomatis menampilkan 20 kado paling baru secara *real-time*, sedangkan seluruh daftar lengkap tetap dapat dibaca di Dinding Ucapan dan dianalisis pada statistik kumulatif `/dashboard`.

### Optimasi Performa 3D (Anti Patah-Patah)

- **Penggabungan Geometri (`InstancedMesh`)**: Ratusan detail kecil pada kue (mutiara buttercream, tetesan glaze, dan taburan dragee) digabung menjadi hanya **3 `InstancedMesh`**, memangkas beban *draw calls* kue dari >120 menjadi di bawah 15.
- **Material & Bayangan Ringan**:
  - Menghapus kalkulasi *real-time shadow map* GPU yang berat di HP karena panggung dan setiap kado sudah memiliki bayangan kontak (*contact shadow*) radial yang lembut dan nyaris tanpa biaya GPU.
  - Mengganti material `MeshPhysicalMaterial` (`clearcoat`) yang mahal dengan `MeshStandardMaterial` bersama (*material pooling*) dan menurunkan kepadatan segmen geometri tanpa mengurangi kehalusan visual.
- **Partikel & Resolusi Cerdas**:
  - Menggunakan *geometry & material pool* bersama untuk konfeti kembang api sehingga tidak memicu *garbage collection* saat pengguna mengetuk layar berulang kali.
  - Menggerakkan partikel debu dengan rotasi grup tunggal alih-alih menulis ulang ratusan titik tiap frame.
  - Menyesuaikan batas `devicePixelRatio` khusus perangkat mobile (`<= 1.25`) agar piksel yang dirender tidak membebani GPU ponsel.

---

## 3. Keputusan Produk & Keamanan

- **Penguncian PIN Sekali Atur**:
  - *Pendekatan*: Status PIN dicek di sisi server sebelum form tampil. Begitu PIN perdana dibuat dan di-hash dengan `scrypt` (atau jika `DASHBOARD_PIN` diatur di Secrets), endpoint pembuatan PIN otomatis menolak segala permintaan `setup` berikutnya.
  - *Alasan*: Menjamin tidak ada pengunjung lain yang dapat mereset atau mengambil alih PIN setelah Dhitya mengaturnya pertama kali.
- **Hapus Kado Dual-Mode (PIN Langsung + Google Permanen)**:
  - *Pendekatan*: Saat Dhitya menekan tombol **Hapus** di `/dashboard`, server (terverifikasi token Bearer PIN) langsung menandai ID kado tersebut sebagai dihapus sehingga seketika lenyap dari panggung 3D, Dinding Ucapan, dan seluruh pengunjung. Jika akun Google pemilik juga tertaut, dokumen ikut dihapus permanen dari koleksi Firestore.
  - *Alasan*: Dhitya bisa langsung membersihkan kado kapan saja cukup dengan PIN tanpa hambatan login tambahan, sambil tetap mempertahankan aturan keamanan Firestore yang ketat.

---

## 4. Arsitektur Teknis & Alur Data *(Referensi Teknis)*

### Diagram Rute & Aliran Moderasi

```text
┌────────────────────────────────────┐     ┌────────────────────────────────────────┐
│   Halaman Utama Tamu  ( / )        │     │   Halaman Pemilik  ( /dashboard )      │
│ • Zero tombol admin / ganti lagu   │     │ • Layar PIN (Buat 1× → Kunci Permanen) │
│ • Panggung 3D Ringan (Instanced)   │     │ • Statistik Kumulatif & Riwayat Kado   │
│ • Kamera Adaptif Portrait HP       │     │ • Tombol Hapus Kado (PIN / +Google)    │
│ • Maks. 20 Kado 3D Terbaru         │     │ • Studio Lagu (Upload MP3 / Link URL)  │
└─────────────────┬──────────────────┘     └───────────────────┬────────────────────┘
                  │                                            │
                  │ Firestore onSnapshot                       │ Bearer PIN Token
                  │ + Filter ID Terhapus                       │
                  ▼                                            ▼
┌────────────────────────────────────┐     ┌────────────────────────────────────────┐
│   Firebase Firestore (`wishes`)    │     │   Next.js Server API                   │
│ • Real-time ucapan & kado asli     │     │ • Verifikasi & Kunci PIN (`scrypt`)    │
│ • Hapus permanen via Google Owner  │     │ • Daftar Kado Dihapus (Moderasi PIN)   │
└────────────────────────────────────┘     │ • Konfigurasi & Stream File Lagu MP3   │
                                           └────────────────────────────────────────┘
```

### Pemetaan Interaksi Utama

- **Buka `/`** → Memuat panggung 3D ringan + kamera adaptif layar + menyaring ucapan real-time terhadap daftar kado yang telah dihapus pemilik → Menampilkan maksimal 20 kado 3D terbaru di sekitar kue dan seluruh ucapan aktif di Dinding Ucapan.
- **Buka `/dashboard`** → Mengecek status PIN ke server → Jika belum ada PIN, tampilkan form buat PIN perdana (terkunci permanen setelah disimpan); jika sudah ada, tampilkan form login PIN → Masuk ke ruang kerja Statistik, Riwayat Kado (dengan konfirmasi & tombol hapus langsung), dan Studio Lagu.
- **Klik Hapus Kado di `/dashboard`** → Kirim permintaan terverifikasi Bearer PIN ke API moderasi server (dan jika akun Google pemilik terhubung, jalankan juga hapus permanen Firestore) → Kado langsung terhapus dari riwayat, statistik, dan panggung 3D.

### Perlindungan Keamanan

- **PIN Terkunci Satu Kali Atur**: Endpoint pembuatan PIN menolak semua permintaan ulang begitu hash PIN pertama tersimpan di server.
- **Aksi Hapus & Ganti Lagu Terverifikasi Server**: Seluruh perubahan daftar kado terhapus maupun unggahan lagu wajib menyertakan token sesi Bearer yang ditandatangani di server.
- **Aturan Firestore Tetap Terjaga**: Koleksi database publik tetap menerapkan validasi ketat dan penghapusan langsung di cloud hanya diizinkan bagi akun pemilik terverifikasi.
