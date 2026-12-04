// Vampirism: os vampiros avançados ("The powerful Bill", "Merciless Mike"...) usam a skin
// de um apoiador do mod. Neste pack essa skin vira uma textura que não existe
// (ex.: minecraft:wildbill, minecraft:F_Spade) e o mob fica roxo e preto.
// Aqui a skin é trocada por "none" quando o vampiro entra no mundo (spawn novo ou chunk
// carregado). O Vampirism trata "none" como "sem skin" e usa a textura padrão de vampiro
// avançado. Nome, nível, aparência dos olhos/presas e comportamento continuam iguais;
// spawns não mudam.
// Para desfazer: apagar este arquivo. Os vampiros já corrigidos continuam com a textura padrão.
const VAMPIROS_COM_SKIN = ['vampirism:advanced_vampire', 'vampirism:advanced_vampire_imob']
let vampiroSkinLogado = false

VAMPIROS_COM_SKIN.forEach(tipo => {
  EntityEvents.spawned(tipo, event => {
    let e = event.entity
    try {
      let nbt = e.getNbt()
      if (!nbt) return
      let skin = '' + nbt.getString('texture')
      if (skin == '' || skin == 'none') return
      e.mergeNbt({ texture: 'none' })
      if (!vampiroSkinLogado) {
        vampiroSkinLogado = true
        console.info('fix_vampiro_skin_apoiador: skin "' + skin + '" removida de ' + e + ' (próximas sem log)')
      }
    } catch (err) {
      console.error('fix_vampiro_skin_apoiador: ' + err)
    }
  })
})
