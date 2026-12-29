export const goToAppBase = () => {
  window.location.href = process.env.PUBLIC_URL || "/";
};