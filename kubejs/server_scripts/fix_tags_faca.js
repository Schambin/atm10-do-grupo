// O Blueprint (exigido pelo Personality) poe #farmersdelight:tools/knives dentro de c:tools/knife,
// e o script do ATM poe o caminho contrario. O ciclo derrubava 41 tags, entre elas as de
// encantamento de espada e arma. Fica so o sentido do ATM.
ServerEvents.tags('item', event => {
    event.remove('c:tools/knife', '#farmersdelight:tools/knives')
})
