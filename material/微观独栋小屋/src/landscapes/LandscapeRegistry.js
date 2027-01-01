/**
 * 景观注册表：把「景观 id → 构造器」解耦出来。
 * 新增景观只需实现 LandscapeBase 接口并 register 一行，无需改动环境系统与相机。
 */
export class LandscapeRegistry {
  constructor() {
    this.entries = new Map();
  }

  /**
   * @param {{ id: string, name: string, description?: string, create: (config?: object) => object }} entry
   */
  register(entry) {
    if (!entry?.id || !entry?.name || typeof entry.create !== "function") {
      throw new Error("LandscapeRegistry.register: 需要 { id, name, create }");
    }
    this.entries.set(entry.id, { description: "", ...entry });
    return this;
  }

  unregister(id) {
    this.entries.delete(id);
  }

  has(id) {
    return this.entries.has(id);
  }

  get(id) {
    return this.entries.get(id) ?? null;
  }

  /** 供控制面板与调试使用，不暴露构造器细节。 */
  list() {
    return [...this.entries.values()].map(({ id, name, description }) => ({ id, name, description }));
  }

  create(id, config) {
    const entry = this.get(id);
    if (!entry) throw new Error(`未注册的景观：${id}`);
    return entry.create(config);
  }
}
