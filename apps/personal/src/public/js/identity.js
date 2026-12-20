'use strict';

// Let the widget on /admin/ consume callbacks delivered to the homepage.
// Normal visits and in-page anchors never load the third-party widget.
(() => {
  const { pathname, hash } = window.location;
  if (pathname === '/' && /^#\/?(?:invite|confirmation|recovery|email_change|access)_token=[^&]+/.test(hash)) {
    window.location.replace(`/admin/${hash}`);
  }
})();
