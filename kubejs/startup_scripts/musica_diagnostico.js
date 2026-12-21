// TEMPORÁRIO (14/12): descobre por que nenhuma música toca. Só registra em
// logs/kubejs/startup.log, não muda nada no jogo. Apagar depois do diagnóstico.
if (Platform.isClientEnvironment()) {
  let $Prio = Java.loadClass('net.neoforged.bus.api.EventPriority')
  let $Fonte = Java.loadClass('net.minecraft.sounds.SoundSource')
  let ultimaEscolha = ''
  let pedidos = 0

  let anotar = texto => console.info('musica_diag: ' + texto)

  // o que o jogo escolheu como música do momento (só quando muda)
  NativeEvents.onEvent($Prio.LOWEST, Java.loadClass('net.neoforged.neoforge.client.event.SelectMusicEvent'), event => {
    let m = event.getMusic()
    let agora = m == null ? 'NENHUMA' : m.getEvent().value().getLocation() + ' espera ' + m.getMinDelay() + '-' + m.getMaxDelay()
    if (agora != ultimaEscolha) {
      ultimaEscolha = agora
      anotar('escolhida: ' + agora)
    }
  })

  // alguém mandou tocar uma música; "CANCELADA" quer dizer que um mod barrou
  NativeEvents.onEvent($Prio.LOWEST, Java.loadClass('net.neoforged.neoforge.client.event.sound.PlaySoundEvent'), event => {
    let original = event.getOriginalSound()
    if (original == null || original.getSource() != $Fonte.MUSIC || pedidos >= 100) return
    pedidos++
    anotar('pedida: ' + original.getLocation() + (event.getSound() == null ? ' CANCELADA' : ''))
  })

  // o áudio começou mesmo a sair
  NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.client.event.sound.PlayStreamingSourceEvent'), event => {
    let som = event.getSound()
    if (som.getSource() == $Fonte.MUSIC) anotar('TOCANDO: ' + som.getSound().getLocation())
  })

  anotar('registro ligado')
}
