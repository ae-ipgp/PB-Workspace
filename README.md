# PB Workspace — IPG Kampus Kota Bharu

Aplikasi web untuk mengurus **Pentaksiran Berterusan**, peperiksaan, keputusan, kursus, kalendar dan dokumen kursus. Antaramuka Bahasa Melayu dan Inggeris, mod cerah/gelap, dan boleh digunakan tanpa internet.

Laman: <https://aepb-workspace.vercel.app>

## Ciri utama

| Halaman | Fungsi |
|---|---|
| Ringkasan | Kira detik peperiksaan, perkara yang perlu perhatian, beban 8 minggu, kemajuan kursus |
| Tugasan | Senarai atau papan, senarai semak, pautan, tarikh dan masa akhir, status siap/hantar |
| Kalendar | Tarikh akhir dan peperiksaan; eksport `.ics` ke kalendar telefon dengan peringatan |
| Peperiksaan | Tarikh, masa, dewan, pautan nota (contohnya Gemini Notebook) dan catatan |
| Kursus | Pensyarah, warna, kemajuan |
| Keputusan | Keputusan PPISMP dan PISMP setiap semester, PNGS/PNGK, pangkat/kelas, trend, ringkasan tahunan, kedudukan, slip (gambar/PDF) |
| Dokumen | Fail PB dan Maklumat Kursus, disegerakkan melalui Google Drive |
| Semester | Arkibkan semester tamat, lihat semula, pulihkan |

Juga: carian pantas (`Ctrl + K`), pemasa fokus 25/5, loceng peringatan, buat asal selepas padam, sandaran JSON.

## Sediakan sekali (pemilik laman)

Alamat Supabase, kunci *publishable* dan Google Client ID sudah ada dalam [`js/config.js`](js/config.js), jadi pengguna **hanya perlu log masuk**. Ketiga-tiga nilai ini memang nilai awam.

1. **Supabase → SQL Editor:** jalankan seluruh [`supabase.sql`](supabase.sql) (versi 4.1). Jalankan semula walaupun anda sudah menjalankan versi 4.0, jika tidak keputusan peperiksaan tidak disegerakkan. Data sedia ada kekal.
2. **Supabase → Authentication → Sign In / Providers → Google:** hidupkan, dan masukkan Client ID dalam ruangan *Client IDs*.
3. **Supabase → Authentication → URL Configuration:** *Site URL* = alamat laman.
4. **Google Cloud → Credentials → OAuth Client:** tambah `https://aepb-workspace.vercel.app` sebagai *Authorized JavaScript origin* (dan `http://localhost:5173` jika mahu mencuba di komputer). Hidupkan **Google Drive API**.
5. **Supaya Google Drive kekal disambungkan:**
   - Vercel → Project → Settings → Environment Variables: tambah `GOOGLE_CLIENT_SECRET` (daripada OAuth Client yang sama), kemudian *Redeploy*.
   - Google Cloud → OAuth consent screen (*Audience*): tukar status daripada *Testing* kepada **In production**. Dalam mod *Testing*, sambungan tamat selepas 7 hari.

> **Jangan sekali-kali** letak client secret atau kunci `service_role` dalam fail laman ini. Client secret hanya disimpan sebagai *environment variable* di Vercel. Keselamatan rekod bergantung pada Row Level Security dalam `supabase.sql`.
> Sesiapa boleh mendaftar akaun melainkan anda mematikan *Allow new users to sign up* dalam Supabase (buat selepas akaun anda wujud).

## Data disimpan di mana

| Data | Tempat | Penyegerakan |
|---|---|---|
| Kursus, tugasan, peperiksaan, keputusan, senarai dokumen, semester, nama | Pelayar + Supabase | Automatik selepas log masuk |
| Kandungan fail | Pelayar (IndexedDB) + Google Drive | Automatik semasa Google disambungkan |
| Tema, bahasa, peringatan | Peranti sahaja | — |

Had yang perlu diketahui:

- Google Drive kekal disambungkan jika langkah 5 dibuat; sambungan dibuat sekali pada setiap peranti dan diputuskan apabila anda log keluar. Tanpa langkah itu, akses tamat selepas kira-kira satu jam.
- Pemberitahuan pelayar muncul semasa aplikasi dibuka. Untuk peringatan ketika aplikasi ditutup, eksport kalendar.
- Log masuk pertama pada sesuatu peranti memerlukan internet.
- Angka PNGS/PNGK daripada slip, jika diisi, sentiasa digunakan berbanding kiraan aplikasi.

## Keputusan peperiksaan

Peraturan di [`js/config.js`](js/config.js) mengikut *Buku Panduan dan Syarat Penganugerahan Sijil/Diploma/Ijazah IPG* (IPGM, kemas kini Ogos 2024). Gred minimum lulus ialah C (2.00).

| Program | Semester | Pengambilan | Pangkat / kelas mengikut PNGK |
|---|---|---|---|
| PPISMP | 3 | Ogos 2025 – Julai 2026 | Cemerlang 3.75, Kepujian 3.25, Lulus 2.00 |
| PISMP | 12 | Ogos 2026 – Julai 2030 | Kelas Pertama 3.75, Kedua Atas 3.00, Kedua Bawah 2.00 |

Setiap tahun akademik: Semester I (Ogos – Disember), II (Januari – Mei), III (Jun – Julai). PNGK dikira berasingan bagi setiap program. Selepas ketiga-tiga semester PPISMP direkodkan, semester seterusnya ialah PISMP.

**Import keputusan** menambah semester daripada fail JSON (`"type": "pb-workspace-results"`) tanpa mengganti rekod lain; semester yang sudah ada dilangkau. Simpan fail keputusan dan slip di luar repositori ini kerana ia mengandungi maklumat peribadi.

## Pembangunan

Tiada langkah *build*; fail dihidangkan terus.

```
npm start      # http://localhost:5173
npm test       # ujian logik, terjemahan dan senarai fail luar talian
```

| Folder | Isi |
|---|---|
| `api/` | Fungsi Vercel yang mengekalkan sambungan Google Drive |
| `js/core/` | Logik tulen (data, keputusan, peringatan, kalendar, gabungan segerak) |
| `js/services/` | Supabase, Google Drive, fail, sandaran, pemberitahuan |
| `js/ui/`, `js/views/` | Komponen, borang dan halaman |
| `js/i18n/` | `ms.js` dan `en.js` — kunci mesti sama |
| `css/` | Reka bentuk |
| `tests/` | Ujian `node --test` |

Apabila menambah fail dalam `js/` atau `css/`, tambahkan ke senarai `SHELL` dalam `service-worker.js` dan naikkan nama `CACHE`.

## Penerbitan

Vercel menerbitkan cabang `main` repositori GitHub. Sebelum menerbitkan: eksport sandaran daripada setiap peranti, kemudian jalankan `supabase.sql`.
