# ybih:game/points_count —— 统计本局已确认、尚无人找到的有效按钮

scoreboard players set #unfound_count ybih.config 0
execute as @e[type=armor_stand,tag=ybih_button,tag=!ybih_pending] if score @s ybih.era = #era ybih.config run function ybih:game/points_tally

# 保底窗口刚刚关上：由「还有没人找到的按钮」变成「一个都没有了」。
# 用 #unfound_prev 记上一秒的值来抓这个转折，而不是用 unfound_count == 0 直接判 ——
# 后者在搜寻期每一秒都会成立，会变成一个每秒重复一次的刷屏
execute if score #unfound_prev ybih.config matches 1.. if score #unfound_count ybih.config matches 0 run tellraw @a {{TXT_S}}场上已没有尚未被找到的有效按钮{{TXT_M}}gray{{TXT_E}}
scoreboard players operation #unfound_prev ybih.config = #unfound_count ybih.config
