// Dormir: metade dos jogadores na cama já pula a noite (o padrão do jogo é 100%).
// Vale para cama, saco de dormir e rede, porque o Comforts segue a regra do mundo
// (comforts-server.toml: daySleepingPercentage = -1).
// Roda uma vez por mundo, na primeira abertura; se um op mudar depois (/gamerule playerSleepingPercentage N),
// o valor dele fica.
ServerEvents.loaded(function (e) {
  var pd = e.server.persistentData
  if (pd.getBoolean('sono50_aplicado')) return
  e.server.runCommandSilent('gamerule playerSleepingPercentage 50')
  pd.putBoolean('sono50_aplicado', true)
})
