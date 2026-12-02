#!/usr/bin/env node
/**
 * TLaB OS Automated Security, Privacy & Brand Compliance Gate.
 * Fails CI (exit code 1) if any internal ID, default secret, competitor leak,
 * or compliance violation enters the public repository.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SCAN_DIRS = ['frontend/src', 'backend', 'mt5_ea', 'mcp_server'];
const SCAN_FILES = ['render.yaml', '.env.example'];
const SKIP_EXT = new Set(['.png', '.jpg', '.svg', '.ico', '.db', '.pyc']);

const FORBIDDEN_PATTERNS = [
  { label: 'Internal FB Queue Sheet ID', re: /1pPynBy4bb_IBfgxEfVXqUZlB1R-fz5jFOZPBr-FkktQ/i },
  { label: 'Internal Video Status Sheet ID', re: /1k3xfiKKd1N3Fg96ZaQdtG2c9YU96uUkB1-FekYkrKVQ/i },
  { label: 'Internal Drive Folder ID', re: /1TvHjfhPEH5my2fCu5dbvvIGtNLf8yUVy/i },
  { label: 'Internal ElevenLabs Voice ID', re: /zgrWaMHQDIHW1VwQyNAC/i },
  { label: 'Personal Telegram Chat ID', re: /521501344/ },
  { label: 'Private Cloud Automation Repo', re: /tlab-cloud-automation/i },
  { label: 'Hardcoded Default MT5 Token', re: /tlab_mt5_bridge_secret_2026/i },
  { label: 'Hardcoded Default API Secret', re: /tlab_live_boss_key_2026/i },
  { label: 'Competitor Name Leak (KuyTrade)', re: /kuytrade/i },
  { label: 'Competitor Rule Leak (kt-result)', re: /kt-result/i },
  { label: 'Competitor Brand Leak (AI SIGNAL)', re: /\bAI SIGNAL\b/i },
  { label: 'Broker Mention (TMGM) in Public UI', re: /TMGM/i, allowIn: ['tlabStrategies.ts'] },
  { label: 'Forbidden Phrase (ดูแลพอร์ต)', re: /ดูแลพอร์ต/, allowIn: ['tlabStrategies.ts'] },
];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '__pycache__' || entry.name === '.git' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (!SKIP_EXT.has(path.extname(entry.name).toLowerCase())) out.push(full);
  }
  return out;
}

const files = [];
for (const d of SCAN_DIRS) walk(path.join(ROOT, d), files);
for (const f of SCAN_FILES) {
  const full = path.join(ROOT, f);
  if (fs.existsSync(full)) files.push(full);
}

const MEMBER_PUBLIC_FILES = [
  'frontend/src/App.tsx',
  'frontend/src/components/TodayDashboardPage.tsx',
  'frontend/src/components/ChartZonesPage.tsx',
  'frontend/src/components/MarketComparePage.tsx',
  'frontend/src/components/ToolsPortfolioPage.tsx',
  'frontend/src/components/SessionClockBar.tsx',
  'frontend/src/components/ThaiGoldConverter.tsx',
  'frontend/src/components/MorningBriefCard.tsx',
  'frontend/src/components/ComplianceFooter.tsx',
];

const MEMBER_CME_OI_FORBIDDEN = [
  { label: 'Member UI CME/OI Leak (Call Wall)', re: /\bCall\s+Wall\b/i },
  { label: 'Member UI CME/OI Leak (Put Wall)', re: /\bPut\s+Wall\b/i },
  { label: 'Member UI CME/OI Leak (Max Pain)', re: /\bMax\s+Pain\b/i },
  { label: 'Member UI CME/OI Leak (Gamma Flip)', re: /\bGamma\s+Flip\b/i },
  { label: 'Member UI CME/OI Leak (CME OI)', re: /\bCME\s+(?:Options?\s+)?OI\b/i },
  { label: 'Member UI CME/OI Leak (GLD Options)', re: /\bGLD\s+Options?\b/i },
  { label: 'Member UI CME/OI Leak (Put/Call Ratio)', re: /Put\s*\/\s*Call\s+Ratio/i },
  { label: 'Member UI CME/OI Leak (กำแพง OI)', re: /กำแพง\s*OI/i },
];

const violations = [];
let foundDisclaimer = false;

for (const full of files) {
  const rel = path.relative(ROOT, full).replace(/\\/g, '/');
  const text = fs.readFileSync(full, 'utf8');
  if (rel.startsWith('frontend/src/') && text.includes('ไม่ใช่คำแนะนำการลงทุน')) {
    foundDisclaimer = true;
  }
  const lines = text.split(/\r?\n/);
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.allowIn && rule.allowIn.some((a) => rel.endsWith(a))) continue;
    lines.forEach((line, idx) => {
      if (rule.re.test(line)) {
        violations.push(`${rel}:${idx + 1} [${rule.label}] -> ${line.trim().slice(0, 100)}`);
      }
    });
  }
  if (MEMBER_PUBLIC_FILES.includes(rel)) {
    for (const rule of MEMBER_CME_OI_FORBIDDEN) {
      lines.forEach((line, idx) => {
        if (rule.re.test(line)) {
          violations.push(`${rel}:${idx + 1} [${rule.label}] -> ${line.trim().slice(0, 100)}`);
        }
      });
    }
  }
}

if (!foundDisclaimer) {
  violations.push('frontend/src/* [Missing Required Risk Disclaimer] -> Must include "ไม่ใช่คำแนะนำการลงทุน"');
}

if (violations.length > 0) {
  console.error(`Compliance & Security Gate FAILED (${violations.length} issues):`);
  for (const v of violations) console.error('  - ' + v);
  process.exit(1);
}

console.log(`Compliance & Security Gate PASSED (${files.length} files scanned, 0 leaks, disclaimer verified).`);
