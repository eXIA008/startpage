# startpage

Halaman New Tab pribadi untuk browser. Fiturnya:

1. **Foto** di samping menu, dipilih dari galeri foto yang pernah di-upload.
2. **Background** halaman, dipilih dari tiga wallpaper bawaan bergaya pixel art monokrom (Night City, Ridges, Lighthouse; tidak bisa dihapus) atau galeri background yang pernah di-upload. **Night City** adalah background default. Pilihan tampil sebagai kartu besar dengan nama file di bawahnya dan tanda centang di kartu yang aktif.
3. **Menu accordion** (maksimal 5 menu), masing-masing berisi maksimal 8 **shortcut link** yang bisa ditambah, diedit, dan dihapus. Selalu ada satu menu yang terbuka; menu paling kiri terbuka saat halaman dibuka.
4. **Bookmarks bar** dari Brave, tampil sebagai deretan chip di bawah foto dan menu, selalu sinkron dengan bookmark bar di browser. Hanya folder yang tampil; isinya terbuka sebagai dropdown.

Tombol pengaturan (ikon gear) muncul di atas foto saat foto di-hover atau difokus. Settings dibagi empat kategori di sub menu sebelah kiri: **Photo** dan **Background** (upload atau pilih ulang gambar), **Menus** (tambah, ganti nama, hapus menu), serta **Bookmarks** (ganti nama atau hapus folder bookmark bar beserta isinya, ganti nama, link, atau hapus bookmark di dalamnya). Pindah kategori dengan klik atau tombol panah atas/bawah. Gambar yang di-upload tetap ada di galeri sampai dihapus lewat tombol X di thumbnail-nya (muncul saat hover atau fokus keyboard), atau sampai data situs/extension dihapus lewat pengaturan browser.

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

Empat file kerja plus folder `wallpapers/`. Wallpaper bawaan digambar sendiri (bukan hasil unduhan), jadi aman di-commit. Dipilih sebagai id `builtin:<nama>` di `kv.background`, dan ditampilkan dengan `image-rendering: pixelated` supaya tepi pixel tetap tajam di ukuran layar apa pun. Properti itu diturunkan ke elemen anak, jadi semua elemen di dalam `body` dikembalikan ke `auto`: foto, ikon, dan upload tetap halus. Tambah folder lain hanya kalau isinya memang bertambah.

## Isi tiap file

### `manifest.json`

```json
{
  "manifest_version": 3,
  "name": "Startpage",
  "version": "1.0.0",
  "chrome_url_overrides": { "newtab": "index.html" },
  "permissions": ["bookmarks", "favicon", "unlimitedStorage"],
  "host_permissions": ["<all_urls>"]
}
```

`unlimitedStorage` membuat data extension tidak ikut dihapus otomatis oleh browser saat ruang disk menipis. `host_permissions: <all_urls>` mengizinkan halaman membaca HTML situs lain (tanpa izin ini browser memblokir pembacaan lintas situs), dipakai untuk mengambil ikon shortcut. `favicon` dipakai sebagai cadangan lewat `/_favicon/` (ikon yang sudah disimpan browser) selama ikon dari situs belum didapat. Kalau halaman dibuka sebagai file biasa (bukan extension), pencarian ikon tidak jalan dan ikon diganti huruf pertama nama shortcut. `bookmarks` dipakai untuk membaca bookmark bar dan, lewat Settings > Bookmarks, mengubah atau menghapus folder dan bookmark di dalamnya. Halaman tidak pernah mengubah bookmark tanpa aksi dari pengguna.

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
2. **Shortcut**: tile "Add shortcut" muncul selama isi menu kurang dari 8. Tombol ⋮ di pojok tile (muncul saat hover/fokus) membuka form edit, yang juga punya tombol Remove. Name dan Link diisi manual; tombol Save baru aktif setelah keduanya terisi. Setelah disimpan, ikon diambil dari situs di latar belakang (tanpa cookie, timeout 8 detik). Ikon dipilih dari `<link rel=icon>` / apple-touch-icon (SVG lebih dulu, lalu yang paling besar), cadangannya `/favicon.ico`. Kalau situs mengalihkan ke host lain (misalnya halaman login Google), isi halaman itu diabaikan: nama diambil dari alamat (Drive, Classroom) dan ikon dari `/favicon.ico` alamat aslinya. Ikon disimpan sebagai URL di field `icon`. Shortcut yang belum punya `icon` (termasuk isi bawaan) dicari sekali di latar belakang. Urutan cadangan ikon: ikon dari situs, lalu ikon yang sudah disimpan browser (`/_favicon/`, hanya kalau bukan ikon placeholder bawaan browser), lalu huruf pertama nama. Ikon ditampilkan monokrom (abu-abu lalu dibalik jadi putih) supaya cocok dengan tema. Validasi URL dulu (lihat di bawah), simpan, render ulang.
3. **Menu** (di Settings): tambah sampai 5, ganti nama, hapus. Menu terakhir tidak bisa dihapus karena harus selalu ada satu menu yang terbuka.
4. Klik menu yang sedang terbuka tidak menutupnya.

