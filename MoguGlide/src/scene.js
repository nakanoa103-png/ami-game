/**
 * 空とぶモグの光の庭 — Three.js 3Dシーン構築・描画管理
 */
import * as THREE from '../vendor/three.module.js';
import { CONFIG } from './config.js';
import { getBridgeHeight, buildFlowerPositions, LAYER_BRIDGE } from './stage.js';

function createStonePathTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // 温かみのあるクリーム石畳ベース
  ctx.fillStyle = '#efe5cf';
  ctx.fillRect(0, 0, 256, 256);

  // やさしい目地
  ctx.strokeStyle = '#dfd1b3';
  ctx.lineWidth = 4;
  const rows = 4;
  const cols = 4;
  const rh = 256 / rows;
  const cw = 256 / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + offset;
      const y = r * rh;
      const shade = ((r * 7 + c * 13) % 5) * 4;
      ctx.fillStyle = `rgb(${241 - shade}, ${231 - shade}, ${208 - shade})`;
      ctx.fillRect(x + 3, y + 3, cw - 6, rh - 6);
      ctx.strokeRect(x + 2, y + 2, cw - 4, rh - 4);
    }
  }

  // さりげない粒感
  for (let i = 0; i < 180; i++) {
    const x = (i * 97) % 256;
    const y = (i * 53) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(180,158,120,0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createGrassTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#7ed36b';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 240; i++) {
    const x = (i * 73) % 256;
    const y = (i * 41) % 256;
    const w = 4 + (i % 5);
    const h = 3 + ((i * 3) % 4);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(155, 232, 122, 0.35)' : 'rgba(92, 178, 78, 0.25)';
    ctx.fillRect(x, y, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createWoodPlankTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#c88f5a';
  ctx.fillRect(0, 0, 256, 128);

  const planks = 6;
  const pw = 256 / planks;
  for (let i = 0; i < planks; i++) {
    const tone = (i % 3) * 8;
    ctx.fillStyle = `rgb(${205 - tone}, ${148 - tone}, ${96 - tone})`;
    ctx.fillRect(i * pw + 2, 0, pw - 4, 128);
    ctx.fillStyle = 'rgba(120, 74, 38, 0.22)';
    ctx.fillRect(i * pw, 0, 2, 128);
    // 木目ライン
    ctx.fillStyle = 'rgba(255, 224, 180, 0.14)';
    ctx.fillRect(i * pw + 8, 12, 3, 104);
    ctx.fillRect(i * pw + pw * 0.55, 28, 2, 80);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createBeamTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255, 240, 140, 0)');
  grad.addColorStop(0.55, 'rgba(255, 228, 110, 0.42)');
  grad.addColorStop(1, 'rgba(255, 210, 64, 0.85)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyGradientTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#58b8f7');
  grad.addColorStop(0.52, '#a7e0ff');
  grad.addColorStop(1, '#f3fbff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * モモンガの「モグ」3Dモデルを基本図形で組み立てる。
 */
function buildMoguMesh() {
  const root = new THREE.Group();

  // 足元のやわらかい接地影
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x204224,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.58, 20), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.03;
  root.add(shadowDisc);

  // 体本体（上下に少し揺れるコンテナ）
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.56;
  root.add(bodyPivot);

  const furMat = new THREE.MeshStandardMaterial({ color: 0x9b6b43, roughness: 0.72, metalness: 0.04 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff4df, roughness: 0.8, metalness: 0.02 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e1815, roughness: 0.15, metalness: 0.2 });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xffa6b8, roughness: 0.7 });
  const capeMat = new THREE.MeshStandardMaterial({
    color: 0xd9a773,
    roughness: 0.68,
    side: THREE.DoubleSide,
  });

  // 胴体
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), furMat);
  torso.scale.set(1.0, 0.96, 1.12);
  torso.castShadow = true;
  bodyPivot.add(torso);

  // お腹（クリーム色）
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), creamMat);
  belly.position.set(0, -0.05, 0.17);
  belly.scale.set(0.95, 0.88, 0.8);
  bodyPivot.add(belly);

  // 頭
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14), furMat);
  head.position.set(0, 0.36, 0.12);
  head.scale.set(1.08, 0.94, 1.0);
  head.castShadow = true;
  bodyPivot.add(head);

  // 顔まわりクリーム
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), creamMat);
  face.position.set(0, 0.33, 0.25);
  face.scale.set(1.04, 0.86, 0.72);
  bodyPivot.add(face);

  // 耳
  const earGeo = new THREE.SphereGeometry(0.14, 12, 10);
  const leftEar = new THREE.Mesh(earGeo, furMat);
  leftEar.position.set(-0.27, 0.62, 0.08);
  leftEar.scale.set(0.85, 1.15, 0.65);
  leftEar.rotation.z = 0.35;
  leftEar.castShadow = true;
  bodyPivot.add(leftEar);

  const rightEar = leftEar.clone();
  rightEar.position.x = 0.27;
  rightEar.rotation.z = -0.35;
  bodyPivot.add(rightEar);

  // 大きな瞳 + ハイライト
  const eyeGeo = new THREE.SphereGeometry(0.085, 12, 10);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.14, 0.38, 0.42);
  bodyPivot.add(leftEye);

  const rightEye = leftEye.clone();
  rightEye.position.x = 0.14;
  bodyPivot.add(rightEye);

  const glintGeo = new THREE.SphereGeometry(0.028, 8, 8);
  const leftGlint = new THREE.Mesh(glintGeo, glintMat);
  leftGlint.position.set(-0.16, 0.41, 0.49);
  bodyPivot.add(leftGlint);
  const rightGlint = leftGlint.clone();
  rightGlint.position.x = 0.12;
  bodyPivot.add(rightGlint);

  // 鼻 & ほっぺ
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), cheekMat);
  nose.position.set(0, 0.31, 0.48);
  bodyPivot.add(nose);

  const cheekGeo = new THREE.SphereGeometry(0.055, 10, 8);
  const leftCheek = new THREE.Mesh(cheekGeo, cheekMat);
  leftCheek.position.set(-0.22, 0.29, 0.39);
  leftCheek.scale.set(1.2, 0.7, 0.5);
  bodyPivot.add(leftCheek);
  const rightCheek = leftCheek.clone();
  rightCheek.position.x = 0.22;
  bodyPivot.add(rightCheek);

  // モモンガの飛膜（左右に広がるかわいい羽マント）
  const wingGeo = new THREE.CircleGeometry(0.38, 12, -Math.PI * 0.45, Math.PI * 0.9);
  const leftWingPivot = new THREE.Group();
  leftWingPivot.position.set(-0.28, 0.05, 0.02);
  const leftWing = new THREE.Mesh(wingGeo, capeMat);
  leftWing.rotation.x = -Math.PI / 2;
  leftWing.rotation.z = Math.PI;
  leftWing.scale.set(1.15, 0.95, 1);
  leftWing.castShadow = true;
  leftWingPivot.add(leftWing);
  bodyPivot.add(leftWingPivot);

  const rightWingPivot = new THREE.Group();
  rightWingPivot.position.set(0.28, 0.05, 0.02);
  const rightWing = new THREE.Mesh(wingGeo, capeMat);
  rightWing.rotation.x = -Math.PI / 2;
  rightWing.scale.set(1.15, 0.95, 1);
  rightWing.castShadow = true;
  rightWingPivot.add(rightWing);
  bodyPivot.add(rightWingPivot);

  // ふわふわしっぽ
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.02, -0.4);
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), furMat);
  tail.position.set(0, 0.14, -0.22);
  tail.scale.set(0.75, 0.62, 1.55);
  tail.rotation.x = 0.48;
  tail.castShadow = true;
  tailPivot.add(tail);

  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), creamMat);
  tailTip.position.set(0, 0.25, -0.46);
  tailPivot.add(tailTip);
  bodyPivot.add(tailPivot);

  return {
    root,
    bodyPivot,
    leftWingPivot,
    rightWingPivot,
    tailPivot,
    shadowDisc,
  };
}

