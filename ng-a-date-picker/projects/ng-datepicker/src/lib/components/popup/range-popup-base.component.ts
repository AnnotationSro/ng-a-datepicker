import { Directive, ElementRef, Input, OnDestroy, OnInit } from '@angular/core';
import { getWeekStartByLocale } from 'weekstart';
import { NgDateRangeDirectiveApi } from '../../directives/ng-date-range/ng-date-range.directive.api';
import { DateRange } from '../../model/ng-date-range-public.model';
import { DateRangePreset } from '../../model/ng-date-range-presets';
import { WeekDay } from '../../ng-datepicker.module';
import { popupUtils, PositionedPopupBase } from './positioned-popup-base.component';
import { calendarUtils, MonthView } from './popup-base.component';

/**
 * Shared interaction logic for the range popup (dates only - no time-of-day), independent of
 * which visual theme (template) is used. Mirrors PopupBaseComponent's structure/positioning but
 * tracks a start/end pair instead of a single value.
 */
@Directive()
export abstract class RangePopupBaseComponent extends PositionedPopupBase<NgDateRangeDirectiveApi> implements OnInit, OnDestroy {
  @Input()
  public ngDateRangeDirective: NgDateRangeDirectiveApi = null;

  @Input()
  public locale: string = undefined;

  @Input() public keepOpen: boolean = false;
  @Input() public showActionButtons: boolean = false;

  @Input() public maxDate: Date;
  @Input() public minDate: Date;

  @Input() set presets(presets: DateRangePreset<unknown>[]) {
    this._presets = presets ?? [];
    if (this.isOpen) {
      this.resolvePresets();
    }
  }

  get presets(): DateRangePreset<unknown>[] {
    return this._presets;
  }

  private _presets: DateRangePreset<unknown>[] = [];

  @Input() public presetsTitle = 'Presets';
  /** False hides the built-in presets column; the presets still work through selectPreset(id). */
  @Input() public showPresets = true;

  protected get directiveApi(): NgDateRangeDirectiveApi {
    return this.ngDateRangeDirective;
  }

  public isOpen = false;
  public monthViews: MonthView[] = [];
  public localizedDays: string[];

  public rangeStart: Date | null = null;
  public rangeEnd: Date | null = null;
  public hoverDate: Date | null = null;
  public focusedDate: Date;
  public resolvedPresets: ResolvedRangePreset[] = [];

  private pendingRange: DateRange | null = null;
  /** Set while a preset's range is staged (showActionButtons), so Apply can report which preset it was. */
  private pendingPreset: { id: unknown } | null = null;
  private firstDayOfWeek: WeekDay;
  private _viewDate: Date;
  private _today: Date;

  set rangeValue(range: DateRange) {
    this.rangeStart = range?.start ?? null;
    this.rangeEnd = range?.end ?? null;
  }

  get viewDate(): Date {
    if (!this._viewDate) {
      this._viewDate = new Date(this.rangeStart || this._today);
    }
    return this._viewDate;
  }

  constructor(_elementRef: ElementRef<HTMLElement>) {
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

    this.ngDateRangeDirective.addEventListenerToInput('pointerup', this.onInputTouch);
    this.addKeyboardListeners(this.onInputKeydown);
    this.movePopupIfAppended();
  }

  ngOnDestroy(): void {
    this.ngDateRangeDirective.removeEventListenerFromInput('pointerup', this.onInputTouch);
    this.removeKeyboardListeners(this.onInputKeydown);
    document.removeEventListener('pointerdown', this.onFocusOut);
    super.ngOnDestroy();
  }

  /// ///////////////////////////////////
  // Component setup
  /// ///////////////////////////////////
  private localizeComponent(): void {
    if (!this.locale) {
      this.locale = this.ngDateRangeDirective.getLocale();
    }

    this.firstDayOfWeek = getWeekStartByLocale(this.locale);

    this.localizedDays = JSON.parse(JSON.stringify(this.daysForLocale(this.locale)));
    const tmp = this.localizedDays.splice(0, this.firstDayOfWeek);
    this.localizedDays = this.localizedDays.concat(tmp);
  }

  daysForLocale(localeName = 'en-US') {
    const format = new Intl.DateTimeFormat(localeName, { weekday: 'short' });
    return Array.from({ length: 7 }, (_, i) => format.format(new Date(`2023-01-${i + 1}`)));
  }

  private readDays(): void {
    this.monthViews = calendarUtils.createMonthViews(this.viewDate, this.monthCount, this.firstDayOfWeek);
  }

