// nicely stolen from https://raw.githubusercontent.com/webpack-contrib/source-map-loader/master/src/utils.js

const directive = /\s*[#@]\s*sourceMappingURL\s*=\s*/.source;
// encodeURIComponent leaves apostrophes unescaped in inline source maps.
const dataScheme = /[dD][aA][tT][aA]:/.source;
const lineComment = String.raw`//${directive}(${dataScheme}[^\s"]*|[^\s'"]*)`;
// Match lazily so adjacent minified block comments stop at the first */.
const blockComment = String.raw`/\*(?:\s*\n//)?${directive}(?=\S)(${dataScheme}[^\s"]*?|[^\s'"]*?)\s*\*/`;
const sourceMappingURLRegex = new RegExp(String.raw`(?:${blockComment}|${lineComment})\s*`, "g");

function getSourceMappingURL(code: string) {
  let match: RegExpMatchArray | null = null;
  for (const candidate of code.matchAll(sourceMappingURLRegex)) {
    match = candidate;
  }
  const sourceMappingURL = match ? match[1] || match[2] || "" : null;

  return {
    sourceMappingURL,
    replacementString: match ? match[0] : null,
  };
}

export { getSourceMappingURL };
