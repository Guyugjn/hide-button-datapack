# 只移动有本包参与或接管凭据的人；等待室走专用疏散入口。
execute if entity @e[tag=ybih_center] as @a[tag=!ybih_room_pending,tag=ybih_player] if score @s ybih.era = #era ybih.config run tp @s @e[tag=ybih_center,limit=1]
execute if entity @e[tag=ybih_center] as @a[tag=!ybih_room_pending,tag=!ybih_player,tag=ybih_show_nv] if score @s ybih.show_epoch = #show_epoch ybih.config run tp @s @e[tag=ybih_center,limit=1]
execute if entity @e[tag=ybih_center] as @a[tag=!ybih_room_pending,tag=!ybih_player,tag=!ybih_show_nv,tag=ybih_spec_once,gamemode=spectator] if score @s ybih.spec_era = #era ybih.config run tp @s @e[tag=ybih_center,limit=1]
