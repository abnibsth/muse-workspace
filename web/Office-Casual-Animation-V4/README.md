# Office Casual Animation V4

An animated character asset pack for Muse Workspace's existing office map. Preserve the current map, UI, account IDs and chair occlusion; replace the old character render assets and animation behavior.

## Quick start
1. Extract the whole folder into the project's `web/Office-Casual-Animation-V4/`.
2. Open `preview.html` in a browser from the extracted folder, or view `motion-preview.gif`.
3. Give `PROMPT-ANTIGRAVITY.md` to your coding agent. It contains integration instructions and acceptance tests. The project may require registering the assets in its host/static asset registry and service worker.
4. Use `manifest.json` to select character sprites and animation frames. `animation-helper.mjs` is a standalone example helper, not a complete replacement for the existing renderer.

## Assets
- Eight character IDs, matching the original V3 IDs.
- 16 unique drawn poses per character; 128 total.
- Transparent PNG atlas, 4 × 4 cells, 96 × 144 pixels each. Ground origin (48, 138).
- Rows: front walk, right walk (mirror for left), back walk, back-facing stand/lower/sit/typing.
- Walking clips use four frames at 8 fps. Sit/stand use three frames at 5 fps; working alternates two frames at 4 fps. Idle is a still pose.
- `portrait.png` is the original V3 runtime image for account portraits, not a walking sprite.
- `source/` contains the generated high-resolution artwork, while `assets/` contains prepared atlases for runtime.
- `asset-validation.json` records extraction and uniqueness checks.
- `node --test animation-helper.test.mjs` runs the standalone helper tests.

This is an asset kit, not a patch applied to the user's local application. Actual movement, scale, chair alignment, refresh behavior, and route transitions must be verified in Muse Workspace itself. Generated poses may have small visual differences across frames; left movement is mirrored, and typing is a simple two-frame loop. The map assets are unchanged and not bundled here.
