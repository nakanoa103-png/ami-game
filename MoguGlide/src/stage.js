/**
 * 空とぶモグの光の庭 — ステージ幾何・高さ・移動制限・ドット配置
 * Three.js や DOM に依存しない純粋ロジックなので、Node.js で単体検証できます。
 */
import { CONFIG } from './config.js';

const S = CONFIG.stage;

export const LAYER_GROUND = 'ground';
export const LAYER_BRIDGE = 'bridge';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep01(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * 橋・坂レイヤー上の X 座標から路面高さを返す。
 */
export function getBridgeHeight(x) {
  const ax = Math.abs(x);
  if (ax <= S.bridgeFlatHalfX) {
    return S.bridgeHeight;
  }
  if (ax >= S.bridgeEndX) {
    return 0;
  }
  const t = (S.bridgeEndX - ax) / (S.bridgeEndX - S.bridgeFlatHalfX);
  return S.bridgeHeight * smoothstep01(t);
}

/**
 * 指定座標とレイヤーからワールドの床面 Y 座標を返す。
 */
export function getSurfaceHeight(x, z, layer) {
  if (layer === LAYER_BRIDGE) {
    return getBridgeHeight(x);
  }
  return 0;
}

/**
 * 地面レイヤーで歩ける矩形領域一覧を返す（内側の空き芝生を避ける構造）。
 * playerRadius 分だけ内側に収めてある。
 */
export function getGroundWalkRects(r) {
  const hw = S.pathHalfWidth - r;
  const rx = S.ringCenterX;
  const rz = S.ringCenterZ;
  const outerX = rx + hw;
  const outerZ = rz + hw;
  const innerX = rx - hw;
  const innerZ = rz - hw;

  return [
    // 北外周
    { minX: -outerX, maxX: outerX, minZ: -outerZ, maxZ: -innerZ },
    // 南外周
    { minX: -outerX, maxX: outerX, minZ: innerZ, maxZ: outerZ },
    // 西外周
    { minX: -outerX, maxX: -innerX, minZ: -outerZ, maxZ: outerZ },
    // 東外周
    { minX: innerX, maxX: outerX, minZ: -outerZ, maxZ: outerZ },
    // 中央の南北下道（北外周〜南外周にシームレス接続）
    { minX: -hw, maxX: hw, minZ: -outerZ, maxZ: outerZ },
  ];
}

function closestPointInRect(x, z, rect) {
  const cx = clamp(x, rect.minX, rect.maxX);
  const cz = clamp(z, rect.minZ, rect.maxZ);
  const dx = x - cx;
  const dz = z - cz;
  return { x: cx, z: cz, distSq: dx * dx + dz * dz };
}

function isInsideAnyRect(x, z, rects) {
  for (const rect of rects) {
    if (x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ) {
      return true;
    }
  }
  return false;
}

/**
 * プレイヤーの移動をステージ幾何に沿って解決する。
 * - 'bridge' レイヤー上では下道に落ちない・吸い寄せられない。
 * - 'ground' レイヤー上では下道から橋に飛び乗らない。
 * - 外周と橋の端（x = ±bridgeEndX, |z| <= bridgeHalfWidth）でのみ滑らかに遷移する。
 */
function resolveSingleMove(state, moveX, moveZ, radius) {
  const bridgeMaxZ = S.bridgeHalfWidth - radius;
  const rampEndX = S.bridgeEndX; // 8.4

  let x = state.x + moveX;
  let z = state.z + moveZ;
  let layer = state.layer;

  if (layer === LAYER_BRIDGE) {
    // 橋・坂の幅から出ないように手すり側で制限
    z = clamp(z, -bridgeMaxZ, bridgeMaxZ);

    // 両端（外周の内縁）まで出たら地面レイヤーへ遷移
    if (Math.abs(x) > rampEndX) {
      layer = LAYER_GROUND;
      const rects = getGroundWalkRects(radius);
      if (!isInsideAnyRect(x, z, rects)) {
        let best = null;
        for (const rect of rects) {
          const cand = closestPointInRect(x, z, rect);
          if (!best || cand.distSq < best.distSq) {
            best = cand;
          }
        }
        x = best.x;
        z = best.z;
      }
    }
  } else {
    // 地面レイヤー：外周の西・東から坂の入口へ入った場合のみ橋へ遷移
    // 外周の歩ける範囲の内縁は ±(rampEndX + radius) = ±8.96 なので、
    // 坂の開口部 (|z| <= bridgeMaxZ) に揃って内側へ踏み出した時点でそのまま坂へ接続する。
    const inRampZ = Math.abs(z) <= bridgeMaxZ;
    const westThreshold = -(rampEndX + radius); // -8.96
    const eastThreshold = rampEndX + radius;    // +8.96
    const inWestMouth = state.x <= -rampEndX + 0.05;
    const inEastMouth = state.x >= rampEndX - 0.05;

    // 坂の入口の角で少しだけズレている場合、内側へ押しているときだけ滑らかに中央寄りへ逃がす
    const nearRampAssistZ = Math.abs(state.z) <= bridgeMaxZ + 0.58;
    const pushingIntoWest = inWestMouth && state.x >= -S.ringCenterX - 1.2 && moveX > 0.001 && Math.abs(moveX) >= Math.abs(moveZ) * 0.45;
    const pushingIntoEast = inEastMouth && state.x <= S.ringCenterX + 1.2 && moveX < -0.001 && Math.abs(moveX) >= Math.abs(moveZ) * 0.45;
    if (!inRampZ && nearRampAssistZ && (pushingIntoWest || pushingIntoEast)) {
      const nudge = Math.min(Math.abs(moveX) * 0.85, Math.abs(z) - bridgeMaxZ + 0.04);
      z -= Math.sign(z) * nudge;
    }

    const inRampZNow = Math.abs(z) <= bridgeMaxZ;
    const movingIntoWestRamp = inRampZNow && inWestMouth && x > westThreshold && x < 0 && moveX > 0;
    const movingIntoEastRamp = inRampZNow && inEastMouth && x < eastThreshold && x > 0 && moveX < 0;

    if (movingIntoWestRamp || movingIntoEastRamp) {
      // x が ±rampEndX を超えるまで地面高さ0のまま開口部を進み、超えたら橋レイヤーへ切替
      z = clamp(z, -bridgeMaxZ, bridgeMaxZ);
      if (movingIntoWestRamp && x >= -rampEndX) {
        layer = LAYER_BRIDGE;
      } else if (movingIntoEastRamp && x <= rampEndX) {
        layer = LAYER_BRIDGE;
      }
    } else {
      const rects = getGroundWalkRects(radius);
      // 坂の開口部の延長（±8.96〜±8.4）も地面から自然に出入りできるようにする
      const rectsWithMouth = inRampZNow
        ? [
            ...rects,
            { minX: westThreshold - 0.1, maxX: -rampEndX + 0.02, minZ: -bridgeMaxZ, maxZ: bridgeMaxZ },
            { minX: rampEndX - 0.02, maxX: eastThreshold + 0.1, minZ: -bridgeMaxZ, maxZ: bridgeMaxZ },
          ]
        : rects;

      if (!isInsideAnyRect(x, z, rectsWithMouth)) {
        // 最も近い歩行可能点へ滑らかに投影（壁ずり）
        let best = null;
        for (const rect of rects) {
          const cand = closestPointInRect(x, z, rect);
          if (!best || cand.distSq < best.distSq) {
            best = cand;
          }
        }
        x = best.x;
        z = best.z;
      } else if (inRampZNow && (inWestMouth || inEastMouth)) {
        // 開口部の中で ±8.4 をまたいだら橋レイヤーへ
        if (x > -rampEndX && x < 0 && inWestMouth) {
          layer = LAYER_BRIDGE;
        } else if (x < rampEndX && x > 0 && inEastMouth) {
          layer = LAYER_BRIDGE;
        }
      }
    }
  }

  return {
    x,
    z,
    y: getSurfaceHeight(x, z, layer),
    layer,
  };
}

/**
 * 公開移動解決関数。
 * options.wallSlide === true（通常移動時）では、斜め入力が壁で片軸だけ止められた場合に
 * 接線方向へ滑らかに速度を維持して移動する（真正面押し時は停止、ダッシュ時は直進ルール維持）。
 */
export function resolvePlayerMove(
  state,
  moveX,
  moveZ,
  radius = CONFIG.player.wallRadius,
  options = {}
) {
  const base = resolveSingleMove(state, moveX, moveZ, radius);
  if (!options.wallSlide) {
    return base;
  }

  const reqLen = Math.hypot(moveX, moveZ);
  if (reqLen < 1e-5) return base;

  const actualX = base.x - state.x;
  const actualZ = base.z - state.z;
  const actualLen = Math.hypot(actualX, actualZ);

  // 十分に進めていればそのまま返す
  if (actualLen >= reqLen * 0.92) {
    return base;
  }

  const minDot = CONFIG.player.cornerSlideMinDot;
  const blockedX = Math.abs(moveX) > 1e-5 && Math.abs(actualX) < Math.abs(moveX) * 0.9;
  const blockedZ = Math.abs(moveZ) > 1e-5 && Math.abs(actualZ) < Math.abs(moveZ) * 0.9;

  let slideCand = null;
  if (blockedZ && !blockedX && Math.abs(moveX) >= reqLen * minDot) {
    slideCand = resolveSingleMove(state, Math.sign(moveX) * reqLen, 0, radius);
  } else if (blockedX && !blockedZ && Math.abs(moveZ) >= reqLen * minDot) {
    slideCand = resolveSingleMove(state, 0, Math.sign(moveZ) * reqLen, radius);
  }

  if (slideCand) {
    const slideLen = Math.hypot(slideCand.x - state.x, slideCand.z - state.z);
    if (slideLen > actualLen + 1e-5) {
      return slideCand;
    }
  }
  return base;
}

/**
 * プレイヤーが橋の下を通っているか（透過すべき度合い 0..1 を返す）。
 */
export function getBridgeOcclusionFactor(x, z, layer) {
  if (layer !== LAYER_GROUND) return 0;
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const f = CONFIG.bridgeFade;
  if (ax > f.triggerHalfX || az > f.triggerHalfZ) return 0;

  const fx = 1 - smoothstep01((ax - 2.0) / Math.max(0.1, f.triggerHalfX - 2.0));
  const fz = 1 - smoothstep01((az - 1.55) / Math.max(0.1, f.triggerHalfZ - 1.55));
  return clamp(fx * fz, 0, 1);
}

/**
 * 指定面（1〜3）の設定を返す。
 */
export function getStageConfig(stageNumber = 1) {
  const list = CONFIG.stages || [];
  const idx = Math.max(0, Math.min(list.length - 1, stageNumber - 1));
  return list[idx] || list[0];
}

/**
 * 北と南に置く大きな花（STEP 2 で視線を遮るランドマーク）の配置。
 * 歩道（外周・下道・橋）に一切干渉しない内庭の芝生上に配置する。
 */
export function buildFlowerPositions(stageNumber = 1) {
  const sc = getStageConfig(stageNumber);
  const fc = sc && sc.flowerColors ? sc.flowerColors : [];
  return [
    // 北側の大きな花（視線遮蔽用メイン）
    { id: 'north-west', x: -4.9, z: -5.1, scale: 1.45, color: fc[0]?.color ?? 0xff7da8, centerColor: fc[0]?.centerColor ?? 0xffdf59, isHero: true },
    { id: 'north-east', x: 4.9, z: -5.1, scale: 1.38, color: fc[1]?.color ?? 0xffa0c0, centerColor: fc[1]?.centerColor ?? 0xffdf59, isHero: true },
    // 南側の大きな花（視線遮蔽用メイン）
    { id: 'south-west', x: -4.9, z: 5.1, scale: 1.38, color: fc[2]?.color ?? 0xffe066, centerColor: fc[2]?.centerColor ?? 0xff922b, isHero: true },
    { id: 'south-east', x: 4.9, z: 5.1, scale: 1.45, color: fc[3]?.color ?? 0xffb703, centerColor: fc[3]?.centerColor ?? 0xfff3bf, isHero: true },
  ];
}

/**
 * 光の粒 60粒の配置を生成する。
 * - 外周 36粒（4隅 + 各辺8粒）
 * - 下道 12粒（南北中央道、橋の真下を含む）
 * - 橋と坂 12粒（西坂3 + 橋中央6 + 東坂3）
 */
export function buildDotLayout() {
  const rx = S.ringCenterX; // 10
  const rz = S.ringCenterZ; // 10
  const offset = S.dotHeightOffset;
  const dots = [];
  let id = 0;

  // 1) 外周 36粒（4隅 + 各辺8粒）
  const corners = [
    { x: -rx, z: -rz },
    { x: rx, z: -rz },
    { x: rx, z: rz },
    { x: -rx, z: rz },
  ];
  for (const c of corners) {
    dots.push({
      id: id++,
      zone: 'outer',
      layer: LAYER_GROUND,
      x: c.x,
      z: c.z,
      y: offset,
      collected: false,
    });
  }

  const sideCount = 8; // 8 * 4 + 4 = 36
  for (let i = 1; i <= sideCount; i++) {
    const t = i / (sideCount + 1);
    const x = -rx + (2 * rx) * t;
    const z = -rz + (2 * rz) * t;
    // 北辺
    dots.push({ id: id++, zone: 'outer', layer: LAYER_GROUND, x, z: -rz, y: offset, collected: false });
    // 南辺（スタート地点 x=0, z=10 で開始直後に誤取得しないよう中央2粒だけ少し外側へ）
    let sx = x;
    if (i === 4) sx = -1.55;
    if (i === 5) sx = 1.55;
    dots.push({ id: id++, zone: 'outer', layer: LAYER_GROUND, x: sx, z: rz, y: offset, collected: false });
    // 西辺
    dots.push({ id: id++, zone: 'outer', layer: LAYER_GROUND, x: -rx, z, y: offset, collected: false });
    // 東辺
    dots.push({ id: id++, zone: 'outer', layer: LAYER_GROUND, x: rx, z, y: offset, collected: false });
  }

  // 2) 下道 12粒（z: -7.7 〜 +7.7 の等間隔）
  const underCount = CONFIG.dots.underpassCount;
  const underSpan = 7.7;
  for (let i = 0; i < underCount; i++) {
    const t = i / (underCount - 1);
    const z = -underSpan + (2 * underSpan) * t;
    dots.push({
      id: id++,
      zone: 'underpass',
      layer: LAYER_GROUND,
      x: 0,
      z,
      y: offset,
      collected: false,
    });
  }

  // 3) 橋と坂 12粒（x: -7.7 〜 +7.7 の等間隔）
  const bridgeCount = CONFIG.dots.bridgeCount;
  const bridgeSpan = 7.7;
  for (let i = 0; i < bridgeCount; i++) {
    const t = i / (bridgeCount - 1);
    const x = -bridgeSpan + (2 * bridgeSpan) * t;
    dots.push({
      id: id++,
      zone: 'bridge',
      layer: LAYER_BRIDGE,
      x,
      z: 0,
      y: getBridgeHeight(x) + offset,
      collected: false,
    });
  }

  return dots;
}

/**
 * プレイヤーと同じレイヤー・同じ高さにある粒のみ回収判定を行う。
 * dotPickupRadius はモグと粒の中心間距離（モグの壁半径は加算しない）。
 */
export function canCollectDot(player, dot) {
  if (dot.collected) return false;
  if (dot.layer !== player.layer) return false;
  const dx = player.x - dot.x;
  const dz = player.z - dot.z;
  const r = CONFIG.player.dotPickupRadius;
  return dx * dx + dz * dz <= r * r;
}

/**
 * 大きな花の視線遮蔽用円コライダーを返す。
 */
export function getFlowerOccluders() {
  return buildFlowerPositions().map((f) => ({
    id: f.id,
    x: f.x,
    z: f.z,
    radius: f.scale * CONFIG.enemyCommon.flowerOccluderScale,
  }));
}

/**
 * 2点間の線分が円（大きな花など）に遮られているか判定する。
 */
export function segmentIntersectsCircle(x1, z1, x2, z2, cx, cz, r) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    return (cx - x1) ** 2 + (cz - z1) ** 2 <= r * r;
  }
  const t = clamp(((cx - x1) * dx + (cz - z1) * dz) / lenSq, 0, 1);
  const px = x1 + t * dx;
  const pz = z1 + t * dz;
  const dSq = (cx - px) ** 2 + (cz - pz) ** 2;
  return dSq <= r * r;
}

