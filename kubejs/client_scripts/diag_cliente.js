// Diagnóstico do lado do cliente (só registra, não muda nada).
// Sai em logs/kubejs/client.log e no latest.log com o prefixo [diag-cliente].
// Mostra o que o jogo de cada um acha do próprio jogador: vida, se está morto,
// e telas que abrem e fecham sozinhas (o inventário fecha na hora quando o
// cliente acha que o jogador está morto).
(function () {
  const TAG = '[diag-cliente]'
  function L(msg) { console.info(`${TAG} ${msg}`) }

  global.diagClienteGen = (global.diagClienteGen || 0) + 1
  const GEN = Number(global.diagClienteGen)

  let $MC
  try { $MC = Java.loadClass('net.minecraft.client.Minecraft') } catch (e) { L(`sem acesso ao Minecraft: ${e}`); return }

  function n(x) { let v = Number(x); return v != v ? 'NaN' : v.toFixed(2) }
  function tela(s) { return s == null ? 'nenhuma' : String(s).replace(/@[0-9a-f]+$/, '') }
  function modo(mc) { try { return String(mc.gameMode.getPlayerMode().getName()) } catch (e) { return '?' } }
  function estado(mc, p) {
    let s = `vida=${n(p.getHealth())}/${n(p.getMaxHealth())} abs=${n(p.getAbsorptionAmount())}`
    try { s += ` morrendo=${p.isDeadOrDying()} vivo=${p.isAlive()} removido=${p.isRemoved()} deathTime=${p.deathTime}` } catch (e) {}
    s += ` modo=${modo(mc)}`
    try { s += ` dim=${p.level().dimension().location()} pos=${Math.floor(p.getX())},${Math.floor(p.getY())},${Math.floor(p.getZ())}` } catch (e) {}
    return s
  }

  let t = 0
  let telaAtual = 'nenhuma', telaDesde = 0
  let linhas = 0, janela = 0, omitidas = 0
  let ultimo = ''
  let mortoDesde = -1
  function pode() {
    if (t - janela >= 400) {
      if (omitidas > 0) L(`(${omitidas} linhas omitidas nos ultimos ${t - janela} ticks)`)
      janela = t; linhas = 0; omitidas = 0
    }
    if (linhas < 40) { linhas++; return true }
    omitidas++
    return false
  }

  ClientEvents.tick(e => {
    if (Number(global.diagClienteGen) != GEN) return
    try {
      let mc = $MC.getInstance()
      let p = mc.player
      if (p == null) { telaAtual = 'nenhuma'; ultimo = ''; mortoDesde = -1; return }
      t++

      let agora = tela(mc.screen)
      if (agora != telaAtual) {
        let durou = t - telaDesde
        if (telaAtual != 'nenhuma' && durou <= 5 && pode()) {
          L(`TELA ${telaAtual} fechou sozinha depois de ${durou} ticks -> ${agora} | ${estado(mc, p)}`)
        } else if ((agora.indexOf('DeathScreen') >= 0 || telaAtual.indexOf('DeathScreen') >= 0) && pode()) {
          L(`TELA ${telaAtual} -> ${agora} | ${estado(mc, p)}`)
        }
        telaAtual = agora
        telaDesde = t
      }

      if (t % 10 != 0) return
      let v = Number(p.getHealth())
      let vidaArred = v != v ? 'NaN' : (Math.round(v * 2) / 2).toFixed(1)
      let chave = `vida=${vidaArred} morrendo=${p.isDeadOrDying()} vivo=${p.isAlive()} removido=${p.isRemoved()} modo=${modo(mc)}`
      if (chave != ultimo) {
        if (pode()) L(`ESTADO ${chave}`)
        ultimo = chave
      }
      if (v != v || v <= 0) {
        if (mortoDesde < 0) mortoDesde = t
        let ha = t - mortoDesde
        if (ha >= 40 && (ha - 40) % 200 == 0 && agora.indexOf('DeathScreen') < 0) {
          L(`ANOMALIA: vida <= 0 ha ${ha} ticks sem tela de morte (inventario vai fechar sozinho) | ${estado(mc, p)} | tela=${agora}`)
        }
      } else mortoDesde = -1
    } catch (x) {
      if (pode()) L(`erro: ${x}`)
    }
  })

  L(`diagnostico do cliente carregado (geracao ${GEN})`)
})()
