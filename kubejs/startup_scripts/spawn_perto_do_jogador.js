// Spawn normal do jogo só na "camada" de quem está jogando (decisão de 04/12/2026).
// O Minecraft spawna mob em qualquer lugar escuro até 128 blocos do jogador, inclusive cavernas
// fundas embaixo de quem está na superfície. Esses mobs ninguém vê e ocupam a vaga do limite de
// monstros. Aqui o spawn NATURAL só passa se algum jogador (até 128 blocos na horizontal):
//   - está a no máximo SPJ_ALTURA blocos de altura do lugar do spawn, ou
//   - está na superfície e o lugar do spawn também (pra morro e vale da superfície continuarem valendo).
// Na superfície = até 8 blocos abaixo do topo do terreno (casa com telhado conta como superfície).
// No Nether o "topo" é o teto de bedrock, então lá vale só a regra da altura.
// Não mexe em spawner de bloco, spawn da geração do mundo, patrulha, ovo, nem no spawner do
// In Control (as regras dele já ficam a até 16 blocos de altura do jogador).
// Precisa reiniciar o jogo para mudar (startup script).
const $SPJ_EventPriority = Java.loadClass('net.neoforged.bus.api.EventPriority')
const $SPJ_SpawnPlacementCheck = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobSpawnEvent$SpawnPlacementCheck')
const $SPJ_Result = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobSpawnEvent$SpawnPlacementCheck$Result')
const $SPJ_Heightmap = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types')

const SPJ_ALTURA = 20
const SPJ_HORIZONTAL_SQ = 128 * 128
const SPJ_SUPERFICIE = 8

function spjNaSuperficie(level, x, y, z) {
  return y >= level.getHeight($SPJ_Heightmap.MOTION_BLOCKING_NO_LEAVES, x, z) - SPJ_SUPERFICIE
}

let spjErros = 0
NativeEvents.onEvent($SPJ_EventPriority.LOW, $SPJ_SpawnPlacementCheck, e => {
  try {
    if ('' + e.getSpawnType() !== 'NATURAL') return
    let level = e.getLevel().getLevel()
    let pos = e.getPos()
    let x = pos.getX(), y = pos.getY(), z = pos.getZ()
    let lugarSuperficie = null
    // no KubeJS, level.players é a lista (o campo), não o método players()
    let jogadores = typeof level.players === 'function' ? level.players() : level.players
    if (jogadores.isEmpty()) return
    for (let i = 0; i < jogadores.size(); i++) {
      let p = jogadores.get(i)
      if (p.isSpectator()) continue
      let dx = p.getX() - x, dz = p.getZ() - z
      if (dx * dx + dz * dz > SPJ_HORIZONTAL_SQ) continue
      if (Math.abs(p.getY() - y) <= SPJ_ALTURA) return
      if (lugarSuperficie === null) lugarSuperficie = spjNaSuperficie(level, x, y, z)
      if (lugarSuperficie && spjNaSuperficie(level, Math.floor(p.getX()), Math.floor(p.getY()), Math.floor(p.getZ()))) return
    }
    e.setResult($SPJ_Result.FAIL)
  } catch (err) {
    if (spjErros++ < 5) console.error('spawn_perto_do_jogador: ' + err)
  }
})

console.info('spawn_perto_do_jogador: spawn normal só perto da altura dos jogadores (' + SPJ_ALTURA + ' blocos)')
