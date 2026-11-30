/**
 * Local Pivot Chart Engine v5
 * - 온라인 환경: Chart.js 4 기반 고화질 인터랙티브 차트 (호버 툴팁 · 부드러운 애니메이션 · 억/만 원 포맷)
 * - 오프라인 환경 및 A4 인쇄용 detached 컨테이너: 순수 내장 SVG 자동 폴백
 */
window.LocalPivotCharts = (() => {
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fmt = n => Math.round(Number(n) || 0).toLocaleString('ko-KR');
  const fmtKoreanAxis = (n, unit) => {
    const v = Number(n) || 0;
    if (unit === '만 원' && Math.abs(v) >= 10000) {
      const eok = v / 10000;
      return `${Number.isInteger(eok) ? eok.toLocaleString('ko-KR') : eok.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}억 원`;
    }
    return `${fmt(v)}${unit}`;
  };

  const instances = new WeakMap();

  function destroyPrev(container) {
    const prev = instances.get(container);
    if (prev) {
      try { prev.destroy(); } catch {}
      instances.delete(container);
    }
  }

  function makeCanvas(container, heightPx) {
    destroyPrev(container);
    container.innerHTML = `<div style="position:relative;width:100%;height:${heightPx}px;"><canvas></canvas></div>`;
    return container.querySelector('canvas');
  }

  function canUseChartJs(container) {
    return typeof window.Chart === 'function' && container && container.isConnected;
  }

  function renderLineChartSvg(container, { labels, values, title, unit = '', color = '#556b2f', decimals = 0 }) {
    const W = 560, H = 270;
    const pad = { top: 34, right: 20, bottom: 42, left: 66 };
    const iw = W - pad.left - pad.right;
    const ih = H - pad.top - pad.bottom;

    const nums = values.map(v => Number(v) || 0);
    let minV = Math.min(...nums);
    let maxV = Math.max(...nums);
    if (maxV === minV) { maxV += 1; minV = Math.max(0, minV - 1); }
    const range = maxV - minV;
    minV = Math.max(0, minV - range * 0.12);
    maxV = maxV + range * 0.12;

    const xAt = i => pad.left + (labels.length > 1 ? (i / (labels.length - 1)) * iw : iw / 2);
    const yAt = v => pad.top + ih - ((v - minV) / (maxV - minV)) * ih;

    const pts = nums.map((v, i) => [xAt(i), yAt(v)]);
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const areaD = `${lineD} L${pts[pts.length - 1][0].toFixed(1)},${(pad.top + ih).toFixed(1)} L${pts[0][0].toFixed(1)},${(pad.top + ih).toFixed(1)} Z`;

    const gridLines = [0, 0.25, 0.5, 0.75, 1].map(t => {
      const y = pad.top + ih * (1 - t);
      const val = minV + (maxV - minV) * t;
      const lbl = decimals > 0 ? val.toFixed(decimals) : fmt(val);
      return `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="#e6e2d5" stroke-width="1" />
        <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" font-size="10.5" text-anchor="end" fill="#5c634d">${lbl}</text>
      `;
    }).join('');

    const xTicks = labels.map((lb, i) => {
      if (labels.length > 8 && i % 2 === 1 && i !== labels.length - 1) return '';
      const shortLb = lb.length === 7 ? lb.slice(2) : lb;
      return `<text x="${xAt(i).toFixed(1)}" y="${H - 14}" font-size="10.5" text-anchor="middle" fill="#5c634d">${esc(shortLb)}</text>`;
    }).join('');

    const dots = pts.map((p, i) => {
      const valStr = decimals > 0 ? Number(nums[i]).toFixed(decimals) : fmt(nums[i]);
      return `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4" fill="#fff" stroke="${color}" stroke-width="2.2"><title>${esc(labels[i])}: ${valStr}${esc(unit)}</title></circle>`;
    }).join('');

    const svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="${esc(title)}">
      <text x="${pad.left}" y="19" font-size="12.5" font-weight="700" fill="#252c1b">${esc(title)}</text>
      ${gridLines}
      <path d="${areaD}" fill="${color}" fill-opacity="0.11" />
      <path d="${lineD}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" />
      ${dots}
      ${xTicks}
    </svg>`;
    container.innerHTML = svg;
    return svg;
  }

  function renderLineChart(container, opts) {
    if (!container) return '';
    const { labels, values, title, unit = '', color = '#556b2f', decimals = 0 } = opts;
    if (!canUseChartJs(container)) return renderLineChartSvg(container, opts);

    const canvas = makeCanvas(container, 290);
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 260);
    grad.addColorStop(0, `${color}33`);
    grad.addColorStop(1, `${color}04`);

    const shortLabels = labels.map(lb => (lb.length === 7 ? lb.slice(2) : lb));
    const chart = new window.Chart(ctx, {
      type: 'line',
      data: {
        labels: shortLabels,
        datasets: [{
          label: title,
          data: values.map(v => Number(v) || 0),
          borderColor: color,
          backgroundColor: grad,
          borderWidth: 2.8,
          tension: 0.3,
          fill: true,
          pointRadius: 4,
          pointHoverRadius: 6,
          pointBackgroundColor: '#ffffff',
          pointBorderColor: color,
          pointBorderWidth: 2.2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          title: {
            display: true,
            text: title,
            align: 'start',
            color: '#252c1b',
            font: { size: 13.5, weight: 'bold', family: 'Pretendard, Malgun Gothic, sans-serif' },
            padding: { bottom: 12 }
          },
          tooltip: {
            backgroundColor: '#2b331f',
            titleColor: '#faf8f2',
            bodyColor: '#faf8f2',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              title: (items) => labels[items[0].dataIndex] || items[0].label,
              label: (item) => {
                const raw = Number(item.raw) || 0;
                const valStr = decimals > 0
                  ? raw.toLocaleString('ko-KR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
                  : fmtKoreanAxis(raw, unit);
                return decimals > 0 ? ` ${valStr}${unit}` : ` ${valStr}`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: '#5c634d', font: { size: 11 } }
          },
          y: {
            grid: { color: '#eae6d9' },
            ticks: {
              color: '#5c634d',
              font: { size: 11 },
              callback: (v) => decimals > 0 ? Number(v).toFixed(decimals) : fmtKoreanAxis(v, unit === '만 원' ? '만 원' : '')
            }
          }
        }
      }
    });
    instances.set(container, chart);
    return '';
  }

  function renderHorizontalBarChartSvg(container, { labels, values, title, unit = '만 원', colors }) {
    const W = 560, H = 270;
    const pad = { top: 34, right: 112, bottom: 20, left: 82 };
    const iw = W - pad.left - pad.right;
    const ih = H - pad.top - pad.bottom;
    const maxV = Math.max(1, ...values.map(v => Number(v) || 0));
    const rowH = ih / Math.max(1, labels.length);
    const barH = Math.min(24, rowH * 0.62);
    const palette = colors || ['#556b2f', '#6b7f3e', '#8b7355', '#9aa678', '#b59c7b', '#c6cbb4'];

    const bars = labels.map((lb, i) => {
      const v = Number(values[i]) || 0;
      const w = (v / maxV) * iw;
      const y = pad.top + i * rowH + (rowH - barH) / 2;
      return `
        <text x="${pad.left - 8}" y="${(y + barH / 2 + 4).toFixed(1)}" font-size="11.5" font-weight="700" text-anchor="end" fill="#252c1b">${esc(lb)}</text>
        <rect x="${pad.left}" y="${y.toFixed(1)}" width="${Math.max(2, w).toFixed(1)}" height="${barH.toFixed(1)}" rx="5" fill="${palette[i % palette.length]}" />
        <text x="${(pad.left + w + 7).toFixed(1)}" y="${(y + barH / 2 + 4).toFixed(1)}" font-size="11" font-weight="700" fill="#5c634d">${fmt(v)}${esc(unit)}</text>
      `;
    }).join('');

    const svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="${esc(title)}">
      <text x="${pad.left}" y="19" font-size="12.5" font-weight="700" fill="#252c1b">${esc(title)}</text>
      <line x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${H - pad.bottom}" stroke="#d5d0be" stroke-width="1.2" />
      ${bars}
    </svg>`;
    container.innerHTML = svg;
    return svg;
  }

  function renderHorizontalBarChart(container, opts) {
    if (!container) return '';
    const { labels, values, title, unit = '만 원', colors } = opts;
    if (!canUseChartJs(container)) return renderHorizontalBarChartSvg(container, opts);

    const canvas = makeCanvas(container, 290);
    const palette = colors || ['#556b2f', '#6b7f3e', '#8b7355', '#9aa678', '#b59c7b', '#c6cbb4'];
    const chart = new window.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: title,
          data: values.map(v => Number(v) || 0),
          backgroundColor: labels.map((_, i) => palette[i % palette.length]),
          borderRadius: 6,
          barThickness: 22
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          title: {
            display: true,
            text: title,
            align: 'start',
            color: '#252c1b',
            font: { size: 13.5, weight: 'bold', family: 'Pretendard, Malgun Gothic, sans-serif' },
            padding: { bottom: 12 }
          },
          tooltip: {
            backgroundColor: '#2b331f',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (item) => ` ${fmtKoreanAxis(item.raw, unit)} (${fmt(item.raw)}${unit})`
            }
          }
        },
        scales: {
          x: {
            grid: { color: '#eae6d9' },
            ticks: {
              color: '#5c634d',
              font: { size: 10.5 },
              callback: (v) => fmtKoreanAxis(v, unit)
            }
          },
          y: {
            grid: { display: false },
            ticks: { color: '#252c1b', font: { size: 12, weight: 'bold' } }
          }
        }
      }
    });
    instances.set(container, chart);
    return '';
  }

  function renderSensitivityBarChartSvg(container, rows) {
    const W = 540, H = 250;
    const pad = { top: 42, right: 24, bottom: 38, left: 24 };
    const ih = H - pad.top - pad.bottom;
    const maxV = Math.max(1, ...rows.map(r => r.visits));
    const maxS = Math.max(1, ...rows.map(r => r.spendMan));

    const colW = (W - pad.left - pad.right) / rows.length;
    const barW = 42;

    const groups = rows.map((r, i) => {
      const cx = pad.left + colW * i + colW / 2;
      const hV = Math.max(4, Math.round((r.visits / maxV) * (ih - 26)));
      const hS = Math.max(4, Math.round((r.spendMan / maxS) * (ih - 26)));
      const base = pad.top + ih;
      const isMid = i === 1;
      return `
        ${isMid ? `<rect x="${(cx - colW * 0.44).toFixed(1)}" y="${pad.top - 6}" width="${(colW * 0.88).toFixed(1)}" height="${ih + 36}" rx="10" fill="#eef2e5" />` : ''}
        <rect x="${(cx - barW - 4).toFixed(1)}" y="${base - hV}" width="${barW}" height="${hV}" rx="5" fill="#556b2f" />
        <text x="${(cx - barW / 2 - 4).toFixed(1)}" y="${base - hV - 6}" font-size="10.5" font-weight="800" text-anchor="middle" fill="#252c1b">${fmt(r.visits)}회</text>
        <rect x="${(cx + 4).toFixed(1)}" y="${base - hS}" width="${barW}" height="${hS}" rx="5" fill="#8b7355" />
        <text x="${(cx + barW / 2 + 4).toFixed(1)}" y="${base - hS - 6}" font-size="10.5" font-weight="800" text-anchor="middle" fill="#5c462c">${fmt(r.spendMan)}만</text>
        <text x="${cx.toFixed(1)}" y="${base + 20}" font-size="11.5" font-weight="${isMid ? '800' : '600'}" text-anchor="middle" fill="#252c1b">${esc(r.label)} (${r.occ}%)</text>
      `;
    }).join('');

    const svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="가동률별 방문 및 소비 추정 비교">
      <rect x="24" y="8" width="12" height="12" rx="3" fill="#556b2f" />
      <text x="41" y="18" font-size="11.5" font-weight="700" fill="#252c1b">연간 예상 방문(회, 가정)</text>
      <rect x="200" y="8" width="12" height="12" rx="3" fill="#8b7355" />
      <text x="217" y="18" font-size="11.5" font-weight="700" fill="#252c1b">방문 관련 소비 추정(만 원, 가정)</text>
      <line x1="${pad.left}" y1="${pad.top + ih}" x2="${W - pad.right}" y2="${pad.top + ih}" stroke="#cfc9b6" stroke-width="1.2" />
      ${groups}
    </svg>`;
    if (container) container.innerHTML = svg;
    return svg;
  }

  function renderSensitivityBarChart(container, rows) {
    if (!container) return '';
    // Always generate SVG snapshot string for A4 print export
    const svgForPrint = renderSensitivityBarChartSvg(null, rows);
    if (!canUseChartJs(container)) {
      container.innerHTML = svgForPrint;
      return svgForPrint;
    }

    const canvas = makeCanvas(container, 270);
    const chart = new window.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: rows.map(r => `${r.label} (${r.occ}%)`),
        datasets: [
          {
            label: '연간 예상 방문(회)',
            data: rows.map(r => r.visits),
            backgroundColor: '#556b2f',
            borderRadius: 6,
            yAxisID: 'yVisits'
          },
          {
            label: '방문 관련 소비 추정',
            data: rows.map(r => r.spendMan),
            backgroundColor: '#8b7355',
            borderRadius: 6,
            yAxisID: 'ySpend'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            labels: { color: '#252c1b', font: { size: 11.5, weight: 'bold' }, boxWidth: 12 }
          },
          tooltip: {
            backgroundColor: '#2b331f',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (item) => item.datasetIndex === 0
                ? ` 연간 방문: ${fmt(item.raw)}회`
                : ` 소비 추정: ${fmtKoreanAxis(item.raw, '만 원')}`
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: '#252c1b', font: { size: 12, weight: 'bold' } }
          },
          yVisits: {
            type: 'linear',
            position: 'left',
            beginAtZero: true,
            grid: { color: '#eae6d9' },
            ticks: { color: '#556b2f', font: { size: 10.5 }, callback: v => `${fmt(v)}회` }
          },
          ySpend: {
            type: 'linear',
            position: 'right',
            beginAtZero: true,
            grid: { drawOnChartArea: false },
            ticks: { color: '#8b7355', font: { size: 10.5 }, callback: v => fmtKoreanAxis(v, '만 원') }
          }
        }
      }
    });
    instances.set(container, chart);
    return svgForPrint;
  }

  return { renderLineChart, renderHorizontalBarChart, renderSensitivityBarChart };
})();
