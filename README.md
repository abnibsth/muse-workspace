<p align="center"><img src=".github/assets/logo.svg" width="72" alt="Logo Muse Workspace"></p>
<h1 align="center">Muse Workspace</h1>
<p align="center">
  Kantor AI Virtual interaktif dua lantai untuk memantau seluruh akun Muse secara real-time.<br>
  Dilengkapi karakter pixel art V4, persetujuan langsung, perilaku agen mandiri, VPN per akun, dan tema <strong>Obsidian Black</strong>.
</p>

<p align="center">
  <a href="https://github.com/abnibsth/muse-workspace/releases"><img src="https://img.shields.io/badge/Windows-Rust%20%C2%B7%20Tauri%20v2-111111?style=for-the-badge&logo=windows&logoColor=white" alt="Windows Rust Tauri v2"></a>
  <a href="#android-mandiri"><img src="https://img.shields.io/badge/Android-Kotlin%20%C2%B7%20APK-111111?style=for-the-badge&logo=android&logoColor=white" alt="Android Kotlin APK"></a>
  <a href="#virtual-ai-office"><img src="https://img.shields.io/badge/Virtual%20Office-2%20Lantai%20%C2%B7%20V4-111111?style=for-the-badge" alt="Virtual Office 2 Lantai V4"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/Lisensi-MIT-111111?style=for-the-badge" alt="Lisensi MIT"></a>
</p>

<p align="center"><strong>Indonesia</strong> · <a href="./README.en.md">English</a></p>

<p align="center">
  <a href=".github/assets/virtual-office.png"><img src=".github/assets/virtual-office.png" width="100%" alt="Halaman Beranda Virtual AI Office dua lantai dalam tema Obsidian Black dengan karakter V4 bekerja di meja, menaiki tangga, indikator persetujuan amber, dan popover persetujuan langsung"></a>
  <br>
  <sub>Beranda Virtual AI Office dua lantai dalam tema <strong>Obsidian Black</strong> dengan sinkronisasi status real-time, karakter V4, dan popover persetujuan langsung. Seluruh akun dan percakapan pada gambar adalah contoh.</sub>
</p>

<p align="center">
  <a href="#virtual-ai-office">Virtual AI Office</a> &nbsp;·&nbsp;
  <a href="#karakter-v4-dan-perilaku-mandiri">Karakter V4</a> &nbsp;·&nbsp;
  <a href="#tema-obsidian-black-dan-glass-light">Tema</a> &nbsp;·&nbsp;
  <a href="#fitur-lengkap">Fitur</a> &nbsp;·&nbsp;
  <a href="#smart-group">Smart Group</a> &nbsp;·&nbsp;
  <a href="#instalasi-windows">Instalasi Windows</a> &nbsp;·&nbsp;
  <a href="#android-mandiri">Android</a> &nbsp;·&nbsp;
  <a href="#akses-dari-hp">Akses HP</a> &nbsp;·&nbsp;
  <a href="#solusi-cepat">Solusi Cepat</a>
</p>

---

## Virtual AI Office

Halaman **Beranda** menghadirkan ruang kerja virtual pixel art 2D bergaya modern dua lantai (`16:9` landscape) yang menampilkan aktivitas seluruh akun Muse Anda secara langsung dalam satu tampilan utuh.

- **Dua lantai dalam satu layar:** **Lantai 1** (6 workstation utama, 3 studio desain kreatif, coffee bar, ruang meeting, lounge baca, area arcade & foosball) dan **Lantai 2** (perpustakaan, sudut balkon rotan, taman indoor conservatory, 2 meja kerja tenang, serta gaming lounge) selalu terlihat bersamaan tanpa pindah halaman.
- **Navigasi tangga dua jalur alami:** Karakter berjalan naik dan turun melewati tangga tengah dengan jalur terpisah (kanan naik, kiri turun) menggunakan pathfinding A* lintas lantai, depth sorting, dan lapisan pagar foreground—tanpa teleportasi atau efek melompat.
- **Sinkronisasi status asli Muse:** Karakter mencerminkan status sebenarnya dari akun Muse Anda secara real-time:
  - **Siap** *(hijau)* — bersantai atau beraktivitas mandiri mengelilingi kantor.
  - **Bekerja** *(biru lembut)* — menghentikan aktivitas santai, berjalan ke kursi kerja, duduk menghadap monitor, dan mengetik hingga tugas benar-benar selesai.
  - **Menunggu persetujuan** *(amber)* — tetap duduk tenang di meja, berhenti mengetik sementara, dan menampilkan indikator perisai amber berdenyut halus.
  - **Selesai / Offline** — menampilkan tanda selesai singkat atau tampilan redup saat tidak aktif.
