# 传送成功才发放；失败不消费等待室凭据，留待下一秒重试。
execute in minecraft:overworld store success score #hider_ready ybih.config run tp @s @e[tag=ybih_center,limit=1,distance=0..]
execute if score #hider_ready ybih.config matches 0 if score #hider_warned ybih.config matches 0 run tellraw @s {{TXT_S}}暂时无法前往集合点。本回合等传送成功后再计时，请联系管理员检查集合点。{{TXT_M}}yellow{{TXT_E}}
execute if score #hider_ready ybih.config matches 0 run scoreboard players set #hider_warned ybih.config 1
execute if score #hider_ready ybih.config matches 1 if entity @s[tag=ybih_room_pending] run function ybih:room/clear_pending
execute if score #hider_ready ybih.config matches 1 at @s run function ybih:player/give_buttons
