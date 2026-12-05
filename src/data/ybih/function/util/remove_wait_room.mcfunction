# ybih:util/remove_wait_room —— 将已加载的等待室标记为退役并尝试拆除。

# 在线且已离开当前房间的人不必重复传送；离线玩家留到重连再核对。
execute at @e[tag=ybih_room,tag=!ybih_room_retiring,limit=1] as @a[tag=ybih_room_pending] if score @s ybih.room_gen = #room_gen ybih.config unless entity @s[distance=..16] run function ybih:room/clear_pending
# 先关闭准入，再尝试疏散在线玩家。
tag @e[type=armor_stand,tag=ybih_room] add ybih_room_retiring
execute as @e[type=armor_stand,tag=ybih_room,tag=ybih_room_retiring] at @s run function ybih:room/remove
