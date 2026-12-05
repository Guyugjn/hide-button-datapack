# ybih:room/reconcile —— 持有房间撤离凭据的在线玩家，已定位到本人
scoreboard players set #room_keep ybih.config 0
execute if score @s ybih.room_gen = #room_gen ybih.config at @e[tag=ybih_room,tag=!ybih_room_retiring,limit=1] run function ybih:room/reconcile_here
execute if entity @s[tag=ybih_room_pending] if score #room_keep ybih.config matches 0 run function ybih:room/evacuate
