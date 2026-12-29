export const goToAppPath = (path) => {
  window.location.href = path
    ? `${process.env.PUBLIC_URL || ""}/${path}`
    : process.env.PUBLIC_URL || "/";
};