- **Kontrol kantor lengkap:** Zoom halus, geser kamera (pan), reset kamera, fokus ke agen tertentu, layar penuh (fullscreen), serta tombol cepat untuk menyalakan atau mematikan animasi maupun aktivitas mandiri.

## Karakter V4 dan perilaku mandiri

<p align="center">
  <a href=".github/assets/fitur-office.png"><img src=".github/assets/fitur-office.png" width="100%" alt="Galeri 8 karakter Office Casual Animation V4 full-body, panel detail agen Liquid Glass, dan ringkasan sistem perilaku mandiri"></a>
  <br>
  <sub>Pilihan 8 karakter <strong>Office Casual V4</strong> per akun, panel detail agen bergaya Liquid Glass, serta perilaku mandiri lintas dua lantai.</sub>
</p>

- **8 karakter pixel art V4:** Setiap akun Muse terhubung langsung ke ID akun asli dan bisa memilih salah satu dari 8 karakter (`Kai`, `Maya`, `Raka`, `Mira`, `Nina`, `Arman`, `Luna`, `Sami`) dengan animasi berjalan 4 arah, duduk, berdiri, dan mengetik. Pilihan tersimpan secara persisten.
- **Autonomous Agent Behavior (29 aktivitas):** Saat tidak sedang menjalankan tugas, karakter menjalani aktivitas mandiri dengan sistem reservasi kursi/objek (agar tidak bertabrakan), durasi acak wajar, dan preferensi kepribadian—mulai dari membuat kopi, duduk di bar, membaca buku, bersantai di taman indoor, bermain arcade/foosball, hingga bersosialisasi antar-agen.
- **Tanpa penggunaan kuota palsu:** Aktivitas santai murni bersifat visual. Karakter tidak pernah mengirim prompt, menggunakan kuota, atau menjalankan tugas backend secara diam-diam.
- **Interactive Approval System:** Saat Muse meminta izin, klik indikator perisai amber di atas karakter untuk membuka popover Liquid Glass berisi detail tindakan, waktu permintaan, tombol asli Muse (**Izinkan** / **Tolak**), serta pintasan **Buka Chat**. Mendukung banyak akun dan banyak permintaan sekaligus dengan pencegahan *double-submit* serta validasi permintaan kedaluwarsa—tanpa *auto-approve*.
- **Panel Detail Agen:** Klik karakter mana pun untuk melihat avatar, sisa kuota, status pekerjaan, jalur VPN, aktivitas terakhir, serta tombol cepat **Buka Muse**, **Chat**, dan **Fokus Kamera**.

## Tema Obsidian Black dan Glass Light

<p align="center">
  <a href=".github/assets/tema.png"><img src=".github/assets/tema.png" width="100%" alt="Perbandingan tema Obsidian Black pure monochrome #000000 dan tema Glass Light pada halaman Akun"></a>
  <br>
  <sub>Perbandingan tema <strong>Obsidian Black</strong> (kiri) dan <strong>Glass Light</strong> (kanan). Warna asli pixel art Virtual Office tetap terjaga tanpa overlay gelap.</sub>
</p>

Muse Workspace hadir dengan sistem desain terpusat yang minimalis, tajam, dan nyaman dipakai berjam-jam:

| Tema | Karakteristik | Token Utama |
| --- | --- | --- |
| **Obsidian Black** | Monokrom pure black high-contrast tanpa tint biru, gradient dekoratif, atau efek glow berlebihan | Background `#000000` · Sidebar/Panel `#0A0A0A` · Card `#111111` · Selected `#1C1C1C` · Border `#262626` · Teks `#F5F5F5` / `#A1A1AA` · Tombol utama `#FFFFFF` teks `#000000` |
| **Glass Light** | Permukaan terang netral yang bersih dengan kontras rapi untuk penggunaan siang hari | Background `#E7ECF3` · Surface `#FFFFFF` · Aksen `#1E3A5F` |
| **System** | Mengikuti preferensi mode terang/gelap perangkat secara otomatis | Sinkron dengan OS |

