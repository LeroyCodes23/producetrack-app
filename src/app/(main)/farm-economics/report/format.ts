const LOCALE = 'en-US';

export const formatInteger = (value: number): string =>
  value.toLocaleString(LOCALE, { maximumFractionDigits: 0 });

export const formatDecimal = (value: number, digits = 2): string =>
  value.toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits });

// Percentages are stored as whole numbers (e.g. 74 = 74%).
export const formatPercent = (value: number): string => `${Math.round(value)}%`;
