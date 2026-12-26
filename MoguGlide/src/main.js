/**
 * 空とぶモグの光の庭 — STEP 3 メインゲームループ
 * - 通常ドット10点、パワー餌50点、連続捕食 100/300/600/1000点、フルーツ500点、面クリア1000点
 * - 30粒回収時に橋の中央へ8秒間だけフルーツ出現
 * - HI-SCORE TOP10（localStorage、同点は先着順、1プレイ1回だけ登録）
 */
import { CONFIG } from './config.js';
import {
  buildDotLayout,
  buildPowerPellets,
  resolvePlayerMove,
  canCollectDot,
  canCollectSpecialItem,
  checkEnemyContact,
  getBridgeOcclusionFactor,
  getSurfaceHeight,
  getFlowerOccluders,
} from './stage.js';
import {
  createStage1Enemies,
  updateEnemy,
  frightenEnemy,
  markEnemyEaten,
  endPowerForEnemy,
} from './enemies.js';
import { ScoreStore } from './scoreStore.js';
import { GardenScene } from './scene.js';
import { InputController } from './controls.js';

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function showError(message) {
  const banner = document.getElementById('error-banner');
  const msg = document.getElementById('error-message');
  if (msg) msg.textContent = message;
  if (banner) banner.classList.remove('hidden');
}

