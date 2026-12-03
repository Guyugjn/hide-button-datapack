# ybih:config/apply —— 空闲时恢复默认配置

execute if score #state ybih.config matches 1..4 run tellraw @a {{TXT_S}}对局进行中，不能恢复默认设置{{TXT_M}}red{{TXT_E}}
execute unless score #state ybih.config matches 1..4 run function ybih:config/apply_values
