# ybih:button/confirm_place_ok —— 确认藏匿：计数、清空其余按钮、推进回合

# 确认延用登记时的区块引用，不重复申请。
# 这个按钮能吃几份分：除物主以外的人都可能来按，所以份数 = 参与者总数 - 1。
# 分值挂在按钮自己身上（ybih.value），场上每个按钮各算各的，互不影响。
# 物主自己按不给分，所以这个数字正好等于能从这个按钮上拿分的次数。
# 这一段必须排在摘掉 ybih_pending 之前 —— 那是本回合唯一能选中这个按钮的标签
scoreboard players operation @e[tag=ybih_pending,tag=ybih_pending_pick] ybih.value = #player_count ybih.config
scoreboard players remove @e[tag=ybih_pending,tag=ybih_pending_pick] ybih.value 1
scoreboard players set @e[tag=ybih_pending,tag=ybih_pending_pick] ybih.hit 0
tag @e[tag=ybih_pending,tag=ybih_pending_pick] remove ybih_pending
tag @e[tag=ybih_pending_pick] remove ybih_pending_pick
scoreboard players add #button_count ybih.config 1
scoreboard players set @s ybih.placed 1
scoreboard players set @s ybih.turn 1
clear @s #minecraft:buttons
execute at @s run playsound minecraft:block.note_block.xylophone player @s ~ ~ ~ 0.55 1.32
tellraw @a [{{SEL_S}}@s{{SEL_E}},{{TXT_S}} 已藏好按钮{{TXT_M}}green{{TXT_E}}]
function ybih:game/turn_advance
