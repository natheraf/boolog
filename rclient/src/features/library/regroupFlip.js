import * as React from "react";
import { useTheme } from "@emotion/react";

const FLIP_DURATION_MS = 400;
const SETTLE_DEBOUNCE_MS = 100;

export const RegroupFlipContext = React.createContext(null);

export const tileKey = (book) => book._id ?? book.isbn ?? book.xId;

export const computeMovedKeys = (prevLibrary, nextLibrary) => {
  const moved = new Set();
  if (prevLibrary === null || prevLibrary === undefined) {
    return moved;
  }
  const prevStatuses = new Map();
  for (const [status, shelf] of Object.entries(prevLibrary)) {
    for (const book of shelf.items) {
      prevStatuses.set(tileKey(book), status);
    }
  }
  for (const [status, shelf] of Object.entries(nextLibrary)) {
    for (const book of shelf.items) {
      const key = tileKey(book);
      const prevStatus = prevStatuses.get(key);
      if (prevStatus !== undefined && prevStatus !== status) {
        moved.add(key);
      }
    }
  }
  return moved;
};

const isRendered = (rect) => rect.width > 0 && rect.height > 0;

export const computeFlipDeltas = (prevSnap, nextSnap) => {
  const sections = [];
  prevSnap.sections.forEach((prevRect, index) => {
    const nextRect = nextSnap.sections[index];
    if (nextRect === undefined) {
      return;
    }
    const dx = prevRect.left - nextRect.left;
    const dy = prevRect.top - nextRect.top;
    if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) {
      sections.push({ index, dx, dy });
    }
  });
  const movedSections = new Map(
    sections.map((section) => [section.index, section])
  );
  const tiles = [];
  for (const [key, prevRect] of prevSnap.tiles) {
    const nextRect = nextSnap.tiles.get(key);
    if (nextRect === undefined) {
      continue;
    }
    if (!isRendered(prevRect) || !isRendered(nextRect)) {
      continue;
    }
    const section = movedSections.get(nextSnap.tileSection.get(key));
    const dx =
      prevRect.left - nextRect.left - (section === undefined ? 0 : section.dx);
    const dy =
      prevRect.top - nextRect.top - (section === undefined ? 0 : section.dy);
    if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) {
      tiles.push({ key, dx, dy });
    }
  }
  return { tiles, sections };
};

const readSnapshot = (container) => {
  // Document coordinates keep deltas invariant to scrolling between snapshots.
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  const sectionEls = container.querySelectorAll(":scope > .MuiAccordion-root");
  const tiles = new Map();
  const tileSection = new Map();
  const sections = [];
  sectionEls.forEach((section, index) => {
    const sectionRect = section.getBoundingClientRect();
    sections.push({
      top: sectionRect.top + scrollY,
      left: sectionRect.left + scrollX,
      width: sectionRect.width,
      height: sectionRect.height,
    });
    for (const el of section.querySelectorAll("[data-flip-id]")) {
      const tileRect = el.getBoundingClientRect();
      const key = el.dataset.flipId;
      tiles.set(key, {
        top: tileRect.top + scrollY,
        left: tileRect.left + scrollX,
        width: tileRect.width,
        height: tileRect.height,
      });
      tileSection.set(key, index);
    }
  });
  return { tiles, sections, tileSection };
};

