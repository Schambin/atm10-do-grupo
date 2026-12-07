// Descrições que o ATM10 punha no JEI (RecipeViewerEvents.addInformation, em RecipeViewer.js), agora no
// tooltip do item (06/12/2026). No JEI, cada descrição fazia o KubeJS varrer todos os ingredientes ao
// entrar no mundo (JEIAddInformationKubeEvent.add; até ~13 s de tela parada medidos hospedando).
// Tooltip não varre nada. O texto é o mesmo; as dos fluidos foram para o balde de cada fluido.
// Os dois blocos originais ficam desligados por um remendo do pack/instalar_extras.py (KUBEJS_PATCHES).
ItemEvents.modifyTooltips(event => {
  event.add('justdirethings:polymorphic_catalyst', [
    Text.of('§7Drop a §cPolymorphic Catalyst§7 into §9Water§7 to get Polymorphic Fluid')
  ])
  event.add('justdirethings:portal_fluid_catalyst', [
    Text.of('§7Drop a §dPortal Fluid Catalyst§7 into Polymorphic Fluid in §dThe End§7 to get §5Unstable Portal Fluid')
  ])
  event.add('justdirethings:polymorphic_fluid_bucket', [
    Text.of('§7Drop a §cPolymorphic Catalyst§7 into §bWater§7 to get Polymorphic Fluid')
  ])
  event.add('justdirethings:unstable_portal_fluid_bucket', [
    Text.of('§7Drop a §dPortal Fluid Catalyst§7 into §dPolymorphic Fluid§7 in §5The End§7 to get §5Unstable Portal Fluid')
  ])
  event.add('advanced_ae:quantum_infusion_bucket', [
    Text.of('§7In the Reaction Chamber: §e4000mb of Water§7 + §e1x Quantum Infused Dust§7 = §b1000mb of Quantum Infusion')
  ])
})
