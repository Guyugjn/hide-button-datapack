# 执行者是交互区。切到点击者时保留此位置，确保选中的是被点的座位。
scoreboard players set #seat_taken ybih.config 0
execute as @e[type=minecraft:armor_stand,tag=ybih_seat_mount,distance=..0.4] on passengers run scoreboard players set #seat_taken ybih.config 1
execute if score #state ybih.config matches 2 if score #seat_taken ybih.config matches 0 if block ~ ~ ~ minecraft:spruce_stairs on target if entity @s[type=minecraft:player,tag=ybih_player,tag=ybih_room_pending,tag=!ybih_current,gamemode=!spectator,distance=..5] if score @s ybih.era = #era ybih.config if score @s ybih.room_gen = #room_gen ybih.config run ride @s mount @e[type=minecraft:armor_stand,tag=ybih_seat_mount,distance=..0.4,sort=nearest,limit=1]
# 即使坐下失败也消费本次点击，避免后来自动把人拉回座位。
data remove entity @s interaction
