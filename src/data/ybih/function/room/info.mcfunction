# ybih:room/info —— 从大厅标记位置刷新室内等待者的信息栏。

execute as @a[tag=ybih_player,tag=!ybih_current,distance=..12] run function ybih:room/info_one
