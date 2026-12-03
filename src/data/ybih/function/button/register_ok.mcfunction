# ybih:button/register_ok —— 材质识别成功：记录物主与本局编号，登记为待确认按钮
# 由 register_here 在确认材质属于本包清单之后调用，执行者是射线发起玩家

tag @s add ybih_ray_found
tag @e[tag=ybih_pending_pick] remove ybih_pending_pick
tag @e[type=armor_stand,tag=ybih_new,distance=..2,limit=1,sort=nearest] add ybih_pending_pick
# 按钮编号：按下判定靠它把「玩家交互的按钮」与「被按下的按钮」对上。
# 跨局不重置，和 #era 同待遇 —— 编号只求唯一，不要求从 1 开始，
# 重置反而会让往局残留的标记与本届新按钮撞号
scoreboard players add #bid ybih.config 1
execute as @e[tag=ybih_new,distance=..2,limit=1,sort=nearest] run scoreboard players operation @s ybih.bid = #bid ybih.config
execute as @e[tag=ybih_new,distance=..2,limit=1,sort=nearest] run scoreboard players operation @s ybih.owner_id = #ray_owner ybih.config
execute as @e[tag=ybih_new,distance=..2,limit=1,sort=nearest] run scoreboard players operation @s ybih.era = #era ybih.config
execute as @e[tag=ybih_new,distance=..2,limit=1,sort=nearest] run scoreboard players operation @s ybih.t_epoch = #round ybih.config
# 藏匿先后顺序：轮末围观按这个编号从小到大展示，先藏的先看。
scoreboard players add #seq ybih.config 1
execute as @e[tag=ybih_new,distance=..2,limit=1,sort=nearest] run scoreboard players operation @s ybih.seq = #seq ybih.config
execute as @e[tag=ybih_new,distance=..2,limit=1,sort=nearest] run tag @s add ybih_pending

# 泡在水里或会被水漫进来的放置直接作废：水会把按钮冲掉，留着它只会一直复制按钮物品
scoreboard players set #wet ybih.config 0
execute as @e[tag=ybih_new,tag=ybih_pending_pick,distance=..2,limit=1] at @s run function ybih:button/fluid_check
execute if score #wet ybih.config matches 1 run function ybih:button/fluid_reject

# 边界开着时，贴到最外一圈的放置也作废：退回材质并清掉方块，不让它留在边界那一格。
# 水那道已经判过就整段跳过：它退回时会连标记一起删掉，坐标随之取不到，
# 再拿清零后的 0 去减集合点坐标会得到一个巨大的差值，被误判成越界、白弹一条提示
scoreboard players set #out_border ybih.config 0
execute if score #wet ybih.config matches 0 if score #border_on ybih.config matches 1 if entity @e[tag=ybih_center] run function ybih:button/border_edge_check
execute if score #out_border ybih.config matches 1 run function ybih:button/border_reject

execute if score #out_border ybih.config matches 0 if score #wet ybih.config matches 0 as @e[type=armor_stand,tag=ybih_new,tag=ybih_pending_pick,distance=..2,limit=1] at @s run function ybih:util/chunk_acquire
execute if score #out_border ybih.config matches 0 if score #wet ybih.config matches 0 if entity @e[type=armor_stand,tag=ybih_new,tag=ybih_pending_pick,tag=!ybih_chunk_ref,distance=..2] run function ybih:util/chunk_pending_reject
# 同格的旧展示记录在新按钮成功保活后才退出，避免提前释放共用区块。
execute at @e[type=armor_stand,tag=ybih_new,tag=ybih_pending_pick,tag=ybih_chunk_ref,distance=..2,limit=1] as @e[type=armor_stand,tag=ybih_ghost,tag=ybih_chunk_ref,distance=..0.8] at @s run function ybih:util/chunk_release
execute at @e[type=armor_stand,tag=ybih_new,tag=ybih_pending_pick,tag=ybih_chunk_ref,distance=..2,limit=1] run kill @e[type=armor_stand,tag=ybih_ghost,distance=..0.8]
tag @e[tag=ybih_new,tag=ybih_pending_pick,distance=..2] remove ybih_new
execute if score #out_border ybih.config matches 0 if score #wet ybih.config matches 0 if entity @e[type=armor_stand,tag=ybih_pending_pick,tag=ybih_pending,tag=ybih_chunk_ref,distance=..2] unless score #confirm ybih.config matches 2 run function ybih:button/offer_confirm
execute if score #out_border ybih.config matches 0 if score #wet ybih.config matches 0 if entity @e[type=armor_stand,tag=ybih_pending_pick,tag=ybih_pending,tag=ybih_chunk_ref,distance=..2] if score #confirm ybih.config matches 2 run function ybih:button/confirm_place
tag @e[tag=ybih_pending_pick] remove ybih_pending_pick
