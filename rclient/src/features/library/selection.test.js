import { act, renderHook } from "@testing-library/react";
import {
  selectAllIds,
  toggleId,
  toggleSectionIds,
  useBookSelection,
} from "./selection";

test("toggleId adds a missing id and removes a present one", () => {
  const selected = new Set(["a", "b"]);
  expect(toggleId(selected, "c")).toEqual(new Set(["a", "b", "c"]));
  expect(toggleId(selected, "a")).toEqual(new Set(["b"]));
  expect(selected).toEqual(new Set(["a", "b"]));
});

test("selectAllIds replaces the selection with exactly the given ids", () => {
  expect(selectAllIds(["a", "b", "a"])).toEqual(new Set(["a", "b"]));
});

test("toggleSectionIds selects a whole section, then clears it on a second pass", () => {
  const section = ["a", "b"];
  const selected = toggleSectionIds(new Set(["c"]), section);
  expect(selected).toEqual(new Set(["c", "a", "b"]));
  expect(toggleSectionIds(selected, section)).toEqual(new Set(["c"]));
});

test("toggleSectionIds treats a partially selected section as unselected", () => {
  const section = ["a", "b"];
  expect(toggleSectionIds(new Set(["a"]), section)).toEqual(
    new Set(["a", "b"])
  );
});

test("the hook starts inactive with an empty selection", () => {
  const { result } = renderHook(() => useBookSelection());
  expect(result.current.active).toBe(false);
  expect(result.current.selectedIds).toEqual(new Set());
});

test("activate turns selection mode on with an empty selection", () => {
  const { result } = renderHook(() => useBookSelection());
  act(() => result.current.activate());
  expect(result.current.active).toBe(true);
  expect(result.current.selectedIds).toEqual(new Set());
});

test("the hook composes toggle, selectAll, and selectSection", () => {
  const { result } = renderHook(() => useBookSelection());
  act(() => result.current.activate());

  act(() => result.current.toggle("a"));
  act(() => result.current.toggle("b"));
  expect(result.current.selectedIds).toEqual(new Set(["a", "b"]));

  act(() => result.current.selectAll(["a", "b", "c"]));
  expect(result.current.selectedIds).toEqual(new Set(["a", "b", "c"]));

  act(() => result.current.selectSection(["b"]));
  expect(result.current.selectedIds).toEqual(new Set(["a", "c"]));
});

test("deselecting the last book exits selection mode", () => {
  const { result } = renderHook(() => useBookSelection());
  act(() => result.current.activate());

  act(() => result.current.toggle("a"));
  expect(result.current.active).toBe(true);
  act(() => result.current.toggle("a"));
  expect(result.current.active).toBe(false);
  expect(result.current.selectedIds).toEqual(new Set());
});

test("deselecting the last book of a section exits selection mode", () => {
  const { result } = renderHook(() => useBookSelection());
  act(() => result.current.activate());

  act(() => result.current.selectSection(["a", "b"]));
  expect(result.current.active).toBe(true);
  act(() => result.current.selectSection(["a", "b"]));
  expect(result.current.active).toBe(false);
  expect(result.current.selectedIds).toEqual(new Set());
});

test("deactivate clears everything", () => {
  const { result } = renderHook(() => useBookSelection());
  act(() => result.current.activate());
  act(() => result.current.toggle("a"));

  act(() => result.current.deactivate());
  expect(result.current.active).toBe(false);
  expect(result.current.selectedIds).toEqual(new Set());
});

test("activating with an empty selection does not exit selection mode", () => {
  const { result } = renderHook(() => useBookSelection());
  act(() => result.current.activate());
  act(() => result.current.activate());
  expect(result.current.active).toBe(true);
  expect(result.current.selectedIds).toEqual(new Set());
});