//! Gabungkan sumber saat kompilasi agar web tetap bisa dibuka tanpa npm atau CDN.

pub const JS: &[u8] = concat!(
    include_str!("../../web/js/core.js"),
    include_str!("../../web/js/icons.js"),
    include_str!("../../web/js/agent-profiles.js"),
    include_str!("../../web/js/agent-status.js"),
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
    include_str!("../../web/js/office-environment.js"),
    include_str!("../../web/js/office-lighting.js"),
    include_str!("../../web/js/office-furniture.js"),
    include_str!("../../web/js/office-audio.js"),
    include_str!("../../web/js/office-controls.js"),
    include_str!("../../web/Office-Activity-V6/clock.js"),
    "\n",
    include_str!("../../web/Office-V7/player.js"),
    ";\n",
    include_str!("../../web/Office-V8.1/glass.js"),
    ";\n",
    include_str!("../../web/js/office-glass.js"),
    include_str!("../../web/js/office-sprites.js"),
    include_str!("../../web/js/office-recreation.js"),
    include_str!("../../web/js/office-seating.js"),
    include_str!("../../web/js/office-map.js"),
    include_str!("../../web/js/office-behavior.js"),
    include_str!("../../web/js/office-characters.js"),
    include_str!("../../web/js/office-pet.js"),
    include_str!("../../web/js/office-renderer.js"),
    include_str!("../../web/js/command-bar.js"),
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
    include_str!("../../web/css/crystal.css"),
    include_str!("../../web/css/command-center.css"),
)
.as_bytes();

