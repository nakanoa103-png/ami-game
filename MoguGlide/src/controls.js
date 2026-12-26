/**
 * 空とぶモグの光の庭 — 入力コントローラー（STEP 2）
 * - スマホ：画面のどこでもドラッグ移動・離すと停止（画面端で基準点追従）。
 *           素早いフリックで指定方向へダッシュ（通常の移動開始で誤爆しないよう判定）。
 * - PC　　：マウスカーソル方向へ移動（近づくと停止）。左クリックでカーソル方向へダッシュ。
 * - キー　：補助的に矢印キー / WASD で移動、Space / Shift でダッシュ。
 */
import { CONFIG } from './config.js';

export class InputController {
  constructor(canvas, joystickElements) {
    this.canvas = canvas;
    this.joy = joystickElements;

    // タッチドラッグ状態
    this.touchPointerId = null;
    this.anchorX = 0;
    this.anchorY = 0;
    this.currentX = 0;
    this.currentY = 0;
    this.touchDirX = 0;
    this.touchDirZ = 0;
    this.touchStrength = 0;

    // フリックダッシュ検出用
    this.touchStartX = 0;
    this.touchStartY = 0;
    this.touchStartTime = 0;
    this.flickEvaluated = false;

    // PCマウス状態
    this.mouseActive = false;
    this.mouseClientX = 0;
    this.mouseClientY = 0;
    this.isTouchMode = false;

    // 補助キーボード状態
    this.keys = new Set();

    // 外部へ通知するダッシュ要求キュー
    this.pendingDash = null; // { mode: 'dir' | 'cursor', dirX, dirZ, clientX, clientY }

    // 初期表示からスマホ端末ならタッチ操作案内を表示する
    const likelyTouch =
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
      'ontouchstart' in window;
    if (likelyTouch) {
      this._setTouchMode(true);
    }

    this.enabled = true;
    this._bindEvents();
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this.resetAll();
    }
  }

  resetAll() {
    this._endTouch();
    this.mouseActive = false;
    this.keys.clear();
    this.pendingDash = null;
  }

  /**
   * 画面のダッシュボタンが押されたときに進行方向（停止中は向き方向）へダッシュを予約する。
   */
  triggerButtonDash() {
    if (!this.enabled) return;
    if (this.touchPointerId !== null && this.touchStrength > 0.05) {
      this.pendingDash = { mode: 'dir', dirX: this.touchDirX, dirZ: this.touchDirZ };
      return;
    }
    let kx = 0;
    let kz = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) kx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) kx += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) kz -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) kz += 1;
    if (kx !== 0 || kz !== 0) {
      const len = Math.hypot(kx, kz);
      this.pendingDash = { mode: 'dir', dirX: kx / len, dirZ: kz / len };
      return;
    }
    this.pendingDash = { mode: 'facing' };
  }

  consumeDashRequest(player, scene) {
    const req = this.pendingDash;
    this.pendingDash = null;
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

  _setTouchMode(isTouch) {
    if (this.isTouchMode !== isTouch) {
      this.isTouchMode = isTouch;
      document.body.classList.toggle('is-touch', isTouch);
    }
  }

  _bindEvents() {
    const opts = { passive: false };

    // タッチでのスクロール・拡大・長押し選択を防止
    this.canvas.addEventListener('touchstart', (e) => e.preventDefault(), opts);
    this.canvas.addEventListener('touchmove', (e) => e.preventDefault(), opts);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Pointer Events（スマホ・PC統一）
    this.canvas.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    window.addEventListener('pointermove', (e) => this._onPointerMove(e));
    window.addEventListener('pointerup', (e) => this._onPointerUp(e));
    window.addEventListener('pointercancel', (e) => this._onPointerUp(e));

    // ウィンドウ外へ出た / 非表示になった時は必ず停止
    document.addEventListener('pointerleave', () => {
      this.mouseActive = false;
      this._endTouch();
    });
    this.canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') {
        this.mouseActive = false;
      }
    });
    window.addEventListener('blur', () => this.resetAll());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.resetAll();
    });

    // 補助キーボード
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        this.keys.add(e.code);
      } else if (this.enabled && (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight')) {
        if (!e.repeat) {
          let kx = 0;
          let kz = 0;
          if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) kx -= 1;
          if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) kx += 1;
          if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) kz -= 1;
          if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) kz += 1;
          if (kx !== 0 || kz !== 0) {
            const len = Math.hypot(kx, kz);
            this.pendingDash = { mode: 'dir', dirX: kx / len, dirZ: kz / len };
          } else {
            this.pendingDash = { mode: 'cursor', clientX: this.mouseClientX, clientY: this.mouseClientY };
          }
        }
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  _onPointerDown(e) {
    if (!this.enabled) return;

    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      this._setTouchMode(true);
      this.mouseActive = false;

      if (this.touchPointerId !== null) return;

      this.touchPointerId = e.pointerId;
      this.anchorX = e.clientX;
      this.anchorY = e.clientY;
      this.currentX = e.clientX;
      this.currentY = e.clientY;
      this.touchStartX = e.clientX;
      this.touchStartY = e.clientY;
      this.touchStartTime = performance.now();
      this.flickEvaluated = false;
      this.touchDirX = 0;
      this.touchDirZ = 0;
      this.touchStrength = 0;

      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // 一部ブラウザで無視
      }
      this._updateJoystickUI(true);
    } else if (e.pointerType === 'mouse') {
      this._setTouchMode(false);
      this.mouseActive = true;
      this.mouseClientX = e.clientX;
      this.mouseClientY = e.clientY;

      // PC左クリック：カーソル方向へダッシュ
      if (e.button === 0) {
        this.pendingDash = { mode: 'cursor', clientX: e.clientX, clientY: e.clientY };
      }
    }
  }

  _onPointerMove(e) {
    if (!this.enabled) return;

    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      if (e.pointerId !== this.touchPointerId) return;

      const margin = 2;
      if (
        e.clientX < -margin ||
        e.clientY < -margin ||
        e.clientX > window.innerWidth + margin ||
        e.clientY > window.innerHeight + margin
      ) {
        this._endTouch();
        return;
      }

      // 素早いフリックでのダッシュ検出（通常の移動開始で誤爆しないよう閾値高めに設定）
      if (!this.flickEvaluated) {
        const dtMs = performance.now() - this.touchStartTime;
        const fdx = e.clientX - this.touchStartX;
        const fdy = e.clientY - this.touchStartY;
        const fdist = Math.hypot(fdx, fdy);
        if (dtMs > CONFIG.controls.flickMaxDurationMs) {
          this.flickEvaluated = true;
        } else if (fdist >= CONFIG.controls.flickMinDistPx && dtMs > 12) {
          const speed = fdist / dtMs;
          if (speed >= CONFIG.controls.flickMinSpeedPxPerMs) {
            this.pendingDash = { mode: 'dir', dirX: fdx / fdist, dirZ: fdy / fdist };
            this.flickEvaluated = true;
          }
        }
      }

      const maxR = CONFIG.controls.touchMaxRadiusPx;
      const fullR = CONFIG.controls.touchFullSpeedRadiusPx;
      const dead = CONFIG.controls.touchDeadzonePx;
      const minRatio = CONFIG.controls.touchMinSpeedRatio;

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
        this.touchDirX = 0;
        this.touchDirZ = 0;
        this.touchStrength = 0;
      } else {
        this.touchDirX = dx / dist;
        this.touchDirZ = dy / dist;
        const t = Math.min(1, (dist - dead) / Math.max(1, fullR - dead));
        this.touchStrength = minRatio + (1 - minRatio) * t;
      }

      this._updateJoystickUI(true);
    } else if (e.pointerType === 'mouse') {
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
      this.mouseActive = true;
      this.mouseClientX = e.clientX;
      this.mouseClientY = e.clientY;
    }
  }

  _onPointerUp(e) {
    if (e.pointerId === this.touchPointerId) {
      this._endTouch();
    }
  }

  _endTouch() {
    if (this.touchPointerId !== null) {
      try {
        this.canvas.releasePointerCapture(this.touchPointerId);
      } catch {
        // 既に解放済みなら無視
      }
    }
    this.touchPointerId = null;
    this.touchDirX = 0;
    this.touchDirZ = 0;
    this.touchStrength = 0;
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

  /**
   * 現在のフレームの移動ベクトル { dirX, dirZ, strength } を返す。
   */
  getMoveVector(player, scene) {
    if (!this.enabled) {
      return { dirX: 0, dirZ: 0, strength: 0 };
    }

    if (this.touchPointerId !== null) {
      return {
        dirX: this.touchDirX,
        dirZ: this.touchDirZ,
        strength: this.touchStrength,
      };
    }

    let kx = 0;
    let kz = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) kx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) kx += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) kz -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) kz += 1;
    if (kx !== 0 || kz !== 0) {
      const len = Math.hypot(kx, kz);
      return { dirX: kx / len, dirZ: kz / len, strength: 1 };
    }

    if (this.mouseActive && !this.isTouchMode) {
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
