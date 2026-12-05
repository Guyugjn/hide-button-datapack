# ybih:turn/gather —— 藏匿者回到集合点再领按钮，其余参与者送进等待室

execute as @a[tag=ybih_current,tag=ybih_player] if score @s ybih.era = #era ybih.config if score @s ybih.id = #hide_id ybih.config run function ybih:turn/send_hider
# 验证房间基准格已建好；同一批入场沿用这次定位。
execute at @e[tag=ybih_room,tag=!ybih_room_retiring,limit=1] if block ~ ~1 ~ minecraft:{{WAIT_ROOM_CARPET}} run function ybih:room/gather
title @a[tag=ybih_current] title {{TXT_S}}轮到你了{{TXT_M}}gold{{TXT_E}}
title @a[tag=ybih_current] subtitle {{TXT_S}}藏好你的按钮{{TXT_E}}
execute as @a[tag=ybih_player,tag=ybih_current] at @s run playsound minecraft:block.note_block.chime player @s ~ ~ ~ 0.5 1.12
