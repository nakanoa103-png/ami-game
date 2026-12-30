/**
 * 空とぶモグの光の庭 — 敵キャラクターAI（STEP 2）
 * - ヤリの実（小型・直進型・速度0.95）
 * - ワタの実（大型・気まぐれ型・速度0.80）
 * Three.js / DOM 非依存のため Node.js で単体検証できます。
 */
import { CONFIG } from './config.js';
import {
  LAYER_GROUND,
  LAYER_BRIDGE,
  getSurfaceHeight,
  resolvePlayerMove,
  canEnemySeePlayer,
  getFlowerOccluders,
  areOnConnectedSurface,
  pickFarthestRespawnPoint,
  getStageConfig,
} from './stage.js';

// 庭園の巡回用ノードグラフ（外周4隅 + 各辺の中央 + 橋の中央）
const NODES = {
  NW: { id: 'NW', x: -10, z: -10, layer: LAYER_GROUND, neighbors: ['N', 'W'] },
  N:  { id: 'N',  x: 0,   z: -10, layer: LAYER_GROUND, neighbors: ['NW', 'NE', 'S'] }, // N -> S は下道直進
  NE: { id: 'NE', x: 10,  z: -10, layer: LAYER_GROUND, neighbors: ['N', 'E'] },
  E:  { id: 'E',  x: 10,  z: 0,   layer: LAYER_GROUND, neighbors: ['NE', 'SE', 'W_BRIDGE'] },
  SE: { id: 'SE', x: 10,  z: 10,  layer: LAYER_GROUND, neighbors: ['E', 'S'] },
  S:  { id: 'S',  x: 0,   z: 10,  layer: LAYER_GROUND, neighbors: ['SE', 'SW', 'N'] },
  SW: { id: 'SW', x: -10, z: 10,  layer: LAYER_GROUND, neighbors: ['S', 'W'] },
  W:  { id: 'W',  x: -10, z: 0,   layer: LAYER_GROUND, neighbors: ['SW', 'NW', 'E_BRIDGE'] },
  W_BRIDGE: { id: 'W_BRIDGE', x: -10, z: 0, layer: LAYER_BRIDGE, virtual: true, alias: 'W' },
  E_BRIDGE: { id: 'E_BRIDGE', x: 10,  z: 0, layer: LAYER_BRIDGE, virtual: true, alias: 'E' },
};

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function getNodeById(id) {
  const n = NODES[id];
  if (n && n.virtual && n.alias) return NODES[n.alias];
  return n;
}

function findNearestNode(x, z) {
  let best = null;
  let bestDistSq = Infinity;
  for (const key of ['NW', 'N', 'NE', 'E', 'SE', 'S', 'SW', 'W']) {
    const node = NODES[key];
    const dSq = (x - node.x) ** 2 + (z - node.z) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = node;
    }
  }
  return best;
}

function chooseNextPatrolNode(enemy, currentNode, rng = Math.random) {
  const candidates = currentNode.neighbors.map((id) => getNodeById(id)).filter(Boolean);
  const nonBack = candidates.filter((n) => n.id !== enemy.prevNodeId);
  const pool = nonBack.length > 0 ? nonBack : candidates;

  if (enemy.behavior === 'whimsical') {
    // 気まぐれ型：分岐では一定確率で寄り道方向を選ぶ
    if (pool.length > 1 && rng() < (enemy.detourChance || 0.42)) {
      return pool[Math.floor(rng() * pool.length)];
    }
    return pool[Math.floor(rng() * pool.length)];
  }

  // 直進型：外周をテンポよく巡回し、時々下道や橋も直線的に横切る
  const preferred = pool.find((n) => n.id === 'N' || n.id === 'E' || n.id === 'S' || n.id === 'W');
  if (currentNode.id === 'W' && rng() < 0.35) return NODES.E;
  if (currentNode.id === 'E' && rng() < 0.35) return NODES.W;
  if (currentNode.id === 'N' && rng() < 0.35) return NODES.S;
  if (currentNode.id === 'S' && rng() < 0.35) return NODES.N;
  return nonBack[0] || preferred || pool[0];
}

