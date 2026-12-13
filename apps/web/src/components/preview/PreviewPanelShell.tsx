import { useGT } from "gt-react";
import {
  type CSSProperties,
  type FocusEvent,
  type MouseEventHandler,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
} from "react";
import {
  type PreviewPanelInlineSize,
  usePreviewPanelInlineSize,
} from "~/hooks/usePreviewPanelInlineSize";
import { RESIZABLE_WIDTH_PROPERTY } from "~/hooks/useResizableWidth";
import { canReturnFocusTo, workspaceAreaProps } from "../../lib/workspaceFocus";
import { cn } from "~/lib/utils";

import { RightPanelResizeHandle } from "./RightPanelResizeHandle";

export type PreviewPanelMode = "inline" | "sheet" | "sidebar" | "embedded";

interface PreviewPanelShellProps {
  workspaceArea?: boolean;
  workspaceFocusKey?: string;
  workspaceLabel?: string;
  mode: PreviewPanelMode;
  maximized?: boolean;
  inlineSize?: PreviewPanelInlineSize;
  open?: boolean;
  /** Resolve the return target after unmount, when controls hidden by the panel are visible again. */
  restoreFocusOnUnmount?: (origin: HTMLElement | null) => HTMLElement | null;
  /** Use a distinct key per surface to keep remembered widths independent. */
  widthStorageKey?: string;
  defaultWidth?: number;
  onMouseDown?: MouseEventHandler<HTMLDivElement>;
  onMouseUp?: MouseEventHandler<HTMLDivElement>;
  children: ReactNode;
}

export function PreviewPanelShell(props: PreviewPanelShellProps) {
  if (props.inlineSize) {
    return <PreviewPanelShellFrame {...props} inlineSize={props.inlineSize} />;
  }

  return <ResizablePreviewPanelShell {...props} />;
}

function ResizablePreviewPanelShell(props: PreviewPanelShellProps) {
  const inlineSize = usePreviewPanelInlineSize({
    enabled: props.mode === "inline" && !props.maximized,
    widthStorageKey: props.widthStorageKey,
    defaultWidth: props.defaultWidth,
  });
  return <PreviewPanelShellFrame {...props} inlineSize={inlineSize} />;
}

// Prefers the element focus entered the panel from, falling back to the panel toggle.
function returnFocus(host: HTMLElement, origin: HTMLElement | null) {
  const { ownerDocument } = host;
  // focus() is a no-op on a disabled origin, so activeElement says whether it took.
  if (origin?.isConnected && !host.contains(origin) && canReturnFocusTo(origin)) {
    origin.focus({ preventScroll: true });
    if (ownerDocument.activeElement === origin) return true;
  }
  const toggle = ownerDocument.querySelector<HTMLButtonElement>("[data-right-panel-toggle]");
  toggle?.focus();
  return toggle !== null && ownerDocument.activeElement === toggle;
}

// A pointer press on the toggle takes focus from the panel before its click closes it, and
// unmounting the panel moves the toggle, which drops that focus to the body.
function holdsPanelFocus(host: HTMLElement, pressedToggle: HTMLElement | null) {
  const { activeElement, body } = host.ownerDocument;
  return (
    host.contains(activeElement) ||
    (pressedToggle !== null && (activeElement === pressedToggle || activeElement === body))
  );
}

const PANEL_SLIDE_WIDTH_PROPERTY = "--panel-slide-width";

/**
 * Opens and closes the panel with compositor transforms, so the page lays out once per toggle
 * instead of once per frame. The panel keeps no layout width while it moves: its clip box
 * overlays the chat and slides, and the content counter-slides to stay pinned to the right edge.
 */
