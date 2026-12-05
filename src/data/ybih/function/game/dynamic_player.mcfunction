# ybih:game/dynamic_player —— 统计当前玩家仍可领取的按钮
# 执行者是在线参与者；复用入队写好的位图掩码，再遍历本局按钮。

scoreboard players operation #dyn_id ybih.config = @s ybih.id
scoreboard players set #hit_bit ybih.config 0
scoreboard players operation #hit_bit ybih.config = @s ybih.bit
# 缺少入队缓存时仍按编号计算，不沿用上一个玩家的值。
execute if score #hit_bit ybih.config matches ..0 run function ybih:button/hit_bit
scoreboard players operation #hit_pow ybih.config = #hit_bit ybih.config
scoreboard players operation #hit_pow ybih.config *= #c2 ybih.config
execute if score #hit_bit ybih.config matches 1.. as @e[type=armor_stand,tag=ybih_button,tag=!ybih_pending] if score @s ybih.era = #era ybih.config run function ybih:game/dynamic_button
