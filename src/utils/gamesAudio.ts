class MiniGamesAudio {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.muted = window.localStorage.getItem('yy_minigames_muted') === '1';
      } catch {
        this.muted = false;
      }
    }
  }

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem('yy_minigames_muted', this.muted ? '1' : '0');
    } catch {
      // ignore
    }
    if (!this.muted) this.click();
    return this.muted;
  }

  private playTone(
    freq: number,
    dur: number,
    type: OscillatorType = 'sine',
    vol = 0.075,
    endFreq?: number,
    delay = 0,
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;
    try {
      const t = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch {
      // ignore
    }
  }

  click() {
    this.playTone(620, 0.045, 'triangle', 0.05, 420);
  }
  lever() {
    this.playTone(280, 0.09, 'sawtooth', 0.05, 140);
    this.playTone(460, 0.06, 'triangle', 0.045, 620, 0.07);
  }
  tick(pitch = 760) {
    this.playTone(pitch, 0.03, 'sine', 0.04, pitch * 0.72);
  }
  reelStop() {
    this.playTone(170, 0.075, 'triangle', 0.085, 92);
  }
  takeoff() {
    this.playTone(200, 0.28, 'sawtooth', 0.045, 560);
  }
  peg(i = 0) {
    const f = 660 + (i % 5) * 90;
    this.playTone(f, 0.035, 'sine', 0.035, f * 0.8);
  }
  gem(combo = 1) {
    const base = 520 + Math.min(combo, 10) * 60;
    this.playTone(base, 0.1, 'sine', 0.07, base * 1.28);
  }
  win() {
    this.playTone(523.25, 0.12, 'triangle', 0.08, undefined, 0);
    this.playTone(659.25, 0.12, 'triangle', 0.08, undefined, 0.08);
    this.playTone(783.99, 0.22, 'triangle', 0.09, undefined, 0.16);
  }
  jackpot() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((n, idx) => {
      this.playTone(n, 0.24, 'triangle', 0.09, undefined, idx * 0.075);
    });
  }
  loss() {
    this.playTone(230, 0.15, 'sawtooth', 0.06, 110);
    this.playTone(150, 0.22, 'triangle', 0.065, 70, 0.09);
  }
}

export const gamesAudio = new MiniGamesAudio();
