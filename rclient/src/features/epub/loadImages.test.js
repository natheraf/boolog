import { loadImages } from "./epubUtils";

const makeEpubObject = (chapterHtml) => ({
  spine: [{ label: "Chapter 1", element: chapterHtml }],
  images: {},
});

let blobCounter = 0;
const originalCreateObjectURL = URL.createObjectURL;

beforeEach(() => {
  blobCounter = 0;
  URL.createObjectURL = jest.fn(() => `blob:mock-${(blobCounter += 1)}`);
  URL.revokeObjectURL = jest.fn();
});

afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL;
});

test("loadImages drops img elements whose reference is not in the package instead of crashing", () => {
  const epubObject = makeEpubObject(
    '<html><body><p>before</p><img src="missing.png" ogsrc="missing.png"/><p>after</p></body></html>'
  );
  const imageObjectURLs = new Map();

  expect(() => loadImages(epubObject, 0, imageObjectURLs)).not.toThrow();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(imageObjectURLs.size).toBe(0);
  expect(epubObject.spine[0].element).not.toContain("<img");
  expect(epubObject.spine[0].element).toContain("before");
  expect(epubObject.spine[0].element).toContain("after");
});

test("loadImages drops svg image elements whose reference is not in the package instead of crashing", () => {
  const epubObject = makeEpubObject(
    '<html><body><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="missing.svg" ogsrc="missing.svg"/><circle r="1"/></svg></body></html>'
  );
  const imageObjectURLs = new Map();

  expect(() => loadImages(epubObject, 0, imageObjectURLs)).not.toThrow();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(imageObjectURLs.size).toBe(0);
  expect(epubObject.spine[0].element).not.toContain("<image");
  expect(epubObject.spine[0].element).toContain("circle");
});

test("loadImages drops img elements without an ogsrc reference instead of crashing", () => {
  const epubObject = makeEpubObject(
    '<html><body><img src=""/></body></html>'
  );
  const imageObjectURLs = new Map();

  expect(() => loadImages(epubObject, 0, imageObjectURLs)).not.toThrow();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(epubObject.spine[0].element).not.toContain("<img");
});

test("loadImages resolves package images to object URLs and reuses cached URLs", () => {
  const images = { "cover.png": new Blob(["data"], { type: "image/png" }) };
  const chapter = '<html><body><img src="cover.png" ogsrc="cover.png"/></body></html>';
  const imageObjectURLs = new Map();

  const first = makeEpubObject(chapter);
  first.images = images;
  loadImages(first, 0, imageObjectURLs);
  const url = imageObjectURLs.get("cover.png");
  expect(url).toMatch(/^blob:mock-/);
  expect(first.spine[0].element).toContain(url);
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1);

  const second = makeEpubObject(chapter);
  second.images = images;
  loadImages(second, 0, imageObjectURLs);
  expect(second.spine[0].element).toContain(url);
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
});