import { Directive, ElementRef, Input, OnDestroy, OnInit } from '@angular/core';
import { formatDate } from '@angular/common';
import { NgModel } from '@angular/forms';
import { BasicDateFormat, DateType } from '@annotation/ng-parse';
import { NgDateDirectiveApi } from '../../directives/ng-date/ng-date.directive.api';
import { NgDateConfigUtil } from '../../conf/ng-date.config.util';
import { HtmlValueConfig } from '../../model/ng-date-public.model';
import { ParseService } from '../../services/parse.service';
import { WeekDay } from '../../ng-datepicker.module';
import { getWeekStartByLocale } from 'weekstart';
import { popupUtils, PositionedPopupBase } from './positioned-popup-base.component';

/**
 * Shared interaction logic for the popup, independent of which visual theme (template) is used.
 * Concrete themes extend this with their own `@Component({ templateUrl: ... })`.
 */
@Directive()
export abstract class PopupBaseComponent extends PositionedPopupBase<NgDateDirectiveApi> implements OnInit, OnDestroy {
  @Input()
  public ngDateDirective: NgDateDirectiveApi = null;

  @Input()
  public locale: string = undefined;

  @Input() public keepOpen: boolean = false;
  @Input() public timeStep: number = 1;
  @Input() public showActionButtons: boolean = false;

  @Input() public maxDate: Date;
  @Input() public minDate: Date;

  protected get directiveApi(): NgDateDirectiveApi {
    return this.ngDateDirective;
  }

  public isOpen = false;
  public monthViews: MonthView[] = [];
  /** First displayed month. Not always `val`'s month: with several months shown, `val` can sit in a later one. */
  public viewMonth: Date;
  public localizedDays: string[];

  public focusedDate: Date;

  private pendingCommit = false;
  /** Which of the displayed months `val` falls in; keeps the view still when a day in a later month is picked. */
  private viewMonthOffset = 0;

  private firstDayOfWeek: WeekDay;

  private _val: Date;
  public realVal: Date;
  private _today: Date;

  set val(v: Date) {
    if (!v) {
      v = new Date();

      if (this.timeStep) {
        v.setMinutes(Math.round(v.getMinutes() / this.timeStep) * this.timeStep);
      }
    }

    const date = new Date(v.getTime());
    this._val = this.getClosestAllowedDate(date);
  }

  get val() {
    return this._val;
  }

  constructor(_elementRef: ElementRef<HTMLElement>, protected parse: ParseService) {
    super(_elementRef);
    const myDate = new Date();
    const timePortion = (myDate.getTime() - myDate.getTimezoneOffset() * 60 * 1000) % (3600 * 1000 * 24);
    this._today = new Date(+myDate - timePortion);
  }

  ngOnInit(): void {
    this.localizeComponent();

    if (this.inline) {
      // Arrow-key calendar navigation is left out inline: it would take the arrow keys away from editing the input text.
      this.isOpen = true;
      this.position = 'inline';
      this.syncFromInput();
      return;
    }

    this.ngDateDirective.addEventListenerToInput('pointerup', this.onInputTouch);
    this.ngDateDirective.addEventListenerToInput('keydown', this.onInputKeydown);
    this.movePopupIfAppended();
  }

  ngOnDestroy() {
    this.ngDateDirective.removeEventListenerFromInput('pointerup', this.onInputTouch);
    this.ngDateDirective.removeEventListenerFromInput('keydown', this.onInputKeydown);
    document.removeEventListener('pointerdown', this.onFocusOut);
    super.ngOnDestroy();
  }

  /// ///////////////////////////////////
  // Component setup
  /// ///////////////////////////////////
  private localizeComponent() {
    const conf = NgDateConfigUtil.resolveHtmlValueConfig(this.ngDateDirective);

    // TODO - mfilo - 27.01.2021 - we should listen to locale change in case app has dynamic locale
    if (!this.locale) {
      // we can get locale 3 ways:
      //  1) user defined in input
      //  2) if provided to module, its injected into ngDateDirective and then read from it
      //  3) if ngDateDirective is undefined or locale does not exist we fallback to default locale 'en'
      this.locale = conf.locale;
    }

    // TODO - mfilo - 27.01.2021 - presunut na lepsie miesto (onInit) :)
    this.configureCalendarContent(conf);

    this.firstDayOfWeek = getWeekStartByLocale(this.locale); // 0 - Sunday, 1 - Monday, 2 - Tuesday, 3 - Wednesday, 4 - Thursday, 5 - Friday, 6 - Saturday

    this.localizedDays = JSON.parse(JSON.stringify(this.daysForLocale(this.locale)));

    const tmp = this.localizedDays.splice(0, this.firstDayOfWeek);
    this.localizedDays = this.localizedDays.concat(tmp);
  }

