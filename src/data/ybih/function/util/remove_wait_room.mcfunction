# ybih:util/remove_wait_room —— 拆掉高空等待室
# 先靠集合点把还关在里面的人送出来；集合点不在就整体不拆，免得有人从高空摔下去
# 拆除范围比实际建造的外壳各向外多留一格：相对坐标取了整，标记又落在小数的位置上，
# fill 的边界会随集合点的小数部分左右挪一格，不多留就会在天上留下一条残壳
# 纵向最高到 ~8：既覆盖现在的地板层，也把老存档里按旧规格建偏了的那间一并清掉
#
# 必须分两条、且地基那条排最后。fill 内部是自下而上执行的，一条 ~-1..~8 会先抽掉
# 基准层下面那层地基，地毯随之失去支撑、当场崩成掉落物掉一地（实测 69 个物品），
# 再从 245 的高空一路摔到地面。拆的顺序反过来就不会：地基还在时地毯是被 fill 直接
# 替换掉的，replace 不产生掉落，等轮到收地基时上面已经没有需要支撑的方块了

# 在线且已离开当前房间的人不必重复传送；离线玩家留到重连再核对。
execute at @e[tag=ybih_room,tag=!ybih_room_retiring,limit=1] as @a[tag=ybih_room_pending] if score @s ybih.ttt = #room_gen ybih.config unless entity @s[distance=..16] run function ybih:room/clear_pending
# 先关闭准入，再尝试疏散在线玩家。
tag @e[tag=ybih_room] add ybih_room_retiring
execute if entity @e[tag=ybih_center] at @e[tag=ybih_room,limit=1] as @a[distance=..16] run function ybih:room/evacuate
scoreboard players set #room_remove ybih.config 0
execute if entity @e[tag=ybih_center] at @e[tag=ybih_room,limit=1] unless entity @a[distance=..16] run scoreboard players set #room_remove ybih.config 1
# 先拆基准层及以上：这一步把地毯与房子一起收掉，此时地基尚在，不掉落
execute if score #room_remove ybih.config matches 1 at @e[tag=ybih_room,limit=1] run fill ~-7 ~ ~-7 ~7 ~8 ~7 air
# 最后收地基：收晚了会留一块浮空木板，收早了地毯会掉
execute if score #room_remove ybih.config matches 1 at @e[tag=ybih_room,limit=1] run fill ~-7 ~-1 ~-7 ~7 ~-1 ~7 air
execute if score #room_remove ybih.config matches 1 run kill @e[tag=ybih_room]
