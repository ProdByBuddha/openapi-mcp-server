// Dry-runs every tool generated from the bundled specs with a mock requester (no network).

import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { generateMcpTools } from '../../lib/openapi-generator/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SPECS = ['examples/specs/hostinger-api.json', 'specs/sample-openapi.json'];
const SAMPLES = { number: 1, integer: 1, boolean: true, object: {}, array: [] };

function buildArgs(schema) {
  const args = {};
  for (const name of schema.required || []) {
    const type = [].concat((schema.properties[name] || {}).type)[0];
    args[name] = SAMPLES[type] ?? 'id';
  }
  return args;
}

try {
  for (const file of SPECS) {
    const spec = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
    const calls = [];
    const httpRequest = async (method, url) => {
      calls.push({ method, url });
      return { statusCode: 200, statusMessage: 'OK', headers: {}, body: '{}' };
    };
    const tools = await generateMcpTools(spec, { baseUrl: 'https://api.example.com', httpRequest });
    assert(tools.length > 0, `${file}: no tools generated`);
    for (const tool of tools) {
      calls.length = 0;
      await tool.handler(buildArgs(tool.inputSchema));
      assert.strictEqual(calls.length, 1, `${tool.name}: expected one request`);
      assert.strictEqual(calls[0].method, tool.method, `${tool.name}: wrong method`);
      assert(calls[0].url.startsWith('https://api.example.com/'), `${tool.name}: wrong address ${calls[0].url}`);
      assert(!/[{}]|%7B|%7D/i.test(new URL(calls[0].url).pathname), `${tool.name}: unfilled path ${calls[0].url}`);
    }
    console.log(`Dry-run OK for ${tools.length} tools: ${file}`);
  }
} catch (err) {
  console.error('UNIT FAILED:', err.message);
  process.exit(1);
}
