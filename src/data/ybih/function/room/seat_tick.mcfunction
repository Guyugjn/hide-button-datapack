# 仅由有效等待室标记调度；消费右键记录，空闲座位不执行挂载逻辑。
execute as @e[type=minecraft:interaction,tag=ybih_seat_click,distance=..10] at @s if data entity @s interaction run function ybih:room/seat_click
