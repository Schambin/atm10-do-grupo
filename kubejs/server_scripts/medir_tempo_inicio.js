// priority 100000
// Medição (09/12/2026): marca no logs/kubejs/server.log, em milissegundos, o começo dos eventos
// de receitas e tags do KubeJS. Roda antes de todos os scripts (prioridade alta).
// O par é o medir_tempo_fim.js. Quem lê: diagnostico/medir_kubejs.py. Não muda receita nem tag.
ServerEvents.recipes(event => {
  console.info('[medir] receitas INICIO ' + Date.now())
})
ServerEvents.tags('item', event => {
  console.info('[medir] tags_item INICIO ' + Date.now())
})
