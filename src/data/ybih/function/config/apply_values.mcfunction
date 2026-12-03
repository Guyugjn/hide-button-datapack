# ybih:config/apply_values —— 写入新存档和空闲恢复共用的默认值
scoreboard players set #prep_time ybih.config 10
scoreboard players set #hide_time ybih.config 60
scoreboard players set #search_time ybih.config 600
scoreboard players set #hint_period ybih.config 60
scoreboard players set #hint_range ybih.config {{HINT_RANGE_DEFAULT}}
scoreboard players set #protect_period ybih.config 5
scoreboard players set #show_time ybih.config 10
scoreboard players set #rounds ybih.config 1
scoreboard players set #mode ybih.config 1
scoreboard players set #confirm ybih.config 1
scoreboard players set #border_on ybih.config 1
scoreboard players set #border_r ybih.config 80
scoreboard players set #showcase_on ybih.config 1
tellraw @a {{TXT_S}}[你的按钮我来藏] 配置已应用{{TXT_M}}green{{TXT_E}}
