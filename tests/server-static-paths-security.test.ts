import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const server = readFileSync('server.js', 'utf8');

// Extract and evaluate the real normalizeUrlPath() shipped in server.js.
const fnStart = server.indexOf('function normalizeUrlPath(value) {');
const fnEnd = server.indexOf('\n}\n', fnStart);
if (fnStart < 0 || fnEnd < 0) throw new Error('normalizeUrlPath not found in server.js');
const normalizeUrlPath = new Function(`${server.slice(fnStart, fnEnd + 3)}\nreturn normalizeUrlPath;`)() as (p: string) => string;

// Extract and evaluate the real sensitiveStaticPath regex shipped in server.js.
const regexMatch = server.match(/const sensitiveStaticPath=(\/.*\/i);/);
if (!regexMatch) throw new Error('sensitiveStaticPath regex not found in server.js');
const sensitiveStaticPath = new Function(`return ${regexMatch[1]};`)() as RegExp;

describe('static sensitive-path protection (post-audit C1)', () => {
  it('normalizes duplicate slashes and dot segments before protection', () => {
    expect(normalizeUrlPath('//.runtime/auth-vault.json')).toBe('/.runtime/auth-vault.json');
    expect(normalizeUrlPath('/x/../.runtime/auth-vault.json')).toBe('/.runtime/auth-vault.json');
    expect(normalizeUrlPath('//secure/auth-bootstrap.json')).toBe('/secure/auth-bootstrap.json');
    expect(normalizeUrlPath('/a/./b/../c')).toBe('/a/c');
    expect(normalizeUrlPath('/api/ged/file/autre/SARI-FAV26-1.pdf')).toBe('/api/ged/file/autre/SARI-FAV26-1.pdf');
    expect(normalizeUrlPath('/')).toBe('/');
    expect(normalizeUrlPath('\\\\.runtime\\\\sessions.json')).toBe('/.runtime/sessions.json');
  });

  it('blocks sensitive files after normalization, allows the public app', () => {
    for (const attack of [
      '//.runtime/auth-vault.json', '/x/../.runtime/auth-vault.json',
      '//secure/auth-bootstrap.json', '//sql/seed_data.sql',
      '//load-env.js', '/src/styles.css', '/.env', '/server.js'
    ]) {
      expect(sensitiveStaticPath.test(normalizeUrlPath(attack)), attack).toBe(true);
    }
    for (const legit of ['/index.html', '/js/config.js', '/assets/index-AbC12345.js', '/manifest.json', '/api/ged/file/autre/x.pdf']) {
      expect(sensitiveStaticPath.test(normalizeUrlPath(legit)), legit).toBe(false);
    }
  });

  it('server applies normalization before routing/static handling', () => {
    expect(server).toContain('pathname = normalizeUrlPath(pathname);');
    expect(server.indexOf('pathname = normalizeUrlPath(pathname);'))
      .toBeLessThan(server.indexOf('sensitiveStaticPath.test(pathname)'));
  });
});
