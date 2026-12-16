import { InjectionToken } from '@angular/core';
import { NgDatepickerConf } from './ng-datepicker.conf';

/** Global datepicker configuration; `NgDatepickerModule.forRoot(conf)` provides it, or provide it directly. */
export const NG_DATEPICKER_CONF = new InjectionToken<NgDatepickerConf>('NG_DATEPICKER_CONF');
