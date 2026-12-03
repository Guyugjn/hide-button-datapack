# ybih:game/showcase_end —— 围观结束：放开钉住的区块，收掉场上的按钮，恢复参与者的游戏模式
# 这一条同时收掉两类方块：本来就插在场上、分还没被拿完的，和围观期间按记录临时摆回去的。
# 被按掉的那些标记（ybih_ghost）连同记录一起在这里终结

# 先清方块，再释放强加载；标记消失之前必须放开区块
execute as @e[tag=ybih_showcase] at @s if block ~ ~ ~ #minecraft:buttons run setblock ~ ~ ~ air
execute as @e[tag=ybih_showcase,tag=ybih_chunk_ref] at @s run function ybih:util/chunk_release
kill @e[tag=ybih_showcase]
execute as @a[tag=ybih_show_owner] run function ybih:game/showcase_glow_clear
execute as @a[tag=ybih_show_nv] run function ybih:player/showcase_exit
execute as @a[tag=ybih_player,gamemode=spectator] if score @s ybih.era = #era ybih.config run function ybih:player/restore_gamemode_keep
# 定格计时归零：围观收尾的那一 tick showcase_tick 还在递减它，
# 留着非零值会让下个阶段的 tick 继续拿它当判据
scoreboard players set #freeze ybih.config 0
tellraw @a {{TXT_S}}围观结束{{TXT_M}}gray{{TXT_E}}
function ybih:game/end_round_finish
