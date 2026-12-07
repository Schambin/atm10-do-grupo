// Jogador "morto sem morrer": algum mod cancela a morte e deixa a vida em 0.
// O jogo então trata o jogador como morto (não toma dano, inventário fecha sozinho,
// /kill não faz nada) e o save guarda vida 0, então reentrar não resolve.
// Com o Respawn Delay ninguém entra no mundo com vida 0 de forma normal
// (quem morre vira espectador com vida cheia), então ao entrar:
// vida <= 0 ou NaN -> vida cheia. Absorção NaN -> 0.
//
// Contenção durante o jogo (06/12/2026): só para NaN (vida ou absorção), nunca para vida <= 0
// normal, para não impedir ninguém de morrer. Com vida NaN o jogador fica imortal; com absorção
// NaN o próximo golpe transforma a vida em NaN. A cada 20 ticks: absorção 0, vida cheia, deathTime 0.
// Ligada em 06/12/2026 a pedido do dono: no teste das 17:31 o sH's Remains deixou 3 zumbis com vida NaN,
// ou seja, a fonte do NaN continua no pack. Lógica provada em simulação no Rhino; para desligar, false.
//
// No Rhino do KubeJS `v != v` não detecta NaN guardado em variável; usar isNaN.
(function () {
  const CONTENCAO_NO_JOGO = true
  const TAG = '[fix_vida_zerada]'

  function nan(x) { return isNaN(Number(x)) }
  function nome(p) { try { return String(p.getName().getString()) } catch (e) { return '?' } }
  function hora() { try { return new Date().toTimeString().substring(0, 8) } catch (e) { return '?' } }

  function restaurar(p, motivo) {
    let vida = Number(p.getHealth())
    let ab = Number(p.getAbsorptionAmount())
    let mx = Number(p.getMaxHealth())
    if (nan(ab)) p.setAbsorptionAmount(0)   // antes da vida: absorção NaN contamina a vida no próximo golpe
    if (nan(vida) || vida <= 0) {
      p.setHealth(nan(mx) || mx <= 0 ? 20 : mx)
      try { p.deathTime = 0 } catch (e) {}
    }
    console.info(`${TAG} ${hora()} ${nome(p)} ${motivo}: vida ${vida}/${mx} abs ${ab} -> vida ${Number(p.getHealth())} abs ${Number(p.getAbsorptionAmount())}`)
  }

  PlayerEvents.loggedIn(event => {
    let p = event.player
    let vida = Number(p.getHealth())
    if (!nan(vida) && vida > 0 && !nan(p.getAbsorptionAmount())) return
    restaurar(p, 'entrou com vida ruim; vida restaurada')
  })

  let t = 0
  ServerEvents.tick(event => {
    if (!CONTENCAO_NO_JOGO) return
    t++
    if (t % 20 != 0) return
    let lista
    try { lista = event.server.getPlayerList().getPlayers() } catch (e) { return }
    for (let i = 0; i < lista.size(); i++) {
      let p = lista.get(i)
      try {
        if (nan(p.getHealth()) || nan(p.getAbsorptionAmount())) restaurar(p, 'NaN durante o jogo; contencao aplicada')
      } catch (e) { console.warn(`${TAG} erro na contencao de ${nome(p)}: ${e}`) }
    }
  })
})()
