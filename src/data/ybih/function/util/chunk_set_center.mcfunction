execute as @e[type=armor_stand,tag=ybih_center_candidate,distance=..0.1,limit=1] at @s run function ybih:util/chunk_acquire
execute unless entity @e[type=armor_stand,tag=ybih_center_candidate,tag=ybih_chunk_ref,distance=..0.1] run tellraw @s {{TXT_S}}无法保持新区块加载，未更换集合点{{TXT_M}}red{{TXT_E}}
kill @e[type=armor_stand,tag=ybih_center_candidate,tag=!ybih_chunk_ref,distance=..0.1]
execute if entity @e[type=armor_stand,tag=ybih_center_candidate,tag=ybih_chunk_ref,distance=..0.1] run function ybih:util/chunk_commit_center
