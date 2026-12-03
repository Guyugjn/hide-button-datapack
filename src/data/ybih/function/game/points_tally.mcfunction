# ybih:game/points_tally —— 按领取位图判断这一枚按钮是否从未被找到

execute if score @s ybih.hit matches 0 run scoreboard players add #unfound_count ybih.config 1
