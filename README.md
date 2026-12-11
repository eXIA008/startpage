# startpage

Halaman New Tab pribadi untuk Brave, Chrome, dan Edge. Dipasang sebagai browser extension (Manifest V3) dan dibuat dengan HTML, CSS, dan JavaScript biasa, tanpa framework dan tanpa build step. Semua data disimpan di browser, tidak ada server.

## Instalasi

1. Buka `brave://extensions` (atau `chrome://extensions` / `edge://extensions`).
2. Aktifkan **Developer mode**.
3. Klik **Load unpacked**, lalu pilih folder `startpage/`.
4. Buka tab baru.

Setelah mengubah kode, klik tombol reload (↻) di kartu extension. Jangan pindahkan folder ini setelah dipasang: ID extension bergantung pada lokasi folder, jadi lokasi baru berarti penyimpanan baru dan data lama tidak terbaca.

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
