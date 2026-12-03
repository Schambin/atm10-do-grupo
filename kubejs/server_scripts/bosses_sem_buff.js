// Bosses sem buff de dificuldade do Silent's Power Scale (vida/dano/velocidade por nível).
// O Improved Mobs tem a mesma lista em config/improvedmobs/common.toml ("Entity Configs").
ServerEvents.tags('entity_type', event => {
  event.add('powerscale:difficulty_exempt', [
    '#c:bosses', '#twilightforest:bosses', '#goety:bosses', '#goety:mini_bosses',
    'minecraft:ender_dragon', 'minecraft:wither', 'minecraft:warden', 'minecraft:elder_guardian',
    'iceandfire:fire_dragon', 'iceandfire:ice_dragon', 'iceandfire:lightning_dragon', 'iceandfire:black_frost_dragon',
    'iceandfire:sea_serpent', 'iceandfire:cyclops', 'iceandfire:hydra', 'iceandfire:gorgon',
    'iceandfire:dread_lich', 'iceandfire:dread_queen',
    'born_in_chaos_v1:lord_pumpkinhead', 'born_in_chaos_v1:lord_pumpkinhead_withouta_horse', 'born_in_chaos_v1:lord_the_headless',
    'born_in_chaos_v1:sir_pumpkinhead', 'born_in_chaos_v1:sir_pumpkinhead_without_horse', 'born_in_chaos_v1:sir_the_headless',
    'born_in_chaos_v1:supreme_bonescaller', 'born_in_chaos_v1:supreme_bonescaller_not_despawn', 'born_in_chaos_v1:supreme_bonescaller_stage_2',
    'born_in_chaos_v1:krampus', 'born_in_chaos_v1:missioner', 'born_in_chaos_v1:lifestealer_true_form',
    'alexsmobs:void_worm', 'illagerinvasion:invoker'
  ])
})