**Validasi URL (wajib)**

- Kalau user mengetik `github.com` tanpa skema, tambahkan `https://` di depannya.
- Parse dengan `new URL(input)`. Tolak kalau gagal di-parse.
- Hanya terima protokol `http:` dan `https:`. Ini mencegah `javascript:` atau skema lain masuk ke `href`.
- Isi nama ditampilkan dengan `textContent`, bukan `innerHTML`.
- URL yang berisi username/password (`https://google.com@evil.com`) ditolak, karena tujuannya sebenarnya host setelah `@`. Panjang maksimal 2048 karakter.

**Bookmarks bar**

- Dibaca dengan `chrome.bookmarks.getTree()`; folder bookmark bar dicari lewat `folderType === "bookmarks-bar"` (cadangan: anak pertama dari root).
- Hanya folder di bookmark bar yang tampil sebagai chip; link yang langsung ada di bar tidak ditampilkan. Link di dalam folder tetap muncul di dropdown-nya.
- Hanya bookmark http/https yang ditampilkan (lewat `normalizeUrl()`), jadi bookmarklet `javascript:` dan link `brave://` dilewati. Judul dibersihkan dengan `cleanText()` dan ditampilkan sebagai teks.
- Folder memakai Popover API (`popover="auto"`): tutup dengan Esc atau klik di luar. Posisi menempel ke tombolnya dengan CSS anchor positioning dan pindah ke atas kalau ruang di bawah tidak cukup. Subfolder tampil sebagai judul kecil di dalam dropdown (maks 3 tingkat).
- Bar dirender ulang otomatis saat bookmark ditambah, dihapus, diubah, atau dipindah (`chrome.bookmarks.on*`).
- Settings > Bookmarks menampilkan folder bookmark bar (subfolder bertingkat, link lepas di bar tidak ikut). Nama folder/bookmark dan link disimpan dengan `chrome.bookmarks.update()` saat Enter ditekan atau field ditinggalkan; nama dibersihkan dengan `cleanText()` (kosong = kembali ke nama lama), link harus lolos `normalizeUrl()`. Hapus memakai `remove()` untuk bookmark dan `removeTree()` untuk folder, selalu lewat konfirmasi yang menyebut jumlah bookmark di dalam folder. Semua perubahan langsung terlihat di bookmark bar browser. Daftar ikut diperbarui saat bookmark berubah dari luar, kecuali field yang sedang diketik dan belum disimpan.
- Bar diposisikan absolute di bawah foto dan menu, jadi tidak menggeser posisi tengah halaman. Ikon diambil dari ikon yang disimpan browser (`/_favicon/`), monokrom seperti tile.

**Keamanan input (semua dicek ulang)**

- **Teks** (nama shortcut maks 24, nama menu maks 12, nama file maks 80): karakter kontrol, karakter tak terlihat, dan karakter arah teks (misalnya U+202E yang membalik tampilan teks) dibuang lewat `cleanText()`. Semua teks tetap ditampilkan dengan `textContent`.
- **Data tersimpan**: `menus` dari localStorage dicek ulang setiap halaman dibuka (`sanitizeMenus()`): maks 5 menu dan 8 shortcut, URL lewat `normalizeUrl()`, ikon lewat `safeIconUrl()` (hanya http/https atau `data:image/...` kecil). Entri yang tidak lolos dibuang, jadi data yang diubah dari luar tidak bisa memasukkan `javascript:` ke `href`.
- **Gambar upload**: jenis file ditentukan dari isi byte pertamanya (magic bytes), bukan dari nama file atau tipe yang dilaporkan browser. Hanya PNG, JPEG, GIF, WebP, AVIF, dan BMP yang diterima, maks 25 MB. SVG dan HTML ditolak, karena SVG bisa berisi script yang jalan kalau gambarnya dibuka di tab sendiri. Blob disimpan ulang dengan tipe hasil deteksi, dan gambar dari IndexedDB dicek ulang sebelum ditampilkan.
- **Halaman situs** untuk mencari ikon dibaca dengan `DOMParser`, yang tidak menjalankan script dan tidak memuat gambar; hanya atribut `href` ikon yang diambil.
- **Content-Security-Policy** di `manifest.json`: `script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`. Script inline dan script dari luar tidak bisa jalan.
- Link shortcut dibuka dengan `rel="noopener noreferrer"`, dan ikon dimuat dengan `referrerPolicy: no-referrer`.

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
