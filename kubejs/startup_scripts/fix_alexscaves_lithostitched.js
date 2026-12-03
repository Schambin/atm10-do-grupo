// Faz o Alex's Caves funcionar junto com mods que usam biome injector do Lithostitched
// (Spawn, Hybrid Aquatic). O Lithostitched embrulha o gerador de biomas do overworld; o
// Alex's Caves procura "qual dimensão usa este gerador", não acha (o mundo vê o embrulho)
// e desliga as cavernas. Aqui a gente informa a dimensão e a seed direto pra ele.
// Par com server_scripts/fix_alexscaves_lithostitched.js (roda de novo quando o servidor termina de abrir).
// No KubeJS, lvl.dimension vira propriedade (ResourceLocation); aqui monta a ResourceKey.
function chaveDim(lvl) {
  var d = lvl.dimension
  if (d && typeof d.location === 'function') return d
  var $RK = Java.loadClass('net.minecraft.resources.ResourceKey')
  var $Regs = Java.loadClass('net.minecraft.core.registries.Registries')
  return $RK.create($Regs.DIMENSION, d)
}
NativeEvents.onEvent('net.neoforged.neoforge.event.level.LevelEvent$Load', e => {
  try {
    var lvl = e.getLevel()
    if (lvl.isClientSide() || typeof lvl.getChunkSource !== 'function') return
    var src = lvl.getChunkSource().getGenerator().getBiomeSource()
    var alvo = (typeof src.rootDelegate === 'function') ? src.rootDelegate() : src
    if (typeof alvo.setLastSampledDimension !== 'function') return
    alvo.setLastSampledSeed(lvl.getSeed())
    alvo.setLastSampledDimension(chaveDim(lvl))
    console.info('[fix_ac] ' + chaveDim(lvl).location() + ' embrulhado=' + (alvo !== src))
  } catch (err) {
    console.error('[fix_ac] erro: ' + err)
  }
})
