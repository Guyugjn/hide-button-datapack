# ybih:game/dynamic_monitor —— 名单或按钮有变更时重算，逐刻检查收官
# 只在搜寻阶段调用；每局首次进入搜寻也必须先扫描。

# 低频一致性复核补查外部改动；正常的名单、轮次和按钮删除无需等计时。
scoreboard players remove #dyn_timer ybih.config 1
execute if score #dyn_timer ybih.config matches ..0 run scoreboard players set #dyn_dirty ybih.config 1
scoreboard players set #dyn_mask ybih.config 0
execute as @a[tag=ybih_player,scores={ybih.id=1..{{MAX_PLAYERS}}}] if score @s ybih.era = #era ybih.config run function ybih:game/dynamic_mask_player
execute unless score #dyn_seen ybih.config = #dyn_mask ybih.config run scoreboard players set #dyn_dirty ybih.config 1
execute unless score #dyn_round ybih.config = #round ybih.config run scoreboard players set #dyn_dirty ybih.config 1
execute if score #dyn_dirty ybih.config matches 1.. run function ybih:game/dynamic_scan
execute if score #dyn_remaining ybih.config matches 0 run function ybih:game/end_round
