//! Pemeriksaan rilis resmi GitHub dan pemasangan pembaruan otomatis untuk Windows.
//! Seluruh unduhan dikunci ke repositori resmi `abnibsth/muse-workspace` melalui HTTPS.

use muse_core::sha256_hex;
use serde::Serialize;
use serde_json::Value;
use std::{
    fs,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Stdio,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::{process::Command, time::timeout};

pub const LATEST_API: &str = "https://api.github.com/repos/abnibsth/muse-workspace/releases/latest";
pub const RELEASES_URL: &str = "https://github.com/abnibsth/muse-workspace/releases";
const DOWNLOAD_PREFIX: &str = "https://github.com/abnibsth/muse-workspace/releases/download/";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const DETACHED_PROCESS: u32 = 0x0000_0008;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct UpdateInfo {
    pub current: String,
    pub latest: Option<String>,
    pub available: bool,
    pub release_url: String,
    pub release_notes: String,
    pub asset_name: Option<String>,
    #[serde(skip_serializing)]
    pub asset_url: Option<String>,
    pub asset_size: Option<u64>,
    #[serde(skip_serializing)]
    pub checksum_url: Option<String>,
    pub can_apply: bool,
    pub install_mode: String,
    pub checked_at_ms: i64,
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}

pub fn current_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

/// Mendeteksi apakah aplikasi berjalan dari hasil installer Windows atau dari folder build kode sumber.
pub fn detect_install_mode() -> String {
    let exe = std::env::current_exe()
        .ok()
        .and_then(|p| p.to_str().map(|s| s.to_ascii_lowercase()))
        .unwrap_or_default();
    if exe.contains("\\target\\debug\\") || exe.contains("\\target\\release\\") {
        "source".into()
    } else {
        "installer".into()
    }
}

fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let trimmed = raw.trim().strip_prefix('v').unwrap_or(raw.trim());
    let mut parts = trimmed.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next()?.parse::<u64>().ok()?;
    let patch_part = parts.next()?;
    if parts.next().is_some() {
        return None;
    }
    let patch = patch_part.parse::<u64>().ok()?;
    Some((major, minor, patch))
}

/// Benar apabila versi `candidate` lebih baru dibanding `current`.
pub fn is_newer(candidate: &str, current: &str) -> bool {
    match (parse_semver(candidate), parse_semver(current)) {
        (Some(a), Some(b)) => a > b,
        _ => false,
    }
}

fn is_safe_asset_name(name: &str) -> bool {
    !name.is_empty()
        && !name.contains("..")
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains('\0')
}

fn is_official_download_url(url: &str) -> bool {
    url.starts_with(DOWNLOAD_PREFIX) && !url.contains("..") && !url.contains('\0')
}

