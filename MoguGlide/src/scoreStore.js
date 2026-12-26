/**
 * 空とぶモグの光の庭 — HI-SCORE TOP10 保存管理（STEP 3）
 * - 得点降順、同点は先着順（createdAt / order 昇順）で上位10件を保持
 * - localStorage が使えない環境でもエラーを出さずメモリ上で動作を継続
 * - テスト用にストレージキー・ストレージ実装を差し替え可能
 */

export const DEFAULT_SCORE_STORAGE_KEY = 'moguglide_hiscore_top10_v1';
export const MAX_HIGH_SCORES = 10;

function getDefaultStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // セキュリティ制限やプライベートモードでは無視
  }
  return null;
}

function formatDateYMD(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}/${m}/${d}`;
}

export function sortScores(entries) {
  return [...entries]
    .filter((e) => e && typeof e.score === 'number' && Number.isFinite(e.score))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const ta = typeof a.createdAt === 'number' ? a.createdAt : 0;
      const tb = typeof b.createdAt === 'number' ? b.createdAt : 0;
      if (ta !== tb) return ta - tb;
      return (a.order || 0) - (b.order || 0);
    })
    .slice(0, MAX_HIGH_SCORES);
}

export class ScoreStore {
  constructor(storageKey = DEFAULT_SCORE_STORAGE_KEY, storage = getDefaultStorage()) {
    this.storageKey = storageKey;
    this.storage = storage;
    this.entries = [];
    this.persisted = false;
    this.seq = 0;
    this.load();
  }

  load() {
    if (!this.storage) {
      this.entries = [];
      this.persisted = false;
      return this.entries;
    }
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) {
        this.entries = [];
        this.persisted = true;
        return this.entries;
      }
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.entries = sortScores(parsed);
      } else {
        this.entries = [];
      }
      this.persisted = true;
    } catch {
      this.entries = [];
      this.persisted = false;
    }
    return this.entries;
  }

  save() {
    if (!this.storage) {
      this.persisted = false;
      return false;
    }
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(this.entries));
      this.persisted = true;
      return true;
    } catch {
      this.persisted = false;
      return false;
    }
  }

  getTopScores() {
    return this.entries.map((e) => ({ ...e }));
  }

  getBestScore() {
    return this.entries.length > 0 ? this.entries[0].score : 0;
  }

  /**
   * 1プレイの合計得点を登録し、入賞していれば { rank, entry, entries, persisted } を返す。
   */
  addScore({ score, stage = 1, date = formatDateYMD(), createdAt = Date.now(), id = null }) {
    const safeScore = Math.max(0, Math.floor(Number(score) || 0));
    const entryId = id || `${createdAt}-${++this.seq}-${Math.random().toString(36).slice(2, 7)}`;
    const entry = {
      id: entryId,
      score: safeScore,
      stage,
      date,
      createdAt,
      order: this.seq,
    };

    const next = sortScores([...this.entries, entry]);
    this.entries = next;
    const persisted = this.save();
    const idx = this.entries.findIndex((e) => e.id === entryId);

    return {
      rank: idx >= 0 ? idx + 1 : null,
      entry: idx >= 0 ? { ...this.entries[idx] } : null,
      entries: this.getTopScores(),
      persisted,
    };
  }
}