Warna status fungsional (**hijau** siap, **biru lembut** bekerja, **amber** persetujuan, **merah** error) hanya dipakai pada indikator kecil agar antarmuka tetap bersih dan fokus.

## Fitur lengkap

### Akun, multi-VPN, dan percakapan

| Fitur | Windows | APK Android |
| --- | --- | --- |
| **Virtual AI Office 2 Lantai** (Beranda) + karakter V4 & aktivitas mandiri | Ya | — *(fokus layar kompak)* |
| **Interactive Approval Popover** langsung dari Beranda & kartu akun | Ya | Di kartu akun |
| Multi-akun dengan sesi WebView terpisah & buka banyak akun bersamaan | Ya | Perlu WebView multi-profil |
| WireGuard / proxy per akun + berbagi tunnel otomatis untuk config identik | Ya | Eksperimental (1 jalur aktif) |
| Pemeriksaan negara tujuan VPN (*fail-closed* jika jalur putus/salah negara) | Ya | Ya |
| Sisa kuota, pemilihan akun terbaik, filter, tag, dan sematan | Ya | Ya |
| Mode teks, tampilan asli Muse, dan **Lanjut di akun lain** bawa konteks | Ya | Ya |
| Jendela kecil (*always-on-top*) untuk memantau & mengetik satu akun | Ya | Hanya untuk melihat |
| Ekspor obrolan dan hasil grup ke Markdown | Ya | Ya |

<details>
<summary><strong>Grup, Skills, Tugas, dan Cadangan</strong></summary>

