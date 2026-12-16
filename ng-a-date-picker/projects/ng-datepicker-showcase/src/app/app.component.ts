import { AfterViewInit, Component, ElementRef, HostBinding, NgZone, OnDestroy, inject } from '@angular/core';
import { NgDateConfig } from '../../../ng-datepicker/src/lib/model/ng-date-public.model';
import { DateRange } from '../../../ng-datepicker/src/lib/model/ng-date-range-public.model';
import { DateRangePreset, ngDateRangePresets } from '../../../ng-datepicker/src/lib/model/ng-date-range-presets';

type Theme = 'classic' | 'modern';
type ColorScheme = 'light' | 'dark';

const COLOR_SCHEME_STORAGE_KEY = 'ng-datepicker-showcase.color-scheme';

/** An app's own presets, identified by its own enum. */
enum ShowcaseRangePreset {
  LastQuarter = 'last-quarter',
}

/** Each demo renders once per theme, and each needs its own model so the two sides don't drive each other. */
function perTheme<T>(createValue: () => T): Record<Theme, T> {
  return { classic: createValue(), modern: createValue() };
}

@Component({
  selector: 'a-date-app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
})
export class AppComponent implements AfterViewInit, OnDestroy {
  private readonly hostElement = inject(ElementRef<HTMLElement>);
  private readonly zone = inject(NgZone);
  private onScroll?: () => void;
  activeSectionId: string | null = null;

  private readonly systemDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  /** Explicit choice from the toggle; null follows the operating system. */
  private storedColorScheme: ColorScheme | null = this.readStoredColorScheme();
  private readonly onSystemColorSchemeChange = () => this.zone.run(() => (this.isDark = this.resolveIsDark()));

  @HostBinding('class.is-dark')
  isDark = this.resolveIsDark();

