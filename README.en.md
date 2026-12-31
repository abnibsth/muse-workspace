<p align="center"><img src=".github/assets/logo.svg" width="72" alt="Muse Workspace Logo"></p>
<h1 align="center">Muse Workspace</h1>
<p align="center">
  An interactive two-floor Virtual AI Office to monitor all your Muse accounts in real time.<br>
  Featuring Office Casual V4 pixel-art characters, live interactive approvals, autonomous idle behavior, per-account VPN, and the <strong>Obsidian Black</strong> monochrome theme.
</p>

<p align="center">
  <a href="https://github.com/abnibsth/muse-workspace/releases"><img src="https://img.shields.io/badge/Windows-Rust%20%C2%B7%20Tauri%20v2-111111?style=for-the-badge&logo=windows&logoColor=white" alt="Windows Rust Tauri v2"></a>
  <a href="#standalone-android"><img src="https://img.shields.io/badge/Android-Kotlin%20%C2%B7%20APK-111111?style=for-the-badge&logo=android&logoColor=white" alt="Android Kotlin APK"></a>
  <a href="#virtual-ai-office"><img src="https://img.shields.io/badge/Virtual%20Office-2%20Floors%20%C2%B7%20V4-111111?style=for-the-badge" alt="Virtual Office 2 Floors V4"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-111111?style=for-the-badge" alt="MIT License"></a>
</p>

<p align="center"><a href="./README.md">Indonesia</a> · <strong>English</strong></p>

<p align="center">
  <a href=".github/assets/virtual-office.png"><img src=".github/assets/virtual-office.png" width="100%" alt="Two-floor Virtual AI Office in Obsidian Black theme with V4 characters working at desks, climbing stairs, amber approval indicator, and interactive approval popover"></a>
  <br>
  <sub>Two-floor Landscape Virtual AI Office in <strong>Obsidian Black</strong> with live status sync, V4 pixel-art characters, and interactive approval popover. All accounts and chats shown are examples.</sub>
</p>

---

## Virtual AI Office

The **Home (Beranda)** view renders a continuous 16:9 widescreen two-floor pixel-art office where every registered Muse account is represented by an animated 2D agent:

- **Two floors visible together:** Floor 1 (6 main workstations, 3 creative design desks, coffee bar, meeting table, reading lounge, arcade & foosball) and Floor 2 (library, rattan balcony, indoor conservatory, 2 quiet desks, gaming lounge) share one continuous canvas.
- **Natural two-lane staircase navigation:** Multi-floor A* pathfinding routes characters smoothly up and down the center stairs (separate up/down lanes, railing occlusion, zero teleporting or bouncing).
- **Real-time Muse status sync:** Agents reflect live account states—**Ready** (green), **Working** (soft blue; walks to desk, sits, and types), **Waiting Approval** (amber; pauses typing with a gentle pulsing shield-alert badge), and **Completed / Offline**.
- **Full camera controls:** Smooth zoom, drag pan, camera reset, focus selected agent, fullscreen mode, plus quick toggles for animations and autonomous behavior.

## V4 Characters, Approvals & Autonomous Behavior

<p align="center">
  <a href=".github/assets/fitur-office.png"><img src=".github/assets/fitur-office.png" width="100%" alt="Office Casual Animation V4 8-character gallery, Liquid Glass agent detail panel, and autonomous behavior highlights"></a>
</p>

- **8 Office Casual V4 characters:** Persistent per-account selection (`Kai`, `Maya`, `Raka`, `Mira`, `Nina`, `Arman`, `Luna`, `Sami`) with 4-direction walking, sitting, standing, and typing animations.
- **Autonomous idle behavior:** 29 visual activities across both floors with furniture reservation and zero backend quota usage—real Muse tasks always take priority.
- **Interactive approval popover:** Click the amber badge above any waiting character to inspect the exact Muse request and act via native buttons (**Allow** / **Deny** / **Open Chat**) with duplicate-submission and expiration protection.

## Obsidian Black & Glass Light Themes

<p align="center">
  <a href=".github/assets/tema.png"><img src=".github/assets/tema.png" width="100%" alt="Obsidian Black pure monochrome #000000 and Glass Light side-by-side comparison"></a>
</p>

- **Obsidian Black:** Pure `#000000` canvas, `#0A0A0A` panels/sidebar, `#111111` cards, `#1C1C1C` selection, crisp `#262626` borders, `#F5F5F5`/`#A1A1AA` typography, pure white primary buttons, and zero dark overlay over the pixel-art office.
- **Glass Light & System:** Clean neutral light surface or automatic OS-matched theme.

## Build from Source (Windows)

Requirements: **Windows 10/11 x64**, **WebView2 Runtime**, Git, Rust (`stable-x86_64-pc-windows-gnu`), and WinLibs MinGW.

```powershell
git clone https://github.com/abnibsth/muse-workspace.git
Set-Location muse-workspace
rustup toolchain install stable-x86_64-pc-windows-gnu
rustup override set stable-x86_64-pc-windows-gnu
cargo build --locked
.\mulai.cmd
```

Desktop opens in its own WebView2 window by default. Close to hide it, double-click the tray icon to restore it, or choose **Keluar** to quit. For Web, right-click the tray icon and choose **Buka Web di browser** (`http://localhost:7878`). Both modes share accounts but have separate device sessions. Windows notification links still open in the browser.

## Standalone Android

Build the Android APK from source (requires JDK 17/21, Android SDK Platform 35, Build Tools 35.0.0, and `ANDROID_HOME`):

```powershell
.\android\gradlew.bat -p android assembleBeta testBetaUnitTest
```

Output APK: `android/build/outputs/apk/beta/MuseWorkspace-beta.apk`.

## Security, Backup & Troubleshooting

- **Encrypted backups:** Create password-protected `.mwb` backups in **Settings → Backup** before switching machines or installation methods.
- **Per-account VPN:** Configure global or per-account WireGuard/proxy routes; identical WireGuard configs automatically share a single `wireproxy` tunnel so multiple accounts run simultaneously without handshake collisions.
- **Report issues:** [Open an issue](https://github.com/abnibsth/muse-workspace/issues/new/choose) without sharing credentials, `.data` files, or chat logs.

---

<p align="center">
  <a href="SECURITY.md">Security</a> · <a href="CONTRIBUTING.md">Contributing</a> · <a href="LICENSE">MIT License</a>
</p>

<p align="center">
  <sub>Customized by <a href="https://github.com/abnibsth">abnibsth</a> on top of the open-source Muse Workspace project (MIT). Independent project not affiliated with Meta.</sub>
</p>