  /// ///////////////////////////////////
  // Handle input[ngDateRange] interaction
  /// ///////////////////////////////////
  private onInputTouch = () => {
    document.removeEventListener('pointerdown', this.onFocusOut);

    const current = this.ngDateRangeDirective.readValue().dtValue;
    this.rangeStart = current?.start ?? null;
    this.rangeEnd = current?.end ?? null;
    this.hoverDate = null;
    this._viewDate = new Date(this.rangeStart || this._today);
    this.focusedDate = this.rangeStart || this._today;

    this.resolvePresets();
    this.readDays();
    this.keyboardNavigation = false;
    this.isOpen = true;
    this.ngDateRangeDirective.setAriaExpanded(true);
    this.updateAriaActiveDescendant();

    this.positionAfterRender();
    this.addPositionListeners();

    document.addEventListener('pointerdown', this.onFocusOut);
  };

  /**
   * Discards anything staged and shows the input's current range. The view only moves when neither
   * end of the range is in the displayed month, so committing the first click of a selection made
   * in another month doesn't jump the calendar away from where the user is picking the second one.
   */
  syncFromInput(): void {
    const current = this.ngDateRangeDirective.readValue().dtValue;
    this.rangeStart = current?.start ?? null;
    this.rangeEnd = current?.end ?? null;
    this.pendingRange = null;
    this.pendingPreset = null;
    this.hoverDate = null;

    if (!this.isInView(this.rangeStart) && !this.isInView(this.rangeEnd)) {
      this._viewDate = new Date(this.rangeStart || this._today);
    }
    this.focusedDate = this.rangeStart || this._today;
    this.resolvePresets();
    this.readDays();
  }

  private isInView(date: Date | null): boolean {
    if (!date) return false;
    const offset = calendarUtils.monthsBetween(this.viewDate, date);
    return offset >= 0 && offset < this.monthCount;
  }

  private closePopupInternal(): void {
    if (this.inline) {
      this.ngDateRangeDirective.onTouched();
      return;
    }

    this.isOpen = false;
    this.keyboardNavigation = false;
    this.ngDateRangeDirective.setAriaExpanded(false);
    this.ngDateRangeDirective.setAriaActiveDescendant(null);
    this.removePositionListeners();
    document.removeEventListener('pointerdown', this.onFocusOut);
    this.ngDateRangeDirective.onTouched();
  }

  protected updateAriaActiveDescendant(): void {
    if (!this.keyboardNavigation || !this.focusedDate || !this.popupId) {
      this.ngDateRangeDirective.setAriaActiveDescendant(null);
      return;
    }

    this.ngDateRangeDirective.setAriaActiveDescendant(`${this.popupId}-day-${calendarUtils.dayCellId(this.focusedDate)}`);
  }

  private onFocusOut = (e: Event) => {
    if (popupUtils.isInsidePopupOrKeepOpen(e)) {
      return;
    }

    if (this.showActionButtons && this.pendingRange) {
      this.closePopup();
    } else {
      this.closePopupInternal();
    }
  };

  private commitOrStage(): void {
    const range: DateRange = { start: this.rangeStart, end: this.rangeEnd };

    if (this.showActionButtons) {
      this.pendingRange = range;
    } else {
      this.ngDateRangeDirective.changeValue(range);
      const committed = this.ngDateRangeDirective.readValue().dtValue;
      this.rangeStart = committed?.start ?? null;
      this.rangeEnd = committed?.end ?? null;
    }
  }

  /** Opens the popup as if the input was clicked; no-op for an inline calendar, which is always open. */
  open(): void {
    if (!this.inline && !this.isOpen) {
      this.onInputTouch();
    }
  }

  apply(): void {
    // read before changeValue: committing re-syncs an inline calendar, which clears it
    const appliedPreset = this.pendingPreset;
    this.pendingPreset = null;

    if (this.pendingRange) {
      this.ngDateRangeDirective.changeValue(this.pendingRange);
      const committed = this.ngDateRangeDirective.readValue().dtValue;
      this.rangeStart = committed?.start ?? null;
      this.rangeEnd = committed?.end ?? null;
      this.pendingRange = null;

      if (appliedPreset) {
        this.ngDateRangeDirective.notifyPresetSelected(appliedPreset.id);
      }
    }
    this.closePopupInternal();
  }

  closePopup(): void {
    this.pendingRange = null;
    this.pendingPreset = null;
    const current = this.ngDateRangeDirective.readValue().dtValue;
    this.rangeStart = current?.start ?? null;
    this.rangeEnd = current?.end ?? null;
    this.closePopupInternal();
  }