  daysForLocale(localeName = 'en-US') {
    const format = new Intl.DateTimeFormat(localeName, { weekday: 'short' });
    return Array.from({ length: 7 }, (_, i) => format.format(new Date(`2023-01-${i + 1}`)));
  }

  // TODO - mfilo - 27.01.2021 - WIP!!!
  config: {
    year: boolean;
    month: boolean;
    date: boolean;
    hours: 'off' | '12' | '24';
    minutes: boolean;
    seconds: boolean;
    dayPeriod: boolean;
    // ostatne podla CalendarContentType
  };

  private configureCalendarContent(conf: HtmlValueConfig) {
    const { types } = this.parse.getDateFormatParser(this.locale, conf.displayFormat as BasicDateFormat);

    if (!this.config) {
      // TODO - mfilo - 27.01.2021 - typings!!!
      this.config = {} as any;
    }

    this.config.year = types.includes(DateType.FullYear);
    this.config.month = types.includes(DateType.Month);
    this.config.date = types.includes(DateType.Date);

    const has24 = types.includes(DateType.Hours_24);
    const has12 = types.includes(DateType.Hours_12);
    this.config.hours = has12 ? '12' : has24 ? '24' : 'off';

    this.config.minutes = types.includes(DateType.Minutes);
    this.config.seconds = types.includes(DateType.Seconds);
    this.config.dayPeriod = this.config.hours === '12';

    // A time-only picker has no calendar day to click to close itself, so without action
    // buttons the popup could only ever be dismissed by clicking outside of it.
    const isTimeOnly = !this.config.year && !this.config.month && !this.config.date && this.config.hours !== 'off';
    if (isTimeOnly && !this.inline) {
      this.showActionButtons = true;
    }
  }

  private readDays() {
    // replaced by `getClosestAllowedDate`
    // if (this.maxDate && +this.val > +this.maxDate) {
    //   this.val = this.maxDate;
    // } else if (this.minDate && +this.val < +this.minDate) {
    //   this.val = this.minDate;
    // }

    this.viewMonth = calendarUtils.addMonths(this.val, -this.viewMonthOffset);
    this.monthViews = calendarUtils.createMonthViews(this.viewMonth, this.monthCount, this.firstDayOfWeek);
  }

  /** Keeps the displayed months where they are if `date` is among them, otherwise starts them at `date`'s month. */
  private alignViewTo(date: Date): void {
    const offset = this.viewMonth ? calendarUtils.monthsBetween(this.viewMonth, date) : -1;
    this.viewMonthOffset = offset >= 0 && offset < this.monthCount ? offset : 0;
  }

  /// ///////////////////////////////////
  // Handle input[ngDate] interaction
  /// ///////////////////////////////////
  private onInputTouch = () => {
    document.removeEventListener('pointerdown', this.onFocusOut);

    this.syncFromInput();
    this.isOpen = true;
    this.ngDateDirective.setAriaExpanded(true);
    this.updateAriaActiveDescendant();

    // Position is always computed from the input's real getBoundingClientRect() rather than
    // relying on `.ng-date-popup--relative-wrapper` being laid out at the input's location by CSS
    // alone - that only worked by coincidence for plain block-flow markup, and broke (shifted by
    // the input's own width) whenever the input sat inside a flex/grid/inline parent, since the
    // wrapper is a DOM sibling that gets its own slot in those layout modes.
    this.positionAfterRender();
    this.addPositionListeners();

    document.addEventListener('pointerdown', this.onFocusOut);
  };

  /** Discards anything staged and shows the input's current value. */
  syncFromInput(): void {
    this.pendingCommit = false;
    this.realVal = this.getClosestAllowedDate(this.ngDateDirective.readValue().dtValue);
    this.val = this.realVal;
    this.focusedDate = this.realVal || this._today;
    this.alignViewTo(this.val);
    this.readDays();
  }

  private closePopupInternal(): void {
    if (this.inline) {
      this.ngDateDirective.onTouched();
      return;
    }

    this.isOpen = false;
    this.ngDateDirective.setAriaExpanded(false);
    this.ngDateDirective.setAriaActiveDescendant(null);
    this.removePositionListeners();
    document.removeEventListener('pointerdown', this.onFocusOut);
    this.ngDateDirective.onTouched();
  }

  private updateAriaActiveDescendant(): void {
    if (!this.focusedDate || !this.popupId) {
      this.ngDateDirective.setAriaActiveDescendant(null);
      return;
    }

    this.ngDateDirective.setAriaActiveDescendant(`${this.popupId}-day-${calendarUtils.dayCellId(this.focusedDate)}`);
  }

