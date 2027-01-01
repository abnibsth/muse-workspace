# Office Activity V6

Ekstrak folder ini ke web/Office-Activity-V6. Buka preview.html secara lokal. Coba pilih aktivitas dan ganti latar. Tombol Ulang memulai klip dari awal. Berikan PROMPT-ANTIGRAVITY.md kepada asisten coding untuk integrasi.

V6 memakai ilustrasi dasar V5 dengan animasi terprogram untuk kepala, tangan, lengan dan properti. Beberapa detail pakaian dan tangan disederhanakan. Setiap klip punya 32 frame termasuk pose yang ditahan atau diulang. Kucing tetap memakai 16 frame lama. V4 masih diperlukan untuk berjalan, berdiri dan bekerja.

Atlas agen 768 × 4032, 8 kolom × 28 baris. Setiap sel 96 × 144. Titik acuan bawah 48,138. Urutan blok empat baris per aktivitas mengikuti manifest.json. Kucing memakai 4 kolom, sel 64 × 64. Durasi frame dalam milidetik. Yawn sekali putar. Pet menghadap kanan. Kursi, lokasi kontak tangan dan skala perlu disesuaikan di aplikasi.

Preview menyertakan salinan manifest agar berjalan tanpa server. Kode runtime sebaiknya membaca manifest.json dan memakai clock.js. Nama officeV5Frame dipertahankan untuk kompatibilitas waktu. Jangan memuat dua salinan fungsi.
