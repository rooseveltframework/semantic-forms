const checked = new Set()

// warns about attributes that look like a misspelling of one of the library's own. each name is only checked once
//
// known: the names of the library's attributes
module.exports = (element, known) => {
  for (const { name } of element.attributes) {
    if (!name.startsWith('data-') || known.includes(name) || checked.has(name)) continue
    checked.add(name)

    let closest
    let fewest = Infinity
    for (const valid of known) {
      // the levenshtein distance: how many characters have to be added, removed, replaced, or swapped with the next one to turn one name into the other
      let previous = []
      let row = Array.from({ length: valid.length + 1 }, (_, i) => i)
      for (let i = 1; i <= name.length; i++) {
        const next = [i]
        for (let j = 1; j <= valid.length; j++) {
          next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (name[i - 1] === valid[j - 1] ? 0 : 1))
          if (name[i - 1] === valid[j - 2] && name[i - 2] === valid[j - 1]) next[j] = Math.min(next[j], previous[j - 2] + 1)
        }
        previous = row
        row = next
      }
      const distance = row[valid.length]
      if (distance > valid.length / 8 || distance >= fewest) continue // the limit leaves an app's own attributes alone
      closest = valid
      fewest = distance
    }
    if (closest) console.warn(`semantic-forms: Found an unknown "${name}" attribute. Did you mean "${closest}"?`, element)
  }
}
