// This File has been authored by AllTheMods Staff, or a Community contributor for use in AllTheMods - AllTheMods 10.
// As all AllTheMods packs are licensed under All Rights Reserved, this file is not allowed to be used in any public packs not released by the AllTheMods Team, without explicit permission.

ServerEvents.recipes(allthemods => {

    // lote (otimização 11/12): um remove só (eram 20 varreduras)
    allthemods.remove({or: [{id: 'mekmm:scrap'}, {id: 'mekmm:compressing/scrap_box'}, {id: 'mekmm:empty_crystal'}, {id: 'mekmm:nucleosynthesizing/uu_matter'}, {id: 'mekmm:ambient_gas_collector'}, {id: 'mekmm:reaction/empty_crystal'}, {id: 'mekmm:oxidizing/uu_matter'}, {id: 'mekmm:compressing/author_doll'}, {id: /mekmm:.*replicat.*/}, {id: /mekmm:.*recycl.*/}, {id: /mekmm:.*planting.*/}, {id: 'mekmm:cnc_lathe'}, {id: /mekmm:.*lathing.*/}, {id: /mekmm:.*rolling_mill.*/}, {type: 'mekmm:recycling'}, {id: /mekmm:compat\/appflux.*/}, {id: /mekmm:compat\/advanced_ae.*/}, {id: /mekmm:compat\/ae2.*/}, {id: /mekmm:compat\/extendedae.*/}, {id: /mekmm:compat\/megacells.*/}]})




    // add CNC stamper recipes for gears, plates and rods for ores listed in @alltheores
    const gear_metals = [
        "aluminum",
        "lead",
        "nickel",
        "osmium",
        "platinum",
        "silver",
        "tin",
        "uranium",
        "zinc",
        "iridium",
        "steel",
        "invar",
        "electrum",
        "bronze",
        "brass",
        "enderium",
        "lumium",
        "signalum",
        "constantan",
        "copper",
        "iron",
        "gold",
        "netherite"
    ]
    gear_metals.forEach(metal => {
        allthemods.custom({
            type: "mekmm:stamper",
            input: { tag: `c:ingots/${metal}`, count: 4 },
            mold: { item: "immersiveengineering:mold_gear" },
            output: { id: `alltheores:${metal}_gear`, count: 1 }
        })
    })
    allthemods.custom({
        type: "mekmm:stamper",
        input: { tag: `c:gems/diamond`, count: 4 },
        mold: { item: "immersiveengineering:mold_gear" },
        output: { id: `alltheores:diamond_gear`, count: 1 }
    })

    const plate_metals = [
        "osmium",
        "platinum",
        "tin",
        "zinc",
        "iridium",
        "invar",
        "bronze",
        "brass",
        "enderium",
        "lumium",
        "signalum",
        "netherite"
    ]
    plate_metals.forEach(metal => {
        allthemods.custom({
            type: "mekmm:stamper",
            input: { tag: `c:ingots/${metal}`, count: 1 },
            mold: { item: "immersiveengineering:mold_plate" },
            output: { id: `alltheores:${metal}_plate`, count: 1 }
        })
    })
    allthemods.custom({
        type: "mekmm:stamper",
        input: { tag: `c:gems/diamond`, count: 1 },
        mold: { item: "immersiveengineering:mold_plate" },
        output: { id: `alltheores:diamond_plate`, count: 1 }
    })

    const rod_metals = [
        "lead",
        "nickel",
        "osmium",
        "platinum",
        "silver",
        "tin",
        "uranium",
        "zinc",
        "iridium",
        "invar",
        "electrum",
        "bronze",
        "brass",
        "enderium",
        "lumium",
        "signalum",
        "constantan",
        "copper",
        "gold",
    ]
    rod_metals.forEach(metal => {
        allthemods.custom({
            type: "mekmm:stamper",
            input: { tag: `c:ingots/${metal}`, count: 1 },
            mold: { item: "immersiveengineering:mold_rod" },
            output: { id: `alltheores:${metal}_rod`, count: 2 }
        })
    })
    allthemods.custom({
        type: "mekmm:stamper",
        input: { tag: `c:gems/diamond`, count: 1 },
        mold: { item: "immersiveengineering:mold_rod" },
        output: { id: `alltheores:diamond_rod`, count: 2 }
    })
})

// This File has been authored by AllTheMods Staff, or a Community contributor for use in AllTheMods - AllTheMods 10.
// As all AllTheMods packs are licensed under All Rights Reserved, this file is not allowed to be used in any public packs not released by the AllTheMods Team, without explicit permission.