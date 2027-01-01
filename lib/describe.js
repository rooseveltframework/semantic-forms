// adds an id to an element's aria-describedby, or removes it, leaving any others there alone
module.exports = (element, id, add) => {
  const ids = (element.getAttribute('aria-describedby') || '').split(/\s+/).filter(other => other && other !== id)
  if (add) ids.push(id)
  if (ids.length) element.setAttribute('aria-describedby', ids.join(' '))
  else element.removeAttribute('aria-describedby')
}
