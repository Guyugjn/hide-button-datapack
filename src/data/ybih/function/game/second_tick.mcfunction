# ybih:game/second_tick —— 每秒触发一次：推进计时、判定阶段、刷新显示

scoreboard players set #actionbar_timer ybih.config 20

execute if score #state ybih.config matches 1 run scoreboard players remove #timer ybih.config 1
execute if score #state ybih.config matches 2 if score #hider_ready ybih.config matches 1 run scoreboard players remove #hide_timer ybih.config 1
execute if score #state ybih.config matches 2 unless entity @a[tag=ybih_current] unless score #hider_ready ybih.config matches 1 run scoreboard players remove #hide_timer ybih.config 1
execute if score #state ybih.config matches 2 if score #hider_ready ybih.config matches 0 as @a[tag=ybih_current,tag=ybih_player] if score @s ybih.era = #era ybih.config if score @s ybih.id = #hide_id ybih.config run function ybih:turn/send_hider
execute if score #state ybih.config matches 3 run scoreboard players remove #timer ybih.config 1
execute if score #state ybih.config matches 3 unless score #hint_period ybih.config matches 99999 run scoreboard players remove #hint_timer ybih.config 1

# 只在刚递减到 3、2、1 秒时提示；放在阶段判定前，避免同一秒提醒新阶段。
execute if score #state ybih.config matches 2 if score #hider_ready ybih.config matches 1 if score #hide_timer ybih.config matches 1..3 as @a[tag=ybih_current,tag=ybih_player] if score @s ybih.era = #era ybih.config at @s run playsound minecraft:block.note_block.hat player @s ~ ~ ~ 0.35 1.15
execute if score #state ybih.config matches 3 if score #timer ybih.config matches 1..3 as @a[tag=ybih_player,gamemode=!spectator] if score @s ybih.era = #era ybih.config if score @s ybih.seek_round = #round ybih.config at @s run playsound minecraft:block.note_block.hat player @s ~ ~ ~ 0.35 1.35

function ybih:game/action_hint

# 局势统计要排在 bar_update 之前：Boss 栏的搜寻态标题里带着剩余总分
execute if score #state ybih.config matches 3 run function ybih:game/points_count

execute if score #state ybih.config matches 3 unless score #hint_period ybih.config matches 99999 if score #hint_timer ybih.config matches ..0 run function ybih:game/hint_all
execute if score #state ybih.config matches 1 if score #timer ybih.config matches ..0 run function ybih:game/enter_turn
execute if score #state ybih.config matches 2 if score #hide_timer ybih.config matches ..0 if score #hider_ready ybih.config matches 1 run function ybih:game/turn_timeout
execute if score #state ybih.config matches 2 if score #hide_timer ybih.config matches ..0 if score #hider_ready ybih.config matches 0 unless entity @a[tag=ybih_current] run function ybih:game/turn_timeout
execute if score #state ybih.config matches 3 if score #timer ybih.config matches ..0 run function ybih:game/end_round

# 阶段判定之后再刷 Boss 栏，切换阶段时标题不会慢一拍
execute if score #state ybih.config matches 1..3 run function ybih:game/bar_update

# 搜寻阶段别把重连回来的人关在等待室里
execute if score #state ybih.config matches 3 as @a[tag=ybih_player,tag=!ybih_current] run function ybih:player/leave_room

# 等待室：刷房里那几行的信息栏、按节拍撒粒子。只有藏匿阶段房里才有人；
# 房内没人时 room/second_tick 自带的两条守卫会落空，不进任何遍历
execute if score #state ybih.config matches 2 run function ybih:room/second_tick
