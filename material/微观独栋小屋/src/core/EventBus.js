/**
 * 轻量级事件总线：用于核心系统与 UI 之间传递离散状态变化。
 * 高频的逐帧状态由 EnvironmentManager.getState() 统一读取，不通过事件广播。
 */
export class EventBus {
  constructor() {
    this.listeners = new Map();
  }

  on(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
    return () => this.off(type, listener);
  }

  off(type, listener) {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type, payload) {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const listener of [...set]) listener(payload);
  }

  clear() {
    this.listeners.clear();
  }
}
