// sH's Remains: monstros continuam morrendo do jeito do mod (corpo/ragdoll), mas os itens e o XP
// caem no chão na hora, sem precisar cortar o corpo. Animais ficam como estão (precisa da faca).
// Como funciona: o Remains pega os drops (LivingDropsEvent) e o XP (LivingExperienceDropEvent) em
// prioridade NORMAL e guarda no corpo. Aqui rodamos antes (HIGH): soltamos tudo no mundo e
// entregamos a lista vazia / XP 0 pro Remains. O corpo continua sendo criado.
// Precisa reiniciar o jogo para mudar (startup script).
const $RDH_EventPriority = Java.loadClass('net.neoforged.bus.api.EventPriority')
const $RDH_LivingDropsEvent = Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDropsEvent')
const $RDH_LivingExperienceDropEvent = Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingExperienceDropEvent')
const $RDH_ExperienceOrb = Java.loadClass('net.minecraft.world.entity.ExperienceOrb')
const $RDH_Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3')
const $RDH_BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
const $RDH_ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
// Obs.: no KubeJS, ent.level e ent.position são PROPRIEDADES (ent.level() dá "Cannot call property level")
// e ent.getType() devolve só o id em texto ("minecraft:zombie"); a categoria vem do registro.
const RDH_CATEGORIAS_ANIMAIS = ['CREATURE', 'AMBIENT', 'AXOLOTLS', 'WATER_CREATURE', 'WATER_AMBIENT', 'UNDERGROUND_WATER_CREATURE']

let remainsCategoriaCache = {}
function remainsDropNaHora(ent) {
  if (ent == null || ent.isPlayer()) return false
  let id = '' + ent.getType()
  let monstro = remainsCategoriaCache[id]
  if (monstro === undefined) {
    let cat = '' + $RDH_BuiltInRegistries.ENTITY_TYPE.get($RDH_ResourceLocation.parse(id)).getCategory().name()
    monstro = RDH_CATEGORIAS_ANIMAIS.indexOf(cat) < 0
    remainsCategoriaCache[id] = monstro
  }
  return monstro
}

let remainsDropsErros = 0
NativeEvents.onEvent($RDH_EventPriority.HIGH, $RDH_LivingDropsEvent, e => {
  try {
    if (e.isCanceled()) return
    let ent = e.getEntity()
    if (!remainsDropNaHora(ent)) return
    let drops = e.getDrops()
    if (drops.isEmpty()) return
    let level = ent.level
    let it = drops.iterator()
    while (it.hasNext()) level.addFreshEntity(it.next())
    drops.clear()
  } catch (err) {
    if (remainsDropsErros++ < 5) console.error('remains_drops_na_hora (itens): ' + err)
  }
})

NativeEvents.onEvent($RDH_EventPriority.HIGH, $RDH_LivingExperienceDropEvent, e => {
  try {
    if (e.isCanceled()) return
    let ent = e.getEntity()
    if (!remainsDropNaHora(ent)) return
    let xp = e.getDroppedExperience()
    if (xp <= 0) return
    $RDH_ExperienceOrb.award(ent.level, new $RDH_Vec3(ent.getX(), ent.getY(), ent.getZ()), xp)
    e.setDroppedExperience(0)
  } catch (err) {
    if (remainsDropsErros++ < 5) console.error('remains_drops_na_hora (xp): ' + err)
  }
})

console.info('remains_drops_na_hora: monstros dropam itens e XP na hora (corpo do Remains mantido)')
