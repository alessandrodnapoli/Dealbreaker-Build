export function formatCompanyAge(rawHistory: string): string {
  const trimmed = (rawHistory ?? '').trim();
  if (!trimmed) {
    return 'Company Age: Not Specified';
  }

  // Strip any pre-existing "Company Age:" prefix before normalizing
  const withoutPrefix = trimmed.replace(/^company\s+age\s*:\s*/i, '').trim();

  // Normalize "14 years", "14 yrs", "1 year" -> "14 Years" / "1 Year"
  const simpleAgeMatch = withoutPrefix.match(/^(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\.?$/i);
  if (simpleAgeMatch) {
    const num = simpleAgeMatch[1];
    const unit = num === '1' ? 'Year' : 'Years';
    return `Company Age: ${num} ${unit}`;
  }

  // Title-case trailing "years" / "yrs" inside longer strings while preserving context
  const normalized = withoutPrefix.replace(/\b(years?|yrs?)\b/gi, (m) =>
    m.toLowerCase().startsWith('yr') ? (m.toLowerCase() === 'yr' ? 'Year' : 'Years') : m.charAt(0).toUpperCase() + m.slice(1).toLowerCase()
  );

  return `Company Age: ${normalized}`;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  CAD: '$',
  AUD: '$',
  NZD: '$',
  SGD: '$',
  HKD: '$',
  MXN: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
};

function resolveUnitMultiplier(unitLabel: string): number {
  const lower = (unitLabel ?? '').toLowerCase();
  if (lower.includes('million') || /\bmm\b|\bmn\b/.test(lower)) {
    return 1_000_000;
  }
  if (lower.includes('thousand') || lower.includes('000') || /\bk\b/.test(lower)) {
    return 1_000;
  }
  return 1;
}

export function formatFullFinancingAmount(
  amount: number,
  currency: string,
  unitLabel: string
): string {
  const code = (currency || 'USD').trim().toUpperCase();
  const multiplier = resolveUnitMultiplier(unitLabel);
  const fullValue = amount * multiplier;
  const hasDecimals = Math.abs(fullValue % 1) > 0.001;
  const formattedNumber = fullValue.toLocaleString('en-US', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });

  const symbol = CURRENCY_SYMBOLS[code];
  if (symbol) {
    return `${symbol}${formattedNumber} ${code}`;
  }
  return `${formattedNumber} ${code}`;
}
