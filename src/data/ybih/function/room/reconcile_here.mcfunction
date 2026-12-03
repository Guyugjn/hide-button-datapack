# ybih:room/reconcile_here —— 执行位置是同代房间标记
# 已自行离开或被阶段切换传送的玩家无需重复传送。
execute unless entity @s[distance=..16] run function ybih:room/clear_pending
# 只有藏匿阶段的本局参与者可以继续留在有效房间内。
execute if entity @s[tag=ybih_room_pending,tag=ybih_player] if score #state ybih.config matches 2 if score @s ybih.era = #era ybih.config if block ~ ~ ~ minecraft:{{WAIT_ROOM_CARPET}} run scoreboard players set #room_keep ybih.config 1
execute if score #room_keep ybih.config matches 1 unless score @s ybih.tstate matches 0.. run function ybih:room/ttt_init