  private getClosestAllowedDate = (date: Date) => {
    if (typeof date?.getDate !== 'function') return null;

    if (this.isOutOfBounds(date)) {
      if (this.isLowerThanMinDate(date)) {
        return new Date(this.minDate.getTime());
      }

      return new Date(this.maxDate.getTime());
    }

    return new Date(date.getTime());
  };

  private onFocusOut = (e: Event) => {
    if (popupUtils.isInsidePopupOrKeepOpen(e)) {
      return;
    }

    if (this.showActionButtons && this.pendingCommit) {
      this.closePopup();
    } else {
      this.closePopupInternal();
    }
  };

  private commitOrStage(): void {
    if (this.showActionButtons) {
      this.pendingCommit = true;
      // keep calendar highlight / inputs in sync with the staged value even though nothing is committed yet
      this.realVal = new Date(this.val.getTime());
    } else {
      this.ngDateDirective.changeValue(this.val);
      this.realVal = this.ngDateDirective.readValue().dtValue;
      this.val = this.realVal;
    }
  }

  /** Opens the popup as if the input was clicked; no-op for an inline calendar, which is always open. */
  open(): void {
    if (!this.inline && !this.isOpen) {
      this.onInputTouch();
    }
  }

  apply(): void {
    if (this.pendingCommit) {
      this.ngDateDirective.changeValue(this.val);
      this.realVal = this.ngDateDirective.readValue().dtValue;
      this.val = this.realVal;
      this.pendingCommit = false;
    }
    this.closePopupInternal();
  }

  closePopup(): void {
    this.pendingCommit = false;
    this.realVal = this.getClosestAllowedDate(this.ngDateDirective.readValue().dtValue);
    this.val = this.realVal;
    this.closePopupInternal();
  }

  /// ///////////////////////////////////
  // Handle user interaction with popup
  /// ///////////////////////////////////
  setYear($event: number) {
    const yearDelta = $event - this.viewMonth.getFullYear();
    this.val.setDate(1);
    this.val.setFullYear(this.val.getFullYear() + yearDelta);

    // date pipe is 'pure'
    this.val = this.getClosestAllowedDate(this.val);

    this.readDays();
  }

  setDate($event: Date) {
    $event.setHours(this.val.getHours());
    $event.setMinutes(this.val.getMinutes());
    $event.setSeconds(this.val.getSeconds());
    $event.setMilliseconds(this.val.getMilliseconds());

    this.alignViewTo($event);
    this.val = new Date($event.getTime());
    this.val.setFullYear($event.getFullYear());

    this.commitOrStage();

    if (!this.keepOpen && !this.showActionButtons && !(this.config.minutes || this.config.hours !== 'off')) {
      this.closePopupInternal();
    }

    this.readDays();
  }

  addMonth() {
    this.val.setDate(1);
    this.val.setMonth(this.val.getMonth() + 1);

    // date pipe is 'pure'
    this.val = this.getClosestAllowedDate(this.val);

    this.readDays();
  }

  removeMonth() {
    this.val.setDate(1);
    this.val.setMonth(this.val.getMonth() - 1);

    // date pipe is 'pure'
    this.val = this.getClosestAllowedDate(this.val);

    this.readDays();
  }

  setHours($event: any, ngModelHour: NgModel) {
    if (this.minDate || this.maxDate) {
      const tmp = new Date(this.val);
      tmp.setHours($event);

      if (this.isOutOfBounds(tmp)) {
        const v = formatDate(this.val, 'HH', this.locale);
        ngModelHour.reset(v);
        return;
      }
    }

    this.val.setHours($event);
    this.commitOrStage();
    this.readDays();
  }

  setMinutes($event: any, ngModelMinute: NgModel) {
    if ($event % this.timeStep !== 0) {
      $event = Math.round(parseInt($event, 10) / this.timeStep) * this.timeStep;
    }

    if (this.minDate || this.maxDate) {
      const tmp = new Date(this.val);
      tmp.setMinutes($event);

      if (this.isOutOfBounds(tmp)) {
        const v = formatDate(this.val, 'mm', this.locale);
        ngModelMinute.reset(v);
        return;
      }
    }

    this.val.setMinutes($event);
    this.commitOrStage();
    this.readDays();
  }

  setSeconds($event: any, ngModelSecond: NgModel) {
    if (this.minDate || this.maxDate) {
      const tmp = new Date(this.val);
      tmp.setSeconds($event);

      if (this.isOutOfBounds(tmp)) {
        const v = formatDate(this.val, 'ss', this.locale);
        ngModelSecond.reset(v);
        return;
      }
    }

    this.val.setSeconds($event);
    this.commitOrStage();
    this.readDays();
  }

