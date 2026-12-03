// Ver startup_scripts/fix_alexscaves_lithostitched.js. Repete depois que o Lithostitched
// já aplicou os injectors, caso o embrulho seja criado depois do LevelEvent.Load.
// No KubeJS, lvl.dimension vira propriedade (ResourceLocation); aqui monta a ResourceKey.
function chaveDim(lvl) {
  var d = lvl.dimension
  if (d && typeof d.location === 'function') return d
  var $RK = Java.loadClass('net.minecraft.resources.ResourceKey')
  var $Regs = Java.loadClass('net.minecraft.core.registries.Registries')
  return $RK.create($Regs.DIMENSION, d)
}
ServerEvents.loaded(e => {
  e.server.getAllLevels().forEach(lvl => {
    try {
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
})