/// Mengurai JSON respons GitHub Releases `/releases/latest` secara ketat.
pub fn parse_release(json: &Value, current: &str) -> UpdateInfo {
    let install_mode = detect_install_mode();
    let base = UpdateInfo {
        current: current.into(),
        latest: None,
        available: false,
        release_url: RELEASES_URL.into(),
        release_notes: String::new(),
        asset_name: None,
        asset_url: None,
        asset_size: None,
        checksum_url: None,
        can_apply: false,
        install_mode,
        checked_at_ms: now_ms(),
    };

    if json.get("draft").and_then(Value::as_bool).unwrap_or(false)
        || json.get("prerelease").and_then(Value::as_bool).unwrap_or(false)
    {
        return base;
    }

    let Some(tag) = json.get("tag_name").and_then(Value::as_str) else {
        return base;
    };
    let Some((maj, min, pat)) = parse_semver(tag) else {
        return base;
    };
    let latest = format!("{maj}.{min}.{pat}");
    let available = is_newer(&latest, current);

    let release_url = json
        .get("html_url")
        .and_then(Value::as_str)
        .filter(|u| u.starts_with("https://github.com/abnibsth/muse-workspace/releases/"))
        .map(str::to_string)
        .unwrap_or_else(|| format!("{RELEASES_URL}/tag/v{latest}"));

    let release_notes = json
        .get("body")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .trim()
        .chars()
        .take(1200)
        .collect::<String>();

    let mut chosen_exe: Option<(i32, String, String, Option<u64>)> = None;
    let mut checksum_url: Option<String> = None;

    if let Some(assets) = json.get("assets").and_then(Value::as_array) {
        for asset in assets {
            let Some(name) = asset.get("name").and_then(Value::as_str) else { continue };
            let Some(url) = asset.get("browser_download_url").and_then(Value::as_str) else {
                continue;
            };
            if !is_safe_asset_name(name) || !is_official_download_url(url) {
                continue;
            }
            let lower = name.to_ascii_lowercase();
            if lower == "sha256sums.txt" || lower == "checksums.txt" {
                checksum_url = Some(url.to_string());
                continue;
            }
            if !lower.ends_with(".exe") {
                continue;
            }
            let score = i32::from(lower.contains("setup")) * 4
                + i32::from(lower.contains("x64")) * 2
                + i32::from(lower.contains("muse-workspace"));
            let size = asset.get("size").and_then(Value::as_u64);
            if chosen_exe.as_ref().is_none_or(|best| score > best.0) {
                chosen_exe = Some((score, name.to_string(), url.to_string(), size));
            }
        }
    }

    let (asset_name, asset_url, asset_size) = match chosen_exe {
        Some((_, n, u, s)) => (Some(n), Some(u), s),
        None => (None, None, None),
    };
    let can_apply = available && asset_url.is_some();

    UpdateInfo {
        current: current.into(),
        latest: Some(latest),
        available,
        release_url,
        release_notes,
        asset_name,
        asset_url,
        asset_size,
        checksum_url,
        can_apply,
        ..base
    }
}

/// Membaca SHA-256 hex untuk `filename` dari isi `SHA256SUMS.txt` (mendukung format sha256sum).
pub fn parse_checksum(text: &str, filename: &str) -> Option<String> {
    let target = filename.trim().to_ascii_lowercase();
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let Some(hash) = parts.next() else { continue };
        let Some(rest) = parts.next() else { continue };
        let candidate = rest.trim_start_matches('*').trim_start_matches("./").to_ascii_lowercase();
        let candidate_base = candidate.rsplit(['/', '\\']).next().unwrap_or(&candidate);
        if candidate_base == target
            && hash.len() == 64
            && hash.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

fn system_bin(name: &str) -> PathBuf {
    let root = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
    PathBuf::from(root).join("System32").join(name)
}

async fn curl_output(args: &[&str], wait_secs: u64) -> Result<(i32, Vec<u8>), &'static str> {
    let user_agent = format!("muse-workspace/{}", current_version());
    let mut cmd = Command::new(system_bin("curl.exe"));
    cmd.args(["--silent", "--show-error", "--location", "--proto", "=https", "-A", &user_agent])
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW);
    let out = timeout(Duration::from_secs(wait_secs), cmd.output())
        .await
        .map_err(|_| "waktu_habis")?
        .map_err(|_| "unduhan_gagal")?;
    let code = out.status.code().unwrap_or(-1);
    Ok((code, out.stdout))
}

/// Memeriksa rilis terbaru resmi dari GitHub Releases `abnibsth/muse-workspace`.
pub async fn fetch_latest() -> Result<UpdateInfo, &'static str> {
    let (code, stdout) = curl_output(
        &[
            "--max-time",
            "15",
            "-H",
            "Accept: application/vnd.github+json",
            "-w",
            "\n%{http_code}",
            LATEST_API,
        ],
        20,
    )
    .await?;
    if code != 0 {
        return Err("gagal_cek_update");
    }
    let text = String::from_utf8_lossy(&stdout);
    let (body, status_str) = text.rsplit_once('\n').unwrap_or(("", ""));
    let http_status = status_str.trim().parse::<u16>().unwrap_or(0);
    if http_status == 404 {
        // Repositori belum memiliki rilis berlabel; bukan galat fatal.
        return Ok(UpdateInfo {
            current: current_version().into(),
            latest: None,
            available: false,
            release_url: RELEASES_URL.into(),
            release_notes: String::new(),
            asset_name: None,
            asset_url: None,
            asset_size: None,
            checksum_url: None,
            can_apply: false,
            install_mode: detect_install_mode(),
            checked_at_ms: now_ms(),
        });
    }
    if http_status != 200 {
        return Err("gagal_cek_update");
    }
    let json: Value = serde_json::from_str(body).map_err(|_| "gagal_cek_update")?;
    Ok(parse_release(&json, current_version()))
}

