# ybih:player/clear_buff —— 撤掉对局保险给的状态效果

effect clear @s minecraft:resistance
effect clear @s minecraft:saturation
tag @s remove ybih_buffed
scoreboard players reset @s ybih.buff_epoch
