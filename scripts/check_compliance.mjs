#!/usr/bin/env node
/**
 * TLaB OS Automated Security, Privacy & Brand Compliance Gate.
 * Fails CI (exit code 1) if any internal ID, default secret, competitor leak,
 * or compliance violation enters the public repository.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SCAN_DIRS = ['frontend/src', 'backend', 'mt5_ea', 'mcp_server', 'supabase'];
const SCAN_FILES = ['render.yaml', '.env.example', 'netlify.toml', 'frontend/index.html', 'frontend/public/manifest.json'];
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
  { label: 'Forbidden Phrase (ดูแลพอร์ต)', re: /ดูแลพอร์ต/ },
  { label: 'Forbidden Phrase (เปิดพอร์ต)', re: /เปิดพอร์ต/ },
  { label: 'Forbidden Handle (@tradelikeaboss)', re: /@tradelikeaboss/i },
  { label: 'Forbidden LINE Group Phrase', re: /กลุ่มไลน์|ห้องไลน์|เข้าห้องไลน์|ห้องข่าวทาง\s*LINE|รับแจ้งเตือนทาง\s*LINE|ส่งแผนทาง\s*LINE|ห้องข่าว/i },
  { label: 'Supabase Secret Key', re: /sb_secret_[A-Za-z0-9_-]{8,}/ },
  { label: 'Signed Token (JWT)', re: /eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/ },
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

// Static feeds that ship to GitHub Pages / Netlify as-is.
const PUBLIC_FEEDS = [
  'frontend/public/liquidity_map.json',
  'frontend/public/smart_money.json',
  'frontend/public/morning_intel.json',
  'frontend/public/market_state.json',
  'frontend/public/macro_snapshot.json',
  'frontend/public/calendar.json',
  'frontend/public/news_wire.json',
  'frontend/public/video_briefs.json',
  'frontend/public/desk_levels.json',
  'frontend/public/round_history.json',
  'frontend/public/plan_results.json',
  'frontend/public/news_impact_stats.json',
  'frontend/public/history/daily_history.json',
];
const files = [];
for (const d of SCAN_DIRS) walk(path.join(ROOT, d), files);
for (const f of [...SCAN_FILES, ...PUBLIC_FEEDS]) {
  const full = path.join(ROOT, f);
  if (fs.existsSync(full)) files.push(full);
}

// Files that are served to the public / members. Everything under frontend/src/v7 is public by default.
const MEMBER_PUBLIC_FILES = [
  'frontend/src/App.tsx',
  'frontend/src/cloudFallback.ts',
  'frontend/src/components/ChartZonesPage.tsx',
  'frontend/src/components/MarketComparePage.tsx',
  'frontend/src/components/ToolsPortfolioPage.tsx',
  'frontend/src/components/ThaiGoldConverter.tsx',
  'frontend/src/components/ComplianceFooter.tsx',
  'frontend/src/components/BossCopilotDrawer.tsx',
  'frontend/src/components/AuthModal.tsx',
  'frontend/src/components/JournalPage.tsx',
  'frontend/src/components/McpQuantPage.tsx',
  'frontend/src/auth.tsx',
  'frontend/src/tlabAnalytics.ts',
  'frontend/src/tlabStrategies.ts',
  'frontend/src/goldQuantPatterns.ts',
  'frontend/index.html',
  'frontend/public/manifest.json',
];
const MEMBER_PUBLIC_PREFIXES = ['frontend/src/v7/'];


// Legacy admin-side edge model kept for the back-office pages: its internal identifiers are not
// rendered to members, so only user-visible wording is policed here (no strike-table field names).
const EDGE_ENGINE_FILES = ['frontend/src/cloudFallback.ts'];

const isMemberPublic = (rel) =>
  MEMBER_PUBLIC_FILES.includes(rel) || PUBLIC_FEEDS.includes(rel) || MEMBER_PUBLIC_PREFIXES.some((p) => rel.startsWith(p));

const MEMBER_CME_OI_FORBIDDEN = [
  { label: 'Member UI CME/OI Leak (CME)', re: /\bCME\b/ },
  { label: 'Member UI CME/OI Leak (Open Interest)', re: /\bOpen\s+Interest\b/i },
  { label: 'Member UI CME/OI Leak (OI)', re: /\bOI\b/ },
  { label: 'Member UI CME/OI Leak (GEX)', re: /\bGEX\b/i },
  { label: 'Member UI CME/OI Leak (Gamma Exposure)', re: /\bGamma\s+Exposure\b/i },
  { label: 'Member UI CME/OI Leak (Strike table)', re: /\b(?:call|put)_(?:oi|wall|strike)\b/i, skipIn: EDGE_ENGINE_FILES },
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
  if (isMemberPublic(rel)) {
    for (const rule of MEMBER_CME_OI_FORBIDDEN) {
      if (rule.skipIn && rule.skipIn.includes(rel)) continue;
      lines.forEach((line, idx) => {
        if (EDGE_ENGINE_FILES.includes(rel) && /^\s*\/\//.test(line)) return;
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
