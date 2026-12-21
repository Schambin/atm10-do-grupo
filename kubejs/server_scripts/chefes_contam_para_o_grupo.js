// Wither e Warden contam para o grupo inteiro, não só para quem dá o golpe final.
// Por quê: o grupo joga sem time do FTB (progresso de quest individual) e a tarefa de abate do FTB Quests
// só conta para o jogador que matou (FTBQuestsEventHandler.playerKill, jar 2101.1.38).
// Como: as quests "Mate o Wither" e "Mate o Defensor" pedem uma conquista nossa (sem tela, sem aviso):
//   kubejs/data/nossa/advancement/tronco/wither_derrotado.json e warden_derrotado.json.
// A conquista sai sozinha para quem dá o golpe final (critério do próprio jogo, funciona sem este script).
// Este script dá a mesma conquista a todo jogador a até RAIO blocos do chefe na hora em que ele morre,
// seja quem for que matou (outro jogador, lobo, golem, explosão).
// Quem usa: pack/quests/tronco/tronco_spec.py (TAREFAS_NOVAS). Para desfazer: apagar este arquivo
// (a quest volta a contar só para quem mata).
const CHEFES_DO_GRUPO = {
  'minecraft:wither': 'nossa:tronco/wither_derrotado',
  'minecraft:warden': 'nossa:tronco/warden_derrotado',
  // Caminhos (decisão do lauan em 13/12: versão por raio, a mesma validada no jogo com o Wither).
  // Só os chefes que não têm prova de presença própria. Usadas pelos pilotos Abismos Esquecidos e O Vazio Te Encara
  // (pack/quests/tronco/caminhos_mapa.py). O Forsaken entrou em 14/12: a Seda das Sombras depende dele.
  'alexsmobs:void_worm': 'nossa:caminhos/verme_derrotado',
  'alexscaves:magnetron': 'nossa:caminhos/magnetron_derrotado',
  'alexscaves:watcher': 'nossa:caminhos/watcher_derrotado',
  'alexscaves:forsaken': 'nossa:caminhos/forsaken_derrotado',
  'alexscaves:hullbreaker': 'nossa:caminhos/hullbreaker_derrotado',
  'galosphere:berserker': 'nossa:caminhos/berserker_derrotado',
  // Goety (decisão do lauan em 14/12: crédito por proximidade é o padrão de toda quest de abate de chefe do livro).
  // Nenhuma quest usa estas ainda; entram com o lote de O Preço do Poder e com o manual do Goety.
  // A validar no jogo: se o Apóstolo dispara o evento de morte ao trocar de fase (ele tem duas tabelas de drop).
  'goety:skull_lord': 'nossa:caminhos/senhor_dos_cranios_derrotado',
  'goety:apostle': 'nossa:caminhos/apostolo_derrotado',
  'goety:vizier': 'nossa:caminhos/vizir_derrotado',
  'goety:minister': 'nossa:caminhos/ministro_derrotado',
  'goety:hurricane': 'nossa:caminhos/furacao_derrotado',
  'goety:crone': 'nossa:caminhos/velha_derrotado',
  'goety:endersent': 'nossa:caminhos/endersent_derrotado',
  'goety:ender_keeper': 'nossa:caminhos/guardiao_do_ender_derrotado',
  'goety:brood_mother': 'nossa:caminhos/mae_ninhada_derrotado',
  'goety:heresiarch': 'nossa:caminhos/heresiarca_derrotado',
  'goety:wight': 'nossa:caminhos/wight_derrotado',
  'goety:envioker': 'nossa:caminhos/envioker_derrotado',
  // lote 5 (O Preço do Poder e O Sabá): o Barão do Vampirism e a mandrágora do Enchanted (esta não é chefe, raio 48)
  'vampirism:vampire_baron': 'nossa:caminhos/barao_derrotado',
  'enchanted:mandrake': 'nossa:caminhos/mandragora_abatida',
  // lote 2 dos Caminhos (A Grande Caçada)
  'graveyard:lich': 'nossa:caminhos/lich_derrotado',
  // lote 3 dos Caminhos (Entre Brasas e Almas). Os seis últimos não são chefes: são os monstros das duas quests de
  // abate do capítulo, que sem isto só contariam para quem dá o golpe final.
  'friendsandfoes:wildfire': 'nossa:caminhos/wildfire_derrotado',
  'alexsmobs:warped_mosco': 'nossa:caminhos/mosco_derrotado',
  'goety:wither_necromancer': 'nossa:caminhos/necromante_derrotado',
  'eternalnether:wither_skeleton_knight': 'nossa:caminhos/cavaleiro_wither_abatido',
  'eternalnether:wraither': 'nossa:caminhos/wraither_abatido',
  'eternalnether:corpor': 'nossa:caminhos/corpor_abatido',
  'eternalnether:piglin_hunter': 'nossa:caminhos/cacador_piglin_abatido',
  'livingthings:ancient_blaze': 'nossa:caminhos/blaze_ancestral_abatido',
  'livingthings:nether_knight': 'nossa:caminhos/cavaleiro_do_nether_abatido',
  // lote 3 (O Trono nas Nuvens): os três chefes das masmorras do Aether e o Olho da Tempestade do Deep Aether
  'aether:slider': 'nossa:caminhos/slider_derrotado',
  'aether:valkyrie_queen': 'nossa:caminhos/rainha_valquiria_derrotada',
  'aether:sun_spirit': 'nossa:caminhos/espirito_do_sol_derrotado',
  'deep_aether:eots_controller': 'nossa:caminhos/olho_da_tempestade_derrotado',
  // lote 3 (Além do Céu): não são chefes, são os monstros dos planetas que o capítulo pede para abater
  'ad_astra:corrupted_lunarian': 'nossa:caminhos/lunariano_corrompido_derrotado',
  'ad_astra:star_crawler': 'nossa:caminhos/rastejador_estelar_derrotado',
  'ad_astra:pygro': 'nossa:caminhos/pygro_derrotado',
  'ad_astra:mogler': 'nossa:caminhos/mogler_derrotado',
  'ad_astra:sulfur_creeper': 'nossa:caminhos/creeper_de_enxofre_derrotado',
  // lote 4 (Senhores do Mar Profundo e Livro das Feras): Capitã Cornelia e Mãe do Labirinto (Aquamirae) e os cinco brilhantes
  // da quest dos brilhantes (Shiny). Os brilhantes não são chefes, mas a quest pede os cinco e abate só vale para quem mata.
  'aquamirae:captain_cornelia': 'nossa:caminhos/cornelia_derrotada',
  'aquamirae:maze_mother': 'nossa:caminhos/mae_do_labirinto_derrotada',
  'shiny:shiny_zombie': 'nossa:caminhos/shiny_zumbi_abatido',
  'shiny:shiny_skeleton': 'nossa:caminhos/shiny_esqueleto_abatido',
  'shiny:shiny_creeper': 'nossa:caminhos/shiny_creeper_abatido',
  'shiny:shiny_spider': 'nossa:caminhos/shiny_aranha_abatida',
  'shiny:shiny_husk': 'nossa:caminhos/shiny_husk_abatido',
  // lote 4 (Galeria dos Horrores): os abates que as quests pediam por "kill" (que o grupo, sem time do FTB, não dividia) viraram conquistas.
  // O raio dos bichos comuns é menor (CHEFES_DO_GRUPO_RAIO_PROPRIO, mais abaixo); o dos chefes fica em 128.
  'mutantmonsters:mutant_zombie': 'nossa:caminhos/zumbi_mutante_abatido',
  'mutantmonsters:mutant_skeleton': 'nossa:caminhos/esqueleto_mutante_abatido',
  'mutantmonsters:mutant_creeper': 'nossa:caminhos/creeper_mutante_abatido',
  'mutantmonsters:mutant_enderman': 'nossa:caminhos/enderman_mutante_abatido',
  'illagerinvasion:invoker': 'nossa:caminhos/invoker_abatido',
  'illagerinvasion:necromancer': 'nossa:caminhos/necromante_illager_abatido',
  'illagerinvasion:basher': 'nossa:caminhos/basher_abatido',
  'illagerinvasion:provoker': 'nossa:caminhos/provoker_abatido',
  'illagerinvasion:marauder': 'nossa:caminhos/marauder_abatido',
  'illagerinvasion:sorcerer': 'nossa:caminhos/feiticeiro_illager_abatido',
  'illagerinvasion:inquisitor': 'nossa:caminhos/inquisitor_abatido',
  'illagerinvasion:alchemist': 'nossa:caminhos/alquimista_illager_abatido',
  'illagerinvasion:firecaller': 'nossa:caminhos/firecaller_abatido',
  'illagerinvasion:archivist': 'nossa:caminhos/archivist_abatido',
  'enderzoology:fallen_knight': 'nossa:caminhos/fallen_knight_abatido',
  'enderzoology:wither_witch': 'nossa:caminhos/wither_witch_abatida',
  'enderzoology:concussion_creeper': 'nossa:caminhos/creeper_de_concussao_abatido',
  'enderzoology:enderminy': 'nossa:caminhos/enderminy_abatido',
  'enderzoology:dire_wolf': 'nossa:caminhos/dire_wolf_abatido',
  'enderzoology:wither_cat': 'nossa:caminhos/wither_cat_abatido',
  'zombie_variants:desert_zombie': 'nossa:caminhos/zumbi_do_deserto_abatido',
  'zombie_variants:frozen_zombie': 'nossa:caminhos/zumbi_gelado_abatido',
  'zombie_variants:jungle_zombie': 'nossa:caminhos/zumbi_da_selva_abatido',
  'zombie_variants:mushroom_zombie': 'nossa:caminhos/zumbi_cogumelo_abatido',
  'zombie_variants:swamp_zombie': 'nossa:caminhos/zumbi_do_pantano_abatido',
  'zombie_variants:deep_dark_zombie': 'nossa:caminhos/zumbi_abissal_abatido',
  'luminous_monsters:miner_zombie': 'nossa:caminhos/zumbi_minerador_abatido',
  'luminous_monsters:sunken_skeleton': 'nossa:caminhos/esqueleto_afundado_abatido',
  'luminous_monsters:icy_skeleton': 'nossa:caminhos/esqueleto_gelado_abatido',
  'luminous_monsters:revenant_skeleton': 'nossa:caminhos/esqueleto_revenant_abatido',
  'luminous_monsters:crimson_walker': 'nossa:caminhos/crimson_walker_abatido',
  'minecraft:giant': 'nossa:caminhos/gigante_abatido'
}
// Chefes do Dungeons and Taverns: são bichos comuns marcados com uma tag (lote 2, Horizontes Sem Fim). A VALIDAR NO JOGO.
const CHEFES_DO_GRUPO_POR_TAG = {
  'minecraft:breeze': [['breeze_boss', 'breeze_boss_ominous'], 'nossa:caminhos/brisa_derrotada'],
  'minecraft:cave_spider': [['cave_spider_boss', 'cave_spider_boss_ominous'], 'nossa:caminhos/aranha_rainha_derrotada'],
  'minecraft:elder_guardian': [['elder_guardian_boss'], 'nossa:caminhos/guardiao_anciao_derrotado']
}
// Chefe que é um bicho comum reconhecido pelo jeito: o Tirano Drakebone da Arena do Dragão (mns:dragon_arena) é um
// esqueleto wither que brilha e mostra o nome (lido no .nbt da estrutura). A VALIDAR NO JOGO.
const CHEFES_DO_GRUPO_POR_JEITO = {
  'minecraft:wither_skeleton': [e => e.isCustomNameVisible() && e.isCurrentlyGlowing(), 'nossa:caminhos/tirano_derrotado']
}
const CHEFES_DO_GRUPO_RAIO = 128
// Bichos comuns (não chefes) contam só para quem está mais perto; o gigante é raro e grande, 64.
const CHEFES_DO_GRUPO_RAIO_PROPRIO = {
  'enchanted:mandrake': 48,
  'illagerinvasion:basher': 48,
  'illagerinvasion:provoker': 48,
  'illagerinvasion:marauder': 48,
  'illagerinvasion:sorcerer': 48,
  'illagerinvasion:inquisitor': 48,
  'illagerinvasion:alchemist': 48,
  'illagerinvasion:firecaller': 48,
  'illagerinvasion:archivist': 48,
  'enderzoology:concussion_creeper': 48,
  'enderzoology:enderminy': 48,
  'enderzoology:dire_wolf': 48,
  'enderzoology:wither_cat': 48,
  'zombie_variants:desert_zombie': 48,
  'zombie_variants:frozen_zombie': 48,
  'zombie_variants:jungle_zombie': 48,
  'zombie_variants:mushroom_zombie': 48,
  'zombie_variants:swamp_zombie': 48,
  'zombie_variants:deep_dark_zombie': 48,
  'luminous_monsters:miner_zombie': 48,
  'luminous_monsters:sunken_skeleton': 48,
  'luminous_monsters:icy_skeleton': 48,
  'luminous_monsters:revenant_skeleton': 48,
  'luminous_monsters:crimson_walker': 48,
  'minecraft:giant': 64
}

