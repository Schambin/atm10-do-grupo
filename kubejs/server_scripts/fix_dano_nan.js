// Dano infinito ou NaN nunca chega à vida (06/12/2026).
//
// O sH's Remains mata o mob decapitado com hurt(Float.MAX_VALUE) (Limbs.tick). No jogo de 06/12 17:31
// os 3 zumbis decapitados ficaram com vida NaN em vez de morrer: algum mod no caminho do dano faz conta
// com esse número gigante (vira Infinity, e Infinity - Infinity = NaN). Vida NaN = imortal.
// O /kill também usa Float.MAX_VALUE, então o mesmo pode acontecer com jogador.
//
// Aqui, depois de todos os mods mexerem no dano (prioridade LOWEST), nos dois pontos em que o NeoForge
// deixa trocar o valor:
//   dano +Infinity                      -> Float.MAX_VALUE (continua letal)
//   dano NaN vindo de um golpe gigante  -> Float.MAX_VALUE (era pra matar)
//   dano NaN de um golpe comum          -> 0 (não sabemos o que era; melhor não ferir)
//   dano -Infinity                      -> 0
// Dano normal não é tocado. As 20 primeiras correções vão para o log, com a fonte e os valores antes e
// depois, para descobrirmos qual mod gera a conta errada.
//
// No Rhino do KubeJS `v != v` não detecta NaN guardado em variável; usar isNaN.
(function () {
  const TAG = '[fix_dano_nan]'
  const MAX = 3.4028234663852886e38   // Float.MAX_VALUE
  const GIGANTE = 1e30

  // /reload registra os listeners de novo; só a geração mais nova age (mesmo esquema do diag_dano.js)
  const GERACAO = global.diagGeracao || {}  // criado em startup_scripts/diag_geracao.js
  GERACAO.danoNan = (GERACAO.danoNan || 0) + 1
  const GEN = Number(GERACAO.danoNan)

  let $Prio, $Incoming, $Pre
  try {
    $Prio = Java.loadClass('net.neoforged.bus.api.EventPriority')
    $Incoming = Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent')
    $Pre = Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Pre')
  } catch (e) {
    console.warn(`${TAG} desligado, classe indisponivel: ${e}`)
    return
  }

  function ruim(x) { let v = Number(x); return isNaN(v) || !isFinite(v) }
  function gigante(x) { let v = Number(x); return !isNaN(v) && v >= GIGANTE }
  // valor que entra no lugar do dano ruim
  function conserto(valor, original) {
    let v = Number(valor)
    if (isNaN(v)) return gigante(original) ? MAX : 0
    return v > 0 ? MAX : 0
  }
  // No jogo de 06/12/2026 20:27 os dois saíram como "?": o jeito anterior de ler o tipo do mob não existe no
  // KubeJS. Agora tenta mais de um caminho e, se todos falharem, escreve o motivo em vez de só "?".
  function quem(e) {
    let ent
    try { ent = e.getEntity() } catch (x) { return `? (getEntity: ${x})` }
    let tipo = '?'
    try { tipo = String(ent.getEncodeId()) } catch (x) {
      try { tipo = String(ent.getType()) } catch (x2) { tipo = `? (${x2})` }
    }
    let id = '?'
    try { id = String(ent.getId()) } catch (x) {}
    return `${tipo}#${id}`
  }
  function fonte(e) {
    let src
    try { src = e.getSource() } catch (x) { return `? (getSource: ${x})` }
    try { return String(src.getMsgId()) } catch (x) {
      try { return String(src.type().msgId()) } catch (x2) { return `? (${x2})` }
    }
  }
  let avisos = 0
  function avisar(msg) {
    if (avisos >= 20) return
    avisos++
    console.warn(`${TAG} ${msg}${avisos == 20 ? ' (limite de 20 avisos; as proximas correcoes nao serao registradas)' : ''}`)
  }

  NativeEvents.onEvent($Prio.LOWEST, $Incoming, e => {
    if (Number(GERACAO.danoNan) != GEN) return
    try {
      let a = e.getAmount()
      if (!ruim(a)) return
      let novo = conserto(a, e.getOriginalAmount())
      e.setAmount(novo)
      avisar(`dano chegando em ${quem(e)} era ${Number(a)} (original ${Number(e.getOriginalAmount())}, fonte ${fonte(e)}); trocado por ${novo == 0 ? 0 : 'Float.MAX'}`)
    } catch (x) { avisar(`erro (chegando): ${x}`) }
  })

  NativeEvents.onEvent($Prio.LOWEST, $Pre, e => {
    if (Number(GERACAO.danoNan) != GEN) return
    try {
      let d = e.getNewDamage()
      if (!ruim(d)) return
      let novo = conserto(d, e.getOriginalDamage())
      e.setNewDamage(novo)
      avisar(`dano final em ${quem(e)} era ${Number(d)} depois de armadura/efeitos (original ${Number(e.getOriginalDamage())}, fonte ${fonte(e)}); trocado por ${novo == 0 ? 0 : 'Float.MAX'}`)
    } catch (x) { avisar(`erro (final): ${x}`) }
  })

  console.info(`${TAG} carregado (geracao ${GEN})`)
})()
