function null_presence:core/hard_spawn_days_guard
function null_presence:core/spawn_days_gate
execute unless score #spawn_days_ok null.tmp matches 1 run scoreboard players set #feature_day_gate null.tmp 0
execute if score #spawn_days_ok null.tmp matches 1 run scoreboard players set #feature_day_gate null.tmp 1
scoreboard players set #f0 null.tmp 1
# Fog-inspired layer.
# Original implementation inspired by From The Fog-style pacing: ghost doors, lurking silhouettes,
# stalking pressure and fourth-wall messages. No external code/assets copied.
execute if score #f0 null.tmp matches 1 unless score #fog_mechanics null.config matches 1 run scoreboard players set #f0 null.tmp 0

# Initialise timers/counters if a world loads from an older save.
execute if score #f0 null.tmp matches 1 run execute unless score #ghost_door_cd null.timer = #ghost_door_cd null.timer run scoreboard players set #ghost_door_cd null.timer 4500
execute if score #f0 null.tmp matches 1 run execute unless score #lurking_cd null.timer = #lurking_cd null.timer run scoreboard players set #lurking_cd null.timer 4500
execute if score #f0 null.tmp matches 1 run execute unless score #wake_up_cd null.timer = #wake_up_cd null.timer run scoreboard players set #wake_up_cd null.timer 45000
execute if score #f0 null.tmp matches 1 run execute unless score #fog_event_count null.timer = #fog_event_count null.timer run scoreboard players set #fog_event_count null.timer 0
execute if score #f0 null.tmp matches 1 run execute unless score #ghost_door_count null.timer = #ghost_door_count null.timer run scoreboard players set #ghost_door_count null.timer 0
execute if score #f0 null.tmp matches 1 run execute unless score #lurking_count null.timer = #lurking_count null.timer run scoreboard players set #lurking_count null.timer 0
execute if score #f0 null.tmp matches 1 run execute unless score #wake_up_count null.timer = #wake_up_count null.timer run scoreboard players set #wake_up_count null.timer 0
execute if score #f0 null.tmp matches 1 run execute unless score #fog_sighting_cd null.timer = #fog_sighting_cd null.timer run scoreboard players set #fog_sighting_cd null.timer 3500
execute if score #f0 null.tmp matches 1 run execute unless score #fog_sign_cd null.timer = #fog_sign_cd null.timer run scoreboard players set #fog_sign_cd null.timer 120000
execute if score #f0 null.tmp matches 1 run execute unless score #fog_sighting_count null.timer = #fog_sighting_count null.timer run scoreboard players set #fog_sighting_count null.timer 0
execute if score #f0 null.tmp matches 1 run execute unless score #fog_sign_count null.timer = #fog_sign_count null.timer run scoreboard players set #fog_sign_count null.timer 0

# Ghost doors: rare knocks/door sounds around the player. Non-destructive: it does not change blocks.
execute if score #f0 null.tmp matches 1 run execute if score #ghost_door_cd null.timer matches 1.. run scoreboard players remove #ghost_door_cd null.timer 1
execute if score #feature_day_gate null.tmp matches 1 if score #f0 null.tmp matches 1 run execute if score #ghost_door_cd null.timer matches 0 as @a[gamemode=!spectator,sort=random,limit=1] at @s run function null_presence:features/ghost_door_event
# Reinicio corrigido (o original so somava a base quando o sorteio dava 0): base 12000 + sorteio 0..24000 ticks.
execute if score #f0 null.tmp matches 1 run execute if score #ghost_door_cd null.timer matches 0 run execute store result score #fog_rnd null.tmp run random value 0..24000
execute if score #f0 null.tmp matches 1 run execute if score #ghost_door_cd null.timer matches 0 run scoreboard players add #fog_rnd null.tmp 12000
execute if score #f0 null.tmp matches 1 run execute if score #ghost_door_cd null.timer matches 0 run scoreboard players operation #ghost_door_cd null.timer = #fog_rnd null.tmp