/**
 * 大きな花（視線遮蔽ランドマーク）の3Dモデル
 */
function buildGiantFlower({ scale = 1, color = 0xff7da8, centerColor = 0xffdf59 }) {
  const group = new THREE.Group();

  const stemMat = new THREE.MeshStandardMaterial({ color: 0x3b9445, roughness: 0.72 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x52b758, roughness: 0.68 });
  const petalMat = new THREE.MeshStandardMaterial({ color, roughness: 0.48 });
  const centerMat = new THREE.MeshStandardMaterial({
    color: centerColor,
    roughness: 0.45,
    emissive: centerColor,
    emissiveIntensity: 0.12,
  });

  // 茎
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 2.3, 12), stemMat);
  stem.position.y = 1.15;
  stem.castShadow = true;
  stem.receiveShadow = true;
  group.add(stem);

  // 根元の大きな葉っぱ
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + 0.4;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 8), leafMat);
    leaf.scale.set(1.25, 0.24, 0.78);
    leaf.position.set(Math.cos(angle) * 0.75, 0.32, Math.sin(angle) * 0.75);
    leaf.rotation.y = -angle;
    leaf.rotation.z = 0.22;
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    group.add(leaf);
  }

  // 花頭（少し手前向きに傾けて見栄えを良くする）
  const head = new THREE.Group();
  head.position.set(0, 2.35, 0);
  head.rotation.x = 0.2;
  group.add(head);

  const petalCount = 8;
  for (let i = 0; i < petalCount; i++) {
    const angle = (i / petalCount) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), petalMat);
    petal.scale.set(1.25, 0.34, 0.76);
    petal.position.set(Math.cos(angle) * 0.88, 0, Math.sin(angle) * 0.88);
    petal.rotation.y = -angle;
    petal.castShadow = true;
    head.add(petal);
  }

  const center = new THREE.Mesh(new THREE.SphereGeometry(0.54, 16, 12), centerMat);
  center.scale.set(1, 0.55, 1);
  center.position.y = 0.16;
  center.castShadow = true;
  head.add(center);

  group.scale.setScalar(scale);
  return { group, head };
}

/**
 * 「！」「？」のビルボード用テクスチャ生成
 */
function createBadgeSpriteTexture(symbol, bgColor, textColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 128, 128);
  // 白ふちの丸い吹き出しバッジ
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(64, 58, 44, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.arc(64, 58, 36, 0, Math.PI * 2);
  ctx.fill();

  // 下向き三角
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(52, 96);
  ctx.lineTo(76, 96);
  ctx.lineTo(64, 114);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = textColor;
  ctx.font = 'bold 62px "Hiragino Kaku Gothic ProN", "Meiryo", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, 64, 60);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 小型・直進型「ヤリの実」3Dモデル（鋭く尖った種の実）
 * 見た目の半径目安: wallRadius 0.42
 */
function buildSpearEnemyMesh(alertTex, searchTex) {
  const root = new THREE.Group();

  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x3b1f1a,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.62;
  root.add(bodyPivot);

  const shellMat = new THREE.MeshStandardMaterial({
    color: 0xe84a3c,
    roughness: 0.42,
    metalness: 0.08,
    emissive: 0x5c140e,
    emissiveIntensity: 0.16,
  });
  const tipMat = new THREE.MeshStandardMaterial({ color: 0x4b1d17, roughness: 0.5 });
  const finMat = new THREE.MeshStandardMaterial({
    color: 0xffa43b,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xfff8e1 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x1c0d0b });

  // 前向きの尖ったコーン胴体（+Zが正面）
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.05, 14), shellMat);
  cone.rotation.x = Math.PI / 2;
  cone.position.z = 0.08;
  cone.castShadow = true;
  bodyPivot.add(cone);

  // 後部の丸み
  const back = new THREE.Mesh(new THREE.SphereGeometry(0.39, 14, 12), shellMat);
  back.scale.set(1, 0.92, 0.85);
  back.position.z = -0.35;
  back.castShadow = true;
  bodyPivot.add(back);

  // 先端の濃いトゲ
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 10), tipMat);
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 0.62;
  bodyPivot.add(tip);

  // 後ろの羽根飾り（当たり判定には含めない装飾）
  const finGeo = new THREE.ConeGeometry(0.2, 0.5, 4);
  const leftFin = new THREE.Mesh(finGeo, finMat);
  leftFin.position.set(-0.34, 0.08, -0.35);
  leftFin.rotation.set(-0.4, 0, 1.05);
  bodyPivot.add(leftFin);

  const rightFin = leftFin.clone();
  rightFin.position.x = 0.34;
  rightFin.rotation.z = -1.05;
  bodyPivot.add(rightFin);

  // 鋭い目つき
  const eyeGeo = new THREE.SphereGeometry(0.085, 10, 8);
  const leftEye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
  leftEye.position.set(-0.15, 0.14, 0.2);
  bodyPivot.add(leftEye);
  const rightEye = leftEye.clone();
  rightEye.position.x = 0.15;
  bodyPivot.add(rightEye);

  const pupilGeo = new THREE.SphereGeometry(0.045, 8, 8);
  const lp = new THREE.Mesh(pupilGeo, pupilMat);
  lp.position.set(-0.15, 0.14, 0.27);
  bodyPivot.add(lp);
  const rp = lp.clone();
  rp.position.x = 0.15;
  bodyPivot.add(rp);

  const alertSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: alertTex, transparent: true }));
  alertSprite.position.set(0, 1.65, 0);
  alertSprite.scale.set(0.95, 0.95, 1);
  alertSprite.visible = false;
  root.add(alertSprite);

  const searchSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: searchTex, transparent: true }));
  searchSprite.position.set(0, 1.6, 0);
  searchSprite.scale.set(0.8, 0.8, 1);
  searchSprite.visible = false;
  root.add(searchSprite);

  // 復帰予告リング
  const respawnMat = new THREE.MeshBasicMaterial({
    color: 0xff7043,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const respawnRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.72, 24), respawnMat);
  respawnRing.rotation.x = -Math.PI / 2;
  respawnRing.position.y = 0.08;
  respawnRing.visible = false;
  root.add(respawnRing);

  // ブーメラン足止めリング（頭上で回る星）
  const stunRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.06, 8, 18),
    new THREE.MeshBasicMaterial({ color: 0xffeb3b })
  );
  stunRing.rotation.x = Math.PI / 2;
  stunRing.position.y = 1.38;
  stunRing.visible = false;
  root.add(stunRing);

  return {
    root,
    bodyPivot,
    alertSprite,
    searchSprite,
    respawnRing,
    stunRing,
    mainMat: shellMat,
    normalColor: 0xe84a3c,
    normalEmissive: 0x5c140e,
    normalEmissiveIntensity: 0.16,
  };
}

/**
 * 大型・気まぐれ型「ワタの実」3Dモデル（丸くふわふわした綿毛の種）
 * 見た目の半径目安: wallRadius 0.82（道幅3.2の約半分）
 */
