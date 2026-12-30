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
  getStageConfig,
  resolvePlayerMove,
  canCollectDot,
  canCollectSpecialItem,
  checkEnemyContact,
  getBridgeOcclusionFactor,
  getSurfaceHeight,
  getFlowerOccluders,
} from './stage.js';
import {
  createEnemiesForStage,
  updateEnemy,
  frightenEnemy,
  markEnemyEaten,
  endPowerForEnemy,
} from './enemies.js';
import {
  createBoomerangState,
  getBoomerangStatusLabel,
  findBoomerangAimTarget,
  tryPickupBoomerang,
  throwBoomerang,
  updateBoomerang,
  BOOM_STATE_READY,
  BOOM_STATE_FLYING,
} from './boomerang.js';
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
  const stageValueEl = document.getElementById('stage-value');
  const livesValueEl = document.getElementById('lives-value');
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
  const jumpBadgeEl = document.getElementById('jump-badge');
  const jumpStatusEl = document.getElementById('jump-status');
  const boomBadgeEl = document.getElementById('boomerang-badge');
  const boomStatusEl = document.getElementById('boomerang-status');
  const pcModeSwitchEl = document.getElementById('pc-mode-switch');
  const modeButtons = pcModeSwitchEl
    ? Array.from(pcModeSwitchEl.querySelectorAll('.mode-btn'))
    : [];
  const touchModeSwitchEl = document.getElementById('touch-mode-switch');
  const touchModeButtons = touchModeSwitchEl
    ? Array.from(touchModeSwitchEl.querySelectorAll('[data-touch-mode]'))
    : [];
  const tiltResetButtonEl = document.getElementById('tilt-reset-button');

  const stageClearOverlayEl = document.getElementById('stage-clear-overlay');
  const stageClearTitleEl = document.getElementById('stage-clear-title');
  const stageClearDescEl = document.getElementById('stage-clear-desc');
  const stageClearScoreEl = document.getElementById('stage-clear-score');
  const nextStageButtonEl = document.getElementById('next-stage-button');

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
  const params = new URLSearchParams(window.location.search);
  const forceBoomerangSpawn = params.get('boomerang') === '1';
  const totalStages = CONFIG.stages.length;
  const parsedStage = Number(params.get('stage') || '1');
  const initialStage = Number.isFinite(parsedStage)
    ? Math.max(1, Math.min(totalStages, Math.floor(parsedStage)))
    : 1;

  let currentStage = initialStage;
  let stageCfg = getStageConfig(currentStage);
  let dots = buildDotLayout();
  let pellets = buildPowerPellets(currentStage);
  let enemies = createEnemiesForStage(currentStage);
  let boomerang = createBoomerangState({
    forceSpawn: forceBoomerangSpawn,
    pickupPos: stageCfg.boomerangPickupPos,
    carryReady: false,
  });
  let remainingCount = dots.length;
  let lives = CONFIG.player.startingLives;
  let invulnTimer = 0;
  let score = 0;
  let elapsedSec = 0;
  let state = 'playing'; // 'playing' | 'stageclear' | 'clear' | 'gameover'
  let scoreRegistered = false;
  let lastRegisteredEntryId = null;

  let powerTimer = 0;
  let eatComboCount = 0;

  let fruitSpawned = false;
  const fruitPos0 = stageCfg.fruitPos || CONFIG.fruit.position;
  const fruit = {
    active: false,
    collected: false,
    timer: 0,
    x: fruitPos0.x,
    z: fruitPos0.z,
    y: getSurfaceHeight(fruitPos0.x, fruitPos0.z, fruitPos0.layer) + 0.56,
    layer: fruitPos0.layer,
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
    buffered: null, // { dirX, dirZ, fromFollowClick, clientX, clientY }
  };
  const jump = {
    activeTimer: 0,
    cooldownTimer: 0,
    height: 0,
  };
  let currentAimTarget = null;

  let scene;
  try {
    scene = new GardenScene(canvas, dots);
    scene.syncFlowersForStage(currentStage);
    scene.syncPowerPellets(pellets);
    scene.syncEnemies(enemies);
  } catch (err) {
    console.error('Three.js init error:', err);
    showError('3D表示の初期化に失敗しました。WebGL対応ブラウザでお試しください。');
    return;
  }

  function syncModeButtons(pcMode, touchMode) {
    for (const btn of modeButtons) {
      const active = btn.dataset.mode === pcMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    for (const btn of touchModeButtons) {
      const active = btn.dataset.touchMode === touchMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (tiltResetButtonEl) {
      tiltResetButtonEl.classList.toggle('hidden', touchMode !== 'tilt');
    }
  }

  function updateBoomerangHud() {
    if (!boomBadgeEl || !boomStatusEl) return;
    boomStatusEl.textContent = getBoomerangStatusLabel(boomerang);
    boomBadgeEl.classList.toggle('is-none', boomerang.status === 'none');
    boomBadgeEl.classList.toggle('is-ready', boomerang.status === BOOM_STATE_READY);
    boomBadgeEl.classList.toggle('is-flying', boomerang.status === BOOM_STATE_FLYING);
  }

  const input = new InputController(canvas, joystickElements, (pcMode, touchMode) => {
    syncModeButtons(pcMode, touchMode);
  });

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
    if (stageValueEl) stageValueEl.textContent = `${currentStage}/${totalStages}面`;
    if (livesValueEl) {
      livesValueEl.textContent = lives > 0 ? '♥'.repeat(lives) : '—';
    }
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

  function updateJumpHud() {
    if (!jumpBadgeEl || !jumpStatusEl) return;
    if (jump.activeTimer > 0) {
      jumpBadgeEl.classList.add('is-active');
      jumpBadgeEl.classList.remove('is-cooling');
      jumpStatusEl.textContent = '滞空!';
    } else if (jump.cooldownTimer > 0) {
      jumpBadgeEl.classList.remove('is-active');
      jumpBadgeEl.classList.add('is-cooling');
      jumpStatusEl.textContent = `${jump.cooldownTimer.toFixed(1)}s`;
    } else {
      jumpBadgeEl.classList.remove('is-active', 'is-cooling');
      jumpStatusEl.textContent = 'ジャンプ';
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
    const res = scoreStore.addScore({ score, stage: currentStage });
    lastRegisteredEntryId = res.entry ? res.entry.id : null;
    updateHud(false);
    return res.entries;
  }

  function finishGameClear() {
    if (state !== 'playing') return;
    dash.buffered = null;
    currentAimTarget = null;
    input.setEnabled(false);
    score += CONFIG.scoring.stageClearPoints;
    updateHud(false);

    // 途中面クリアではランキング登録せず、次の面へ進む
    if (currentStage < totalStages) {
      state = 'stageclear';
      const nextCfg = getStageConfig(currentStage + 1);
      if (stageClearTitleEl) stageClearTitleEl.textContent = `${currentStage}面クリア！`;
      if (stageClearDescEl) {
        const extra = currentStage === 1
          ? '高速型「ハヤテの実」が登場します！'
          : '先回り型「ヨミの実」も加わります！';
        stageClearDescEl.textContent = `次は「${nextCfg.name}」— ${extra}`;
      }
      if (stageClearScoreEl) stageClearScoreEl.textContent = `${score.toLocaleString()} 点`;
      if (stageClearOverlayEl) stageClearOverlayEl.classList.remove('hidden');
      return;
    }

    // 最終面（3面）クリア時のみランキングに1回登録
    state = 'clear';
    const top = registerScoreOnce();
    clearScoreEl.textContent = `${score.toLocaleString()} 点`;
    clearTimeEl.textContent = `${elapsedSec.toFixed(1)} 秒`;
    renderRankingTable(clearRankingSlotEl, top, lastRegisteredEntryId);
    clearOverlayEl.classList.remove('hidden');
  }

  function respawnAfterHit() {
    // やられた時点のドット・得点・パワー餌・フルーツ・ブーメラン保持状態をそのまま残し、
    // 自機をスタート地点へ、敵を初期位置へ戻して無敵付きで再開する。
    player.x = CONFIG.stage.startPos.x;
    player.z = CONFIG.stage.startPos.z;
    player.layer = CONFIG.stage.startPos.layer;
    player.y = getSurfaceHeight(player.x, player.z, player.layer);
    player.facingAngle = CONFIG.stage.startPos.facingAngle;

    enemies = createEnemiesForStage(currentStage);
    scene.syncEnemies(enemies);

    if (boomerang.status === BOOM_STATE_FLYING) {
      boomerang.status = BOOM_STATE_READY;
      boomerang.phase = 'outbound';
    }

    powerTimer = 0;
    eatComboCount = 0;
    dash.activeTimer = 0;
    dash.cooldownTimer = 0;
    dash.buffered = null;
    jump.activeTimer = 0;
    jump.cooldownTimer = 0;
    jump.height = 0;
    invulnTimer = CONFIG.player.respawnInvulnSec;
    currentAimTarget = null;
    input.resetAll();

    updateHud(false);
    updatePowerHud();
    updateDashHud();
    updateJumpHud();
    updateBoomerangHud();
    spawnScorePopup(`のこり ${lives} 体！`, player.x, player.y + 0.9, player.z);
  }

  function triggerGameOver(enemy) {
    if (state !== 'playing') return;
    lives = Math.max(0, lives - 1);
    if (lives > 0) {
      respawnAfterHit();
      return;
    }

    state = 'gameover';
    dash.buffered = null;
    currentAimTarget = null;
    input.setEnabled(false);
    const top = registerScoreOnce();
    updateHud(false);
    gameoverDescEl.textContent = `${enemy.name}につかまってしまいました。`;
    gameoverScoreEl.textContent = `${score.toLocaleString()} 点`;
    gameoverRemainingEl.textContent = `${remainingCount} 粒`;
    renderRankingTable(gameoverRankingSlotEl, top, lastRegisteredEntryId);
    gameoverOverlayEl.classList.remove('hidden');
  }

  function openRankingModal() {
    dash.buffered = null;
    renderRankingTable(modalRankingSlotEl, scoreStore.getTopScores(), lastRegisteredEntryId);
    storageWarningEl.classList.toggle('hidden', scoreStore.persisted);
    rankingOverlayEl.classList.remove('hidden');
    if (state === 'playing') input.setEnabled(false);
  }

  function closeRankingModal() {
    rankingOverlayEl.classList.add('hidden');
    if (state === 'playing') input.setEnabled(true);
  }

  function setupStage(stageNum, { keepScore = false, carryBoomerang = false } = {}) {
    currentStage = stageNum;
    stageCfg = getStageConfig(currentStage);
    dots = buildDotLayout();
    pellets = buildPowerPellets(currentStage);
    enemies = createEnemiesForStage(currentStage);
    // 飛行中のクリアでも次の面では手元（投げられる）に戻す
    boomerang = createBoomerangState({
      forceSpawn: forceBoomerangSpawn,
      pickupPos: stageCfg.boomerangPickupPos,
      carryReady: carryBoomerang,
    });
    remainingCount = dots.length;
    if (!keepScore) {
      score = 0;
      elapsedSec = 0;
      lives = CONFIG.player.startingLives;
      scoreRegistered = false;
      lastRegisteredEntryId = null;
    }
    invulnTimer = 0;
    state = 'playing';

    powerTimer = 0;
    eatComboCount = 0;
    fruitSpawned = false;
    const fp = stageCfg.fruitPos || CONFIG.fruit.position;
    fruit.active = false;
    fruit.collected = false;
    fruit.timer = 0;
    fruit.x = fp.x;
    fruit.z = fp.z;
    fruit.layer = fp.layer;
    fruit.y = getSurfaceHeight(fp.x, fp.z, fp.layer) + 0.56;

    player.x = CONFIG.stage.startPos.x;
    player.z = CONFIG.stage.startPos.z;
    player.layer = CONFIG.stage.startPos.layer;
    player.y = getSurfaceHeight(player.x, player.z, player.layer);
    player.facingAngle = CONFIG.stage.startPos.facingAngle;

    dash.activeTimer = 0;
    dash.cooldownTimer = 0;
    dash.buffered = null;
    jump.activeTimer = 0;
    jump.cooldownTimer = 0;
    jump.height = 0;
    currentAimTarget = null;

    scene.syncFlowersForStage(currentStage);
    scene.syncDots(dots);
    scene.syncPowerPellets(pellets);
    scene.syncEnemies(enemies);
    if (stageClearOverlayEl) stageClearOverlayEl.classList.add('hidden');
    clearOverlayEl.classList.add('hidden');
    gameoverOverlayEl.classList.add('hidden');
    rankingOverlayEl.classList.add('hidden');
    input.setEnabled(true);
    updateHud(false);
    updatePowerHud();
    updateDashHud();
    updateJumpHud();
    updateBoomerangHud();
  }

  function advanceToNextStage() {
    if (currentStage >= totalStages) return;
    const hadBoomerang = boomerang.status !== 'none';
    setupStage(currentStage + 1, { keepScore: true, carryBoomerang: hadBoomerang });
  }

  function resetGame() {
    setupStage(1, { keepScore: false, carryBoomerang: false });
  }

  if (nextStageButtonEl) {
    nextStageButtonEl.addEventListener('click', () => advanceToNextStage());
  }
  retryButtonEl.addEventListener('click', () => resetGame());
  gameoverRetryButtonEl.addEventListener('click', () => resetGame());
  rankingButtonEl.addEventListener('pointerdown', (e) => e.stopPropagation());
  rankingButtonEl.addEventListener('click', () => openRankingModal());
  rankingCloseButtonEl.addEventListener('click', () => closeRankingModal());
  dashBadgeEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    input.triggerButtonDash();
  });
  if (jumpBadgeEl) {
    jumpBadgeEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      input.triggerButtonJump();
    });
  }
  if (boomBadgeEl) {
    boomBadgeEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      input.triggerButtonThrow();
    });
  }
  if (pcModeSwitchEl) {
    pcModeSwitchEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    pcModeSwitchEl.addEventListener('pointerup', (e) => e.stopPropagation());
    for (const btn of modeButtons) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        dash.buffered = null;
        input.setPcMode(btn.dataset.mode);
      });
    }
  }
  if (touchModeSwitchEl) {
    touchModeSwitchEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    touchModeSwitchEl.addEventListener('pointerup', (e) => e.stopPropagation());
    for (const btn of touchModeButtons) {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        dash.buffered = null;
        const res = await input.setTouchControlMode(btn.dataset.touchMode);
        if (!res.ok) {
          spawnScorePopup(res.reason, player.x, player.y + 1.0, player.z);
        }
      });
    }
  }
  window.addEventListener('blur', () => {
    dash.buffered = null;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) dash.buffered = null;
  });
  if (tiltResetButtonEl) {
    tiltResetButtonEl.addEventListener('click', (e) => {
      e.stopPropagation();
      input.recalibrateTilt();
      spawnScorePopup('基準をリセット', player.x, player.y + 0.8, player.z);
    });
  }
  window.addEventListener('resize', () => scene.resize());
  window.addEventListener('orientationchange', () => {
    setTimeout(() => scene.resize(), 120);
  });

  updateHud(false);
  updatePowerHud();
  updateDashHud();
  updateJumpHud();
  updateBoomerangHud();

  // 確認用（読み取り専用の最小デバッグフック）
  window.__MOGU_DEBUG__ = {
    getState: () => ({
      state,
      stage: currentStage,
      totalStages,
      lives,
      invulnTimer: Number(invulnTimer.toFixed(2)),
      jumpHeight: Number(jump.height.toFixed(2)),
      score,
      hiScore: scoreStore.getBestScore(),
      remainingCount,
      totalDots: dots.length,
      powerTimer: Number(powerTimer.toFixed(2)),
      eatComboCount,
      fruitActive: fruit.active && !fruit.collected,
      boomerang: {
        status: boomerang.status,
        phase: boomerang.phase,
        pickupActive: boomerang.pickup.active && !boomerang.pickup.collected,
        aimTargetId: currentAimTarget ? currentAimTarget.enemy.id : null,
      },
      dash: {
        activeTimer: Number(dash.activeTimer.toFixed(2)),
        cooldownTimer: Number(dash.cooldownTimer.toFixed(2)),
        hasBuffer: Boolean(dash.buffered),
      },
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
        chargeTelegraphTimer: Number((e.chargeTelegraphTimer || 0).toFixed(2)),
        chargeLockTimer: Number((e.chargeLockTimer || 0).toFixed(2)),
      })),
    }),
  };

  let lastTime = performance.now();
  let visualTime = 0;

  function stepPlayerAndCheck(moveX, moveZ, wallSlide = false) {
    const resolved = resolvePlayerMove(player, moveX, moveZ, CONFIG.player.wallRadius, { wallSlide });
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

    // 最後のドットを取得した瞬間にクリアを確定（同一サブステップでの接触死亡を防ぐ）
    if (remainingCount <= 0) {
      if (collectedAny) {
        updateHud(true);
      }
      return { cleared: true, hitEnemy: null };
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

    // 3.5) 木の葉のブーメラン取得（レア装備・無得点）
    if (tryPickupBoomerang(boomerang, player)) {
      scene.spawnPickupBurst(player.x, player.y + 0.5, player.z);
      spawnScorePopup('🍃 ブーメラン入手!', player.x, player.y + 0.7, player.z);
      updateBoomerangHud();
    }

    if (collectedAny) {
      updateHud(true);
    }

    // 4) 敵との接触判定（パワー効果中は反撃して食べる！復帰無敵中・ジャンプ滞空回避中は接触しない）
    const isPowered = powerTimer > 0;
    const isDodgingByJump = jump.height >= CONFIG.jump.dodgeHeightThreshold;
    const isInvuln = invulnTimer > 0;
    const bonusRadius = isPowered ? CONFIG.power.eatRadiusBonus : 0;
    for (const enemy of enemies) {
      if (checkEnemyContact(player, enemy, bonusRadius)) {
        if (isPowered) {
          if (enemy.aiState !== 'eaten' && enemy.aiState !== 'respawning') {
            const table = CONFIG.scoring.enemyEatComboPoints;
            const pts = table[Math.min(eatComboCount, table.length - 1)];
            eatComboCount += 1;
            score += pts;
            markEnemyEaten(enemy);
            scene.spawnPickupBurst(enemy.x, enemy.y + 0.4, enemy.z);
            spawnScorePopup(`+${pts}`, enemy.x, enemy.y + 0.5, enemy.z);
            updateHud(true);
          }
        } else if (!isInvuln && !isDodgingByJump && enemy.aiState !== 'eaten' && enemy.aiState !== 'respawning') {
          return { cleared: false, hitEnemy: enemy };
        }
      }
    }
    return { cleared: false, hitEnemy: null };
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

      // 現在の自動照準ターゲットを計算（投げられる時のみ）
      currentAimTarget = findBoomerangAimTarget(boomerang, player, enemies);

      // ブーメラン投擲入力の消費（自動照準がいればその方向へ、いなければ入力/向き方向へ）
      const throwReq = input.consumeThrowRequest(player, scene);
      if (throwReq) {
        const tx = currentAimTarget ? currentAimTarget.dirX : throwReq.dirX;
        const tz = currentAimTarget ? currentAimTarget.dirZ : throwReq.dirZ;
        if (throwBoomerang(boomerang, player, tx, tz)) {
          currentAimTarget = null;
          updateBoomerangHud();
        }
      }

      if (invulnTimer > 0) {
        invulnTimer = Math.max(0, invulnTimer - dt);
      }

      // ジャンプ入力・滞空更新（突進してくる敵を飛び越えて回避できる）
      if (jump.activeTimer <= 0 && jump.cooldownTimer > 0) {
        jump.cooldownTimer = Math.max(0, jump.cooldownTimer - dt);
      }
      if (input.consumeJumpRequest() && jump.activeTimer <= 0 && jump.cooldownTimer <= 0) {
        jump.activeTimer = CONFIG.jump.durationSec;
        scene.spawnPickupBurst(player.x, player.y + 0.12, player.z);
      }
      if (jump.activeTimer > 0) {
        jump.activeTimer -= dt;
        if (jump.activeTimer <= 0) {
          jump.activeTimer = 0;
          jump.height = 0;
          jump.cooldownTimer = CONFIG.jump.cooldownSec;
        } else {
          const progress = 1 - jump.activeTimer / CONFIG.jump.durationSec;
          jump.height = Math.sin(progress * Math.PI) * CONFIG.jump.height;
        }
      } else {
        jump.height = 0;
      }

      // クールダウン更新（先に減算してから先行入力をチェック）
      if (dash.activeTimer <= 0 && dash.cooldownTimer > 0) {
        dash.cooldownTimer = Math.max(0, dash.cooldownTimer - dt);
      }

      const startDashFromReq = (req) => {
        dash.activeTimer = CONFIG.dash.durationSec;
        dash.dirX = req.dirX;
        dash.dirZ = req.dirZ;
        dash.buffered = null;
        player.facingAngle = Math.atan2(dash.dirX, dash.dirZ);
        scene.spawnPickupBurst(player.x, player.y + 0.18, player.z);
        // カーソル追従ダッシュが実際に開始した瞬間だけ古い目標を抑制
        if (req.fromFollowClick) {
          input.suppressFollowAtCursor(req.clientX, req.clientY);
        }
      };

      // ダッシュ入力の消費（回復完了0.20秒以内なら1件だけ先行予約）
      const dashReq = input.consumeDashRequest(player, scene);
      if (dashReq) {
        if (dash.activeTimer <= 0 && dash.cooldownTimer <= 0) {
          startDashFromReq(dashReq);
        } else if (
          dash.activeTimer <= 0 &&
          dash.cooldownTimer <= CONFIG.dash.bufferWindowSec &&
          !dash.buffered
        ) {
          dash.buffered = {
            dirX: dashReq.dirX,
            dirZ: dashReq.dirZ,
            fromFollowClick: Boolean(dashReq.fromFollowClick),
            clientX: dashReq.clientX,
            clientY: dashReq.clientY,
          };
        }
      }

      // 先行入力の発動
      if (dash.activeTimer <= 0 && dash.cooldownTimer <= 0 && dash.buffered) {
        startDashFromReq(dash.buffered);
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

      // 敵AIを更新（現在のパワー状態を渡し、効果中の復帰は逃走状態にする）
      const isPoweredNow = powerTimer > 0;
      for (const enemy of enemies) {
        updateEnemy(enemy, player, dt, flowerOccluders, Math.random, isPoweredNow);
      }

      // ブーメラン飛行更新（往復どちらも同じ高さの敵を2秒足止め、手元に戻ったら即再投擲可）
      const boomRes = updateBoomerang(boomerang, player, enemies, dt);
      if (boomRes.returned) {
        updateBoomerangHud();
      }
      for (const stunnedEnemy of boomRes.hitEnemies) {
        scene.spawnPickupBurst(stunnedEnemy.x, stunnedEnemy.y + 0.5, stunnedEnemy.z);
      }

      // サブステップ移動
      const totalDist = Math.hypot(totalMoveX, totalMoveZ);
      const steps = Math.max(1, Math.ceil(totalDist / CONFIG.dash.maxSubstepDist));
      const sx = totalMoveX / steps;
      const sz = totalMoveZ / steps;

      let clearedNow = false;
      let hitEnemy = null;
      for (let i = 0; i < steps; i++) {
        const res = stepPlayerAndCheck(sx, sz, !isDashing);
        if (res.cleared) {
          clearedNow = true;
          break;
        }
        if (res.hitEnemy) {
          hitEnemy = res.hitEnemy;
          break;
        }
      }

      if (clearedNow || remainingCount <= 0) {
        finishGameClear();
      } else if (hitEnemy) {
        triggerGameOver(hitEnemy);
      }

      updateDashHud();
      updateJumpHud();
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
      boomerang,
      aimTarget: currentAimTarget,
      enemies,
      remainingCount,
      bridgeTargetOpacity,
      isMoving,
      moveSpeedRatio,
      isDashing,
      jumpHeight: jump.height,
      invulnTimer,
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
