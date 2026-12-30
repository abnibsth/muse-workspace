# Muse Workspace — Landscape Virtual Office

Replace the portrait Duplex map with the new landscape map asset `office-landscape.png`. The new scene is original artwork designed for widescreen desktops. Preserve the Obsidian Black theme, two-floor concept, existing V4 characters and all account, approval, chat, quota and task features.

## Layout and camera
- Use a single world canvas showing both levels. Never split floors into slides, tabs or pages.
- The default camera fits the entire landscape map into the available office viewport, accounting for topbar, optional right-hand detail panel and zoom controls. Maintain the asset's original aspect ratio; never stretch pixels along one axis. No forced portrait aspect ratio.
- Keep the map centered and visually prominent. Use the available desktop width. Add a fit-to-map control and preserve manual zoom/pan. Avoid resetting the zoom on account polling.
- Clicking a character may smoothly focus the camera or open the details panel; keep the close/focus controls clear. When the panel opens, avoid abrupt camera jumps.
- Keep the pure black interface and original colors of the pixel-art map; do not apply a dark overlay.
- Preserve avatar details, floor labels, status badges and nameplates. Keep labels readable and limit unnecessary stacked labels.

## World geometry
- The new asset has different dimensions and furniture locations. Do NOT reuse old portrait coordinates or scale them blindly.
- Inspect the art and rebuild or recalibrate all desk slots, seating, café, lounge, activities, collision polygons, occlusion surfaces, spawn and safe pathways against actual native pixel coordinates.
- Update stair connector using the real visible step positions. Route between both floor landings continuously. Keep both floors visible, even during travel.
- Preserve actor scale proportional to the furniture. Recheck sprite anchors and depth sorting at all desks, couches, stools and stair rails.
- Use existing V4 walk/sit/stand/working clips, with delta-time movement and idempotent state transitions. Do not use bouncing or teleporting as animation.

## Behavior and integration
- Preserve all autonomous idle activities that have proper assets, seat reservations, genuine Muse working/approval synchronization, and interactions.
- Work/approval status has priority over idle behavior. Never invent backend events or mark approval complete before Muse confirms.
- Handle asset registration and cache busting as appropriate. Keep old portrait map as optional fallback. Do not change user sessions, API, authentication or other unrelated behavior.
- Verify all routes, workstations, stair travel both directions, camera zoom, portrait fallback if kept, overlay panels, and multiple agents. Run existing JS/Rust tests and inspect in a real browser during animation, not only a screenshot.
