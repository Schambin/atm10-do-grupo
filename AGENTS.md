# Instruções para agentes

Este repositório é o pack **packwiz** do grupo: ATM10 8.6 (Minecraft 1.21.1, NeoForge 21.1.266)
mais os nossos extras. O Prism Launcher de cada jogador roda o `packwiz-installer-bootstrap.jar`
antes de abrir o jogo, apontado para
`https://raw.githubusercontent.com/Schambin/atm10-do-grupo/main/pack.toml`.
**Tudo o que vai para a `main` chega aos jogadores na próxima vez que eles abrirem o jogo.**

O guia para humanos (como jogar e o que cada tipo de mudança faz) está no [README.md](README.md).

## Regra principal: não editar este repositório à mão

O conteúdo é **gerado**. A fonte é a instância do CurseForge do dono do pack:
`%USERPROFILE%\curseforge\minecraft\Instances\All the Mods 10 - ATM10`.
Este repositório fica dentro da pasta do projeto, em `packwiz-pack/`. As decisões do projeto ficam
em `decisoes-servidor-modpack.md`, na pasta de cima.

Para mudar o pack:

1. Mude a instância do CurseForge, de preferência pelo `pack/instalar_extras.py` (pasta do projeto).
2. Gere de novo:
   ```powershell
   python pack/montar_packwiz.py "$env:USERPROFILE\curseforge\minecraft\Instances\All the Mods 10 - ATM10"
   ```
   O script apaga e recria `mods/`, `resourcepacks/`, `config/`, `defaultconfigs/`, `kubejs/`,
   `datapacks/`, `local/` e `index.toml`, e atualiza o hash em `pack.toml`. Também regera o
   `prism-instancia/ATM10-do-Grupo-Prism.zip`. Qualquer edição manual nessas pastas se perde.
3. Confira, faça o commit e o push de dentro de `packwiz-pack/`.

Arquivos editados à mão: `README.md`, `AGENTS.md`, `CLAUDE.md`, `.gitattributes`, `.packwizignore`.
O `pack.toml` (nome e versão) também, mas o hash do `[index]` é sempre o script que escreve.

## De onde vem cada arquivo (o `montar_packwiz.py` decide)

1. **CurseForge** (`mode = "metadata:curseforge"`), quando o `allowModDistribution` do mod é verdadeiro.
2. **Modrinth**, quando o CurseForge bloqueia o download por terceiros mas existe um arquivo com o
   mesmo sha512 no Modrinth (consulta a `POST /v2/version_files`).
3. **Fora do pack online, dentro do zip do Prism**: mods bloqueados no CurseForge que não estão no
   Modrinth. Hoje é só o **Smart Moving Reborn**. Não coloque esses jars neste repositório público:
   o autor não permite redistribuição. Se um mod desses ficar no `index.toml`, o
   packwiz-installer **cancela a instalação inteira** em vez de pular o mod.
4. **Jar dentro do repositório**: só os nossos mods, sem fonte externa (`tidystructures`, `threadwatch`).

As shaderpacks ficam de fora. O `options.txt` leva `preserve = true` no index: ele só é instalado
se o jogador ainda não tiver um.

## Armadilhas já encontradas

- **`.gitignore` dentro das configs** (o Almost Unified põe um em `config/almostunified/`): o git
  pulava um arquivo que estava no `index.toml`, e a instalação dava 404. O script apaga esses
  `.gitignore`. Antes do push, confira que todo arquivo do index está no git:
  ```powershell
  python -c "import subprocess,re,json;t=set(subprocess.run(['git','ls-files'],capture_output=True,text=True,encoding='utf-8').stdout.split('\n'));f=re.findall(r'^file = \"(.*)\"$',open('index.toml',encoding='utf-8').read(),re.M);print([x for x in f if json.loads('\"'+x+'\"') not in t])"
  ```
  A saída tem que ser `[]`.
- **Fim de linha**: o `.gitattributes` tem `* -text`. Sem isso o git troca CRLF por LF, o hash do
  arquivo muda e não bate mais com o do `index.toml`.
- **`preserve` duplicado** no `index.toml` quebra o parser do instalador. O script recria o index do
  zero a cada vez justamente por isso.
- **Arquivo novo na raiz** (fora das pastas do pack) entra no index e vai parar no PC dos jogadores.
  Se não for para eles, coloque-o no `.packwizignore`.
- **Cache do raw.githubusercontent.com**: depois do push, a `main` pode levar até 5 minutos para
  atualizar. Para testar na hora, use o hash do commit na URL em vez de `main`.

## Como testar antes de avisar o grupo

Instalação limpa, sem interface, numa pasta temporária (baixa uns 2 GB):

```powershell
java -jar packwiz-installer-bootstrap.jar -g -s client https://raw.githubusercontent.com/Schambin/atm10-do-grupo/<commit>/pack.toml
```

Tem que terminar com `Finished successfully!`. Rodar de novo na mesma pasta testa a atualização
incremental: só baixa o que mudou. O bootstrap está em `C:\dev\packwiz\dl\`, junto com o `packwiz.exe`.

## Cuidados com os jogadores

- Remover um mod apaga os blocos e itens dele no mundo. Avise o dono antes e peça um backup
  (Simple Backups).
- Todo mundo precisa da mesma versão para entrar no LAN. Avise o dono quando um push mudar mods.
- Se a versão do Smart Moving Reborn (ou de outro mod que vai no zip) mudar, o zip do Prism precisa
  ser enviado de novo aos jogadores. Avise o dono.
