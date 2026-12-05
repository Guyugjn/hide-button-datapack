# ybih:room/register —— 记录大厅代次，重连时据此判断是否需要撤离。
scoreboard players operation @s ybih.room_gen = #room_gen ybih.config
tag @s add ybih_room_pending
tag @s remove ybih_room_warned
