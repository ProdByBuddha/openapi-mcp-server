/*
 * Build a TOOLS.md from generated MCP tools JSON
 * Usage: node examples/scripts/build-tools-readme.js [pathToJson] [outPath]
 * Defaults: examples/generated/hostinger-openapi-tools.json -> examples/generated/TOOLS.md
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadTools(jsonPath) {
  const raw = fs.readFileSync(jsonPath, 'utf8');
  const data = JSON.parse(raw);
  return Array.isArray(data.tools) ? data.tools : [];
}

function groupByTag(tools) {
  const groups = new Map();
  for (const t of tools) {
    const name = t.name || '';
    let tag = 'api'; // Default tag

    // Names look like <tag>_<operation>: take the first part and capitalize it
    const parts = String(name).split('_');
    if (parts.length >= 2) tag = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);

    if (!groups.has(tag)) groups.set(tag, []);
    groups.get(tag).push(t);
  }
  for (const [, list] of groups) {
    list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }
  return groups;
}

function buildMarkdown(tools) {
  const total = tools.length;
  const groups = groupByTag(tools);
  const lines = [];
  lines.push('# MCP Tools');
  lines.push('');
  lines.push(`Total tools: ${total}`);
  lines.push('');
  const tagNames = Array.from(groups.keys()).sort();
  for (const tag of tagNames) {
    lines.push(`## ${tag}`);
    const list = groups.get(tag);
    for (const t of list) {
      const desc = t.description ? ` — ${t.description}` : '';
      lines.push(`- ${t.name}${desc}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function main() {
  const generatedDir = path.resolve(__dirname, '..', 'generated');
  const toolsPath = process.argv[2] || path.join(generatedDir, 'hostinger-openapi-tools.json');
  const outPath = process.argv[3] || path.join(generatedDir, 'TOOLS.md');
  const allTools = loadTools(toolsPath);

  const md = buildMarkdown(allTools);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, md);
  console.log(`Wrote ${outPath} (${allTools.length} tools)`);
}

main();

