# ATM10 do Grupo

Pack do grupo: ATM10 8.6 (Minecraft 1.21.1, NeoForge 21.1.266) mais os nossos extras.
Ele está no formato [packwiz](https://packwiz.infra.link/), e o [Prism Launcher](https://prismlauncher.org/)
de cada jogador lê este repositório e se atualiza sozinho ao abrir o jogo.

## Atualização de 21/12/2026

A [revisão f28b434](https://github.com/Schambin/atm10-do-grupo/commit/f28b434cb4c8923723626802713ad99c685e0097) ajustou a geração da vila piglin, da torre oceânica e das masmorras pequenas do Nether. No End, ajustou o terreno de sete navios e quatro estruturas terrestres. Essa revisão não mudou os mods nem as quests.

## Pra jogar (só na primeira vez)

1. Instale o [Prism Launcher](https://prismlauncher.org/) e entre com a conta Microsoft.
2. Arraste o `ATM10-do-Grupo-Prism.zip` (enviado no grupo) para dentro da janela do Prism
   (ou use **Adicionar Instância → Importar**).
3. Clique em **Jogar**. Na primeira vez ele baixa uns 2 GB; depois, só o que mudou.

Ninguém precisa de conta no GitHub, nem clonar ou baixar nada daqui.

## Como funcionam as atualizações

**Pra quem joga:** não precisa fazer nada. Ao clicar em **Jogar**, aparece uma janelinha que
confere este repositório e baixa só o que mudou. Se nada mudou, ela some em 1–2 segundos.

**Pra quem mantém o pack:**

1. Mudar a instância do CurseForge, que é a fonte do pack (de preferência pelo `instalar_extras.py`).
2. Gerar o pack de novo:
   ```powershell
   python pack/montar_packwiz.py "$env:USERPROFILE\curseforge\minecraft\Instances\All the Mods 10 - ATM10"
   ```
3. Confira o que mudou antes de publicar. Revise o índice do packwiz, os arquivos gerados e as alterações locais. Se houver mudanças de quests, valide-as antes de incluí-las. Com a publicação aprovada, adicione somente os arquivos revisados:
   ```powershell
   Set-Location packwiz-pack
   git status --short
   git add -p
   # Para arquivos novos, use git add -- seguido dos caminhos aprovados.
   git diff --cached --stat
   git diff --cached
   # Confirme que todos os arquivos referenciados pelo índice estão incluídos.
   git commit -m "o que mudou"
   git push
   ```

### O que acontece em cada tipo de mudança

| Mudança | No PC de cada jogador |
|---|---|
| Mod novo | Baixado ao abrir o jogo |
| Mod removido | Apagado da pasta automaticamente |
| Versão nova de um mod | A antiga é trocada pela nova |
| Config, quest ou script alterado | O arquivo é substituído pelo do pack. Se o jogador tinha mexido nesse mesmo arquivo, a mudança dele se perde |
| `options.txt`, shader e vídeo do Sodium (`iris.properties`, `sodium-options.json`, `sodium-extra-options.json`) | Só vêm na primeira instalação e depois nunca são mexidos: o shader e o vídeo que cada um escolheu ficam |
| Smart Moving Reborn | Exceção: vem dentro do zip do Prism (veja abaixo). Se a versão mudar, mande o zip de novo |

### Cuidados

- **Todo mundo precisa estar na mesma versão pra entrar no LAN.** Se o pack for atualizado com alguém
  já jogando, essa pessoa fecha e abre o jogo de novo. Com a modlist diferente, o jogo recusa a conexão.
- **A atualização pode levar até 5 minutos pra aparecer** depois do push, por causa do cache do GitHub.
  Se não vier nada, feche e abra de novo.
- **Tirar um mod com o mundo em andamento apaga os blocos e itens desse mod no mundo.** Faça um backup
  (Simple Backups) antes.
- **Sem internet ou com o GitHub fora do ar**, o jogo abre com a versão que já estava instalada.

## Crash e lag

- **Relatório automático:** sempre que você entra num mundo (sozinho ou em grupo) e fecha o jogo, o próprio
  pack (mod ThreadWatch) manda para o canal do Discord do grupo o log da sessão (inclui o chat), FPS, memória, travadas e
  o resumo do PC. Crash e travamento vão com mais detalhes. Se o jogo morreu de vez, o PC foi desligado logo
  depois ou faltou internet, vai na próxima vez que abrir. Só abrir o menu e fechar não manda nada.
- **Estatísticas do mundo:** o relatório de quem hospedou leva também as estatísticas e as quests de todos os
  jogadores do mundo (o que cada um usou, craftou, minerou e matou, e o tempo jogado), pra gente ver com quais
  mods o grupo mexeu e decidir o que entra na próxima jogatina.
- **Outro problema:** com o jogo fechado, dois cliques no `enviar-logs.bat`, na pasta `minecraft` da
  instância. Ele cria um zip na Área de Trabalho e também manda para o Discord.
- **Multiplayer:** quando o jogo fecha, se o servidor de quem hospedou atrasou muito (os outros
  param de se mexer na tela) ou se quem tentou entrar não conseguiu conectar ou caiu, o relatório
  vai sozinho, com quem entrou, o atraso e o erro de conexão.

- **Lentidão pra abrir ou entrar no mundo:** o ThreadWatch também mede quanto tempo cada mod gastou
  (abertura, entrada no mundo e a sessão jogando) e grava em `logs/perfil-<data>.txt`. O `enviar-logs.bat`
  manda os 2 mais recentes. Pra desligar: `perfil=false` em `config/threadwatch.properties`.

Não vai senha, token da conta, ID do Xbox nem o nome de usuário do Windows.

**RAM do jogo:** ao abrir, o jogo avisa (em português) se a memória separada pra ele está muito acima
ou abaixo do recomendado pro PC: até 16 GB de RAM no PC, 8 GB pro jogo; mais que isso, 12 GB. RAM demais
deixa o Windows sem memória e o jogo trava ou fecha do nada. O relatório do Discord também marca isso.

## De onde vem cada mod

- **CurseForge**, quando o autor permite download por outros programas (a grande maioria).
- **Modrinth**, quando o autor bloqueia no CurseForge, mas o mesmo arquivo existe lá.
- **Dentro deste repositório**, no caso dos nossos mods (Tidy Structures, ThreadWatch, Consertos, TF Seguro,
  JEI Leve, Sem Anúncio, Sem Trava de Chunk e Smart Moving + Epic Fight).
- **Dentro do zip do Prism**: o Smart Moving Reborn, que o autor bloqueou pra download por outros
  programas e não está no Modrinth. Se ficasse no pack online, o instalador cancelaria a instalação inteira.
- **Shaders** ficam de fora: cada um coloca o seu em `shaderpacks/`.
