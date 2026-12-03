# ybih:player/idle_state —— 空闲态：摘掉对局标签
# 本代保护继续由 buff_guard 维持，过期身份与效果由 on_join 回收。
#
# 这里额外兜住「整局结束时不在线」的人：他的旁观模式与 ybih_gm_* 记录一起进了存档，
# 而收尾点用的全是 @a，够不到他。凭据一并用掉，免得日后再把他拽回旧模式

function ybih:player/restore_gamemode
execute if entity @s[tag=ybih_player] run function ybih:player/leave_game
