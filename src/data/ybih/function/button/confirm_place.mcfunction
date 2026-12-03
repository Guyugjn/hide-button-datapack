# ybih:button/confirm_place —— 确认藏匿：材质属于本包清单才计入
# 认不出的材质（多半是地图自带的按钮）不计入 #button_count，否则本轮会因为
# 那个按钮永远按不掉而跑满搜寻时间

function ybih:button/check_hider
execute if score #valid_hider ybih.config matches 1 run function ybih:button/pick_pending
execute unless score #valid_hider ybih.config matches 1 run tellraw @s {{TXT_S}}只有正在藏匿的玩家能确认{{TXT_M}}red{{TXT_E}}
execute if score #valid_hider ybih.config matches 1 unless score #pending_picks ybih.config matches 1 run tellraw @s {{TXT_S}}无法唯一确认你的待确认按钮{{TXT_M}}red{{TXT_E}}
execute if score #valid_hider ybih.config matches 1 if score #pending_picks ybih.config matches 1 unless entity @e[tag=ybih_pending_pick,tag=ybih_unknown] run function ybih:button/confirm_place_ok
execute if score #valid_hider ybih.config matches 1 if entity @e[tag=ybih_pending_pick,tag=ybih_unknown] run function ybih:button/reject_unknown
