# startpage

Halaman New Tab pribadi untuk browser. Fiturnya:

1. **Foto** di samping menu, dipilih dari galeri foto yang pernah di-upload.
2. **Background** halaman, dipilih dari tiga wallpaper bawaan bergaya pixel art monokrom (Night City, Ridges, Lighthouse; tidak bisa dihapus) atau galeri background yang pernah di-upload. **Night City** adalah background default. Pilihan tampil sebagai kartu besar dengan nama file di bawahnya dan tanda centang di kartu yang aktif.
3. **Menu accordion** (maksimal 5 menu), masing-masing berisi maksimal 8 **shortcut link** yang bisa ditambah, diedit, dan dihapus. Selalu ada satu menu yang terbuka; menu paling kiri terbuka saat halaman dibuka.

Tombol pengaturan (ikon gear) muncul di atas foto saat foto di-hover atau difokus. Settings dibagi tiga kategori di sub menu sebelah kiri: **Photo** dan **Background** (upload atau pilih ulang gambar), serta **Menus** (tambah, ganti nama, hapus menu). Pindah kategori dengan klik atau tombol panah atas/bawah. Gambar yang di-upload tetap ada di galeri sampai dihapus lewat tombol X di thumbnail-nya (muncul saat hover atau fokus keyboard), atau sampai data situs/extension dihapus lewat pengaturan browser.

## Tech stack

| Kebutuhan | Pilihan | Alasan |
|---|---|---|
| Struktur & tampilan | HTML + CSS biasa | Dua fitur tidak butuh framework. Grid shortcut cukup pakai CSS Grid. |
| Logika | JavaScript biasa (`app.js`) | Hanya baca/tulis data dan tambah/hapus elemen DOM. Tanpa build step. |
| Simpan shortcut | `localStorage` (JSON) | Datanya kecil, cukup satu key. |
| Simpan foto & background | IndexedDB (sebagai `Blob`) | `localStorage` dibatasi sekitar 5MB dan hanya menyimpan string. Satu foto bisa melewati batas itu. |
| Pilih gambar | `<input type="file" accept="image/*">` | Bawaan browser. |
| Jadi halaman New Tab | Browser extension Manifest V3 (`chrome_url_overrides.newtab`) | Chrome tidak bisa memakai file lokal atau URL sebagai New Tab tanpa extension. |

Sengaja **tidak** dipakai: React/Vue, Vite/bundler, Tailwind, backend, database server.

## Struktur folder

```
startpage/
├── manifest.json   # konfigurasi extension
├── index.html      # markup halaman New Tab
├── style.css       # tampilan
├── app.js          # semua logika: foto, background, shortcut
├── wallpapers/     # 3 wallpaper bawaan, pixel art monokrom 2560×1440 (PNG grayscale)
└── README.md
```

Empat file kerja plus folder `wallpapers/`. Wallpaper bawaan digambar sendiri (bukan hasil unduhan), jadi aman di-commit. Dipilih sebagai id `builtin:<nama>` di `kv.background`, dan ditampilkan dengan `image-rendering: pixelated` supaya tepi pixel tetap tajam di ukuran layar apa pun. Tambah folder lain hanya kalau isinya memang bertambah.

## Isi tiap file

### `manifest.json`

```json
{
  "manifest_version": 3,
  "name": "Startpage",
  "version": "1.0.0",
  "chrome_url_overrides": { "newtab": "index.html" },
  "permissions": ["favicon", "unlimitedStorage"],
  "host_permissions": ["<all_urls>"]
}
```

`unlimitedStorage` membuat data extension tidak ikut dihapus otomatis oleh browser saat ruang disk menipis. `host_permissions: <all_urls>` mengizinkan halaman membaca HTML situs lain (tanpa izin ini browser memblokir pembacaan lintas situs), dipakai untuk mengambil nama dan ikon shortcut. `favicon` dipakai sebagai cadangan lewat `/_favicon/` (ikon yang sudah disimpan browser) selama ikon dari situs belum didapat. Kalau halaman dibuka sebagai file biasa (bukan extension), pencarian nama/ikon tidak jalan dan ikon diganti huruf pertama nama shortcut.

### `index.html`

- Elemen `<img>` untuk foto, plus tombol "Ganti foto" yang membuka `<input type="file">`.
- Daftar shortcut (`<ul>` berisi `<a href>`), tiap item punya tombol hapus.
- Form tambah shortcut: input **Nama** dan **URL**, masing-masing dengan `<label>`.
- Script dimuat dengan `<script src="app.js" defer></script>`.

> **Penting (aturan Manifest V3):** halaman extension melarang JavaScript inline. Jangan pakai `<script>...</script>` di dalam HTML atau atribut `onclick="..."`. Semua event dipasang lewat `addEventListener` di `app.js`.

### `style.css`

Layout foto dan grid shortcut. Pastikan tombol bisa dipakai dengan keyboard (fokus terlihat) dan grid tetap rapi di jendela sempit.

### `app.js`

Dibagi jadi dua bagian di satu file.

**Foto & background (IndexedDB)**

Database `startpage`, versi 2:

| Object store | Key | Value |
|---|---|---|
| `images` | angka otomatis (`autoIncrement`) | `{ kind: "photo" \| "background", blob: Blob }`, satu record per gambar yang di-upload |
| `kv` | `photo` / `background` | id gambar yang sedang dipakai. Tidak ada key `background` berarti Night City. |

