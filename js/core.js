/*!
 * Local Pivot Core Engine (v6 Consolidated)
 * Copyright (c) 2026 Shin Donghyeon (@Shin-cloud09). All rights reserved.
 * Signature: ef168c4bf79e7bc0
 * - 통합 모듈: 상태관리·진단엔진·금액포맷·모바일/QR·Chart.js+SVG 차트·UTF-8/EUC-KR CSV 업로더
 * - 외부 API·CDN 의존성 0건 (js/vendor 로컬 내장 + data/local_bundle.js 오프라인 즉시 실행)
 */
window.LocalPivot = (() => {
  const STATE_KEY = 'localPivot_state_v6';
  const CUSTOM_KEY = 'localPivot_customData_v5';
  const GUIDE_KEY = 'localPivot_guideDismissed_v5';

  const DEFAULT_SCENARIOS = {
    A: {
      key: 'A',
      name: '체류형 워케이션',
      short: 'A. 워케이션',
      focusTag: '체류 특화',
      summary: '원격근무·단기체류로 체류인구 확대',
      capacityLabel: '연간 누적 운영일수 (호·일)',
      capacityUnit: '호·일',
      monthlyVisitorsPerUnit: 16,
      residentGainPerUnit: 0.0,
      spendMultiplier: 1.35,
      initCostMan: 8000,
      opCostMan: 1200,
      refText: '거점 사례 10억~55억 원 참고',
      kpiText: '월평균 체류인구, 실이용 좌석·운영일, 가동률'
    },
    B: {
      key: 'B',
      name: '청년 로컬 창업',
      short: 'B. 청년 창업',
      focusTag: '체류·정착 복합',
      summary: '창업 공간·주거 연계로 체류·정착 동시 확대',
      capacityLabel: '연간 누적 영업일수 (호·일)',
      capacityUnit: '호·일',
      monthlyVisitorsPerUnit: 20,
      residentGainPerUnit: 0.4,
      spendMultiplier: 1.00,
      initCostMan: 9000,
      opCostMan: 1500,
      refText: '함양 1억 8,000만+운영 1억 · 영월 47억 8,900만 참고',
      kpiText: '월평균 체류·방문, 입점 유지율, 지역 전입'
    },
    C: {
      key: 'C',
      name: '귀농·귀촌 정착',
      short: 'C. 귀농·귀촌',
      focusTag: '정착 특화',
      summary: '장기 거주 지원으로 정착(등록)인구 확대',
      capacityLabel: '연간 누적 입주일수 (호·일)',
      capacityUnit: '호·일',
      monthlyVisitorsPerUnit: 4,
      residentGainPerUnit: 1.8,
      spendMultiplier: 1.00,
      initCostMan: 6000,
      opCostMan: 300,
      refText: '단양 희망둥지(최대 6,000만) · 고흥 새뜰하우스(6,000만~8,000만) 공고 한도 참고',
      kpiText: '신규 전입 가구·인원, 6개월·1년 정착 유지'
    }
  };

  const DEFAULT_STATE = {
    regionCode: '43800',
    monthKey: 'avg',
    scenarioKey: 'A',
    costMode: 'budget',
    units: 10,
    budgetMan: 80000,
    occRate: 55,
    perVisitSpendMan: 5.0,
    capToCandidate: true,
    moneyUnitMode: 'auto',
    compareCodes: ['46770', '47730'],
    compareMode: 'overall',
    reportDept: '인구정책과 / 빈집정비팀',
    reportAuthor: '',
    reportApprovers: '담당, 팀장, 과장',
    reportMode: 'detail',
    fundingPreset: 'fund100',
    feasibilityChecks: {
      housingSecured: false,
      ownerConsent: false,
      safetyCheck: false,
      legalPermits: false,
      operatorReady: false,
      opBudgetReady: false
    },
    scenarios: JSON.parse(JSON.stringify(DEFAULT_SCENARIOS))
  };

  const SIDO_ALIAS = {
    '서울': '서울특별시', '부산': '부산광역시', '대구': '대구광역시', '인천': '인천광역시',
    '광주': '광주광역시', '대전': '대전광역시', '울산': '울산광역시', '세종': '세종특별자치시',
    '경기': '경기도', '강원': '강원특별자치도', '강원도': '강원특별자치도',
    '충북': '충청북도', '충남': '충청남도',
    '전북': '전북특별자치도', '전라북도': '전북특별자치도', '전남': '전라남도',
    '경북': '경상북도', '경남': '경상남도', '제주': '제주특별자치도'
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  const fmt = (n) => (n === null || n === undefined || !Number.isFinite(Number(n)))
    ? '—'
    : Math.round(Number(n)).toLocaleString('ko-KR');

  const fmtDec = (n, d = 1) => (n === null || n === undefined || !Number.isFinite(Number(n)))
    ? '—'
    : Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });

  const fmtMan = (man, decimals = 0) => {
    if (man === null || man === undefined || !Number.isFinite(Number(man))) return '—';
    const val = Number(man);
    if (decimals > 0) {
      return `${val.toLocaleString('ko-KR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}만 원`;
    }
    return `${Math.round(val).toLocaleString('ko-KR')}만 원`;
  };

  const fmtKoreanMoney = (man, decimals = 0) => {
    if (man === null || man === undefined || !Number.isFinite(Number(man))) return '—';
    const val = Number(man);
    const sign = val < 0 ? '-' : '';
    const abs = Math.abs(val);
    if (abs >= 10000) {
      const rounded = Math.round(abs);
      const eok = Math.floor(rounded / 10000);
      const rem = rounded % 10000;
      return rem > 0
        ? `${sign}${eok.toLocaleString('ko-KR')}억 ${rem.toLocaleString('ko-KR')}만 원`
        : `${sign}${eok.toLocaleString('ko-KR')}억 원`;
    }
    return fmtMan(val, decimals);
  };

  const fmtMoney = (man, decimals = 0) => {
    const mode = getState().moneyUnitMode || 'auto';
    return mode === 'man' ? fmtMan(man, decimals) : fmtKoreanMoney(man, decimals);
  };

  const fmtWonAsMan = (won, decimals = 1) => {
    if (won === null || won === undefined || !Number.isFinite(Number(won))) return '—';
    return fmtMoney(Number(won) / 10000, decimals);
  };

  function certBadge(type) {
    const map = {
      official: ['공식', 'tag-official'],
      actual: ['실측', 'tag-actual'],
      sample: ['예시', 'tag-assumed'],
      assumed: ['가정', 'tag-assumed'],
      calc: ['산출', 'tag-calc'],
      unknown: ['미확인', 'tag-unknown']
    };
    const [label, cls] = map[type] || ['참고', 'tag-calc'];
    return `<span class="tag-cert ${cls}">[${label}]</span>`;
  }

  function getState() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch {}
    const params = new URLSearchParams(window.location.search);
    const merged = {
      ...DEFAULT_STATE,
      ...saved,
      feasibilityChecks: { ...DEFAULT_STATE.feasibilityChecks, ...(saved.feasibilityChecks || {}) },
      scenarios: {
        A: { ...DEFAULT_SCENARIOS.A, ...(saved.scenarios?.A || {}) },
        B: { ...DEFAULT_SCENARIOS.B, ...(saved.scenarios?.B || {}) },
        C: { ...DEFAULT_SCENARIOS.C, ...(saved.scenarios?.C || {}) }
      }
    };
    if (params.get('region')) merged.regionCode = params.get('region');
    if (params.get('scenario') && ['A', 'B', 'C'].includes(params.get('scenario'))) {
      merged.scenarioKey = params.get('scenario');
    }
    return merged;
  }

  function setState(patch) {
    const cur = getState();
    const next = {
      ...cur,
      ...patch,
      feasibilityChecks: patch.feasibilityChecks
        ? { ...cur.feasibilityChecks, ...patch.feasibilityChecks }
        : cur.feasibilityChecks,
      scenarios: patch.scenarios
        ? {
            A: { ...cur.scenarios.A, ...(patch.scenarios.A || {}) },
            B: { ...cur.scenarios.B, ...(patch.scenarios.B || {}) },
            C: { ...cur.scenarios.C, ...(patch.scenarios.C || {}) }
          }
        : cur.scenarios
    };
    try { localStorage.setItem(STATE_KEY, JSON.stringify(next)); } catch {}
    return next;
  }

  function getCustomData() {
    try {
      const raw = localStorage.getItem(CUSTOM_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  function setCustomData(obj) {
    try {
      if (obj) localStorage.setItem(CUSTOM_KEY, JSON.stringify(obj));
      else localStorage.removeItem(CUSTOM_KEY);
    } catch {}
  }

  function getCustomForRegion(regionCode) {
    const c = getCustomData();
    if (!c) return null;
    if (c.regionCode && regionCode && c.regionCode !== regionCode) return null;
    return c;
  }

  function matchRegionFromName(rawName, regions) {
    const trimmed = String(rawName || '').trim().replace(/\s+/g, ' ');
    if (!trimmed || !regions) return { match: null, ambiguous: false };
    const list = Object.values(regions);

    // 1) Exact full_name
    const exactFull = list.find(r => r.full_name === trimmed);
    if (exactFull) return { match: exactFull, ambiguous: false };

    // 2) Normalized sido alias + sigungu (e.g. "충북 단양군" -> "충청북도 단양군")
    const parts = trimmed.split(' ');
    if (parts.length >= 2) {
      const normSido = SIDO_ALIAS[parts[0]] || parts[0];
      const normFull = `${normSido} ${parts.slice(1).join(' ')}`;
      const aliasHit = list.find(r => r.full_name === normFull);
      if (aliasHit) return { match: aliasHit, ambiguous: false };
    }

    // 3) sigungu_name match — guard duplicate names ('서구', '고성군')
    const sggHits = list.filter(r => r.sigungu_name === trimmed);
    if (sggHits.length === 1) return { match: sggHits[0], ambiguous: false };
    if (sggHits.length > 1) return { match: null, ambiguous: true, candidates: sggHits.map(r => r.full_name) };
    return { match: null, ambiguous: false };
  }

  async function fetchCachedJSON(path) {
    if (window.LOCAL_PIVOT_DATA && Object.prototype.hasOwnProperty.call(window.LOCAL_PIVOT_DATA, path)) {
      return window.LOCAL_PIVOT_DATA[path];
    }
    const cacheKey = 'lp_cache_v6_' + path;
    try {
      const hit = sessionStorage.getItem(cacheKey);
      if (hit) return JSON.parse(hit);
    } catch {}
    const res = await fetch(path);
    if (!res.ok) throw new Error(`${path} 로딩 실패 (HTTP ${res.status})`);
    const data = await res.json();
    try {
      if (!path.endsWith('.geojson')) sessionStorage.setItem(cacheKey, JSON.stringify(data));
    } catch {}
    return data;
  }

  function median(arr) {
    const s = [...arr].filter(v => Number.isFinite(v)).sort((a, b) => a - b);
    if (!s.length) return 0;
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  function rankDesc(arr, val) {
    return arr.filter(x => x > val).length + 1;
  }

  function diagnoseRegion(region, allRegions) {
    const list = Object.values(allRegions);
    const stayRatios = list.map(r => r.living_pop?.avg?.stay_ratio).filter(Number.isFinite);
    const stayHours = list.map(r => r.living_pop?.avg?.avg_stay_hours).filter(Number.isFinite);
    const unoccRates = list.map(r => r.unoccupied_rate).filter(Number.isFinite);
    const extIndices = list.map(r => r.extinction_index).filter(Number.isFinite);

    const medStayRatio = median(stayRatios);
    const medStayHours = median(stayHours);
    const medUnoccRate = median(unoccRates);

    const lp = region.living_pop?.avg;
    const unoccRateRank = Number.isFinite(region.unoccupied_rate) ? rankDesc(unoccRates, region.unoccupied_rate) : '—';
    const extRiskRank = Number.isFinite(region.extinction_index)
      ? extIndices.filter(x => x < region.extinction_index).length + 1
      : '—';

    if (!lp || !Number.isFinite(lp.stay_ratio) || !Number.isFinite(lp.avg_stay_hours) || !Number.isFinite(region.extinction_index)) {
      const isNewWave = Boolean(region.designated_wave);
      return {
        typeLabel: isNewWave ? '신규지정-기초검토형' : '분류 보류(결측)',
        recommendedKey: 'B',
        recommendedText: 'A·B·C 병행 비교 후 지역 여건에 맞춰 선택',
        reason: isNewWave
          ? `${region.designated_wave} 지정 지역(행안부 고시 제2026-61호)으로 2026.05~06 89개 생활인구 공표 범위 외입니다. 미거주율(${fmtDec(region.unoccupied_rate, 2)}%, ${list.length}개 중 ${unoccRateRank}위)과 자체 CSV를 바탕으로 3대 대안을 병렬 비교하세요.`
          : '일부 핵심 지표가 누락되어 자동 분류를 보류했습니다.',
        ranks: { stayRatioRank: '—', stayHoursRank: '—', unoccRateRank, extRiskRank, total: list.length }
      };
    }

    const ranks = {
      stayRatioRank: rankDesc(stayRatios, lp.stay_ratio),
      stayHoursRank: rankDesc(stayHours, lp.avg_stay_hours),
      unoccRateRank: rankDesc(unoccRates, region.unoccupied_rate),
      extRiskRank: extIndices.filter(x => x < region.extinction_index).length + 1,
      total: list.length,
      medians: { medStayRatio, medStayHours, medUnoccRate }
    };

    if (lp.stay_ratio > medStayRatio && lp.avg_stay_hours <= medStayHours) {
      return {
        typeLabel: '유입-단기체류형',
        recommendedKey: 'A',
        recommendedText: 'A. 체류형 워케이션 (보조: B. 청년 창업)',
        reason: `체류배수(${fmtDec(lp.stay_ratio, 2)}배, ${ranks.stayRatioRank}위)는 중앙값(${fmtDec(medStayRatio, 2)}배)보다 높으나 체류시간(${fmtDec(lp.avg_stay_hours, 2)}시간)이 짧아 체류 연장 대안이 우선 적합합니다.`,
        ranks
      };
    }

    if (lp.avg_stay_hours > medStayHours && region.unoccupied_rate > medUnoccRate) {
      return {
        typeLabel: '장기체류-빈집풍부형',
        recommendedKey: 'A',
        recommendedText: 'A. 체류형 워케이션 (보조: C. 귀농·귀촌)',
        reason: `체류시간(${fmtDec(lp.avg_stay_hours, 2)}시간, ${ranks.stayHoursRank}위)과 미거주율(${fmtDec(region.unoccupied_rate, 2)}%, ${ranks.unoccRateRank}위)이 모두 중앙값을 상회해 중장기 체류·정주 전환 검토에 유리합니다.`,
        ranks
      };
    }

    if (region.extinction_index < 0.2) {
      return {
        typeLabel: '소멸고위험-정주방어형',
        recommendedKey: 'C',
        recommendedText: 'C. 귀농·귀촌 정착 (보조: B. 청년 창업)',
        reason: `소멸고위험 기준(0.2 미만)에 해당(${fmtDec(region.extinction_index, 4)}, 위험도 ${ranks.extRiskRank}위)하고 체류배수(${fmtDec(lp.stay_ratio, 2)}배)가 낮아 정주 인구 유입 검토가 우선입니다.`,
        ranks
      };
    }

    return {
      typeLabel: '혼합·일반검토형',
      recommendedKey: 'B',
      recommendedText: 'A·B·C 병행 비교 후 지역 여건에 맞춰 선택',
      reason: `소멸위험지수(${fmtDec(region.extinction_index, 4)})가 0.2 이상이며 특정 편중이 크지 않아 3대 대안을 동일 예산으로 병렬 비교하는 것이 적합합니다.`,
      ranks
    };
  }

  function estimateRows(scn, units, occRate, perVisitSpendMan) {
    return ['보수적', '기준', '낙관적'].map((label, i) => {
      const occ = Math.max(0, Math.min(100, occRate + (i - 1) * 10));
      const activeDays = Math.round(units * 365 * (occ / 100));
      const monthlyStay = Math.round(units * scn.monthlyVisitorsPerUnit * (occ / 100));
      const visits = Math.round(units * scn.monthlyVisitorsPerUnit * 12 * (occ / 100));
      const settlers = Math.round(units * scn.residentGainPerUnit * (occ / 100));
      const spendMan = Math.round(visits * perVisitSpendMan * scn.spendMultiplier);
      const capacityWarn = visits > activeDays * 2;
      return { label, occ, activeDays, monthlyStay, visits, settlers, spendMan, capacityWarn };
    });
  }

  function evaluateFeasibilityStatus(checks, hasBudgetIssue) {
    const c = checks || {};
    if (!c.housingSecured || !c.ownerConsent || !c.safetyCheck || !c.legalPermits) {
      return {
        label: '추가 실사 필요',
        cls: 'badge-warn',
        action: '후보 빈집 확보·소유자 동의·안전상태·인허가 현장 확인이 선행되어야 합니다.'
      };
    }
    if (hasBudgetIssue) {
      return {
        label: '예산 재검토 필요',
        cls: 'badge-danger',
        action: '초기비 또는 5년 누적 재정부담이 검토 재원 대비 과다하므로 규모·재원 조정이 필요합니다.'
      };
    }
    if (!c.operatorReady || !c.opBudgetReady) {
      return {
        label: '운영계획 보완 필요',
        cls: 'badge-warn',
        action: '위탁·직영 운영주체 및 연간 유지관리비 재원 계획을 보완해야 합니다.'
      };
    }
    return {
      label: '시범사업 검토 가능',
      cls: 'badge-accent',
      action: '자체 사전점검 조건을 충족했습니다. 공식 타당성 검토 및 예산 심의 자료를 준비하세요.'
    };
  }

  let _cachedRegions = null;

  function openRegionPicker() {
    const regions = _cachedRegions;
    if (!regions) return;
    let modal = document.getElementById('lpRegionModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'lpRegionModal';
      modal.className = 'modal-backdrop';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'lpRegionModalTitle');
      modal.innerHTML = `
        <div class="modal-box" style="width:min(94%, 520px);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span class="badge badge-accent">전국 92개 인구감소지역</span>
            <button type="button" id="lpRegionCloseBtn" class="btn btn-sm" aria-label="닫기">닫기 ✕</button>
          </div>
          <h2 id="lpRegionModalTitle" style="margin-top:10px;">대상 지자체 빠른 변경</h2>
          <input type="text" id="lpRegionSearch" placeholder="시·군·구 이름 검색 (예: 단양, 금정구, 통영, 동두천)" style="width:100%;margin:8px 0 10px;" />
          <div id="lpRegionList" class="region-picker-list"></div>
        </div>
      `;
      document.body.appendChild(modal);
      const close = () => modal.classList.remove('open');
      document.getElementById('lpRegionCloseBtn').addEventListener('click', close);
      modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal.classList.contains('open')) close(); });
      document.getElementById('lpRegionSearch').addEventListener('input', (e) => renderRegionPickerList(e.target.value));
    }
    const searchEl = document.getElementById('lpRegionSearch');
    if (searchEl) searchEl.value = '';
    renderRegionPickerList('');
    modal.classList.add('open');
    setTimeout(() => { if (searchEl) searchEl.focus(); }, 30);
  }

  function renderRegionPickerList(keyword) {
    const listEl = document.getElementById('lpRegionList');
    if (!listEl || !_cachedRegions) return;
    const kw = String(keyword || '').trim().toLowerCase();
    const curCode = getState().regionCode;
    const pilotCodes = ['43800', '46770', '47730', '46820', '48840', '46890', '46810', '47820', '47770', '51230'];
    const newCodes = ['26410', '41250', '48220'];
    const all = Object.values(_cachedRegions);
    const match = r => !kw || r.full_name.toLowerCase().includes(kw) || r.sigungu_name.toLowerCase().includes(kw);

    const groups = [
      ['시범 거점 (10곳)', pilotCodes.map(c => _cachedRegions[c]).filter(Boolean).filter(match)],
      ['2026.10 신규 지정 (3곳)', newCodes.map(c => _cachedRegions[c]).filter(Boolean).filter(match)],
      ['그 외 인구감소지역 (79곳)', all.filter(r => !pilotCodes.includes(r.adm_cd) && !newCodes.includes(r.adm_cd)).filter(match).sort((a, b) => a.full_name.localeCompare(b.full_name, 'ko'))]
    ];

    const html = groups.filter(([, items]) => items.length > 0).map(([label, items]) => `
      <div class="region-picker-group">${escapeHtml(label)}</div>
      <div class="region-picker-grid">
        ${items.map(r => `
          <button type="button" class="region-picker-item ${r.adm_cd === curCode ? 'active' : ''}" data-code="${r.adm_cd}">
            <span>${escapeHtml(r.full_name)}</span>
            ${r.designated_wave ? '<span class="badge badge-earth" style="font-size:10px;padding:1px 6px;">신규</span>' : ''}
          </button>
        `).join('')}
      </div>
    `).join('');

    listEl.innerHTML = html || '<div style="padding:18px;text-align:center;color:#5c634d;font-size:13px;">검색 결과가 없습니다.</div>';
    listEl.querySelectorAll('.region-picker-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextCode = btn.dataset.code;
        setState({ regionCode: nextCode });
        renderNavStatus(_cachedRegions);
        const modal = document.getElementById('lpRegionModal');
        if (modal) modal.classList.remove('open');
        window.dispatchEvent(new CustomEvent('lp:region-change', { detail: { regionCode: nextCode } }));
      });
    });
  }

  function renderNavStatus(regions) {
    if (regions) _cachedRegions = regions;
    const state = getState();
    const resolved = (regions && regions[state.regionCode]) ? regions[state.regionCode] : (regions && regions['43800']);
    const custom = getCustomForRegion(resolved ? resolved.adm_cd : state.regionCode);
    const regEl = document.getElementById('gnbRegionPill');
    const modeEl = document.getElementById('gnbModePill');
    if (regEl && resolved) {
      regEl.textContent = `지역: ${resolved.full_name} ▾`;
      regEl.title = '클릭하여 대상 지자체 변경 (92곳)';
      regEl.setAttribute('role', 'button');
      regEl.setAttribute('tabindex', '0');
      if (!regEl.dataset.pickerBound) {
        regEl.dataset.pickerBound = '1';
        regEl.addEventListener('click', openRegionPicker);
        regEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRegionPicker(); }
        });
      }
    }
    if (modeEl) {
      if (custom) {
        modeEl.textContent = custom.isSample
          ? `예시 데이터 체험 (${custom.regionName})`
          : `자체 CSV 반영 (${custom.regionName})`;
        modeEl.classList.add('custom');
      } else {
        modeEl.textContent = '공식·가정 기준';
        modeEl.classList.remove('custom');
      }
    }
    const unitBtn = document.getElementById('gnbUnitBtn');
    if (unitBtn) {
      unitBtn.textContent = (state.moneyUnitMode || 'auto') === 'man' ? '단위: 만 원' : '단위: 억·만 원';
    }
  }

  function initChrome(autoOpenGuide = false) {
    // 1. Mobile Auto-Detection
    const syncDeviceClass = () => {
      const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
      const isMobile = window.innerWidth <= 768 || (uaMobile && window.innerWidth <= 920);
      document.documentElement.classList.toggle('is-mobile', isMobile);
      document.documentElement.dataset.device = isMobile ? 'mobile' : 'desktop';
    };
    syncDeviceClass();
    window.addEventListener('resize', debounce(syncDeviceClass, 120));

    // 2. Global GNB Unit Toggle + Mobile QR button
    const statusBox = document.querySelector('.gnb-status');
    if (statusBox && !document.getElementById('gnbUnitBtn')) {
      const unitBtn = document.createElement('button');
      unitBtn.type = 'button';
      unitBtn.id = 'gnbUnitBtn';
      unitBtn.className = 'guide-open-btn';
      unitBtn.textContent = (getState().moneyUnitMode || 'auto') === 'man' ? '단위: 만 원' : '단위: 억·만 원';
      unitBtn.addEventListener('click', () => {
        const cur = getState().moneyUnitMode || 'auto';
        setState({ moneyUnitMode: cur === 'man' ? 'auto' : 'man' });
        unitBtn.textContent = cur === 'man' ? '단위: 억·만 원' : '단위: 만 원';
        window.dispatchEvent(new CustomEvent('lp:unit-change'));
      });
      statusBox.appendChild(unitBtn);
    }

    if (statusBox && !document.getElementById('openQrBtn')) {
      const qrBtn = document.createElement('button');
      qrBtn.type = 'button';
      qrBtn.id = 'openQrBtn';
      qrBtn.className = 'guide-open-btn';
      qrBtn.textContent = '모바일 QR';
      statusBox.appendChild(qrBtn);
    }

    // 3. Onboarding Guide Modal
    if (!document.getElementById('lpGuideModal')) {
      const modal = document.createElement('div');
      modal.id = 'lpGuideModal';
      modal.className = 'modal-backdrop';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'lpGuideTitle');
      modal.innerHTML = `
        <div class="modal-box">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span class="badge badge-accent">1분 사용 안내</span>
            <button type="button" id="lpGuideCloseTop" class="btn btn-sm" aria-label="닫기">닫기 ✕</button>
          </div>
          <h2 id="lpGuideTitle" style="margin-top:10px;">Local Pivot 빈집 재생 의사결정 도구</h2>
          <p style="margin:0 0 10px;font-size:13.8px;color:#5c634d;">
            여러 부서에 흩어진 인구·주택·관광·예산 자료를 한곳에 모아 <strong>① 현황 파악 → ② 타 지역 비교 → ③ 예산 시뮬레이션 → ④ 결재 보고서</strong>까지 빠르게 검토합니다.
          </p>
          <div class="modal-step-grid">
            <div class="modal-step-card"><strong>1. 현황 진단 · 지역 비교</strong>92개 지도(2026.10 신규 3곳 포함)에서 우리 시·군을 선택하고 타 지자체와 핵심 지표를 비교합니다.</div>
            <div class="modal-step-card"><strong>2. 거점 · 공공 사례</strong>단양·고흥·의성 12개월 기저 수요와 전국 8건 공공 사례의 실제 예산을 참고합니다.</div>
            <div class="modal-step-card"><strong>3. 대안 시뮬레이션</strong>예산·가동률 또는 자체 CSV로 3대 대안의 5년 재정부담과 효과 범위를 비교합니다.</div>
            <div class="modal-step-card"><strong>4. 결재용 보고서 출력</strong>사전 점검 후 결재란 포함 A4 보고서 인쇄 또는 한글(HWP) 요약표를 복사합니다.</div>
          </div>
          <div class="info-box" style="font-size:12.6px;">
            <strong>출처 표기:</strong>
            ${certBadge('official')} 공식통계 &nbsp; ${certBadge('actual')} 자체 CSV &nbsp; ${certBadge('sample')} 예시 데이터 &nbsp; ${certBadge('assumed')} 가정값 &nbsp; ${certBadge('calc')} 산식 계산 &nbsp; ${certBadge('unknown')} 현장 확인
          </div>
          <div class="modal-footer">
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;color:#5c634d;">
              <input type="checkbox" id="lpGuideDontShow" /> 다음 접속 시 자동 열지 않기
            </label>
            <button type="button" id="lpGuideStartBtn" class="btn btn-primary">시작하기</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      const close = () => {
        if (document.getElementById('lpGuideDontShow')?.checked) {
          try { localStorage.setItem(GUIDE_KEY, '1'); } catch {}
        }
        modal.classList.remove('open');
      };
      document.getElementById('lpGuideCloseTop').addEventListener('click', close);
      document.getElementById('lpGuideStartBtn').addEventListener('click', close);
      modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal.classList.contains('open')) close(); });
      const navBtn = document.getElementById('openGuideBtn');
      if (navBtn) navBtn.addEventListener('click', () => modal.classList.add('open'));
      if (autoOpenGuide) {
        let dismissed = false;
        try { dismissed = localStorage.getItem(GUIDE_KEY) === '1'; } catch {}
        if (!dismissed) modal.classList.add('open');
      }
    }

    // 4. QR Access Modal (Local vendor qrcode.min.js)
    if (!document.getElementById('lpQrModal')) {
      const qrModal = document.createElement('div');
      qrModal.id = 'lpQrModal';
      qrModal.className = 'modal-backdrop';
      qrModal.setAttribute('role', 'dialog');
      qrModal.setAttribute('aria-modal', 'true');
      qrModal.setAttribute('aria-labelledby', 'lpQrTitle');
      qrModal.innerHTML = `
        <div class="modal-box" style="width:min(94%, 430px);text-align:center;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span class="badge badge-accent">스마트폰 즉시 연동</span>
            <button type="button" id="lpQrCloseBtn" class="btn btn-sm" aria-label="닫기">닫기 ✕</button>
          </div>
          <h2 id="lpQrTitle" style="margin-top:12px;">모바일 QR 접속</h2>
          <p style="margin:0 0 12px;font-size:13px;color:#5c634d;">카메라로 QR을 스캔하면 현재 보고 있는 지역·화면 그대로 모바일 화면이 열립니다.</p>
          <div id="lpQrCanvasWrap" class="qr-box"></div>
          <div id="lpQrUrlText" class="qr-url"></div>
          <div style="margin-top:12px;"><button type="button" id="lpQrCopyBtn" class="btn btn-primary btn-sm">접속 링크 복사</button></div>
          <p id="lpQrCopyMsg" style="margin:8px 0 0;font-size:12.2px;color:#556b2f;font-weight:700;min-height:18px;"></p>
        </div>
      `;
      document.body.appendChild(qrModal);
      const getShareUrl = () => {
        const st = getState();
        const pageFile = (window.location.pathname.split('/').pop() || 'index.html');
        const isLocal = window.location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(window.location.hostname);
        const base = isLocal ? `https://shin-cloud09.github.io/Local_Pivot/${pageFile}` : `${window.location.origin}${window.location.pathname}`;
        const qs = new URLSearchParams();
        if (st.regionCode) qs.set('region', st.regionCode);
        if (st.scenarioKey) qs.set('scenario', st.scenarioKey);
        return `${base}?${qs.toString()}`;
      };
      const openQr = () => {
        const url = getShareUrl();
        const wrap = document.getElementById('lpQrCanvasWrap');
        const urlEl = document.getElementById('lpQrUrlText');
        const msgEl = document.getElementById('lpQrCopyMsg');
        if (urlEl) urlEl.textContent = url;
        if (msgEl) msgEl.textContent = '';
        if (wrap) {
          if (typeof window.qrcode === 'function') {
            try {
              const qr = window.qrcode(0, 'M');
              qr.addData(url);
              qr.make();
              wrap.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 4, scalable: true });
            } catch { wrap.innerHTML = '<div style="padding:18px;font-size:12.5px;color:#5c634d;">아래 링크 복사를 이용하세요.</div>'; }
          } else {
            wrap.innerHTML = '<div style="padding:18px;font-size:12.5px;color:#5c634d;">아래 주소를 모바일 브라우저에 입력하세요.</div>';
          }
        }
        qrModal.classList.add('open');
      };
      const closeQr = () => qrModal.classList.remove('open');
      const openBtn = document.getElementById('openQrBtn');
      if (openBtn) openBtn.addEventListener('click', openQr);
      document.getElementById('lpQrCloseBtn').addEventListener('click', closeQr);
      qrModal.addEventListener('click', (e) => { if (e.target === qrModal) closeQr(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && qrModal.classList.contains('open')) closeQr(); });
      document.getElementById('lpQrCopyBtn').addEventListener('click', async () => {
        const msgEl = document.getElementById('lpQrCopyMsg');
        try {
          await navigator.clipboard.writeText(getShareUrl());
          if (msgEl) msgEl.textContent = '접속 링크를 클립보드에 복사했습니다.';
        } catch {
          if (msgEl) msgEl.textContent = '위 주소를 직접 복사하세요.';
        }
      });
    }
  }

  function debounce(fn, wait = 120) {
    let t = null;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
  }

  const _LP_BUILD_SIG = 'TG9jYWwgUGl2b3QgfCBBdXRob3I6IOyLoOuPme2YhCAoU2hpbiBEb25naHllb24sIEBTaGluLWNsb3VkMDkpIHwgQ29weXJpZ2h0IChjKSAyMDI2IFNoaW4gRG9uZ2h5ZW9uLiBBbGwgcmlnaHRzIHJlc2VydmVkLg==';
  const _LP_PROVENANCE = Object.freeze({
    id: 'ef168c4bf79e7bc0',
    author: 'Shin Donghyeon (@Shin-cloud09)',
    year: 2026,
    sig: _LP_BUILD_SIG
  });
  let _lpBannerLogged = false;
  function _emitProvenanceBanner() {
    if (_lpBannerLogged) return;
    _lpBannerLogged = true;
    try {
      if (typeof console !== 'undefined' && typeof console.info === 'function') {
        console.info(
          '%c Local Pivot %c Copyright (c) 2026 Shin Donghyeon (@Shin-cloud09) · sig:ef168c4bf79e7bc0 ',
          'background:#556b2f;color:#fff;font-weight:700;padding:2px 6px;border-radius:3px 0 0 3px;',
          'background:#252c1b;color:#d9f0a8;padding:2px 6px;border-radius:0 3px 3px 0;'
        );
      }
    } catch {}
  }

  function periodLabel(monthKey) {
    if (monthKey === 'avg') return '2026년 5~6월 평균';
    return `${monthKey.slice(0, 4)}년 ${Number(monthKey.slice(4))}월`;
  }

  const PEER_MODE_META = {
    nearby: { label: '인근 지역 (같은 도)', desc: '같은 시·도 내 여건이 비슷한 인접 지자체' },
    overall: { label: '종합 유사 (전국)', desc: '자연환경·산업 특성 + 인구·빈집 + 관광·체류 구조 종합 유사' },
    env_tour: { label: '환경·관광 유사', desc: '바다·산간·농촌 등 자연환경과 관광·체류 패턴이 유사한 지자체' },
    demo_vacant: { label: '인구·빈집 유사', desc: '소멸위험지수·미거주율·인구규모가 유사한 지자체' }
  };

  function getPeerFeatureVec(r, monthKey) {
    const lp = r?.living_pop?.[monthKey] || r?.living_pop?.avg || {};
    const popRaw = Number(r?.resident_pop_202611 ?? lp?.resident_pop);
    return {
      ext: Number.isFinite(Number(r?.extinction_index)) ? Number(r.extinction_index) : null,
      unocc: Number.isFinite(Number(r?.unoccupied_rate)) ? Number(r.unoccupied_rate) : null,
      logPop: Number.isFinite(popRaw) && popRaw > 0 ? Math.log10(popRaw) : null,
      stay: Number.isFinite(Number(lp?.stay_ratio)) ? Number(lp.stay_ratio) : null,
      hours: Number.isFinite(Number(lp?.avg_stay_hours)) ? Number(lp.avg_stay_hours) : null,
      spend: Number.isFinite(Number(lp?.spend_per_person)) ? Number(lp.spend_per_person) : null
    };
  }

  function buildPeerStats(regions, monthKey) {
    const keys = ['ext', 'unocc', 'logPop', 'stay', 'hours', 'spend'];
    const vals = Object.fromEntries(keys.map(k => [k, []]));
    Object.values(regions || {}).forEach(r => {
      const v = getPeerFeatureVec(r, monthKey);
      keys.forEach(k => { if (Number.isFinite(v[k])) vals[k].push(v[k]); });
    });
    const stats = {};
    keys.forEach(k => {
      const arr = vals[k];
      const mean = arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 0;
      const variance = arr.length ? arr.reduce((s, x) => s + (x - mean) ** 2, 0) / arr.length : 1;
      stats[k] = { mean, std: Math.sqrt(variance) || 1 };
    });
    return stats;
  }

  function computePeerSimilarity(baseCode, targetCode, regions, profiles, mode = 'overall', monthKey = 'avg', cachedStats = null) {
    const a = regions?.[baseCode], b = regions?.[targetCode];
    if (!a || !b) return { score: 0, reasons: [], sharedTags: [], sameEnv: false };
    const stats = cachedStats || buildPeerStats(regions, monthKey);
    const vA = getPeerFeatureVec(a, monthKey);
    const vB = getPeerFeatureVec(b, monthKey);

    const axisSim = (axisKeys) => {
      let sumSq = 0, cnt = 0;
      axisKeys.forEach(k => {
        if (Number.isFinite(vA[k]) && Number.isFinite(vB[k])) {
          const dz = (vA[k] - vB[k]) / stats[k].std;
          sumSq += dz * dz;
          cnt++;
        }
      });
      if (!cnt) return null;
      const dist = Math.sqrt(sumSq / cnt);
      return Math.exp(-0.45 * dist) * 100;
    };

    const demoSim = axisSim(['ext', 'unocc', 'logPop']);
    const tourSim = axisSim(['stay', 'hours', 'spend']);

    const pA = profiles?.[baseCode] || null;
    const pB = profiles?.[targetCode] || null;
    const sameEnv = Boolean(pA && pB && pA.env_type === pB.env_type);
    const tagsA = Array.isArray(pA?.industry_tags) ? pA.industry_tags : [];
    const tagsB = Array.isArray(pB?.industry_tags) ? pB.industry_tags : [];
    const sharedTags = tagsA.filter(t => tagsB.includes(t));
    const unionCount = new Set([...tagsA, ...tagsB]).size;
    const tagSim = (pA && pB) ? ((sameEnv ? 70 : 0) + (unionCount > 0 ? (sharedTags.length / unionCount) * 30 : 0)) : null;

    const weights = {
      nearby: { tag: 0.15, demo: 0.55, tour: 0.30 },
      overall: { tag: 0.35, demo: 0.35, tour: 0.30 },
      env_tour: { tag: 0.50, demo: 0.10, tour: 0.40 },
      demo_vacant: { tag: 0.00, demo: 0.85, tour: 0.15 }
    }[mode] || { tag: 0.35, demo: 0.35, tour: 0.30 };

    let totalW = 0, weightedSum = 0;
    if (tagSim !== null && weights.tag > 0) { weightedSum += tagSim * weights.tag; totalW += weights.tag; }
    if (demoSim !== null && weights.demo > 0) { weightedSum += demoSim * weights.demo; totalW += weights.demo; }
    if (tourSim !== null && weights.tour > 0) { weightedSum += tourSim * weights.tour; totalW += weights.tour; }
    const score = totalW > 0 ? Math.round(Math.max(1, Math.min(99, weightedSum / totalW))) : 50;

    const reasons = [];
    if (a.sido_name === b.sido_name && mode === 'nearby') reasons.push('같은 도 인접');
    if (sameEnv && pA?.env_type) reasons.push(pA.env_type);
    if (sharedTags.length) reasons.push(sharedTags[0]);
    if (demoSim !== null && demoSim >= 78) reasons.push('인구·빈집 유사');
    if (tourSim !== null && tourSim >= 78) reasons.push('체류·소비 유사');
    if (!reasons.length && pB?.env_type) reasons.push(pB.env_type);

    return { score, demoSim, tourSim, tagSim, sameEnv, sharedTags, reasons: reasons.slice(0, 3) };
  }

  function findSimilarPeers(baseCode, regions, profiles, mode = 'overall', monthKey = 'avg', topN = 2) {
    const base = regions?.[baseCode];
    if (!base) return [];
    const stats = buildPeerStats(regions, monthKey);
    const candidates = Object.values(regions)
      .filter(r => r.adm_cd !== baseCode)
      .map(r => {
        const sim = computePeerSimilarity(baseCode, r.adm_cd, regions, profiles, mode, monthKey, stats);
        return { region: r, code: r.adm_cd, ...sim, sameSido: r.sido_name === base.sido_name };
      });

    if (mode === 'nearby') {
      const sameSido = candidates.filter(c => c.sameSido).sort((x, y) => y.score - x.score);
      const others = candidates.filter(c => !c.sameSido).sort((x, y) => y.score - x.score);
      return sameSido.concat(others).slice(0, topN);
    }
    if (mode === 'env_tour') {
      const sameEnv = candidates.filter(c => c.sameEnv).sort((x, y) => y.score - x.score);
      const others = candidates.filter(c => !c.sameEnv).sort((x, y) => y.score - x.score);
      return sameEnv.concat(others).slice(0, topN);
    }
    return candidates.sort((x, y) => y.score - x.score).slice(0, topN);
  }

  return {
    DEFAULT_SCENARIOS, DEFAULT_STATE, PEER_MODE_META,
    __provenance: _LP_PROVENANCE,
    escapeHtml, fmt, fmtDec, fmtMan, fmtKoreanMoney, fmtMoney, fmtWonAsMan, certBadge,
    getState, setState, getCustomData, setCustomData, getCustomForRegion, matchRegionFromName,
    fetchCachedJSON, diagnoseRegion, estimateRows, evaluateFeasibilityStatus,
    computePeerSimilarity, findSimilarPeers,
    renderNavStatus, openRegionPicker,
    initChrome: (autoOpenGuide) => { _emitProvenanceBanner(); return initChrome(autoOpenGuide); },
    debounce, periodLabel
  };
})();

