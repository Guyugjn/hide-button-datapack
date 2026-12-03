# ybih:game/showcase_start —— 进入围观阶段：把本局按钮摘出对局管理，全体转旁观
# 摘掉 ybih_button 之后，清场、保护、按下检测都不再管它们
# ybih_ghost 保留着不摘：它是「这个按钮的分已经被拿完」的判据，showcase_bar 要靠它换文案

scoreboard players set #state ybih.config 4
scoreboard players add #show_epoch ybih.config 1
scoreboard players set #show_bid ybih.config 0
scoreboard players set #show_idx ybih.config 0
scoreboard players set #show_timer ybih.config 1
scoreboard players set #v_clock ybih.config 0

# 先挂展示标签再摘对局标签：反过来的话第二轮就选不中它们了
execute as @e[tag=ybih_button] if score @s ybih.era = #era ybih.config run tag @s add ybih_showcase
execute as @e[tag=ybih_ghost] if score @s ybih.era = #era ybih.config run tag @s add ybih_showcase
execute as @e[tag=ybih_showcase] run tag @s remove ybih_button
# 出场顺序靠「还没展示过」来挑，这里先把可能残留的展示标记清掉
execute as @e[tag=ybih_showcase] run tag @s remove ybih_shown
execute as @e[tag=ybih_showing] run tag @s remove ybih_showing

# 分被拿完的按钮把方块摆回去，用的就是保护机制那套「按材质与朝向还原」。
# 只在那一格是空气时动手：万一玩家后来在旧位置放了别的方块，
# 覆盖上去、围观结束再清成空气，就等于平白删了他一个方块
# 还要先过一遍水的检查：按钮存不住水，摆回去当场就会被冲掉、掉落一个按钮物品
execute as @e[tag=ybih_showcase,tag=ybih_ghost] at @s if block ~ ~ ~ minecraft:air run function ybih:game/showcase_restore

# 等待确认时登记的引用贯穿围观；旧存档的展示标记缺引用时在此补登记。
execute as @e[tag=ybih_showcase,tag=!ybih_chunk_ref] at @s run function ybih:util/chunk_acquire

# 参与者进围观：记下「夜视是围观给的」，收尾时照这个标记清，
# 免得把没参与这局的人自己喝的夜视一并清掉
execute as @a[tag=ybih_player] if score @s ybih.era = #era ybih.config run function ybih:player/showcase_state
tellraw @a [{{TXT_S}}本轮一共 {{TXT_E}},{{SCORE_SHOWTOTAL}},{{TXT_S}} 个按钮，带大家看一遍都藏在哪{{TXT_M}}gold{{TXT_E}}]