export const useRegroupFlip = ({
  library,
  sortedLibrary,
  expanded,
  shelfSorts,
  containerRef,
}) => {
  const theme = useTheme();
  const prevLibraryRef = React.useRef(null);
  const prevSnapRef = React.useRef(null);
  const prevExpandedRef = React.useRef(expanded);
  const flipAnimationsRef = React.useRef(new Set());
  const settleTimerRef = React.useRef(0);
  const motionWindowRef = React.useRef(false);
  const settleListenerRef = React.useRef(null);

  const movedKeys = React.useMemo(
    () => computeMovedKeys(prevLibraryRef.current, library),
    [library]
  );

  React.useEffect(
    () => () => {
      const listener = settleListenerRef.current;
      if (listener !== null) {
        listener.container.removeEventListener(
          "transitionend",
          listener.handler,
          true
        );
        listener.observer.disconnect();
        settleListenerRef.current = null;
      }
      window.clearTimeout(settleTimerRef.current);
      for (const animation of flipAnimationsRef.current) {
        animation.cancel();
      }
      flipAnimationsRef.current.clear();
    },
    []
  );

  React.useLayoutEffect(() => {
    const container = containerRef.current;
    if (container === null) return;

    const settleSnapshot = () => {
      // A failed check re-arms itself: Collapse expand ends in transitioncancel,
      // so transitionend events alone can leave the window stuck open.
      if (flipAnimationsRef.current.size > 0) {
        scheduleSettle();
        return;
      }
      const moving = container.querySelectorAll(
        ":scope > .MuiAccordion-root, .MuiCollapse-root"
      );
      for (const el of moving) {
        if (el.getAnimations().length > 0) {
          scheduleSettle();
          return;
        }
        // MUI shows neither entered nor hidden on a mid-transition Collapse root,
        // including the gaps before/after its transition is enumerated.
        if (
          el.matches(".MuiCollapse-root") &&
          !el.classList.contains("MuiCollapse-entered") &&
          !el.classList.contains("MuiCollapse-hidden")
        ) {
          scheduleSettle();
          return;
        }
      }
      prevSnapRef.current = { snap: readSnapshot(container), settled: true };
      motionWindowRef.current = false;
    };

    const scheduleSettle = () => {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = window.setTimeout(
        settleSnapshot,
        SETTLE_DEBOUNCE_MS
      );
    };

    const animateEl = (el, dx, dy, duration) => {
      // getAnimations() also lists MUI's in-flight CSS transitions; cancelling those would snap Slide/Collapse mid-flight.
      for (const animation of el.getAnimations()) {
        if (flipAnimationsRef.current.has(animation)) animation.cancel();
      }
      const animation = el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)` },
          { transform: "translate(0, 0)" },
        ],
        { duration, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }
      );
      flipAnimationsRef.current.add(animation);
      animation.onfinish = () => {
        flipAnimationsRef.current.delete(animation);
        if (flipAnimationsRef.current.size === 0) scheduleSettle();
      };
    };

    for (const animation of flipAnimationsRef.current) {
      animation.cancel();
    }
    flipAnimationsRef.current.clear();

    const listener = settleListenerRef.current;
    if (listener === null || listener.container !== container) {
      if (listener !== null) {
        listener.container.removeEventListener(
          "transitionend",
          listener.handler,
          true
        );
        listener.observer.disconnect();
      }
      // Only section/Collapse transitions move snapshot geometry; Grow and ripple transitions are layout-neutral.
      const handler = (event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (
          target.matches(".MuiAccordion-root") ||
          target.closest(".MuiCollapse-root") !== null
        ) {
          scheduleSettle();
        }
      };
      container.addEventListener("transitionend", handler, true);
      // MUI applies Collapse entering/exiting classes and heights in a commit
      // after this layout effect; re-arming on every mutation keeps a settle
      // check from firing before that motion is visible.
      const observer = new MutationObserver(scheduleSettle);
      observer.observe(container, {
        attributes: true,
        childList: true,
        subtree: true,
      });
      settleListenerRef.current = { container, handler, observer };
      prevSnapRef.current = null;
      motionWindowRef.current = true;
    }

    const nextSnap = readSnapshot(container);
    const prevSnap = prevSnapRef.current;
    prevLibraryRef.current = library;

    // Collapse owns expand/collapse motion; refresh the snapshot, don't animate.
    const expandedChanged = prevExpandedRef.current !== expanded;
    prevExpandedRef.current = expanded;
    if (expandedChanged) motionWindowRef.current = true;

    prevSnapRef.current = { snap: nextSnap, settled: !motionWindowRef.current };

    if (prevSnap === null || !prevSnap.settled || expandedChanged) {
      scheduleSettle();
      return;
    }

    const duration = FLIP_DURATION_MS * theme.transitions.reduceMotion;
    if (duration === 0) return;

    const { tiles, sections } = computeFlipDeltas(prevSnap.snap, nextSnap);
    const sectionEls = container.querySelectorAll(":scope > .MuiAccordion-root");
    for (const { index, dx, dy } of sections) {
      const el = sectionEls[index];
      if (el !== undefined) {
        animateEl(el, dx, dy, duration);
      }
    }
    const tileEls = new Map();
    for (const el of container.querySelectorAll("[data-flip-id]")) {
      tileEls.set(el.dataset.flipId, el);
    }
    for (const { key, dx, dy } of tiles) {
      const el = tileEls.get(key);
      if (el !== undefined) {
        animateEl(el, dx, dy, duration);
      }
    }
  }, [library, sortedLibrary, expanded, shelfSorts, theme, containerRef]);

  return { movedKeys };
};
