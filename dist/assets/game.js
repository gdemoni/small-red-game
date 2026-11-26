/* 社恐火柴人的一天
 * 小红书小工具 · 离线 H5 · Canvas 2D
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

  /* ============ 常量 / 配置 ============ */
  var OBSTACLE_SCENE1 = [
    { emoji: '⏰', taunt: '再睡五分钟……' },
    { emoji: '📦', taunt: '快递拿了，但还没拆。' },
    { emoji: '👕', taunt: '明天一定洗！' },
    { emoji: '📱', taunt: '我的电量和手机一样低。' }
  ];
  var OBSTACLE_SCENE2 = [
    { emoji: '🚶', taunt: '他看到我了吗？！' },
    { emoji: '📞', taunt: '能不能先发消息……' },
    { emoji: '🧍', taunt: '微笑，点头，假装看手机。' },
    { emoji: '🎉', taunt: '不去的话怎么拒绝？' }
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
  var btnStart = document.getElementById('btn-start');
  var btnShare = document.getElementById('btn-share');
  var btnEnd = document.getElementById('btn-end');
  var btnAgain = document.getElementById('btn-again');
  var btnSave = document.getElementById('btn-save');
  var reviveDesc = document.getElementById('revive-desc');
  var rDist = document.getElementById('r-dist');
  var rDodge = document.getElementById('r-dodge');
  var rTitle = document.getElementById('r-title');
  var saveStatus = document.getElementById('save-status');
  var bestLine = document.getElementById('best-line');
  var bestValue = document.getElementById('best-value');

  /* ============ 布局 ============ */
  var W = 360, H = 640, DPR = 1;
  var laneX = [0, 0, 0];
  var playerFeetY = 0;

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    laneX = [W * 0.22, W * 0.5, W * 0.78];
    playerFeetY = H * 0.74;
    if (state === 'start' || state === 'over') {
      player.x = laneX[1];
    }
  }

  /* ============ 游戏状态 ============ */
  var state = 'start'; // start | playing | revive | over
  var lastTime = 0;
  var sceneScroll = 0;
  var hintTimer = 0;
  var firstPlay = true;

  var player = {
    lane: 1,
    x: 0,
    targetX: 0,
    phase: 0,
    hitFlash: 0
  };

  var g = null; // 当前局
  var best = null; // 历史最远（米）

  function newGame() {
    g = {
      lives: LIVES_MAX,
      distance: 0,
      dodged: 0,
      energy: 0,
      shield: false,
      invincibleUntil: 0,
      speed: 170,
      spawnTimer: 900,
      energyTimer: 1600,
      obstacles: [],
      orbs: [],
      bubble: null, // { text, until }
      usedRevive: false
    };
    player.lane = 1;
    player.x = laneX[1];
    player.targetX = laneX[1];
    player.hitFlash = 0;
  }

  /* ============ 输入 ============ */
  var pointerStartX = 0;
  var pointerStartY = 0;
  var pointerActive = false;

  function moveLane(dir) {
    if (state !== 'playing') return;
    var nl = player.lane + dir;
    if (nl < 0) nl = 0;
    if (nl > 2) nl = 2;
    if (nl !== player.lane) {
      player.lane = nl;
      player.targetX = laneX[nl];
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
  function spawnObstacle() {
    var sceneData = g.distance < SCENE1_END ? OBSTACLE_SCENE1 : OBSTACLE_SCENE2;
    var def = sceneData[Math.floor(Math.random() * sceneData.length)];
    // 避免与刚生成的障碍同车道过近
    var lane = Math.floor(Math.random() * 3);
    var blocked = {};
    var i;
    for (i = 0; i < g.obstacles.length; i++) {
      var ob = g.obstacles[i];
      if (ob.y < 160) blocked[ob.lane] = true;
    }
    var tries = 0;
    while (blocked[lane] && tries < 8) {
      lane = Math.floor(Math.random() * 3);
      tries++;
    }
    g.obstacles.push({
      lane: lane,
      y: -70,
      emoji: def.emoji,
      taunt: def.taunt,
      resolved: false
    });
    // 偶尔再来一个（保证至少留一条空道）
    if (Math.random() < 0.28) {
      var free = [];
      for (i = 0; i < 3; i++) {
        if (i !== lane && !blocked[i]) free.push(i);
      }
      if (free.length > 0) {
        var d2 = sceneData[Math.floor(Math.random() * sceneData.length)];
        g.obstacles.push({
          lane: free[Math.floor(Math.random() * free.length)],
          y: -130,
          emoji: d2.emoji,
          taunt: d2.taunt,
          resolved: false
        });
      }
    }
  }

  function spawnOrb() {
    if (g.orbs.length > 2) return;
    g.orbs.push({
      lane: Math.floor(Math.random() * 3),
      y: -50,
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
    if (g.lives <= 0) {
      endGame();
    }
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
    if (state !== 'playing') {
      // 开始/结束页仍让场景轻微流动，画面不呆板
      sceneScroll += dt * 30;
      return;
    }

    var now = performance.now();

    // 速度随距离提升
    g.speed = 170 + g.distance * 0.35;
    if (g.speed > 420) g.speed = 420;

    g.distance += dt * g.speed * 0.045;
    sceneScroll += dt * g.speed;

    // 玩家横向插值
    player.x += (player.targetX - player.x) * Math.min(1, dt * 14);
    player.phase += dt * (g.speed / 60);

    // 生成
    g.spawnTimer -= dt * 1000;
    if (g.spawnTimer <= 0) {
      spawnObstacle();
      var base = 1050 - g.distance * 0.5;
      if (base < 560) base = 560;
      g.spawnTimer = base + Math.random() * 240;
    }
    g.energyTimer -= dt * 1000;
    if (g.energyTimer <= 0) {
      spawnOrb();
      g.energyTimer = 2000 + Math.random() * 1400;
    }

    var px = player.x;
    var playerCenterY = playerFeetY - 42;

    // 障碍物
    var i;
    for (i = g.obstacles.length - 1; i >= 0; i--) {
      var ob = g.obstacles[i];
      ob.y += g.speed * dt;
      if (!ob.resolved) {
        var sameLane = Math.abs(laneX[ob.lane] - px) < W * 0.13;
        if (sameLane && Math.abs(ob.y - playerCenterY) < 46 && now >= g.invincibleUntil) {
          triggerHit(ob);
        } else if (ob.y > playerCenterY + 60) {
          ob.resolved = true;
          g.dodged += 1;
        }
      }
      if (ob.y > H + 80) {
        g.obstacles.splice(i, 1);
      }
    }

    // 能量球
    for (i = g.orbs.length - 1; i >= 0; i--) {
      var orb = g.orbs[i];
      orb.y += g.speed * dt;
      orb.spin += dt * 4;
      if (!orb.collected) {
        var sameLane2 = Math.abs(laneX[orb.lane] - px) < W * 0.14;
        if (sameLane2 && Math.abs(orb.y - playerCenterY) < 44) {
          collectOrb(orb);
        }
      }
      if (orb.y > H + 60) {
        g.orbs.splice(i, 1);
      }
    }

    if (g.bubble && now > g.bubble.until) g.bubble = null;
    if (hintTimer > 0) hintTimer -= dt * 1000;

    updateHUD();
  }

  /* ============ 渲染 ============ */
  function scenePalette() {
    if (g && g.distance >= SCENE1_END) {
      return { sky1: '#DCE7EF', sky2: '#EAF1F5', ground: '#CBD8E1', lane: 'rgba(90,110,125,0.28)', accent: '#9FB6C6', dark: '#5C6B77' };
    }
    return { sky1: '#FCEFCF', sky2: '#FDF6E6', ground: '#F3DDB8', lane: 'rgba(150,120,80,0.28)', accent: '#EBC59B', dark: '#A9835A' };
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
    var pal = scenePalette();
    var grd = ctx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, pal.sky1);
    grd.addColorStop(0.55, pal.sky2);
    grd.addColorStop(0.56, pal.ground);
    grd.addColorStop(1, pal.ground);
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);

    // 远景装饰
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = pal.accent;
    var drift = (sceneScroll * 0.15) % (W + 120);
    var k;
    for (k = 0; k < 4; k++) {
      var bx = ((k * 150 - drift) % (W + 200) + W + 200) % (W + 200) - 100;
      var bh = 70 + (k % 2) * 50;
      roundRect(bx, H * 0.5 - bh, 90, bh, 12);
      ctx.fill();
    }
    ctx.restore();

    // 车道分割虚线，向下滚动表现前进
    ctx.save();
    ctx.strokeStyle = pal.lane;
    ctx.lineWidth = 3;
    ctx.setLineDash([16, 22]);
    var off = (sceneScroll * 0.9) % 38;
    ctx.lineDashOffset = off;
    var laneDiv = [W / 3, (W * 2) / 3];
    var d;
    for (d = 0; d < laneDiv.length; d++) {
      ctx.beginPath();
      ctx.moveTo(laneDiv[d], H * 0.52);
      ctx.lineTo(laneDiv[d], H);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawStickman(cx, feetY, t, hit) {
    var s = Math.min(W * 0.11, 34) / 16;
    var headR = 12 * s;
    var bodyTop = feetY - 62 * s;
    var hipY = feetY - 30 * s;
    var headCY = bodyTop - headR - 2 * s;

    ctx.save();
    ctx.strokeStyle = '#2b2b2b';
    ctx.lineWidth = 4 * s;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 腿摆动
    var swing = Math.sin(player.phase * 6) * 10 * s;
    var swing2 = Math.sin(player.phase * 6 + Math.PI) * 10 * s;

    // 躯干
    ctx.beginPath();
    ctx.moveTo(cx, bodyTop);
    ctx.lineTo(cx, hipY);
    ctx.stroke();

    // 腿
    ctx.beginPath();
    ctx.moveTo(cx, hipY);
    ctx.lineTo(cx - 10 * s + swing * 0.3, feetY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, hipY);
    ctx.lineTo(cx + 10 * s + swing2 * 0.3, feetY);
    ctx.stroke();

    // 手臂
    ctx.beginPath();
    ctx.moveTo(cx, bodyTop + 10 * s);
    ctx.lineTo(cx - 14 * s, bodyTop + 24 * s + swing);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, bodyTop + 10 * s);
    ctx.lineTo(cx + 14 * s, bodyTop + 24 * s + swing2);
    ctx.stroke();

    // 头
    ctx.beginPath();
    ctx.arc(cx, headCY, headR, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.stroke();

    // 表情
    ctx.fillStyle = '#2b2b2b';
    var eyeY = headCY - 2 * s;
    var eyeDX = 4.5 * s;
    ctx.beginPath();
    ctx.arc(cx - eyeDX, eyeY, 1.8 * s, 0, Math.PI * 2);
    ctx.arc(cx + eyeDX, eyeY, 1.8 * s, 0, Math.PI * 2);
    ctx.fill();
    // 嘴
    ctx.beginPath();
    if (hit) {
      ctx.arc(cx, headCY + 6 * s, 3 * s, 0, Math.PI * 2);
    } else {
      ctx.arc(cx, headCY + 2 * s, 4 * s, 0.15 * Math.PI, 0.85 * Math.PI);
    }
    ctx.stroke();

    // 碰撞时冒汗
    if (hit) {
      ctx.fillStyle = '#7FB6E0';
      ctx.beginPath();
      ctx.arc(cx + headR + 3 * s, headCY - headR * 0.4, 2.6 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawObstacles() {
    var size = Math.min(W * 0.17, 58);
    var i;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (i = 0; i < g_obstacles().length; i++) {
      var ob = g_obstacles()[i];
      var cx = laneX[ob.lane];
      roundRect(cx - size / 2, ob.y - size / 2, size, size, size * 0.28);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,100,80,0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = Math.round(size * 0.6) + 'px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(ob.emoji, cx, ob.y + 2);
    }
    ctx.restore();
  }

  function g_obstacles() {
    return g ? g.obstacles : [];
  }

  function drawOrbs() {
    if (!g) return;
    var i;
    var r = Math.min(W * 0.045, 15);
    ctx.save();
    for (i = 0; i < g.orbs.length; i++) {
      var orb = g.orbs[i];
      var cx = laneX[orb.lane];
      var pulse = 1 + Math.sin(orb.spin) * 0.12;
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#FFD966';
      ctx.beginPath();
      ctx.arc(cx, orb.y, r * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#FFF6D6';
      ctx.beginPath();
      ctx.arc(cx - r * 0.3, orb.y - r * 0.3, r * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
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
    var by = playerFeetY - 118;
    roundRect(bx, by, bw, bh, 14);
    ctx.fillStyle = 'rgba(43,43,43,0.88)';
    ctx.fill();
    // 小三角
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

  function drawShieldRing() {
    if (!g || !g.shield) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,210,80,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(player.x, playerFeetY - 40, Math.min(W * 0.1, 34), 0, Math.PI * 2);
    ctx.stroke();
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
    var by = H * 0.5;
    roundRect(W / 2 - bw / 2, by - 22, bw, 44, 22);
    ctx.fillStyle = 'rgba(43,43,43,0.82)';
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, by + 1);
    ctx.restore();
  }

  var startBubbles = [
    { text: '电话响了……', x: 0.24, y: 0.6 },
    { text: '今晚聚餐来吗？', x: 0.76, y: 0.53 },
    { text: '前面那个是不是熟人？', x: 0.5, y: 0.44 }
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
    // 站立的火柴人
    drawStickman(player.x || laneX[1], playerFeetY + 40, 0, false);
  }

  function render() {
    ctx.clearRect(0, 0, W, H);

    if (state === 'start') {
      var pal = { sky1: '#FCEFCF' };
      drawBackground();
      drawStartScene();
      return;
    }

    drawBackground();

    if (state === 'playing' || state === 'revive' || state === 'over') {
      if (g) {
        drawObstacles();
        drawOrbs();
        drawShieldRing();
        var now = performance.now();
        var invincible = now < g.invincibleUntil;
        // 无敌期间闪烁
        if (!invincible || Math.floor(now / 100) % 2 === 0) {
          drawStickman(player.x, playerFeetY, 0, now < player.hitFlash);
        }
        drawBubble();
      }
      drawHint();
    }
  }

  function loop(ts) {
    if (!lastTime) lastTime = ts;
    var dt = (ts - lastTime) / 1000;
    if (dt > 0.05) dt = 0.05; // 防止切后台回来大跳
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
    // 若已用过续命或无法续命，直接结算
    if (g.usedRevive) {
      showResult();
      return;
    }
    reviveDesc.textContent = '你坚持了 ' + Math.floor(g.distance) + ' 米，躲过了 ' + g.dodged + ' 个尴尬瞬间。';
    // 检测分享能力，若无则直接用无门槛续命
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
    // 清理玩家附近障碍，给一个干净的重开
    var i;
    var kept = [];
    for (i = 0; i < g.obstacles.length; i++) {
      if (g.obstacles[i].y < playerFeetY - 200) kept.push(g.obstacles[i]);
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
    // 更新历史最远
    var d = Math.floor(g.distance);
    if (best === null || d > best) {
      best = d;
      writeBest(best);
    }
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

    // 火柴人
    cx.save();
    cx.translate(cw / 2, 470);
    var s = 3.2;
    var headR = 12 * s;
    var feetY = 0;
    var bodyTop = -62 * s;
    var hipY = -30 * s;
    var headCY = bodyTop - headR - 2 * s;
    cx.strokeStyle = '#2b2b2b';
    cx.lineWidth = 4 * s;
    cx.lineCap = 'round';
    cx.beginPath(); cx.moveTo(0, bodyTop); cx.lineTo(0, hipY); cx.stroke();
    cx.beginPath(); cx.moveTo(0, hipY); cx.lineTo(-12 * s, feetY); cx.stroke();
    cx.beginPath(); cx.moveTo(0, hipY); cx.lineTo(12 * s, feetY); cx.stroke();
    cx.beginPath(); cx.moveTo(0, bodyTop + 10 * s); cx.lineTo(-16 * s, bodyTop + 30 * s); cx.stroke();
    cx.beginPath(); cx.moveTo(0, bodyTop + 10 * s); cx.lineTo(16 * s, bodyTop + 30 * s); cx.stroke();
    cx.beginPath(); cx.arc(0, headCY, headR, 0, Math.PI * 2);
    cx.fillStyle = '#fff'; cx.fill(); cx.stroke();
    cx.fillStyle = '#2b2b2b';
    cx.beginPath(); cx.arc(-5 * s, headCY - 2 * s, 2 * s, 0, Math.PI * 2); cx.arc(5 * s, headCY - 2 * s, 2 * s, 0, Math.PI * 2); cx.fill();
    cx.beginPath(); cx.arc(0, headCY + 3 * s, 4 * s, 0.15 * Math.PI, 0.85 * Math.PI); cx.stroke();
    cx.restore();

    // 数据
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

    // 称号徽章
    cx.textAlign = 'center';
    var badge = titleFor(Math.floor(g.distance));
    cx.font = 'bold 28px -apple-system, "PingFang SC", sans-serif';
    var bw = cx.measureText(badge).width + 60;
    var bx = cw / 2 - bw / 2;
    cx.fillStyle = '#F2C4C4';
    // 手动圆角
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
      // 平台不支持分享：如实说明，直接续命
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
  window.addEventListener('orientationchange', function () {
    setTimeout(resize, 120);
  }, false);

  resize();
  player.x = laneX[1];
  player.targetX = laneX[1];

  // 读取历史最远并显示
  readBest(function (v) {
    if (v !== null && v > 0) {
      best = v;
      bestValue.textContent = v;
      bestLine.hidden = false;
    }
  });

  requestAnimationFrame(loop);
})();
