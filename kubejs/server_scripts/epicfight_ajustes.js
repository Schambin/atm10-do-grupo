// Epic Fight: ajustes de equilíbrio do grupo.
//
// 1) Golpe no modo mineração (modo vanilla, tecla de troca de modo) dá bem menos dano.
//    Continua dando pra bater em mob enquanto minera, mas lutar a sério fica pro modo de luta.
//    Só afeta golpe corpo a corpo direto do jogador em modo vanilla. Modo de luta, flechas,
//    tridentes, magias e dano de outros mobs ficam iguais.
//    Pra mudar a força: troque DANO_MODO_MINERACAO (0.4 = 40% do dano; 1 = desliga o ajuste).
//
// 2) Mundo já existente: as gamerules do Epic Fight na config só valem pra mundo novo.
//    Na primeira vez que o servidor abrir com este script, aplica no mundo atual:
//      stiffComboAttacks = false (combos menos travados, dá pra se mexer entre golpes)
//      weightPenalty = 50        (peso do equipamento pesa metade na velocidade de ataque)
//    Só roda uma vez por mundo; depois disso, /gamerule manual vale normalmente.
//
// Para desfazer: apagar este arquivo e rodar
//   /gamerule stiffComboAttacks true
//   /gamerule weightPenalty 100
const DANO_MODO_MINERACAO = 0.4

let EpicFightCaps = null
try {
  EpicFightCaps = Java.loadClass('yesman.epicfight.world.capabilities.EpicFightCapabilities')
} catch (err) {
  console.error('epicfight_ajustes: Epic Fight não encontrado, ajuste de dano desligado: ' + err)
}

let danoMineracaoLogado = false

EntityEvents.beforeHurt(event => {
  if (EpicFightCaps == null || DANO_MODO_MINERACAO >= 1) return
  try {
    let source = event.source
    // No KubeJS: getActual() = quem causou o dano, getType() = id da mensagem do dano
    let atacante = source.getActual()
    if (atacante == null || !atacante.isPlayer()) return
    // Só golpe direto (não flecha, magia, pet etc.) do tipo ataque de jogador
    if (!source.isDirect()) return
    if ('' + source.getType() != 'player') return

    let patch = EpicFightCaps.getPlayerPatchAsOptional(atacante).orElse(null)
    if (patch == null || !patch.isVanillaMode()) return

    let antes = event.damage
    event.setDamage(antes * DANO_MODO_MINERACAO)
    if (!danoMineracaoLogado) {
      danoMineracaoLogado = true
      console.info('epicfight_ajustes: golpe no modo mineração reduzido (' + antes + ' -> ' + (antes * DANO_MODO_MINERACAO) + ', próximos sem log)')
    }
  } catch (err) {
    console.error('epicfight_ajustes: ' + err)
  }
})

ServerEvents.loaded(event => {
  let server = event.server
  try {
    let dados = server.persistentData
    if (dados.getBoolean('epicfight_ajustes_v1')) return
    server.runCommandSilent('gamerule stiffComboAttacks false')
    server.runCommandSilent('gamerule weightPenalty 50')
    dados.putBoolean('epicfight_ajustes_v1', true)
    console.info('epicfight_ajustes: gamerules aplicadas no mundo (stiffComboAttacks=false, weightPenalty=50)')
  } catch (err) {
    console.error('epicfight_ajustes: falha ao aplicar gamerules: ' + err)
  }
})
