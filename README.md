# startpage

Halaman New Tab pribadi untuk browser. Fiturnya:

1. **Foto** di samping menu, dipilih dari galeri foto yang pernah di-upload.
2. **Background** halaman, dipilih dari galeri background yang pernah di-upload, atau "Default" untuk warna polos bawaan. Pilihan tampil sebagai kartu besar dengan nama file di bawahnya dan tanda centang di kartu yang aktif.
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
├── app.js          # semua logika: foto + shortcut
└── README.md
```

Empat file kerja, tanpa subfolder. Tambah folder hanya kalau isinya memang bertambah (misalnya `icons/` saat extension butuh ikon).

## Isi tiap file

### `manifest.json`

```json
{
  "manifest_version": 3,
  "name": "Startpage",
  "version": "1.0.0",
  "chrome_url_overrides": { "newtab": "index.html" },
  "permissions": ["favicon", "unlimitedStorage"]
}
```

`unlimitedStorage` membuat data extension tidak ikut dihapus otomatis oleh browser saat ruang disk menipis. `favicon` mengizinkan halaman mengambil ikon situs lewat `/_favicon/`. Kalau halaman dibuka sebagai file biasa (bukan extension), ikon diganti huruf pertama nama shortcut.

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
| `kv` | `photo` / `background` | id gambar yang sedang dipakai. Tidak ada key `background` berarti "Default". |

Database versi 1 menyimpan satu `Blob` langsung di `kv.photo`. Saat upgrade ke versi 2, blob itu dipindah ke `images` dan `kv.photo` diganti id-nya, jadi foto lama tidak hilang.

Alurnya:
1. Saat halaman dibuka, baca semua gambar per `kind` dan id yang dipilih, tampilkan lewat `URL.createObjectURL(blob)`, lalu render galeri di Settings: kartu "Upload new", kartu "Default" (khusus background), lalu gambar dari yang terbaru. Foto yang belum ada menampilkan tombol "Choose a photo".
2. Upload: tambah record ke `images`, jadikan pilihan aktif, render ulang.
3. Hapus (tombol X): buang record dari `images`. Kalau yang dihapus sedang dipakai, background kembali ke "Default" dan foto pindah ke foto terbaru yang tersisa (atau keadaan kosong kalau tidak ada lagi).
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
      { "name": "GitHub", "url": "https://github.com/" },
      { "name": "YouTube", "url": "https://www.youtube.com/" }
    ]
  }
]
```

Alurnya:
1. Saat halaman dibuka, baca `menus`. Kalau kosong atau rusak, pakai isi bawaan dari DESIGN.md (College, Favourite, Design, Random). Render, lalu buka menu pertama (paling kiri).
2. **Shortcut**: tile "Add shortcut" muncul selama isi menu kurang dari 8. Tombol ⋮ di pojok tile (muncul saat hover/fokus) membuka form edit, yang juga punya tombol Remove. Validasi URL dulu (lihat di bawah), simpan, render ulang.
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