Object.keys(CHEFES_DO_GRUPO).concat(Object.keys(CHEFES_DO_GRUPO_POR_TAG), Object.keys(CHEFES_DO_GRUPO_POR_JEITO)).forEach(tipo => {
  EntityEvents.death(tipo, event => {
    try {
      let chefe = event.getEntity()
      // O Verme do Vazio se parte em pedaços que são a mesma entidade (EntityVoidWorm.isSplitter, jar do Alex's Mobs):
      // pedaço que morre não é o chefe caindo.
      if (typeof chefe.isSplitter === 'function' && chefe.isSplitter()) return
      // No KubeJS o getStringUUID() do jogo se chama getStringUuid() (EntityMixin, @RemapForJS, jar 2101.7.2). Com o nome
      // do jogo a chamada dava erro, o catch engolia e a conquista só saía para quem dava o golpe final (achado em 13/12).
      let uuid = typeof chefe.getStringUuid === 'function' ? String(chefe.getStringUuid()) : String(chefe.getStringUUID())
      let conquista = CHEFES_DO_GRUPO[tipo]
      if (CHEFES_DO_GRUPO_POR_TAG[tipo]) {
        let marcas = CHEFES_DO_GRUPO_POR_TAG[tipo][0]
        if (!marcas.some(marca => chefe.getTags().contains(marca))) return
        conquista = CHEFES_DO_GRUPO_POR_TAG[tipo][1]
      }
      if (CHEFES_DO_GRUPO_POR_JEITO[tipo]) {
        if (!CHEFES_DO_GRUPO_POR_JEITO[tipo][0](chefe)) return
        conquista = CHEFES_DO_GRUPO_POR_JEITO[tipo][1]
      }
      // "execute at <uuid>" leva a posição e a dimensão do chefe; @a pega também quem morreu na luta e ainda não renasceu
      let raio = CHEFES_DO_GRUPO_RAIO_PROPRIO[tipo] || CHEFES_DO_GRUPO_RAIO
      event.getServer().runCommandSilent('execute at ' + uuid + ' run advancement grant @a[distance=..'
        + raio + '] only ' + conquista)
      console.info('chefes_contam_para_o_grupo: ' + tipo + ' caiu, conquista ' + conquista + ' dada a quem estava a até '
        + raio + ' blocos')
    } catch (err) {
      console.error('chefes_contam_para_o_grupo: ' + err)
    }
  })
})
