# ybih:room/second_tick —— 藏匿阶段每秒刷新等候进度与大厅氛围。

# 房里没人就把粒子节拍归零，下一位进来时立刻能看到第一缕
execute at @e[tag=ybih_room,tag=!ybih_room_retiring,limit=1] unless entity @a[tag=ybih_player,tag=!ybih_current,distance=..12] run scoreboard players set #room_timer ybih.config 0
# 有人在房里才刷信息栏
execute at @e[tag=ybih_room,tag=!ybih_room_retiring,limit=1] if entity @a[tag=ybih_player,tag=!ybih_current,distance=..12] run function ybih:room/info
# 粒子每 2 秒一次，只在有人在房里时放
execute if score #room_timer ybih.config matches 1.. run scoreboard players remove #room_timer ybih.config 1
execute if score #room_timer ybih.config matches 0 at @e[tag=ybih_room,tag=!ybih_room_retiring,limit=1] if entity @a[tag=ybih_player,tag=!ybih_current,distance=..12] run function ybih:room/sparkle
