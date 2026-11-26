/* 社恐火柴人的一天 · 伪 3D 追尾视角
 * 小红书小工具 · 离线 H5 · Canvas 2D 透视投影
 * 兼容基线：Chrome/WebView 61 + ES2017（不使用 ?. / ?? / 对象展开 / class 私有字段）
 */
(function () {
  'use strict';

  /* ============ 端能力（全部做存在性检测与降级） ============ */
  function getMiniTool() {
    var xhs = window.xhs;
    if (!xhs || !xhs.miniTool) return null;
    return xhs.miniTool;
  }

  function callShare(onDone) {
    var mt = getMiniTool();
    if (!mt || typeof mt.share !== 'function') {
      onDone('unsupported');
      return;
    }
    try {
      var ret = mt.share({ type: 'card', title: '社恐火柴人的一天', content: '来挑战你能坚持多少米？' });
      if (ret && typeof ret.then === 'function') {
        ret.then(function () { onDone('ok'); }).catch(function () { onDone('fail'); });
      } else {
        onDone('ok');
      }
    } catch (e) {
      onDone('fail');
    }
  }

  function saveImage(dataUrl, onDone) {
    var mt = getMiniTool();
    if (!mt || typeof mt.saveImageToPhotosAlbum !== 'function') {
      onDone(false);
      return;
    }
    try {
      var ret = mt.saveImageToPhotosAlbum({ filePath: dataUrl });
      if (ret && typeof ret.then === 'function') {
        ret.then(function () { onDone(true); }).catch(function () { onDone(false); });
      } else {
        onDone(true);
      }
    } catch (e) {
      onDone(false);
    }
  }

  /* ============ 最高分持久化（setStorage，9.46+，不可用则静默跳过） ============ */
  var BEST_KEY = 'best_distance';

  function readBest(onDone) {
    var mt = getMiniTool();
    if (!mt || typeof mt.getStorage !== 'function') { onDone(null); return; }
    try {
      var ret = mt.getStorage({ key: BEST_KEY });
      var handler = function (res) {
        var v = null;
        try {
          if (res && res.data != null) { v = JSON.parse(res.data); }
        } catch (e) { v = null; }
        onDone(typeof v === 'number' ? v : null);
      };
      if (ret && typeof ret.then === 'function') {
        ret.then(handler).catch(function () { onDone(null); });
      } else {
        handler(ret);
      }
    } catch (e) { onDone(null); }
  }

  function writeBest(v) {
    var mt = getMiniTool();
    if (!mt || typeof mt.setStorage !== 'function') return;
    try {
      mt.setStorage({ key: BEST_KEY, data: JSON.stringify(v) });
    } catch (e) { /* ignore */ }
  }

  /* ============ 排行榜（submitScore / getRankList / getMyRank，9.51+，内测） ============ */
  function rankCall(method, params, onDone) {
    var mt = getMiniTool();
    if (!mt || typeof mt[method] !== 'function') { onDone(null); return; }
    try {
      var ret = mt[method](params);
      var handler = function (res) { onDone(res || null); };
      if (ret && typeof ret.then === 'function') {
        ret.then(handler).catch(function () { onDone(null); });
      } else {
        handler(ret);
      }
    } catch (e) { onDone(null); }
  }

  function submitScore(score, onDone) {
    rankCall('submitScore', { board: 1, score: score }, onDone);
  }

  function getRankList(period, onDone) {
    rankCall('getRankList', { board: 1, period: period }, onDone);
  }

  function getMyRank(period, onDone) {
    rankCall('getMyRank', { board: 1, period: period }, onDone);
  }

  function rankSupported() {
    var mt = getMiniTool();
    return !!(mt && typeof mt.submitScore === 'function' && typeof mt.getRankList === 'function');
  }

  /* ============ 常量 / 配置 ============ */
  var OBSTACLE_SCENE1 = [
    { emoji: '⏰', taunt: '再睡五分钟……', color: '#F6D9C0' },
    { emoji: '📦', taunt: '快递拿了，但还没拆。', color: '#EAD1A8' },
    { emoji: '👕', taunt: '明天一定洗！', color: '#D8E5C9' },
    { emoji: '📱', taunt: '我的电量和手机一样低。', color: '#D6DEEE' }
  ];
  var OBSTACLE_SCENE2 = [
    { emoji: '🚶', taunt: '他看到我了吗？！', color: '#CFDEE9' },
    { emoji: '📞', taunt: '能不能先发消息……', color: '#D8E2EB' },
    { emoji: '🧍', taunt: '微笑，点头，假装看手机。', color: '#CBD9E4' },
    { emoji: '🎉', taunt: '不去的话怎么拒绝？', color: '#DCE0EA' }
  ];
  var SCENE1_END = 200; // 米
  var LIVES_MAX = 3;
  var ENERGY_PER_SHIELD = 10;
  var INVINCIBLE_MS = 2000;

  /* ============ DOM ============ */
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var hud = document.getElementById('hud');
  var elHearts = document.getElementById('hearts');
  var elScore = document.getElementById('score');
  var elScene = document.getElementById('scene');
  var elEnergy = document.getElementById('energy');
  var elDist = document.getElementById('dist');
  var screenStart = document.getElementById('screen-start');
  var screenRevive = document.getElementById('screen-revive');
  var screenResult = document.getElementById('screen-result');
  var screenRank = document.getElementById('screen-rank');
  var btnStart = document.getElementById('btn-start');
  var btnShare = document.getElementById('btn-share');
  var btnEnd = document.getElementById('btn-end');
  var btnAgain = document.getElementById('btn-again');
  var btnSave = document.getElementById('btn-save');
  var btnRank = document.getElementById('btn-rank');
  var btnRankBack = document.getElementById('btn-rank-back');
  var rankTabs = document.getElementById('rank-tabs');
  var rankMine = document.getElementById('rank-mine');
  var rankList = document.getElementById('rank-list');
  var reviveDesc = document.getElementById('revive-desc');
  var rDist = document.getElementById('r-dist');
  var rDodge = document.getElementById('r-dodge');
  var rTitle = document.getElementById('r-title');
  var saveStatus = document.getElementById('save-status');
  var bestLine = document.getElementById('best-line');
  var bestValue = document.getElementById('best-value');

  /* ============ 布局与透视参数 ============ */
  var W = 360, H = 640, DPR = 1;
  var horizonY = 0, centerX = 0, playerY = 0;
  var FOCAL = 7;          // 焦距
  var ZFAR = 42;          // 最远深度（地平线）
  var HIT_Z = 1.8;        // 碰撞判定深度
  var laneOffset = [0, 0, 0];

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    centerX = W / 2;
    horizonY = H * 0.30;
    playerY = H * 0.86;
    var laneGap = W * 0.293;
    laneOffset = [-laneGap, 0, laneGap];
  }

  // 透视投影：世界(lane, z) -> 屏幕(x, y, scale)
  function project(lane, z) {
    var t = FOCAL / (FOCAL + z);
    return {
      x: centerX + laneOffset[lane] * t,
      y: horizonY + (playerY - horizonY) * t,
      s: t
    };
  }

  /* ============ 游戏状态 ============ */
  var state = 'start'; // start | playing | revive | over
  var lastTime = 0;
  var groundOffset = 0;
  var hintTimer = 0;
  var firstPlay = true;

  var player = {
    lane: 1,
    x: 0,
    targetX: 0,
    phase: 0,
    hitFlash: 0
  };

  var g = null;
  var best = null;
  var rankAvail = false;

  function newGame() {
    g = {
      lives: LIVES_MAX,
      distance: 0,
      dodged: 0,
      energy: 0,
      shield: false,
      invincibleUntil: 0,
      speed: 13,
      spawnTimer: 700,
      energyTimer: 1600,
      obstacles: [],
      orbs: [],
      bubble: null,
      usedRevive: false,
      rankSubmitted: false
    };
    player.lane = 1;
    player.x = centerX;
    player.targetX = centerX;
    player.hitFlash = 0;
  }

  /* ============ 输入 ============ */
  var pointerStartX = 0, pointerStartY = 0, pointerActive = false;

  function moveLane(dir) {
    if (state !== 'playing') return;
    var nl = player.lane + dir;
    if (nl < 0) nl = 0;
    if (nl > 2) nl = 2;
    if (nl !== player.lane) {
      player.lane = nl;
      player.targetX = laneOffset[nl] + centerX;
    }
  }

  canvas.addEventListener('pointerdown', function (e) {
    pointerActive = true;
    pointerStartX = e.clientX;
    pointerStartY = e.clientY;
  }, false);

  canvas.addEventListener('pointerup', function (e) {
    if (!pointerActive) return;
    pointerActive = false;
    var dx = e.clientX - pointerStartX;
    var dy = e.clientY - pointerStartY;
    if (Math.abs(dx) > 26 && Math.abs(dx) > Math.abs(dy)) {
      moveLane(dx > 0 ? 1 : -1);
    }
  }, false);

  canvas.addEventListener('pointercancel', function () { pointerActive = false; }, false);

  document.addEventListener('keydown', function (e) {
    if (e.keyCode === 37) moveLane(-1);
    else if (e.keyCode === 39) moveLane(1);
  }, false);

  /* ============ 游戏循环 ============ */
  function sceneData() {
    return g.distance < SCENE1_END ? OBSTACLE_SCENE1 : OBSTACLE_SCENE2;
  }

  function spawnObstacle() {
    var data = sceneData();
    var def = data[Math.floor(Math.random() * data.length)];
    var lane = Math.floor(Math.random() * 3);
    var blocked = {};
    var i;
    for (i = 0; i < g.obstacles.length; i++) {
      if (g.obstacles[i].z > ZFAR * 0.5) blocked[g.obstacles[i].lane] = true;
    }
    var tries = 0;
    while (blocked[lane] && tries < 8) {
      lane = Math.floor(Math.random() * 3);
      tries++;
    }
    g.obstacles.push({
      lane: lane,
      z: ZFAR + 6,
      emoji: def.emoji,
      taunt: def.taunt,
      color: def.color,
      resolved: false
    });
    if (Math.random() < 0.28) {
      var free = [];
      for (i = 0; i < 3; i++) {
        if (i !== lane && !blocked[i]) free.push(i);
      }
      if (free.length > 0) {
        var d2 = data[Math.floor(Math.random() * data.length)];
        g.obstacles.push({
          lane: free[Math.floor(Math.random() * free.length)],
          z: ZFAR + 12,
          emoji: d2.emoji,
          taunt: d2.taunt,
          color: d2.color,
          resolved: false
        });
      }
    }
  }

  function spawnOrb() {
    if (g.orbs.length > 2) return;
    g.orbs.push({
      lane: Math.floor(Math.random() * 3),
      z: ZFAR + 4,
      collected: false,
      spin: 0
    });
  }

  function triggerHit(ob) {
    ob.resolved = true;
    if (g.shield) {
      g.shield = false;
      g.invincibleUntil = performance.now() + INVINCIBLE_MS;
      g.bubble = { text: ob.taunt, until: performance.now() + 1400 };
      return;
    }
    g.lives -= 1;
    g.invincibleUntil = performance.now() + INVINCIBLE_MS;
    player.hitFlash = performance.now() + 300;
    g.bubble = { text: ob.taunt, until: performance.now() + 1600 };
    updateHUD();
    if (g.lives <= 0) endGame();
  }

  function collectOrb(orb) {
    orb.collected = true;
    g.energy += 1;
    if (g.energy >= ENERGY_PER_SHIELD) {
      g.energy = 0;
      g.shield = true;
    }
    updateHUD();
  }

  function update(dt) {
    if (state !== 'playing') return;

    var now = performance.now();

    g.speed = 13 + g.distance * 0.12;
    if (g.speed > 28) g.speed = 28;

    g.distance += dt * g.speed * 0.6;
    groundOffset = (groundOffset + g.speed * dt) % 6;

    player.x += (player.targetX - player.x) * Math.min(1, dt * 12);
    player.phase += dt * (g.speed / 4);

    g.spawnTimer -= dt * 1000;
    if (g.spawnTimer <= 0) {
      spawnObstacle();
      var base = 1300 - g.distance * 2.5;
      if (base < 620) base = 620;
      g.spawnTimer = base + Math.random() * 260;
    }
    g.energyTimer -= dt * 1000;
    if (g.energyTimer <= 0) {
      spawnOrb();
      g.energyTimer = 2200 + Math.random() * 1500;
    }

    var i;
    for (i = g.obstacles.length - 1; i >= 0; i--) {
      var ob = g.obstacles[i];
      ob.z -= g.speed * dt;
      if (!ob.resolved) {
        if (ob.lane === player.lane && ob.z <= HIT_Z && now >= g.invincibleUntil) {
          triggerHit(ob);
        } else if (ob.z < -2) {
          ob.resolved = true;
          g.dodged += 1;
        }
      }
      if (ob.z < -6) g.obstacles.splice(i, 1);
    }

    for (i = g.orbs.length - 1; i >= 0; i--) {
      var orb = g.orbs[i];
      orb.z -= g.speed * dt;
      orb.spin += dt * 4;
      if (!orb.collected && orb.lane === player.lane && orb.z <= HIT_Z) {
        collectOrb(orb);
      }
      if (orb.z < -6) g.orbs.splice(i, 1);
    }

    if (g.bubble && now > g.bubble.until) g.bubble = null;
    if (hintTimer > 0) hintTimer -= dt * 1000;

    updateHUD();
  }

  /* ============ 渲染 ============ */
  function palette() {
    if (g && g.distance >= SCENE1_END) {
      return {
        skyTop: '#C9D9E6', skyBottom: '#EAF1F5', ground: '#B9C9D6',
        lane: 'rgba(255,255,255,0.45)', boxTop: '#EAF1F5', boxSide: '#D3E0EA',
        far: '#A9BCCC', dash: 'rgba(80,100,115,0.4)',
        bWall: '#D7E2EC', bWall2: '#CBD9E6', bRoof: '#B4C7D6', bWindow: '#F4F9FC',
        treeTop: '#A8C3A0', treeTrunk: '#9B8466', lampGlow: '#FFE9A8'
      };
    }
    return {
      skyTop: '#F7E3B8', skyBottom: '#FDF6E6', ground: '#EED3A6',
      lane: 'rgba(255,255,255,0.55)', boxTop: '#FAF0DC', boxSide: '#E8D4AC',
      far: '#E0C08E', dash: 'rgba(160,125,75,0.4)',
      bWall: '#F0E0C4', bWall2: '#E9D6B4', bRoof: '#D8BB8E', bWindow: '#FFFDF6',
      treeTop: '#BFD4A0', treeTrunk: '#A98F6B', lampGlow: '#FFE9A8'
    };
  }

  function hash(n) {
    var x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  function drawBackground() {
    var pal = palette();
    var sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, pal.skyTop);
    sky.addColorStop(1, pal.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizonY + 1);
    ctx.fillStyle = pal.ground;
    ctx.fillRect(0, horizonY, W, H - horizonY);

    // 地平线远景建筑剪影（色调偏浅，层次感）
    drawSkyline(horizonY);
  }

  function drawSkyline(baseY) {
    var pal = palette();
    var i;
    ctx.save();
    // 远景第一层（更高更浅）
    ctx.fillStyle = pal.far;
    var seg = 0;
    for (i = 0; i < 26; i++) {
      var w = 22 + hash(i) * 46;
      var h = 18 + hash(i + 50) * 46;
      var x = seg;
      var roof = baseY - h;
      var kind = Math.floor(hash(i + 9) * 3);
      if (kind === 0) {
        // 平顶楼
        ctx.fillRect(x, roof, w, h);
      } else if (kind === 1) {
        // 尖顶楼
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.lineTo(x + w / 2, roof - 12);
        ctx.lineTo(x + w, baseY);
        ctx.closePath();
        ctx.fill();
      } else {
        // 带塔楼的楼
        ctx.fillRect(x, roof, w, h);
        ctx.fillRect(x + w * 0.3, roof - 10, w * 0.4, 10);
      }
      seg += w + 3;
      if (seg > W) break;
    }
    ctx.restore();
  }

  function drawTrack() {
    var pal = palette();
    var i;
    var boundary = [-0.44, -0.147, 0.147, 0.44];
    ctx.save();
    ctx.strokeStyle = pal.lane;
    ctx.lineWidth = 2.5;
    for (i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(centerX + boundary[i] * W, playerY);
      ctx.lineTo(centerX, horizonY);
      ctx.stroke();
    }
    ctx.strokeStyle = pal.dash;
    ctx.lineWidth = 1.5;
    var step = 6;
    var n = Math.floor(ZFAR / step);
    var j;
    for (j = 0; j <= n; j++) {
      var z = (j + 1) * step - groundOffset;
      if (z < 0 || z > ZFAR) continue;
      var p = project(0, z);
      var halfW = W * 0.44 * p.s;
      ctx.beginPath();
      ctx.moveTo(centerX - halfW, p.y);
      ctx.lineTo(centerX + halfW, p.y);
      ctx.stroke();
    }
    ctx.restore();

    // 道路两侧透视建筑、树木、路灯
    drawRoadside();
  }

  function drawRoadside() {
    var pal = palette();
    var step = 8;
    var count = Math.floor(ZFAR / step);
    var i;
    for (i = 0; i < count; i++) {
      var z = (i + 0.5) * step - groundOffset;
      if (z < 0.6 || z > ZFAR) continue;
      var p = project(0, z);
      var s = p.s;
      var edgeX = centerX + W * 0.44 * s; // 道路右侧边缘
      // 右侧建筑（两种随机类型）
      var kind = Math.floor(hash(i * 3) * 3);
      if (kind === 0) drawBuilding(edgeX + W * 0.04 * s, p.y, s, i, pal);
      else if (kind === 1) drawTree(edgeX + W * 0.06 * s, p.y, s, i, pal);
      else drawLamp(edgeX + W * 0.05 * s, p.y, s, i, pal);
      // 左侧对称（略稀疏）
      if (i % 2 === 0) {
        var kindL = Math.floor(hash(i * 3 + 17) * 3);
        if (kindL === 0) drawBuilding(centerX - W * 0.44 * s - W * 0.04 * s, p.y, s, i + 100, pal);
        else if (kindL === 1) drawTree(centerX - W * 0.44 * s - W * 0.06 * s, p.y, s, i + 100, pal);
        else drawLamp(centerX - W * 0.44 * s - W * 0.05 * s, p.y, s, i + 100, pal);
      }
    }
  }

  function drawBuilding(cx, baseY, s, seed, pal) {
    var w = W * 0.13 * s;
    var h = W * (0.16 + hash(seed) * 0.14) * s;
    var topY = baseY - h;
    // 楼体
    ctx.fillStyle = pal.bWall;
    ctx.fillRect(cx - w / 2, topY, w, h);
    // 侧面（深度）
    ctx.fillStyle = pal.bWall2;
    ctx.fillRect(cx + w / 2, topY, w * 0.28, h);
    // 屋顶
    ctx.fillStyle = pal.bRoof;
    ctx.fillRect(cx - w / 2 - 1, topY - w * 0.08, w + w * 0.28 + 2, w * 0.08);
    // 窗户
    ctx.fillStyle = pal.bWindow;
    var rows = Math.max(1, Math.floor(h / (w * 0.34)));
    var cols = 2;
    var r, c;
    for (r = 0; r < rows; r++) {
      for (c = 0; c < cols; c++) {
        var wx = cx - w / 2 + w * 0.14 + c * w * 0.42;
        var wy = topY + w * 0.14 + r * w * 0.34;
        if (wy + w * 0.12 > baseY) break;
        ctx.fillRect(wx, wy, w * 0.2, w * 0.14);
      }
    }
  }

  function drawTree(cx, baseY, s, seed, pal) {
    var h = W * (0.1 + hash(seed) * 0.06) * s;
    var trunkH = h * 0.35;
    var topY = baseY - h;
    ctx.fillStyle = pal.treeTrunk;
    ctx.fillRect(cx - W * 0.008 * s, baseY - trunkH, W * 0.016 * s, trunkH);
    // 树冠（几团圆形）
    ctx.fillStyle = pal.treeTop;
    var cr = W * 0.035 * s;
    ctx.beginPath();
    ctx.arc(cx, topY, cr, 0, Math.PI * 2);
    ctx.arc(cx - cr * 0.7, topY + cr * 0.6, cr * 0.7, 0, Math.PI * 2);
    ctx.arc(cx + cr * 0.7, topY + cr * 0.6, cr * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawLamp(cx, baseY, s, seed, pal) {
    var h = W * 0.13 * s;
    var topY = baseY - h;
    ctx.strokeStyle = '#6b5f57';
    ctx.lineWidth = W * 0.006 * s;
    ctx.beginPath();
    ctx.moveTo(cx, baseY);
    ctx.lineTo(cx, topY);
    ctx.stroke();
    // 灯头
    ctx.fillStyle = pal.lampGlow;
    ctx.beginPath();
    ctx.arc(cx, topY, W * 0.014 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawStickmanBack(cx, feetY, sizeScale, run) {
    var s = (Math.min(W * 0.1, 30) / 16) * sizeScale;
    var headR = 13 * s;
    // 跑步时轻微上下弹跳
    var bounce = run ? Math.abs(Math.sin(player.phase * 6)) * 4 * s : 0;
    var fy = feetY - bounce;
    var bodyTop = fy - 60 * s;
    var hipY = fy - 28 * s;
    var headCY = bodyTop - headR - 1 * s;

    var swing = run ? Math.sin(player.phase * 6) * 9 * s : 0;
    var swing2 = run ? Math.sin(player.phase * 6 + Math.PI) * 9 * s : 0;

    // 脚下阴影
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.beginPath();
    ctx.ellipse(cx, feetY + 3 * s, 16 * s, 4 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 腿（深色裤子）
    ctx.strokeStyle = '#4a4f57';
    ctx.lineWidth = 4.6 * s;
    ctx.beginPath();
    ctx.moveTo(cx, hipY);
    ctx.lineTo(cx - 9 * s + swing * 0.3, fy);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, hipY);
    ctx.lineTo(cx + 9 * s + swing2 * 0.3, fy);
    ctx.stroke();

    // 鞋子
    ctx.fillStyle = '#2b2b2b';
    ctx.beginPath();
    ctx.ellipse(cx - 9 * s + swing * 0.3 - 1 * s, fy + 1 * s, 5 * s, 3 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + 9 * s + swing2 * 0.3 + 1 * s, fy + 1 * s, 5 * s, 3 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // 躯干（上衣）
    ctx.strokeStyle = '#C0605A';
    ctx.lineWidth = 9 * s;
    ctx.beginPath();
    ctx.moveTo(cx, bodyTop);
    ctx.lineTo(cx, hipY);
    ctx.stroke();
    // 上衣下摆
    ctx.strokeStyle = '#C0605A';
    ctx.lineWidth = 9 * s;
    ctx.beginPath();
    ctx.moveTo(cx, bodyTop + 2 * s);
    ctx.lineTo(cx, hipY + 1 * s);
    ctx.stroke();

    // 手臂（肤色，背影向外摆）
    ctx.strokeStyle = '#2b2b2b';
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.moveTo(cx, bodyTop + 9 * s);
    ctx.lineTo(cx - 15 * s, bodyTop + 22 * s + swing);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, bodyTop + 9 * s);
    ctx.lineTo(cx + 15 * s, bodyTop + 22 * s + swing2);
    ctx.stroke();

    // 头
    ctx.beginPath();
    ctx.arc(cx, headCY, headR, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#2b2b2b';
    ctx.lineWidth = 4 * s;
    ctx.stroke();
    // 头发高光
    ctx.fillStyle = '#F0EBDD';
    ctx.beginPath();
    ctx.arc(cx - headR * 0.32, headCY - headR * 0.35, headR * 0.22, 0, Math.PI * 2);
    ctx.fill();

    // 呆毛
    ctx.strokeStyle = '#2b2b2b';
    ctx.beginPath();
    ctx.moveTo(cx, headCY - headR);
    ctx.quadraticCurveTo(cx + 4 * s, headCY - headR - 8 * s, cx - 3 * s, headCY - headR - 5 * s);
    ctx.stroke();

    // 碰撞冒汗
    if (performance.now() < player.hitFlash) {
      ctx.fillStyle = '#7FB6E0';
      ctx.beginPath();
      ctx.arc(cx - headR - 3 * s, headCY, 2.6 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBox(cx, cyBottom, halfW, h, depth, pal, face, emoji) {
    var topY = cyBottom - h;
    var d = depth;
    var dh = depth * 0.5;

    ctx.fillStyle = pal.boxSide;
    ctx.beginPath();
    ctx.moveTo(cx + halfW, topY);
    ctx.lineTo(cx + halfW + d, topY - dh);
    ctx.lineTo(cx + halfW + d, cyBottom - dh);
    ctx.lineTo(cx + halfW, cyBottom);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = pal.boxTop;
    ctx.beginPath();
    ctx.moveTo(cx - halfW, topY);
    ctx.lineTo(cx - halfW + d, topY - dh);
    ctx.lineTo(cx + halfW + d, topY - dh);
    ctx.lineTo(cx + halfW, topY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = face;
    ctx.fillRect(cx - halfW, topY, halfW * 2, h);
    ctx.strokeStyle = 'rgba(90,70,50,0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - halfW, topY, halfW * 2, h);

    ctx.save();
    ctx.font = Math.round(halfW * 1.15) + 'px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, cx, topY + h / 2);
    ctx.restore();
  }

  function drawObstacles() {
    var i;
    for (i = 0; i < g.obstacles.length; i++) {
      var ob = g.obstacles[i];
      if (ob.z < -1 || ob.z > ZFAR + 6) continue;
      var p = project(ob.lane, ob.z);
      var halfW = W * 0.105 * p.s;
      var h = W * 0.11 * p.s;
      var depth = halfW * 0.55;
      drawBox(p.x, p.y, halfW, h, depth, palette(), ob.color, ob.emoji);
    }
  }

  function drawOrbs() {
    var i;
    for (i = 0; i < g.orbs.length; i++) {
      var orb = g.orbs[i];
      if (orb.z < -1) continue;
      var p = project(orb.lane, orb.z);
      var r = W * 0.035 * p.s * (1 + Math.sin(orb.spin) * 0.1);
      var bobY = p.y - W * 0.05 * p.s - Math.sin(orb.spin) * 3;
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#FFD966';
      ctx.beginPath();
      ctx.arc(p.x, bobY, r * 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      var grad = ctx.createRadialGradient(p.x - r * 0.3, bobY - r * 0.3, r * 0.1, p.x, bobY, r);
      grad.addColorStop(0, '#FFF6D6');
      grad.addColorStop(1, '#FFC94D');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, bobY, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(p.x - r * 0.3, bobY - r * 0.35, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlayer() {
    var now = performance.now();
    var invincible = now < g.invincibleUntil;
    if (!invincible || Math.floor(now / 100) % 2 === 0) {
      drawStickmanBack(player.x, playerY, 1, true);
    }
    if (g.shield) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,210,80,0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(player.x, playerY - 34, Math.min(W * 0.11, 40), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawBubble() {
    if (!g || !g.bubble) return;
    var text = g.bubble.text;
    var size = 14;
    ctx.save();
    ctx.font = size + 'px -apple-system, "PingFang SC", sans-serif';
    var tw = ctx.measureText(text).width;
    var pad = 12;
    var bw = Math.min(tw + pad * 2, W - 60);
    var bh = 38;
    var bx = player.x - bw / 2;
    if (bx < 12) bx = 12;
    if (bx + bw > W - 12) bx = W - 12 - bw;
    var by = playerY - 130;
    roundRect(bx, by, bw, bh, 14);
    ctx.fillStyle = 'rgba(43,43,43,0.88)';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(player.x - 7, by + bh);
    ctx.lineTo(player.x + 7, by + bh);
    ctx.lineTo(player.x, by + bh + 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + bw / 2, by + bh / 2 + 1);
    ctx.restore();
  }

  function drawHint() {
    if (hintTimer <= 0) return;
    var alpha = Math.min(1, hintTimer / 400);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '15px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    var text = '👆 左右滑动，切换路线，躲开障碍！';
    var tw = ctx.measureText(text).width;
    var pad = 16;
    var bw = Math.min(tw + pad * 2, W - 40);
    var by = H * 0.48;
    roundRect(W / 2 - bw / 2, by - 22, bw, 44, 22);
    ctx.fillStyle = 'rgba(43,43,43,0.82)';
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, by + 1);
    ctx.restore();
  }

  var startBubbles = [
    { text: '电话响了……', x: 0.22, y: 0.52 },
    { text: '今晚聚餐来吗？', x: 0.78, y: 0.44 },
    { text: '前面那个是不是熟人？', x: 0.5, y: 0.36 }
  ];

  function drawStartScene() {
    var i;
    var t = performance.now() / 1000;
    ctx.save();
    ctx.font = '13px -apple-system, "PingFang SC", sans-serif';
    for (i = 0; i < startBubbles.length; i++) {
      var b = startBubbles[i];
      var bob = Math.sin(t * 1.2 + i) * 4;
      var tw = ctx.measureText(b.text).width;
      var bw = tw + 22;
      var bh = 32;
      var bx = W * b.x - bw / 2;
      var by = H * b.y + bob;
      roundRect(bx, by, bw, bh, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,130,110,0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#6b5f57';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.text, W * b.x, by + bh / 2 + 1);
    }
    ctx.restore();
    drawStickmanBack(centerX, H * 0.72, 1.4, false);
  }

  function render() {
    ctx.clearRect(0, 0, W, H);

    if (state === 'start') {
      drawBackground();
      drawTrack();
      drawStartScene();
      return;
    }

    drawBackground();
    drawTrack();

    if ((state === 'playing' || state === 'revive' || state === 'over') && g) {
      drawObstacles();
      drawOrbs();
      drawPlayer();
      drawBubble();
    }
    drawHint();
  }

  function loop(ts) {
    if (!lastTime) lastTime = ts;
    var dt = (ts - lastTime) / 1000;
    if (dt > 0.05) dt = 0.05;
    lastTime = ts;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  /* ============ HUD ============ */
  function updateHUD() {
    if (!g) return;
    var html = '';
    var i;
    for (i = 0; i < LIVES_MAX; i++) {
      html += i < g.lives ? '<span>❤</span>' : '<span class="lost">❤</span>';
    }
    elHearts.innerHTML = html;
    elScore.textContent = '得分：' + Math.floor(g.distance);
    elScene.textContent = g.distance < SCENE1_END ? '独居的早晨' : '社恐出门中';
    if (g.shield) {
      elEnergy.textContent = '🛡️ 护盾';
    } else {
      elEnergy.textContent = '✨ ' + g.energy + '/' + ENERGY_PER_SHIELD;
    }
    elDist.textContent = '🏃 ' + Math.floor(g.distance) + ' 米';
  }

  /* ============ 流程 ============ */
  function startGame() {
    newGame();
    state = 'playing';
    screenStart.classList.add('hidden');
    screenRevive.classList.add('hidden');
    screenResult.classList.add('hidden');
    screenRank.classList.add('hidden');
    hud.classList.remove('hidden');
    if (firstPlay) {
      hintTimer = 2600;
      firstPlay = false;
    }
    updateHUD();
    lastTime = 0;
  }

  function endGame() {
    state = 'revive';
    if (g.usedRevive) {
      showResult();
      return;
    }
    reviveDesc.textContent = '你坚持了 ' + Math.floor(g.distance) + ' 米，躲过了 ' + g.dodged + ' 个尴尬瞬间。';
    var mt = getMiniTool();
    if (!mt || typeof mt.share !== 'function') {
      btnShare.textContent = '直接再续一次';
      btnShare.setAttribute('data-no-share', '1');
    } else {
      btnShare.textContent = '分享给朋友，获得一次续命';
      btnShare.removeAttribute('data-no-share');
    }
    screenRevive.classList.remove('hidden');
  }

  function doRevive() {
    g.usedRevive = true;
    g.lives = 1;
    g.invincibleUntil = performance.now() + 2600;
    var i;
    var kept = [];
    for (i = 0; i < g.obstacles.length; i++) {
      if (g.obstacles[i].z > 10) kept.push(g.obstacles[i]);
    }
    g.obstacles = kept;
    g.bubble = null;
    state = 'playing';
    screenRevive.classList.add('hidden');
    hud.classList.remove('hidden');
    updateHUD();
    lastTime = 0;
  }

  function titleFor(dist) {
    if (dist <= 100) return '刚出门就想回家';
    if (dist <= 300) return '社恐生存新手';
    if (dist <= 600) return '灵活躲避大师';
    if (dist <= 1000) return '今日社交幸存者';
    return '成年人生活挑战王';
  }

  function showResult() {
    state = 'over';
    screenRevive.classList.add('hidden');
    hud.classList.add('hidden');
    screenResult.classList.remove('hidden');
    rDist.textContent = Math.floor(g.distance) + ' 米';
    rDodge.textContent = g.dodged + ' 个';
    rTitle.textContent = titleFor(Math.floor(g.distance));
    saveStatus.textContent = '';

    var d = Math.floor(g.distance);
    if (best === null || d > best) {
      best = d;
      writeBest(best);
    }

    if (!g.rankSubmitted && rankSupported()) {
      g.rankSubmitted = true;
      submitScore(d, function (res) {
        if (res && typeof res.score === 'number') {
          rankAvail = true;
          if (res.score > best) { best = res.score; writeBest(best); }
        }
      });
    }
    if (rankSupported()) {
      btnRank.classList.remove('hidden');
    } else {
      btnRank.classList.add('hidden');
    }
  }

  /* ============ 排行榜页 ============ */
  var rankPeriod = 'all';

  function openRank() {
    screenResult.classList.add('hidden');
    screenRank.classList.remove('hidden');
    rankMine.textContent = '加载中…';
    rankList.innerHTML = '';
    setRankTab('all');
    loadRank();
  }

  function setRankTab(period) {
    rankPeriod = period;
    var btns = rankTabs.getElementsByTagName('button');
    var i;
    for (i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-period') === period;
      btns[i].className = on ? 'rank-tab active' : 'rank-tab';
    }
  }

  function loadRank() {
    rankMine.textContent = '加载中…';
    rankList.innerHTML = '<div class="rank-empty">加载中…</div>';
    getMyRank(rankPeriod, function (mine) {
      if (mine && mine.status === 'EXACT') {
        rankMine.textContent = '我的名次：第 ' + mine.rank + ' 名（' + Math.floor(mine.score) + ' 米）';
      } else if (mine && mine.status === 'OVER_LIMIT') {
        rankMine.textContent = '我的名次：500+ 名';
      } else if (mine) {
        rankMine.textContent = '我的名次：暂无成绩';
      } else {
        rankMine.textContent = '排行榜暂不可用';
      }
    });
    getRankList(rankPeriod, function (res) {
      if (!res || !res.data || !res.data.length) {
        rankList.innerHTML = '<div class="rank-empty">' + (res && res.data ? '暂时还没有人上榜' : '排行榜暂不可用（可能未开通）') + '</div>';
        return;
      }
      var html = '';
      var i;
      for (i = 0; i < res.data.length; i++) {
        var row = res.data[i];
        var name = row.nickname || '匿名薯友';
        var medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1);
        html += '<div class="rank-row"><span class="rank-no">' + medal + '</span><span class="rank-name">' + name + '</span><span class="rank-score">' + Math.floor(row.score) + ' 米</span></div>';
      }
      rankList.innerHTML = html;
    });
  }

  /* ============ 成绩卡图片 ============ */
  function buildCard() {
    var cw = 720, ch = 1000;
    var c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    var cx = c.getContext('2d');

    var grd = cx.createLinearGradient(0, 0, 0, ch);
    grd.addColorStop(0, '#FCEFCF');
    grd.addColorStop(0.5, '#FDF6E6');
    grd.addColorStop(1, '#F3DDB8');
    cx.fillStyle = grd;
    cx.fillRect(0, 0, cw, ch);

    cx.fillStyle = '#2b2b2b';
    cx.textAlign = 'center';
    cx.font = 'bold 44px -apple-system, "PingFang SC", sans-serif';
    cx.fillText('社恐火柴人生存报告', cw / 2, 130);
    cx.font = '22px -apple-system, "PingFang SC", sans-serif';
    cx.fillStyle = '#6b5f57';
    cx.fillText('今天也有在努力生活', cw / 2, 178);

    cx.save();
    cx.translate(cw / 2, 470);
    var s = 3.2;
    var headR = 13 * s;
    var feetY = 0;
    var bodyTop = -60 * s;
    var hipY = -28 * s;
    var headCY = bodyTop - headR - 1 * s;
    cx.lineCap = 'round';
    cx.lineJoin = 'round';
    // 影子
    cx.fillStyle = 'rgba(0,0,0,0.12)';
    cx.beginPath(); cx.ellipse(0, feetY + 3 * s, 16 * s, 4 * s, 0, 0, Math.PI * 2); cx.fill();
    // 腿（裤子）
    cx.strokeStyle = '#4a4f57';
    cx.lineWidth = 4.6 * s;
    cx.beginPath(); cx.moveTo(0, hipY); cx.lineTo(-9 * s, feetY); cx.stroke();
    cx.beginPath(); cx.moveTo(0, hipY); cx.lineTo(9 * s, feetY); cx.stroke();
    // 鞋
    cx.fillStyle = '#2b2b2b';
    cx.beginPath(); cx.ellipse(-10 * s, feetY + 1 * s, 5 * s, 3 * s, 0, 0, Math.PI * 2); cx.fill();
    cx.beginPath(); cx.ellipse(10 * s, feetY + 1 * s, 5 * s, 3 * s, 0, 0, Math.PI * 2); cx.fill();
    // 上衣
    cx.strokeStyle = '#C0605A';
    cx.lineWidth = 9 * s;
    cx.beginPath(); cx.moveTo(0, bodyTop); cx.lineTo(0, hipY + 1 * s); cx.stroke();
    // 手臂
    cx.strokeStyle = '#2b2b2b';
    cx.lineWidth = 4 * s;
    cx.beginPath(); cx.moveTo(0, bodyTop + 9 * s); cx.lineTo(-15 * s, bodyTop + 22 * s); cx.stroke();
    cx.beginPath(); cx.moveTo(0, bodyTop + 9 * s); cx.lineTo(15 * s, bodyTop + 22 * s); cx.stroke();
    // 头
    cx.beginPath(); cx.arc(0, headCY, headR, 0, Math.PI * 2);
    cx.fillStyle = '#fff'; cx.fill();
    cx.strokeStyle = '#2b2b2b'; cx.lineWidth = 4 * s; cx.stroke();
    cx.fillStyle = '#F0EBDD';
    cx.beginPath(); cx.arc(-headR * 0.32, headCY - headR * 0.35, headR * 0.22, 0, Math.PI * 2); cx.fill();
    cx.strokeStyle = '#2b2b2b';
    cx.beginPath(); cx.moveTo(0, headCY - headR); cx.quadraticCurveTo(4 * s, headCY - headR - 8 * s, -3 * s, headCY - headR - 5 * s); cx.stroke();
    cx.restore();

    cx.textAlign = 'left';
    cx.fillStyle = '#3a3230';
    cx.font = 'bold 30px -apple-system, "PingFang SC", sans-serif';
    cx.fillText('🏃 本次坚持', 110, 650);
    cx.textAlign = 'right';
    cx.fillText(Math.floor(g.distance) + ' 米', cw - 110, 650);
    cx.textAlign = 'left';
    cx.fillText('🚧 躲过障碍', 110, 720);
    cx.textAlign = 'right';
    cx.fillText(g.dodged + ' 个', cw - 110, 720);

    cx.textAlign = 'center';
    var badge = titleFor(Math.floor(g.distance));
    cx.font = 'bold 28px -apple-system, "PingFang SC", sans-serif';
    var bw = cx.measureText(badge).width + 60;
    var bx = cw / 2 - bw / 2;
    cx.fillStyle = '#F2C4C4';
    var by = 790, bhh = 62, rr = 31;
    cx.beginPath();
    cx.moveTo(bx + rr, by);
    cx.lineTo(bx + bw - rr, by);
    cx.arcTo(bx + bw, by, bx + bw, by + rr, rr);
    cx.lineTo(bx + bw, by + bhh - rr);
    cx.arcTo(bx + bw, by + bhh, bx + bw - rr, by + bhh, rr);
    cx.lineTo(bx + rr, by + bhh);
    cx.arcTo(bx, by + bhh, bx, by + bhh - rr, rr);
    cx.lineTo(bx, by + rr);
    cx.arcTo(bx, by, bx + rr, by, rr);
    cx.closePath();
    cx.fill();
    cx.fillStyle = '#7a3b3b';
    cx.fillText(badge, cw / 2, by + 42);

    cx.fillStyle = '#8a7d74';
    cx.font = '22px -apple-system, "PingFang SC", sans-serif';
    cx.fillText('小红书：狐狸糊涂', cw / 2, 930);

    return c;
  }

  /* ============ 按钮绑定 ============ */
  btnStart.addEventListener('click', function () { startGame(); }, false);

  btnShare.addEventListener('click', function () {
    if (btnShare.getAttribute('data-no-share') === '1') {
      reviveDesc.textContent = '当前版本暂不支持分享，直接为你续一次命。';
      doRevive();
      return;
    }
    btnShare.disabled = true;
    var oldText = btnShare.textContent;
    btnShare.textContent = '正在唤起分享…';
    callShare(function (result) {
      btnShare.disabled = false;
      if (result === 'ok') {
        btnShare.textContent = oldText;
        doRevive();
      } else if (result === 'unsupported') {
        btnShare.textContent = '直接再续一次';
        btnShare.setAttribute('data-no-share', '1');
      } else {
        btnShare.textContent = oldText;
        reviveDesc.textContent = '分享没有完成，可以再试一次，或者这次先结束。';
      }
    });
  }, false);

  btnEnd.addEventListener('click', function () { showResult(); }, false);
  btnAgain.addEventListener('click', function () { startGame(); }, false);

  btnRank.addEventListener('click', function () { openRank(); }, false);
  btnRankBack.addEventListener('click', function () {
    screenRank.classList.add('hidden');
    screenResult.classList.remove('hidden');
  }, false);

  rankTabs.addEventListener('click', function (e) {
    var t = e.target;
    while (t && t !== rankTabs) {
      if (t.getAttribute && t.getAttribute('data-period')) {
        setRankTab(t.getAttribute('data-period'));
        loadRank();
        return;
      }
      t = t.parentNode;
    }
  }, false);

  btnSave.addEventListener('click', function () {
    saveStatus.textContent = '正在生成成绩卡…';
    try {
      var card = buildCard();
      var dataUrl = card.toDataURL('image/png');
      saveImage(dataUrl, function (ok) {
        if (ok) {
          saveStatus.textContent = '已保存到相册 ✅';
        } else {
          saveStatus.textContent = '当前环境无法保存，可长按截图保存';
        }
      });
    } catch (e) {
      saveStatus.textContent = '生成失败，可长按截图保存';
    }
  }, false);

  /* ============ 启动 ============ */
  window.addEventListener('resize', resize, false);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 120); }, false);

  resize();
  player.x = centerX;
  player.targetX = centerX;

  readBest(function (v) {
    if (v !== null && v > 0) {
      best = v;
      bestValue.textContent = v;
      bestLine.hidden = false;
    }
  });

  requestAnimationFrame(loop);
})();