/// Mengunduh installer `.exe` dari rilis resmi, memverifikasi header PE & SHA-256 (bila tersedia).
pub async fn download_and_stage(info: &UpdateInfo) -> Result<PathBuf, &'static str> {
    if !info.available {
        return Err("sudah_terbaru");
    }
    let Some(version) = info.latest.as_deref() else {
        return Err("sudah_terbaru");
    };
    let Some(asset_name) = info.asset_name.as_deref() else {
        return Err("installer_tidak_tersedia");
    };
    let Some(asset_url) = info.asset_url.as_deref() else {
        return Err("installer_tidak_tersedia");
    };
    if !is_safe_asset_name(asset_name)
        || !asset_name.to_ascii_lowercase().ends_with(".exe")
        || !is_official_download_url(asset_url)
    {
        return Err("installer_tidak_valid");
    }

    let stage_dir = std::env::temp_dir().join("muse-workspace-update");
    fs::create_dir_all(&stage_dir).map_err(|_| "unduhan_gagal")?;
    let installer = stage_dir.join(format!("muse-workspace-{version}-setup.exe"));
    let _ = fs::remove_file(&installer);
    let path_str = installer.to_string_lossy().to_string();

    let (code, _) = curl_output(
        &["--fail", "--max-time", "300", "--output", &path_str, asset_url],
        315,
    )
    .await?;
    if code != 0 || !installer.is_file() {
        let _ = fs::remove_file(&installer);
        return Err("unduhan_gagal");
    }

    let bytes = fs::read(&installer).map_err(|_| {
        let _ = fs::remove_file(&installer);
        "unduhan_gagal"
    })?;
    if bytes.len() < 1024 || !bytes.starts_with(b"MZ") {
        let _ = fs::remove_file(&installer);
        return Err("installer_tidak_valid");
    }

    // Verifikasi SHA-256 apabila rilis menyertakan SHA256SUMS.txt.
    if let Some(sum_url) = info.checksum_url.as_deref() {
        if is_official_download_url(sum_url) {
            if let Ok((0, sum_bytes)) = curl_output(&["--fail", "--max-time", "20", sum_url], 25).await {
                let sum_text = String::from_utf8_lossy(&sum_bytes);
                if let Some(expected) = parse_checksum(&sum_text, asset_name) {
                    if sha256_hex(&bytes) != expected {
                        let _ = fs::remove_file(&installer);
                        return Err("checksum_berbeda");
                    }
                }
            }
        }
    }

    Ok(installer)
}

/// Menjalankan skrip PowerShell terpisah yang menunggu proses ini keluar, memasang installer NSIS
/// secara senyap (`/S`), lalu menjalankan kembali aplikasi yang sudah diperbarui.
pub fn spawn_installer_and_relaunch(installer: &Path, current_pid: u32) -> Result<(), &'static str> {
    if !installer.is_file() {
        return Err("installer_tidak_tersedia");
    }
    let stage_dir = std::env::temp_dir().join("muse-workspace-update");
    fs::create_dir_all(&stage_dir).map_err(|_| "gagal_memasang")?;
    let script_path = stage_dir.join(format!("apply-{current_pid}.ps1"));
    let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$pidToWait = [int]$env:MW_UPDATER_PID
$installer = $env:MW_UPDATER_EXE
$fallbackExe = $env:MW_UPDATER_FALLBACK