  toggleColorScheme(): void {
    this.storedColorScheme = this.isDark ? 'light' : 'dark';
    this.isDark = this.storedColorScheme === 'dark';
    try {
      localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, this.storedColorScheme);
    } catch {
      // storage unavailable (e.g. privacy mode): the choice just isn't remembered
    }
  }

  private resolveIsDark(): boolean {
    return (this.storedColorScheme ?? (this.systemDarkQuery.matches ? 'dark' : 'light')) === 'dark';
  }

  private readStoredColorScheme(): ColorScheme | null {
    try {
      const stored = localStorage.getItem(COLOR_SCHEME_STORAGE_KEY);
      return stored === 'light' || stored === 'dark' ? stored : null;
    } catch {
      return null;
    }
  }

  readonly themes: Theme[] = ['classic', 'modern'];
  readonly themeLabels: Record<Theme, string> = { classic: 'Classic', modern: 'Modern (Bootstrap)' };

  /** Left-hand navigation; ids match the sections in the template. */
  readonly navGroups: { id: string; label: string; items: { id: string; label: string }[] }[] = [
    {
      id: 'overview',
      label: 'Overview',
      items: [
        { id: 'format-reference', label: 'Format reference' },
      ],
    },
    {
      id: 'single-date',
      label: 'Single date',
      items: [
        { id: 'date-time', label: 'Date & time' },
        { id: 'default-conf', label: 'Default conf' },
        { id: 'time-only', label: 'Time only' },
        { id: 'seconds', label: 'Seconds' },
        { id: 'twelve-hour', label: '12h / AM-PM' },
      ],
    },
    {
      id: 'popup-options',
      label: 'Popup options',
      items: [
        { id: 'action-buttons', label: 'Apply / Close buttons' },
        { id: 'clearable', label: 'Clearable' },
        { id: 'min-max', label: 'Min / max date' },
        { id: 'append-to', label: 'appendTo' },
      ],
    },
    {
      id: 'date-range',
      label: 'Date range',
      items: [
        { id: 'range', label: 'Date range' },
        { id: 'range-presets', label: 'Quick presets' },
        { id: 'external-controls', label: 'External controls' },
      ],
    },
    {
      id: 'inline',
      label: 'Inline',
      items: [
        { id: 'inline-calendar', label: 'Inline calendar' },
        { id: 'inline-range', label: 'Inline date range' },
        { id: 'inline-time', label: 'Inline time picker' },
      ],
    },
    {
      id: 'multiple-months',
      label: 'Multiple months',
      items: [
        { id: 'two-months', label: 'Two months' },
        { id: 'range-two-months', label: 'Range - two months' },
        { id: 'inline-range-two-months', label: 'Inline range - two months' },
        { id: 'inline-range-presets', label: 'Inline range + presets' },
      ],
    },
  ];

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

  rangePresets: DateRangePreset<string>[] = [
    ngDateRangePresets.today('Today'),
    ngDateRangePresets.yesterday('Yesterday'),
    ngDateRangePresets.lastDays(7, 'Last 7 days'),
    ngDateRangePresets.lastDays(30, 'Last 30 days'),
    ngDateRangePresets.thisWeek('This week'),
    ngDateRangePresets.thisMonth('This month'),
    ngDateRangePresets.lastMonth('Last month'),
    {
      id: ShowcaseRangePreset.LastQuarter,
      label: 'Last quarter',
      range: (today) => {
        const quarterStartMonth = Math.floor(today.getMonth() / 3) * 3 - 3;
        return {
          start: new Date(today.getFullYear(), quarterStartMonth, 1),
          end: new Date(today.getFullYear(), quarterStartMonth + 3, 0),
        };
      },
    },
  ];
  showBuiltInPresets = true;
  presetsMinDate = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() - 45);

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
    inlineTime: perTheme<any>(() => new Date()),
    twoMonths: perTheme<any>(() => new Date()),
    rangeTwoMonths: perTheme<DateRange>(() => ({ start: null, end: null })),
    inlineRangeTwoMonths: perTheme<DateRange>(() => ({ start: null, end: null })),
    rangePresets: perTheme<DateRange>(() => ({ start: null, end: null })),
    inlineRangePresets: perTheme<DateRange>(() => ({ start: null, end: null })),
    externalControls: perTheme<DateRange>(() => ({ start: null, end: null })),
  };

  selectedPresetIds = {
    rangePresets: perTheme<string | null>(() => null),
    inlineRangePresets: perTheme<string | null>(() => null),
    externalControls: perTheme<string | null>(() => null),
  };

  log($event: Event) {
    // console.log('change');
    // console.log($event);
  }

  logM($event: any) {
    // console.log('ngModel');
    // console.log($event);
  }

  ngAfterViewInit(): void {
    const sections: HTMLElement[] = Array.from(this.hostElement.nativeElement.querySelectorAll('section.demo[id]'));
    let frameRequested = false;
    const updateActiveSection = () => {
      frameRequested = false;
      // the last section whose top has passed the upper part of the viewport is the one being read
      const readingLine = 120;
      const current = sections.filter((section) => section.getBoundingClientRect().top <= readingLine).pop()?.id ?? null;
      if (current !== this.activeSectionId) {
        this.zone.run(() => (this.activeSectionId = current));
        this.revealActiveNavLink();
      }
    };
    this.onScroll = () => {
      if (!frameRequested) {
        frameRequested = true;
        requestAnimationFrame(updateActiveSection);
      }
    };
    this.zone.runOutsideAngular(() => window.addEventListener('scroll', this.onScroll!, { passive: true }));
    this.systemDarkQuery.addEventListener('change', this.onSystemColorSchemeChange);
    updateActiveSection();
  }

  /** On small screens the nav is a horizontally scrolling row; keep the current link visible in it. */
  private revealActiveNavLink(): void {
    const nav: HTMLElement | null = this.hostElement.nativeElement.querySelector('.showcase-nav');
    if (!nav || nav.scrollWidth <= nav.clientWidth) return;
    requestAnimationFrame(() => {
      const link: HTMLElement | null = nav.querySelector('.showcase-nav__link.is-active');
      if (link) nav.scrollTo({ left: link.offsetLeft - nav.clientWidth / 2 + link.offsetWidth / 2, behavior: 'smooth' });
    });
  }

  ngOnDestroy(): void {
    if (this.onScroll) window.removeEventListener('scroll', this.onScroll);
    this.systemDarkQuery.removeEventListener('change', this.onSystemColorSchemeChange);
  }
}