/// Aset statis Virtual AI Office (peta landscape dua lantai + fallback duplex/single + pack animasi V4 + V3).
pub fn office_asset(path: &str) -> Option<(&'static str, &'static [u8])> {
    Some(match path {
        "/Virtual-AI-Office-Landscape/office-landscape.png" => {
            ("image/png", include_bytes!("../../web/Virtual-AI-Office-Landscape/office-landscape.png"))
        }
        "/Virtual-AI-Office-Landscape/map-guide.json" => (
            "application/json; charset=utf-8",
            include_bytes!("../../web/Virtual-AI-Office-Landscape/map-guide.json"),
        ),
        "/Virtual-AI-Office-Duplex/office-duplex.png" => {
            ("image/png", include_bytes!("../../web/Virtual-AI-Office-Duplex/office-duplex.png"))
        }
        "/Virtual-AI-Office-Duplex/map-guide.json" => (
            "application/json; charset=utf-8",
            include_bytes!("../../web/Virtual-AI-Office-Duplex/map-guide.json"),
        ),
        "/office-map.jpg" => ("image/jpeg", include_bytes!("../../web/office-map.jpg")),
        // Pack animasi karakter V4 (spritesheet 4x4 96x144 + portrait)
        "/Office-Casual-Animation-V4/manifest.json" => (
            "application/json; charset=utf-8",
            include_bytes!("../../web/Office-Casual-Animation-V4/manifest.json"),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-01-kai/spritesheet.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-01-kai/spritesheet.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-01-kai/portrait.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-01-kai/portrait.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-02-maya/spritesheet.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-02-maya/spritesheet.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-02-maya/portrait.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-02-maya/portrait.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-03-raka/spritesheet.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-03-raka/spritesheet.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-03-raka/portrait.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-03-raka/portrait.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-04-mira/spritesheet.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-04-mira/spritesheet.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-04-mira/portrait.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-04-mira/portrait.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-05-nina/spritesheet.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-05-nina/spritesheet.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-05-nina/portrait.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-05-nina/portrait.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-06-arman/spritesheet.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-06-arman/spritesheet.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-06-arman/portrait.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-06-arman/portrait.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-07-luna/spritesheet.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-07-luna/spritesheet.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-07-luna/portrait.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-07-luna/portrait.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-08-sami/spritesheet.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-08-sami/spritesheet.png"
            ),
        ),
        "/Office-Casual-Animation-V4/assets/characters/agent-08-sami/portrait.png" => (
            "image/png",
            include_bytes!(
                "../../web/Office-Casual-Animation-V4/assets/characters/agent-08-sami/portrait.png"
            ),
        ),
        // Pack animasi aktivitas V6 (atlas 8 kolom 32 frame per aktivitas + kucing 4 kolom)
        "/Office-Activity-V6/manifest.json" => {
            ("application/json; charset=utf-8", include_bytes!("../../web/Office-Activity-V6/manifest.json"))
        }
        "/Office-Activity-V6/clock.js" => {
            ("text/javascript; charset=utf-8", include_bytes!("../../web/Office-Activity-V6/clock.js"))
        }
        "/Office-Activity-V6/assets/cat.png" => {
            ("image/png", include_bytes!("../../web/Office-Activity-V6/assets/cat.png"))
        }
        "/Office-Activity-V6/assets/agent-01-kai.png" => {
            ("image/png", include_bytes!("../../web/Office-Activity-V6/assets/agent-01-kai.png"))
        }
        "/Office-Activity-V6/assets/agent-02-maya.png" => {
            ("image/png", include_bytes!("../../web/Office-Activity-V6/assets/agent-02-maya.png"))
        }
        "/Office-Activity-V6/assets/agent-03-raka.png" => {
            ("image/png", include_bytes!("../../web/Office-Activity-V6/assets/agent-03-raka.png"))
        }
        "/Office-Activity-V6/assets/agent-04-mira.png" => {
            ("image/png", include_bytes!("../../web/Office-Activity-V6/assets/agent-04-mira.png"))
        }
        "/Office-Activity-V6/assets/agent-05-nina.png" => {
            ("image/png", include_bytes!("../../web/Office-Activity-V6/assets/agent-05-nina.png"))
        }
        "/Office-Activity-V6/assets/agent-06-arman.png" => {
            ("image/png", include_bytes!("../../web/Office-Activity-V6/assets/agent-06-arman.png"))
        }
        "/Office-Activity-V6/assets/agent-07-luna.png" => {
            ("image/png", include_bytes!("../../web/Office-Activity-V6/assets/agent-07-luna.png"))
        }
        "/Office-Activity-V6/assets/agent-08-sami.png" => {
            ("image/png", include_bytes!("../../web/Office-Activity-V6/assets/agent-08-sami.png"))
        }
        // Pack animasi Office V7 (16 halaman directional + 7 atlas channel TV + player)
        "/Office-V7/manifest.json" => {
            ("application/json; charset=utf-8", include_bytes!("../../web/Office-V7/manifest.json"))
        }
        "/Office-V7/player.js" => {
            ("text/javascript; charset=utf-8", include_bytes!("../../web/Office-V7/player.js"))
        }
        "/Office-V7/agents/agent-01-kai-0.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-01-kai-0.png"))
        }
        "/Office-V7/agents/agent-01-kai-1.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-01-kai-1.png"))
        }
        "/Office-V7/agents/agent-02-maya-0.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-02-maya-0.png"))
        }
        "/Office-V7/agents/agent-02-maya-1.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-02-maya-1.png"))
        }
        "/Office-V7/agents/agent-03-raka-0.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-03-raka-0.png"))
        }
        "/Office-V7/agents/agent-03-raka-1.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-03-raka-1.png"))
        }
        "/Office-V7/agents/agent-04-mira-0.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-04-mira-0.png"))
        }
        "/Office-V7/agents/agent-04-mira-1.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-04-mira-1.png"))
        }
        "/Office-V7/agents/agent-05-nina-0.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-05-nina-0.png"))
        }
        "/Office-V7/agents/agent-05-nina-1.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-05-nina-1.png"))
        }
        "/Office-V7/agents/agent-06-arman-0.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-06-arman-0.png"))
        }
        "/Office-V7/agents/agent-06-arman-1.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-06-arman-1.png"))
        }
        "/Office-V7/agents/agent-07-luna-0.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-07-luna-0.png"))
        }
        "/Office-V7/agents/agent-07-luna-1.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-07-luna-1.png"))
        }
        "/Office-V7/agents/agent-08-sami-0.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-08-sami-0.png"))
        }
        "/Office-V7/agents/agent-08-sami-1.png" => {
            ("image/png", include_bytes!("../../web/Office-V7/agents/agent-08-sami-1.png"))
        }
        "/Office-V7/tv/nature.png" => ("image/png", include_bytes!("../../web/Office-V7/tv/nature.png")),
        "/Office-V7/tv/aquarium.png" => ("image/png", include_bytes!("../../web/Office-V7/tv/aquarium.png")),
        "/Office-V7/tv/racing.png" => ("image/png", include_bytes!("../../web/Office-V7/tv/racing.png")),
        "/Office-V7/tv/football.png" => ("image/png", include_bytes!("../../web/Office-V7/tv/football.png")),
        "/Office-V7/tv/cartoon.png" => ("image/png", include_bytes!("../../web/Office-V7/tv/cartoon.png")),
        "/Office-V7/tv/night.png" => ("image/png", include_bytes!("../../web/Office-V7/tv/night.png")),
        "/Office-V7/tv/retro.png" => ("image/png", include_bytes!("../../web/Office-V7/tv/retro.png")),
        // Lapisan sekat kaca & pintu geser otomatis Office V8.1 (11 PNG, tanpa file demo)
        "/Office-V8.1/layers/leaf-1.png" => {
            ("image/png", include_bytes!("../../web/Office-V8.1/layers/leaf-1.png"))
        }
        "/Office-V8.1/layers/leaf1.png" => {
            ("image/png", include_bytes!("../../web/Office-V8.1/layers/leaf1.png"))
        }
        "/Office-V8.1/layers/meeting-foot.png" => {
            ("image/png", include_bytes!("../../web/Office-V8.1/layers/meeting-foot.png"))
        }
        "/Office-V8.1/layers/meeting-north.png" => {
            ("image/png", include_bytes!("../../web/Office-V8.1/layers/meeting-north.png"))
        }
        "/Office-V8.1/layers/meeting-south.png" => {
            ("image/png", include_bytes!("../../web/Office-V8.1/layers/meeting-south.png"))
        }
        "/Office-V8.1/layers/studio-foot.png" => {
            ("image/png", include_bytes!("../../web/Office-V8.1/layers/studio-foot.png"))
        }
        "/Office-V8.1/layers/studio-north.png" => {
            ("image/png", include_bytes!("../../web/Office-V8.1/layers/studio-north.png"))
        }
        "/Office-V8.1/layers/studio-south.png" => {
            ("image/png", include_bytes!("../../web/Office-V8.1/layers/studio-south.png"))
        }
        "/Office-V8.1/layers/focus-foot.png" => {
            ("image/png", include_bytes!("../../web/Office-V8.1/layers/focus-foot.png"))
        }
        "/Office-V8.1/layers/focus-north.png" => {
            ("image/png", include_bytes!("../../web/Office-V8.1/layers/focus-north.png"))
        }
        "/Office-V8.1/layers/focus-south.png" => {
            ("image/png", include_bytes!("../../web/Office-V8.1/layers/focus-south.png"))
        }
        _ => return None,
    })
}
