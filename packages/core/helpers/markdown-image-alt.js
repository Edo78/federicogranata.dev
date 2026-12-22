/* global markdownit */
const hasBlankMarkdownImageAlt = (() => {
  const parser = markdownit({ html: false, linkify: false });
  return value => {
    function hasBlankImage(tokens) {
      return tokens.some(token => (
        (token.type === 'image' && !parser.utils.unescapeAll(token.content).trim()) ||
        (token.children && hasBlankImage(token.children))
      ));
    }
    return hasBlankImage(parser.parse(String(value ?? ''), {}));
  };
})();