for ($i = 0; $i -lt 30; $i++) {
  if (-not (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds 500
}
Start-Sleep -Milliseconds 400

if (Test-Path -LiteralPath $installer) {
  $proc = Start-Process -FilePath $installer -ArgumentList '/S' -Wait -PassThru
  Start-Sleep -Milliseconds 600
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'muse-workspace\muse-workspace.exe'),
    (Join-Path $env:ProgramFiles 'muse-workspace\muse-workspace.exe'),
    $fallbackExe
  )
  foreach ($exe in $candidates) {
    if ($exe -and (Test-Path -LiteralPath $exe)) {
      Start-Process -FilePath $exe
      break
    }
  }
  Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue
}
Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue
"#;
    fs::write(&script_path, script).map_err(|_| "gagal_memasang")?;

    let ps_exe = system_bin("WindowsPowerShell\\v1.0\\powershell.exe");
    let fallback_exe = std::env::current_exe()
        .ok()
        .and_then(|p| p.to_str().map(str::to_string))
        .unwrap_or_default();

    std::process::Command::new(ps_exe)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            &script_path.to_string_lossy(),
        ])
        .env("MW_UPDATER_PID", current_pid.to_string())
        .env("MW_UPDATER_EXE", installer.to_string_lossy().to_string())
        .env("MW_UPDATER_FALLBACK", fallback_exe)
        .creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "gagal_memasang")?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn semver_comparison_handles_multi_digit_versions() {
        assert!(is_newer("0.8.0", "0.7.0"));
        assert!(is_newer("v0.10.0", "0.9.9"));
        assert!(is_newer("1.0.0", "0.99.99"));
        assert!(!is_newer("0.7.0", "0.7.0"));
        assert!(!is_newer("0.6.9", "0.7.0"));
        assert!(!is_newer("android-v0.8.0", "0.7.0"));
    }

    #[test]
    fn parse_release_selects_official_nsis_exe_and_checksum() {
        let payload = json!({
            "tag_name": "v0.8.0",
            "draft": false,
            "prerelease": false,
            "html_url": "https://github.com/abnibsth/muse-workspace/releases/tag/v0.8.0",
            "body": "Virtual AI Office Landscape & Obsidian Black",
            "assets": [
                {
                    "name": "MuseWorkspace-beta.apk",
                    "size": 12000000,
                    "browser_download_url": "https://github.com/abnibsth/muse-workspace/releases/download/v0.8.0/MuseWorkspace-beta.apk"
                },
                {
                    "name": "muse-workspace_0.8.0_x64-setup.exe",
                    "size": 18450000,
                    "browser_download_url": "https://github.com/abnibsth/muse-workspace/releases/download/v0.8.0/muse-workspace_0.8.0_x64-setup.exe"
                },
                {
                    "name": "SHA256SUMS.txt",
                    "size": 128,
                    "browser_download_url": "https://github.com/abnibsth/muse-workspace/releases/download/v0.8.0/SHA256SUMS.txt"
                }
            ]
        });
        let info = parse_release(&payload, "0.7.0");
        assert!(info.available);
        assert!(info.can_apply);
        assert_eq!(info.latest.as_deref(), Some("0.8.0"));
        assert_eq!(info.asset_name.as_deref(), Some("muse-workspace_0.8.0_x64-setup.exe"));
        assert_eq!(info.asset_size, Some(18450000));
        assert!(info.checksum_url.is_some());
    }

    #[test]
    fn parse_release_rejects_foreign_urls_and_drafts() {
        let foreign = json!({
            "tag_name": "v0.9.0",
            "assets": [{
                "name": "muse-workspace_0.9.0_x64-setup.exe",
                "browser_download_url": "https://evil.example/muse-workspace_0.9.0_x64-setup.exe"
            }]
        });
        let info = parse_release(&foreign, "0.7.0");
        assert!(info.available);
        assert!(!info.can_apply);
        assert!(info.asset_url.is_none());

        let draft = json!({
            "tag_name": "v0.9.0",
            "draft": true
        });
        assert!(!parse_release(&draft, "0.7.0").available);
    }

    #[test]
    fn parse_checksum_reads_standard_sha256sums() {
        let sum = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let text = format!("{sum}  muse-workspace_0.8.0_x64-setup.exe\n");
        assert_eq!(
            parse_checksum(&text, "muse-workspace_0.8.0_x64-setup.exe").as_deref(),
            Some(sum)
        );
        assert!(parse_checksum(&text, "other.exe").is_none());
    }
}
