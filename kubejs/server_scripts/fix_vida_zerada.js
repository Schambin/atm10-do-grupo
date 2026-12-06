// Jogador "morto sem morrer": algum mod cancela a morte e deixa a vida em 0.
// O jogo então trata o jogador como morto (não toma dano, inventário fecha sozinho,
// /kill não faz nada) e o save guarda vida 0, então reentrar não resolve.
// Com o Respawn Delay ninguém entra no mundo com vida 0 de forma normal
// (quem morre vira espectador com vida cheia), então ao entrar:
// vida <= 0 ou NaN -> vida cheia.
PlayerEvents.loggedIn(event => {
  let p = event.player
  let vida = p.getHealth()
  if (vida == vida && vida > 0) return
  p.setHealth(p.getMaxHealth())
  try { p.deathTime = 0 } catch (e) {}
  console.info(`[fix_vida_zerada] ${p.getName().getString()} entrou com vida ${vida}; vida restaurada`)
})
