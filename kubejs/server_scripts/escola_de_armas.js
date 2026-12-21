// Escola de Armas (Caminho A Grande Caçada): dá as conquistas nossas escola_* a quem usa o Epic Fight.
// Por quê: o Epic Fight não tem conquista nem estatística para modo de luta ou habilidade aprendida.
// As conquistas (kubejs/data/nossa/advancement/caminhos/escola_*.json) têm gatilho "impossible": só este script as dá.
//   postura          = matar um monstro fora do modo mineração
//   primeira_tecnica = ter qualquer habilidade aprendida
//   esquiva          = ter Rolamento ou Passo
//   guarda           = ter Guarda, Aparar ou Guarda de Impacto
//   estilo           = ter qualquer habilidade passiva
// Quem usa: pack/quests/tronco/caminhos_lote2.py. Para desfazer: apagar este arquivo (as cinco quests param de completar).
// A VALIDAR NO JOGO.
const EscolaCaps = Java.loadClass('yesman.epicfight.world.capabilities.EpicFightCapabilities')

const darEscola = (server, player, nome) =>
  server.runCommandSilent('advancement grant ' + player.username + ' only nossa:caminhos/escola_' + nome)

let escolaErroLogado = false
const escolaErro = err => {
  if (escolaErroLogado) return
  escolaErroLogado = true
  console.error('escola_de_armas: ' + err)
}

EntityEvents.death(event => {
  try {
    let atacante = event.source.getActual()
    if (atacante == null || !atacante.isPlayer()) return
    if ('' + event.entity.getType().getCategory() != 'MONSTER') return
    let patch = EscolaCaps.getPlayerPatchAsOptional(atacante).orElse(null)
    if (patch == null || patch.isVanillaMode()) return
    darEscola(event.server, atacante, 'postura')
  } catch (err) {
    escolaErro(err)
  }
})

PlayerEvents.tick(event => {
  if (event.server.tickCount % 100 != 0) return
  try {
    let patch = EscolaCaps.getPlayerPatchAsOptional(event.player).orElse(null)
    if (patch == null) return
    patch.getPlayerSkills().listAcquiredSkills().toList().forEach(skill => {
      let nome = String(skill.getRegistryName().getPath())
      darEscola(event.server, event.player, 'primeira_tecnica')
      if (nome == 'roll' || nome == 'step') darEscola(event.server, event.player, 'esquiva')
      if (nome == 'guard' || nome == 'parrying' || nome == 'impact_guard') darEscola(event.server, event.player, 'guarda')
      if (String(skill.getCategory()).toUpperCase().indexOf('PASSIVE') >= 0) darEscola(event.server, event.player, 'estilo')
    })
  } catch (err) {
    escolaErro(err)
  }
})