/**
 * 2つのキャラクターが同一レイヤー、または坂の出入口で実際につながる路面上にいるか判定する。
 * 橋の真上と真下では false になる。
 */
export function areOnConnectedSurface(a, b) {
  if (a.layer === b.layer) return true;
  // 坂の出入口（x = ±8.4 付近）で高さが近い場合のみ連続路面とみなす
  const endX = S.bridgeEndX;
  const nearWestMouth = a.x <= -endX + 1.4 && b.x <= -endX + 1.4 && Math.abs(a.z) <= S.bridgeHalfWidth && Math.abs(b.z) <= S.bridgeHalfWidth;
  const nearEastMouth = a.x >= endX - 1.4 && b.x >= endX - 1.4 && Math.abs(a.z) <= S.bridgeHalfWidth && Math.abs(b.z) <= S.bridgeHalfWidth;
  if (nearWestMouth || nearEastMouth) {
    return Math.abs(a.y - b.y) <= CONFIG.enemyCommon.rampHeightContactMax;
  }
  return false;
}

/**
 * 敵とモグの接触判定（浮遊演出の見た目Yではなく、論理座標の水平距離と高さ接続のみで判定）。
 * bonusRadius > 0 を渡すとパワー中の捕食判定を少し広くできる。
 */
export function checkEnemyContact(player, enemy, bonusRadius = 0) {
  if (enemy.aiState === 'respawning' || enemy.aiState === 'eaten') return false;
  if (!areOnConnectedSurface(player, enemy)) return false;
  const dx = player.x - enemy.x;
  const dz = player.z - enemy.z;
  const hitDist = CONFIG.player.hurtRadius + enemy.hitRadius + bonusRadius;
  return dx * dx + dz * dz <= hitDist * hitDist;
}

