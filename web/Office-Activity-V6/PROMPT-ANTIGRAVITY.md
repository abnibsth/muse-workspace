## Prioritas integrasi V6

Pasang animasi V6 dulu dan verifikasi sebelum mengubah lingkungan. Jika fitur lain di bawah sudah berjalan, pertahankan implementasinya. V6 menggantikan klip santai V5. Jangan menimpa aset V4 atau mengubah identitas akun. Jangan memuat gambar V5 dan V6 untuk karakter yang sama secara bersamaan kecuali saat fallback akibat kegagalan muat.

- Baca manifest.json. Agen sekarang 8 kolom, kucing tetap 4 kolom. Jangan gunakan modulo 4 untuk agen. Pakai nama frame dari clip.frames, bukan indeks lokal klip. Pertahankan clock.js yang kompatibel dengan V5. Contoh setelah atlas selesai didekode

```js
const spec = manifest.agents
const clip = spec.clips[activity]
const frame = officeV5Frame(clip, now - startedAt)
const [w, h] = spec.cell
const [ax, ay] = spec.anchor
ctx.imageSmoothingEnabled = false
ctx.drawImage(atlas, frame % spec.columns * w, Math.floor(frame / spec.columns) * h,
  w, h, Math.round(x - ax * scale), Math.round(y - ay * scale), w * scale, h * scale)
```

- Gunakan waktu monoton dari requestAnimationFrame dan simpan startedAt per agen. Render sesuai refresh layar. Jangan paksa 60 gambar berbeda tiap detik. Ikuti durationsMs. Selesai yawn, kembali ke relax. Antarulangan boleh tahan frame awal untuk jeda alami. Hindari crossfade yang bikin tangan berbayang, bounce dan perubahan skala tubuh.
- Muat atlas sesuai kebutuhan, pakai ulang antar akun dan lepaskan yang tak terpakai. Cek batas tekstur WebGL bila renderer memakainya. Pastikan karakter tidak berkedip ketika masuk kursi. Tes peralihan dari duduk ke jalan dan bekerja tanpa mereset animasi tiap update status.

# Muse Workspace • Aktivitas kantor V6

Buka folder web/Office-Activity-V6, baca README dan manifest, jalankan preview. Audit renderer kantor, status Muse, pathfinding, penyimpanan, audio dan tema yang sudah ada. Langsung implementasikan dan uji perubahan berikut secara bertahap. Pertahankan map landscape 1672 × 941, dua lantai, navigasi tangga, profil akun, Direct Command, Activity, tema glass dan semua fungsi lama. Jangan buat loop render, timer polling, kucing atau menu lingkungan kedua. Jangan menyentuh autentikasi, VPN, sesi atau approval backend.

## 1. Gerakan dan aktivitas
- Gunakan atlas V6 sebagai tambahan V4. Hubungkan pilihan avatar dengan ID karakter, jangan mengandalkan nama tampilan Kiro atau Nara. Gunakan V4 untuk berjalan empat arah dan bekerja. V6 untuk aktivitas santai sesuai manifest. Jangan me-reset waktu animasi saat polling.
- Kalibrasi kursi dengan posisi panggul, arah, jalur pendekatan, titik keluar, masker sandaran dan foreground meja. Gunakan pose duduk depan hanya di kursi yang menghadap kamera. Jangan pakai pose membelakangi monitor untuk sofa. Cek skala dan offset per klip pada zoom 100% dan fit. Kaki dan tubuh tidak memantul. Pakai sprite tanpa blur.
- Aktivitas hanya saat status asli Siap. Pilih slot kosong, reservasi, jalan ke lokasi, putar badan, duduk, lakukan aktivitas dengan durasi acak, bangun, lepas slot. Batasi pengulangan. Kopi di kafe, buku di perpustakaan, HP atau bersantai di sofa, menguap sesekali malam, game di area TV. Saat pose belum sesuai arah, pilih tempat lain. Untuk mengobrol dan meeting, pakai posisi saling menghadap dan bubble singkat tanpa merekayasa pesan. Stretching setelah kerja hanya bila pose tersedia. Jangan memalsukan pose lewat transform gambar.
- Status kerja aktual segera membatalkan aktivitas santai, bersihkan properti dan reservasi, keluar aman, jalan ke meja dan mengetik. Jika di tangga, lanjut sampai landing aman. Approval asli tetap terlihat dan memerlukan keputusan pengguna. Unknown tidak memulai aktivitas idle baru. Tidak boleh menggunakan kuota untuk aktivitas visual.

