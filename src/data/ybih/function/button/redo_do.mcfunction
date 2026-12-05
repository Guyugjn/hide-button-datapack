# ybih:button/redo_do —— 聊天栏点了【取消重放】：退回材质并收回按钮，可以重新找位置

function ybih:button/check_hider
execute if score #valid_hider ybih.config matches 1 run function ybih:button/pick_pending
execute unless score #valid_hider ybih.config matches 1 run tellraw @s {{TXT_S}}只有正在藏匿的玩家能重放{{TXT_M}}red{{TXT_E}}
execute if score #valid_hider ybih.config matches 1 unless score #pending_picks ybih.config matches 1 run tellraw @s {{TXT_S}}无法唯一确认你的待确认按钮{{TXT_M}}red{{TXT_E}}
execute if score #valid_hider ybih.config matches 1 if score #pending_picks ybih.config matches 1 run function ybih:button/refund_pending
execute if score #valid_hider ybih.config matches 1 if score #pending_picks ybih.config matches 1 run tellraw @s {{TXT_S}}请重新找个位置放下按钮{{TXT_M}}green{{TXT_E}}
execute if score #valid_hider ybih.config matches 1 if score #pending_picks ybih.config matches 1 at @s run playsound minecraft:block.note_block.bass player @s ~ ~ ~ 0.45 1.15
execute if score #valid_hider ybih.config matches 1 if score #pending_picks ybih.config matches 1 run scoreboard players enable @s ybih.trigger
execute if score #valid_hider ybih.config matches 1 as @e[tag=ybih_pending_pick] run function ybih:button/retract_pending
tag @e[tag=ybih_pending_pick] remove ybih_pending_pick
