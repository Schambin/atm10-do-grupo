// Esconde a serra do Hexerei do JEI (ver server_scripts/sem_serra_hexerei.js).
RecipeViewerEvents.removeEntriesCompletely('item', event => {
  event.remove(['hexerei:mahogany_woodcutter', 'hexerei:willow_woodcutter', 'hexerei:witch_hazel_woodcutter'])
})

RecipeViewerEvents.removeCategories(event => {
  event.remove(['hexerei:woodcutter'])
})
