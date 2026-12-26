'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Loads local server configuration from the repository's private .env file.
 * Existing environment variables take precedence, which keeps Coolify and
 * container-provided secrets authoritative in deployments.
 */
function loadLocalEnvironment(root = __dirname) {
  const envFile = path.join(root, '.env');
  if (!fs.existsSync(envFile)) return false;

  if (typeof process.loadEnvFile !== 'function') {
    throw new Error('Loading .env requires Node.js 20.12 or newer.');
  }

  process.loadEnvFile(envFile);
  return true;
}

module.exports = { loadLocalEnvironment };
