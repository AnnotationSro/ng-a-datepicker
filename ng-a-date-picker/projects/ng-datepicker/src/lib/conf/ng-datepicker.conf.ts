// https://www.usefuldev.com/post/Angular:%20Creating%20configurable%20libraries%20with%20angular%20cli

import { BasicDateFormat, DateParser } from '@annotation/ng-parse';
import { NgDateConfig } from '../model/ng-date-public.model';
import { DateRangePreset } from '../model/ng-date-range-presets';

type DateFormatConfig = { [key in BasicDateFormat]?: NgDateConfig };
type DateParserConfig = {
  parseDate: (value: string, format: BasicDateFormat | string, locale: string, oldValue?: Date) => Date;
  getDateFormatParser: (locale: string, format: BasicDateFormat | string) => DateParser;
  toDate: (value: string | number | Date) => Date;
};

/** Texts shown by the pickers; anything left out keeps its default. */
export interface NgDatepickerLabels {
  /** Heading above the range presets. Default: 'Presets'. */
  rangePresets?: string;
}

export interface NgDatepickerConf extends DateFormatConfig {
  // custom date parsing
  parser?: DateParserConfig;

  // common default config
  all?: NgDateConfig;

  // quick-pick buttons of every [ngDateRange] that doesn't set its own [presets]
  rangePresets?: DateRangePreset<unknown>[];

  labels?: NgDatepickerLabels;

  // TODO - mfilo - 27.01.2021 - moznost zadefinovat
  // [customConf: string]: { [locale: string]: NgDateConfig };
}
