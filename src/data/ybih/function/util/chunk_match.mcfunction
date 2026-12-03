execute store result score #chunk_test_x ybih.config run data get entity @s Pos[0] 0.0625
execute store result score #chunk_test_z ybih.config run data get entity @s Pos[2] 0.0625
execute if score #chunk_test_x ybih.config = #chunk_x ybih.config if score #chunk_test_z ybih.config = #chunk_z ybih.config run tag @s add ybih_chunk_owned
execute if score #chunk_test_x ybih.config = #chunk_x ybih.config if score #chunk_test_z ybih.config = #chunk_z ybih.config run scoreboard players set #chunk_transfer ybih.config 1
