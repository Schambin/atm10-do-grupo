// priority -100000
// Medição (09/12/2026): marca o fim dos eventos de receitas e tags do KubeJS, depois de todos
// os scripts (prioridade baixa). O par é o medir_tempo_inicio.js. Não muda receita nem tag.
ServerEvents.recipes(event => {
  console.info('[medir] receitas FIM ' + Date.now())
})
ServerEvents.tags('item', event => {
  console.info('[medir] tags_item FIM ' + Date.now())
})
