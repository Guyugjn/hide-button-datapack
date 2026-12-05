# Java 会把坐着离线的载具存进玩家 NBT，拆房后重连仍能恢复该盔甲架。
# 已撤离、又找不到同位交互区的坐标才可删除；不可让尚未疏散的人从半空掉下。
execute as @e[type=minecraft:armor_stand,tag=ybih_seat_mount] at @s unless entity @e[type=minecraft:interaction,tag=ybih_seat_click,distance=..0.4] run function ybih:room/seat_sweep_one
