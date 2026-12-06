// sH's Remains: quando a cabeça cai, o mod tenta matar o mob UMA vez com hurt(Float.MAX).
// Às vezes isso falha e o mob fica imortal sem cabeça.
// Obs.: no KubeJS, entity.getPersistentData() é a memória do próprio KubeJS. A marca do
// Remains (shs_remains:lost_limbs, bit 1 = cabeça) fica no NBT em "NeoForgeData", e o
// próprio mod lê com Limbs.lost(entity) — é isso que usamos (bem mais leve que getNbt()).
// A cada 20 ticks, olha os mobs até 64 blocos de algum jogador:
//  - sem cabeça e não morrendo  -> morre de verdade (drops normais)
//  - vida NaN                   -> idem
//  - preso "morrendo" > 5 s     -> removido
// Desempenho (06/12/2026): antes varria TODAS as entidades de TODAS as dimensões e chamava
// getNbt() (salva o mob inteiro em NBT) em cada mob perto. Agora pega só os mobs em volta
// de cada jogador (índice de posição do próprio jogo) e lê só o número da marca.
const RAIO = 64
const RAIO2 = RAIO * RAIO
const $LivingEntity = Java.loadClass('net.minecraft.world.entity.LivingEntity')
// Não carregar net.minecraft.Util aqui: o KubeJS bloqueia a classe ("not allowed by class filter")
// e o script inteiro deixa de rodar. Foi o que deixou os mobs imortais de 05ef6d0 até 06/12 à tarde.
let $Limbs = null
try { $Limbs = Java.loadClass('com.example.shsremains.Limbs') } catch (x) { console.warn('fix_remains_sem_cabeca: Limbs indisponível, usando getNbt(): ' + x) }

// No KubeJS, p.level() dá "Cannot call property level": lá level é propriedade (p.level).
// Esse erro deixou o script inteiro sem efeito (06/12/2026, 14:20 até a correção).
function mundoDe(e) {
  let l = e.level
  return typeof l === 'function' ? e.level() : l
}

function semCabeca(e) {
  if ($Limbs != null) return ($Limbs.lost(e) & 1) != 0
  let nbt = e.getNbt()
  if (!nbt || !nbt.contains('NeoForgeData')) return false
  return (nbt.getCompound('NeoForgeData').getInt('shs_remains:lost_limbs') & 1) != 0
}

let remainsTick = 0
let remainsLogados = {}
let remainsZerados = {}
let remainsCustoNs = 0
let remainsCustoN = 0
ServerEvents.tick(event => {
  if (++remainsTick % 20 != 0) return
  let t0 = Date.now()
  let jogadores = event.server.getPlayerList().getPlayers()
  if (jogadores.isEmpty()) return
  let vistos = {}
  let zerados = {}
  let matar = []
  let remover = []
  for (let i = 0; i < jogadores.size(); i++) {
    let p = jogadores.get(i)
    let lista = mundoDe(p).getEntitiesOfClass($LivingEntity, p.getBoundingBox().inflate(RAIO))
    for (let j = 0; j < lista.size(); j++) {
      let e = lista.get(j)
      if (e.isPlayer() || e.isRemoved()) continue
      let id = e.getId()
      if (vistos[id]) continue
      if (e.distanceToSqr(p) >= RAIO2) continue
      vistos[id] = true
      // isNaN, não `vida != vida`: no Rhino do KubeJS a comparação não detecta NaN guardado em variável
      // (06/12/2026: zumbi com vida NaN só era pego quando também estava sem cabeça).
      let vida = e.getHealth()
      if (isNaN(vida)) { matar.push([e, 'vida NaN']); continue }
      if (vida <= 0) {
        // vida 0: ou está morrendo de verdade (deathTime anda e o jogo remove), ou ficou preso.
        // Preso = 5 passadas seguidas (5 s) com vida 0, andando o deathTime ou não.
        let n = (remainsZerados[id] || 0) + 1
        zerados[id] = n
        // Só mob comum (até 100 de vida) com o deathTime parado em 0: chefe com animação longa de morte
        // (dragão, chefes do Cataclysm) fica de fora, senão perderia o drop.
        if (e.deathTime > 100 || (n >= 5 && e.deathTime == 0 && e.getMaxHealth() <= 100)) remover.push(e)
        continue
      }
      if (!semCabeca(e)) continue
      matar.push([e, 'sem cabeça, vida ' + vida + '/' + e.getMaxHealth()])
    }
  }
  remainsZerados = zerados
  matar.forEach(par => {
    let e = par[0]
    let id = '' + e
    let passo = ''
    try {
      passo = 'setHealth'; e.setHealth(0)
      passo = 'die'; try { e.die(e.damageSources().generic()) } catch (x) { console.info('fix_remains_sem_cabeca: die falhou: ' + x) }
      passo = 'getHealth'; let v = e.getHealth()
      if (!remainsLogados[id]) { remainsLogados[id] = true; console.info('fix_remains_sem_cabeca: matando ' + id + ' (' + par[1] + '), vida agora ' + v) }
      if (isNaN(v) || v > 0) { passo = 'discard'; e.discard() }
    } catch (err) {
      console.error('fix_remains_sem_cabeca: erro em ' + passo + ': ' + err)
      try { e.discard() } catch (x2) { console.error('fix_remains_sem_cabeca: discard falhou: ' + x2) }
    }
  })
  remover.forEach(e => { console.info('fix_remains_sem_cabeca: removendo ' + e + ' preso com vida 0'); try { e.die(e.damageSources().generic()) } catch (x) {} try { e.discard() } catch (x) { console.error('fix_remains_sem_cabeca: ' + x) } })
  // custo medido: a cada 5 min escreve no log a média por passada
  remainsCustoNs += (Date.now() - t0) * 1e6
  remainsCustoN++
  if (remainsCustoN >= 300) {
    console.info('fix_remains_sem_cabeca: custo médio ' + (remainsCustoNs / remainsCustoN / 1e6).toFixed(3) + ' ms por passada (' + remainsCustoN + ' passadas)')
    remainsCustoNs = 0
    remainsCustoN = 0
  }
})
