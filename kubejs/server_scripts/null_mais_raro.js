// Null Presence: um intervalo único e sorteado entre aparições.
// O mod tem uns 20 sistemas que fazem o Null surgir, cada um com o próprio relógio;
// somados, ele aparece toda hora. Aqui passa uma aparição e as outras são barradas
// até o fim do intervalo. Vale no host/servidor. A tela cinza só existe com o boneco,
// então ela fica rara junto.
// Ajuste (em minutos de jogo):
const NULL_PRIMEIRA = [10, 30]   // primeira aparição depois que este script entra no mundo
const NULL_NORMAL = [25, 60]     // intervalo de costume
const NULL_REPIQUE = [5, 12]     // de vez em quando ele volta logo
const NULL_CHANCE_REPIQUE = 0.2

let nullUltimoTick = -1
let nullBonecoLiberado = false

function nullSorteia(faixa) {
  return Math.floor((faixa[0] + Math.random() * (faixa[1] - faixa[0])) * 1200)
}

EntityEvents.spawned('minecraft:armor_stand', event => {
  const tags = event.entity.getTags()
  // só o surgimento novo: quem vem salvo do disco já perdeu a tag null_just_spawned
  if (!tags.contains('null_just_spawned') && !tags.contains('null_flash')) return

  const server = event.entity.getServer()
  const agora = server.overworld().getLevelData().getGameTime()
  const dados = server.persistentData
  if (!dados.contains('nullProximo')) dados.putLong('nullProximo', agora + nullSorteia(NULL_PRIMEIRA))

  if (agora < dados.getLong('nullProximo')) {
    event.cancel()
    return
  }
  const faixa = Math.random() < NULL_CHANCE_REPIQUE ? NULL_REPIQUE : NULL_NORMAL
  dados.putLong('nullProximo', agora + nullSorteia(faixa))
  nullUltimoTick = agora
  nullBonecoLiberado = true
})

// O desenho do Null é uma segunda entidade, criada no mesmo tick do suporte invisível.
EntityEvents.spawned('minecraft:item_display', event => {
  if (!event.entity.getTags().contains('null_visual')) return

  const agora = event.entity.getServer().overworld().getLevelData().getGameTime()
  if (nullBonecoLiberado && agora == nullUltimoTick) {
    nullBonecoLiberado = false
    return
  }
  event.cancel()
})
