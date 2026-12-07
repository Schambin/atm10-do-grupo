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
  const GERACAO = global.diagGeracao || {}  // criado em startup_scripts/diag_geracao.js
  GERACAO.dano = (GERACAO.dano || 0) + 1
  const GEN = Number(GERACAO.dano)
  function vivo() { return Number(GERACAO.dano) == GEN }

  const faltando = []
  function cls(nome) {
    try { return Java.loadClass(nome) } catch (e) { faltando.push(nome); return null }
  }
  const $Prio = cls('net.neoforged.bus.api.EventPriority')
  const $Player = cls('net.minecraft.world.entity.player.Player')
  const $UUID = cls('java.util.UUID')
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
  const $Totem = cls('net.neoforged.neoforge.event.entity.living.LivingUseTotemEvent')
  const $Cura = cls('net.neoforged.neoforge.event.entity.living.LivingHealEvent')
  const $Attr = cls('net.minecraft.world.entity.ai.attributes.Attributes')
  const $Slot = cls('net.minecraft.world.entity.EquipmentSlot')
  const $Curios = cls('top.theillusivec4.curios.api.CuriosApi')
  const $GameRules = cls('net.minecraft.world.level.GameRules')
  const $Balm = cls('net.blay09.mods.balm.api.Balm')
  const $HRSeraCaido = cls('net.blay09.mods.hardcorerevival.api.PlayerAboutToKnockOutEvent')
  const $HRCaiu = cls('net.blay09.mods.hardcorerevival.api.PlayerKnockedOutEvent')
  const $HRReviveu = cls('net.blay09.mods.hardcorerevival.api.PlayerRevivedEvent')
  const $HRResgatado = cls('net.blay09.mods.hardcorerevival.api.PlayerRescuedEvent')

  let T = 0 // ticks do servidor desde que o script carregou
  const tocou = {}       // uid -> último tick em que dano/cura/morte/respawn mexeu na vida
  const morreuNoTick = {} // uid -> último tick com LivingDeathEvent
  // No KubeJS o getStringUUID() do jogo se chama getStringUuid(): com o nome errado toda a conta por
  // jogador falhava calada (06/12/2026) e o relatório dizia "vida mudou sem dano" pra qualquer golpe.
  function uuidDe(x) {
    if (typeof x.getStringUuid === 'function') return String(x.getStringUuid())
    if (typeof x.getStringUUID === 'function') return String(x.getStringUUID())
    if (typeof x.getUuid === 'function') return String(x.getUuid())
    return String(x.getUUID())
  }
  function marcar(p) { try { tocou[String(uuidDe(p))] = T } catch (e) {} }

  // ---------- formatação ----------
  // No Rhino do KubeJS `v != v` dá false para um NaN guardado em variável (provado fora do jogo em
  // 06/12/2026 com o rhino-2101.2.8): nenhum alarme de NaN deste script disparava. Usar isNaN.
  function nan(x) { return isNaN(Number(x)) }
  function n(x) {
    let v = Number(x)
    if (nan(v)) return 'NaN'
    if (!isFinite(v)) return String(v)
    return v.toFixed(2)
  }
  function uid(e) { try { return String(uuidDe(e)) } catch (x) { return '?' } }
  function nome(p) { try { return String(p.getName().getString()) } catch (e) { return '?' } }
  function ehJogador(e) { try { return e != null && $Player != null && e instanceof $Player } catch (x) { return false } }
  function mundo(e) { let l = e.level; return typeof l === 'function' ? e.level() : l }  // no KubeJS level é propriedade
  // isClientSide e dimension também podem vir como campo/propriedade em vez de função
  function prop(o, k) { let v = o[k]; return typeof v === 'function' ? o[k]() : v }
  function noServidor(e) { try { return prop(mundo(e), 'isClientSide') == false } catch (x) { return false } }
  function vec(v) { try { return `${n(v.x())},${n(v.y())},${n(v.z())}` } catch (e) { return String(v) } }
  function pos(e) { try { return `${Math.floor(e.getX())},${Math.floor(e.getY())},${Math.floor(e.getZ())}` } catch (x) { return '?' } }
  function dim(e) { try { let d = prop(mundo(e), 'dimension'); if (d && typeof d.location === 'function') d = d.location(); return String(d) } catch (x) { return '?' } }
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
  // No KubeJS p.getActiveEffects() devolve o mapa efeito -> instância, não a lista (visto no jogo em
  // 06/12/2026: "Cannot find function iterator in object {...}"). Aceita os dois formatos.
  function listaEfeitos(p) {
    let ae = p.getActiveEffects()
    if (ae == null) return null
    if (typeof ae.iterator === 'function') return ae.iterator()
    return ae.values().iterator()
  }
  function efeitos(p) {
    try {
      let a = []
      let it = listaEfeitos(p)
      if (it == null) return 'nenhum'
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
      let u = $UUID.fromString(String(uuidDe(p)))
      return m.containsKey(u) ? ` respawnDelay=ESPERANDO(desde ${m.get(u)})` : ' respawnDelay=nao'
    } catch (e) { return ` respawnDelay=? (${e})` }
  }
  // O campo saía sempre "?" (visto no jogo em 06/12/2026). Tenta o campo e o getter do KubeJS, e
  // escreve o motivo no log uma vez só, para a próxima sessão dizer qual dos dois funciona.
  let menuAvisado = false
  function menu(p) {
    try {
      let m = p.containerMenu
      if (m === undefined && typeof p.getOpenInventory === 'function') m = p.getOpenInventory()
      let inv = p.inventoryMenu
      if (inv === undefined && typeof p.getInventoryMenu === 'function') inv = p.getInventoryMenu()
      if (m == null || m === inv || (inv != null && m.equals(inv))) return 'inventario'
      return String(m).replace(/@[0-9a-f]+$/, '')
    } catch (e) {
      if (!menuAvisado) { menuAvisado = true; L(`campo menu indisponivel: ${e}`) }
      return '?'
    }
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

  // Ficha completa: equipamento, curios, atributos de vida, último dano, dados salvos.
  function pilha(st) {
    try {
      if (st == null || st.isEmpty()) return null
      let s = `${st.getCount()}x ${st.getItem()}`
      try { let nm = String(st.getHoverName().getString()); if (s.indexOf(nm) < 0) s += ` "${nm}"` } catch (e) {}
      return s
    } catch (e) { return String(st) }
  }
  function atributo(p, nomeAttr) {
    try {
      let a = p.getAttribute($Attr[nomeAttr])
      if (a == null) return `${nomeAttr}=ausente`
      let mods = []
      let it = a.getModifiers().iterator()
      while (it.hasNext()) {
        let m = it.next()
        mods.push(`${m.id()} ${m.operation()} ${n(m.amount())}`)
      }
      return `${nomeAttr}: base=${n(a.getBaseValue())} final=${n(a.getValue())}${mods.length ? ' mods=[' + mods.join('; ') + ']' : ''}`
    } catch (e) { return `${nomeAttr}=? (${e})` }
  }
  function ficha(p, motivo) {
    let k = nome(p)
    L(`FICHA ${k} (${motivo}) | ${estado(p)}`)
    L(`FICHA ${k} efeitos: ${efeitos(p)}`)
    try {
      let eq = []
      let vals = $Slot.values()
      for (let i = 0; i < vals.length; i++) {
        let s = pilha(p.getItemBySlot(vals[i]))
        if (s != null) eq.push(`${vals[i]}=${s}`)
      }
      L(`FICHA ${k} equipamento: ${eq.length ? eq.join(', ') : 'nada'}`)
    } catch (e) { L(`FICHA ${k} equipamento: ? (${e})`) }
    if ($Curios != null) {
      try {
        let opt = $Curios.getCuriosInventory(p)
        if (opt.isPresent()) {
          let h = opt.get().getEquippedCurios()
          let c = []
          for (let i = 0; i < h.getSlots(); i++) { let s = pilha(h.getStackInSlot(i)); if (s != null) c.push(s) }
          L(`FICHA ${k} curios: ${c.length ? c.join(', ') : 'nada'}`)
        }
      } catch (e) { L(`FICHA ${k} curios: ? (${e})`) }
    }
    L(`FICHA ${k} ${atributo(p, 'MAX_HEALTH')}`)
    L(`FICHA ${k} ${atributo(p, 'ARMOR')} | ${atributo(p, 'ARMOR_TOUGHNESS')}`)
    try {
      let src = p.getLastDamageSource()
      L(`FICHA ${k} ultimo dano registrado: ${src == null ? 'nenhum' : fonte(src)} | ultimo atacante: ${ent(p.getLastHurtByMob())} | credito de kill: ${ent(p.getKillCredit())}`)
    } catch (e) {}
    try { L(`FICHA ${k} combate: ${p.getCombatTracker().getDeathMessage().getString()}`) } catch (e) {}
    try {
      let d = String(p.getPersistentData())
      L(`FICHA ${k} dados salvos de mods (${d.length} chars): ${d.length > 4000 ? d.substring(0, 4000) + '...' : d}`)
    } catch (e) {}
    try { L(`FICHA ${k} comida=${p.getFoodData().getFoodLevel()} saturacao=${n(p.getFoodData().getSaturationLevel())} ar=${p.getAirSupply()} fogo=${p.getRemainingFireTicks()} congelado=${p.getTicksFrozen()}`) } catch (e) {}
  }
  function regras(server) {
    try {
      let g = server.getGameRules()
      let r = []
      let nomes = ['RULE_KEEPINVENTORY', 'RULE_NATURAL_REGENERATION', 'RULE_DO_IMMEDIATE_RESPAWN', 'RULE_SHOWDEATHMESSAGES', 'RULE_FALL_DAMAGE', 'RULE_FIRE_DAMAGE', 'RULE_DROWNING_DAMAGE', 'RULE_FREEZE_DAMAGE']
      nomes.forEach(x => { try { r.push(`${x.replace('RULE_', '').toLowerCase()}=${g.getBoolean($GameRules[x])}`) } catch (e) {} })
      let lvl = server.overworld()
      L(`MUNDO: dificuldade=${lvl.getDifficulty()} hardcore=${server.isHardcore()} lan=${server.isPublished()} jogadores=${server.getPlayerCount()} | ${r.join(' ')}`)
    } catch (e) { L(`MUNDO: ? (${e})`) }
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
  const ultimoTrace = {}
  const fichaFeita = {}

  ouvir('HIGHEST', $Incoming, e => {
    let p = e.getEntity()
    if (!ehJogador(p) || !noServidor(p)) return
    marcar(p)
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
    marcar(p)
    let vd = Number(p.getHealth())
    if (nan(vd) || vd <= 0) {
      if (d != null) d.letal = true
      let k = `letal:${nome(p)}`
      if (ultimoTrace[k] == null || T - ultimoTrace[k] > 1200) {
        ultimoTrace[k] = T
        L(`DANO LETAL em ${nome(p)} (vida ${n(vd)}): pilha de chamadas do dano (mostra mixins de mods no caminho do hurt/die):`)
        console.trace()
      }
    }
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
    if (nan(v)) s += ' | ANOMALIA: vida virou NaN'
    if (nan(p.getAbsorptionAmount())) s += ' | ANOMALIA: absorcao virou NaN'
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
  ORDEM.forEach(pr => {
    ouvir(pr, $Morte, e => {
      let p = e.getEntity()
      if (!ehJogador(p) || !noServidor(p)) return
      if (pr === 'HIGHEST') {
        mortesPendentes.push({ p: p, id: uid(p), t: T, passou: ['HIGHEST'], vida0: Number(p.getHealth()) })
        morreuNoTick[uid(p)] = T
        marcar(p)
        L(`MORTE tentativa: ${nome(p)} | ${fonte(e.getSource())} | ${estado(p)} | efeitos: ${efeitos(p)}`)
        let k = nome(p)
        if (fichaFeita['morte:' + k] == null || T - fichaFeita['morte:' + k] > 6000) {
          fichaFeita['morte:' + k] = T
          ficha(p, 'tentativa de morte')
        }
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
      if (ultima !== 'LOWEST' && (nan(v) || v <= 0)) s += ' | ANOMALIA: morte cancelada mas a vida ficou <= 0 (vira "morto-vivo": nao toma dano, inventario fecha, /kill nao funciona)'
      L(s)
    })
    mortesPendentes = resto
  }
  function fecharDanos() {
    let resto = []
    danosPendentes.forEach(d => {
      if (d.t >= T) { resto.push(d); return }
      if (d.letal && morreuNoTick[d.id] != d.t) {
        let v = Number(d.p.getHealth())
        W(`ANOMALIA ${nome(d.p)}: dano deixou a vida em ${n(v)} e o evento de morte NAO disparou (algum mod impediu o die() por mixin, ou foi salvo por totem/item) | ${fonte(d.src)} | ${estado(d.p)}`)
      }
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

  // ---------- totem, cura ----------
  ouvir('LOWEST', $Totem, e => {
    let p = e.getEntity()
    if (!ehJogador(p) || !noServidor(p)) return
    marcar(p)
    L(`TOTEM salvou ${nome(p)}: item=${pilha(e.getTotem())} mao=${e.getHandHolding()} | ${fonte(e.getSource())} | ${estado(p)}`)
  })
  ouvir('LOWEST', $Cura, e => {
    let p = e.getEntity()
    if (!ehJogador(p) || !noServidor(p)) return
    marcar(p)
    let chave = `cura:${nome(p)}`
    let v = Number(p.getHealth())
    // cura vinda de vida <= 0 é sempre registrada; o resto entra no resumo
    if ((nan(v) || v <= 0) || pode(chave, 8, 400)) L(`CURA ${nome(p)}: +${n(e.getAmount())} (vida ${n(v)})`)
    else somar(chave, 'cura', e.getAmount())
  })

  // ---------- Hardcore Revival (eventos do Balm) ----------
  if ($Balm != null) {
    let balm = function (classe, fn) {
      if (classe == null) return
      try {
        $Balm.getEvents().onEvent(classe, e => {
          if (!vivo()) return
          try { fn(e) } catch (x) { W(`erro no handler ${classe}: ${x}`) }
        })
      } catch (x) { W(`nao deu pra ouvir ${classe}: ${x}`) }
    }
    balm($HRSeraCaido, e => { let p = e.getPlayer(); marcar(p); L(`CAIDO (vai cair) ${nome(p)} | ${fonte(e.getSource())} | ${estado(p)}`) })
    balm($HRCaiu, e => { let p = e.getPlayer(); marcar(p); L(`CAIDO ${nome(p)} caiu | ${fonte(e.getSource())} | ${estado(p)}`) })
    balm($HRReviveu, e => { let p = e.getPlayer(); marcar(p); L(`CAIDO ${nome(p)} levantou (reviveu) | ${estado(p)}`) })
    balm($HRResgatado, e => { let p = e.getPlayer(); marcar(p); L(`CAIDO ${nome(p)} resgatado por ${nome(e.getRescuer())} | ${estado(p)}`) })
  }

  // ---------- comandos, modo, dimensão, clone ----------
  let posComando = null // depois de um comando, registra o estado de todos no tick seguinte
  ouvir('LOWEST', $Cmd, e => {
    let r = e.getParseResults()
    let quem = '?'
    try { quem = String(r.getContext().getSource().getTextName()) } catch (x) {}
    let txt = '?'
    try { txt = String(r.getReader().getString()) } catch (x) {}
    L(`COMANDO por ${quem}: /${txt}`)
    if (pode('comando', 20, 400)) posComando = { t: T, txt: txt }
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
    marcar(p)
    L(`CLONE ${nome(p)}: porMorte=${e.isWasDeath()} | velho: vida=${n(o.getHealth())} | novo: ${estado(p)}`)
  })

  PlayerEvents.loggedIn(e => {
    if (!vivo()) return
    let p = e.player
    marcar(p)
    L(`ENTROU ${nome(p)} | ${estado(p)} | efeitos: ${efeitos(p)}`)
    try { regras(p.getServer()) } catch (x) {}
    ficha(p, 'entrou no mundo')
  })
  PlayerEvents.loggedOut(e => {
    if (!vivo()) return
    let p = e.player
    L(`SAIU ${nome(p)} | ${estado(p)}`)
  })
  PlayerEvents.respawned(e => {
    if (!vivo()) return
    let p = e.player
    marcar(p)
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
  const vidaUlt = {}
  const nanAviso = {}   // uid -> tick do último aviso de NaN
  let relogioUlt = 0
  ServerEvents.tick(e => {
    if (!vivo()) return
    T++
    // servidor travado: muito tempo entre um tick e outro (pausa do jogo sem LAN também conta)
    let agora = Date.now()
    if (relogioUlt > 0 && agora - relogioUlt > 3000) W(`SERVIDOR ficou ${agora - relogioUlt} ms sem completar um tick (travou ou o jogo foi pausado)`)
    relogioUlt = agora
    try { fecharDanos() } catch (x) { W(`erro fecharDanos: ${x}`) }
    try { fecharMortes() } catch (x) { W(`erro fecharMortes: ${x}`) }
    let todos
    try { todos = e.server.getPlayerList().getPlayers() } catch (x) { return }
    // vida que mudou sem nenhum evento de dano/cura/morte: algum mod chamou setHealth direto
    for (let i = 0; i < todos.size(); i++) {
      let p = todos.get(i)
      try {
        let id = uid(p)
        let v = Number(p.getHealth())
        let antes = vidaUlt[id]
        vidaUlt[id] = v
        // vida ou absorção NaN: avisa no tick em que aparece e depois a cada 100 ticks
        let ab = Number(p.getAbsorptionAmount())
        if (nan(v) || nan(ab)) {
          if (nanAviso[id] == null || T - nanAviso[id] >= 100) {
            nanAviso[id] = T
            let oque = nan(v) ? (nan(ab) ? 'vida NaN e absorcao NaN' : 'vida NaN') : 'vida NaN no proximo golpe: absorcao NaN'
            W(`ANOMALIA ${nome(p)}: ${oque} | ${estado(p)}`)
          }
        } else delete nanAviso[id]
        if (antes == null) continue
        let mudou = nan(v) != nan(antes) || (!nan(v) && !nan(antes) && Math.abs(v - antes) > 0.01)
        if (mudou && (tocou[id] == null || tocou[id] < T - 1) && pode(`vidaDireta:${nome(p)}`, 15, 400)) {
          W(`VIDA mudou sem dano/cura/morte em ${nome(p)}: ${n(antes)} -> ${n(v)} (algum mod mexeu direto na vida) | ${estado(p)}`)
        }
      } catch (x) {}
    }
    if (posComando != null && posComando.t < T) {
      for (let i = 0; i < todos.size(); i++) {
        try { L(`POS-COMANDO (/${posComando.txt}) ${nome(todos.get(i))}: ${estado(todos.get(i))}`) } catch (x) {}
      }
      posComando = null
    }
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
        let vidaArred = nan(v) ? 'NaN' : (Math.round(v * 2) / 2).toFixed(1)
        let chave = `vida=${vidaArred}/${n(p.getMaxHealth())} morrendo=${p.isDeadOrDying()} vivo=${p.isAlive()} removido=${p.isRemoved()} modo=${modo(p)}${nocaute(p)}${esperaRespawn(p).replace(/\(desde.*\)/, '')} dim=${dim(p)} menu=${menu(p)}`
        if (ultimo[k] !== chave) {
          if (pode(`estado:${k}`, 30, 400)) L(`ESTADO ${k}: ${chave}`)
          ultimo[k] = chave
        }
        // anomalias (o aviso de vida/absorção NaN fica no laço de todo tick, acima)
        let mx = Number(p.getMaxHealth())
        if ((nan(mx) || mx <= 0) && T % 200 == 0) W(`ANOMALIA ${k}: vida maxima ${n(mx)}`)
        if ((nan(v) || v <= 0) && !p.isRemoved()) {
          if (mortoDesde[k] == null) mortoDesde[k] = T
          let ha = T - mortoDesde[k]
          if (ha >= 40 && (ha - 40) % 200 == 0) {
            W(`ANOMALIA ${k}: vida <= 0 ha ${ha} ticks e o jogo nao terminou a morte (morto-vivo) | ${estado(p)} | efeitos: ${efeitos(p)}`)
            if (ha == 40) ficha(p, 'morto-vivo')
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
