// --- Virtual AI Office V7.1: Floor 1 Recreation Footprints, Safe Segment, Arcade Approach & Pose Guard ---
// Koordinat dunia asli office-landscape.png (1672 x 941), khusus Lantai 1.
// Diselaraskan 1-ke-1 dengan web/Office-V7.1/recreation.mjs.

const OfficeRecreation = (() => {
  const arcade = Object.freeze({
    id: 'recreation-arcade',
    floor: 1,
    feet: Object.freeze([1527, 835]),
    entry: Object.freeze([1606, 824]),
    facing: 'up',
    clip: 'arcade',
    scale: 0.51,
  });

  // Rectangles tertutup di ruang dunia (offset (1162, 691) pada peta 1672 x 941).
  const solid = [
    [92, 106, 252, 130],   // display shelf (di bawah poster planet)
    [339, 105, 395, 139],  // arcade cabinet
    [45, 109, 80, 140],    // planter kiri
    [410, 84, 449, 117],   // planter kanan
    [76, 140, 201, 218],   // meja foosball + tuas
    [239, 140, 324, 183],  // beanbag oranye bawah
    [253, 123, 315, 145],  // beanbag oranye atas
    [298, 153, 351, 198],  // meja kecil tengah
    [341, 178, 424, 213],  // beanbag hijau bawah
    [350, 161, 419, 182],  // beanbag hijau tengah
    [365, 149, 406, 164],  // beanbag hijau atas
  ];

  const footprints = Object.freeze(
    solid.map(([a, b, c, d]) => Object.freeze([a + 1162, b + 691, c + 1162, d + 691]))
  );

  // Zona layar TV & arcade yang tidak boleh tertutup label nama.
  const noLabelRects = Object.freeze([
    Object.freeze({ id: 'smart_tv', floor: 2, x: 1386, y: 134, w: 134, h: 60 }),
    Object.freeze({ id: 'arcade_screen', floor: 1, x: 1500, y: 736, w: 58, h: 68 }),
  ]);

  function blocked(floor, x, y, r = 4) {
    if (floor !== 1) return false;
    return footprints.some(([l, t, h, b]) => x >= l - r && x <= h + r && y >= t - r && y <= b + r);
  }

  function safeSegment(floor, a, b, r = 4, other = () => false) {
    const steps = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1])));
    for (let i = 0; i <= steps; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / steps;
      const y = a[1] + ((b[1] - a[1]) * i) / steps;
      if (blocked(floor, x, y, r) || other(floor, x, y, r)) return false;
    }
    return true;
  }

  // Hanya dilalui setelah agen mencapai arcade.entry lewat pathfinding nyata.
  function approach(r = 4, other = () => false) {
    const path = [arcade.entry, [1576, 824], [1563, 835], [1545, 835], arcade.feet].map((p) => p.slice());
    return path.every((p, i) => !i || safeSegment(1, path[i - 1], p, r, other)) ? path : null;
  }

  function exitPath(r = 4, other = () => false) {
    const path = [arcade.feet, [1545, 835], [1563, 835], [1576, 824], arcade.entry].map((p) => p.slice());
    return path.every((p, i) => !i || safeSegment(1, path[i - 1], p, r, other)) ? path : null;
  }

  function arcadePose({ floor, x, y, owner, agentId, ready, pages, manifest, activity }) {
    if (
      activity !== 'arcade'
      || floor !== 1
      || !ready
      || !agentId
      || owner !== agentId
      || !Number.isFinite(x)
      || !Number.isFinite(y)
      || Math.hypot(x - 1527, y - 835) > 1
    ) {
      return null;
    }
    const c = manifest?.clips?.arcade;
    if (!c || c.anchor?.[1] !== 138 || !manifest.framesPerPage) return null;
    for (let i = c.start; i < c.start + c.count; i++) {
      const p = pages?.[Math.floor(i / manifest.framesPerPage)];
      const pw = p?.naturalWidth || p?.width || 0;
      const ph = p?.naturalHeight || p?.height || 0;
      if (!p || p.complete === false || !(pw > 0 && ph > 0)) return null;
    }
    return { key: 'arcade', x: 1527, y: 835, scale: arcade.scale, flip: false };
  }

  function nearestSafePoint(floor, x, y, map, r = 4) {
    if (floor !== 1 || !blocked(1, x, y, r)) return { x, y };
    for (let rad = 8; rad <= 160; rad += 8) {
      for (let ang = 0; ang < 16; ang++) {
        const theta = (Math.PI * 2 * ang) / 16;
        const cx = Math.round(x + Math.cos(theta) * rad);
        const cy = Math.round(y + Math.sin(theta) * rad);
        if (cx < 44 || cx > 1628 || cy < 530 || cy > 922) continue;
        if (blocked(1, cx, cy, r)) continue;
        if (map && typeof OfficeMap !== 'undefined') {
          const cell = OfficeMap.worldToCell(cx, cy, map.cell);
          if (!OfficeMap.isWalkable(map, cell.x, cell.y)) continue;
        }
        return { x: cx, y: cy };
      }
    }
    return { x: 1192, y: 876 };
  }

  return {
    arcade,
    footprints,
    noLabelRects,
    blocked,
    safeSegment,
    approach,
    exitPath,
    arcadePose,
    nearestSafePoint,
  };
})();
