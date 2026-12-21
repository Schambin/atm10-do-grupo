// Música do jogo com menos silêncio entre uma faixa e outra. O Minecraft espera de
// 10 a 20 minutos; aqui o teto vira 2 a 5 minutos. Só encurta: menu, chefes e
// criativo que já esperam menos ficam como estão. Vale em cada PC (é do cliente).
// Ajuste (em ticks; 1200 = 1 minuto):
const MUSICA_ESPERA_MIN = 2400
const MUSICA_ESPERA_MAX = 6000

if (Platform.isClientEnvironment()) {
  let $MusicaCurta = Java.loadClass('net.minecraft.sounds.Music')
  let $PrioridadeMusica = Java.loadClass('net.neoforged.bus.api.EventPriority')
  let musicaAvisada = false

  NativeEvents.onEvent($PrioridadeMusica.LOWEST, Java.loadClass('net.neoforged.neoforge.client.event.SelectMusicEvent'), event => {
    let musica = event.getMusic()
    if (musica == null || musica.getMaxDelay() <= MUSICA_ESPERA_MAX) return

    event.setMusic(new $MusicaCurta(musica.getEvent(), Math.min(musica.getMinDelay(), MUSICA_ESPERA_MIN), MUSICA_ESPERA_MAX, musica.replaceCurrentMusic()))
    if (!musicaAvisada) {
      musicaAvisada = true
      console.info('musica_mais_perto: espera entre músicas encurtada')
    }
  })
}
