const clone = (value) => {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(clone);
  const out = {};
  for (const [key, v] of Object.entries(value)) out[key] = clone(v);
  return out;
};

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function deepMerge(target, patch) {
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (isPlainObject(value) && isPlainObject(target[key])) deepMerge(target[key], value);
    else target[key] = clone(value);
  }
  return target;
}

/**
 * 统一环境状态容器。
 * 所有系统与 UI 只读取这一份快照；各领域状态由各自系统计算后写入，
 * 禁止 UI 或渲染层另行推导同一数值。
 *
 * 快照结构（与提示词第十节对应）：
 *   geography / time / astronomy / climate / weather / hydrology
 * 并额外附带 lighting / effects / solarTerm / sources 等展示字段。
 */
export class EnvironmentState {
  constructor(initial = {}) {
    this.data = clone(initial);
    this.version = 0;
  }

  setSection(section, value) {
    this.data[section] = clone(value);
    this.version += 1;
    return this;
  }

  patch(patch) {
    deepMerge(this.data, patch);
    this.version += 1;
    return this;
  }

  get(section) {
    return this.data[section];
  }

  snapshot() {
    return clone(this.data);
  }
}