function buildFluffEnemyMesh(alertTex, searchTex) {
  const root = new THREE.Group();

  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x352548,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.82, 22), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.9;
  root.add(bodyPivot);

  const fluffMat = new THREE.MeshStandardMaterial({
    color: 0xf4edff,
    roughness: 0.92,
    metalness: 0.0,
    emissive: 0x8f6ed5,
    emissiveIntensity: 0.08,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x7e57c2,
    roughness: 0.6,
    metalness: 0.04,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2d1b4e });
  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xf8a5d8, roughness: 0.7 });

  // メインのふわふわ丸体
  const main = new THREE.Mesh(new THREE.SphereGeometry(0.76, 18, 14), fluffMat);
  main.scale.set(1.06, 0.94, 1.06);
  main.castShadow = true;
  main.receiveShadow = true;
  bodyPivot.add(main);

  // 周囲の綿毛のもこもこ（本体サイズ約0.82前後）
  const puffs = [
    [-0.46, 0.24, 0.1, 0.34],
    [0.46, 0.24, 0.1, 0.34],
    [-0.4, -0.22, -0.2, 0.3],
    [0.4, -0.22, -0.2, 0.3],
    [0, 0.48, -0.1, 0.35],
    [0, 0.18, -0.52, 0.36],
  ];
  for (const [px, py, pz, r] of puffs) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), fluffMat);
    puff.position.set(px, py, pz);
    puff.castShadow = true;
    bodyPivot.add(puff);
  }

  // 正面の紫色の種フェイスコア
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), coreMat);
  face.position.set(0, -0.02, 0.42);
  face.scale.set(1.08, 0.85, 0.7);
  bodyPivot.add(face);

  // のんびりした丸い瞳とほっぺ
  const eyeGeo = new THREE.SphereGeometry(0.085, 10, 8);
  const le = new THREE.Mesh(eyeGeo, eyeMat);
  le.position.set(-0.18, 0.04, 0.72);
  bodyPivot.add(le);
  const re = le.clone();
  re.position.x = 0.18;
  bodyPivot.add(re);

  const cheekGeo = new THREE.SphereGeometry(0.065, 10, 8);
  const lc = new THREE.Mesh(cheekGeo, cheekMat);
  lc.position.set(-0.28, -0.08, 0.68);
  lc.scale.set(1.2, 0.7, 0.5);
  bodyPivot.add(lc);
  const rc = lc.clone();
  rc.position.x = 0.28;
  bodyPivot.add(rc);

  const alertSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: alertTex, transparent: true }));
  alertSprite.position.set(0, 2.25, 0);
  alertSprite.scale.set(1.15, 1.15, 1);
  alertSprite.visible = false;
  root.add(alertSprite);

  const searchSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: searchTex, transparent: true }));
  searchSprite.position.set(0, 2.2, 0);
  searchSprite.scale.set(0.95, 0.95, 1);
  searchSprite.visible = false;
  root.add(searchSprite);

  // 復帰予告リング
  const respawnMat = new THREE.MeshBasicMaterial({
    color: 0xab47bc,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const respawnRing = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.98, 24), respawnMat);
  respawnRing.rotation.x = -Math.PI / 2;
  respawnRing.position.y = 0.08;
  respawnRing.visible = false;
  root.add(respawnRing);

  // ブーメラン足止めリング
  const stunRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.76, 0.075, 8, 22),
    new THREE.MeshBasicMaterial({ color: 0xffeb3b })
  );
  stunRing.rotation.x = Math.PI / 2;
  stunRing.position.y = 1.95;
  stunRing.visible = false;
  root.add(stunRing);

  return {
    root,
    bodyPivot,
    alertSprite,
    searchSprite,
    respawnRing,
    stunRing,
    mainMat: fluffMat,
    normalColor: 0xf4edff,
    normalEmissive: 0x8f6ed5,
    normalEmissiveIntensity: 0.08,
  };
}

/**
 * 2面から登場：高速型「ハヤテの実」3Dモデル（シアン/エメラルドの流線型＆翼）
 */
function buildSpeederEnemyMesh(alertTex, searchTex) {
  const root = new THREE.Group();

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.4, 16),
    new THREE.MeshBasicMaterial({ color: 0x0b3a40, transparent: true, opacity: 0.28, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.65;
  root.add(bodyPivot);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x00bcd4,
    roughness: 0.26,
    metalness: 0.24,
    emissive: 0x006064,
    emissiveIntensity: 0.22,
  });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x64ffda, roughness: 0.35, side: THREE.DoubleSide });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff59d });

  const body = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.25, 10), bodyMat);
  body.rotation.x = Math.PI / 2;
  body.position.z = 0.05;
  body.castShadow = true;
  bodyPivot.add(body);

  const wingGeo = new THREE.BoxGeometry(0.95, 0.07, 0.34);
  const wings = new THREE.Mesh(wingGeo, wingMat);
  wings.position.set(0, 0.05, -0.18);
  wings.castShadow = true;
  bodyPivot.add(wings);

  const le = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), eyeMat);
  le.position.set(-0.14, 0.14, 0.22);
  bodyPivot.add(le);
  const re = le.clone();
  re.position.x = 0.14;
  bodyPivot.add(re);

  const alertSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: alertTex, transparent: true }));
  alertSprite.position.set(0, 1.65, 0);
  alertSprite.scale.set(0.92, 0.92, 1);
  alertSprite.visible = false;
  root.add(alertSprite);

  const searchSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: searchTex, transparent: true }));
  searchSprite.position.set(0, 1.6, 0);
  searchSprite.scale.set(0.78, 0.78, 1);
  searchSprite.visible = false;
  root.add(searchSprite);

  const respawnRing = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.68, 22),
    new THREE.MeshBasicMaterial({ color: 0x00bcd4, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
  );
  respawnRing.rotation.x = -Math.PI / 2;
  respawnRing.position.y = 0.08;
  respawnRing.visible = false;
  root.add(respawnRing);

  const stunRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.44, 0.06, 8, 18),
    new THREE.MeshBasicMaterial({ color: 0xffeb3b })
  );
  stunRing.rotation.x = Math.PI / 2;
  stunRing.position.y = 1.38;
  stunRing.visible = false;
  root.add(stunRing);

  // 突進予告の矢印ライン（+Z方向へ伸び、長さは壁手前で調整）
  const chargeArrowGroup = new THREE.Group();
  chargeArrowGroup.position.y = 0.14;
  const arrowMat = new THREE.MeshBasicMaterial({
    color: 0xff2a2a,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const shaft = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 1.0), arrowMat);
  shaft.rotation.x = -Math.PI / 2;
  shaft.position.z = 0.5;
  chargeArrowGroup.add(shaft);

  const headShape = new THREE.ConeGeometry(0.38, 0.65, 3);
  const arrowHead = new THREE.Mesh(headShape, arrowMat);
  arrowHead.rotation.x = Math.PI / 2;
  arrowHead.scale.set(1.0, 1.0, 0.2);
  arrowHead.position.z = 1.0;
  chargeArrowGroup.add(arrowHead);

  chargeArrowGroup.visible = false;
  root.add(chargeArrowGroup);

  return {
    root,
    bodyPivot,
    alertSprite,
    searchSprite,
    respawnRing,
    stunRing,
    chargeArrowGroup,
    chargeArrowShaft: shaft,
    chargeArrowHead: arrowHead,
    chargeArrowMat: arrowMat,
    mainMat: bodyMat,
    normalColor: 0x00bcd4,
    normalEmissive: 0x006064,
    normalEmissiveIntensity: 0.22,
  };
}

