ServerEvents.recipes(allthemods =>{
  // lote (otimização 11/12): um remove só
  allthemods.remove({or: [{output: 'allthetweaks:greg_star'}, {output: 'allthetweaks:greg_star_block'}].concat([1,2,3,4,5,6,7,8,9].map(i => ({output: `allthecompressed:greg_star_block_${i}x`})))})
})