/* ================= Chart.js 4 (Local Vendor) + SVG Fallback ================= */
window.LocalPivotCharts = (() => {
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fmt = n => Math.round(Number(n) || 0).toLocaleString('ko-KR');
  const fmtValUnit = (n, unit) => {
    if (unit === '만 원' && window.LocalPivot) return window.LocalPivot.fmtMoney(n);
    return `${fmt(n)}${unit}`;
  };

  const instances = new Map();
  function destroyPrev(container) {
    const prev = instances.get(container);
    if (prev) { try { prev.destroy(); } catch {} instances.delete(container); }
  }
  function makeCanvas(container, heightPx) {
    destroyPrev(container);
    container.innerHTML = `<div style="position:relative;width:100%;height:${heightPx}px;"><canvas></canvas></div>`;
    return container.querySelector('canvas');
  }
  function canUseChartJs(container) {
    return typeof window.Chart === 'function' && container && container.isConnected;
  }
  function resizeAll() {
    instances.forEach(ch => { try { ch.resize(); } catch {} });
  }

  function renderLineChartSvg(container, { labels, values, title, unit = '', color = '#556b2f', decimals = 0 }) {
    const W = 560, H = 270, pad = { top: 34, right: 20, bottom: 42, left: 72 };
    const iw = W - pad.left - pad.right, ih = H - pad.top - pad.bottom;
    const nums = values.map(v => Number(v) || 0);
    let minV = Math.min(...nums), maxV = Math.max(...nums);
    if (maxV === minV) { maxV += 1; minV = Math.max(0, minV - 1); }
    const range = maxV - minV;
    minV = Math.max(0, minV - range * 0.12); maxV = maxV + range * 0.12;
    const xAt = i => pad.left + (labels.length > 1 ? (i / (labels.length - 1)) * iw : iw / 2);
    const yAt = v => pad.top + ih - ((v - minV) / (maxV - minV)) * ih;
    const pts = nums.map((v, i) => [xAt(i), yAt(v)]);
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const areaD = `${lineD} L${pts[pts.length - 1][0].toFixed(1)},${(pad.top + ih).toFixed(1)} L${pts[0][0].toFixed(1)},${(pad.top + ih).toFixed(1)} Z`;
    const gridLines = [0, 0.25, 0.5, 0.75, 1].map(t => {
      const y = pad.top + ih * (1 - t), val = minV + (maxV - minV) * t;
      const lbl = decimals > 0 ? val.toFixed(decimals) : fmt(val);
      return `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="#e6e2d5" stroke-width="1" />
        <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" font-size="10.5" text-anchor="end" fill="#5c634d">${lbl}</text>`;
    }).join('');
    const xTicks = labels.map((lb, i) => (labels.length > 8 && i % 2 === 1 && i !== labels.length - 1) ? ''
      : `<text x="${xAt(i).toFixed(1)}" y="${H - 14}" font-size="10.5" text-anchor="middle" fill="#5c634d">${esc(lb.length === 7 ? lb.slice(2) : lb)}</text>`).join('');
    const dots = pts.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4" fill="#fff" stroke="${color}" stroke-width="2.2"><title>${esc(labels[i])}: ${decimals > 0 ? Number(nums[i]).toFixed(decimals) + unit : fmtValUnit(nums[i], unit)}</title></circle>`).join('');
    const svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="${esc(title)}">
      <text x="${pad.left}" y="19" font-size="12.5" font-weight="700" fill="#252c1b">${esc(title)}</text>
      ${gridLines}<path d="${areaD}" fill="${color}" fill-opacity="0.11" /><path d="${lineD}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" />${dots}${xTicks}</svg>`;
    container.innerHTML = svg;
    return svg;
  }

  function renderLineChart(container, opts) {
    if (!container) return '';
    const { labels, values, title, unit = '', color = '#556b2f', decimals = 0 } = opts;
    if (!canUseChartJs(container)) return renderLineChartSvg(container, opts);
    const canvas = makeCanvas(container, 285);
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 250);
    grad.addColorStop(0, `${color}33`); grad.addColorStop(1, `${color}04`);
    const chart = new window.Chart(ctx, {
      type: 'line',
      data: {
        labels: labels.map(lb => (lb.length === 7 ? lb.slice(2) : lb)),
        datasets: [{
          label: title, data: values.map(v => Number(v) || 0),
          borderColor: color, backgroundColor: grad, borderWidth: 2.6, tension: 0.3, fill: true,
          pointRadius: 4, pointHoverRadius: 6, pointBackgroundColor: '#fff', pointBorderColor: color, pointBorderWidth: 2.2
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          title: { display: true, text: title, align: 'start', color: '#252c1b', font: { size: 13.5, weight: 'bold' }, padding: { bottom: 10 } },
          tooltip: {
            backgroundColor: '#2b331f', padding: 10, cornerRadius: 8,
            callbacks: {
              title: items => labels[items[0].dataIndex] || items[0].label,
              label: item => ` ${decimals > 0 ? Number(item.raw).toFixed(decimals) + unit : fmtValUnit(item.raw, unit)}`
            }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#5c634d', font: { size: 11 } } },
          y: {
            grid: { color: '#eae6d9' },
            ticks: {
              color: '#5c634d', font: { size: 11 },
              callback: v => decimals > 0 ? Number(v).toFixed(decimals) : fmtValUnit(v, unit === '만 원' ? '만 원' : '')
            }
          }
        }
      }
    });
    instances.set(container, chart);
    return '';
  }

  function renderHorizontalBarChartSvg(container, { labels, values, title, unit = '만 원', colors }) {
    const W = 560, H = 270, pad = { top: 34, right: 120, bottom: 20, left: 82 };
    const iw = W - pad.left - pad.right, ih = H - pad.top - pad.bottom;
    const maxV = Math.max(1, ...values.map(v => Number(v) || 0));
    const rowH = ih / Math.max(1, labels.length), barH = Math.min(24, rowH * 0.62);
    const palette = colors || ['#556b2f', '#6b7f3e', '#8b7355', '#9aa678', '#b59c7b', '#c6cbb4'];
    const bars = labels.map((lb, i) => {
      const v = Number(values[i]) || 0, w = (v / maxV) * iw, y = pad.top + i * rowH + (rowH - barH) / 2;
      return `<text x="${pad.left - 8}" y="${(y + barH / 2 + 4).toFixed(1)}" font-size="11.5" font-weight="700" text-anchor="end" fill="#252c1b">${esc(lb)}</text>
        <rect x="${pad.left}" y="${y.toFixed(1)}" width="${Math.max(2, w).toFixed(1)}" height="${barH.toFixed(1)}" rx="5" fill="${palette[i % palette.length]}" />
        <text x="${(pad.left + w + 7).toFixed(1)}" y="${(y + barH / 2 + 4).toFixed(1)}" font-size="10.8" font-weight="700" fill="#5c634d">${esc(fmtValUnit(v, unit))}</text>`;
    }).join('');
    const svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="${esc(title)}">
      <text x="${pad.left}" y="19" font-size="12.5" font-weight="700" fill="#252c1b">${esc(title)}</text>
      <line x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${H - pad.bottom}" stroke="#d5d0be" stroke-width="1.2" />${bars}</svg>`;
    container.innerHTML = svg;
    return svg;
  }

  function renderHorizontalBarChart(container, opts) {
    if (!container) return '';
    const { labels, values, title, unit = '만 원', colors } = opts;
    if (!canUseChartJs(container)) return renderHorizontalBarChartSvg(container, opts);
    const canvas = makeCanvas(container, 285);
    const palette = colors || ['#556b2f', '#6b7f3e', '#8b7355', '#9aa678', '#b59c7b', '#c6cbb4'];
    const chart = new window.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [{ label: title, data: values.map(v => Number(v) || 0), backgroundColor: labels.map((_, i) => palette[i % palette.length]), borderRadius: 6, barThickness: 22 }]
      },
      options: {
        indexAxis: 'y', responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          title: { display: true, text: title, align: 'start', color: '#252c1b', font: { size: 13.5, weight: 'bold' }, padding: { bottom: 10 } },
          tooltip: { backgroundColor: '#2b331f', padding: 10, cornerRadius: 8, callbacks: { label: item => ` ${fmtValUnit(item.raw, unit)}` } }
        },
        scales: {
          x: { grid: { color: '#eae6d9' }, ticks: { color: '#5c634d', font: { size: 10.5 }, callback: v => fmtValUnit(v, unit) } },
          y: { grid: { display: false }, ticks: { color: '#252c1b', font: { size: 12, weight: 'bold' } } }
        }
      }
    });
    instances.set(container, chart);
    return '';
  }

  function renderSensitivityBarChartSvg(container, rows) {
    const W = 540, H = 250, pad = { top: 42, right: 24, bottom: 38, left: 24 };
    const ih = H - pad.top - pad.bottom;
    const maxV = Math.max(1, ...rows.map(r => r.visits));
    const maxS = Math.max(1, ...rows.map(r => r.spendMan));
    const colW = (W - pad.left - pad.right) / rows.length, barW = 42;
    const groups = rows.map((r, i) => {
      const cx = pad.left + colW * i + colW / 2;
      const hV = Math.max(4, Math.round((r.visits / maxV) * (ih - 26)));
      const hS = Math.max(4, Math.round((r.spendMan / maxS) * (ih - 26)));
      const base = pad.top + ih, isMid = i === 1;
      return `${isMid ? `<rect x="${(cx - colW * 0.44).toFixed(1)}" y="${pad.top - 6}" width="${(colW * 0.88).toFixed(1)}" height="${ih + 36}" rx="10" fill="#eef2e5" />` : ''}
        <rect x="${(cx - barW - 4).toFixed(1)}" y="${base - hV}" width="${barW}" height="${hV}" rx="5" fill="#556b2f" />
        <text x="${(cx - barW / 2 - 4).toFixed(1)}" y="${base - hV - 6}" font-size="10.2" font-weight="800" text-anchor="middle" fill="#252c1b">${fmt(r.visits)}회</text>
        <rect x="${(cx + 4).toFixed(1)}" y="${base - hS}" width="${barW}" height="${hS}" rx="5" fill="#8b7355" />
        <text x="${(cx + barW / 2 + 4).toFixed(1)}" y="${base - hS - 6}" font-size="10.2" font-weight="800" text-anchor="middle" fill="#5c462c">${esc(fmtValUnit(r.spendMan, '만 원'))}</text>
        <text x="${cx.toFixed(1)}" y="${base + 20}" font-size="11.5" font-weight="${isMid ? '800' : '600'}" text-anchor="middle" fill="#252c1b">${esc(r.label)} (${r.occ}%)</text>`;
    }).join('');
    const svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="가동률별 방문 및 소비 추정 비교">
      <rect x="24" y="8" width="12" height="12" rx="3" fill="#556b2f" /><text x="41" y="18" font-size="11.5" font-weight="700" fill="#252c1b">연간 예상 방문(회)</text>
      <rect x="175" y="8" width="12" height="12" rx="3" fill="#8b7355" /><text x="192" y="18" font-size="11.5" font-weight="700" fill="#252c1b">방문 관련 소비 추정</text>
      <line x1="${pad.left}" y1="${pad.top + ih}" x2="${W - pad.right}" y2="${pad.top + ih}" stroke="#cfc9b6" stroke-width="1.2" />${groups}</svg>`;
    if (container) container.innerHTML = svg;
    return svg;
  }

  function renderSensitivityBarChart(container, rows) {
    if (!container) return '';
    const svgForPrint = renderSensitivityBarChartSvg(null, rows);
    if (!canUseChartJs(container)) { container.innerHTML = svgForPrint; return svgForPrint; }
    const canvas = makeCanvas(container, 250);
    const chart = new window.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: rows.map(r => `${r.label} (${r.occ}%)`),
        datasets: [
          { label: '연간 예상 방문(회)', data: rows.map(r => r.visits), backgroundColor: '#556b2f', borderRadius: 6, yAxisID: 'yVisits' },
          { label: '방문 관련 소비 추정', data: rows.map(r => r.spendMan), backgroundColor: '#8b7355', borderRadius: 6, yAxisID: 'ySpend' }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', labels: { color: '#252c1b', font: { size: 12, weight: 'bold' }, boxWidth: 12 } },
          tooltip: {
            backgroundColor: '#2b331f', padding: 10, cornerRadius: 8,
            callbacks: { label: item => item.datasetIndex === 0 ? ` 연간 방문: ${fmt(item.raw)}회` : ` 소비 추정: ${fmtValUnit(item.raw, '만 원')}` }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#252c1b', font: { size: 12, weight: 'bold' } } },
          yVisits: { type: 'linear', position: 'left', beginAtZero: true, grid: { color: '#eae6d9' }, ticks: { color: '#556b2f', font: { size: 11 }, callback: v => `${fmt(v)}회` } },
          ySpend: { type: 'linear', position: 'right', beginAtZero: true, grid: { drawOnChartArea: false }, ticks: { color: '#8b7355', font: { size: 11 }, callback: v => fmtValUnit(v, '만 원') } }
        }
      }
    });
    instances.set(container, chart);
    return svgForPrint;
  }

  return { renderLineChart, renderHorizontalBarChart, renderSensitivityBarChart, resizeAll };
})();

/* ================= CSV Local Uploader (UTF-8 / EUC-KR) ================= */
window.LocalPivotUploader = (() => {
  const REQUIRED_HEADERS = ['지역명', '확정_후보주택_동수', '호당_실제전환비_만원', '투입예산_만원', '실측_가동률_퍼센트'];

  function splitCsvLine(line) {
    const out = []; let cur = ''; let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  }

  function parseNumCell(raw) {
    const cleaned = String(raw ?? '').replace(/,/g, '').trim();
    return cleaned === '' ? NaN : Number(cleaned);
  }

  function downloadTemplate() {
    const headers = REQUIRED_HEADERS.concat(['대안A_초기비_만원', '대안B_초기비_만원', '대안C_초기비_만원']);
    const csv = '\uFEFF' + [
      headers.join(','),
      '충청북도 단양군,15,6500,100000,60,8000,9000,6000',
      '전라남도 고흥군,12,7000,80000,55,7500,8500,6500'
    ].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'local_pivot_template.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function parseCSV(text, regions = null, isSample = false) {
    const cleaned = text.replace(/^\uFEFF/, '').trim();
    const lines = cleaned.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (lines.length < 2) return { ok: false, errors: ['헤더(1행)와 최소 1개 이상의 데이터 행이 필요합니다.'] };

    const headers = splitCsvLine(lines[0]);
    const hasLegacyBudget = headers.includes('투입예산_억원') && !headers.includes('투입예산_만원');
    const requiredNow = REQUIRED_HEADERS.map(h => (h === '투입예산_만원' && hasLegacyBudget) ? '투입예산_억원' : h);
    const missing = requiredNow.filter(h => !headers.includes(h));
    if (missing.length > 0) return { ok: false, errors: [`필수 열이 누락되었습니다: ${missing.join(', ')}`] };

    const errors = [], parsedRows = [];
    const uploadedAt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }).format(new Date());

    for (let rIdx = 1; rIdx < lines.length; rIdx++) {
      const row = splitCsvLine(lines[rIdx]);
      const map = {};
      headers.forEach((h, idx) => { map[h] = row[idx] ?? ''; });
      const lineLabel = `${rIdx + 1}행`;

      const regionName = String(map['지역명'] ?? '').trim();
      let regionCode = null;
      if (!regionName) {
        errors.push(`${lineLabel}: 지역명이 비어 있습니다.`);
      } else if (regions && window.LocalPivot) {
        const res = window.LocalPivot.matchRegionFromName(regionName, regions);
        if (res.ambiguous) {
          errors.push(`${lineLabel}: '${regionName}'은 중복 지자체명입니다. 시·도를 포함해 입력하세요 (${res.candidates.join(', ')}).`);
        } else if (res.match) {
          regionCode = res.match.adm_cd;
        }
      }

      const candidateUnits = parseNumCell(map['확정_후보주택_동수']);
      if (!Number.isFinite(candidateUnits) || candidateUnits < 0 || !Number.isInteger(candidateUnits)) {
        errors.push(`${lineLabel}: 확정_후보주택_동수는 0 이상의 정수여야 합니다.`);
      }
      const unitCostMan = parseNumCell(map['호당_실제전환비_만원']);
      if (!Number.isFinite(unitCostMan) || unitCostMan <= 0) {
        errors.push(`${lineLabel}: 호당_실제전환비_만원은 0보다 큰 숫자여야 합니다.`);
      }
      const budgetMan = hasLegacyBudget
        ? (Number.isFinite(parseNumCell(map['투입예산_억원'])) ? Math.round(parseNumCell(map['투입예산_억원']) * 10000) : NaN)
        : parseNumCell(map['투입예산_만원']);
      if (!Number.isFinite(budgetMan) || budgetMan < 0) {
        errors.push(`${lineLabel}: 투입예산_만원은 0 이상의 숫자여야 합니다.`);
      }
      const occRate = parseNumCell(map['실측_가동률_퍼센트']);
      if (!Number.isFinite(occRate) || occRate < 0 || occRate > 100) {
        errors.push(`${lineLabel}: 실측_가동률_퍼센트는 0~100 사이의 숫자여야 합니다.`);
      }

      const rawA = String(map['대안A_초기비_만원'] ?? '').trim();
      const rawB = String(map['대안B_초기비_만원'] ?? '').trim();
      const rawC = String(map['대안C_초기비_만원'] ?? '').trim();
      const anyAlt = [rawA, rawB, rawC].some(v => v !== '');
      const altA = parseNumCell(rawA), altB = parseNumCell(rawB), altC = parseNumCell(rawC);
      const hasPerAlt = Number.isFinite(altA) && altA > 0 && Number.isFinite(altB) && altB > 0 && Number.isFinite(altC) && altC > 0;
      if (anyAlt && !hasPerAlt) {
        errors.push(`${lineLabel}: 대안A/B/C_초기비_만원을 사용할 경우 3개 대안 모두 0보다 큰 숫자를 입력해야 합니다.`);
      }

      parsedRows.push({
        regionName, regionCode, candidateUnits, unitCostMan,
        budgetMan: Math.round(budgetMan), occRate,
        altCosts: hasPerAlt ? { A: altA, B: altB, C: altC } : null,
        isSample, uploadedAt
      });
    }

    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, rows: parsedRows, activeRow: { ...parsedRows[0], allRows: parsedRows, selectedIndex: 0 } };
  }

  function handleFile(file, regions, onSuccess, onError) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      onError(['CSV 파일(.csv)만 업로드할 수 있습니다.']); return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const buf = e.target.result;
      const utf8Text = new TextDecoder('utf-8').decode(buf);
      let result = parseCSV(utf8Text, regions, false);
      const needsFallback = !result.ok && (utf8Text.includes('\uFFFD') || result.errors.some(m => m.startsWith('필수 열이 누락되었습니다:')));
      if (needsFallback) {
        try {
          const eucText = new TextDecoder('euc-kr').decode(buf);
          const eucRes = parseCSV(eucText, regions, false);
          if (eucRes.ok || !eucRes.errors.some(m => m.startsWith('필수 열이 누락되었습니다:'))) result = eucRes;
        } catch {}
      }
      if (!result.ok) onError(result.errors);
      else { window.LocalPivot.setCustomData(result.activeRow); onSuccess(result.activeRow); }
    };
    reader.onerror = () => onError(['파일을 읽는 중 오류가 발생했습니다.']);
    reader.readAsArrayBuffer(file);
  }

  return { downloadTemplate, parseCSV, handleFile };
})();