  /// ///////////////////////////////////
  // Handle user interaction with popup
  /// ///////////////////////////////////
  setDate(date: Date): void {
    if (this.isOutOfBounds(date)) return;

    if (!this.rangeStart || this.rangeEnd) {
      // starting a fresh selection
      this.rangeStart = date;
      this.rangeEnd = null;
    } else if (date < this.rangeStart) {
      this.rangeEnd = this.rangeStart;
      this.rangeStart = date;
    } else {
      this.rangeEnd = date;
    }

    this.pendingPreset = null;
    this.hoverDate = null;
    this.commitOrStage();

    if (this.rangeEnd && !this.keepOpen && !this.showActionButtons) {
      this.closePopupInternal();
    }

    this.readDays();
  }

  applyPreset(item: ResolvedRangePreset): void {
    if (this.isPresetDisabled(item)) return;

    this.rangeStart = new Date(item.start);
    this.rangeEnd = new Date(item.end);
    this.hoverDate = null;
    this.focusedDate = this.rangeStart;
    if (!this.isInView(this.rangeStart) && !this.isInView(this.rangeEnd)) {
      this._viewDate = calendarUtils.addMonths(this.rangeStart, 0);
    }

    this.commitOrStage();

    if (this.showActionButtons) {
      this.pendingPreset = { id: item.preset.id };
    } else {
      this.ngDateRangeDirective.notifyPresetSelected(item.preset.id);
      if (!this.keepOpen) {
        this.closePopupInternal();
      }
    }

    this.readDays();
    this.updateAriaActiveDescendant();
  }

  /**
   * Selects a preset by its id, e.g. from a control outside the popup. With the popup open it behaves
   * like clicking the preset button; closed, it commits right away since there is no Apply to wait for.
   * Returns false when no such preset exists or it is disabled by min/max.
   */
  selectPresetById(id: unknown): boolean {
    if (!this.isOpen) {
      this.resolvePresets();
    }

    const item = this.resolvedPresets.find((resolved) => resolved.preset.id === id);
    if (!item || this.isPresetDisabled(item)) return false;

    if (this.isOpen) {
      this.applyPreset(item);
    } else {
      this.ngDateRangeDirective.changeValue({ start: new Date(item.start), end: new Date(item.end) });
      this.ngDateRangeDirective.notifyPresetSelected(item.preset.id);
    }
    return true;
  }

  /** Blocked rather than trimmed when outside min/max: a trimmed range would no longer match its label. */
  isPresetDisabled(item: ResolvedRangePreset): boolean {
    return !item.start || !item.end || this.isOutOfBounds(item.start) || this.isOutOfBounds(item.end);
  }

  isPresetActive(item: ResolvedRangePreset): boolean {
    return (
      !!item.start &&
      !!this.rangeStart &&
      !!this.rangeEnd &&
      this.stripTime(this.rangeStart).getTime() === item.start.getTime() &&
      this.stripTime(this.rangeEnd).getTime() === item.end.getTime()
    );
  }

  /** Evaluated on every open/sync, so relative presets ("last 7 days") count from the current day. */
  private resolvePresets(): void {
    const today = this.stripTime(new Date());

    this.resolvedPresets = this.presets.map((preset) => {
      const range = preset.range(new Date(today), { firstDayOfWeek: this.firstDayOfWeek });
      if (!range?.start || !range?.end) {
        return { preset, start: null, end: null };
      }

      const [start, end] = [this.stripTime(range.start), this.stripTime(range.end)].sort((a, b) => a.getTime() - b.getTime());
      return { preset, start, end };
    });
  }

  onDayHover(date: Date): void {
    if (this.rangeStart && !this.rangeEnd) {
      this.hoverDate = date;
    }
  }

  setYear(year: number): void {
    if (!Number.isInteger(year)) return;

    // setFullYear, unlike the Date constructor, doesn't map years 0-99 to 1900-1999 (typing "2" on the way to "2025")
    const month = this.viewDate.getMonth();
    let viewDate = new Date(0);
    viewDate.setFullYear(year, month, 1);
    viewDate.setHours(0, 0, 0, 0);
    const lastDayOfMonth = new Date(viewDate);
    lastDayOfMonth.setFullYear(year, month + 1, 0);

    if (this.maxDate && viewDate > this.maxDate) {
      viewDate = new Date(this.maxDate.getFullYear(), this.maxDate.getMonth(), 1);
    } else if (this.minDate && lastDayOfMonth < this.minDate) {
      viewDate = new Date(this.minDate.getFullYear(), this.minDate.getMonth(), 1);
    }

    this._viewDate = viewDate;
    this.readDays();
  }

  addMonth(): void {
    this._viewDate = new Date(this.viewDate.getFullYear(), this.viewDate.getMonth() + 1, 1);
    this.readDays();
  }

  removeMonth(): void {
    this._viewDate = new Date(this.viewDate.getFullYear(), this.viewDate.getMonth() - 1, 1);
    this.readDays();
  }

  isRangeStart(date: Date): boolean {
    return !!this.rangeStart && this.rangeStart.toLocaleDateString() === date.toLocaleDateString();
  }

