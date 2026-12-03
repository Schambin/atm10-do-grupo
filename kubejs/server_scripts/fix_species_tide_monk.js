// O Species 4.1 coloca o mob species:tide_monk nas tags minecraft:aquatic e
// minecraft:not_scary_for_pufferfish, mas esse mob não existe no jogo (está inacabado).
// Sem essa correção a tag minecraft:aquatic quebra e leva junto a minecraft:sensitive_to_impaling
// (o encantamento Impalação do tridente deixa de dar dano extra em bichos aquáticos).
// Se uma versão nova do Species registrar o tide_monk, este script pode sair.
ServerEvents.tags('entity_type', e => {
  e.remove('minecraft:aquatic', 'species:tide_monk')
  e.remove('minecraft:not_scary_for_pufferfish', 'species:tide_monk')
})
