import axios from "axios";

axios.defaults.withCredentials = true;
const api =
  process.env.REACT_APP_API_URL ??
  (process.env.NODE_ENV === "production"
    ? `${process.env.PUBLIC_URL || ""}/api`
    : `${window.location.protocol}//${window.location.hostname}:${process.env.REACT_APP_SERVER_PORT}/api`);

const httpMethodFunctions = new Map([
  ["POST", axios.post],
  ["GET", axios.get],
]);

const notifyIfUnauthorized = async (error) => {
  const status = error?.response?.status;
  if (status !== 401 && status !== 403) {
    return;
  }
  let data = error.response.data;
  if (typeof Blob !== "undefined" && data instanceof Blob) {
    try {
      data = JSON.parse(await data.text());
    } catch (_error) {
      return;
    }
  }
  const message = data?.message;
  if (
    (status === 401 && message === "Unauthorized") ||
    (status === 403 &&
      (message === "No Token provided" || message === "Cookie tampered"))
  ) {
    localStorage.removeItem("allowGoogleDriveWrites");
    localStorage.setItem("isLoggedIn", false);
    window.location.reload();
  }
};

/**
 * Streamlines simple http requests
 * @param {String} httpMethod GET, POST, DELETE, etc.
 * @param {Object} object post method, object gets passed onto req.body. get method, object is the config object
 * @param {String} route api route appended to root url
 * @param {Object=} query object map for get url query
 * @returns {Promise} http request promise
 */
export const handleSimpleRequest = (httpMethod, object, route, query = {}) => {
  httpMethod = httpMethod.toUpperCase();
  object.localUserId = localStorage.getItem("userId");
  query.localUserId = localStorage.getItem("userId");
  const queryString = `?${Object.entries(query)
    .map((entry) =>
      entry
        .map((value) =>
          typeof value !== "string" ? JSON.stringify(value) : value
        )
        .join("=")
    )
    .join("&")}`;
  return new Promise((resolve, reject) =>
    httpMethodFunctions
      .get(httpMethod)(`${api}/${route}${queryString}`, object)
      .then((res) => resolve(res))
      .catch(async (error) => {
        await notifyIfUnauthorized(error);
        reject(error instanceof Error ? error : new Error("unknown error"));
      })
  );
};

export const handleFetch = (httpMethod, object, route, query = {}) => {
  object.localUserId = localStorage.getItem("userId");
  query.localUserId = localStorage.getItem("userId");
  const queryString = `?${Object.entries(query)
    .map((entry) =>
      entry
        .map((value) =>
          typeof value !== "string" ? JSON.stringify(value) : value
        )
        .join("=")
    )
    .join("&")}`;
  const url = `${api}/${route}${queryString}`;
  const options = {
    method: httpMethod.toUpperCase(),
  };
  return fetch(url, options);
};

export const handleFetchPost = (body, route) => {
  body.localUserId = localStorage.getItem("userId");
  const url = `${api}/${route}`;
  return fetch(url, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
};

/**
 * Http request that uses data form content type to send ONLY ONE file.
 * The file needs to be in keyed as `blob`. All other value type should be non-objects / primitive types.
 * The methods used should only be POST, probably...
 * @param {String} httpMethod GET, POST, DELETE, etc.
 * @param {Object} object except for the blob, everything needs to be a non-objects / primitive
 * @param {Blob} object.blob blob that is being uploaded
 * @param {String} route api route appended to root url
 * @param {Object=} query object map for get url query
 * @returns {Promise} http request promise
 */
export const handleDataFormRequest = (
  httpMethod,
  object,
  route,
  query = {}
) => {
  httpMethod = httpMethod.toUpperCase();
  object.localUserId = localStorage.getItem("userId");
  query.localUserId = localStorage.getItem("userId");
  const queryString = `?${Object.entries(query)
    .map((entry) =>
      entry
        .map((value) =>
          typeof value !== "string" ? JSON.stringify(value) : value
        )
        .join("=")
    )
    .join("&")}`;
  const formData = new FormData();
  for (const key of Object.keys(object)) {
    if (typeof object[key] !== "object") {
      formData.append(key, object[key]);
    }
  }
  formData.append("file", object.blob, object.blob.name);
  return new Promise((resolve, reject) =>
    httpMethodFunctions
      .get(httpMethod)(`${api}/${route}${queryString}`, formData, {
        headers: {
          "Content-Type": `multipart/form-data`,
        },
      })
      .then((res) => resolve(res))
      .catch(async (error) => {
        console.log(error);
        await notifyIfUnauthorized(error);
        reject(error);
      })
  );
};

export const getRandomWord = (amount, minLength, maxLength) =>
  new Promise((resolve, reject) =>
    fetch(
      `https://random-word-api.herokuapp.com/word?number=${amount}&length=${
        Math.floor(Math.random() * maxLength) + minLength
      }`,
      {
        method: "GET",
      }
    )
      .then((response) => resolve(response.json()))
      .catch((error) => reject(Error(error)))
  );

export const getFilenameFromContentDisposition = (res) => {
  const contentDisposition = res.headers["content-disposition"];
  const filename = contentDisposition
    ? contentDisposition.split("filename=")[1]?.replace(/"/g, "")
    : "Unnamed_File";
  return filename;
};
