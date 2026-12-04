/**
 * Local Pivot Unified Page Controller (v6 Consolidated)
 * - 기존 5개 페이지 스크립트(map, pilot, simulator, report, audit)를 단일 파일로 통합
 * - body[data-page] 값에 따라 해당 페이지 컨트롤러만 초기화
 */
(() => {
  const LP = window.LocalPivot;
  const CH = window.LocalPivotCharts;
  const UP = window.LocalPivotUploader;
  const page = document.body.dataset.page || '';
  const el = id => document.getElementById(id);

  function fillRegionSelect(selectEl, regions, includeEmpty = false) {
    if (!selectEl) return;
    selectEl.innerHTML = '';
    if (includeEmpty) selectEl.append(new Option('선택 안 함', ''));
    const pilotCodes = ['43800', '46770', '47730', '46820', '48840', '46890', '46810', '47820', '47770', '51230'];
    const newCodes = ['26410', '41250', '48220'];
    const pilots = pilotCodes.map(c => regions[c]).filter(Boolean);
    const newlyAdded = newCodes.map(c => regions[c]).filter(Boolean);
    const others = Object.values(regions).filter(r => !pilotCodes.includes(r.adm_cd) && !newCodes.includes(r.adm_cd))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, 'ko'));
    for (const [label, items] of [
      ['시범 거점 10개 지역', pilots],
      ['2026.10 신규 지정 (3곳)', newlyAdded],
      [`그 외 인구감소지역 (${others.length}곳)`, others]
    ]) {
      if (!items.length) continue;
      const grp = document.createElement('optgroup');
      grp.label = label;
      items.forEach(r => grp.append(new Option(r.full_name, r.adm_cd)));
      selectEl.append(grp);
    }
  }

  /* ==================== 1. 현황 진단 + 타 지역 직접 비교 (index.html) ==================== */
  async function initIndexPage() {
    LP.initChrome(true);
    let regions = {}, nonTargetNames = {}, features = [];
    let currentMetric = 'unoccupied_rate';
    let state = LP.getState();

    const BASE_W = 540, BASE_H = 640;
    let vb = { x: 0, y: 0, w: BASE_W, h: BASE_H };
    let isDragging = false, didDrag = false;
    let dragStart = { x: 0, y: 0, vbx: 0, vby: 0 };

    const METRIC_META = {
      unoccupied_rate: {
        label: '미거주주택 비율 (%) [공식]', breaks: [22, 18, 15, 12],
        colors: ['#3b4d1d', '#556b2f', '#7a914b', '#a8ba7f', '#dce4c6'],
        labels: ['22% 초과', '18~22%', '15~18%', '12~15%', '12% 이하'],
        fmtVal: v => `${LP.fmtDec(v, 2)}%`
      },
      extinction_index: {
        label: '소멸위험지수 (낮을수록 고위험) [공식]', breaks: [0.2, 0.3, 0.4, 0.5],
        colors: ['#9e3229', '#c94a3d', '#e07a6c', '#f0b1a8', '#fae0dc'],
        labels: ['0.2 미만 (소멸고위험)', '0.2~0.3', '0.3~0.4', '0.4~0.5', '0.5 이상'],
        fmtVal: v => LP.fmtDec(v, 4)
      },
      stay_ratio: {
        label: '공식 체류인구 배수 (배) [공식]', breaks: [10, 7, 5, 3.5],
        colors: ['#2b4c6f', '#3f6c99', '#6793bd', '#9cb9d6', '#d6e3f0'],
        labels: ['10배 초과', '7~10배', '5~7배', '3.5~5배', '3.5배 이하'],
        fmtVal: v => `${LP.fmtDec(v, 2)}배`
      },
      spend_per_person: {
        label: '1인당 월간 카드소비액 [공식]', breaks: [150000, 130000, 115000, 100000],
        colors: ['#5e4931', '#8b7355', '#ad9678', '#cfbfa8', '#ece3d5'],
        labels: ['15만 원 초과', '13~15만 원', '11.5~13만 원', '10~11.5만 원', '10만 원 이하'],
        fmtVal: v => LP.fmtWonAsMan(v, 2)
      }
    };

    const getColor = (val, metric, isTarget = true) => {
      if (val === null || val === undefined || !Number.isFinite(val)) return isTarget ? '#d9d4c4' : '#ebe7da';
      const m = METRIC_META[metric];
      if (metric === 'extinction_index') {
        for (let i = 0; i < 4; i++) if (val < m.breaks[i]) return m.colors[i];
        return m.colors[4];
      }
      for (let i = 0; i < 4; i++) if (val > m.breaks[i]) return m.colors[i];
      return m.colors[4];
    };

    const getMetricValue = (props, monthKey, metric) => {
      if (!props.is_target_89) return null;
      if (metric === 'unoccupied_rate' || metric === 'extinction_index') return props[metric];
      const lp = props.living_pop && props.living_pop[monthKey];
      return lp ? lp[metric] : null;
    };

    function renderNationalKPIs() {
      const list = Object.values(regions);
      const totalHousing = list.reduce((s, r) => s + (r.total_housing || 0), 0);
      const totalUnocc = list.reduce((s, r) => s + (r.unoccupied_housing || 0), 0);
      const weightedRate = totalHousing > 0 ? (totalUnocc / totalHousing) * 100 : 0;
      const simpleAvgRate = list.reduce((s, r) => s + (r.unoccupied_rate || 0), 0) / list.length;
      const extList = list.filter(r => Number.isFinite(r.extinction_index));
      const avgExt = extList.length ? extList.reduce((s, r) => s + r.extinction_index, 0) / extList.length : null;
      const highRiskCount = extList.filter(r => r.extinction_index < 0.2).length;

      el('kpiTotalUnocc').textContent = `${LP.fmt(totalUnocc)}호`;
      if (el('kpiTotalHousingSub')) el('kpiTotalHousingSub').textContent = `통계청 주택총조사 기준 (전체 ${LP.fmt(totalHousing)}호)`;
      el('kpiAvgRate').textContent = `${LP.fmtDec(weightedRate, 2)}%`;
      el('kpiAvgRateSub').textContent = `전체 주택 가중평균 (단순평균 ${LP.fmtDec(simpleAvgRate, 2)}%)`;
      el('kpiAvgExt').textContent = LP.fmtDec(avgExt, 3);
      el('kpiHighRisk').textContent = `${LP.fmt(highRiskCount)}곳 / ${list.length}곳`;
    }

    function renderPeerComparison() {
      const tbody = el('peerCompareBody');
      const insight = el('peerInsightBox');
      if (!tbody) return;
      const baseCode = state.regionCode;
      const p1 = el('peerSelect1')?.value || '';
      const p2 = el('peerSelect2')?.value || '';
      const codes = [baseCode, p1, p2].filter((c, i, arr) => c && regions[c] && arr.indexOf(c) === i);

      tbody.innerHTML = codes.map((cd, idx) => {
        const r = regions[cd];
        const lp = r.living_pop[state.monthKey] || r.living_pop.avg;
        const diag = LP.diagnoseRegion(r, regions);
        const waveTag = r.designated_wave ? ' <span class="badge badge-earth">2026.10 신규</span>' : '';
        return `
          <tr class="${idx === 0 ? 'row-highlight' : ''}">
            <td><strong>${LP.escapeHtml(r.full_name)}</strong> ${idx === 0 ? '<span class="badge badge-accent">우리 시·군</span>' : ''}${waveTag}</td>
            <td class="num">${Number.isFinite(r.extinction_index) ? LP.fmtDec(r.extinction_index, 4) : '집계 예정'}</td>
            <td class="num">${LP.fmtDec(r.unoccupied_rate, 2)}% <small style="color:#5c634d;">(${LP.fmt(r.unoccupied_housing)}호)</small></td>
            <td class="num">${Number.isFinite(lp?.stay_ratio) ? LP.fmtDec(lp.stay_ratio, 2) + '배' : '집계 예정'}</td>
            <td class="num">${Number.isFinite(lp?.avg_stay_hours) ? LP.fmtDec(lp.avg_stay_hours, 2) + '시간' : '집계 예정'}</td>
            <td class="num">${Number.isFinite(lp?.spend_per_person) ? LP.fmtWonAsMan(lp.spend_per_person, 2) : '집계 예정'}</td>
            <td><span class="badge">${LP.escapeHtml(diag.typeLabel)}</span></td>
          </tr>
        `;
      }).join('');

      if (insight && codes.length >= 2) {
        const base = regions[codes[0]];
        const baseLp = base.living_pop[state.monthKey] || base.living_pop.avg;
        const peers = codes.slice(1).map(c => regions[c]);
        const avgPeerUnocc = peers.reduce((s, r) => s + r.unoccupied_rate, 0) / peers.length;
        const unoccDiff = base.unoccupied_rate - avgPeerUnocc;
        const peersWithStay = peers.filter(r => Number.isFinite((r.living_pop[state.monthKey] || r.living_pop.avg)?.stay_ratio));
        if (Number.isFinite(baseLp?.stay_ratio) && peersWithStay.length) {
          const avgPeerStay = peersWithStay.reduce((s, r) => s + (r.living_pop[state.monthKey] || r.living_pop.avg).stay_ratio, 0) / peersWithStay.length;
          const stayDiff = baseLp.stay_ratio - avgPeerStay;
          insight.innerHTML =
            `<strong>비교 해석:</strong> <strong>${LP.escapeHtml(base.sigungu_name)}</strong>은(는) 선택한 비교 지역 평균 대비 공식 체류배수가 ` +
            `<strong>${stayDiff >= 0 ? '+' : ''}${LP.fmtDec(stayDiff, 2)}배</strong>, 미거주율은 <strong>${unoccDiff >= 0 ? '+' : ''}${LP.fmtDec(unoccDiff, 2)}%p</strong> 수준입니다.`;
        } else {
          insight.innerHTML =
            `<strong>비교 해석:</strong> <strong>${LP.escapeHtml(base.sigungu_name)}</strong>의 미거주율은 비교 지역 평균 대비 ` +
            `<strong>${unoccDiff >= 0 ? '+' : ''}${LP.fmtDec(unoccDiff, 2)}%p</strong> 수준입니다. (2026.10 신규 지정 지역의 생활인구 세부 수치는 차기 공표 반영 예정)`;
        }
      } else if (insight) {
        insight.textContent = '비교할 지자체를 1~2곳 선택하면 우리 시·군과의 핵심 지표 차이를 한눈에 비교할 수 있습니다.';
      }
    }

    function updateLegend() {
      const m = METRIC_META[currentMetric];
      const leg = el('mapLegend');
      if (!leg) return;
      leg.innerHTML = `<div style="font-weight:800;margin-bottom:4px;color:#252c1b;">${m.label}</div>` +
        m.colors.map((c, i) => `<div class="legend-row"><span class="legend-swatch" style="background:${c}"></span><span>${m.labels[i]}</span></div>`).join('') +
        (currentMetric !== 'unoccupied_rate' ? `<div class="legend-row" style="margin-top:3px;color:#5c634d;"><span class="legend-swatch" style="background:#d9d4c4"></span><span>2026.10 신규 (집계 예정)</span></div>` : '') +
        `<div class="legend-row" style="margin-top:3px;color:#787f68;"><span class="legend-swatch" style="background:#ebe7da"></span><span>비인구감소지역 (138곳)</span></div>`;
    }

    function updateSvgColors() {
      const svg = el('koreaMapSvg');
      if (!svg) return;
      let selectedEl = null;
      svg.querySelectorAll('path[data-cd]').forEach(pEl => {
        const cd = pEl.getAttribute('data-cd');
        const isTarget = pEl.getAttribute('data-target') === '1';
        const isSelected = cd === state.regionCode;
        if (!isTarget) {
          pEl.setAttribute('fill', '#ebe7da'); pEl.setAttribute('stroke', '#d2cdbd'); pEl.setAttribute('stroke-width', '0.5');
          return;
        }
        const r = regions[cd];
        const val = r ? getMetricValue({ ...r, is_target_89: true }, state.monthKey, currentMetric) : null;
        pEl.setAttribute('fill', getColor(val, currentMetric, true));
        pEl.setAttribute('stroke', isSelected ? '#1a2012' : '#faf8f2');
        pEl.setAttribute('stroke-width', isSelected ? '2.2' : '0.7');
        if (isSelected) selectedEl = pEl;
      });
      if (selectedEl && selectedEl.parentNode) selectedEl.parentNode.appendChild(selectedEl);
      updateLegend();
    }

    function renderRegionDetail(code) {
      const r = regions[code] || regions['43800'];
      if (!r) return;
      state = LP.setState({ regionCode: r.adm_cd });
      LP.renderNavStatus(regions);

      const sel = el('regionSelect');
      if (sel && sel.value !== r.adm_cd) sel.value = r.adm_cd;
      document.querySelectorAll('.pilot-jump-btn').forEach(b => b.classList.toggle('active', b.dataset.code === r.adm_cd));

      const lp = r.living_pop[state.monthKey] || r.living_pop.avg;
      const diag = LP.diagnoseRegion(r, regions);
      const totalCount = Object.keys(regions).length;

      el('selRegionName').textContent = r.full_name + (r.designated_wave ? ' (2026.10 신규)' : '');
      el('selExtClass').textContent = r.extinction_class;
      el('selExtVal').textContent = Number.isFinite(r.extinction_index) ? LP.fmtDec(r.extinction_index, 4) : '집계 예정';
      el('selUnocc').textContent = `${LP.fmt(r.unoccupied_housing)}호 (${LP.fmtDec(r.unoccupied_rate, 2)}%)`;
      el('selTotalHousing').textContent = `전체 주택 ${LP.fmt(r.total_housing)}호 중 (${totalCount}개 중 ${diag.ranks.unoccRateRank}위)`;
      if (Number.isFinite(lp?.stay_pop)) {
        el('selStayPop').textContent = `${LP.fmt(lp.stay_pop)}명`;
        el('selStayRatio').textContent = `공식 체류배수 ${LP.fmtDec(lp.stay_ratio, 2)}배 · 등록인구 ${LP.fmt(lp.resident_pop)}명 (${LP.periodLabel(state.monthKey)})`;
      } else {
        el('selStayPop').textContent = '집계 예정 (신규)';
        el('selStayRatio').textContent = `등록인구 ${LP.fmt(lp?.resident_pop)}명 (${LP.periodLabel(state.monthKey)}) · 2026.10 신규지정`;
      }
      el('selSpend').textContent = Number.isFinite(lp?.spend_per_person) ? LP.fmtWonAsMan(lp.spend_per_person, 2) : '집계 예정';
      el('selStayHours').textContent = Number.isFinite(lp?.avg_stay_hours)
        ? `체류인구 1인당 월 카드사용액(통근·당일 포함) · 평균 체류 ${LP.fmtDec(lp.avg_stay_hours, 2)}시간`
        : '2026.10 신규지정 · 차기 생활인구 공표 반영 예정';

      const isPilot = ['43800', '46770', '47730', '46820', '48840', '46890', '46810', '47820', '47770', '51230'].includes(r.adm_cd);
      el('pilotBadgeNote').innerHTML =
        `<strong>유형 진단 [${LP.escapeHtml(diag.typeLabel)}]:</strong> ${LP.escapeHtml(diag.recommendedText)}<br>` +
        `<span style="color:#5c634d;font-size:12.4px;">${LP.escapeHtml(diag.reason)}${isPilot ? ' (2단계 시범 거점 포함)' : ''}</span>`;

      if (el('quickSimLink')) el('quickSimLink').href = `alternatives.html?region=${r.adm_cd}&scenario=${diag.recommendedKey}`;
      updateSvgColors();
      renderPeerComparison();
    }

    function applyViewBox() {
      const svg = el('koreaMapSvg');
      if (svg) svg.setAttribute('viewBox', `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
    }

    function buildNativeSvgMap(geojsonData) {
      features = geojsonData.features || [];
      const cosLat = Math.cos(36 * Math.PI / 180);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      const scan = c => {
        if (typeof c[0] === 'number') {
          const x = c[0] * cosLat, y = -c[1];
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        } else for (let i = 0; i < c.length; i++) scan(c[i]);
      };
      features.forEach(ft => scan(ft.geometry.coordinates));
      const pad = 20;
      const scale = Math.min((BASE_W - pad * 2) / (maxX - minX), (BASE_H - pad * 2) / (maxY - minY));
      const offsetX = (BASE_W - (maxX - minX) * scale) / 2;
      const offsetY = (BASE_H - (maxY - minY) * scale) / 2;
      const proj = (lng, lat) => [(lng * cosLat - minX) * scale + offsetX, (-lat - minY) * scale + offsetY];
      const ringToPath = ring => {
        let d = '';
        const step = ring.length > 600 ? 4 : (ring.length > 200 ? 2 : 1);
        for (let i = 0; i < ring.length; i += step) {
          const [x, y] = proj(ring[i][0], ring[i][1]);
          d += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1);
        }
        return d + 'Z';
      };
      const geomToPath = g => g.type === 'Polygon' ? g.coordinates.map(ringToPath).join('')
        : (g.type === 'MultiPolygon' ? g.coordinates.map(p => p.map(ringToPath).join('')).join('') : '');

      const svg = el('koreaMapSvg'), NS = 'http://www.w3.org/2000/svg';
      const g = document.createElementNS(NS, 'g');
      [...features].sort((a, b) => Number(!!a.properties.is_target_89) - Number(!!b.properties.is_target_89)).forEach(ft => {
        const p = ft.properties, d = geomToPath(ft.geometry);
        if (!d) return;
        const pathEl = document.createElementNS(NS, 'path');
        pathEl.setAttribute('d', d);
        pathEl.setAttribute('data-cd', p.adm_cd || '');
        pathEl.setAttribute('data-target', p.is_target_89 ? '1' : '0');
        if (p.is_target_89) {
          pathEl.style.cursor = 'pointer';
          pathEl.addEventListener('click', () => { if (!didDrag) renderRegionDetail(p.adm_cd); });
          pathEl.addEventListener('mousemove', (e) => {
            const tip = el('mapTooltip'), rect = el('mapStage').getBoundingClientRect();
            const r = regions[p.adm_cd];
            const val = r ? getMetricValue({ ...r, is_target_89: true }, state.monthKey, currentMetric) : null;
            const valText = Number.isFinite(val) ? METRIC_META[currentMetric].fmtVal(val) : '집계 예정 (2026.10 신규)';
            tip.innerHTML = `<strong>${LP.escapeHtml(p.full_name || r?.full_name || '')}</strong>${r?.designated_wave ? ' <span style="color:#f0c975;">[신규]</span>' : ''}<br>${METRIC_META[currentMetric].label}: ${valText}`;
            tip.style.display = 'block';
            const tipW = tip.offsetWidth || 220;
            tip.style.left = `${Math.max(8, Math.min(rect.width - tipW - 8, e.clientX - rect.left + 14))}px`;
            tip.style.top = `${Math.max(8, e.clientY - rect.top - 36)}px`;
          });
          pathEl.addEventListener('mouseleave', () => { el('mapTooltip').style.display = 'none'; });
        } else {
          pathEl.style.cursor = 'default';
          pathEl.addEventListener('mousemove', (e) => {
            const tip = el('mapTooltip'), rect = el('mapStage').getBoundingClientRect();
            const name = p.full_name || nonTargetNames[p.adm_cd] || `시군구 (${p.adm_cd})`;
            pathEl.setAttribute('fill', '#e0dac8');
            tip.innerHTML = `<strong>${LP.escapeHtml(name)}</strong><br><span style="color:#c5d1a5;">비인구감소지역 (선택 대상 외)</span>`;
            tip.style.display = 'block';
            const tipW = tip.offsetWidth || 210;
            tip.style.left = `${Math.max(8, Math.min(rect.width - tipW - 8, e.clientX - rect.left + 14))}px`;
            tip.style.top = `${Math.max(8, e.clientY - rect.top - 36)}px`;
          });
          pathEl.addEventListener('mouseleave', () => {
            pathEl.setAttribute('fill', '#ebe7da');
            el('mapTooltip').style.display = 'none';
          });
        }
        g.appendChild(pathEl);
      });
      svg.innerHTML = ''; svg.appendChild(g); applyViewBox();

      const zoom = factor => {
        const newW = Math.max(120, Math.min(BASE_W * 1.1, vb.w * factor));
        const newH = newW * (BASE_H / BASE_W);
        vb.x += (vb.w - newW) / 2; vb.y += (vb.h - newH) / 2; vb.w = newW; vb.h = newH;
        applyViewBox();
      };
      let resetStatusTimer = null;
      const resetMapView = () => {
        vb = { x: 0, y: 0, w: BASE_W, h: BASE_H };
        applyViewBox();
        currentMetric = 'unoccupied_rate';
        if (el('metricSelect')) el('metricSelect').value = 'unoccupied_rate';
        state = LP.setState({ monthKey: 'avg' });
        document.querySelectorAll('.month-btn').forEach(b => b.classList.toggle('active', b.dataset.month === 'avg'));
        if (el('mapTooltip')) el('mapTooltip').style.display = 'none';
        renderRegionDetail(state.regionCode);
        const stEl = el('mapStatus');
        if (stEl) {
          stEl.style.color = '#556b2f';
          stEl.textContent = '전국 전체 보기로 초기화했습니다. (지표: 미거주주택 비율 · 5~6월 평균)';
          clearTimeout(resetStatusTimer);
          resetStatusTimer = setTimeout(() => { stEl.textContent = ''; stEl.style.color = '#8f261c'; }, 2600);
        }
      };
      el('zoomInBtn').addEventListener('click', () => zoom(0.75));
      el('zoomOutBtn').addEventListener('click', () => zoom(1.33));
      el('resetMapViewBtn').addEventListener('click', resetMapView);
      if (el('mapHomeBtn')) el('mapHomeBtn').addEventListener('click', resetMapView);

      svg.addEventListener('mousedown', e => { isDragging = true; didDrag = false; dragStart = { x: e.clientX, y: e.clientY, vbx: vb.x, vby: vb.y }; });
      window.addEventListener('mousemove', e => {
        if (!isDragging) return;
        if (Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 4) didDrag = true;
        const rect = svg.getBoundingClientRect();
        vb.x = dragStart.vbx - (e.clientX - dragStart.x) * (vb.w / rect.width);
        vb.y = dragStart.vby - (e.clientY - dragStart.y) * (vb.h / rect.height);
        applyViewBox();
      });
      window.addEventListener('mouseup', () => { isDragging = false; setTimeout(() => { didDrag = false; }, 0); });
      svg.addEventListener('touchstart', e => {
        if (e.touches.length !== 1) return;
        const t = e.touches[0]; isDragging = true; didDrag = false;
        dragStart = { x: t.clientX, y: t.clientY, vbx: vb.x, vby: vb.y };
      }, { passive: true });
      svg.addEventListener('touchmove', e => {
        if (!isDragging || e.touches.length !== 1) return;
        const t = e.touches[0];
        if (Math.hypot(t.clientX - dragStart.x, t.clientY - dragStart.y) > 4) didDrag = true;
        e.preventDefault();
        const rect = svg.getBoundingClientRect();
        vb.x = dragStart.vbx - (t.clientX - dragStart.x) * (vb.w / rect.width);
        vb.y = dragStart.vby - (t.clientY - dragStart.y) * (vb.h / rect.height);
        applyViewBox();
      }, { passive: false });
      svg.addEventListener('touchend', () => { isDragging = false; setTimeout(() => { didDrag = false; }, 0); });
      svg.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY < 0 ? 0.85 : 1.18); }, { passive: false });
    }

    try {
      const [geoData, regData, nonTargetData] = await Promise.all([
        LP.fetchCachedJSON('data/korea_sgg_master.geojson'),
        LP.fetchCachedJSON('data/regions_89_master.json'),
        LP.fetchCachedJSON('data/sgg_non_target_names.json').catch(() => ({}))
      ]);
      regions = regData; nonTargetNames = nonTargetData || {};
      fillRegionSelect(el('regionSelect'), regions);
      fillRegionSelect(el('peerSelect1'), regions, true);
      fillRegionSelect(el('peerSelect2'), regions, true);
      const savedPeers = state.compareCodes || ['46770', '47730'];
      if (el('peerSelect1')) el('peerSelect1').value = regions[savedPeers[0]] ? savedPeers[0] : '46770';
      if (el('peerSelect2')) el('peerSelect2').value = regions[savedPeers[1]] ? savedPeers[1] : '47730';

      const savePeers = () => {
        LP.setState({ compareCodes: [el('peerSelect1')?.value || '', el('peerSelect2')?.value || ''] });
        renderPeerComparison();
      };
      if (el('peerSelect1')) el('peerSelect1').addEventListener('change', savePeers);
      if (el('peerSelect2')) el('peerSelect2').addEventListener('change', savePeers);
      if (el('autoPeerBtn')) {
        el('autoPeerBtn').addEventListener('click', () => {
          const cur = regions[state.regionCode];
          if (!cur) return;
          const sameSido = Object.values(regions)
            .filter(r => r.adm_cd !== cur.adm_cd && r.sido_name === cur.sido_name)
            .sort((a, b) => Math.abs(a.unoccupied_rate - cur.unoccupied_rate) - Math.abs(b.unoccupied_rate - cur.unoccupied_rate));
          const fallback = Object.values(regions)
            .filter(r => r.adm_cd !== cur.adm_cd && !sameSido.includes(r))
            .sort((a, b) => Math.abs(a.extinction_index - cur.extinction_index) - Math.abs(b.extinction_index - cur.extinction_index));
          const picks = sameSido.concat(fallback).slice(0, 2);
          if (el('peerSelect1') && picks[0]) el('peerSelect1').value = picks[0].adm_cd;
          if (el('peerSelect2') && picks[1]) el('peerSelect2').value = picks[1].adm_cd;
          savePeers();
        });
      }

      el('regionSelect').addEventListener('change', e => renderRegionDetail(e.target.value));
      el('metricSelect').addEventListener('change', e => { currentMetric = e.target.value; updateSvgColors(); });
      document.querySelectorAll('.month-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.month-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          state = LP.setState({ monthKey: btn.dataset.month });
          renderRegionDetail(state.regionCode);
        });
        btn.classList.toggle('active', btn.dataset.month === state.monthKey);
      });
      document.querySelectorAll('.pilot-jump-btn').forEach(btn => btn.addEventListener('click', () => renderRegionDetail(btn.dataset.code)));
      window.addEventListener('lp:unit-change', () => renderRegionDetail(state.regionCode));
      window.addEventListener('lp:region-change', (e) => {
        const nextCd = e.detail?.regionCode;
        if (nextCd && regions[nextCd]) renderRegionDetail(nextCd);
      });

      renderNationalKPIs();
      buildNativeSvgMap(geoData);
      renderRegionDetail(regions[state.regionCode] ? state.regionCode : '43800');
    } catch (err) {
      if (el('mapStatus')) el('mapStatus').textContent = `데이터 로딩 오류: ${err.message}`;
      console.error(err);
    }
  }

  /* ==================== 2. 거점·사례 (solution.html) ==================== */
  async function initSolutionPage() {
    LP.initChrome(false);
    let pilotData = {}, publicCases = {}, regions = {}, vacantGrades = {};
    let activeCode = '43800', activeChartMode = 'visits', activeBenchFilter = 'ALL', showAllPilots = false;
    const PILOT_CODES = ['43800', '46770', '47730', '46820', '48840', '46890', '46810', '47820', '47770', '51230'];

    function renderDiagnosisCard(code) {
      const reg = regions[code], rows = pilotData[code] || [];
      if (!reg || !rows.length) return;
      const diag = LP.diagnoseRegion(reg, regions);
      const totSpend = rows.reduce((s, r) => s + (r.nonlocal_spend_thousand_krw || 0), 0);
      const sumPct = k => totSpend > 0 ? (rows.reduce((s, r) => s + (Number(r[k]) || 0), 0) / totSpend * 100).toFixed(1) : '0.0';
      el('diagTypeBadge').textContent = diag.typeLabel;
      el('diagRecommendedTitle').textContent = `${reg.full_name} → 우선 후보: ${diag.recommendedText}`;
      el('diagReasonText').textContent = diag.reason;
      el('diagSectorText').textContent =
        `12개월 외지인 소비 비중 [공식]: 식음료 ${sumPct('nonlocal_food_beverage_spend_thousand_krw')}% · 쇼핑 ${sumPct('nonlocal_shopping_spend_thousand_krw')}% · 운송 ${sumPct('nonlocal_transport_spend_thousand_krw')}% · 숙박 ${sumPct('nonlocal_lodging_spend_thousand_krw')}%`;
      el('diagSimLink').href = `alternatives.html?region=${code}&scenario=${diag.recommendedKey}`;
    }

    function renderPilotSummary(code) {
      const rows = pilotData[code] || [];
      if (!rows.length) return;
      const totalVisits = rows.reduce((s, r) => s + (r.visitor_person_visits || 0), 0);
      const prevVisits = rows.reduce((s, r) => s + (r.visitor_prev_year_person_visits || 0), 0);
      const yoyPct = prevVisits > 0 ? ((totalVisits - prevVisits) / prevVisits) * 100 : null;
      const simpleOv = rows.reduce((s, r) => s + (r.overnight_visitors_pct || 0), 0) / rows.length;
      const weightedOv = totalVisits > 0 ? rows.reduce((s, r) => s + (r.overnight_visitors_pct || 0) * (r.visitor_person_visits || 0), 0) / totalVisits : 0;
      const natOv = rows.reduce((s, r) => s + (r.national_overnight_visitors_pct || 0), 0) / rows.length;
      // Display-consistent diff (e.g. 9.92 - 7.04 = +2.88%p)
      const ovDiff = Number(simpleOv.toFixed(2)) - Number(natOv.toFixed(2));
      const simpleLodg = rows.reduce((s, r) => s + (r.avg_lodging_days || 0), 0) / rows.length;
      const totalSpendMan = rows.reduce((s, r) => s + (r.nonlocal_spend_thousand_krw || 0), 0) / 10;

      el('pKpiVisits').textContent = `${LP.fmt(totalVisits)}회`;
      if (el('pKpiVisitsSub')) {
        el('pKpiVisitsSub').textContent = `${yoyPct !== null ? `전년 대비 ${yoyPct >= 0 ? '+' : ''}${LP.fmtDec(yoyPct, 2)}%` : '중복 포함'} (군 전체)`;
      }
      el('pKpiOvernight').textContent = `${LP.fmtDec(simpleOv, 2)}%`;
      el('pKpiOvernightSub').textContent = `전국(${LP.fmtDec(natOv, 2)}%) 대비 ${ovDiff >= 0 ? '+' : ''}${LP.fmtDec(ovDiff, 2)}%p (가중 ${LP.fmtDec(weightedOv, 2)}%)`;
      el('pKpiLodging').textContent = `${LP.fmtDec(simpleLodg, 2)}박`;
      el('pKpiSpend').textContent = LP.fmtMoney(totalSpendMan);

      const reg = regions[code];
      const periodStr = rows[0]?.period_label || '2025.11~2026.10';
      const eff = vacantGrades?.pilot_effects?.[code];
      const vg = vacantGrades?.regions?.[code];
      el('pilotRegionHeading').textContent = `${reg ? reg.full_name : rows[0].region} · 시범 사업 성과 및 효과 분석`;

      if (eff && el('pilotEffectBanner')) {
        const scnMap = { stay: 'A', youth: 'B', culture: 'B', settle: 'C' };
        const scn = LP.DEFAULT_SCENARIOS[scnMap[eff.scenario_key] || eff.scenario_key] || LP.DEFAULT_SCENARIOS.A;
        const units = eff.units || 10;
        const regLp = reg?.living_pop?.avg || reg?.living_pop;
        const spendPerVisit = (Number.isFinite(regLp?.spend_per_person) ? Math.round(regLp.spend_per_person / 10000 * 10) / 10 : 12.1);
        const calcImpact = (occPct) => {
          const r = occPct / 100;
          const annualVisits = Math.round(units * scn.monthlyVisitorsPerUnit * r) * 12;
          const resGain = Math.round(units * scn.residentGainPerUnit * r);
          const annualSpendMan = Math.round(annualVisits * spendPerVisit * scn.spendMultiplier);
          return { annualVisits, resGain, annualSpendMan };
        };
        const low = calcImpact(45), base = calcImpact(55), high = calcImpact(65);

        el('pilotEffectBanner').innerHTML =
          `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">` +
          `<span class="badge badge-accent">${LP.escapeHtml(eff.stage)}</span>` +
          `<strong style="font-size:14.5px;color:#252c1b;">${LP.escapeHtml(eff.project_title)}</strong>` +
          `<span class="badge badge-earth">${LP.escapeHtml(scn.name)} 모델</span>` +
          (eff.before_after ? `<span class="badge" style="background:#e6f0d8;color:#354719;border:1px solid #b5c994;">전·후 실증 자료 수록</span>` : '') +
          `</div>` +
          `<div style="color:#252c1b;margin-bottom:4px;"><strong>[검증 성과·효과]</strong> ${LP.escapeHtml(eff.verified_effect)}</div>` +
          `<div style="color:#5c634d;font-size:12.6px;"><strong>운영·추진체계:</strong> ${LP.escapeHtml(eff.operator)} · <strong>원문 근거:</strong> ${LP.escapeHtml(eff.notice_ref)}</div>`;

        const baEl = el('pilotBeforeAfterSection');
        if (baEl) {
          const ba = eff.before_after;
          if (ba) {
            baEl.style.display = 'block';
            baEl.innerHTML =
              `<div class="ba-head">` +
                `<div><span class="badge badge-accent">시범 사업 전·후 정책 효과 비교</span> ` +
                `<strong style="font-size:14.5px;color:#252c1b;margin-left:4px;">${LP.escapeHtml(ba.title)}</strong></div>` +
                `<span class="ba-source-tag">연구·공식 원문 근거</span>` +
              `</div>` +
              `<div class="ba-metrics">` +
                (ba.metrics || []).map(m =>
                  `<div class="ba-metric-card">` +
                    `<div class="ba-metric-label">${LP.escapeHtml(m.label)}</div>` +
                    `<div class="ba-metric-row"><span class="ba-pill-before">전</span><span>${LP.escapeHtml(m.before)}</span></div>` +
                    `<div class="ba-metric-row"><span class="ba-pill-after">후</span><strong>${LP.escapeHtml(m.after)}</strong></div>` +
                    `<div class="ba-delta">${LP.escapeHtml(m.delta)}</div>` +
                  `</div>`
                ).join('') +
              `</div>` +
              `<div class="ba-grid">` +
                `<div class="ba-col ba-before">` +
                  `<div class="ba-col-title">사업 전 (Before) · ${LP.escapeHtml(ba.period_before)}</div>` +
                  `<ul>${(ba.before_items || []).map(x => `<li>${LP.escapeHtml(x)}</li>`).join('')}</ul>` +
                `</div>` +
                `<div class="ba-col ba-after">` +
                  `<div class="ba-col-title">사업 후 (After) · ${LP.escapeHtml(ba.period_after)}</div>` +
                  `<ul>${(ba.after_items || []).map(x => `<li>${LP.escapeHtml(x)}</li>`).join('')}</ul>` +
                `</div>` +
              `</div>` +
              `<div class="ba-foot"><strong>[해석 유의·출처]</strong> ${LP.escapeHtml(ba.caveat)} <span style="color:#415323;">(${LP.escapeHtml(ba.source)})</span></div>`;
          } else {
            baEl.style.display = 'none';
            baEl.innerHTML = '';
          }
        }

        el('eKpiScale').textContent = `${units}호 전환 기준`;
        el('eKpiScaleSub').textContent = eff.units_label;
        el('eKpiBudget').textContent = eff.budget_label.split('(')[0].trim();
        el('eKpiBudgetSub').textContent = eff.budget_label;
        el('eKpiStayGain').textContent = `연 ${LP.fmt(base.annualVisits)}회`;
        el('eKpiStayGainSub').textContent = `보수(45%) ${LP.fmt(low.annualVisits)} ~ 낙관(65%) ${LP.fmt(high.annualVisits)}회`;
        el('eKpiSpendGain').textContent = LP.fmtMoney(base.annualSpendMan);
        el('eKpiSpendGainSub').textContent = `신규 정착 추정 ${base.resGain}명 (${low.resGain}~${high.resGain}명)`;

        // Render Left Impact Chart: Sensitivity Band for this pilot project's actual scale
        CH.renderHorizontalBarChart(el('pilotImpactChart'), {
          title: `${reg?.sigungu_name || eff.name} 시범사업(${units}호) 가동률별 연간 소비효과 [추정]`,
          labels: ['보수적 (45%)', '기준 (55%)', '낙관적 (65%)'],
          values: [low.annualSpendMan, base.annualSpendMan, high.annualSpendMan],
          unit: '만 원'
        });

        // Render Right Chart: Verified Vacant Grade Structure (if available) or Key Mechanism Comparison
        if (vg && (vg.g1 != null || vg.usable_total != null)) {
          const gLabels = vg.g1 != null
            ? (vg.g4 != null ? ['1등급(활용)', '2등급(활용)', '3등급(정비)', '4등급(철거)'] : ['1등급(활용)', '2등급(관리)', '3등급(철거)'])
            : ['활용형(일반빈집)', '철거형(특정빈집)'];
          const gVals = vg.g1 != null
            ? (vg.g4 != null ? [vg.g1, vg.g2, vg.g3, vg.g4] : [vg.g1, vg.g2, vg.g3])
            : [vg.usable_total, vg.demolish_total];
          CH.renderHorizontalBarChart(el('pilotGradeOrSectorChart'), {
            title: `${reg?.sigungu_name || eff.name} 실태조사 빈집 등급 분포 (${LP.fmt(vg.survey_total)}호) [공식]`,
            labels: gLabels,
            values: gVals,
            unit: '호'
          });
        } else {
          CH.renderHorizontalBarChart(el('pilotGradeOrSectorChart'), {
            title: `${reg?.sigungu_name || eff.name} 가동률별 연간 체류유입 추정 [추정]`,
            labels: ['보수적 (45%)', '기준 (55%)', '낙관적 (65%)'],
            values: [low.annualVisits, base.annualVisits, high.annualVisits],
            unit: '회'
          });
        }
      }

      if (el('causalityGuardBox')) {
        const bm = vacantGrades?.benchmark_highlight;
        el('causalityGuardBox').innerHTML =
          `<strong>[핵심 작동 메커니즘]</strong> ${LP.escapeHtml(eff?.key_mechanism || '빈집 재생 기반 체류·정주 전환')} ` +
          (bm ? `<br><span style="color:#5c634d;font-size:12.4px;"><strong>국내 공식 성과 벤치마크 (${LP.escapeHtml(bm.region)}):</strong> ${LP.escapeHtml(bm.operator)} → <strong>${LP.escapeHtml(bm.result)}</strong></span>` : '') +
          `<br><span style="color:#786853;font-size:12.2px;">※ 추정 효과는 해당 사업 전환 규모에 Local Pivot 공통 가정(가동률 45~65%)을 대입한 사전검토치이며, 아래 접힘 메뉴의 군 전체 12개월 거시 수요(${periodStr})와 분리하여 해석해야 합니다.</span>`;
      }
    }

    function renderCharts(code) {
      const rows = pilotData[code] || [];
      const labels = rows.map(r => r.year_month);
      const configs = {
        visits: { title: '월간 방문 횟수 추이 (회) [공식]', values: rows.map(r => r.visitor_person_visits), unit: '회', color: '#556b2f', decimals: 0 },
        overnight: { title: '월별 숙박방문자 비율 (%) [공식]', values: rows.map(r => r.overnight_visitors_pct), unit: '%', color: '#8b7355', decimals: 1 },
        lodging: { title: '월별 평균 숙박일수 (박) [공식]', values: rows.map(r => r.avg_lodging_days), unit: '박', color: '#415323', decimals: 2 },
        spend: { title: '월별 외지인 소비액 [공식]', values: rows.map(r => Math.round((r.nonlocal_spend_thousand_krw || 0) / 10)), unit: '만 원', color: '#2b331f', decimals: 0 }
      };
      CH.renderLineChart(el('pilotTrendChart'), { labels, ...configs[activeChartMode] });

      const sumRaw = k => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
      const sumMan = k => Math.round(sumRaw(k) / 10);
      // Sum wellness + travel BEFORE rounding -> 20,907만 원 (exact match with appendix)
      const wellnessTravelMan = Math.round((sumRaw('nonlocal_wellness_spend_thousand_krw') + sumRaw('nonlocal_travel_spend_thousand_krw')) / 10);
      CH.renderHorizontalBarChart(el('pilotIndustryChart'), {
        title: '12개월 외지인 업종별 소비 합계 [공식]',
        labels: ['식음료', '운송', '쇼핑', '여가', '숙박', '웰니스/기타'],
        values: [
          sumMan('nonlocal_food_beverage_spend_thousand_krw'),
          sumMan('nonlocal_transport_spend_thousand_krw'),
          sumMan('nonlocal_shopping_spend_thousand_krw'),
          sumMan('nonlocal_leisure_spend_thousand_krw'),
          sumMan('nonlocal_lodging_spend_thousand_krw'),
          wellnessTravelMan
        ],
        unit: '만 원'
      });
    }

    function renderPilotFactCards() {
      const codesToShow = showAllPilots ? PILOT_CODES : [activeCode];
      el('pilotFactCards').innerHTML = codesToShow.map(cd => {
        const cost = publicCases.pilot_conversion_costs.find(x => x.region_code === cd);
        const cand = publicCases.pilot_candidate_housing.find(x => x.region_code === cd);
        if (cost && cand) {
          return `
          <div class="grid-2" style="margin-bottom:${showAllPilots ? '16px' : '0'};">
            <div class="info-card">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <span class="badge badge-accent">${LP.escapeHtml(cost.region)} · 전환비</span>
                <span class="badge badge-earth">${LP.escapeHtml(cost.cost_tag)}</span>
              </div>
              <div style="font-weight:800;font-size:15px;">${LP.escapeHtml(cost.facility)}</div>
              <div class="big-figure">${LP.escapeHtml(cost.headline_cost)}</div>
              <ul class="kv-list">
                <li class="kv-item"><span class="kv-key">계약·공고</span>${LP.escapeHtml(cost.contract_budget)}</li>
                <li class="kv-item"><span class="kv-key">공사 범위</span>${LP.escapeHtml(cost.scope_area)}</li>
                <li class="kv-item"><span class="kv-key warn">미확인</span>${LP.escapeHtml(cost.unverified)}</li>
              </ul>
            </div>
            <div class="info-card">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <span class="badge badge-accent">${LP.escapeHtml(cand.region)} · 후보 주택</span>
                <span class="badge badge-warn">현장조사 필요</span>
              </div>
              <div style="font-weight:800;font-size:15px;">빈집 추정 및 사업 가능 물량</div>
              <div class="big-figure">${LP.escapeHtml(cand.estimated_count)}</div>
              <ul class="kv-list">
                <li class="kv-item"><span class="kv-key">기준·등급</span>${LP.escapeHtml(cand.base_and_grade)}</li>
                <li class="kv-item"><span class="kv-key warn">개보수·동의</span>${LP.escapeHtml(cand.repair_and_consent)}</li>
                <li class="kv-item"><span class="kv-key">협약·선정</span>${LP.escapeHtml(cand.agreement_and_selection)}</li>
              </ul>
            </div>
          </div>`;
        }
        const vg = vacantGrades?.regions?.[cd];
        if (!vg) return '';
        const gradeText = vg.g1 != null
          ? `1등급 ${LP.fmt(vg.g1)} · 2등급 ${LP.fmt(vg.g2)} · 3등급 ${LP.fmt(vg.g3)}${vg.g4 != null ? ` · 4등급 ${LP.fmt(vg.g4)}` : ''}`
          : (vg.usable_total != null ? `활용형(1~2등급 대응) ${LP.fmt(vg.usable_total)}호 · 철거형 ${LP.fmt(vg.demolish_total)}호` : '세부 등급 원문 미공개 (임의 추정 배제)');
        return `
          <div class="grid-2" style="margin-bottom:${showAllPilots ? '16px' : '0'};">
            <div class="info-card">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <span class="badge badge-accent">${LP.escapeHtml(vg.name)} · 빈집 등급 실측</span>
                <span class="badge badge-earth">${LP.escapeHtml(vg.grade_system)}</span>
              </div>
              <div style="font-weight:800;font-size:15px;">${LP.escapeHtml(vg.program)}</div>
              <div class="big-figure">${vg.usable_total != null ? `활용가능 ${LP.fmt(vg.usable_total)}호` : `빈집애 ${LP.fmt(vg.binzibe_total)}호`}</div>
              <ul class="kv-list">
                <li class="kv-item"><span class="kv-key">실태조사</span>${vg.survey_total != null ? `${LP.fmt(vg.survey_total)}호 (${LP.escapeHtml(vg.survey_period)})` : `원문 미공개 (${LP.escapeHtml(vg.survey_period)})`}</li>
                <li class="kv-item"><span class="kv-key">등급 내역</span>${LP.escapeHtml(gradeText)}</li>
                <li class="kv-item"><span class="kv-key">빈집애(25년)</span>${LP.fmt(vg.binzibe_total)}호 (binzibe.kr 직접조회)</li>
              </ul>
            </div>
            <div class="info-card">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <span class="badge badge-accent">${LP.escapeHtml(vg.name)} · 우선정비구역</span>
                <span class="badge badge-warn">${LP.escapeHtml(vg.notice_status)}</span>
              </div>
              <div style="font-weight:800;font-size:15px;">시범지구 및 원천 검증 근거</div>
              <div class="big-figure" style="font-size:1.15rem;">${vg.demolish_total != null ? `정비·철거 ${LP.fmt(vg.demolish_total)}호` : '세부 정비량 미공개'}</div>
              <ul class="kv-list">
                <li class="kv-item"><span class="kv-key">구역·지구</span>${LP.escapeHtml(vg.zone_summary)}</li>
                <li class="kv-item"><span class="kv-key">원천 파일</span>${LP.escapeHtml((vg.source_files || []).join(', '))}</li>
              </ul>
            </div>
          </div>`;
      }).join('');

      const noteEl = el('danyangLodgingNote');
      if (noteEl) {
        if (activeCode === '43800' || showAllPilots) {
          const dy = publicCases.danyang_lodging_ref;
          noteEl.style.display = 'block';
          noteEl.innerHTML = `<strong>단양군 기존 숙박 참고:</strong> 총 ${dy.total_facilities}개소 · ${LP.fmt(dy.total_rooms)}실 (` +
            dy.breakdown.map(x => `${LP.escapeHtml(x.category)} ${x.facilities}개소·${LP.fmt(x.rooms)}실`).join(', ') +
            `) · <em>${LP.escapeHtml(dy.limitation)}</em>`;
        } else {
          noteEl.style.display = 'none';
        }
      }
    }

    function renderBenchmarks() {
      const items = activeBenchFilter === 'ALL'
        ? publicCases.public_benchmarks
        : publicCases.public_benchmarks.filter(b => b.category === activeBenchFilter);
      el('benchmarkCardGrid').innerHTML = items.map(b => `
        <article class="bench-card">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <span class="badge badge-accent">${LP.escapeHtml(b.scenario)}</span>
            <span class="badge badge-earth">${LP.escapeHtml(b.type)}</span>
          </div>
          <div style="font-weight:800;font-size:15px;color:#252c1b;">${LP.escapeHtml(b.name)}</div>
          <div class="bench-cost">${LP.escapeHtml(b.headline_cost)}</div>
          <div class="bench-meta"><strong>예산:</strong> ${LP.escapeHtml(b.budget_detail)}</div>
          <div class="bench-meta"><strong>규모:</strong> ${LP.escapeHtml(b.scale_text)}</div>
          <div class="bench-warn"><strong>주의:</strong> ${LP.escapeHtml(b.constraint_note)}</div>
          <div class="bench-source">출처: ${LP.escapeHtml(b.source)}</div>
        </article>`).join('');
    }

    function selectPilot(code) {
      activeCode = PILOT_CODES.includes(code) ? code : '43800';
      LP.setState({ regionCode: activeCode });
      LP.renderNavStatus(regions);
      document.querySelectorAll('.pilot-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.code === activeCode));
      renderDiagnosisCard(activeCode);
      renderPilotSummary(activeCode);
      renderCharts(activeCode);
      renderPilotFactCards();
    }

    try {
      const [pData, cData, rData, vData] = await Promise.all([
        LP.fetchCachedJSON('data/pilot_3regions_monthly.json'),
        LP.fetchCachedJSON('data/public_cases.json'),
        LP.fetchCachedJSON('data/regions_89_master.json'),
        LP.fetchCachedJSON('data/pilot_vacant_grades.json').catch(() => ({}))
      ]);
      pilotData = pData; publicCases = cData; regions = rData; vacantGrades = vData;
      document.querySelectorAll('.pilot-tab-btn').forEach(b => b.addEventListener('click', () => selectPilot(b.dataset.code)));
      document.querySelectorAll('.chart-mode-btn').forEach(b => b.addEventListener('click', () => {
        document.querySelectorAll('.chart-mode-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active'); activeChartMode = b.dataset.mode; renderCharts(activeCode);
      }));
      document.querySelectorAll('.bench-filter-btn').forEach(b => b.addEventListener('click', () => {
        document.querySelectorAll('.bench-filter-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active'); activeBenchFilter = b.dataset.cat; renderBenchmarks();
      }));
      el('toggleAllPilotsBtn').addEventListener('click', e => {
        showAllPilots = !showAllPilots;
        e.target.classList.toggle('active', showAllPilots);
        e.target.textContent = showAllPilots ? '선택 거점만 보기' : '시범 10개 지역 전체 비교';
        renderPilotFactCards();
      });
      window.addEventListener('lp:unit-change', () => { renderPilotSummary(activeCode); renderCharts(activeCode); });
      renderBenchmarks();
      if (el('researchEvidenceGrid') && Array.isArray(vacantGrades?.research_evidence)) {
        el('researchEvidenceGrid').innerHTML = vacantGrades.research_evidence.map(item =>
          `<article class="research-card">` +
            `<span class="badge badge-accent">${LP.escapeHtml(item.tag)}</span>` +
            `<div class="research-title">${LP.escapeHtml(item.title)}</div>` +
            `<p class="research-summary">${LP.escapeHtml(item.summary)}</p>` +
            `<div class="research-source">출처: ${LP.escapeHtml(item.source)}</div>` +
          `</article>`
        ).join('');
      }
      const st = LP.getState();
      selectPilot(PILOT_CODES.includes(st.regionCode) ? st.regionCode : '43800');
    } catch (err) {
      if (el('diagReasonText')) el('diagReasonText').innerHTML = `<span class="notice-danger" style="display:block;">데이터 로딩 오류: ${LP.escapeHtml(err.message)}</span>`;
      console.error(err);
    }
  }

  /* ==================== 3. 대안 시뮬레이션 (alternatives.html) ==================== */
  async function initAlternativesPage() {
    LP.initChrome(false);
    let regions = {};
    let state = LP.getState();

    function syncCustomBanner() {
      const code = el('simRegionSelect')?.value || state.regionCode;
      const rawCustom = LP.getCustomData();
      const custom = LP.getCustomForRegion(code);
      const statusBox = el('uploadStatusBox'), resetBtn = el('resetCustomBtn'), modeBadge = el('simModeBadge');
      const capWrap = el('capCandidateWrap'), multiWrap = el('csvRowSelectWrap'), multiSel = el('csvRowSelect');

      if (custom) {
        const badgeHtml = custom.isSample ? LP.certBadge('sample') : LP.certBadge('actual');
        const label = custom.isSample ? '예시 데이터 체험 중:' : '자체 CSV 데이터 반영 중:';
        const costSum = custom.altCosts
          ? `A ${LP.fmtMoney(custom.altCosts.A)} / B ${LP.fmtMoney(custom.altCosts.B)} / C ${LP.fmtMoney(custom.altCosts.C)}`
          : `공통 단가 ${LP.fmtMoney(custom.unitCostMan)}`;
        statusBox.style.borderLeft = '4px solid #8b7355';
        statusBox.innerHTML = `${badgeHtml} <strong>${label}</strong> ${LP.escapeHtml(custom.regionName)} · 후보 <strong>${LP.fmt(custom.candidateUnits)}동</strong> · ${costSum} · 예산 <strong>${LP.fmtMoney(custom.budgetMan)}</strong> · 가동률 <strong>${custom.occRate}%</strong>`;
        resetBtn.disabled = false;
        modeBadge.textContent = custom.isSample ? '예시 데이터 체험 [예시]' : '자체 CSV 반영 [실측]';
        modeBadge.className = 'badge badge-earth';
        capWrap.style.display = 'inline-flex';
        if (custom.allRows && custom.allRows.length > 1) {
          multiWrap.style.display = 'flex'; multiSel.innerHTML = '';
          custom.allRows.forEach((row, idx) => multiSel.append(new Option(`${idx + 1}행: ${row.regionName} (후보 ${row.candidateUnits}동 · ${LP.fmtMoney(row.budgetMan)})`, String(idx))));
          multiSel.value = String(custom.selectedIndex || 0);
        } else multiWrap.style.display = 'none';
      } else {
        statusBox.style.borderLeft = '4px solid #556b2f';
        const otherNotice = rawCustom ? ` (업로드된 '${LP.escapeHtml(rawCustom.regionName)}' 데이터는 해당 지역 선택 시에만 적용됩니다.)` : '';
        statusBox.innerHTML = `${LP.certBadge('unknown')} <strong>현장 물량 미확인:</strong> 공개자료·가정값 기준입니다. 보유 CSV를 올리면 실측 단가·후보주택 상한이 즉시 반영됩니다.${otherNotice}`;
        resetBtn.disabled = !rawCustom;
        modeBadge.textContent = '공식·가정 기준';
        modeBadge.className = 'badge badge-accent';
        capWrap.style.display = 'none';
        multiWrap.style.display = 'none';
      }
      LP.renderNavStatus(regions);
    }

    function applyCustomToInputs(custom) {
      if (custom.regionCode && regions[custom.regionCode]) {
        el('simRegionSelect').value = custom.regionCode;
        state.regionCode = custom.regionCode;
      }
      if (custom.altCosts) {
        el('initCostA').value = custom.altCosts.A;
        el('initCostB').value = custom.altCosts.B;
        el('initCostC').value = custom.altCosts.C;
      } else {
        const k = el('scenarioSelect').value || 'A';
        el(`initCost${k}`).value = custom.unitCostMan;
      }
      el('budget').value = custom.budgetMan;
      el('inputUnits').value = Math.max(1, custom.candidateUnits);
      el('occRate').value = custom.occRate;
      el('costMode').value = custom.budgetMan > 0 ? 'budget' : 'units';
      el('capCandidateCheck').checked = true;
      syncScenarioDetailInputs(el('scenarioSelect').value);
      syncCustomBanner();
      runSimulation();
    }

    function selectActiveScenario(key) {
      if (!['A', 'B', 'C'].includes(key)) return;
      state = LP.setState({ scenarioKey: key });
      el('scenarioSelect').value = key;
      ['A', 'B', 'C'].forEach(k => {
        if (el(`altCard${k}`)) el(`altCard${k}`).classList.toggle('selected', k === key);
        if (el(`altRadio${k}`)) el(`altRadio${k}`).checked = (k === key);
      });
      syncScenarioDetailInputs(key);
      runSimulation();
    }

    function readScenariosFromUI() {
      const cur = LP.getState().scenarios;
      const activeKey = el('scenarioSelect').value;
      const rawNum = id => String(el(id).value ?? '').trim() === '' ? NaN : Number(el(id).value);
      const next = {
        A: { ...cur.A, initCostMan: rawNum('initCostA'), opCostMan: rawNum('opCostA') },
        B: { ...cur.B, initCostMan: rawNum('initCostB'), opCostMan: rawNum('opCostB') },
        C: { ...cur.C, initCostMan: rawNum('initCostC'), opCostMan: rawNum('opCostC') }
      };
      next[activeKey].monthlyVisitorsPerUnit = rawNum('paramMonthlyVisits');
      next[activeKey].residentGainPerUnit = rawNum('paramResidentGain');
      next[activeKey].spendMultiplier = rawNum('paramSpendMult');
      return next;
    }

    function syncScenarioDetailInputs(key) {
      const scn = LP.getState().scenarios[key];
      el('activeParamLabel').textContent = scn.name;
      el('paramMonthlyVisits').value = scn.monthlyVisitorsPerUnit;
      el('paramResidentGain').value = scn.residentGainPerUnit;
      el('paramSpendMult').value = scn.spendMultiplier;
    }

    function computeUnits(scn, costMode, rawUnits, budgetMan, custom, capEnabled) {
      let units = 0, capped = false, budgetRemainderMan = 0;
      if (costMode === 'budget') {
        if (!Number.isFinite(scn.initCostMan) || scn.initCostMan <= 0 || !Number.isFinite(budgetMan) || budgetMan < 0) {
          return { valid: false, units: 0, capped: false, budgetRemainderMan: 0 };
        }
        units = Math.floor(budgetMan / scn.initCostMan);
      } else {
        if (!Number.isFinite(rawUnits) || rawUnits < 1 || !Number.isInteger(rawUnits)) {
          return { valid: false, units: 0, capped: false, budgetRemainderMan: 0 };
        }
        units = rawUnits;
      }
      if (custom && capEnabled && units > custom.candidateUnits) { units = custom.candidateUnits; capped = true; }
      if (costMode === 'budget') budgetRemainderMan = Math.max(0, budgetMan - units * scn.initCostMan);
      return { valid: true, units, capped, budgetRemainderMan };
    }

    function runGoalSeek(activeScn, occRate, budgetMan, custom, capEnabled) {
      const goalType = el('goalType').value, goalTarget = Number(el('goalTarget').value), outBox = el('goalSeekResult');
      if (!Number.isFinite(goalTarget) || goalTarget <= 0) { outBox.innerHTML = '0보다 큰 목표 수치를 입력하세요.'; return null; }
      const perUnitAt100 = goalType === 'monthlyStay'
        ? activeScn.monthlyVisitorsPerUnit
        : (goalType === 'visits' ? activeScn.monthlyVisitorsPerUnit * 12 : activeScn.residentGainPerUnit);
      if (perUnitAt100 <= 0) {
        outBox.innerHTML =
          `<strong>${LP.escapeHtml(activeScn.name)}</strong>은(는) <strong>체류인구 확대 특화 대안</strong>으로 기본 신규 정착(전입) 인원이 0명입니다.<br>` +
          `<span style="color:#5c634d;">• 체류인구 목표를 역산하려면 목표 항목을 <strong>'월평균 체류인구 증가 (명/월)'</strong>로 선택하세요.<br>` +
          `• 신규 정착(전입) 목표를 역산하려면 <strong>C. 귀농·귀촌 정착(또는 B. 청년 창업)</strong>을 선택하거나, 3-1단계 [고급 설정]에서 정착 계수를 직접 입력해 주세요.</span>`;
        return null;
      }
      const reqUnitsAtOcc = occRate > 0 ? Math.ceil(goalTarget / (perUnitAt100 * (occRate / 100))) : Infinity;
      const reqInitBudgetMan = Number.isFinite(reqUnitsAtOcc) ? reqUnitsAtOcc * activeScn.initCostMan : Infinity;
      let affordableUnits = (activeScn.initCostMan > 0 && budgetMan > 0) ? Math.floor(budgetMan / activeScn.initCostMan) : 0;
      const cappedUnits = Boolean(custom && capEnabled && affordableUnits > custom.candidateUnits);
      if (cappedUnits) affordableUnits = custom.candidateUnits;
      const reqOccAtBudget = affordableUnits > 0 ? (goalTarget / (affordableUnits * perUnitAt100)) * 100 : Infinity;

      const warnings = [];
      if (occRate <= 0) warnings.push('기준 가동률이 0%이므로 필요 호수를 산출할 수 없습니다.');
      if (reqOccAtBudget > 100) warnings.push(`필요 가동률(${Number.isFinite(reqOccAtBudget) ? LP.fmtDec(reqOccAtBudget, 1) + '%' : '산출 불가'})이 이론 상한(100%)을 초과합니다.`);
      else if (reqOccAtBudget > 85) warnings.push(`필요 가동률(${LP.fmtDec(reqOccAtBudget, 1)}%)이 검토 기준 상한(85%)을 초과합니다.`);
      if (custom && Number.isFinite(reqUnitsAtOcc) && reqUnitsAtOcc > custom.candidateUnits) {
        warnings.push(`필요 최소 호수(${LP.fmt(reqUnitsAtOcc)}호)가 보유 후보주택(${LP.fmt(custom.candidateUnits)}동)을 초과합니다.`);
      }

      const unitLbl = goalType === 'monthlyStay' ? '명/월' : (goalType === 'visits' ? '회/년' : '명');
      const unitsLine = Number.isFinite(reqUnitsAtOcc)
        ? `최소 <strong>${LP.fmt(reqUnitsAtOcc)}호</strong> 필요 (예상 초기비 <strong>${LP.fmtMoney(reqInitBudgetMan)}</strong>)`
        : '<strong>산출 불가 (가동률 1% 이상 필요)</strong>';
      outBox.innerHTML = `
        <div>• <strong>기준 가동률(${occRate}%) 유지 시:</strong> 목표(${LP.fmt(goalTarget)}${unitLbl}) 달성에 ${unitsLine}</div>
        <div style="margin-top:5px;">• <strong>현재 예산(${LP.fmtMoney(budgetMan)} → ${LP.fmt(affordableUnits)}호${cappedUnits ? ' · 후보상한' : ''}) 기준:</strong> 필요 최소 가동률 <strong>${Number.isFinite(reqOccAtBudget) ? LP.fmtDec(reqOccAtBudget, 1) + '%' : '산출 불가'}</strong></div>
        ${warnings.length ? `<div class="notice-danger" style="margin-top:8px;"><strong>[주의]</strong> ${warnings.join(' ')}</div>` : '<div style="margin-top:6px;color:#556b2f;font-weight:700;">※ 검토 기준 상한(85%) 및 예산 범위 내에서 사전검토 가능한 수준입니다.</div>'}
      `;
      return { goalType, goalTarget, reqUnitsAtOcc, reqOccAtBudget, warnings };
    }

    function readChecks() {
      return {
        housingSecured: el('chkHousing').checked, ownerConsent: el('chkConsent').checked,
        safetyCheck: el('chkSafety').checked, legalPermits: el('chkLegal').checked,
        operatorReady: el('chkOperator').checked, opBudgetReady: el('chkOpBudget').checked
      };
    }

    function runSimulation() {
      const code = el('simRegionSelect').value, region = regions[code];
      if (!region) return;
      const monthKey = el('simMonthSelect').value, activeKey = el('scenarioSelect').value;
      const costMode = el('costMode').value, rawUnits = Number(el('inputUnits').value);
      const budgetMan = Number(el('budget').value), occRate = Number(el('occRate').value);
      const perVisitSpendMan = Number(el('perVisitSpendMan').value), capEnabled = el('capCandidateCheck').checked;
      const scenarios = readScenariosFromUI(), activeScn = scenarios[activeKey];
      const custom = LP.getCustomForRegion(code), checks = readChecks();

      el('budgetWrap').style.display = costMode === 'budget' ? 'flex' : 'none';
      el('unitsWrap').style.display = costMode === 'budget' ? 'none' : 'flex';
      if (el('budgetHumanHint')) {
        el('budgetHumanHint').textContent = (Number.isFinite(budgetMan) && budgetMan >= 0) ? `= ${LP.fmtMoney(budgetMan)}` : '= 올바른 숫자를 입력하세요';
      }
      const occDays = Math.round(365 * occRate / 100);
      el('occRateVal').textContent = `${occRate}% (연 약 ${occDays}일 운영)`;
      el('occExplain').textContent = `1개소당 연 약 ${occDays}일 운영 · 보수(${Math.max(0, occRate - 10)}%) · 기준(${occRate}%) · 낙관(${Math.min(100, occRate + 10)}%) 비교`;

      const diag = LP.diagnoseRegion(region, regions);
      const lp = region.living_pop[monthKey] || region.living_pop.avg;
      const spendPart = Number.isFinite(lp?.spend_per_person)
        ? `월간 카드소비 ${LP.fmtWonAsMan(lp.spend_per_person, 2)}`
        : '2026.10 신규지정 (생활인구 집계 예정)';
      el('simDiagBanner').innerHTML =
        `${LP.certBadge('official')} <strong>${LP.escapeHtml(region.full_name)}</strong> (${LP.escapeHtml(diag.typeLabel)} · 기저 수요 1차 추천: <strong>${LP.escapeHtml(diag.recommendedText)}</strong> · ${spendPart})<br>` +
        `<span style="color:#5c634d;font-size:12.5px;">${LP.certBadge('assumed')} 기저 수요 기반 1차 추천과 현재 예산·단가 기준 시뮬레이션 효율은 3-2단계 표에서 병렬 검증됩니다.</span>`;
      ['A', 'B', 'C'].forEach(k => { if (el(`altRecBadge${k}`)) el(`altRecBadge${k}`).style.display = k === diag.recommendedKey ? 'inline-block' : 'none'; });

      const showErr = msg => { el('simErrorBox').style.display = 'block'; el('simErrorBox').textContent = msg; };
      if (!Number.isFinite(perVisitSpendMan) || perVisitSpendMan < 0) return showErr('1회 방문당 추정 소비액은 0 이상의 숫자여야 합니다.');
      if (!['A', 'B', 'C'].every(k => Number.isFinite(scenarios[k].initCostMan) && scenarios[k].initCostMan > 0 && Number.isFinite(scenarios[k].opCostMan) && scenarios[k].opCostMan >= 0)) {
        return showErr('모든 대안(A·B·C)의 초기 전환비는 0보다 커야 하며, 연 운영비는 0 이상이어야 합니다.');
      }
      if (!Number.isFinite(activeScn.monthlyVisitorsPerUnit) || activeScn.monthlyVisitorsPerUnit < 0 ||
          !Number.isFinite(activeScn.residentGainPerUnit) || activeScn.residentGainPerUnit < 0 ||
          !Number.isFinite(activeScn.spendMultiplier) || activeScn.spendMultiplier <= 0) {
        return showErr('고급 설정의 방문·정착 계수는 0 이상, 소비 승수는 0보다 커야 합니다.');
      }
      const activeCalc = computeUnits(activeScn, costMode, rawUnits, budgetMan, custom, capEnabled);
      if (!activeCalc.valid) return showErr(costMode === 'budget' ? '0 이상의 투입 예산과 0보다 큰 초기비를 입력하세요.' : '전환 호수는 1 이상의 정수를 입력하세요.');
      el('simErrorBox').style.display = 'none';

      ['A', 'B', 'C'].forEach(k => {
        const p = scenarios[k], c = computeUnits(p, costMode, rawUnits, budgetMan, custom, capEnabled);
        const u = c.valid ? c.units : 0, initM = u * p.initCostMan, opM = u * p.opCostMan, fiveYrM = initM + opM * 5;
        const remTxt = costMode === 'budget' ? ` · 잔액 ${LP.fmtMoney(c.budgetRemainderMan)}` : '';
        if (el(`altSum${k}`)) el(`altSum${k}`).innerHTML = `전환 <strong>${LP.fmt(u)}호</strong>${remTxt}<br>초기 ${LP.fmtMoney(initM)} · <strong>5년 재정부담 ${LP.fmtMoney(fiveYrM)}</strong>`;
      });

      const units = activeCalc.units, initTotalMan = units * activeScn.initCostMan;
      const opTotalMan = units * activeScn.opCostMan, fiveYearTotalMan = initTotalMan + opTotalMan * 5;
      const rows = LP.estimateRows(activeScn, units, occRate, perVisitSpendMan), baseRow = rows[1];

      if (el('stickySummaryText')) {
        const bTxt = costMode === 'budget' ? `예산 ${LP.fmtMoney(budgetMan)}` : `규모 ${LP.fmt(units)}호`;
        el('stickySummaryText').innerHTML =
          `<button type="button" id="stickyRegionBtn" class="sticky-region-btn" title="클릭하여 시뮬레이션 대상 지자체 변경">지역: ${LP.escapeHtml(region.full_name)} ▾</button>` +
          `<span>${bTxt} · <strong>${LP.escapeHtml(activeScn.short)}</strong> (${LP.fmt(units)}호 · 가동률 ${occRate}%) · 5년 재정부담 <strong style="color:#556b2f;">${LP.fmtMoney(fiveYearTotalMan)}</strong></span>`;
        if (el('stickyRegionBtn')) el('stickyRegionBtn').addEventListener('click', () => LP.openRegionPicker());
      }

      // Prevent units:0 trap in budget mode (preserve previous positive units for units mode)
      const safeStoredUnits = costMode === 'units' ? rawUnits : Math.max(1, state.units || 10);
      state = LP.setState({
        regionCode: code, monthKey, scenarioKey: activeKey, costMode,
        units: safeStoredUnits, budgetMan, occRate, perVisitSpendMan,
        capToCandidate: capEnabled, feasibilityChecks: checks, scenarios
      });
      syncCustomBanner();

      const pctUnocc = region.unoccupied_housing > 0 ? ((units / region.unoccupied_housing) * 100).toFixed(2) : '—';
      const capNote = activeCalc.capped ? ` [후보주택 ${LP.fmt(custom.candidateUnits)}동 상한 적용]` : '';
      const remNote = costMode === 'budget' ? ` · 잔액 ${LP.fmtMoney(activeCalc.budgetRemainderMan)}` : '';
      const capWarn = baseRow.capacityWarn ? ` ※ 주의: 연간 방문이 ${activeScn.capacityLabel}의 2배를 초과합니다.` : '';
      const costNoteText = `[${activeScn.name}] ${LP.fmt(units)}호(미거주 대비 ${pctUnocc}%)${remNote} · 초기 ${LP.fmtMoney(initTotalMan)} + 연운영 ${LP.fmtMoney(opTotalMan)} → 5년 누적 재정부담 ${LP.fmtMoney(fiveYearTotalMan)} (물가·할인율 미반영)${capNote}${capWarn}`;
      el('costNote').textContent = costNoteText;

      if (el('simInsightBox')) {
        const stayPart = `체류인구 <strong>월 +${LP.fmt(baseRow.monthlyStay)}명</strong>(연 ${LP.fmt(baseRow.visits)}회)`;
        const settlePart = baseRow.settlers > 0 ? ` · 신규 정착 <strong>+${LP.fmt(baseRow.settlers)}명</strong>` : ' · 정착은 0명(체류 특화)';
        el('simInsightBox').innerHTML = `<strong>결과 한줄 해석:</strong> ${LP.escapeHtml(region.sigungu_name)}에 <strong>${LP.escapeHtml(activeScn.name)} ${LP.fmt(units)}호</strong> 추진 시 5년 재정부담은 <strong>${LP.fmtMoney(fiveYearTotalMan)}</strong>이며, 기준 가동률(${occRate}%)에서 ${stayPart}${settlePart}의 <strong>생활인구 확대</strong>가 예상됩니다.`;
      }

      el('resUnitsLabel').innerHTML = `<span>전환 규모 · ${LP.escapeHtml(activeScn.capacityLabel)}</span> ${LP.certBadge('calc')}`;
      el('resUnits').textContent = `${LP.fmt(units)}호`;
      el('resUnitsSub').textContent = `${LP.fmt(baseRow.activeDays)} ${activeScn.capacityUnit} (가동률 ${occRate}%)`;
      el('resFiscal').textContent = LP.fmtMoney(fiveYearTotalMan);
      el('resFiscalSub').textContent = `초기 ${LP.fmtMoney(initTotalMan)} + 5년 운영 ${LP.fmtMoney(opTotalMan * 5)}`;
      el('resVisits').textContent = `체류 월 +${LP.fmt(baseRow.monthlyStay)}명`;
      el('resVisitsSub').textContent = `연 ${LP.fmt(baseRow.visits)}회 (보수 ${LP.fmt(rows[0].monthlyStay)} ~ 낙관 ${LP.fmt(rows[2].monthlyStay)}명/월) · 정착 +${LP.fmt(baseRow.settlers)}명`;
      el('resSpend').textContent = LP.fmtMoney(baseRow.spendMan);
      el('resEfficiency').textContent = '체류 관련 소비 추정 (순증 소비·투자수익률 아님)';

      el('compareModeBadge').textContent = costMode === 'budget' ? `동일 예산(${LP.fmtMoney(budgetMan)}) 기준` : `동일 규모(${LP.fmt(rawUnits)}호) 기준`;
      const compList = ['A', 'B', 'C'].map(k => {
        const p = scenarios[k], c = computeUnits(p, costMode, rawUnits, budgetMan, custom, capEnabled);
        const u = c.valid ? c.units : 0, initM = u * p.initCostMan, opM = u * p.opCostMan, fiveM = initM + opM * 5;
        const mid = LP.estimateRows(p, u, occRate, perVisitSpendMan)[1];
        const execPct = (costMode === 'budget' && budgetMan > 0) ? Math.round((initM / budgetMan) * 100) : 100;
        const perEokVisits = initM > 0 ? Math.round(mid.visits / (initM / 10000)) : 0;
        const perEokSpend = initM > 0 ? Math.round(mid.spendMan / (initM / 10000)) : 0;
        return { k, p, c, u, initM, opM, fiveM, mid, execPct, perEokVisits, perEokSpend };
      });

      // Dynamic trade-off summary & Pareto dominance check
      const bestSpend = [...compList].sort((a, b) => b.mid.spendMan - a.mid.spendMan)[0];
      const bestEff = [...compList].sort((a, b) => b.perEokSpend - a.perEokSpend)[0];
      const bestSettle = [...compList].sort((a, b) => b.mid.settlers - a.mid.settlers)[0];
      if (el('compareSummaryBox')) {
        el('compareSummaryBox').innerHTML =
          `<strong>[현재 예산·가정 시뮬레이션 우위 요약]</strong> ` +
          `체류소비 최다: <strong>${LP.escapeHtml(bestSpend.p.short)}</strong> (${LP.fmtMoney(bestSpend.mid.spendMan)}) · ` +
          `초기비 1억당 소비효율 1위: <strong>${LP.escapeHtml(bestEff.p.short)}</strong> (${LP.fmtMoney(bestEff.perEokSpend)}/억) · ` +
          `신규 정착 최다: <strong>${LP.escapeHtml(bestSettle.p.short)}</strong> (+${LP.fmt(bestSettle.mid.settlers)}명)<br>` +
          `<span style="color:#5c634d;font-size:12.2px;">※ 기저 수요 1차 추천(<strong>${LP.escapeHtml(scenarios[diag.recommendedKey]?.short || diag.recommendedKey)}</strong>)은 지역 체류·소멸 지표 기반이며, 실제 사업 선택 시 아래 투입 1억당 효율과 정착·소비 트레이드오프를 함께 검토하세요.</span>`;
      }

      const recItem = compList.find(x => x.k === diag.recommendedKey);
      const dominators = recItem ? compList.filter(o =>
        o.k !== recItem.k && o.u > 0 &&
        o.initM <= recItem.initM && o.fiveM <= recItem.fiveM &&
        o.mid.visits >= recItem.mid.visits && o.mid.spendMan >= recItem.mid.spendMan && o.mid.settlers >= recItem.mid.settlers &&
        (o.initM < recItem.initM || o.fiveM < recItem.fiveM || o.mid.visits > recItem.mid.visits || o.mid.spendMan > recItem.mid.spendMan || o.mid.settlers > recItem.mid.settlers)
      ) : [];
      if (el('paretoWarnBox')) {
        if (dominators.length) {
          el('paretoWarnBox').style.display = 'block';
          el('paretoWarnBox').innerHTML =
            `<strong>[파레토 열위 재검토 알림]</strong> 현재 입력된 단가·가정에서는 기저 수요 1차 추천(<strong>${LP.escapeHtml(recItem.p.short)}</strong>)보다 ` +
            `<strong>${dominators.map(d => LP.escapeHtml(d.p.short)).join(', ')}</strong>이(가) 더 적거나 같은 비용으로 동등 이상의 체류·소비·정착 효과를 냅니다. 단가·소비승수 또는 대안 선택을 재검토하세요.`;
        } else {
          el('paretoWarnBox').style.display = 'none';
        }
      }

      el('compareAllBody').innerHTML = compList.map(({ k, p, c, u, initM, opM, fiveM, mid, execPct, perEokVisits, perEokSpend }) => `
        <tr class="${k === activeKey ? 'row-highlight' : ''}">
          <td><strong>${LP.escapeHtml(p.short)}</strong> <span class="badge badge-earth">${LP.escapeHtml(p.focusTag || '')}</span> ${k === diag.recommendedKey ? '<span class="badge badge-accent">1차 추천</span>' : ''}<br><small style="color:#5c634d;">초기 ${LP.fmtMoney(p.initCostMan)} · 연운영 ${LP.fmtMoney(p.opCostMan)} · 승수 ${p.spendMultiplier.toFixed(2)}배</small></td>
          <td class="num">${LP.fmt(u)}호${costMode === 'budget' ? `<br><small style="color:#5c634d;">집행 ${execPct}% · 잔액 ${LP.fmtMoney(c.budgetRemainderMan)}</small>` : ''}</td>
          <td class="num">${LP.fmtMoney(initM)}<br><small style="color:#5c634d;">연운영 ${LP.fmtMoney(opM)}</small></td>
          <td class="num"><strong>${LP.fmtMoney(fiveM)}</strong></td>
          <td class="num"><strong>월 +${LP.fmt(mid.monthlyStay)}명</strong><br><small style="color:#5c634d;">연 ${LP.fmt(mid.visits)}회</small></td>
          <td class="num"><strong>+${LP.fmt(mid.settlers)}명</strong></td>
          <td class="num"><strong>${LP.fmtMoney(mid.spendMan)}</strong></td>
          <td class="num"><strong>${LP.fmtMoney(perEokSpend)}/억</strong><br><small style="color:#5c634d;">연 ${LP.fmt(perEokVisits)}회/억</small></td>
        </tr>`).join('');

      el('sensCapHeader').textContent = activeScn.capacityLabel;
      el('sensitivityBody').innerHTML = rows.map((r, i) => `
        <tr class="${i === 1 ? 'row-highlight' : ''}">
          <td>${r.label}</td><td class="num">${r.occ}%</td>
          <td class="num">${LP.fmt(r.activeDays)} ${activeScn.capacityUnit}</td>
          <td class="num">월 +${LP.fmt(r.monthlyStay)}명 <small style="color:#5c634d;">(연 ${LP.fmt(r.visits)}회)</small></td>
          <td class="num">+${LP.fmt(r.settlers)}명</td>
          <td class="num">${LP.fmtMoney(r.spendMan)}</td>
        </tr>`).join('');

      const chartSvg = CH.renderSensitivityBarChart(el('simChartBox'), rows);
      const goalSeekRes = runGoalSeek(activeScn, occRate, costMode === 'budget' ? budgetMan : initTotalMan, custom, capEnabled);
      const hasBudgetIssue = units === 0 || (costMode === 'budget' && budgetMan < activeScn.initCostMan);
      const feas = LP.evaluateFeasibilityStatus(checks, hasBudgetIssue);
      el('feasibilityStatusBox').innerHTML =
        `<span class="badge ${feas.cls}" style="font-size:13px;padding:4px 12px;">사전검토 상태: ${LP.escapeHtml(feas.label)}</span> ` +
        `<span style="margin-left:8px;font-size:13.5px;">${LP.escapeHtml(feas.action)}</span>`;

      try {
        localStorage.setItem('localPivot_lastSim_v5', JSON.stringify({
          regionCode: code, regionName: region.full_name, sigunguName: region.sigungu_name, monthKey,
          scenarioKey: activeKey, scenarioName: activeScn.name, scenarioParams: activeScn,
          costMode, units, budgetRemainderMan: activeCalc.budgetRemainderMan,
          initCostMan: activeScn.initCostMan, opCostMan: activeScn.opCostMan,
          initTotalMan, opTotalMan, fiveYearTotalMan, budgetMan, occRate, perVisitSpendMan,
          capToCandidate: capEnabled, rows, costNote: costNoteText, diagnosis: diag,
          goalSeek: goalSeekRes, feasibility: { checks, status: feas }, customData: custom, chartSvg
        }));
      } catch {}
    }

    const debouncedRun = LP.debounce(runSimulation, 100);

    try {
      regions = await LP.fetchCachedJSON('data/regions_89_master.json');
      fillRegionSelect(el('simRegionSelect'), regions);
      el('simRegionSelect').value = regions[state.regionCode] ? state.regionCode : '43800';
      el('simMonthSelect').value = state.monthKey || 'avg';
      el('scenarioSelect').value = state.scenarioKey || 'A';
      el('costMode').value = state.costMode || 'budget';
      el('inputUnits').value = Math.max(1, state.units || 10);
      el('budget').value = state.budgetMan ?? 80000;
      el('occRate').value = state.occRate ?? 55;
      el('perVisitSpendMan').value = state.perVisitSpendMan ?? 5.0;
      el('capCandidateCheck').checked = Boolean(state.capToCandidate);
      const fc = state.feasibilityChecks || {};
      el('chkHousing').checked = Boolean(fc.housingSecured); el('chkConsent').checked = Boolean(fc.ownerConsent);
      el('chkSafety').checked = Boolean(fc.safetyCheck); el('chkLegal').checked = Boolean(fc.legalPermits);
      el('chkOperator').checked = Boolean(fc.operatorReady); el('chkOpBudget').checked = Boolean(fc.opBudgetReady);

      ['A', 'B', 'C'].forEach(k => {
        el(`initCost${k}`).value = state.scenarios[k].initCostMan;
        el(`opCost${k}`).value = state.scenarios[k].opCostMan;
        const card = el(`altCard${k}`);
        if (card) {
          card.style.cursor = 'pointer';
          card.addEventListener('click', e => { if (!e.target.closest('input[type="number"], button')) selectActiveScenario(k); });
        }
      });

      ['simRegionSelect', 'simMonthSelect', 'costMode', 'capCandidateCheck', 'goalType',
       'chkHousing', 'chkConsent', 'chkSafety', 'chkLegal', 'chkOperator', 'chkOpBudget'].forEach(id => el(id).addEventListener('change', runSimulation));
      el('scenarioSelect').addEventListener('change', () => selectActiveScenario(el('scenarioSelect').value));
      ['inputUnits', 'budget', 'occRate', 'perVisitSpendMan', 'initCostA', 'opCostA', 'initCostB', 'opCostB', 'initCostC', 'opCostC', 'paramMonthlyVisits', 'paramResidentGain', 'paramSpendMult', 'goalTarget']
        .forEach(id => el(id).addEventListener('input', debouncedRun));

      document.querySelectorAll('.quick-preset-btn').forEach(btn => btn.addEventListener('click', () => {
        el('costMode').value = btn.dataset.mode;
        if (btn.dataset.mode === 'units') el('inputUnits').value = btn.dataset.val;
        else el('budget').value = btn.dataset.val;
        runSimulation();
      }));
      document.querySelectorAll('.preset-c-btn').forEach(btn => btn.addEventListener('click', e => {
        e.stopPropagation(); el('initCostC').value = btn.dataset.cost; selectActiveScenario('C');
      }));

      const fullReset = () => {
        LP.setCustomData(null);
        el('uploadErrorBox').style.display = 'none';
        const defScn = JSON.parse(JSON.stringify(LP.DEFAULT_SCENARIOS)), defSt = LP.DEFAULT_STATE;
        ['A', 'B', 'C'].forEach(k => { el(`initCost${k}`).value = defScn[k].initCostMan; el(`opCost${k}`).value = defScn[k].opCostMan; });
        el('costMode').value = defSt.costMode; el('budget').value = defSt.budgetMan; el('inputUnits').value = defSt.units;
        el('occRate').value = defSt.occRate; el('perVisitSpendMan').value = defSt.perVisitSpendMan; el('capCandidateCheck').checked = defSt.capToCandidate;
        ['chkHousing', 'chkConsent', 'chkSafety', 'chkLegal', 'chkOperator', 'chkOpBudget'].forEach(id => { el(id).checked = false; });
        LP.setState({ scenarios: defScn, costMode: defSt.costMode, budgetMan: defSt.budgetMan, units: defSt.units, occRate: defSt.occRate, perVisitSpendMan: defSt.perVisitSpendMan, capToCandidate: defSt.capToCandidate, feasibilityChecks: { ...defSt.feasibilityChecks } });
        syncScenarioDetailInputs(el('scenarioSelect').value);
        syncCustomBanner(); runSimulation();
      };
      el('resetParamsBtn').addEventListener('click', fullReset);
      el('resetCustomBtn').addEventListener('click', fullReset);

      el('csvRowSelect').addEventListener('change', e => {
        const cur = LP.getCustomData();
        if (!cur || !cur.allRows) return;
        const idx = Number(e.target.value), chosen = cur.allRows[idx];
        if (!chosen) return;
        const updated = { ...chosen, allRows: cur.allRows, selectedIndex: idx };
        LP.setCustomData(updated); applyCustomToInputs(updated);
      });

      el('downloadTemplateBtn').addEventListener('click', () => UP.downloadTemplate());
      if (el('loadSampleCsvBtn')) {
        el('loadSampleCsvBtn').addEventListener('click', () => {
          el('uploadErrorBox').style.display = 'none';
          const sampleCsv = [
            '지역명,확정_후보주택_동수,호당_실제전환비_만원,투입예산_만원,실측_가동률_퍼센트,대안A_초기비_만원,대안B_초기비_만원,대안C_초기비_만원',
            '충청북도 단양군,15,6500,100000,60,8000,9000,6000',
            '전라남도 고흥군,12,7000,80000,55,7500,8500,6500'
          ].join('\n');
          const res = UP.parseCSV(sampleCsv, regions, true);
          if (res.ok) { LP.setCustomData(res.activeRow); applyCustomToInputs(res.activeRow); }
        });
      }

      const fileInput = el('csvFileInput'), dropzone = el('csvDropzone');
      const processUpload = file => {
        el('uploadErrorBox').style.display = 'none';
        UP.handleFile(file, regions, data => applyCustomToInputs(data), errors => {
          el('uploadErrorBox').style.display = 'block';
          el('uploadErrorBox').innerHTML = `<strong>업로드 검증 오류:</strong><ul style="margin:4px 0 0;padding-left:18px;">${errors.map(x => `<li>${LP.escapeHtml(x)}</li>`).join('')}</ul>`;
        });
      };
      dropzone.addEventListener('click', () => fileInput.click());
      dropzone.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
      dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('dragover'); });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
      dropzone.addEventListener('drop', e => { e.preventDefault(); dropzone.classList.remove('dragover'); if (e.dataTransfer.files[0]) processUpload(e.dataTransfer.files[0]); });
      fileInput.addEventListener('change', e => { if (e.target.files[0]) processUpload(e.target.files[0]); fileInput.value = ''; });

      const setSimStep = stepNum => {
        const target = String(stepNum);
        document.querySelectorAll('.sim-step-btn').forEach(b => {
          const act = b.dataset.step === target; b.classList.toggle('active', act); b.setAttribute('aria-selected', act ? 'true' : 'false');
        });
        document.querySelectorAll('.sim-step-panel').forEach(p => p.classList.toggle('active', p.id === `simStep${target}`));
        if (target === '2') setTimeout(() => CH.resizeAll(), 40);
      };
      document.querySelectorAll('.sim-step-btn, .sim-goto-btn').forEach(b => b.addEventListener('click', () => {
        setSimStep(b.dataset.step); window.scrollTo({ top: 140, behavior: 'smooth' });
      }));
      window.addEventListener('lp:unit-change', () => { syncCustomBanner(); runSimulation(); });
      window.addEventListener('lp:region-change', (e) => {
        const nextCd = e.detail?.regionCode;
        if (nextCd && regions[nextCd]) {
          el('simRegionSelect').value = nextCd;
          state = LP.setState({ regionCode: nextCd });
          syncCustomBanner();
          runSimulation();
        }
      });

      syncCustomBanner();
      selectActiveScenario(state.scenarioKey || 'A');
    } catch (err) {
      if (el('simErrorBox')) { el('simErrorBox').style.display = 'block'; el('simErrorBox').textContent = `초기화 오류: ${err.message}`; }
      console.error(err);
    }
  }

  /* ==================== 4. 보고서 출력 (report.html) ==================== */
  async function initReportPage() {
    LP.initChrome(false);
    let regions = {}, sim = null;

    function loadSimSnapshot() {
      const st = LP.getState();
      const r = regions[st.regionCode] || regions['43800'];
      if (!r) return null;
      const custom = LP.getCustomForRegion(r.adm_cd);
      const activeKey = st.scenarioKey || 'A';
      const scn = st.scenarios[activeKey] || st.scenarios.A;
      try {
        const raw = localStorage.getItem('localPivot_lastSim_v5');
        if (raw) {
          const snap = JSON.parse(raw);
          const sameCustom = Boolean(snap.customData) === Boolean(custom) && (!custom || (
            snap.customData.regionName === custom.regionName &&
            snap.customData.candidateUnits === custom.candidateUnits &&
            snap.customData.budgetMan === custom.budgetMan &&
            snap.customData.occRate === custom.occRate &&
            Boolean(snap.customData.isSample) === Boolean(custom.isSample)
          ));
          const sameChecks = JSON.stringify(snap.feasibility?.checks || {}) === JSON.stringify(st.feasibilityChecks || {});
          if (snap.regionCode === r.adm_cd && snap.monthKey === st.monthKey && snap.scenarioKey === activeKey &&
              snap.costMode === st.costMode && snap.budgetMan === st.budgetMan && snap.occRate === st.occRate &&
              snap.perVisitSpendMan === st.perVisitSpendMan && snap.initCostMan === scn.initCostMan &&
              snap.opCostMan === scn.opCostMan && Boolean(snap.capToCandidate) === Boolean(st.capToCandidate) &&
              (st.costMode !== 'units' || snap.units === st.units) && sameCustom && sameChecks) {
            return snap;
          }
        }
      } catch {}
      let units = st.costMode === 'budget' && scn.initCostMan > 0 ? Math.floor(st.budgetMan / scn.initCostMan) : Math.max(1, st.units || 10);
      if (custom && st.capToCandidate && units > custom.candidateUnits) units = custom.candidateUnits;
      const budgetRemainderMan = st.costMode === 'budget' ? Math.max(0, st.budgetMan - units * scn.initCostMan) : 0;
      const rows = LP.estimateRows(scn, units, st.occRate, st.perVisitSpendMan);
      const initTotalMan = units * scn.initCostMan, opCostSafe = Math.max(0, Number(scn.opCostMan) || 0);
      const opTotalMan = units * opCostSafe, fiveYearTotalMan = initTotalMan + opTotalMan * 5;
      const diag = LP.diagnoseRegion(r, regions);
      const feasStatus = LP.evaluateFeasibilityStatus(st.feasibilityChecks, units === 0 || (st.costMode === 'budget' && st.budgetMan < scn.initCostMan));
      return {
        regionCode: r.adm_cd, regionName: r.full_name, sigunguName: r.sigungu_name, monthKey: st.monthKey,
        scenarioKey: scn.key, scenarioName: scn.name, scenarioParams: scn, costMode: st.costMode,
        units, budgetRemainderMan, initCostMan: scn.initCostMan, opCostMan: opCostSafe,
        initTotalMan, opTotalMan, fiveYearTotalMan, budgetMan: st.budgetMan, occRate: st.occRate,
        perVisitSpendMan: st.perVisitSpendMan, capToCandidate: st.capToCandidate, rows, diagnosis: diag,
        feasibility: { checks: st.feasibilityChecks, status: feasStatus }, customData: custom, chartSvg: null
      };
    }

    function getChartSvg() {
      const tmp = document.createElement('div');
      return CH.renderSensitivityBarChart(tmp, sim.rows);
    }

    function renderBriefing() {
      sim = loadSimSnapshot();
      if (!sim) return;
      const region = regions[sim.regionCode], lp = region.living_pop[sim.monthKey] || region.living_pop.avg;
      const scn = sim.scenarioParams, period = LP.periodLabel(sim.monthKey);
      const dataSourceMode = sim.customData
        ? (sim.customData.isSample ? `[예시] 샘플 데이터 체험 (${LP.escapeHtml(sim.customData.regionName)})` : `[실측] 자체 CSV 반영 (${LP.escapeHtml(sim.customData.regionName)})`)
        : '[공식·가정] 공개자료 및 예시 가정값 기준';
      const feas = sim.feasibility?.status || LP.evaluateFeasibilityStatus({}, false);
      const unitModeText = (LP.getState().moneyUnitMode || 'auto') === 'man' ? '만 원 기준' : '억·만 원 자동 표기';

      el('briefHeaderMeta').innerHTML =
        `대상지: <strong>${LP.escapeHtml(sim.regionName)}</strong> &nbsp;|&nbsp; 대안: <strong>${LP.escapeHtml(sim.scenarioName)}</strong> &nbsp;|&nbsp; ` +
        `<span class="badge ${sim.customData ? 'badge-earth' : 'badge-accent'}">${dataSourceMode}</span> &nbsp;` +
        `<span class="badge ${feas.cls}">사전검토: ${LP.escapeHtml(feas.label)}</span>`;
      if (el('sec02Title')) el('sec02Title').innerHTML = `02. 사업 개요 및 5년 재정부담 검토 (${unitModeText}) ${LP.certBadge('calc')}`;

      const extDesc = Number.isFinite(region.extinction_index)
        ? `${LP.fmtDec(region.extinction_index, 4)}(${region.extinction_class}, 2026.11)`
        : `${region.extinction_class}(2026.10 신규지정 · 세부지수 집계 예정)`;
      const stayDesc = Number.isFinite(lp?.stay_pop)
        ? `${period} 기준 체류인구는 ${LP.fmt(lp.stay_pop)}명(공식 체류배수 ${LP.fmtDec(lp.stay_ratio, 2)}배), 평균 체류시간 ${LP.fmtDec(lp.avg_stay_hours, 2)}시간, 월간 1인당 카드소비액은 ${LP.fmtWonAsMan(lp.spend_per_person, 2)}입니다.`
        : `${period} 기준 주민등록인구는 ${LP.fmt(lp?.resident_pop)}명이며, 2026.10 신규지정 지역으로 생활인구·체류소비 세부 수치는 차기 공표 반영 예정입니다.`;
      el('sec01Text').textContent =
        `[공식] ${region.full_name}의 소멸위험지수는 ${extDesc}, 통계청 미거주주택은 ${LP.fmt(region.unoccupied_housing)}호(${LP.fmtDec(region.unoccupied_rate, 2)}%, 2025)입니다. ${stayDesc}` +
        (sim.diagnosis ? ` 92개 상대 진단 유형은 '${sim.diagnosis.typeLabel}'입니다.` : '');

      el('sec02Text').textContent =
        `[산출·가정] 검토 대안은 '${sim.scenarioName}'이며 ${sim.costMode === 'budget' ? `동일 예산(${LP.fmtMoney(sim.budgetMan)}) 기준` : '전환 호수 기준'} ${LP.fmt(sim.units)}호 전환을 가정했습니다. 초기 전환비 ${LP.fmtMoney(sim.initTotalMan)}(호당 ${LP.fmtMoney(sim.initCostMan)}) + 연간 운영비 ${LP.fmtMoney(sim.opTotalMan)} → 5년 단순 누적 재정부담 ${LP.fmtMoney(sim.fiveYearTotalMan)}(물가·할인율 미반영).`;

      el('briefCapHeader').textContent = scn.capacityLabel;
      el('briefSensBody').innerHTML = sim.rows.map((r, i) => `
        <tr class="${i === 1 ? 'row-highlight' : ''}">
          <td>${r.label}</td><td class="num">${r.occ}%</td>
          <td class="num">${LP.fmt(r.activeDays)} ${scn.capacityUnit}</td>
          <td class="num">월 +${LP.fmt(r.monthlyStay ?? Math.round(r.visits / 12))}명 (연 ${LP.fmt(r.visits)}회)</td>
          <td class="num">+${LP.fmt(r.settlers)}명</td>
          <td class="num">${LP.fmtMoney(r.spendMan)}</td>
        </tr>`).join('');

      el('sec04Text').textContent =
        `[가정] 호당 월 방문 ${scn.monthlyVisitorsPerUnit}회, 호당 정착 ${scn.residentGainPerUnit}명, 1회 방문당 추정 소비액 ${LP.fmtMoney(sim.perVisitSpendMan, 1)}, 소비 승수 ${scn.spendMultiplier}배(전국 공통 가정). 방문 횟수(회)는 중복 포함 연인원이며, 방문 관련 소비 추정액은 순증 소비·투자수익률이 아닙니다. 사전검토 상태('${feas.label}')는 자체 점검 결과이며 공식 인허가·승인이 아닙니다.`;
      el('kpiTargetItem').textContent = `성과관리 지표: ${scn.kpiText}를 사업 전 기준선과 함께 정기 집계`;
    }

    function buildA4ReportHTML() {
      const region = regions[sim.regionCode], lp = region.living_pop[sim.monthKey] || region.living_pop.avg;
      const scn = sim.scenarioParams, feas = sim.feasibility?.status || LP.evaluateFeasibilityStatus({}, false);
      const nowStr = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long', timeStyle: 'short' }).format(new Date());
      const unitLbl = (LP.getState().moneyUnitMode || 'auto') === 'man' ? '만 원' : '억·만 원';
      const dataSourceLine = sim.customData
        ? `${sim.customData.isSample ? '[예시] 샘플 체험' : '[실측] 자체 CSV'} (${LP.escapeHtml(sim.customData.regionName)}, 후보 ${LP.fmt(sim.customData.candidateUnits)}동, 가동률 ${sim.customData.occRate}%)`
        : '[공식·가정] 공개자료 및 전국 공통 예시 가정값 기준';
      const tableRows = sim.rows.map((r, i) => `
        <tr style="${i === 1 ? 'background:#eef2e5;font-weight:bold;' : ''}">
          <td>${r.label}</td><td>${r.occ}%</td><td>${LP.fmt(r.activeDays)} ${LP.escapeHtml(scn.capacityUnit)}</td><td>월 +${LP.fmt(r.monthlyStay ?? Math.round(r.visits / 12))}명 (연 ${LP.fmt(r.visits)}회)</td><td>+${LP.fmt(r.settlers)}명</td><td>${LP.fmtMoney(r.spendMan)}</td>
        </tr>`).join('');
      return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>빈집 재생 시범사업 사전검토 보고서</title>
      <style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:9.2pt/1.46 'Malgun Gothic',sans-serif;color:#252c1b;background:#faf8f2;margin:0}main{max-width:210mm;background:#fff;margin:10px auto;padding:11mm;border:1px solid #ddd8c8}.top-header{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:6px}.approval{border-collapse:collapse;font-size:8.2pt}.approval th,.approval td{border:1px solid #8f967f;padding:2px 9px;text-align:center}.approval td{height:32px;width:50px}h1{font-size:16.5pt;margin:.1em 0 .25em}h2{font-size:10.5pt;color:#556b2f;border-bottom:1.5px solid #556b2f;padding-bottom:2px;margin:.75em 0 .35em}.tag{color:#556b2f;font-weight:800;font-size:8.5pt;margin:0}.meta{font-size:8.8pt;color:#5c634d;border-bottom:1px solid #ddd8c8;padding:3px 0;margin:0 0 4px}ul{padding-left:1.25em;margin:.2em 0 .4em}table.data{width:100%;border-collapse:collapse;margin:5px 0;font-size:8.8pt}table.data th,table.data td{border:1px solid #ddd8c8;padding:4px 6px;text-align:left}table.data th{background:#f3f0e6}.svg-wrap{max-width:440px;margin:6px auto;border:1px solid #ddd8c8;border-radius:6px;padding:4px}.print-bar{text-align:center;margin:10px 0}.print-bar button{background:#556b2f;color:#fff;border:none;padding:8px 18px;border-radius:6px;cursor:pointer;font-weight:bold}@media print{body{background:#fff}main{margin:0;padding:0;border:none;max-width:none}.print-bar{display:none}}</style></head><body>
      <div class="print-bar"><button onclick="window.print()">A4 인쇄 / PDF 저장</button></div><main>
      <div class="top-header"><div><p class="tag">LOCAL PIVOT / 지자체 사전검토 보고서 (단위: ${unitLbl} · 회 · 명)</p><h1>빈집 재생 시범사업 사전검토 보고서</h1></div>
      <table class="approval"><tr><th rowspan="2" style="width:20px;background:#f3f0e6;">결<br>재</th><th style="background:#f3f0e6;">담당</th><th style="background:#f3f0e6;">팀장</th><th style="background:#f3f0e6;">과장</th></tr><tr><td></td><td></td><td></td></tr></table></div>
      <p class="meta">대상지: ${LP.escapeHtml(sim.regionName)} | 대안: ${LP.escapeHtml(sim.scenarioName)} | 사전검토: <strong>${LP.escapeHtml(feas.label)}</strong> | 작성: ${nowStr}</p>
      <p class="meta">데이터 기준: ${dataSourceLine}</p>
      <h2>1. 대상지 현황 [공식]</h2><ul>
        <li>소멸위험지수: ${Number.isFinite(region.extinction_index) ? LP.fmtDec(region.extinction_index, 4) : '집계 예정'} (${LP.escapeHtml(region.extinction_class)}, 2026.11)</li>
        <li>미거주주택: ${LP.fmt(region.unoccupied_housing)}호 (${LP.fmtDec(region.unoccupied_rate, 2)}%, 2025) — 현장 빈집 실태조사 물량과 별도 구분</li>
        <li>체류인구·소비: ${Number.isFinite(lp?.stay_pop) ? `${LP.periodLabel(sim.monthKey)} ${LP.fmt(lp.stay_pop)}명(체류배수 ${LP.fmtDec(lp.stay_ratio, 2)}배 · 체류 ${LP.fmtDec(lp.avg_stay_hours, 2)}시간), 카드소비 ${LP.fmtWonAsMan(lp.spend_per_person, 2)}` : `${LP.periodLabel(sim.monthKey)} 주민등록인구 ${LP.fmt(lp?.resident_pop)}명 (2026.10 신규지정 · 생활인구 세부 수치 차기 공표 반영 예정)`}</li></ul>
      <h2>2. 사업 개요 및 5년 재정부담 [산출·가정]</h2><ul>
        <li>전환 규모: ${LP.fmt(sim.units)}호 (${sim.costMode === 'budget' ? `동일 예산 ${LP.fmtMoney(sim.budgetMan)} 기준 · 잔액 ${LP.fmtMoney(sim.budgetRemainderMan)}` : '호수 직접 입력'})</li>
        <li>재정 추정: 초기 ${LP.fmtMoney(sim.initTotalMan)}(호당 ${LP.fmtMoney(sim.initCostMan)}) + 연운영 ${LP.fmtMoney(sim.opTotalMan)} → <strong>5년 누적 재정부담 ${LP.fmtMoney(sim.fiveYearTotalMan)}</strong> (물가·할인율 미반영)</li></ul>
      <h2>3. 가동률별 생활인구 확대 범위 [가정·산출]</h2>
      <table class="data"><thead><tr><th>구분</th><th>가동률</th><th>${LP.escapeHtml(scn.capacityLabel)}</th><th>체류인구 증가 (명/월 · 연 회)</th><th>신규 정착(명)</th><th>체류 관련 소비 추정</th></tr></thead><tbody>${tableRows}</tbody></table>
      <div class="svg-wrap">${getChartSvg()}</div>
      <h2>4. 적용 가정 및 해석 한계</h2><ul>
        <li>[가정] 호당 월 방문 ${scn.monthlyVisitorsPerUnit}회, 정착 ${scn.residentGainPerUnit}명, 1회 소비 ${LP.fmtMoney(sim.perVisitSpendMan, 1)}, 승수 ${scn.spendMultiplier}배.</li>
        <li>방문(회)은 중복 포함 연인원이며, 소비 추정액은 순증 소비·투자수익률이 아님.</li></ul>
      <h2>5. 착수 전 확인사항 (${LP.escapeHtml(feas.label)})</h2><ul>
        <li>${LP.escapeHtml(feas.action)}</li>
        <li>[필수] 빈집 등급(1~2등급)·소유자 동의(4~7년)·권리관계·법규/인허가·운영주체·성과지표(${LP.escapeHtml(scn.kpiText)})</li></ul></main></body></html>`;
    }

    try {
      regions = await LP.fetchCachedJSON('data/regions_89_master.json');
      LP.renderNavStatus(regions);
      renderBriefing();
      window.addEventListener('lp:unit-change', () => { LP.renderNavStatus(regions); renderBriefing(); });
      window.addEventListener('lp:region-change', () => { LP.renderNavStatus(regions); renderBriefing(); });

      el('copyHwpBtn').addEventListener('click', async () => {
        const scn = sim.scenarioParams, feas = sim.feasibility?.status?.label || '추가 실사 필요';
        const text = [
          `[Local Pivot 빈집 재생 사전검토 요약표]`,
          `대상지\t${sim.regionName}\t검토 대안\t${sim.scenarioName}`,
          `전환 호수\t${LP.fmt(sim.units)}호\t사전검토 상태\t${feas}`,
          `초기 전환비\t${LP.fmtMoney(sim.initTotalMan)}\t연간 운영비\t${LP.fmtMoney(sim.opTotalMan)}`,
          `5년 누적 재정부담\t${LP.fmtMoney(sim.fiveYearTotalMan)}\t기준 가동률\t${sim.occRate}%`, '',
          `구분\t가동률\t${scn.capacityLabel}\t연간 방문(회)\t신규 정착(명)\t방문 관련 소비 추정`,
          ...sim.rows.map(r => `${r.label}\t${r.occ}%\t${LP.fmt(r.activeDays)} ${scn.capacityUnit}\t${LP.fmt(r.visits)}회\t${LP.fmt(r.settlers)}명\t${LP.fmtMoney(r.spendMan)}`),
          '', '※ 본 수치는 [가정] 기반 사전검토 추정치이며 순증 소비·투자수익률을 보장하지 않습니다.'
        ].join('\n');
        try { await navigator.clipboard.writeText(text); el('actionStatus').textContent = '한글(HWP)·엑셀 붙여넣기용 요약 표를 복사했습니다.'; }
        catch { el('actionStatus').textContent = '클립보드 복사가 제한되었습니다. CSV 또는 HTML 저장을 이용하세요.'; }
      });
      el('copyBriefBtn').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText('Local Pivot 정책 브리핑\n\n' + el('briefingContainer').innerText); el('actionStatus').textContent = '브리핑 본문을 복사했습니다.'; }
        catch { el('actionStatus').textContent = '클립보드 복사가 제한되었습니다.'; }
      });
      el('exportCsvBtn').addEventListener('click', () => {
        const scn = sim.scenarioParams, mode = sim.customData ? (sim.customData.isSample ? '예시데이터' : '자체CSV[실측]') : '공개공고[가정]';
        const lines = [['대상지', '사업유형', '데이터기준', '시나리오', '가동률(%)', '전환호수', scn.capacityLabel, '연간방문(회)', '신규정착(명)', '소비추정(만 원)', '5년재정부담(만 원)'].join(',')]
          .concat(sim.rows.map(r => [`"${sim.regionName}"`, `"${sim.scenarioName}"`, mode, r.label, r.occ, sim.units, r.activeDays, r.visits, r.settlers, r.spendMan, sim.fiveYearTotalMan].join(',')));
        const url = URL.createObjectURL(new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
        const a = document.createElement('a'); a.href = url; a.download = `LocalPivot_${sim.sigunguName}_사전검토.csv`; a.click();
        el('actionStatus').textContent = '사전검토 CSV를 저장했습니다.'; setTimeout(() => URL.revokeObjectURL(url), 10000);
      });
      el('printReportBtn').addEventListener('click', () => {
        const url = URL.createObjectURL(new Blob([buildA4ReportHTML()], { type: 'text/html;charset=utf-8' }));
        const tab = window.open(url, '_blank');
        el('actionStatus').textContent = tab ? '새 탭에서 A4 1페이지 보고서를 열었습니다.' : '팝업이 차단되었습니다. HTML 저장을 이용하세요.';
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      });
      el('saveReportBtn').addEventListener('click', () => {
        const url = URL.createObjectURL(new Blob([buildA4ReportHTML()], { type: 'text/html;charset=utf-8' }));
        const a = document.createElement('a'); a.href = url; a.download = `LocalPivot_${sim.sigunguName}_사전검토보고서.html`; a.click();
        el('actionStatus').textContent = 'A4 보고서 HTML 파일을 저장했습니다.'; setTimeout(() => URL.revokeObjectURL(url), 10000);
      });
    } catch (err) {
      if (el('briefHeaderMeta')) el('briefHeaderMeta').innerHTML = `<span class="notice-danger" style="display:inline-block;margin:0;">데이터 로딩 오류: ${LP.escapeHtml(err.message)}</span>`;
      console.error(err);
    }
  }

  /* ==================== 5. 데이터 검증 (audit.html) ==================== */
  async function initAuditPage() {
    LP.initChrome(false);
    const runTime = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'medium' }).format(new Date());

    let regions = {}, pilot = {}, cases = {}, geojson = {}, apiMeta = null, apiLive = null;
    function renderAuditTables() {
      const regKeys = Object.keys(regions), regList = Object.values(regions);
      const newWaveCount = regList.filter(r => r.designated_wave).length;
      const regMissing = regList.filter(r => !r.designated_wave && (r.extinction_index == null || r.unoccupied_housing == null || !r.living_pop?.avg)).length;
      const regAnom = regList.filter(r => (r.extinction_index != null && r.extinction_index <= 0) || r.total_housing <= 0 || r.unoccupied_housing < 0 || r.unoccupied_housing > r.total_housing || (r.living_pop?.avg?.stay_pop != null && r.living_pop.avg.stay_pop < 0)).length;
      const geoTargets = (geojson.features || []).filter(ft => ft.properties?.is_target_89);
      const geoCodes = new Set(geoTargets.map(ft => ft.properties.adm_cd));
      const unmatched = regKeys.filter(cd => !geoCodes.has(cd));
      const pilotCodes = Object.keys(pilot), pilotRows = pilotCodes.reduce((s, k) => s + pilot[k].length, 0);
      const pilotBad = pilotCodes.reduce((s, k) => s + pilot[k].filter(r => r.visitor_person_visits == null || r.visitor_person_visits < 0 || r.nonlocal_spend_thousand_krw < 0).length, 0);

      const apis = apiMeta?.apis || [];
      const allApiOk = apis.length > 0 && apis.every(a => a.status === '연동 성공');
      const someApiOk = apis.some(a => a.status === '연동 성공');
      const apiStatusLabel = allApiOk ? '공공 API 전수 통과' : (someApiOk ? '부분 연동 (스냅샷 유지)' : '스냅샷 기준 (API 키 대기)');

      const checks = [
        { item: '92개 인구감소지역 마스터 (2026.10 신규 3곳 포함)', method: '구조·결측·음수·빈집역전 전수 검사', actual: `${regKeys.length}개 지역 (신규 ${newWaveCount}곳) · 결측 ${regMissing}건 · 이상치 ${regAnom}건`, pass: regKeys.length === 92 && regMissing === 0 && regAnom === 0, status: '구조·범위 검산 통과' },
        { item: '행정구역 지도 결합 (korea_sgg_master.geojson)', method: '92개 행정코드 1:1 매칭 검사', actual: `전체 ${(geojson.features || []).length}개 피처 · 대상 ${geoTargets.length}개 · 미매칭 ${unmatched.length}건`, pass: geoTargets.length === 92 && unmatched.length === 0, status: '지도 결합 검산 통과' },
        { item: '시범 10거점 12개월 시계열 (pilot_3regions_monthly.json)', method: '10×12행 수·결측·음수 검사', actual: `${pilotCodes.length}개 지역 · 총 ${pilotRows}행 · 결측/음수 ${pilotBad}건`, pass: pilotCodes.length === 10 && pilotRows === 120 && pilotBad === 0, status: '구조·범위 검산 통과' },
        { item: '공공 사례 검증집 (public_cases.json)', method: '수록 건수 검사', actual: `공공 사례 ${cases.public_benchmarks.length}건 · 제외 데이터 ${cases.excluded_datasets.length}건`, pass: cases.public_benchmarks.length === 8 && cases.excluded_datasets.length === 4, status: '수록 구조 통과' },
        { item: '보조 공공 Open API 동기화 (TourAPI 4.0 · 건축HUB)', method: 'scripts/sync_public_api.mjs 정적 스냅샷 보조 점검', actual: apiMeta ? `최근 점검 ${apiMeta.last_checked_kst} · ${apis.map(a => `${a.provider}: ${a.status}`).join(' / ')}` : '공식 스냅샷 단독 운용', pass: allApiOk, status: apiStatusLabel }
      ];

      el('auditRunTime').textContent = `검산 실행: ${runTime}`;
      el('integrityCheckBody').innerHTML = checks.map(c => `
        <tr><td><strong>${LP.escapeHtml(c.item)}</strong></td><td>${LP.escapeHtml(c.method)}</td><td>${LP.escapeHtml(c.actual)}</td>
        <td><span class="badge ${c.pass ? 'badge-accent' : 'badge-warn'}">${LP.escapeHtml(c.status)}</span></td></tr>`).join('');

      el('excludedBody').innerHTML = cases.excluded_datasets.map(d => `
        <tr><td><strong>${LP.escapeHtml(d.name)}</strong><br><span class="badge">${LP.escapeHtml(d.code)} · ${LP.fmt(d.rows)}행</span></td>
        <td>${LP.escapeHtml(d.usable)}</td><td>${LP.escapeHtml(d.limitation)}</td><td><span class="badge badge-warn">${LP.escapeHtml(d.decision)}</span></td></tr>`).join('');

      // Always show DEFAULT_SCENARIOS in (기본) column; note user adjustment separately
      const userScn = LP.getState().scenarios;
      el('paramTableBody').innerHTML = Object.values(LP.DEFAULT_SCENARIOS).map(def => {
        const cur = userScn[def.key] || def;
        const initMod = cur.initCostMan !== def.initCostMan ? `<br><small style="color:#8b7355;">(조정: ${LP.fmtMoney(cur.initCostMan)})</small>` : '';
        const opMod = cur.opCostMan !== def.opCostMan ? `<br><small style="color:#8b7355;">(조정: ${LP.fmtMoney(cur.opCostMan)}/년)</small>` : '';
        return `<tr><td><strong>${LP.escapeHtml(def.name)}</strong></td>
          <td class="num">${LP.fmtMoney(def.initCostMan)}${initMod}</td><td class="num">${LP.fmtMoney(def.opCostMan)}/년${opMod}</td>
          <td class="num">${def.monthlyVisitorsPerUnit}회/호·월</td><td class="num">${def.residentGainPerUnit}명/호</td>
          <td class="num">${def.spendMultiplier}배</td><td>${LP.escapeHtml(def.capacityLabel)} · ${LP.escapeHtml(def.kpiText)}</td></tr>`;
      }).join('');

      const custom = LP.getCustomData();
      const liveTourText = apiLive?.tour_api_4
        ? `<br><span style="font-size:12.6px;color:#5c634d;"><strong>보조 TourAPI 4.0 참고(${LP.escapeHtml(apiLive.synced_at_kst)}):</strong> ${Object.values(apiLive.tour_api_4).map(x => `${LP.escapeHtml(x.name.split(' ')[1])} 등록자원 ${x.total_resources}건`).join(' · ')} (본 분석 마스터 수치와 별도)</span>`
        : '';
      el('customAuditNote').innerHTML = (custom
        ? `${LP.certBadge(custom.isSample ? 'sample' : 'actual')} 현재 ${custom.isSample ? '예시 데이터' : '자체 CSV'}(<strong>${LP.escapeHtml(custom.regionName)}</strong>, 후보 ${LP.fmt(custom.candidateUnits)}동, 예산 ${LP.fmtMoney(custom.budgetMan)}, 가동률 ${custom.occRate}%)가 활성화되어 있습니다.`
        : `${LP.certBadge('assumed')} 현재 활성화된 자체 CSV가 없으며, 시뮬레이터는 전국 공통 기본 가정값으로 동작 중입니다.`) + liveTourText;
    }

    try {
      [regions, pilot, cases, geojson, apiMeta, apiLive] = await Promise.all([
        LP.fetchCachedJSON('data/regions_89_master.json'),
        LP.fetchCachedJSON('data/pilot_3regions_monthly.json'),
        LP.fetchCachedJSON('data/public_cases.json'),
        LP.fetchCachedJSON('data/korea_sgg_master.geojson'),
        LP.fetchCachedJSON('data/api_sync_meta.json').catch(() => null),
        LP.fetchCachedJSON('data/api_live_enrichment.json').catch(() => null)
      ]);
      LP.renderNavStatus(regions);
      renderAuditTables();
      window.addEventListener('lp:unit-change', () => { LP.renderNavStatus(regions); renderAuditTables(); });
    } catch (err) {
      if (el('auditRunTime')) el('auditRunTime').textContent = '검산 실패';
      if (el('integrityCheckBody')) el('integrityCheckBody').innerHTML = `<tr><td colspan="4"><div class="notice-danger" style="margin:0;">데이터 로딩 오류: ${LP.escapeHtml(err.message)}</div></td></tr>`;
      console.error(err);
    }
  }

  if (page === 'index') initIndexPage();
  else if (page === 'solution') initSolutionPage();
  else if (page === 'alternatives') initAlternativesPage();
  else if (page === 'report') initReportPage();
  else if (page === 'audit') initAuditPage();
})();

