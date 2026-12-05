# 旧集合点交出强加载票之前，为可见的旧大厅补登记引用。
execute as @e[type=armor_stand,tag=ybih_room,tag=!ybih_chunk_ref] at @s run function ybih:util/chunk_acquire
execute as @e[type=armor_stand,tag=ybih_center,tag=ybih_chunk_ref] at @s run function ybih:util/chunk_release
kill @e[type=armor_stand,tag=ybih_center]
tag @e[type=armor_stand,tag=ybih_center_candidate,distance=..0.1,limit=1] add ybih_center
tag @e[type=armor_stand,tag=ybih_center_candidate,distance=..0.1,limit=1] remove ybih_center_candidate
playsound minecraft:block.beacon.activate player @s ~ ~ ~ 1 1.4
tellraw @s {{TXT_S}}[你的按钮我来藏] 集合点已设置在当前位置{{TXT_M}}green{{TXT_E}}
execute if score #border_on ybih.config matches 1 run tellraw @s {{TXT_S}}活动边界开着：中心会在开局时跟到这个新位置，尺寸不合适就回书里重新选个半径{{TXT_M}}yellow{{TXT_E}}
