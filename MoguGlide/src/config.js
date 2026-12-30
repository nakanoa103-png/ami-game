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
    startingLives: 3,        // 初期残機数（やられた時はドット等を引き継いでスタート地点から再開）
    respawnInvulnSec: 2.2,   // 復帰後の無敵時間
    wallRadius: 0.56,        // 壁判定用半径（維持）
    dotPickupRadius: 1.35,   // 光の粒の回収半径（道の端を走っても拾いやすく拡張）
    hurtRadius: 0.38,        // 敵との接触判定用半径（スマホですれ違いやすく調整、大型の中央封鎖は維持）
    moveSpeed: 7.4,          // 通常移動速度 (units/sec)
    turnLerp: 16.0,          // 向き回転の滑らかさ
    cornerSlideMinDot: 0.12, // 通常移動で斜め入力が壁に当たった際、壁際滑走を保つ最小接線成分
  },

  // ジャンプ（突進してくる敵を飛び越えて回避できる）
  jump: {
    durationSec: 0.58,       // 滞空時間
    height: 1.75,            // 最大ジャンプ高さ（視覚）
    dodgeHeightThreshold: 0.55, // この高さ以上なら地上の敵を飛び越えて回避
    cooldownSec: 1.2,        // 再使用までの待ち時間
  },

  // ダッシュ
  dash: {
    durationSec: 0.4,        // ダッシュ持続時間
    speedMultiplier: 2.5,    // 通常速度の倍率
    cooldownSec: 3.0,        // 再使用までの待ち時間
    bufferWindowSec: 0.2,    // 回復完了の何秒前から先行入力を受け付けるか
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
    // STEP 5 登場予定の2タイプ（STEP 4 ではロジックを用意してテスト検証のみ行う）
    speeder: {
      id: 'speeder',
      name: 'ハヤテの実',
      behavior: 'speeder',     // 高速型（直線突進は速いが、飛び越えられるとそのまま通り過ぎる）
      speedMultiplier: 1.18,
      wallRadius: 0.40,
      hitRadius: 0.34,
      maxTurnRateRadPerSec: 2.0,
      cornerTurnBoost: 1.45,     // 減速中に旋回しやすくなる倍率
      minCornerSpeedRatio: 0.42, // 急カーブ時の最低速度比
      brakeStartAngleDeg: 18,    // この角度差から減速開始
      brakeFullAngleDeg: 95,     // この角度差以上で最大減速
      chargeLockDist: 5.8,         // この距離以内で正面にいると突進予告を開始
      chargeTelegraphSec: 0.30,    // 身構えて赤点滅＋矢印予告線を出す時間（直進時間とは別枠）
      chargeTelegraphMaxLen: 4.6,  // 予告線の最大長さ（壁で止まる）
      chargeLockDurationSec: 0.65, // 予告後にまっすぐ突進する時間（ジャンプ回避が気持ちよく決まる）
      spawn: { x: -10.0, z: -6.0, layer: 'ground', facingAngle: Math.PI },
      hoverAmp: 0.06,
      hoverSpeed: 5.2,
    },
    ambusher: {
      id: 'ambusher',
      name: 'ヨミの実',
      behavior: 'ambusher',    // 先回り型（合流地点を狙う）
      speedMultiplier: 0.60,
      wallRadius: 0.50,
      hitRadius: 0.42,
      leadDistance: 4.2,       // モグの進行方向先を狙う距離
      spawn: { x: 0.0, z: -10.0, layer: 'ground', facingAngle: 0 },
      hoverAmp: 0.12,
      hoverSpeed: 2.6,
    },
  },

  // STEP 4: 木の葉のブーメラン（レア装備）
  boomerang: {
    spawnChance: 0.5,           // 下道での出現率（テスト時は URL ?boomerang=1 または forceSpawnForTest で確定）
    forceSpawnForTest: false,
    pickupPos: { x: 0, z: 3.5, layer: 'ground' },
    pickupRadius: 1.35,         // 道の端を通っても拾いやすい半径
    speed: 19.0,                // 往復速度
    maxRange: 9.2,              // 往路の最大射程
    catchRadius: 0.95,          // 復路でモグが手元に受け取る距離
    hitRadius: 0.65,            // 敵への命中半径（敵の hitRadius を加算）
    stunDurationSec: 2.0,       // 足止め時間（命中自体は0点）
    maxFlightSubstep: 0.25,     // すり抜け防止用サブステップ
  },

  // STEP 4: 傾き操作（スマホ選択式）
  tilt: {
    deadzoneDeg: 5,             // ニュートラル付近のデッドゾーン（度）
    fullTiltDeg: 22,            // この傾き角度で最高速度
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
    pelletPickupRadius: 1.45,  // パワー餌の取得半径（道の端を通っても取得可能）
    pelletPositions: [
      { id: 'ne', x: 9.1, z: -9.1, layer: 'ground' }, // 北東
      { id: 'sw', x: -9.1, z: 9.1, layer: 'ground' }, // 南西
    ],
  },

  fruit: {
    triggerCollectedCount: 30, // 30粒回収時に橋の中央へ出現
    durationSec: 8.0,          // 出現時間
    pickupRadius: 1.45,        // フルーツ取得半径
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

  // 操作（スマホドラッグ & フリック/ボタンダッシュ / PCドラッグ or カーソル追従）
  controls: {
    // PC操作方式の初期設定と保存キー（TOP10とは別キー）
    pcDefaultMode: 'drag',
    pcControlModeStorageKey: 'moguglide_pc_control_mode_v1',

    // スマホ用ドラッグ感度
    touchDeadzonePx: 5,         // ドラッグ開始のデッドゾーン（反応をキビキビさせる）
    touchFullSpeedRadiusPx: 24, // この距離のドラッグで100%最高速度に到達
    touchMaxRadiusPx: 46,       // 基準リングの最大半径（超えたら基準点が追従）
    touchMinSpeedRatio: 0.42,   // デッドゾーン直後の最低速度比（もっさり感解消）
    flickMinDistPx: 28,         // フリックダッシュの最小スワイプ距離
    flickMaxDurationMs: 230,    // フリック判定の上限時間（短い素早い払いのみ反応）
    flickMinSpeedPxPerMs: 0.72, // フリック判定の最低速度

    // PC用ドラッグ感度
    pcDragDeadzonePx: 6,        // PCマウスドラッグのデッドゾーン
    pcDragFullSpeedRadiusPx: 26,// この距離で100%最高速度
    pcDragMaxRadiusPx: 56,      // 基準リングの最大半径（超えたら基準点追従）
    pcDragMinSpeedRatio: 0.45,  // デッドゾーン直後の最低速度比
    pcFlickMinDistPx: 26,       // PCマウスフリック＆リリースの最小距離
    pcFlickMaxDurationMs: 220,  // PCマウスフリックの上限時間
    pcFlickMinSpeedPxPerMs: 0.78, // PCマウスフリックの最低速度

    // PCカーソル追従
    mouseStopRadius: 0.45,      // PCカーソル追従時、モグにこの距離まで近づいたら停止
    mouseFullSpeedRadius: 1.35, // この距離以上で最大速度
    mouseMoveCancelThresholdPx: 6, // ダッシュ後に再追従を開始する最小マウス移動量
  },

  // STEP 5: 全3面構成（面ごとに敵編成・アイテム配置・花の雰囲気を変化）
  stages: [
    {
      stageNumber: 1,
      name: '光の庭',
      enemies: ['spear', 'fluff'],
      pelletPositions: [
        { id: 'ne', x: 9.1, z: -9.1, layer: 'ground' }, // 北東
        { id: 'sw', x: -9.1, z: 9.1, layer: 'ground' }, // 南西
      ],
      fruitPos: { x: 0, z: 0, layer: 'bridge' }, // 橋の中央
      boomerangPickupPos: { x: 0, z: 3.5, layer: 'ground' }, // 下道
      flowerColors: [
        { color: 0xff7da8, centerColor: 0xffdf59 },
        { color: 0xffa0c0, centerColor: 0xffdf59 },
        { color: 0xffe066, centerColor: 0xff922b },
        { color: 0xffb703, centerColor: 0xfff3bf },
      ],
    },
    {
      stageNumber: 2,
      name: '風そよぐ橋',
      enemies: ['spear', 'fluff', 'speeder'],
      pelletPositions: [
        { id: 'nw', x: -9.1, z: -9.1, layer: 'ground' }, // 北西
        { id: 'se', x: 9.1, z: 9.1, layer: 'ground' },   // 南東
      ],
      fruitPos: { x: 0, z: -4.5, layer: 'ground' }, // 北側の下道
      boomerangPickupPos: { x: 0, z: 0, layer: 'bridge' }, // 橋の中央
      flowerColors: [
        { color: 0x66d9e8, centerColor: 0xfff3bf },
        { color: 0xffc078, centerColor: 0xfff9db },
        { color: 0xff8787, centerColor: 0xffe066 },
        { color: 0x74c0fc, centerColor: 0xffd43b },
      ],
    },
    {
      stageNumber: 3,
      name: '星影の庭園',
      enemies: ['spear', 'fluff', 'speeder', 'ambusher'],
      pelletPositions: [
        { id: 'w-mid', x: -10.0, z: -5.5, layer: 'ground' }, // 西外周
        { id: 'e-mid', x: 10.0, z: 5.5, layer: 'ground' },   // 東外周
      ],
      fruitPos: { x: 0, z: -10.0, layer: 'ground' }, // 北外周中央
      boomerangPickupPos: { x: 0, z: -3.5, layer: 'ground' }, // 北側の下道
      flowerColors: [
        { color: 0xb197fc, centerColor: 0xffe066 },
        { color: 0xfcc2d7, centerColor: 0xfff9db },
        { color: 0xd0bfff, centerColor: 0xffd43b },
        { color: 0xffd8a8, centerColor: 0xffffff },
      ],
    },
  ],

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
