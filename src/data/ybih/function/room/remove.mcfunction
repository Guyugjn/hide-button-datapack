# 执行者和位置均为当前退役大厅标记；集合点缺失或玩家仍滞留时保留地板。
execute unless entity @s[tag=ybih_chunk_ref] run function ybih:util/chunk_acquire
execute if entity @e[tag=ybih_center] as @a[distance=..16] run function ybih:room/evacuate
# 自比对检查完整清理范围可读，避免 fill 失败后仍删除大厅标记。
execute if entity @e[tag=ybih_center] unless entity @a[distance=..16] if blocks ~-7 ~-1 ~-7 ~7 ~8 ~7 ~-7 ~-1 ~-7 all run function ybih:room/clear_blocks
