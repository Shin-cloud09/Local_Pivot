#!/usr/bin/env node
/**
 * data/*.json + data/korea_sgg_master.geojson -> data/local_bundle.js
 * - 모든 파일 존재 및 JSON.parse 유효성 검증 후 번들 생성
 * - file:// 더블클릭 실행 시 fetch() CORS 차단 없이 100% 작동
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const FILES = [
  'data/regions_89_master.json',
  'data/region_profiles.json',
  'data/pilot_3regions_monthly.json',
  'data/pilot_vacant_grades.json',
  'data/public_cases.json',
  'data/sgg_non_target_names.json',
  'data/api_sync_meta.json',
  'data/api_live_enrichment.json',
  'data/korea_sgg_master.geojson'
];

const parts = ['window.LOCAL_PIVOT_DATA = window.LOCAL_PIVOT_DATA || {};'];
for (const rel of FILES) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    throw new Error(`[Build Bundle Error] 필수 데이터 파일 누락: ${rel}`);
  }
  const raw = fs.readFileSync(full, 'utf8').trim();
  JSON.parse(raw); // Validate strict JSON before embedding
  parts.push(`window.LOCAL_PIVOT_DATA[${JSON.stringify(rel)}] = ${raw};`);
}

const outPath = path.join(ROOT, 'data', 'local_bundle.js');
fs.writeFileSync(outPath, parts.join('\n'), 'utf8');
const mb = (fs.statSync(outPath).size / (1024 * 1024)).toFixed(2);
console.log(`[Local Pivot Bundle] Verified & generated ${outPath} (${mb} MiB)`);
