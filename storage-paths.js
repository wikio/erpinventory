'use strict';

const fs = require('fs');
const path = require('path');

const DEFINITIONS = Object.freeze({
  publicImages: { env: 'SARI_PUBLIC_IMAGES_DIR', relative: ['public', 'images'], public: true },
  publicFiles: { env: 'SARI_PUBLIC_FILES_DIR', relative: ['public', 'files'], public: true },
  ged: { env: 'SARI_GED_DIR', relative: ['private', 'ged'] },
  profileImages: { env: 'SARI_PROFILE_IMAGES_DIR', relative: ['private', 'images', 'profiles'] },
  editorImages: { env: 'SARI_EDITOR_IMAGES_DIR', relative: ['private', 'images', 'editor'] },
  signatures: { env: 'SARI_SIGNATURES_DIR', relative: ['private', 'signatures'] },
  exports: { env: 'SARI_EXPORTS_DIR', relative: ['generated', 'exports'] },
  content: { env: 'SARI_CONTENT_DIR', relative: ['content'] },
  temporary: { env: 'SARI_TEMP_DIR', relative: ['temp'] },
  backups: { env: 'SARI_BACKUPS_DIR', relative: ['backups'] },
  logs: { env: 'SARI_LOGS_DIR', relative: ['logs'] }
});

const LEGACY = Object.freeze({ ged: ['GED'], content: ['content'] });
const CONFIGURABLE_KEYS = Object.freeze(Object.keys(DEFINITIONS));

function copyTree(source, destination, { overwrite = false } = {}) {
  if (!fs.existsSync(source)) return { files: 0, skipped: 0 };
  fs.mkdirSync(destination, { recursive: true, mode: 0o750 });
  let files = 0, skipped = 0;
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.isSymbolicLink()) { skipped += 1; continue; }
    const from = path.join(source, entry.name), to = path.join(destination, entry.name);
    if (entry.isDirectory()) {
      const result = copyTree(from, to, { overwrite }); files += result.files; skipped += result.skipped;
    } else if (entry.isFile()) {
      if (!overwrite && fs.existsSync(to)) { skipped += 1; continue; }
      fs.copyFileSync(from, to, fs.constants.COPYFILE_FICLONE);
      files += 1;
    }
  }
  return { files, skipped };
}

class StoragePathManager {
  constructor(appRoot) {
    this.appRoot = path.resolve(appRoot);
    const envRoot = process.env.SARI_DATA_ROOT ? this.absolute(process.env.SARI_DATA_ROOT, 'SARI_DATA_ROOT') : '';
    this.dataRoot = envRoot || path.join(this.appRoot, '.runtime', 'storage');
    this.runtimeRoot = process.env.SARI_RUNTIME_DIR
      ? this.absolute(process.env.SARI_RUNTIME_DIR, 'SARI_RUNTIME_DIR')
      : envRoot ? path.join(envRoot, 'runtime') : path.join(this.appRoot, '.runtime');
    fs.mkdirSync(this.runtimeRoot, { recursive: true, mode: 0o700 });
    this.configFile = path.join(this.runtimeRoot, 'storage-paths.json');
    this.config = this.load();
    this.paths = this.resolveAll();
    this.ensureAll();
    this.migrateLegacyData();
    this.seedPortableContent();
    this.migrateLegacyRuntime();
  }

  absolute(value, label = 'path') {
    const raw = String(value || '').trim();
    if (!raw || raw.includes('\0')) throw Error(`${label}: invalid empty path`);
    if (!path.isAbsolute(raw)) throw Error(`${label}: an absolute path is required`);
    return path.resolve(raw);
  }

  load() {
    try {
      const value = JSON.parse(fs.readFileSync(this.configFile, 'utf8'));
      return value && value.version === 1 && value.paths && typeof value.paths === 'object' ? value : { version: 1, paths: {} };
    } catch (_) { return { version: 1, paths: {} }; }
  }

  defaultFor(key) {
    if (!process.env.SARI_DATA_ROOT && LEGACY[key]) return path.join(this.appRoot, ...LEGACY[key]);
    return path.join(this.dataRoot, ...DEFINITIONS[key].relative);
  }

  resolveOne(key) {
    const definition = DEFINITIONS[key];
    const envValue = process.env[definition.env];
    const configured = this.config.paths[key];
    return this.absolute(envValue || configured || this.defaultFor(key), definition.env);
  }

  resolveAll() { return Object.fromEntries(CONFIGURABLE_KEYS.map(key => [key, this.resolveOne(key)])); }
  get(key) { if (!this.paths[key]) throw Error(`Unknown storage path: ${key}`); return this.paths[key]; }

  validatePathSet(paths) {
    for(const [key,target] of Object.entries(paths))this.assertSafeTarget(key,target);
    const publicRoots=['publicImages','publicFiles'].map(key=>paths[key]);
    for(const [key,target] of Object.entries(paths))if(!DEFINITIONS[key].public&&publicRoots.some(root=>target===root||target.startsWith(`${root}${path.sep}`)||root.startsWith(`${target}${path.sep}`)))throw Error(`${key}: public and private storage directories cannot overlap`);
  }

