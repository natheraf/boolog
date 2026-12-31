import * as React from "react";
import { useTheme } from "@emotion/react";

const FLIP_DURATION_MS = 400;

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

const animateEl = (el, dx, dy, duration) => {
  el.getAnimations().forEach((animation) => animation.cancel());
  el.animate(
    [
      { transform: `translate(${dx}px, ${dy}px)` },
      { transform: "translate(0, 0)" },
    ],
    { duration, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }
  );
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

  const movedKeys = React.useMemo(
    () => computeMovedKeys(prevLibraryRef.current, library),
    [library]
  );

  React.useLayoutEffect(() => {
    const container = containerRef.current;
    if (container === null) {
      return;
    }
    const nextSnap = readSnapshot(container);
    const prevSnap = prevSnapRef.current;
    prevSnapRef.current = nextSnap;
    prevLibraryRef.current = library;
    // Collapse owns expand/collapse motion; refresh the snapshot, don't animate.
    const expandedChanged = prevExpandedRef.current !== expanded;
    prevExpandedRef.current = expanded;
    if (prevSnap === null || expandedChanged) {
      return;
    }
    const duration = FLIP_DURATION_MS * theme.transitions.reduceMotion;
    if (duration === 0) {
      return;
    }
    const { tiles, sections } = computeFlipDeltas(prevSnap, nextSnap);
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
