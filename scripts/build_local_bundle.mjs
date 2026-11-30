#!/usr/bin/env node
/**
 * data/*.json + data/korea_sgg_master.geojson -> data/local_bundle.js
 * 브라우저에서 로컬 file:// 더블클릭 실행 시 fetch() CORS 차단 없이 즉시 구동되도록 지원
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const FILES = [
  'data/regions_89_master.json',
  'data/pilot_3regions_monthly.json',
  'data/public_cases.json',
  'data/sgg_non_target_names.json',
  'data/api_sync_meta.json',
  'data/api_live_enrichment.json',
  'data/korea_sgg_master.geojson'
];

const parts = ['window.LOCAL_PIVOT_DATA = window.LOCAL_PIVOT_DATA || {};'];
for (const rel of FILES) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) continue;
  const raw = fs.readFileSync(full, 'utf8').trim();
  parts.push(`window.LOCAL_PIVOT_DATA[${JSON.stringify(rel)}] = ${raw};`);
}

const outPath = path.join(ROOT, 'data', 'local_bundle.js');
fs.writeFileSync(outPath, parts.join('\n'), 'utf8');
const mb = (fs.statSync(outPath).size / (1024 * 1024)).toFixed(2);
console.log(`[Local Pivot Bundle] Generated ${outPath} (${mb} MB)`);