function usePanelSlide(
  hostRef: RefObject<HTMLDivElement | null>,
  clipRef: RefObject<HTMLDivElement | null>,
  contentRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  open: boolean,
) {
  const previousOpen = useRef<boolean | null>(null);
  const running = useRef<{ clip: Animation; content: Animation } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts a Web Animations slide on DOM nodes once the toggled layout has committed
  useLayoutEffect(() => {
    const wasOpen = previousOpen.current;
    previousOpen.current = open;
    const host = hostRef.current;
    const clip = clipRef.current;
    const content = contentRef.current;
    if (!host || !clip || !content) return;
    const active = running.current;
    const settle = () => {
      running.current?.clip.cancel();
      running.current?.content.cancel();
      running.current = null;
      host.style.removeProperty(PANEL_SLIDE_WIDTH_PROPERTY);
      host.style.removeProperty("z-index");
      clip.style.removeProperty("position");
      clip.style.removeProperty("inset");
      clip.style.removeProperty("width");
      clip.style.removeProperty("box-shadow");
    };
    // A panel that mounts closed has nothing to slide.
    if (wasOpen === open || (wasOpen === null && !open)) return;
    const wrapper = host.closest<HTMLElement>("[data-panel-animations]");
    const durationMs = Number.parseFloat(
      wrapper?.style.getPropertyValue("--panel-animation-duration") ?? "",
    );
    if (!enabled || wrapper?.dataset.panelAnimations !== "true" || !(durationMs > 0)) {
      if (active) settle();
      return;
    }
    // The content has an explicit width, so it measures the same open, closed, or mid-slide.
    const width = content.offsetWidth + 1;
    // A reversal continues from wherever the running slide has reached.
    const reached = active ? new DOMMatrixReadOnly(getComputedStyle(clip).transform).m41 : null;
    const from = reached ?? (open ? width : 0);
    const to = open ? 0 : width;
    settle();
    // Opening keeps the chat's wide layout until the slide ends; closing takes it up front.
    host.style.setProperty(PANEL_SLIDE_WIDTH_PROPERTY, "0px");
    // The overlay has to cover the chat's own raised layers, such as the composer.
    host.style.zIndex = "30";
    clip.style.position = "absolute";
    clip.style.inset = "0 0 0 auto";
    clip.style.width = `${width}px`;
    // Stands in for the host's left border, which has no width to sit on while it slides.
    clip.style.boxShadow = "-1px 0 0 var(--border)";
    const timing = { duration: durationMs, easing: "ease-out", fill: "forwards" } as const;
    const animations = {
      clip: clip.animate(
        [{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }],
        timing,
      ),
      content: content.animate(
        [{ transform: `translateX(${-from}px)` }, { transform: `translateX(${-to}px)` }],
        timing,
      ),
    };
    running.current = animations;
    animations.clip.onfinish = () => {
      if (running.current === animations) settle();
    };
  }, [clipRef, contentRef, enabled, hostRef, open]);
}

