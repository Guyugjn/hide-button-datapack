# ybih:game/enter_searching_run —— 搜寻阶段初始化

scoreboard players set #state ybih.config 3
scoreboard players operation #timer ybih.config = #search_time ybih.config
scoreboard players operation #hint_timer ybih.config = #hint_period ybih.config
scoreboard players set #actionbar_timer ybih.config 20

# 残局门槛：搜寻剩余时间降到这个值时，提示开始减半并补报方位（见 hint_all / hint_one）。
# 取总时长的三分之一 —— 最后三分之一才是「快要结束了，得收敛」的那段
scoreboard players operation #late_from ybih.config = #search_time ybih.config
scoreboard players operation #late_from ybih.config /= #c3 ybih.config
# 上一秒的「没被找到的按钮数」置 -1：保底窗口关闭的播报靠「1.. → 0」这个转折来抓，
# 开局先给一个不可能的负数，免得搜寻刚开场那一次比较就误报
scoreboard players set #unfound_prev ybih.config -1

# 同一节点既覆盖在线玩家，也由 on_join 为错过该节点的玩家补做一次。
execute as @a[tag=ybih_player] if score @s ybih.era = #era ybih.config run function ybih:player/enter_search_role

execute if score #mode ybih.config matches 1 run function ybih:game/enter_searching_classic
execute if score #mode ybih.config matches 2 run function ybih:game/enter_searching_rotate

# 先算一次局势统计，Boss 栏第一秒就有数可显示（bar_update 在下面读它）。
# 必须排在分派之后：enter_searching_classic 可能因为场上没有按钮而当场收官，
# 那种情况不必再数一遍
execute if score #state ybih.config matches 3 run function ybih:game/dynamic_prepare
execute if score #state ybih.config matches 3 run function ybih:game/points_count

# 最后一位确认藏匿时直接落到这里，同样不经过每秒循环
execute if score #state ybih.config matches 3 run function ybih:game/bar_update
execute if score #state ybih.config matches 3 as @a[tag=ybih_player] if score @s ybih.era = #era ybih.config if score @s ybih.seek_round = #round ybih.config at @s run playsound minecraft:block.note_block.bell player @s ~ ~ ~ 0.55 1.25
