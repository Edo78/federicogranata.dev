// Returns the markdown images that lack a meaningful alt attribute.
function findMarkdownImagesWithoutAlt(markdown) {
  const pattern = /!\[([^\]]*)\]\([^)]*\)|!\[([^\]]*)\]\[[^\]]*\]/g;
  const missing = [];
  let match;
  while ((match = pattern.exec(markdown)) !== null) {
    const alt = (match[1] !== undefined ? match[1] : match[2] !== undefined ? match[2] : '').trim();
    if (!alt) missing.push(match[0]);
  }
  return missing;
}

// Reject a save when any markdown field contains images without meaningful alt text.
CMS.registerEventListener({
  name: "preSave",
  handler: async ({ entry }) => {
    const data = entry.get("data");
    for (const field of [data.get("body"), data.getIn(["profile", "description"])]) {
      const value = String(field || "");
      if (findMarkdownImagesWithoutAlt(value).length > 0) {
        throw new Error("Ogni immagine nel contenuto deve avere un testo alternativo significativo.");
      }
    }
    return data;
  },
});
