# 执行者是持有标记，执行位置是标记所在维度和区块。
scoreboard players set #chunk_added ybih.config 0
scoreboard players set #chunk_present ybih.config 0
execute store success score #chunk_added ybih.config run forceload add ~ ~
execute if score #chunk_added ybih.config matches 1 run tag @s add ybih_chunk_owned
execute if score #chunk_added ybih.config matches 1 run tag @s add ybih_chunk_ref
execute if score #chunk_added ybih.config matches 0 store success score #chunk_present ybih.config run forceload query ~ ~
execute if score #chunk_added ybih.config matches 0 if score #chunk_present ybih.config matches 1 run tag @s add ybih_chunk_ref
