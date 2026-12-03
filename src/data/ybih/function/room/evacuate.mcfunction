# ybih:room/evacuate —— 只有成功到达集合点才消费撤离凭据
execute store success score #room_tp ybih.config run tp @s @e[tag=ybih_center,limit=1]
execute if score #room_tp ybih.config matches 1 run function ybih:room/clear_pending
execute if score #room_tp ybih.config matches 0 unless entity @s[tag=ybih_room_warned] run tellraw @s {{TXT_S}}等待室撤离失败：暂时无法传送到集合点。系统会重试，请联系管理员检查集合点。{{TXT_M}}yellow{{TXT_E}}
execute if score #room_tp ybih.config matches 0 run tag @s add ybih_room_warned
