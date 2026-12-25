// Medidor de uso, para decidir o próximo pack. Entra em kubejs/server_scripts/ de quem hospeda.
// Anota, por jogador: telas abertas (vezes e tempo), tempo com item de mod na mão, montado em algo,
// em cada bioma e dimensão, e a opinião dada com /opiniao. Depois de 5 minutos sem a pessoa fazer nada,
// o tempo passa a contar só como "parado". Não dá item nem muda regra: a única coisa que aparece no jogo
// é o comando /opiniao e um lembrete dele no máximo uma vez por semana.
// Lido depois pelo pack/metricas_mods.py.
//
// Fica em server.persistentData.medidor_uso (vai para <mundo>/kubejs_persistent_data.nbt), em chaves planas:
//   <uuid>|nome            nome do jogador
//   <uuid>|tv|<menu>       vezes que abriu a tela
//   <uuid>|tt|<menu>       ticks com a tela aberta (20 por segundo)
//   <uuid>|mao|<mod>       ticks segurando item do mod
//   <uuid>|veic|<entidade> ticks montado
//   <uuid>|bioma|<bioma>   ticks no bioma
//   <uuid>|dim|<dimensão>  ticks na dimensão
//   <uuid>|parado          ticks parado (não entra nos outros)
//   <uuid>|op|<mod>        "<quando em ms>|adorei" (ou tanto_faz, chato)
//   <uuid>|lembrete        quando lembrou do /opiniao pela última vez
// Só enxerga tela que abre um "menu" no servidor. JEI, mapa, livro de guia, tela de quests e o
// inventário comum do jogador são só do cliente e não aparecem.
;(function () {
  const PASSO = 10 // olha a cada meio segundo
  const PARADO = 6000 // 5 minutos
  const SEMANA = 7 * 24 * 3600 * 1000
  const NOTAS = { adorei: 'adorei', tanto_faz: 'tanto faz', chato: 'chato' }
  const Registros = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
  const abertas = {} // uuid -> menu que já foi contado
  const quietos = {} // uuid -> { sinal, ticks }
  const quebrados = {} // parte que deu erro: desliga só ela, com uma linha no log

  function tentar(parte, fazer) {
    if (quebrados[parte]) return
    try {
      fazer()
    } catch (erro) {
      quebrados[parte] = true
      console.error(`medidor_uso: parte "${parte}" desligada: ${erro}`)
    }
  }

  function dados(server) {
    let raiz = server.persistentData
    if (!raiz.contains('medidor_uso')) raiz.put('medidor_uso', {})
    return raiz.getCompound('medidor_uso')
  }

  function soma(md, chave, quanto) {
    md.putLong(chave, md.getLong(chave) + quanto)
  }

  function nomeDoMenu(menu) {
    try {
      return String(Registros.MENU.getKey(menu.getType()))
    } catch (semTipo) {
      // menu sem tipo registrado (ex.: inventário de cavalo): guarda o nome da classe
      return 'sem_tipo:' + String(menu).split('@')[0].split('.').pop().toLowerCase()
    }
  }

  // conta a abertura uma vez e, se vier do relógio, soma o tempo
  function olharTela(md, player, ticks) {
    let uuid = String(player.stringUuid)
    let menu = player.containerMenu
    if (menu == null || menu.containerId === 0) { // 0 = o inventário do próprio jogador
      delete abertas[uuid]
      return
    }
    let nome = nomeDoMenu(menu)
    let marca = `${menu.containerId}|${nome}`
    if (abertas[uuid] !== marca) {
      abertas[uuid] = marca
      soma(md, `${uuid}|tv|${nome}`, 1)
    }
    if (ticks > 0) soma(md, `${uuid}|tt|${nome}`, ticks)
  }

  // parado = mesmo lugar, mesmo olhar, mesma mão, mesma tela e nada preso no cursor mudando
  function estaParado(player) {
    let uuid = String(player.stringUuid)
    let menu = player.containerMenu
    let cursor = menu == null ? '' : `${menu.containerId}|${menu.getCarried().id}|${menu.getCarried().count}`
    let sinal = [player.getX().toFixed(1), player.getY().toFixed(1), player.getZ().toFixed(1),
      player.getYaw().toFixed(0), player.getPitch().toFixed(0), String(player.mainHandItem.id), cursor].join('|')
    let q = quietos[uuid]
    if (!q || q.sinal !== sinal) {
      quietos[uuid] = { sinal: sinal, ticks: 0 }
      return false
    }
    q.ticks += PASSO
    return q.ticks > PARADO
  }

  function medir(md, player) {
    let uuid = String(player.stringUuid)
    md.putString(`${uuid}|nome`, String(player.username))
    let parado = false
    tentar('parado', () => { parado = estaParado(player) })
    if (parado) {
      soma(md, `${uuid}|parado`, PASSO)
      return
    }
    tentar('tela', () => olharTela(md, player, PASSO))
    tentar('dimensao', () => soma(md, `${uuid}|dim|${player.level.dimension}`, PASSO))
    tentar('mao', () => {
      let item = String(player.mainHandItem.id)
      let mod = item.split(':')[0]
      if (mod !== 'minecraft') soma(md, `${uuid}|mao|${mod}`, PASSO)
    })
    tentar('montaria', () => {
      let montaria = player.getVehicle()
      if (montaria != null) soma(md, `${uuid}|veic|${Registros.ENTITY_TYPE.getKey(montaria.getEntityType())}`, PASSO)
    })
    tentar('bioma', () => {
      let chave = player.level.getBiome(player.blockPosition()).unwrapKey()
      if (chave.isPresent()) soma(md, `${uuid}|bioma|${chave.get().location()}`, PASSO)
    })
  }

  // ---------- opinião ----------

  function nomeDoMod(id) {
    return Platform.isLoaded(id) ? String(Platform.getInfo(id).name) : null
  }

  // mods em que este jogador mexeu (tela, mão ou montaria por pelo menos um tempo), do mais usado ao menos
  function modsDoJogador(md, uuid) {
    let peso = {}
    md.getAllKeys().forEach(k => {
      let partes = String(k).split('|')
      if (partes[0] !== uuid || !['tt', 'mao', 'veic'].includes(partes[1])) return
      let mod = partes[2].split(':')[0]
      if (mod === 'minecraft' || mod === 'sem_tipo') return
      peso[mod] = (peso[mod] || 0) + md.getLong(k)
    })
    return Object.keys(peso).filter(m => peso[m] >= 100 && nomeDoMod(m) !== null).sort((a, b) => peso[b] - peso[a])
  }

  function nota(md, uuid, mod) {
    let valor = String(md.getString(`${uuid}|op|${mod}`))
    return valor ? valor.split('|')[1] : null
  }

  function botao(texto, mod, valor, atual) {
    let cor = valor === 'adorei' ? Text.green(texto) : valor === 'chato' ? Text.red(texto) : Text.yellow(texto)
    let b = atual === valor ? cor.bold() : cor
    return b.clickRunCommand(`/opiniao ${mod} ${valor}`)
  }

  // os que faltam vêm primeiro; 8 por página, para dar para mudar qualquer um
  function mostrar(player, server, pagina) {
    let md = dados(server)
    let uuid = String(player.stringUuid)
    let todos = modsDoJogador(md, uuid)
    if (todos.length === 0) {
      player.tell(Text.gray('Ainda não vi você usar mod nenhum. Jogue um pouco e rode /opiniao de novo.'))
      return
    }
    let faltam = todos.filter(m => nota(md, uuid, m) === null)
    let ordem = faltam.concat(todos.filter(m => !faltam.includes(m)))
    let paginas = Math.ceil(ordem.length / 8)
    let atualPagina = Math.min(Math.max(pagina || 1, 1), paginas)
    let lista = ordem.slice((atualPagina - 1) * 8, atualPagina * 8)
    player.tell(Text.gold(faltam.length ? `O que achou? (faltam ${faltam.length}) Clique:` : 'Tudo respondido. Clique para mudar:'))
    lista.forEach(mod => {
      let atual = nota(md, uuid, mod)
      player.tell(Text.white(`${nomeDoMod(mod)}  `)
        .append(botao('[adorei]', mod, 'adorei', atual)).append(' ')
        .append(botao('[tanto faz]', mod, 'tanto_faz', atual)).append(' ')
        .append(botao('[chato]', mod, 'chato', atual)))
    })
    if (paginas === 1) return
    let ir = (texto, n) => Text.aqua(texto).clickRunCommand(`/opiniao pagina ${n}`)
    let rodape = Text.gray(`Página ${atualPagina} de ${paginas} `)
    if (atualPagina > 1) rodape = rodape.append(ir('[anterior] ', atualPagina - 1))
    if (atualPagina < paginas) rodape = rodape.append(ir('[próxima]', atualPagina + 1))
    player.tell(rodape)
  }

  function anotar(player, server, mod, valor) {
    if (mod === 'pagina') {
      mostrar(player, server, parseInt(valor, 10))
      return
    }
    let nomeMod = nomeDoMod(mod)
    if (nomeMod === null || !NOTAS[valor]) {
      player.tell(Text.red('Não entendi. Use /opiniao e clique nas opções.'))
      return
    }
    let md = dados(server)
    let uuid = String(player.stringUuid)
    md.putString(`${uuid}|nome`, String(player.username))
    md.putString(`${uuid}|op|${mod}`, `${Date.now()}|${valor}`)
    let faltam = modsDoJogador(md, uuid).filter(m => nota(md, uuid, m) === null).length
    let resposta = Text.gray(`Anotado: ${nomeMod} = ${NOTAS[valor]}.`)
    player.tell(faltam ? resposta.append(Text.gold(` [ver os ${faltam} que faltam]`).clickRunCommand('/opiniao')) : resposta)
  }

  // ---------- eventos ----------

  ServerEvents.tick(event => {
    let server = event.server
    if (server.tickCount % PASSO !== 0) return
    tentar('relogio', () => {
      let md = null
      server.players.forEach(player => {
        if (md === null) md = dados(server)
        medir(md, player)
      })
    })
  })

  // pega a tela que abre e fecha em menos de meio segundo
  PlayerEvents.inventoryOpened(event => {
    tentar('abertura', () => olharTela(dados(event.server), event.player, 0))
  })

  PlayerEvents.inventoryClosed(event => {
    delete abertas[String(event.player.stringUuid)]
  })

  PlayerEvents.loggedIn(event => {
    tentar('lembrete', () => {
      let md = dados(event.server)
      let uuid = String(event.player.stringUuid)
      if (Date.now() - md.getLong(`${uuid}|lembrete`) < SEMANA) return
      if (modsDoJogador(md, uuid).filter(m => nota(md, uuid, m) === null).length < 5) return
      md.putLong(`${uuid}|lembrete`, Date.now())
      event.player.tell(Text.gold('Conta o que está achando dos mods: ').append(Text.green('[/opiniao]').clickRunCommand('/opiniao')))
    })
  })

  ServerEvents.commandRegistry(event => {
    let Commands = event.commands
    let Args = event.arguments
    let rodar = (ctx, fazer) => {
      let player = ctx.getSource().getPlayer()
      if (player == null) return 0 // console ou bloco de comando: sem jogador não há o que mostrar
      tentar('opiniao', () => fazer(player, ctx.getSource().getServer()))
      return 1
    }
    event.register(Commands.literal('opiniao')
      .executes(ctx => rodar(ctx, mostrar))
      .then(Commands.argument('mod', Args.WORD.create(event))
        .then(Commands.argument('nota', Args.WORD.create(event))
          .executes(ctx => rodar(ctx, (p, s) => anotar(p, s, String(Args.WORD.getResult(ctx, 'mod')), String(Args.WORD.getResult(ctx, 'nota'))))))))
  })
})()
