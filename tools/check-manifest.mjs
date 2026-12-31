import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ALLOWED_PERMISSIONS = new Set([
  'storage',
  'scripting',
  'declarativeNetRequestWithHostAccess'
]);
// Anything else, such as externally_connectable, web_accessible_resources or
// content_security_policy, could widen what the extension exposes.
const ALLOWED_FIELDS = new Set([
  'manifest_version', 'name', 'version', 'description', 'icons', 'minimum_chrome_version',
  'permissions', 'optional_permissions', 'host_permissions', 'optional_host_permissions',
  'background', 'action', 'content_scripts', 'declarative_net_request'
]);
const ALLOWED_ROOTS = ['facebook.com', 'instagram.com', 'youtube.com'];

function isAllowedHost(host) {
  if (!/^(?:\*\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*$/i.test(host)) return false;
  const normalized = host.toLowerCase().replace(/^\*\./, '');
  return ALLOWED_ROOTS.some((root) => normalized === root || normalized.endsWith(`.${root}`));
}

function hostFromMatch(pattern) {
  if (typeof pattern !== 'string') return null;
  const match = pattern.match(/^(?:\*|https?):\/\/([^/]+)\//i);
  if (!match) return null;
  if (match[1].includes('@')) return null;
  const host = match[1].split(':')[0];
  return host && host !== '*' ? host : null;
}

function addHostProblems(problems, value, field) {
  if (!Array.isArray(value)) {
    problems.push(`${field} must be an array`);
    return;
  }
  value.forEach((pattern, index) => {
    const host = hostFromMatch(pattern);
    if (!host || !isAllowedHost(host)) {
      problems.push(`${field}[${index}] has a disallowed or malformed host pattern`);
    }
  });
}

export function checkManifest(manifest) {
  const problems = [];
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return ['manifest must be an object'];
  }
  if (manifest.manifest_version !== 3) problems.push('manifest_version must be 3');
  for (const field of Object.keys(manifest)) {
    if (!ALLOWED_FIELDS.has(field)) problems.push(`${field} is not an allowed field`);
  }

  for (const field of ['permissions', 'optional_permissions']) {
    if (manifest[field] === undefined) continue;
    if (!Array.isArray(manifest[field])) {
      problems.push(`${field} must be an array`);
      continue;
    }
    manifest[field].forEach((permission, index) => {
      if (typeof permission !== 'string' || !ALLOWED_PERMISSIONS.has(permission)) {
        problems.push(`${field}[${index}] contains a forbidden permission`);
      }
    });
  }

  for (const field of ['host_permissions', 'optional_host_permissions']) {
    if (manifest[field] !== undefined) addHostProblems(problems, manifest[field], field);
  }
  if (manifest.content_scripts !== undefined) {
    if (!Array.isArray(manifest.content_scripts)) problems.push('content_scripts must be an array');
    else manifest.content_scripts.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object' || !Array.isArray(entry.matches)) {
        problems.push(`content_scripts[${index}].matches must be an array`);
      } else addHostProblems(problems, entry.matches, `content_scripts[${index}].matches`);
    });
  }
  return problems;
}

const scriptPath = fs.realpathSync(fileURLToPath(import.meta.url));
const invokedPath = process.argv[1] ? fs.realpathSync(process.argv[1]) : null;

if (invokedPath === scriptPath) {
  const file = process.argv[2];
  try {
    if (!file) throw new Error('manifest path is required');
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    const problems = checkManifest(manifest);
    problems.forEach((problem) => console.error(problem));
    process.exitCode = problems.length ? 1 : 0;
  } catch (error) {
    console.error(`unable to read or parse manifest: ${error.message.replace(/\s+/g, ' ')}`);
    process.exitCode = 1;
  }
}
