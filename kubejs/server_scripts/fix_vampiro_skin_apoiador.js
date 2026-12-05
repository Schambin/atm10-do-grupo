// Vampirism + The Hordes: os vampiros e caçadores avançados ("Adrian DraxWind", "The powerful Bill",
// "Commander Sam"...) ficavam roxos e pretos.
// Causa: o Vampirism guarda a skin de apoiador do mob na tag "texture" do save (ex.: "F_Spade",
// "wildbill"). O The Hordes coloca em TODO mob uma textura customizada que ele lê dessa mesma
// tag "texture". Quando o chunk recarrega, o Hordes pega "F_Spade", procura minecraft:F_Spade,
// não acha e troca o corpo inteiro do mob por textura faltando. Mesmo com "none" ele procura
// minecraft:none e dá no mesmo.
// Correção, toda vez que um desses mobs entra no mundo (spawn novo ou chunk carregado do save):
//   1. a skin do Vampirism vira "none" = sem skin de apoiador, usa a textura padrão do mob;
//   2. a textura do Hordes é zerada. Recarrega o NBT sem a tag "type": sem ela o Vampirism
//      ignora a tag "texture", e o Hordes lê "" = sem textura customizada.
// Nome, nível, olhos/presas/chapéu e comportamento continuam iguais; spawns não mudam.
// Roda em todo carregamento porque o save sempre volta com "none" na tag e o Hordes relê.
// Para desfazer: apagar este arquivo.
const MOBS_COM_SKIN_APOIADOR = [
  'vampirism:advanced_vampire', 'vampirism:advanced_vampire_imob',
  'vampirism:advanced_hunter', 'vampirism:advanced_hunter_imob'
]
let skinApoiadorLogado = false

MOBS_COM_SKIN_APOIADOR.forEach(tipo => {
  EntityEvents.spawned(tipo, event => {
    let e = event.entity
    try {
      let nbt = e.getNbt()
      if (!nbt) return
      let skin = '' + nbt.getString('texture')
      let hordes = typeof e.hasCustomTexture === 'function' ? e.hasCustomTexture() : skin != ''
      if (skin == 'none' && !hordes) return
      if (skin != 'none') e.mergeNbt({ texture: 'none' })
      let n = e.getNbt()
      n.remove('type')
      n.putString('texture', '')
      e.setNbt(n)
      if (!skinApoiadorLogado) {
        skinApoiadorLogado = true
        console.info('fix_vampiro_skin_apoiador: skin "' + skin + '" removida de ' + e + ' (próximas sem log)')
      }
    } catch (err) {
      console.error('fix_vampiro_skin_apoiador: ' + err)
    }
  })
})
