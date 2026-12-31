import * as React from "react";

export const toggleId = (selectedIds, id) => {
  const next = new Set(selectedIds);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
};

export const selectAllIds = (ids) => new Set(ids);

export const invertIds = (selectedIds, ids) =>
  new Set(ids.filter((id) => !selectedIds.has(id)));

export const toggleSectionIds = (selectedIds, ids) => {
  const next = new Set(selectedIds);
  const allSelected = ids.every((id) => next.has(id));
  for (const id of ids) {
    if (allSelected) {
      next.delete(id);
    } else {
      next.add(id);
    }
  }
  return next;
};

export const useBookSelection = () => {
  const [active, setActive] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState(() => new Set());

  const activate = React.useCallback((id) => {
    setActive(true);
    if (id !== undefined) {
      setSelectedIds((prev) => new Set(prev).add(id));
    }
  }, []);

  const deactivate = React.useCallback(() => {
    setActive(false);
    setSelectedIds(new Set());
  }, []);

  const toggle = React.useCallback(
    (id) => setSelectedIds((prev) => toggleId(prev, id)),
    []
  );

  const selectAll = React.useCallback((ids) => setSelectedIds(selectAllIds(ids)), []);

  const invert = React.useCallback(
    (ids) => setSelectedIds((prev) => invertIds(prev, ids)),
    []
  );

  const clear = React.useCallback(() => setSelectedIds(new Set()), []);

  const selectSection = React.useCallback(
    (ids) => setSelectedIds((prev) => toggleSectionIds(prev, ids)),
    []
  );

  return {
    active,
    selectedIds,
    activate,
    deactivate,
    toggle,
    selectAll,
    invert,
    clear,
    selectSection,
  };
};