/**
 * 3面から登場：先回り型「ヨミの実」3Dモデル（藍＆金の浮遊シード＋大きな瞳）
 */
function buildAmbusherEnemyMesh(alertTex, searchTex) {
  const root = new THREE.Group();

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.52, 18),
    new THREE.MeshBasicMaterial({ color: 0x1a1438, transparent: true, opacity: 0.28, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.78;
  root.add(bodyPivot);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x3f51b5,
    roughness: 0.35,
    metalness: 0.25,
    emissive: 0x1a237e,
    emissiveIntensity: 0.24,
  });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd54f, roughness: 0.25, metalness: 0.45 });
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xfffde7 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x111122 });

  const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 1), bodyMat);
  body.castShadow = true;
  bodyPivot.add(body);

  const crown = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.055, 8, 20), goldMat);
  crown.rotation.x = Math.PI / 2;
  bodyPivot.add(crown);

  const eyeW = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), eyeWhiteMat);
  eyeW.position.set(0, 0.05, 0.42);
  bodyPivot.add(eyeW);

  const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), pupilMat);
  pupil.position.set(0, 0.05, 0.54);
  bodyPivot.add(pupil);

  const alertSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: alertTex, transparent: true }));
  alertSprite.position.set(0, 1.82, 0);
  alertSprite.scale.set(1.0, 1.0, 1);
  alertSprite.visible = false;
  root.add(alertSprite);

  const searchSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: searchTex, transparent: true }));
  searchSprite.position.set(0, 1.75, 0);
  searchSprite.scale.set(0.84, 0.84, 1);
  searchSprite.visible = false;
  root.add(searchSprite);

  const respawnRing = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.78, 22),
    new THREE.MeshBasicMaterial({ color: 0x3f51b5, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
  );
  respawnRing.rotation.x = -Math.PI / 2;
  respawnRing.position.y = 0.08;
  respawnRing.visible = false;
  root.add(respawnRing);

  const stunRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.065, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0xffeb3b })
  );
  stunRing.rotation.x = Math.PI / 2;
  stunRing.position.y = 1.56;
  stunRing.visible = false;
  root.add(stunRing);

  return {
    root,
    bodyPivot,
    alertSprite,
    searchSprite,
    respawnRing,
    stunRing,
    mainMat: bodyMat,
    normalColor: 0x3f51b5,
    normalEmissive: 0x1a237e,
    normalEmissiveIntensity: 0.24,
  };
}

/**
 * 木の葉のブーメラン（V字リーフ型）
 */
function buildLeafBoomerangMesh(isPickup = false) {
  const group = new THREE.Group();
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x55c946,
    emissive: 0x2e7d32,
    emissiveIntensity: isPickup ? 0.45 : 0.25,
    roughness: 0.35,
    metalness: 0.08,
  });
  const veinMat = new THREE.MeshStandardMaterial({ color: 0xe6ffb8, roughness: 0.4 });

  // 2枚の葉ブレードをV字に組む
  const bladeGeo = new THREE.SphereGeometry(0.32, 12, 8);
  const left = new THREE.Mesh(bladeGeo, leafMat);
  left.scale.set(1.55, 0.2, 0.55);
  left.position.set(-0.28, 0, -0.14);
  left.rotation.y = -0.58;
  left.castShadow = true;
  group.add(left);

  const right = new THREE.Mesh(bladeGeo, leafMat);
  right.scale.set(1.55, 0.2, 0.55);
  right.position.set(0.28, 0, -0.14);
  right.rotation.y = 0.58;
  right.castShadow = true;
  group.add(right);

  const center = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), veinMat);
  center.scale.set(1.1, 0.35, 1.1);
  center.position.set(0, 0.02, 0.06);
  group.add(center);

  if (isPickup) {
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.72, 22),
      new THREE.MeshBasicMaterial({
        color: 0xb9f6ca,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = -0.35;
    group.add(halo);
  }
  return group;
}

/**
 * パワー餌（きらめく青い光のクリスタル）
 */
function buildPowerPelletMesh() {
  const group = new THREE.Group();
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x4fc3f7,
    emissive: 0x0288d1,
    emissiveIntensity: 0.9,
    roughness: 0.15,
    metalness: 0.2,
  });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 1), coreMat);
  core.castShadow = true;
  group.add(core);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x81d4fa,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.68, 22), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.35;
  group.add(ring);

  return { group, core, ring };
}

/**
 * ボーナスフルーツ（橋の中央に現れるつやつやの木の実）
 */
function buildFruitMesh() {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xff3b5c,
    emissive: 0xff1744,
    emissiveIntensity: 0.24,
    roughness: 0.28,
    metalness: 0.08,
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 14), bodyMat);
  body.scale.set(1.06, 0.94, 1.06);
  body.castShadow = true;
  group.add(body);

  const stemMat = new THREE.MeshStandardMaterial({ color: 0x6d4c41, roughness: 0.7 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.28, 6), stemMat);
  stem.position.set(0, 0.44, 0);
  stem.rotation.z = 0.22;
  group.add(stem);

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4caf50, roughness: 0.5 });
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), leafMat);
  leaf.scale.set(1.4, 0.28, 0.8);
  leaf.position.set(0.16, 0.46, 0);
  leaf.rotation.z = 0.35;
  group.add(leaf);

  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xffe082,
    transparent: true,
    opacity: 0.4,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.54, 0.78, 22), haloMat);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = -0.34;
  group.add(halo);

  return { group, halo };
}

/**
 * ふわふわ浮かぶ雲
 */
function buildCloud(scale = 1) {
  const cloud = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.0,
    emissive: 0xdff2ff,
    emissiveIntensity: 0.18,
  });
  const puffs = [
    [0, 0, 0, 1.3],
    [-1.1, -0.15, 0.1, 0.95],
    [1.15, -0.1, -0.15, 1.0],
    [0.4, 0.45, 0.15, 0.85],
    [-0.45, 0.38, -0.1, 0.78],
  ];
  for (const [x, y, z, r] of puffs) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(1.15, 0.65, 0.95);
    cloud.add(mesh);
  }
  cloud.scale.setScalar(scale);
  return cloud;
}

export class GardenScene {
  constructor(canvas, initialDots) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.scene.background = createSkyGradientTexture();
    this.scene.fog = new THREE.Fog('#c9ecff', 42, 105);

    this.camera = new THREE.PerspectiveCamera(
      CONFIG.camera.fov,
      1,
      CONFIG.camera.near,
      CONFIG.camera.far
    );

    this.bridgeFadeMaterials = [];
    this.bridgeOpacity = 1.0;
    this.flowerHeads = [];
    this.flowerMeshes = [];
    this.clouds = [];
    this.dotMeshes = new Map();
    this.bursts = [];

    this._setupLights();
    this._buildSkyAndIsland();
    this._buildPaths();
    this._buildBridge();
    this._buildDecorations();

    this.mogu = buildMoguMesh();
    this.scene.add(this.mogu.root);

    this._beamTexture = createBeamTexture();
    this._alertTexture = createBadgeSpriteTexture('！', '#ff4d4f', '#ffffff');
    this._searchTexture = createBadgeSpriteTexture('？', '#7e57c2', '#ffffff');
    this.enemyMeshes = new Map();
    this.pelletMeshes = new Map();
    this.fruitObj = buildFruitMesh();
    this.fruitObj.group.visible = false;
    this.scene.add(this.fruitObj.group);
    this.boomPickupMesh = buildLeafBoomerangMesh(true);
    this.boomPickupMesh.visible = false;
    this.scene.add(this.boomPickupMesh);
    this.boomFlyMesh = buildLeafBoomerangMesh(false);
    this.boomFlyMesh.visible = false;
    this.scene.add(this.boomFlyMesh);

