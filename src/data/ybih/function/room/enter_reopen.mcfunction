# ybih:room/enter_reopen —— 已经在房里的人：只重开点击通道，不重复发送门提示
# 与 room/enter 的区别是这里不传送、不播提示音、也不重发棋子书：
# 每轮换人都会重开一次通道，走 enter 会把人从座位上拎起来、提示与书一起刷屏

# 补记尚未登记的房内玩家，使后续拆房仍可处理他们的离线撤离。
scoreboard players operation @s ybih.ttt = #room_gen ybih.config
tag @s add ybih_room_pending
tag @s remove ybih_room_warned
scoreboard players set @s ybih.trigger 0
scoreboard players enable @s ybih.trigger
