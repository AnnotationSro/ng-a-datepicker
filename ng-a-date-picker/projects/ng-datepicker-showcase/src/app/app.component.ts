import { Component } from '@angular/core';
import { NgDateConfig } from '../../../ng-datepicker/src/lib/model/ng-date-public.model';
import { DateRange } from '../../../ng-datepicker/src/lib/model/ng-date-range-public.model';

type Theme = 'classic' | 'modern';

/** Each demo renders once per theme, and each needs its own model so the two sides don't drive each other. */
function perTheme<T>(createValue: () => T): Record<Theme, T> {
  return { classic: createValue(), modern: createValue() };
}

@Component({
  selector: 'a-date-app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
})
export class AppComponent {
  readonly themes: Theme[] = ['classic', 'modern'];
  readonly themeLabels: Record<Theme, string> = { classic: 'Classic', modern: 'Modern (Bootstrap)' };

  dt = new Date();
  disabled = false;

  ngDateConf: NgDateConfig = {
    displayFormat: 'dd.MM.yyyy o HH:mm',
    modelConverter: 'string-iso-datetime',
  };

  ngDateConfTime: NgDateConfig = {
    displayFormat: 'HH:mm',
    modelConverter: 'string-iso-time',
  };

  ngDateConfSeconds: NgDateConfig = {
    displayFormat: 'dd.MM.yyyy HH:mm:ss',
    modelConverter: 'string-iso-datetime',
  };

  ngDateConf12h: NgDateConfig = {
    displayFormat: 'dd.MM.yyyy hh:mm a',
    modelConverter: 'string-iso-datetime',
  };

  ngDateConfDateTime: NgDateConfig = {
    displayFormat: 'dd.MM.yyyy HH:mm',
    modelConverter: 'string-iso-datetime',
  };

  ngDateConfDate: NgDateConfig = {
    displayFormat: 'dd.MM.yyyy',
    modelConverter: 'string-iso-date',
  };

  ngDateRangeConf: NgDateConfig = {
    displayFormat: 'dd.MM.yyyy',
  };

  minDate = new Date(new Date().setDate(new Date().getDate() - 7));
  maxDate = new Date(new Date().setDate(new Date().getDate() + 7));

  values = {
    dateTime: perTheme<any>(() => new Date()),
    defaultConf: perTheme<any>(() => new Date()),
    time: perTheme<any>(() => new Date()),
    seconds: perTheme<any>(() => new Date()),
    twelveHour: perTheme<any>(() => new Date()),
    actionButtons: perTheme<any>(() => new Date()),
    clearable: perTheme<any>(() => new Date()),
    minMax: perTheme<any>(() => new Date()),
    appendTo: perTheme<any>(() => new Date()),
    range: perTheme<DateRange>(() => ({ start: null, end: null })),
    inline: perTheme<any>(() => new Date()),
    inlineRange: perTheme<DateRange>(() => ({ start: null, end: null })),
  };

  log($event: Event) {
    // console.log('change');
    // console.log($event);
  }

  logM($event: any) {
    // console.log('ngModel');
    // console.log($event);
  }
}
