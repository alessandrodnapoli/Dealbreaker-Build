import type {
  ComputedFinancialRow,
  ComputedFinancialSummary,
  ComputedRatio,
  FinancialMetricInput,
} from '../src/types/dealbreaker.ts';

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((val + Number.EPSILON) * factor) / factor;
}

export function computeMetricRow(input: FinancialMetricInput): ComputedFinancialRow {
  if (!input.applicable || input.prior === null || input.current === null) {
    return {
      key: input.key,
      label: input.label,
      prior: input.applicable ? input.prior : null,
      current: input.applicable ? input.current : null,
      applicable: input.applicable,
      changeAbs: null,
      changePct: null,
      changeDisplay: input.applicable ? 'Unavailable' : 'N/A',
      note: input.note ?? (input.applicable ? 'Metric unavailable in provided summary.' : 'Not applicable to this business model.'),
    };
  }

  const prior = input.prior;
  const current = input.current;
  const changeAbs = roundTo(current - prior, 2);

  if (prior === 0 && current === 0) {
    return {
      key: input.key,
      label: input.label,
      prior,
      current,
      applicable: true,
      changeAbs: 0,
      changePct: 0,
      changeDisplay: '0.0%',
      note: input.note,
    };
  }

  // When prior is zero or signs are negative/mixed, percentage change is mathematically misleading.
  if (prior <= 0 || current < 0) {
    const signNote =
      prior === 0
        ? 'Prior period is zero; percentage change is not meaningful.'
        : 'Negative or mixed-sign period figures; absolute change shown instead of percentage.';
    return {
      key: input.key,
      label: input.label,
      prior,
      current,
      applicable: true,
      changeAbs,
      changePct: null,
      changeDisplay: 'N/M',
      note: input.note ? `${input.note} ${signNote}` : signNote,
    };
  }

  const changePct = roundTo(((current - prior) / prior) * 100, 1);
  const formatted = `${changePct > 0 ? '+' : ''}${changePct.toFixed(1)}%`;

  return {
    key: input.key,
    label: input.label,
    prior,
    current,
    applicable: true,
    changeAbs,
    changePct,
    changeDisplay: formatted,
    note: input.note,
  };
}

function getMetric(rows: ComputedFinancialRow[], key: FinancialMetricInput['key']): ComputedFinancialRow | undefined {
  return rows.find((r) => r.key === key);
}

function fmtPct(num: number): string {
  return `${roundTo(num * 100, 1).toFixed(1)}%`;
}

function fmtMultiple(num: number): string {
  return `${roundTo(num, 2).toFixed(2)}x`;
}

function fmtCurrencyVal(num: number, currency: string, unitLabel: string): string {
  const abs = Math.abs(roundTo(num, 2));
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 2,
  });
  const prefix = num < 0 ? '-' : '';
  return `${prefix}${currency} ${formatted} (${unitLabel})`;
}