| Fitur | Windows | APK Android |
| --- | --- | --- |
| [Smart Group](#smart-group) · obrolan antar-Muse (2–50 anggota) | Ya | Ya |
| Hubungkan anggota ke ketua sekali tekan | Ya | Ya |
| Lampiran gambar & berkas di chat grup (maks. 4 berkas, total 15 MB) | Ya | Ya |
| Mode grup AI tambahan (Serentak, Tinjau, Estafet, Team Leader, Hybrid) | Ya *(grup AI non-Muse)* | — |
| Integrasi Claude Code, Codex, dan API kompatibel OpenAI di grup | Ya | — |
| Skills & Prompt cepat (impor `.md` / `.txt` dan pindai folder) | Ya | Impor per berkas |
| Jadwal **Tugas** Muse per akun | Ya | Ya |
| Cadangan terenkripsi (`.mwb` di Windows, cadangan lokal di Android) | Akun, sesi, skills, prompt | Nama, tag, grup, skills, prompt |

</details>

## Smart Group

Grup bekerja seperti ruang obrolan tim untuk akun Muse Anda. Tulis sekali, pilih kontak penerima, lalu pantau balasannya sebagai gelembung percakapan yang rapi.

```mermaid
sequenceDiagram
    actor U as Kamu
    participant K as Muse Ketua
    participant T as Muse Kontak
    U->>K: Tulis pesan di grup
    K->>T: Teruskan lewat Muse Network
    T-->>K: Kirim balasan
    K-->>U: Tampil sebagai gelembung chat resmi
```

1. Buka **Grup → Buat grup**, pilih anggota (2–50 akun), lalu tentukan ketua.
2. Buka grup dan pilih **Atur tim → Hubungkan** untuk menyambungkan anggota dengan ketua secara cepat.
3. Kirim pesan dan pantau balasan atau permintaan persetujuan anggota langsung di kolom chat.

> [!IMPORTANT]
> Pesan grup diteruskan melalui Muse Network sehingga dapat dibaca oleh Muse anggota yang terlibat. Kirim hanya informasi yang aman untuk dibagikan.

## Instalasi Windows

Siapkan **Windows 10 atau 11 (x64)**, koneksi internet, dan **Microsoft Edge WebView2 Runtime**.

### 1. Bangun langsung dari kode sumber *(Direkomendasikan)*

Cara ini memastikan Anda selalu mendapatkan fitur terbaru (Virtual AI Office Landscape 2 Lantai, karakter V4, tema Obsidian Black, dan perbaikan multi-VPN). Siapkan sekitar **5 GB** ruang kosong.

```powershell
winget install --id Git.Git --exact
winget install --id Rustlang.Rustup --exact
winget install --id BrechtSanders.WinLibs.POSIX.UCRT --exact
```

Tutup lalu buka kembali PowerShell agar perintah baru dikenali, kemudian jalankan:

```powershell
git clone https://github.com/abnibsth/muse-workspace.git
Set-Location muse-workspace
rustup toolchain install stable-x86_64-pc-windows-gnu
rustup override set stable-x86_64-pc-windows-gnu
cargo build --locked
.\mulai.cmd
```

Untuk pemakaian berikutnya, cukup klik dua kali **`mulai.cmd`**. Aplikasi berjalan ringan di system tray tanpa jendela terminal.

### 2. Lewat installer (`.exe`)

Jika paket rilis tersedia, buka halaman [Releases](https://github.com/abnibsth/muse-workspace/releases), unduh berkas installer `.exe`, lalu jalankan.

> [!NOTE]
> Mode **`mulai.cmd`** menyimpan data lokal di folder `.data` dalam direktori proyek, sedangkan versi installer menyimpannya di `%LOCALAPPDATA%`. Buat [backup terenkripsi](#backup-dan-privasi) sebelum berpindah metode instalasi agar seluruh akun dan sesi dapat dipulihkan.

## Desktop atau Web?

- **Desktop (utama):** jalankan Muse Workspace untuk membuka jendela sendiri dengan WebView2. Tombol X menyembunyikan jendela. Klik dua kali ikon di dekat jam untuk membukanya kembali.
- **Web (opsional):** klik kanan ikon di dekat jam, pilih **Buka Web di browser**. Dashboard lokal di `http://localhost:7878` memakai akun yang sama, tetapi sesi perangkat dan preferensi tampilan terpisah. Tautan notifikasi Windows masih dibuka di browser.
- Untuk menghentikan aplikasi sepenuhnya, pilih **Keluar** di menu ikon tersebut.

## Akun pertama

1. Jalankan Muse Workspace Desktop untuk membuka halaman **Beranda (Virtual AI Office)**.
2. Klik **+ Tambah akun**, beri nama akun, lalu pilih **Tambah dan login**.
3. Selesaikan login Muse di jendela yang terbuka hingga muncul pemberitahuan **berhasil login**.
4. Karakter akun akan otomatis muncul di dalam kantor virtual. Buka menu **⋯** pada akun (di halaman **Akun** atau **Chat**) untuk memilih karakter V4, mengatur VPN khusus, menyematkan akun, atau mengekspor obrolan.

## Android mandiri

Aplikasi Android mandiri (Android 9+) ditulis dengan Kotlin dan Jetpack Compose serta menjalankan halaman Muse lewat Android System WebView.

Untuk membangun APK dari kode sumber di Windows (membutuhkan JDK 17/21, Android SDK Platform 35, Build Tools 35.0.0, dan variabel `ANDROID_HOME`):

```powershell
.\android\gradlew.bat -p android assembleBeta testBetaUnitTest
```

Hasil APK berada di `android/build/outputs/apk/beta/MuseWorkspace-beta.apk`.

- Mendukung manajemen multi-akun, pembacaan kuota, mode teks, **Lanjut di akun lain**, Smart Group, Skills/Prompt cepat, serta jalur WireGuard/proxy per akun.
- Akun di APK menyimpan sesi lokal terpisah dari laptop. Jika ingin memakai sesi laptop secara langsung dari HP, gunakan akses lewat Tailscale di bawah.

## Akses dari HP

Untuk mengakses sesi Muse Workspace di laptop lewat browser HP:

1. Pasang [Tailscale](https://tailscale.com/download) di laptop dan HP menggunakan akun yang sama.
2. Aktifkan **MagicDNS** dan **HTTPS Certificates** di [pengaturan DNS Tailscale](https://login.tailscale.com/admin/dns).
3. Di PowerShell laptop, jalankan:
   ```powershell
   tailscale serve --bg 7878
   ```
4. Buka **Pengaturan → Hubungkan perangkat** di Desktop atau Web pada laptop, lalu pindai kode QR dari HP dalam 10 menit.

> [!WARNING]
> Gunakan **Tailscale Serve** (privat ke jaringan Tailscale Anda), bukan **Funnel**. Perangkat yang terhubung dapat mengendalikan akun Muse dan menyetujui tindakan. Cabut akses kapan saja melalui **Pengaturan → Perangkat terhubung**.

## Backup dan privasi

- **Cadangan terenkripsi:** Buka **Pengaturan → Buat backup** dan gunakan kata sandi minimal 12 karakter. Simpan berkas `.mwb` dan kata sandinya secara terpisah.
- **Pulihkan di perangkat lain:** Buka **Pengaturan → Pulihkan** untuk mengembalikan akun, sesi login, skills, dan prompt cepat.
- **Multi-VPN aman:** Atur VPN global di **Pengaturan → VPN global** atau atur jalur khusus per akun lewat **⋯ → Atur VPN**. Akun dengan konfigurasi WireGuard yang sama otomatis berbagi satu tunnel agar banyak akun tetap lancar dibuka bersamaan tanpa konflik koneksi. Jika jalur VPN gagal atau negara tidak sesuai, jendela Muse otomatis diblokir agar IP asli tidak bocor.
- **Jaga kerahasiaan data:** Jangan pernah membagikan folder `.data`, berkas `.mwb`, kode pairing, atau berkas konfigurasi `.conf` VPN Anda.

## Memperbarui aplikasi

- **Pengguna installer Windows (otomatis di dalam aplikasi):** Setiap kali rilis baru diterbitkan di [Releases](https://github.com/abnibsth/muse-workspace/releases), notifikasi **`Update vX.Y.Z`** akan muncul di bilah atas (maupun di **Pengaturan → Versi aplikasi**). Klik **Update sekarang** — aplikasi akan mengunduh installer resmi dari `abnibsth/muse-workspace`, memverifikasi checksum SHA-256, memasang pembaruan secara otomatis tanpa menghapus akun/sesi, lalu memulai ulang sendiri.
- **Pengguna kode sumber (`mulai.cmd`):** Keluar dari aplikasi lewat klik kanan ikon di system tray (**Keluar**), lalu jalankan di folder proyek:

```powershell
git pull --ff-only
cargo build --locked
.\mulai.cmd
```

Muat ulang tab browser setelah server lokal kembali berjalan.

## Solusi cepat

| Gejala | Langkah perbaikan |
| --- | --- |
| Browser tidak terhubung ke `localhost:7878` | Pastikan aplikasi berjalan di system tray, lalu pilih **Buka Web di browser**. |
| Karakter di Virtual Office terasa diam / tidak berjalan santai | Cek toggle aktivitas mandiri di kontrol kanan bawah kantor atau di **Pengaturan → Kantor Virtual**. |
| Halaman Muse tidak terbaca atau gagal muat | Tekan **Tampilkan di sini** atau cek status koneksi VPN melalui **Pengaturan → Uji**. |
| Build gagal dengan `os error 32` | Tutup aplikasi yang sedang berjalan (**Keluar** di tray) sebelum menjalankan `cargo build`. |
| `gcc` atau `dlltool` tidak ditemukan saat build | Pastikan `WinLibs` terpasang lalu buka ulang jendela PowerShell dan cek `gcc --version`. |

Menemukan bug atau ingin mengusulkan fitur baru? [Buat issue di GitHub](https://github.com/abnibsth/muse-workspace/issues/new/choose) tanpa menyertakan data pribadi, token, atau isi obrolan akun.

---

<p align="center">
  <a href="SECURITY.md">Keamanan</a> · <a href="CONTRIBUTING.md">Kontribusi</a> · <a href="LICENSE">Lisensi MIT</a>
</p>

<p align="center">
  <sub>Dikustomisasi oleh <a href="https://github.com/abnibsth">abnibsth</a> di atas basis open-source Muse Workspace (MIT). Proyek independen dan tidak berafiliasi dengan Meta. Gunakan setiap akun sesuai ketentuan layanan Muse.</sub>
</p>
