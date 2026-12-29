// --- Virtual AI Office: Exact Collision Grid, Workstations, Zones & A* Pathfinding ---
// Selaras 1-ke-1 dengan aset peta kantor original web/office-map.jpg (1536 x 1024 px).
// Grid navigasi 48 x 32 sel (32 x 32 px per sel).

const OfficeMap = (() => {
  const PIXEL_W = 1536;
  const PIXEL_H = 1024;
  const CELL = 32;
  const COLS = 48;
  const ROWS = 32;

  function build() {
    // 0 = dapat dilalui, 1 = terhalang dinding atau furnitur
    const blocked = Array.from({ length: ROWS }, () => Array(COLS).fill(0));

    const blockRect = (x0, y0, x1, y1) => {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (y >= 0 && y < ROWS && x >= 0 && x < COLS) blocked[y][x] = 1;
        }
      }
    };

    const clearRect = (x0, y0, x1, y1) => {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (y >= 0 && y < ROWS && x >= 0 && x < COLS) blocked[y][x] = 0;
        }
      }
    };

    // 1. Dinding perimeter luar & jendela
    blockRect(0, 0, COLS - 1, 3);       // Dinding & jendela atas
    blockRect(0, 0, 1, ROWS - 1);       // Dinding kiri
    blockRect(46, 0, 47, ROWS - 1);     // Dinding kanan
    blockRect(0, 30, COLS - 1, 31);     // Dinding bawah
    // Pot bunga mengapit pintu masuk bawah
    blockRect(14, 28, 19, 30);
    blockRect(27, 28, 32, 30);

    // 2. Coffee Bar & Café (kiri atas)
    blockRect(2, 4, 12, 9);             // Kulkas, mesin espresso, konter bar & 3 kursi bar
    blockRect(2, 9, 5, 11);             // Meja kafe bundar & 2 kursi hijau

    // 3. Tanaman besar pengapit area kerja utama
    blockRect(13, 4, 14, 6);
    blockRect(30, 4, 32, 6);

    // 4. Area Workstation Utama (karpet hijau tengah atas: 6 meja kerja)
    // Baris atas meja (kursi berada di y=8, dibiarkan walkable agar karakter bisa menuju kursi)
    blockRect(16, 5, 19, 7);
    blockRect(21, 5, 24, 7);
    blockRect(26, 5, 29, 7);
    // Baris bawah meja (kursi berada di y=13)
    blockRect(16, 10, 19, 12);
    blockRect(21, 10, 24, 12);
    blockRect(26, 10, 29, 12);

    // 5. Studio Kreatif / Desain (karpet ungu kanan atas: 3 meja kerja)
    blockRect(34, 4, 45, 5);            // Rak belakang & patung/lukisan
    blockRect(41, 4, 45, 7);            // Kanvas easel, tanaman & papan warna kanan
    blockRect(34, 6, 38, 8);            // Meja desain kiri atas (kursi di y=9)
    blockRect(40, 6, 44, 8);            // Meja desain kanan atas (kursi di y=9)
    blockRect(37, 10, 41, 12);          // Meja desain tengah bawah (kursi di y=13)
    blockRect(43, 11, 45, 13);          // Troli peralatan seni & keranjang gulungan

    // 6. Ruang Baca & Lounge Sofa (karpet peach kiri tengah)
    blockRect(2, 13, 10, 15);           // Rak buku, lampu lantai & tanaman gantung
    blockRect(11, 14, 12, 15);          // Pigura dinding
    blockRect(4, 16, 10, 18);           // Sofa hijau
    blockRect(4, 19, 9, 21);            // Meja kopi & ottoman
    blockRect(11, 17, 14, 20);          // Meja lampu samping & kursi santai krem

    // 7. Ruang Meeting Bundar (karpet hijau kiri bawah)
    blockRect(2, 24, 3, 26);            // Tanaman pot kiri bawah
    blockRect(5, 24, 10, 28);           // Meja meeting bundar + 5 kursi ungu
    blockRect(12, 23, 13, 29);          // Rak buku vertikal sisi kanan

    // 8. Area Game, Arcade & Beanbag (karpet kotak ungu kanan bawah)
    blockRect(30, 17, 45, 21);          // Partisi kayu, rak roket, dartboard, mesin arcade & tanaman
    blockRect(33, 23, 37, 26);          // Meja foosball
    blockRect(38, 22, 44, 25);          // Beanbag peach, meja kecil & beanbag hijau

    // 9. Definisi 9 Workstation aktual (koordinat kursi presisi pada peta 1536x1024)
    const desks = [
      // 6 workstation tengah (karpet hijau)
      { index: 0, label: 'Meja Kerja 1', seatX: 17.9, seatY: 8.4, cellX: 18, cellY: 8, deskCenterX: 17.9, deskCenterY: 6.4 },
      { index: 1, label: 'Meja Kerja 2', seatX: 22.9, seatY: 8.4, cellX: 23, cellY: 8, deskCenterX: 22.9, deskCenterY: 6.4 },
      { index: 2, label: 'Meja Kerja 3', seatX: 27.9, seatY: 8.4, cellX: 28, cellY: 8, deskCenterX: 27.9, deskCenterY: 6.4 },
      { index: 3, label: 'Meja Kerja 4', seatX: 17.9, seatY: 13.4, cellX: 18, cellY: 13, deskCenterX: 17.9, deskCenterY: 11.4 },
      { index: 4, label: 'Meja Kerja 5', seatX: 22.9, seatY: 13.4, cellX: 23, cellY: 13, deskCenterX: 22.9, deskCenterY: 11.4 },
      { index: 5, label: 'Meja Kerja 6', seatX: 27.9, seatY: 13.4, cellX: 28, cellY: 13, deskCenterX: 27.9, deskCenterY: 11.4 },
      // 3 workstation studio kreatif (karpet ungu)
      { index: 6, label: 'Studio Desain 1', seatX: 36.3, seatY: 9.4, cellX: 36, cellY: 9, deskCenterX: 36.3, deskCenterY: 7.4 },
      { index: 7, label: 'Studio Desain 2', seatX: 42.5, seatY: 9.4, cellX: 42, cellY: 9, deskCenterX: 42.5, deskCenterY: 7.4 },
      { index: 8, label: 'Studio Desain 3', seatX: 39.2, seatY: 13.5, cellX: 39, cellY: 13, deskCenterX: 39.2, deskCenterY: 11.4 },
    ];

    // Pastikan setiap kursi workstation & akses koridor di belakangnya 100% bisa dilalui
    for (const d of desks) {
      clearRect(d.cellX, d.cellY, d.cellX, d.cellY);
      clearRect(d.cellX, Math.min(ROWS - 3, d.cellY + 1), d.cellX, Math.min(ROWS - 3, d.cellY + 1));
    }

    const validSpots = (list) => list
      .filter(([x, y]) => y >= 0 && y < ROWS && x >= 0 && x < COLS && blocked[y][x] === 0)
      .map(([x, y]) => ({ x, y }));

    // Zona aktivitas sesuai ruangan asli di peta
    const zones = [
      {
        id: 'cafe',
        label: 'Coffee Bar',
        spots: validSpots([[7, 10], [9, 10], [11, 10], [8, 11], [11, 11], [13, 9]]),
      },
      {
        id: 'workstations',
        label: 'Ruang Kerja',
        spots: validSpots([[15, 9], [20, 9], [25, 9], [30, 9], [16, 14], [23, 14], [29, 14]]),
      },
      {
        id: 'studio',
        label: 'Studio Kreatif',
        spots: validSpots([[33, 9], [39, 9], [34, 13], [36, 14], [42, 14]]),
      },
      {
        id: 'atrium',
        label: 'Area Tengah',
        spots: validSpots([
          [20, 17], [23, 17], [26, 17],
          [19, 20], [23, 20], [27, 20],
          [20, 23], [23, 24], [26, 23],
          [22, 26], [24, 26],
        ]),
      },
      {
        id: 'lounge',
        label: 'Lounge Baca',
        spots: validSpots([[3, 21], [10, 21], [12, 21], [15, 18], [15, 21]]),
      },
      {
        id: 'meeting',
        label: 'Ruang Meeting',
        spots: validSpots([[4, 23], [11, 24], [11, 27], [7, 29], [14, 26]]),
      },
      {
        id: 'arcade',
        label: 'Area Santai & Game',
        spots: validSpots([[32, 22], [35, 22], [37, 22], [31, 25], [35, 27], [39, 27], [43, 26]]),
      },
    ];

    // Titik spawn awal yang ramah (sekitar karpet tengah, koridor & pintu masuk)
    const spawnSpots = validSpots([
      [23, 21], [21, 19], [25, 19], [23, 24], [19, 22],
      [27, 22], [17, 17], [28, 17], [23, 27], [15, 15],
      [32, 15], [10, 11], [35, 22], [14, 25],
    ]);

    // Titik istirahat nyaman untuk akun offline / kuota habis
    const restSpots = validSpots([
      [10, 21], [12, 21], [3, 21], [39, 27], [43, 26],
      [35, 27], [7, 11], [11, 11], [11, 27], [15, 21],
    ]);

    const wanderSpots = zones.flatMap((z) => z.spots);

    return {
      cols: COLS,
      rows: ROWS,
      cell: CELL,
      pixelW: PIXEL_W,
      pixelH: PIXEL_H,
      blocked,
      desks,
      zones,
      spawnSpots,
      restSpots,
      wanderSpots,
    };
  }

  function isWalkable(map, x, y) {
    return x >= 0 && y >= 0 && x < map.cols && y < map.rows && map.blocked[y][x] === 0;
  }

  function nearestWalkable(map, tx, ty) {
    const rx = Math.round(tx);
    const ry = Math.round(ty);
    if (isWalkable(map, rx, ry)) return { x: rx, y: ry };
    for (let r = 1; r <= 8; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          if (isWalkable(map, rx + dx, ry + dy)) return { x: rx + dx, y: ry + dy };
        }
      }
    }
    return map.spawnSpots[0] ?? { x: 23, y: 20 };
  }

  /**
   * A* Pathfinding 4-arah di atas grid walkable 48x32 agar karakter tidak menembus meja atau dinding.
   */
  function findPath(map, sx, sy, gx, gy, avoidSet = null) {
    const start = nearestWalkable(map, sx, sy);
    const goal = nearestWalkable(map, gx, gy);
    if (start.x === goal.x && start.y === goal.y) return [];

    const key = (x, y) => y * map.cols + x;
    const startK = key(start.x, start.y);
    const goalK = key(goal.x, goal.y);

    const open = [startK];
    const inOpen = new Set([startK]);
    const closed = new Set();
    const cameFrom = new Map();
    const gScore = new Map([[startK, 0]]);
    const fScore = new Map([[startK, Math.abs(goal.x - start.x) + Math.abs(goal.y - start.y)]]);

    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let steps = 0;

    while (open.length > 0 && steps < 1200) {
      steps++;
      let bestIdx = 0;
      let bestF = fScore.get(open[0]) ?? Infinity;
      for (let i = 1; i < open.length; i++) {
        const f = fScore.get(open[i]) ?? Infinity;
        if (f < bestF) {
          bestF = f;
          bestIdx = i;
        }
      }
      const cur = open.splice(bestIdx, 1)[0];
      inOpen.delete(cur);
      if (cur === goalK) {
        const path = [];
        let c = cur;
        while (c !== startK) {
          path.push({ x: c % map.cols, y: Math.floor(c / map.cols) });
          c = cameFrom.get(c);
        }
        path.reverse();
        return path;
      }
      closed.add(cur);
      const cx = cur % map.cols;
      const cy = Math.floor(cur / map.cols);
      const curG = gScore.get(cur) ?? 0;

      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!isWalkable(map, nx, ny)) continue;
        const nk = key(nx, ny);
        if (closed.has(nk)) continue;
        const penalty = avoidSet && nk !== goalK && avoidSet.has(nk) ? 3 : 0;
        const tentative = curG + 1 + penalty;
        if (tentative < (gScore.get(nk) ?? Infinity)) {
          cameFrom.set(nk, cur);
          gScore.set(nk, tentative);
          fScore.set(nk, tentative + Math.abs(goal.x - nx) + Math.abs(goal.y - ny));
          if (!inOpen.has(nk)) {
            open.push(nk);
            inOpen.add(nk);
          }
        }
      }
    }
    return [];
  }

  return {
    PIXEL_W,
    PIXEL_H,
    CELL,
    COLS,
    ROWS,
    build,
    isWalkable,
    nearestWalkable,
    findPath,
  };
})();
