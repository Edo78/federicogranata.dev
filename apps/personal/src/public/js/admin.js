// Reject a save when any markdown field contains images without meaningful alt text.
CMS.registerEventListener({
  name: "preSave",
  handler: async ({ entry }) => {
    const data = entry.get("data");
    if ([data.get("body"), data.getIn(["profile", "description"])].some(hasBlankMarkdownImageAlt)) {
      throw new Error("Ogni immagine nel contenuto deve avere un testo alternativo significativo.");
    }
    return data;
  },
});
