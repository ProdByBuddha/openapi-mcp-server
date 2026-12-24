// Proves that each service's credentials reach that service and nothing else.
// Every API here is a local stand-in and every key is made up: no network, no real accounts.

import assert from 'assert';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'credential-isolation-'));

const SECRETS = {
  ALPHA_TOKEN: 'made-up-alpha-bearer',
  BRAVO_KEY: 'made-up-bravo-header',
  CHARLIE_KEY: 'made-up-charlie-query',
  DELTA_KEY: 'made-up-delta-cookie',
  OPENAPI_BEARER_TOKEN: 'made-up-generic-bearer',
  HOSTINGER_API_TOKEN: 'made-up-hostinger-bearer',
  // Names that releases up to 1.8.1 added to every request. They must have no effect now.
  N8N_API_KEY: 'made-up-legacy-key',
  N8N_BEARER_TOKEN: 'made-up-legacy-bearer',
  N8N_BASIC_AUTH_USER: 'made-up-legacy-user',
  N8N_BASIC_AUTH_PASS: 'made-up-legacy-pass'
};
const LEGACY_BASIC = Buffer.from(`${SECRETS.N8N_BASIC_AUTH_USER}:${SECRETS.N8N_BASIC_AUTH_PASS}`).toString('base64');

// Keep the runner's own settings (and any real key it holds) out of the child processes.
const BASE_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !/^(OPENAPI_|HOSTINGER_|N8N_)/.test(k))
);
const ENV = { ...BASE_ENV, ...SECRETS, DEBUG_HTTP: '1' };

const servers = [];
async function standIn(spec) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      requests.push({ url: req.url, headers: req.headers, body });
      res.setHeader('Content-Type', 'application/json');
      res.end(req.url === '/openapi.json' ? JSON.stringify(spec) : '{"ok":true}');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  return { requests, url: `http://127.0.0.1:${server.address().port}` };
}

function assertOnlySecret(requests, allowed, label) {
  assert(requests.length > 0, `${label}: the stand-in got no request`);
  const seen = JSON.stringify(requests);
  assert(!allowed || seen.includes(allowed), `${label}: its own credential did not arrive`);
  for (const [name, value] of Object.entries({ ...SECRETS, LEGACY_BASIC })) {
    if (value !== allowed) assert(!seen.includes(value), `${label}: received ${name}, which belongs to another service`);
  }
}

function run(script, args, { env, input = [] } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, script), ...args], { cwd: root, env, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error(`Timed out: ${script}\n${out}\n${err}`)); }, 30000);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out, err }); });
    for (const msg of input) child.stdin.write(JSON.stringify(msg) + '\n');
    child.stdin.end();
  });
}

function rpcResponses(out) {
  return out.split('\n').filter((l) => l.startsWith('{"jsonrpc"')).map((l) => JSON.parse(l));
}

function apiSpec(scheme) {
  return {
    openapi: '3.0.0',
    info: { title: 'Stand-in', version: '1.0.0' },
    servers: [{ url: 'http://localhost' }],
    ...(scheme ? { components: { securitySchemes: { main: scheme } }, security: [{ main: [] }] } : {}),
    paths: { '/ping': { get: { operationId: 'ping', responses: { 200: { description: 'ok' } } } } }
  };
}

async function testMultiHost() {
  const services = [
    { name: 'alpha', env: 'ALPHA_TOKEN', scheme: { type: 'http', scheme: 'bearer' }, auth: { kind: 'bearer' } },
    { name: 'bravo', env: 'BRAVO_KEY', scheme: { type: 'apiKey', in: 'header', name: 'X-Bravo-Key' }, auth: { kind: 'header', name: 'X-Bravo-Key' } },
    { name: 'charlie', env: 'CHARLIE_KEY', scheme: { type: 'apiKey', in: 'query', name: 'api_key' }, auth: { kind: 'apiKey', in: 'query', name: 'api_key' } },
    { name: 'delta', env: 'DELTA_KEY', scheme: { type: 'apiKey', in: 'cookie', name: 'session' }, auth: { kind: 'apiKey', in: 'cookie', name: 'session' } },
    { name: 'open' }
  ];
  const entries = [];
  for (const s of services) {
    s.api = await standIn();
    fs.writeFileSync(path.join(tmp, `${s.name}.json`), JSON.stringify(apiSpec(s.scheme)));
    entries.push({ name: s.name, type: 'openapi', specFile: `./${s.name}.json`, baseUrl: s.api.url, auth: s.auth ? { ...s.auth, env: s.env } : {} });
  }
  const config = path.join(tmp, 'services.json');
  fs.writeFileSync(config, JSON.stringify({ services: entries }));

  const input = services.map((s, i) => ({ jsonrpc: '2.0', id: i, method: 'tools/call', params: { name: `${s.name}.ping`, arguments: {} } }));
  const res = await run('examples/mcp-multi-host.js', ['--config', config, '--transport', 'stdio'], { env: ENV, input });
  const replies = rpcResponses(res.out);
  assert.strictEqual(replies.length, services.length, `expected one reply per service\n${res.out}\n${res.err}`);
  for (const r of replies) assert(r.result, `call failed: ${JSON.stringify(r.error)}`);
  for (const s of services) assertOnlySecret(s.api.requests, s.env && SECRETS[s.env], `multi-host/${s.name}`);
  for (const name of ['ALPHA_TOKEN', 'BRAVO_KEY', 'DELTA_KEY']) {
    assert(!(res.out + res.err).includes(SECRETS[name]), `debug log shows ${name}`);
  }
  console.log(`OK: multi-host kept ${services.length} services' credentials apart`);
}

async function testGenericServer() {
  const api = await standIn(apiSpec({ type: 'http', scheme: 'bearer' }));
  const env = { ...ENV, OPENAPI_SPEC_URL: `${api.url}/openapi.json`, OPENAPI_BASE_URL: api.url };
  const res = await run('examples/mcp-openapi-server.js', ['--once', 'ping', '{}'], { env });
  assert.strictEqual(res.code, 0, res.err);
  assertOnlySecret(api.requests.filter((r) => r.url === '/ping'), SECRETS.OPENAPI_BEARER_TOKEN, 'generic server');
  assertOnlySecret(api.requests.filter((r) => r.url === '/openapi.json'), null, 'generic server spec download');
  console.log('OK: generic server sent only its own credential');
}

async function testHostingerServer() {
  const api = await standIn();
  const env = { ...ENV, HOSTINGER_API_URL: api.url };
  const res = await run('examples/mcp-hostinger-server.js', ['--once', 'domains_getDomainListV1', '{}'], { env });
  assert.strictEqual(res.code, 0, res.err);
  assertOnlySecret(api.requests, SECRETS.HOSTINGER_API_TOKEN, 'hostinger server');
  console.log('OK: Hostinger server sent only its own credential');
}

async function testSpecDownload() {
  const api = await standIn(apiSpec());
  const res = await run('examples/scripts/generate-openapi-mcp-tools.js', ['--from-url', `${api.url}/openapi.json`, '--out', path.join(tmp, 'tools.json')], { env: ENV });
  assert.strictEqual(res.code, 0, res.err);
  assertOnlySecret(api.requests, null, 'spec download');
  console.log('OK: downloading a spec sent no credential');
}

try {
  await testMultiHost();
  await testGenericServer();
  await testHostingerServer();
  await testSpecDownload();
} catch (err) {
  console.error('E2E FAILED:', err.message);
  process.exitCode = 1;
} finally {
  for (const s of servers) s.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
