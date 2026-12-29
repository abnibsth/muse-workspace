//! Gabungkan sumber saat kompilasi agar web tetap bisa dibuka tanpa npm atau CDN.

pub const JS: &[u8] = concat!(
    include_str!("../../web/js/core.js"),
    include_str!("../../web/js/icons.js"),
    include_str!("../../web/js/accounts.js"),
    include_str!("../../web/js/chat.js"),
    include_str!("../../web/js/live.js"),
    include_str!("../../web/js/groups.js"),
    include_str!("../../web/js/prompts.js"),
    include_str!("../../web/js/export.js"),
    include_str!("../../web/js/tasks.js"),
    include_str!("../../web/js/skills.js"),
    include_str!("../../web/js/explore.js"),
    include_str!("../../web/js/update.js"),
    include_str!("../../web/js/settings.js"),
    include_str!("../../web/js/peers.js"),
    include_str!("../../web/js/office-sprites.js"),
    include_str!("../../web/js/office-map.js"),
    include_str!("../../web/js/office-characters.js"),
    include_str!("../../web/js/office-renderer.js"),
    include_str!("../../web/js/office.js"),
    include_str!("../../web/js/start.js"),
)
.as_bytes();

pub const CSS: &[u8] = concat!(
    include_str!("../../web/css/base.css"),
    include_str!("../../web/css/shell.css"),
    include_str!("../../web/css/accounts.css"),
    include_str!("../../web/css/chat.css"),
    include_str!("../../web/css/pages.css"),
    include_str!("../../web/css/explore.css"),
    include_str!("../../web/css/office.css"),
)
.as_bytes();

/// Aset statis Virtual AI Office (peta kantor + pack karakter V3).
pub fn office_asset(path: &str) -> Option<(&'static str, &'static [u8])> {
    Some(match path {
        "/office-map.jpg" => ("image/jpeg", include_bytes!("../../web/office-map.jpg")),
        "/Office-Casual-Characters-V3/manifest.json" => (
            "application/json; charset=utf-8",
            include_bytes!("../../web/Office-Casual-Characters-V3/manifest.json"),
        ),
        "/Office-Casual-Characters-V3/characters/runtime/agent-01-kai.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/runtime/agent-01-kai.png"),
        ),
        "/Office-Casual-Characters-V3/characters/runtime/agent-02-maya.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/runtime/agent-02-maya.png"),
        ),
        "/Office-Casual-Characters-V3/characters/runtime/agent-03-raka.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/runtime/agent-03-raka.png"),
        ),
        "/Office-Casual-Characters-V3/characters/runtime/agent-04-mira.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/runtime/agent-04-mira.png"),
        ),
        "/Office-Casual-Characters-V3/characters/runtime/agent-05-nina.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/runtime/agent-05-nina.png"),
        ),
        "/Office-Casual-Characters-V3/characters/runtime/agent-06-arman.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/runtime/agent-06-arman.png"),
        ),
        "/Office-Casual-Characters-V3/characters/runtime/agent-07-luna.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/runtime/agent-07-luna.png"),
        ),
        "/Office-Casual-Characters-V3/characters/runtime/agent-08-sami.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/runtime/agent-08-sami.png"),
        ),
        "/Office-Casual-Characters-V3/characters/master/agent-01-kai.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/master/agent-01-kai.png"),
        ),
        "/Office-Casual-Characters-V3/characters/master/agent-02-maya.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/master/agent-02-maya.png"),
        ),
        "/Office-Casual-Characters-V3/characters/master/agent-03-raka.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/master/agent-03-raka.png"),
        ),
        "/Office-Casual-Characters-V3/characters/master/agent-04-mira.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/master/agent-04-mira.png"),
        ),
        "/Office-Casual-Characters-V3/characters/master/agent-05-nina.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/master/agent-05-nina.png"),
        ),
        "/Office-Casual-Characters-V3/characters/master/agent-06-arman.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/master/agent-06-arman.png"),
        ),
        "/Office-Casual-Characters-V3/characters/master/agent-07-luna.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/master/agent-07-luna.png"),
        ),
        "/Office-Casual-Characters-V3/characters/master/agent-08-sami.png" => (
            "image/png",
            include_bytes!("../../web/Office-Casual-Characters-V3/characters/master/agent-08-sami.png"),
        ),
        _ => return None,
    })
}
