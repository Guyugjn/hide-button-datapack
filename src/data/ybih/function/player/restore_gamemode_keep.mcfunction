# 仅交还由本包改成的旁观模式，保留本局模式记录。
execute if entity @s[gamemode=spectator,tag=ybih_gm_creative] run gamemode creative @s
execute if entity @s[gamemode=spectator,tag=ybih_gm_survival] run gamemode survival @s
execute if entity @s[gamemode=spectator,tag=ybih_gm_adventure] run gamemode adventure @s
