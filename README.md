# startpage

Halaman New Tab pribadi untuk browser desktop: Chrome, Brave, Edge, Vivaldi, Opera, Firefox, dan Safari. Dipasang sebagai browser extension (Manifest V3) dan dibuat dengan HTML, CSS, dan JavaScript biasa, tanpa framework dan tanpa build step. Semua data disimpan di browser, tidak ada server.

## Instalasi

Data tersimpan per browser. Foto, menu, dan shortcut di satu browser tidak ikut pindah ke browser lain.

### Chrome, Brave, Edge, Vivaldi, Arc

1. Buka halaman extension: `chrome://extensions`, `brave://extensions`, `edge://extensions`, atau `vivaldi://extensions`.
2. Aktifkan **Developer mode**.
3. Klik **Load unpacked**, lalu pilih folder `startpage/`.
4. Buka tab baru. Kalau browser bertanya apakah perubahan halaman New Tab mau dipertahankan, pilih **Keep it**.

Setelah mengubah kode, klik tombol reload (↻) di kartu extension. Jangan pindahkan folder ini setelah dipasang: ID extension bergantung pada lokasi folder, jadi lokasi baru berarti penyimpanan baru dan data lama tidak terbaca.

### Opera

Pasang dengan cara yang sama lewat `opera://extensions`. Opera tidak mengizinkan extension mengganti halaman New Tab, jadi tab baru tetap membuka Speed Dial. Untuk membuka startpage:

1. Di `opera://extensions`, salin ID extension Startpage.
2. Buka `chrome-extension://<ID>/index.html`.
3. Tambahkan halaman itu ke Speed Dial, atau jadikan halaman awal di **Settings → On startup → Open a specific page**.

### Firefox, LibreWolf, Zen, Waterfox, Floorp

Butuh Firefox 128 atau lebih baru. Tab groups muncul mulai Firefox 139.

**Coba sementara** (hilang saat browser ditutup):

1. Buka `about:debugging#/runtime/this-firefox`.
2. Klik **Load Temporary Add-on…**, lalu pilih `startpage/manifest.json`.

**Pasang permanen**: Firefox biasa hanya menerima add-on yang sudah ditandatangani Mozilla. Pilih salah satu:

- **Firefox Developer Edition, Nightly, ESR, atau LibreWolf**: di `about:config`, ubah `xpinstall.signatures.required` jadi `false`. Zip *isi* folder `startpage/` (`manifest.json` harus ada di akar zip, bukan di dalam subfolder), ganti ekstensinya jadi `startpage.xpi`, lalu pasang lewat `about:addons` → ikon gear → **Install Add-on From File…**.
- **Firefox biasa**: tandatangani sebagai add-on pribadi (unlisted) di addons.mozilla.org dengan `npx web-ext sign --channel=unlisted --api-key=… --api-secret=…`, lalu pasang file `.xpi` hasilnya.

**Setelah terpasang**:

1. Buka tab baru. Kalau muncul pemberitahuan bahwa extension mengganti halaman New Tab, pilih **Keep changes**.
2. Buka `about:addons` → Startpage → **Permissions**, lalu aktifkan **Access your data for all websites**. Firefox mematikan izin ini secara default, dan tanpa izin ini ikon situs tidak bisa diambil.

### Safari (macOS)

Safari hanya menerima extension yang dibungkus sebagai app, jadi butuh Xcode.

1. Jalankan `xcrun safari-web-extension-converter /path/ke/startpage --macos-only`. Xcode akan terbuka dengan project baru.
2. Klik **Run** di Xcode untuk build dan membuka app-nya.
3. Di Safari, aktifkan **Settings → Advanced → Show features for web developers**, lalu **Settings → Developer → Allow unsigned extensions**. Pengaturan ini kembali mati setiap kali Safari dibuka ulang.
4. Aktifkan Startpage di **Settings → Extensions**, lalu izinkan akses ke semua situs.

Safari tidak punya API bookmark dan tab group untuk extension, jadi chip Bookmarks dan Tab groups tidak tampil.

### Mobile

Belum didukung. Chrome dan Safari di HP tidak bisa memasang extension seperti ini, dan Firefox Android tidak mengizinkan extension mengganti halaman New Tab.

### Perbedaan antar browser

| Fitur | Chromium | Firefox | Safari |
| --- | --- | --- | --- |
| Menu, foto, background | Ya | Ya | Ya |
| Bookmarks bar | Ya | Ya, dari Bookmarks Toolbar | Tidak |
| Tab groups | Ya | Mulai Firefox 139 | Tidak |
| Ikon situs | Dari browser, atau diambil dari situsnya | Diambil dari situsnya | Diambil dari situsnya |

## Fitur

- **Foto**: foto di samping menu, dipilih dari galeri foto yang pernah di-upload.
- **Background**: tiga wallpaper pixel art monokrom bawaan (Night City, Ridges, Lighthouse) atau gambar upload sendiri.
- **Menu accordion**: maksimal 5 menu, selalu ada satu yang terbuka. Tiap menu berisi maksimal 8 shortcut yang bisa ditambah, diedit, dan dihapus. Ikon situs diambil otomatis dan ditampilkan monokrom.
- **Bookmarks bar**: folder dari bookmark bar browser tampil sebagai chip di bawah menu, isinya terbuka sebagai dropdown. Selalu sinkron dengan browser.
- **Tab groups**: chip yang menampilkan semua tab group, yang terbuka maupun yang sudah ditutup. Klik untuk pindah ke group atau membukanya lagi. Lewat tombol ⋮ group bisa diganti nama dan warnanya, di-collapse, di-ungroup, ditutup, atau dihapus.
- **Settings**: tombol gear di atas foto membuka pengaturan dengan empat tab:
  - **Photo** dan **Background**: upload, pilih, atau hapus gambar.
  - **Menus**: tambah, ganti nama, atau hapus menu.
  - **Bookmarks**: ganti nama atau hapus folder dan bookmark di bookmark bar. Perubahan langsung berlaku di browser.
- **Aman dari input berbahaya**: link hanya menerima `http`/`https`, teks dibersihkan dari karakter tersembunyi, dan gambar upload dicek dari isi filenya (SVG dan HTML ditolak).
