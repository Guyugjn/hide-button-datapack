# ybih:button/retract_pending —— 收回一个待确认的按钮：清掉方块再删除标记（以标记为执行者）

tag @s add ybih_chunk_retract
tag @s remove ybih_button
tag @s remove ybih_new
execute at @s if block ~ ~ ~ #minecraft:buttons run setblock ~ ~ ~ minecraft:air
scoreboard players set #chunk_retracted ybih.config 0
execute at @s store success score #chunk_retracted ybih.config run execute unless block ~ ~ ~ #minecraft:buttons
execute if score #chunk_retracted ybih.config matches 1 if entity @s[tag=ybih_chunk_ref] at @s run function ybih:util/chunk_release
execute if score #chunk_retracted ybih.config matches 1 run kill @s
