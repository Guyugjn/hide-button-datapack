scoreboard players set #seat_taken ybih.config 0
execute on passengers run scoreboard players set #seat_taken ybih.config 1
execute if score #seat_taken ybih.config matches 0 run kill @s
