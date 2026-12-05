// A serra do Hexerei (mahogany/willow/witch hazel woodcutter) sai do pack: o grupo usa o Chisel e o
// cortador de pedra. O mod "consertos" pula a montagem das receitas dela (~35 s a cada mundo aberto);
// aqui some a receita de fabricar a serra. O resto do Hexerei continua igual.
ServerEvents.recipes(event => {
  event.remove({ output: /^hexerei:.*_woodcutter$/ })
})