Database versi 1 menyimpan satu `Blob` langsung di `kv.photo`. Saat upgrade ke versi 2, blob itu dipindah ke `images` dan `kv.photo` diganti id-nya, jadi foto lama tidak hilang.

Alurnya:
1. Saat halaman dibuka, baca semua gambar per `kind` dan id yang dipilih, tampilkan lewat `URL.createObjectURL(blob)`, lalu render galeri di Settings: kartu "Upload new", tiga wallpaper bawaan (khusus background), lalu upload dari yang terbaru. Foto yang belum ada menampilkan tombol "Choose a photo".
2. Upload: tambah record ke `images`, jadikan pilihan aktif, render ulang.
3. Hapus (tombol X): buang record dari `images`. Kalau yang dihapus sedang dipakai, background kembali ke Night City dan foto pindah ke foto terbaru yang tersisa (atau keadaan kosong kalau tidak ada lagi).
4. Klik thumbnail di galeri: simpan id-nya ke `kv`, render ulang. Object URL lama di-revoke setiap render ulang.
5. Kalau penyimpanan gagal, tampilkan pesan error. Jangan diam-diam gagal, karena user akan mengira gambarnya tersimpan.
6. `navigator.storage.persist()` dipanggil sekali supaya browser tidak menghapus data otomatis saat ruang disk menipis (extension sudah aman lewat `unlimitedStorage`).

**Shortcut (localStorage)**

Key: `menus`. Format value:

```json
[
  {
    "name": "College",
    "shortcuts": [
      { "name": "GitHub", "url": "https://github.com/", "icon": "https://github.githubassets.com/favicons/favicon.svg" },
      { "name": "YouTube", "url": "https://www.youtube.com/" }
    ]
  }
]
```

Alurnya:
1. Saat halaman dibuka, baca `menus`. Kalau kosong atau rusak, pakai isi bawaan dari DESIGN.md (College, Favourite, Design, Random). Render, lalu buka menu pertama (paling kiri).
2. **Shortcut**: tile "Add shortcut" muncul selama isi menu kurang dari 8. Tombol ⋮ di pojok tile (muncul saat hover/fokus) membuka form edit, yang juga punya tombol Remove. Di form, isi Link dulu: 600ms setelah berhenti mengetik, halaman mengambil situs itu (tanpa cookie, timeout 8 detik) lalu mengisi Name dari `og:site_name`, `application-name`, atau bagian terpendek `<title>`. Name yang diketik sendiri tidak ditimpa. Ikon dipilih dari `<link rel=icon>` / apple-touch-icon (SVG lebih dulu, lalu yang paling besar), cadangannya `/favicon.ico`. Kalau situs mengalihkan ke host lain (misalnya halaman login Google), isi halaman itu diabaikan: nama diambil dari alamat (Drive, Classroom) dan ikon dari `/favicon.ico` alamat aslinya. Ikon disimpan sebagai URL di field `icon`. Shortcut yang belum punya `icon` (termasuk isi bawaan) dicari sekali di latar belakang. Ikon yang gagal dimuat diganti huruf pertama nama. Validasi URL dulu (lihat di bawah), simpan, render ulang.
3. **Menu** (di Settings): tambah sampai 5, ganti nama, hapus. Menu terakhir tidak bisa dihapus karena harus selalu ada satu menu yang terbuka.
4. Klik menu yang sedang terbuka tidak menutupnya.

**Validasi URL (wajib)**

- Kalau user mengetik `github.com` tanpa skema, tambahkan `https://` di depannya.
- Parse dengan `new URL(input)`. Tolak kalau gagal di-parse.
- Hanya terima protokol `http:` dan `https:`. Ini mencegah `javascript:` atau skema lain masuk ke `href`.
- Isi nama ditampilkan dengan `textContent`, bukan `innerHTML`.

## Cara memasang (Chrome / Edge)

1. Buka `chrome://extensions` (atau `edge://extensions`).
2. Aktifkan **Developer mode**.
3. Klik **Load unpacked**, pilih folder `startpage/`.
4. Buka tab baru.

Setelah mengubah kode, klik tombol reload (↻) di kartu extension. Data foto dan shortcut tetap ada.

## Kapan data bertahan dan kapan hilang

Data **bertahan** saat:
- browser ditutup, komputer di-restart, tab ditutup, atau pindah ke website lain
- extension di-reload
- "Clear browsing data" dijalankan (data extension terpisah dari data website)

Data **hilang** saat:
- extension di-**remove** dari browser
- folder project dipindah lalu di-load ulang. ID extension unpacked bergantung pada lokasi folder, jadi ID baru berarti penyimpanan baru. Biarkan folder ini di tempatnya.
- dibuka di mode Incognito (penyimpanan terpisah dan dibuang saat jendela ditutup)

## Belum dikerjakan (tambahkan kalau dibutuhkan)

- **Export/import** foto dan shortcut ke file: kalau ingin aman dari extension terhapus atau pindah komputer.
- **Sinkron antar perangkat** lewat `chrome.storage.sync`: hanya untuk shortcut, karena kuotanya kecil (sekitar 100KB). Foto tetap lokal.
- **Urutan menu/shortcut** lewat drag and drop.
- **Firefox**: `chrome_url_overrides` juga didukung, tapi extension tanpa tanda tangan hanya bisa dimuat sementara lewat `about:debugging`.
