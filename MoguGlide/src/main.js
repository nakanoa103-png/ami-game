/**
 * 空とぶモグの光の庭 — STEP 2 メインゲームループ
 */
import { CONFIG } from './config.js';
import {
  buildDotLayout,
  resolvePlayerMove,
  canCollectDot,
  checkEnemyContact,
  getBridgeOcclusionFactor,
  getSurfaceHeight,
  getFlowerOccluders,
} from './stage.js';
import { createStage1Enemies, updateEnemy } from './enemies.js';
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

function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const dotsRemainingEl = document.getElementById('dots-remaining');
  const dotsBadgeEl = document.getElementById('dots-badge');
  const dashBadgeEl = document.getElementById('dash-badge');
  const dashStatusEl = document.getElementById('dash-status');
  const dashBarEl = document.getElementById('dash-bar');
  const clearOverlayEl = document.getElementById('clear-overlay');
  const clearTimeEl = document.getElementById('clear-time');
  const retryButtonEl = document.getElementById('retry-button');
  const gameoverOverlayEl = document.getElementById('gameover-overlay');
  const gameoverDescEl = document.getElementById('gameover-desc');
  const gameoverRemainingEl = document.getElementById('gameover-remaining');
  const gameoverRetryButtonEl = document.getElementById('gameover-retry-button');

  const joystickElements = {
    root: document.getElementById('joystick'),
    base: document.getElementById('joystick-base'),
    line: document.getElementById('joystick-line'),
    knob: document.getElementById('joystick-knob'),
  };

  const flowerOccluders = getFlowerOccluders();

  let dots = buildDotLayout();
  let enemies = createStage1Enemies();
  let remainingCount = dots.length;
  let elapsedSec = 0;
  let state = 'playing'; // 'playing' | 'clear' | 'gameover'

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
    scene.syncEnemies(enemies);
  } catch (err) {
    console.error('Three.js init error:', err);
    showError('3D表示の初期化に失敗しました。WebGL対応ブラウザでお試しください。');
    return;
  }

  const input = new InputController(canvas, joystickElements);

  let pulseTimer = null;
  function updateHud(didCollect = false) {
    dotsRemainingEl.textContent = String(remainingCount);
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

  function triggerGameOver(enemy) {
    state = 'gameover';
    input.setEnabled(false);
    gameoverDescEl.textContent = `${enemy.name}につかまってしまいました。`;
    gameoverRemainingEl.textContent = `${remainingCount} 粒`;
    gameoverOverlayEl.classList.remove('hidden');
  }

  function resetGame() {
    dots = buildDotLayout();
    enemies = createStage1Enemies();
    remainingCount = dots.length;
    elapsedSec = 0;
    state = 'playing';

    player.x = CONFIG.stage.startPos.x;
    player.z = CONFIG.stage.startPos.z;
    player.layer = CONFIG.stage.startPos.layer;
    player.y = getSurfaceHeight(player.x, player.z, player.layer);
    player.facingAngle = CONFIG.stage.startPos.facingAngle;

    dash.activeTimer = 0;
    dash.cooldownTimer = 0;

    scene.syncDots(dots);
    scene.syncEnemies(enemies);
    clearOverlayEl.classList.add('hidden');
    gameoverOverlayEl.classList.add('hidden');
    input.setEnabled(true);
    updateHud(false);
    updateDashHud();
  }

  retryButtonEl.addEventListener('click', () => resetGame());
  gameoverRetryButtonEl.addEventListener('click', () => resetGame());
  dashBadgeEl.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    input.triggerButtonDash();
  });
  window.addEventListener('resize', () => scene.resize());
  window.addEventListener('orientationchange', () => {
    setTimeout(() => scene.resize(), 120);
  });

  updateHud(false);
  updateDashHud();

  // 確認用（読み取り専用の最小デバッグフック）
  window.__MOGU_DEBUG__ = {
    getState: () => ({
      state,
      remainingCount,
      totalDots: dots.length,
      elapsedSec,
      player: { ...player },
      dash: { ...dash },
      enemies: enemies.map((e) => ({
        id: e.id,
        name: e.name,
        x: Number(e.x.toFixed(2)),
        z: Number(e.z.toFixed(2)),
        y: Number(e.y.toFixed(2)),
        layer: e.layer,
        aiState: e.aiState,
        wallRadius: e.wallRadius,
        hitRadius: e.hitRadius,
      })),
      bridgeOpacity: Number(scene.bridgeOpacity.toFixed(3)),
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

    // 同一レイヤー・同一高さの粒のみ回収
    let collectedAny = false;
    for (const dot of dots) {
      if (canCollectDot(player, dot)) {
        dot.collected = true;
        remainingCount -= 1;
        collectedAny = true;
        scene.spawnPickupBurst(dot.x, dot.y, dot.z);
      }
    }
    if (collectedAny) {
      updateHud(true);
    }

    // 敵との接触判定（ダッシュ中も無敵なしで毎サブステップ判定）
    for (const enemy of enemies) {
      if (checkEnemyContact(player, enemy)) {
        return enemy;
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

    if (state === 'playing') {
      elapsedSec += dt;

      // ダッシュ入力の消費（クールダウン完了時のみ発動）
      const dashReq = input.consumeDashRequest(player, scene);
      if (dashReq && dash.activeTimer <= 0 && dash.cooldownTimer <= 0) {
        dash.activeTimer = CONFIG.dash.durationSec;
        dash.dirX = dashReq.dirX;
        dash.dirZ = dashReq.dirZ;
        player.facingAngle = Math.atan2(dash.dirX, dash.dirZ);
        scene.spawnPickupBurst(player.x, player.y + 0.18, player.z);
      }

      // 移動量計算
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

      // サブステップ移動（ダッシュ中でも壁・敵・ドットをすり抜けない）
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
        state = 'clear';
        input.setEnabled(false);
        clearTimeEl.textContent = `${elapsedSec.toFixed(1)} 秒`;
        clearOverlayEl.classList.remove('hidden');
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
      enemies,
      remainingCount,
      bridgeTargetOpacity,
      isMoving,
      moveSpeedRatio,
      isDashing,
    });
  }

  requestAnimationFrame(tick);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
