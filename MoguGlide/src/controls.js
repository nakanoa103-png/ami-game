/**
 * 空とぶモグの光の庭 — 入力コントローラー（STEP 4）
 * - スマホ：ドラッグ移動・フリック/ボタンダッシュ・短タップ or 2本目タップでブーメラン投擲
 *           選択式の「傾き操作」（基準姿勢リセット対応、不可時はドラッグへ安全フォールバック）
 *           傾き操作中は画面タップでダッシュ、葉ボタンで投擲
 * - PC　　：ドラッグ方式（初期値）／カーソル追従方式の切替
 *           右クリックでカーソル方向へブーメラン投擲（移動開始・ダッシュはしない）
 *           Space/Shift/ボタンでダッシュ、Eキー/葉ボタンでも投擲可能
 */
import { CONFIG } from './config.js';

function loadSavedPcMode() {
  try {
    const saved = window.localStorage.getItem(CONFIG.controls.pcControlModeStorageKey);
    if (saved === 'drag' || saved === 'follow') return saved;
  } catch {
    // ストレージ不可時は初期設定を使う
  }
  return CONFIG.controls.pcDefaultMode;
}

function savePcMode(mode) {
  try {
    window.localStorage.setItem(CONFIG.controls.pcControlModeStorageKey, mode);
  } catch {
    // ストレージ不可時は無視
  }
}

export class InputController {
  constructor(canvas, joystickElements, onModeChange = null) {
    this.canvas = canvas;
    this.joy = joystickElements;
    this.onModeChange = onModeChange;

    // PC操作方式（'drag' | 'follow'）
    this.pcMode = loadSavedPcMode();

    // スマホ操作方式（'drag' | 'tilt'）
    this.touchControlMode = 'drag';
    this.tiltSupported = typeof window !== 'undefined' && typeof window.DeviceOrientationEvent !== 'undefined';
    this.tiltActive = false;
    this.tiltBeta = 0;
    this.tiltGamma = 0;
    this.tiltBaseBeta = null;
    this.tiltBaseGamma = null;
    this._onOrientationBound = (e) => this._onDeviceOrientation(e);

    // 統一ドラッグ状態（スマホタッチ / PC左ドラッグ共通）
    this.dragPointerId = null;
    this.dragPointerType = null;
    this.anchorX = 0;
    this.anchorY = 0;
    this.currentX = 0;
    this.currentY = 0;
    this.dragDirX = 0;
    this.dragDirZ = 0;
    this.dragStrength = 0;

    // フリックダッシュ＆短タップ投擲検出用
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.dragStartTime = 0;
    this.flickEvaluated = false;

    // PCカーソル追従状態
    this.mouseActive = false;
    this.mouseClientX = 0;
    this.mouseClientY = 0;
    this.followSuppressed = false;
    this.suppressOriginX = 0;
    this.suppressOriginY = 0;

    // 端末モード
    this.isTouchMode = false;

    // キーボード状態（WASD / 矢印）
    this.keys = new Set();

    // 要求キュー
    this.pendingDash = null;  // { mode: 'dir' | 'cursor' | 'facing', dirX, dirZ, clientX, clientY }
    this.pendingThrow = null; // { mode: 'dir' | 'cursor' | 'facing', dirX, dirZ, clientX, clientY }

    const likelyTouch =
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
      'ontouchstart' in window;
    if (likelyTouch) {
      this._setTouchMode(true);
    }

    this.enabled = true;
    this._bindEvents();
    this._notifyModeChange();
  }

  getPcMode() {
    return this.pcMode;
  }

  getTouchControlMode() {
    return this.touchControlMode;
  }

  setPcMode(mode) {
    if (mode !== 'drag' && mode !== 'follow') return;
    if (this.pcMode === mode) return;
    this.pcMode = mode;
    savePcMode(mode);
    this.resetAll();
    this._notifyModeChange();
  }