  get displayHour(): number {
    const h24 = this.val.getHours();
    if (this.config.hours !== '12') return h24;
    const h12 = h24 % 12;
    return h12 === 0 ? 12 : h12;
  }

  get isPm(): boolean {
    return this.val.getHours() >= 12;
  }

  setHours12($event: any, ngModelHour: NgModel) {
    let displayed = parseInt($event, 10);
    if (displayed === 12) displayed = 0;
    const newHour24 = this.isPm ? (displayed % 12) + 12 : displayed % 12;
    this.applyHourChange(newHour24, ngModelHour);
  }

  setDayPeriod(period: 'AM' | 'PM'): void {
    const current = this.val.getHours();
    const isCurrentlyPm = current >= 12;

    if ((period === 'PM') === isCurrentlyPm) return; // already in the requested period

    this.applyHourChange(period === 'PM' ? current + 12 : current - 12);
  }

  private applyHourChange(newHour24: number, ngModelHour?: NgModel): void {
    if (this.minDate || this.maxDate) {
      const tmp = new Date(this.val);
      tmp.setHours(newHour24);

      if (this.isOutOfBounds(tmp)) {
        if (ngModelHour) {
          ngModelHour.reset(`${this.displayHour}`);
        }
        return;
      }
    }

    this.val.setHours(newHour24);
    this.commitOrStage();
    this.readDays();
  }

  compareDate(date: Date): boolean {
    if (!this.realVal) {
      return this._today.toLocaleDateString() === date.toLocaleDateString();
    }

    return this.realVal.toLocaleDateString() === date.toLocaleDateString();
  }

  isFocused(date: Date): boolean {
    return !!this.focusedDate && this.focusedDate.toLocaleDateString() === date.toLocaleDateString();
  }

  private onInputKeydown = (e: KeyboardEvent) => {
    if (!this.isOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.onInputTouch();
      }
      return;
    }

    switch (e.key) {
      case 'Escape':
        e.preventDefault();
        if (this.showActionButtons && this.pendingCommit) {
          this.closePopup();
        } else {
          this.closePopupInternal();
        }
        break;
      case 'ArrowLeft':
        if (this.config.date) {
          e.preventDefault();
          this.moveFocusedDate(-1);
        }
        break;
      case 'ArrowRight':
        if (this.config.date) {
          e.preventDefault();
          this.moveFocusedDate(1);
        }
        break;
      case 'ArrowUp':
        if (this.config.date) {
          e.preventDefault();
          this.moveFocusedDate(-7);
        }
        break;
      case 'ArrowDown':
        if (this.config.date) {
          e.preventDefault();
          this.moveFocusedDate(7);
        }
        break;
      case 'PageUp':
        if (this.config.date && !this.wouldBeOutOfBounds(false)) {
          e.preventDefault();
          this.removeMonth();
          this.shiftFocusedDateByMonths(-1);
        }
        break;
      case 'PageDown':
        if (this.config.date && !this.wouldBeOutOfBounds(true)) {
          e.preventDefault();
          this.addMonth();
          this.shiftFocusedDateByMonths(1);
        }
        break;
      case 'Enter':
      case ' ':
        if (this.config.date && !this.isOutOfBounds(this.focusedDate)) {
          e.preventDefault();
          this.setDate(new Date(this.focusedDate));
        }
        break;
    }
  };

  private moveFocusedDate(deltaDays: number): void {
    const candidate = new Date(this.focusedDate);
    candidate.setDate(candidate.getDate() + deltaDays);

    if (this.isOutOfBounds(candidate)) return;

    this.focusedDate = candidate;

    const offset = calendarUtils.monthsBetween(this.viewMonth, candidate);
    if (offset < 0 || offset >= this.monthCount) {
      // scroll the view just far enough: the candidate becomes the first or the last displayed month
      this.viewMonthOffset = offset < 0 ? 0 : this.monthCount - 1;
      this.val.setDate(1);
      this.val.setFullYear(candidate.getFullYear());
      this.val.setMonth(candidate.getMonth());
      this.readDays();
    }

    this.updateAriaActiveDescendant();
  }

  private shiftFocusedDateByMonths(delta: number): void {
    this.focusedDate = calendarUtils.shiftByMonths(this.focusedDate, delta);
    this.updateAriaActiveDescendant();
  }

  isOutOfBounds(date: Date) {
    return this.isLowerThanMinDate(date) || this.isHigherThanMaxDate(date);
  }

  isHigherThanMaxDate(date: Date) {
    return this.maxDate && +date > +this.maxDate;
  }

  isLowerThanMinDate(date: Date) {
    return this.minDate && +date < +this.minDate;
  }

  wouldBeOutOfBounds(isAdd: boolean) {
    const tmp = new Date(this.val);
    tmp.setDate(1);
    tmp.setMonth(tmp.getMonth() - this.viewMonthOffset);

    if (!isAdd) {
      tmp.setDate(0);
    } else {
      tmp.setMonth(tmp.getMonth() + this.monthCount);
    }

    return this.isOutOfBounds(tmp);
  }
}

