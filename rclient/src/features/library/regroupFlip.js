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