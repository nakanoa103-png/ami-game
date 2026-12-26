/**
 * 空とぶモグの光の庭 — 木の葉のブーメラン（STEP 4）
 * - レア装備：入手後は手元に戻るたびに即座に何度でも投げられる（飛行中の重複投擲は禁止）
 * - 往路は直進し、壁または射程で折り返す
 * - 復路はモグの現在位置（橋・坂・ダッシュ後を含む）を必ず追い、手元に戻る
 * - 往復どちらでも同じ高さ・接続路面の敵に当たれば 2.0 秒間足止め（無得点、接触死亡は通常通り）
 * Three.js / DOM 非依存のため Node.js で単体検証できます。
 */
import { CONFIG } from './config.js';
import {
  getSurfaceHeight,
  resolvePlayerMove,
  areOnConnectedSurface,
} from './stage.js';

export const BOOM_STATE_NONE = 'none';         // 未入手
export const BOOM_STATE_READY = 'ready';       // 投げられる
export const BOOM_STATE_FLYING = 'flying';     // 飛行中

export function createBoomerangState({ forceSpawn = false, rng = Math.random } = {}) {
  const B = CONFIG.boomerang;
  const shouldSpawn = forceSpawn || B.forceSpawnForTest || rng() < B.spawnChance;
  const p = B.pickupPos;

  return {
    // 状態: 'none' | 'ready' | 'flying'
    status: BOOM_STATE_NONE,
    phase: 'outbound', // 'outbound' | 'returning'
    spinAngle: 0,

    // フィールド上のレア出現アイテム
    pickup: {
      active: shouldSpawn,
      collected: false,
      x: p.x,
      z: p.z,
      y: getSurfaceHeight(p.x, p.z, p.layer) + 0.52,
      layer: p.layer,
    },

    // 飛行中の位置・方向
    x: p.x,
    z: p.z,
    y: 0,
    layer: p.layer,
    dirX: 0,
    dirZ: -1,
    traveledDist: 0,
    hitEnemyIdsThisPhase: new Set(),
  };
}

/**
 * HUD表示用の3状態ラベルを返す。
 */
export function getBoomerangStatusLabel(boom) {
  if (boom.status === BOOM_STATE_READY) return '投げられる';
  if (boom.status === BOOM_STATE_FLYING) return '飛行中';
  return '未入手';
}

/**
 * モグが下道にある木の葉のブーメランを取得したか判定する。
 */
export function tryPickupBoomerang(boom, player) {
  if (boom.status !== BOOM_STATE_NONE) return false;
  const pk = boom.pickup;
  if (!pk.active || pk.collected) return false;
  if (pk.layer !== player.layer) return false;

  const dx = player.x - pk.x;
  const dz = player.z - pk.z;
  const r = CONFIG.boomerang.pickupRadius;
  if (dx * dx + dz * dz <= r * r) {
    pk.collected = true;
    pk.active = false;
    boom.status = BOOM_STATE_READY;
    return true;
  }
  return false;
}

/**
 * ブーメランを投げる（未入手 or 飛行中は無視して重複投擲を完全に防ぐ）。
 */
export function throwBoomerang(boom, player, dirX, dirZ) {
  if (boom.status !== BOOM_STATE_READY) return false;

  const len = Math.hypot(dirX, dirZ);
  let nx = Math.sin(player.facingAngle);
  let nz = Math.cos(player.facingAngle);
  if (len > 1e-4) {
    nx = dirX / len;
    nz = dirZ / len;
  }

  boom.status = BOOM_STATE_FLYING;
  boom.phase = 'outbound';
  boom.x = player.x;
  boom.z = player.z;
  boom.y = player.y + 0.55;
  boom.layer = player.layer;
  boom.dirX = nx;
  boom.dirZ = nz;
  boom.traveledDist = 0;
  boom.hitEnemyIdsThisPhase = new Set();
  return true;
}

/**
 * 飛行中のブーメランを1フレーム進める。
 * 命中した敵の配列を返す（足止めのみ、得点0）。
 */
export function updateBoomerang(boom, player, enemies, dt) {
  if (boom.status !== BOOM_STATE_FLYING) {
    return { hitEnemies: [], returned: false };
  }

  const B = CONFIG.boomerang;
  const totalDist = B.speed * dt;
  const steps = Math.max(1, Math.ceil(totalDist / B.maxFlightSubstep));
  const stepDist = totalDist / steps;

  const hitEnemies = [];
  let returned = false;
  boom.spinAngle += dt * 18.0;

  for (let i = 0; i < steps; i++) {
    if (boom.phase === 'outbound') {
      const prevX = boom.x;
      const prevZ = boom.z;
      const resolved = resolvePlayerMove(
        { x: boom.x, z: boom.z, y: getSurfaceHeight(boom.x, boom.z, boom.layer), layer: boom.layer },
        boom.dirX * stepDist,
        boom.dirZ * stepDist,
        0.24
      );
      const moved = Math.hypot(resolved.x - prevX, resolved.z - prevZ);
      boom.x = resolved.x;
      boom.z = resolved.z;
      boom.layer = resolved.layer;
      boom.y = resolved.y + 0.55;
      boom.traveledDist += moved;

      // 壁に当たった or 射程上限で折り返し（復路は新たに敵に命中可能）
      if (moved < stepDist * 0.4 || boom.traveledDist >= B.maxRange) {
        boom.phase = 'returning';
        boom.hitEnemyIdsThisPhase = new Set();
      }
    } else {
      // 復路：モグの現在位置（ダッシュ・坂・橋を問わず）をまっすぐ追いかける
      const dx = player.x - boom.x;
      const dz = player.z - boom.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= Math.max(B.catchRadius, stepDist)) {
        boom.x = player.x;
        boom.z = player.z;
        boom.y = player.y + 0.55;
        boom.layer = player.layer;
        boom.status = BOOM_STATE_READY;
        boom.phase = 'outbound';
        returned = true;
        break;
      }

      boom.dirX = dx / dist;
      boom.dirZ = dz / dist;
      boom.x += boom.dirX * stepDist;
      boom.z += boom.dirZ * stepDist;
      // 橋を渡っていても消えず、高さは滑らかにモグへ合わせる
      boom.y += (player.y + 0.55 - boom.y) * Math.min(1, 0.25);
      boom.layer = dist < 2.2 ? player.layer : boom.layer;
    }

    // 敵との命中判定（同じ高さ・接続路面のみ、無得点で2秒足止め）
    const boomSurface = { x: boom.x, z: boom.z, y: boom.y - 0.55, layer: boom.layer };
    for (const enemy of enemies) {
      if (enemy.aiState === 'eaten' || enemy.aiState === 'respawning') continue;
      if (boom.hitEnemyIdsThisPhase.has(enemy.id)) continue;
      if (!areOnConnectedSurface(boomSurface, enemy)) continue;

      const edx = enemy.x - boom.x;
      const edz = enemy.z - boom.z;
      const r = B.hitRadius + enemy.hitRadius;
      if (edx * edx + edz * edz <= r * r) {
        boom.hitEnemyIdsThisPhase.add(enemy.id);
        enemy.stunTimer = Math.max(enemy.stunTimer || 0, B.stunDurationSec);
        hitEnemies.push(enemy);
      }
    }
  }

  return { hitEnemies, returned };
}
