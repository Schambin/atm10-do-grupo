// sH's Remains: só o desmembramento (decisão de 06/12/2026).
// A config (shs_remains-common.toml) já desliga os corpos: allMobs = false e listas vazias.
// Sobra um caso que a config não alcança: todo mob da tag #minecraft:skeletons deixa corpo mesmo
// fora da lista. A tag shs_remains:no_body do próprio mod tira isso.
// Braço, perna e cabeça continuam caindo nos golpes (isso não depende de corpo).
ServerEvents.tags('entity_type', event => {
  event.add('shs_remains:no_body', '#minecraft:skeletons')
})
