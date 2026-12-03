# 区块没有保活票时，不保留可确认的候选。
tellraw @s {{TXT_S}}无法保持按钮区块加载，已取消这次放置{{TXT_M}}red{{TXT_E}}
function ybih:button/refund_pending
execute as @e[type=armor_stand,tag=ybih_pending,tag=ybih_pending_pick] run function ybih:button/retract_pending
