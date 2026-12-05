# ybih:button/border_edge_check —— 判定刚放下的按钮是不是贴到了边界最外一圈
# 口径：按钮到集合点的水平距离（切比雪夫，取 x/z 里大的那个）必须 ≤ 半径 − 1
# 用 1/32 格作单位，比较时保留格内偏移和半格半径。
# 合法世界内最远两点相差约 6000 万格，乘 32 仍小于记分板整数上限。

# 先清零再去坐标，免得某一次取不到时残留上一轮的值。
# 调用方保证了执行到这里标记还在（水那道校验会先删标记并跳过本段），
# 否则两个坐标停在 0、和集合点一减就成了巨大的差值，会被误判成越界
scoreboard players set #bx ybih.config 0
scoreboard players set #bz ybih.config 0
scoreboard players set #cx ybih.config 0
scoreboard players set #cz ybih.config 0

execute store result score #bx ybih.config run data get entity @e[tag=ybih_new,distance=..2,limit=1,sort=nearest] Pos[0] 32
execute store result score #bz ybih.config run data get entity @e[tag=ybih_new,distance=..2,limit=1,sort=nearest] Pos[2] 32
execute store result score #cx ybih.config run data get entity @e[tag=ybih_center,limit=1] Pos[0] 32
execute store result score #cz ybih.config run data get entity @e[tag=ybih_center,limit=1] Pos[2] 32

scoreboard players operation #dx ybih.config = #bx ybih.config
scoreboard players operation #dx ybih.config -= #cx ybih.config
scoreboard players operation #dz ybih.config = #bz ybih.config
scoreboard players operation #dz ybih.config -= #cz ybih.config
execute if score #dx ybih.config matches ..-1 run scoreboard players operation #dx ybih.config *= #neg ybih.config
execute if score #dz ybih.config matches ..-1 run scoreboard players operation #dz ybih.config *= #neg ybih.config

# 边界命令返回整数直径。先乘 16 得到同单位的半径，再减一格，不丢奇数边长的半格。
function ybih:util/border_read
scoreboard players operation #lim ybih.config = #bw_now ybih.config
scoreboard players operation #lim ybih.config *= #c16 ybih.config
scoreboard players remove #lim ybih.config 32

execute if score #dx ybih.config > #lim ybih.config run scoreboard players set #out_border ybih.config 1
execute if score #dz ybih.config > #lim ybih.config run scoreboard players set #out_border ybih.config 1
