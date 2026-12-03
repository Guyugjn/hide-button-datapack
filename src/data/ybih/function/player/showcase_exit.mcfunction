# 清理当前玩家的围观夜视，交还围观接管的模式。
execute unless entity @s[tag=ybih_spect_nv] run effect clear @s minecraft:night_vision
tag @s remove ybih_show_nv
scoreboard players reset @s ybih.show_epoch
function ybih:player/restore_gamemode_keep
