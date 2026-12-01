import type { StatusKey } from './model';

export const STATUS_CONFIG: Record<StatusKey, { label: string; className: string }> = {
  youngBlock: { label: 'Young Block', className: 'bg-blue-50 text-blue-700' },
  optimal: { label: 'Optimal', className: 'bg-green-50 text-green-700' },
  stable: { label: 'Stable', className: 'bg-blue-50 text-blue-700' },
  underProduction: { label: 'Under Production', className: 'bg-purple-50 text-purple-700' },
  critical: { label: 'Critical', className: 'bg-red-50 text-red-700' },
};

export interface ColumnDef<T> {
  key: keyof T & string;
  header: string;
  align?: 'left' | 'right';
  highlightNegative?: boolean;
  format?: (value: T[keyof T & string]) => string;
}
