# ybih:room/gather —— 在已建成的等待室标记处处理一批入场
# 已经在房里的人只重开通道。新到者先全部落位分席，再用同一份名单发通知。
tag @a[tag=ybih_room_entered] remove ybih_room_entered
execute as @a[tag=ybih_player,tag=!ybih_current,distance=..12] run function ybih:room/enter_reopen
execute as @a[tag=ybih_player,tag=!ybih_current,distance=12..] unless entity @s[distance=..12] run function ybih:room/enter
execute if entity @a[tag=ybih_room_entered,distance=..12] run function ybih:room/ttt_roster_snapshot
execute as @a[tag=ybih_room_entered,distance=..12] run function ybih:room/enter_finish
tag @a[tag=ybih_room_entered] remove ybih_room_entered
