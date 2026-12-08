/* 街头足球 · Street Soccer — original 5v5 browser soccer game.
   No external assets, no network. Canvas + plain JS. */
(function () {
  'use strict';

  var W = 960, H = 600;
  var MATCH_LEN = 120;          // 2-minute match
  var GOAL_HALF = 80;           // half-width of the goal mouth
  var GOAL_DEPTH = 26;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  var elBlue = document.getElementById('score-blue');
  var elRed = document.getElementById('score-red');
  var elClock = document.getElementById('clock');
  var elPhase = document.getElementById('phase');
  var banner = document.getElementById('banner');
  var overlay = document.getElementById('overlay');
  var ovTitle = document.getElementById('overlay-title');
  var ovSub = document.getElementById('overlay-sub');
  var ovBody = document.getElementById('overlay-body');
  var ovBtn = document.getElementById('overlay-btn');
  var btnPause = document.getElementById('btn-pause');
  var btnRestart = document.getElementById('btn-restart');

  // ---------- state ----------
  var state = 'menu';           // menu | playing | goal | paused | fulltime
  var pausedFrom = null;
  var scoreB = 0, scoreR = 0;
  var timeLeft = MATCH_LEN;
  var timeAcc = 0;
  var goalTimer = 0;
  var lastKickoff = 'blue';
  var bannerTimer = 0;
  var keys = {};
  var clickTarget = null;       // {x, y} mouse move target for controlled player
  var controlled = null;

  // ---------- entities ----------
  function makePlayer(team, role, hx, hy) {
    return {
      team: team, role: role, homeX: hx, homeY: hy,
      x: hx, y: hy, vx: 0, vy: 0,
      r: 15, speed: role === 'GK' ? 185 : 205,
      kickCd: 0, isGK: role === 'GK'
    };
  }

  var players = [];
  var ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, r: 9 };

  function formation(team) {
    // home positions, blue attacks right, red attacks left
    var dir = team === 'blue' ? 1 : -1;
    var gx = team === 'blue' ? 52 : W - 52;
    var list = [
      makePlayer(team, 'GK', gx, H / 2),
      makePlayer(team, 'DF', W / 2 - dir * 300, H / 2 - 130),
      makePlayer(team, 'DF', W / 2 - dir * 300, H / 2 + 130),
      makePlayer(team, 'MF', W / 2 - dir * 130, H / 2),
      makePlayer(team, 'FW', W / 2 - dir * 40, H / 2 + (team === 'blue' ? -40 : 40))
    ];
    return list;
  }

  function resetPositions(kickoffTeam) {
    players = formation('blue').concat(formation('red'));
    ball.x = W / 2; ball.y = H / 2; ball.vx = 0; ball.vy = 0;
    var fw = players.filter(function (p) { return p.role === 'FW' && p.team === kickoffTeam; })[0];
    if (fw) { fw.x = W / 2 - (kickoffTeam === 'blue' ? 26 : -26); fw.y = H / 2; }
    clickTarget = null;
    pickControlled();
  }

  function pickControlled() {
    var best = null, bd = 1e9;
    players.forEach(function (p) {
      if (p.team !== 'blue' || p.isGK) return;
      var d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bd) { bd = d; best = p; }
    });
    controlled = best;
  }

  // ---------- helpers ----------
  function dist(x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function fmtTime(s) {
    s = Math.max(0, Math.ceil(s));
    var m = Math.floor(s / 60), r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  // ---------- UI ----------
  function showBanner(html, ms) {
    banner.innerHTML = html;
    banner.classList.remove('hidden');
    bannerTimer = ms / 1000;
  }
  function hideBanner() { banner.classList.add('hidden'); bannerTimer = 0; }

  function showOverlay(title, sub, bodyHTML, btnText) {
    ovTitle.textContent = title;
    ovSub.textContent = sub;
    ovBody.innerHTML = bodyHTML;
    ovBtn.textContent = btnText;
    overlay.classList.remove('hidden');
  }
  function hideOverlay() { overlay.classList.add('hidden'); }

  function showMenu() {
    state = 'menu';
    showOverlay('街头足球', 'STREET SOCCER · 5 v 5',
      '蓝队 vs 红队 · 2 分钟一场<br>带球冲向对方球门，把球踢进去！',
      '开始比赛');
  }
  function showFullTime() {
    state = 'fulltime';
    var result;
    if (scoreB > scoreR) result = '<div class="winner">🏆 蓝队获胜！</div>';
    else if (scoreR > scoreB) result = '<div class="winner">🔴 红队获胜</div>';
    else result = '<div class="winner">🤝 平局！势均力敌</div>';
    showOverlay('全场比赛结束', 'FULL TIME · 街头足球',
      '<div class="big-score"><span style="color:#60a5fa">' + scoreB + '</span> : <span style="color:#f87171">' + scoreR + '</span></div>' +
      result +
      '<div style="font-size:16px;color:#cbd5e1;margin-top:8px">蓝队 ' + scoreB + ' — ' + scoreR + ' 红队</div>',
      '再来一场');
    elPhase.textContent = '全场结束';
  }

  // ---------- flow ----------
  function startMatch() {
    scoreB = 0; scoreR = 0;
    timeLeft = MATCH_LEN;
    lastKickoff = 'blue';
    resetPositions('blue');
    updateScoreboard();
    hideOverlay(); hideBanner();
    state = 'playing';
    elPhase.textContent = '上半场 · 进行中';
    showBanner('开球！<small>KICK OFF</small>', 1200);
  }

  function restartMatch() { startMatch(); }

  function togglePause() {
    if (state === 'playing') {
      pausedFrom = 'playing';
      state = 'paused';
      btnPause.textContent = '▶ 继续 (P)';
      elPhase.textContent = '已暂停';
      showOverlay('已暂停', 'PAUSED', '比赛暂停中，随时可以继续。', '继续比赛');
    } else if (state === 'paused') {
      state = 'playing';
      btnPause.textContent = '⏸ 暂停 (P)';
      elPhase.textContent = '上半场 · 进行中';
      hideOverlay();
    }
  }

  function onGoal(team) {
    if (team === 'blue') scoreB++; else scoreR++;
    updateScoreboard();
    state = 'goal';
    goalTimer = 1.6;
    lastKickoff = team === 'blue' ? 'red' : 'blue';
    var label = team === 'blue' ? '蓝队进球！' : '红队进球！';
    showBanner('⚽ ' + label + '<small>GOAL! &nbsp;' + scoreB + ' : ' + scoreR + '</small>', 1600);
  }

  function updateScoreboard() {
    elBlue.textContent = scoreB;
    elRed.textContent = scoreR;
    elClock.textContent = fmtTime(timeLeft);
  }

  // ---------- input ----------
  var KEYMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
  window.addEventListener('keydown', function (e) {
    if (e.code === 'Space') { e.preventDefault(); if (state === 'playing') shoot(); return; }
    if (e.code === 'KeyP') { if (state === 'playing' || state === 'paused') togglePause(); return; }
    if (e.code === 'Enter') {
      if (state === 'menu' || state === 'fulltime') startMatch();
      else if (state === 'paused') togglePause();
      return;
    }
    var k = KEYMAP[e.code];
    if (k) { keys[k] = true; clickTarget = null; e.preventDefault(); }
  });
  window.addEventListener('keyup', function (e) {
    var k = KEYMAP[e.code];
    if (k) keys[k] = false;
  });

  canvas.addEventListener('mousedown', function (e) {
    if (state !== 'playing' || !controlled) return;
    var rect = canvas.getBoundingClientRect();
    var x = (e.clientX - rect.left) * (W / rect.width);
    var y = (e.clientY - rect.top) * (H / rect.height);
    var d = dist(controlled.x, controlled.y, ball.x, ball.y);
    if (d < 60) {
      // close to the ball: shoot toward the click point
      shootAt(x, y, 620);
    } else {
      clickTarget = { x: x, y: y };
    }
  });

  ovBtn.addEventListener('click', function () {
    if (state === 'menu' || state === 'fulltime') startMatch();
    else if (state === 'paused') togglePause();
  });
  btnPause.addEventListener('click', function () {
    if (state === 'playing' || state === 'paused') togglePause();
  });
  btnRestart.addEventListener('click', function () { startMatch(); });

  // ---------- shooting ----------
  function shoot() {
    if (!controlled) return;
    var d = dist(controlled.x, controlled.y, ball.x, ball.y);
    if (d > 70) return; // must be near the ball
    // aim at the red goal, with a little spread by the player's offset
    var gy = H / 2 + clamp(ball.y - H / 2, -50, 50) * 0.6;
    shootAt(W - 10, gy, 640);
  }
  function shootAt(tx, ty, power) {
    var dx = tx - ball.x, dy = ty - ball.y;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    ball.vx = dx / len * power;
    ball.vy = dy / len * power;
    // small recoil so the shooter does not stay glued to the ball
    if (controlled) { controlled.vx -= dx / len * 40; controlled.vy -= dy / len * 40; }
  }

  // ---------- AI / movement ----------
  function moveToward(p, tx, ty, speed, dt) {
    var dx = tx - p.x, dy = ty - p.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 4) { p.vx *= 0.8; p.vy *= 0.8; return; }
    p.vx = dx / d * speed;
    p.vy = dy / d * speed;
  }

  function updatePlayer(p, dt) {
    // controlled blue player
    if (p === controlled && state === 'playing') {
      var mx = 0, my = 0;
      if (keys.left) mx -= 1;
      if (keys.right) mx += 1;
      if (keys.up) my -= 1;
      if (keys.down) my += 1;
      if (mx || my) {
        var len = Math.sqrt(mx * mx + my * my);
        p.vx = mx / len * 250;
        p.vy = my / len * 250;
      } else if (clickTarget) {
        moveToward(p, clickTarget.x, clickTarget.y, 240, dt);
        if (dist(p.x, p.y, clickTarget.x, clickTarget.y) < 8) clickTarget = null;
      } else {
        p.vx *= 0.82; p.vy *= 0.82;
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.x = clamp(p.x, 16, W - 16); p.y = clamp(p.y, 16, H - 16);
      return;
    }

    // AI
    var attackX = p.team === 'blue' ? W : 0;      // goal we attack
    var defendX = p.team === 'blue' ? 0 : W;      // goal we defend
    var hasBall = dist(p.x, p.y, ball.x, ball.y) < 90;
    var ballDir = p.team === 'blue' ? 1 : -1;

    if (p.isGK) {
      var gx = defendX === 0 ? 34 : W - 34;
      // The keeper holds the centre of the goal. When a shot comes in he
      // picks a spot and dives at it (locked target) instead of tracking
      // the ball perfectly — so well-placed corner shots can beat him.
      var goalX = defendX === 0 ? 0 : W;
      var distGoal = Math.abs(ball.x - goalX);
      var toward = p.team === 'blue' ? ball.vx < 0 : ball.vx > 0;
      var fast = Math.abs(ball.vx) > 250;
      if (toward && ((fast && distGoal < 210) || distGoal < 90) && p.diveY == null) {
        p.diveY = clamp(ball.y, H / 2 - 70, H / 2 + 70);
      }
      if (p.diveY == null) {
        moveToward(p, gx, H / 2, 140, dt);
      } else {
        moveToward(p, gx, p.diveY, 320, dt);
        if (distGoal > 280 || !toward) p.diveY = null;
      }
    } else if (p.team === 'red') {
      var nearestRed = nearestToBall('red');
      if (p === nearestRed) {
        // chase the ball, then shoot when close
        moveToward(p, ball.x, ball.y, 215, dt);
        if (dist(p.x, p.y, ball.x, ball.y) < 34 && p.kickCd <= 0) {
          var gy2 = H / 2 + clamp(ball.y - H / 2, -55, 55) * 0.5;
          var dx = 10 - ball.x, dy = gy2 - ball.y;
          var l = Math.sqrt(dx * dx + dy * dy) || 1;
          ball.vx = dx / l * 600; ball.vy = dy / l * 600;
          p.kickCd = 0.9;
        }
      } else {
        // hold a shifted formation spot between ball and own goal
        var tx = clamp(p.homeX + (ball.x - W / 2) * 0.35, 40, W - 40);
        var ty = clamp(p.homeY + (ball.y - H / 2) * 0.3, 40, H - 40);
        moveToward(p, tx, ty, 150, dt);
      }
    } else {
      // blue teammates: drift to formation, push up when we have the ball
      var push = ball.x > W / 2 ? 60 : 0;
      var tx2 = clamp(p.homeX + push * ballDir, 40, W - 40);
      var ty2 = clamp(p.homeY + (ball.y - H / 2) * 0.25, 40, H - 40);
      moveToward(p, tx2, ty2, 150, dt);
    }

    p.x += p.vx * dt; p.y += p.vy * dt;
    p.x = clamp(p.x, 16, W - 16); p.y = clamp(p.y, 16, H - 16);
    if (p.kickCd > 0) p.kickCd -= dt;
  }

  function nearestToBall(team) {
    var best = null, bd = 1e9;
    players.forEach(function (p) {
      if (p.team !== team || p.isGK) return;
      var d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bd) { bd = d; best = p; }
    });
    return best;
  }

  // ---------- ball ----------
  function updateBall(dt) {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.vx *= Math.pow(0.35, dt); // friction
    ball.vy *= Math.pow(0.35, dt);
    if (Math.abs(ball.vx) < 4) ball.vx = 0;
    if (Math.abs(ball.vy) < 4) ball.vy = 0;

    // top / bottom walls
    if (ball.y < ball.r + 6) { ball.y = ball.r + 6; ball.vy = Math.abs(ball.vy) * 0.6; }
    if (ball.y > H - ball.r - 6) { ball.y = H - ball.r - 6; ball.vy = -Math.abs(ball.vy) * 0.6; }

    // goal mouths / end walls: crossing the goal line inside the mouth is a goal
    var inMouth = Math.abs(ball.y - H / 2) < GOAL_HALF;
    if (ball.x < ball.r + 6) {
      if (state === 'playing' && inMouth && ball.x < 10) { onGoal('red'); return; }
      ball.x = ball.r + 6; ball.vx = Math.abs(ball.vx) * 0.55;
    }
    if (ball.x > W - ball.r - 6) {
      if (state === 'playing' && inMouth && ball.x > W - 10) { onGoal('blue'); return; }
      ball.x = W - ball.r - 6; ball.vx = -Math.abs(ball.vx) * 0.55;
    }

    // player collisions: soft dribble push + kick when running into it
    players.forEach(function (p) {
      var dx = ball.x - p.x, dy = ball.y - p.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      var min = p.r + ball.r;
      if (d > 0 && d < min) {
        var nx = dx / d, ny = dy / d;
        ball.x = p.x + nx * min; ball.y = p.y + ny * min;
        var push = Math.sqrt(p.vx * p.vx + p.vy * p.vy) * 0.9 + 60;
        ball.vx = nx * push + p.vx * 0.5;
        ball.vy = ny * push + p.vy * 0.5;
      }
    });

    // keep the ball inside the pitch vertically after pushes
    ball.y = clamp(ball.y, ball.r + 6, H - ball.r - 6);
  }

  // ---------- update ----------
  function update(dt) {
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) hideBanner();
    }
    if (state === 'goal') {
      goalTimer -= dt;
      players.forEach(function (p) { p.vx *= 0.9; p.vy *= 0.9; });
      updateBall(dt);
      if (goalTimer <= 0) {
        resetPositions(lastKickoff);
        state = 'playing';
        showBanner('开球！<small>KICK OFF</small>', 1000);
      }
      return;
    }
    if (state !== 'playing') return;

    timeAcc += dt;
    if (timeAcc >= 1) {
      timeLeft -= Math.floor(timeAcc);
      timeAcc -= Math.floor(timeAcc);
      updateScoreboard();
      if (timeLeft <= 0) { timeLeft = 0; updateScoreboard(); showFullTime(); return; }
    }

    pickControlled();
    players.forEach(function (p) { updatePlayer(p, dt); });
    updateBall(dt);
  }

  // ---------- render ----------
  function drawPitch() {
    // striped mowing pattern
    for (var i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#35b354' : '#2da34a';
      ctx.fillRect(i * (W / 12), 0, W / 12, H);
    }
    // border
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, W - 16, H - 16);
    // halfway line + centre circle + spot
    ctx.beginPath(); ctx.moveTo(W / 2, 8); ctx.lineTo(W / 2, H - 8); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 72, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 4, 0, Math.PI * 2); ctx.fill();
    // penalty boxes
    ctx.strokeRect(8, H / 2 - 130, 110, 260);
    ctx.strokeRect(W - 118, H / 2 - 130, 110, 260);
    ctx.strokeRect(8, H / 2 - 70, 46, 140);
    ctx.strokeRect(W - 54, H / 2 - 70, 46, 140);
    // penalty spots
    ctx.beginPath(); ctx.arc(96, H / 2, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(W - 96, H / 2, 4, 0, Math.PI * 2); ctx.fill();
    // corner arcs
    [[8, 8, 0], [W - 8, 8, Math.PI / 2], [W - 8, H - 8, Math.PI], [8, H - 8, -Math.PI / 2]].forEach(function (c) {
      ctx.beginPath(); ctx.arc(c[0], c[1], 16, c[2], c[2] + Math.PI / 2); ctx.stroke();
    });
  }

  function drawGoal(x, isLeft) {
    // net frame outside the pitch edge
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    ctx.fillRect(isLeft ? x - GOAL_DEPTH : x, H / 2 - GOAL_HALF, GOAL_DEPTH, GOAL_HALF * 2);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (isLeft) { ctx.moveTo(x, H / 2 - GOAL_HALF); ctx.lineTo(x - GOAL_DEPTH, H / 2 - GOAL_HALF); ctx.lineTo(x - GOAL_DEPTH, H / 2 + GOAL_HALF); ctx.lineTo(x, H / 2 + GOAL_HALF); }
    else { ctx.moveTo(x, H / 2 - GOAL_HALF); ctx.lineTo(x + GOAL_DEPTH, H / 2 - GOAL_HALF); ctx.lineTo(x + GOAL_DEPTH, H / 2 + GOAL_HALF); ctx.lineTo(x, H / 2 + GOAL_HALF); }
    ctx.stroke();
    // net mesh
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = 1;
    for (var i = 1; i < 4; i++) {
      var gx = isLeft ? x - GOAL_DEPTH * i / 4 : x + GOAL_DEPTH * i / 4;
      ctx.beginPath(); ctx.moveTo(gx, H / 2 - GOAL_HALF); ctx.lineTo(gx, H / 2 + GOAL_HALF); ctx.stroke();
    }
    for (var j = 1; j < 8; j++) {
      var gy = H / 2 - GOAL_HALF + GOAL_HALF * 2 * j / 8;
      ctx.beginPath(); ctx.moveTo(isLeft ? x - GOAL_DEPTH : x, gy); ctx.lineTo(isLeft ? x : x + GOAL_DEPTH, gy); ctx.stroke();
    }
    // posts
    ctx.fillStyle = '#f5c518';
    ctx.beginPath(); ctx.arc(x, H / 2 - GOAL_HALF, 6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x, H / 2 + GOAL_HALF, 6, 0, Math.PI * 2); ctx.fill();
  }

  function drawPlayer(p) {
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath(); ctx.ellipse(p.x + 2, p.y + p.r - 2, p.r * 0.9, p.r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
    // body
    ctx.fillStyle = p.team === 'blue' ? '#2563eb' : '#dc2626';
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // face
    ctx.fillStyle = '#ffd9b3';
    ctx.beginPath(); ctx.arc(p.x, p.y - 3, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1f2937';
    ctx.beginPath(); ctx.arc(p.x, p.y - 3, 6.5, Math.PI, Math.PI * 2); ctx.fill(); // hair cap
    // number
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px Arial';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(p.isGK ? '1' : String(players.indexOf(p) % 5 + 2), p.x, p.y + 9);
    // controlled marker
    if (p === controlled && state === 'playing') {
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 7, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.moveTo(p.x, p.y - p.r - 16); ctx.lineTo(p.x - 6, p.y - p.r - 26); ctx.lineTo(p.x + 6, p.y - p.r - 26); ctx.closePath(); ctx.fill();
    }
  }

  function drawBall() {
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath(); ctx.ellipse(ball.x + 2, ball.y + ball.r - 2, ball.r, ball.r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#111827'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.beginPath(); ctx.arc(ball.x, ball.y, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ball.x - 5, ball.y - 4, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ball.x + 5, ball.y - 4, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ball.x - 5, ball.y + 5, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ball.x + 5, ball.y + 5, 1.8, 0, Math.PI * 2); ctx.fill();
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    drawPitch();
    drawGoal(8, true);
    drawGoal(W - 8, false);
    players.forEach(drawPlayer);
    drawBall();
  }

  // ---------- main loop ----------
  var last = performance.now();
  function loop(now) {
    var dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // ---------- debug hooks (used for screenshots / testing) ----------
  window.SOCCER = {
    state: function () { return state; },
    scores: function () { return { blue: scoreB, red: scoreR, timeLeft: timeLeft }; },
    start: startMatch,
    setScore: function (b, r) { scoreB = b; scoreR = r; updateScoreboard(); },
    setTime: function (s) { timeLeft = s; updateScoreboard(); },
    setBall: function (x, y, vx, vy) { ball.x = x; ball.y = y; ball.vx = vx || 0; ball.vy = vy || 0; },
    debug: function () {
      return {
        ball: { x: Math.round(ball.x), y: Math.round(ball.y), vx: Math.round(ball.vx), vy: Math.round(ball.vy) },
        controlled: controlled ? { x: Math.round(controlled.x), y: Math.round(controlled.y) } : null
      };
    },
    goal: function (team) { if (state === 'playing') onGoal(team); },
    endMatch: function () { timeLeft = 0.5; },
    pause: togglePause
  };

  // ---------- boot ----------
  resetPositions('blue');
  updateScoreboard();
  showMenu();
  requestAnimationFrame(loop);
})();
