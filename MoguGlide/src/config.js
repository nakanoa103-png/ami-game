/**
 * 空とぶモグの光の庭 — 調整用設定ファイル（STEP 2）
 * ステージ寸法・当たり判定・敵パラメータ・ダッシュ・操作感度・カメラをここに集約しています。
 */

export const CONFIG = {
  // ステージ構造（単位: ワールド座標 m）※道幅は STEP 1 から変更しない
  stage: {
    ringCenterX: 10.0,       // 外周環状路の中心線 X (±10)
    ringCenterZ: 10.0,       // 外周環状路の中心線 Z (±10)
    pathHalfWidth: 1.6,      // 外周・下道の半幅（全幅 3.2）
    bridgeHalfWidth: 1.55,   // 橋と坂の半幅（全幅 3.1）
    bridgeFlatHalfX: 4.2,    // 橋の平坦部の半長（x: -4.2 ~ +4.2）
    bridgeEndX: 8.4,         // 坂が外周の内縁に接続する X (±8.4)
    bridgeHeight: 2.7,       // 橋のデッキ高度
    dotHeightOffset: 0.44,   // ドットの床からの浮き高さ
    startPos: { x: 0, z: 10.0, layer: 'ground', facingAngle: Math.PI }, // 外周の南から開始（北向き）
  },

  // プレイヤー（モグ）— 用途別に半径を分離管理
  player: {
    wallRadius: 0.56,        // 壁判定用半径（維持）
    dotPickupRadius: 1.00,   // 光の粒の回収半径（中心間距離、0.92 → 1.00 に拡張）
    hurtRadius: 0.38,        // 敵との接触判定用半径（スマホですれ違いやすく調整、大型の中央封鎖は維持）
    moveSpeed: 7.4,          // 通常移動速度 (units/sec)
    turnLerp: 16.0,          // 向き回転の滑らかさ
  },

  // ダッシュ
  dash: {
    durationSec: 0.4,        // ダッシュ持続時間
    speedMultiplier: 2.5,    // 通常速度の倍率
    cooldownSec: 3.0,        // 再使用までの待ち時間
    maxSubstepDist: 0.2,     // すり抜け防止用の1サブステップ最大移動距離
  },

  // 敵共通パラメータ
  enemyCommon: {
    alertDurationSec: 0.4,     // 「！」を出して停止する予告時間
    lostMemorySec: 2.0,        // 見失ってから最後に見た場所を探し続ける時間
    sightRange: 13.0,          // 視界の距離
    sightHalfAngleDeg: 62,     // 正面視野の片側角度（全視野 124度）
    flowerOccluderScale: 1.48, // 花の視線遮蔽半径係数（flower.scale * 係数）
    rampHeightContactMax: 0.85, // 坂の出入口で同一路面とみなす最大高さ差
    turnLerp: 10.0,            // 向き回転の滑らかさ
  },

  // 1面の2体の敵（大小と個性）
  enemies: {
    spear: {
      id: 'spear',
      name: 'ヤリの実',
      behavior: 'direct',      // 直進型
      speedMultiplier: 0.95,   // モグの0.95倍
      wallRadius: 0.42,        // 本体見た目・壁判定半径
      hitRadius: 0.35,         // 接触判定半径（モグ0.45+0.35 = 0.80）
      spawn: { x: -6.0, z: -10.0, layer: 'ground', facingAngle: Math.PI / 2 },
      hoverAmp: 0.08,
      hoverSpeed: 4.2,
    },
    fluff: {
      id: 'fluff',
      name: 'ワタの実',
      behavior: 'whimsical',   // 気まぐれ型
      speedMultiplier: 0.80,   // モグの0.80倍
      wallRadius: 0.82,        // 道幅の約半分を占める大きさ
      hitRadius: 0.70,         // 接触判定半径（モグ0.45+0.70 = 1.15）
      spawn: { x: 10.0, z: -6.0, layer: 'ground', facingAngle: 0 },
      detourChance: 0.42,      // 分岐で寄り道する確率
      hoverAmp: 0.14,
      hoverSpeed: 2.3,
    },
  },

  // STEP 3: スコア・パワー餌・フルーツ・復帰
  scoring: {
    dotPoints: 10,
    powerPelletPoints: 50,
    enemyEatComboPoints: [100, 300, 600, 1000], // 同じパワー効果中の連続捕食
    fruitPoints: 500,
    stageClearPoints: 1000,
  },

  power: {
    durationSec: 6.0,          // パワー効果時間
    warningSec: 2.0,           // 終了予告を始める残り時間
    fleeSpeedMultiplier: 0.72, // 逃げ状態時の敵速度倍率（通常速度に対して）
    eatRadiusBonus: 0.18,      // パワー中の捕食判定の少し広めのボーナス
    respawnTelegraphSec: 1.4,  // 効果終了後の敵復帰予告時間
    pelletPickupRadius: 1.08,  // パワー餌の取得半径
    pelletPositions: [
      { id: 'ne', x: 9.1, z: -9.1, layer: 'ground' }, // 北東
      { id: 'sw', x: -9.1, z: 9.1, layer: 'ground' }, // 南西
    ],
  },

  fruit: {
    triggerCollectedCount: 30, // 30粒回収時に橋の中央へ出現
    durationSec: 8.0,          // 出現時間
    pickupRadius: 1.15,        // フルーツ取得半径
    position: { x: 0, z: 0, layer: 'bridge' }, // 橋の中央
  },

  // 光の粒（合計60粒）
  dots: {
    outerCount: 36,          // 外周の環状路
    underpassCount: 12,      // 中央の南北下道
    bridgeCount: 12,         // 東西の橋と両端の坂
    lastHighlightCount: 5,   // 残りこの個数以下で強く光らせる
  },

  // 橋の透過（下道を通過するとき）
  bridgeFade: {
    minOpacity: 0.24,        // 頭上を透かすときの最小不透明度
    triggerHalfX: 6.2,       // 下道から橋付近に入ったとみなす X 範囲
    triggerHalfZ: 4.0,       // 下道から橋付近に入ったとみなす Z 範囲
    fadeSpeed: 8.5,          // 不透明度補間速度
  },

  // 操作（スマホドラッグ & フリック/ボタンダッシュ / PCマウス & 左クリックダッシュ）
  controls: {
    touchDeadzonePx: 5,         // ドラッグ開始のデッドゾーン（反応をキビキビさせる）
    touchFullSpeedRadiusPx: 24, // この距離のドラッグで100%最高速度に到達
    touchMaxRadiusPx: 46,       // 基準リングの最大半径（超えたら基準点が追従）
    touchMinSpeedRatio: 0.42,   // デッドゾーン直後の最低速度比（もっさり感解消）
    flickMinDistPx: 28,         // フリックダッシュの最小スワイプ距離
    flickMaxDurationMs: 230,    // フリック判定の上限時間（短い素早い払いのみ反応）
    flickMinSpeedPxPerMs: 0.72, // フリック判定の最低速度
    mouseStopRadius: 0.45,      // PCマウス時、モグにこの距離まで近づいたら停止
    mouseFullSpeedRadius: 1.35, // この距離以上で最大速度
  },

  // 固定カメラ（斜め上から庭全体を見渡す）
  camera: {
    fov: 38,
    near: 0.5,
    far: 140,
    lookAt: { x: 0, y: 0.35, z: 0.7 },
    elevationDeg: 52,        // 見下ろし角（度）
    fitRadiusWidth: 14.2,    // 横方向に見せたい半径（余白含む）
    fitRadiusDepth: 15.6,    // 奥行き方向に見せたい半径（下部HUDの余白含む）
    portraitTopMarginFactor: 1.14, // 縦画面でHUDを避ける余裕係数
  },
};
