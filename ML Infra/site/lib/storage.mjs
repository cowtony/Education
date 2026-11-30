import { emptyState, normalizeState, mergeStates, recordProgress } from './model.mjs';

export const STORAGE_KEY = 'education.ml-infra.progress.v1';
const MAX_BACKUP_BYTES = 2 * 1024 * 1024;

export class ProgressStore {
  constructor(storage) {
    this.storage = storage;
    this.state = emptyState();
    this.issue = '';
    this.recoveryRaw = null;
    this.blocked = false;
    try {
      if (!storage) throw new Error('Storage unavailable');
      const raw = storage.getItem(STORAGE_KEY);
      if (raw) {
        try { this.state = normalizeState(JSON.parse(raw)); }
        catch {
          this.recoveryRaw = raw;
          this.blocked = true;
          this.issue = '原进度文件无法读取，已保留原文；当前仅临时保存。请先下载原始存档。';
        }
      }
    } catch {
      this.issue = '浏览器禁止本地存储，当前进度只在本次打开期间有效。请导出备份。';
    }
  }

  persist() {
    if (this.blocked) return;
    try {
      if (!this.storage) throw new Error('Storage unavailable');
      const raw = this.storage.getItem(STORAGE_KEY);
      if (raw) {
        let disk;
        try { disk = normalizeState(JSON.parse(raw)); }
        catch {
          this.recoveryRaw = raw;
          this.blocked = true;
          this.issue = '检测到损坏的存档，已停止覆盖。当前进度仅临时保存，请导出备份。';
          return;
        }
        this.state = mergeStates(disk, this.state);
      }
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      this.issue = '';
    } catch {
      this.issue = '未能写入手机存储，当前进度仅临时保存。请导出备份。';
    }
  }

  activate(courseId, now = Date.now()) {
    this.state.active = { courseId, updatedAt: now };
    this.persist();
  }

  save(courseId, snapshot, now = Date.now()) {
    this.state = recordProgress(this.state, courseId, snapshot, now);
    this.persist();
  }

  rememberQueue(course, ids, now = Date.now()) {
    if (course.videos.length || !course.playlistId || !ids.length) return;
    const previous = Object.hasOwn(this.state.queues, course.id) ? this.state.queues[course.id] : null;
    if (previous?.source === course.playlistId && JSON.stringify(previous.ids) === JSON.stringify(ids)) return;
    const candidate = {
      ...this.state,
      queues: { ...this.state.queues, [course.id]: { source: course.playlistId, ids: [...ids], updatedAt: now } },
    };
    this.state = normalizeState(candidate);
    this.persist();
  }

  settings(patch, now = Date.now()) {
    const candidate = { ...this.state, settings: { ...this.state.settings, ...patch }, settingsAt: now };
    this.state = normalizeState(candidate);
    this.persist();
  }

  backup() {
    return JSON.stringify({ app: 'education-ml-infra', exportedAt: new Date().toISOString(), state: this.state }, null, 2);
  }

  import(text) {
    if (new TextEncoder().encode(text).byteLength > MAX_BACKUP_BYTES) throw new Error('备份文件不能超过 2 MB');
    const backup = JSON.parse(text);
    if (backup.app !== 'education-ml-infra') throw new Error('这不是本应用的进度备份');
    const incoming = normalizeState(backup.state);
    const next = mergeStates(this.state, incoming);
    // Recovering a corrupt store is an explicit, confirmed import, never an automatic write.
    if (this.blocked && this.storage) this.storage.removeItem(STORAGE_KEY);
    this.blocked = false;
    this.recoveryRaw = null;
    this.state = next;
    this.persist();
  }

  refresh() {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      if (raw) this.state = mergeStates(this.state, normalizeState(JSON.parse(raw)));
    } catch { /* Keep the current session if another tab writes invalid data. */ }
  }

  reset() {
    if (!this.storage) throw new Error('无法访问本地存储');
    this.storage.removeItem(STORAGE_KEY);
    this.state = emptyState();
    this.blocked = false;
    this.recoveryRaw = null;
    this.issue = '';
  }
}