/**
 * パワー餌の配置を生成する（面ごとの配置に対応）。
 */
export function buildPowerPellets(stageNumber = 1) {
  const sc = getStageConfig(stageNumber);
  const positions = sc && sc.pelletPositions ? sc.pelletPositions : CONFIG.power.pelletPositions;
  return positions.map((p) => ({
    id: p.id,
    x: p.x,
    z: p.z,
    y: getSurfaceHeight(p.x, p.z, p.layer) + 0.56,
    layer: p.layer,
    collected: false,
  }));
}

/**
 * 同一レイヤー上の特別アイテム（パワー餌・フルーツ）の取得判定。
 */
export function canCollectSpecialItem(player, item, pickupRadius) {
  if (!item || item.collected) return false;
  if (item.layer !== player.layer) return false;
  const dx = player.x - item.x;
  const dz = player.z - item.z;
  return dx * dx + dz * dz <= pickupRadius * pickupRadius;
}

/**
 * 敵の復帰地点候補から、プレイヤーから最も離れた安全な場所を選ぶ。
 */
export function pickFarthestRespawnPoint(player) {
  const candidates = [
    { x: -10, z: -10, layer: LAYER_GROUND },
    { x: 10, z: -10, layer: LAYER_GROUND },
    { x: 10, z: 10, layer: LAYER_GROUND },
    { x: -10, z: 10, layer: LAYER_GROUND },
    { x: 0, z: -10, layer: LAYER_GROUND },
    { x: 0, z: 10, layer: LAYER_GROUND },
  ];
  let best = candidates[0];
  let bestDistSq = -1;
  for (const c of candidates) {
    const dSq = (c.x - player.x) ** 2 + (c.z - player.z) ** 2;
    if (dSq > bestDistSq) {
      bestDistSq = dSq;
      best = c;
    }
  }
  return { ...best, y: getSurfaceHeight(best.x, best.z, best.layer) };
}

/**
 * 敵がプレイヤーを視認できるか判定する（同じ接続路面・正面視野・距離・花による遮蔽）。
 */
export function canEnemySeePlayer(enemy, player, occluders = getFlowerOccluders()) {
  if (!areOnConnectedSurface(enemy, player)) return false;

  const dx = player.x - enemy.x;
  const dz = player.z - enemy.z;
  const distSq = dx * dx + dz * dz;
  const maxR = CONFIG.enemyCommon.sightRange;
  if (distSq > maxR * maxR) return false;

  // 至近距離（ほぼ真横・密着）は気づくが、通常は正面視野角で判定
  if (distSq > 1.2 * 1.2) {
    const dirX = Math.sin(enemy.facingAngle);
    const dirZ = Math.cos(enemy.facingAngle);
    const dist = Math.sqrt(distSq);
    const dot = (dx * dirX + dz * dirZ) / dist;
    const minCos = Math.cos((CONFIG.enemyCommon.sightHalfAngleDeg * Math.PI) / 180);
    if (dot < minCos) return false;
  }

  for (const occ of occluders) {
    if (segmentIntersectsCircle(enemy.x, enemy.z, player.x, player.z, occ.x, occ.z, occ.radius)) {
      return false;
    }
  }
  return true;
}
