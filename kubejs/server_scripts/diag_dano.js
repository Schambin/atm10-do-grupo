// Diagnóstico de dano, morte e estado dos jogadores (só registra, não muda nada no jogo).
// Tudo sai em logs/kubejs/server.log (e no latest.log) com o prefixo [diag].
// Feito pra investigar o "jogador que não morre": de onde vem o dano, quanto,
// quais efeitos, quem cancela a morte e em que estado o jogador fica depois.
// Tem limite de linhas por jogador pra não encher o log se o bug virar spam.
(function () {
  const TAG = '[diag]'
  function L(msg) { console.info(`${TAG} ${msg}`) }
  function W(msg) { console.warn(`${TAG} ${msg}`) }

  // Se o script for recarregado (/reload), os listeners antigos param de registrar.
  global.diagDanoGen = (global.diagDanoGen || 0) + 1
  const GEN = Number(global.diagDanoGen)
  function vivo() { return Number(global.diagDanoGen) == GEN }

  const faltando = []
  function cls(nome) {
    try { return Java.loadClass(nome) } catch (e) { faltando.push(nome); return null }
  }
  const $Prio = cls('net.neoforged.bus.api.EventPriority')
  const $Player = cls('net.minecraft.world.entity.player.Player')
  const $Incoming = cls('net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent')
  const $DanoPost = cls('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Post')
  const $Reducao = cls('net.neoforged.neoforge.common.damagesource.DamageContainer$Reduction')
  const $Morte = cls('net.neoforged.neoforge.event.entity.living.LivingDeathEvent')
  const $EfAdd = cls('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Added')
  const $EfRem = cls('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Remove')
  const $EfFim = cls('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Expired')
  const $Invul = cls('net.neoforged.neoforge.event.entity.EntityInvulnerabilityCheckEvent')
  const $Modo = cls('net.neoforged.neoforge.event.entity.player.PlayerEvent$PlayerChangeGameModeEvent')
  const $Dim = cls('net.neoforged.neoforge.event.entity.player.PlayerEvent$PlayerChangedDimensionEvent')
  const $Clone = cls('net.neoforged.neoforge.event.entity.player.PlayerEvent$Clone')
  const $Cmd = cls('net.neoforged.neoforge.event.CommandEvent')
  const $DTT = cls('net.minecraft.tags.DamageTypeTags')
  const $HR = cls('net.blay09.mods.hardcorerevival.api.HardcoreRevivalAPI')
  const $RD = cls('com.serilum.respawndelay_common_neoforge.events.RespawningEvent')

  let T = 0 // ticks do servidor desde que o script carregou

  // ---------- formatação ----------
  function n(x) {
    let v = Number(x)
    if (v != v) return 'NaN'
    if (!isFinite(v)) return String(v)
    return v.toFixed(2)
  }
  function uid(e) { try { return String(e.getStringUUID()) } catch (x) { return '?' } }
  function nome(p) { try { return String(p.getName().getString()) } catch (e) { return '?' } }
  function ehJogador(e) { try { return e != null && $Player != null && e instanceof $Player } catch (x) { return false } }
  function noServidor(e) { try { return !e.level().isClientSide() } catch (x) { return false } }
  function vec(v) { try { return `${n(v.x())},${n(v.y())},${n(v.z())}` } catch (e) { return String(v) } }
  function pos(e) { try { return `${Math.floor(e.getX())},${Math.floor(e.getY())},${Math.floor(e.getZ())}` } catch (x) { return '?' } }
  function dim(e) { try { return String(e.level().dimension().location()) } catch (x) { return '?' } }
  function ent(e) {
    if (e == null) return '-'
    try {
      if (ehJogador(e)) return `jogador:${nome(e)}`
      let id = e.getEncodeId()
      return `${id == null ? String(e.getType()) : id}("${nome(e)}")#${e.getId()}@${pos(e)}`
    } catch (x) { return String(e) }
  }
  function modo(p) {
    try {
      if (p.isSpectator()) return 'espectador'
      if (p.isCreative()) return 'criativo'
      return 'sobrevivencia'
    } catch (e) { return '?' }
  }
  function fonte(src) {
    if (src == null) return 'fonte=null'
    let tipo = '?'
    try { tipo = String(src.typeHolder().unwrapKey().get().location()) } catch (e) {
      try { tipo = String(src.getMsgId()) } catch (e2) {}
    }
    let s = `tipo=${tipo}`
    try { s += ` msg=${src.getMsgId()}` } catch (e) {}
    try { s += ` atacante=${ent(src.getEntity())} direto=${ent(src.getDirectEntity())}` } catch (e) {}
    try { let sp = src.getSourcePosition(); if (sp != null) s += ` de=${vec(sp)}` } catch (e) {}
    try {
      let f = []
      if (src.is($DTT.BYPASSES_INVULNERABILITY)) f.push('ignora-invulneravel')
      if (src.is($DTT.BYPASSES_ARMOR)) f.push('ignora-armadura')
      if (src.is($DTT.BYPASSES_EFFECTS)) f.push('ignora-efeitos')
      if (src.is($DTT.BYPASSES_RESISTANCE)) f.push('ignora-resistencia')
      if (src.is($DTT.BYPASSES_COOLDOWN)) f.push('ignora-cooldown')
      if (f.length) s += ` flags=${f.join('+')}`
    } catch (e) {}
    return s
  }
  function efeitos(p) {
    try {
      let a = []
      let it = p.getActiveEffects().iterator()
      while (it.hasNext()) {
        let i = it.next()
        let id
        try { id = String(i.getEffect().getRegisteredName()) } catch (e) { id = String(i) }
        a.push(`${id} ${i.getAmplifier() + 1} (${i.getDuration()}t)`)
      }
      return a.length ? a.join(', ') : 'nenhum'
    } catch (e) { return `? (${e})` }
  }
  function nocaute(p) {
    if ($HR == null) return ''
    try {
      if (!$HR.isKnockedOut(p)) return ' caido=nao'
      return ` caido=SIM(passou ${$HR.getKnockoutTicksPassed(p)}t, falta ${$HR.getKnockoutTicksLeft(p)}t)`
    } catch (e) { return ` caido=? (${e})` }
  }
  function esperaRespawn(p) {
    if ($RD == null) return ''
    try {
      let m = $RD.deathTimes
      if (m == null) return ' respawnDelay=?'
      return m.containsKey(p.getUUID()) ? ` respawnDelay=ESPERANDO(desde ${m.get(p.getUUID())})` : ' respawnDelay=nao'
    } catch (e) { return ` respawnDelay=? (${e})` }
  }
  function menu(p) {
    try {
      if (p.containerMenu == null || p.containerMenu.equals(p.inventoryMenu)) return 'inventario'
      return String(p.containerMenu).replace(/@[0-9a-f]+$/, '')
    } catch (e) { return '?' }
  }
  function estado(p) {
    let s = `vida=${n(p.getHealth())}/${n(p.getMaxHealth())} abs=${n(p.getAbsorptionAmount())}`
    try { s += ` armadura=${p.getArmorValue()}` } catch (e) {}
    try { s += ` morrendo=${p.isDeadOrDying()} vivo=${p.isAlive()} removido=${p.isRemoved()} deathTime=${p.deathTime}` } catch (e) {}
    try { s += ` invulTicks=${p.invulnerableTime} hurtTime=${p.hurtTime}` } catch (e) {}
    try { s += ` invulneravel=${p.isInvulnerable()} abilInvul=${p.getAbilities().invulnerable}` } catch (e) {}
    s += ` modo=${modo(p)}`
    try { if (p.isSleeping()) s += ' dormindo' } catch (e) {}
    try { if (p.getVehicle() != null) s += ` montado=${ent(p.getVehicle())}` } catch (e) {}
    s += nocaute(p) + esperaRespawn(p)
    s += ` dim=${dim(p)} pos=${pos(p)}`
    return s
  }

  // ---------- limite de linhas ----------
  const baldes = {}
  function pode(chave, max, janela) {
    let b = baldes[chave]
    if (b == null || T - b.t0 >= janela) {
      if (b != null) fecharBalde(chave, b)
      b = baldes[chave] = { n: 0, sup: 0, t0: T, agg: {} }
    }
    if (b.n < max) { b.n++; return true }
    b.sup++
    return false
  }
  function somar(chave, tipo, valor) {
    let b = baldes[chave]
    if (b == null) return
    let a = b.agg[tipo] || (b.agg[tipo] = { n: 0, total: 0 })
    a.n++
    a.total += Number(valor) || 0
  }
  function fecharBalde(chave, b) {
    if (b.sup <= 0) return
    let partes = []
    for (let k in b.agg) partes.push(`${k} x${b.agg[k].n} total=${n(b.agg[k].total)}`)
    L(`(${chave}: ${b.sup} linhas omitidas em ${T - b.t0} ticks${partes.length ? '; ' + partes.join('; ') : ''})`)
  }

  function ouvir(prio, classe, fn) {
    if (classe == null) return
    let h = e => {
      if (!vivo()) return
      try { fn(e) } catch (x) { W(`erro no handler ${classe}: ${x}`) }
    }
    if (prio == null) NativeEvents.onEvent(classe, h)
    else NativeEvents.onEvent($Prio[prio], classe, h)
  }

  // ---------- dano ----------
  const ORDEM = ['HIGHEST', 'HIGH', 'NORMAL', 'LOW', 'LOWEST']
  let danosPendentes = [] // golpes que entraram e ainda não tiveram resultado

  ouvir('HIGHEST', $Incoming, e => {
    let p = e.getEntity()
    if (!ehJogador(p) || !noServidor(p)) return
    let src = e.getSource()
    let d = { p: p, id: uid(p), t: T, src: src, bruto: Number(e.getAmount()), vida0: Number(p.getHealth()), lowest: null, fim: false }
    danosPendentes.push(d)
    let chave = `dano:${nome(p)}`
    if (pode(chave, 40, 200)) {
      d.logado = true
      L(`DANO chegando em ${nome(p)}: ${n(e.getAmount())} | ${fonte(src)} | ${estado(p)} | efeitos: ${efeitos(p)}`)
    } else {
      let tipo = '?'
      try { tipo = String(src.getMsgId()) } catch (x) {}
      somar(chave, tipo, e.getAmount())
    }
  })
  ouvir('LOWEST', $Incoming, e => {
    let p = e.getEntity()
    if (!ehJogador(p) || !noServidor(p)) return
    for (let i = danosPendentes.length - 1; i >= 0; i--) {
      let d = danosPendentes[i]
      if (d.id == uid(p) && d.lowest == null) { d.lowest = Number(e.getAmount()); break }
    }
  })
  ouvir(null, $DanoPost, e => {
    let p = e.getEntity()
    if (!ehJogador(p) || !noServidor(p)) return
    let d = null
    for (let i = danosPendentes.length - 1; i >= 0; i--) {
      if (danosPendentes[i].id == uid(p) && !danosPendentes[i].fim) { d = danosPendentes[i]; break }
    }
    if (d != null) d.fim = true
    if (d != null && !d.logado) return
    let red = []
    try {
      let vals = $Reducao.values()
      for (let i = 0; i < vals.length; i++) {
        let r = Number(e.getReduction(vals[i]))
        if (r > 0) red.push(`${vals[i]}=${n(r)}`)
      }
    } catch (x) {}
    let s = `RESULTADO em ${nome(p)}: original=${n(e.getOriginalDamage())} final=${n(e.getNewDamage())}`
    if (d != null && d.lowest != null && d.lowest != d.bruto) s += ` (mods mudaram ${n(d.bruto)} -> ${n(d.lowest)} antes da armadura)`
    try { if (e.getBlockedDamage() > 0) s += ` bloqueado=${n(e.getBlockedDamage())}` } catch (x) {}
    try { if (e.getShieldDamage() > 0) s += ` escudo=${n(e.getShieldDamage())}` } catch (x) {}
    if (red.length) s += ` reducoes: ${red.join(' ')}`
    try { s += ` invulDepois=${e.getPostAttackInvulnerabilityTicks()}t` } catch (x) {}
    s += ` | vida ${d != null ? n(d.vida0) : '?'} -> ${n(p.getHealth())} abs=${n(p.getAbsorptionAmount())}`
    let v = Number(p.getHealth())
    if (v != v) s += ' | ANOMALIA: vida virou NaN'
    L(s)
  })

  ouvir(null, $Invul, e => {
    let p = e.getEntity()
    if (!ehJogador(p) || !noServidor(p)) return
    if (!e.isInvulnerable() && !e.getOriginalInvulnerability()) return
    let chave = `invul:${nome(p)}`
    if (!pode(chave, 10, 400)) return
    L(`INVULNERAVEL ${nome(p)}: original=${e.getOriginalInvulnerability()} final=${e.isInvulnerable()} | ${fonte(e.getSource())} | ${estado(p)}`)
  })

  // ---------- morte ----------
  let mortesPendentes = []
  let ultimoTrace = {}
  ORDEM.forEach(pr => {
    ouvir(pr, $Morte, e => {
      let p = e.getEntity()
      if (!ehJogador(p) || !noServidor(p)) return
      if (pr === 'HIGHEST') {
        mortesPendentes.push({ p: p, id: uid(p), t: T, passou: ['HIGHEST'], vida0: Number(p.getHealth()) })
        L(`MORTE tentativa: ${nome(p)} | ${fonte(e.getSource())} | ${estado(p)} | efeitos: ${efeitos(p)}`)
        let k = nome(p)
        if (ultimoTrace[k] == null || T - ultimoTrace[k] > 1200) {
          ultimoTrace[k] = T
          L(`pilha de chamadas da morte de ${k} (quem chamou die()):`)
          console.trace()
        }
        return
      }
      for (let i = mortesPendentes.length - 1; i >= 0; i--) {
        if (mortesPendentes[i].id == uid(p)) { mortesPendentes[i].passou.push(pr); break }
      }
    })
  })
  EntityEvents.death('minecraft:player', e => {
    if (!vivo()) return
    L(`EntityEvents.death (KubeJS) recebeu a morte de ${nome(e.entity)}`)
  })

  function fecharMortes() {
    let resto = []
    mortesPendentes.forEach(m => {
      if (m.t >= T) { resto.push(m); return }
      let p = m.p
      let ultima = m.passou[m.passou.length - 1]
      let s
      if (ultima === 'LOWEST') s = `MORTE seguiu ate a LOWEST (nao foi cancelada antes; se cancelaram, foi um listener LOWEST depois do nosso)`
      else s = `MORTE CANCELADA entre ${ultima} e ${ORDEM[ORDEM.indexOf(ultima) + 1]} (passou por ${m.passou.join(',')})`
      s += ` | ${nome(p)} depois: ${estado(p)}`
      let v = Number(p.getHealth())
      if (ultima !== 'LOWEST' && (v != v || v <= 0)) s += ' | ANOMALIA: morte cancelada mas a vida ficou <= 0 (vira "morto-vivo": nao toma dano, inventario fecha, /kill nao funciona)'
      L(s)
    })
    mortesPendentes = resto
  }
  function fecharDanos() {
    let resto = []
    danosPendentes.forEach(d => {
      if (d.t >= T) { resto.push(d); return }
      if (!d.fim && d.logado) {
        L(`DANO em ${nome(d.p)} nao chegou ao fim (${d.lowest == null ? 'cancelado por algum mod antes da LOWEST' : 'passou da LOWEST mas foi zerado/bloqueado depois'}) | vida ${n(d.vida0)} -> ${n(d.p.getHealth())}`)
      }
    })
    danosPendentes = resto
  }

  // ---------- efeitos ----------
  function efTxt(i) {
    if (i == null) return '?'
    try { return `${i.getEffect().getRegisteredName()} ${i.getAmplifier() + 1} (${i.getDuration()}t)` } catch (e) { return String(i) }
  }
  ouvir(null, $EfAdd, e => {
    let p = e.getEntity()
    if (!ehJogador(p) || !noServidor(p)) return
    if (!pode(`efeito:${nome(p)}`, 25, 400)) return
    let antes = e.getOldEffectInstance()
    L(`EFEITO + ${nome(p)}: ${efTxt(e.getEffectInstance())}${antes != null ? ` (antes: ${efTxt(antes)})` : ''} fonte=${ent(e.getEffectSource())}`)
  })
  ouvir(null, $EfRem, e => {
    let p = e.getEntity()
    if (!ehJogador(p) || !noServidor(p)) return
    if (!pode(`efeito:${nome(p)}`, 25, 400)) return
    let id
    try { id = String(e.getEffect().getRegisteredName()) } catch (x) { id = '?' }
    L(`EFEITO - ${nome(p)}: ${id} removido (cura=${e.getCure()})`)
  })
  ouvir(null, $EfFim, e => {
    let p = e.getEntity()
    if (!ehJogador(p) || !noServidor(p)) return
    if (!pode(`efeito:${nome(p)}`, 25, 400)) return
    L(`EFEITO acabou ${nome(p)}: ${efTxt(e.getEffectInstance())}`)
  })

  // ---------- comandos, modo, dimensão, clone ----------
  ouvir('LOWEST', $Cmd, e => {
    let r = e.getParseResults()
    let quem = '?'
    try { quem = String(r.getContext().getSource().getTextName()) } catch (x) {}
    let txt = '?'
    try { txt = String(r.getReader().getString()) } catch (x) {}
    L(`COMANDO por ${quem}: /${txt}`)
  })
  ouvir(null, $Modo, e => {
    let p = e.getEntity()
    if (!noServidor(p)) return
    L(`MODO ${nome(p)}: ${e.getCurrentGameMode()} -> ${e.getNewGameMode()} | ${estado(p)}`)
  })
  ouvir(null, $Dim, e => {
    let p = e.getEntity()
    L(`DIMENSAO ${nome(p)}: ${e.getFrom().location()} -> ${e.getTo().location()} | ${estado(p)}`)
  })
  ouvir(null, $Clone, e => {
    let p = e.getEntity()
    if (!noServidor(p)) return
    let o = e.getOriginal()
    L(`CLONE ${nome(p)}: porMorte=${e.isWasDeath()} | velho: vida=${n(o.getHealth())} | novo: ${estado(p)}`)
  })

  PlayerEvents.loggedIn(e => {
    if (!vivo()) return
    let p = e.player
    L(`ENTROU ${nome(p)} | ${estado(p)} | efeitos: ${efeitos(p)}`)
  })
  PlayerEvents.loggedOut(e => {
    if (!vivo()) return
    let p = e.player
    L(`SAIU ${nome(p)} | ${estado(p)}`)
  })
  PlayerEvents.respawned(e => {
    if (!vivo()) return
    let p = e.player
    L(`RENASCEU ${nome(p)} | ${estado(p)}`)
  })
  try {
    PlayerEvents.inventoryOpened(e => {
      if (!vivo()) return
      let p = e.player
      if (pode(`menu:${nome(p)}`, 20, 400)) L(`MENU abriu ${nome(p)}: ${menu(p)} | vida=${n(p.getHealth())} vivo=${p.isAlive()}`)
    })
    PlayerEvents.inventoryClosed(e => {
      if (!vivo()) return
      let p = e.player
      if (pode(`menu:${nome(p)}`, 20, 400)) L(`MENU fechou ${nome(p)} | vida=${n(p.getHealth())} vivo=${p.isAlive()}`)
    })
  } catch (x) { W(`eventos de menu indisponiveis: ${x}`) }

  // ---------- vigia de estado (a cada 10 ticks, só registra quando muda) ----------
  const ultimo = {}
  const mortoDesde = {}
  ServerEvents.tick(e => {
    if (!vivo()) return
    T++
    try { fecharDanos() } catch (x) { W(`erro fecharDanos: ${x}`) }
    try { fecharMortes() } catch (x) { W(`erro fecharMortes: ${x}`) }
    if (T % 10 != 0) return
    if (T % 200 == 0) {
      for (let k in baldes) {
        if (T - baldes[k].t0 >= 200) { fecharBalde(k, baldes[k]); delete baldes[k] }
      }
    }
    let lista
    try { lista = e.server.getPlayerList().getPlayers() } catch (x) { return }
    for (let i = 0; i < lista.size(); i++) {
      let p = lista.get(i)
      let k = nome(p)
      try {
        let v = Number(p.getHealth())
        let vidaArred = v != v ? 'NaN' : (Math.round(v * 2) / 2).toFixed(1)
        let chave = `vida=${vidaArred}/${n(p.getMaxHealth())} morrendo=${p.isDeadOrDying()} vivo=${p.isAlive()} removido=${p.isRemoved()} modo=${modo(p)}${nocaute(p)}${esperaRespawn(p).replace(/\(desde.*\)/, '')} dim=${dim(p)} menu=${menu(p)}`
        if (ultimo[k] !== chave) {
          if (pode(`estado:${k}`, 30, 400)) L(`ESTADO ${k}: ${chave}`)
          ultimo[k] = chave
        }
        // anomalias
        if (v != v) {
          if (T % 100 == 0) W(`ANOMALIA ${k}: vida NaN | ${estado(p)}`)
        }
        let mx = Number(p.getMaxHealth())
        if ((mx != mx || mx <= 0) && T % 200 == 0) W(`ANOMALIA ${k}: vida maxima ${n(mx)}`)
        if ((v != v || v <= 0) && !p.isRemoved()) {
          if (mortoDesde[k] == null) mortoDesde[k] = T
          let ha = T - mortoDesde[k]
          if (ha >= 40 && (ha - 40) % 200 == 0) {
            W(`ANOMALIA ${k}: vida <= 0 ha ${ha} ticks e o jogo nao terminou a morte (morto-vivo) | ${estado(p)} | efeitos: ${efeitos(p)}`)
          }
        } else delete mortoDesde[k]
        if ($RD != null && esperaRespawn(p).indexOf('ESPERANDO') >= 0 && !p.isSpectator() && T % 200 == 0) {
          W(`ANOMALIA ${k}: Respawn Delay acha que esta morto mas nao esta em espectador | ${estado(p)}`)
        }
      } catch (x) { W(`erro vigiando ${k}: ${x}`) }
    }
  })

  L(`diagnostico de dano/morte carregado (geracao ${GEN})${faltando.length ? '; classes indisponiveis: ' + faltando.join(', ') : ''}`)
})()
