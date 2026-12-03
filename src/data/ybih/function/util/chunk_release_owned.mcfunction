# 数据读取将缩放结果向下取整；负坐标与原版区块边界一致。
execute store result score #chunk_x ybih.config run data get entity @s Pos[0] 0.0625
execute store result score #chunk_z ybih.config run data get entity @s Pos[2] 0.0625
scoreboard players set #chunk_transfer ybih.config 0
execute as @e[type=armor_stand,tag=ybih_chunk_ref,distance=0..] if score #chunk_transfer ybih.config matches 0 run function ybih:util/chunk_match
execute if score #chunk_transfer ybih.config matches 0 run forceload remove ~ ~
tag @s remove ybih_chunk_owned