function createEnemyInstance(spec, initialTargetNodeId, initialPrevNodeId) {
  const { x, z, layer, facingAngle } = spec.spawn;
  return {
    id: spec.id,
    name: spec.name,
    behavior: spec.behavior,
    speedMultiplier: spec.speedMultiplier,
    wallRadius: spec.wallRadius,
    hitRadius: spec.hitRadius,
    detourChance: spec.detourChance || 0,
    hoverAmp: spec.hoverAmp,
    hoverSpeed: spec.hoverSpeed,

    x,
    z,
    y: getSurfaceHeight(x, z, layer),
    layer,
    facingAngle,

    aiState: 'patrol', // 'patrol' | 'alert' | 'chase' | 'search' | 'frightened' | 'eaten' | 'respawning'
    alertTimer: 0,
    lostTimer: 0,
    respawnTimer: 0,
    stunTimer: 0,
    lastSeenX: x,
    lastSeenZ: z,
    lastSeenLayer: layer,
    // 高速型の直線突進予告＆ロック用
    chargeTelegraphTimer: 0,
    chargeTelegraphLen: 0,
    chargeLockTimer: 0,
    chargeDirX: 0,
    chargeDirZ: 0,

    // 巡回用
    prevNodeId: initialPrevNodeId,
    targetNodeId: initialTargetNodeId,
    laneOffset: 0,       // 大型は道の中央固定にせず、左右へゆらゆら寄る
    laneOffsetTarget: 0,
    laneOffsetTimer: 1.5,
  };
}

/**
 * 1面の敵2体（ヤリの実・ワタの実）を生成する。
 */
export function createStage1Enemies() {
  const spear = createEnemyInstance(CONFIG.enemies.spear, 'N', 'NW');
  const fluff = createEnemyInstance(CONFIG.enemies.fluff, 'E', 'NE');
  fluff.laneOffset = 0.38;
  fluff.laneOffsetTarget = 0.38;
  return [spear, fluff];
}

/**
 * STEP 5 登場予定：高速型（ハヤテの実、速度1.25・急旋回が苦手）
 */
export function createSpeederEnemy() {
  const e = createEnemyInstance(CONFIG.enemies.speeder, 'NW', 'W');
  e.maxTurnRateRadPerSec = CONFIG.enemies.speeder.maxTurnRateRadPerSec;
  return e;
}

/**
 * STEP 5 登場予定：先回り型（ヨミの実、速度0.60・合流地点を狙う）
 */
export function createAmbusherEnemy() {
  const e = createEnemyInstance(CONFIG.enemies.ambusher, 'S', 'N');
  e.leadDistance = CONFIG.enemies.ambusher.leadDistance;
  return e;
}

/**
 * 指定面（1〜3）の敵編成を生成する。
 * - 1面：ヤリの実・ワタの実
 * - 2面：＋ハヤテの実（高速型・急カーブ減速）
 * - 3面：＋ヨミの実（先回り型・合流地点狙い）
 */
export function createEnemiesForStage(stageNumber = 1) {
  const sc = getStageConfig(stageNumber);
  const ids = sc && Array.isArray(sc.enemies) ? sc.enemies : ['spear', 'fluff'];
  const list = [];
  for (const id of ids) {
    if (id === 'spear') {
      list.push(createEnemyInstance(CONFIG.enemies.spear, 'N', 'NW'));
    } else if (id === 'fluff') {
      const fluff = createEnemyInstance(CONFIG.enemies.fluff, 'E', 'NE');
      fluff.laneOffset = 0.38;
      fluff.laneOffsetTarget = 0.38;
      list.push(fluff);
    } else if (id === 'speeder') {
      list.push(createSpeederEnemy());
    } else if (id === 'ambusher') {
      list.push(createAmbusherEnemy());
    }
  }
  return list;
}

/**
 * 目標座標へ障害物・道幅に沿って1ステップ移動する。
 */
