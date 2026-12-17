import { formatDate, ɵgetDOM as getDOM } from '@angular/common';
import {
  ComponentRef,
  Directive,
  ElementRef,
  EventEmitter,
  forwardRef,
  HostListener,
  Inject,
  Input,
  LOCALE_ID,
  OnChanges,
  OnDestroy,
  OnInit,
  Optional,
  Output,
  Renderer2,
  RendererStyleFlags2,
  SimpleChanges,
  ViewContainerRef,
} from '@angular/core';
import { AbstractControl, COMPOSITION_BUFFER_MODE, ControlValueAccessor, NG_VALIDATORS, NG_VALUE_ACCESSOR, ValidationErrors, Validator } from '@angular/forms';
import { BasicDateFormat } from '@annotation/ng-parse';
import { DateRangePreset } from '../../model/ng-date-range-presets';
import { NG_DATEPICKER_CONF } from '../../conf/ng-datepicker.conf.token';
import { NgDatepickerConf } from '../../conf/ng-datepicker.conf';
import { HtmlValueConfig, NgDateConfig } from '../../model/ng-date-public.model';
import { ApiNgDateRangeModelValueConverter, DateRange, StandardRangeModelValueConverters } from '../../model/ng-date-range-public.model';
import { DefaultDateRangeModelValueConverter } from '../../converters/DefaultDateRangeModelValueConverter';
import { DefaultFormattedRangeModelValueConverter } from '../../converters/DefaultFormattedRangeModelValueConverter';
import { RangePopupComponent } from '../../components/popup/range-popup.component';
import { ModernRangePopupComponent } from '../../components/popup/modern-range-popup.component';
import { RangePopupBaseComponent } from '../../components/popup/range-popup-base.component';
import { NgDateConfigUtil } from '../../conf/ng-date.config.util';
import { HasNgDateConf } from '../../conf/has-ng-date-conf';
import { NgDateRangeDirectiveApi, NgDateRangeValue } from './ng-date-range.directive.api';
import { ParseService } from '../../services/parse.service';
import { createClearButton, updateClearButtonVisibility } from '../ng-date/clear-button.util';

/**
 * We must check whether the agent is Android because composition events
 * behave differently between iOS and Android.
 */
function isAndroid(): boolean {
  const userAgent = getDOM() ? getDOM().getUserAgent() : '';
  return /android (\d+)/.test(userAgent.toLowerCase());
}