function renderRankingTable(container, entries, currentEntryId = null) {
  if (!container) return;
  if (!entries || entries.length === 0) {
    container.innerHTML = '<div class="ranking-empty">まだ記録がありません</div>';
    return;
  }

  const rows = entries
    .map((entry, idx) => {
      const isCurrent = currentEntryId && entry.id === currentEntryId;
      return `
        <tr class="${isCurrent ? 'is-current' : ''}">
          <td>${idx + 1}</td>
          <td>${entry.score.toLocaleString()}</td>
          <td>${entry.stage}面</td>
          <td>${entry.date}</td>
        </tr>
      `;
    })
    .join('');

  container.innerHTML = `
    <table class="ranking-table" aria-label="HI-SCORE TOP10">
      <thead>
        <tr>
          <th>順位</th>
          <th>得点</th>
          <th>到達面</th>
          <th>日付</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const scoreValueEl = document.getElementById('score-value');
  const hiScoreValueEl = document.getElementById('hi-score-value');
  const rankingButtonEl = document.getElementById('ranking-button');
  const dotsRemainingEl = document.getElementById('dots-remaining');
  const dotsBadgeEl = document.getElementById('dots-badge');
  const powerHudEl = document.getElementById('power-hud');
  const powerTimeEl = document.getElementById('power-time');
  const powerBarEl = document.getElementById('power-bar');
  const scorePopupsEl = document.getElementById('score-popups');
  const dashBadgeEl = document.getElementById('dash-badge');
  const dashStatusEl = document.getElementById('dash-status');
  const dashBarEl = document.getElementById('dash-bar');

  const clearOverlayEl = document.getElementById('clear-overlay');
  const clearScoreEl = document.getElementById('clear-score');
  const clearTimeEl = document.getElementById('clear-time');
  const clearRankingSlotEl = document.getElementById('clear-ranking-slot');
  const retryButtonEl = document.getElementById('retry-button');

  const gameoverOverlayEl = document.getElementById('gameover-overlay');
  const gameoverDescEl = document.getElementById('gameover-desc');
  const gameoverScoreEl = document.getElementById('gameover-score');
  const gameoverRemainingEl = document.getElementById('gameover-remaining');
  const gameoverRankingSlotEl = document.getElementById('gameover-ranking-slot');
  const gameoverRetryButtonEl = document.getElementById('gameover-retry-button');

  const rankingOverlayEl = document.getElementById('ranking-overlay');
  const modalRankingSlotEl = document.getElementById('modal-ranking-slot');
  const storageWarningEl = document.getElementById('storage-warning');
  const rankingCloseButtonEl = document.getElementById('ranking-close-button');

  const joystickElements = {
    root: document.getElementById('joystick'),
    base: document.getElementById('joystick-base'),
    line: document.getElementById('joystick-line'),
    knob: document.getElementById('joystick-knob'),
  };

  const flowerOccluders = getFlowerOccluders();
  const scoreStore = new ScoreStore();

  let dots = buildDotLayout();
  let pellets = buildPowerPellets();
  let enemies = createStage1Enemies();
  let remainingCount = dots.length;
  let score = 0;
  let elapsedSec = 0;
  let state = 'playing'; // 'playing' | 'clear' | 'gameover'
  let scoreRegistered = false;
  let lastRegisteredEntryId = null;

  let powerTimer = 0;
  let eatComboCount = 0;

  let fruitSpawned = false;
  const fruit = {
    active: false,
    collected: false,
    timer: 0,
    x: CONFIG.fruit.position.x,
    z: CONFIG.fruit.position.z,
    y: getSurfaceHeight(CONFIG.fruit.position.x, CONFIG.fruit.position.z, CONFIG.fruit.position.layer) + 0.56,
    layer: CONFIG.fruit.position.layer,
  };

  const player = {
    x: CONFIG.stage.startPos.x,
    z: CONFIG.stage.startPos.z,
    y: getSurfaceHeight(CONFIG.stage.startPos.x, CONFIG.stage.startPos.z, CONFIG.stage.startPos.layer),
    layer: CONFIG.stage.startPos.layer,
    facingAngle: CONFIG.stage.startPos.facingAngle,
  };

  const dash = {
    activeTimer: 0,
    cooldownTimer: 0,
    dirX: 0,
    dirZ: -1,
  };

  let scene;
  try {
    scene = new GardenScene(canvas, dots);
    scene.syncPowerPellets(pellets);
    scene.syncEnemies(enemies);
  } catch (err) {
    console.error('Three.js init error:', err);
    showError('3D表示の初期化に失敗しました。WebGL対応ブラウザでお試しください。');
    return;
  }

  const input = new InputController(canvas, joystickElements);

  function spawnScorePopup(text, x, y, z) {
    if (!scorePopupsEl) return;
    const pos = scene.worldToScreen(x, y + 0.8, z);
    const el = document.createElement('div');
    el.className = 'score-popup';
    el.textContent = text;
    el.style.left = `${pos.x}px`;
    el.style.top = `${pos.y}px`;
    scorePopupsEl.appendChild(el);
    setTimeout(() => el.remove(), 820);
  }

  let pulseTimer = null;
  function updateHud(didCollect = false) {
    dotsRemainingEl.textContent = String(remainingCount);
    scoreValueEl.textContent = score.toLocaleString();
    hiScoreValueEl.textContent = Math.max(score, scoreStore.getBestScore()).toLocaleString();
    dotsBadgeEl.classList.toggle(
      'is-last',
      remainingCount > 0 && remainingCount <= CONFIG.dots.lastHighlightCount
    );
    if (didCollect) {
      dotsBadgeEl.classList.remove('is-pulse');
      void dotsBadgeEl.offsetWidth;
      dotsBadgeEl.classList.add('is-pulse');
      clearTimeout(pulseTimer);
      pulseTimer = setTimeout(() => dotsBadgeEl.classList.remove('is-pulse'), 220);
    }
  }

  function updatePowerHud() {
    if (powerTimer > 0) {
      powerHudEl.classList.remove('hidden');
      const isWarn = powerTimer <= CONFIG.power.warningSec;
      powerHudEl.classList.toggle('is-warning', isWarn);
      powerTimeEl.textContent = `${powerTimer.toFixed(1)}s`;
      powerBarEl.style.width = `${Math.max(0, Math.min(100, (powerTimer / CONFIG.power.durationSec) * 100))}%`;
    } else {
      powerHudEl.classList.add('hidden');
      powerHudEl.classList.remove('is-warning');
    }
  }

  function updateDashHud() {
    if (dash.activeTimer > 0) {
      dashBadgeEl.classList.add('is-active');
      dashBadgeEl.classList.remove('is-ready');
      dashStatusEl.textContent = 'GO!';
      dashBarEl.style.width = `${Math.max(0, (dash.activeTimer / CONFIG.dash.durationSec) * 100)}%`;
    } else if (dash.cooldownTimer > 0) {
      dashBadgeEl.classList.remove('is-active', 'is-ready');
      dashStatusEl.textContent = `${dash.cooldownTimer.toFixed(1)}s`;
      const ratio = 1 - dash.cooldownTimer / CONFIG.dash.cooldownSec;
      dashBarEl.style.width = `${Math.max(0, Math.min(100, ratio * 100))}%`;
    } else {
      dashBadgeEl.classList.remove('is-active');
      dashBadgeEl.classList.add('is-ready');
      dashStatusEl.textContent = 'OK';
      dashBarEl.style.width = '100%';
    }
  }

  function registerScoreOnce() {
    if (scoreRegistered) return scoreStore.getTopScores();
    scoreRegistered = true;
    const res = scoreStore.addScore({ score, stage: 1 });
    lastRegisteredEntryId = res.entry ? res.entry.id : null;
    updateHud(false);
    return res.entries;
  }

  function finishGameClear() {
    if (state !== 'playing') return;
    state = 'clear';
    input.setEnabled(false);
    score += CONFIG.scoring.stageClearPoints;
    const top = registerScoreOnce();
    clearScoreEl.textContent = `${score.toLocaleString()} 点`;
    clearTimeEl.textContent = `${elapsedSec.toFixed(1)} 秒`;
    renderRankingTable(clearRankingSlotEl, top, lastRegisteredEntryId);
    clearOverlayEl.classList.remove('hidden');
  }

  function triggerGameOver(enemy) {
    if (state !== 'playing') return;
    state = 'gameover';
    input.setEnabled(false);
    const top = registerScoreOnce();
    gameoverDescEl.textContent = `${enemy.name}につかまってしまいました。`;
    gameoverScoreEl.textContent = `${score.toLocaleString()} 点`;
    gameoverRemainingEl.textContent = `${remainingCount} 粒`;
    renderRankingTable(gameoverRankingSlotEl, top, lastRegisteredEntryId);
    gameoverOverlayEl.classList.remove('hidden');
  }

  function openRankingModal() {
    renderRankingTable(modalRankingSlotEl, scoreStore.getTopScores(), lastRegisteredEntryId);
    storageWarningEl.classList.toggle('hidden', scoreStore.persisted);
    rankingOverlayEl.classList.remove('hidden');
    if (state === 'playing') input.setEnabled(false);
  }

  function closeRankingModal() {
    rankingOverlayEl.classList.add('hidden');
    if (state === 'playing') input.setEnabled(true);
  }

  function resetGame() {
    dots = buildDotLayout();
    pellets = buildPowerPellets();
    enemies = createStage1Enemies();
    remainingCount = dots.length;
    score = 0;
    elapsedSec = 0;
    state = 'playing';
    scoreRegistered = false;
    lastRegisteredEntryId = null;

    powerTimer = 0;
    eatComboCount = 0;
    fruitSpawned = false;
    fruit.active = false;
    fruit.collected = false;
    fruit.timer = 0;

    player.x = CONFIG.stage.startPos.x;
    player.z = CONFIG.stage.startPos.z;
    player.layer = CONFIG.stage.startPos.layer;
    player.y = getSurfaceHeight(player.x, player.z, player.layer);
    player.facingAngle = CONFIG.stage.startPos.facingAngle;

    dash.activeTimer = 0;
    dash.cooldownTimer = 0;

    scene.syncDots(dots);
    scene.syncPowerPellets(pellets);
    scene.syncEnemies(enemies);
    clearOverlayEl.classList.add('hidden');
    gameoverOverlayEl.classList.add('hidden');
    rankingOverlayEl.classList.add('hidden');
    input.setEnabled(true);
    updateHud(false);
    updatePowerHud();
    updateDashHud();
  }

  retryButtonEl.addEventListener('click', () => resetGame());
  gameoverRetryButtonEl.addEventListener('click', () => resetGame());
  rankingButtonEl.addEventListener('pointerdown', (e) => e.stopPropagation());
  rankingButtonEl.addEventListener('click', () => openRankingModal());
  rankingCloseButtonEl.addEventListener('click', () => closeRankingModal());
  dashBadgeEl.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    input.triggerButtonDash();
  });
  window.addEventListener('resize', () => scene.resize());
  window.addEventListener('orientationchange', () => {
    setTimeout(() => scene.resize(), 120);
  });

  updateHud(false);
  updatePowerHud();
  updateDashHud();

  // 確認用（読み取り専用の最小デバッグフック）
  window.__MOGU_DEBUG__ = {
    getState: () => ({
      state,
      score,
      hiScore: scoreStore.getBestScore(),
      remainingCount,
      totalDots: dots.length,
      powerTimer: Number(powerTimer.toFixed(2)),
      eatComboCount,
      fruitActive: fruit.active && !fruit.collected,
      scoreRegistered,
      topScoresCount: scoreStore.getTopScores().length,
      player: { ...player },
      enemies: enemies.map((e) => ({
        id: e.id,
        name: e.name,
        x: Number(e.x.toFixed(2)),
        z: Number(e.z.toFixed(2)),
        layer: e.layer,
        aiState: e.aiState,
      })),
    }),
  };

  let lastTime = performance.now();
  let visualTime = 0;

  function stepPlayerAndCheck(moveX, moveZ) {
    const resolved = resolvePlayerMove(player, moveX, moveZ, CONFIG.player.wallRadius);
    player.x = resolved.x;
    player.z = resolved.z;
    player.y = resolved.y;
    player.layer = resolved.layer;

    // 1) 通常ドット回収（10点）
    let collectedAny = false;
    for (const dot of dots) {
      if (canCollectDot(player, dot)) {
        dot.collected = true;
        remainingCount -= 1;
        score += CONFIG.scoring.dotPoints;
        collectedAny = true;
        scene.spawnPickupBurst(dot.x, dot.y, dot.z);

        // 30粒回収時に橋の中央へ8秒間だけフルーツ出現
        const collectedCount = dots.length - remainingCount;
        if (!fruitSpawned && collectedCount >= CONFIG.fruit.triggerCollectedCount) {
          fruitSpawned = true;
          fruit.active = true;
          fruit.collected = false;
          fruit.timer = CONFIG.fruit.durationSec;
          spawnScorePopup('🍎 フルーツ出現!', fruit.x, fruit.y, fruit.z);
        }
      }
    }

    // 2) パワー餌回収（50点・6秒・連続捕食数リセット）
    for (const p of pellets) {
      if (canCollectSpecialItem(player, p, CONFIG.power.pelletPickupRadius)) {
        p.collected = true;
        score += CONFIG.scoring.powerPelletPoints;
        powerTimer = CONFIG.power.durationSec;
        eatComboCount = 0;
        collectedAny = true;
        scene.spawnPickupBurst(p.x, p.y, p.z);
        spawnScorePopup(`+${CONFIG.scoring.powerPelletPoints}`, p.x, p.y, p.z);
        for (const enemy of enemies) {
          frightenEnemy(enemy);
        }
      }
    }

    // 3) フルーツ回収（500点）
    if (fruit.active && !fruit.collected && canCollectSpecialItem(player, fruit, CONFIG.fruit.pickupRadius)) {
      fruit.collected = true;
      fruit.active = false;
      score += CONFIG.scoring.fruitPoints;
      collectedAny = true;
      scene.spawnPickupBurst(fruit.x, fruit.y, fruit.z);
      spawnScorePopup(`+${CONFIG.scoring.fruitPoints}`, fruit.x, fruit.y, fruit.z);
    }

    if (collectedAny) {
      updateHud(true);
    }

    // 4) 敵との接触判定（パワー効果中は反撃して食べる！）
    const isPowered = powerTimer > 0;
    const bonusRadius = isPowered ? CONFIG.power.eatRadiusBonus : 0;
    for (const enemy of enemies) {
      if (checkEnemyContact(player, enemy, bonusRadius)) {
        if (isPowered && enemy.aiState === 'frightened') {
          const table = CONFIG.scoring.enemyEatComboPoints;
          const pts = table[Math.min(eatComboCount, table.length - 1)];
          eatComboCount += 1;
          score += pts;
          markEnemyEaten(enemy);
          scene.spawnPickupBurst(enemy.x, enemy.y + 0.4, enemy.z);
          spawnScorePopup(`+${pts}`, enemy.x, enemy.y + 0.5, enemy.z);
          updateHud(true);
        } else if (enemy.aiState !== 'eaten' && enemy.aiState !== 'respawning') {
          return enemy;
        }
      }
    }
    return null;
  }

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    visualTime += dt;

    let isMoving = false;
    let moveSpeedRatio = 0;
    let isDashing = false;

    if (state === 'playing' && rankingOverlayEl.classList.contains('hidden')) {
      elapsedSec += dt;

      // パワー残り時間更新
      if (powerTimer > 0) {
        powerTimer -= dt;
        if (powerTimer <= 0) {
          powerTimer = 0;
          eatComboCount = 0;
          for (const enemy of enemies) {
            endPowerForEnemy(enemy, player);
          }
        }
        updatePowerHud();
      }

      // フルーツ残り時間更新
      if (fruit.active && !fruit.collected) {
        fruit.timer -= dt;
        if (fruit.timer <= 0) {
          fruit.timer = 0;
          fruit.active = false;
        }
      }

      // ダッシュ入力の消費
      const dashReq = input.consumeDashRequest(player, scene);
      if (dashReq && dash.activeTimer <= 0 && dash.cooldownTimer <= 0) {
        dash.activeTimer = CONFIG.dash.durationSec;
        dash.dirX = dashReq.dirX;
        dash.dirZ = dashReq.dirZ;
        player.facingAngle = Math.atan2(dash.dirX, dash.dirZ);
        scene.spawnPickupBurst(player.x, player.y + 0.18, player.z);
      }

      let totalMoveX = 0;
      let totalMoveZ = 0;

      if (dash.activeTimer > 0) {
        isDashing = true;
        isMoving = true;
        moveSpeedRatio = 1.0;

        const useDt = Math.min(dt, dash.activeTimer);
        const speed = CONFIG.player.moveSpeed * CONFIG.dash.speedMultiplier;
        totalMoveX = dash.dirX * speed * useDt;
        totalMoveZ = dash.dirZ * speed * useDt;

        dash.activeTimer -= dt;
        if (dash.activeTimer <= 0) {
          dash.activeTimer = 0;
          dash.cooldownTimer = CONFIG.dash.cooldownSec;
        }
      } else {
        if (dash.cooldownTimer > 0) {
          dash.cooldownTimer = Math.max(0, dash.cooldownTimer - dt);
        }

        const mv = input.getMoveVector(player, scene);
        if (mv.strength > 0.001) {
          isMoving = true;
          moveSpeedRatio = mv.strength;
          const stepDist = CONFIG.player.moveSpeed * mv.strength * dt;
          totalMoveX = mv.dirX * stepDist;
          totalMoveZ = mv.dirZ * stepDist;

          const targetAngle = Math.atan2(mv.dirX, mv.dirZ);
          const turnT = 1 - Math.exp(-CONFIG.player.turnLerp * dt);
          player.facingAngle = lerpAngle(player.facingAngle, targetAngle, turnT);
        }
      }

      // 敵AIを更新
      for (const enemy of enemies) {
        updateEnemy(enemy, player, dt, flowerOccluders);
      }

      // サブステップ移動
      const totalDist = Math.hypot(totalMoveX, totalMoveZ);
      const steps = Math.max(1, Math.ceil(totalDist / CONFIG.dash.maxSubstepDist));
      const sx = totalMoveX / steps;
      const sz = totalMoveZ / steps;

      let hitEnemy = null;
      for (let i = 0; i < steps; i++) {
        hitEnemy = stepPlayerAndCheck(sx, sz);
        if (hitEnemy) break;
      }

      if (hitEnemy) {
        triggerGameOver(hitEnemy);
      } else if (remainingCount <= 0) {
        finishGameClear();
      }

      updateDashHud();
    }

    const occlusion = getBridgeOcclusionFactor(player.x, player.z, player.layer);
    const bridgeTargetOpacity = 1 - occlusion * (1 - CONFIG.bridgeFade.minOpacity);

    scene.update({
      time: visualTime,
      dt,
      player,
      dots,
      pellets,
      fruit,
      enemies,
      remainingCount,
      bridgeTargetOpacity,
      isMoving,
      moveSpeedRatio,
      isDashing,
      powerTimer,
    });
  }

  requestAnimationFrame(tick);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
