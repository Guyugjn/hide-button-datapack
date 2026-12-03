# 只保留当前局、当前展示按钮的物主高亮。
execute unless score #state ybih.config matches 4 run function ybih:game/showcase_glow_clear
execute if entity @s[tag=ybih_show_owner] unless entity @s[tag=ybih_player,scores={ybih.id=1..}] run function ybih:game/showcase_glow_clear
execute if entity @s[tag=ybih_show_owner] unless score @s ybih.era = #era ybih.config run function ybih:game/showcase_glow_clear
execute if entity @s[tag=ybih_show_owner] unless score @s ybih.id = #show_owner ybih.config run function ybih:game/showcase_glow_clear
execute if entity @s[tag=ybih_show_owner] unless score @s ybih.glow_bid = #show_bid ybih.config run function ybih:game/showcase_glow_clear
