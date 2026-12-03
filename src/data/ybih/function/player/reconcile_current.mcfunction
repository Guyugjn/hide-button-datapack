# 撤销不再属于当前藏匿者的凭据；仅轮流模式在搜寻期保留该身份。
execute unless score #state ybih.config matches 2..3 run function ybih:game/current_clear
execute if entity @s[tag=ybih_current] if score #state ybih.config matches 3 unless score #mode ybih.config matches 2 run function ybih:game/current_clear
execute if entity @s[tag=ybih_current] unless entity @s[tag=ybih_player,scores={ybih.id=1..}] run function ybih:game/current_clear
execute if entity @s[tag=ybih_current] unless score @s ybih.era = #era ybih.config run function ybih:game/current_clear
execute if entity @s[tag=ybih_current] unless score @s ybih.id = #hide_id ybih.config run function ybih:game/current_clear
