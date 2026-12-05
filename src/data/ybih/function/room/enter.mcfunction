# ybih:room/enter —— 在中央地毯落位；只在传送成功后登记并提示。

execute store success score #room_tp ybih.config run tp @s ~ ~1.0625 ~
execute if score #room_tp ybih.config matches 1 run function ybih:room/admit
