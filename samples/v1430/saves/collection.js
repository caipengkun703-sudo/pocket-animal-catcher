// Read-only projection of an already decoded save into the current catalog.
// This script has no storage adapter. No progress is inferred from completed levels.
;(function(root) {
  'use strict'
  const object = x => x !== null && typeof x === 'object' && !Array.isArray(x)
  const own = (obj,key) => object(obj) && Object.prototype.hasOwnProperty.call(obj,key)
  const text = value => typeof value === 'string' && value.trim().length > 0
  function collect(animals,save,extra) {
    const allowed = new Set()
    if (Array.isArray(animals)) {
      for (const a of animals) if (own(a,'animalId') && text(a.animalId)) allowed.add(a.animalId)
    }
    const seen = new Set()
    function add(id) { if (allowed.has(id)) seen.add(id) }
    function addList(value) { if (Array.isArray(value)) for (const id of value) add(id) }
    if (own(save,'version') && save.version === 2) {
      const player = own(save,'player') && save.player
      const unlocked = own(player,'unlocked') && player.unlocked
      if (object(unlocked)) {
        for (const [id,row] of Object.entries(unlocked)) {
          if (own(row,'levelId') && text(row.levelId) && own(row,'firstAt') && text(row.firstAt)) add(id)
        }
      }
      if (own(save,'legacyCollected')) addList(save.legacyCollected)
    } else if (own(save,'version') && save.version === 1 && own(save,'stats') && own(save.stats,'collected')) {
      addList(save.stats.collected)
    }
    add(extra)
    return seen
  }
  root.GalleryCollection = Object.freeze({
    read(animals,save) { return collect(animals,save) },
    unlock(animals,save,animalId) { return collect(animals,save,animalId) }
  })
})(globalThis)
