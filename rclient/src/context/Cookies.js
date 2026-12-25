import * as React from "react";

export const parseCookies = (cookieString) => {
  const res = {};
  decodeURIComponent(cookieString)
    .split(";")
    .forEach((str) => {
      const key = str.substring(0, str.indexOf("=")).trim();
      if (key) {
        try {
          const obj = JSON.parse(
            str.substring(str.indexOf("{"), str.lastIndexOf("."))
          );
          res[key] = obj;
        } catch {
          // Other apps on this host set cookies too; skip what we cannot parse.
        }
      }
    });
  return res;
};

export const CookiesContext = React.createContext({
  getCookies: () => {},
});

export const Cookies = ({ children }) => {
  const cookiesMemo = React.useMemo(
    () => ({
      /**
       * Get all cookies or cookie
       * @param {String} [name] name of cookie. if blank, return object of all cookies
       * @returns {Object}
       */
      getCookies: (name) => {
        const cookies = parseCookies(document.cookie);
        return name ? cookies?.[name] : cookies;
      },
    }),
    []
  );

  return <CookiesContext.Provider value={cookiesMemo} children={children} />;
};
