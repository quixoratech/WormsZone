/**
 * Lightweight, safe wrapper around the Web Vibration API.
 * Gracefully no-ops on unsupported browsers (iOS Safari, desktop, restricted WebViews)
 * and throttles bursts so low-end Android motors feel crisp rather than noisy.
 */
class HapticsEngine {
  private enabled = true;
  private lastPulseMs = 0;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.cancel();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }

  private vibrate(pattern: number | number[], minGapMs = 60): void {
    if (!this.enabled) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    const now = performance.now();
    if (now - this.lastPulseMs < minGapMs) return;
    this.lastPulseMs = now;
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore permission or gesture errors in sandboxed iframes
    }
  }

  /** Subtle crisp tap when engaging speed boost */
  boostStart(): void {
    this.vibrate(14, 180);
  }

  /** Light feedback when collecting a coin, chest, or potion */
  pickup(): void {
    this.vibrate(10, 120);
  }

  /** Celebratory burst when opening a chest or claiming a mission */
  reward(): void {
    this.vibrate([14, 28, 22], 120);
  }

  /** Snappy double-pulse when eliminating an enemy worm */
  kill(): void {
    this.vibrate([18, 32, 28], 100);
  }

  /** Distinct impact vibration on fatal collision with wall, obstacle, or worm */
  collision(): void {
    this.vibrate([45, 28, 75], 0);
  }

  cancel(): void {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore
    }
  }
}

export const haptics = new HapticsEngine();
