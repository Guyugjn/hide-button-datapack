# ybih:player/enter_search_role —— 本轮首次进入搜寻时在集合点应用角色
scoreboard players set #seek_role ybih.config 1
execute if score #mode ybih.config matches 2 if entity @s[tag=ybih_current] if score @s ybih.id = #hide_id ybih.config run scoreboard players set #seek_role ybih.config 2
scoreboard players set #seek_placed ybih.config 0
execute store success score #seek_placed ybih.config run tp @s @e[tag=ybih_center,limit=1]
execute if score #seek_placed ybih.config matches 1 if score #seek_role ybih.config matches 1 if entity @s[gamemode=!adventure] run tellraw @s {{TXT_S}}已把你切回冒险模式，可以开始搜寻{{TXT_M}}gray{{TXT_E}}
execute if score #seek_placed ybih.config matches 1 if score #seek_role ybih.config matches 1 run gamemode adventure @s
execute if score #seek_placed ybih.config matches 1 if score #seek_role ybih.config matches 2 run gamemode spectator @s
execute if score #seek_placed ybih.config matches 1 if score #seek_role ybih.config matches 2 run effect give @s minecraft:night_vision 60 0 true
execute if score #seek_placed ybih.config matches 1 run scoreboard players operation @s ybih.seek_round = #round ybih.config
