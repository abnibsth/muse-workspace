# Integrasi animasi karakter V4 pada Virtual AI Office

Perbaiki kualitas animasi karakter di halaman Beranda. Saya telah memberikan folder Office-Casual-Animation-V4, berisi sprite visual dengan masing-masing pose. Pertahankan map V2, layout glass, seat mask/occlusion, dan semua fungsi Muse yang sudah berjalan. Jangan merender atau mengubah ulang art karakter.

## 1. Aset
- Baca manifest.json. Daftarkan static assets pada mekanisme existing (cek host/src/assets.rs dan service worker apabila digunakan).
- Gunakan spritesheet.png untuk rendering scene; portrait.png hanya untuk pemilihan karakter dan panel profil.
- Hubungkan ID aset dengan ID akun dan konfigurasi karakter yang sudah tersimpan. Jangan mengganti nama akun asli dengan nama contoh.
- Jangan gunakan ulang static V3 untuk semua arah, proyeksi 3D, atau procedural bounce. Jangan menggabungkan frame V2 dengan V4.
- Gunakan frame 96x144, 4 kolom, 4 baris, origin (0.5, 138/144). Gunakan fps dan index frame dari manifest. Left adalah right yang di-flipX saja, bukan flip vertikal. Pixel art tetap tajam.

## 2. Gerakan
- Gunakan satu render loop yang sudah ada, target 60 FPS jika memungkinkan. Hitung perpindahan world position dengan delta-time (px/detik), bukan satu tile per refresh.
- Gunakan interpolasi posisi lossless sepanjang waypoint, clamp delta-time saat tab kembali fokus, hindari reset posisi saat data akun di-poll.
- Gunakan animation-helper.mjs sebagai referensi pure helper untuk clip player dan continuous movement. Integrasikan ke renderer existing, jangan buat loop paralel yang menyebabkan jitter.
- Ganti walk_down/right/left/up sesuai vektor gerak aktual. Beralih hanya saat arah benar-benar berubah. Tidak ada efek bounce, translateY, hover atau skala sebagai pengganti langkah.
- Loop frame berjalan ketika posisi benar-benar bergerak; hentikan pada idle sesuai arah. Jangan menetapkan frame berdasarkan FPS display sehingga animasi terlalu cepat.

## 3. Duduk dan bekerja
- Ketika akun mulai working, jalankan route ke approach kursi. Setelah sampai, hadapkan karakter ke monitor (up), pindahkan secara halus dari approach ke seat sesuai geometri existing, mainkan sit_down sekali, lalu working loop.
- Working adalah pose belakang yang benar, bukan portrait front yang dikubur di balik kursi. Pertahankan furniture foreground / chair back mask dan depth sorting yang telah sukses, tetapi kalibrasi ulang posisi kaki, baseline, kepala, dan anchor duduk untuk frame V4 yang lebih pendek. Jangan menggambar karakter di atas monitor atau menghilangkan seluruh tubuh.
- Saat selesai bekerja, mainkan stand_up sekali, pindahkan seat -> approach, lalu lanjutkan path dan idle sesuai state baru.
- Terapkan state visual secara idempotent. Refresh status working yang sama tidak boleh mengulang sit_down/stand_up atau mereset posisi.
- Jika status approval hadir saat bekerja, tampilkan badge tanpa memaksa berdiri, kecuali status aktual membutuhkan perpindahan.
- Animasi visual tidak boleh mengirim pesan, memulai tugas, menyetujui izin atau melakukan aksi backend.

## 4. Acceptance criteria
- Uji semua varian karakter dan seluruh 9 meja. Pastikan sprite menghadap belakang saat bekerja, kepala/shoulders terlihat, kursi menutupi tubuh secara natural, dan kaki tidak melayang.
- Uji 4 arah berjalan, stop/restart, ganti status cepat, refresh data akun, zoom, pan, tab inactive, dan perubahan theme.
- Jangan hanya screenshot hasil akhir: amati animasi beberapa detik (rekam pendek jika perlu), pastikan langkah tidak melompat, tidak teleport, dan tidak terjadi frame jitter.
- Validasi pemuatan aset dan cache busting; jalankan JS tests, cargo tests, build, restart. Jangan mengubah API/session/VPN/proxy/chat tanpa alasan.
