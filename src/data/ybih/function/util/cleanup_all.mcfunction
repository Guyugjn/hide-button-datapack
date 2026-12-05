# ybih:util/cleanup_all —— 清除所有对局实体、按钮方块与物品

# 升级时为可见的集合点补记共享引用；不认领旧版本或外部已经存在的票。
execute as @e[type=armor_stand,tag=ybih_center,tag=!ybih_chunk_ref] at @s run function ybih:util/chunk_acquire
# 所有方块在对应标记和区块引用仍有效时清理。
execute as @e[type=armor_stand,tag=ybih_pending] run function ybih:button/retract_pending
execute as @e[tag=ybih_showcase] at @s if block ~ ~ ~ #minecraft:buttons run setblock ~ ~ ~ air
function ybih:util/clear_placed_blocks
execute as @e[type=armor_stand,tag=ybih_chunk_ref,tag=!ybih_center,tag=!ybih_pending,tag=!ybih_room] at @s run function ybih:util/chunk_release
kill @e[tag=ybih_showcase]
kill @e[tag=ybih_button]
# 被按掉的按钮只剩一条记录，方块早就没了。换局、重置、重载都要连它一起收，
# 否则它会一直留在世界里等下一次围观，甚至被下一局的展示选中
kill @e[tag=ybih_ghost]
kill @e[tag=ybih_new,tag=!ybih_pending]
# 旧等待标记没有可靠的票据所有权，只删除标记。
kill @e[tag=ybih_wait]
scoreboard players set #button_count ybih.config 0
clear @a #minecraft:buttons
