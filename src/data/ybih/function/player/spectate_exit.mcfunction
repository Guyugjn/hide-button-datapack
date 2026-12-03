# 交还旧局观战身份，不影响本包当前围观所发的夜视。
execute if entity @s[tag=ybih_spect_nv,tag=!ybih_show_nv] run effect clear @s minecraft:night_vision
tag @s remove ybih_spect_nv
tag @s remove ybih_spec_once
scoreboard players reset @s ybih.spec_era
function ybih:player/restore_gamemode
