# ybih:config/set_center_here —— 把集合点设在执行者站立的位置

execute at @s run summon armor_stand ~ ~ ~ {Tags:["ybih_center_candidate"],Marker:1b,Invisible:1b,NoGravity:1b,Invulnerable:1b}
execute at @s run function ybih:util/chunk_set_center
