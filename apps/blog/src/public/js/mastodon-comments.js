(() => {
  "use strict";

  function httpsUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
    } catch {
      return null;
    }
  }

  function contentText(html) {
    // Parse in an inert template and insert ONLY text into the live document.
    // No remote markup, avatars, emoji images or event handlers are attached.
    const template = document.createElement("template");
    template.innerHTML = String(html || "");
    template.content.querySelectorAll("script, style").forEach(node => node.remove());
    template.content.querySelectorAll("br").forEach(node => node.replaceWith("\n"));
    template.content.querySelectorAll("p").forEach(node => node.append("\n\n"));
    return template.content.textContent.trim();
  }

  function link(label, href, className) {
    const node = document.createElement(httpsUrl(href) ? "a" : "span");
    node.textContent = label;
    if (node.tagName === "A") {
      node.href = httpsUrl(href);
      node.rel = "noopener noreferrer";
    }
    node.className = className;
    return node;
  }

  function renderComments(data) {
    const comments = new Map();
    for (const comment of data.comments) {
      if (typeof comment.id === "string" && !comments.has(comment.id)) comments.set(comment.id, comment);
    }
    const children = new Map();
    for (const comment of comments.values()) {
      const parent = comments.has(comment.parentId) && comment.parentId !== comment.id ? comment.parentId : data.rootId;
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(comment);
    }
    const visited = new Set();
    const formatter = new Intl.DateTimeFormat("it", { dateStyle: "medium", timeStyle: "short" });
    function render(parent, depth = 0) {
      const list = document.createElement("ul");
      list.className = "discussion-list";
      for (const comment of children.get(parent) || []) {
        if (visited.has(comment.id)) continue;
        visited.add(comment.id);
        const item = document.createElement("li");
        const article = document.createElement("article");
        article.className = "discussion-comment";
        const header = document.createElement("header");
        header.className = "discussion-meta";
        const author = comment.author || {};
        header.append(link(author.name || author.handle || "Utente Mastodon", author.url, "discussion-author"));
        const date = new Date(comment.createdAt);
        const permalink = link(Number.isNaN(date.valueOf()) ? "Commento originale" : formatter.format(date), comment.url, "meta-link");
        header.append(permalink);
        article.append(header);
        const body = document.createElement("p");
        body.className = "discussion-body";
        body.textContent = contentText(comment.content);
        if (comment.spoiler || comment.sensitive) {
          const details = document.createElement("details");
          const summary = document.createElement("summary");
          summary.textContent = comment.spoiler || "Mostra contenuto sensibile";
          details.append(summary, body);
          article.append(details);
        } else {
          article.append(body);
        }
        item.append(article);
        if (depth < 8 && children.has(comment.id)) item.append(render(comment.id, depth + 1));
        list.append(item);
      }
      return list;
    }
    const result = render(data.rootId);
    // Preserve replies whose parents are unavailable, cyclic or too deeply
    // nested. Flatten the remainder instead of hiding valid public comments.
    for (const comment of comments.values()) {
      if (visited.has(comment.id)) continue;
      children.set("remaining", [comment]);
      result.append(...render("remaining").children);
    }
    return result;
  }

  for (const section of document.querySelectorAll("[data-mastodon-discussion]")) {
    const button = section.querySelector("[data-load-comments]");
    const status = section.querySelector("[data-comments-status]");
    const list = section.querySelector("[data-comments-list]");
    button.hidden = false;
    if (typeof IntersectionObserver === "function") {
      const observer = new IntersectionObserver((entries, self) => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        self.disconnect();
        if (typeof window.goatcounter?.count === "function") {
          window.goatcounter.count({
            path: "comments-in-view",
            title: location.pathname,
            event: true,
          });
        }
      }, { rootMargin: "0px", threshold: 0.1 });
      observer.observe(section);
    }
    button.addEventListener("click", async () => {
      button.disabled = true;
      status.textContent = "Caricamento delle risposte…";
      try {
        const query = new URLSearchParams({ article: section.dataset.article });
        const response = await fetch(`/.netlify/functions/mastodon-comments?${query}`, {
          signal: AbortSignal.timeout(15000), credentials: "omit",
        });
        if (!response.ok) throw new Error("Comments unavailable");
        const data = await response.json();
        if (!Array.isArray(data.comments)) throw new Error("Invalid comments");
        list.replaceChildren(renderComments(data));
        status.textContent = data.comments.length
          ? "Risposte pubbliche disponibili su questa istanza. La federazione può non mostrare tutta la conversazione."
          : "Non ci sono ancora risposte pubbliche disponibili. Puoi essere il primo a partecipare su Mastodon.";
        button.textContent = "Aggiorna le risposte";
      } catch {
        status.textContent = "Non riesco a caricare le risposte. Puoi leggere la discussione su Mastodon o riprovare.";
      } finally {
        button.disabled = false;
      }
    });
  }
})();
