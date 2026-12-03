// sH's Remains: quando a cabeça cai, o mod tenta matar o mob UMA vez com hurt(Float.MAX).
// Às vezes isso falha e o mob fica imortal sem cabeça.
// Obs.: no KubeJS, entity.getPersistentData() é a memória do próprio KubeJS. A marca do
// Remains (shs_remains:lost_limbs, bit 1 = cabeça) fica no NBT em "NeoForgeData".
// A cada 20 ticks, olha os mobs até 64 blocos de algum jogador:
//  - sem cabeça e não morrendo  -> morre de verdade (drops normais)
//  - vida NaN                   -> idem
//  - preso "morrendo" > 5 s     -> removido
const RAIO2 = 64 * 64
let remainsTick = 0
let remainsLogados = {}
ServerEvents.tick(event => {
  if (++remainsTick % 20 != 0) return
  let jogadores = event.server.getPlayerList().getPlayers()
  if (jogadores.isEmpty()) return
  event.server.getAllLevels().forEach(level => {
    let perto = []
    // comparar mundos no Rhino dá erro; checa distância de todos os jogadores (só performance)
    jogadores.forEach(p => perto.push(p))
    let it = level.getAllEntities().iterator()
    let matar = []
    let remover = []
    while (it.hasNext()) {
      let e = it.next()
      if (!e.isLiving() || e.isPlayer() || e.isRemoved()) continue
      let proximo = false
      for (let p of perto) { if (e.distanceToSqr(p) < RAIO2) { proximo = true; break } }
      if (!proximo) continue
      let vida = e.getHealth()
      if (vida != vida) { matar.push([e, 'vida NaN']); continue }
      if (vida <= 0) { if (e.deathTime > 100) remover.push(e); continue }
      let nbt = e.getNbt()
      if (!nbt || !nbt.contains('NeoForgeData')) continue
      let nf = nbt.getCompound('NeoForgeData')
      if ((nf.getInt('shs_remains:lost_limbs') & 1) == 0) continue
      matar.push([e, 'sem cabeça, vida ' + vida + '/' + e.getMaxHealth()])
    }
    matar.forEach(par => {
      let e = par[0]
      let id = '' + e
      let passo = ''
      try {
        passo = 'setHealth'; e.setHealth(0)
        passo = 'die'; try { e.die(e.damageSources().generic()) } catch (x) { console.info('fix_remains_sem_cabeca: die falhou: ' + x) }
        passo = 'getHealth'; let v = e.getHealth()
        if (!remainsLogados[id]) { remainsLogados[id] = true; console.info('fix_remains_sem_cabeca: matando ' + id + ' (' + par[1] + '), vida agora ' + v) }
        if (v != v || v > 0) { passo = 'discard'; e.discard() }
      } catch (err) {
        console.error('fix_remains_sem_cabeca: erro em ' + passo + ': ' + err)
        try { e.discard() } catch (x2) { console.error('fix_remains_sem_cabeca: discard falhou: ' + x2) }
      }
    })
    remover.forEach(e => { console.info('fix_remains_sem_cabeca: removendo ' + e + ' preso morrendo'); try { e.discard() } catch (x) { console.error('fix_remains_sem_cabeca: ' + x) } })
  })
})
