# ybih:button/check_hider —— 核对当前藏匿者的局次、编号和阶段
scoreboard players set #valid_hider ybih.config 0
execute if score #state ybih.config matches 2 if score #hider_ready ybih.config matches 1 if entity @s[tag=ybih_player,tag=ybih_current,scores={ybih.id=1..}] if score @s ybih.era = #era ybih.config if score @s ybih.id = #hide_id ybih.config unless score @s ybih.placed matches 1 run scoreboard players set #valid_hider ybih.config 1
