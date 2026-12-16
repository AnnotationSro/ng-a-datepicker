import { ChangeDetectorRef, Directive, ElementRef, inject, Input, OnDestroy, ViewChild } from '@angular/core';

/**
 * The subset of directive-side behavior any popup (single-date or range) needs regardless of its
 * value shape - pure input-DOM manipulation and ARIA state, nothing about what's actually selected.
 * `NgDateDirectiveApi` (and the range equivalent) already satisfy this structurally.
 */
export interface PopupHostApi {
  addEventListenerToInput<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: HTMLInputElement, ev: HTMLElementEventMap[K]) => any,
    options?: boolean | AddEventListenerOptions
  ): void;

  removeEventListenerFromInput<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: HTMLInputElement, ev: HTMLElementEventMap[K]) => any,
    options?: boolean | EventListenerOptions
  ): void;

  getInputHeight(): number;

  getInputRect(): DOMRect;

  setAriaExpanded(expanded: boolean): void;

  setAriaActiveDescendant(id: string | null): void;

  onTouched: () => void;
}

/**
 * Elements marked with this attribute (and their contents) don't count as a click outside the popup,
 * so your own controls - e.g. a button calling `picker.apply()` - can be used while it is open.
 */
export const NG_DATE_KEEP_OPEN_ATTRIBUTE = 'ngDateKeepOpen';

export const popupUtils = {
  isInsidePopupOrKeepOpen: (e: Event): boolean =>
    e.composedPath().some((target) => {
      const element = target as HTMLElement;
      return !!element.classList?.contains('ng-date-popup') || !!element.hasAttribute?.(NG_DATE_KEEP_OPEN_ATTRIBUTE);
    }),
};

export const positionUtils = {
  // src (flip-up-when-there's-no-room idea): https://github.com/ng-select/ng-select/commit/d4404f7
  /**
   * Size of the area `position: fixed` coordinates refer to. Not always `<html>`'s clientWidth/Height:
   * on a phone, a page wider than the screen enlarges it (and zooms out), while clientHeight stays
   * the screen's - flipping/clamping against that would place the popup far from its input.
   */
  getFixedViewportSize: (): { width: number; height: number } => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position: fixed; inset: 0; visibility: hidden; pointer-events: none;';
    document.body.appendChild(probe);
    const { width, height } = probe.getBoundingClientRect();
    probe.remove();
    return { width, height };
  },

  getPosition: (
    inputRect: DOMRect,
    popupHeight: number,
    popupWidth: number,
    viewport: { width: number; height: number }
  ): { top: number; left: number; position: 'top' | 'bottom' } => {
    const SPACE_BETWEEN_ELEMENTS = 5; // px
    const spaceBelow = viewport.height - inputRect.bottom;
    const shouldFlipUp = spaceBelow < popupHeight && inputRect.top > popupHeight;
    // a wide (multi-month) popup is shifted left rather than overflowing the viewport's right edge
    const maxLeft = viewport.width - popupWidth;

    const top = shouldFlipUp ? inputRect.top - popupHeight - SPACE_BETWEEN_ELEMENTS : inputRect.bottom + SPACE_BETWEEN_ELEMENTS;
    // fits neither below nor above (e.g. stacked months on a phone): keep it on screen, even over the input
    const maxTop = viewport.height - popupHeight;

    return {
      left: Math.max(0, Math.min(inputRect.left, maxLeft)),
      top: Math.max(0, Math.min(top, maxTop)),
      position: shouldFlipUp ? 'top' : 'bottom',
    };
  },
};

/**
 * Shared positioning/appendTo machinery for any popup component, independent of what value shape
 * (single date vs range) it's selecting. Position is always computed from the input's real
 * `getBoundingClientRect()` (rather than relying on CSS layout of a DOM sibling), so it works
 * regardless of the input's surrounding layout (block, flex, grid, inline, ...).
 */
@Directive()
export abstract class PositionedPopupBase<TApi extends PopupHostApi> implements OnDestroy {
  @Input() appendTo: string;
  @Input() popupId: string;
  /** Rendered in the page flow below the input and always open, instead of as a floating popup. */
  @Input() inline = false;
  @Input() isDisabled = false;
  /** How many consecutive months are shown side by side. */
  @Input() monthCount = 1;

