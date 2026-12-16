import assert from "node:assert/strict";
import test from "node:test";
import { cloneSourceMaps } from "../src/core/processor.js";
import { getSourceMappingURL } from "../src/core/source-map-utils.js";
import type { FetchFunction, Logger } from "../src/core/types.js";
import { fetchFromURL } from "../src/fetchers/utils.js";

const logger: Logger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

test("the final sourceMappingURL comment wins across line and block forms", () => {
  const code = [
    "//# sourceMappingURL=old.js.map",
    "console.log('compiled');",
    "/*# sourceMappingURL=final.js.map */",
  ].join("\n");

  assert.equal(getSourceMappingURL(code).sourceMappingURL, "final.js.map");
});

test("the final sourceMappingURL wins when comments share a line", () => {
  assert.equal(
    getSourceMappingURL("/*# sourceMappingURL=old.js.map */ /*# sourceMappingURL=final.js.map */").sourceMappingURL,
    "final.js.map",
  );
});

test("the final sourceMappingURL comment wins when comments share a minified line", () => {
  const code = "void 0;/*# sourceMappingURL=old.map *//*# sourceMappingURL=final.map */";

  assert.equal(getSourceMappingURL(code).sourceMappingURL, "final.map");
});

test("compact block comments stop at their own closing delimiter", () => {
  for (const initial of ["old.map", ""]) {
    const code = `/*#sourceMappingURL=${initial}*//*#sourceMappingURL=final.map*/run();/*end*/`;

    assert.deepEqual(getSourceMappingURL(code), {
      sourceMappingURL: "final.map",
      replacementString: "/*#sourceMappingURL=final.map*/",
    });
  }
});

test("sourceMappingURL is recognized in multiline block comments", () => {
  const code = "/*\n# sourceMappingURL=app.js.map\n*/";
  assert.equal(getSourceMappingURL(code).sourceMappingURL, "app.js.map");
});

test("sourceMappingURL parsing preserves encoded spaces in legacy @ comments", () => {
  assert.equal(
    getSourceMappingURL("//@ sourceMappingURL=maps/app%20bundle.map").sourceMappingURL,
    "maps/app%20bundle.map",
  );
});

test("external source map requests preserve literal percent sequences in their URL", async () => {
  const { sourceMappingURL } = getSourceMappingURL("//# sourceMappingURL=maps/app%2520bundle.map");
  let requested: string | undefined;
  await fetchFromURL(sourceMappingURL!, "https://example.com/app.js", {}, async (url) => {
    requested = url;
    return { body: "{}", statusCode: 200, requestUrl: url };
  });

  assert.equal(requested, "https://example.com/maps/app%2520bundle.map");
});

test("percent-encoded data URLs honor their declared charset", async () => {
  const result = await fetchFromURL(
    "data:application/json;charset=iso-8859-1,%7B%22word%22%3A%22caf%E9%22%7D",
    "https://example.com/app.js",
    {},
    async () => {
      throw new Error("network fetch should not be used");
    },
  );

  assert.equal(result.sourceContent, '{"word":"café"}');
  assert.equal(result.sourceUrl, "https://example.com/app.js");
});

test("inline base64 source maps are extracted without a map request", async () => {
  const map = Buffer.from(
    JSON.stringify({
      version: 3,
      sources: ["src/inline.ts"],
      sourcesContent: ["export const inline = true;"],
      names: [],
      mappings: "",
    }),
  ).toString("base64");
  const requests: string[] = [];
  const fetch: FetchFunction = async (url) => {
    requests.push(url);
    if (url === "https://example.com") {
      return { body: '<script src="/app.js"></script>', statusCode: 200, requestUrl: url };
    }
    if (url === "https://example.com/app.js") {
      return {
        body: `//# sourceMappingURL=data:application/json;charset=utf-8;base64,${map}`,
        statusCode: 200,
        requestUrl: url,
      };
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  const result = await cloneSourceMaps({ urls: "https://example.com", fetch, logger });

  assert.equal(result.files.get("src/inline.ts"), "export const inline = true;");
  assert.deepEqual(requests, ["https://example.com", "https://example.com/app.js"]);
});

test("percent-encoded inline maps preserve percent sequences in source text", async () => {
  const map = encodeURIComponent(
    JSON.stringify({
      version: 3,
      sources: ["src/percent.ts"],
      sourcesContent: ['export const literal = "%41";'],
      names: [],
      mappings: "",
    }),
  );
  const fetch: FetchFunction = async (url) => {
    if (url === "https://example.com") {
      return { body: '<script src="/app.js"></script>', statusCode: 200, requestUrl: url };
    }
    if (url === "https://example.com/app.js") {
      return {
        body: `//# sourceMappingURL=data:application/json;charset=utf-8,${map}`,
        statusCode: 200,
        requestUrl: url,
      };
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  const result = await cloneSourceMaps({ urls: "https://example.com", fetch, logger });

  assert.equal(result.files.get("src/percent.ts"), 'export const literal = "%41";');
});

test("percent-encoded inline maps retain apostrophes in both comment forms", async () => {
  const source = "export const value = 'yes';";
  const map = encodeURIComponent(
    JSON.stringify({ version: 3, sources: ["src/app.ts"], sourcesContent: [source], names: [], mappings: "" }),
  );
  const app = "https://example.com/app.js";
  for (const body of [
    `//# sourceMappingURL=data:application/json,${map}`,
    `/*#sourceMappingURL=DATA:application/json,${map}*/`,
  ]) {
    const requests: string[] = [];
    const result = await cloneSourceMaps({
      urls: app,
      fetch: async (url) => {
        requests.push(url);
        return { body, statusCode: 200, requestUrl: url };
      },
    });

    assert.equal(result.files.get("src/app.ts"), source);
    assert.deepEqual(requests, [app]);
  }
});

test("redirected source maps resolve missing source files from their final URL", async () => {
  const requests: string[] = [];
  const fetch: FetchFunction = async (url) => {
    requests.push(url);

    if (url === "https://example.com") {
      return { body: '<script src="/app.js"></script>', statusCode: 200, requestUrl: url };
    }
    if (url === "https://example.com/app.js") {
      return { body: "//# sourceMappingURL=/maps/app.js.map", statusCode: 200, requestUrl: url };
    }
    if (url === "https://example.com/maps/app.js.map") {
      return {
        body: JSON.stringify({ version: 3, sources: ["../src/app.ts"], names: [], mappings: "" }),
        statusCode: 200,
        requestUrl: "https://cdn.example.com/releases/maps/app.js.map",
      };
    }
    if (url === "https://cdn.example.com/releases/src/app.ts") {
      return { body: "export const redirected = true;", statusCode: 200, requestUrl: url };
    }

    throw new Error(`Unexpected request: ${url}`);
  };

  const result = await cloneSourceMaps({ urls: "https://example.com", fetch, logger });

  assert.equal(result.files.get("src/app.ts"), "export const redirected = true;");
  assert.ok(requests.includes("https://cdn.example.com/releases/src/app.ts"));
});

test("invalid data source map URLs fail clearly", async () => {
  await assert.rejects(
    fetchFromURL("data:application/json", "https://example.com/app.js", {}, async () => {
      throw new Error("network fetch should not be used");
    }),
    /Failed to parse source map/,
  );
});