    // ブーメラン自動照準マーク（狙っている敵の頭上・周囲に小さく表示）
    this.aimReticle = new THREE.Group();
    const reticleRing = new THREE.Mesh(
      new THREE.RingGeometry(0.58, 0.72, 24),
      new THREE.MeshBasicMaterial({
        color: 0x76ff03,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    reticleRing.rotation.x = -Math.PI / 2;
    this.aimReticle.add(reticleRing);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.05, 0.34),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      tick.position.set(Math.sin(a) * 0.74, 0.02, Math.cos(a) * 0.74);
      tick.rotation.y = a;
      this.aimReticle.add(tick);
    }
    this.aimReticle.visible = false;
    this.scene.add(this.aimReticle);

    this.syncDots(initialDots);

    this.resize();
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xd9f2ff, 0x7cb868, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff6dc, 1.35);
    sun.position.set(16, 28, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 72;
    const s = 18;
    sun.shadow.camera.left = -s;
    sun.shadow.camera.right = s;
    sun.shadow.camera.top = s;
    sun.shadow.camera.bottom = -s;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0xa9dcff, 0.45);
    rim.position.set(-14, 10, -16);
    this.scene.add(rim);
  }

  _buildSkyAndIsland() {
    const grassTex = createGrassTexture();

    // メインの浮島（緑の上面）
    const topGeo = new THREE.BoxGeometry(25.2, 0.9, 25.2);
    const grassMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.92,
      metalness: 0.0,
    });
    const topMesh = new THREE.Mesh(topGeo, grassMat);
    topMesh.position.y = -0.46;
    topMesh.receiveShadow = true;
    this.scene.add(topMesh);

    // 外周の柔らかい縁どり芝生リップ
    const rimGeo = new THREE.BoxGeometry(26.0, 0.36, 26.0);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x62bd58, roughness: 0.95 });
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.position.y = -0.76;
    this.scene.add(rimMesh);

    // 浮島の土・岩の下面（テーパー）
    const soilGeo = new THREE.CylinderGeometry(16.6, 8.8, 5.2, 8);
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x9b7a58, roughness: 0.95 });
    const soilMesh = new THREE.Mesh(soilGeo, soilMat);
    soilMesh.rotation.y = Math.PI / 8;
    soilMesh.position.y = -3.45;
    this.scene.add(soilMesh);

    const rockGeo = new THREE.ConeGeometry(8.9, 4.8, 8);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x7a6552, roughness: 0.96 });
    const rockMesh = new THREE.Mesh(rockGeo, rockMat);
    rockMesh.rotation.y = Math.PI / 8;
    rockMesh.rotation.x = Math.PI;
    rockMesh.position.y = -8.4;
    this.scene.add(rockMesh);

    // 周りに浮かぶ雲
    const cloudConfigs = [
      { x: -20, y: -2.2, z: -14, s: 1.5, speed: 0.14 },
      { x: 21, y: -1.6, z: -11, s: 1.35, speed: -0.11 },
      { x: -22, y: -3.5, z: 10, s: 1.25, speed: 0.09 },
      { x: 19, y: -4.2, z: 14, s: 1.55, speed: -0.13 },
      { x: -4, y: -5.5, z: -24, s: 1.75, speed: 0.08 },
    ];
    for (const c of cloudConfigs) {
      const cloud = buildCloud(c.s);
      cloud.position.set(c.x, c.y, c.z);
      this.scene.add(cloud);
      this.clouds.push({ mesh: cloud, baseX: c.x, speed: c.speed, phase: c.z });
    }
  }

  _buildPaths() {
    const stoneTex = createStonePathTexture();
    const S = CONFIG.stage;
    const hw = S.pathHalfWidth;
    const rx = S.ringCenterX;
    const rz = S.ringCenterZ;
    const fullW = hw * 2;
    const sideLen = (rx + hw) * 2;

    const makeRoadMat = (rxRep, ryRep) => {
      const t = stoneTex.clone();
      t.needsUpdate = true;
      t.repeat.set(rxRep, ryRep);
      return new THREE.MeshStandardMaterial({
        map: t,
        roughness: 0.88,
        metalness: 0.02,
      });
    };

    const yPath = 0.015;
    const hPath = 0.06;

    // 北外周
    const north = new THREE.Mesh(new THREE.BoxGeometry(sideLen, hPath, fullW), makeRoadMat(7, 1));
    north.position.set(0, yPath, -rz);
    north.receiveShadow = true;
    this.scene.add(north);

    // 南外周
    const south = new THREE.Mesh(new THREE.BoxGeometry(sideLen, hPath, fullW), makeRoadMat(7, 1));
    south.position.set(0, yPath, rz);
    south.receiveShadow = true;
    this.scene.add(south);

    // 西外周
    const west = new THREE.Mesh(new THREE.BoxGeometry(fullW, hPath, sideLen - fullW * 2), makeRoadMat(1, 5));
    west.position.set(-rx, yPath, 0);
    west.receiveShadow = true;
    this.scene.add(west);

    // 東外周
    const east = new THREE.Mesh(new THREE.BoxGeometry(fullW, hPath, sideLen - fullW * 2), makeRoadMat(1, 5));
    east.position.set(rx, yPath, 0);
    east.receiveShadow = true;
    this.scene.add(east);

    // 中央の南北下道（橋の真下をくぐる）
    const underLen = (rz - hw) * 2 + 0.1;
    const underpass = new THREE.Mesh(new THREE.BoxGeometry(fullW, hPath, underLen), makeRoadMat(1, 5.2));
    underpass.position.set(0, yPath, 0);
    underpass.receiveShadow = true;
    this.scene.add(underpass);

    // スタート地点（外周の南）のやさしい葉っぱマーク
    const startRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    });
    const startRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.98, 24), startRingMat);
    startRing.rotation.x = -Math.PI / 2;
    startRing.position.set(S.startPos.x, 0.06, S.startPos.z);
    this.scene.add(startRing);

    // 低めの白い縁石（外周の外側）
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.8 });
    const curbOuter = rx + hw + 0.2;
    const curbH = 0.28;
    const curbs = [
      { w: curbOuter * 2 + 0.35, d: 0.35, x: 0, z: -curbOuter },
      { w: curbOuter * 2 + 0.35, d: 0.35, x: 0, z: curbOuter },
      { w: 0.35, d: curbOuter * 2, x: -curbOuter, z: 0 },
      { w: 0.35, d: curbOuter * 2, x: curbOuter, z: 0 },
    ];
    for (const c of curbs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(c.w, curbH, c.d), curbMat);
      m.position.set(c.x, curbH * 0.5, c.z);
      m.receiveShadow = true;
      m.castShadow = true;
      this.scene.add(m);
    }
  }

  _registerBridgeMat(mat) {
    mat.transparent = true;
    mat.opacity = 1;
    this.bridgeFadeMaterials.push(mat);
    return mat;
  }

  _buildBridge() {
    const S = CONFIG.stage;
    const woodTex = createWoodPlankTexture();
    const deckMat = this._registerBridgeMat(
      new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72, metalness: 0.04 })
    );
    const beamMat = this._registerBridgeMat(
      new THREE.MeshStandardMaterial({ color: 0x8f5b34, roughness: 0.78 })
    );
    const railMat = this._registerBridgeMat(
      new THREE.MeshStandardMaterial({ color: 0xf5e9d3, roughness: 0.65 })
    );

    this.bridgeGroup = new THREE.Group();
    this.scene.add(this.bridgeGroup);

    const endX = S.bridgeEndX;
    const width = S.bridgeHalfWidth * 2;
    const segments = 34;
    const stepX = (endX * 2) / segments;
    const deckThickness = 0.24;

    // 橋と両端の坂を滑らかな板セグメントで構築
    for (let i = 0; i < segments; i++) {
      const x0 = -endX + i * stepX;
      const x1 = x0 + stepX;
      const xm = (x0 + x1) * 0.5;
      const y0 = getBridgeHeight(x0);
      const y1 = getBridgeHeight(x1);
      const ym = (y0 + y1) * 0.5;
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy) + 0.06;
      const slopeAngle = Math.atan2(dy, dx);

      // デッキ板
      const deck = new THREE.Mesh(new THREE.BoxGeometry(len, deckThickness, width), deckMat);
      deck.position.set(xm, ym - deckThickness * 0.5, 0);
      deck.rotation.z = slopeAngle;
      deck.castShadow = true;
      deck.receiveShadow = true;
      this.bridgeGroup.add(deck);

      // 左右の縁ビーム（厚みを強調して立体交差を見やすく）
      const railZ = S.bridgeHalfWidth - 0.1;
      for (const side of [-1, 1]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(len, 0.28, 0.22), beamMat);
        beam.position.set(xm, ym - 0.12, side * railZ);
        beam.rotation.z = slopeAngle;
        beam.castShadow = true;
        this.bridgeGroup.add(beam);

        // 手すりバー
        const railBar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.09, 0.09), railMat);
        railBar.position.set(xm, ym + 0.42, side * railZ);
        railBar.rotation.z = slopeAngle;
        this.bridgeGroup.add(railBar);
      }

      // 支柱ポスト（数セグメントおき）
      if (i % 4 === 0 || i === segments - 1) {
        const postX = i === segments - 1 ? x1 : x0;
        const postY = getBridgeHeight(postX);
        for (const side of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.58, 8), beamMat);
          post.position.set(postX, postY + 0.24, side * (S.bridgeHalfWidth - 0.1));
          post.castShadow = true;
          this.bridgeGroup.add(post);
        }
      }
    }

    // 橋の下を支える柱（下道の幅 x: ±1.6 の外側に配置）
    const pillarPositions = [-4.2, 4.2];
    for (const px of pillarPositions) {
      const py = getBridgeHeight(px);
      for (const side of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, py, 10), beamMat);
        pillar.position.set(px, py * 0.5, side * (S.bridgeHalfWidth - 0.35));
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        this.bridgeGroup.add(pillar);
      }
    }
  }

  _buildDecorations() {
    // 北と南の大きな花（STEP 2 で視線を遮るメインオブジェクト）
    const flowers = buildFlowerPositions(1);
    for (const f of flowers) {
      const built = buildGiantFlower(f);
      built.group.position.set(f.x, 0, f.z);
      this.scene.add(built.group);
      this.flowerHeads.push({ head: built.head, phase: f.x * 0.7 + f.z * 0.4 });
      this.flowerMeshes.push(built.group);
    }

    // 内庭を明るく彩る小さな草むらの茂み
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x56b95c, roughness: 0.8 });
    const bushSpots = [
      [-6.8, -6.8, 0.7],
      [-2.8, -6.9, 0.55],
      [2.8, -6.9, 0.55],
      [6.8, -6.8, 0.7],
      [-6.8, 6.8, 0.7],
      [-2.8, 6.9, 0.55],
      [2.8, 6.9, 0.55],
      [6.8, 6.8, 0.7],
      [-6.8, -3.1, 0.55],
      [6.8, -3.1, 0.55],
      [-6.8, 3.1, 0.55],
      [6.8, 3.1, 0.55],
    ];
    for (const [x, z, s] of bushSpots) {
      const bush = new THREE.Mesh(new THREE.SphereGeometry(s, 10, 8), bushMat);
      bush.position.set(x, s * 0.55, z);
      bush.scale.set(1.15, 0.82, 1.05);
      bush.castShadow = true;
      bush.receiveShadow = true;
      this.scene.add(bush);
    }
  }

  /**
   * ドット群を初期化 / リセットする。
   */
  syncDots(dots) {
    for (const entry of this.dotMeshes.values()) {
      this.scene.remove(entry.group);
    }
    this.dotMeshes.clear();

    const coreGeo = new THREE.SphereGeometry(0.24, 14, 12);
    const haloGeo = new THREE.SphereGeometry(0.4, 12, 10);
    const beamGeo = new THREE.CylinderGeometry(0.18, 0.42, 3.2, 14, 1, true);

    for (const dot of dots) {
      const group = new THREE.Group();
      group.position.set(dot.x, dot.y, dot.z);

      const coreMat = new THREE.MeshStandardMaterial({
        color: 0xfff3a1,
        emissive: 0xffc107,
        emissiveIntensity: dot.zone === 'underpass' ? 0.95 : 0.72,
        roughness: 0.2,
        metalness: 0.1,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      group.add(core);

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xffe066,
        transparent: true,
        opacity: dot.zone === 'underpass' ? 0.36 : 0.24,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      group.add(halo);

      // 最後の数粒を目立たせる光の柱（通常時は非表示）
      const beamMat = new THREE.MeshBasicMaterial({
        map: this._beamTexture,
        color: 0xffe875,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 1.45;
      beam.visible = false;
      group.add(beam);

      group.visible = !dot.collected;
      this.scene.add(group);
      this.dotMeshes.set(dot.id, {
        group,
        core,
        coreMat,
        halo,
        haloMat,
        beam,
        beamMat,
        baseY: dot.y,
        phase: dot.id * 0.63,
        isBridge: dot.layer === LAYER_BRIDGE,
      });
    }
  }

  /**
   * 粒を取得したときの小さな光のバースト
   */
  spawnPickupBurst(x, y, z) {
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfff08a,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.36, 18), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y, z);
    this.scene.add(ring);
    this.bursts.push({ mesh: ring, mat: ringMat, age: 0, maxAge: 0.32 });
  }

  /**
   * 画面サイズ・縦横比に合わせて、庭園全体が収まる固定カメラ位置を計算する。
   */
  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);

    const aspect = Math.max(0.35, w / Math.max(1, h));
    this.camera.aspect = aspect;

    const C = CONFIG.camera;
    const vFovRad = THREE.MathUtils.degToRad(C.fov);
    const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * aspect);
    const elevRad = THREE.MathUtils.degToRad(C.elevationDeg);

    // 縦画面（スマホ）と横画面（PC）のどちらでも外周の四辺が収まる距離を選ぶ
    const distForWidth = C.fitRadiusWidth / Math.sin(hFovRad / 2);
    const projectedDepth = C.fitRadiusDepth * Math.sin(elevRad);
    let distForHeight = projectedDepth / Math.sin(vFovRad / 2);
    if (aspect < 0.85) {
      distForHeight *= C.portraitTopMarginFactor;
    }

    const distance = Math.max(distForWidth, distForHeight);
    const look = C.lookAt;
    const camY = look.y + Math.sin(elevRad) * distance;
    const camZ = look.z + Math.cos(elevRad) * distance;

    this.camera.position.set(look.x, camY, camZ);
    this.camera.lookAt(look.x, look.y, look.z);
    this.camera.far = Math.max(C.far, distance + 120);
    this.camera.updateProjectionMatrix();

    // カメラ距離に応じてフォグを連動させ、スマホ縦画面でも庭園が白飛びしないようにする
    if (this.scene.fog) {
      this.scene.fog.near = distance + 28;
      this.scene.fog.far = distance + 92;
    }
  }

  /**
   * パワー餌を初期化 / リセットする。
   */
  syncPowerPellets(pellets) {
    for (const entry of this.pelletMeshes.values()) {
      this.scene.remove(entry.group);
    }
    this.pelletMeshes.clear();

    for (const p of pellets) {
      const built = buildPowerPelletMesh();
      built.group.position.set(p.x, p.y, p.z);
      built.group.visible = !p.collected;
      this.scene.add(built.group);
      this.pelletMeshes.set(p.id, { ...built, baseY: p.y });
    }
  }

  /**
   * ステージに応じて大きな花の色合いを切り替える。
   */
  syncFlowersForStage(stageNumber = 1) {
    for (const g of this.flowerMeshes) {
      this.scene.remove(g);
    }
    this.flowerMeshes = [];
    this.flowerHeads = [];
    const flowers = buildFlowerPositions(stageNumber);
    for (const f of flowers) {
      const built = buildGiantFlower(f);
      built.group.position.set(f.x, 0, f.z);
      this.scene.add(built.group);
      this.flowerHeads.push({ head: built.head, phase: f.x * 0.7 + f.z * 0.4 });
      this.flowerMeshes.push(built.group);
    }
  }

  /**
   * 敵メッシュ群を初期化 / リセットする。
   */
  syncEnemies(enemies) {
    for (const entry of this.enemyMeshes.values()) {
      this.scene.remove(entry.root);
    }
    this.enemyMeshes.clear();

    for (const enemy of enemies) {
      let built;
      if (enemy.id === 'fluff') {
        built = buildFluffEnemyMesh(this._alertTexture, this._searchTexture);
      } else if (enemy.id === 'speeder') {
        built = buildSpeederEnemyMesh(this._alertTexture, this._searchTexture);
      } else if (enemy.id === 'ambusher') {
        built = buildAmbusherEnemyMesh(this._alertTexture, this._searchTexture);
      } else {
        built = buildSpearEnemyMesh(this._alertTexture, this._searchTexture);
      }
      built.root.position.set(enemy.x, enemy.y, enemy.z);
      built.root.rotation.y = enemy.facingAngle;
      this.scene.add(built.root);
      this.enemyMeshes.set(enemy.id, { ...built, baseBodyY: built.bodyPivot.position.y });
    }
  }

  /**
   * 毎フレームの描画更新
   */
  update({
    time,
    dt,
    player,
    dots,
    pellets = [],
    fruit = null,
    boomerang = null,
    aimTarget = null,
    enemies = [],
    remainingCount,
    bridgeTargetOpacity,
    isMoving,
    moveSpeedRatio,
    isDashing = false,
    jumpHeight = 0,
    invulnTimer = 0,
    powerTimer = 0,
  }) {
    // 1) モグの姿勢とアニメーション
    this.mogu.root.position.set(player.x, player.y, player.z);
    this.mogu.root.rotation.y = player.facingAngle;

    // 復帰後の無敵中は点滅して分かりやすくする
    if (invulnTimer > 0) {
      this.mogu.bodyPivot.visible = Math.sin(time * 28.0) > -0.25;
    } else {
      this.mogu.bodyPivot.visible = true;
    }

    const bob = isDashing
      ? 0.22
      : isMoving
        ? Math.abs(Math.sin(time * 13.0)) * 0.14
        : Math.sin(time * 3.2) * 0.04;
    this.mogu.bodyPivot.position.y = 0.56 + bob + jumpHeight;
    this.mogu.bodyPivot.rotation.x = isDashing ? 0.34 : isMoving ? 0.18 * moveSpeedRatio : 0;
    this.mogu.bodyPivot.scale.set(
      isDashing ? 0.92 : jumpHeight > 0.1 ? 1.06 : 1,
      isDashing ? 0.9 : jumpHeight > 0.1 ? 0.92 : 1,
      isDashing ? 1.24 : 1
    );

    // ジャンプ中は影を少し小さく薄くして高さを視覚的に分かりやすくする
    const shadowScale = Math.max(0.42, 1 - jumpHeight * 0.28);
    this.mogu.shadowDisc.scale.setScalar(shadowScale);

    const flap = isDashing
      ? 0.32
      : jumpHeight > 0.1
        ? Math.sin(time * 26.0) * 0.42
        : isMoving
          ? Math.sin(time * 18.0) * 0.24
          : Math.sin(time * 2.5) * 0.06;
    this.mogu.leftWingPivot.rotation.z = flap;
    this.mogu.rightWingPivot.rotation.z = -flap;
    this.mogu.tailPivot.rotation.x = isMoving ? 0.15 + Math.sin(time * 14.0) * 0.1 : Math.sin(time * 3.0) * 0.06;

    // 1.5) 敵の描画更新（上下の浮遊は見た目だけで、当たり判定には影響しない）
    const powerWarning = powerTimer > 0 && powerTimer <= CONFIG.power.warningSec;
    const flashBlue = powerWarning ? Math.sin(time * 22.0) > 0 : true;

    for (const enemy of enemies) {
      const entry = this.enemyMeshes.get(enemy.id);
      if (!entry) continue;
      entry.root.position.set(enemy.x, enemy.y, enemy.z);
      entry.root.rotation.y = enemy.facingAngle;

      if (enemy.aiState === 'eaten') {
        entry.bodyPivot.visible = false;
        entry.alertSprite.visible = false;
        entry.searchSprite.visible = false;
        entry.respawnRing.visible = false;
        if (entry.stunRing) entry.stunRing.visible = false;
        if (entry.chargeArrowGroup) entry.chargeArrowGroup.visible = false;
        continue;
      }

      if (enemy.aiState === 'respawning') {
        entry.bodyPivot.visible = false;
        entry.alertSprite.visible = false;
        entry.searchSprite.visible = false;
        entry.respawnRing.visible = true;
        if (entry.stunRing) entry.stunRing.visible = false;
        if (entry.chargeArrowGroup) entry.chargeArrowGroup.visible = false;
        const pulse = 0.8 + Math.sin(time * 16.0) * 0.35;
        entry.respawnRing.scale.setScalar(pulse);
        continue;
      }

      entry.bodyPivot.visible = true;
      entry.respawnRing.visible = false;

      if (entry.stunRing) {
        const stunned = (enemy.stunTimer || 0) > 0;
        entry.stunRing.visible = stunned;
        if (stunned) {
          entry.stunRing.rotation.z = time * 10.0;
          entry.bodyPivot.rotation.z = Math.sin(time * 22.0) * 0.14;
        } else {
          entry.bodyPivot.rotation.z = 0;
        }
      }

      const isTelegraphing =
        enemy.aiState !== 'frightened' &&
        (enemy.stunTimer || 0) <= 0 &&
        (enemy.chargeTelegraphTimer || 0) > 0;

      if (entry.chargeArrowGroup) {
        entry.chargeArrowGroup.visible = isTelegraphing;
        if (isTelegraphing) {
          const arrowLen = Math.max(0.8, enemy.chargeTelegraphLen || 3.2);
          const shaftLen = Math.max(0.4, arrowLen - 0.65);
          entry.chargeArrowShaft.scale.set(1, shaftLen, 1);
          entry.chargeArrowShaft.position.z = shaftLen * 0.5;
          entry.chargeArrowHead.position.z = shaftLen + 0.25;
          entry.chargeArrowMat.opacity = 0.65 + (Math.sin(time * 38.0) > 0 ? 0.32 : 0);
        }
      }

      if (enemy.aiState === 'frightened') {
        if (flashBlue) {
          entry.mainMat.color.setHex(0x29b6f6);
          entry.mainMat.emissive.setHex(0x0277bd);
          entry.mainMat.emissiveIntensity = 0.42;
        } else {
          entry.mainMat.color.setHex(0xffffff);
          entry.mainMat.emissive.setHex(0xffca28);
          entry.mainMat.emissiveIntensity = 0.35;
        }
      } else if (isTelegraphing) {
        const flashRed = Math.sin(time * 36.0) > 0;
        entry.mainMat.color.setHex(flashRed ? 0xff1744 : 0xffab91);
        entry.mainMat.emissive.setHex(0xd50000);
        entry.mainMat.emissiveIntensity = flashRed ? 0.72 : 0.35;
      } else {
        entry.mainMat.color.setHex(entry.normalColor);
        entry.mainMat.emissive.setHex(entry.normalEmissive);
        entry.mainMat.emissiveIntensity = entry.normalEmissiveIntensity;
      }

      const phase = enemy.id === 'fluff' ? 1.7 : 0.0;
      const hover = Math.sin(time * enemy.hoverSpeed + phase) * enemy.hoverAmp;
      entry.bodyPivot.position.y = entry.baseBodyY + hover;

      if (enemy.id === 'fluff') {
        const puff = 1 + Math.sin(time * 2.8 + phase) * 0.04;
        entry.bodyPivot.scale.set(puff, 1 / Math.sqrt(puff), puff);
      } else {
        entry.bodyPivot.rotation.x = enemy.aiState === 'chase' ? 0.2 : 0.06;
      }

      entry.alertSprite.visible = enemy.aiState === 'alert';
      entry.searchSprite.visible = enemy.aiState === 'search';
    }

    // 1.7) パワー餌アニメーション
    for (const p of pellets) {
      const entry = this.pelletMeshes.get(p.id);
      if (!entry) continue;
      entry.group.visible = !p.collected;
      if (!p.collected) {
        entry.group.position.y = entry.baseY + Math.sin(time * 4.2 + p.x) * 0.1;
        entry.core.rotation.y = time * 2.4;
        const s = 0.95 + Math.sin(time * 6.0) * 0.12;
        entry.ring.scale.setScalar(s);
      }
    }

    // 1.8) フルーツアニメーション
    if (fruit && fruit.active && !fruit.collected) {
      this.fruitObj.group.visible = true;
      this.fruitObj.group.position.set(fruit.x, fruit.y + Math.sin(time * 5.0) * 0.12, fruit.z);
      this.fruitObj.group.rotation.y = time * 1.8;
      const blink = fruit.timer <= 2.2 ? Math.sin(time * 20.0) > -0.2 : true;
      this.fruitObj.group.visible = blink;
    } else {
      this.fruitObj.group.visible = false;
    }

    // 1.9) ブーメラン描画（取得前ドロップ & 飛行中）
    if (boomerang && boomerang.pickup && boomerang.pickup.active && !boomerang.pickup.collected) {
      this.boomPickupMesh.visible = true;
      this.boomPickupMesh.position.set(
        boomerang.pickup.x,
        boomerang.pickup.y + Math.sin(time * 4.5) * 0.12,
        boomerang.pickup.z
      );
      this.boomPickupMesh.rotation.y = time * 2.6;
    } else {
      this.boomPickupMesh.visible = false;
    }

    if (boomerang && boomerang.status === 'flying') {
      this.boomFlyMesh.visible = true;
      this.boomFlyMesh.position.set(boomerang.x, boomerang.y, boomerang.z);
      this.boomFlyMesh.rotation.y = boomerang.spinAngle;
    } else {
      this.boomFlyMesh.visible = false;
    }

    // 1.95) ブーメラン自動照準マーク
    if (aimTarget && aimTarget.enemy && boomerang && boomerang.status === 'ready') {
      const te = aimTarget.enemy;
      this.aimReticle.visible = true;
      this.aimReticle.position.set(te.x, te.y + 0.14, te.z);
      this.aimReticle.rotation.y = time * 2.2;
      const baseScale = te.id === 'fluff' ? 1.35 : 0.96;
      const pulse = baseScale * (0.95 + Math.sin(time * 9.0) * 0.08);
      this.aimReticle.scale.setScalar(pulse);
    } else {
      this.aimReticle.visible = false;
    }

    // 2) 橋の透過（下道を通過するとき頭上を透かす）
    const fadeLerp = 1 - Math.exp(-CONFIG.bridgeFade.fadeSpeed * dt);
    this.bridgeOpacity += (bridgeTargetOpacity - this.bridgeOpacity) * fadeLerp;
    const translucent = this.bridgeOpacity < 0.985;
    for (const mat of this.bridgeFadeMaterials) {
      mat.opacity = this.bridgeOpacity;
      mat.depthWrite = !translucent;
    }

    // 3) 光の粒（最後の数粒は強く発光 + 光の柱）
    const highlightLast = remainingCount > 0 && remainingCount <= CONFIG.dots.lastHighlightCount;
    for (const dot of dots) {
      const entry = this.dotMeshes.get(dot.id);
      if (!entry) continue;
      if (dot.collected) {
        entry.group.visible = false;
        continue;
      }
      entry.group.visible = true;
      entry.group.position.y = entry.baseY + Math.sin(time * 3.2 + entry.phase) * 0.09;

      if (highlightLast) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 8.5 + entry.phase);
        const s = 1.18 + pulse * 0.38;
        entry.core.scale.setScalar(s);
        entry.coreMat.emissiveIntensity = 1.25 + pulse * 0.9;
        entry.halo.scale.setScalar(1.35 + pulse * 0.6);
        entry.haloMat.opacity = 0.45 + pulse * 0.3;
        entry.beam.visible = true;
        entry.beamMat.opacity = 0.42 + pulse * 0.4;
      } else {
        entry.core.scale.setScalar(1);
        entry.halo.scale.setScalar(1);
        entry.beam.visible = false;
      }
    }

    // 4) 花のやさしい揺れ
    for (const f of this.flowerHeads) {
      f.head.rotation.z = Math.sin(time * 1.4 + f.phase) * 0.04;
    }

    // 5) 雲の流れ
    for (const c of this.clouds) {
      c.mesh.position.x = c.baseX + Math.sin(time * 0.16 + c.phase) * 1.2;
    }

    // 6) 取得バースト
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      const t = b.age / b.maxAge;
      if (t >= 1) {
        this.scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        b.mat.dispose();
        this.bursts.splice(i, 1);
      } else {
        b.mesh.scale.setScalar(1 + t * 2.2);
        b.mat.opacity = 0.9 * (1 - t);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  /**
   * ワールド座標を画面上のCSSピクセル座標に投影する（得点ポップアップ用）。
   */
  worldToScreen(x, y, z) {
    const v = new THREE.Vector3(x, y, z);
    v.project(this.camera);
    const w = window.innerWidth;
    const h = window.innerHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
    };
  }

  /**
   * マウス座標を現在のプレイヤー高度の水平面に投影したワールド座標を返す。
   */
  projectPointerToWorldPlane(clientX, clientY, planeY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);

    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
    const hit = new THREE.Vector3();
    const ok = raycaster.ray.intersectPlane(plane, hit);
    return ok ? { x: hit.x, z: hit.z } : null;
  }
}
