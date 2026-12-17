import { DateRange } from './ng-date-range-public.model';

export interface DateRangePresetContext {
  /** 0 = Sunday ... 6 = Saturday, from the picker's locale. */
  firstDayOfWeek: number;
}

/**
 * A quick-pick button shown next to the range calendar. `range` is evaluated each time the popup
 * opens, so relative presets ("last 7 days") always count from the current day.
 */
export interface DateRangePreset<TId = string> {
  /** Identifies the preset, e.g. a value of your own enum. */
  id: TId;
  label: string;
  /** `today` is a fresh local-midnight date; times of the returned dates are ignored. */
  range: (today: Date, context: DateRangePresetContext) => DateRange;
}

const addDays = (date: Date, days: number): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/**
 * Built-in presets. Labels are required because the library has no translations of its own:
 * `[ngDateRangePresets.today('Dnes'), ngDateRangePresets.lastDays(7, 'Posledných 7 dní')]`
 */
export const ngDateRangePresets = {
  today: (label: string): DateRangePreset => ({
    id: 'today',
    label,
    range: (today) => ({ start: today, end: today }),
  }),

  yesterday: (label: string): DateRangePreset => ({
    id: 'yesterday',
    label,
    range: (today) => ({ start: addDays(today, -1), end: addDays(today, -1) }),
  }),

  /** The last `days` days, today included. */
  lastDays: (days: number, label: string): DateRangePreset => ({
    id: `last-${days}-days`,
    label,
    range: (today) => ({ start: addDays(today, -(days - 1)), end: today }),
  }),

  thisWeek: (label: string): DateRangePreset => ({
    id: 'this-week',
    label,
    range: (today, { firstDayOfWeek }) => {
      const start = addDays(today, -((today.getDay() - firstDayOfWeek + 7) % 7));
      return { start, end: addDays(start, 6) };
    },
  }),

  lastWeek: (label: string): DateRangePreset => ({
    id: 'last-week',
    label,
    range: (today, { firstDayOfWeek }) => {
      const start = addDays(today, -((today.getDay() - firstDayOfWeek + 7) % 7) - 7);
      return { start, end: addDays(start, 6) };
    },
  }),

  thisMonth: (label: string): DateRangePreset => ({
    id: 'this-month',
    label,
    range: (today) => ({
      start: new Date(today.getFullYear(), today.getMonth(), 1),
      end: new Date(today.getFullYear(), today.getMonth() + 1, 0),
    }),
  }),

  lastMonth: (label: string): DateRangePreset => ({
    id: 'last-month',
    label,
    range: (today) => ({
      start: new Date(today.getFullYear(), today.getMonth() - 1, 1),
      end: new Date(today.getFullYear(), today.getMonth(), 0),
    }),
  }),

  thisYear: (label: string): DateRangePreset => ({
    id: 'this-year',
    label,
    range: (today) => ({ start: new Date(today.getFullYear(), 0, 1), end: new Date(today.getFullYear(), 11, 31) }),
  }),
};
