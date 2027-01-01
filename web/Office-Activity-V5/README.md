# Office Activity Animation Pack V5

Ekstrak folder ini utuh ke web/Office-Activity-V5 di proyek Muse Workspace. Buka preview.html langsung dari folder hasil ekstrak. Pilih gerakan agen dan kucing secara terpisah. Tombol Ulang memulai kembali animasi sekali putar. Kirim isi PROMPT-ANTIGRAVITY.md ke Antigravity dari root proyek.

## Integrasi

- Pertahankan V4 untuk berdiri, berjalan, menghadap belakang dan bekerja. Cocokkan ID di manifest.json dengan avatar akun. V5 berisi ilustrasi baru berdasarkan referensi V4. Periksa perbedaan proporsi kepala, pakaian dan warna pada transisi.
- Setiap atlas agen berisi 4 kolom × 3 baris. Sel 96 × 144 piksel dengan titik acuan bawah (48, 138). Tinggi pose duduk sekitar 98 piksel. Ini titik acuan gambar, bukan titik duduk. Kalibrasi panggul dengan posisi bantalan kursi di peta. Gunakan kursi hadap depan. Pose pet berjongkok menghadap kanan, letakkan kucing terpisah dekat tangan.
- Atlas kucing berisi 4 × 4 sel 64 × 64 dengan titik acuan (32, 59). Urutan baris jalan ke kanan, duduk, tidur, bermain. Bola dan efek hati perlu digambar terpisah jika dipakai.
- Indeks frame dimulai dari nol, kiri ke kanan. Gunakan manifest untuk durasi. Ada dua pose per aktivitas, kecuali relax yang diam dan yawn yang memakai pose relax sebagai awal dan akhir. Variasi kecil pada gambar antarfase masih mungkin terlihat. Ini animasi pendek bergaya pixel art.
- clock.js menyediakan fungsi murni tanpa timer. Muat sekali atau pindahkan ke sistem modul aplikasi. Path PNG relatif terhadap folder paket. preview.html menyertakan salinan manifest agar bisa dibuka offline. Aplikasi harus membaca manifest.json langsung.

```js
const clip = manifest.agents.clips.coffee
const frame = officeV5Frame(clip, performance.now() - startedAt)
ctx.imageSmoothingEnabled = false
ctx.drawImage(atlas, (frame % 4)*96, Math.floor(frame/4)*144, 96, 144,
  Math.round(x-48*scale), Math.round(y-138*scale), 96*scale, 144*scale)
```

## Lingkup

Map, V4, suara, animasi meracik kopi, stretching, transisi duduk, dan kode aplikasi tidak disertakan. Pencahayaan, lingkungan, audio, interaksi dan Zen Mode dijelaskan di prompt. Gunakan perubahan status nyata sebagai prioritas tertinggi.
