# Office V7 • Ruang santai

Ekstrak ke web/Office-V7. Buka preview.html langsung dari folder. Pilih dua avatar dan channel TV. Studio pose memperlihatkan semua agen dengan satu klip. Baca PROMPT-ANTIGRAVITY-V7.md untuk instruksi integrasi.

Paket tambahan untuk V4 dan V6. Delapan agen berdasarkan karakter V4. Pose dibuat lewat animasi terprogram. Gerak tangan saat memegang controller dilihat dari belakang sehingga perangkat tertutup badan. TV berisi animasi visual lokal tanpa suara atau game interaktif. Adegan demo dimulai di tepi bean bag, tanpa pathfinding. Kode demo memakai jadwal singkat untuk menguji transisi. Aplikasi perlu memakai status agen sebenarnya.

Setiap agen memiliki 382 slot aktif pada dua PNG transparan. Satu halaman 768 × 3600 dengan 8 kolom dan 25 baris. Sel 96 × 144. Klip stand memakai ulang klip sit dari belakang ke depan. Frame diam atau gerak halus dapat berulang. Arah samping dasar menghadap kanan. Gunakan flip untuk kiri. Atlas TV memakai sel 128 × 54 dengan 6 kolom dan 8 baris.

Untuk preview offline, catalog.js memuat salinan manifest. Di aplikasi cukup baca manifest.json. Muat player.js sekali. Panggil OfficeV7.draw(ctx, manifest, pages, key, elapsedMs, x, y, scale, flip) dalam koordinat dunia. pages berisi dua gambar yang sudah didekode sesuai urutan manifest.files[id]. Nilai kembali true bila klip sekali putar telah berakhir. Fungsi screen menerima atlas channel aktif atau null. Ukuran awal scale 0.5 untuk peta asli, cocokkan dengan V4 aplikasi.

lounge.png hanya potongan acuan tampilan. Jangan tempelkan ke peta utama. Titik selain dua bean bag belum diuji dalam peta berjalan. Antigravity harus menyesuaikan titik masuk, jalur, orientasi dan lapisan furniture di proyek lokal.
