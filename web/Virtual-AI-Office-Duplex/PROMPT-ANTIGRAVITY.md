# Virtual Office Duplex — Muse Workspace

Implementasikan desain kantor dua lantai menggunakan asset `office-duplex.png` yang disediakan. Kedua lantai harus selalu berada dalam satu scene 2D yang sama, bukan modal, dua tab, halaman terpisah, transisi slide, atau gambar terpisah yang hanya dibuka saat agen berpindah lantai.

## Visual & navigasi
- Pertahankan seluruh UI dashboard, akun, status Muse, tema, dan spritesheet V4. Jangan mengubah backend, session, API, proxy, atau kuota.
- Render map sebagai satu world/canvas. Fit kedua lantai secara default, dengan zoom/pan yang sudah ada. Pertahankan rasio dan pixel art; jangan stretch satu sumbu.
- Gambar tangga harus tetap terlihat di antara lantai. Agen berjalan melalui anak tangga dan kedua landing; tidak boleh teleport atau fade-out/fade-in ketika pindah lantai.
- Tambahkan label lantai yang kecil dan tidak menutupi interior, jika memang diperlukan (Lantai 1, Lantai 2).
- Register aset dengan host static assets dan service worker/cache jika proyek membutuhkannya. Jangan menghapus map lama; jadikan fallback.

## World model dan pathfinding
- Lantai 1: workstation utama, kafe, meeting, lounge, rekreasi.
- Lantai 2: lounge, baca buku, taman indoor, rekreasi, dan sedikit workstation tambahan.
- Inspeksi gambar asli dalam pixel coordinate. Kalibrasi ulang semua meja, kursi, sofa, coffee station, game station, jalur, dinding, collision mask, doorway, dan occlusion layer sesuai gambar yang benar-benar dipakai. Jangan gunakan koordinat V2 secara langsung karena layout dan dimensi baru berubah.
- Buat walkable polygon/grid per lantai. Buat stair connector sebagai edge yang menghubungkan floor-1 landing ke floor-2 landing melalui waypoint berurutan yang berada di tengah anak tangga. Tambahkan railing dan dinding sebagai non-walkable.
- floorId adalah metadata logis, bukan alasan untuk menyembunyikan lantai yang lain. Ganti floorId saat agen melewati landing tujuan. Gunakan A* atau pathfinding existing yang mendukung connector kedua lantai.
- Untuk transisi naik/turun, pertahankan continuous delta-time movement dan pose arah V4, pilih arah sesuai orientasi tangga; kecepatan sedikit lebih rendah daripada berjalan biasa. Gunakan depth sorting/foreground railing agar agen tidak menembus visual railing. Tidak perlu efek bouncing untuk mensimulasikan tangga.
- Buat seat/interaction slot dengan approach, seat, facing, occupancy, dan exit. Sinkronkan posisi duduk, kaki, dan layer furniture; jangan paksa pose mengetik untuk semua aktivitas. Jika sprite aktivitas belum tersedia, gunakan idle yang wajar atau skip aktivitas tersebut sampai aset siap.

## Autonomous idle behavior
- Agen siap/idle boleh memilih aktivitas santai di lantai 1 atau lantai 2 sesuai preferensi, cooldown, durasi dan slot yang tersedia.
- Jika agen sudah bekerja, tidak boleh meninggalkan meja sekadar karena timer idle.
- Jika agen menerima tugas ketika ada di lantai atas, hentikan aktivitas dengan transisi, cari rute melalui tangga ke workstation yang ditetapkan, lalu bekerja.
- Jika terjadi perubahan status cepat ketika di tangga, selesaikan jalur aman sampai landing sebelum reroute; jangan reset posisi.
- Aktivitas ini hanya simulasi visual, tidak boleh benar-benar memanggil model/Muse atau menggunakan kuota.

## Acceptance test
1. Dua lantai terlihat bersamaan ketika pertama kali membuka Beranda.
2. Agen naik dan turun tangga secara utuh; lakukan perjalanan bolak-balik, perubahan status saat berada di tangga, dan verifikasi tidak ada teleport atau collision.
3. Coba semua workstation dan tempat duduk; uji occlusion saat di tangga dan duduk.
4. Uji multi-agent reservation dan bottleneck tangga: agen bisa menunggu atau melewati satu sama lain tanpa jitter atau deadlock.
5. Verifikasi zoom/pan, resize, dark/light theme, polling akun, dan low-performance mode. Uji dalam aplikasi secara visual, rekam animasi pendek, jalankan JS/Rust tests dan build.
6. Jangan hapus fungsi existing atau mengarang bahwa animasi/activity sudah bekerja apabila aset/tes belum tersedia.