export function buildComputedFinancialSummary(params: {
  currency: string;
  unitLabel: string;
  periodPriorLabel: string;
  periodCurrentLabel: string;
  metrics: FinancialMetricInput[];
}): ComputedFinancialSummary {
  const rows = params.metrics.map(computeMetricRow);

  const revenue = getMetric(rows, 'revenue');
  const ebitda = getMetric(rows, 'ebitda');
  const ocf = getMetric(rows, 'operatingCashFlow');
  const ar = getMetric(rows, 'accountsReceivable');
  const inventory = getMetric(rows, 'inventory');
  const debt = getMetric(rows, 'existingDebt');
  const cash = getMetric(rows, 'cash');

  const ratios: ComputedRatio[] = [];

  // 1. EBITDA Margin
  if (revenue && ebitda) {
    const priorOk = revenue.applicable && ebitda.applicable && revenue.prior !== null && revenue.prior > 0 && ebitda.prior !== null;
    const currOk = revenue.applicable && ebitda.applicable && revenue.current !== null && revenue.current > 0 && ebitda.current !== null;
    ratios.push({
      id: 'ebitda_margin',
      label: 'EBITDA Margin',
      formula: 'EBITDA / Revenue',
      priorValue: priorOk ? fmtPct(ebitda.prior! / revenue.prior!) : 'N/M',
      currentValue: currOk ? fmtPct(ebitda.current! / revenue.current!) : 'N/M',
      inputsSummary: `Prior: ${ebitda.prior ?? 'N/A'} / ${revenue.prior ?? 'N/A'} · Current: ${ebitda.current ?? 'N/A'} / ${revenue.current ?? 'N/A'} (${params.unitLabel})`,
      available: priorOk || currOk,
    });
  }

  // 2. Operating Cash Flow / EBITDA
  if (ocf && ebitda) {
    const priorOk = ocf.applicable && ebitda.applicable && ebitda.prior !== null && ebitda.prior > 0 && ocf.prior !== null;
    const currOk = ocf.applicable && ebitda.applicable && ebitda.current !== null && ebitda.current > 0 && ocf.current !== null;
    ratios.push({
      id: 'cash_conversion',
      label: 'Cash Conversion (OCF / EBITDA)',
      formula: 'Operating Cash Flow / EBITDA',
      priorValue: priorOk ? fmtPct(ocf.prior! / ebitda.prior!) : 'N/M (EBITDA ≤ 0)',
      currentValue: currOk ? fmtPct(ocf.current! / ebitda.current!) : 'N/M (EBITDA ≤ 0)',
      inputsSummary: `Prior: ${ocf.prior ?? 'N/A'} / ${ebitda.prior ?? 'N/A'} · Current: ${ocf.current ?? 'N/A'} / ${ebitda.current ?? 'N/A'} (${params.unitLabel})`,
      available: priorOk || currOk,
      caveat: !priorOk || !currOk ? 'Ratio is not meaningful when EBITDA is zero or negative.' : undefined,
    });
  }

  // 3. Gross Debt / EBITDA
  if (debt && ebitda) {
    const priorOk = debt.applicable && ebitda.applicable && ebitda.prior !== null && ebitda.prior > 0 && debt.prior !== null;
    const currOk = debt.applicable && ebitda.applicable && ebitda.current !== null && ebitda.current > 0 && debt.current !== null;
    ratios.push({
      id: 'gross_leverage',
      label: 'Gross Debt / EBITDA',
      formula: 'Existing Debt / EBITDA',
      priorValue: priorOk ? fmtMultiple(debt.prior! / ebitda.prior!) : 'N/M (EBITDA ≤ 0)',
      currentValue: currOk ? fmtMultiple(debt.current! / ebitda.current!) : 'N/M (EBITDA ≤ 0)',
      inputsSummary: `Prior: ${debt.prior ?? 'N/A'} / ${ebitda.prior ?? 'N/A'} · Current: ${debt.current ?? 'N/A'} / ${ebitda.current ?? 'N/A'} (${params.unitLabel})`,
      available: priorOk || currOk,
      caveat: 'Calculated on historical period EBITDA without assuming proposed new facility debt.',
    });
  }

  // 4. Net Debt & Net Debt / EBITDA
  if (debt && cash) {
    const priorNetOk = debt.applicable && cash.applicable && debt.prior !== null && cash.prior !== null;
    const currNetOk = debt.applicable && cash.applicable && debt.current !== null && cash.current !== null;
    const priorNet = priorNetOk ? roundTo(debt.prior! - cash.prior!, 2) : null;
    const currNet = currNetOk ? roundTo(debt.current! - cash.current!, 2) : null;

    ratios.push({
      id: 'net_debt',
      label: 'Net Debt',
      formula: 'Existing Debt − Cash Balance',
      priorValue: priorNet !== null ? fmtCurrencyVal(priorNet, params.currency, params.unitLabel) : 'Unavailable',
      currentValue: currNet !== null ? fmtCurrencyVal(currNet, params.currency, params.unitLabel) : 'Unavailable',
      inputsSummary: `Prior: ${debt.prior ?? 'N/A'} − ${cash.prior ?? 'N/A'} · Current: ${debt.current ?? 'N/A'} − ${cash.current ?? 'N/A'} (${params.unitLabel})`,
      available: priorNet !== null || currNet !== null,
      caveat: 'Negative values indicate a net cash position prior to proposed financing.',
    });

    if (ebitda) {
      const priorLevOk = priorNet !== null && ebitda.applicable && ebitda.prior !== null && ebitda.prior > 0;
      const currLevOk = currNet !== null && ebitda.applicable && ebitda.current !== null && ebitda.current > 0;
      ratios.push({
        id: 'net_leverage',
        label: 'Net Debt / EBITDA',
        formula: '(Existing Debt − Cash Balance) / EBITDA',
        priorValue: priorLevOk ? fmtMultiple(priorNet! / ebitda.prior!) : 'N/M (EBITDA ≤ 0)',
        currentValue: currLevOk ? fmtMultiple(currNet! / ebitda.current!) : 'N/M (EBITDA ≤ 0)',
        inputsSummary: `Prior Net Debt: ${priorNet ?? 'N/A'} / ${ebitda.prior ?? 'N/A'} · Current Net Debt: ${currNet ?? 'N/A'} / ${ebitda.current ?? 'N/A'}`,
        available: priorLevOk || currLevOk,
      });
    }
  }

  // 5. Cash / Existing Debt
  if (cash && debt) {
    const priorOk = cash.applicable && debt.applicable && debt.prior !== null && debt.prior > 0 && cash.prior !== null;
    const currOk = cash.applicable && debt.applicable && debt.current !== null && debt.current > 0 && cash.current !== null;
    ratios.push({
      id: 'cash_to_debt',
      label: 'Cash-to-Existing-Debt',
      formula: 'Cash Balance / Existing Debt',
      priorValue: priorOk ? fmtPct(cash.prior! / debt.prior!) : debt.prior === 0 ? 'No prior debt' : 'N/M',
      currentValue: currOk ? fmtPct(cash.current! / debt.current!) : debt.current === 0 ? 'No current debt' : 'N/M',
      inputsSummary: `Prior: ${cash.prior ?? 'N/A'} / ${debt.prior ?? 'N/A'} · Current: ${cash.current ?? 'N/A'} / ${debt.current ?? 'N/A'}`,
      available: priorOk || currOk,
    });
  }

  // 6. Simplified Ending AR Days
  if (ar && ar.applicable && revenue) {
    const priorOk = ar.prior !== null && revenue.prior !== null && revenue.prior > 0;
    const currOk = ar.current !== null && revenue.current !== null && revenue.current > 0;
    ratios.push({
      id: 'ending_ar_days',
      label: 'Ending AR Days (Approx.)',
      formula: '(Ending Accounts Receivable / Revenue) × 365',
      priorValue: priorOk ? `${roundTo((ar.prior! / revenue.prior!) * 365, 1).toFixed(1)} days` : 'Unavailable',
      currentValue: currOk ? `${roundTo((ar.current! / revenue.current!) * 365, 1).toFixed(1)} days` : 'Unavailable',
      inputsSummary: `Prior: (${ar.prior ?? 'N/A'} / ${revenue.prior ?? 'N/A'}) × 365 · Current: (${ar.current ?? 'N/A'} / ${revenue.current ?? 'N/A'}) × 365`,
      available: priorOk || currOk,
      caveat: 'Uses ending receivables and total revenue (365-day basis); average AR and credit vs. cash sales split are not provided.',
    });
  }

  const analyticalLimitations: string[] = [
    'Historical DSCR cannot be calculated from this summary because historical interest expense and scheduled principal repayments are not reported.',
    'Total net working capital absorption cannot be determined because accounts payable, accrued liabilities, and other current items are not included.',
  ];

  if (inventory && inventory.applicable) {
    analyticalLimitations.push(
      'Days Inventory Outstanding (DIO) is omitted because Cost of Goods Sold (COGS) is not reported in the two-period summary.'
    );
  }

  return {
    currency: params.currency,
    unitLabel: params.unitLabel,
    periodPriorLabel: params.periodPriorLabel,
    periodCurrentLabel: params.periodCurrentLabel,
    basisLabel: 'Historical Financial Summary (Actuals)',
    rows,
    ratios,
    analyticalLimitations,
  };
}
