# ybih:game/showcase_glow_owner —— 给当前按钮的物主上同色（执行者是那位玩家）
# 玩家已有队伍或发光时不覆盖；按钮仍独立上色。
#
# 由 showcase_glow 在「这个标记的 owner_id 等于 @s 的 id」时才调用，
# #show_found 此时已经置好，直接照它分派

execute if entity @s[team=] unless entity @s[nbt={ActiveEffects:[{Id:24b}]}] unless entity @s[nbt={active_effects:[{id:"minecraft:glowing"}]}] run function ybih:player/showcase_color

# 挂个标签把物主钉住：Boss 栏每秒刷新时要重新写出他的名字，
# 而那一刻已经没有标记可依，只能靠这个标签把物主找回来
tag @s add ybih_show_owner
scoreboard players operation @s ybih.glow_bid = #show_bid ybih.config
function ybih:game/showcase_bar_owner
