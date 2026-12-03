# 按当前游戏模式记录；调用方不应为旁观模式记录默认值。
function ybih:player/forget_gamemode
execute if entity @s[gamemode=survival] run tag @s add ybih_gm_survival
execute if entity @s[gamemode=creative] run tag @s add ybih_gm_creative
execute if entity @s[gamemode=adventure] run tag @s add ybih_gm_adventure
