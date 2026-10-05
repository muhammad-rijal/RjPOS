// Web Audio API Synthesizer for POS Hardware Feedback (Zero external audio file dependencies)

class SoundSynthesizer {
  private ctx: AudioContext | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxClass) {
        this.ctx = new AudioCtxClass();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * High-pitch crisp beep on successful barcode scan (1800Hz, 70ms)
   */
  public playScanSuccess(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(1800, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(2200, ctx.currentTime + 0.06);

      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.07);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.07);
    } catch (e) {
      console.warn('Audio feedback failed:', e);
    }
  }

  /**
   * Low-pitch dual buzz on barcode scan error or item not found (350Hz, 140ms)
   */
  public playScanError(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(380, ctx.currentTime);
      osc.frequency.setValueAtTime(280, ctx.currentTime + 0.07);

      gain.gain.setValueAtTime(0.35, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.16);
    } catch (e) {
      console.warn('Audio feedback failed:', e);
    }
  }

  /**
   * Melodic chime when payment is completed or cash drawer is kicked
   */
  public playCashDrawerChime(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
      
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + (idx * 0.05));

        gain.gain.setValueAtTime(0.2, now + (idx * 0.05));
        gain.gain.exponentialRampToValueAtTime(0.001, now + (idx * 0.05) + 0.2);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + (idx * 0.05));
        osc.stop(now + (idx * 0.05) + 0.2);
      });
    } catch (e) {
      console.warn('Audio feedback failed:', e);
    }
  }
}

export const soundSynthesizer = new SoundSynthesizer();