function moveEnemyToward(enemy, targetX, targetZ, speed, dt) {
  const dx = targetX - enemy.x;
  const dz = targetZ - enemy.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.04) return false;

  const step = Math.min(dist, speed * dt);
  const mx = (dx / dist) * step;
  const mz = (dz / dist) * step;

  const resolved = resolvePlayerMove(enemy, mx, mz, enemy.wallRadius);
  enemy.x = resolved.x;
  enemy.z = resolved.z;
  enemy.y = resolved.y;
  enemy.layer = resolved.layer;

  const targetAngle = Math.atan2(dx, dz);
  const turnT = 1 - Math.exp(-CONFIG.enemyCommon.turnLerp * dt);
  enemy.facingAngle = lerpAngle(enemy.facingAngle, targetAngle, turnT);
  return true;
}

/**
 * ハヤテの実の予告・突進状態をすべて解除する（パワー餌・足止め・捕食・復帰時に必ず呼ぶ）。
 */
export function clearChargeState(enemy) {
  enemy.chargeTelegraphTimer = 0;
  enemy.chargeTelegraphLen = 0;
  enemy.chargeLockTimer = 0;
  enemy.chargeDirX = 0;
  enemy.chargeDirZ = 0;
}

/**
 * 突進方向へ壁に突き抜けない範囲の予告線長さを計算する。
 */
function computeChargePreviewLength(enemy, dirX, dirZ, maxLen) {
  const step = 0.25;
  let sx = enemy.x;
  let sz = enemy.z;
  let sl = enemy.layer;
  let len = 0;
  const maxSteps = Math.ceil(maxLen / step);
  for (let i = 0; i < maxSteps; i++) {
    const res = resolvePlayerMove(
      { x: sx, z: sz, y: getSurfaceHeight(sx, sz, sl), layer: sl },
      dirX * step,
      dirZ * step,
      enemy.wallRadius
    );
    const moved = Math.hypot(res.x - sx, res.z - sz);
    sx = res.x;
    sz = res.z;
    sl = res.layer;
    len += moved;
    if (moved < step * 0.45) break;
  }
  return Math.max(0.6, Math.min(maxLen, len));
}

/**
 * パワー餌を食べた瞬間に敵を逃げ状態にする（既に食べられている敵はそのまま）。
 * 予告中・突進中でも即座に解除する。
 */
export function frightenEnemy(enemy) {
  clearChargeState(enemy);
  if (enemy.aiState === 'eaten' || enemy.aiState === 'respawning') return;
  enemy.aiState = 'frightened';
  enemy.alertTimer = 0;
  enemy.lostTimer = 0;
}

/**
 * パワー効果中に敵を食べたときの処理。
 */
export function markEnemyEaten(enemy) {
  clearChargeState(enemy);
  enemy.aiState = 'eaten';
  enemy.alertTimer = 0;
  enemy.lostTimer = 0;
  enemy.respawnTimer = 0;
}

/**
 * パワー効果終了時の復帰処理。
 * - eaten の敵はモグから離れた安全な場所で予告表示してから復帰
 * - frightened の敵は巡回へ戻る（古い突進は再開しない）
 */
export function endPowerForEnemy(enemy, player) {
  clearChargeState(enemy);
  if (enemy.aiState === 'eaten') {
    const spot = pickFarthestRespawnPoint(player);
    enemy.x = spot.x;
    enemy.z = spot.z;
    enemy.y = spot.y;
    enemy.layer = spot.layer;
    enemy.aiState = 'respawning';
    enemy.respawnTimer = CONFIG.power.respawnTelegraphSec;
    const nearest = findNearestNode(enemy.x, enemy.z);
    enemy.prevNodeId = null;
    enemy.targetNodeId = nearest.id;
  } else if (enemy.aiState === 'frightened') {
    enemy.aiState = 'patrol';
    const nearest = findNearestNode(enemy.x, enemy.z);
    enemy.prevNodeId = null;
    enemy.targetNodeId = nearest.id;
  }
}

/**
 * 敵1体のAIを1フレーム進める。
 * 優先順位：eaten -> respawning -> stunTimer -> frightened（全4種共通で逃走） -> 各タイプの通常AI
 */