  isRangeEnd(date: Date): boolean {
    return !!this.rangeEnd && this.rangeEnd.toLocaleDateString() === date.toLocaleDateString();
  }

  isInRange(date: Date): boolean {
    const range = this.getEffectiveRange();
    if (!range) return false;

    const strippedDate = this.stripTime(date);
    return strippedDate >= range.lo && strippedDate <= range.hi;
  }

  // Whether `date` is the low/high end of the *currently highlighted* range - which, while the
  // user is still previewing (rangeStart set, rangeEnd not yet picked), is the hovered/keyboard-
  // focused date rather than rangeEnd. Used to round only the true end-caps of the highlighted
  // band (`:first-child`/`:last-child` can't do this - those only ever match the first/last cell
  // of the whole 42-cell grid, not the first/last cell of a highlighted subset within it).
  isRangeEdgeStart(date: Date): boolean {
    const range = this.getEffectiveRange();
    return !!range && this.stripTime(date).getTime() === range.lo.getTime();
  }

  isRangeEdgeEnd(date: Date): boolean {
    const range = this.getEffectiveRange();
    return !!range && this.stripTime(date).getTime() === range.hi.getTime();
  }

  private getEffectiveRange(): { lo: Date; hi: Date } | null {
    if (!this.rangeStart) return null;

    const effectiveEnd = this.rangeEnd || this.hoverDate;
    if (!effectiveEnd) return null;

    const [lo, hi] = this.rangeStart <= effectiveEnd ? [this.rangeStart, effectiveEnd] : [effectiveEnd, this.rangeStart];
    return { lo: this.stripTime(lo), hi: this.stripTime(hi) };
  }

  private stripTime(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  isFocused(date: Date): boolean {
    return this.keyboardNavigation && !!this.focusedDate && this.focusedDate.toLocaleDateString() === date.toLocaleDateString();
  }

  private onInputKeydown = (e: KeyboardEvent) => {
    if (!this.isOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.onInputTouch();
        this.setKeyboardNavigation(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.showActionButtons && this.pendingRange) {
        this.closePopup();
      } else {
        this.closePopupInternal();
      }
      return;
    }

    if (!this.keyboardNavigation) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.setKeyboardNavigation(true);
      }
      return;
    }

    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        this.moveFocusedDate(-1);
        break;
      case 'ArrowRight':
        e.preventDefault();
        this.moveFocusedDate(1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        this.moveFocusedDate(-7);
        break;
      case 'ArrowDown':
        e.preventDefault();
        this.moveFocusedDate(7);
        break;
      case 'PageUp':
        if (!this.wouldBeOutOfBounds(false)) {
          e.preventDefault();
          this.removeMonth();
          this.shiftFocusedDateByMonths(-1);
        }
        break;
      case 'PageDown':
        if (!this.wouldBeOutOfBounds(true)) {
          e.preventDefault();
          this.addMonth();
          this.shiftFocusedDateByMonths(1);
        }
        break;
      case 'Enter':
      case ' ':
        if (!this.isOutOfBounds(this.focusedDate)) {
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
    this.onDayHover(candidate); // keyboard cursor previews the range the same way mouse hover does

    const offset = calendarUtils.monthsBetween(this.viewDate, candidate);
    if (offset < 0 || offset >= this.monthCount) {
      // scroll the view just far enough: the candidate becomes the first or the last displayed month
      this._viewDate = calendarUtils.addMonths(candidate, offset < 0 ? 0 : -(this.monthCount - 1));
      this.readDays();
    }

    this.updateAriaActiveDescendant();
  }

  private shiftFocusedDateByMonths(delta: number): void {
    this.focusedDate = calendarUtils.shiftByMonths(this.focusedDate, delta);
    this.updateAriaActiveDescendant();
  }

  isOutOfBounds(date: Date): boolean {
    return this.isLowerThanMinDate(date) || this.isHigherThanMaxDate(date);
  }

  isHigherThanMaxDate(date: Date): boolean {
    return !!this.maxDate && +date > +this.maxDate;
  }

  isLowerThanMinDate(date: Date): boolean {
    return !!this.minDate && +date < +this.minDate;
  }

  wouldBeOutOfBounds(isAdd: boolean): boolean {
    const tmp = new Date(this.viewDate);

    if (!isAdd) {
      tmp.setDate(0);
    } else {
      tmp.setDate(1);
      tmp.setMonth(tmp.getMonth() + this.monthCount);
    }

    return this.isOutOfBounds(tmp);
  }
}

export interface ResolvedRangePreset {
  preset: DateRangePreset<unknown>;
  /** Local midnight; null when the preset returned an incomplete range. */
  start: Date | null;
  end: Date | null;
}
