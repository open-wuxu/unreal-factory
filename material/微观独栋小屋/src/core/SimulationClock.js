/**
 * 模拟时钟：显式区分现实时间、模拟时间与渲染帧。
 * - 现实时间：真实经过的秒数（用于视觉平滑过渡与动画）。
 * - 模拟时间：现实时间 × 倍速（暂停时为 0），用于推进日期、天文、天气与水文。
 * - 渲染时间：只由 requestAnimationFrame 计数，不参与任何物理量计算。
 *
 * 天气与水文按固定模拟步长推进（默认 1 模拟秒），由步长累加器触发，
 * 因此结果不随帧率变化。
 */
export const TIME_SPEEDS = [1, 10, 60, 3600];

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export class SimulationClock {
  constructor({ speed = 1, paused = false, fixedStep = 1, maxSubsteps = 120 } = {}) {
    this.speed = TIME_SPEEDS.includes(Number(speed)) ? Number(speed) : 1;
    this.paused = Boolean(paused);
    this.fixedStep = fixedStep;
    this.maxSubsteps = maxSubsteps;

    this.realElapsed = 0;
    this.simElapsed = 0;
    this.renderFrames = 0;

    this.accumulator = 0;
    this.lastSteps = 0;
    this.lastSimDelta = 0;
  }

  setSpeed(speed) {
    const n = Number(speed);
    if (TIME_SPEEDS.includes(n)) this.speed = n;
    return this.speed;
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    return this.paused;
  }

  reset() {
    this.realElapsed = 0;
    this.simElapsed = 0;
    this.renderFrames = 0;
    this.accumulator = 0;
    this.lastSteps = 0;
    this.lastSimDelta = 0;
  }

  /**
   * 推进一帧。返回本帧的模拟增量与需要执行的固定步数。
   * 固定步长由调用方以 fixedStep 秒为步进执行水文/气象模型。
   */
  advance(realDeltaSeconds, fixedStep = this.fixedStep) {
    const realDelta = clamp(Number.isFinite(realDeltaSeconds) ? realDeltaSeconds : 0, 0, 0.1);
    this.realElapsed += realDelta;
    this.renderFrames += 1;

    // 每帧最多推进 maxSubsteps 个固定步长；超过时同步压低本帧模拟时间，
    // 保证“时间显示、天文、气象、水文”始终一致（极端低帧率下模拟会略微慢于标称倍速）。
    const maxSimDelta = this.maxSubsteps * fixedStep;
    let simDelta = this.paused ? 0 : realDelta * this.speed;
    if (simDelta > maxSimDelta) simDelta = maxSimDelta;
    this.simElapsed += simDelta;
    this.lastSimDelta = simDelta;

    this.accumulator += simDelta;
    let steps = 0;
    while (this.accumulator + 1e-9 >= fixedStep && steps < this.maxSubsteps) {
      this.accumulator -= fixedStep;
      steps += 1;
    }
    // 规避浮点残留，避免下一帧多算/少算一个步长
    if (this.accumulator > fixedStep) this.accumulator = this.accumulator % fixedStep;
    this.lastSteps = steps;
    return { realDelta, simDelta, steps, fixedStep };
  }
}