function PreviewPanelShellFrame(
  props: PreviewPanelShellProps & { inlineSize: PreviewPanelInlineSize },
) {
  const gt = useGT();
  const panelArea = workspaceAreaProps("panel", 4, props.workspaceLabel ?? gt`Workspace panel`);
  const isInline = props.mode === "inline";
  const collapsible = isInline && props.open !== undefined;
  const restoreFocusOnUnmount = props.restoreFocusOnUnmount ?? collapsible;
  const open = props.open ?? true;
  const maximized = props.maximized ?? false;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const returnedFocus = useRef(false);
  const focusOrigin = useRef<HTMLElement | null>(null);
  const lastBlurred = useRef<EventTarget | null>(null);
  const pressedToggle = useRef<HTMLElement | null>(null);
  const { width, handlers, observeRow } = props.inlineSize;
  const clipRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  usePanelSlide(hostRef, clipRef, contentRef, collapsible && !maximized, open);
  const attachHost = (host: HTMLDivElement) => {
    hostRef.current = host;
    const stopObservingRow = observeRow(host);
    return () => {
      hostRef.current = null;
      stopObservingRow();
    };
  };
  // React focus events, unlike a listener added in attachHost, also see content that focuses
  // itself while mounting (a terminal does, from a ref that attaches before the host's).
  // Focus moving within the panel, portalled menus included, first blurs an element of it.
  const rememberFocusOrigin = (event: FocusEvent<HTMLDivElement>) => {
    const from = event.relatedTarget;
    if (from === null || from === lastBlurred.current) return;
    focusOrigin.current = from instanceof HTMLElement ? from : null;
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- on unmount, returns DOM focus to where it came from if removal dropped it on the body
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || !restoreFocusOnUnmount) return;
    return () => {
      const heldFocus = holdsPanelFocus(host, pressedToggle.current);
      if (!heldFocus && !returnedFocus.current) return;
      const toggle = heldFocus ? pressedToggle.current : null;
      const origin = focusOrigin.current;
      // Unmount moves the toggle; restore focus at its committed location if removal sent focus to body.
      queueMicrotask(() => {
        const active = host.ownerDocument.activeElement;
        if (active === host.ownerDocument.body || (toggle !== null && active === toggle)) {
          returnFocus(
            host,
            typeof restoreFocusOnUnmount === "function" ? restoreFocusOnUnmount(origin) : origin,
          );
        }
      });
    };
  }, [restoreFocusOnUnmount, hostRef]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves focus out of the host and sets inert on it before a collapse paints
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const collapsed = collapsible && !open;
    if (!collapsed) returnedFocus.current = false;
    // Move focus before making its current owner inert, while the toggle is reachable.
    if (collapsed && holdsPanelFocus(host, pressedToggle.current)) {
      returnedFocus.current = returnFocus(host, focusOrigin.current);
    }
    // An origin and a press belong to one open; the next one records its own.
    if (collapsed) {
      focusOrigin.current = null;
      pressedToggle.current = null;
    }
    host.toggleAttribute("inert", collapsed);
  }, [collapsible, open, hostRef]);
  return (
    <div
      ref={attachHost}
      onFocus={rememberFocusOrigin}
      onBlur={(event) => {
        lastBlurred.current = event.target;
        const to = event.relatedTarget;
        // :active is set by the press itself, so keyboard focus on the toggle keeps it.
        pressedToggle.current =
          to instanceof HTMLElement && to.matches("[data-right-panel-toggle]:active") ? to : null;
      }}
      {...(props.workspaceArea ? panelArea : {})}
      data-workspace-focus-key={props.workspaceFocusKey}
      data-workspace-unavailable={collapsible && !open ? "true" : undefined}
      onMouseDown={props.onMouseDown}
      onMouseUp={props.onMouseUp}
      className={cn(
        "relative flex h-full min-h-0 min-w-0 max-w-full flex-col self-stretch bg-background",
        isInline
          ? maximized
            ? // Maximizing meets the sidebar border or window edge; omit the duplicate border.
              "flex-1"
            : "shrink-0 border-l border-border"
          : "w-full",
        collapsible && !open && "pointer-events-none",
      )}
      style={
        isInline
          ? ({
              [RESIZABLE_WIDTH_PROPERTY]: `${width}px`,
              width: maximized
                ? "100%"
                : collapsible && !open
                  ? "0px"
                  : `var(${PANEL_SLIDE_WIDTH_PROPERTY}, var(${RESIZABLE_WIDTH_PROPERTY}))`,
            } as CSSProperties)
          : undefined
      }
      data-preview-panel-mode={props.mode}
      data-preview-panel-maximized={maximized ? "true" : "false"}
    >
      {isInline && !maximized ? <RightPanelResizeHandle handlers={handlers} /> : null}
      {/* Content stays pinned to the right edge, so closing uncovers the chat
          instead of sliding the tab bar under the title bar controls. The width
          is passed through explicitly because the property does not inherit. */}
      <div
        ref={clipRef}
        className={cn(
          "h-full min-h-0 w-full",
          collapsible && "overflow-clip",
          collapsible && !maximized && "flex justify-end [--resizable-width:inherit]",
        )}
      >
        <div
          ref={contentRef}
          className={cn(
            "flex h-full min-h-0 min-w-0 flex-col bg-background",
            collapsible && !maximized && "shrink-0 [--resizable-width:inherit]",
          )}
          style={
            collapsible && !maximized
              ? { width: `calc(var(${RESIZABLE_WIDTH_PROPERTY}) - 1px)` }
              : undefined
          }
        >
          {props.children}
        </div>
      </div>
    </div>
  );
}
