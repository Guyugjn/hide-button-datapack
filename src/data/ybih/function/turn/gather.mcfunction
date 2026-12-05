# ybih:turn/gather —— 藏匿者回到中心点，其余参与者送进高空等待室

execute if entity @e[tag=ybih_center] as @a[tag=ybih_current] run tp @s @e[tag=ybih_center,limit=1]
# 验证房间基准格已建好；同一批入场沿用这次定位。
execute at @e[tag=ybih_room,tag=!ybih_room_retiring,limit=1] if block ~ ~1 ~ minecraft:{{WAIT_ROOM_CARPET}} run function ybih:room/gather
title @a[tag=ybih_current] title {{TXT_S}}轮到你了{{TXT_M}}gold{{TXT_E}}
title @a[tag=ybih_current] subtitle {{TXT_S}}藏好你的按钮{{TXT_E}}
execute as @a[tag=ybih_player,tag=ybih_current] at @s run playsound minecraft:block.note_block.chime player @s ~ ~ ~ 0.5 1.12
