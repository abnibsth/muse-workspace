# Virtual AI Office — Duplex

Original cozy 2D office art with both floors visible in one image.

- `office-duplex.png`: new single-map artwork, 1086 × 1448 px, no characters or UI.
- `map-guide.json`: approximate starter centerline for traversing the staircase and logical floor IDs. Not a complete navigation mesh.
- `PROMPT-ANTIGRAVITY.md`: implementation instructions and acceptance tests.

Extract the complete folder into `muse-workspace/web/Virtual-AI-Office-Duplex/`. Give your coding agent the prompt and ask it to adapt the existing map renderer and navigation. Retain the original map as fallback and keep V4 character assets. The new layout is redrawn at a different scale, so all existing desk, seat, obstacle, and occlusion coordinates must be recalibrated. Both floors remain visible, with continuous agent movement along the stairs. No separate page or slide.

The artwork is ready as a visual asset, but the local application's pathfinding, animation, seat alignment, and status integration have not been implemented or tested here.