export const calendarUtils = {
  /** First day of the month `delta` months away from `date`'s month. */
  addMonths: (date: Date, delta: number): Date => new Date(date.getFullYear(), date.getMonth() + delta, 1),

  monthsBetween: (from: Date, to: Date): number => (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth(),

  /** Same day `delta` months away, clamped to the target month's length (31.1. + 1 month -> 28./29.2.). */
  shiftByMonths: (date: Date, delta: number): Date => {
    const target = new Date(date.getFullYear(), date.getMonth() + delta, 1);
    const lastDayOfTarget = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    return new Date(target.getFullYear(), target.getMonth(), Math.min(date.getDate(), lastDayOfTarget));
  },

  createMonthViews: (firstMonth: Date, count: number, firstDayOfWeek: WeekDay): MonthView[] =>
    Array.from({ length: count }, (_, index) => {
      const month = calendarUtils.addMonths(firstMonth, index);
      return { month, days: calendarUtils.createCalendar(month.getFullYear(), month.getMonth(), firstDayOfWeek) };
    }),

  // months are 0 based!!! (january = 0)
  createCalendar: (year: number, month: number, firstDayOfWeek: WeekDay) => {
    const days: CalendarDay[] = [];

    const currMonthDays = new Date(year, month + 1, 0).getDate();

    // if firstDayOfMonth is first day of week, show previous week (same for lastDayOfMonth
    const firstDayOfMonth = calendarUtils.getDayOfWeek(new Date(year, month, 1), firstDayOfWeek) || 7;
    const lastDayOfMonth = 6 - calendarUtils.getDayOfWeek(new Date(year, month, currMonthDays), firstDayOfWeek) || 7;

    const nextYearNumber = month === 11 ? year + 1 : year;
    const nextMonthNumber = (month + 1 + 12) % 12;

    const prevYearNumber = month === 0 ? year - 1 : year;
    const prevMonthNumber = (month - 1 + 12) % 12;
    const prevMonthDays = new Date(year, prevMonthNumber + 1, 0).getDate();

    const prevMonthStart = prevMonthDays - firstDayOfMonth;
    for (let i = 1; i <= firstDayOfMonth; i++) {
      const day = prevMonthStart + i;
      const date = new Date(prevYearNumber, prevMonthNumber, day);
      const dayOfWeek = calendarUtils.getDayOfWeek(date, firstDayOfWeek);
      days.push({ day, currentMonth: false, date, dayOfWeek });
    }

    for (let j = 1; j <= currMonthDays; j++) {
      const date = new Date(year, month, j);
      const dayOfWeek = calendarUtils.getDayOfWeek(date, firstDayOfWeek);
      days.push({ day: j, currentMonth: true, date, dayOfWeek });
    }

    for (let k = 1; k <= lastDayOfMonth; k++) {
      const date = new Date(nextYearNumber, nextMonthNumber, k);
      const dayOfWeek = calendarUtils.getDayOfWeek(date, firstDayOfWeek);
      days.push({ day: k, currentMonth: false, date, dayOfWeek });
    }

    return days;
  },

  getDayOfWeek: (date: Date, firstDayOfWeek: WeekDay): number => {
    return (date.getDay() - firstDayOfWeek + 7) % 7;
  },

  dayCellId: (date: Date): number => {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  },
};

export interface MonthView {
  month: Date;
  days: CalendarDay[];
}

export interface CalendarDay {
  day: number;
  dayOfWeek: number;
  date: Date;
  currentMonth: boolean;
}

// TODO - mfilo - 31.01.2021 - implement
export type CalendarContentType =
  | 'year-picker' // yyyy -> 2012
  | 'month-picker' // MM, yyyy -> Dec, 2012
  | 'standalone-month-picker' // LLLL -> December
  | 'date-picker' // d.M.yyyy -> 1.12.2012
  | 'date-time-picker' // dd.MM.yyyy, H:mm -> 1.12.2012, 4:18
  | 'time-picker' // H:mm -> 4:18
  | 'day-picker'; // EEEE -> Tuesday
