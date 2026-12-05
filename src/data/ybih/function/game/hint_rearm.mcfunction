# 从现在重新安排一次提示。99999 为关闭档；残局使用半间隔。
scoreboard players operation #hint_timer ybih.config = #hint_period ybih.config
execute unless score #hint_period ybih.config matches 99999 if score #timer ybih.config <= #late_from ybih.config run scoreboard players operation #hint_timer ybih.config /= #c2 ybih.config
