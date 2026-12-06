// Diagnóstico do lado do cliente (só registra, não muda nada).
// Sai em logs/kubejs/client.log e no latest.log com o prefixo [diag-cliente].
// Mostra o que o jogo de cada um acha do próprio jogador: vida, se está morto,
// e telas que abrem e fecham sozinhas (o inventário fecha na hora quando o
// cliente acha que o jogador está morto).
(function () {
  const TAG = '[diag-cliente]'
  function L(msg) { console.info(`${TAG} ${msg}`) }

  const GERACAO = global.diagGeracao || {}  // criado em startup_scripts/diag_geracao.js
  GERACAO.cliente = (GERACAO.cliente || 0) + 1
  const GEN = Number(GERACAO.cliente)

  let $MC
  try { $MC = Java.loadClass('net.minecraft.client.Minecraft') } catch (e) { L(`sem acesso ao Minecraft: ${e}`); return }

  let $HR = null
  try { $HR = Java.loadClass('net.blay09.mods.hardcorerevival.api.HardcoreRevivalAPI') } catch (e) {}
  function caido(p) {
    if ($HR == null) return ''
    try { return $HR.isKnockedOut(p) ? ' caido=SIM' : ' caido=nao' } catch (e) { return ' caido=?' }
  }
  // No Rhino do KubeJS `v != v` dá false para um NaN guardado em variável (provado fora do jogo em
  // 06/12/2026 com o rhino-2101.2.8): por isso o ANOMALIA nunca disparou com vida NaN. Usar isNaN.
  function nan(x) { return isNaN(Number(x)) }
  function n(x) { let v = Number(x); return nan(v) ? 'NaN' : v.toFixed(2) }
  function meio(x) { let v = Number(x); return nan(v) ? 'NaN' : (Math.round(v * 2) / 2).toFixed(1) }
  function tela(s) { return s == null ? 'nenhuma' : String(s).replace(/@[0-9a-f]+$/, '') }
  function modo(mc) { try { return String(mc.gameMode.getPlayerMode().getName()) } catch (e) { return '?' } }
  function estado(mc, p) {
    let s = `vida=${n(p.getHealth())}/${n(p.getMaxHealth())} abs=${n(p.getAbsorptionAmount())}`
    try { s += ` morrendo=${p.isDeadOrDying()} vivo=${p.isAlive()} removido=${p.isRemoved()} deathTime=${p.deathTime}` } catch (e) {}
    s += ` modo=${modo(mc)}${caido(p)}`
    try { s += ` hurtTime=${p.hurtTime} invulTicks=${p.invulnerableTime}` } catch (e) {}
    try { s += ` dim=${p.level().dimension().location()} pos=${Math.floor(p.getX())},${Math.floor(p.getY())},${Math.floor(p.getZ())}` } catch (e) {}
    return s
  }

  let t = 0
  let telaAtual = 'nenhuma', telaDesde = 0
  let linhas = 0, janela = 0, omitidas = 0
  let ultimo = ''
  let mortoDesde = -1
  let golpes = 0, golpesDesde = 0, hurtAnt = 0
  let entidadeId = -1
  let relogioUlt = 0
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
    if (Number(GERACAO.cliente) != GEN) return
    try {
      let mc = $MC.getInstance()
      let p = mc.player
      if (p == null) { telaAtual = 'nenhuma'; ultimo = ''; mortoDesde = -1; entidadeId = -1; relogioUlt = 0; return }
      t++

      // jogo travado no cliente
      let agoraMs = Date.now()
      if (relogioUlt > 0 && agoraMs - relogioUlt > 3000 && pode()) L(`CLIENTE ficou ${agoraMs - relogioUlt} ms sem tick (travou ou foi pausado) | ${estado(mc, p)}`)
      relogioUlt = agoraMs

      // entidade nova = respawn, troca de dimensão ou reentrada
      let idAgora = p.getId()
      if (idAgora != entidadeId) {
        if (entidadeId >= 0 && pode()) L(`ENTIDADE do jogador trocou (${entidadeId} -> ${idAgora}) | ${estado(mc, p)}`)
        entidadeId = idAgora
      }

      // golpes que o cliente mostra (animação de dano)
      let ht = 0
      try { ht = Number(p.hurtTime) } catch (x) {}
      if (ht > hurtAnt) golpes++
      hurtAnt = ht
      if (t - golpesDesde >= 200) {
        if (golpes > 0 && pode()) {
          let ult = '?'
          try { let src = p.getLastDamageSource(); ult = src == null ? 'nenhum' : String(src.getMsgId()) } catch (x) {}
          L(`GOLPES: ${golpes} animacoes de dano nos ultimos ${t - golpesDesde} ticks | ultimo dano conhecido=${ult} | ${estado(mc, p)}`)
        }
        golpes = 0
        golpesDesde = t
      }

      let agora = tela(mc.screen)
      if (agora != telaAtual) {
        let durou = t - telaDesde
        if (telaAtual != 'nenhuma' && durou <= 5 && telaAtual.indexOf('ChatScreen') < 0 && pode()) {
          L(`TELA ${telaAtual} fechou sozinha depois de ${durou} ticks -> ${agora} | ${estado(mc, p)}`)
        } else if ((agora.indexOf('DeathScreen') >= 0 || telaAtual.indexOf('DeathScreen') >= 0) && pode()) {
          L(`TELA ${telaAtual} -> ${agora} | ${estado(mc, p)}`)
        }
        telaAtual = agora
        telaDesde = t
      }

      if (t % 10 != 0) return
      let v = Number(p.getHealth())
      let ab = Number(p.getAbsorptionAmount())
      let chave = `vida=${meio(v)} abs=${meio(ab)} morrendo=${p.isDeadOrDying()} vivo=${p.isAlive()} removido=${p.isRemoved()} modo=${modo(mc)}${caido(p)}`
      if (chave != ultimo) {
        if (pode()) L(`ESTADO ${chave}`)
        ultimo = chave
      }
      if (nan(v) || v <= 0 || nan(ab)) {
        if (mortoDesde < 0) mortoDesde = t
        let ha = t - mortoDesde
        if (ha >= 40 && (ha - 40) % 200 == 0 && agora.indexOf('DeathScreen') < 0) {
          let oque = nan(v) ? 'vida NaN' : (v <= 0 ? 'vida <= 0' : 'absorcao NaN (vida ainda normal)')
          if (nan(ab) && nan(v)) oque += ' e absorcao NaN'
          L(`ANOMALIA: ${oque} ha ${ha} ticks sem tela de morte (inventario vai fechar sozinho) | ${estado(mc, p)} | tela=${agora}`)
        }
      } else mortoDesde = -1
    } catch (x) {
      if (pode()) L(`erro: ${x}`)
    }
  })

  L(`diagnostico do cliente carregado (geracao ${GEN})`)
})()
