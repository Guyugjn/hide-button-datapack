# ybih:room/enter —— 在房间标记处给房外等候者落位、登记撤离凭据并分席

execute store success score #room_tp ybih.config run tp @s ~ ~1 ~
execute if score #room_tp ybih.config matches 1 run function ybih:room/admit
