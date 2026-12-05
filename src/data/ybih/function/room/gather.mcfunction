# ybih:room/gather —— 在已建成的等待室标记处处理一批入场
# 已在大厅的玩家只更新凭据，不传送、不重复播放入场提示。
execute as @a[tag=ybih_player,tag=!ybih_current,distance=..12] run function ybih:room/register
execute as @a[tag=ybih_player,tag=!ybih_current] unless entity @s[distance=..12] run function ybih:room/enter
function ybih:room/info
