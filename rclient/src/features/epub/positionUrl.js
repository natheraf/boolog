export const parsePositionFromSearchParams = (searchParams, spineLength) => {
  const spineRaw = searchParams.get("spine");
  const partRaw = searchParams.get("part");
  if (
    spineRaw === null ||
    spineRaw === "" ||
    partRaw === null ||
    partRaw === ""
  ) {
    return null;
  }
  const spine = Number(spineRaw);
  const part = Number(partRaw);
  if (!Number.isInteger(spine) || spine < 0 || spine >= spineLength) {
    return null;
  }
  if (!Number.isFinite(part) || part < 0 || part > 1) {
    return null;
  }
  return { spine, part };
};