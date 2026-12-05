# ybih:room/sparkle —— 天窗下飘一缕微光（执行位置是房间标记）。
# 节拍在这里复位，等于「每 2 秒一次」由这一个数字决定

scoreboard players set #room_timer ybih.config 2
particle minecraft:end_rod ~ ~4.25 ~ 1.25 0.15 1.25 0.01 5 normal @a[tag=ybih_player,tag=!ybih_current,distance=..12]
