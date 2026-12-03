# ybih:button/pick_pending —— 仅在当前藏匿者恰有一枚有效待确认按钮时选中它
tag @e[tag=ybih_pending_pick] remove ybih_pending_pick
scoreboard players set #pending_picks ybih.config 0
execute as @e[type=armor_stand,tag=ybih_pending,tag=ybih_chunk_ref,tag=!ybih_chunk_retract] if score @s ybih.era = #era ybih.config if score @s ybih.t_epoch = #round ybih.config if score @s ybih.owner_id = #hide_id ybih.config run tag @s add ybih_pending_pick
execute as @e[tag=ybih_pending_pick] run scoreboard players add #pending_picks ybih.config 1
execute unless score #pending_picks ybih.config matches 1 run tag @e[tag=ybih_pending_pick] remove ybih_pending_pick