@Directive({
  selector: '[ngDateRange]',
  exportAs: 'ngDateRange',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => NgDateRangeDirective),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => NgDateRangeDirective),
      multi: true,
    },
  ],
})
export class NgDateRangeDirective
  implements ControlValueAccessor, Validator, HasNgDateConf, NgDateRangeDirectiveApi, OnInit, OnDestroy, OnChanges
{
  @Input() disabled: boolean;

  @Input() disablePopup: boolean = false;
  @Input() disableSelectOnFocus: boolean = false;
  @Input() keepOpen: boolean = false;
  /** Shows the calendar permanently below the input instead of as a popup. */
  @Input() inline: boolean = false;
  /** How many consecutive months the calendar shows side by side. */
  @Input() months: number = 1;
  /** Quick-pick buttons next to the calendar; falls back to `rangePresets` of NG_DATEPICKER_CONF. */
  @Input() presets: DateRangePreset<unknown>[] | null = null;
  /** Shows the built-in presets column; turn it off to drive the presets from your own UI via selectPreset(id). */
  @Input() showPresets: boolean = true;

  /** Emits the `id` of a preset once its range is committed (on click, or on Apply with showActionButtons). */
  @Output() presetSelected = new EventEmitter<any>();
  @Input() showActionButtons: boolean = false;
  @Input() appendTo: string;
  @Input() clearable: boolean = false;
  @Input() modernTheme: boolean = false;
  @Input() rangeSeparator: string = ' - ';

  private static idCounter = 0;
  private popupId = `ng-date-range-popup-${NgDateRangeDirective.idCounter++}`;
  private clearBtnEl: HTMLElement | null = null;

  private _minDate: any;
  @Input() set minDate(val: any) {
    this._minDate = val;

    if (this.popupComponent) {
      this.popupComponent.instance.minDate = val ? this.parse.toDate(val) : undefined;
    }
    this.onValidatorChange?.();
  }

  get minDate() {
    return this._minDate;
  }

  private _maxDate: any;
  @Input() set maxDate(val: any) {
    this._maxDate = val;

    if (this.popupComponent) {
      this.popupComponent.instance.maxDate = val ? this.parse.toDate(val) : undefined;
    }
    this.onValidatorChange?.();
  }

  get maxDate() {
    return this._maxDate;
  }

  private popupComponent: ComponentRef<RangePopupBaseComponent> | null = null;

  // displayFormat for each endpoint reuses the exact same resolution as the single-date directive
  @Input('ngDateRange')
  ngDateConfig: NgDateConfig | BasicDateFormat = null;

  @Input('ngDateRangeModelConverter')
  rangeModelConverterConfig: StandardRangeModelValueConverters | ApiNgDateRangeModelValueConverter<any> = null;

  dtValue: DateRange = { start: null, end: null };
  private ngValue: any = null;

  onChange: (value: any) => void;
  onTouched: () => void;
  private onValidatorChange?: () => void;

  private _composing = false;

  constructor(
    private _renderer: Renderer2,
    private elementRef: ElementRef,
    private _viewContainerRef: ViewContainerRef,
    private parse: ParseService,
    @Optional() @Inject(NG_DATEPICKER_CONF) public ngDatepickerConf: NgDatepickerConf,
    @Inject(LOCALE_ID) public locale: string,
    @Optional() @Inject(COMPOSITION_BUFFER_MODE) private _compositionMode: boolean
  ) {
    if (this._compositionMode == null) {
      this._compositionMode = !isAndroid();
    }
  }

  ngOnInit() {
    if (!this.disablePopup) {
      const popupCtor = this.modernTheme ? ModernRangePopupComponent : RangePopupComponent;
      this.popupComponent = this._viewContainerRef.createComponent(popupCtor);
      this.popupComponent.instance.ngDateRangeDirective = this;

      // browser autocomplete would overlay popup
      this._renderer.setProperty(this.elementRef.nativeElement, 'autocomplete', 'off');

      this.popupComponent.instance.keepOpen = this.keepOpen;
      this.popupComponent.instance.showActionButtons = this.showActionButtons;
      this.popupComponent.instance.appendTo = this.inline ? undefined : this.appendTo;
      this.popupComponent.instance.inline = this.inline;
      this.popupComponent.instance.monthCount = this.monthCount;
      this.popupComponent.instance.presets = this.resolvedPresets;
      this.popupComponent.instance.showPresets = this.showPresets;
      this.popupComponent.instance.presetsTitle = this.ngDatepickerConf?.labels?.rangePresets ?? 'Presets';
      this.popupComponent.instance.isDisabled = `${this.disabled}` === 'true';
      this.popupComponent.instance.popupId = this.popupId;

      if (this.inline) {
        this._renderer.addClass(this.elementRef.nativeElement, 'ng-date-input--inline');
        this._renderer.addClass(this.popupComponent.location.nativeElement, 'ng-date-popup-host--inline');
        if (this.showPresets && this.resolvedPresets.length) {
          this._renderer.addClass(this.elementRef.nativeElement, 'ng-date-input--inline-presets');
        }
        // lets the input's CSS width follow the calendar's, which grows with the month count
        this._renderer.setStyle(this.elementRef.nativeElement, '--ng-date-month-count', String(this.monthCount), RendererStyleFlags2.DashCase);
        // lets the CSS stack the months on narrow screens for the input too (media queries can't read the variable)
        this._renderer.addClass(this.elementRef.nativeElement, `ng-date-input--months-${this.monthCount}`);
        if (this.modernTheme) {
          this._renderer.addClass(this.elementRef.nativeElement, 'ng-date-input--inline-modern');
        }
      } else {
        this._renderer.setAttribute(this.elementRef.nativeElement, 'aria-haspopup', 'dialog');
        this._renderer.setAttribute(this.elementRef.nativeElement, 'aria-expanded', 'false');
      }
      this._renderer.setAttribute(this.elementRef.nativeElement, 'aria-controls', this.popupId);
      this._renderer.setAttribute(this.popupComponent.location.nativeElement, 'id', this.popupId);

      if (this.minDate) {
        this.popupComponent.instance.minDate = this.parse.toDate(this.minDate);
      }

      if (this.maxDate) {
        this.popupComponent.instance.maxDate = this.parse.toDate(this.maxDate);
      }
    }

    if (this.clearable) {
      this.setupClearButton();
    }
  }

  private toggleInlinePresetsClass(): void {
    if (!this.inline) return;
    if (this.showPresets && this.resolvedPresets.length) {
      this._renderer.addClass(this.elementRef.nativeElement, 'ng-date-input--inline-presets');
    } else {
      this._renderer.removeClass(this.elementRef.nativeElement, 'ng-date-input--inline-presets');
    }
  }

  private get resolvedPresets(): DateRangePreset<unknown>[] {
    return this.presets ?? this.ngDatepickerConf?.rangePresets ?? [];
  }

  private get monthCount(): number {
    const count = Math.floor(Number(this.months));
    return count >= 1 ? count : 1;
  }

  ngOnChanges(changes: SimpleChanges) {
    if (this.popupComponent && changes.presets) {
      this.popupComponent.instance.presets = this.resolvedPresets;
    }
    if (this.popupComponent && changes.showPresets) {
      this.popupComponent.instance.showPresets = this.showPresets;
      this.toggleInlinePresetsClass();
    }

    if (this.popupComponent && changes.disabled?.previousValue !== changes.disabled?.currentValue) {
      this.popupComponent.instance.isDisabled = `${this.disabled}` === 'true';

      if (`${this.disabled}` === 'true') {
        this.popupComponent.instance.ngOnDestroy();
      }

      if (`${this.disabled}` === 'false') {
        this.popupComponent.instance.ngOnInit();
      }
    }
  }

  /** Opens the calendar popup, e.g. from your own button. No-op for an inline calendar. */
  open(): void {
    if (this.isDisabled) return;
    this.popupComponent?.instance.open();
  }

  /** Commits a selection staged by showActionButtons and closes the popup - the same as its Apply button. */
  apply(): void {
    const popup = this.popupComponent?.instance;
    if (popup?.isOpen) {
      popup.apply();
    }
  }

  /** Discards a selection staged by showActionButtons and closes the popup - the same as its Close button. */
  close(): void {
    const popup = this.popupComponent?.instance;
    if (popup?.isOpen) {
      popup.closePopup();
    }
  }

  /**
   * Selects a preset by its id, e.g. from your own button. With the popup open it acts like clicking the preset;
   * closed (or inline), the range is committed right away. Returns false if the preset doesn't exist or is disabled.
   */
  selectPreset(id: unknown): boolean {
    if (this.isDisabled) return false;
    return this.popupComponent?.instance.selectPresetById(id) ?? false;
  }

  notifyPresetSelected(id: unknown): void {
    this.presetSelected.emit(id);
  }

  private get isDisabled(): boolean {
    return `${this.disabled}` === 'true';
  }

  ngOnDestroy() {
    if (this.popupComponent) {
      this.popupComponent.destroy();
    }
  }

  addEventListenerToInput<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: HTMLInputElement, ev: HTMLElementEventMap[K]) => any,
    options?: boolean | AddEventListenerOptions
  ): void {
    if (`${this.disabled}` === 'true') {
      return;
    }

    this.elementRef.nativeElement.addEventListener(type, listener, options);
  }

  removeEventListenerFromInput<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: HTMLInputElement, ev: HTMLElementEventMap[K]) => any,
    options?: boolean | EventListenerOptions
  ): void {
    this.elementRef.nativeElement.removeEventListener(type, listener, options);
  }

  getInputHeight(): number {
    return (this.elementRef.nativeElement as HTMLElement).getBoundingClientRect().height;
  }

  getInputRect(): DOMRect {
    return (this.elementRef.nativeElement as HTMLElement).getBoundingClientRect();
  }

  setAriaExpanded(expanded: boolean): void {
    this._renderer.setAttribute(this.elementRef.nativeElement, 'aria-expanded', String(expanded));
  }

  setAriaActiveDescendant(id: string | null): void {
    if (id) {
      this._renderer.setAttribute(this.elementRef.nativeElement, 'aria-activedescendant', id);
    } else {
      this._renderer.removeAttribute(this.elementRef.nativeElement, 'aria-activedescendant');
    }
  }

  private setupClearButton(): void {
    this.clearBtnEl = createClearButton(this._renderer, this.elementRef.nativeElement, this.modernTheme, () => this.clearValue());
    this.updateClearButtonVisibility();
  }

  private updateClearButtonVisibility(): void {
    updateClearButtonVisibility(this._renderer, this.clearBtnEl, this.elementRef.nativeElement as HTMLInputElement);
  }

  private clearValue(): void {
    this.writeValue(null);
    this.dtValue = { start: null, end: null };
    this.ngValue = null;
    this.onChange(this.ngValue);
    this.onTouched();

    this.popupComponent?.instance?.closePopup();

    this.elementRef.nativeElement.focus();
  }

  /** Errors use the keys of the single-date validators: `minDate` / `maxDate`. */
  validate(control: AbstractControl): ValidationErrors | null {
    if (!control.value || (!this.minDate && !this.maxDate)) return null;

    const range = this.convertNgValueToDtValue(control.value, undefined);
    const ends = [range?.start, range?.end].filter((date) => !!date);
    const min = this.minDate ? this.parse.toDate(this.minDate) : null;
    const max = this.maxDate ? this.parse.toDate(this.maxDate) : null;

    const errors: ValidationErrors = {};
    if (min && ends.some((date) => +date < +min)) {
      errors.minDate = { rejectedValue: control.value, minDateAllowed: this.minDate };
    }
    if (max && ends.some((date) => +date > +max)) {
      errors.maxDate = { rejectedValue: control.value, maxDateAllowed: this.maxDate };
    }
    return Object.keys(errors).length ? errors : null;
  }

  registerOnValidatorChange(fn: () => void): void {
    this.onValidatorChange = fn;
  }

  registerOnChange(fn: (_: any) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  writeValue(value: any): void {
    this._renderer.setProperty(this.elementRef.nativeElement, 'value', this.valueFormatter(value));

    if (this.popupComponent?.instance) {
      if (this.inline) {
        this.popupComponent.instance.syncFromInput();
      } else {
        this.popupComponent.instance.rangeValue = this.readValue().dtValue;
      }
    }

    this.updateClearButtonVisibility();
  }

  setDisabledState(isDisabled: boolean): void {
    this._renderer.setProperty(this.elementRef.nativeElement, 'disabled', isDisabled);

    if (this.popupComponent) {
      this.popupComponent.instance.isDisabled = isDisabled;
    }

    if (this.clearBtnEl) {
      this._renderer.setProperty(this.clearBtnEl, 'disabled', isDisabled);
      this._renderer.setStyle(this.clearBtnEl, 'display', isDisabled ? 'none' : '');
      if (!isDisabled) {
        this.updateClearButtonVisibility();
      }
    }
  }

  @HostListener('focus', ['$event.target.value'])
  _handleFocus() {
    if (!this.disableSelectOnFocus) {
      this.elementRef.nativeElement.select();
    }
  }

  @HostListener('blur', ['$event.target.value'])
  _handleBlur(value) {
    if (!this.popupComponent?.instance?.isOpen || this.inline) {
      this.onTouched();
    }

    const parsedDate = this.valueParser(value);
    this.dtValue = parsedDate.dtValue;
    this.ngValue = parsedDate.ngValue;

    if (!this.dtValue.start && !this.dtValue.end) {
      this.writeValue(null);
      this.onChange(this.ngValue);
      return;
    }

    this.onChange(this.ngValue);
    const val = this.resolveRangeModelConverter().toModel(this.dtValue, this.ngValue, NgDateConfigUtil.resolveHtmlValueConfig(this));
    this.writeValue(val);
  }

  /** @internal */
  @HostListener('compositionstart')
  _compositionStart(): void {
    this._composing = true;
  }

  /** @internal */
  @HostListener('compositionend', ['$event.target.value'])
  _compositionEnd(value: any): void {
    this._composing = false;
    if (this._compositionMode) this.onChange(this.valueParser(value).ngValue);
  }

  /// /////////////////////////////////////////////////////////////////////////////////////////////////////////////
  /// Converters only
  private resolveRangeModelConverter(): ApiNgDateRangeModelValueConverter<any> {
    const converterConfig = this.rangeModelConverterConfig;
    if (!converterConfig) return DefaultDateRangeModelValueConverter.INSTANCE;

    if (NgDateConfigUtil.isStringConstant(converterConfig)) {
      switch (converterConfig) {
        case 'date-range':
          return DefaultDateRangeModelValueConverter.INSTANCE;
        case 'string-iso-date-range':
          return DefaultFormattedRangeModelValueConverter.INSTANCE_ISO_YYYYMMDD;
        default:
          throw new Error(`Range converter ${converterConfig} is not implemented!`);
      }
    }

    return converterConfig as ApiNgDateRangeModelValueConverter<any>;
  }

  private convertNgValueToDtValue(newNgValue: any, dtValue: DateRange): DateRange {
    if (!newNgValue) {
      return { start: null, end: null };
    }

    return this.resolveRangeModelConverter().fromModel(newNgValue, dtValue, NgDateConfigUtil.resolveHtmlValueConfig(this));
  }

  private convertDtValueToHtmlValue(dtValue: DateRange): string {
    if (!dtValue || (!dtValue.start && !dtValue.end)) {
      return '';
    }

    const htmlValueConfig = NgDateConfigUtil.resolveHtmlValueConfig(this);
    const startText = dtValue.start ? formatDate(dtValue.start, htmlValueConfig.displayFormat, htmlValueConfig.locale, htmlValueConfig.timezone) : '';
    const endText = dtValue.end ? formatDate(dtValue.end, htmlValueConfig.displayFormat, htmlValueConfig.locale, htmlValueConfig.timezone) : '';

    return `${startText}${this.rangeSeparator}${endText}`;
  }

  private convertHtmlValueToDtValue(htmlValue: string, dtValue: DateRange): DateRange {
    const htmlValueConfig = NgDateConfigUtil.resolveHtmlValueConfig(this);
    const [startText, endText] = this.splitRangeText(htmlValue, htmlValueConfig);

    return {
      start: startText ? this.parse.parseDate(startText, htmlValueConfig.displayFormat, htmlValueConfig.locale, dtValue?.start) : null,
      end: endText ? this.parse.parseDate(endText, htmlValueConfig.displayFormat, htmlValueConfig.locale, dtValue?.end) : null,
    };
  }

  // The trimmed separator has to be accepted too: `changeValue()` trims the formatted html value
  // (matching the single-date directive), which eats the separator's whitespace when only one end
  // has been picked (e.g. "2026-01-01 - " -> "2026-01-01 -"), and users may type it without spaces
  // (e.g. "1.1.2026-2.1.2026"). But if formatted dates can contain the trimmed separator
  // (e.g. '-' in 'yyyy-MM-dd'), splitting on it mid-string would cut a date apart, so it is then
  // only accepted at the edges.
  private splitRangeText(htmlValue: string, htmlValueConfig: HtmlValueConfig): [string, string] {
    const text = htmlValue.trim();
    const trimmedSeparator = this.rangeSeparator.trim();

    let separator = this.rangeSeparator;
    let separatorIndex = text.indexOf(separator);
    if (separatorIndex < 0 && trimmedSeparator) {
      separator = trimmedSeparator;
      if (!this.isTextInFormattedDate(trimmedSeparator, htmlValueConfig)) {
        separatorIndex = text.indexOf(trimmedSeparator);
      } else if (text.endsWith(trimmedSeparator)) {
        separatorIndex = text.length - trimmedSeparator.length;
      } else if (text.startsWith(trimmedSeparator)) {
        separatorIndex = 0;
      }
    }

    if (separatorIndex < 0) {
      return [text, ''];
    }
    return [text.slice(0, separatorIndex).trim(), text.slice(separatorIndex + separator.length).trim()];
  }

  private isTextInFormattedDate(text: string, htmlValueConfig: HtmlValueConfig): boolean {
    const sampleDate = new Date(2000, 11, 31, 23, 59, 59);
    return formatDate(sampleDate, htmlValueConfig.displayFormat, htmlValueConfig.locale, htmlValueConfig.timezone).includes(text);
  }

  private convertDtValueToNgModel(dtValue: DateRange, ngValue: any): any {
    return this.resolveRangeModelConverter().toModel(dtValue, ngValue, NgDateConfigUtil.resolveHtmlValueConfig(this));
  }

  /// /////////////////////////////////////////////////////////////////////////////////////////////////////////////
  private valueFormatter(ngValue: any): string {
    this.ngValue = ngValue;
    this.dtValue = this.convertNgValueToDtValue(this.ngValue, this.dtValue);
    return this.convertDtValueToHtmlValue(this.dtValue);
  }

  private valueParser(htmlValue: string): { dtValue: DateRange; ngValue: any } {
    if (!htmlValue.trim()) {
      return { dtValue: { start: null, end: null }, ngValue: null };
    }

    const dtValue = this.convertHtmlValueToDtValue(htmlValue, this.dtValue);
    const ngValue = this.convertDtValueToNgModel(dtValue, this.ngValue);
    return { ngValue, dtValue };
  }

  public readValue(): NgDateRangeValue {
    return {
      dtValue: this.dtValue,
      ngValue: this.ngValue,
    };
  }

  public getLocale(): string {
    return NgDateConfigUtil.resolveHtmlValueConfig(this).locale;
  }

  public changeValue(value: DateRange) {
    const newHtmlValue = (this.convertDtValueToHtmlValue(value) || '').trim();
    const oldHtmlValue = (this.elementRef.nativeElement.value || '').trim();
    if (newHtmlValue === oldHtmlValue) return;

    const parsed = this.valueParser(newHtmlValue);
    this.dtValue = parsed.dtValue;
    this.ngValue = parsed.ngValue;

    this.onChange(this.ngValue);
    this.writeValue(this.ngValue);
    this.onTouched();
  }
}