  /**
   * スマホの「ドラッグ／傾き操作」を切り替える。利用不可時は { ok: false, reason } を返す。
   */
  async setTouchControlMode(mode) {
    if (mode === 'drag') {
      this._stopTiltListener();
      this.touchControlMode = 'drag';
      this.resetAll();
      this._notifyModeChange();
      return { ok: true };
    }

    if (!this.tiltSupported) {
      return { ok: false, reason: 'この端末・ブラウザでは傾きセンサーを利用できません。' };
    }

    try {
      if (typeof window.DeviceOrientationEvent.requestPermission === 'function') {
        const res = await window.DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') {
          return { ok: false, reason: '傾きセンサーの利用が許可されませんでした。' };
        }
      }
    } catch {
      return { ok: false, reason: '傾きセンサーの許可取得に失敗しました。' };
    }

    this.touchControlMode = 'tilt';
    this.tiltBaseBeta = null;
    this.tiltBaseGamma = null;
    this._startTiltListener();
    this.resetAll();
    this._notifyModeChange();
    return { ok: true };
  }

  recalibrateTilt() {
    this.tiltBaseBeta = this.tiltBeta;
    this.tiltBaseGamma = this.tiltGamma;
  }

  _startTiltListener() {
    if (this.tiltActive) return;
    window.addEventListener('deviceorientation', this._onOrientationBound, true);
    this.tiltActive = true;
  }

  _stopTiltListener() {
    if (!this.tiltActive) return;
    window.removeEventListener('deviceorientation', this._onOrientationBound, true);
    this.tiltActive = false;
  }

  _onDeviceOrientation(e) {
    if (typeof e.beta !== 'number' || typeof e.gamma !== 'number') return;
    this.tiltBeta = e.beta;
    this.tiltGamma = e.gamma;
    if (this.tiltBaseBeta === null || this.tiltBaseGamma === null) {
      this.tiltBaseBeta = e.beta;
      this.tiltBaseGamma = e.gamma;
    }
  }

  _notifyModeChange() {
    document.body.dataset.pcMode = this.pcMode;
    document.body.dataset.touchMode = this.touchControlMode;
    if (typeof this.onModeChange === 'function') {
      this.onModeChange(this.pcMode, this.touchControlMode);
    }
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this.resetAll();
    }
  }

  resetAll() {
    this._endDrag();
    this.mouseActive = false;
    this.followSuppressed = true;
    this.suppressOriginX = this.mouseClientX;
    this.suppressOriginY = this.mouseClientY;
    this.keys.clear();
    this.pendingDash = null;
    this.pendingThrow = null;
  }

  triggerButtonDash() {
    if (!this.enabled) return;
    if (this.dragPointerId !== null && this.dragStrength > 0.05) {
      this.pendingDash = { mode: 'dir', dirX: this.dragDirX, dirZ: this.dragDirZ };
      return;
    }
    const keyDir = this._getKeyDirection();
    if (keyDir) {
      this.pendingDash = { mode: 'dir', dirX: keyDir.dirX, dirZ: keyDir.dirZ };
      return;
    }
    if (!this.isTouchMode && this.pcMode === 'follow' && this.mouseActive && !this.followSuppressed) {
      this.pendingDash = { mode: 'cursor', clientX: this.mouseClientX, clientY: this.mouseClientY };
      return;
    }
    this.pendingDash = { mode: 'facing' };
  }

  triggerButtonThrow() {
    if (!this.enabled) return;
    if (this.dragPointerId !== null && this.dragStrength > 0.05) {
      this.pendingThrow = { mode: 'dir', dirX: this.dragDirX, dirZ: this.dragDirZ };
      return;
    }
    const keyDir = this._getKeyDirection();
    if (keyDir) {
      this.pendingThrow = { mode: 'dir', dirX: keyDir.dirX, dirZ: keyDir.dirZ };
      return;
    }
    this.pendingThrow = { mode: 'facing' };
  }

  _resolveRequestDirection(req, player, scene) {
    if (!req) return null;
    if (req.mode === 'facing') {
      return { dirX: Math.sin(player.facingAngle), dirZ: Math.cos(player.facingAngle) };
    }
    if (req.mode === 'cursor') {
      const hit = scene.projectPointerToWorldPlane(req.clientX, req.clientY, player.y);
      if (hit) {
        const dx = hit.x - player.x;
        const dz = hit.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.1) {
          return { dirX: dx / dist, dirZ: dz / dist };
        }
      }
      return { dirX: Math.sin(player.facingAngle), dirZ: Math.cos(player.facingAngle) };
    }
    return { dirX: req.dirX, dirZ: req.dirZ };
  }

  consumeDashRequest(player, scene) {
    const req = this.pendingDash;
    this.pendingDash = null;
    return this._resolveRequestDirection(req, player, scene);
  }

  consumeThrowRequest(player, scene) {
    const req = this.pendingThrow;
    this.pendingThrow = null;
    return this._resolveRequestDirection(req, player, scene);
  }

  _setTouchMode(isTouch) {
    if (this.isTouchMode !== isTouch) {
      this.isTouchMode = isTouch;
      document.body.classList.toggle('is-touch', isTouch);
    }
  }

  _getKeyDirection() {
    let kx = 0;
    let kz = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) kx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) kx += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) kz -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) kz += 1;
    if (kx === 0 && kz === 0) return null;
    const len = Math.hypot(kx, kz);
    return { dirX: kx / len, dirZ: kz / len };
  }

  _getTiltVector() {
    if (this.tiltBaseBeta === null || this.tiltBaseGamma === null) {
      return { dirX: 0, dirZ: 0, strength: 0 };
    }
    const dx = this.tiltGamma - this.tiltBaseGamma;
    const dy = this.tiltBeta - this.tiltBaseBeta;
    const dist = Math.hypot(dx, dy);
    const dead = CONFIG.tilt.deadzoneDeg;
    const full = CONFIG.tilt.fullTiltDeg;
    if (dist <= dead) {
      return { dirX: 0, dirZ: 0, strength: 0 };
    }
    const strength = Math.min(1, (dist - dead) / Math.max(1, full - dead));
    return { dirX: dx / dist, dirZ: dy / dist, strength };
  }

  _bindEvents() {
    const opts = { passive: false };

    this.canvas.addEventListener('touchstart', (e) => e.preventDefault(), opts);
    this.canvas.addEventListener('touchmove', (e) => e.preventDefault(), opts);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    window.addEventListener('pointermove', (e) => this._onPointerMove(e));
    window.addEventListener('pointerup', (e) => this._onPointerUp(e));
    window.addEventListener('pointercancel', (e) => this._onPointerUp(e));

    document.addEventListener('pointerleave', () => {
      this.mouseActive = false;
      this.followSuppressed = true;
      this._endDrag();
    });
    this.canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && this.dragPointerId === null) {
        this.mouseActive = false;
      }
    });
    window.addEventListener('blur', () => this.resetAll());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.resetAll();
    });

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        if (!this.enabled) return;
        this.keys.add(e.code);
        this.mouseActive = false;
        this.followSuppressed = true;
        this.suppressOriginX = this.mouseClientX;
        this.suppressOriginY = this.mouseClientY;
      } else if (this.enabled && (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight')) {
        if (!e.repeat) {
          this.triggerButtonDash();
        }
      } else if (this.enabled && e.code === 'KeyE') {
        if (!e.repeat) {
          this.triggerButtonThrow();
        }
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  _startDrag(e, pointerType) {
    if (this.dragPointerId !== null) return;
    this.dragPointerId = e.pointerId;
    this.dragPointerType = pointerType;
    this.anchorX = e.clientX;
    this.anchorY = e.clientY;
    this.currentX = e.clientX;
    this.currentY = e.clientY;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.dragStartTime = performance.now();
    this.flickEvaluated = false;
    this.dragDirX = 0;
    this.dragDirZ = 0;
    this.dragStrength = 0;

    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // 一部ブラウザでは無視
    }
    this._updateJoystickUI(true);
  }

  _onPointerDown(e) {
    if (!this.enabled) return;

    // PC右クリック：STEP 4 ブーメランをカーソル方向へ投げる（移動開始・ダッシュはしない）
    if (e.pointerType === 'mouse' && e.button === 2) {
      this.mouseClientX = e.clientX;
      this.mouseClientY = e.clientY;
      this.pendingThrow = { mode: 'cursor', clientX: e.clientX, clientY: e.clientY };
      return;
    }

    if (e.pointerType === 'mouse' && e.button !== 0) {
      return;
    }

    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      this._setTouchMode(true);
      this.mouseActive = false;
      this.followSuppressed = true;

      // 傾き操作中は画面タップでダッシュ
      if (this.touchControlMode === 'tilt') {
        this.triggerButtonDash();
        return;
      }

      // ドラッグ中に別の指がタップしたら、移動を止めずにブーメラン投擲
      if (this.dragPointerId !== null) {
        this.triggerButtonThrow();
        return;
      }

      this._startDrag(e, 'touch');
    } else if (e.pointerType === 'mouse') {
      this._setTouchMode(false);
      this.mouseClientX = e.clientX;
      this.mouseClientY = e.clientY;

      if (this.pcMode === 'drag') {
        this.mouseActive = false;
        this.followSuppressed = true;
        this._startDrag(e, 'mouse');
      } else {
        this.mouseActive = true;
        this.followSuppressed = true;
        this.suppressOriginX = e.clientX;
        this.suppressOriginY = e.clientY;
        this.pendingDash = { mode: 'cursor', clientX: e.clientX, clientY: e.clientY };
      }
    }
  }

  _onPointerMove(e) {
    if (!this.enabled) return;

    if (this.dragPointerId !== null && e.pointerId === this.dragPointerId) {
      const margin = 2;
      if (
        e.clientX < -margin ||
        e.clientY < -margin ||
        e.clientX > window.innerWidth + margin ||
        e.clientY > window.innerHeight + margin
      ) {
        this._endDrag();
        return;
      }

      const isMouseDrag = this.dragPointerType === 'mouse';
      const C = CONFIG.controls;

      if (!isMouseDrag && !this.flickEvaluated) {
        const dtMs = performance.now() - this.dragStartTime;
        const fdx = e.clientX - this.dragStartX;
        const fdy = e.clientY - this.dragStartY;
        const fdist = Math.hypot(fdx, fdy);
        if (dtMs > C.flickMaxDurationMs) {
          this.flickEvaluated = true;
        } else if (fdist >= C.flickMinDistPx && dtMs > 12) {
          if (fdist / dtMs >= C.flickMinSpeedPxPerMs) {
            this.pendingDash = { mode: 'dir', dirX: fdx / fdist, dirZ: fdy / fdist };
            this.flickEvaluated = true;
          }
        }
      }

      const maxR = isMouseDrag ? C.pcDragMaxRadiusPx : C.touchMaxRadiusPx;
      const fullR = isMouseDrag ? C.pcDragFullSpeedRadiusPx : C.touchFullSpeedRadiusPx;
      const dead = isMouseDrag ? C.pcDragDeadzonePx : C.touchDeadzonePx;
      const minRatio = isMouseDrag ? C.pcDragMinSpeedRatio : C.touchMinSpeedRatio;

      let dx = e.clientX - this.anchorX;
      let dy = e.clientY - this.anchorY;
      let dist = Math.hypot(dx, dy);

      if (dist > maxR) {
        const pull = dist - maxR;
        const nx = dx / dist;
        const ny = dy / dist;
        this.anchorX += nx * pull;
        this.anchorY += ny * pull;
        dx = e.clientX - this.anchorX;
        dy = e.clientY - this.anchorY;
        dist = maxR;
      }

      this.currentX = e.clientX;
      this.currentY = e.clientY;

      if (dist <= dead) {
        this.dragDirX = 0;
        this.dragDirZ = 0;
        this.dragStrength = 0;
      } else {
        this.dragDirX = dx / dist;
        this.dragDirZ = dy / dist;
        const t = Math.min(1, (dist - dead) / Math.max(1, fullR - dead));
        this.dragStrength = minRatio + (1 - minRatio) * t;
      }

      this._updateJoystickUI(true);
      return;
    }

    if (e.pointerType === 'mouse') {
      this._setTouchMode(false);
      if (
        e.clientX < 0 ||
        e.clientY < 0 ||
        e.clientX > window.innerWidth ||
        e.clientY > window.innerHeight
      ) {
        this.mouseActive = false;
        return;
      }
      this.mouseClientX = e.clientX;
      this.mouseClientY = e.clientY;

      if (this.pcMode === 'follow') {
        if (this.followSuppressed) {
          const moved = Math.hypot(e.clientX - this.suppressOriginX, e.clientY - this.suppressOriginY);
          if (moved >= CONFIG.controls.mouseMoveCancelThresholdPx) {
            this.followSuppressed = false;
            this.mouseActive = true;
          }
        } else {
          this.mouseActive = true;
        }
      } else {
        this.mouseActive = false;
      }
    }
  }

  _onPointerUp(e) {
    if (this.dragPointerId === null || e.pointerId !== this.dragPointerId) return;

    const dtMs = performance.now() - this.dragStartTime;
    const fdx = e.clientX - this.dragStartX;
    const fdy = e.clientY - this.dragStartY;
    const fdist = Math.hypot(fdx, fdy);

    if (e.type === 'pointerup') {
      // スマホドラッグ時の短タップ → 進行方向（停止中は向き方向）へブーメラン投擲
      if (
        this.dragPointerType === 'touch' &&
        !this.flickEvaluated &&
        dtMs <= 240 &&
        fdist < 14
      ) {
        this.pendingThrow = { mode: 'facing' };
      }

      // PCドラッグ方式：短く素早く払って離した時だけフリックダッシュを1回発動
      if (this.dragPointerType === 'mouse' && !this.flickEvaluated) {
        const C = CONFIG.controls;
        if (
          e.clientX >= 0 &&
          e.clientY >= 0 &&
          e.clientX <= window.innerWidth &&
          e.clientY <= window.innerHeight &&
          dtMs > 8 &&
          dtMs <= C.pcFlickMaxDurationMs &&
          fdist >= C.pcFlickMinDistPx &&
          fdist / dtMs >= C.pcFlickMinSpeedPxPerMs
        ) {
          this.pendingDash = { mode: 'dir', dirX: fdx / fdist, dirZ: fdy / fdist };
        }
      }
    }

    this._endDrag();
  }

  _endDrag() {
    if (this.dragPointerId !== null) {
      try {
        this.canvas.releasePointerCapture(this.dragPointerId);
      } catch {
        // 既に解放済みなら無視
      }
    }
    this.dragPointerId = null;
    this.dragPointerType = null;
    this.dragDirX = 0;
    this.dragDirZ = 0;
    this.dragStrength = 0;
    this._updateJoystickUI(false);
  }

  _updateJoystickUI(visible) {
    if (!this.joy || !this.joy.root) return;
    this.joy.root.classList.toggle('hidden', !visible);
    if (!visible) return;

    this.joy.base.style.left = `${this.anchorX}px`;
    this.joy.base.style.top = `${this.anchorY}px`;
    this.joy.knob.style.left = `${this.currentX}px`;
    this.joy.knob.style.top = `${this.currentY}px`;

    const dx = this.currentX - this.anchorX;
    const dy = this.currentY - this.anchorY;
    const dist = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    this.joy.line.style.left = `${this.anchorX}px`;
    this.joy.line.style.top = `${this.anchorY}px`;
    this.joy.line.style.width = `${dist}px`;
    this.joy.line.style.transform = `translateY(-50%) rotate(${angle}rad)`;
  }

  getMoveVector(player, scene) {
    if (!this.enabled) {
      return { dirX: 0, dirZ: 0, strength: 0 };
    }

    // 1) キーボード入力を最優先
    const keyDir = this._getKeyDirection();
    if (keyDir) {
      return { dirX: keyDir.dirX, dirZ: keyDir.dirZ, strength: 1 };
    }

    // 2) スマホ傾き操作
    if (this.isTouchMode && this.touchControlMode === 'tilt') {
      return this._getTiltVector();
    }

    // 3) ドラッグ入力（スマホタッチ・PC左ドラッグ）
    if (this.dragPointerId !== null) {
      return {
        dirX: this.dragDirX,
        dirZ: this.dragDirZ,
        strength: this.dragStrength,
      };
    }

    // 4) PCカーソル追従方式
    if (!this.isTouchMode && this.pcMode === 'follow' && this.mouseActive && !this.followSuppressed) {
      const hit = scene.projectPointerToWorldPlane(this.mouseClientX, this.mouseClientY, player.y);
      if (hit) {
        const dx = hit.x - player.x;
        const dz = hit.z - player.z;
        const dist = Math.hypot(dx, dz);
        const stopR = CONFIG.controls.mouseStopRadius;
        const fullR = CONFIG.controls.mouseFullSpeedRadius;
        if (dist > stopR) {
          const strength = Math.min(1, (dist - stopR) / Math.max(0.05, fullR - stopR));
          return { dirX: dx / dist, dirZ: dz / dist, strength };
        }
      }
    }

    return { dirX: 0, dirZ: 0, strength: 0 };
  }
}
