// Pré-geração adaptativa com o Chunky (04/12/2026).
// Gera o mapa aos poucos enquanto o grupo joga, sem atrapalhar:
//  - RÁPIDO  : todo mundo parado (ou ninguém online)  -> Chunky direto
//  - DEVAGAR : alguém andando dentro da área já gerada -> 20 s gerando a cada 60 s
//  - PAUSA   : alguém explorando fora da área gerada, alguém em combate (30 s),
//              servidor pesado (tick lento) ou disco com pouco espaço -> Chunky parado
// Mundo solo ou aberto em LAN (13/12/2026): o servidor roda dentro do jogo de alguém e gerar junto
// derruba o FPS (medido: -30 a -60%). Ali a geração só roda com todo mundo sem mexer (nem andar nem
// olhar em volta) há AUSENTE_MIN minutos; mexeu, manda pausar em até 5 s (o Chunky ainda termina o que
// já começou: uns 20 s na bancada). Servidor separado segue como acima.
// Áreas (cada dimensão tem uma fila):
//  - spawn  : círculo grande em volta do spawn do overworld (10 mil, cresce até 12 mil)
//  - inicial: nas outras dimensões, 1000 em volta de onde alguém chegou (cresce até 8 mil)
//  - parada : criada sozinha quando alguém fica ~10 min no mesmo lugar longe do que já
//             foi gerado (2 mil no overworld, 1000 nas outras)
//  - base   : marcada na mão com /pregen aqui [raio]
// Prioridade: a área onde o pessoal está agora > bases/paradas > spawn/inicial.
// Uma dimensão por vez (a que tem mais gente), uma área por vez dentro dela; o progresso
// de cada área fica salvo e continua de onde parou quando ela volta a ser a vez dela.
// Trava de disco: tudo pausa se o C: ficar com menos de 10 GB livres (volta com 11).
// Trava de memória (09/12/2026): gerando direto, a memória do jogo vai enchendo e a saída do mundo
// chegou a levar minutos. Pausa quando a memória que sobra ocupada depois de cada limpeza passa de 80%
// do limite do jogo e volta quando cai abaixo de 72% (medida do ThreadWatch 0.9.1+). A cada minuto sai
// uma linha [pregen] memoria no log. Trava de chunks: pausa também quando há chunks demais carregados
// (ver "chunks carregados" abaixo); essa não depende do ThreadWatch.
// Comandos: /pregen (lista as áreas), /pregen aviso (status na barra de ação, só pra quem
// digitou), /pregen aqui [raio], /pregen remover <nº>; op: /pregen on|off, /pregen raio <blocos>.
// No chat: aviso quando o script carrega (/reload), quando começa a funcionar, a cada 10%
// de uma área, quando uma área termina, cresce ou é criada, e se der erro.
// Não usar /chunky na mão enquanto isso estiver ligado: os dois brigam.
(function () {
  if (!Platform.isLoaded('chunky')) return

  // ---------- ajustes ----------
  var PASSO_TICKS = 100            // decide a cada 5 s
  var JANELA = 24                  // 24 amostras de 5 s = 2 min de histórico
  var PARADO_BLOCOS = 32           // andou menos que isso em 2 min = parado
  var AUSENTE_MIN = 3              // mundo solo/LAN: minutos sem ninguém mexer antes de gerar
  var COMBATE_TICKS = 600          // bateu ou apanhou nos últimos 30 s = combate
  var MARGEM_BORDA = 128           // "fora da área gerada" com essa folga
  var MSPT_ATIVO = 45              // ms por tick tolerado com alguém jogando
  var MSPT_PARADO = 100            // ms por tick tolerado com todo mundo parado
  var MSPT_ESPERA = 12             // passos (60 s) de pausa depois de tick lento
  var CICLO_DEVAGAR = 12           // passos por ciclo no modo devagar (60 s)
  var LIGADO_DEVAGAR = 4           // passos gerando por ciclo (20 s)
  var TROCA_PASSOS = 6             // a área preferida tem que continuar preferida 30 s pra trocar
  var POUSO_BLOCOS = 96            // "no mesmo lugar" = dentro desse raio
  var POUSO_PASSOS = 120           // 120 passos de 5 s = 10 min
  var MAX_PARADAS = 10             // áreas automáticas por dimensão
  var FORMA = 'circle'
  var PADRAO = 'concentric'
  var RAIO_OVERWORLD = 10000, PASSO_OVERWORLD = 2000, MAX_OVERWORLD = 12000
  var RAIO_OUTRAS = 1000, PASSO_OUTRAS = 1000, MAX_OUTRAS = 8000
  var RAIO_BASE_OVERWORLD = 2000, RAIO_BASE_OUTRAS = 1000
  var DISCO = 'C:', DISCO_MIN_GB = 10, DISCO_VOLTA_GB = 11, DISCO_PASSOS = 60 // mede a cada 5 min
  // dimensões que não valem a pena (bolso, órbita, salas, testes, mineração que reseta)
  var MEM_PAUSA = 0.80, MEM_VOLTA = 0.72 // fração do limite de memória do jogo (-Xmx)
  var CH_PAUSA = 3500, CH_VOLTA = 500 // chunks carregados acima do normal: pausa com +3500, volta com +500
  var CH_ESTAVEL = 6               // 6 passos (30 s) parada e com a contagem quieta = novo "normal"
  var MEM_LOG = 12                 // linha [pregen] memoria no log a cada 12 passos (1 min)
  var IGNORAR = /orbit|spatial|compact|pocket|reality_marble|neovitae:dungeon|test_level|allthemodium:mining/

  var CHAVE = 'pregen_adaptativo'
  var $Component = Java.loadClass('net.minecraft.network.chat.Component')
  var $Commands = Java.loadClass('net.minecraft.commands.Commands')
  var $IntArg = Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType')

  var est = null          // estado salvo no mundo (JSON em persistentData)
  var hist = {}           // jogador -> [{d, x, z}] (só em memória)
  var pouso = {}          // jogador -> {d, x, z, n, usado} (só em memória)
  var passo = 0
  var tick = 0
  var msptEspera = 0
  var modo = 'iniciando', motivo = ''
  var anunciado = false   // já avisou no chat que está funcionando
  var ultimoErro = ''     // pra não repetir o mesmo erro a cada 5 s
  var combateAte = 0      // passo até quando conta como combate
  var junto = false       // true = o servidor roda dentro do jogo de alguém (mundo solo ou LAN)
  var olhar = {}          // jogador -> {d, x, y, z, h, v} no passo anterior (só em memória)
  var mexeuNoPasso = 0    // último passo em que alguém andou ou olhou em volta
  var liberada = false    // mundo solo/LAN: ninguém mexe há tempo suficiente
  var discoLoja = null, discoGB = -1, discoFalhou = false, discoCheio = false
  var alvoAtual = null
  var chAgora = -1, chAnt = -1, chBase = -1, chCheio = false, chParado = 0, gerando = false
  var memPiso = -1, memMax = 0, memCheia = false, memFalhou = false, memRt = null

  function api() {
    try { return Java.loadClass('org.popcraft.chunky.ChunkyProvider').get() } catch (e) { return null }
  }
  function txt(s) { return $Component.literal(s) }
  // chama o primeiro jeito que existir; o KubeJS não enxerga todo método do Minecraft
  function tentar(fns, padrao) {
    for (var i = 0; i < fns.length; i++) { try { var v = fns[i](); if (v !== undefined && v !== null) return v } catch (e) { } }
    return padrao
  }
  function jogadoresDe(server) {
    var l = server.getPlayerList().getPlayers(), r = []
    for (var i = 0; i < l.size(); i++) r.push(l.get(i))
    return r
  }
  // mensagem no chat de todo mundo (é o grupo; não precisa filtrar)
  function chat(server, msg) {
    var js = jogadoresDe(server)
    for (var i = 0; i < js.length; i++) { try { js[i].tell(txt('§6[Pré-geração]§r ' + msg)) } catch (e) { } }
  }
  function nomeJogador(p, i) {
    return String(tentar([function () { return p.username }, function () { return p.getName().getString() }], 'p' + i))
  }
  // guarda onde o jogador está e pra onde olha; qualquer mudança desde o passo anterior conta como mexer
  function mexeu(p, id, d) {
    var a = { d: d, x: Number(p.getX()), y: Number(p.getY()), z: Number(p.getZ()),
      h: Number(tentar([function () { return p.getYRot() }, function () { return p.yRot }], 0)),
      v: Number(tentar([function () { return p.getXRot() }, function () { return p.xRot }], 0)) }
    var b = olhar[id]
    olhar[id] = a
    return !b || b.d != d || Math.abs(a.x - b.x) > 0.5 || Math.abs(a.y - b.y) > 0.5 || Math.abs(a.z - b.z) > 0.5 ||
      Math.abs(a.h - b.h) > 0.5 || Math.abs(a.v - b.v) > 0.5
  }
  // dimensão de um jogador como texto ("minecraft:overworld"), aguentando as duas formas do KubeJS
  function dimId(p) {
    var lv = typeof p.level === 'function' ? p.level() : p.level
    var d = lv.dimension
    if (typeof d === 'function') d = lv.dimension()
    if (d && typeof d.location === 'function') d = d.location()
    return String(d)
  }
  function curto(d) { return d.replace('minecraft:', '') }

  // ---------- estado ----------
  function novaArea(s, tipo, x, z, raio) {
    var a = { id: est.prox++, tipo: tipo, cx: Math.round(x), cz: Math.round(z), raio: raio,
      iniciado: false, feito: false, chunks: 0, pct: 0, tempo: 0, sumiu: 0 }
    s.areas.push(a)
    return a
  }
  function acharArea(id) {
    for (var d in est.dims) {
      var as = est.dims[d].areas
      for (var i = 0; i < as.length; i++) if (as[i].id == id) return { d: d, s: est.dims[d], a: as[i], i: i }
    }
    return null
  }
  function areaDe(s, id) {
    for (var i = 0; i < s.areas.length; i++) if (s.areas[i].id == id) return s.areas[i]
    return null
  }

  function carregar(server) {
    var pd = server.persistentData
    est = { ligado: true, prox: 1, dims: {} }
    if (pd.contains(CHAVE)) {
      try { est = JSON.parse(String(pd.getString(CHAVE))) } catch (e) { console.error('[pregen] estado ilegível, recomeçando: ' + e) }
    }
    if (!est.dims) est.dims = {}
    if (!est.prox) est.prox = 1
    for (var d in est.dims) {
      var s = est.dims[d]
      // formato antigo (uma área só por dimensão) -> vira a área spawn/inicial
      if (!s.areas) {
        var velho = s
        s = est.dims[d] = { areas: [], atual: null, arquivo: null }
        var a = novaArea(s, d == 'minecraft:overworld' ? 'spawn' : 'inicial', velho.cx, velho.cz, velho.raio)
        a.iniciado = !!velho.iniciado; a.feito = !!velho.feito; a.chunks = velho.chunks || 0; a.pct = velho.pct || 0
        if (velho.marco !== undefined) a.marco = velho.marco
        s.atual = a.id; s.arquivo = a.id
        console.info('[pregen] ' + d + ': estado antigo convertido pra área #' + a.id)
      }
      // depois de abrir o mundo nada está rodando; o Chunky salvou a tarefa pausada
      s.rodando = false; s.pausando = false; s.esperar = s.esperar || 0; s.trocaPara = null; s.trocaConta = 0
    }
  }
  function salvar(server) { server.persistentData.putString(CHAVE, JSON.stringify(est)) }

  function novaDim(server, d, x, z) {
    if (est.dims[d]) return est.dims[d]
    var ow = d == 'minecraft:overworld'
    if (ow) {
      var sp = tentar([function () { return server.overworld().getSharedSpawnPos() }, function () { return server.overworld().sharedSpawnPos }], null)
      if (sp) { x = sp.getX(); z = sp.getZ() } else { x = 0; z = 0 }
    }
    var s = est.dims[d] = { areas: [], atual: null, arquivo: null, rodando: false, pausando: false, esperar: 0, trocaPara: null, trocaConta: 0 }
    var a = novaArea(s, ow ? 'spawn' : 'inicial', x, z, ow ? RAIO_OVERWORLD : RAIO_OUTRAS)
    console.info('[pregen] nova dimensão ' + d + ': área #' + a.id + ' centro ' + a.cx + ',' + a.cz + ' raio ' + a.raio)
    return s
  }

  // raio (em blocos) já gerado: o padrão concêntrico anda em quadrados a partir do centro
  function raioGerado(a) {
    if (a.feito) return a.raio
    return Math.floor(Math.sqrt(a.chunks) / 2) * 16
  }
  function dist(a, x, z) { var dx = x - a.cx, dz = z - a.cz; return Math.sqrt(dx * dx + dz * dz) }
  function principal(a) { return a.tipo == 'spawn' || a.tipo == 'inicial' }
  function nomeArea(a) {
    return { 'spawn': 'spawn', 'inicial': 'inicial', 'base': 'base', 'auto': 'parada' }[a.tipo] + ' #' + a.id
  }
  function pendente(s) {
    for (var i = 0; i < s.areas.length; i++) if (!s.areas[i].feito) return true
    return false
  }
  // está em chão já gerado de alguma área?
  function dentroGerado(s, x, z) {
    for (var i = 0; i < s.areas.length; i++) {
      var a = s.areas[i]
      if (dist(a, x, z) <= raioGerado(a) + MARGEM_BORDA) return true
    }
    return false
  }

  // ---------- disco (OSHI vem com o Minecraft; o KubeJS bloqueia java.io/java.nio) ----------
  function medirDisco() {
    if (discoFalhou) return -1
    try {
      if (!discoLoja) {
        var lojas = new (Java.loadClass('oshi.SystemInfo'))().getOperatingSystem().getFileSystem().getFileStores(true)
        for (var i = 0; i < lojas.size(); i++) {
          if (String(lojas.get(i).getMount()).toUpperCase().indexOf(DISCO) == 0) { discoLoja = lojas.get(i); break }
        }
        if (!discoLoja) throw 'disco ' + DISCO + ' não encontrado'
      } else discoLoja.updateAttributes()
      return Number(discoLoja.getUsableSpace()) / 1073741824
    } catch (e) {
      discoFalhou = true
      console.warn('[pregen] não deu pra medir o espaço livre (trava de disco desligada): ' + e)
      return -1
    }
  }
  // ---------- chunks carregados ----------
  // Gerando direto, o Chunky carrega chunks mais rápido do que o jogo descarrega (medido em 09/12/2026:
  // de ~1.850 para ~10.000 em 2 min, e a memória vai junto). O "normal" é a contagem com a geração parada
  // há 30 s; passou do normal + CH_PAUSA, pausa até voltar a normal + CH_VOLTA.
  function chunksCarregados(server) {
    return Number(tentar([
      function () { var t = 0, it = server.getAllLevels().iterator(); while (it.hasNext()) t += it.next().getChunkSource().getLoadedChunksCount(); return t },
      function () { return server.overworld().getChunkSource().getLoadedChunksCount() }
    ], -1))
  }
  function checarChunks(server) {
    chAgora = chunksCarregados(server)
    if (chAgora < 0) return
    if (gerando) chParado = 0
    else if (++chParado >= CH_ESTAVEL && Math.abs(chAgora - chAnt) < 100) chBase = chAgora
    if (chBase < 0) chBase = chAgora
    chAnt = chAgora
    if (!chCheio && chAgora > chBase + CH_PAUSA) {
      chCheio = true
      console.info('[pregen] chunks: ' + chAgora + ' carregados (normal ' + chBase + '), pausando ate descarregar')
    } else if (chCheio && chAgora < chBase + CH_VOLTA) {
      chCheio = false
      console.info('[pregen] chunks: ' + chAgora + ' carregados (normal ' + chBase + '), continuando')
    }
  }

  // ---------- memória ----------
  // O KubeJS bloqueia java.lang.Runtime; quem mede é o ThreadWatch (dev.threadwatch.Memoria): memória
  // usada logo depois de cada limpeza, que é o que o jogo não consegue soltar. Sem ThreadWatch 0.9.1+
  // (ou com sessao=false nele) a trava fica desligada e o resto do script segue igual.
  function checarMemoria(server) {
    if (memFalhou) return
    try {
      if (!memRt) memRt = Java.loadClass('dev.threadwatch.Memoria')
      memMax = Number(memRt.limiteMB())
      memPiso = Number(memRt.aposLimpezaMB())
      if (!(memPiso > 0) || !(memMax > 0)) return
      if (!memCheia && memPiso > memMax * MEM_PAUSA) {
        memCheia = true
        console.info('[pregen] memoria: ' + Math.round(memPiso) + ' de ' + Math.round(memMax) + ' MB depois da limpeza, pausando ate baixar de ' + Math.round(memMax * MEM_VOLTA))
      } else if (memCheia && memPiso < memMax * MEM_VOLTA) {
        memCheia = false
        console.info('[pregen] memoria: ' + Math.round(memPiso) + ' de ' + Math.round(memMax) + ' MB depois da limpeza, continuando')
      }
      if (passo % MEM_LOG == 0) {
        console.info('[pregen] memoria: ' + Math.round(memPiso) + ' de ' + Math.round(memMax) + ' MB depois da limpeza; chunks carregados ' + chAgora + ' (normal ' + chBase + '); ' + (memCheia ? 'pausada pela memoria' : chCheio ? 'pausada pelos chunks' : 'modo ' + modo))
      }
    } catch (e) {
      memFalhou = true
      console.warn('[pregen] não deu pra medir a memória do jogo (trava de memória desligada): ' + e)
    }
  }
  function checarDisco(server) {
    discoGB = medirDisco()
    if (discoGB < 0) return
    if (!discoCheio && discoGB < DISCO_MIN_GB) {
      discoCheio = true
      console.warn('[pregen] disco com ' + discoGB.toFixed(1) + ' GB livres, pausando')
      chat(server, '§cpausada§r: o ' + DISCO + ' só tem §f' + discoGB.toFixed(1) + ' GB§r livres (mínimo ' + DISCO_MIN_GB + '). Libera espaço que ela volta sozinha.')
    } else if (discoCheio && discoGB >= DISCO_VOLTA_GB) {
      discoCheio = false
      chat(server, 'espaço no ' + DISCO + ' voltou (§f' + discoGB.toFixed(1) + ' GB§r livres), continuando.')
    }
  }

  // ---------- Chunky ----------
  // monta a tarefa igual o Chunky faz no startTask, mas podendo começar de uma contagem salva
  function criarTarefa(ch, d, a, contagem, tempo) {
    var w = Java.loadClass('org.popcraft.chunky.util.Input').tryWorld(ch, d).orElse(null)
    if (!w) throw 'mundo ' + d + ' não encontrado'
    var sel = Java.loadClass('org.popcraft.chunky.Selection').builder(ch, w).shape(FORMA).center(a.cx, a.cz)
      .radiusX(a.raio).radiusZ(a.raio).pattern(Java.loadClass('org.popcraft.chunky.util.Parameter').of(PADRAO)).build()
    var $Tarefa = Java.loadClass('org.popcraft.chunky.GenerationTask')
    var t = contagem > 0 ? new $Tarefa(ch, sel, contagem, tempo, false) : new $Tarefa(ch, sel)
    ch.getGenerationTasks().put(d, t)
    ch.getScheduler().runTask(t)
  }

  function retomar(ch, d, s, a) {
    var ok = false
    try {
      criarTarefa(ch, d, a, a.iniciado ? a.chunks : 0, a.iniciado ? a.tempo : 0)
      ok = true
    } catch (e) {
      console.warn('[pregen] não deu pra montar a tarefa da área #' + a.id + ' (' + e + '), usando o jeito simples')
      var api0 = ch.getApi()
      if (a.iniciado && s.arquivo == a.id && api0.continueTask(d)) ok = true
      else if (api0.startTask(d, FORMA, a.cx, a.cz, a.raio, a.raio, PADRAO)) { ok = true; a.chunks = 0; a.pct = 0 } // o que já existe é pulado rápido
    }
    if (ok) { a.iniciado = true; s.rodando = true; s.pausando = false; s.arquivo = a.id; s.atual = a.id }
    return ok
  }

  // para a tarefa de agora pra trocar de área / mudar o raio; a próxima começa depois de 2 passos
  // (a tarefa velha só sai do mapa do Chunky na thread dela; começar antes faria ela apagar a nova)
  function soltar(ch, d, s) {
    if (ch.getApi().isRunning(d)) ch.getApi().cancelTask(d)
    s.rodando = false; s.pausando = false; s.esperar = 2; s.arquivo = null
  }

  function ligar(ch, d, s, a) {
    var api0 = ch.getApi()
    if (s.esperar > 0) { s.esperar--; return }
    if (api0.isRunning(d)) {
      if (s.atual == a.id) { if (!s.pausando) s.rodando = true; return } // se está pausando, espera sair
      soltar(ch, d, s)
      s.atual = a.id
      return
    }
    s.atual = a.id
    retomar(ch, d, s, a)
  }

  function desligar(ch, d, s) {
    var api0 = ch.getApi()
    if (api0.isRunning(d) && !s.pausando) { api0.pauseTask(d); s.pausando = true }
    s.rodando = false
  }

  // spawn/inicial cresce quando alguém vai longe e o que já tem está quase pronto
  function crescer(server, ch, d, s, a, distancia) {
    if (!principal(a)) return
    var ow = d == 'minecraft:overworld'
    var max = ow ? MAX_OVERWORLD : MAX_OUTRAS
    if (a.raio >= max || distancia < a.raio * 0.8 || raioGerado(a) < a.raio * 0.8) return
    a.raio = Math.min(max, a.raio + (ow ? PASSO_OVERWORLD : PASSO_OUTRAS))
    console.info('[pregen] ' + d + ' área #' + a.id + ': o pessoal foi longe, raio agora ' + a.raio)
    chat(server, curto(d) + ': o pessoal foi longe, ' + nomeArea(a) + ' aumentou pra §f' + a.raio + '§r.')
    // com raio maior a ordem do Chunky muda nos cantos: recomeça do zero (o que existe é pulado rápido)
    if (s.atual == a.id) soltar(ch, d, s)
    a.feito = false; a.iniciado = false; a.chunks = 0; a.pct = 0; a.sumiu = 0; a.marco = undefined
  }

  // área marcada ou automática; se já tem uma base/parada com centro perto, só ajusta ela
  function marcarArea(server, ch, d, tipo, x, z, raio) {
    var s = novaDim(server, d, x, z)
    for (var i = 0; i < s.areas.length; i++) {
      var b = s.areas[i]
      if (!principal(b) && dist(b, x, z) < 500) {
        if (tipo == 'auto') return { a: b, nova: false } // automática nunca mexe numa que já existe
        b.tipo = 'base'
        if (b.raio != raio) {
          if (s.atual == b.id) soltar(ch, d, s)
          b.raio = raio; b.feito = false; b.iniciado = false; b.chunks = 0; b.pct = 0; b.sumiu = 0; b.marco = undefined
        }
        return { a: b, nova: false }
      }
    }
    return { a: novaArea(s, tipo, x, z, raio), nova: true }
  }

  // qual área gerar nessa dimensão: onde tem gente > bases/paradas > spawn/inicial
  function escolherArea(s, pos) {
    var melhor = null, mn = 0
    for (var i = 0; i < s.areas.length; i++) {
      var a = s.areas[i]
      if (a.feito) continue
      var n = 0
      for (var j = 0; j < pos.length; j++) if (dist(a, pos[j].x, pos[j].z) <= a.raio) n++
      if (n == 0) continue
      if (!melhor || n > mn || (n == mn && principal(melhor) && !principal(a))) { melhor = a; mn = n }
    }
    if (melhor) return melhor
    for (var k = 0; k < s.areas.length; k++) if (!s.areas[k].feito && !principal(s.areas[k])) return s.areas[k]
    for (var m = 0; m < s.areas.length; m++) if (!s.areas[m].feito) return s.areas[m]
    return null
  }

  // ---------- textos ----------
  function nomeModo() {
    return { 'rapido': 'rápido', 'devagar': 'devagar', 'pausa': 'pausado', 'off': 'desligado', 'pronto': 'tudo gerado', 'iniciando': 'iniciando', 'erro': 'com erro (ver chat/log)' }[modo] || modo
  }
  function areaAtual(d) {
    var s = d && est.dims[d]
    return s ? areaDe(s, s.atual) : null
  }
  function linhaStatus(d) {
    var a = areaAtual(d)
    if (!a) return nomeModo()
    return curto(d) + ' ' + nomeArea(a) + ' ' + a.pct.toFixed(1) + '% · raio ' + raioGerado(a) + '/' + a.raio + ' · ' +
      nomeModo() + (motivo ? ' (' + motivo + ')' : '')
  }
  // versão curta e discreta pra barra de ação: "Pregen 0.1% · 256/10k · pausado (tick lento)"
  function milhar(n) { return n >= 1000 ? (Math.round(n / 100) / 10) + 'k' : String(n) }
  function linhaBarra(d) {
    var cor = { 'rapido': '§a', 'devagar': '§e', 'pausa': '§6', 'erro': '§c' }[modo] || '§7'
    var m = cor + nomeModo() + (motivo ? ' §8(' + motivo + ')' : '')
    var a = areaAtual(d)
    if (!a) return '§8Pregen · ' + m
    var nome = (d == 'minecraft:overworld' ? '' : d.replace(/^[^:]*:/, '') + ' ') + (a.tipo == 'spawn' ? '' : nomeArea(a) + ' ')
    return '§8Pregen §7' + nome + a.pct.toFixed(1) + '% §8· ' + milhar(raioGerado(a)) + '/' + milhar(a.raio) + ' §8· ' + m
  }

  ServerEvents.loaded(function (e) { carregar(e.server) })

  // no /reload: avisa já, porque o resto do reload (receitas) ainda leva ~1 min sem mostrar nada
  try {
    var srvAgora = Java.loadClass('net.neoforged.neoforge.server.ServerLifecycleHooks').getCurrentServer()
    // (o KubeJS 7 não deixa script de servidor gravar em `global`: isso derrubava o script inteiro)
    if (srvAgora) chat(srvAgora, 'script recarregado. O /reload ainda leva ~1 min (receitas); quando acabar aparece aqui se está funcionando.')
  } catch (e) { }

  function passoTick(server) {
    if (!est) carregar(server)
    var ch = api()
    if (!ch) return
    passo++
    if (passo == 1) {
      junto = !!tentar([function () { return !server.isDedicatedServer() }, function () { return Platform.isClientEnvironment() }], false)
      console.info('[pregen] ' + (junto ? 'mundo solo/LAN: gera só com todo mundo sem mexer há ' + AUSENTE_MIN + ' min' : 'servidor separado'))
    }
    if (passo == 1 || passo % DISCO_PASSOS == 0) checarDisco(server)
    checarChunks(server)
    checarMemoria(server)

    // 1. jogadores: posição, histórico, combate, pouso
    var jogadores = jogadoresDe(server)
    var vivos = {}
    var pos = {}            // dimensão -> [{x, z}]
    var explorando = false, andando = false
    for (var i = 0; i < jogadores.length; i++) {
      var p = jogadores[i]
      var id = nomeJogador(p, i)
      var d = dimId(p)
      var x = p.getX(), z = p.getZ()
      vivos[id] = true
      if (mexeu(p, id, d)) mexeuNoPasso = passo
      var h = hist[id] || []
      if (h.length && h[h.length - 1].d != d) h = []  // trocou de dimensão
      h.push({ d: d, x: x, z: z })
      if (h.length > JANELA) h.shift()
      hist[id] = h
      var dx = x - h[0].x, dz = z - h[0].z
      var mexendo = dx * dx + dz * dz > PARADO_BLOCOS * PARADO_BLOCOS

      // quem bateu nele / em quem ele bateu fica guardado por ~5 s no Minecraft; o script segura 30 s
      var brigou = tentar([function () { return p.getLastHurtByMob() }], null) || tentar([function () { return p.getLastHurtMob() }], null)
      if (brigou) combateAte = passo + COMBATE_TICKS / PASSO_TICKS

      if (IGNORAR.test(d)) { if (mexendo) andando = true; continue }
      var s = novaDim(server, d, x, z)
      if (!pos[d]) pos[d] = []
      pos[d].push({ x: x, z: z })
      if (mexendo && !dentroGerado(s, x, z)) explorando = true
      else if (mexendo) andando = true
      for (var ai = 0; ai < s.areas.length; ai++) crescer(server, ch, d, s, s.areas[ai], dist(s.areas[ai], x, z))

      // ficou ~10 min no mesmo lugar longe do que já foi gerado -> área automática
      var po = pouso[id]
      if (!po || po.d != d || Math.abs(x - po.x) > POUSO_BLOCOS || Math.abs(z - po.z) > POUSO_BLOCOS) po = pouso[id] = { d: d, x: x, z: z, n: 0, usado: false }
      else po.n++
      if (po.n >= POUSO_PASSOS && !po.usado) {
        po.usado = true
        var coberto = dentroGerado(s, po.x, po.z)
        for (var bi = 0; bi < s.areas.length && !coberto; bi++) if (!principal(s.areas[bi]) && dist(s.areas[bi], po.x, po.z) <= s.areas[bi].raio) coberto = true
        var nParadas = 0
        for (var ci = 0; ci < s.areas.length; ci++) if (s.areas[ci].tipo == 'auto') nParadas++
        if (!coberto && nParadas < MAX_PARADAS) {
          var r = d == 'minecraft:overworld' ? RAIO_BASE_OVERWORLD : RAIO_BASE_OUTRAS
          var m = marcarArea(server, ch, d, 'auto', po.x, po.z, r)
          if (m.nova) {
            console.info('[pregen] ' + d + ': área automática #' + m.a.id + ' em ' + m.a.cx + ',' + m.a.cz)
            chat(server, id + ' ficou um tempo por aqui: marquei a §f' + nomeArea(m.a) + '§r (' + r + ' blocos em volta de ' + m.a.cx + ', ' + m.a.cz + ') e ela vai na frente. §7/pregen remover ' + m.a.id + '§r se não quiser.')
          }
        }
      }
    }
    for (var k in hist) if (!vivos[k]) delete hist[k]
    for (var k2 in pouso) if (!vivos[k2]) delete pouso[k2]
    for (var k3 in olhar) if (!vivos[k3]) delete olhar[k3]
    var jogando = junto && jogadores.length > 0 && passo - mexeuNoPasso < AUSENTE_MIN * 1200 / PASSO_TICKS
    if (junto && !jogando != liberada) {
      liberada = !jogando
      console.info('[pregen] ' + (liberada ? 'ninguém mexe há ' + AUSENTE_MIN + ' min, liberada' : 'voltaram a mexer, pausando'))
    }
    var combate = passo < combateAte

    // 2. o que está rodando agora (progresso; descobre se terminou sozinho)
    var tarefas = ch.getGenerationTasks()
    for (var dd in est.dims) {
      var sd = est.dims[dd]
      var ad = areaDe(sd, sd.atual)
      var tk = tarefas.get(dd)
      if (tk) {
        if (ad && sd.arquivo == ad.id) {
          var pr = tk.getProgress()
          var antes = ad.chunks
          ad.chunks = Number(pr.getChunkCount())
          ad.pct = Number(pr.getPercentComplete())
          ad.tempo = Number(tentar([function () { return tk.getTotalTime() }], ad.tempo || 0))
          if (ad.chunks > antes) ad.sumiu = 0
        }
      } else if (sd.rodando && !sd.pausando) {
        sd.rodando = false
        if (ad) {
          // sumiu sem a gente parar: terminou (ou terminou tão rápido que nem deu pra ver)
          ad.sumiu = (ad.sumiu || 0) + 1
          if (ad.pct >= 99 || ad.sumiu >= 3) {
            ad.feito = true; ad.pct = 100
            console.info('[pregen] ' + dd + ' ' + nomeArea(ad) + ' completa (raio ' + ad.raio + ')')
            chat(server, curto(dd) + ' ' + nomeArea(ad) + ' §acompleta§r (raio ' + ad.raio + ').')
          }
        }
      } else if (sd.pausando) {
        sd.pausando = false  // a pausa terminou de fato
      }
    }

    // 3. qual dimensão gerar: a que tem mais gente; senão overworld; senão qualquer pendente
    var alvo = null, melhor = -1
    for (var dc in est.dims) {
      if (!pendente(est.dims[dc])) continue
      var n = pos[dc] ? pos[dc].length : 0
      if (n > melhor || (n == melhor && dc == 'minecraft:overworld')) { melhor = n; alvo = dc }
    }
    if (!alvo && !est.dims['minecraft:overworld']) { novaDim(server, 'minecraft:overworld', 0, 0); alvo = 'minecraft:overworld' }

    // e qual área dentro dela (troca só se a preferência durar 30 s, pra não ficar pulando)
    var areaAlvo = null
    if (alvo) {
      var sa = est.dims[alvo]
      var quer = escolherArea(sa, pos[alvo] || [])
      var agoraA = areaDe(sa, sa.atual)
      if (!quer || !agoraA || agoraA.feito || quer.id == agoraA.id || !sa.rodando) { areaAlvo = quer; sa.trocaPara = null; sa.trocaConta = 0 }
      else {
        if (sa.trocaPara == quer.id) sa.trocaConta++; else { sa.trocaPara = quer.id; sa.trocaConta = 1 }
        areaAlvo = sa.trocaConta >= TROCA_PASSOS ? quer : agoraA
      }
    }

    // 4. modo
    var mspt = Number(tentar([
      function () { return server.getAverageTickTimeNanos() / 1e6 },
      function () { return server.averageTickTimeNanos / 1e6 },
      function () { return server.getAverageTickTime() }
    ], 0))
    var todosParados = !explorando && !andando
    if (mspt > (todosParados ? MSPT_PARADO : MSPT_ATIVO)) msptEspera = MSPT_ESPERA
    else if (msptEspera > 0) msptEspera--

    var querRodar
    motivo = ''
    if (!est.ligado) { modo = 'off'; querRodar = false }
    else if (!areaAlvo) { modo = 'pronto'; querRodar = false }
    else if (discoCheio) { modo = 'pausa'; motivo = 'disco ' + discoGB.toFixed(0) + ' GB'; querRodar = false }
    else if (jogando) { modo = 'pausa'; motivo = 'jogando'; querRodar = false }
    else if (memCheia) { modo = 'pausa'; motivo = 'memória ' + (memPiso / 1024).toFixed(1) + ' GB'; querRodar = false }
    else if (chCheio) { modo = 'pausa'; motivo = chAgora + ' chunks carregados'; querRodar = false }
    else if (combate) { modo = 'pausa'; motivo = 'combate'; querRodar = false }
    else if (explorando) { modo = 'pausa'; motivo = 'explorando'; querRodar = false }
    else if (msptEspera > 0) { modo = 'pausa'; motivo = mspt > MSPT_ATIVO ? 'tick ' + Math.round(mspt) + ' ms' : 'tick lento há pouco'; querRodar = false }
    else if (andando) { modo = 'devagar'; querRodar = (passo % CICLO_DEVAGAR) < LIGADO_DEVAGAR }
    else { modo = 'rapido'; querRodar = true }

    // 5. aplica: só uma dimensão por vez, uma área por vez
    for (var dp in est.dims) {
      if (dp != alvo || !querRodar) desligar(ch, dp, est.dims[dp])
    }
    if (alvo && querRodar && areaAlvo) ligar(ch, alvo, est.dims[alvo], areaAlvo)
    gerando = !!(alvo && querRodar && areaAlvo)
    alvoAtual = alvo
    salvar(server)

    // 6. barra de ação pra quem pediu (/pregen aviso); desligada não mostra nada (a linha some sozinha em ~3 s)
    for (var j = 0; j < jogadores.length && est.ligado; j++) {
      var pj = jogadores[j]
      if (pj.getTags().contains('pregen_aviso')) pj.setStatusMessage(txt(linhaBarra(alvo)))
    }

    // 7. avisos no chat
    if (!anunciado) {
      anunciado = true
      chat(server, '§afuncionando§r: ' + linhaStatus(alvo) + '. §7/pregen§r lista as áreas, §7/pregen aviso§r mostra na barra.')
      if (junto) chat(server, 'no mundo solo/LAN ela só gera com todo mundo parado (sem andar nem olhar em volta) há ' + AUSENTE_MIN + ' min, pra não derrubar o FPS.')
    }
    var am = areaAtual(alvo)
    if (am && !am.feito) {
      var marco = Math.floor(am.pct / 10) * 10
      if (am.marco === undefined || am.marco === null) am.marco = marco
      else if (marco > am.marco) { am.marco = marco; chat(server, curto(alvo) + ' ' + nomeArea(am) + ' chegou a §f' + marco + '%§r (raio ' + raioGerado(am) + '/' + am.raio + ').') }
    }
    ultimoErro = ''
  }

  ServerEvents.tick(function (e) {
    if (++tick % PASSO_TICKS != 0) return
    try { passoTick(e.server) } catch (err) {
      var m = String(err).split('\n')[0]
      modo = 'erro'; motivo = ''
      if (m != ultimoErro) {
        ultimoErro = m
        console.error('[pregen] erro, tentando de novo em 5 s: ' + m)
        try { chat(e.server, '§cdeu erro e está parada§r: ' + m.substring(0, 160) + ' §7(tenta de novo a cada 5 s)') } catch (e2) { }
      }
    }
  })

  ServerEvents.commandRegistry(function (event) {
    function status(ctx) {
      var src = ctx.getSource()
      if (!est) { src.sendSystemMessage(txt('Pré-geração: ainda iniciando.')); return 1 }
      src.sendSystemMessage(txt('§6Pré-geração ' + (est.ligado ? '§aligada' : '§cdesligada') + '§6 · agora: §f' + nomeModo() + (motivo ? ' (' + motivo + ')' : '') +
        (discoGB >= 0 ? '§7 · ' + DISCO + ' ' + discoGB.toFixed(0) + ' GB livres' : '')))
      for (var d in est.dims) {
        var s = est.dims[d]
        src.sendSystemMessage(txt('§6' + d))
        for (var i = 0; i < s.areas.length; i++) {
          var a = s.areas[i]
          var vez = d == alvoAtual && s.atual == a.id
          src.sendSystemMessage(txt((vez ? '§e ▶ ' : '§7   ') + nomeArea(a) + '§7: ' +
            (a.feito ? '§acompleta' : a.pct.toFixed(1) + '%') + '§7 · raio ' + raioGerado(a) + '/' + a.raio +
            ' · centro ' + a.cx + ', ' + a.cz))
        }
      }
      if (junto) src.sendSystemMessage(txt('§7Mundo solo/LAN: só gera com todo mundo parado há ' + AUSENTE_MIN + ' min.'))
      src.sendSystemMessage(txt('§7/pregen aqui [raio] marca uma base · /pregen remover <nº> tira uma área'))
      return 1
    }
    function ligado(v) {
      return function (ctx) {
        if (!est) return 0
        est.ligado = v
        ctx.getSource().sendSystemMessage(txt('§6Pré-geração ' + (v ? '§aligada' : '§cdesligada') + '§6.' + (v ? '' : ' (pausa em até 5 s)')))
        return 1
      }
    }
    function aqui(raioFixo) {
      return function (ctx) {
        var src = ctx.getSource()
        var p = src.getPlayer()
        var ch = api()
        if (!est || !ch || !p) return 0
        var d = dimId(p)
        if (IGNORAR.test(d)) { src.sendSystemMessage(txt('§cEssa dimensão fica de fora da pré-geração.')); return 0 }
        var r = raioFixo || $IntArg.getInteger(ctx, 'raio')
        var m = marcarArea(src.getServer(), ch, d, 'base', p.getX(), p.getZ(), r)
        salvar(src.getServer())
        src.sendSystemMessage(txt('§6' + (m.nova ? 'Marquei a ' : 'Atualizei a ') + '§f' + nomeArea(m.a) + '§6: ' + r + ' blocos em volta de ' + m.a.cx + ', ' + m.a.cz +
          '. Ela vai na frente do spawn' + (m.nova ? '' : '; o que já foi gerado é pulado rápido') + '.'))
        return 1
      }
    }
    event.register(
      $Commands.literal('pregen')
        .executes(status)
        .then($Commands.literal('aviso').executes(function (ctx) {
          var p = ctx.getSource().getPlayer()
          if (!p) return 0
          var tem = p.getTags().contains('pregen_aviso')
          if (tem) p.removeTag('pregen_aviso'); else p.addTag('pregen_aviso')
          ctx.getSource().sendSystemMessage(txt('§6Status da pré-geração na barra de ação: ' + (tem ? '§cdesligado' : '§aligado')))
          return 1
        }))
        .then($Commands.literal('aqui')
          .executes(function (ctx) {
            var p = ctx.getSource().getPlayer()
            return aqui(p && dimId(p) == 'minecraft:overworld' ? RAIO_BASE_OVERWORLD : RAIO_BASE_OUTRAS)(ctx)
          })
          .then($Commands.argument('raio', $IntArg.integer(200, 8000)).executes(aqui(0))))
        .then($Commands.literal('remover')
          .then($Commands.argument('area', $IntArg.integer(1)).executes(function (ctx) {
            var src = ctx.getSource()
            var ch = api()
            if (!est || !ch) return 0
            var n = $IntArg.getInteger(ctx, 'area')
            var f = acharArea(n)
            if (!f) { src.sendSystemMessage(txt('§cNão tem área #' + n + '. §7/pregen§c lista as áreas.')); return 0 }
            if (f.s.atual == f.a.id) { soltar(ch, f.d, f.s); f.s.atual = null }
            f.s.areas.splice(f.i, 1)
            salvar(src.getServer())
            src.sendSystemMessage(txt('§6Tirei a ' + nomeArea(f.a) + ' (' + f.d + '). O que ela já gerou continua no mundo.'))
            return 1
          })))
        .then($Commands.literal('on').requires(function (s) { return s.hasPermission(2) }).executes(ligado(true)))
        .then($Commands.literal('off').requires(function (s) { return s.hasPermission(2) }).executes(ligado(false)))
        .then($Commands.literal('raio').requires(function (s) { return s.hasPermission(2) })
          .then($Commands.argument('blocos', $IntArg.integer(500, 30000)).executes(function (ctx) {
            // muda o raio da área principal (spawn/inicial) da dimensão de quem digitou
            var src = ctx.getSource()
            var p = src.getPlayer()
            var ch = api()
            if (!est || !ch) return 0
            var d = p ? dimId(p) : 'minecraft:overworld'
            var s = novaDim(src.getServer(), d, p ? p.getX() : 0, p ? p.getZ() : 0)
            var a = null
            for (var i = 0; i < s.areas.length; i++) if (principal(s.areas[i])) { a = s.areas[i]; break }
            if (!a) { src.sendSystemMessage(txt('§cEssa dimensão não tem área principal (foi removida).')); return 0 }
            var r = $IntArg.getInteger(ctx, 'blocos')
            if (s.atual == a.id) soltar(ch, d, s)
            a.raio = r; a.feito = false; a.iniciado = false; a.chunks = 0; a.pct = 0; a.sumiu = 0; a.marco = undefined
            salvar(src.getServer())
            src.sendSystemMessage(txt('§6Raio da ' + nomeArea(a) + ' (' + d + ') agora é §f' + r + '§6 blocos. O que já foi gerado é pulado rápido.' +
              (r > 12000 ? ' §cAtenção: passa de 12 mil, ocupa bem mais disco.' : '')))
            return 1
          })))
    )
  })
})()
