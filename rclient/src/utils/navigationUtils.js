export const goToAppBase = () => {
  window.location.href = process.env.PUBLIC_URL || "/";
};

export const goToBooks = () => {
  window.location.href = `${process.env.PUBLIC_URL || ""}/books`;
};