  @ViewChild('popupRoot') popupRootRef: ElementRef<HTMLElement>;

  public position: 'top' | 'bottom' | 'bottom-hidden' | 'inline' = 'bottom';
  public popupLeft: number;
  public popupTop: number;

  /**
   * Arrow keys, Enter and Space drive the calendar only after ArrowDown switched to keyboard navigation.
   * Until then, and again after any edit of the input text, they keep editing the input: the popup opens
   * on every click into it, and taking these keys would block moving the caret and replace a typed date
   * (with a space in its format) by the calendar's focused day.
   */
  protected keyboardNavigation = false;

  protected abstract get directiveApi(): TApi;

  protected abstract updateAriaActiveDescendant(): void;

  private readonly changeDetector = inject(ChangeDetectorRef);
  private pendingPositionFrame: number | null = null;

  constructor(protected _elementRef: ElementRef<HTMLElement>) {}

  protected setKeyboardNavigation(active: boolean): void {
    if (this.keyboardNavigation === active) return;

    this.keyboardNavigation = active;
    this.updateAriaActiveDescendant();
    this.changeDetector.markForCheck();
  }

  protected readonly onInputEdited = () => this.setKeyboardNavigation(false);

  protected addKeyboardListeners(onKeydown: (e: KeyboardEvent) => void): void {
    this.directiveApi.addEventListenerToInput('keydown', onKeydown);
    this.directiveApi.addEventListenerToInput('input', this.onInputEdited);
  }

  protected removeKeyboardListeners(onKeydown: (e: KeyboardEvent) => void): void {
    this.directiveApi.removeEventListenerFromInput('keydown', onKeydown);
    this.directiveApi.removeEventListenerFromInput('input', this.onInputEdited);
  }

  protected movePopupIfAppended(): void {
    if (this.appendTo) {
      const targetEl = document.querySelector(this.appendTo);
      if (targetEl) {
        targetEl.appendChild(this._elementRef.nativeElement);
      }
    }
  }

  protected recomputePosition = () => {
    const inputRect = this.directiveApi.getInputRect();
    const popupEl = this.popupRootRef?.nativeElement;
    if (!popupEl) return;

    const { top, left, position } = positionUtils.getPosition(inputRect, popupEl.offsetHeight, popupEl.offsetWidth, positionUtils.getFixedViewportSize());
    this.popupTop = top;
    this.popupLeft = left;
    this.position = position;
    this.changeDetector.markForCheck();
  };

  /**
   * Keeps the popup hidden until `#popupRoot` exists, then measures and positions it. When that
   * element gets rendered depends on the host app's change detection (e.g. `eventCoalescing`
   * defers it to an animation frame, after a plain `setTimeout`), so retry once per frame instead
   * of assuming a single tick is enough. Falls back to a visible 'bottom' so the popup can never
   * stay stuck at opacity 0.
   */
  protected positionAfterRender(): void {
    const MAX_RENDER_WAIT_FRAMES = 10;
    let framesLeft = MAX_RENDER_WAIT_FRAMES;

    this.cancelPendingPosition();
    this.position = 'bottom-hidden';

    const attempt = () => {
      this.pendingPositionFrame = null;
      if (this.popupRootRef?.nativeElement) {
        this.recomputePosition();
      } else if (framesLeft-- > 0) {
        this.pendingPositionFrame = requestAnimationFrame(attempt);
      } else {
        this.position = 'bottom';
        this.changeDetector.markForCheck();
      }
    };
    this.pendingPositionFrame = requestAnimationFrame(attempt);
  }

  private cancelPendingPosition(): void {
    if (this.pendingPositionFrame !== null) {
      cancelAnimationFrame(this.pendingPositionFrame);
      this.pendingPositionFrame = null;
    }
  }

  protected addPositionListeners(): void {
    window.addEventListener('scroll', this.recomputePosition, { capture: true, passive: true });
    window.addEventListener('resize', this.recomputePosition, { passive: true });
  }

  protected removePositionListeners(): void {
    this.cancelPendingPosition();
    window.removeEventListener('scroll', this.recomputePosition, { capture: true } as any);
    window.removeEventListener('resize', this.recomputePosition as any);
  }

  ngOnDestroy(): void {
    this.removePositionListeners();
  }
}