# Lurking: when no Null is present, a distant watcher can appear in front of a player, then vanish normally when seen.
execute if score #f0 null.tmp matches 1 run execute unless entity @e[type=armor_stand,tag=null_main,limit=1] if score #lurking_cd null.timer matches 1.. run scoreboard players remove #lurking_cd null.timer 1
execute if score #feature_day_gate null.tmp matches 1 if score #f0 null.tmp matches 1 run execute unless entity @e[type=armor_stand,tag=null_main,limit=1] if score #lurking_cd null.timer matches 0 as @a[gamemode=!spectator,sort=random,limit=1] at @s run function null_presence:features/lurking_spawn
# Reinicio corrigido (o original so somava a base quando o sorteio dava 0): base 9000 + sorteio 0..24000 ticks.
execute if score #f0 null.tmp matches 1 run execute if score #lurking_cd null.timer matches 0 run execute store result score #fog_rnd null.tmp run random value 0..24000
execute if score #f0 null.tmp matches 1 run execute if score #lurking_cd null.timer matches 0 run scoreboard players add #fog_rnd null.tmp 9000
execute if score #f0 null.tmp matches 1 run execute if score #lurking_cd null.timer matches 0 run scoreboard players operation #lurking_cd null.timer = #fog_rnd null.tmp

# Fourth-wall / wake-up style message, rare and harmless.
execute if score #f0 null.tmp matches 1 run execute if score #wake_up_cd null.timer matches 1.. run scoreboard players remove #wake_up_cd null.timer 1
execute if score #feature_day_gate null.tmp matches 1 if score #f0 null.tmp matches 1 run execute if score #wake_up_cd null.timer matches 0 as @a[gamemode=!spectator,sort=random,limit=1] at @s run function null_presence:features/wake_up_event
# Reinicio corrigido (o original so somava a base quando o sorteio dava 0): base 80000 + sorteio 0..26000 ticks.
execute if score #f0 null.tmp matches 1 run execute if score #wake_up_cd null.timer matches 0 run execute store result score #fog_rnd null.tmp run random value 0..26000
execute if score #f0 null.tmp matches 1 run execute if score #wake_up_cd null.timer matches 0 run scoreboard players add #fog_rnd null.tmp 80000
execute if score #f0 null.tmp matches 1 run execute if score #wake_up_cd null.timer matches 0 run scoreboard players operation #wake_up_cd null.timer = #fog_rnd null.tmp

# Fog-sighting layer: harmless, silent horizon/peripheral appearances inspired by the same slow-burn stalking pattern.
execute if score #f0 null.tmp matches 1 run execute unless entity @e[type=armor_stand,tag=null_main,limit=1] if score #fog_sighting_cd null.timer matches 1.. run scoreboard players remove #fog_sighting_cd null.timer 1
execute if score #feature_day_gate null.tmp matches 1 if score #f0 null.tmp matches 1 run execute unless entity @e[type=armor_stand,tag=null_main,limit=1] if score #fog_sighting_cd null.timer matches 0 as @a[gamemode=!spectator,sort=random,limit=1] at @s run function null_presence:features/fog_sighting_spawn
# Reinicio corrigido (o original so somava a base quando o sorteio dava 0): base 9000 + sorteio 0..24000 ticks.
execute if score #f0 null.tmp matches 1 run execute if score #fog_sighting_cd null.timer matches 0 run execute store result score #fog_rnd null.tmp run random value 0..24000
execute if score #f0 null.tmp matches 1 run execute if score #fog_sighting_cd null.timer matches 0 run scoreboard players add #fog_rnd null.tmp 9000
execute if score #f0 null.tmp matches 1 run execute if score #fog_sighting_cd null.timer matches 0 run scoreboard players operation #fog_sighting_cd null.timer = #fog_rnd null.tmp

# Fog-sign layer: rare, non-audio evidence that Null has been nearby.
# Direct fog signs now have a long cooldown and do not use the broken chained-random reset.
execute if score #f0 null.tmp matches 1 run execute if score #fog_sign_cd null.timer matches 1.. run scoreboard players remove #fog_sign_cd null.timer 1
execute if score #feature_day_gate null.tmp matches 1 if score #f0 null.tmp matches 1 run execute if score #fog_sign_cd null.timer matches 0 as @a[gamemode=!spectator,sort=random,limit=1] at @s run function null_presence:features/fog_sign_event
execute if score #f0 null.tmp matches 1 run execute if score #fog_sign_cd null.timer matches 0 run scoreboard players set #fog_sign_cd null.timer 90000
execute if score #f0 null.tmp matches 1 run execute if score #fog_sign_cd null.timer matches 18000 run execute store result score #sign_extra null.tmp run random value 0..48000
execute if score #f0 null.tmp matches 1 run execute if score #fog_sign_cd null.timer matches 18000 run scoreboard players operation #fog_sign_cd null.timer += #sign_extra null.tmp

# Stalking pressure: staring is still the main mechanic, but standing too close now provokes a reaction.
execute if score #feature_day_gate null.tmp matches 1 if score #f0 null.tmp matches 1 run execute as @e[type=armor_stand,tag=null_main] at @s run function null_presence:features/stalker_reaction