## 2. Pencahayaan dan lingkungan
- Pertahankan waktu lokal laptop, fase yang ada, cuaca dan pilihan manual, terpisah dari tema UI. Uji preview malam pukul 01.05. Naikkan awal pencahayaan interior malam sekitar 15–20% relatif dari sekarang, beri slider. Kurangi tint ungu pada kayu, pertahankan biru gelap di jendela. Gunakan cahaya warm white lokal dengan falloff lembut di kafe, lampu gantung, baca, sofa dan tangga. Monitor menyala sesuai workstation aktif. Terangkan sprite secukupnya agar terbaca tanpa halo. Jangan memengaruhi label dan UI.
- Kalibrasi overlay pada koordinat asli lalu terapkan transform kamera yang sama. Uap kopi halus saat dipakai, pergantian pemandangan di TV, animasi arcade, daun bergerak pelan dengan fase berbeda, hujan dan sesekali pantulan lampu kendaraan dibatasi mask jendela. Tambahkan jam dinding yang mengikuti waktu laptop di dinding kosong. Sediakan akuarium kecil dengan ikan bergerak di area kosong hanya jika ada aset sesuai gaya dan tidak menghalangi jalur. Tambahkan collision jika perlu. Jangan menggerakkan keseluruhan PNG map.
- Jika artwork tambahan diperlukan, dokumentasikan ukuran, anchor dan lokasi untuk tiap aset yang kurang. Jangan pakai emoji atau placeholder kasar.

## 3. Kucing
- Pakai atlas kucing bawaan dan pertahankan nama/pengaturan yang sudah ada. Coba ukuran 120% dari sebelumnya. Jalan kiri menggunakan flip horizontal. Gunakan jalur aman, hindari furniture dan agen. Kucing bisa tidur di sofa kosong, duduk dekat meja, mengikuti agen favorit sesekali, bermain dengan bola dan merespons klik dengan hati kecil yang hilang perlahan. Jangan biarkan kucing menghalangi tugas atau klik karakter.
- Saat agen santai berinteraksi, reservasi titik agen dan kucing, hadapkan agen ke kucing, cocokkan jangkauan tangan, mainkan pose mengelus lalu kembali normal. Hentikan jika kucing pergi. Lompat ke sofa hanya dengan titik awal dan akhir valid serta frame yang sesuai. Atur layer sofa agar tubuh tidak tenggelam.

## 4. Ambient sound
- Audio opsional, default mati, aktif setelah interaksi pengguna. Master mute, volume global dan per kategori, simpan preferensi. Hujan sesuai intensitas, ambience kota malam, langkah kaki, mesin kopi, keyboard hanya saat mengetik, meong sesekali. Terapkan fade, cooldown, batas suara bersamaan dan hentikan loop ketika halaman ditutup. Gunakan aset yang sah atau efek sintetis lokal. Tidak perlu musik. Jangan memainkan suara ganda saat resume.

## 5. Zen Mode
- Tambah tombol ikon dengan tooltip di toolbar dan shortcut Z di luar input, textarea dan contenteditable. Sembunyikan sidebar, topbar, command bar, label nonpenting dan toolbar. Kantor memenuhi viewport dengan rasio asli, dua lantai terlihat saat fit. Fullscreen opsional. Gerakan pointer menampilkan kontrol keluar sementara, Esc keluar, pulihkan zoom, pan, draft dan status panel. Sediakan cara keluar di layar sentuh. Jangan menutup approval aktif. Notifikasi penting tetap bisa diakses. Jam, cuaca, animasi, status akun dan preferensi audio tetap berjalan.
- Mode biasa tetap ringkas. Command bar mengecil ketika kosong dan kehilangan fokus. Jangan hilangkan draft. Tooltip pada kontrol, label waktu Indonesia, fokus keyboard terlihat. Dukung reduced motion dan pengaturan performa.

## 6. Verifikasi
Daftarkan aset di host dan cache sesuai proyek. Tes semua avatar, pergantian aktivitas ke bekerja dan approval, dua agen memilih kursi sama, perjalanan tangga, kucing, audio mute, sleep/resume, pergantian tema dan Zen. Jalankan tes JS dan Rust yang relevan serta build. Gunakan mock untuk perubahan status tanpa mengirim pesan nyata. Lampirkan screenshot siang/malam dan rekaman transisi aktivitas. Laporkan fitur berfungsi, belum diuji, dan aset yang masih dibutuhkan secara terpisah.

## 7. Detail yang perlu diperhatikan saat integrasi

- Lihat preview.html sebagai katalog sprite. Jangan pasang preview di dalam dashboard. Pakai clock.js dengan waktu mulai per agen, bukan satu jam animasi yang membuat semua karakter bergerak serempak.
- Duduk tenang memakai relax. Menguap sekali saja. Saat minum, beri jeda bervariasi dengan menahan frame cangkir di dada. Saat membaca, tahan pose membaca lebih lama daripada gerak membalik halaman. Arahkan kepala dan posisi tangan lewat pemilihan frame yang tersedia. Jangan meregangkan tubuh. Hindari perubahan besar antara V4 dan V6 dengan mengukur posisi kepala dan panggul di tiap kursi.
- Kucing dan agen adalah dua layer berbeda. Pada pose pet, sejajarkan tangan dengan kepala kucing yang duduk. Gambar bola kecil terpisah bila memakai play. Jangan pakai pose duduk santai sebagai pose kerja. Pertahankan tampilan status persetujuan ketika menutup panel dan selalu cek ulang ID akun serta permintaan sebelum mengirim keputusan.
- Bandingkan rekaman sebelum dan sesudah di 100%, 150%, dan mode fit. Pastikan karakter tidak melayang, menembus kursi atau berpindah lantai tanpa tangga. Jangan mengklaim fitur sudah jalan apabila baru tersedia desain atau asetnya.
