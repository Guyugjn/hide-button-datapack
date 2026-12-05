# ybih:util/build_wait_room —— 在集合点正上方建造暖木休息站。
# 先撤离旧大厅；仍有玩家滞留时不覆盖。基准层必须为实心地板。
function ybih:util/remove_wait_room
scoreboard players set #room_built ybih.config 0
execute unless entity @e[tag=ybih_room] at @e[tag=ybih_center,limit=1] store success score #room_built ybih.config run summon armor_stand ~ {{WAIT_ROOM_Y}} ~ {Tags:["ybih_room"],Marker:1b,Invisible:1b,NoGravity:1b,Invulnerable:1b}
execute if score #room_built ybih.config matches 1 run scoreboard players add #room_gen ybih.config 1
execute if score #room_built ybih.config matches 1 as @e[type=armor_stand,tag=ybih_room,tag=!ybih_room_retiring,limit=1] at @s run function ybih:util/chunk_acquire
execute if score #room_built ybih.config matches 1 at @e[tag=ybih_room,tag=!ybih_room_retiring,limit=1] run function ybih:room/build