export function updateEnemy(
  enemy,
  player,
  dt,
  occluders = getFlowerOccluders(),
  rng = Math.random,
  isPowered = false
) {
  if (enemy.aiState === 'eaten') {
    return;
  }

  if (enemy.aiState === 'respawning') {
    enemy.respawnTimer -= dt;
    if (enemy.respawnTimer <= 0) {
      enemy.respawnTimer = 0;
      clearChargeState(enemy);
      enemy.aiState = isPowered ? 'frightened' : 'patrol';
    }
    return;
  }

  // 足止め中（ブーメラン命中）：予告・突進を中断し、その場で停止（通常接触死亡は維持）
  if (enemy.stunTimer > 0) {
    clearChargeState(enemy);
    enemy.stunTimer = Math.max(0, enemy.stunTimer - dt);
    if (enemy.stunTimer === 0 && isPowered) {
      enemy.aiState = 'frightened';
    }
    return;
  }

  const speed = CONFIG.player.moveSpeed * enemy.speedMultiplier;

  // 【最優先】逃げ状態：ヤリ・ワタ・ハヤテ・ヨミの全4種ともモグから逃げる
  if (enemy.aiState === 'frightened') {
    clearChargeState(enemy);
    const fleeSpeed = speed * CONFIG.power.fleeSpeedMultiplier;
    const dx = enemy.x - player.x;
    const dz = enemy.z - player.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.05) {
      const fx = enemy.x + (dx / dist) * 4.5;
      const fz = enemy.z + (dz / dist) * 4.5;
      const beforeX = enemy.x;
      const beforeZ = enemy.z;
      moveEnemyToward(enemy, fx, fz, fleeSpeed, dt);
      if (Math.hypot(enemy.x - beforeX, enemy.z - beforeZ) < fleeSpeed * dt * 0.25) {
        let bestNode = null;
        let bestD = -1;
        for (const key of ['NW', 'N', 'NE', 'E', 'SE', 'S', 'SW', 'W']) {
          const n = NODES[key];
          const nd = (n.x - player.x) ** 2 + (n.z - player.z) ** 2;
          if (nd > bestD) {
            bestD = nd;
            bestNode = n;
          }
        }
        if (bestNode) {
          moveEnemyToward(enemy, bestNode.x, bestNode.z, fleeSpeed, dt);
        }
      }
    }
    return;
  }

  // 高速型（ハヤテの実）：0.30秒の身構え予告（方向固定）-> 0.65秒の1.18倍直進
  if (enemy.behavior === 'speeder') {
    const spec = CONFIG.enemies.speeder;

    // 1) 身構え予告中：その場で停止して赤点滅＋矢印予告線を表示（方向は変更しない）
    if (enemy.chargeTelegraphTimer > 0) {
      enemy.chargeTelegraphTimer = Math.max(0, enemy.chargeTelegraphTimer - dt);
      enemy.facingAngle = Math.atan2(enemy.chargeDirX, enemy.chargeDirZ);
      enemy.currentSpeedRatio = 0;
      if (enemy.chargeTelegraphTimer <= 1e-6) {
        enemy.chargeTelegraphTimer = 0;
        enemy.chargeTelegraphLen = 0;
        enemy.chargeLockTimer = spec.chargeLockDurationSec;
      }
      return;
    }

    // 2) 直進突進中：予告どおりの方向へ1.18倍で直進（飛び越えられてもそのまま通り過ぎる）
    if (enemy.chargeLockTimer > 0) {
      enemy.chargeLockTimer = Math.max(0, enemy.chargeLockTimer - dt);
      const prevX = enemy.x;
      const prevZ = enemy.z;
      const resolved = resolvePlayerMove(
        enemy,
        enemy.chargeDirX * speed * dt,
        enemy.chargeDirZ * speed * dt,
        enemy.wallRadius
      );
      enemy.x = resolved.x;
      enemy.z = resolved.z;
      enemy.y = resolved.y;
      enemy.layer = resolved.layer;
      enemy.currentSpeedRatio = 1.0;
      if (Math.hypot(enemy.x - prevX, enemy.z - prevZ) < speed * dt * 0.25) {
        clearChargeState(enemy);
      }
      return;
    }

    // 3) 視界内の正面5.8以内でモグを発見したら予告開始（方向を一度だけ固定）
    const canSee = canEnemySeePlayer(enemy, player, occluders);
    const distToPlayer = Math.hypot(player.x - enemy.x, player.z - enemy.z);
    if (canSee && distToPlayer <= spec.chargeLockDist && distToPlayer > 0.2) {
      enemy.chargeDirX = (player.x - enemy.x) / distToPlayer;
      enemy.chargeDirZ = (player.z - enemy.z) / distToPlayer;
      enemy.facingAngle = Math.atan2(enemy.chargeDirX, enemy.chargeDirZ);
      enemy.chargeTelegraphTimer = spec.chargeTelegraphSec;
      enemy.chargeTelegraphLen = computeChargePreviewLength(
        enemy,
        enemy.chargeDirX,
        enemy.chargeDirZ,
        spec.chargeTelegraphMaxLen
      );
      enemy.currentSpeedRatio = 0;
      return;
    }

    // 4) 通常巡回・追跡（急カーブでは減速して旋回）
    const tx = canSee ? player.x : (getNodeById(enemy.targetNodeId)?.x ?? enemy.x);
    const tz = canSee ? player.z : (getNodeById(enemy.targetNodeId)?.z ?? enemy.z);
    if (!canSee && Math.hypot(tx - enemy.x, tz - enemy.z) < 0.85) {
      const targetNode = getNodeById(enemy.targetNodeId) || findNearestNode(enemy.x, enemy.z);
      const next = chooseNextPatrolNode(enemy, targetNode, rng);
      enemy.prevNodeId = enemy.targetNodeId;
      enemy.targetNodeId = next.id;
    }

    const desiredAngle = Math.atan2(tx - enemy.x, tz - enemy.z);
    let diff = ((desiredAngle - enemy.facingAngle + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    const absDiff = Math.abs(diff);

    const startRad = (spec.brakeStartAngleDeg * Math.PI) / 180;
    const fullRad = (spec.brakeFullAngleDeg * Math.PI) / 180;
    const brakeT = Math.max(0, Math.min(1, (absDiff - startRad) / Math.max(0.01, fullRad - startRad)));
    const speedRatio = 1 - brakeT * (1 - spec.minCornerSpeedRatio);
    const currentSpeed = speed * speedRatio;

    const turnRate = (enemy.maxTurnRateRadPerSec || spec.maxTurnRateRadPerSec) * (1 + brakeT * (spec.cornerTurnBoost - 1));
    const maxTurn = turnRate * dt;
    enemy.facingAngle += Math.max(-maxTurn, Math.min(maxTurn, diff));

    const mx = Math.sin(enemy.facingAngle) * currentSpeed * dt;
    const mz = Math.cos(enemy.facingAngle) * currentSpeed * dt;
    const resolved = resolvePlayerMove(enemy, mx, mz, enemy.wallRadius);
    enemy.x = resolved.x;
    enemy.z = resolved.z;
    enemy.y = resolved.y;
    enemy.layer = resolved.layer;
    enemy.currentSpeedRatio = speedRatio;
    return;
  }

  // 先回り型（ヨミの実）：速度0.60・モグの進行方向先の合流地点を狙う
  if (enemy.behavior === 'ambusher') {
    const lead = enemy.leadDistance || 4.2;
    const aimX = player.x + Math.sin(player.facingAngle || 0) * lead;
    const aimZ = player.z + Math.cos(player.facingAngle || 0) * lead;
    moveEnemyToward(enemy, aimX, aimZ, speed, dt);
    return;
  }

  const canSee = canEnemySeePlayer(enemy, player, occluders);

  // ワタの実の巡回中レーンゆらぎ（中央固定を避ける）
  if (enemy.behavior === 'whimsical') {
    enemy.laneOffsetTimer -= dt;
    if (enemy.laneOffsetTimer <= 0) {
      enemy.laneOffsetTimer = 1.6 + rng() * 1.4;
      enemy.laneOffsetTarget = (rng() * 2 - 1) * 0.58;
    }
    enemy.laneOffset += (enemy.laneOffsetTarget - enemy.laneOffset) * Math.min(1, dt * 1.8);
  }

  // 発見判定
  if (enemy.aiState === 'patrol') {
    if (canSee) {
      enemy.aiState = 'alert';
      enemy.alertTimer = CONFIG.enemyCommon.alertDurationSec;
      enemy.lastSeenX = player.x;
      enemy.lastSeenZ = player.z;
      enemy.lastSeenLayer = player.layer;
      enemy.facingAngle = Math.atan2(player.x - enemy.x, player.z - enemy.z);
      return;
    }
  } else if (enemy.aiState === 'alert') {
    if (canSee) {
      enemy.lastSeenX = player.x;
      enemy.lastSeenZ = player.z;
      enemy.lastSeenLayer = player.layer;
      enemy.facingAngle = Math.atan2(player.x - enemy.x, player.z - enemy.z);
    }
    enemy.alertTimer -= dt;
    if (enemy.alertTimer <= 0) {
      enemy.aiState = canSee ? 'chase' : 'search';
      enemy.lostTimer = 0;
    }
    return;
  } else if (enemy.aiState === 'chase') {
    if (canSee) {
      enemy.lastSeenX = player.x;
      enemy.lastSeenZ = player.z;
      enemy.lastSeenLayer = player.layer;
      enemy.lostTimer = 0;
      moveEnemyToward(enemy, player.x, player.z, speed, dt);
      return;
    } else {
      enemy.aiState = 'search';
      enemy.lostTimer = 0;
    }
  } else if (enemy.aiState === 'search') {
    if (canSee) {
      enemy.aiState = 'chase';
      enemy.lastSeenX = player.x;
      enemy.lastSeenZ = player.z;
      enemy.lastSeenLayer = player.layer;
      enemy.lostTimer = 0;
      moveEnemyToward(enemy, player.x, player.z, speed, dt);
      return;
    }

    enemy.lostTimer += dt;
    const distToLast = Math.hypot(enemy.lastSeenX - enemy.x, enemy.lastSeenZ - enemy.z);
    if (areOnConnectedSurface(enemy, { x: enemy.lastSeenX, z: enemy.lastSeenZ, y: getSurfaceHeight(enemy.lastSeenX, enemy.lastSeenZ, enemy.lastSeenLayer), layer: enemy.lastSeenLayer }) && distToLast > 0.35) {
      moveEnemyToward(enemy, enemy.lastSeenX, enemy.lastSeenZ, speed, dt);
    } else {
      // 最後に見た地点できょろきょろする
      enemy.facingAngle += Math.sin(enemy.lostTimer * 5.2) * dt * 2.1;
    }

    if (enemy.lostTimer >= CONFIG.enemyCommon.lostMemorySec) {
      enemy.aiState = 'patrol';
      enemy.lostTimer = 0;
      const nearest = findNearestNode(enemy.x, enemy.z);
      enemy.prevNodeId = null;
      enemy.targetNodeId = nearest.id;
    }
    return;
  }

  // 巡回行動（ノードに沿って移動）
  const targetNode = getNodeById(enemy.targetNodeId) || findNearestNode(enemy.x, enemy.z);
  let tx = targetNode.x;
  let tz = targetNode.z;

  // ワタの実：進行方向に対して横方向へオフセットして中央固定を避ける
  if (enemy.behavior === 'whimsical') {
    const dx = targetNode.x - enemy.x;
    const dz = targetNode.z - enemy.z;
    if (Math.abs(dx) > Math.abs(dz)) {
      tz += enemy.laneOffset;
    } else {
      tx += enemy.laneOffset;
    }
  }

  const dist = Math.hypot(targetNode.x - enemy.x, targetNode.z - enemy.z);
  if (dist < 0.72) {
    const prev = enemy.targetNodeId;
    const next = chooseNextPatrolNode(enemy, targetNode, rng);
    enemy.prevNodeId = prev;
    enemy.targetNodeId = next.id;
  } else {
    moveEnemyToward(enemy, tx, tz, speed, dt);
  }
}