  ensureAll() {
    this.validatePathSet(this.paths);
    for (const [key, target] of Object.entries(this.paths)) fs.mkdirSync(target, { recursive: true, mode: DEFINITIONS[key].public ? 0o755 : 0o750 });
  }

  assertSafeTarget(key, target) {
    const resolved = this.absolute(target, key),filesystemRoot=path.parse(resolved).root;
    const protectedRoots = [path.join(this.appRoot, '.git'), path.join(this.appRoot, 'secure'), path.join(this.appRoot, 'node_modules'), path.join(this.appRoot, 'dist')].map(item=>path.resolve(item));
    if (resolved===filesystemRoot||resolved===this.appRoot||protectedRoots.some(item=>resolved===item||resolved.startsWith(`${item}${path.sep}`)||item.startsWith(`${resolved}${path.sep}`))) throw Error(`${key}: protected directory cannot be used`);
    return resolved;
  }

  writable(target) {
    try {
      fs.mkdirSync(target, { recursive: true });
      const probe = path.join(target, `.sari-write-${process.pid}-${Date.now()}`);
      fs.writeFileSync(probe, 'ok', { flag: 'wx', mode: 0o600 }); fs.unlinkSync(probe); return true;
    } catch (_) { return false; }
  }

  describe() {
    return {
      dataRoot: this.dataRoot,
      runtimeRoot: this.runtimeRoot,
      configFile: this.configFile,
      paths: Object.fromEntries(CONFIGURABLE_KEYS.map(key => {
        const value = this.get(key), envName = DEFINITIONS[key].env;
        return [key, { value, envName, source: process.env[envName] ? 'environment' : this.config.paths[key] ? 'configuration' : 'default', public: Boolean(DEFINITIONS[key].public), exists: fs.existsSync(value), writable: this.writable(value) }];
      }))
    };
  }

  update(input = {}, { migrate = true } = {}) {
    const requested = input && typeof input === 'object' ? input : {};
    const nextConfig = { ...this.config.paths }, nextPaths={...this.paths}, planned=[];
    const changes = [], migration = [];
    for (const key of CONFIGURABLE_KEYS) {
      if (requested[key] === undefined || process.env[DEFINITIONS[key].env]) continue;
      const next = this.assertSafeTarget(key, this.absolute(requested[key], key)), previous = this.get(key);
      if (next === previous) continue;
      nextConfig[key] = next;nextPaths[key]=next;planned.push({key,previous,next});changes.push(key);
    }
    this.validatePathSet(nextPaths);
    for(const {key,previous,next} of planned){
      fs.mkdirSync(next, { recursive: true, mode: DEFINITIONS[key].public ? 0o755 : 0o750 });
      if (!this.writable(next)) throw Error(`${key}: directory is not writable`);
      const copied = migrate ? copyTree(previous, next) : { files: 0, skipped: 0 };
      migration.push({ key, from: previous, to: next, ...copied });
    }
    const value = { version: 1, paths: nextConfig, updatedAt: new Date().toISOString() };
    const temporary = `${this.configFile}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(value, null, 2), { mode: 0o600 });
    fs.renameSync(temporary, this.configFile);
    this.config = value; this.paths = this.resolveAll(); this.ensureAll(); this.seedPortableContent();
    return { changes, migration, storage: this.describe() };
  }

  migrateLegacyData() {
    const legacyGed=path.join(this.appRoot,'GED'),target=this.get('ged');
    if(path.resolve(legacyGed)!==path.resolve(target))copyTree(legacyGed,target,{overwrite:false});
  }

  seedPortableContent() {
    const bundled = path.join(this.appRoot, 'content'), target = this.get('content');
    if (path.resolve(bundled) !== path.resolve(target)) copyTree(bundled, target, { overwrite: false });
  }

  migrateLegacyRuntime() {
    const legacy = path.join(this.appRoot, '.runtime');
    if (path.resolve(legacy) !== path.resolve(this.runtimeRoot)) copyTree(legacy, this.runtimeRoot, { overwrite: false });
  }

  safeFile(area, relativeName) {
    const root = this.get(area), raw = String(relativeName || '').replace(/\\/g, '/');
    const parts = raw.split('/').filter(Boolean);
    if (!parts.length || parts.some(part => part === '.' || part === '..' || part.startsWith('.') || !/^[\p{L}\p{N} _.-]{1,180}$/u.test(part))) throw Error('Invalid media path');
    const target = path.resolve(root, ...parts);
    if (target !== root && !target.startsWith(`${root}${path.sep}`)) throw Error('Media path escapes its storage root');
    return target;
  }
}

module.exports = { StoragePathManager, CONFIGURABLE_KEYS, DEFINITIONS, copyTree };
