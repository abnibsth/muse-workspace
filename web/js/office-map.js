// --- Virtual AI Office: Widescreen Landscape Two-Floor Map, Collision Grid, Stair Connector & Multi-Floor A* ---
// Dikalibrasi ulang 1-ke-1 pada aset peta landscape dua lantai web/Virtual-AI-Office-Landscape/office-landscape.png (1672 x 941 px).
// Kedua lantai (Lantai 1 & Lantai 2) selalu tampil bersamaan dalam satu scene 2D kontinu dengan tangga dua jalur di tengah.

const OfficeMap = (() => {
  const PIXEL_W = 1672;
  const PIXEL_H = 941;
  const CELL = 20;
  const COLS = 83; // 83 * 20 = 1660 px (margin dinding kanan 12 px)
  const ROWS = 47; // 47 * 20 = 940 px
  const STAIR_MID_Y = 560;

  function floorIdForY(y) {
    return y < STAIR_MID_Y ? 'floor-2' : 'floor-1';
  }

  function floorName(floorId) {
    return floorId === 'floor-2' ? 'Lantai 2' : 'Lantai 1';
  }

  function cellToWorld(cellX, cellY, cell = CELL) {
    return {
      x: (cellX + 0.5) * cell,
      y: (cellY + 0.72) * cell,
    };
  }

  function worldToCell(wx, wy, cell = CELL) {
    return {
      x: Math.max(0, Math.min(COLS - 1, Math.round(wx / cell - 0.5))),
      y: Math.max(0, Math.min(ROWS - 1, Math.round(wy / cell - 0.72))),
    };
  }

  function build() {
    // 0 = dapat dilalui, 1 = terhalang dinding, pagar balkon, tangga, atau furnitur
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

    // =========================================================================
    // 1. DINDING PERIMETER & PEMBATAS STRUKTURAL ANTAR LANTAI
    // =========================================================================
    blockRect(0, 0, COLS - 1, 3);         // Jendela & dinding atas Lantai 2 (y = 0..80)
    blockRect(0, 0, 1, ROWS - 1);         // Dinding kiri luar (x = 0..40)
    blockRect(81, 0, COLS - 1, ROWS - 1); // Dinding kanan luar (x = 1620..1672)
    blockRect(0, 46, COLS - 1, ROWS - 1); // Dinding & jendela bawah Lantai 1

    // Pagar balkon Lantai 2, balok pemisah lantai & jendela atas Lantai 1 (rows 19..25, y = 380..520)
    // Perpindahan antar lantai hanya boleh lewat konektor tangga di tengah.
    blockRect(0, 19, COLS - 1, 25);

    // =========================================================================
    // 2. COLLISION FURNITUR LANTAI 2 (rows 4..20, y = 80..420)
    // =========================================================================
    // 2a. Library & Sofa Lounge (kiri atas Lantai 2)
    blockRect(2, 4, 24, 10);              // Rak buku tinggi, rak globe & lukisan dinding
    blockRect(2, 9, 4, 13);               // Tanaman pot kiri atas
    blockRect(2, 15, 4, 19);              // Tanaman besar kiri balkon
    blockRect(7, 10, 16, 12);             // Sofa hijau (row 13 di depan bantal terbuka sebagai jalur pendekatan!)
    blockRect(7, 14, 9, 15);              // Armchair krem kiri (row 16 [6,16] terbuka untuk libraryChairLeft)
    blockRect(10, 14, 15, 16);            // Meja kopi bunga biru
    blockRect(16, 12, 18, 15);            // Meja lampu samping & armchair krem kanan (row 16 [18,16] terbuka untuk libraryChairRight)
    clearRect(10, 13, 15, 13);            // Jalur pendekatan tepat di depan sofa Lantai 2 (libraryA & libraryB)
    clearRect(5, 13, 9, 13);              // Penghubung jalur masuk sofa Lantai 2 dari kiri
    clearRect(6, 16, 9, 17);              // Jalur pendekatan libraryChairLeft
    clearRect(17, 16, 20, 17);            // Jalur pendekatan libraryChairRight

    // 2b. Sudut Kursi Rotan Balkon (kiri-tengah Lantai 2; koridor row 15-18 terbuka lebar)
    blockRect(21, 11, 29, 14);            // 2 kursi rotan & meja bunga kecil
    clearRect(23, 15, 28, 15);            // Jalur pendekatan tepat di depan teaLeft & teaRight

    // 2c. Conservatory / Taman Indoor & Meja Bunga 4 Bantalan (tengah atas Lantai 2)
    blockRect(29, 5, 32, 11);             // Palem tinggi kiri greenhouse
    blockRect(33, 4, 49, 10);             // Rak tanaman & kaca greenhouse
    blockRect(49, 5, 52, 11);             // Palem tinggi kanan greenhouse
    blockRect(37, 11, 46, 15);            // Meja bunga bundar & 4 bantalan (sisi kiri col 35-36, kanan col 47-48, selatan row 16 terbuka!)
    clearRect(35, 11, 36, 16);            // Jalur pendekatan gardenNW [724,239] & gardenSW [753,327]
    clearRect(47, 11, 48, 16);            // Jalur pendekatan gardenNE [944,239] & gardenSE [919,327]
    clearRect(36, 16, 47, 16);            // Jalur pendekatan depan gardenSW & gardenSE

    // 2d. Pot Hydrangea Biru & Tiang Atas Tangga (mengapit karpet bundar landing atas; koridor row 15-16 terbuka lebar!)
    blockRect(30, 16, 33, 19);            // Pot hydrangea kiri
    blockRect(34, 17, 37, 20);            // Tiang pagar tangga kiri
    blockRect(46, 17, 49, 20);            // Tiang pagar tangga kanan
    blockRect(50, 16, 52, 19);            // Pot hydrangea kanan
    // Karpet bundar landing atas tangga terbuka penuh (cols 38..45, rows 16..20)
    clearRect(38, 16, 45, 20);

    // 2e. 2 Quiet Workstations Lantai 2 (tengah-kanan Lantai 2, karpet hijau)
    blockRect(53, 10, 55, 14);            // Tanaman kiri meja tenang (row 15-18 terbuka lebar)
    blockRect(56, 11, 59, 14);            // Meja Tenang 1 (D9) & kursi
    blockRect(61, 11, 64, 14);            // Meja Tenang 2 (D10) & kursi
    blockRect(65, 12, 66, 14);            // Tanaman kanan meja tenang

    // 2f. Gaming / Media Lounge (kanan atas Lantai 2)
    blockRect(66, 4, 79, 11);             // Rak atas, konsol TV, speaker & lampu
    blockRect(68, 12, 78, 15);            // Beanbag ungu, meja stik game & beanbag hijau
    blockRect(80, 11, 80, 17);            // Lampu berdiri kanan
    clearRect(66, 15, 67, 17);            // Jalur pendekatan sisi kiri tvPurple
    clearRect(67, 16, 79, 17);            // Jalur pendekatan depan tvPurple & tvGreen

    // =========================================================================
    // 3. COLLISION FURNITUR LANTAI 1 (rows 26..45, y = 520..920)
    // =========================================================================
    // 3a. Sumur Tangga & Palem Pengapit (tengah atas Lantai 1, turun langsung ke atrium bundar)
    blockRect(32, 26, 51, 34);            // Palem kiri, anak tangga (lewat connector), & palem kanan

    // 3b. Pot bunga mengapit pintu masuk bawah Lantai 1
    blockRect(33, 42, 37, 45);
    blockRect(46, 42, 50, 45);

    // 3c. Coffee Bar & Café (kiri atas Lantai 1)
    blockRect(2, 26, 15, 31);             // Kulkas minuman, mesin espresso & konter bar
    blockRect(9, 31, 14, 32);             // 3 kursi bar koral (pendekatan di row 34)
    blockRect(3, 32, 8, 34);              // Meja kafe bundar & 2 kursi hijau (row 35 terbuka untuk cafeLeft & cafeRight)
    clearRect(3, 35, 9, 36);              // Jalur pendekatan cafeLeft [76,718] & cafeRight [152,718]

    // 3d. Area Workstation Utama (karpet hijau kiri-tengah Lantai 1: 6 meja kerja)
    // Baris atas (D0-D2; pendekatan di row 32, approachWorldY = 656)
    blockRect(19, 28, 22, 31);            // D0
    blockRect(24, 28, 27, 31);            // D1
    blockRect(29, 28, 32, 31);            // D2
    // Baris bawah (D3-D5; pendekatan di row 37, approachWorldY = 758)
    blockRect(19, 33, 22, 36);            // D3
    blockRect(24, 33, 27, 36);            // D4
    blockRect(29, 33, 32, 36);            // D5

    // 3e. Ruang Meeting Bundar (kiri bawah Lantai 1, dikelilingi kaca 4 sisi V8.1 x=40..312, y=738..916)
    blockRect(2, 38, 4, 42);              // Tanaman pot kiri bawah
    blockRect(5, 39, 12, 43);             // Meja meeting bundar + kursi (sisakan celah rak kanan col 13 & selatan row 44!)
    blockRect(14, 38, 15, 44);            // Rak buku vertikal di dalam sisi kanan meeting (col 13 terbuka menuju kursi selatan)
    clearRect(4, 44, 13, 44);             // Jalur dalam menuju meeting_chair_sw [140,902] & meeting_chair_se [217,902]
    clearRect(13, 37, 13, 44);            // Celah rak di sisi kanan meeting (x=266, bersih dari kaca kanan x=308)
    clearRect(10, 36, 12, 38);            // Jalur pintu utara meeting [224,721 -> 738 -> 755]

    // 3f. Lounge Baca & Sofa (bawah kiri-tengah Lantai 1)
    blockRect(17, 38, 32, 40);            // Lampu lantai, rak buku & pigura
    blockRect(20, 41, 27, 42);            // Sofa hijau (sisakan karpet pendekatan kiri col 19 & kanan col 28!)
    blockRect(20, 43, 27, 45);            // Meja kopi & ottoman
    blockRect(30, 42, 32, 45);            // Meja lampu samping & armchair krem
    clearRect(18, 41, 19, 45);            // Jalur pendekatan sisi kiri sofaA & loungeOttoman [370,906]
    clearRect(28, 41, 29, 44);            // Jalur pendekatan sisi kanan sofaB & depan lowerChair

    // 3g. Studio Kreatif / Desain (karpet ungu kanan-tengah Lantai 1: 3 meja sejajar)
    blockRect(51, 27, 64, 30);            // Rak belakang, patung & kanvas easel
    blockRect(51, 31, 54, 33);            // D6 (Studio Desain 1)
    blockRect(57, 31, 60, 33);            // D7 (Studio Desain 2)
    blockRect(62, 31, 65, 33);            // D8 (Studio Desain 3)
    blockRect(65, 33, 68, 35);            // Troli peralatan seni & keranjang gulungan

    // 3h. Area Rekreasi, Arcade, Foosball & Beanbag (kanan bawah Lantai 1)
    // Dikalibrasi 1-ke-1 terhadap footprints tertutup OfficeRecreation (recreation.mjs) tanpa menggandakan pembesaran.
    blockRect(59, 36, 80, 39);            // Partisi kayu, poster planet, rak atas & palem
    blockRect(60, 40, 70, 40);            // Rak pajangan di bawah poster planet [1254..1414, 797..821] + planter kiri [1207..1242, 800..831]
    blockRect(60, 41, 61, 41);            // Dasar planter kiri
    blockRect(78, 38, 80, 40);            // Planter kanan [1572..1611, 775..808]
    blockRect(75, 39, 77, 41);            // Kabinet arcade [1501..1557, 796..830]
    blockRect(62, 42, 68, 44);            // Meja foosball + tuas [1238..1363, 831..909]
    blockRect(70, 41, 74, 43);            // Beanbag oranye [1401..1486, 814..874]
    blockRect(73, 42, 75, 44);            // Meja kecil tengah [1460..1513, 844..889]
    blockRect(75, 42, 79, 44);            // Beanbag hijau [1503..1586, 840..904]
    clearRect(59, 40, 59, 45);            // Lorong vertikal barat ruang game (x = 1190)
    clearRect(69, 41, 69, 45);            // Lorong vertikal antara foosball & beanbag oranye (x = 1390)
    clearRect(63, 41, 68, 41);            // Celah aman y = 826 di antara rak pajangan (821) & foosball (831)
    clearRect(59, 45, 80, 45);            // Lorong selatan ruang game (y = 914) menuju foosball, beanbag & arcade.entry
    clearRect(80, 41, 80, 45);            // Lorong sisi kanan menuju arcade.entry [1606, 824]

    // =========================================================================
    // 4. DEFINISI LANTAI & KONEKTOR TANGGA DUA ARAH (MAIN STAIRS)
    // =========================================================================
    const floors = [
      { id: 'floor-1', name: 'Lantai 1', minRow: 26, maxRow: 45, minY: 520, maxY: 920, labelX: 48, labelY: 482 },
      { id: 'floor-2', name: 'Lantai 2', minRow: 4, maxRow: 20, minY: 80, maxY: 420, labelX: 48, labelY: 16 },
    ];

    const stairs = {
      id: 'main-stairs',
      from: 'floor-1',
      to: 'floor-2',
      bidirectional: true,
      speedMultiplier: 0.65,
      // Lebar anak tangga bersih: x = 758..914 (156 px, tengah 836).
      // 2 jalur (kanan naik 866, kiri turun 806) agar berpapasan lancar tanpa jitter/deadlock.
      innerMinX: 758,
      innerMaxX: 914,
      centerX: 836,
      upLaneX: 866,
      downLaneX: 806,
      lowerLanding: { floorId: 'floor-1', cellX: 41, cellY: 35, x: 836, y: 706 },
      upperLanding: { floorId: 'floor-2', cellX: 41, cellY: 20, x: 836, y: 420 },
      // Urutan elevasi Y dari landing bawah menuju landing atas (dibalik saat turun)
      stepsY: [704, 678, 623, 567, 510, 450, 420],
      // Lapisan foreground pagar tangga & balkon agar karakter tidak menembus pagar secara visual
      foregroundLayers: [
        { id: 'stair_post_upper_l', x: 728, y: 360, w: 30, h: 78, sortY: 438, radius: 3 },
        { id: 'stair_post_upper_r', x: 914, y: 360, w: 30, h: 78, sortY: 438, radius: 3 },
        { id: 'stair_rail_l', x: 728, y: 436, w: 30, h: 262, sortY: 698, radius: 2 },
        { id: 'stair_rail_r', x: 914, y: 436, w: 30, h: 262, sortY: 698, radius: 2 },
        { id: 'balcony_rail_l', x: 26, y: 382, w: 702, h: 82, sortY: 462, radius: 0 },
        { id: 'balcony_rail_r', x: 944, y: 382, w: 702, h: 82, sortY: 462, radius: 0 },
      ],
    };

    clearRect(39, 19, 44, 20);
    clearRect(38, 35, 45, 36);

    // =========================================================================
    // 5. DEFINISI 11 WORKSTATION AKTUAL (9 Lantai 1 + 2 Lantai 2)
    // =========================================================================
    const desks = [
      // 6 workstation utama Lantai 1 (karpet hijau)
      { index: 0, floorId: 'floor-1', label: 'Meja Kerja 1', facing: 'up', chairX: 422, backX: 405, backY: 604, backW: 34, backH: 26, chairFloor: 646, approachCellX: 21, approachCellY: 32, approachWorldY: 656, deskCenterX: 21.1, deskCenterY: 29.3 },
      { index: 1, floorId: 'floor-1', label: 'Meja Kerja 2', facing: 'up', chairX: 526, backX: 509, backY: 604, backW: 34, backH: 26, chairFloor: 646, approachCellX: 26, approachCellY: 32, approachWorldY: 656, deskCenterX: 26.3, deskCenterY: 29.3 },
      { index: 2, floorId: 'floor-1', label: 'Meja Kerja 3', facing: 'up', chairX: 631, backX: 614, backY: 604, backW: 34, backH: 26, chairFloor: 646, approachCellX: 31, approachCellY: 32, approachWorldY: 656, deskCenterX: 31.5, deskCenterY: 29.3 },
      { index: 3, floorId: 'floor-1', label: 'Meja Kerja 4', facing: 'up', chairX: 421, backX: 404, backY: 699, backW: 34, backH: 26, chairFloor: 742, approachCellX: 21, approachCellY: 37, approachWorldY: 756, deskCenterX: 21.1, deskCenterY: 34.0 },
      { index: 4, floorId: 'floor-1', label: 'Meja Kerja 5', facing: 'up', chairX: 527, backX: 510, backY: 699, backW: 34, backH: 26, chairFloor: 742, approachCellX: 26, approachCellY: 37, approachWorldY: 756, deskCenterX: 26.3, deskCenterY: 34.0 },
      { index: 5, floorId: 'floor-1', label: 'Meja Kerja 6', facing: 'up', chairX: 632, backX: 615, backY: 699, backW: 34, backH: 26, chairFloor: 742, approachCellX: 31, approachCellY: 37, approachWorldY: 756, deskCenterX: 31.5, deskCenterY: 34.0 },
      // 3 workstation studio kreatif Lantai 1 (karpet ungu, satu baris sejajar)
      { index: 6, floorId: 'floor-1', label: 'Studio Desain 1', facing: 'up', chairX: 1062, backX: 1045, backY: 641, backW: 34, backH: 27, chairFloor: 686, approachCellX: 53, approachCellY: 34, approachWorldY: 702, deskCenterX: 53.1, deskCenterY: 31.4 },
      { index: 7, floorId: 'floor-1', label: 'Studio Desain 2', facing: 'up', chairX: 1173, backX: 1156, backY: 641, backW: 34, backH: 27, chairFloor: 686, approachCellX: 58, approachCellY: 34, approachWorldY: 702, deskCenterX: 58.6, deskCenterY: 31.4 },
      { index: 8, floorId: 'floor-1', label: 'Studio Desain 3', facing: 'up', chairX: 1277, backX: 1260, backY: 641, backW: 34, backH: 27, chairFloor: 686, approachCellX: 64, approachCellY: 34, approachWorldY: 702, deskCenterX: 63.8, deskCenterY: 31.4 },
      // 2 workstation tenang Lantai 2 (karpet hijau, di dalam Focus Room V8.1 x=1098..1320, y=216..340)
      { index: 9, floorId: 'floor-2', label: 'Meja Tenang Lt. 2 · A', facing: 'up', chairX: 1157, backX: 1140, backY: 260, backW: 35, backH: 28, chairFloor: 305, approachCellX: 57, approachCellY: 15, approachWorldY: 323, deskCenterX: 57.8, deskCenterY: 12.1 },
      { index: 10, floorId: 'floor-2', label: 'Meja Tenang Lt. 2 · B', facing: 'up', chairX: 1249, backX: 1232, backY: 260, backW: 35, backH: 28, chairFloor: 305, approachCellX: 62, approachCellY: 15, approachWorldY: 323, deskCenterX: 62.4, deskCenterY: 12.1 },
    ];

    for (const desk of desks) {
      desk.chairTop = desk.backY;
      desk.cellX = desk.approachCellX;
      desk.cellY = desk.approachCellY;
      desk.approachX = desk.chairX / CELL - 0.5;
      desk.approachY = desk.approachCellY;
      desk.seatX = desk.chairX / CELL - 0.5;
      desk.seatY = desk.chairFloor / CELL - 0.72;
      clearRect(desk.approachCellX, desk.approachCellY, desk.approachCellX, desk.approachCellY);
    }

    // =========================================================================
    // 6. AKTIVITAS & INTERACTION POINTS FURNITURE V7 (LANTAI 1 + LANTAI 2)
    // Setiap kursi memiliki approachPoint (walkable), hipAnchor (bantalan),
    // exitPoint (walkable), seatFacing (back/front/left/right), interactionTarget,
    // allowedActivities, capacity, renderLayer, dan occlusionMask opsional.
    // =========================================================================
    const activities = [
      // --- LANTAI 1 ---
      {
        id: 'coffee_station_right',
        furnitureId: 'coffee_station_right',
        furnitureType: 'coffee_machine',
        floorId: 'floor-1',
        activityType: 'make_coffee',
        allowedActivities: ['make_coffee'],
        label: 'Membuat kopi',
        zoneLabel: 'Coffee Station · Lt. 1',
        facing: 'up',
        seatFacing: 'back',
        approachCellX: 16,
        approachCellY: 32,
        approachX: 330,
        approachY: 656,
        interactionTarget: { id: 'espresso_machine', x: 158, y: 580 },
        canSit: false,
        durationRange: [6, 10],
        cooldownSec: 28,
      },
      {
        id: 'coffee_station_left',
        furnitureId: 'coffee_station_left',
        furnitureType: 'coffee_machine',
        floorId: 'floor-1',
        activityType: 'make_coffee',
        allowedActivities: ['make_coffee'],
        label: 'Membuat kopi',
        zoneLabel: 'Coffee Station · Lt. 1',
        facing: 'up',
        seatFacing: 'back',
        approachCellX: 9,
        approachCellY: 34,
        approachX: 184,
        approachY: 690,
        interactionTarget: { id: 'espresso_machine', x: 158, y: 580 },
        canSit: false,
        durationRange: [6, 10],
        cooldownSec: 28,
      },
      {
        id: 'cafe_chair_left',
        furnitureId: 'cafeLeft',
        furnitureType: 'cafe_chair',
        furnitureGroup: 'f1_cafe_table',
        floorId: 'floor-1',
        activityType: 'bar_coffee',
        allowedActivities: ['bar_coffee', 'lounge_relax', 'read_book'],
        label: 'Duduk di meja coffee shop',
        zoneLabel: 'Coffee Shop · Lt. 1',
        facing: 'right',
        seatFacing: 'right',
        approachCellX: 3,
        approachCellY: 35,
        approachX: 76,
        approachY: 718,
        exitCellX: 3,
        exitCellY: 35,
        exitX: 76,
        exitY: 718,
        canSit: true,
        hipX: 76,
        hipY: 678,
        seatX: 76,
        seatY: 678,
        chairFloor: 700,
        interactionTarget: { id: 'cafe_table', x: 114, y: 682 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [26, 66],
        cooldownSec: 34,
      },
      {
        id: 'cafe_chair_right',
        furnitureId: 'cafeRight',
        furnitureType: 'cafe_chair',
        furnitureGroup: 'f1_cafe_table',
        floorId: 'floor-1',
        activityType: 'bar_coffee',
        allowedActivities: ['bar_coffee', 'lounge_relax', 'read_book'],
        label: 'Duduk di meja coffee shop',
        zoneLabel: 'Coffee Shop · Lt. 1',
        facing: 'left',
        seatFacing: 'left',
        approachCellX: 7,
        approachCellY: 35,
        approachX: 152,
        approachY: 718,
        exitCellX: 7,
        exitCellY: 35,
        exitX: 152,
        exitY: 718,
        canSit: true,
        hipX: 152,
        hipY: 678,
        seatX: 152,
        seatY: 678,
        chairFloor: 700,
        interactionTarget: { id: 'cafe_table', x: 114, y: 682 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [26, 66],
        cooldownSec: 34,
      },
      {
        id: 'bar_stool_1',
        furnitureId: 'bar1',
        furnitureType: 'bar_stool',
        furnitureGroup: 'f1_coffee_bar',
        floorId: 'floor-1',
        activityType: 'bar_coffee',
        allowedActivities: ['bar_coffee'],
        label: 'Minum kopi di bar',
        zoneLabel: 'Coffee Bar · Lt. 1',
        facing: 'up',
        seatFacing: 'back',
        approachCellX: 10,
        approachCellY: 34,
        approachX: 201,
        approachY: 688,
        exitCellX: 10,
        exitCellY: 34,
        exitX: 201,
        exitY: 688,
        canSit: true,
        hipX: 201,
        hipY: 654,
        seatX: 201,
        seatY: 654,
        chairFloor: 676,
        interactionTarget: { id: 'coffee_counter', x: 201, y: 612 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [24, 58],
        cooldownSec: 34,
      },
      {
        id: 'bar_stool_2',
        furnitureId: 'bar2',
        furnitureType: 'bar_stool',
        furnitureGroup: 'f1_coffee_bar',
        floorId: 'floor-1',
        activityType: 'bar_coffee',
        allowedActivities: ['bar_coffee'],
        label: 'Minum kopi di bar',
        zoneLabel: 'Coffee Bar · Lt. 1',
        facing: 'up',
        seatFacing: 'back',
        approachCellX: 12,
        approachCellY: 34,
        approachX: 243,
        approachY: 688,
        exitCellX: 12,
        exitCellY: 34,
        exitX: 243,
        exitY: 688,
        canSit: true,
        hipX: 243,
        hipY: 654,
        seatX: 243,
        seatY: 654,
        chairFloor: 676,
        interactionTarget: { id: 'coffee_counter', x: 243, y: 612 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [24, 58],
        cooldownSec: 34,
      },
      {
        id: 'bar_stool_3',
        furnitureId: 'bar3',
        furnitureType: 'bar_stool',
        furnitureGroup: 'f1_coffee_bar',
        floorId: 'floor-1',
        activityType: 'bar_coffee',
        allowedActivities: ['bar_coffee'],
        label: 'Minum kopi di bar',
        zoneLabel: 'Coffee Bar · Lt. 1',
        facing: 'up',
        seatFacing: 'back',
        approachCellX: 14,
        approachCellY: 34,
        approachX: 284,
        approachY: 688,
        exitCellX: 14,
        exitCellY: 34,
        exitX: 284,
        exitY: 688,
        canSit: true,
        hipX: 284,
        hipY: 654,
        seatX: 284,
        seatY: 654,
        chairFloor: 676,
        interactionTarget: { id: 'coffee_counter', x: 284, y: 612 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [24, 58],
        cooldownSec: 34,
      },
      {
        id: 'lounge_sofa_a',
        furnitureId: 'sofaA',
        furnitureType: 'sofa',
        furnitureGroup: 'f1_lounge_sofa',
        floorId: 'floor-1',
        activityType: 'read_book',
        allowedActivities: ['read_book', 'lounge_relax', 'bar_coffee'],
        label: 'Membaca di sofa',
        zoneLabel: 'Lounge Baca · Lt. 1',
        facing: 'down',
        seatFacing: 'front',
        approachCellX: 19,
        approachCellY: 42,
        approachX: 390,
        approachY: 854,
        exitCellX: 19,
        exitCellY: 42,
        exitX: 390,
        exitY: 854,
        canSit: true,
        hipX: 449,
        hipY: 854,
        seatX: 449,
        seatY: 854,
        chairFloor: 874,
        interactionTarget: { id: 'f1_coffee_table', x: 486, y: 902 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [28, 72],
        cooldownSec: 34,
      },
      {
        id: 'lounge_sofa_spot',
        furnitureId: 'sofaB',
        furnitureType: 'sofa',
        furnitureGroup: 'f1_lounge_sofa',
        floorId: 'floor-1',
        activityType: 'lounge_relax',
        allowedActivities: ['lounge_relax', 'read_book', 'bar_coffee'],
        label: 'Bersantai di sofa',
        zoneLabel: 'Lounge Baca · Lt. 1',
        facing: 'down',
        seatFacing: 'front',
        approachCellX: 28,
        approachCellY: 42,
        approachX: 570,
        approachY: 854,
        exitCellX: 28,
        exitCellY: 42,
        exitX: 570,
        exitY: 854,
        canSit: true,
        hipX: 525,
        hipY: 854,
        seatX: 525,
        seatY: 854,
        chairFloor: 874,
        interactionTarget: { id: 'f1_coffee_table', x: 486, y: 902 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [28, 72],
        cooldownSec: 34,
      },
      {
        id: 'lounge_armchair_spot',
        furnitureId: 'lowerChair',
        furnitureType: 'armchair',
        furnitureGroup: 'f1_lounge_sofa',
        floorId: 'floor-1',
        activityType: 'lounge_relax',
        allowedActivities: ['lounge_relax', 'bar_coffee'],
        label: 'Bersantai di armchair',
        zoneLabel: 'Lounge Baca · Lt. 1',
        facing: 'left',
        seatFacing: 'left',
        approachCellX: 28,
        approachCellY: 43,
        approachX: 574,
        approachY: 876,
        exitCellX: 28,
        exitCellY: 43,
        exitX: 574,
        exitY: 876,
        canSit: true,
        hipX: 618,
        hipY: 876,
        seatX: 618,
        seatY: 876,
        chairFloor: 896,
        interactionTarget: { id: 'f1_coffee_table', x: 486, y: 902 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [26, 68],
        cooldownSec: 34,
      },
      {
        id: 'lounge_ottoman_spot',
        furnitureId: 'loungeOttoman',
        furnitureType: 'floor_cushion',
        furnitureGroup: 'f1_lounge_sofa',
        floorId: 'floor-1',
        activityType: 'lounge_relax',
        allowedActivities: ['lounge_relax', 'bar_coffee'],
        label: 'Duduk di bantalan lounge',
        zoneLabel: 'Lounge Baca · Lt. 1',
        facing: 'right',
        seatFacing: 'right',
        approachCellX: 18,
        approachCellY: 45,
        approachX: 370,
        approachY: 906,
        exitCellX: 18,
        exitCellY: 45,
        exitX: 370,
        exitY: 906,
        canSit: true,
        hipX: 410,
        hipY: 906,
        seatX: 410,
        seatY: 906,
        chairFloor: 922,
        interactionTarget: { id: 'f1_coffee_table', x: 486, y: 902 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [24, 62],
        cooldownSec: 34,
      },
      {
        id: 'lounge_bookshelf_east',
        furnitureId: 'bookshelf_east',
        furnitureType: 'bookshelf',
        floorId: 'floor-1',
        activityType: 'read_book',
        allowedActivities: ['read_book'],
        label: 'Melihat rak buku',
        zoneLabel: 'Ruang Meeting · Lt. 1',
        facing: 'left',
        seatFacing: 'left',
        approachCellX: 16,
        approachCellY: 41,
        approachX: 330,
        approachY: 834,
        canSit: false,
        durationRange: [14, 24],
        cooldownSec: 34,
      },
      {
        id: 'beanbag_peach_spot',
        furnitureId: 'gameOrange',
        furnitureType: 'beanbag',
        furnitureGroup: 'f1_game_beanbags',
        floorId: 'floor-1',
        activityType: 'beanbag_relax',
        allowedActivities: ['beanbag_relax', 'lounge_relax', 'bar_coffee'],
        label: 'Santai di bean bag',
        zoneLabel: 'Area Game · Lt. 1',
        facing: 'right',
        seatFacing: 'right',
        approachCellX: 69,
        approachCellY: 44,
        approachX: 1394,
        approachY: 888,
        exitCellX: 69,
        exitCellY: 44,
        exitX: 1394,
        exitY: 888,
        canSit: true,
        hipX: 1444,
        hipY: 849,
        seatX: 1444,
        seatY: 849,
        chairFloor: 874,
        interactionTarget: { id: 'f1_game_table', x: 1495, y: 866 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [26, 70],
        cooldownSec: 34,
      },
      {
        id: 'beanbag_green_spot',
        furnitureId: 'gameGreen',
        furnitureType: 'beanbag',
        furnitureGroup: 'f1_game_beanbags',
        floorId: 'floor-1',
        activityType: 'beanbag_relax',
        allowedActivities: ['beanbag_relax', 'lounge_relax', 'bar_coffee'],
        label: 'Santai di bean bag',
        zoneLabel: 'Area Game · Lt. 1',
        facing: 'left',
        seatFacing: 'left',
        approachCellX: 77,
        approachCellY: 45,
        approachX: 1547,
        approachY: 914,
        exitCellX: 77,
        exitCellY: 45,
        exitX: 1547,
        exitY: 914,
        canSit: true,
        hipX: 1547,
        hipY: 878,
        seatX: 1547,
        seatY: 878,
        chairFloor: 900,
        interactionTarget: { id: 'f1_game_table', x: 1495, y: 866 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [26, 70],
        cooldownSec: 34,
      },
      {
        id: 'arcade_cabinet',
        furnitureId: 'recreation-arcade',
        furnitureType: 'arcade',
        floorId: 'floor-1',
        activityType: 'play_arcade',
        allowedActivities: ['play_arcade'],
        label: 'Bermain arcade',
        zoneLabel: 'Area Game · Lt. 1',
        facing: 'up',
        seatFacing: 'back',
        approachCellX: 80,
        approachCellY: 41,
        approachX: 1606,
        approachY: 824,
        exitCellX: 80,
        exitCellY: 41,
        exitX: 1606,
        exitY: 824,
        playFeetX: 1527,
        playFeetY: 835,
        interactionTarget: { id: 'arcade_screen', x: 1530, y: 768 },
        canSit: false,
        durationRange: [22, 54],
        cooldownSec: 32,
      },
      {
        id: 'foosball_north',
        furnitureId: 'foosball_north',
        furnitureType: 'foosball',
        furnitureGroup: 'f1_foosball',
        pairId: 'foosball_south',
        floorId: 'floor-1',
        activityType: 'play_foosball',
        allowedActivities: ['play_foosball'],
        label: 'Bermain foosball',
        zoneLabel: 'Area Game · Lt. 1',
        facing: 'down',
        seatFacing: 'front',
        approachCellX: 65,
        approachCellY: 41,
        approachX: 1308,
        approachY: 826,
        interactionTarget: { id: 'foosball_table', x: 1308, y: 862 },
        canSit: false,
        durationRange: [22, 48],
        cooldownSec: 30,
      },
      {
        id: 'foosball_south',
        furnitureId: 'foosball_south',
        furnitureType: 'foosball',
        furnitureGroup: 'f1_foosball',
        pairId: 'foosball_north',
        floorId: 'floor-1',
        activityType: 'play_foosball',
        allowedActivities: ['play_foosball'],
        label: 'Bermain foosball',
        zoneLabel: 'Area Game · Lt. 1',
        facing: 'up',
        seatFacing: 'back',
        approachCellX: 65,
        approachCellY: 45,
        approachX: 1308,
        approachY: 916,
        interactionTarget: { id: 'foosball_table', x: 1308, y: 862 },
        canSit: false,
        durationRange: [22, 48],
        cooldownSec: 30,
      },
      {
        id: 'meeting_chair_n',
        furnitureId: 'meeting_chair_n',
        furnitureType: 'meeting_chair',
        furnitureGroup: 'f1_meeting',
        floorId: 'floor-1',
        activityType: 'meeting_sit',
        allowedActivities: ['meeting_sit', 'lounge_relax'],
        label: 'Duduk di meja meeting',
        zoneLabel: 'Ruang Meeting · Lt. 1',
        facing: 'down',
        seatFacing: 'front',
        approachCellX: 8,
        approachCellY: 37,
        approachX: 178,
        approachY: 758,
        exitCellX: 8,
        exitCellY: 37,
        exitX: 178,
        exitY: 758,
        canSit: true,
        hipX: 178,
        hipY: 774,
        seatX: 178,
        seatY: 774,
        backX: 144,
        backY: 798,
        backW: 68,
        backH: 44,
        chairFloor: 844,
        interactionTarget: { id: 'meeting_table', x: 178, y: 834 },
        chairForeground: true,
        clipSeated: false,
        durationRange: [24, 56],
        cooldownSec: 34,
      },
      {
        id: 'meeting_chair_sw',
        furnitureId: 'meeting_chair_sw',
        furnitureType: 'meeting_chair',
        furnitureGroup: 'f1_meeting',
        floorId: 'floor-1',
        activityType: 'meeting_sit',
        allowedActivities: ['meeting_sit'],
        label: 'Duduk di meja meeting',
        zoneLabel: 'Ruang Meeting · Lt. 1',
        facing: 'up',
        seatFacing: 'back',
        approachCellX: 7,
        approachCellY: 44,
        approachX: 140,
        approachY: 902,
        exitCellX: 7,
        exitCellY: 44,
        exitX: 140,
        exitY: 902,
        canSit: true,
        hipX: 140,
        hipY: 848,
        seatX: 140,
        seatY: 858,
        backX: 120,
        backY: 854,
        backW: 38,
        backH: 24,
        chairFloor: 894,
        chairForeground: true,
        clipSeated: true,
        durationRange: [24, 56],
        cooldownSec: 34,
      },
      {
        id: 'meeting_chair_se',
        furnitureId: 'meeting_chair_se',
        furnitureType: 'meeting_chair',
        furnitureGroup: 'f1_meeting',
        floorId: 'floor-1',
        activityType: 'meeting_sit',
        allowedActivities: ['meeting_sit'],
        label: 'Duduk di meja meeting',
        zoneLabel: 'Ruang Meeting · Lt. 1',
        facing: 'up',
        seatFacing: 'back',
        approachCellX: 11,
        approachCellY: 44,
        approachX: 217,
        approachY: 902,
        exitCellX: 11,
        exitCellY: 44,
        exitX: 217,
        exitY: 902,
        canSit: true,
        hipX: 217,
        hipY: 848,
        seatX: 217,
        seatY: 858,
        backX: 198,
        backY: 854,
        backW: 38,
        backH: 24,
        chairFloor: 894,
        chairForeground: true,
        clipSeated: true,
        durationRange: [24, 56],
        cooldownSec: 34,
      },
      {
        id: 'social_atrium_a',
        furnitureId: 'social_atrium_a',
        furnitureType: 'social_spot',
        floorId: 'floor-1',
        activityType: 'socialize',
        socialGroup: 'social_atrium',
        pairId: 'social_atrium_b',
        label: 'Bersosialisasi',
        zoneLabel: 'Atrium · Lt. 1',
        facing: 'right',
        seatFacing: 'right',
        approachCellX: 40,
        approachCellY: 39,
        approachX: 812,
        approachY: 794,
        canSit: false,
        durationRange: [18, 36],
        cooldownSec: 28,
      },
      {
        id: 'social_atrium_b',
        furnitureId: 'social_atrium_b',
        furnitureType: 'social_spot',
        floorId: 'floor-1',
        activityType: 'socialize',
        socialGroup: 'social_atrium',
        pairId: 'social_atrium_a',
        label: 'Bersosialisasi',
        zoneLabel: 'Atrium · Lt. 1',
        facing: 'left',
        seatFacing: 'left',
        approachCellX: 43,
        approachCellY: 39,
        approachX: 860,
        approachY: 794,
        canSit: false,
        durationRange: [18, 36],
        cooldownSec: 28,
      },
      {
        id: 'social_cafe_a',
        furnitureId: 'social_cafe_a',
        furnitureType: 'social_spot',
        floorId: 'floor-1',
        activityType: 'socialize',
        socialGroup: 'social_cafe',
        pairId: 'social_cafe_b',
        label: 'Bersosialisasi',
        zoneLabel: 'Coffee Bar · Lt. 1',
        facing: 'right',
        seatFacing: 'right',
        approachCellX: 10,
        approachCellY: 35,
        approachX: 204,
        approachY: 716,
        canSit: false,
        durationRange: [18, 36],
        cooldownSec: 28,
      },
      {
        id: 'social_cafe_b',
        furnitureId: 'social_cafe_b',
        furnitureType: 'social_spot',
        floorId: 'floor-1',
        activityType: 'socialize',
        socialGroup: 'social_cafe',
        pairId: 'social_cafe_a',
        label: 'Bersosialisasi',
        zoneLabel: 'Coffee Bar · Lt. 1',
        facing: 'left',
        seatFacing: 'left',
        approachCellX: 12,
        approachCellY: 35,
        approachX: 252,
        approachY: 716,
        canSit: false,
        durationRange: [18, 36],
        cooldownSec: 28,
      },

      // --- LANTAI 2 (Perpustakaan, Balkon Rotan, Taman Indoor, Smart TV Lounge & Landing Atas) ---
      {
        id: 'f2_library_read',
        furnitureId: 'libraryA',
        furnitureType: 'sofa',
        furnitureGroup: 'f2_library_sofa',
        floorId: 'floor-2',
        activityType: 'read_book',
        allowedActivities: ['read_book', 'lounge_relax', 'bar_coffee'],
        label: 'Membaca di perpustakaan',
        zoneLabel: 'Perpustakaan · Lt. 2',
        facing: 'down',
        seatFacing: 'front',
        approachCellX: 10,
        approachCellY: 13,
        approachX: 211,
        approachY: 274,
        exitCellX: 10,
        exitCellY: 13,
        exitX: 211,
        exitY: 274,
        canSit: true,
        hipX: 211,
        hipY: 249,
        seatX: 211,
        seatY: 249,
        chairFloor: 268,
        interactionTarget: { id: 'f2_coffee_table', x: 252, y: 304 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [30, 82],
        cooldownSec: 34,
      },
      {
        id: 'f2_library_lounge',
        furnitureId: 'libraryB',
        furnitureType: 'sofa',
        furnitureGroup: 'f2_library_sofa',
        floorId: 'floor-2',
        activityType: 'lounge_relax',
        allowedActivities: ['lounge_relax', 'read_book', 'bar_coffee'],
        label: 'Bersantai di sofa perpustakaan',
        zoneLabel: 'Perpustakaan · Lt. 2',
        facing: 'down',
        seatFacing: 'front',
        approachCellX: 14,
        approachCellY: 13,
        approachX: 287,
        approachY: 274,
        exitCellX: 14,
        exitCellY: 13,
        exitX: 287,
        exitY: 274,
        canSit: true,
        hipX: 287,
        hipY: 249,
        seatX: 287,
        seatY: 249,
        chairFloor: 268,
        interactionTarget: { id: 'f2_coffee_table', x: 252, y: 304 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [30, 82],
        cooldownSec: 34,
      },
      {
        id: 'f2_library_chair_left',
        furnitureId: 'libraryChairLeft',
        furnitureType: 'armchair',
        furnitureGroup: 'f2_library_sofa',
        floorId: 'floor-2',
        activityType: 'lounge_relax',
        allowedActivities: ['lounge_relax', 'bar_coffee', 'read_book'],
        label: 'Duduk di kursi perpustakaan',
        zoneLabel: 'Perpustakaan · Lt. 2',
        facing: 'right',
        seatFacing: 'right',
        approachCellX: 6,
        approachCellY: 16,
        approachX: 130,
        approachY: 328,
        exitCellX: 6,
        exitCellY: 16,
        exitX: 130,
        exitY: 328,
        canSit: true,
        hipX: 158,
        hipY: 298,
        seatX: 158,
        seatY: 298,
        chairFloor: 318,
        interactionTarget: { id: 'f2_coffee_table', x: 252, y: 304 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [28, 72],
        cooldownSec: 34,
      },
      {
        id: 'f2_library_chair_right',
        furnitureId: 'libraryChairRight',
        furnitureType: 'armchair',
        furnitureGroup: 'f2_library_sofa',
        floorId: 'floor-2',
        activityType: 'lounge_relax',
        allowedActivities: ['lounge_relax', 'bar_coffee', 'read_book'],
        label: 'Duduk di kursi perpustakaan',
        zoneLabel: 'Perpustakaan · Lt. 2',
        facing: 'left',
        seatFacing: 'left',
        approachCellX: 19,
        approachCellY: 16,
        approachX: 382,
        approachY: 328,
        exitCellX: 19,
        exitCellY: 16,
        exitX: 382,
        exitY: 328,
        canSit: true,
        hipX: 364,
        hipY: 293,
        seatX: 364,
        seatY: 293,
        chairFloor: 318,
        interactionTarget: { id: 'f2_coffee_table', x: 252, y: 304 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [28, 72],
        cooldownSec: 34,
      },
      {
        id: 'f2_balcony_nook',
        furnitureId: 'teaLeft',
        furnitureType: 'rattan_chair',
        furnitureGroup: 'f2_tea_nook',
        floorId: 'floor-2',
        activityType: 'balcony_relax',
        allowedActivities: ['balcony_relax', 'lounge_relax', 'bar_coffee'],
        label: 'Santai di kursi rotan',
        zoneLabel: 'Balkon · Lt. 2',
        facing: 'right',
        seatFacing: 'right',
        approachCellX: 23,
        approachCellY: 15,
        approachX: 468,
        approachY: 312,
        exitCellX: 23,
        exitCellY: 15,
        exitX: 468,
        exitY: 312,
        canSit: true,
        hipX: 468,
        hipY: 258,
        seatX: 468,
        seatY: 258,
        chairFloor: 282,
        interactionTarget: { id: 'f2_tea_table', x: 516, y: 272 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [26, 68],
        cooldownSec: 34,
      },
      {
        id: 'f2_balcony_nook_r',
        furnitureId: 'teaRight',
        furnitureType: 'rattan_chair',
        furnitureGroup: 'f2_tea_nook',
        floorId: 'floor-2',
        activityType: 'balcony_relax',
        allowedActivities: ['balcony_relax', 'lounge_relax', 'bar_coffee'],
        label: 'Santai di kursi rotan',
        zoneLabel: 'Balkon · Lt. 2',
        facing: 'left',
        seatFacing: 'left',
        approachCellX: 28,
        approachCellY: 15,
        approachX: 565,
        approachY: 312,
        exitCellX: 28,
        exitCellY: 15,
        exitX: 565,
        exitY: 312,
        canSit: true,
        hipX: 565,
        hipY: 258,
        seatX: 565,
        seatY: 258,
        chairFloor: 282,
        interactionTarget: { id: 'f2_tea_table', x: 516, y: 272 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [26, 68],
        cooldownSec: 34,
      },
      // Empat bantalan duduk di sekitar meja bunga taman indoor Lantai 2 (seating.mjs)
      {
        id: 'f2_garden_nw',
        furnitureId: 'gardenNW',
        furnitureType: 'floor_cushion',
        furnitureGroup: 'f2_garden_cushions',
        floorId: 'floor-2',
        activityType: 'greenhouse_relax',
        allowedActivities: ['greenhouse_relax', 'lounge_relax', 'bar_coffee'],
        label: 'Duduk di bantalan meja bunga',
        zoneLabel: 'Taman Indoor · Lt. 2',
        facing: 'right',
        seatFacing: 'right',
        approachCellX: 36,
        approachCellY: 11,
        approachX: 724,
        approachY: 239,
        exitCellX: 36,
        exitCellY: 11,
        exitX: 724,
        exitY: 239,
        canSit: true,
        hipX: 762,
        hipY: 246,
        seatX: 762,
        seatY: 246,
        chairFloor: 266,
        interactionTarget: { id: 'f2_flower_table', x: 836, y: 268 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [28, 72],
        cooldownSec: 32,
      },
      {
        id: 'f2_garden_ne',
        furnitureId: 'gardenNE',
        furnitureType: 'floor_cushion',
        furnitureGroup: 'f2_garden_cushions',
        floorId: 'floor-2',
        activityType: 'greenhouse_relax',
        allowedActivities: ['greenhouse_relax', 'lounge_relax', 'bar_coffee'],
        label: 'Duduk di bantalan meja bunga',
        zoneLabel: 'Taman Indoor · Lt. 2',
        facing: 'left',
        seatFacing: 'left',
        approachCellX: 47,
        approachCellY: 11,
        approachX: 944,
        approachY: 239,
        exitCellX: 47,
        exitCellY: 11,
        exitX: 944,
        exitY: 239,
        canSit: true,
        hipX: 906,
        hipY: 246,
        seatX: 906,
        seatY: 246,
        chairFloor: 266,
        interactionTarget: { id: 'f2_flower_table', x: 836, y: 268 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [28, 72],
        cooldownSec: 32,
      },
      {
        id: 'f2_garden_sw',
        furnitureId: 'gardenSW',
        furnitureType: 'floor_cushion',
        furnitureGroup: 'f2_garden_cushions',
        floorId: 'floor-2',
        activityType: 'greenhouse_relax',
        allowedActivities: ['greenhouse_relax', 'lounge_relax', 'bar_coffee'],
        label: 'Duduk di bantalan meja bunga',
        zoneLabel: 'Taman Indoor · Lt. 2',
        facing: 'right',
        seatFacing: 'right',
        approachCellX: 37,
        approachCellY: 16,
        approachX: 753,
        approachY: 327,
        exitCellX: 37,
        exitCellY: 16,
        exitX: 753,
        exitY: 327,
        canSit: true,
        hipX: 759,
        hipY: 292,
        seatX: 759,
        seatY: 292,
        chairFloor: 312,
        interactionTarget: { id: 'f2_flower_table', x: 836, y: 268 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [28, 72],
        cooldownSec: 32,
      },
      {
        id: 'f2_garden_se',
        furnitureId: 'gardenSE',
        furnitureType: 'floor_cushion',
        furnitureGroup: 'f2_garden_cushions',
        floorId: 'floor-2',
        activityType: 'greenhouse_relax',
        allowedActivities: ['greenhouse_relax', 'lounge_relax', 'bar_coffee'],
        label: 'Duduk di bantalan meja bunga',
        zoneLabel: 'Taman Indoor · Lt. 2',
        facing: 'left',
        seatFacing: 'left',
        approachCellX: 45,
        approachCellY: 16,
        approachX: 919,
        approachY: 327,
        exitCellX: 45,
        exitCellY: 16,
        exitX: 919,
        exitY: 327,
        canSit: true,
        hipX: 913,
        hipY: 292,
        seatX: 913,
        seatY: 292,
        chairFloor: 312,
        interactionTarget: { id: 'f2_flower_table', x: 836, y: 268 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [28, 72],
        cooldownSec: 32,
      },
      {
        id: 'f2_greenhouse_plants',
        furnitureId: 'f2_greenhouse_plants',
        furnitureType: 'greenhouse_view',
        floorId: 'floor-2',
        activityType: 'greenhouse_relax',
        allowedActivities: ['greenhouse_relax'],
        label: 'Menikmati tanaman greenhouse',
        zoneLabel: 'Taman Indoor · Lt. 2',
        facing: 'up',
        seatFacing: 'back',
        approachCellX: 34,
        approachCellY: 12,
        approachX: 690,
        approachY: 254,
        canSit: false,
        durationRange: [16, 30],
        cooldownSec: 28,
      },
      {
        id: 'f2_tv_purple',
        furnitureId: 'tvPurple',
        furnitureType: 'beanbag',
        furnitureGroup: 'f2_tv_lounge',
        floorId: 'floor-2',
        activityType: 'watch_tv',
        allowedActivities: ['watch_tv', 'play_console'],
        label: 'Menonton TV di bean bag',
        zoneLabel: 'Lounge Media · Lt. 2',
        facing: 'up',
        seatFacing: 'back',
        approachCellX: 67,
        approachCellY: 16,
        approachX: 1344,
        approachY: 326,
        exitCellX: 67,
        exitCellY: 16,
        exitX: 1344,
        exitY: 326,
        canSit: true,
        hipX: 1384,
        hipY: 289,
        seatX: 1384,
        seatY: 289,
        chairFloor: 314,
        interactionTarget: { id: 'smart_tv', x: 1453, y: 164 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [32, 92],
        cooldownSec: 32,
      },
      {
        id: 'f2_media_gaming',
        furnitureId: 'tvGreen',
        furnitureType: 'beanbag',
        furnitureGroup: 'f2_tv_lounge',
        floorId: 'floor-2',
        activityType: 'play_console',
        allowedActivities: ['play_console', 'watch_tv'],
        label: 'Bermain game di TV',
        zoneLabel: 'Lounge Media · Lt. 2',
        facing: 'up',
        seatFacing: 'back',
        approachCellX: 78,
        approachCellY: 16,
        approachX: 1582,
        approachY: 326,
        exitCellX: 78,
        exitCellY: 16,
        exitX: 1582,
        exitY: 326,
        canSit: true,
        hipX: 1546,
        hipY: 289,
        seatX: 1546,
        seatY: 289,
        chairFloor: 314,
        interactionTarget: { id: 'smart_tv', x: 1453, y: 164 },
        chairForeground: false,
        clipSeated: false,
        durationRange: [32, 92],
        cooldownSec: 32,
      },
      {
        id: 'f2_social_landing_a',
        furnitureId: 'f2_social_landing_a',
        furnitureType: 'social_spot',
        floorId: 'floor-2',
        activityType: 'socialize',
        socialGroup: 'social_f2_landing',
        pairId: 'f2_social_landing_b',
        label: 'Bersosialisasi di lantai atas',
        zoneLabel: 'Landing Atas · Lt. 2',
        facing: 'right',
        seatFacing: 'right',
        approachCellX: 40,
        approachCellY: 18,
        approachX: 812,
        approachY: 376,
        canSit: false,
        durationRange: [18, 36],
        cooldownSec: 28,
      },
      {
        id: 'f2_social_landing_b',
        furnitureId: 'f2_social_landing_b',
        furnitureType: 'social_spot',
        floorId: 'floor-2',
        activityType: 'socialize',
        socialGroup: 'social_f2_landing',
        pairId: 'f2_social_landing_a',
        label: 'Bersosialisasi di lantai atas',
        zoneLabel: 'Landing Atas · Lt. 2',
        facing: 'left',
        seatFacing: 'left',
        approachCellX: 43,
        approachCellY: 18,
        approachX: 860,
        approachY: 376,
        canSit: false,
        durationRange: [18, 36],
        cooldownSec: 28,
      },
    ];

    // Terapkan kalibrasi kustom developer jika tersimpan lokal dengan validasi versi & batas aman
    // agar data kalibrasi lama/rusak tidak pernah menggeser hipAnchor keluar dari bantalan furniture.
    let savedCalib = null;
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('mw_office_v7_seats_v1') : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.__schemaVersion === 'v7.2') {
          savedCalib = parsed;
        } else if (typeof localStorage !== 'undefined') {
          // Buang kalibrasi lama pra-V7.2 yang berpotensi korup atau menggeser posisi kursi ke lantai.
          localStorage.removeItem('mw_office_v7_seats_v1');
        }
      }
    } catch { /* abaikan */ }

    for (const act of activities) {
      const ov = savedCalib?.[act.furnitureId || act.id];
      if (ov && act.canSit && Number.isFinite(act.hipX) && Number.isFinite(act.hipY)) {
        const maxDrift = 48;
        if (
          Number.isFinite(ov.hipX) && Number.isFinite(ov.hipY)
          && Math.hypot(ov.hipX - act.hipX, ov.hipY - act.hipY) <= maxDrift
        ) {
          act.hipX = act.seatX = ov.hipX;
          act.hipY = act.seatY = ov.hipY;
        }
        if (
          Number.isFinite(ov.approachX) && Number.isFinite(ov.approachY)
          && Math.hypot(ov.approachX - act.approachX, ov.approachY - act.approachY) <= 80
        ) {
          act.approachX = ov.approachX;
          act.approachY = ov.approachY;
        }
        if (
          Number.isFinite(ov.exitX) && Number.isFinite(ov.exitY)
          && Math.hypot(ov.exitX - (act.exitX ?? act.approachX), ov.exitY - (act.exitY ?? act.approachY)) <= 80
        ) {
          act.exitX = ov.exitX;
          act.exitY = ov.exitY;
        }
        if (ov.seatFacing && ['front', 'back', 'left', 'right'].includes(ov.seatFacing)) {
          act.seatFacing = ov.seatFacing;
        }
      }
      act.floor = act.floorId === 'floor-2' ? 2 : 1;
      act.capacity = act.capacity || 1;
      act.renderLayer = act.renderLayer || 'furniture';
      if (act.exitX == null) act.exitX = act.approachX;
      if (act.exitY == null) act.exitY = act.approachY;
      if (act.exitCellX == null) act.exitCellX = act.approachCellX;
      if (act.exitCellY == null) act.exitCellY = act.approachCellY;
      act.approachPoint = { x: act.approachX, y: act.approachY, cellX: act.approachCellX, cellY: act.approachCellY };
      act.exitPoint = { x: act.exitX, y: act.exitY, cellX: act.exitCellX, cellY: act.exitCellY };
      if (act.canSit && Number.isFinite(act.hipX) && Number.isFinite(act.hipY)) {
        act.hipAnchor = { x: act.hipX, y: act.hipY };
        act.seatAnchor = { x: act.seatX ?? act.hipX, y: act.seatY ?? act.hipY };
      } else {
        act.hipAnchor = null;
        act.seatAnchor = null;
      }
      clearRect(act.approachCellX, act.approachCellY, act.approachCellX, act.approachCellY);
    }
    // Pastikan akses keluar-masuk ke arcade.entry [1606,824] dan kursi meeting selatan terbuka mulus
    clearRect(80, 41, 80, 45);
    clearRect(3, 45, 16, 45);
    clearRect(16, 37, 16, 45);

    const validSpots = (list, floorId) => list
      .filter(([x, y]) => {
        if (y < 0 || y >= ROWS || x < 0 || x >= COLS || blocked[y][x] !== 0) return false;
        const w = cellToWorld(x, y, CELL);
        if (floorId === 'floor-1' && typeof OfficeRecreation !== 'undefined') {
          if (OfficeRecreation.blocked(1, w.x, w.y, 4)) return false;
        }
        if (typeof OfficeGlass !== 'undefined' && OfficeGlass.hasEngine?.()) {
          if (!OfficeGlass.canMoveStatic(floorId, [w.x, w.y], [w.x, w.y], 6)) return false;
        }
        return true;
      })
      .map(([x, y]) => ({ x, y, floorId }));

    // Zona aktivitas Lantai 1 & Lantai 2
    const zones = [
      {
        id: 'cafe',
        floorId: 'floor-1',
        label: 'Coffee Bar · Lt. 1',
        spots: validSpots([[10, 34], [12, 34], [14, 34], [10, 36], [14, 36], [16, 32]], 'floor-1'),
      },
      {
        id: 'workstations',
        floorId: 'floor-1',
        label: 'Ruang Kerja · Lt. 1',
        spots: validSpots([[17, 32], [23, 32], [28, 32], [21, 37], [26, 37], [31, 37]], 'floor-1'),
      },
      {
        id: 'studio',
        floorId: 'floor-1',
        label: 'Studio Kreatif · Lt. 1',
        spots: validSpots([[53, 34], [58, 34], [64, 34], [55, 36], [62, 36], [70, 33]], 'floor-1'),
      },
      {
        id: 'atrium',
        floorId: 'floor-1',
        label: 'Atrium · Lt. 1',
        spots: validSpots([
          [38, 36], [41, 36], [45, 36],
          [38, 39], [41, 39], [45, 39],
          [39, 42], [41, 43], [44, 42],
          [52, 39], [56, 39],
        ], 'floor-1'),
      },
      {
        id: 'lounge',
        floorId: 'floor-1',
        label: 'Lounge Baca · Lt. 1',
        spots: validSpots([[19, 37], [24, 37], [29, 37], [33, 41], [34, 38]], 'floor-1'),
      },
      {
        id: 'meeting',
        floorId: 'floor-1',
        label: 'Ruang Meeting · Lt. 1',
        spots: validSpots([[7, 45], [11, 45], [16, 41], [16, 38]], 'floor-1'),
      },
      {
        id: 'arcade',
        floorId: 'floor-1',
        label: 'Area Game · Lt. 1',
        spots: validSpots([[59, 42], [65, 45], [69, 44], [77, 45], [80, 42]], 'floor-1'),
      },
      {
        id: 'f2_library',
        floorId: 'floor-2',
        label: 'Perpustakaan · Lt. 2',
        spots: validSpots([[8, 17], [12, 17], [18, 17], [25, 16], [28, 17]], 'floor-2'),
      },
      {
        id: 'f2_greenhouse',
        floorId: 'floor-2',
        label: 'Taman Indoor · Lt. 2',
        spots: validSpots([[34, 12], [41, 16], [48, 13], [40, 18], [43, 18]], 'floor-2'),
      },
      {
        id: 'f2_media',
        floorId: 'floor-2',
        label: 'Lounge Media · Lt. 2',
        spots: validSpots([[57, 16], [62, 16], [68, 17], [73, 17], [77, 17]], 'floor-2'),
      },
    ];

    // Titik spawn awal di Lantai 1 (sekitar pintu masuk & atrium bundar)
    const spawnSpots = validSpots([
      [41, 43], [41, 40], [39, 39], [44, 39], [41, 37],
      [37, 40], [46, 40], [35, 38], [48, 38], [40, 42],
      [43, 42], [52, 38], [56, 37], [16, 36],
    ], 'floor-1');

    // Titik istirahat nyaman untuk akun offline / kuota habis (Lantai 1)
    const restSpots = validSpots([
      [23, 37], [33, 41], [19, 37], [69, 44], [77, 45],
      [65, 45], [10, 36], [14, 36], [16, 41], [54, 39],
    ], 'floor-1');

    // Registry kursi santai terpadu (terpisah dari kursi kerja desks[]) untuk OfficeSeating V7.2.
    const seats = activities
      .filter((a) => a.canSit && Number.isFinite(a.hipX) && Number.isFinite(a.hipY))
      .map((a) => ({
        name: a.furnitureId || a.id,
        activityId: a.id,
        floor: a.floor,
        floorId: a.floorId,
        hip: [a.hipX, a.hipY],
        facing: a.seatFacing || 'front',
        approach: [a.approachX, a.approachY],
        approachCell: [a.approachCellX, a.approachCellY],
        zone: a.furnitureGroup || a.zoneLabel || 'office',
        furnitureType: a.furnitureType,
      }));

    const wanderSpots = zones.flatMap((z) => z.spots);

    return {
      cols: COLS,
      rows: ROWS,
      cell: CELL,
      pixelW: PIXEL_W,
      pixelH: PIXEL_H,
      floors,
      stairs,
      blocked,
      desks,
      seats,
      activities,
      zones,
      spawnSpots,
      restSpots,
      wanderSpots,
    };
  }

  function isWalkable(map, x, y) {
    return x >= 0 && y >= 0 && x < map.cols && y < map.rows && map.blocked[y][x] === 0;
  }

  function floorRowBounds(map, floorId) {
    const f = map?.floors?.find((entry) => entry.id === floorId);
    if (f) return { minRow: f.minRow, maxRow: f.maxRow };
    return { minRow: 0, maxRow: (map?.rows || ROWS) - 1 };
  }

  function nearestWalkable(map, tx, ty, floorId = null) {
    const rx = Math.max(0, Math.min(map.cols - 1, Math.round(tx)));
    const ry = Math.max(0, Math.min(map.rows - 1, Math.round(ty)));
    const bounds = floorId ? floorRowBounds(map, floorId) : { minRow: 0, maxRow: map.rows - 1 };
    const inBounds = (x, y) => y >= bounds.minRow && y <= bounds.maxRow && isWalkable(map, x, y);
    if (inBounds(rx, ry)) return { x: rx, y: ry };
    for (let r = 1; r <= 12; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          if (inBounds(rx + dx, ry + dy)) return { x: rx + dx, y: ry + dy };
        }
      }
    }
    if (floorId === 'floor-2') return { x: map.stairs.upperLanding.cellX, y: map.stairs.upperLanding.cellY };
    return map.spawnSpots[0] ?? { x: 41, y: 40 };
  }

  function floorCellWorld(pt, fId, cell = CELL) {
    const w = cellToWorld(pt.x, pt.y, cell);
    // Lorong antara baris 1 dan baris 2 meja utama Lantai 1 (y = 656 tepat di antara roda kursi & monitor).
    if (fId === 'floor-1' && pt.y === 32 && pt.x >= 18 && pt.x <= 32) w.y = 656;
    // Celah rak di sisi kanan dalam Meeting Room V8.1 (x = 264, bebas dari meja & kaca kanan x = 308).
    if (fId === 'floor-1' && pt.x === 13 && pt.y >= 37 && pt.y <= 44) w.x = 264;
    // Lorong selatan di dalam Meeting Room V8.1 (y = 900, bebas dari kaca selatan y = 912).
    if (fId === 'floor-1' && pt.y === 44 && pt.x >= 4 && pt.x <= 13) w.y = 900;
    // Lorong utara tepat di luar Meeting Room V8.1 (y = 718, bebas dari kaca utara y = 738).
    if (fId === 'floor-1' && pt.y === 35 && pt.x >= 2 && pt.x <= 16) w.y = 718;
    // Lorong dalam Studio Room V8.1 (y = 715, bebas dari kaca selatan y = 728).
    if (fId === 'floor-1' && pt.y === 35 && pt.x >= 50 && pt.x <= 68) w.y = 715;
    // Lorong luar selatan Studio Room V8.1 (y = 749, bebas dari kaca selatan y = 736).
    if (fId === 'floor-1' && pt.y === 37 && pt.x >= 50 && pt.x <= 62) w.y = 749;
    // Celah aman tepat di antara rak pajangan (y=821) & foosball (y=831) pada Lantai 1.
    if (fId === 'floor-1' && pt.y === 41 && pt.x >= 63 && pt.x <= 69) w.y = 826;
    // Lorong sisi kanan Lantai 1 lurus menuju arcade.entry (x = 1606).
    if (fId === 'floor-1' && pt.x === 80 && pt.y >= 41 && pt.y <= 45) w.x = 1606;
    // Lorong selatan ruang game tepat di y = 916 (bebas dari foosball 909 & beanbag hijau 904).
    if (fId === 'floor-1' && pt.y === 45 && pt.x >= 59 && pt.x <= 80) w.y = 916;
    // Lorong dalam Focus Room Lantai 2 V8.1 (y = 323, bebas dari kaca selatan y = 336).
    if (fId === 'floor-2' && pt.y === 15 && pt.x >= 56 && pt.x <= 65) w.y = 323;
    // Lorong luar selatan Focus Room Lantai 2 V8.1 (y = 357, bebas dari kaca selatan y = 344).
    if (fId === 'floor-2' && pt.y === 17 && pt.x >= 54 && pt.x <= 66) w.y = 357;
    return w;
  }

  /**
   * A* Pathfinding 4-arah di atas grid walkable satu lantai, menghormati sekat kaca V8.1.
   */
  function findPath(map, sx, sy, gx, gy, avoidSet = null, floorId = null, roomScope = undefined) {
    const start = nearestWalkable(map, sx, sy, floorId);
    const goal = nearestWalkable(map, gx, gy, floorId);
    if (start.x === goal.x && start.y === goal.y) return [];

    const bounds = floorId ? floorRowBounds(map, floorId) : { minRow: 0, maxRow: map.rows - 1 };
    const useGlass = Boolean(floorId && typeof OfficeGlass !== 'undefined' && OfficeGlass.hasEngine?.());
    const cell = map.cell || CELL;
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

    while (open.length > 0 && steps < 4000) {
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
      const curW = useGlass ? floorCellWorld({ x: cx, y: cy }, floorId, cell) : null;

      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (ny < bounds.minRow || ny > bounds.maxRow || !isWalkable(map, nx, ny)) continue;
        if (useGlass) {
          const nextW = floorCellWorld({ x: nx, y: ny }, floorId, cell);
          if (!OfficeGlass.canMoveStatic(floorId, [curW.x, curW.y], [nextW.x, nextW.y], 6)) continue;
          if (roomScope !== undefined && OfficeGlass.roomOfPoint(floorId, nextW.x, nextW.y) !== roomScope) continue;
        }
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

  function pushUniquePoint(list, pt) {
    const prev = list[list.length - 1];
    // Jangan pernah menyatukan atau menghapus waypoint portal pintu!
    if (prev && !pt.doorPortal && !prev.doorPortal && Math.hypot(prev.x - pt.x, prev.y - pt.y) < 0.75) {
      prev.x = pt.x;
      prev.y = pt.y;
      if (pt.floorTransition) prev.floorTransition = pt.floorTransition;
      if (pt.onStairs !== undefined) prev.onStairs = pt.onStairs;
      if (pt.stairDir !== undefined) prev.stairDir = pt.stairDir;
      return;
    }
    list.push(pt);
  }

  /**
   * Pathfinding lintas dua lantai & ruangan kaca V8.1:
   * - Satu ruang sama: A* lokal tanpa memotong sekat kaca.
   * - Keluar/masuk ruangan kaca: otomatis melewati 3 titik portal pintu (0->1->2 untuk utara, 2->1->0 untuk selatan).
   * - Berbeda lantai: A* ke landing awal -> tangga dua jalur -> A* ke tujuan.
   */
  function findMultiFloorPath(map, startWorld, goalWorld, startFloor, goalFloor, avoidSet = null, goalCellHint = null) {
    const cell = map.cell || CELL;
    const sFloor = startFloor || floorIdForY(startWorld.y);
    const gFloor = goalFloor || floorIdForY(goalWorld.y);
    const useGlass = typeof OfficeGlass !== 'undefined' && OfficeGlass.hasEngine?.();

    const nearestWalkableInZone = (wx, wy, fId, zone, cellHint = null) => {
      const base = cellHint || worldToCell(wx, wy, cell);
      const bounds = floorRowBounds(map, fId);
      const okCell = (cx, cy) => {
        if (cy < bounds.minRow || cy > bounds.maxRow || !isWalkable(map, cx, cy)) return false;
        if (!useGlass) return true;
        const w = floorCellWorld({ x: cx, y: cy }, fId, cell);
        if (!OfficeGlass.canMoveStatic(fId, [w.x, w.y], [w.x, w.y], 6)) return false;
        return zone === undefined || OfficeGlass.roomOfPoint(fId, w.x, w.y) === zone;
      };
      if (okCell(base.x, base.y)) return base;
      for (let r = 1; r <= 10; r++) {
        let best = null;
        let bestD = Infinity;
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
            const nx = base.x + dx;
            const ny = base.y + dy;
            if (!okCell(nx, ny)) continue;
            const w = floorCellWorld({ x: nx, y: ny }, fId, cell);
            const d = Math.hypot(w.x - wx, w.y - wy);
            if (d < bestD) { bestD = d; best = { x: nx, y: ny }; }
          }
        }
        if (best) return best;
      }
      return nearestWalkable(map, base.x, base.y, fId);
    };

    const routeSameZone = (fromPt, toPt, fId, zone, toCellHint = null) => {
      // Coba lintasan lurus cepat dalam zona yang sama jika bebas hambatan (misal portal -> titik kursi di dekatnya).
      if (
        useGlass
        && Math.hypot(toPt.x - fromPt.x, toPt.y - fromPt.y) <= 44
        && OfficeGlass.canMoveStatic(fId, [fromPt.x, fromPt.y], [toPt.x, toPt.y], 6)
        && (fId !== 'floor-1' || typeof OfficeRecreation === 'undefined' || OfficeRecreation.safeSegment(1, [fromPt.x, fromPt.y], [toPt.x, toPt.y], 4))
      ) {
        return [{ x: toPt.x, y: toPt.y, floorId: fId, onStairs: false, stairDir: null }];
      }
      const startN = nearestWalkableInZone(fromPt.x, fromPt.y, fId, zone);
      const goalN = nearestWalkableInZone(toPt.x, toPt.y, fId, zone, toCellHint);
      const cells = findPath(map, startN.x, startN.y, goalN.x, goalN.y, avoidSet, fId, zone);
      const reached = (startN.x === goalN.x && startN.y === goalN.y)
        || (cells.length > 0 && cells[cells.length - 1].x === goalN.x && cells[cells.length - 1].y === goalN.y);
      if (!reached) return null;
      const out = [];
      for (const c of cells) {
        const w = floorCellWorld(c, fId, cell);
        pushUniquePoint(out, { x: w.x, y: w.y, floorId: fId, onStairs: false, stairDir: null });
      }
      pushUniquePoint(out, { x: toPt.x, y: toPt.y, floorId: fId, onStairs: false, stairDir: null });

      // Validasi segmen terhadap footprints ruang game Lantai 1 & sekat kaca statis V8.1.
      let prev = [fromPt.x, fromPt.y];
      if (fId === 'floor-1' && typeof OfficeRecreation !== 'undefined') {
        const startClean = !OfficeRecreation.blocked(1, prev[0], prev[1], 4);
        if (startClean) {
          let p = prev;
          for (const wp of out) {
            if (!OfficeRecreation.safeSegment(1, p, [wp.x, wp.y], 4)) return null;
            p = [wp.x, wp.y];
          }
        }
      }
      if (useGlass) {
        let p = prev;
        const startWallOk = OfficeGlass.canMoveStatic(fId, p, p, 6);
        if (startWallOk) {
          for (const wp of out) {
            if (!OfficeGlass.canMoveStatic(fId, p, [wp.x, wp.y], 6)) return null;
            p = [wp.x, wp.y];
          }
        }
      }
      return out;
    };

    const routeOnFloor = (fromPt, toPt, fId, toCellHint = null) => {
      if (!useGlass) {
        return routeSameZone(fromPt, toPt, fId, undefined, toCellHint);
      }
      const startRoom = OfficeGlass.roomOfPoint(fId, fromPt.x, fromPt.y);
      const goalRoom = OfficeGlass.roomOfPoint(fId, toPt.x, toPt.y);
      if (startRoom === goalRoom) {
        return routeSameZone(fromPt, toPt, fId, startRoom, toCellHint);
      }
      const combined = [];
      let cur = { x: fromPt.x, y: fromPt.y };

      // 1. Jika memulai di dalam ruangan kaca, keluar lewat portal pintu ruangan tersebut dulu.
      if (startRoom) {
        const seqOut = OfficeGlass.portalSequence(startRoom, false);
        if (!seqOut) return null;
        const [inner, threshold, outer] = seqOut;
        const legIn = routeSameZone(cur, { x: inner[0], y: inner[1] }, fId, startRoom);
        if (!legIn) return null;
        for (const p of legIn) pushUniquePoint(combined, p);
        pushUniquePoint(combined, { x: inner[0], y: inner[1], floorId: fId, onStairs: false, stairDir: null, doorPortal: startRoom, doorStage: 'approach', doorDir: 'out' });
        pushUniquePoint(combined, { x: threshold[0], y: threshold[1], floorId: fId, onStairs: false, stairDir: null, doorPortal: startRoom, doorStage: 'threshold', doorDir: 'out' });
        pushUniquePoint(combined, { x: outer[0], y: outer[1], floorId: fId, onStairs: false, stairDir: null, doorPortal: startRoom, doorStage: 'clear', doorDir: 'out' });
        cur = { x: outer[0], y: outer[1] };
      }

      // 2. Jika tujuan berada di dalam ruangan kaca, menuju portal luarnya lalu masuk lewat 3 titik portal.
      if (goalRoom) {
        const seqIn = OfficeGlass.portalSequence(goalRoom, true);
        if (!seqIn) return null;
        const [outer, threshold, inner] = seqIn;
        const legOpen = routeSameZone(cur, { x: outer[0], y: outer[1] }, fId, null);
        if (!legOpen) return null;
        for (const p of legOpen) pushUniquePoint(combined, p);
        pushUniquePoint(combined, { x: outer[0], y: outer[1], floorId: fId, onStairs: false, stairDir: null, doorPortal: goalRoom, doorStage: 'approach', doorDir: 'in' });
        pushUniquePoint(combined, { x: threshold[0], y: threshold[1], floorId: fId, onStairs: false, stairDir: null, doorPortal: goalRoom, doorStage: 'threshold', doorDir: 'in' });
        pushUniquePoint(combined, { x: inner[0], y: inner[1], floorId: fId, onStairs: false, stairDir: null, doorPortal: goalRoom, doorStage: 'clear', doorDir: 'in' });
        const legGoal = routeSameZone({ x: inner[0], y: inner[1] }, toPt, fId, goalRoom, toCellHint);
        if (!legGoal) return null;
        for (const p of legGoal) pushUniquePoint(combined, p);
        return combined;
      }

      // 3. Tujuan di ruang terbuka setelah keluar dari ruangan kaca.
      const legFinal = routeSameZone(cur, toPt, fId, null, toCellHint);
      if (!legFinal) return null;
      for (const p of legFinal) pushUniquePoint(combined, p);
      return combined;
    };

    if (sFloor === gFloor) {
      return routeOnFloor(startWorld, goalWorld, sFloor, goalCellHint);
    }

    const stair = map.stairs;
    const goingUp = sFloor === 'floor-1' && gFloor === 'floor-2';
    const entry = goingUp ? stair.lowerLanding : stair.upperLanding;
    const exit = goingUp ? stair.upperLanding : stair.lowerLanding;
    const laneX = goingUp ? stair.upLaneX : stair.downLaneX;
    const stairDir = goingUp ? 'up' : 'down';

    const leg1 = routeOnFloor(startWorld, { x: laneX, y: entry.y }, sFloor, { x: entry.cellX, y: entry.cellY });
    if (!leg1) return null;

    const leg3 = routeOnFloor({ x: laneX, y: exit.y }, goalWorld, gFloor, goalCellHint);
    if (!leg3) return null;

    const waypoints = [...leg1];
    const ys = goingUp ? stair.stepsY : [...stair.stepsY].reverse();
    // Mulai menandai onStairs setelah agen tiba di titik masuk jalur (laneX, entry.y)
    // sehingga seluruh gerakan di dalam tangga murni vertikal sepanjang anak tangga.
    for (let i = 1; i < ys.length; i++) {
      const y = ys[i];
      const isLast = i === ys.length - 1;
      pushUniquePoint(waypoints, {
        x: laneX,
        y,
        floorId: isLast ? gFloor : sFloor,
        onStairs: true,
        stairDir,
        floorTransition: isLast ? gFloor : null,
      });
    }

    for (const pt of leg3) {
      pushUniquePoint(waypoints, pt);
    }
    return waypoints;
  }

  /**
   * Membangun rute keluar aman dari posisi tengah tangga menuju landing lantai tujuan tanpa pernah menembus pagar.
   */
  function buildStairExitPath(map, currentX, currentY, targetFloorId) {
    const stair = map.stairs;
    const goingUp = targetFloorId === 'floor-2';
    const laneX = goingUp ? stair.upLaneX : stair.downLaneX;
    const stairDir = goingUp ? 'up' : 'down';
    const safeX = Math.max(stair.innerMinX + 20, Math.min(stair.innerMaxX - 20, laneX));
    const ys = goingUp
      ? stair.stepsY.filter((y) => y < currentY - 2)
      : [...stair.stepsY].reverse().filter((y) => y > currentY + 2);
    const exitY = goingUp ? stair.upperLanding.y : stair.lowerLanding.y;
    if (!ys.length || Math.abs(ys[ys.length - 1] - exitY) > 2) ys.push(exitY);

    const out = [];
    if (Math.abs(currentX - safeX) > 2) {
      out.push({
        x: safeX,
        y: currentY,
        floorId: floorIdForY(currentY),
        onStairs: true,
        stairDir,
        floorTransition: null,
      });
    }
    for (let i = 0; i < ys.length; i++) {
      const y = ys[i];
      const isLast = i === ys.length - 1;
      pushUniquePoint(out, {
        x: safeX,
        y,
        floorId: isLast ? targetFloorId : floorIdForY(y),
        onStairs: !isLast,
        stairDir: isLast ? null : stairDir,
        floorTransition: isLast ? targetFloorId : null,
      });
    }
    return out;
  }

  function saveCalibration(map) {
    if (!map?.activities) return {};
    const out = { __schemaVersion: 'v7.2' };
    for (const act of map.activities) {
      const k = act.furnitureId || act.id;
      if (!act.canSit) continue;
      out[k] = {
        id: act.id,
        furnitureId: k,
        floor: act.floor,
        facing: act.seatFacing || act.facing,
        hip: [Math.round(act.hipX), Math.round(act.hipY)],
        approach: [Math.round(act.approachX), Math.round(act.approachY)],
        exit: [Math.round(act.exitX), Math.round(act.exitY)],
        hipX: Math.round(act.hipX),
        hipY: Math.round(act.hipY),
        approachX: Math.round(act.approachX),
        approachY: Math.round(act.approachY),
        exitX: Math.round(act.exitX),
        exitY: Math.round(act.exitY),
        seatFacing: act.seatFacing || 'front',
      };
    }
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem('mw_office_v7_seats_v1', JSON.stringify(out));
    } catch { /* abaikan */ }
    return out;
  }

  function resetCalibration() {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem('mw_office_v7_seats_v1');
    } catch { /* abaikan */ }
  }

  return {
    PIXEL_W,
    PIXEL_H,
    CELL,
    COLS,
    ROWS,
    STAIR_MID_Y,
    floorIdForY,
    floorName,
    cellToWorld,
    worldToCell,
    build,
    isWalkable,
    nearestWalkable,
    findPath,
    findMultiFloorPath,
    buildStairExitPath,
    saveCalibration,
    resetCalibration,
  };
})();
