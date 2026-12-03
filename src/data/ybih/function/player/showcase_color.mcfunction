# 为原本无队伍、无发光的物主登记临时着色凭据。
execute if score #show_found ybih.config matches 1 run team join ybih_found @s
execute if score #show_found ybih.config matches 0 run team join ybih_notfound @s
execute unless entity @s[team=] run tag @s add ybih_show_color
execute if entity @s[tag=ybih_show_color] run effect give @s minecraft:glowing 60 0 true
