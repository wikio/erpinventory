import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { loadLocalEnvironment } = require('../load-env');
const roots: string[] = [];
const originalPassword = process.env.SARI_DB_PASSWORD;

function root() {
  const value = mkdtempSync(join(tmpdir(), 'sari-env-'));
  roots.push(value);
  return value;
}

afterEach(() => {
  for (const value of roots.splice(0)) rmSync(value, { recursive: true, force: true });
  if (originalPassword === undefined) delete process.env.SARI_DB_PASSWORD;
  else process.env.SARI_DB_PASSWORD = originalPassword;
});

describe('private .env configuration', () => {
  it('loads a repository-local secret when no process value exists', () => {
    const directory = root();
    delete process.env.SARI_DB_PASSWORD;
    writeFileSync(join(directory, '.env'), 'SARI_DB_PASSWORD=local-secret\n');
    expect(loadLocalEnvironment(directory)).toBe(true);
    expect(process.env.SARI_DB_PASSWORD).toBe('local-secret');
  });

  it('does not override deployment-provided environment variables', () => {
    const directory = root();
    process.env.SARI_DB_PASSWORD = 'coolify-secret';
    writeFileSync(join(directory, '.env'), 'SARI_DB_PASSWORD=local-secret\n');
    loadLocalEnvironment(directory);
    expect(process.env.SARI_DB_PASSWORD).toBe('coolify-secret');
  });

  it('silently skips a missing .env file', () => {
    expect(loadLocalEnvironment(root())).toBe(false);
  });
});
