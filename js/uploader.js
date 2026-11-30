/**
 * Local Pivot 공무원용 내부 데이터 로컬 업로드 툴 (P1-01 반영)
 * - 100% 브라우저 내 FileReader 처리 (외부 서버 전송 없음)
 * - 다중 행 CSV 전체 파싱 및 행 선택 지원 (첫 행만 묵시적 적용하지 않음)
 * - 선택 열(대안A_초기비_만원, 대안B_초기비_만원, 대안C_초기비_만원) 지원으로 대안별 단가 보존
 */
window.LocalPivotUploader = (() => {
  const REQUIRED_HEADERS = [
    '지역명',
    '확정_후보주택_동수',
    '호당_실제전환비_만원',
    '투입예산_만원',
    '실측_가동률_퍼센트'
  ];

  function splitCsvLine(line) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function parseNumCell(raw) {
    const cleaned = String(raw ?? '').replace(/,/g, '').trim();
    if (cleaned === '') return NaN;
    return Number(cleaned);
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
    a.href = url;
    a.download = 'local_pivot_template.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function parseCSV(text) {
    const cleaned = text.replace(/^\uFEFF/, '').trim();
    const lines = cleaned.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (lines.length < 2) {
      return { ok: false, errors: ['헤더(1행)와 최소 1개 이상의 데이터 행이 필요합니다.'] };
    }
    const headers = splitCsvLine(lines[0]);
    const hasLegacyBudget = headers.includes('투입예산_억원') && !headers.includes('투입예산_만원');
    const requiredNow = REQUIRED_HEADERS.map(h => (h === '투입예산_만원' && hasLegacyBudget) ? '투입예산_억원' : h);
    const missing = requiredNow.filter(h => !headers.includes(h));
    if (missing.length > 0) {
      return { ok: false, errors: [`필수 열이 누락되었습니다: ${missing.join(', ')}`] };
    }

    const errors = [];
    const parsedRows = [];
    const uploadedAt = new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short'
    }).format(new Date());

    for (let rIdx = 1; rIdx < lines.length; rIdx++) {
      const row = splitCsvLine(lines[rIdx]);
      const map = {};
      headers.forEach((h, idx) => { map[h] = row[idx] ?? ''; });

      const lineLabel = `${rIdx + 1}행`;
      const regionName = String(map['지역명'] ?? '').trim();
      if (!regionName) errors.push(`${lineLabel}: 지역명이 비어 있습니다.`);

      const candidateUnits = parseNumCell(map['확정_후보주택_동수']);
      if (!Number.isFinite(candidateUnits) || candidateUnits < 0 || !Number.isInteger(candidateUnits)) {
        errors.push(`${lineLabel}: 확정_후보주택_동수는 0 이상의 정수여야 합니다.`);
      }

      const unitCostMan = parseNumCell(map['호당_실제전환비_만원']);
      if (!Number.isFinite(unitCostMan) || unitCostMan <= 0) {
        errors.push(`${lineLabel}: 호당_실제전환비_만원은 0보다 큰 숫자여야 합니다.`);
      }

      let budgetMan = NaN;
      if (hasLegacyBudget) {
        const legacy = parseNumCell(map['투입예산_억원']);
        budgetMan = Number.isFinite(legacy) ? Math.round(legacy * 10000) : NaN;
      } else {
        budgetMan = parseNumCell(map['투입예산_만원']);
      }
      if (!Number.isFinite(budgetMan) || budgetMan < 0) {
        errors.push(`${lineLabel}: 투입예산_만원은 0 이상의 숫자여야 합니다.`);
      }

      const occRate = parseNumCell(map['실측_가동률_퍼센트']);
      if (!Number.isFinite(occRate) || occRate < 0 || occRate > 100) {
        errors.push(`${lineLabel}: 실측_가동률_퍼센트는 0~100 사이의 숫자여야 합니다.`);
      }

      // Optional per-alternative costs (P1-01)
      const rawAltA = String(map['대안A_초기비_만원'] ?? '').trim();
      const rawAltB = String(map['대안B_초기비_만원'] ?? '').trim();
      const rawAltC = String(map['대안C_초기비_만원'] ?? '').trim();
      const anyAltFilled = [rawAltA, rawAltB, rawAltC].some(v => v !== '');
      const altA = parseNumCell(rawAltA);
      const altB = parseNumCell(rawAltB);
      const altC = parseNumCell(rawAltC);
      const hasPerAltCosts = Number.isFinite(altA) && altA > 0 && Number.isFinite(altB) && altB > 0 && Number.isFinite(altC) && altC > 0;
      if (anyAltFilled && !hasPerAltCosts) {
        errors.push(`${lineLabel}: 대안A/B/C_초기비_만원을 사용할 경우 3개 대안 모두 0보다 큰 숫자를 입력해야 합니다.`);
      }

      parsedRows.push({
        regionName,
        candidateUnits,
        unitCostMan,
        budgetMan: Math.round(budgetMan),
        occRate,
        altCosts: hasPerAltCosts ? { A: altA, B: altB, C: altC } : null,
        uploadedAt
      });
    }

    if (errors.length > 0) return { ok: false, errors };

    return {
      ok: true,
      rows: parsedRows,
      activeRow: { ...parsedRows[0], allRows: parsedRows, selectedIndex: 0 }
    };
  }

  function handleFile(file, onSuccess, onError) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      onError(['CSV 파일(.csv)만 업로드할 수 있습니다.']);
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const buf = e.target.result;
      const utf8Text = new TextDecoder('utf-8').decode(buf);
      let result = parseCSV(utf8Text);
      const needsEncodingFallback = !result.ok && (
        utf8Text.includes('\uFFFD') ||
        result.errors.some(msg => msg.startsWith('필수 열이 누락되었습니다:'))
      );
      if (needsEncodingFallback) {
        try {
          const eucText = new TextDecoder('euc-kr').decode(buf);
          const eucResult = parseCSV(eucText);
          if (eucResult.ok || !eucResult.errors.some(msg => msg.startsWith('필수 열이 누락되었습니다:'))) {
            result = eucResult;
          }
        } catch {}
      }
      if (!result.ok) {
        const errs = needsEncodingFallback && result.errors.some(msg => msg.startsWith('필수 열이 누락되었습니다:'))
          ? result.errors.concat(['Excel에서 저장한 CSV라면 UTF-8 또는 EUC-KR 인코딩과 필수 열 이름을 확인하세요.'])
          : result.errors;
        onError(errs);
      } else {
        window.LocalPivot.setCustomData(result.activeRow);
        onSuccess(result.activeRow);
      }
    };
    reader.onerror = () => onError(['파일을 읽는 중 오류가 발생했습니다.']);
    reader.readAsArrayBuffer(file);
  }

  return { downloadTemplate, parseCSV, handleFile };
})();
