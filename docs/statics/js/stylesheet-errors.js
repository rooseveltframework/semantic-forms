// tells check-if-css-is-disabled about any stylesheet that does not load. it runs before the stylesheets do
window.addEventListener('error', event => {
  if (event.target?.matches?.('link[rel~=stylesheet i]:not([rel~=alternate i])')) window.linkTagError = true
}, true)
