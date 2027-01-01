use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Account {
    pub id: String,
    pub alias: String,
    pub tags: Vec<String>,
    pub pinned: bool,
    /// `None` berarti belum pernah diperiksa.
    pub logged_in: Option<bool>,
    pub quota: Option<Quota>,
    /// `None` berarti belum pernah dibaca.
    pub tasks: Option<TaskList>,
    /// Tetap memakai internet biasa walaupun VPN dinyalakan.
    pub direct: bool,
    /// Avatar Muse sebagai data URL, disalin dari halaman akun.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub avatar: Option<String>,
    /// Penampilan karakter 2D di Virtual AI Office.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub character: Option<CharacterAppearance>,
    /// Personalisasi agen Command Center (role, instruksi, meja kerja, kepribadian, preferensi).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profile: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct CharacterAppearance {
    /// ID karakter V3 dari manifest.json, misalnya `agent-01-kai`.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub sprite_id: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub skin: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub hair_style: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub hair_color: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub outfit: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub outfit_color: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub accessory: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct TaskList {
    pub items: Vec<Task>,
    pub updated_at_ms: i64,
}

/// Tugas terjadwal, dengan teks seperti yang ditampilkan Muse.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Task {
    pub title: String,
    /// Jadwal berikutnya, misalnya `in 15 min`.
    pub next: String,
    /// Pengulangan, misalnya `Every 30 minutes`.
    pub repeat: String,
    pub paused: bool,
}

/// Pesan siap pakai.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Prompt {
    pub id: String,
    pub name: String,
    pub text: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Quota {
    pub plan_label: String,
    pub plan_value: String,
    pub plan_used_percent: Option<u8>,
    pub reset_text: Option<String>,
    pub extra_value: Option<String>,
    pub extra_used_percent: Option<u8>,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Skill {
    pub id: String,
    pub name: String,
    pub description: String,
    pub content: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Device {
    pub id: String,
    pub name: String,
    pub token_hash: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Data {
    pub accounts: Vec<Account>,
    pub skills: Vec<Skill>,
    pub devices: Vec<Device>,
    pub groups: Vec<Group>,
    pub prompts: Vec<Prompt>,
    pub agents: Vec<Agent>,
    /// VPN global.
    pub network: Network,
    /// VPN khusus per akun, dengan ID akun sebagai kunci. Dipakai walaupun VPN global mati.
    pub account_networks: BTreeMap<String, Network>,
    /// Notifikasi Windows dimatikan.
    pub mute: bool,
    /// Persetujuan di Muse ditekan otomatis. Mati kecuali pemilik menyalakannya sendiri.
    pub auto_approve: bool,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum NetworkKind {
    #[default]
    WireGuard,
    Proxy,
}

/// Jalur jaringan untuk jendela Muse.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Network {
    pub enabled: bool,
    pub kind: NetworkKind,
    /// Kode negara dua huruf; kosong berarti tidak diperiksa.
    pub country: String,
    /// Alamat proxy atau isi file WireGuard, disegel dengan akun Windows.
    pub sealed_config: String,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AgentKind {
    /// API yang kompatibel dengan OpenAI.
    #[default]
    Api,
    Claude,
    Codex,
}

/// Anggota grup selain akun Muse.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Agent {
    pub id: String,
    pub name: String,
    pub kind: AgentKind,
    pub base_url: String,
    /// Kosong berarti model bawaan alatnya.
    pub model: String,
    /// Kunci API yang disegel dengan akun Windows.
    pub sealed_key: String,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GroupMode {
    /// Semua anggota menjawab bersamaan.
    #[default]
    Parallel,
    /// Semua menjawab, lalu anggota pertama menyimpulkan.
    Review,
    /// Bergiliran, masing-masing melanjutkan jawaban sebelumnya.
    Relay,
    Leader,
    Network,
    Hybrid,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ReplyStatus {
    #[default]
    Waiting,
    Answering,
    Done,
    Failed,
}

fn default_true() -> bool {
    true
}

fn default_discuss_rounds() -> u8 {
    2
}

fn default_quota_floor() -> u8 {
    10
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct GroupMessage {
    pub id: String,
    /// `None` untuk pesan pemilik.
    pub account_id: Option<String>,
    pub name: String,
    pub text: String,
    /// Kesimpulan pada mode tinjau.
    pub summary: bool,
    pub status: ReplyStatus,
    pub error: Option<String>,
    pub created_at_ms: i64,
    /// ID anggota yang diminta menjawab. Kosong berarti semua.
    pub to: Vec<String>,
    /// ID anggota yang sudah menerima pesan ini.
    pub seen_by: Vec<String>,
    /// ID pesan yang dibalas (reply).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reply_to: Option<String>,
    /// Mode pengiriman eksplisit: direct, parallel, sequential, discuss.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub delivery_mode: Option<String>,
    /// Nama berkas lampiran yang disertakan pada pesan.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub attachments: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct GroupDoc {
    pub id: String,
    pub title: String,
    pub content: String,
    #[serde(default = "default_true")]
    pub shared: bool,
    pub added_at_ms: i64,
    pub added_by: String,
}

impl Default for GroupDoc {
    fn default() -> Self {
        Self {
            id: String::new(),
            title: String::new(),
            content: String::new(),
            shared: true,
            added_at_ms: 0,
            added_by: String::new(),
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct GroupDeliverable {
    pub id: String,
    pub title: String,
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub author_id: Option<String>,
    pub author_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message_id: Option<String>,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct GroupTask {
    pub id: String,
    pub title: String,
    pub description: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub assignee_id: Option<String>,
    pub status: String,
    pub result: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Group {
    pub id: String,
    pub name: String,
    pub mode: GroupMode,
    /// ID akun Muse atau `Agent`, menurut urutan giliran.
    pub members: Vec<String>,
    pub roles: BTreeMap<String, String>,
    pub messages: Vec<GroupMessage>,
    /// Tujuan proyek grup (Shared Context).
    #[serde(default)]
    pub goal: String,
    /// Instruksi khusus proyek untuk seluruh anggota grup.
    #[serde(default)]
    pub instructions: String,
    /// Persetujuan pengguna untuk berbagi konteks proyek & hasil kerja antar anggota grup.
    #[serde(default = "default_true")]
    pub shared_context: bool,
    /// Dokumen atau referensi proyek yang dibagikan secara selektif.
    #[serde(default)]
    pub documents: Vec<GroupDoc>,
    /// Hasil pekerjaan proyek yang dikurasi.
    #[serde(default)]
    pub deliverables: Vec<GroupDeliverable>,
    /// Tugas terstruktur di dalam proyek grup.
    #[serde(default)]
    pub tasks: Vec<GroupTask>,
    /// Batas maksimal putaran diskusi antar-agen (1..=3) untuk mencegah infinite loop.
    #[serde(default = "default_discuss_rounds")]
    pub max_discussion_rounds: u8,
    /// Batas minimum sisa kuota (%) agar diskusi terbatas berhenti aman.
    #[serde(default = "default_quota_floor")]
    pub quota_limit_percent: u8,
}

impl Default for Group {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            mode: GroupMode::default(),
            members: Vec::new(),
            roles: BTreeMap::new(),
            messages: Vec::new(),
            goal: String::new(),
            instructions: String::new(),
            shared_context: true,
            documents: Vec::new(),
            deliverables: Vec::new(),
            tasks: Vec::new(),
            max_discussion_rounds: default_discuss_rounds(),
            quota_limit_percent: default_quota_floor(),
        }
    }
}
